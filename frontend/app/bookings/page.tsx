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
  participant_status?: string | null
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
  declined: { label: "Abgelehnt", color: "bg-red-50 text-red-700" },
  cancelled: { label: "Storniert", color: "bg-red-50 text-red-700" },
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
        setBookings(data?.bookings ?? [])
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
    return bookings.filter((booking) => new Date(booking.end_time).getTime() < now)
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

  const handleCancelBooking = async (booking: BookingItem) => {
    setCancelLoading(booking.booking_id)
    try {
      const response = await fetch(`/api/bookings/${booking.booking_id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancel: true }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Die Buchung konnte nicht storniert werden.")
      }
      markBooking(body)
      toast({ title: "Buchung storniert" })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Die Buchung konnte nicht storniert werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setCancelLoading(null)
    }
  }

  const handleLeaveBooking = async (booking: BookingItem) => {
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
      toast({ title: "Teilnahme beendet", description: "Du nimmst nicht mehr an dieser Buchung teil." })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Die Einladung konnte nicht storniert werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setLeaveLoading(null)
    }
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
              upcomingBookings.map((booking) => renderBookingCard(booking))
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
              pastBookings.map((booking) => renderBookingCard(booking, true))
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
                  {detailBooking.confirmed_participants}/{detailBooking.max_participants} bestätigt · Gebäude{" "}
                  {detailBooking.room.building_code}, {detailBooking.room.floor}. Etage
                </div>
                <div>
                  <h3 className="font-medium mb-2">Teilnehmer</h3>
                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="font-semibold">Du</span> · Gastgeber
                    </div>
                    {detailBooking.invites.map((invite) => (
                      <div key={invite.invite_id} className="flex items-center justify-between">
                        <div>
                          <p className="font-medium">{invite.invitee_name || invite.invitee_email}</p>
                          <p className="text-muted-foreground text-xs">{invite.invitee_email}</p>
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
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Es konnten keine Details geladen werden.</p>
          )}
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
