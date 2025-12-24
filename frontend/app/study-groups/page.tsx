"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Calendar, Clock, MapPin, Plus, Search, Loader2, ChevronDown, ChevronUp } from "lucide-react"
import { useToast } from "@/components/ui/use-toast"

type RoomInfo = {
  code: string
  building_code: string
  floor: number
  name: string | null
}

type Invite = {
  invite_id: number
  invite_code: string
  invitee_email: string
  invitee_name: string | null
  status: string
}

type StudyBooking = {
  booking_id: string
  room: RoomInfo
  start_time: string
  end_time: string
  purpose: string
  description: string | null
  group_type: string
  confirmed_participants: number
  max_participants: number
  status: string
  owner_name: string | null
  owner_id: number
  participant_status?: string | null
  recurrence_id?: string | null
  recurrence_end?: string | null
  invites: Invite[]
}

type BookingGroup = {
  id: string
  isSeries: boolean
  bookings: StudyBooking[]
}

function renderParticipantBadge(status?: string | null) {
  if (status === "accepted") {
    return <Badge className="bg-green-50 text-green-700 border-green-200">Beigetreten</Badge>
  }
  if (status === "pending") {
    return <Badge className="bg-blue-50 text-blue-700 border-blue-200">Eingeladen</Badge>
  }
  return null
}

export default function StudyGroupsPage() {
  const [bookings, setBookings] = useState<StudyBooking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [joiningId, setJoiningId] = useState<string | null>(null)
  const [acceptingId, setAcceptingId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [meEmail, setMeEmail] = useState<string>("")
  const [meId, setMeId] = useState<number | null>(null)
  const { toast } = useToast()

  useEffect(() => {
    let cancelled = false
    const loadMe = async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" })
        if (res.ok) {
          const data = await res.json().catch(() => null)
          if (data?.email) setMeEmail(String(data.email).toLowerCase())
          if (data?.id) setMeId(Number(data.id))
        }
      } catch {
        /* ignore */
      }
    }
    loadMe()
    const load = async () => {
      setLoading(true)
      try {
        const res = await fetch("/api/bookings?include_invites=true&public_only=true", {
          credentials: "include",
          cache: "no-store",
        })
        if (!res.ok) {
          const body = await res.json().catch(() => null)
          throw new Error(body?.detail || "Lerngruppen konnten nicht geladen werden.")
        }
        const data = await res.json()
        const nowMs = Date.now()
        const publicGroups = (data?.bookings || []).filter(
          (b: StudyBooking) =>
            b.group_type === "public" &&
            b.status !== "cancelled" &&
            new Date(b.end_time).getTime() > nowMs,
        )
        setBookings(publicGroups)
        setError(null)
      } catch (err) {
        const message = err instanceof Error ? err.message : "Lerngruppen konnten nicht geladen werden."
        setError(message)
        setBookings([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  const filteredGroups = useMemo(() => {
    const term = search.trim().toLowerCase()
    const list = term
      ? bookings.filter((b) => b.purpose.toLowerCase().includes(term))
      : bookings
    return groupBookings(list)
  }, [bookings, search])

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const acceptInvite = async (booking: StudyBooking) => {
    const invite = booking.invites?.find(
      (inv) => inv.status === "pending" && inv.invitee_email.toLowerCase() === meEmail,
    )
    if (!invite) {
      toast({ title: "Keine offene Einladung", description: "Es liegt keine offene Einladung für dich vor." })
      return
    }
    setAcceptingId(booking.booking_id)
    try {
      const res = await fetch(`/api/bookings/invites/${invite.invite_code}/accept`, {
        method: "POST",
        credentials: "include",
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(body?.detail || "Einladung konnte nicht angenommen werden.")
      }
      setBookings((prev) =>
        prev.map((b) => {
          if (b.booking_id !== booking.booking_id) return b
          return {
            ...b,
            participant_status: "accepted",
            confirmed_participants: b.confirmed_participants + 1,
            invites: b.invites.map((inv) =>
              inv.invite_code === invite.invite_code ? { ...inv, status: "accepted" } : inv,
            ),
          }
        }),
      )
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("booking:data-changed"))
      }
      toast({ title: "Beigetreten", description: "Einladung angenommen." })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Einladung konnte nicht angenommen werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAcceptingId(null)
    }
  }

  const handleJoin = async (booking: StudyBooking) => {
    if (meId && booking.owner_id === meId) {
      toast({ title: "Organisator", description: "Du bist Organisator dieser Lerngruppe.", variant: "destructive" })
      return
    }
    if (booking.participant_status === "accepted") {
      toast({ title: "Bereits beigetreten", description: "Du nimmst bereits an dieser Lerngruppe teil." })
      return
    }
    setJoiningId(booking.booking_id)
    try {
      const res = await fetch(`/api/bookings/${booking.booking_id}/join`, {
        method: "POST",
        credentials: "include",
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(body?.detail || "Beitritt nicht möglich.")
      }
      const returned: StudyBooking[] = body?.bookings || []
      if (returned.length) {
        setBookings((prev) => {
          const map = new Map(prev.map((b) => [b.booking_id, b]))
          returned.forEach((b) => map.set(b.booking_id, b))
          return Array.from(map.values())
        })
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("booking:data-changed"))
        }
      }
      toast({ title: "Beigetreten", description: "Die Lerngruppe wurde übernommen." })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Beitritt nicht möglich."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setJoiningId(null)
    }
  }

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start gap-4">
        <div>
          <h1 className="text-3xl font-bold">Lerngruppen</h1>
          <p className="text-muted-foreground">Finde Lerngruppen oder erstelle deine eigene</p>
        </div>
        <Link href="/rooms">
          <Button className="bg-blue-600 hover:bg-blue-700">
            <Plus className="mr-2 h-4 w-4" /> Neue Lerngruppe
          </Button>
        </Link>
      </div>

      <div className="w-full md:w-80">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
          <Input
            placeholder="Lerngruppen suchen..."
            className="pl-10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <p className="text-muted-foreground">Lade Lerngruppen...</p>
      ) : error ? (
        <p className="text-red-600 font-semibold">{error}</p>
      ) : filteredGroups.length === 0 ? (
        <p className="text-muted-foreground">Keine Lerngruppen gefunden.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredGroups.map((group) => {
            const groupStatus = group.bookings.some((b) => b.participant_status === "accepted")
              ? "accepted"
              : group.bookings.some((b) => b.participant_status === "pending")
                ? "pending"
                : null
            return (
            <Card key={group.id} className="h-full flex flex-col">
              <CardHeader>
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <CardTitle className="leading-tight">{group.bookings[0]?.purpose}</CardTitle>
                    <CardDescription className="flex items-center gap-2">
                      {group.bookings[0]?.owner_name ? `Erstellt von ${group.bookings[0]?.owner_name}` : "Organisator unbekannt"}
                      {group.isSeries && (
                        <Badge className="bg-blue-50 text-blue-700 border-blue-200">Serie</Badge>
                      )}
                    </CardDescription>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200">
                      {group.bookings[0]?.confirmed_participants}/{group.bookings[0]?.max_participants} Teilnehmer
                    </Badge>
                    {renderParticipantBadge(groupStatus)}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm flex-1">
                {group.isSeries ? (
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span>
                      {formatDate(group.bookings[0].start_time)} –{" "}
                      {formatDate(group.bookings[group.bookings.length - 1].end_time)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span>{formatDate(group.bookings[0].start_time)}</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <span>{formatTimeRange(group.bookings[0].start_time, group.bookings[0].end_time)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <Link href={`/rooms/${group.bookings[0].room.code}`} className="hover:underline text-blue-700">
                    Raum {group.bookings[0].room.code}
                  </Link>
                </div>
                {group.bookings[0].description && <p className="text-muted-foreground">{group.bookings[0].description}</p>}
                {group.isSeries && (
                  <button
                    className="flex items-center gap-1 text-blue-700 hover:underline text-sm"
                    onClick={() => toggleExpand(group.id)}
                  >
                    {expanded.has(group.id) ? (
                      <>
                        <ChevronUp className="h-4 w-4" /> Termine verbergen
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-4 w-4" /> Termine anzeigen
                      </>
                    )}
                  </button>
                )}
                {group.isSeries && expanded.has(group.id) && (
                  <div className="rounded-md border bg-muted/30 p-2 space-y-1 max-h-40 overflow-y-auto">
                    {group.bookings.map((b) => (
                      <div key={b.booking_id} className="flex justify-between text-xs">
                        <span>{formatDate(b.start_time)}</span>
                        <span>{formatTimeRange(b.start_time, b.end_time)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
              <CardFooter>
                <Button
                  className={`w-full ${group.bookings[0].participant_status === "pending" ? "bg-green-600 hover:bg-green-700" : "bg-blue-600 hover:bg-blue-700"}`}
                  onClick={
                    groupStatus === "pending"
                      ? () => acceptInvite(group.bookings[0])
                      : () => handleJoin(group.bookings[0])
                  }
                  disabled={
                    joiningId === group.bookings[0].booking_id ||
                    acceptingId === group.bookings[0].booking_id ||
                    groupStatus === "accepted" ||
                    (meId !== null && group.bookings[0].owner_id === meId)
                  }
                >
                  {joiningId === group.bookings[0].booking_id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : acceptingId === group.bookings[0].booking_id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                ) : groupStatus === "accepted" ? (
                    "Beigetreten"
                  ) : groupStatus === "pending" ? (
                    "Einladung annehmen"
                  ) : (
                    "Beitreten"
                  )}
                </Button>
              </CardFooter>
            </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function groupBookings(items: StudyBooking[]): BookingGroup[] {
  const now = Date.now()
  const map = new Map<string, BookingGroup>()
  items.forEach((b) => {
    // Nur zukünftige/aktuelle Buchungen berücksichtigen
    if (new Date(b.end_time).getTime() <= now) return
    const key = b.recurrence_id || b.booking_id
    if (!map.has(key)) {
      map.set(key, { id: key, isSeries: Boolean(b.recurrence_id), bookings: [] })
    }
    map.get(key)!.bookings.push(b)
  })
  return Array.from(map.values())
    .map((group) => ({
      ...group,
      bookings: group.bookings
        .filter((b) => new Date(b.end_time).getTime() > now)
        .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()),
    }))
    .filter((group) => group.bookings.length > 0)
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
