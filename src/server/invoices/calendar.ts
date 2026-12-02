import { Prisma } from '@prisma/client'
import type { InvoiceCalendarActivity, InvoiceCalendarEntry, InvoiceCalendarMonth, InvoiceStatus } from '@/lib/types'
import { prisma } from '@/server/db/client'
import { toDateOnly, toNumber } from '@/server/util/format'

const AUDIT_ACTIVITY = new Map<string, InvoiceCalendarActivity>([
  ['changed', 'edited'],
  ['line added', 'edited'],
  ['line removed', 'edited'],
  ['duplicated', 'duplicated'],
  ['sent', 'modified'],
  ['paid', 'modified'],
  ['voided', 'modified'],
  ['marked overdue', 'modified'],
])

export function readInvoiceCalendar(
  accountId: number,
  year: number,
  month: number,
  now = new Date(),
): Promise<InvoiceCalendarMonth> {
  const yearStart = `${year}-01-01`
  const yearEnd = `${year + 1}-01-01`
  const monthStart = new Date(Date.UTC(year, month - 1, 1))
  const monthEnd = new Date(Date.UTC(year, month, 1))
  const today = toDateOnly(now)
  const monthRange = { gte: monthStart, lt: monthEnd }

  return prisma.$transaction(async (tx) => {
    const groups = await tx.$queryRaw<{ month: number | null; currency: string; total: Prisma.Decimal | null }[]>`
      SELECT EXTRACT(MONTH FROM "issueDate")::int AS month, "currency",
        CASE WHEN GROUPING(EXTRACT(MONTH FROM "issueDate")::int) = 1
          THEN SUM("total") FILTER (WHERE "issueDate" <= ${today}::date)
          ELSE SUM("total")
        END AS total
      FROM "Invoice"
      WHERE "accountId" = ${accountId} AND "status" <> 'VOID'
        AND "issueDate" >= ${yearStart}::date AND "issueDate" < ${yearEnd}::date
      GROUP BY GROUPING SETS ((EXTRACT(MONTH FROM "issueDate")::int, "currency"), ("currency"))
      ORDER BY "currency"
    `
    const monthlyTotals = Array.from({ length: 12 }, (): Record<string, number> => ({}))
    const yearToDateTotals: Record<string, number> = {}
    for (const { month, currency, total } of groups) {
      if (total === null) continue
      const totals = month === null ? yearToDateTotals : monthlyTotals[month - 1]
      totals[currency] = toNumber(total)
    }

    const events = await tx.activityLog.findMany({
      where: {
        accountId,
        subject: 'invoice',
        occurredAt: monthRange,
        action: { in: [...AUDIT_ACTIVITY.keys()] },
      },
      select: { subjectId: true, action: true, occurredAt: true },
    })
    const activityByInvoice = new Map<number, Map<string, Set<InvoiceCalendarActivity>>>()
    for (const event of events) {
      const activity = AUDIT_ACTIVITY.get(event.action)
      if (event.subjectId === null || !activity) continue
      const byDay = activityByInvoice.get(event.subjectId) ?? new Map()
      activityByInvoice.set(event.subjectId, byDay)
      const day = toDateOnly(event.occurredAt)
      const activities = byDay.get(day) ?? new Set()
      activities.add(activity)
      byDay.set(day, activities)
    }

    const invoices = await tx.invoice.findMany({
      where: {
        accountId,
        OR: [
          { createdAt: monthRange },
          { updatedAt: monthRange },
          { id: { in: [...activityByInvoice.keys()] } },
        ],
      },
      select: {
        id: true, invoiceNumber: true, status: true, currency: true, total: true,
        createdAt: true, updatedAt: true, client: { select: { name: true } },
      },
      orderBy: { invoiceNumber: 'asc' },
    })
    const days: Record<string, InvoiceCalendarEntry[]> = {}
    const inMonth = (date: Date) => date >= monthStart && date < monthEnd
    for (const invoice of invoices) {
      const byDay = activityByInvoice.get(invoice.id) ?? new Map<string, Set<InvoiceCalendarActivity>>()
      const created = toDateOnly(invoice.createdAt)
      const modified = toDateOnly(invoice.updatedAt)
      if (inMonth(invoice.createdAt)) {
        const activities = byDay.get(created) ?? new Set<InvoiceCalendarActivity>()
        if (!activities.has('duplicated')) activities.add('created')
        byDay.set(created, activities)
      }
      // The row timestamp alone cannot tell an edit apart from a status change.
      if (invoice.updatedAt > invoice.createdAt && modified !== created &&
          inMonth(invoice.updatedAt) && !byDay.has(modified)) {
        byDay.set(modified, new Set(['modified']))
      }
      for (const [day, activities] of byDay) {
        (days[day] ??= []).push({
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          clientName: invoice.client.name,
          status: invoice.status as InvoiceStatus,
          currency: invoice.currency,
          total: toNumber(invoice.total),
          activities: [...activities],
        })
      }
    }
    return { monthlyTotals, yearToDateTotals, days }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
}
