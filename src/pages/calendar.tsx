import Head from 'next/head'
import Link from 'next/link'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AppShell } from '@/components/layout/AppShell'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatusBadge } from '@/components/ui/StatusBadge'
import api from '@/lib/api'
import type { ApiResponse, InvoiceCalendarMonth } from '@/lib/types'
import { apiErrorMessage, formatMoney } from '@/lib/utils'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
)
const ACTIVITY_LABELS = { created: 'Created', edited: 'Edited', duplicated: 'Duplicated', modified: 'Modified' }

function Totals({ amounts }: { amounts?: Record<string, number> }) {
  const entries = Object.entries(amounts ?? {})
  return entries.length ? entries.map(([currency, amount]) => (
    <span key={currency} className="block">{formatMoney(amount, currency)}</span>
  )) : <span className="text-slate-500">None</span>
}

export default function CalendarPage() {
  return (
    <AppShell>
      <Head><title>Invoice Calendar — Billon</title></Head>
      <InvoiceCalendar />
    </AppShell>
  )
}

function InvoiceCalendar() {
  const today = new Date().toISOString().slice(0, 10)
  const currentYear = Number(today.slice(0, 4))
  const currentMonth = Number(today.slice(5, 7))
  const [year, setYear] = useState(currentYear)
  const [month, setMonth] = useState(currentMonth)
  const [day, setDay] = useState<string | null>(today)
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['invoices', 'calendar', year, month],
    queryFn: () =>
      api.get<ApiResponse<InvoiceCalendarMonth>>('/invoices/calendar', { params: { year, month } })
        .then((res) => res.data.data!),
    retry: false,
    gcTime: 0,
  })

  const start = new Date(Date.UTC(year, month - 1, 1))
  const offset = (start.getUTCDay() + 6) % 7
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const monthKey = start.toISOString().slice(0, 7)
  const selectedDay = day?.startsWith(monthKey) ? day : null
  const selectedEntries = selectedDay ? data?.days[selectedDay] ?? [] : []

  function choosePeriod(nextYear: number, nextMonth: number) {
    setYear(nextYear)
    setMonth(nextMonth)
    setDay(nextYear === currentYear && nextMonth === currentMonth ? today : null)
  }

  return (
    <div className="max-w-5xl">
        <PageHeader title="Invoice Calendar" />
        <p className="mb-4 text-sm text-slate-600">
          Totals use invoice issue dates and include drafts, but not voided invoices. Activity dates are shown in UTC.
        </p>
        <div className="mb-4 flex items-center justify-between gap-2">
          <button type="button" disabled={year <= 1000} onClick={() => choosePeriod(year - 1, month)}
            className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50">
            Previous year
          </button>
          <h2 className="font-semibold text-slate-900">{year}</h2>
          <button type="button" disabled={year >= 9999} onClick={() => choosePeriod(year + 1, month)}
            className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50">
            Next year
          </button>
        </div>

        <div className="mb-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-1 text-sm font-medium text-slate-700">Issued year to date</h2>
          <div className="font-semibold text-slate-900">
            {isPending ? <span role="status" className="block h-6 w-24 animate-pulse rounded bg-slate-100"><span className="sr-only">Loading totals</span></span>
              : data && <Totals amounts={data.yearToDateTotals} />}
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6" aria-label="Monthly issued totals" role="group">
          {MONTHS.map((name, i) => (
            <button type="button" key={name} aria-pressed={month === i + 1} onClick={() => choosePeriod(year, i + 1)}
              className={`rounded-md border px-3 py-2 text-left text-xs ${month === i + 1
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
              <span className="block text-sm font-medium">{name}</span>
              {isPending ? <span className="mt-1 block h-3 w-12 animate-pulse rounded bg-slate-200" />
                : data && <Totals amounts={data.monthlyTotals[i]} />}
            </button>
          ))}
        </div>

        {isError ? (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {apiErrorMessage(error, 'Could not load the invoice calendar.')}
            <button type="button" className="ml-2 font-medium underline" onClick={() => void refetch()}>Try again</button>
          </div>
        ) : (
          <section aria-labelledby="calendar-month" aria-busy={isPending} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
            <h2 id="calendar-month" className="mb-3 text-sm font-semibold text-slate-900">{MONTHS[month - 1]} {year}</h2>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((name) => <span key={name} className="py-1 text-center text-xs text-slate-500">{name}</span>)}
              {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} aria-hidden="true" />)}
              {Array.from({ length: dayCount }, (_, i) => {
                const date = `${monthKey}-${String(i + 1).padStart(2, '0')}`
                const count = data?.days[date]?.length ?? 0
                return (
                  <button type="button" key={date} onClick={() => setDay(date)} disabled={isPending}
                    aria-label={`${i + 1} ${MONTHS[month - 1]} ${year}${count ? `, ${count} ${count === 1 ? 'invoice' : 'invoices'}` : ''}`}
                    aria-current={date === today ? 'date' : undefined} aria-pressed={selectedDay === date}
                    className={`flex min-h-11 flex-col items-center justify-center rounded-md border text-sm ${selectedDay === date
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                    <span>{i + 1}</span>
                    {count > 0 && <span className="rounded-full bg-indigo-100 px-1.5 text-xs font-medium text-indigo-800" aria-hidden="true">{count}</span>}
                  </button>
                )
              })}
            </div>
            {!isPending && (
              <div aria-live="polite" className="mt-4 border-t border-slate-200 pt-4 text-sm">
                {selectedDay ? (
                  <>
                    <h3 className="font-semibold text-slate-900">Activity on {Number(selectedDay.slice(-2))} {MONTHS[month - 1]} {year}</h3>
                    {selectedEntries.length === 0 ? <p className="mt-2 text-slate-600">No invoice activity on this day.</p> : (
                      <ul className="mt-2 divide-y divide-slate-100">
                        {selectedEntries.map((entry) => (
                          <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                            <div>
                              <Link href={`/invoices/${entry.id}`} className="font-medium text-indigo-700 hover:underline">{entry.invoiceNumber}</Link>
                              <p className="text-slate-600">{entry.clientName} · {entry.activities.map((activity) => ACTIVITY_LABELS[activity]).join(', ')}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusBadge status={entry.status} />
                              <span className="text-slate-700">{formatMoney(entry.total, entry.currency)}</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : <p className="text-slate-600">Select a day to see invoice activity.</p>}
              </div>
            )}
          </section>
        )}
    </div>
  )
}
