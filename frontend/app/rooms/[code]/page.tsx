import { notFound } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Clock, MapPin, Monitor, Users, Wifi, Bookmark, Share2 } from "lucide-react"
import RoomBookingForm from "@/components/room-booking-form"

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
  }[]
}

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")

async function fetchRoom(code: string): Promise<RoomDetail | null> {
  const res = await fetch(`${APP_BASE_URL}/api/rooms/${encodeURIComponent(code)}`, {
    cache: "no-store",
  })
  if (!res.ok) {
    return null
  }
  return res.json()
}

type RoomPageParams = Promise<{ code: string }>

export default async function RoomDetailPage({ params }: { params: RoomPageParams }) {
  const { code } = await params
  const payload = await fetchRoom(code)
  if (!payload?.room) {
    notFound()
  }
  const room = payload.room
  const buildingHours = payload.building_hours
  const availabilityDate = payload.availability_date ? new Date(payload.availability_date) : null
  const availabilitySlots = payload.availability_today ?? []
  const availabilityNote = payload.availability_note
  const bookableReason = payload.bookable_reason
  const upcomingBookings = payload.upcoming_bookings ?? []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const localDateKey = (date: Date) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
  }
  const plannerDays = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today)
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
  const availabilityLabel = availabilityDate
    ? new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "2-digit", month: "long" }).format(availabilityDate)
    : "Heute"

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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-8">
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
              <TabsTrigger value="groups">Lerngruppen</TabsTrigger>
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

              <Card>
                <CardHeader>
                  <CardTitle>Raumplaner NUR ENTWURF später über Kalenderintegration</CardTitle>
                  <CardDescription>Buchungen der nächsten 7 Tage</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {plannerDays.map((day) => (
                      <div key={day.isoDate} className="rounded-lg border p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{day.label}</span>
                          <Badge variant="outline" className="text-xs">
                            {day.entries.length} Buchung{day.entries.length === 1 ? "" : "en"}
                          </Badge>
                        </div>
                        {day.entries.length === 0 ? (
                          <p className="text-sm text-muted-foreground">Keine Reservierungen</p>
                        ) : (
                          <div className="space-y-2">
                            {day.entries.map((entry, index) => {
                              const start = new Date(entry.start_time)
                              const end = new Date(entry.end_time)
                              const startTime = new Intl.DateTimeFormat("de-DE", {
                                hour: "2-digit",
                                minute: "2-digit",
                              }).format(start)
                              const endTime = new Intl.DateTimeFormat("de-DE", {
                                hour: "2-digit",
                                minute: "2-digit",
                              }).format(end)
                              return (
                                <div
                                  key={`${entry.start_time}-${index}`}
                                  className="flex items-center justify-between rounded border px-3 py-2"
                                >
                                  <div>
                                    <p className="text-sm font-medium">
                                      {startTime} – {endTime}
                                    </p>
                                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                                      {entry.status}
                                    </p>
                                  </div>
                                  <Clock className="h-4 w-4 text-muted-foreground" />
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="groups">
              <Card>
                <CardHeader>
                  <CardTitle>Aktive Lerngruppen</CardTitle>
                  <CardDescription>Lerngruppen, die diesen Raum nutzen</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {[
                      {
                        title: "Elektrotechnik - Probeklausur",
                        time: "Heute, 16:00 - 18:00 Uhr",
                        participants: "3/8 Teilnehmer",
                        description: "Wir bereiten uns auf die Elektrotechnik-Klausur vor und lösen gemeinsam Übungen.",
                      },
                      {
                        title: "Mathematik Tutorium",
                        time: "Morgen, 14:00 - 16:00 Uhr",
                        participants: "5/10 Teilnehmer",
                        description:
                          "Wöchentliches Tutorium für Mathematik I. Wir besprechen die Übungsaufgaben der letzten Woche.",
                      },
                    ].map((group) => (
                      <div key={group.title} className="p-4 border rounded-lg space-y-3">
                        <div className="flex justify-between items-start">
                          <div>
                            <h3 className="font-semibold">{group.title}</h3>
                            <p className="text-sm text-muted-foreground">{group.time}</p>
                          </div>
                          <Badge>{group.participants}</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">{group.description}</p>
                        <Button size="sm" className="bg-blue-600 hover:bg-blue-700">
                          Beitreten
                        </Button>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        <div className="space-y-6">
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
              <CardTitle>Verfügbarkeit heute</CardTitle>
              <CardDescription>{availabilityLabel}</CardDescription>
            </CardHeader>
            <CardContent>
              {availabilitySlots.length === 0 ? (
                <p className="text-muted-foreground text-sm">{availabilityNote ?? "Heute liegen keine Buchungen vor."}</p>
              ) : (
                <div className="space-y-3">
                  {availabilitySlots.map((slot, index) => (
                    <div
                      key={`${slot.start_time}-${slot.end_time}-${index}`}
                      className="flex items-center justify-between rounded-lg border p-3"
                    >
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-muted-foreground" />
                        <span className="font-medium">
                          {slot.start_time} – {slot.end_time}
                        </span>
                      </div>
                      <Badge variant="secondary" className="text-red-700 bg-red-100">
                        Belegt
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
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
