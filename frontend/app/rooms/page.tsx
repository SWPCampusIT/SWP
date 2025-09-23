import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Checkbox } from "@/components/ui/checkbox"
import { MapPin, Clock, Users, Monitor, Wifi, ChevronRight } from "lucide-react"
import Link from "next/link"

export default function RoomsPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-8">Räume finden</h1>

      <Tabs defaultValue="list" className="w-full">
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
                  <Select defaultValue="all">
                    <SelectTrigger id="building">
                      <SelectValue placeholder="Alle Gebäude" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Gebäude</SelectItem>
                      <SelectItem value="a">Gebäude A</SelectItem>
                      <SelectItem value="b">Gebäude B</SelectItem>
                      <SelectItem value="c">Gebäude C</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="floor">Etage</Label>
                  <Select defaultValue="all">
                    <SelectTrigger id="floor">
                      <SelectValue placeholder="Alle Etagen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle Etagen</SelectItem>
                      <SelectItem value="eg">Erdgeschoss</SelectItem>
                      <SelectItem value="1">1. Etage</SelectItem>
                      <SelectItem value="2">2. Etage</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="time">Zeitraum</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="time" id="time-start" defaultValue="08:00" />
                    <Input type="time" id="time-end" defaultValue="10:00" />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="date">Datum</Label>
                  <Input type="date" id="date" />
                </div>

                <div className="space-y-2">
                  <Label>Ausstattung</Label>
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2">
                      <Checkbox id="beamer" />
                      <label
                        htmlFor="beamer"
                        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                      >
                        Beamer
                      </label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Checkbox id="hdmi" />
                      <label
                        htmlFor="hdmi"
                        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                      >
                        HDMI
                      </label>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Checkbox id="hybrid" />
                      <label
                        htmlFor="hybrid"
                        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                      >
                        Hybridtechnik
                      </label>
                    </div>
                  </div>
                </div>

                <Button className="w-full bg-blue-600 hover:bg-blue-700">Filter anwenden</Button>
              </CardContent>
            </Card>
          </div>

          <div className="md:col-span-3">
            <TabsContent value="list" className="mt-0">
              <div className="space-y-4">
                {[...Array(5)].map((_, i) => (
                  <Card key={i} className="overflow-hidden">
                    <CardContent className="p-0">
                      <Link href={`/rooms/A${i + 101}`} className="block hover:bg-gray-50">
                        <div className="p-6">
                          <div className="flex justify-between items-start mb-4">
                            <div>
                              <h3 className="text-xl font-bold text-blue-600">Raum A{i + 101}</h3>
                              <div className="flex items-center text-muted-foreground mt-1">
                                <MapPin className="h-4 w-4 mr-1" />
                                <span>Gebäude A, {(i % 3) + 1}. Etage</span>
                              </div>
                            </div>
                            <div className="bg-green-100 text-green-800 px-3 py-1 rounded-full text-sm font-medium">
                              Frei
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-4 mb-4">
                            <div className="flex items-center">
                              <Clock className="h-4 w-4 text-muted-foreground mr-2" />
                              <span>Frei bis 14:00 Uhr</span>
                            </div>
                            <div className="flex items-center">
                              <Users className="h-4 w-4 text-muted-foreground mr-2" />
                              <span>{20 + i * 5} Sitzplätze</span>
                            </div>
                            <div className="flex items-center">
                              <Monitor className="h-4 w-4 text-muted-foreground mr-2" />
                              <span>{i % 2 === 0 ? "Beamer vorhanden" : "Kein Beamer"}</span>
                            </div>
                            <div className="flex items-center">
                              <Wifi className="h-4 w-4 text-muted-foreground mr-2" />
                              <span>WLAN verfügbar</span>
                            </div>
                          </div>

                          <div className="flex justify-between items-center">
                            <div className="text-sm text-muted-foreground">
                              {i % 3 === 0
                                ? "2 Lerngruppen aktiv"
                                : i % 3 === 1
                                  ? "1 Lerngruppe aktiv"
                                  : "Keine aktiven Lerngruppen"}
                            </div>
                            <Button variant="ghost" size="sm" className="gap-1">
                              Details <ChevronRight className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </Link>
                    </CardContent>
                  </Card>
                ))}
              </div>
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
