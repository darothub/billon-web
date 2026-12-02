import Head from 'next/head'
import Link from 'next/link'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRightIcon,
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
} from '@heroicons/react/24/outline'
import { AppShell } from '@/components/layout/AppShell'
import { StatusBadge } from '@/components/ui/StatusBadge'
import api from '@/lib/api'
import type { ApiResponse, InvoiceCalendarMonth } from '@/lib/types'
import { apiErrorMessage, formatMoney } from '@/lib/utils'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
)
const ACTIVITY = {
  created: { label: 'Created', style: 'bg-emerald-50 text-emerald-800' },
  edited: { label: 'Edited', style: 'bg-sky-50 text-sky-800' },
  duplicated: { label: 'Duplicated', style: 'bg-violet-50 text-violet-800' },
  modified: { label: 'Modified', style: 'bg-slate-100 text-slate-700' },
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600'
const AMOUNT_FORMAT = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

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
  const monthTitle = `${MONTHS[month - 1]} ${year}`
  const selectedDay = day?.startsWith(monthKey) ? day : null
  const selectedEntries = selectedDay ? data?.days[selectedDay] ?? [] : []
  const yearTotals = Object.entries(data?.yearToDateTotals ?? {})

  function choosePeriod(nextYear: number, nextMonth: number) {
    setYear(nextYear)
    setMonth(nextMonth)
    setDay(nextYear === currentYear && nextMonth === currentMonth ? today : null)
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-widest text-indigo-700 uppercase">
            <CalendarDaysIcon aria-hidden="true" className="size-4" />
            Invoice workspace
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Invoice Calendar</h1>
          <p className="mt-1 text-sm text-slate-600">See what you issued and when your invoices changed.</p>
        </div>
        <div role="group" aria-label="Calendar year" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button type="button" aria-label="Previous year" disabled={year <= 1000} onClick={() => choosePeriod(year - 1, month)}
            className={`grid size-11 place-items-center rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-40 ${FOCUS}`}>
            <ChevronLeftIcon aria-hidden="true" className="size-4" />
          </button>
          <span aria-live="polite" className="px-1 text-sm font-semibold tabular-nums text-slate-900">{year}</span>
          <button type="button" aria-label="Next year" disabled={year >= 9999} onClick={() => choosePeriod(year + 1, month)}
            className={`grid size-11 place-items-center rounded-lg text-slate-700 hover:bg-slate-100 disabled:opacity-40 ${FOCUS}`}>
            <ChevronRightIcon aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <section aria-labelledby="issued-ytd" aria-busy={isPending}
        className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-2xl bg-linear-to-br from-slate-950 via-indigo-950 to-indigo-900 px-5 py-5 text-white shadow-sm sm:px-7">
        <div>
          <h2 id="issued-ytd" className="text-lg font-semibold">Issued year to date</h2>
          <p className="mt-1 text-sm text-indigo-200">By issue date · Includes drafts, excludes voided invoices</p>
        </div>
        {isPending ? <span role="status" className="h-10 w-32 animate-pulse rounded-lg bg-white/15"><span className="sr-only">Loading totals</span></span>
          : data && (yearTotals.length > 0 ? (
            <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-3">
              {yearTotals.map(([currency, amount]) => (
                <div key={currency} className="min-w-0">
                  <dt className="text-xs font-semibold tracking-wider text-indigo-200">{currency}</dt>
                  <dd className="text-xl font-semibold tracking-tight break-words tabular-nums sm:text-2xl">{AMOUNT_FORMAT.format(amount)}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="text-sm text-indigo-100">No invoices issued yet</p>)}
      </section>

      <section aria-labelledby="monthly-issued" aria-busy={isPending} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="monthly-issued" className="font-semibold text-slate-900">Monthly issued totals</h2>
          <p className="text-xs text-slate-600">Select a month to view activity</p>
        </div>
        <div className="grid grid-cols-2 gap-2 min-[450px]:grid-cols-3 md:grid-cols-6">
          {MONTHS.map((name, i) => {
            const active = month === i + 1
            const amounts = Object.entries(data?.monthlyTotals[i] ?? {})
            return (
              <button type="button" key={name} aria-pressed={active} onClick={() => choosePeriod(year, i + 1)}
                className={`min-w-0 rounded-lg border px-2.5 py-2 text-left transition-colors ${FOCUS} ${active
                  ? 'border-indigo-400 bg-indigo-50 text-indigo-950'
                  : 'border-slate-200/80 bg-slate-50 text-slate-900 hover:border-indigo-200 hover:bg-indigo-50/60'}`}>
                <span className="block text-sm font-semibold">{name}</span>
                {isPending ? <span aria-hidden="true" className="mt-1 block h-3 w-12 animate-pulse rounded bg-slate-200" />
                  : data && (amounts.length ? amounts.map(([currency, amount]) => (
                    <span key={currency} className="block text-xs leading-5 font-medium break-words tabular-nums text-slate-700">
                      {currency} {AMOUNT_FORMAT.format(amount)}
                    </span>
                  )) : <span className="block text-xs leading-5 text-slate-500">No invoices</span>)}
              </button>
            )
          })}
        </div>
      </section>

      {isError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {apiErrorMessage(error, 'Could not load the invoice calendar.')}
          <button type="button" className={`ml-2 font-semibold underline ${FOCUS}`} onClick={() => void refetch()}>Try again</button>
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]" aria-busy={isPending}>
          <section aria-labelledby="calendar-month" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <h2 id="calendar-month" className="text-lg font-semibold tracking-tight text-slate-950">{monthTitle}</h2>
              <span className="inline-flex items-center gap-2 text-xs text-slate-600">
                <span aria-hidden="true" className="size-2 rounded-full bg-indigo-600" />
                Invoice activity
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {WEEKDAYS.map((name) => <span key={name} className="pb-2 text-center text-xs font-medium text-slate-600">{name}</span>)}
              {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} aria-hidden="true" className="rounded-lg bg-slate-50/70" />)}
              {Array.from({ length: dayCount }, (_, i) => {
                const date = `${monthKey}-${String(i + 1).padStart(2, '0')}`
                const count = data?.days[date]?.length ?? 0
                const active = selectedDay === date
                return (
                  <button type="button" key={date} onClick={() => setDay(date)} disabled={isPending}
                    aria-label={`${i + 1} ${monthTitle}${count ? `, ${count} ${count === 1 ? 'invoice' : 'invoices'}` : ''}`}
                    aria-current={date === today ? 'date' : undefined} aria-pressed={active}
                    className={`flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg border text-xs font-semibold tabular-nums transition-colors sm:min-h-12 sm:flex-row sm:gap-1 sm:text-sm ${FOCUS} ${
                      active ? 'border-indigo-700 bg-indigo-700 text-white'
                        : date === today ? 'border-indigo-400 bg-indigo-50 text-indigo-900 hover:bg-indigo-100'
                        : count > 0 ? 'border-indigo-100 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-100'
                        : 'border-slate-200/80 bg-white text-slate-700 hover:bg-slate-100'
                    }`}>
                    <span>{i + 1}</span>
                    {count > 0 && (
                      <span aria-hidden="true" className={`rounded-full px-1 text-[10px] leading-4 ${
                        active ? 'bg-white/25 text-white' : 'bg-indigo-100 text-indigo-900'
                      }`}>{count > 9 ? '9+' : count}</span>
                    )}
                  </button>
                )
              })}
            </div>
          </section>

          <section aria-labelledby="day-activity" className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 id="day-activity" className="text-lg font-semibold tracking-tight text-slate-950">Daily activity</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                <ClockIcon aria-hidden="true" className="size-3.5" /> UTC
              </span>
            </div>
            <div aria-live="polite">
              {isPending ? <p className="text-sm text-slate-600">Loading invoice activity…</p> : selectedDay ? (
                <>
                  <h3 className="mb-3 text-sm font-medium text-slate-700">
                    {Number(selectedDay.slice(-2))} {monthTitle} · {selectedEntries.length} {selectedEntries.length === 1 ? 'invoice' : 'invoices'}
                  </h3>
                  {selectedEntries.length ? (
                    <ul className="space-y-2.5">
                      {selectedEntries.map((entry) => (
                        <li key={entry.id}>
                          <Link href={`/invoices/${entry.id}`}
                            className={`block rounded-xl border border-slate-200 p-3 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 ${FOCUS}`}>
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                              <span className="text-sm font-semibold break-words text-indigo-800">{entry.invoiceNumber}</span>
                              <span className="text-sm font-semibold tabular-nums text-slate-900">{formatMoney(entry.total, entry.currency)}</span>
                            </div>
                            <p className="mt-0.5 text-xs break-words text-slate-600">{entry.clientName}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {entry.activities.map((activity) => (
                                <span key={activity} className={`rounded-full px-2 py-0.5 text-xs font-medium ${ACTIVITY[activity].style}`}>
                                  {ACTIVITY[activity].label}
                                </span>
                              ))}
                              <StatusBadge status={entry.status} />
                              <ArrowUpRightIcon aria-hidden="true" className="ml-auto size-3.5 text-indigo-700" />
                            </div>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No invoice activity on this day.</p>}
                </>
              ) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Select a day to see invoice activity.</p>}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
