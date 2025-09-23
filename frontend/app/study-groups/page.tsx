import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Calendar, Clock, MapPin, Plus, Search } from "lucide-react"
import Link from "next/link"

export default function StudyGroupsPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex flex-col md:flex-row justify-between items-start gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold">Lerngruppen</h1>
          <p className="text-muted-foreground">Finde Lerngruppen oder erstelle deine eigene</p>
        </div>
        <Button className="bg-blue-600 hover:bg-blue-700">
          <Plus className="mr-2 h-4 w-4" /> Neue Lerngruppe
        </Button>
      </div>

      <div className="flex flex-col md:flex-row gap-6 mb-8">
        <div className="w-full md:w-64 flex-shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
            <Input placeholder="Lerngruppen suchen..." className="pl-10" />
          </div>
        </div>

        <Tabs defaultValue="all" className="w-full">
          <TabsList>
            <TabsTrigger value="all">Alle</TabsTrigger>
            <TabsTrigger value="my-groups">Meine Gruppen</TabsTrigger>
            <TabsTrigger value="today">Heute</TabsTrigger>
            <TabsTrigger value="tomorrow">Morgen</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {[...Array(6)].map((_, i) => (
          <Card key={i}>
            <CardHeader>
              <div className="flex justify-between items-start">
                <CardTitle>
                  {i % 3 === 0
                    ? "Elektrotechnik - Probeklausur"
                    : i % 3 === 1
                      ? "Mathematik Tutorium"
                      : "Programmieren Übungsgruppe"}
                </CardTitle>
                <Badge>
                  {3 + i} / {8 + i} Teilnehmer
                </Badge>
              </div>
              <CardDescription>
                {i % 2 === 0 ? "Erstellt von Max Mustermann" : "Erstellt von Laura Schmidt"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2 text-sm">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <span>{i % 2 === 0 ? "Heute" : "Morgen"}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span>
                  {(i * 2 + 10) % 24}:00 - {(i * 2 + 12) % 24}:00 Uhr
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <Link href={`/rooms/A${101 + i}`} className="hover:underline">
                  Raum A{101 + i}
                </Link>
              </div>
              <p className="text-sm">
                {i % 3 === 0
                  ? "Wir bereiten uns auf die Elektrotechnik-Klausur vor und lösen gemeinsam Übungsaufgaben."
                  : i % 3 === 1
                    ? "Wöchentliches Tutorium für Mathematik I. Wir besprechen die Übungsaufgaben der letzten Woche."
                    : "Gemeinsames Programmieren und Lösen der aktuellen Übungsaufgaben."}
              </p>
            </CardContent>
            <CardFooter>
              <Button className="w-full bg-blue-600 hover:bg-blue-700">Beitreten</Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  )
}
