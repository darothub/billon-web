import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '../helpers/contract'
import { assertScratchDatabase, invoiceBody, makeAccount, makeClient, makeInvoice, resetDatabase } from '../helpers/db'
import { call, handlerAt } from '../helpers/http'
import { readInvoiceCalendar } from '@/server/invoices/calendar'

beforeAll(assertScratchDatabase)
beforeEach(resetDatabase)

describe('invoice calendar', () => {
  it('totals current invoices by issue month and currency, independently of activity', async () => {
    const account = await makeAccount()
    const client = await makeClient(account.id)
    const draft = await makeInvoice(account.id, client.id, { issueDate: '2024-01-02', total: '12.30' })
    await makeInvoice(account.id, client.id, { issueDate: '2024-02-01', total: '4.20' })
    await makeInvoice(account.id, client.id, { issueDate: '2024-02-10', total: '8.80', currency: 'EUR' })
    await makeInvoice(account.id, client.id, { issueDate: '2024-02-11', total: '10.00' })
    await makeInvoice(account.id, client.id, { issueDate: '2024-01-05', status: 'VOID' })
    await makeInvoice(account.id, client.id, { issueDate: '2023-12-31' })
    await makeInvoice(account.id, client.id, { issueDate: '2025-01-01' })
    await prisma.activityLog.createMany({
      data: ['2024-02-01', '2024-02-02'].map((day) => ({
        accountId: account.id, subjectId: draft.id, subject: 'invoice', action: 'changed',
        occurredAt: new Date(day),
      })),
    })

    const other = await makeAccount()
    const otherClient = await makeClient(other.id)
    const otherInvoice = await makeInvoice(other.id, otherClient.id, { issueDate: '2024-01-02' })
    await prisma.activityLog.create({
      data: { accountId: other.id, subjectId: otherInvoice.id, subject: 'invoice', action: 'changed', occurredAt: new Date('2024-02-02') },
    })

    const report = await readInvoiceCalendar(account.id, 2024, 2, new Date('2024-02-10T00:01:00Z'))
    expect(report.monthlyTotals).toHaveLength(12)
    expect(report.monthlyTotals.slice(0, 3)).toEqual([{ GBP: 12.30 }, { GBP: 14.20, EUR: 8.80 }, {}])
    expect(report.yearToDateTotals).toEqual({ GBP: 16.50, EUR: 8.80 })
    expect(report.days['2024-02-01']).toMatchObject([{ id: draft.id, activities: ['edited'] }])
    expect(report.days['2024-02-02']).toMatchObject([{ id: draft.id, activities: ['edited'] }])
  })

  it('shows creation, distinct audit days, and only the known latest day for unlogged activity', async () => {
    const account = await makeAccount()
    const client = await makeClient(account.id)
    const editing = await makeInvoice(account.id, client.id)
    const legacy = await makeInvoice(account.id, client.id)
    await prisma.invoice.update({
      where: { id: editing.id },
      data: { createdAt: new Date('2024-01-31T23:59:59Z'), updatedAt: new Date('2024-02-29T23:59:59Z') },
    })
    await prisma.invoice.update({
      where: { id: legacy.id },
      data: { createdAt: new Date('2024-01-11'), updatedAt: new Date('2024-02-06') },
    })
    await prisma.activityLog.createMany({
      data: [
        ['changed', '2024-02-01T00:00:00Z'],
        ['line added', '2024-02-01T23:59:59Z'],
        ['line removed', '2024-02-29T23:59:59Z'],
        ['email failed', '2024-02-09T00:00:00Z'],
      ].map(([action, at]) => ({
        accountId: account.id, subjectId: editing.id, subject: 'invoice', action, occurredAt: new Date(at),
      })),
    })

    const calendar = await handlerAt('v1/invoices/calendar')
    const report = (month: string) => call(calendar, {
      token: account.token, query: { year: '2024', month },
    })
    const january = await report('1')
    expect(january.status).toBe(200)
    expect(january.body.data.days['2024-01-31']).toMatchObject([{ id: editing.id, activities: ['created'] }])
    const february = await report('2')
    expect(Object.keys(february.body.data.days).sort()).toEqual(['2024-02-01', '2024-02-06', '2024-02-29'])
    expect(february.body.data.days).toMatchObject({
      '2024-02-01': [{ id: editing.id, activities: ['edited'] }],
      '2024-02-06': [{ id: legacy.id, activities: ['modified'] }],
      '2024-02-29': [{ id: editing.id, activities: ['edited'] }],
    })
    expect((await report('13')).status).toBe(400)
    expect((await call(calendar, { query: { year: '2024', month: '2' } })).status).toBe(401)
  })

  it('records a saved copy on its own creation day and rejects foreign sources', async () => {
    const account = await makeAccount()
    const client = await makeClient(account.id)
    const other = await makeAccount()
    const otherClient = await makeClient(other.id)
    const foreign = await makeInvoice(other.id, otherClient.id)
    const source = await makeInvoice(account.id, client.id)
    await prisma.invoice.update({
      where: { id: source.id },
      data: { createdAt: new Date('2024-01-05'), updatedAt: new Date('2024-01-05') },
    })
    const invoices = await handlerAt('v1/invoices/index')
    const duplicate = (id: number) => call(invoices, {
      method: 'POST', token: account.token, body: invoiceBody(client.id, { duplicateFromId: id }),
    })
    expect((await duplicate(foreign.id)).status).toBe(404)
    const result = await duplicate(source.id)
    expect(result.status).toBe(201)
    expect(result.body.data.status).toBe('DRAFT')
    const copyId = result.body.data.id
    const saved = await prisma.invoice.findUniqueOrThrow({ where: { id: copyId } })
    const at = saved.createdAt
    const data = await readInvoiceCalendar(account.id, at.getUTCFullYear(), at.getUTCMonth() + 1)
    expect(data.days[at.toISOString().slice(0, 10)]).toMatchObject([
      { id: copyId, activities: ['duplicated'] },
    ])
    expect(await prisma.activityLog.findFirst({ where: { subject: 'invoice', subjectId: copyId } })).toMatchObject({
      accountId: account.id, action: 'duplicated', detail: expect.stringContaining(`copied from invoice ${source.id} `),
    })
    expect(await prisma.invoice.count({ where: { accountId: account.id } })).toBe(2)
  })
})
