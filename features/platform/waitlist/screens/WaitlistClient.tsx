'use client'
import { RelativeTime } from '@/features/dashboard/components/RelativeTime';

import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { WAITLIST_LOAD_ERROR } from '../lib/queue-integrity'
import {
  Plus,
  Bell,
  X,
  CalendarPlus,
  RefreshCw,
} from 'lucide-react'
import { fieldLabelClass, inputClass, labelize, pillClass, tableClass, tdClass, thClass, textareaClass } from '../../components/pill'
import {
  getWaitlistQueue,
  joinWaitlist,
  transitionWaitlistEntry,
  type WaitlistQueue,
  type WaitlistQueueEntry,
} from '../actions/waitlist'
import { formatPhone } from '@/features/lib/phone';

const ANY = 'any'

const EMPTY_ENTRY = {
  clientName: '',
  clientPhone: '',
  serviceId: '',
  stylistId: ANY,
  preferredTimeRange: ANY,
  notes: '',
}

function formatTimeAgo(dateString: string): string {
  const date = new Date(dateString)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)

  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`
  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  return `${Math.floor(diffHours / 24)}d ago`
}

export function WaitlistClient({ initialQueue }: { initialQueue: WaitlistQueue; icon?: ReactNode }) {
  const [queue, setQueue] = useState<WaitlistQueue>(initialQueue)
  // The services and stylists last loaded, so Add walk-in stays put with its draft when a refresh fails.
  const [loaded, setLoaded] = useState(initialQueue.status === 'ok' ? initialQueue : null)
  const [refreshing, setRefreshing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [joinError, setJoinError] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [newEntry, setNewEntry] = useState(EMPTY_ENTRY)
  const [submitting, setSubmitting] = useState(false)
  // Kept until the server confirms, so a retry replays the same join request.
  const [joinKey, setJoinKey] = useState<string | null>(null)

  // Polls and manual or post-action refreshes can finish out of order.
  const started = useRef(0)
  const settled = useRef(0)
  const refresh = useCallback(async () => {
    const request = ++started.current
    setRefreshing(true)
    let next: WaitlistQueue
    try {
      next = await getWaitlistQueue()
    } catch {
      next = { status: 'error', message: WAITLIST_LOAD_ERROR }
    }
    // Accept a slow read until a newer one settles, even if another poll has started.
    if (request < settled.current) return
    settled.current = request
    setQueue(next)
    if (next.status === 'ok') setLoaded(next)
    if (request === started.current) setRefreshing(false)
  }, [])

  useEffect(() => {
    const interval = setInterval(refresh, 30000)
    return () => clearInterval(interval)
  }, [refresh])

  // Keyboard focus is dropped when its button or row leaves the list. Put it back on that client, or the nearest one still
  // waiting. The row takes it, not a button, so pressing Enter again does nothing.
  const focusedEntry = useRef<string | null>(null)
  const order = useRef<string[]>([])
  useEffect(() => {
    const before = order.current
    if (queue.status === 'ok') order.current = queue.entries.map((entry) => entry.id)
    const lost = focusedEntry.current
    if (!lost) return
    const active = document.activeElement
    if (active && active !== document.body) {
      if (queue.status === 'ok' && !active.closest('tbody')) focusedEntry.current = null
      return
    }
    if (queue.status === 'error') {
      document.getElementById('waitlist-retry')?.focus()
      return
    }
    const at = before.indexOf(lost)
    const next = [lost, ...before.slice(at + 1), ...before.slice(0, Math.max(at, 0)).reverse()].find((id) => order.current.includes(id))
    if (!next) focusedEntry.current = null
    document.getElementById(next ? `waitlist-${next}` : 'wait-order')?.focus()
  }, [queue])

  const handleAddEntry = async () => {
    if (!newEntry.clientName.trim() || !newEntry.serviceId) {
      setJoinError('Client name and service are required.')
      return
    }
    const idempotencyKey = joinKey ?? crypto.randomUUID()
    setJoinKey(idempotencyKey)
    setSubmitting(true)
    setJoinError(null)
    try {
      const result = await joinWaitlist({
        guestName: newEntry.clientName,
        guestPhone: newEntry.clientPhone || null,
        serviceId: newEntry.serviceId,
        preferredStylistId: newEntry.stylistId === ANY ? null : newEntry.stylistId,
        preferredTimeRange: newEntry.preferredTimeRange === ANY ? null : newEntry.preferredTimeRange,
        notes: newEntry.notes || null,
        idempotencyKey,
      })
      if (!result.success) {
        setJoinError(result.error)
        return
      }
      setNewEntry(EMPTY_ENTRY)
      setJoinKey(null)
      setFormOpen(false)
    } catch {
      setJoinError('Connection interrupted. The walk-in may have been added. Add again without changes to check; it will not create a duplicate.')
      return
    } finally {
      // Before the list is reread, so the next walk-in can be typed straight away.
      setSubmitting(false)
    }
    await refresh()
  }

  // Locking the form drops keyboard focus; give it back once the save settles.
  const lastField = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (submitting || !lastField.current) return
    if (document.activeElement === document.body) lastField.current.focus()
  }, [submitting])

  const handleTransition = async (entry: WaitlistQueueEntry, action: 'notify' | 'remove') => {
    if (action === 'remove') {
      // A refresh can move rows under the pointer, so the prompt says whose row was clicked.
      const details = [entry.guestPhone ? formatPhone(entry.guestPhone) : '', entry.service?.name || 'Any service', `Added ${formatTimeAgo(entry.createdAt).toLowerCase()}`]
      if (!confirm(`Remove ${entry.client?.name || entry.guestName || 'Walk-in'} from the waitlist?\n\n${details.filter(Boolean).join(' · ')}`)) return
    }
    setActionError(null)
    try {
      const result = await transitionWaitlistEntry(entry.id, action)
      if (!result.success) setActionError(result.error)
    } catch {
      // A dropped connection doesn't say whether the change was saved; the refresh below shows what was.
      setActionError(`The update for ${entry.client?.name || entry.guestName || 'this walk-in'} could not be confirmed. Check the list before trying again.`)
    }
    await refresh()
  }

  const handleConvertToAppointment = (entry: WaitlistQueueEntry) => {
    // Booking loads another page, and what is typed in Add walk-in exists only on this one. It is not stored: it is a client's contact details.
    if ((Object.keys(EMPTY_ENTRY) as (keyof typeof EMPTY_ENTRY)[]).some((field) => newEntry[field].trim() !== EMPTY_ENTRY[field])) {
      const name = newEntry.clientName.trim() || 'the new walk-in'
      if (!confirm(submitting
        ? `${name} is still being added to the waitlist. Leave before it is confirmed?`
        : `Leave without adding ${name} to the waitlist?\n\nThe details typed in Add walk-in will be lost.`)) {
        // On a phone the form can be closed with the draft still in it.
        setFormOpen(true)
        return
      }
    }
    const params = new URLSearchParams()
    if (entry.service?.id) params.set('service', entry.service.id)
    if (entry.preferredStylists?.[0]?.id) params.set('stylist', entry.preferredStylists[0].id)
    params.set('waitlist', entry.id)
    // A waitlist client is a User; the booking page resolves it to the Client record.
    if (entry.client?.id) params.set('user', entry.client.id)
    else {
      if (entry.guestName) params.set('name', entry.guestName)
      if (entry.guestPhone) params.set('phone', entry.guestPhone)
    }
    window.location.href = `/dashboard/platform/appointments/new?${params.toString()}`
  }

  const unavailable = queue.status === 'error'
  const actionAlert = actionError ? <p role="alert" className="text-sm text-destructive">{actionError}</p> : null
  // An old list is never shown as the current one: clients may have been booked or removed since.
  const { entries, total, truncated } = queue.status === 'ok' ? queue : { entries: [], total: 0, truncated: false }

  const notified = entries.filter((entry) => entry.notifiedAt).length
  const waiting = truncated ? undefined : Math.max(0, total - notified)
  const longestWaiting = entries.find((entry) => entry.status !== 'notified')

  return (
    <div className="grid gap-5">
      <WaitlistHeader
        waiting={waiting}
        meta={entries.length && !truncated ? <span>{notified} notified{longestWaiting ? <> · longest wait <RelativeTime format={() => formatTimeAgo(longestWaiting.createdAt).replace(' ago', '')} /></> : ''}</span> : null}
        actions={<>
          {!unavailable ? <button type="button" onClick={refresh} disabled={refreshing} className={pillClass('quiet')}>
            <RefreshCw className={refreshing ? 'animate-spin' : ''} />{refreshing ? 'Refreshing…' : 'Refresh'}
          </button> : null}
          {loaded ? <button type="button" aria-expanded={formOpen} aria-controls="add-walk-in" onClick={() => setFormOpen((open) => !open)} className={`${pillClass(formOpen ? 'raised' : 'primary')} md:hidden`}>
            {formOpen ? <X /> : <Plus />}{formOpen ? 'Close' : 'Add walk-in'}
          </button> : null}
        </>}
      />

      {queue.status === 'error' ? (
        <section role="alert" className="rounded-[6px] border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <h2 className="text-base font-semibold">Waitlist unavailable</h2>
          <p className="mt-1.5 text-sm opacity-90">{queue.message}</p>
          <div className="mt-4">
            <button id="waitlist-retry" type="button" onClick={refresh} disabled={refreshing} className={pillClass('primary')}><RefreshCw />{refreshing ? 'Retrying…' : 'Retry'}</button>
          </div>
        </section>
      ) : null}
      {unavailable ? actionAlert : null}

      {loaded ? <section id="add-walk-in" aria-labelledby="add-walk-in-title" className={`${formOpen ? 'block' : 'hidden'} min-w-0 overflow-hidden rounded-[6px] border bg-background md:block`}>
        <div className="flex min-h-10 items-center border-b bg-muted/30 px-4 py-1.5"><h2 id="add-walk-in-title" className="text-[13px] font-semibold">Add walk-in</h2></div>
        <form onSubmit={(event) => { event.preventDefault(); void handleAddEntry() }} className="p-4">
          {/* Locked while saving: a success clears these fields, and a retry needs exactly what was sent. */}
          <fieldset disabled={submitting} onFocus={(event) => { lastField.current = event.target }} className="grid min-w-0 gap-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className={fieldLabelClass}>Client name
              <input required value={newEntry.clientName} onChange={(e) => setNewEntry({ ...newEntry, clientName: e.target.value })} className={inputClass} autoComplete="off" />
            </label>
            <label className={fieldLabelClass}>Phone
              <input type="tel" value={newEntry.clientPhone} onChange={(e) => setNewEntry({ ...newEntry, clientPhone: e.target.value })} placeholder="(555) 123-4567" className={inputClass} />
            </label>
            <label className={fieldLabelClass}>Service
              <select required value={newEntry.serviceId} onChange={(e) => setNewEntry({ ...newEntry, serviceId: e.target.value })} className={inputClass}>
                <option value="">Select service</option>
                {loaded.services.map((service) => <option key={service.id} value={service.id}>{service.name}{service.baseDuration ? ` (${service.baseDuration} min)` : ''}</option>)}
              </select>
              {loaded.servicesTruncated ? <span className="font-normal">First {loaded.services.length} active services</span> : null}
            </label>
            <label className={fieldLabelClass}>Preferred stylist
              <select value={newEntry.stylistId} onChange={(e) => setNewEntry({ ...newEntry, stylistId: e.target.value })} className={inputClass}>
                <option value={ANY}>Any available</option>
                {loaded.stylists.map((stylist) => <option key={stylist.id} value={stylist.id}>{stylist.name}{stylist.tier ? ` (${labelize(stylist.tier)})` : ''}</option>)}
              </select>
              {loaded.stylistsTruncated ? <span className="font-normal">First {loaded.stylists.length} active stylists</span> : null}
            </label>
            <label className={fieldLabelClass}>Preferred time
              <select value={newEntry.preferredTimeRange} onChange={(e) => setNewEntry({ ...newEntry, preferredTimeRange: e.target.value })} className={inputClass}>
                <option value={ANY}>Anytime</option>
                <option value="morning">Morning (9am–12pm)</option>
                <option value="afternoon">Afternoon (12pm–5pm)</option>
                <option value="evening">Evening (5pm–8pm)</option>
              </select>
            </label>
          </div>
          <label className={fieldLabelClass}>Notes
            <textarea value={newEntry.notes} onChange={(e) => setNewEntry({ ...newEntry, notes: e.target.value })} rows={2} className={`${textareaClass} min-h-0`} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            {/* Without the list, staff could not see that a client was already added. */}
            <button type="submit" disabled={submitting || unavailable} className={pillClass('primary')}><Plus />{submitting ? 'Adding…' : 'Add to waitlist'}</button>
            {joinError ? <p role="alert" className="text-sm text-destructive">{joinError}</p> : null}
          </div>
          </fieldset>
        </form>
      </section> : null}

      {truncated && (
        <p role="status" className="text-sm text-muted-foreground">
          Showing the {entries.length} longest-waiting of {total} active entries.
        </p>
      )}

      {!unavailable ? <section aria-labelledby="wait-order" className="grid gap-2">
        <h2 id="wait-order" tabIndex={-1} className="text-sm font-semibold">Wait order</h2>
        <div className="min-w-0 relative overflow-x-auto rounded-[6px] border bg-background">
          <table className={tableClass} aria-labelledby="wait-order">
            <thead>
              <tr>
                <th scope="col" className={`${thClass} w-10 text-right`}>#</th>
                <th scope="col" className={thClass}>Client</th>
                <th scope="col" className={`${thClass} hidden md:table-cell`}>Service</th>
                <th scope="col" className={`${thClass} hidden lg:table-cell`}>Preference</th>
                <th scope="col" className={thClass}>Status</th>
                <th scope="col" className={`${thClass} text-right`}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr><td colSpan={6} className={`${tdClass} py-6 text-center text-muted-foreground`}>No one waiting</td></tr>
              ) : entries.map((entry, index) => {
                const preference = [entry.preferredTimeRange ? labelize(entry.preferredTimeRange) : null, entry.preferredStylists.length ? `Prefers ${entry.preferredStylists.map((s) => s.user?.name || 'Stylist').join(', ')}` : null].filter(Boolean).join(' · ')
                return (
                  <tr
                    key={entry.id}
                    id={`waitlist-${entry.id}`}
                    tabIndex={-1}
                    onFocus={() => { focusedEntry.current = entry.id }}
                    // Switching windows also blurs, but leaves the element active.
                    onBlur={(event) => { if (document.activeElement !== event.target) focusedEntry.current = null }}
                    className="hover:bg-muted/20 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  >
                    <td className={`${tdClass} text-right font-semibold tabular-nums`}>{index + 1}</td>
                    <td className={tdClass}>
                      <span className="font-medium">{entry.client?.name || entry.guestName || 'Walk-in'}</span>
                      {entry.guestPhone ? <span className="block text-xs tabular-nums text-muted-foreground">{formatPhone(entry.guestPhone)}</span> : null}
                      <span className="block text-xs text-muted-foreground md:hidden">{entry.service?.name || 'Any service'}</span>
                      {entry.notes ? <span className="mt-0.5 block text-xs text-muted-foreground">Note: {entry.notes}</span> : null}
                    </td>
                    <td className={`${tdClass} hidden md:table-cell`}>{entry.service?.name || 'Any service'}</td>
                    <td className={`${tdClass} hidden text-muted-foreground lg:table-cell`}>{preference || 'Any'}</td>
                    <td className={tdClass}>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium">
                        <span aria-hidden="true" className={`inline-block size-2 rounded-full ${entry.notifiedAt ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        {entry.notifiedAt ? 'Notified' : 'Waiting'}
                      </span>
                      <span className="block text-xs tabular-nums text-muted-foreground"><RelativeTime format={() => formatTimeAgo(entry.createdAt)} /></span>
                    </td>
                    <td className={`${tdClass} text-right`}>
                      <div className="inline-flex flex-wrap justify-end gap-1.5" role="group" aria-label="Waitlist entry actions">
                        <button type="button" onClick={() => handleConvertToAppointment(entry)} className={pillClass('primary', 'sm')}><CalendarPlus />Book</button>
                        {!entry.notifiedAt ? <button type="button" onClick={() => handleTransition(entry, 'notify')} className={pillClass('raised', 'sm')}><Bell />Mark notified</button> : null}
                        <button type="button" aria-label="Remove from waitlist" onClick={() => handleTransition(entry, 'remove')} className={pillClass('quiet', 'sm')}><X /></button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {actionAlert}
      </section> : null}
    </div>
  )
}

function WaitlistHeader({ waiting, meta, actions }: { waiting?: number; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-xl font-semibold tracking-tight md:text-[1.375rem]">Walk-in waitlist</h1>
          {waiting ? (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-muted-foreground">
              <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full bg-amber-500" />
              {waiting} waiting
            </span>
          ) : null}
        </div>
        {meta ? <div className="mt-1 text-sm text-muted-foreground">{meta}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div> : null}
    </header>
  )
}
