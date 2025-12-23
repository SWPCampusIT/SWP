"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { MapPin, Users, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import { useSearchParams } from "next/navigation"

type RoomInfo = {
  code: string
  building_code: string
  floor: number
  name: string | null
}

type BookingInvite = {
  invite_id: number
  invitee_email: string
  invitee_name: string | null
  status: string
  recurrence_id?: string | null
  recurrence_end?: string | null
  recurring_note?: string | null
}

type BookingItem = {
  booking_id: string
  room: RoomInfo
  start_time: string
  end_time: string
  purpose: string
  description: string | null
  group_type: string
  max_participants: number
  confirmed_participants: number
  status: string
  invites: BookingInvite[]
  owner_id: number
  owner_name?: string | null
  participant_status?: string | null
  recurrence_id?: string | null
  recurrence_end?: string | null
}

type MeInfo = {
  id: number
  roles: string[]
}

type EditFormState = {
  start: string
  end: string
  purpose: string
  description: string
  groupType: string
  maxGuests: number
  cancel: boolean
}

const PRIVILEGED_ROLES = new Set(["admin", "faculty", "prof"])

const BOOKING_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  confirmed: { label: "Bestätigt", color: "bg-green-50 text-green-700" },
  cancelled: { label: "Storniert", color: "bg-red-50 text-red-700" },
  rejected: { label: "Abgelehnt", color: "bg-red-50 text-red-700" },
  requested: { label: "Ausstehend", color: "bg-blue-50 text-blue-700" },
}

const INVITE_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: "Ausstehend", color: "bg-blue-50 text-blue-700" },
  accepted: { label: "Bestätigt", color: "bg-green-50 text-green-700" },
  cancelled: { label: "Abgelehnt", color: "bg-red-50 text-red-700" },
}

export default function BookingsPage() {
  const [bookings, setBookings] = useState<BookingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [me, setMe] = useState<MeInfo | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailBooking, setDetailBooking] = useState<BookingItem | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [editForm, setEditForm] = useState<EditFormState | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [cancelLoading, setCancelLoading] = useState<string | null>(null)
  const [leaveLoading, setLeaveLoading] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState<null | { type: "single" | "series"; booking: BookingItem }>(null)
  const [leaveSeriesLoading, setLeaveSeriesLoading] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState<null | { booking: BookingItem; series: boolean }>(null)
  const { toast } = useToast()
  const searchParams = useSearchParams()

  useEffect(() => {
    let cancelled = false

    const loadData = async () => {
      setLoading(true)
      try {
        const meRes = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" })
        if (cancelled) {
          return
        }
        if (!meRes.ok) {
          setMe(null)
          setBookings([])
          setError("Bitte melde dich an, um deine Buchungen zu sehen.")
          setLoading(false)
          return
        }
        const mePayload = await meRes.json()
        setMe({ id: mePayload.id, roles: mePayload.roles ?? [] })

        const bookingsRes = await fetch("/api/bookings?include_invites=true", {
          cache: "no-store",
          credentials: "include",
        })
        if (!bookingsRes.ok) {
          const body = await bookingsRes.json().catch(() => null)
          throw new Error(body?.detail || "Buchungen konnten nicht geladen werden.")
        }
        const data = await bookingsRes.json()
        const filtered = (data?.bookings ?? []).filter((b: BookingItem) => {
          const isOwner = b.owner_id === mePayload.id
          if (isOwner) return true
          if (!b.participant_status) return false
          return ["accepted", "pending"].includes(b.participant_status)
        })
        setBookings(filtered)
        setError(null)
      } catch (err) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : "Buchungen konnten nicht geladen werden."
          setError(message)
          setBookings([])
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadData()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const openId = searchParams?.get("open")
    if (!openId || !bookings.length) return
    const target = bookings.find((b) => b.booking_id === openId)
    if (target) {
      setDetailBooking(target)
      setDetailOpen(true)
    }
  }, [searchParams, bookings])

  const now = Date.now()
  const upcomingBookings = useMemo(() => {
    return bookings.filter((booking) => {
      const isOwner = me ? booking.owner_id === me.id : false
      const endTime = new Date(booking.end_time).getTime()
      if (endTime < now) {
        return false
      }
      if (isOwner) {
        return booking.status !== "cancelled" && booking.status !== "rejected"
      }
      if (booking.participant_status) {
        return ["pending", "accepted"].includes(booking.participant_status)
      }
      return true
    })
  }, [bookings, me, now])

  const pastBookings = useMemo(() => {
    return bookings.filter((booking) => {
      const endMs = new Date(booking.end_time).getTime()
      if (endMs >= now) return false
      const isOwner = me ? booking.owner_id === me.id : false
      if (isOwner) return true
      if (booking.participant_status) {
        return ["accepted", "pending"].includes(booking.participant_status)
      }
      return false
    })
  }, [bookings, now])

  const isPrivileged = (roles: string[] | undefined) =>
    Boolean(roles?.map((role) => role.toLowerCase()).some((role) => PRIVILEGED_ROLES.has(role)))

  const canEditBooking = (booking: BookingItem) => {
    if (!me) return false
    return booking.owner_id === me.id || isPrivileged(me.roles)
  }

  const canCancelBooking = (booking: BookingItem) => canEditBooking(booking)

  const canLeaveBooking = (booking: BookingItem) => {
    if (!me) return false
    return booking.owner_id !== me.id && Boolean(booking.participant_status)
  }

  const markBooking = (updated: BookingItem) => {
    setBookings((prev) => {
      const exists = prev.some((entry) => entry.booking_id === updated.booking_id)
      const next = exists
        ? prev.map((entry) => (entry.booking_id === updated.booking_id ? updated : entry))
        : [...prev, updated]
      return next.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    })
  }

  const removeBooking = (bookingId: string) => {
    setBookings((prev) => prev.filter((entry) => entry.booking_id !== bookingId))
  }

  const openDetails = async (booking: BookingItem, enableEdit = false) => {
    setDetailOpen(true)
    setDetailLoading(true)
    setEditMode(false)
    try {
      const response = await fetch(`/api/bookings/${booking.booking_id}`, {
        cache: "no-store",
        credentials: "include",
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.detail || "Details konnten nicht geladen werden.")
      }
      const data = await response.json()
      setDetailBooking(data)
      if (enableEdit) {
        prepareEditForm(data)
        setEditMode(true)
      }
    } catch (err) {
      setDetailOpen(false)
      const message = err instanceof Error ? err.message : "Details konnten nicht geladen werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setDetailLoading(false)
    }
  }

  const prepareEditForm = (booking: BookingItem) => {
    setEditForm({
      start: toLocalInput(booking.start_time),
      end: toLocalInput(booking.end_time),
      purpose: booking.purpose,
      description: booking.description ?? "",
      groupType: booking.group_type,
      maxGuests: Math.max(booking.max_participants - 1, 0),
      cancel: false,
    })
  }

  const handleSaveEdit = async () => {
    if (!detailBooking || !editForm) return
    const payload: Record<string, unknown> = {}
    const originalStart = toLocalInput(detailBooking.start_time)
    const originalEnd = toLocalInput(detailBooking.end_time)
    if (editForm.start && editForm.start !== originalStart) {
      payload.start_time = new Date(editForm.start).toISOString()
    }
    if (editForm.end && editForm.end !== originalEnd) {
      payload.end_time = new Date(editForm.end).toISOString()
    }
    if (editForm.purpose.trim() !== detailBooking.purpose) {
      payload.purpose = editForm.purpose.trim()
    }
    if ((editForm.description || "") !== (detailBooking.description || "")) {
      payload.description = editForm.description
    }
    if (editForm.groupType !== detailBooking.group_type) {
      payload.group_type = editForm.groupType
    }
    if (editForm.maxGuests !== Math.max(detailBooking.max_participants - 1, 0)) {
      payload.max_participants = editForm.maxGuests
    }
    if (editForm.cancel) {
      payload.cancel = true
    }
    if (Object.keys(payload).length === 0) {
      toast({ title: "Keine Änderungen", description: "Bitte nimm zuerst eine Anpassung vor." })
      return
    }

    setSavingEdit(true)
    try {
      const response = await fetch(`/api/bookings/${detailBooking.booking_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Buchung konnte nicht aktualisiert werden.")
      }
      setDetailBooking(body)
      markBooking(body)
      setEditMode(false)
      toast({ title: "Gespeichert", description: "Die Buchung wurde aktualisiert." })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Buchung konnte nicht aktualisiert werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setSavingEdit(false)
    }
  }

  const handleCancelBooking = async (booking: BookingItem, cancelSeries = false) => {
    if (!confirmCancel) {
      setConfirmCancel({ type: cancelSeries ? "series" : "single", booking })
      return
    }
    setConfirmCancel(null)
    setCancelLoading(booking.booking_id)
    try {
      const response = await fetch(`/api/bookings/${booking.booking_id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancel: true, cancel_series: cancelSeries }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Die Buchung konnte nicht storniert werden.")
      }
      const recurrenceId = booking.recurrence_id || body?.recurrence_id || null
      if (cancelSeries && recurrenceId) {
        setBookings((prev) => prev.filter((b) => b.recurrence_id !== recurrenceId))
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("planner:series-removed", { detail: { recurrenceId } }),
          )
        }
        toast({ title: "Serie storniert" })
      } else {
        markBooking(body)
        toast({ title: "Buchung storniert" })
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Die Buchung konnte nicht storniert werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setCancelLoading(null)
    }
  }

  const handleLeaveBooking = async (booking: BookingItem) => {
    if (!confirmLeave) {
      setConfirmLeave({ booking, series: false })
      return
    }
    setConfirmLeave(null)
    setLeaveLoading(booking.booking_id)
    try {
      const response = await fetch(`/api/bookings/${booking.booking_id}/leave`, {
        method: "POST",
        credentials: "include",
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Die Einladung konnte nicht storniert werden.")
      }
      removeBooking(booking.booking_id)
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("planner:booking-removed", {
            detail: { bookingId: booking.booking_id, recurrenceId: booking.recurrence_id || null },
          }),
        )
      }
      toast({ title: "Teilnahme beendet", description: "Du nimmst nicht mehr an dieser Buchung teil." })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Die Einladung konnte nicht storniert werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setLeaveLoading(null)
    }
  }

  const handleLeaveSeries = async (booking: BookingItem) => {
    if (!confirmLeave) {
      setConfirmLeave({ booking, series: true })
      return
    }
    setConfirmLeave(null)
    if (!booking.recurrence_id) return
    const related = bookings.filter(
      (b) => b.recurrence_id === booking.recurrence_id && b.participant_status,
    )
    if (!related.length) return
    setLeaveSeriesLoading(booking.recurrence_id)
    const failed: string[] = []
    for (const entry of related) {
      try {
        const res = await fetch(`/api/bookings/${entry.booking_id}/leave`, { method: "POST", credentials: "include" })
        if (!res.ok) failed.push(entry.booking_id)
      } catch (err) {
        failed.push(entry.booking_id)
      }
    }
    if (failed.length === related.length) {
      toast({ title: "Fehler", description: "Serie konnte nicht verlassen werden.", variant: "destructive" })
    } else {
      toast({ title: "Serie verlassen", description: "Alle zugehörigen Termine wurden verlassen." })
      setBookings((prev) => prev.filter((b) => b.recurrence_id !== booking.recurrence_id || !b.participant_status))
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("planner:series-removed", {
            detail: { recurrenceId: booking.recurrence_id },
          }),
        )
      }
      setDetailOpen(false)
      setDetailBooking(null)
    }
    setLeaveSeriesLoading(null)
  }

  const closeDetail = () => {
    setDetailOpen(false)
    setDetailBooking(null)
    setEditMode(false)
    setEditForm(null)
  }

  const renderStatusBadge = (booking: BookingItem) => {
    const isOwner = me ? booking.owner_id === me.id : false
    if (!isOwner && booking.participant_status) {
      const meta = INVITE_STATUS_LABELS[booking.participant_status] ?? {
        label: booking.participant_status,
        color: "bg-gray-100 text-gray-700",
      }
      return <Badge className={meta.color}>{meta.label}</Badge>
    }
    const meta = BOOKING_STATUS_LABELS[booking.status] ?? {
      label: booking.status,
      color: "bg-gray-100 text-gray-700",
    }
    return <Badge className={meta.color}>{meta.label}</Badge>
  }

  type BookingGroup = {
    id: string
    isSeries: boolean
    bookings: BookingItem[]
  }

  const groupBookings = (items: BookingItem[]): BookingGroup[] => {
    const map = new Map<string, BookingGroup>()
    for (const entry of items) {
      const key = entry.recurrence_id || entry.booking_id
      if (!map.has(key)) {
        map.set(key, { id: key, isSeries: Boolean(entry.recurrence_id), bookings: [] })
      }
      map.get(key)!.bookings.push(entry)
    }
    return Array.from(map.values()).map((group) => ({
      ...group,
      bookings: group.bookings.sort(
        (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime(),
      ),
    }))
  }

  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())

  const renderGroupCard = (group: BookingGroup, isPast = false) => {
    const primary = group.bookings[0]
    if (!group.isSeries) {
      return renderBookingCard(primary, isPast)
    }
    const isOwner = me ? primary.owner_id === me.id : false
    const canEdit = canEditBooking(primary)
    const canCancel = canCancelBooking(primary)
    const maxGuestsDisplay = Math.max(primary.max_participants - 1, 0)
    const isExpanded = expandedGroups.has(group.id)
    return (
      <Card key={group.id}>
        <CardContent className="p-0">
          <div className="flex flex-col md:flex-row">
            <div className="p-6 md:w-1/4 flex flex-col justify-center items-center bg-blue-50 text-blue-800 md:rounded-l-lg">
              <div className="text-xl font-bold">{formatDate(primary.start_time)}</div>
              <div>{formatTimeRange(primary.start_time, primary.end_time)}</div>
            </div>
            <div className="p-6 md:w-3/4 space-y-4">
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div>
                  <h3 className="text-xl font-bold">{primary.purpose}</h3>
                  <Link href={`/rooms/${encodeURIComponent(primary.room.code)}`} className="text-blue-600 hover:underline">
                    Raum {primary.room.code}
                  </Link>
                  <div className="text-sm text-muted-foreground">
                    Serie mit {group.bookings.length} Terminen · Ende{" "}
                    {group.bookings[group.bookings.length - 1]
                      ? formatDate(group.bookings[group.bookings.length - 1].end_time)
                      : "–"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">Serie</Badge>
                  {renderStatusBadge(primary)}
                  <Badge variant="outline">{`${primary.confirmed_participants}/${primary.max_participants} bestätigt`}</Badge>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center text-sm text-muted-foreground gap-2">
                  <Users className="h-4 w-4" />
                  <span>Kapazität: {maxGuestsDisplay} weitere Person{maxGuestsDisplay === 1 ? "" : "en"}</span>
                </div>
                <div className="flex items-center text-sm text-muted-foreground gap-2">
                  <MapPin className="h-4 w-4" />
                  <span>
                    Gebäude {primary.room.building_code}, {primary.room.floor}. Etage
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => openDetails(primary)}>
                  Details
                </Button>
                {isOwner && (
                  <Button size="sm" className="bg-blue-600 hover:bg-blue-700" disabled>
                    Teilnehmer einladen
                  </Button>
                )}
                {canEdit && !isPast && (
                  <Button size="sm" variant="outline" onClick={() => openDetails(primary, true)}>
                    Bearbeiten
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  className="border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                  onClick={() =>
                    setExpandedGroups((prev) => {
                      const next = new Set(prev)
                      if (next.has(group.id)) next.delete(group.id)
                      else next.add(group.id)
                      return next
                    })
                  }
                >
                  {isExpanded ? "Serie einklappen" : "Serie anzeigen"}
                </Button>
                {canCancel && !isPast && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleCancelBooking(primary, true)}
                    disabled={cancelLoading === primary.booking_id}
                  >
                    {cancelLoading === primary.booking_id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Serie stornieren"}
                  </Button>
                )}
                {!isOwner && primary.recurrence_id && primary.participant_status && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleLeaveSeries(primary)}
                    disabled={leaveSeriesLoading === primary.recurrence_id}
                  >
                    {leaveSeriesLoading === primary.recurrence_id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Serie stornieren"
                    )}
                  </Button>
                )}
              </div>
              {isExpanded && (
                <div className="rounded-md border p-3 space-y-2 bg-muted/30">
                  {group.bookings.map((bk) => (
                    <div key={bk.booking_id} className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 text-sm">
                      <div className="flex flex-col">
                        <span className="font-semibold">{formatDate(bk.start_time)}</span>
                        <span className="text-muted-foreground">{formatTimeRange(bk.start_time, bk.end_time)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {renderStatusBadge(bk)}
                        <Button size="sm" variant="ghost" onClick={() => openDetails(bk)}>
                          Details
                        </Button>
                        {!isPast && (
                          <>
                            {canCancelBooking(bk) ? (
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => handleCancelBooking(bk)}
                                disabled={cancelLoading === bk.booking_id}
                              >
                                {cancelLoading === bk.booking_id ? <Loader2 className="h-4 w-4 animate-spin" /> : "stornieren"}
                              </Button>
                            ) : bk.participant_status ? (
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => handleLeaveBooking(bk)}
                                disabled={leaveLoading === bk.booking_id}
                              >
                                {leaveLoading === bk.booking_id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  "Einladung stornieren"
                                )}
                              </Button>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  const renderBookingCard = (booking: BookingItem, isPast = false) => {
    const isOwner = me ? booking.owner_id === me.id : false
    const canEdit = canEditBooking(booking)
    const canCancel = canCancelBooking(booking)
    const canLeave = canLeaveBooking(booking)
    const maxGuestsDisplay = Math.max(booking.max_participants - 1, 0)

    return (
      <Card key={booking.booking_id}>
        <CardContent className="p-0">
          <div className="flex flex-col md:flex-row">
            <div className="p-6 md:w-1/4 flex flex-col justify-center items-center bg-blue-50 text-blue-800 md:rounded-l-lg">
              <div className="text-xl font-bold">{formatDate(booking.start_time)}</div>
              <div>{formatTimeRange(booking.start_time, booking.end_time)}</div>
            </div>
            <div className="p-6 md:w-3/4 space-y-4">
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div>
                  <h3 className="text-xl font-bold">{booking.purpose}</h3>
                  <Link href={`/rooms/${encodeURIComponent(booking.room.code)}`} className="text-blue-600 hover:underline">
                    Raum {booking.room.code}
                  </Link>
                </div>
                <div className="flex items-center gap-2">
                  {renderStatusBadge(booking)}
                  {booking.recurrence_id ? <Badge variant="outline">Serie</Badge> : null}
                  <Badge variant="outline">{`${booking.confirmed_participants}/${booking.max_participants} bestätigt`}</Badge>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center text-sm text-muted-foreground gap-2">
                  <Users className="h-4 w-4" />
                  <span>Kapazität: {maxGuestsDisplay} weitere Person{maxGuestsDisplay === 1 ? "" : "en"}</span>
                </div>
                <div className="flex items-center text-sm text-muted-foreground gap-2">
                  <MapPin className="h-4 w-4" />
                  <span>
                    Gebäude {booking.room.building_code}, {booking.room.floor}. Etage
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => openDetails(booking)}>
                  Details
                </Button>
                <Button size="sm" variant="outline" disabled>
                  QR-Code anzeigen
                </Button>
                {isOwner && (
                  <Button size="sm" className="bg-blue-600 hover:bg-blue-700" disabled>
                    Teilnehmer einladen
                  </Button>
                )}
                {canEdit && !isPast && (
                  <Button size="sm" variant="outline" onClick={() => openDetails(booking, true)}>
                    Bearbeiten
                  </Button>
                )}
                {canCancel && !isPast && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleCancelBooking(booking)}
                    disabled={cancelLoading === booking.booking_id}
                  >
                    {cancelLoading === booking.booking_id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Stornieren"}
                  </Button>
                )}
                {!isOwner && canLeave && !isPast && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleLeaveBooking(booking)}
                    disabled={leaveLoading === booking.booking_id}
                  >
                    {leaveLoading === booking.booking_id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Stornieren"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="container mx-auto px-4 py-8 space-y-8">
      <h1 className="text-3xl font-bold">Meine Buchungen</h1>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : error ? (
        <Card>
          <CardContent className="py-8">
            <p className="text-center font-semibold text-red-600">{error}</p>
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="upcoming">
          <TabsList className="mb-8">
            <TabsTrigger value="upcoming">Anstehend</TabsTrigger>
            <TabsTrigger value="past">Vergangen</TabsTrigger>
            <TabsTrigger value="recurring">Regelmäßig</TabsTrigger>
          </TabsList>

          <TabsContent value="upcoming" className="space-y-6">
            {upcomingBookings.length === 0 ? (
              <Card>
                <CardContent className="py-8">
                  <p className="text-center text-sm text-muted-foreground">Aktuell liegen keine Buchungen vor.</p>
                </CardContent>
              </Card>
            ) : (
              groupBookings(upcomingBookings).map((group) => renderGroupCard(group))
            )}
          </TabsContent>

          <TabsContent value="past" className="space-y-6">
            {pastBookings.length === 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>Vergangene Buchungen</CardTitle>
                  <CardDescription>Hier erscheinen deine abgeschlossenen Buchungen.</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-center text-sm text-muted-foreground">
                    Noch keine vergangenen Buchungen vorhanden.
                  </p>
                </CardContent>
              </Card>
            ) : (
              groupBookings(pastBookings).map((group) => renderGroupCard(group, true))
            )}
          </TabsContent>

          <TabsContent value="recurring">
            <Card>
              <CardHeader>
                <CardTitle>Regelmäßige Buchungen</CardTitle>
                <CardDescription>Deine wiederkehrenden Raumbuchungen</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-center py-8 text-muted-foreground">
                  Hier werden deine regelmäßigen Buchungen angezeigt.
                </p>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      <Dialog open={detailOpen} onOpenChange={closeDetail}>
        <DialogContent className="sm:max-w-3xl">
          {detailLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : detailBooking ? (
            <>
              <DialogHeader>
                <DialogTitle>{detailBooking.purpose}</DialogTitle>
                <DialogDescription>
                  Raum {detailBooking.room.code} · {formatDate(detailBooking.start_time)} ·{" "}
                  {formatTimeRange(detailBooking.start_time, detailBooking.end_time)}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                {detailBooking.description && (
                  <p className="text-sm text-muted-foreground">{detailBooking.description}</p>
                )}
                <div className="text-sm text-muted-foreground">
                  Organisator:{" "}
                  <span className="font-semibold">{detailBooking.owner_name || "Unbekannt"}</span>
                </div>
                {detailBooking.recurrence_id && (
                  <div className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-800">
                    Regelmäßige Buchung bis{" "}
                    {detailBooking.recurrence_end
                      ? new Date(detailBooking.recurrence_end).toLocaleDateString("de-DE")
                      : "Ende nicht definiert"}
                    . Einladungen gelten für die gesamte Serie.
                  </div>
                )}
                <div className="text-sm text-muted-foreground">
                  {detailBooking.confirmed_participants}/{detailBooking.max_participants} bestätigt · Gebäude{" "}
                  {detailBooking.room.building_code}, {detailBooking.room.floor}. Etage
                </div>
                <div>
                  <h3 className="font-medium mb-2">Teilnehmer</h3>
                  <div className="space-y-2 text-sm">
                    {detailBooking.invites.map((invite) => (
                      <div key={invite.invite_id} className="flex items-center justify-between">
                        <div>
                          <p className="font-medium">{invite.invitee_name || invite.invitee_email}</p>
                          <p className="text-muted-foreground text-xs">{invite.invitee_email}</p>
                          {invite.recurring_note && (
                            <p className="text-[11px] text-blue-700">{invite.recurring_note}</p>
                          )}
                        </div>
                        <Badge className={(INVITE_STATUS_LABELS[invite.status] || { color: "bg-gray-100 text-gray-700" }).color}>
                          {INVITE_STATUS_LABELS[invite.status]?.label ?? invite.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
                {canEditBooking(detailBooking) && (
                  <div className="space-y-3">
                    {!editMode ? (
                      <Button variant="outline" onClick={() => {
                        prepareEditForm(detailBooking)
                        setEditMode(true)
                      }}>
                        Bearbeiten
                      </Button>
                    ) : editForm ? (
                      <div className="space-y-4">
                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="space-y-2">
                            <Label>Start</Label>
                            <Input
                              type="datetime-local"
                              value={editForm.start}
                              onChange={(event) =>
                                setEditForm((prev) => (prev ? { ...prev, start: event.target.value } : prev))
                              }
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Ende</Label>
                            <Input
                              type="datetime-local"
                              value={editForm.end}
                              onChange={(event) =>
                                setEditForm((prev) => (prev ? { ...prev, end: event.target.value } : prev))
                              }
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label>Verwendungszweck</Label>
                          <Input
                            value={editForm.purpose}
                            onChange={(event) =>
                              setEditForm((prev) => (prev ? { ...prev, purpose: event.target.value } : prev))
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Beschreibung</Label>
                          <Textarea
                            value={editForm.description}
                            onChange={(event) =>
                              setEditForm((prev) => (prev ? { ...prev, description: event.target.value } : prev))
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Gruppentyp</Label>
                          <Select
                            value={editForm.groupType}
                            onValueChange={(value) =>
                              setEditForm((prev) => (prev ? { ...prev, groupType: value } : prev))
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Bitte wählen" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="private">Private Gruppe</SelectItem>
                              <SelectItem value="public">Öffentliche Lerngruppe</SelectItem>
                              <SelectItem value="course">Kursveranstaltung</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Weitere Teilnehmer (ohne dich)</Label>
                          <Input
                            type="number"
                            min={0}
                            value={editForm.maxGuests}
                            onChange={(event) =>
                              setEditForm((prev) =>
                                prev ? { ...prev, maxGuests: Number(event.target.value) } : prev,
                              )
                            }
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            id="cancelBooking"
                            type="checkbox"
                            checked={editForm.cancel}
                            onChange={(event) =>
                              setEditForm((prev) => (prev ? { ...prev, cancel: event.target.checked } : prev))
                            }
                          />
                          <Label htmlFor="cancelBooking">Buchung vollständig stornieren</Label>
                        </div>
                        <DialogFooter className="gap-2">
                          <Button variant="outline" onClick={() => setEditMode(false)} disabled={savingEdit}>
                            Abbrechen
                          </Button>
                          <Button onClick={handleSaveEdit} disabled={savingEdit}>
                            {savingEdit ? <Loader2 className="h-4 w-4 animate-spin" /> : "Speichern"}
                          </Button>
                        </DialogFooter>
                      </div>
                    ) : null}
                    {detailBooking.recurrence_id && detailBooking.participant_status && !editMode && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() => handleLeaveBooking(detailBooking)}
                          disabled={leaveLoading === detailBooking.booking_id}
                        >
                          {leaveLoading === detailBooking.booking_id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            "Einladung für diesen Termin stornieren"
                          )}
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => handleLeaveSeries(detailBooking)}
                          disabled={leaveSeriesLoading === detailBooking.recurrence_id}
                        >
                          {leaveSeriesLoading === detailBooking.recurrence_id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            "Serie stornieren"
                          )}
                        </Button>
                      </div>
                    )}
                    {!detailBooking.recurrence_id && detailBooking.participant_status && !editMode && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="destructive"
                          onClick={() => handleLeaveBooking(detailBooking)}
                          disabled={leaveLoading === detailBooking.booking_id}
                        >
                          {leaveLoading === detailBooking.booking_id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            "Buchung stornieren"
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Es konnten keine Details geladen werden.</p>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmCancel} onOpenChange={(open) => !open && setConfirmCancel(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Stornierung bestätigen</DialogTitle>
            <DialogDescription>
              {confirmCancel?.type === "series"
                ? "Möchtest du die gesamte Serie wirklich stornieren?"
                : "Möchtest du diesen Termin wirklich stornieren?"}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmCancel(null)}>
              Abbrechen
            </Button>
            {confirmCancel ? (
              <Button
                variant="destructive"
                onClick={() => handleCancelBooking(confirmCancel.booking, confirmCancel.type === "series")}
                disabled={cancelLoading === confirmCancel.booking.booking_id}
              >
                {cancelLoading === confirmCancel.booking.booking_id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : confirmCancel.type === "series" ? (
                  "Serie stornieren"
                ) : (
                  "Termin stornieren"
                )}
              </Button>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmLeave} onOpenChange={(open) => !open && setConfirmLeave(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Einladung stornieren</DialogTitle>
            <DialogDescription>
              {confirmLeave?.series
                ? "Möchtest du deine Einladung für die gesamte Serie wirklich stornieren?"
                : "Möchtest du deine Einladung für diesen Termin wirklich stornieren?"}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmLeave(null)} disabled={leaveLoading || leaveSeriesLoading}>
              Abbrechen
            </Button>
            {confirmLeave ? (
              <Button
                variant="destructive"
                onClick={() =>
                  confirmLeave.series ? handleLeaveSeries(confirmLeave.booking) : handleLeaveBooking(confirmLeave.booking)
                }
                disabled={
                  leaveLoading === confirmLeave.booking.booking_id ||
                  leaveSeriesLoading === confirmLeave.booking.recurrence_id
                }
              >
                {leaveLoading === confirmLeave.booking.booking_id || leaveSeriesLoading === confirmLeave.booking.recurrence_id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : confirmLeave.series ? (
                  "Serie stornieren"
                ) : (
                  "Termin stornieren"
                )}
              </Button>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function formatDate(value: string) {
  const formatter = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })
  return formatter.format(new Date(value))
}

function formatTimeRange(start: string, end: string) {
  const formatter = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" })
  const startLabel = formatter.format(new Date(start))
  const endLabel = formatter.format(new Date(end))
  return `${startLabel} - ${endLabel} Uhr`
}

function toLocalInput(value: string) {
  const date = new Date(value)
  const offset = date.getTimezoneOffset()
  const local = new Date(date.getTime() - offset * 60 * 1000)
  return local.toISOString().slice(0, 16)
}
