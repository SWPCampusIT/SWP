import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { MapPin, MoreHorizontal, Users } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import Link from "next/link"

export default function BookingsPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-8">Meine Buchungen</h1>

      <Tabs defaultValue="upcoming">
        <TabsList className="mb-8">
          <TabsTrigger value="upcoming">Anstehend</TabsTrigger>
          <TabsTrigger value="past">Vergangen</TabsTrigger>
          <TabsTrigger value="recurring">Regelmäßig</TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming" className="space-y-6">
          {[...Array(3)].map((_, i) => (
            <Card key={i}>
              <CardContent className="p-0">
                <div className="flex flex-col md:flex-row">
                  <div className="p-6 md:w-1/4 flex flex-col justify-center items-center bg-blue-50 text-blue-800 md:rounded-l-lg">
                    <div className="text-xl font-bold">{new Date().getDate() + i + 1}.05.2025</div>
                    <div>
                      {(10 + i * 2) % 24}:00 - {(12 + i * 2) % 24}:00 Uhr
                    </div>
                  </div>

                  <div className="p-6 md:w-3/4">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <h3 className="text-xl font-bold">
                          {i === 0
                            ? "Elektrotechnik - Probeklausur"
                            : i === 1
                              ? "Mathematik Tutorium"
                              : "Programmieren Übungsgruppe"}
                        </h3>
                        <Link href={`/rooms/A${101 + i}`} className="text-blue-600 hover:underline">
                          Raum A{101 + i}
                        </Link>
                      </div>

                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={i === 0 ? "bg-green-50 text-green-700" : "bg-blue-50 text-blue-700"}
                        >
                          {i === 0 ? "Bestätigt" : "Ausstehend"}
                        </Badge>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <MoreHorizontal className="h-4 w-4" />
                              <span className="sr-only">Aktionen</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>Details anzeigen</DropdownMenuItem>
                            <DropdownMenuItem>Bearbeiten</DropdownMenuItem>
                            <DropdownMenuItem className="text-red-600">Stornieren</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                      <div className="flex items-center">
                        <Users className="h-4 w-4 text-muted-foreground mr-2" />
                        <span>
                          {3 + i} / {8 + i} Teilnehmer
                        </span>
                      </div>
                      <div className="flex items-center">
                        <MapPin className="h-4 w-4 text-muted-foreground mr-2" />
                        <span>Gebäude A, {(i % 3) + 1}. Etage</span>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <Button size="sm" variant="outline">
                        Details
                      </Button>
                      <Button size="sm" variant="outline">
                        QR-Code anzeigen
                      </Button>
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-700">
                        Teilnehmer einladen
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="past">
          <Card>
            <CardHeader>
              <CardTitle>Vergangene Buchungen</CardTitle>
              <CardDescription>Deine früheren Raumbuchungen</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-center py-8 text-muted-foreground">
                Hier werden deine vergangenen Buchungen angezeigt.
              </p>
            </CardContent>
          </Card>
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
    </div>
  )
}
