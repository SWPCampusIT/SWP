"use client"

import { FormEvent, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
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
import { useToast } from "@/components/ui/use-toast"

interface RoomBookingFormProps {
  roomCode: string
  capacity?: number
  buildingHours?: {
    weekday: number
    open_time: string
    close_time: string
  }[]
  isBookable?: boolean
  bookableReason?: string | null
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
  return { open_time: "06:00", close_time: "18:00" }
}

type InviteDraft = {
  id: string
  email: string
}

type InviteLink = {
  inviteId: number
  inviteCode: string
  email: string
}

function normalizeErrorMessage(input: unknown): string | null {
  if (!input) {
    return null
  }
  if (typeof input === "string") {
    return input
  }
  if (Array.isArray(input)) {
    const translated = input
      .map((entry) => {
        if (typeof entry === "string") {
          return entry
        }
        if (entry && typeof entry === "object") {
          if ("msg" in entry && typeof entry.msg === "string") {
            return entry.msg
          }
          if ("message" in entry && typeof entry.message === "string") {
            return entry.message
          }
        }
        return null
      })
      .filter(Boolean)
    if (translated.length > 0) {
      return translated.join(", ")
    }
  }
  if (typeof input === "object") {
    if ("message" in (input as Record<string, unknown>) && typeof (input as Record<string, unknown>).message === "string") {
      return (input as Record<string, unknown>).message as string
    }
    return JSON.stringify(input)
  }
  return String(input)
}

function combineDateTime(date: Date, time: string) {
  const [hour, minute] = time.split(":").map(Number)
  const combined = new Date(date)
  combined.setHours(hour, minute, 0, 0)
  return combined.toISOString()
}

export default function RoomBookingForm({
  roomCode,
  capacity,
  buildingHours,
  isBookable = true,
  bookableReason = null,
}: RoomBookingFormProps) {
  const router = useRouter()
  const [date, setDate] = useState<Date>()
  const [availableTimes, setAvailableTimes] = useState<string[]>([])
  const [startTime, setStartTime] = useState("")
  const [endTime, setEndTime] = useState("")
  const [currentCloseTime, setCurrentCloseTime] = useState<string | null>(null)
  const [purpose, setPurpose] = useState("")
  const [description, setDescription] = useState("")
  const [groupType, setGroupType] = useState("")
  const [maxParticipants, setMaxParticipants] = useState("")
  const [invites, setInvites] = useState<InviteDraft[]>([])
  const [inviteEmail, setInviteEmail] = useState("")
  const [bulkInviteText, setBulkInviteText] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [recentInvites, setRecentInvites] = useState<InviteLink[]>([])
  const [copyingInviteId, setCopyingInviteId] = useState<number | null>(null)
  const [appOrigin, setAppOrigin] = useState("")
  const [suggestions, setSuggestions] = useState<InviteLink[]>([])
  const [userRoles, setUserRoles] = useState<string[]>([])
  const [recurring, setRecurring] = useState(false)
  const [recurrenceEnd, setRecurrenceEnd] = useState<Date | undefined>(undefined)
  const [showErrors, setShowErrors] = useState(false)
  const { toast } = useToast()
  const isPrivileged = useMemo(() => userRoles.some((role) => ["admin", "faculty", "prof"].includes(role)), [userRoles])
  const bookingLocked = !isBookable

  useEffect(() => {
    setAppOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    const loadMe = async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" })
        if (!res.ok) return
        const data = await res.json().catch(() => null)
        if (data?.roles) {
          setUserRoles(data.roles.map((r: string) => r.toLowerCase()))
        }
      } catch {
        // ignore
      }
    }
    loadMe()
  }, [])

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
    if (capacity && capacity > 1) {
      const maxGuests = Math.max(capacity - 1, 1)
      return Array.from({ length: maxGuests }, (_, index) => index + 1)
    }
    return [1, 2, 3, 4, 5]
  }, [capacity])

  useEffect(() => {
    if (!maxParticipants && participantOptions.length > 0) {
      setMaxParticipants(String(participantOptions[0]))
    }
  }, [participantOptions, maxParticipants])

  const generateInviteId = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID()
    }
    return Math.random().toString(36).slice(2)
  }

  const extractEmails = (text: string): string[] => {
    const regex = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
    const matches = text.match(regex) || []
    return Array.from(new Set(matches.map((value) => value.trim().toLowerCase())))
  }

  const addInvite = (emailValue?: string) => {
    const rawEmail = emailValue ?? inviteEmail
    if (!rawEmail) {
      toast({
        title: "E-Mail erforderlich",
        description: "Bitte gib eine E-Mail-Adresse für den Teilnehmer an.",
        variant: "destructive",
      })
      return
    }
    const normalized = rawEmail.trim().toLowerCase()
    const allowedDomains = ["@stud.hs-bochum.de", "@hs-bochum.de"]
    if (!allowedDomains.some((domain) => normalized.endsWith(domain))) {
      toast({
        title: "Domain nicht erlaubt",
        description: "Erlaubt sind nur E-Mails mit @stud.hs-bochum.de oder @hs-bochum.de.",
        variant: "destructive",
      })
      return
    }
    if (invites.some((entry) => entry.email === normalized)) {
      toast({
        title: "Bereits hinzugefügt",
        description: "Diese E-Mail wurde schon eingeladen.",
      })
      return
    }
    setInvites((prev) => [
      ...prev,
      {
        id: generateInviteId(),
        email: normalized,
      },
    ])
    setInviteEmail("")
    setSuggestions([])
  }

  const addBulkInvites = () => {
    const emails = extractEmails(bulkInviteText)
    if (emails.length === 0) {
      toast({
        title: "Keine E-Mails gefunden",
        description: "Bitte füge eine Liste mit E-Mail-Adressen ein.",
      })
      return
    }
    const allowedDomains = ["@stud.hs-bochum.de", "@hs-bochum.de"]
    const existing = new Set(invites.map((entry) => entry.email))
    const added: InviteDraft[] = []
    let skipped = 0
    for (const email of emails) {
      if (!allowedDomains.some((domain) => email.endsWith(domain))) {
        skipped += 1
        continue
      }
      if (existing.has(email)) {
        skipped += 1
        continue
      }
      existing.add(email)
      added.push({ id: generateInviteId(), email })
    }
    if (added.length === 0) {
      toast({
        title: "Keine neuen Einladungen",
        description: "Alle Adressen waren ungültig oder bereits hinzugefügt.",
      })
      return
    }
    setInvites((prev) => [...prev, ...added])
    setBulkInviteText("")
    toast({
      title: "Einladungen hinzugefügt",
      description: `${added.length} hinzugefügt${skipped ? `, ${skipped} übersprungen` : ""}.`,
    })
  }

  useEffect(() => {
    const controller = new AbortController()
    const term = inviteEmail.trim()
    if (term.length < 2) {
      setSuggestions([])
      return
    }
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/search?q=${encodeURIComponent(term)}&limit=10`, {
          cache: "no-store",
          signal: controller.signal,
        })
        const data = await res.json().catch(() => [])
        if (Array.isArray(data)) {
          setSuggestions(
            data.map((entry: { email: string; name?: string | null }, index: number) => ({
              inviteId: index,
              inviteCode: "",
              email: entry.email,
            })),
          )
        } else {
          setSuggestions([])
        }
      } catch {
        setSuggestions([])
      }
    }, 300)
    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [inviteEmail])

  const removeInvite = (id: string) => {
    setInvites((prev) => prev.filter((entry) => entry.id !== id))
  }

  const copyInviteLink = async (invite: InviteLink) => {
    if (!appOrigin) {
      toast({
        title: "Link nicht verfügbar",
        description: "Bitte versuche es nach dem Laden der Seite erneut.",
        variant: "destructive",
      })
      return
    }
    const shareLink = `${appOrigin}/invite/${invite.inviteCode}`
    try {
      setCopyingInviteId(invite.inviteId)
      await navigator.clipboard.writeText(shareLink)
      toast({
        title: "Link kopiert",
        description: `${shareLink}`,
      })
    } catch (error) {
      toast({
        title: "Kopieren fehlgeschlagen",
        description: "Bitte kopiere den Link manuell.",
        variant: "destructive",
      })
    } finally {
      setCopyingInviteId(null)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (bookingLocked) {
      toast({
        title: "Raum aktuell nicht buchbar",
        description: bookableReason || "Dieser Raum ist aktuell gesperrt und kann nicht gebucht werden.",
        variant: "destructive",
      })
      return
    }
    setShowErrors(false)
    if (!date || !startTime || !endTime || !purpose || !groupType || !maxParticipants) {
      setShowErrors(true)
      toast({
        title: "Bitte Formular prüfen",
        description: "Alle Pflichtfelder müssen ausgefüllt sein.",
        variant: "destructive",
      })
      return
    }
    const participants = parseInt(maxParticipants, 10)
    if (Number.isNaN(participants)) {
      toast({
        title: "Teilnehmerzahl ungültig",
        description: "Bitte wähle eine gültige Teilnehmerzahl.",
        variant: "destructive",
      })
      return
    }
    if (recurring) {
      if (!recurrenceEnd) {
        setShowErrors(true)
        toast({
          title: "Enddatum fehlt",
          description: "Bitte wähle ein Enddatum für die Wiederholung.",
          variant: "destructive",
        })
        return
      }
      const maxEnd = new Date(date)
      maxEnd.setMonth(maxEnd.getMonth() + 6)
      if (recurrenceEnd > maxEnd) {
        toast({
          title: "Enddatum zu weit in der Zukunft",
          description: "Wiederholungen sind maximal 6 Monate erlaubt.",
          variant: "destructive",
        })
        return
      }
    }
    const payload = {
      room_code: roomCode,
      start_time: combineDateTime(date, startTime),
      end_time: combineDateTime(date, endTime),
      purpose,
      description: description.trim() ? description.trim() : null,
      group_type: groupType,
      max_participants: participants,
      invites: invites.map((invite) => ({
        email: invite.email,
      })),
      recurring: isPrivileged ? recurring : false,
      recurrence_end: isPrivileged && recurring && recurrenceEnd ? combineDateTime(recurrenceEnd, startTime) : null,
    }
    setSubmitting(true)
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      })
      const responseBody = await response.json().catch(() => null)
      if (!response.ok) {
        const message =
          normalizeErrorMessage(responseBody?.detail) ||
          normalizeErrorMessage(responseBody?.message) ||
          "Buchung konnte nicht erstellt werden."
        throw new Error(message)
      }
      const hadRecurring = Boolean(responseBody?.recurring_result)
      const failureCount = responseBody?.recurring_result?.failures?.length ?? 0
      toast({
        title: hadRecurring ? "Serienbuchung erstellt" : "Buchung erstellt",
        description: hadRecurring
          ? failureCount
            ? `Einige Termine konnten nicht angelegt werden (${failureCount}).`
            : "Alle Termine wurden angelegt."
          : "Der Raum wurde erfolgreich reserviert.",
      })
      router.refresh()
      if (responseBody?.invites?.length) {
        setRecentInvites(
          responseBody.invites.map((invite: { invite_id: number; invite_code: string; invitee_email: string; invitee_name?: string | null }) => ({
            inviteId: invite.invite_id,
            inviteCode: invite.invite_code,
            email: invite.invitee_email,
          })),
        )
      } else {
        setRecentInvites([])
      }
      setInvites([])
      setInviteEmail("")
      setPurpose("")
      setDescription("")
      setGroupType("")
      setMaxParticipants("")
      setDate(undefined)
      setStartTime("")
      setEndTime("")
      setRecurring(false)
      setRecurrenceEnd(undefined)
      setShowErrors(false)
    } catch (error) {
      toast({
        title: "Fehler",
        description: error instanceof Error ? error.message : "Unbekannter Fehler bei der Buchung.",
        variant: "destructive",
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      {bookingLocked && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {bookableReason || "Dieser Raum ist aktuell nicht buchbar. Die Buchungsfunktion ist vorübergehend gesperrt."}
        </div>
      )}
      <fieldset disabled={bookingLocked || submitting} className={cn("space-y-4", bookingLocked && "opacity-60")}>
      <div className="space-y-2">
        <Label htmlFor="date">
          Datum {showErrors && !date ? <span className="text-red-600">*</span> : null}
        </Label>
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
          <Label htmlFor="start-time">
            Startzeit {showErrors && !startTime ? <span className="text-red-600">*</span> : null}
          </Label>
          <Select value={startTime} onValueChange={setStartTime}>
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
          <Label htmlFor="end-time">
            Endzeit {showErrors && !endTime ? <span className="text-red-600">*</span> : null}
          </Label>
          <Select value={endTime} onValueChange={setEndTime} disabled={!startTime}>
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

      {isPrivileged && (
        <div className="space-y-2">
          <Label>Wiederholung (nur für Berechtigte)</Label>
          <div className="flex flex-col gap-3 rounded-md border p-3">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={recurring}
                onChange={(e) => setRecurring(e.target.checked)}
                className="h-4 w-4"
              />
              <span>Wöchentlich bis Enddatum</span>
            </label>
            {recurring && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="recurrenceEnd">
                  Enddatum (max. 6 Monate) {showErrors && !recurrenceEnd ? <span className="text-red-600">*</span> : null}
                </Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn("w-full justify-start text-left font-normal", !recurrenceEnd && "text-muted-foreground")}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {recurrenceEnd ? format(recurrenceEnd, "PPP", { locale: de }) : <span>Enddatum wählen</span>}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={recurrenceEnd} onSelect={setRecurrenceEnd} initialFocus locale={de} />
                  </PopoverContent>
                </Popover>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="purpose">
          Verwendungszweck {showErrors && !purpose ? <span className="text-red-600">*</span> : null}
        </Label>
        <Input
          id="purpose"
          placeholder="z.B. Elektrotechnik - Probeklausur"
          value={purpose}
          onChange={(event) => setPurpose(event.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Beschreibung (optional)</Label>
        <Textarea
          id="description"
          placeholder="Beschreibe deine Veranstaltung..."
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="group-type">
          Art der Gruppe {showErrors && !groupType ? <span className="text-red-600">*</span> : null}
        </Label>
        <Select value={groupType} onValueChange={setGroupType}>
          <SelectTrigger id="group-type">
            <SelectValue placeholder="Wähle eine Option" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="private">Private Gruppe</SelectItem>
            <SelectItem value="public">Öffentliche Lerngruppe</SelectItem>
            {!userRoles.includes("student") && <SelectItem value="course">Kursveranstaltung</SelectItem>}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="max-participants">
          Maximale Teilnehmer {showErrors && !maxParticipants ? <span className="text-red-600">*</span> : null}
        </Label>
        <Select value={maxParticipants} onValueChange={setMaxParticipants}>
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

      <div className="space-y-2">
        <Label>Teilnehmende einladen</Label>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <Input
            type="email"
            placeholder="E-Mail"
            value={inviteEmail}
            onChange={(event) => setInviteEmail(event.target.value)}
          />
          <Button type="button" variant="outline" onClick={() => addInvite()}>
            Hinzufügen
          </Button>
        </div>
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Mehrere E-Mails einfügen (eine pro Zeile oder aus Excel-Spalte kopieren)</Label>
            <Textarea
              className="placeholder:whitespace-pre-line"
              rows={4}
              placeholder={`z. B.:
              max@stud.hs-bochum.de
              lisa@stud.hs-bochum.de
              ...`}
             value={bulkInviteText}
             onChange={(event) => setBulkInviteText(event.target.value)}
           />

          <Button type="button" variant="outline" onClick={addBulkInvites}>
            Mehrere hinzufügen
          </Button>
        </div>
        {inviteEmail && suggestions.length > 0 && (
          <div className="rounded-md border bg-background p-2 text-sm">
            <p className="text-muted-foreground text-xs mb-1">Vorschläge</p>
            <div className="space-y-1">
              {suggestions.map((entry) => (
                <button
                  key={entry.email}
                  type="button"
                  className="w-full rounded px-2 py-1 text-left hover:bg-muted"
                  onClick={() => {
                    addInvite(entry.email)
                  }}
                >
                  {entry.email}
                </button>
              ))}
            </div>
          </div>
        )}
        {invites.length > 0 && (
          <div className="space-y-2 rounded-md border p-3 text-sm">
            {invites.map((invite) => (
              <div key={invite.id} className="flex items-center justify-between">
                <p className="font-medium">{invite.email}</p>
                <Button type="button" variant="ghost" size="sm" onClick={() => removeInvite(invite.id)}>
                  Entfernen
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Button type="submit" disabled={submitting} className="w-full bg-blue-600 hover:bg-blue-700">
        {submitting ? "Buchung wird erstellt..." : "Raum buchen"}
      </Button>

      {recentInvites.length > 0 && (
        <div className="space-y-3 rounded-lg border border-dashed p-4">
          <p className="font-semibold">Teile die neuen Einladungen</p>
          <p className="text-sm text-muted-foreground">
            Jede eingeladene Person kann den Link nutzen, um die Einladung auf der Homepage zu sehen.
          </p>
          <div className="space-y-3">
            {recentInvites.map((invite) => {
              const link = appOrigin ? `${appOrigin}/invite/${invite.inviteCode}` : `/invite/${invite.inviteCode}`
              return (
                <div key={invite.inviteId} className="rounded-md border p-3">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="font-medium">{invite.email}</p>
                      <p className="break-all text-sm text-muted-foreground">{link}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => copyInviteLink(invite)}
                      disabled={copyingInviteId === invite.inviteId}
                    >
                      {copyingInviteId === invite.inviteId ? "Wird kopiert..." : "Link kopieren"}
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
      </fieldset>
    </form>
  )
}
