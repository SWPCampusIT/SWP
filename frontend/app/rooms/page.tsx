"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Checkbox } from "@/components/ui/checkbox"
import { MapPin, Clock, Users, Monitor, Wifi, ChevronRight } from "lucide-react"
import Link from "next/link"

type Room = {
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
}

const STATUS_LABELS: Record<string, string> = {
  buchbar: "Buchbar",
  reserviert: "Reserviert",
  gesperrt: "Gesperrt",
  wartung: "Wartung",
}

export default function RoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selectedBuilding, setSelectedBuilding] = useState("all")
  const [timeStart, setTimeStart] = useState("08:00")
  const [timeEnd, setTimeEnd] = useState("10:00")
  const [filterBeamer, setFilterBeamer] = useState(false)
  const [filterHdmi, setFilterHdmi] = useState(false)
  const [filterHybrid, setFilterHybrid] = useState(false)
  const [selectedDate, setSelectedDate] = useState("")

  useEffect(() => {
    let active = true
    fetch("/api/rooms")
      .then((res) => res.json())
      .then((data: { rooms?: Room[] }) => {
        if (!active) return
        setRooms(data?.rooms ?? [])
        setError(null)
      })
      .catch(() => {
        if (!active) return
        setError("Die Räume konnten nicht geladen werden.")
      })
      .finally(() => active && setIsLoading(false))
    return () => {
      active = false
    }
  }, [])

  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      if (selectedBuilding !== "all" && room.building_code !== selectedBuilding) return false
      if (filterBeamer && !room.has_beamer) return false
      if (filterHdmi && !room.has_hdmi) return false
      if (filterHybrid && !room.has_hybrid) return false
      return true
    })
  }, [rooms, selectedBuilding, filterBeamer, filterHdmi, filterHybrid])

  const availableRooms = useMemo(
    () => filteredRooms.filter((room) => room.status === "buchbar"),
    [filteredRooms],
  )
  const unavailableRooms = useMemo(
    () => filteredRooms.filter((room) => room.status !== "buchbar"),
    [filteredRooms],
  )

  const buildingOptions = useMemo(() => {
    const codes = new Set(rooms.map((room) => room.building_code))
    return Array.from(codes).sort()
  }, [rooms])

  return (
    <div className="container mx-auto px-4 py-8">
      <Tabs defaultValue="list" className="w-full">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-4 gap-2">
          <h1 className="text-3xl font-bold">Räume finden</h1>
        </div>
        <TabsList className="grid w-full max-w-md grid-cols-2 mb-8">
          <TabsTrigger value="list">Listenansicht</TabsTrigger>
          <TabsTrigger value="map">Gebäudeplan</TabsTrigger>
        </TabsList>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="md:col-span-1 space-y-6">
            <Card>
              <CardContent className="pt-6 space-y-4">
                <h3 className="text-lg font-medium">Filter</h3>

                <div className="space-y-2">
                  <Label htmlFor="building">Gebäude</Label>
                  <Select value={selectedBuilding} onValueChange={setSelectedBuilding}>
                    <SelectTrigger id="building">
                      <SelectValue placeholder="Alle Gebäude" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Gebäude</SelectItem>
                      {buildingOptions.map((code) => (
                        <SelectItem key={code} value={code}>
                          Gebäude {code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="date">Datum</Label>
                  <Input type="date" id="date" value={selectedDate} disabled onChange={(e) => setSelectedDate(e.target.value)} />
                </div>

                <div className="space-y-2">
                  <Label>Zeitraum</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="time" value={timeStart} disabled onChange={(e) => setTimeStart(e.target.value)} />
                    <Input type="time" value={timeEnd} disabled onChange={(e) => setTimeEnd(e.target.value)} />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Ausstattung</Label>
                  <div className="space-y-2 text-muted-foreground text-sm">
                    <div className="flex items-center space-x-2">
                      <Checkbox id="beamer" checked={filterBeamer} onCheckedChange={(value) => setFilterBeamer(Boolean(value))} />
                      <label htmlFor="beamer">Beamer</label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Checkbox id="hdmi" checked={filterHdmi} onCheckedChange={(value) => setFilterHdmi(Boolean(value))} />
                      <label htmlFor="hdmi">HDMI</label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Checkbox id="hybrid" checked={filterHybrid} onCheckedChange={(value) => setFilterHybrid(Boolean(value))} />
                      <label htmlFor="hybrid">Hybridtechnik</label>
                    </div>
                  </div>
                </div>

                <Button className="w-full" onClick={() => {
                  setSelectedBuilding("all")
                  setSelectedDate("")
                  setTimeStart("08:00")
                  setTimeEnd("10:00")
                  setFilterBeamer(false)
                  setFilterHdmi(false)
                  setFilterHybrid(false)
                }}>
                  Filter zuruecksetzen
                </Button>
              </CardContent>
            </Card>
          </div>

          <div className="md:col-span-3">
                <TabsContent value="list" className="mt-0 space-y-4">
                  {isLoading && <p className="text-sm text-muted-foreground">Lade Räume...</p>}
                  {error && <p className="text-sm text-destructive">{error}</p>}
                  {!isLoading && !error && filteredRooms.length === 0 && (
                    <p className="text-sm text-muted-foreground">Keine Räume gefunden.</p>
                  )}

                  {!isLoading && !error && filteredRooms.length > 0 && (
                    <>
                      <h2 className="text-lg font-semibold mt-2">{`Verfügbare Räume (${availableRooms.length})`}</h2>
                      {availableRooms.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Keine verfügbaren Räume gefunden.</p>
                      ) : (
                        availableRooms.map((room) => (
                          <Card key={room.room_id} className="overflow-hidden">
                            <CardContent className="p-0">
                              <Link href={`/rooms/${encodeURIComponent(room.code)}`} className="block hover:bg-gray-50">
                                <div className="p-6">
                                  <div className="flex justify-between items-start mb-4">
                                    <div>
                                      <h3 className="text-xl font-bold text-blue-600">Raum {room.code}</h3>
                                      <div className="flex items-center text-muted-foreground mt-1">
                                        <MapPin className="h-4 w-4 mr-1" />
                                        <span>
                                          Gebäude {room.building_code}, {room.floor}. Etage
                                        </span>
                                      </div>
                                    </div>
                                    <div
                                      className={`px-3 py-1 rounded-full text-sm font-medium ${
                                        room.status === "buchbar"
                                          ? "bg-green-100 text-green-800"
                                          : "bg-red-100 text-red-700"
                                      }`}
                                    >
                                      {STATUS_LABELS[room.status] ?? room.status}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-2 gap-4 mb-4">
                                    <div className="flex items-center">
                                      <Clock className="h-4 w-4 text-muted-foreground mr-2" />
                                      <span>Verfügbarkeit folgt</span>
                                    </div>
                                    <div className="flex items-center">
                                      <Users className="h-4 w-4 text-muted-foreground mr-2" />
                                      <span>{room.capacity} Sitzplätze</span>
                                    </div>
                                    <div className="flex items-center">
                                      <Monitor className="h-4 w-4 text-muted-foreground mr-2" />
                                      <span>{room.has_beamer ? "Beamer vorhanden" : "Kein Beamer"}</span>
                                    </div>
                                    <div className="flex items-center">
                                      <Wifi className="h-4 w-4 text-muted-foreground mr-2" />
                                      <span>WLAN verfügbar</span>
                                    </div>
                                  </div>

                                  <div className="flex justify-between items-center">
                                    <div className="text-sm text-muted-foreground">
                                      Weitere Details folgen in der nächsten Version.
                                    </div>
                                    <Button variant="ghost" size="sm" className="gap-1">
                                      Details <ChevronRight className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </div>
                              </Link>
                            </CardContent>
                          </Card>
                        ))
                      )}

                      <h2 className="text-lg font-semibold mt-8">{`Nicht verfügbare Räume (${unavailableRooms.length})`}</h2>
                      {unavailableRooms.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Keine nicht verfügbaren Räume gefunden.</p>
                      ) : (
                        unavailableRooms.map((room) => (
                          <Card key={room.room_id} className="overflow-hidden">
                            <CardContent className="p-0">
                              <Link href={`/rooms/${encodeURIComponent(room.code)}`} className="block hover:bg-gray-50">
                                <div className="p-6">
                                  <div className="flex justify-between items-start mb-4">
                                    <div>
                                      <h3 className="text-xl font-bold text-blue-600">Raum {room.code}</h3>
                                      <div className="flex items-center text-muted-foreground mt-1">
                                        <MapPin className="h-4 w-4 mr-1" />
                                        <span>
                                          Gebäude {room.building_code}, {room.floor}. Etage
                                        </span>
                                      </div>
                                    </div>
                                    <div
                                      className={`px-3 py-1 rounded-full text-sm font-medium ${
                                        room.status === "buchbar"
                                          ? "bg-green-100 text-green-800"
                                          : "bg-red-100 text-red-700"
                                      }`}
                                    >
                                      {STATUS_LABELS[room.status] ?? room.status}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-2 gap-4 mb-4">
                                    <div className="flex items-center">
                                      <Clock className="h-4 w-4 text-muted-foreground mr-2" />
                                      <span>Verfügbarkeit folgt</span>
                                    </div>
                                    <div className="flex items-center">
                                      <Users className="h-4 w-4 text-muted-foreground mr-2" />
                                      <span>{room.capacity} Sitzplätze</span>
                                    </div>
                                    <div className="flex items-center">
                                      <Monitor className="h-4 w-4 text-muted-foreground mr-2" />
                                      <span>{room.has_beamer ? "Beamer vorhanden" : "Kein Beamer"}</span>
                                    </div>
                                    <div className="flex items-center">
                                      <Wifi className="h-4 w-4 text-muted-foreground mr-2" />
                                      <span>WLAN verfügbar</span>
                                    </div>
                                  </div>

                                  <div className="flex justify-between items-center">
                                    <div className="text-sm text-muted-foreground">
                                      Weitere Details folgen in der nächsten Version.
                                    </div>
                                    <Button variant="ghost" size="sm" className="gap-1">
                                      Details <ChevronRight className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </div>
                              </Link>
                            </CardContent>
                          </Card>
                        ))
                      )}
                    </>
                  )}
                </TabsContent>

                <TabsContent value="map" className="mt-0">
                  <Card>
                    <CardContent className="p-6">
                      <div className="aspect-[4/3] bg-gray-100 rounded-lg flex items-center justify-center">
                        <p className="text-muted-foreground">Interaktiver Gebäudeplan wird hier angezeigt</p>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>
          </div>
        </div>
      </Tabs>
    </div>
  )
}
