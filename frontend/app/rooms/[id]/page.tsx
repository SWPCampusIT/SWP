import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Clock, MapPin, Monitor, Users, Wifi, Bookmark, Share2 } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import RoomBookingForm from "@/components/room-booking-form"

export default function RoomDetailPage({ params }: { params: { id: string } }) {
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex flex-col md:flex-row justify-between items-start gap-4 mb-8">
        <div>
          <div className="flex items-center gap-2 text-muted-foreground mb-2">
            <Link href="/rooms" className="hover:underline">
              Räume
            </Link>
            <span>/</span>
            <span>{params.id}</span>
          </div>
          <h1 className="text-3xl font-bold">Raum {params.id}</h1>
          <div className="flex items-center text-muted-foreground mt-1">
            <MapPin className="h-4 w-4 mr-1" />
            <span>Gebäude A, 1. Etage</span>
          </div>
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
                  src="/placeholder.svg?height=400&width=800"
                  alt={`Bild von Raum ${params.id}`}
                  fill
                  className="object-cover"
                />
              </div>
            </CardContent>
          </Card>

          <Tabs defaultValue="details">
            <TabsList>
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="schedule">Zeitplan</TabsTrigger>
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
                      <span>30 Sitzplätze</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Monitor className="h-5 w-5 text-blue-600" />
                      <span>Beamer vorhanden</span>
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
                      <span>HDMI-Anschluss</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Standort</CardTitle>
                  <CardDescription>Wo befindet sich der Raum?</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="aspect-[16/9] bg-gray-100 rounded-lg flex items-center justify-center mb-4">
                    <p className="text-muted-foreground">Karte wird hier angezeigt</p>
                  </div>
                  <p className="text-muted-foreground">Gebäude A, 1. Etage, Raum {params.id}</p>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="schedule">
              <Card>
                <CardHeader>
                  <CardTitle>Zeitplan für heute</CardTitle>
                  <CardDescription>Verfügbarkeit des Raums</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex items-center gap-4 p-3 rounded-lg border">
                      <div className="bg-green-100 text-green-800 px-3 py-1 rounded-full text-sm font-medium">Frei</div>
                      <div className="flex items-center">
                        <Clock className="h-4 w-4 text-muted-foreground mr-2" />
                        <span>08:00 - 10:00 Uhr</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 p-3 rounded-lg border">
                      <div className="bg-red-100 text-red-800 px-3 py-1 rounded-full text-sm font-medium">Belegt</div>
                      <div className="flex items-center">
                        <Clock className="h-4 w-4 text-muted-foreground mr-2" />
                        <span>10:00 - 12:00 Uhr</span>
                      </div>
                      <div className="ml-auto text-sm text-muted-foreground">Vorlesung: Informatik I</div>
                    </div>

                    <div className="flex items-center gap-4 p-3 rounded-lg border">
                      <div className="bg-green-100 text-green-800 px-3 py-1 rounded-full text-sm font-medium">Frei</div>
                      <div className="flex items-center">
                        <Clock className="h-4 w-4 text-muted-foreground mr-2" />
                        <span>12:00 - 14:00 Uhr</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 p-3 rounded-lg border">
                      <div className="bg-green-100 text-green-800 px-3 py-1 rounded-full text-sm font-medium">Frei</div>
                      <div className="flex items-center">
                        <Clock className="h-4 w-4 text-muted-foreground mr-2" />
                        <span>14:00 - 16:00 Uhr</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 p-3 rounded-lg border">
                      <div className="bg-red-100 text-red-800 px-3 py-1 rounded-full text-sm font-medium">Belegt</div>
                      <div className="flex items-center">
                        <Clock className="h-4 w-4 text-muted-foreground mr-2" />
                        <span>16:00 - 18:00 Uhr</span>
                      </div>
                      <div className="ml-auto text-sm text-muted-foreground">Lerngruppe: Elektrotechnik</div>
                    </div>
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
                    <div className="p-4 border rounded-lg">
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <h3 className="font-semibold">Elektrotechnik - Probeklausur</h3>
                          <p className="text-sm text-muted-foreground">Heute, 16:00 - 18:00 Uhr</p>
                        </div>
                        <Badge>3/8 Teilnehmer</Badge>
                      </div>
                      <p className="text-sm mb-4">
                        Wir bereiten uns auf die Elektrotechnik-Klausur vor und lösen gemeinsam Übungsaufgaben.
                      </p>
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-700">
                        Beitreten
                      </Button>
                    </div>

                    <div className="p-4 border rounded-lg">
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <h3 className="font-semibold">Mathematik Tutorium</h3>
                          <p className="text-sm text-muted-foreground">Morgen, 14:00 - 16:00 Uhr</p>
                        </div>
                        <Badge>5/10 Teilnehmer</Badge>
                      </div>
                      <p className="text-sm mb-4">
                        Wöchentliches Tutorium für Mathematik I. Wir besprechen die Übungsaufgaben der letzten Woche.
                      </p>
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-700">
                        Beitreten
                      </Button>
                    </div>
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
              <RoomBookingForm roomId={params.id} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Verfügbarkeit heute</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm">08:00 - 10:00</span>
                  <Badge variant="outline" className="bg-green-50 text-green-700 hover:bg-green-50">
                    Frei
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm">10:00 - 12:00</span>
                  <Badge variant="outline" className="bg-red-50 text-red-700 hover:bg-red-50">
                    Belegt
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm">12:00 - 14:00</span>
                  <Badge variant="outline" className="bg-green-50 text-green-700 hover:bg-green-50">
                    Frei
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm">14:00 - 16:00</span>
                  <Badge variant="outline" className="bg-green-50 text-green-700 hover:bg-green-50">
                    Frei
                  </Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm">16:00 - 18:00</span>
                  <Badge variant="outline" className="bg-red-50 text-red-700 hover:bg-red-50">
                    Belegt
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
