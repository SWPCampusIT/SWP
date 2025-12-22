import { notFound } from "next/navigation"
import { cookies } from "next/headers"
import Link from "next/link"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Clock, MapPin, Monitor, Users, Wifi, Bookmark, Share2 } from "lucide-react"
import RoomBookingForm from "@/components/room-booking-form"
import WeekPicker from "@/components/week-picker"

type RoomDetail = {
  room: {
    room_id: string
    code: string
    building_code: string
    floor: number
    room_number: number
    name: string | null
    capacity: number
    status: string
    has_beamer: boolean
    has_hdmi: boolean
    has_hybrid: boolean
    description: string | null
  }
  building_hours: {
    weekday: number
    open_time: string
    close_time: string
  }[]
  availability_date: string
  availability_today: {
    start_time: string
    end_time: string
    status: "belegt"
  }[]
  availability_note: string | null
  is_bookable: boolean
  bookable_reason: string | null
  upcoming_bookings: {
    start_time: string
    end_time: string
    status: string
    max_participants: number
    confirmed_participants: number
    purpose: string
    group_type: string
    is_owner: boolean
    is_private?: boolean
    can_view_private_details?: boolean
  }[]
}

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")

async function fetchRoom(code: string, startDate?: string, cookieHeader?: string): Promise<RoomDetail | null> {
  const searchParams = new URLSearchParams()
  if (startDate) {
    searchParams.set("start_date", startDate)
  }
  const headers: HeadersInit = {}
  if (cookieHeader) {
    headers["cookie"] = cookieHeader
  }
  const qs = searchParams.toString()
  const res = await fetch(`${APP_BASE_URL}/api/rooms/${encodeURIComponent(code)}${qs ? `?${qs}` : ""}`, {
    cache: "no-store",
    headers,
  })
  if (!res.ok) {
    return null
  }
  return res.json()
}

type RoomPageParams = { code: string }
type RoomSearchParams = { start_date?: string }

export default async function RoomDetailPage({
  params,
  searchParams,
}: {
  params: RoomPageParams | Promise<RoomPageParams>
  searchParams?: RoomSearchParams | Promise<RoomSearchParams>
}) {
  const { code } = await params
  const cookieStore = await cookies()
  const cookieHeader = cookieStore
    .getAll()
    .map((entry) => `${entry.name}=${entry.value}`)
    .join("; ")
  const resolvedSearchParams = await searchParams
  const weekStartParam = resolvedSearchParams?.start_date
  const payload = await fetchRoom(code, weekStartParam, cookieHeader)
  if (!payload?.room) {
    notFound()
  }
  const room = payload.room
  const buildingHours = payload.building_hours
  const bookableReason = payload.bookable_reason
  const upcomingBookings = payload.upcoming_bookings ?? []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const parseWeekStart = (value?: string) => {
    if (!value) return null
    const parts = value.split("-").map(Number)
    if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) return null
    const parsed = new Date(parts[0], parts[1] - 1, parts[2])
    parsed.setHours(0, 0, 0, 0)
    if (Number.isNaN(parsed.getTime())) return null
    return parsed
  }
  const startFromParam = parseWeekStart(weekStartParam)
  const toMonday = (date: Date) => {
    const res = new Date(date)
    const weekday = res.getDay() === 0 ? 7 : res.getDay()
    res.setHours(0, 0, 0, 0)
    res.setDate(res.getDate() - (weekday - 1))
    return res
  }
  const currentMonday = (() => {
    const d = new Date()
    const day = d.getDay() === 0 ? 7 : d.getDay()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - (day - 1))
    return d
  })()
  const weekStart = (startFromParam ? toMonday(startFromParam) : null) ?? currentMonday
  const prevWeekStart = new Date(weekStart)
  prevWeekStart.setDate(prevWeekStart.getDate() - 7)
  const nextWeekStart = new Date(weekStart)
  nextWeekStart.setDate(nextWeekStart.getDate() + 7)
  const formatISODate = (d: Date) => {
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, "0")
    const day = String(d.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
  }
  const localDateKey = (date: Date) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
  }
  const plannerDays = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekStart)
    day.setDate(day.getDate() + index)
    const isoDate = localDateKey(day)
    const label = new Intl.DateTimeFormat("de-DE", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
    }).format(day)
    const entries = upcomingBookings.filter((entry) => {
      const entryDate = new Date(entry.start_time)
      const entryIso = localDateKey(entryDate)
      return entryIso === isoDate
    })
    return { isoDate, label, entries }
  })

  const DAY_START_HOUR = 6
  const DAY_END_HOUR = 21
  const TOTAL_HOURS = Math.max(DAY_END_HOUR - DAY_START_HOUR, 1)
  const HOUR_BLOCK_PX = 48
  const calendarRows = Array.from({ length: TOTAL_HOURS }, (_, index) => DAY_START_HOUR + index)
  const calendarHeight = TOTAL_HOURS * HOUR_BLOCK_PX
  const timelineStartMinutes = DAY_START_HOUR * 60
  const timelineTotalMinutes = TOTAL_HOURS * 60
  const pxPerMinute = HOUR_BLOCK_PX / 60
  const MIN_BLOCK_MINUTES = 30

  const formatTime = (date: Date) => new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(date)
  const getBookingTitle = (entry: RoomDetail["upcoming_bookings"][number]) => {
    if (entry.group_type === "private") {
      const canSee = entry.can_view_private_details || entry.is_owner
      return canSee ? entry.purpose ?? "Private Gruppe" : "Private Gruppe"
    }
    return entry.purpose ?? "Reservierung"
  }

  const renderDayEntries = (dayEntries: typeof plannerDays[number]["entries"]) => {
    if (!dayEntries.length) {
      return null
    }
    return dayEntries.map((entry, index) => {
      const start = new Date(entry.start_time)
      const end = new Date(entry.end_time)
      const bookingTitle = getBookingTitle(entry)
      const startMinutes = start.getHours() * 60 + start.getMinutes()
      const normalizedStart = Math.max(startMinutes - timelineStartMinutes, 0)
      const rawDuration = Math.max((end.getTime() - start.getTime()) / 60000, MIN_BLOCK_MINUTES)
      const remainingMinutes = timelineTotalMinutes - normalizedStart
      if (remainingMinutes <= 0) {
        return null
      }
      const durationMinutes = Math.min(rawDuration, remainingMinutes)
      const topPx = normalizedStart * pxPerMinute
      const heightPx = Math.min(
        durationMinutes * pxPerMinute,
        Math.max(calendarHeight - topPx, pxPerMinute * MIN_BLOCK_MINUTES),
      )
      const blockColor = entry.is_owner
        ? "border-green-300 bg-green-100 text-green-900"
        : "border-blue-300 bg-blue-50/90 text-blue-900"
      const timeColor = entry.is_owner ? "text-green-800" : "text-blue-800"
      const participantsColor = entry.is_owner ? "text-green-700" : "text-blue-700"
      const isPrivate = entry.is_private
      return (
        <div
          key={`${entry.start_time}-${entry.end_time}-${index}`}
          className={`absolute left-1 right-1 overflow-hidden rounded-md border p-1.5 text-[9px] leading-tight shadow-sm space-y-0.5 ${blockColor}`}
          style={{
            top: `${topPx}px`,
            height: `${heightPx}px`,
          }}
        >
          <div className="flex items-center gap-1">
            <p className="font-semibold truncate text-[9px]">{bookingTitle}</p>
            {isPrivate && (
              <span className="rounded bg-neutral-200 px-1 text-[8px] font-semibold uppercase text-neutral-800">
                Privat
              </span>
            )}
          </div>
          <p className={`${timeColor} text-[8px]`}>
            {formatTime(start)} – {formatTime(end)}
          </p>
          <p className={`${participantsColor} text-[8px]`}>
            {entry.confirmed_participants}/{entry.max_participants} bestätigt
          </p>
        </div>
      )
    })
  }

  const locationLabel = `Gebäude ${room.building_code}, ${room.floor}. Etage`
  const STATUS_LABELS: Record<string, string> = {
    buchbar: "Buchbar",
    reserviert: "Reserviert",
    gesperrt: "Gesperrt",
    wartung: "Wartung",
  }
  const UNBOOKABLE_ROOM_STATUSES = new Set(["gesperrt", "wartung"])
  const statusLabel = STATUS_LABELS[room.status] ?? room.status
  const isBookable = room.status === "buchbar"
  const isHardBlocked = UNBOOKABLE_ROOM_STATUSES.has(room.status)
  const statusBadge = isBookable ? (
    <Badge className="bg-green-100 text-green-800 hover:bg-green-100">{statusLabel}</Badge>
  ) : (
    <Badge className="bg-red-100 text-red-700 hover:bg-red-100">{statusLabel}</Badge>
  )
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex flex-col md:flex-row justify-between items-start gap-4 mb-8">
        <div>
          <div className="flex items-center gap-2 text-muted-foreground mb-2 text-sm">
            <Link href="/rooms" className="hover:underline">
              Räume
            </Link>
            <span>/</span>
            <span>{room.code}</span>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold">Raum {room.code}</h1>
            {statusBadge}
          </div>
          <div className="flex items-center text-muted-foreground mt-1 text-sm">
            <MapPin className="h-4 w-4 mr-1" />
            <span>{locationLabel}</span>
          </div>
          {room.name && <p className="text-muted-foreground text-sm mt-1">{room.name}</p>}
          {!isBookable && isHardBlocked && (
            <p className="text-red-600 text-sm mt-2">{bookableReason ?? "Dieser Raum ist aktuell nicht buchbar."}</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon">
            <Bookmark className="h-5 w-5" />
            <span className="sr-only">Als Favorit speichern</span>
          </Button>
          <Button variant="outline" size="icon">
            <Share2 className="h-5 w-5" />
            <span className="sr-only">Teilen</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,2.2fr)_minmax(250px,0.7fr)]">
        <div className="space-y-8">
          <Card>
            <CardContent className="p-0">
              <div className="relative aspect-video">
                <Image
                  src="/placeholder.svg"
                  alt={`Bild von Raum ${room.code}`}
                  fill
                  className="object-cover"
                />
              </div>
            </CardContent>
          </Card>

          <Tabs defaultValue="details">
            <TabsList>
              <TabsTrigger value="details">Details</TabsTrigger>
            </TabsList>
            <TabsContent value="details" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Ausstattung</CardTitle>
                  <CardDescription>Alle Details zur Raumausstattung</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex items-center gap-2">
                      <Users className="h-5 w-5 text-blue-600" />
                      <span>{room.capacity} Sitzplätze</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Monitor className="h-5 w-5 text-blue-600" />
                      <span>{room.has_beamer ? "Beamer vorhanden" : "Kein Beamer"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Wifi className="h-5 w-5 text-blue-600" />
                      <span>WLAN verfügbar</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <svg
                        className="h-5 w-5 text-blue-600"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M22 9H2M14 17H18M6 13V5M18 13V5M10 13V5M14 13V5M6 17H10M6 21V17M10 21V17"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>{room.has_hdmi ? "HDMI-Anschluss" : "HDMI nicht verfügbar"}</span>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-4">
                    {room.description ?? "Weitere Informationen folgen in Kürze."}
                  </p>
                </CardContent>
              </Card>

              <Card id="planner" className="scroll-mt-24">
                <CardHeader>
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <CardTitle>Wochenplaner</CardTitle>
                        <WeekPicker
                          roomCode={room.code}
                          initialStartDateISO={formatISODate(weekStart)}
                          hash="#planner"
                        />
                      </div>
                      <CardDescription>
                        {new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
                          weekStart,
                        )}{" "}
                        –{" "}
                        {new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
                          new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000),
                        )}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2 text-sm">
                      <Link
                        href={`/rooms/${room.code}?start_date=${formatISODate(prevWeekStart)}#planner`}
                        className="text-blue-600 hover:underline"
                      >
                        ← Vorige Woche
                      </Link>
                      <Link
                        href={`/rooms/${room.code}?start_date=${formatISODate(nextWeekStart)}#planner`}
                        className="text-blue-600 hover:underline"
                      >
                        Nächste Woche →
                      </Link>
                      <Link
                        href={`/rooms/${room.code}#planner`}
                        className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-blue-700 hover:bg-blue-100"
                      >
                        Aktuelle Woche
                      </Link>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="overflow-x-auto">
                      <div className="min-w-[960px]">
                        <div className="grid grid-cols-[80px_repeat(7,minmax(0,1fr))] rounded-t-lg border border-b-0 bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          <div className="px-2 py-3 text-center">Zeit</div>
                          {plannerDays.map((day) => (
                            <div key={`${day.isoDate}-header`} className="px-2 py-3 text-center text-foreground">
                              <div className="text-xs font-semibold">{day.label}</div>
                              <div className="text-[10px] font-normal text-muted-foreground">
                                {day.entries.length} Buchung{day.entries.length === 1 ? "" : "en"}
                              </div>
                            </div>
                          ))}
                        </div>
                        <div
                          className="grid grid-cols-[80px_repeat(7,minmax(0,1fr))] rounded-b-lg border bg-background"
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
                          {plannerDays.map((day) => (
                            <div
                              key={`${day.isoDate}-column`}
                              className="relative border-l border-muted-foreground/20 bg-background"
                            >
                              <div className="absolute inset-0 pointer-events-none">
                                {calendarRows.map((hour) => (
                                  <div
                                    key={`${day.isoDate}-grid-${hour}`}
                                    className="h-12 border-t border-dashed border-muted-foreground/20"
                                  />
                                ))}
                              </div>
                              <div className="relative h-full">{renderDayEntries(day.entries)}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

          </Tabs>
        </div>

        <div className="space-y-6 md:pl-4">
          <Card>
            <CardHeader>
              <CardTitle>Raum buchen</CardTitle>
              <CardDescription>Reserviere diesen Raum für deine Veranstaltung</CardDescription>
            </CardHeader>
            <CardContent>
              <RoomBookingForm roomCode={room.code} capacity={room.capacity} buildingHours={buildingHours} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Öffnungszeiten</CardTitle>
              <CardDescription>Basierend auf dem Gebäude</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 text-sm">
                {buildingHours.length === 0 ? (
                  <p className="text-muted-foreground">Keine Öffnungszeiten hinterlegt.</p>
                ) : (
                  buildingHours.map((entry) => (
                    <div key={`${entry.weekday}-${entry.open_time}`} className="flex justify-between items-center">
                      <span>{weekdayLabel(entry.weekday)}</span>
                      <Badge variant="outline">
                        {entry.open_time} - {entry.close_time}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function weekdayLabel(weekday: number) {
  const map: Record<number, string> = {
    1: "Montag",
    2: "Dienstag",
    3: "Mittwoch",
    4: "Donnerstag",
    5: "Freitag",
    6: "Samstag",
    7: "Sonntag",
  }
  return map[weekday] ?? `Tag ${weekday}`
}
