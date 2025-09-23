"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { format } from "date-fns"
import { de } from "date-fns/locale"
import { CalendarIcon } from "lucide-react"

interface RoomBookingFormProps {
  roomId: string
}

export default function RoomBookingForm({ roomId }: RoomBookingFormProps) {
  const [date, setDate] = useState<Date>()

  return (
    <form className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="date">Datum</Label>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={cn("w-full justify-start text-left font-normal", !date && "text-muted-foreground")}
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {date ? format(date, "PPP", { locale: de }) : <span>Datum auswählen</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar mode="single" selected={date} onSelect={setDate} initialFocus locale={de} />
          </PopoverContent>
        </Popover>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="start-time">Startzeit</Label>
          <Select>
            <SelectTrigger id="start-time">
              <SelectValue placeholder="Startzeit" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="8">08:00</SelectItem>
              <SelectItem value="10">10:00</SelectItem>
              <SelectItem value="12">12:00</SelectItem>
              <SelectItem value="14">14:00</SelectItem>
              <SelectItem value="16">16:00</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="end-time">Endzeit</Label>
          <Select>
            <SelectTrigger id="end-time">
              <SelectValue placeholder="Endzeit" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10:00</SelectItem>
              <SelectItem value="12">12:00</SelectItem>
              <SelectItem value="14">14:00</SelectItem>
              <SelectItem value="16">16:00</SelectItem>
              <SelectItem value="18">18:00</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="purpose">Verwendungszweck</Label>
        <Input id="purpose" placeholder="z.B. Elektrotechnik - Probeklausur" />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Beschreibung (optional)</Label>
        <Textarea id="description" placeholder="Beschreibe deine Veranstaltung..." />
      </div>

      <div className="space-y-2">
        <Label htmlFor="group-type">Art der Gruppe</Label>
        <Select>
          <SelectTrigger id="group-type">
            <SelectValue placeholder="Wähle eine Option" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="private">Private Gruppe</SelectItem>
            <SelectItem value="public">Öffentliche Lerngruppe</SelectItem>
            <SelectItem value="course">Kursveranstaltung</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="max-participants">Maximale Teilnehmerzahl</Label>
        <Select>
          <SelectTrigger id="max-participants">
            <SelectValue placeholder="Wähle eine Option" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="5">5 Teilnehmer</SelectItem>
            <SelectItem value="10">10 Teilnehmer</SelectItem>
            <SelectItem value="15">15 Teilnehmer</SelectItem>
            <SelectItem value="20">20 Teilnehmer</SelectItem>
            <SelectItem value="25">25 Teilnehmer</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700">
        Raum buchen
      </Button>
    </form>
  )
}
