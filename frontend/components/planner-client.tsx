"use client"

import Link from "next/link"
import { useMemo, useState, useEffect } from "react"
import WeekPicker from "@/components/week-picker"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/components/ui/use-toast"
import { ChevronDown, ChevronUp } from "lucide-react"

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
  invites: { invite_id: number; invitee_email: string; invitee_name: string | null; status: string }[]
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
  const { toast } = useToast()

  useEffect(() => {
    // Beim Öffnen/Schließen Dialog den Invite-Toggle zurücksetzen
    setShowInvites(false)
  }, [selected])

  useEffect(() => {
    if (selectionMode && selectedIds.size === 0) {
      setSelectionMode(false)
    }
  }, [selectionMode, selectedIds])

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
        const allSelected = target.entries.every((entry) => next.has(entry.booking_id))
        if (allSelected) {
          target.entries.forEach((entry) => next.delete(entry.booking_id))
        } else {
          target.entries.forEach((entry) => next.add(entry.booking_id))
        }
      }
      return next
    })
  }

  const selectWeek = () => {
    const allIds = days.flatMap((d) => d.entries.map((e) => e.booking_id))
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
      const canSeePrivate = !isPrivate || entry.owner_id === viewerId || isAdmin
      const title = isPrivate && !canSeePrivate ? "Private Gruppe" : entry.purpose || "Reservierung"
      const mine = entry.owner_id === viewerId
      const blockColors = mine
        ? "border-green-300 bg-green-100 text-green-900"
        : "border-blue-300 bg-blue-50/90 text-blue-900"
      const hoverClass = mine ? "hover:bg-green-200" : "hover:bg-blue-100"
      const overlapping = positioned.filter(
        (p) => p.startMs < endMs && p.endMs > startMs,
      )
      const clusterCols =
        overlapping.length > 0 ? Math.max(...overlapping.map((p) => p.col)) + 1 : 1
      const widthPercent = 100 / Math.max(clusterCols, 1)
      const leftPercent = (col / Math.max(clusterCols, 1)) * 100
      const isSelected = selectedIds.has(entry.booking_id)
      const selectedClasses = `${blockColors} ring-2 ring-blue-500`
      const baseClasses = `${blockColors} ${hoverClass}`

      return (
        <div
          key={`${entry.start_time}-${entry.end_time}-${idx}`}
          onClick={() => {
            if (selectionActive) {
              toggleSelection(entry.booking_id)
            } else {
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
            <Link href={`/rooms/${entry.room.code}`} className="underline" onClick={(e) => e.stopPropagation()}>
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
    setBusy(true)
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(selected.booking_id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancel: true }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(body?.detail || "Stornierung fehlgeschlagen.")
      }
      toast({ title: "Storniert", description: "Die Buchung wurde storniert." })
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

  const handleBulkCancel = async () => {
    if (!selectedIds.size) return
    setConfirmBulkOpen(true)
  }

  const performBulkCancel = async (ids: string[]) => {
    if (!ids.length) {
      setConfirmBulkOpen(false)
      return
    }
    setBusy(true)
    const failed: string[] = []
    for (const id of ids) {
      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cancel: true }),
        })
        if (!res.ok) {
          failed.push(id)
          continue
        }
        setDays((prev) =>
          prev.map((day) => ({
            ...day,
            entries: day.entries.filter((entry) => entry.booking_id !== id),
          })),
        )
      } catch (err) {
        failed.push(id)
      }
    }
    if (failed.length) {
      toast({
        title: "Teilweise fehlgeschlagen",
        description: `${failed.length} Buchung(en) konnten nicht storniert werden.`,
        variant: "destructive",
      })
    } else {
      toast({ title: "Storniert", description: "Ausgewählte Buchungen wurden storniert." })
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
            <div className="overflow-x-auto">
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
              </div>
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
                      return (
                        <div key={invite.invite_id} className="flex items-center justify-between text-xs">
                          <span>
                            {invite.invitee_name || invite.invitee_email} ({invite.invitee_email})
                          </span>
                          <Badge className={statusColor} variant="secondary">
                            {invite.status}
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
                <Button variant="destructive" onClick={handleCancel} disabled={busy}>
                  Stornieren
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmBulkOpen} onOpenChange={(open) => setConfirmBulkOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mehrere Buchungen stornieren</DialogTitle>
            <DialogDescription>
              Möchtest du wirklich {selectedIds.size} Buchung(en) stornieren? Diese Aktion kann nicht rückgängig gemacht
              werden.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmBulkOpen(false)} disabled={busy}>
              Abbrechen
            </Button>
            <Button
              variant="destructive"
              onClick={() => performBulkCancel(Array.from(selectedIds))}
              disabled={busy}
            >
              Stornieren
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
