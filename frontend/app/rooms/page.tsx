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
import { useToast } from "@/components/ui/use-toast"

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

type MeInfo = {
  id: number
  roles: string[]
  email: string
}

const STATUS_LABELS: Record<string, string> = {
  buchbar: "Buchbar",
  reserviert: "Reserviert",
  gesperrt: "Gesperrt",
  wartung: "Wartung",
}

export default function RoomsPage() {
  const { toast } = useToast()
  const [rooms, setRooms] = useState<Room[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [me, setMe] = useState<MeInfo | null>(null)
  const [adminLoading, setAdminLoading] = useState(false)
  const [newRoom, setNewRoom] = useState({
    code: "",
    building_code: "",
    floor: "0",
    room_number: "0",
    capacity: "1",
    status: "buchbar",
    has_beamer: false,
    has_hdmi: false,
    has_hybrid: false,
  })

  const [selectedBuilding, setSelectedBuilding] = useState("all")
  const [timeStart, setTimeStart] = useState("08:00")
  const [timeEnd, setTimeEnd] = useState("10:00")
  const [filterBeamer, setFilterBeamer] = useState(false)
  const [filterHdmi, setFilterHdmi] = useState(false)
  const [filterHybrid, setFilterHybrid] = useState(false)
  const [selectedDate, setSelectedDate] = useState("")

  const loadRooms = async () => {
    const res = await fetch("/api/rooms")
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.detail || "Die Räume konnten nicht geladen werden.")
    }
    setRooms(data?.rooms ?? [])
    setError(null)
  }

  useEffect(() => {
    let active = true
    loadRooms()
      .then(() => {
        if (!active) return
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

  useEffect(() => {
    let active = true
    fetch("/api/auth/me", { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        if (!active || !res.ok) return
        const payload = await res.json().catch(() => null)
        if (!payload) return
        setMe({ id: payload.id, email: payload.email, roles: payload.roles ?? [] })
      })
      .catch(() => {
        if (!active) return
      })
    return () => {
      active = false
    }
  }, [])

  const isAdmin = (me?.roles ?? []).map((role) => role.toLowerCase()).includes("admin")

  const handleCreateRoom = async () => {
    setAdminLoading(true)
    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newRoom.code,
          building_code: newRoom.building_code,
          floor: Number(newRoom.floor),
          room_number: Number(newRoom.room_number),
          capacity: Number(newRoom.capacity),
          status: newRoom.status,
          has_beamer: newRoom.has_beamer,
          has_hdmi: newRoom.has_hdmi,
          has_hybrid: newRoom.has_hybrid,
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Raum konnte nicht erstellt werden.")
      }
      await loadRooms()
      setNewRoom({
        code: "",
        building_code: "",
        floor: "0",
        room_number: "0",
        capacity: "1",
        status: "buchbar",
        has_beamer: true,
        has_hdmi: true,
        has_hybrid: true,
      })
      toast({ title: "Raum erstellt", description: "Der neue Raum wurde erfolgreich angelegt." })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Raum konnte nicht erstellt werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAdminLoading(false)
    }
  }

  const handleDeleteRoom = async (code: string) => {
    const confirmed = window.confirm(`Raum ${code} wirklich löschen?`)
    if (!confirmed) return
    setAdminLoading(true)
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: "DELETE",
        credentials: "include",
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.detail || "Raum konnte nicht gelöscht werden.")
      }
      await loadRooms()
      toast({ title: "Raum gelöscht", description: `Raum ${code} wurde gelöscht.` })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Raum konnte nicht gelöscht werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAdminLoading(false)
    }
  }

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

            {isAdmin && (
              <Card>
                <CardContent className="pt-6 space-y-4">
                  <h3 className="text-lg font-medium">Admin: Raum verwalten</h3>
                  <div className="space-y-2">
                    <Label>Raumcode</Label>
                    <Input
                      value={newRoom.code}
                      onChange={(e) => setNewRoom((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                      placeholder="z. B. B-101"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Gebäude</Label>
                    <Input
                      value={newRoom.building_code}
                      onChange={(e) => setNewRoom((prev) => ({ ...prev, building_code: e.target.value.toUpperCase() }))}
                      placeholder="z. B. B"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-2">
                      <Label>Etage</Label>
                      <Input
                        type="number"
                        value={newRoom.floor}
                        onChange={(e) => setNewRoom((prev) => ({ ...prev, floor: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Raumnummer</Label>
                      <Input
                        type="number"
                        value={newRoom.room_number}
                        onChange={(e) => setNewRoom((prev) => ({ ...prev, room_number: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Kapazität</Label>
                    <Input
                      type="number"
                      min={1}
                      value={newRoom.capacity}
                      onChange={(e) => setNewRoom((prev) => ({ ...prev, capacity: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Status</Label>
                    <Select
                      value={newRoom.status}
                      onValueChange={(value) => setNewRoom((prev) => ({ ...prev, status: value }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="buchbar">Buchbar</SelectItem>
                        <SelectItem value="reserviert">Reserviert</SelectItem>
                        <SelectItem value="gesperrt">Gesperrt</SelectItem>
                        <SelectItem value="wartung">Wartung</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Ausstattung festlegen</Label>
                    <div className="space-y-2 text-muted-foreground text-sm">
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="admin-beamer"
                          checked={newRoom.has_beamer}
                          onCheckedChange={(value) =>
                            setNewRoom((prev) => ({ ...prev, has_beamer: Boolean(value) }))
                          }
                        />
                        <label htmlFor="admin-beamer">Beamer vorhanden</label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="admin-hdmi"
                          checked={newRoom.has_hdmi}
                          onCheckedChange={(value) =>
                            setNewRoom((prev) => ({ ...prev, has_hdmi: Boolean(value) }))
                          }
                        />
                        <label htmlFor="admin-hdmi">HDMI-Anschluss vorhanden</label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="admin-wifi"
                          checked={newRoom.has_hybrid}
                          onCheckedChange={(value) =>
                            setNewRoom((prev) => ({ ...prev, has_hybrid: Boolean(value) }))
                          }
                        />
                        <label htmlFor="admin-wifi">WLAN verfügbar</label>
                      </div>
                    </div>
                  </div>
                  <Button onClick={handleCreateRoom} disabled={adminLoading} className="w-full">
                    Neuen Raum anlegen
                  </Button>
                </CardContent>
              </Card>
            )}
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
                          <div key={room.room_id} className="space-y-2">
                            <Card className="overflow-hidden">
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
                                        <span>{room.has_hybrid ? "WLAN verfügbar" : "Kein WLAN"}</span>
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
                            {isAdmin && (
                              <div className="flex justify-end">
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => handleDeleteRoom(room.code)}
                                  disabled={adminLoading}
                                >
                                  Raum löschen
                                </Button>
                              </div>
                            )}
                          </div>
                        ))
                      )}

                      <h2 className="text-lg font-semibold mt-8">{`Nicht verfügbare Räume (${unavailableRooms.length})`}</h2>
                      {unavailableRooms.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Keine nicht verfügbaren Räume gefunden.</p>
                      ) : (
                        unavailableRooms.map((room) => (
                          <div key={room.room_id} className="space-y-2">
                            <Card className="overflow-hidden">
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
                                        <span>{room.has_hybrid ? "WLAN verfügbar" : "Kein WLAN"}</span>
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
                            {isAdmin && (
                              <div className="flex justify-end">
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => handleDeleteRoom(room.code)}
                                  disabled={adminLoading}
                                >
                                  Raum löschen
                                </Button>
                              </div>
                            )}
                          </div>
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
