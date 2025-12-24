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
  invite_code: string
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
  email: string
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
  const [inviteText, setInviteText] = useState("")
  const [inviteApplySeries, setInviteApplySeries] = useState(false)
  const [inviteLoading, setInviteLoading] = useState(false)
  const [acceptLoading, setAcceptLoading] = useState<string | null>(null)
  const [inviteModal, setInviteModal] = useState<{
    booking: BookingItem
    text: string
    applySeries: boolean
  } | null>(null)
  const [showInviteList, setShowInviteList] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState<null | { type: "single" | "series"; booking: BookingItem }>(null)
  const [leaveSeriesLoading, setLeaveSeriesLoading] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState<null | { booking: BookingItem; series: boolean }>(null)
  const { toast } = useToast()
  const searchParams = useSearchParams()

  useEffect(() => {
    if (detailBooking?.invites?.length) {
      setShowInviteList(true)
    } else {
      setShowInviteList(false)
    }
  }, [detailBooking?.invites?.length])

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
        setMe({ id: mePayload.id, roles: mePayload.roles ?? [], email: mePayload.email })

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
    const reload = () => loadData()
    window.addEventListener("booking:data-changed", reload)
    return () => {
      cancelled = true
      window.removeEventListener("booking:data-changed", reload)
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

  const extractEmails = (text: string): string[] => {
    const regex = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
    const matches = text.match(regex) || []
    return Array.from(new Set(matches.map((m) => m.trim().toLowerCase())))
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

  const refreshBookings = async (): Promise<BookingItem[]> => {
    if (!me) return bookings ?? []
    const res = await fetch("/api/bookings?include_invites=true", {
      cache: "no-store",
      credentials: "include",
    })
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      throw new Error(body?.detail || "Buchungen konnten nicht aktualisiert werden.")
    }
    const data = await res.json()
    const filtered = (data?.bookings ?? []).filter((b: BookingItem) => {
      const isOwner = b.owner_id === me.id
      if (isOwner) return true
      if (!b.participant_status) return false
      return ["accepted", "pending"].includes(b.participant_status)
    })
    setBookings(filtered)
    return filtered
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
          // auch andere Views aktualisieren
          window.dispatchEvent(new CustomEvent("booking:data-changed"))
        }
        toast({ title: "Serie storniert" })
      } else {
        markBooking(body)
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("planner:booking-removed", {
              detail: { bookingId: booking.booking_id, recurrenceId: booking.recurrence_id || null },
            }),
          )
          window.dispatchEvent(new CustomEvent("booking:data-changed"))
        }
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
      setLeaveLoading(null)
      setConfirmLeave({ booking, series: false })
      return
    }
    setConfirmLeave(null)
    setLeaveLoading(booking.booking_id)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10000)
    try {
      const response = await fetch(`/api/bookings/${booking.booking_id}/leave`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        const detail = body?.detail || `Status ${response.status}`
        throw new Error(detail)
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
      const message =
        err instanceof DOMException && err.name === "AbortError"
          ? "Zeitüberschreitung beim Stornieren."
          : err instanceof Error
            ? err.message
            : "Die Einladung konnte nicht storniert werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
      setDetailOpen(false)
      setDetailBooking(null)
    } finally {
      clearTimeout(timeout)
      setLeaveLoading(null)
    }
  }

  const handleLeaveSeries = async (booking: BookingItem) => {
    if (!confirmLeave) {
      setLeaveSeriesLoading(null)
      setLeaveLoading(null)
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

  const handleAddInvites = async (
    booking: BookingItem,
    textOverride?: string,
    applySeriesOverride?: boolean,
  ) => {
    const textToUse = typeof textOverride === "string" ? textOverride : inviteText
    const applySeriesFlag =
      typeof applySeriesOverride === "boolean" ? applySeriesOverride : inviteApplySeries
    const emails = extractEmails(textToUse)
    if (!emails.length) {
      toast({ title: "Hinweis", description: "Bitte mindestens eine gültige E-Mail einfügen." })
      return
    }
    setInviteLoading(true)
    try {
      const response = await fetch(`/api/bookings/${booking.booking_id}/invites`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invites: emails.map((email) => ({ email })),
          apply_to_series: applySeriesFlag,
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Einladungen konnten nicht hinzugefügt werden.")
      }
      const updatedBookings: BookingItem[] = body?.bookings ?? []
      if (updatedBookings.length) {
        setBookings((prev) => {
          const next = prev.map((b) => {
            const replacement = updatedBookings.find((u) => u.booking_id === b.booking_id)
            return replacement || b
          })
          // falls neue Buchungen zurückkommen (sollte nicht), anhängen
          updatedBookings.forEach((u) => {
            if (!next.find((b) => b.booking_id === u.booking_id)) next.push(u)
          })
          return next
        })
        setDetailBooking((prev) => {
          if (!prev) return prev
          const replacement = updatedBookings.find((u) => u.booking_id === prev.booking_id)
          return replacement || prev
        })
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("booking:data-changed"))
        }
      }
      const skippedList: string[] = body?.skipped_invites ?? []
      const failures: any[] = body?.failures ?? []
      const failureCount = failures.length
      toast({
        title: "Einladungen hinzugefügt",
        description:
          failureCount || skippedList.length
            ? `Hinzugefügt: ${updatedBookings.length}. Übersprungen: ${skippedList.length + failureCount}.`
            : "Alle Einladungen wurden übernommen.",
      })
      setInviteText("")
      setInviteApplySeries(false)
      if (inviteModal && inviteModal.booking.booking_id === booking.booking_id) {
        setInviteModal(null)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Einladungen konnten nicht hinzugefügt werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setInviteLoading(false)
    }
  }

  const findPendingInvite = (booking: BookingItem) => {
    if (!me) return null
    const normalized = me.email.trim().toLowerCase()
    return (
      booking.invites?.find(
        (inv) => inv.invitee_email.toLowerCase() === normalized && inv.status === "pending",
      ) || null
    )
  }

  const handleAcceptInvite = async (booking: BookingItem) => {
    const invite = findPendingInvite(booking)
    if (!invite) {
      toast({
        title: "Keine offene Einladung",
        description: "Für diese Buchung liegt keine offene Einladung vor.",
        variant: "destructive",
      })
      return
    }
    setAcceptLoading(booking.booking_id)
    try {
      const response = await fetch(`/api/bookings/invites/${invite.invite_code}/accept`, {
        method: "POST",
        credentials: "include",
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Einladung konnte nicht angenommen werden.")
      }
      const updated = await refreshBookings()
      const replacement = updated.find((b) => b.booking_id === booking.booking_id) || null
      if (replacement?.status === "cancelled") {
        // Organizer hat storniert – Buchung aus der Ansicht entfernen
        removeBooking(booking.booking_id)
        setDetailBooking(null)
        setDetailOpen(false)
        toast({
          title: "Bereits storniert",
          description: "Der Termin wurde vom Organisator storniert.",
        })
        setAcceptLoading(null)
        return
      }
      if (replacement) {
        setDetailBooking(replacement)
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("booking:data-changed"))
      }
      toast({
        title: booking.recurrence_id ? "Serie angenommen" : "Einladung angenommen",
        description: booking.recurrence_id
          ? "Alle Termine der Serie wurden bestätigt."
          : "Der Termin wurde bestätigt.",
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Einladung konnte nicht angenommen werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAcceptLoading(null)
    }
  }

  const closeDetail = () => {
    setDetailOpen(false)
    setDetailBooking(null)
    setEditMode(false)
    setEditForm(null)
    setInviteText("")
    setInviteApplySeries(false)
    setShowInviteList(false)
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
    const nowMs = Date.now()
    const map = new Map<string, BookingGroup>()
    for (const entry of items) {
      const key = entry.recurrence_id || entry.booking_id
      if (!map.has(key)) {
        map.set(key, { id: key, isSeries: Boolean(entry.recurrence_id), bookings: [] })
      }
      map.get(key)!.bookings.push(entry)
    }
    return Array.from(map.values())
      .map((group) => ({
        ...group,
        bookings: group.bookings
          .filter((b) => new Date(b.end_time).getTime() > nowMs)
          .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()),
      }))
      .filter((group) => group.bookings.length > 0)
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
                  <Badge className="bg-blue-50 text-blue-700 border-blue-200">Serie</Badge>
                  {renderStatusBadge(primary)}
                  <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200">
                    {`${primary.confirmed_participants}/${primary.max_participants} Teilnehmer`}
                  </Badge>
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
                {!isOwner && primary.participant_status === "pending" && (
                  <Button
                    size="sm"
                    className="bg-green-600 text-white hover:bg-green-700"
                    onClick={() => handleAcceptInvite(primary)}
                    disabled={acceptLoading === primary.booking_id}
                  >
                    {acceptLoading === primary.booking_id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Serie annehmen"
                    )}
                  </Button>
                )}
                {isOwner && (
                  <Button
                    size="sm"
                    className="bg-blue-600 text-white hover:bg-blue-700"
                    onClick={() =>
                      setInviteModal({
                        booking: primary,
                        text: "",
                        applySeries: Boolean(primary.recurrence_id),
                      })
                    }
                  >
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
                  {booking.recurrence_id ? (
                    <Badge className="bg-blue-50 text-blue-700 border-blue-200">Serie</Badge>
                  ) : null}
                  {renderStatusBadge(booking)}
                  <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200">
                    {`${booking.confirmed_participants}/${booking.max_participants} Teilnehmer`}
                  </Badge>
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
                {!isOwner && booking.participant_status === "pending" && (
                  <Button
                    size="sm"
                    className="bg-green-600 text-white hover:bg-green-700"
                    onClick={() => handleAcceptInvite(booking)}
                    disabled={acceptLoading === booking.booking_id}
                  >
                    {acceptLoading === booking.booking_id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : booking.recurrence_id ? (
                      "Serie annehmen"
                    ) : (
                      "Annehmen"
                    )}
                  </Button>
                )}
                {isOwner && (
                  <Button
                    size="sm"
                    className="bg-blue-600 text-white hover:bg-blue-700"
                    onClick={() =>
                      setInviteModal({
                        booking,
                        text: "",
                        applySeries: Boolean(booking.recurrence_id),
                      })
                    }
                  >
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
                <DialogDescription>Raum {detailBooking.room.code}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-green-800 border-green-200 bg-green-50">
                    {INVITE_STATUS_LABELS[detailBooking.status]?.label ?? detailBooking.status}
                  </Badge>
                  <Badge variant="outline" className="text-purple-800 border-purple-200 bg-purple-50 capitalize">
                    {detailBooking.group_type}
                  </Badge>
                  {detailBooking.recurrence_id && (
                    <Badge variant="outline" className="text-blue-800 border-blue-200 bg-blue-50">
                      Serienbuchung
                    </Badge>
                  )}
                </div>

                <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Datum</span>
                    <span className="font-semibold">{formatDate(detailBooking.start_time)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Organisator</span>
                    <span className="font-semibold">{detailBooking.owner_name || "Unbekannt"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Zeitraum</span>
                    <span className="font-semibold">
                      {formatTimeRange(detailBooking.start_time, detailBooking.end_time)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Kapazität</span>
                    <span className="font-semibold">
                      {detailBooking.confirmed_participants}/{detailBooking.max_participants} bestätigt
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Raum</span>
                    <Link
                      href={`/rooms/${detailBooking.room.code}`}
                      className="font-semibold text-blue-700 underline"
                    >
                      {detailBooking.room.code} (Gebäude {detailBooking.room.building_code}, {detailBooking.room.floor}. Etage)
                    </Link>
                  </div>
                  {detailBooking.recurrence_id && (
                    <div className="flex items-center justify-between text-sm text-blue-800">
                      <span>Serienbuchung bis</span>
                      <span className="font-semibold">
                        {detailBooking.recurrence_end
                          ? new Date(detailBooking.recurrence_end).toLocaleDateString("de-DE")
                          : "Ende nicht definiert"}
                      </span>
                    </div>
                  )}
                </div>

                {detailBooking.description && (
                  <div className="rounded-lg border bg-muted/10 p-3 text-sm">
                    <p className="text-muted-foreground mb-1">Beschreibung</p>
                    <p>{detailBooking.description}</p>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-medium">Teilnehmer</h3>
                    {detailBooking.invites.length > 0 ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs"
                        onClick={() => setShowInviteList((prev) => !prev)}
                      >
                        {showInviteList ? "Liste verbergen" : "Liste anzeigen"}
                      </Button>
                    ) : null}
                  </div>
                  {showInviteList && (
                    <div className="space-y-2 text-sm max-h-56 overflow-y-auto rounded-md border p-2">
                      {detailBooking.invites.length === 0 ? (
                        <p className="text-xs text-muted-foreground">Keine Einladungen vorhanden.</p>
                      ) : (
                        detailBooking.invites.map((invite) => (
                          <div key={invite.invite_id} className="flex items-center justify-between">
                            <div>
                              <p className="font-medium">
                                {invite.invitee_name ? `${invite.invitee_name} (${invite.invitee_email})` : invite.invitee_email}
                              </p>
                            </div>
                            <Badge className={(INVITE_STATUS_LABELS[invite.status] || { color: "bg-gray-100 text-gray-700" }).color}>
                              {INVITE_STATUS_LABELS[invite.status]?.label ?? invite.status}
                            </Badge>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                  {detailBooking.invites.length === 0 && !showInviteList && (
                    <p className="text-xs text-muted-foreground">Keine Einladungen vorhanden.</p>
                  )}
                </div>
                {canEditBooking(detailBooking) && !detailBooking.recurrence_id && (
                  <div className="space-y-2">
                    <Label>Weitere Teilnehmer einladen</Label>
                    <p className="text-xs text-muted-foreground">
                      E-Mails aus einer Excel-Spalte einfügen (eine Adresse pro Zeile)
                    </p>
                    <Textarea
                      placeholder={`z. B.:
                      max@stud.hs-bochum.de
                      lisa@stud.hs-bochum.de
                      ...`}
                      value={inviteText}
                      onChange={(e) => setInviteText(e.target.value)}
                      rows={4}
                      className="placeholder:whitespace-pre-line"
                    />
                    {detailBooking.recurrence_id ? (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={inviteApplySeries}
                          onChange={(e) => setInviteApplySeries(e.target.checked)}
                        />
                        Für gesamte Serie einladen
                      </label>
                    ) : null}
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => handleAddInvites(detailBooking)}
                      disabled={inviteLoading}
                    >
                      {inviteLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Einladungen senden"}
                    </Button>
                  </div>
                )}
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
                        {detailBooking.participant_status === "pending" && detailBooking.owner_id !== me?.id && (
                          <Button
                            className="bg-green-600 text-white hover:bg-green-700"
                            onClick={() => handleAcceptInvite(detailBooking)}
                            disabled={acceptLoading === detailBooking.booking_id}
                          >
                            {acceptLoading === detailBooking.booking_id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              "Serie annehmen"
                            )}
                          </Button>
                        )}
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
                        {detailBooking.participant_status === "pending" && detailBooking.owner_id !== me?.id && (
                          <Button
                            className="bg-green-600 text-white hover:bg-green-700"
                            onClick={() => handleAcceptInvite(detailBooking)}
                            disabled={acceptLoading === detailBooking.booking_id}
                          >
                            {acceptLoading === detailBooking.booking_id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              "Einladung annehmen"
                            )}
                          </Button>
                        )}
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

      <Dialog open={!!inviteModal} onOpenChange={(open) => !open && setInviteModal(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Teilnehmer einladen</DialogTitle>
            <DialogDescription>E-Mail-Adressen einfügen (eine pro Zeile oder aus Excel-Spalte kopieren).</DialogDescription>
          </DialogHeader>
          {inviteModal && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Raum {inviteModal.booking.room.code} · {formatDate(inviteModal.booking.start_time)}{" "}
                {formatTimeRange(inviteModal.booking.start_time, inviteModal.booking.end_time)}
              </p>
              <p className="text-xs text-muted-foreground">
                E-Mails aus einer Excel-Spalte einfügen (eine Adresse pro Zeile)
              </p>
              <Textarea
                rows={4}
                value={inviteModal.text}
                onChange={(e) =>
                  setInviteModal((prev) => (prev ? { ...prev, text: e.target.value } : prev))
                }
                className="placeholder:whitespace-pre-line"
                placeholder={`z. B.:
max@stud.hs-bochum.de
lisa@stud.hs-bochum.de
...`}
              />
              {inviteModal.booking.recurrence_id ? (
                <div className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-800">
                  Serienbuchung: Einladungen werden auf alle Termine der Serie angewendet.
                </div>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setInviteModal(null)} disabled={inviteLoading}>
                  Abbrechen
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    handleAddInvites(inviteModal.booking, inviteModal.text, inviteModal.applySeries)
                  }
                  disabled={inviteLoading}
                >
                  {inviteLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Einladungen senden"}
                </Button>
              </div>
            </div>
          )}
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
            <Button
              variant="secondary"
              onClick={() => setConfirmLeave(null)}
              disabled={Boolean(leaveLoading) || Boolean(leaveSeriesLoading)}
            >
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
                  (confirmLeave.booking.recurrence_id
                    ? leaveSeriesLoading === confirmLeave.booking.recurrence_id
                    : false)
                }
              >
                {leaveLoading === confirmLeave.booking.booking_id ||
                (confirmLeave.booking.recurrence_id &&
                  leaveSeriesLoading === confirmLeave.booking.recurrence_id) ? (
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
