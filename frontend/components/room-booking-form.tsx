"use client"

import { useEffect, useMemo, useState } from "react"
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
  capacity?: number
  buildingHours?: {
    weekday: number
    open_time: string
    close_time: string
  }[]
}

function weekdayFromDate(date: Date) {
  const day = date.getDay()
  return day === 0 ? 7 : day
}

function generateHourlySlots(open: string, close: string) {
  const [openHour, openMinute] = open.split(":").map(Number)
  const [closeHour, closeMinute] = close.split(":").map(Number)
  const slots: string[] = []
  let current = openHour * 60 + openMinute
  const closeTotal = closeHour * 60 + closeMinute
  while (current < closeTotal) {
    const hours = Math.floor(current / 60)
    const minutes = current % 60
    slots.push(`${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}`)
    current += 60
  }
  return slots
}

function defaultHoursFor(weekday: number) {
  if (weekday === 7) {
    return null
  }
  return { open_time: "06:00", close_time: weekday === 6 ? "18:00" : "21:00" }
}

export default function RoomBookingForm({ roomId, capacity, buildingHours }: RoomBookingFormProps) {
  const [date, setDate] = useState<Date>()
  const [availableTimes, setAvailableTimes] = useState<string[]>([])
  const [startTime, setStartTime] = useState("")
  const [endTime, setEndTime] = useState("")
  const [currentCloseTime, setCurrentCloseTime] = useState<string | null>(null)
  const [purpose, setPurpose] = useState("")
  const [groupType, setGroupType] = useState("")
  const [maxParticipants, setMaxParticipants] = useState("")

  useEffect(() => {
    if (!date) {
      setAvailableTimes([])
      setStartTime("")
      setEndTime("")
      setCurrentCloseTime(null)
      return
    }
    const weekday = weekdayFromDate(date)
    const hours = buildingHours?.find((entry) => entry.weekday === weekday) ?? defaultHoursFor(weekday)
    if (!hours) {
      setAvailableTimes([])
      setStartTime("")
      setEndTime("")
      setCurrentCloseTime(null)
      return
    }
    const slots = generateHourlySlots(hours.open_time, hours.close_time)
    setAvailableTimes(slots)
    setCurrentCloseTime(hours.close_time)
    setStartTime("")
    setEndTime("")
  }, [date, buildingHours])

  const startOptions = availableTimes
  const endOptions = useMemo(() => {
    if (!startTime) {
      return []
    }
    const filtered = availableTimes.filter((slot) => slot > startTime)
    if (currentCloseTime && currentCloseTime > startTime && !filtered.includes(currentCloseTime)) {
      filtered.push(currentCloseTime)
    }
    return filtered.sort()
  }, [availableTimes, currentCloseTime, startTime])

  const participantOptions = useMemo(() => {
    if (capacity && capacity > 0) {
      return Array.from({ length: capacity }, (_, index) => index + 1)
    }
    return [5, 10, 15, 20, 25]
  }, [capacity])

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
          <Select value={startTime} onValueChange={setStartTime} disabled={startOptions.length < 1}>
            <SelectTrigger id="start-time">
              <SelectValue placeholder="Startzeit" />
            </SelectTrigger>
            <SelectContent>
              {startOptions.map((slot) => (
                <SelectItem key={slot} value={slot}>
                  {slot}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="end-time">Endzeit</Label>
          <Select value={endTime} onValueChange={setEndTime} disabled={endOptions.length < 1 || !startTime}>
            <SelectTrigger id="end-time">
              <SelectValue placeholder="Endzeit" />
            </SelectTrigger>
            <SelectContent>
              {endOptions.map((slot) => (
                <SelectItem key={slot} value={slot}>
                  {slot}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="purpose">Verwendungszweck</Label>
        <Input
          id="purpose"
          placeholder="z.B. Elektrotechnik - Probeklausur"
          value={purpose}
          onChange={(event) => setPurpose(event.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Beschreibung (optional)</Label>
        <Textarea id="description" placeholder="Beschreibe deine Veranstaltung..." />
      </div>

      <div className="space-y-2">
        <Label htmlFor="group-type">Art der Gruppe</Label>
        <Select value={groupType} onValueChange={setGroupType} disabled={startOptions.length < 1}>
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
        <Select
          value={maxParticipants}
          onValueChange={setMaxParticipants}
          disabled={participantOptions.length === 0 || startOptions.length < 1}
        >
          <SelectTrigger id="max-participants">
            <SelectValue placeholder="Wähle eine Option" />
          </SelectTrigger>
          <SelectContent>
            {participantOptions.map((value) => (
              <SelectItem key={value} value={String(value)}>
                {value} Teilnehmer
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700">
        Raum buchen
      </Button>
    </form>
  )
}
