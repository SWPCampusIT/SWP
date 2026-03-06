"use client"

import Link from "next/link"
import { useMemo, useState, useEffect } from "react"
import WeekPicker from "@/components/week-picker"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/components/ui/use-toast"
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react"

type PlannerEntry = {
  booking_id: string
  room: {
    code: string
    name: string | null
    building_code: string
    floor: number
  }
  start_time: string
  end_time: string
  purpose: string
  description: string | null
  group_type: string
  max_participants: number
  confirmed_participants: number
  status: string
  participant_status: string | null
  owner_id: number
  owner_name?: string | null
  invites: {
    invite_id: number
    invitee_email: string
    invitee_name: string | null
    status: string
    recurring_note?: string | null
  }[]
  recurrence_id?: string | null
  recurrence_end?: string | null
}

type PlannerDay = {
  date: string
  label: string
  entries: PlannerEntry[]
}

type Props = {
  weekStartIso: string
  prevWeekIso: string
  nextWeekIso: string
  plannerDays: PlannerDay[]
  viewerId: number
  isAdmin: boolean
}

export default function PlannerClient({
  weekStartIso,
  prevWeekIso,
  nextWeekIso,
  plannerDays,
  viewerId,
  isAdmin,
}: Props) {
  const [selected, setSelected] = useState<PlannerEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [showInvites, setShowInvites] = useState(false)
  const [days, setDays] = useState<PlannerDay[]>(plannerDays)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [selectionMode, setSelectionMode] = useState(false)
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false)
  const [cancelSeriesBulk, setCancelSeriesBulk] = useState(false)
  const [cancelSeriesLoading, setCancelSeriesLoading] = useState(false)
  const [confirmSeries, setConfirmSeries] = useState<string | null>(null)
  const [confirmSingle, setConfirmSingle] = useState<{ booking: PlannerEntry; inviteeLeave: boolean } | null>(null)
  const { toast } = useToast()

  const weekStartDate = new Date(`${weekStartIso}T00:00:00`)
  const weekEndDate = new Date(weekStartDate)
  weekEndDate.setDate(weekEndDate.getDate() + 7)

  const rebuildDays = (entries: PlannerEntry[]) =>
    Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(weekStartDate)
      d.setDate(d.getDate() + idx)
      const iso = d.toISOString().slice(0, 10)
      const label = new Intl.DateTimeFormat("de-DE", {
        weekday: "long",
        day: "2-digit",
        month: "2-digit",
      }).format(d)
      const dayEntries = entries.filter((e) => e.start_time.slice(0, 10) === iso)
      return { date: iso, label, entries: dayEntries }
    })

  useEffect(() => {
    const cleaned = plannerDays.map((day) => ({
      ...day,
      entries: day.entries.filter(
        (e) => (isAdmin ? true : e.owner_id === viewerId || e.participant_status === "accepted"),
      ),
    }))
    setDays(cleaned)
    setSelected(null)
    setSelectedIds(new Set())
    setSelectionMode(false)
  }, [plannerDays, viewerId, isAdmin])

  useEffect(() => {
    const handleRemoved = (event: Event) => {
      const detail = (event as CustomEvent).detail || {}
      const { bookingId, recurrenceId } = detail
      setDays((prev) =>
        prev.map((day) => ({
          ...day,
          entries: day.entries.filter((entry) => {
            if (recurrenceId) {
              return entry.recurrence_id !== recurrenceId
            }
            return entry.booking_id !== bookingId
          }),
        })),
      )
    }
    window.addEventListener("planner:booking-removed", handleRemoved)
    window.addEventListener("planner:series-removed", handleRemoved)
    return () => {
      window.removeEventListener("planner:booking-removed", handleRemoved)
      window.removeEventListener("planner:series-removed", handleRemoved)
    }
  }, [])

  useEffect(() => {
    // Beim Öffnen/Schließen Dialog den Invite-Toggle zurücksetzen
    setShowInvites(false)
  }, [selected])

  useEffect(() => {
    if (selectionMode && selectedIds.size === 0) {
      setSelectionMode(false)
    }
  }, [selectionMode, selectedIds])

  useEffect(() => {
    const refreshFromServer = async () => {
      try {
        const res = await fetch("/api/bookings?include_invites=true", {
          cache: "no-store",
          credentials: "include",
        })
        const payload = await res.json().catch(() => null)
        if (!res.ok || !Array.isArray(payload?.bookings)) return
        const CANCELLED = new Set(["cancelled", "rejected"])
        const entries = (payload.bookings as PlannerEntry[])
          .filter((b) => !CANCELLED.has((b.status || "").toLowerCase()))
          .filter((b) =>
            isAdmin ? true : b.owner_id === viewerId || b.participant_status === "accepted",
          )
          .filter((b) => {
            const start = new Date(b.start_time)
            return start >= weekStartDate && start < weekEndDate
          })
        setDays(rebuildDays(entries))
        setSelected(null)
        setSelectedIds(new Set())
        setSelectionMode(false)
      } catch {
        // still leave current state
      }
    }
    window.addEventListener("booking:data-changed", refreshFromServer)
    return () => {
      window.removeEventListener("booking:data-changed", refreshFromServer)
    }
  }, [weekStartDate, weekEndDate, viewerId, isAdmin])

  const DAY_START_HOUR = 6
  const DAY_END_HOUR = 21
  const TOTAL_HOURS = Math.max(DAY_END_HOUR - DAY_START_HOUR, 1)
  const HOUR_BLOCK_PX = 48
  const calendarRows = useMemo(() => Array.from({ length: TOTAL_HOURS }, (_, index) => DAY_START_HOUR + index), [])
  const calendarHeight = TOTAL_HOURS * HOUR_BLOCK_PX
  const timelineStartMinutes = DAY_START_HOUR * 60
  const timelineTotalMinutes = TOTAL_HOURS * 60
  const pxPerMinute = HOUR_BLOCK_PX / 60
  const MIN_BLOCK_MINUTES = 30

  const formatTime = (date: Date) => new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(date)

  const selectDay = (isoDate: string) => {
    setSelectionMode(true)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      const target = days.find((d) => d.date === isoDate)
      if (target) {
        const futureEntries = target.entries.filter((entry) => new Date(entry.end_time).getTime() >= nowMs)
        const allSelected = futureEntries.length > 0 && futureEntries.every((entry) => next.has(entry.booking_id))
        futureEntries.forEach((entry) => {
          if (allSelected) next.delete(entry.booking_id)
          else next.add(entry.booking_id)
        })
      }
      return next
    })
  }

  const selectWeek = () => {
    const allIds = days
      .flatMap((d) => d.entries)
      .filter((e) => new Date(e.end_time).getTime() >= nowMs)
      .map((e) => e.booking_id)
    const alreadyAllSelected = allIds.every((id) => selectedIds.has(id))
    if (alreadyAllSelected) {
      setSelectedIds(new Set())
      setSelectionMode(false)
    } else {
      setSelectionMode(true)
      setSelectedIds(new Set(allIds))
    }
  }

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const nowMs = Date.now()

  const renderDayEntries = (dayEntries: PlannerEntry[]) => {
    if (!dayEntries.length) return null
    // Overlap-aware column assignment
    const sorted = [...dayEntries].sort(
      (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime(),
    )
    const columnEndTimes: number[] = []
    const positioned = sorted.map((entry) => {
      const startMs = new Date(entry.start_time).getTime()
      const endMs = new Date(entry.end_time).getTime()
      let col = 0
      while (col < columnEndTimes.length && columnEndTimes[col] > startMs) {
        col += 1
      }
      if (col === columnEndTimes.length) {
        columnEndTimes.push(endMs)
      } else {
        columnEndTimes[col] = endMs
      }
      return { entry, col, startMs, endMs }
    })
    const selectionActive = selectionMode

    return positioned.map(({ entry, col, startMs, endMs }, idx) => {
      const start = new Date(entry.start_time)
      const end = new Date(entry.end_time)
      const isPast = end.getTime() < nowMs
      const startMinutes = start.getHours() * 60 + start.getMinutes()
      const normalizedStart = Math.max(startMinutes - timelineStartMinutes, 0)
      const rawDuration = Math.max((end.getTime() - start.getTime()) / 60000, MIN_BLOCK_MINUTES)
      const remainingMinutes = timelineTotalMinutes - normalizedStart
      if (remainingMinutes <= 0) return null
      const durationMinutes = Math.min(rawDuration, remainingMinutes)
      const topPx = normalizedStart * pxPerMinute
      const heightPx = Math.min(
        durationMinutes * pxPerMinute,
        Math.max(calendarHeight - topPx, pxPerMinute * MIN_BLOCK_MINUTES),
      )

      const isPrivate = entry.group_type === "private"
      const isParticipant = entry.participant_status === "accepted"
      const canSeePrivate = !isPrivate || entry.owner_id === viewerId || isAdmin || isParticipant
      const title = isPrivate && !canSeePrivate ? "Private Gruppe" : entry.purpose || "Reservierung"
      const mine = entry.owner_id === viewerId
      const participant = isParticipant
      const blockColors = mine || participant
        ? "border-green-300 bg-green-100 text-green-900"
        : "border-blue-300 bg-blue-50/90 text-blue-900"
      const hoverClass = mine || participant ? "hover:bg-green-200" : "hover:bg-blue-100"
      const overlapping = positioned.filter(
        (p) => p.startMs < endMs && p.endMs > startMs,
      )
      const clusterCols =
        overlapping.length > 0 ? Math.max(...overlapping.map((p) => p.col)) + 1 : 1
      const widthPercent = 100 / Math.max(clusterCols, 1)
      const leftPercent = (col / Math.max(clusterCols, 1)) * 100
      const isSelected = selectedIds.has(entry.booking_id)
      const selectedClasses = `${blockColors} ring-2 ring-blue-500 ${isPast ? "opacity-60" : ""}`
      const baseClasses = `${blockColors} ${hoverClass} ${isPast ? "opacity-60" : ""}`

      return (
        <div
          key={`${entry.start_time}-${entry.end_time}-${idx}`}
          onClick={() => {
            if (selectionActive && !isPast) {
              toggleSelection(entry.booking_id)
            } else if (!selectionActive) {
              setSelected(entry)
            }
          }}
          className={`absolute left-1 right-1 flex h-full flex-col items-start justify-start gap-0.5 overflow-hidden rounded-md border p-1.5 text-left text-[9px] leading-tight shadow-sm cursor-pointer ${
            isSelected ? selectedClasses : baseClasses
          }`}
          style={{
            top: `${topPx}px`,
            height: `${heightPx}px`,
            width: `calc(${widthPercent}% - 4px)`,
            left: `calc(${leftPercent}% + 2px)`,
          }}
        >
          <div className="flex items-center gap-1">
            <p className="font-semibold truncate text-[9px]">{title}</p>
            {entry.group_type === "private" && (
              <span className="rounded bg-neutral-200 px-1 text-[8px] font-semibold uppercase text-neutral-800">
                Privat
              </span>
            )}
          </div>
          <p className="text-blue-800 text-[8px]">
            {formatTime(start)} – {formatTime(end)}
          </p>
          <div className="flex w-full items-center gap-2 text-[9px] font-semibold text-blue-800">
            <Link
              href={`/rooms/${entry.room.code}`}
              className="underline text-blue-800"
              onClick={(e) => e.stopPropagation()}
            >
              {entry.room.code}
            </Link>
            <div className="flex-1" />
          </div>
        </div>
      )
    })
  }

  const weekStart = new Date(weekStartIso)
  const weekLabelStart = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    weekStart,
  )
  const weekLabelEnd = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000),
  )

  const handleCancel = async () => {
    if (!selected) return
    if (new Date(selected.end_time).getTime() < nowMs) {
      toast({ title: "Hinweis", description: "Vergangene Buchungen können nicht mehr storniert werden." })
      return
    }
    const isInvitee = Boolean(selected.participant_status && selected.owner_id !== viewerId)
    if (!confirmSingle) {
      setConfirmSingle({ booking: selected, inviteeLeave: isInvitee })
      return
    }
    setConfirmSingle(null)
    setBusy(true)
    try {
      const res = await fetch(
        isInvitee
          ? `/api/bookings/${encodeURIComponent(selected.booking_id)}/leave`
          : `/api/bookings/${encodeURIComponent(selected.booking_id)}`,
        {
          method: isInvitee ? "POST" : "PATCH",
          headers: isInvitee ? {} : { "Content-Type": "application/json" },
          body: isInvitee ? undefined : JSON.stringify({ cancel: true }),
        },
      )
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(body?.detail || "Stornierung fehlgeschlagen.")
      }
      toast({ title: "Buchung storniert" })
      setDays((prev) =>
        prev.map((day) => ({
          ...day,
          entries: day.entries.filter((entry) => entry.booking_id !== selected.booking_id),
        })),
      )
      setSelected(null)
      setSelectedIds((prev) => {
        const next = new Set(prev)
        next.delete(selected.booking_id)
        return next
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : "Stornierung fehlgeschlagen."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setBusy(false)
    }
  }

  const handleLeaveSeries = async (recurrenceId: string) => {
    setBusy(true)
    // Hole alle Buchungen (inkl. Einladungen) und filtere die Serie, damit auch Termine außerhalb der aktuellen Woche verlassen werden.
    let seriesEntries =
      days.flatMap((d) => d.entries).filter((e) => e.recurrence_id === recurrenceId)
    try {
      const res = await fetch("/api/bookings?include_invites=true", { cache: "no-store" })
      if (res.ok) {
        const data = await res.json().catch(() => null)
        const all = Array.isArray(data?.bookings) ? data.bookings : []
        seriesEntries = all.filter((entry: any) => entry.recurrence_id === recurrenceId)
      }
    } catch {
      // Wenn der Fetch fehlschlägt, nutze nur die aktuell bekannten Einträge.
    }
    const failed: string[] = []
    for (const entry of seriesEntries) {
      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(entry.booking_id)}/leave`, { method: "POST" })
        if (!res.ok) failed.push(entry.booking_id)
      } catch {
        failed.push(entry.booking_id)
      }
    }
    if (failed.length === seriesEntries.length) {
      toast({ title: "Fehler", description: "Serie konnte nicht storniert werden.", variant: "destructive" })
    } else {
      toast({ title: "Serie storniert" })
      setDays((prev) =>
        prev.map((day) => ({
          ...day,
          entries: day.entries.filter((entry) => entry.recurrence_id !== recurrenceId),
        })),
      )
      setSelected(null)
      setSelectedIds(new Set())
    }
    setBusy(false)
  }

  const confirmAndCancelSeries = async () => {
    if (!confirmSeries) return
    const recId = confirmSeries
    setConfirmBulkOpen(false)
    setConfirmSeries(null)
    setCancelSeriesLoading(true)
    try {
      const seriesEntries = days.flatMap((d) => d.entries).filter((e) => e.recurrence_id === recId)
      const inviteeSeries = seriesEntries.some((e) => e.participant_status && e.owner_id !== viewerId)
      if (inviteeSeries) {
        await handleLeaveSeries(recId)
      } else {
        const ownerBookingId =
          seriesEntries.find((e) => e.owner_id === viewerId)?.booking_id ||
          selected?.booking_id ||
          seriesEntries[0]?.booking_id
        if (!ownerBookingId) {
          throw new Error("Keine passende Buchung für Serien-Storno gefunden.")
        }
        const res = await fetch(`/api/bookings/${encodeURIComponent(ownerBookingId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cancel: true, cancel_series: true }),
        })
        const body = await res.json().catch(() => null)
        if (!res.ok) {
          throw new Error(body?.detail || "Serie konnte nicht storniert werden.")
        }
        toast({ title: "Serie storniert" })
        setDays((prev) =>
          prev.map((day) => ({
            ...day,
            entries: day.entries.filter((entry) => entry.recurrence_id !== recId),
          })),
        )
        setSelected(null)
        setSelectedIds(new Set())
        setSelectionMode(false)
      }
    } catch (err) {
      toast({
        title: "Fehler",
        description: err instanceof Error ? err.message : "Serie konnte nicht storniert werden.",
        variant: "destructive",
      })
    } finally {
      setCancelSeriesLoading(false)
      setConfirmSeries(null)
    }
  }
  const handleBulkCancel = async () => {
    if (!selectedIds.size) return
    setCancelSeriesBulk(false)
    setConfirmBulkOpen(true)
  }

  const performBulkCancel = async (ids: string[], cancelSeriesForRecurring: boolean) => {
    if (!ids.length) {
      setConfirmBulkOpen(false)
      return
    }
    setBusy(true)
    const failed: string[] = []
    let allEntries = days.flatMap((d) => d.entries)
    const byId = new Map(allEntries.map((e) => [e.booking_id, e]))
    if (cancelSeriesForRecurring) {
      try {
        const res = await fetch("/api/bookings?include_invites=true", { cache: "no-store" })
        if (res.ok) {
          const data = await res.json().catch(() => null)
          if (Array.isArray(data?.bookings)) {
            allEntries = data.bookings
            allEntries.forEach((entry: any) => byId.set(entry.booking_id, entry))
          }
        }
      } catch {
        // fallback auf lokale Einträge
      }
    }
    const processedSeries = new Set<string>()

    const tasks: { id: string; cancelSeries: boolean; inviteeLeave: boolean; recurrenceId?: string | null }[] = []
    const added = new Set<string>()
    for (const id of ids) {
      const entry = byId.get(id)
      if (!entry) continue
      const isPast = new Date(entry.end_time).getTime() < nowMs
      if (isPast) {
        failed.push(id)
        continue
      }
      if (cancelSeriesForRecurring && entry.recurrence_id) {
        if (processedSeries.has(entry.recurrence_id)) continue
        processedSeries.add(entry.recurrence_id)
        const isInvitee = Boolean(entry.participant_status && entry.owner_id !== viewerId)
        if (isInvitee) {
          const seriesEntries = allEntries.filter(
            (e: any) => e.recurrence_id === entry.recurrence_id && e.participant_status,
          )
          for (const se of seriesEntries) {
            if (added.has(se.booking_id)) continue
            added.add(se.booking_id)
            tasks.push({
              id: se.booking_id,
              cancelSeries: false,
              inviteeLeave: true,
              recurrenceId: entry.recurrence_id,
            })
          }
        } else {
          if (added.has(id)) continue
          added.add(id)
          tasks.push({
            id,
            cancelSeries: true,
            inviteeLeave: false,
            recurrenceId: entry.recurrence_id,
          })
        }
      } else {
        if (added.has(id)) continue
        added.add(id)
        tasks.push({
          id,
          cancelSeries: false,
          inviteeLeave: Boolean(entry.participant_status && entry.owner_id !== viewerId),
          recurrenceId: entry.recurrence_id,
        })
      }
    }

    for (const task of tasks) {
      try {
        const res = await fetch(
          task.inviteeLeave
            ? `/api/bookings/${encodeURIComponent(task.id)}/leave`
            : `/api/bookings/${encodeURIComponent(task.id)}`,
          {
            method: task.inviteeLeave ? "POST" : "PATCH",
            headers: task.inviteeLeave ? {} : { "Content-Type": "application/json" },
            body: task.inviteeLeave ? undefined : JSON.stringify({ cancel: true, cancel_series: task.cancelSeries }),
          },
        )
        if (!res.ok) {
          failed.push(task.id)
          continue
        }
        setDays((prev) =>
          prev.map((day) => {
            if ((task.cancelSeries || (cancelSeriesForRecurring && task.inviteeLeave)) && task.recurrenceId) {
              return {
                ...day,
                entries: day.entries.filter((entryDay) => entryDay.recurrence_id !== task.recurrenceId),
              }
            }
            return {
              ...day,
              entries: day.entries.filter((entry) => entry.booking_id !== task.id),
            }
          }),
        )
      } catch (err) {
        failed.push(task.id)
      }
    }
    if (failed.length) {
      toast({
        title: "Teilweise fehlgeschlagen",
        description: `${failed.length} Buchung(en) konnten nicht storniert werden.`,
        variant: "destructive",
      })
    } else {
      toast({ title: "Buchungen storniert" })
    }
    setSelectedIds(new Set())
    setConfirmBulkOpen(false)
    setBusy(false)
  }

  return (
    <>
      <Card className="scroll-mt-24" id="planner">
        <CardHeader>
          <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[1fr_auto_auto] lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <CardTitle>Wochenplaner</CardTitle>
                <WeekPicker
                  roomCode="planner"
                  targetPath="/planner"
                  initialStartDateISO={weekStartIso}
                  hash="#planner"
                />
              </div>
              <CardDescription>
                {weekLabelStart} – {weekLabelEnd}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-end text-sm">
              <Link href={`/planner?start_date=${prevWeekIso}#planner`} className="text-blue-600 hover:underline">
                ← Vorige Woche
              </Link>
              <Link href={`/planner?start_date=${nextWeekIso}#planner`} className="text-blue-600 hover:underline">
                Nächste Woche →
              </Link>
              <div className="flex flex-col">
                <Link
                  href="/planner#planner"
                  className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-blue-700 hover:bg-blue-100"
                >
                  Aktuelle Woche
                </Link>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-center text-sm">
              <Button
                variant="destructive"
                size="sm"
                disabled={!selectedIds.size || busy || !selectionMode}
                onClick={handleBulkCancel}
              >
                Ausgewählte stornieren
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="overflow-x-auto overflow-y-hidden">
              <div className="min-w-[1100px]">
                <div className="grid grid-cols-[90px_repeat(7,minmax(0,1fr))] rounded-t-lg border border-b-0 bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <div className="px-2 py-3 text-center flex flex-col items-center gap-1">
                    <span>Zeit</span>
                    <button
                      type="button"
                      className="text-[10px] text-blue-700 underline"
                      onClick={selectWeek}
                    >
                      Woche auswählen
                    </button>
                  </div>
                  {days.map((day) => (
                    <div key={`${day.date}-header`} className="px-2 py-3 text-center text-foreground">
                      <div className="text-xs font-semibold">{day.label}</div>
                      {day.entries.length > 0 && (
                        <button
                          type="button"
                          className="mt-1 text-[10px] text-blue-700 underline"
                          onClick={() => selectDay(day.date)}
                        >
                          Tag auswählen
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div
                  className="grid grid-cols-[90px_repeat(7,minmax(0,1fr))] rounded-b-lg border bg-background"
                  style={{ height: `${calendarHeight}px` }}
                >
                  <div className="relative border-r bg-muted/30">
                    {calendarRows.map((hour) => (
                      <div
                        key={`hour-${hour}`}
                        className="flex h-12 items-start justify-end pr-2 text-[11px] text-muted-foreground"
                      >
                        <span>{String(hour).padStart(2, "0")}:00</span>
                      </div>
                    ))}
                  </div>
                  {days.map((day) => (
                    <div
                      key={`${day.date}-column`}
                      className="relative border-l border-muted-foreground/20 bg-background"
                    >
                      <div className="absolute inset-0 pointer-events-none">
                        {calendarRows.map((hour) => (
                          <div key={`${day.date}-grid-${hour}`} className="h-12 border-t border-dashed border-muted-foreground/20" />
                        ))}
                      </div>
                      <div className="relative h-full">{renderDayEntries(day.entries)}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {days.every((d) => d.entries.length === 0) && (
              <div className="text-sm text-muted-foreground">Keine Buchungen in dieser Woche.</div>
            )}
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Buchungsdetails</DialogTitle>
            <DialogDescription>Informationen zu deiner Buchung</DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Raum</span>
                <Link href={`/rooms/${selected.room.code}`} className="text-blue-700 underline">
                  {selected.room.code}
                </Link>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold">Organisator</span>
                <span className="text-sm text-muted-foreground">
                  {selected.owner_name || "Unbekannt"}
                </span>
              </div>
              {new Date(selected.end_time).getTime() < nowMs && (
                <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Vergangene Buchungen können nicht mehr bearbeitet werden.
                </div>
              )}
              <div>
                <p className="text-muted-foreground text-xs">Zeitraum</p>
                <p>
                  {formatTime(new Date(selected.start_time))} – {formatTime(new Date(selected.end_time))}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Verwendungszweck</p>
                <p className="font-semibold">{selected.purpose || "Kein Zweck angegeben"}</p>
              </div>
              {selected.description && (
                <div>
                  <p className="text-muted-foreground text-xs">Beschreibung</p>
                  <p>{selected.description}</p>
                </div>
              )}
              <div className="flex items-center gap-4">
                <div>
                  <p className="text-muted-foreground text-xs">Gruppentyp</p>
                  <p className="font-semibold capitalize">{selected.group_type}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Kapazität</p>
                  <p className="font-semibold">
                    {selected.confirmed_participants}/{selected.max_participants} bestätigt
                  </p>
                </div>
              </div>
              {selected.recurrence_id && (
                <div className="flex items-center justify-between">
                  <span className="text-sm text-blue-800">
                    Serienbuchung bis{" "}
                    {selected.recurrence_end
                      ? new Date(selected.recurrence_end).toLocaleDateString("de-DE")
                      : "Ende nicht definiert"}
                  </span>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={cancelSeriesLoading}
                    onClick={async () => {
                      if (selected.recurrence_id) {
                        setConfirmBulkOpen(false)
                        setConfirmSeries(selected.recurrence_id)
                      }
                    }}
                  >
                    Serie stornieren
                  </Button>
                </div>
              )}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-muted-foreground text-xs">Teilnehmer</p>
                    <p className="font-semibold">
                      {selected.confirmed_participants}/{selected.max_participants} bestätigt
                    </p>
                  </div>
                  {selected.invites?.length ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs"
                      onClick={() => setShowInvites((prev) => !prev)}
                    >
                      {showInvites ? (
                        <>
                          <ChevronUp className="h-3 w-3 mr-1" /> Liste verbergen
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3 w-3 mr-1" /> Liste anzeigen
                        </>
                      )}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Keine Einladungen</span>
                  )}
                </div>
                {showInvites && selected.invites?.length ? (
                  <div className="space-y-1 rounded border p-2 max-h-52 overflow-y-auto">
                    {selected.invites.map((invite) => {
                      const statusColor =
                        invite.status === "accepted"
                          ? "bg-green-50 text-green-700"
                          : invite.status === "pending"
                            ? "bg-blue-50 text-blue-700"
                            : "bg-red-50 text-red-700"
                      const statusLabel =
                        invite.status === "accepted"
                          ? "Bestätigt"
                          : invite.status === "pending"
                            ? "Ausstehend"
                            : "Abgelehnt"
                      return (
                        <div key={invite.invite_id} className="flex items-center justify-between text-xs">
                          <div className="flex flex-col">
                            <span>
                              {invite.invitee_name ? `${invite.invitee_name} (${invite.invitee_email})` : invite.invitee_email}
                            </span>
                          </div>
                          <Badge className={statusColor} variant="secondary">
                            {statusLabel}
                          </Badge>
                        </div>
                      )
                    })}
                  </div>
                ) : null}
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Status</p>
                <p className="font-semibold">{selected.status}</p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setSelected(null)} disabled={busy}>
                  Schließen
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleCancel}
                  disabled={busy || new Date(selected.end_time).getTime() < nowMs}
                >
                  Stornieren
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmBulkOpen} onOpenChange={(open) => !busy && setConfirmBulkOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mehrere Buchungen stornieren</DialogTitle>
            <DialogDescription>
              Möchtest du wirklich {selectedIds.size} Buchung(en) stornieren? Diese Aktion kann nicht rückgängig gemacht
              werden.
            </DialogDescription>
          </DialogHeader>
          {(() => {
            const allEntries = days.flatMap((d) => d.entries)
            const hasSeries = Array.from(selectedIds).some((id) => {
              const entry = allEntries.find((e) => e.booking_id === id)
              return entry?.recurrence_id
            })
            return hasSeries ? (
              <div className="rounded-md border p-2 text-xs space-y-2">
                <p className="font-semibold text-blue-800">Serien erkannt</p>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={cancelSeriesBulk}
                    onChange={(e) => setCancelSeriesBulk(e.target.checked)}
                  />
                  Ganze Serie stornieren, falls vorhanden (sonst nur ausgewählte Termine).
                </label>
              </div>
            ) : null
          })()}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmBulkOpen(false)} disabled={busy}>
              Abbrechen
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (cancelSeriesBulk) {
                  const allEntries = days.flatMap((d) => d.entries)
                  const seriesId = Array.from(selectedIds)
                    .map((id) => allEntries.find((e) => e.booking_id === id)?.recurrence_id)
                    .find((rec) => rec)
                  if (seriesId) {
                    setConfirmSeries(seriesId)
                    return
                  }
                }
                setConfirmBulkOpen(false)
                performBulkCancel(Array.from(selectedIds), false)
              }}
              disabled={busy}
            >
              Stornieren
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmSeries} onOpenChange={(open) => !open && setConfirmSeries(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Serie stornieren</DialogTitle>
            <DialogDescription>
              Möchtest du diese gesamte Serie wirklich stornieren? Diese Aktion kann nicht rückgängig gemacht werden.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmSeries(null)} disabled={cancelSeriesLoading}>
              Abbrechen
            </Button>
            <Button variant="destructive" onClick={confirmAndCancelSeries} disabled={cancelSeriesLoading}>
              {cancelSeriesLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Serie stornieren"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmSingle} onOpenChange={(open) => !open && setConfirmSingle(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Buchung stornieren</DialogTitle>
            <DialogDescription>
              Möchtest du diese Buchung wirklich stornieren? Diese Aktion kann nicht rückgängig gemacht werden.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmSingle(null)} disabled={busy}>
              Abbrechen
            </Button>
            <Button variant="destructive" onClick={handleCancel} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Stornieren"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
