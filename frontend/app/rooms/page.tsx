"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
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

type AdminManagedUser = {
  id: number
  email: string
  first_name?: string | null
  last_name?: string | null
  roles: string[]
  is_active: boolean
  is_banned: boolean
}

type BuildingHour = {
  weekday: number
  open_time: string
  close_time: string
}

type BuildingItem = {
  building_code: string
  room_count: number
  hours: BuildingHour[]
}

type BuildingHourFormRow = {
  weekday: number
  enabled: boolean
  open_time: string
  close_time: string
}

const STATUS_LABELS: Record<string, string> = {
  buchbar: "Buchbar",
  reserviert: "Reserviert",
  gesperrt: "Gesperrt",
  wartung: "Wartung",
}
const ROLE_OPTIONS = ["student", "faculty", "prof", "admin"] as const
const WEEKDAY_LABELS = [
  { weekday: 1, label: "Montag" },
  { weekday: 2, label: "Dienstag" },
  { weekday: 3, label: "Mittwoch" },
  { weekday: 4, label: "Donnerstag" },
  { weekday: 5, label: "Freitag" },
  { weekday: 6, label: "Samstag" },
  { weekday: 7, label: "Sonntag" },
] as const

export default function RoomsPage() {
  const { toast } = useToast()
  const [rooms, setRooms] = useState<Room[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [me, setMe] = useState<MeInfo | null>(null)
  const [adminLoading, setAdminLoading] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  const [adminUsers, setAdminUsers] = useState<AdminManagedUser[]>([])
  const [adminUsersLoading, setAdminUsersLoading] = useState(false)
  const [adminView, setAdminView] = useState<"rooms" | "users" | "buildings" | null>(null)
  const [adminUserQuery, setAdminUserQuery] = useState("")
  const [selectedAdminUserId, setSelectedAdminUserId] = useState<number | null>(null)
  const [buildings, setBuildings] = useState<BuildingItem[]>([])
  const [buildingsLoading, setBuildingsLoading] = useState(false)
  const [newBuildingCode, setNewBuildingCode] = useState("")
  const [createBuildingHours, setCreateBuildingHours] = useState<BuildingHourFormRow[]>([])
  const [selectedBuildingCode, setSelectedBuildingCode] = useState("")
  const [editBuildingHours, setEditBuildingHours] = useState<BuildingHourFormRow[]>([])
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
  const [editingRoomCode, setEditingRoomCode] = useState("")

  const [selectedBuilding, setSelectedBuilding] = useState("all")
  const [timeStart, setTimeStart] = useState("")
  const [timeEnd, setTimeEnd] = useState("")
  const [filterBeamer, setFilterBeamer] = useState(false)
  const [filterHdmi, setFilterHdmi] = useState(false)
  const [filterHybrid, setFilterHybrid] = useState(false)
  const [selectedDate, setSelectedDate] = useState("")
  const [availabilityRoomCodes, setAvailabilityRoomCodes] = useState<string[] | null>(null)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)

  const makeDefaultHours = (): BuildingHourFormRow[] =>
    WEEKDAY_LABELS.map((entry) => ({
      weekday: entry.weekday,
      enabled: entry.weekday !== 7,
      open_time: "06:00",
      close_time: "18:00",
    }))

  const toHourRows = (hours: BuildingHour[]): BuildingHourFormRow[] =>
    WEEKDAY_LABELS.map((entry) => {
      const found = hours.find((row) => row.weekday === entry.weekday)
      return {
        weekday: entry.weekday,
        enabled: Boolean(found),
        open_time: found?.open_time ?? "06:00",
        close_time: found?.close_time ?? "18:00",
      }
    })

  const serializeHours = (rows: BuildingHourFormRow[]) =>
    rows
      .filter((row) => row.enabled)
      .map((row) => ({
        weekday: row.weekday,
        open_time: row.open_time,
        close_time: row.close_time,
      }))

  const resetRoomForm = () => {
    setEditingRoomCode("")
    setNewRoom({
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
  }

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

  useEffect(() => {
    setCreateBuildingHours(makeDefaultHours())
  }, [])

  const isAdmin = (me?.roles ?? []).map((role) => role.toLowerCase()).includes("admin")

  const loadAdminUsers = async (query: string) => {
    const response = await fetch(`/api/auth/admin/users?q=${encodeURIComponent(query)}&limit=10`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(body?.detail || "Nutzer konnten nicht geladen werden.")
    }
    setAdminUsers(body?.users ?? [])
  }

  const loadBuildings = async () => {
    const response = await fetch("/api/rooms/buildings", { cache: "no-store" })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(body?.detail || "Gebäude konnten nicht geladen werden.")
    }
    setBuildings(body?.buildings ?? [])
  }

  useEffect(() => {
    if (!isAdmin) return
    const term = adminUserQuery.trim()
    if (term.length < 2) {
      setAdminUsers([])
      setSelectedAdminUserId(null)
      setAdminUsersLoading(false)
      return
    }
    let active = true
    setAdminUsersLoading(true)
    const timer = setTimeout(() => {
      loadAdminUsers(term)
        .catch((err) => {
          if (!active) return
          const message = err instanceof Error ? err.message : "Nutzer konnten nicht geladen werden."
          toast({ title: "Fehler", description: message, variant: "destructive" })
        })
        .finally(() => {
          if (active) setAdminUsersLoading(false)
        })
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [isAdmin, adminUserQuery, toast])

  useEffect(() => {
    let active = true
    setBuildingsLoading(true)
    loadBuildings()
      .catch((err) => {
        if (!active) return
        const message = err instanceof Error ? err.message : "Gebäude konnten nicht geladen werden."
        toast({ title: "Fehler", description: message, variant: "destructive" })
      })
      .finally(() => {
        if (active) setBuildingsLoading(false)
      })
    return () => {
      active = false
    }
  }, [toast])

  useEffect(() => {
    if (!selectedBuildingCode) {
      setEditBuildingHours([])
      return
    }
    const found = buildings.find((entry) => entry.building_code === selectedBuildingCode)
    if (!found) {
      setEditBuildingHours([])
      return
    }
    setEditBuildingHours(toHourRows(found.hours ?? []))
  }, [selectedBuildingCode, buildings])

  useEffect(() => {
    if (!editingRoomCode) return
    const selected = rooms.find((entry) => entry.code === editingRoomCode)
    if (!selected) return
    setNewRoom({
      code: selected.code,
      building_code: selected.building_code,
      floor: String(selected.floor),
      room_number: String(selected.room_number),
      capacity: String(selected.capacity),
      status: selected.status,
      has_beamer: selected.has_beamer,
      has_hdmi: selected.has_hdmi,
      has_hybrid: selected.has_hybrid,
    })
  }, [editingRoomCode, rooms])

  useEffect(() => {
    const hasTimeRange = Boolean(timeStart && timeEnd)
    if (!hasTimeRange) {
      setAvailabilityRoomCodes(null)
      setAvailabilityLoading(false)
      return
    }

    let active = true
    setAvailabilityLoading(true)
    const params = new URLSearchParams()
    params.set("start_time", timeStart)
    params.set("end_time", timeEnd)
    if (selectedDate) {
      params.set("date", selectedDate)
    }

    fetch(`/api/rooms/availability?${params.toString()}`, {
      method: "GET",
      cache: "no-store",
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(body?.detail || "Verfügbarkeiten konnten nicht geladen werden.")
        }
        if (!active) return
        setAvailabilityRoomCodes(Array.isArray(body?.room_codes) ? body.room_codes : [])
      })
      .catch((err) => {
        if (!active) return
        const message = err instanceof Error ? err.message : "Verfügbarkeiten konnten nicht geladen werden."
        toast({ title: "Fehler", description: message, variant: "destructive" })
        setAvailabilityRoomCodes([])
      })
      .finally(() => {
        if (active) setAvailabilityLoading(false)
      })

    return () => {
      active = false
    }
  }, [timeStart, timeEnd, selectedDate, toast])

  const handleCreateRoom = async () => {
    const normalizedCode = newRoom.code.trim().toUpperCase()
    const selectedBuilding = newRoom.building_code.trim().toUpperCase()
    if (!selectedBuilding) {
      toast({ title: "Fehler", description: "Bitte ein Gebäude auswählen.", variant: "destructive" })
      return
    }
    if (!normalizedCode.startsWith(selectedBuilding)) {
      toast({
        title: "Ungültiger Raumcode",
        description: `Der Raumcode muss mit ${selectedBuilding} beginnen.`,
        variant: "destructive",
      })
      return
    }

    setAdminLoading(true)
    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalizedCode,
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
      resetRoomForm()
      toast({ title: "Raum erstellt", description: "Der neue Raum wurde erfolgreich angelegt." })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Raum konnte nicht erstellt werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAdminLoading(false)
    }
  }

  const handleUpdateRoom = async () => {
    if (!editingRoomCode) return
    const normalizedCode = newRoom.code.trim().toUpperCase()
    const selectedBuilding = newRoom.building_code.trim().toUpperCase()
    if (!selectedBuilding) {
      toast({ title: "Fehler", description: "Bitte ein Gebäude auswählen.", variant: "destructive" })
      return
    }
    if (!normalizedCode.startsWith(selectedBuilding)) {
      toast({
        title: "Ungültiger Raumcode",
        description: `Der Raumcode muss mit ${selectedBuilding} beginnen.`,
        variant: "destructive",
      })
      return
    }

    setAdminLoading(true)
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(editingRoomCode)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalizedCode,
          building_code: selectedBuilding,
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
        throw new Error(body?.detail || "Raum konnte nicht aktualisiert werden.")
      }
      await loadRooms()
      setEditingRoomCode(normalizedCode)
      toast({ title: "Raum aktualisiert", description: `Raum ${normalizedCode} wurde gespeichert.` })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Raum konnte nicht aktualisiert werden."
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

  const handleCreateBuilding = async () => {
    const normalizedCode = newBuildingCode.trim().toUpperCase()
    if (!normalizedCode) {
      toast({ title: "Fehler", description: "Bitte einen Gebäudecode wählen.", variant: "destructive" })
      return
    }
    setAdminLoading(true)
    try {
      const response = await fetch("/api/rooms/buildings", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          building_code: normalizedCode,
          hours: serializeHours(createBuildingHours),
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Gebäude konnte nicht angelegt werden.")
      }
      await loadBuildings()
      setNewBuildingCode("")
      setCreateBuildingHours(makeDefaultHours())
      toast({ title: "Gebäude erstellt", description: "Gebäude und Zeiten wurden gespeichert." })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gebäude konnte nicht angelegt werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAdminLoading(false)
    }
  }

  const handleSaveBuildingHours = async () => {
    if (!selectedBuildingCode) return
    setAdminLoading(true)
    try {
      const response = await fetch(`/api/rooms/buildings/${encodeURIComponent(selectedBuildingCode)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hours: serializeHours(editBuildingHours) }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Gebäudezeiten konnten nicht gespeichert werden.")
      }
      await loadBuildings()
      toast({ title: "Zeiten gespeichert", description: `Öffnungszeiten für ${selectedBuildingCode} aktualisiert.` })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gebäudezeiten konnten nicht gespeichert werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAdminLoading(false)
    }
  }

  const handleDeleteBuilding = async () => {
    if (!selectedBuildingCode) return
    setAdminLoading(true)
    try {
      const first = await fetch(`/api/rooms/buildings/${encodeURIComponent(selectedBuildingCode)}`, {
        method: "DELETE",
        credentials: "include",
      })
      if (first.ok) {
        await loadBuildings()
        setSelectedBuildingCode("")
        toast({ title: "Gebäude gelöscht", description: `${selectedBuildingCode} wurde gelöscht.` })
        return
      }
      const body = await first.json().catch(() => null)
      const details = body?.detail
      const nestedDetail = typeof details === "object" ? details?.detail : null
      const deletedRooms = typeof details === "object" ? details?.deleted_rooms : null
      const deletedBookings = typeof details === "object" ? details?.deleted_bookings : null
      if (first.status === 409) {
        const warning = `${nestedDetail || "Gebäude hat noch Räume."}\nRäume: ${deletedRooms ?? "?"}, Buchungen: ${deletedBookings ?? "?"}\nFortfahren?`
        if (!window.confirm(warning)) {
          return
        }
        const forced = await fetch(`/api/rooms/buildings/${encodeURIComponent(selectedBuildingCode)}?force=true`, {
          method: "DELETE",
          credentials: "include",
        })
        const forcedBody = await forced.json().catch(() => null)
        if (!forced.ok) {
          throw new Error(forcedBody?.detail || "Gebäude konnte nicht gelöscht werden.")
        }
        await loadBuildings()
        await loadRooms()
        setSelectedBuildingCode("")
        toast({
          title: "Gebäude gelöscht",
          description: `Gelöschte Räume: ${forcedBody?.deleted_rooms ?? 0}, gelöschte Buchungen: ${forcedBody?.deleted_bookings ?? 0}.`,
        })
        return
      }
      throw new Error(body?.detail || "Gebäude konnte nicht gelöscht werden.")
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gebäude konnte nicht gelöscht werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAdminLoading(false)
    }
  }

  const handleAdminSaveUser = async (user: AdminManagedUser) => {
    setAdminLoading(true)
    try {
      const response = await fetch(`/api/auth/admin/users/${user.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roles: user.roles,
          is_banned: user.is_banned,
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Nutzer konnte nicht aktualisiert werden.")
      }
      setAdminUsers((prev) => prev.map((entry) => (entry.id === user.id ? body : entry)))
      toast({ title: "Nutzer aktualisiert", description: `${user.email} wurde aktualisiert.` })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Nutzer konnte nicht aktualisiert werden."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setAdminLoading(false)
    }
  }

  const handleExportBookings = async (format: "csv" | "excel") => {
    setExportLoading(true)
    try {
      const response = await fetch(`/api/bookings/export?format=${format}`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.detail || "Export fehlgeschlagen.")
      }

      const blob = await response.blob()
      const disposition = response.headers.get("content-disposition") || ""
      const match = disposition.match(/filename=\"?([^\";]+)\"?/)
      const fallback = `buchungsdaten.${format === "excel" ? "xls" : "csv"}`
      const filename = (match?.[1] || fallback).trim()

      const url = window.URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)

      toast({ title: "Export gestartet", description: `Buchungsdaten wurden als ${format.toUpperCase()} exportiert.` })
    } catch (err) {
      const message = err instanceof Error ? err.message : "Export fehlgeschlagen."
      toast({ title: "Fehler", description: message, variant: "destructive" })
    } finally {
      setExportLoading(false)
    }
  }

  const filteredRooms = useMemo(() => {
    const hasTimeRange = Boolean(timeStart && timeEnd)
    const availableCodeSet = hasTimeRange && availabilityRoomCodes ? new Set(availabilityRoomCodes) : null
    return rooms.filter((room) => {
      if (selectedBuilding !== "all" && room.building_code !== selectedBuilding) return false
      if (filterBeamer && !room.has_beamer) return false
      if (filterHdmi && !room.has_hdmi) return false
      if (filterHybrid && !room.has_hybrid) return false
      if (hasTimeRange && availableCodeSet && !availableCodeSet.has(room.code)) return false
      return true
    })
  }, [rooms, selectedBuilding, filterBeamer, filterHdmi, filterHybrid, timeStart, timeEnd, availabilityRoomCodes])

  const availableRooms = useMemo(
    () => filteredRooms.filter((room) => room.status === "buchbar"),
    [filteredRooms],
  )
  const unavailableRooms = useMemo(
    () => filteredRooms.filter((room) => room.status !== "buchbar"),
    [filteredRooms],
  )

  const buildingOptions = useMemo(() => {
    const codes = new Set<string>()
    buildings.forEach((entry) => {
      if (entry.building_code) codes.add(entry.building_code)
    })
    rooms.forEach((room) => {
      if (room.building_code) codes.add(room.building_code)
    })
    return Array.from(codes).sort()
  }, [buildings, rooms])
  const adminBuildingOptions = useMemo(() => {
    const fromBuildingHours = buildings.map((entry) => entry.building_code).filter(Boolean)
    if (fromBuildingHours.length > 0) {
      return Array.from(new Set(fromBuildingHours)).sort()
    }
    const fromRooms = rooms.map((entry) => entry.building_code).filter(Boolean)
    return Array.from(new Set(fromRooms)).sort()
  }, [buildings, rooms])
  const hasBuildingHoursOptions = buildings.length > 0

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-4 gap-2">
        <h1 className="text-3xl font-bold">Räume finden</h1>
      </div>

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
                  <Input type="date" id="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} />
                </div>

                <div className="space-y-2">
                  <Label>Zeitraum</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="time" value={timeStart} onChange={(e) => setTimeStart(e.target.value)} />
                    <Input type="time" value={timeEnd} onChange={(e) => setTimeEnd(e.target.value)} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Wenn kein Datum gesetzt ist, wird heute verwendet.
                  </p>
                  {availabilityLoading ? (
                    <p className="text-xs text-muted-foreground">Prüfe freie Räume für den gewählten Zeitraum...</p>
                  ) : null}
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
                      <label htmlFor="hybrid">WLAN</label>
                    </div>
                  </div>
                </div>

                <Button className="w-full" onClick={() => {
                  setSelectedBuilding("all")
                  setSelectedDate("")
                  setTimeStart("")
                  setTimeEnd("")
                  setFilterBeamer(false)
                  setFilterHdmi(false)
                  setFilterHybrid(false)
                }}>
                  Filter zurücksetzen
                </Button>
              </CardContent>
            </Card>

            {isAdmin && (
              <>
                <Card>
                  <CardContent className="pt-6 space-y-3">
                    <h3 className="text-lg font-medium">Admin-Funktionen</h3>
                    <div className="grid grid-cols-1 gap-2">
                      <Button
                        type="button"
                        variant={adminView === "rooms" ? "default" : "outline"}
                        onClick={() => setAdminView("rooms")}
                      >
                        Admin: Raum verwalten
                      </Button>
                      <Button
                        type="button"
                        variant={adminView === "users" ? "default" : "outline"}
                        onClick={() => setAdminView("users")}
                      >
                        Admin: Nutzer verwalten
                      </Button>
                      <Button
                        type="button"
                        variant={adminView === "buildings" ? "default" : "outline"}
                        onClick={() => setAdminView("buildings")}
                      >
                        Admin: Gebäude verwalten
                      </Button>
                    </div>
                    <div className="rounded-md border p-3 space-y-2">
                      <p className="text-sm font-medium">Export von Buchungsdaten</p>
                      <p className="text-xs text-muted-foreground">Raumbelegungen als CSV oder Excel herunterladen.</p>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleExportBookings("csv")}
                          disabled={exportLoading}
                        >
                          CSV exportieren
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleExportBookings("excel")}
                          disabled={exportLoading}
                        >
                          Excel exportieren
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {adminView === "rooms" && (
                <Card>
                  <CardContent className="pt-6 space-y-4">
                    <h3 className="text-lg font-medium">Admin: Raum verwalten</h3>
                    <div className="space-y-2">
                      <Label>Vorhandenen Raum bearbeiten</Label>
                      <Select value={editingRoomCode} onValueChange={setEditingRoomCode}>
                        <SelectTrigger>
                          <SelectValue placeholder="Raum auswählen (optional)" />
                        </SelectTrigger>
                        <SelectContent>
                          {rooms
                            .slice()
                            .sort((a, b) => a.code.localeCompare(b.code))
                            .map((room) => (
                              <SelectItem key={`edit-room-${room.code}`} value={room.code}>
                                {room.code} ({room.building_code}, Etage {room.floor})
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Bei Auswahl werden die Felder automatisch mit den aktuellen Raumdaten gefüllt.
                      </p>
                    </div>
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
                      <Select
                        value={newRoom.building_code}
                        onValueChange={(value) => setNewRoom((prev) => ({ ...prev, building_code: value }))}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Gebäude auswählen" />
                        </SelectTrigger>
                        <SelectContent>
                          {adminBuildingOptions.map((code) => (
                            <SelectItem key={code} value={code}>
                              Gebäude {code}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {buildingsLoading ? (
                        <p className="text-xs text-muted-foreground">Gebäude werden geladen...</p>
                      ) : adminBuildingOptions.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Keine Gebäudezeiten vorhanden. Bitte zuerst im Bereich "Admin: Gebäude verwalten" ein Gebäude anlegen.
                        </p>
                      ) : !hasBuildingHoursOptions ? (
                        <p className="text-xs text-muted-foreground">
                          Es wurden keine Gebäudezeiten gefunden. Auswahl nutzt aktuell vorhandene Raum-Gebäude als Fallback.
                        </p>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        onClick={editingRoomCode ? handleUpdateRoom : handleCreateRoom}
                        disabled={adminLoading}
                        className="w-full"
                      >
                        {editingRoomCode ? "Raum speichern" : "Raum anlegen"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={resetRoomForm}
                        disabled={adminLoading}
                        className="w-full"
                      >
                        Zurücksetzen
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                )}

                {adminView === "users" && (
                <Card>
                  <CardContent className="pt-6 space-y-3">
                    <h3 className="text-lg font-medium">Admin: Nutzer verwalten</h3>
                    <div className="space-y-2">
                      <Label className="text-xs">Nutzer suchen (Name oder E-Mail)</Label>
                      <Input
                        value={adminUserQuery}
                        onChange={(event) => {
                          setAdminUserQuery(event.target.value)
                          setSelectedAdminUserId(null)
                        }}
                        placeholder="z. B. max.mustermann oder @hs-bochum.de"
                      />
                    </div>
                    {adminUserQuery.trim().length < 2 ? (
                      <p className="text-sm text-muted-foreground">Mindestens 2 Zeichen eingeben.</p>
                    ) : adminUsersLoading ? (
                      <p className="text-sm text-muted-foreground">Suche läuft...</p>
                    ) : adminUsers.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Keine passenden Nutzer gefunden.</p>
                    ) : (
                      <div className="space-y-2 rounded-md border p-2 max-h-40 overflow-y-auto">
                        {adminUsers.map((user) => {
                          const displayName = [user.first_name, user.last_name].filter(Boolean).join(" ").trim()
                          const selected = selectedAdminUserId === user.id
                          return (
                            <button
                              key={user.id}
                              type="button"
                              className={`w-full rounded px-2 py-1 text-left text-sm ${selected ? "bg-blue-50 text-blue-700" : "hover:bg-muted"}`}
                              onClick={() => setSelectedAdminUserId(user.id)}
                            >
                              <span className="font-medium">{user.email}</span>
                              {displayName ? <span className="block text-xs text-muted-foreground">{displayName}</span> : null}
                            </button>
                          )
                        })}
                      </div>
                    )}
                    {selectedAdminUserId ? (
                      (() => {
                        const user = adminUsers.find((entry) => entry.id === selectedAdminUserId)
                        if (!user) return <p className="text-sm text-muted-foreground">Nutzer nicht mehr in den Suchergebnissen.</p>
                        return (
                          <div className="rounded-md border p-3 space-y-2">
                            <p className="text-xs text-muted-foreground">#{user.id}</p>
                            <p className="text-sm font-medium">{user.email}</p>
                            <div className="space-y-1">
                              <Label className="text-xs">Rollen</Label>
                              <div className="grid grid-cols-2 gap-2 text-xs">
                                {ROLE_OPTIONS.map((role) => (
                                  <label key={`${user.id}-${role}`} className="flex items-center gap-2">
                                    <Checkbox
                                      checked={user.roles.includes(role)}
                                      onCheckedChange={(checked) =>
                                        setAdminUsers((prev) =>
                                          prev.map((entry) => {
                                            if (entry.id !== user.id) return entry
                                            const nextRoles = checked
                                              ? Array.from(new Set([...entry.roles, role]))
                                              : entry.roles.filter((r) => r !== role)
                                            return { ...entry, roles: nextRoles }
                                          }),
                                        )
                                      }
                                    />
                                    <span>{role}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                            <label className="flex items-center gap-2 text-xs">
                              <Checkbox
                                checked={user.is_banned}
                                onCheckedChange={(checked) =>
                                  setAdminUsers((prev) =>
                                    prev.map((entry) =>
                                      entry.id === user.id ? { ...entry, is_banned: Boolean(checked) } : entry,
                                    ),
                                  )
                                }
                              />
                              <span>Nutzer sperren</span>
                            </label>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleAdminSaveUser(user)}
                              disabled={adminLoading}
                            >
                              Änderungen speichern
                            </Button>
                          </div>
                        )
                      })()
                    ) : null}
                  </CardContent>
                </Card>
                )}

                {adminView === "buildings" && (
                <Card>
                  <CardContent className="pt-6 space-y-4">
                    <h3 className="text-lg font-medium">Admin: Gebäude verwalten</h3>

                    <div className="space-y-2">
                      <Label>Neues Gebäude</Label>
                      <Input
                        value={newBuildingCode}
                        onChange={(event) => setNewBuildingCode(event.target.value.toUpperCase())}
                        placeholder="z. B. BLUEBOX, E oder F"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs">Öffnungszeiten für neues Gebäude</Label>
                      <div className="space-y-2 rounded-md border p-2">
                        {WEEKDAY_LABELS.map((entry, index) => {
                          const row = createBuildingHours[index]
                          if (!row) return null
                          return (
                            <div key={`new-hours-${entry.weekday}`} className="grid grid-cols-12 items-center gap-2">
                              <label className="col-span-5 flex items-center gap-2 text-xs">
                                <Checkbox
                                  checked={row.enabled}
                                  onCheckedChange={(checked) =>
                                    setCreateBuildingHours((prev) =>
                                      prev.map((item) =>
                                        item.weekday === entry.weekday ? { ...item, enabled: Boolean(checked) } : item,
                                      ),
                                    )
                                  }
                                />
                                <span>{entry.label}</span>
                              </label>
                              <Input
                                type="time"
                                className="col-span-3"
                                value={row.open_time}
                                disabled={!row.enabled}
                                onChange={(event) =>
                                  setCreateBuildingHours((prev) =>
                                    prev.map((item) =>
                                      item.weekday === entry.weekday ? { ...item, open_time: event.target.value } : item,
                                    ),
                                  )
                                }
                              />
                              <Input
                                type="time"
                                className="col-span-3"
                                value={row.close_time}
                                disabled={!row.enabled}
                                onChange={(event) =>
                                  setCreateBuildingHours((prev) =>
                                    prev.map((item) =>
                                      item.weekday === entry.weekday ? { ...item, close_time: event.target.value } : item,
                                    ),
                                  )
                                }
                              />
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    <Button onClick={handleCreateBuilding} disabled={adminLoading} className="w-full">
                      Gebäude anlegen
                    </Button>

                    <div className="h-px bg-border" />

                    <div className="space-y-2">
                      <Label>Vorhandenes Gebäude</Label>
                      <Select value={selectedBuildingCode} onValueChange={setSelectedBuildingCode} disabled={buildingsLoading}>
                        <SelectTrigger>
                          <SelectValue placeholder={buildingsLoading ? "Lade Gebäude..." : "Gebäude auswählen"} />
                        </SelectTrigger>
                        <SelectContent>
                          {buildings.map((item) => (
                            <SelectItem key={`existing-building-${item.building_code}`} value={item.building_code}>
                              {`Gebäude ${item.building_code} (${item.room_count} Räume)`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {selectedBuildingCode ? (
                      <div className="space-y-2">
                        <Label className="text-xs">Öffnungszeiten bearbeiten</Label>
                        <div className="space-y-2 rounded-md border p-2">
                          {WEEKDAY_LABELS.map((entry, index) => {
                            const row = editBuildingHours[index]
                            if (!row) return null
                            return (
                              <div key={`edit-hours-${entry.weekday}`} className="grid grid-cols-12 items-center gap-2">
                                <label className="col-span-5 flex items-center gap-2 text-xs">
                                  <Checkbox
                                    checked={row.enabled}
                                    onCheckedChange={(checked) =>
                                      setEditBuildingHours((prev) =>
                                        prev.map((item) =>
                                          item.weekday === entry.weekday ? { ...item, enabled: Boolean(checked) } : item,
                                        ),
                                      )
                                    }
                                  />
                                  <span>{entry.label}</span>
                                </label>
                                <Input
                                  type="time"
                                  className="col-span-3"
                                  value={row.open_time}
                                  disabled={!row.enabled}
                                  onChange={(event) =>
                                    setEditBuildingHours((prev) =>
                                      prev.map((item) =>
                                        item.weekday === entry.weekday ? { ...item, open_time: event.target.value } : item,
                                      ),
                                    )
                                  }
                                />
                                <Input
                                  type="time"
                                  className="col-span-3"
                                  value={row.close_time}
                                  disabled={!row.enabled}
                                  onChange={(event) =>
                                    setEditBuildingHours((prev) =>
                                      prev.map((item) =>
                                        item.weekday === entry.weekday ? { ...item, close_time: event.target.value } : item,
                                      ),
                                    )
                                  }
                                />
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        onClick={handleSaveBuildingHours}
                        disabled={adminLoading || !selectedBuildingCode}
                      >
                        Zeiten speichern
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={handleDeleteBuilding}
                        disabled={adminLoading || !selectedBuildingCode}
                      >
                        Gebäude löschen
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                )}
              </>
            )}
          </div>

        <div className="md:col-span-3">
                <div className="mt-0 space-y-4">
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
                </div>
        </div>
      </div>
    </div>
  )
}
