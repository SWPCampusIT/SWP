import { notFound } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { MapPin, Users, Monitor, Wifi } from "lucide-react"

type RoomDetail = {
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

const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")

async function fetchRoom(code: string): Promise<RoomDetail | null> {
  const res = await fetch(`${BASE_URL}/api/rooms/${encodeURIComponent(code)}`, {
    cache: "no-store",
  })
  if (!res.ok) return null
  return res.json()
}

export default async function RoomDetailPage({ params }: { params: { code: string } }) {
  const room = await fetchRoom(params.code)
  if (!room) {
    notFound()
  }

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">
            Gebäude {room.building_code} · {room.floor}. Etage
          </p>
          <h1 className="text-3xl font-bold">Raum {room.code}</h1>
          {room.name && <p className="text-muted-foreground">{room.name}</p>}
        </div>
        <Button asChild variant="outline">
          <Link href="/rooms">Zur Übersicht</Link>
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-600" />
              <span>{room.capacity} Sitzplätze</span>
            </div>
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4 text-blue-600" />
              <span>{room.has_beamer ? "Beamer vorhanden" : "Kein Beamer"}</span>
            </div>
            <div className="flex items-center gap-2">
              <Wifi className="h-4 w-4 text-blue-600" />
              <span>WLAN verfügbar</span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-blue-600" />
              <span>Raumstatus: {room.status === "frei" ? "Buchbar" : "Derzeit nicht verfügbar"}</span>
            </div>
            <div className="pt-2">
              <p className="text-sm text-muted-foreground">
                {room.description ?? "Weitere Informationen folgen in Kürze."}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Buchung</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Die Buchungsfunktionalität wird aktuell vorbereitet. Bald kannst du diesen Raum direkt reservieren.
            </p>
            <Button disabled className="w-full">
              Buchen (Demnächst)
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
