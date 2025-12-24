"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"

type Props = {
  roomCode: string
  initialStartDateISO: string
  hash?: string
  targetPath?: string
}

type WeekOption = {
  start: Date
  end: Date
  label: string
  value: string
}

function toIsoDateLocal(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function isoWeekNumberLocal(date: Date) {
  const temp = new Date(date)
  temp.setHours(0, 0, 0, 0)
  const day = temp.getDay() === 0 ? 7 : temp.getDay()
  temp.setDate(temp.getDate() + 4 - day)
  const yearStart = new Date(temp.getFullYear(), 0, 1)
  const diffDays = Math.floor((temp.getTime() - yearStart.getTime()) / 86400000)
  return Math.floor(diffDays / 7) + 1
}

function startOfWeekMonday(date: Date) {
  const result = new Date(date)
  result.setHours(0, 0, 0, 0)
  const day = result.getDay() === 0 ? 7 : result.getDay()
  result.setDate(result.getDate() - (day - 1))
  return result
}

function buildWeeks(year: number, monthIndex: number): WeekOption[] {
  const firstOfMonth = new Date(year, monthIndex, 1)
  firstOfMonth.setHours(0, 0, 0, 0)
  const firstMonday = startOfWeekMonday(firstOfMonth)
  const nextMonth = new Date(year, monthIndex + 1, 1)
  nextMonth.setHours(0, 0, 0, 0)

  const weeks: WeekOption[] = []
  let cursor = firstMonday

  while (cursor < nextMonth) {
    const end = new Date(cursor)
    end.setDate(end.getDate() + 6)
    const startIso = toIsoDateLocal(cursor)
    const weekNo = isoWeekNumberLocal(cursor)
    const label = `KW ${String(weekNo).padStart(2, "0")} (${startIso} – ${toIsoDateLocal(end)})`
    weeks.push({ start: new Date(cursor), end, label, value: startIso })
    const next = new Date(cursor)
    next.setDate(next.getDate() + 7)
    cursor = next
  }

  return weeks
}

export default function WeekPicker({ roomCode, initialStartDateISO, hash, targetPath }: Props) {
  const router = useRouter()
  const initial = new Date(initialStartDateISO)
  initial.setHours(0, 0, 0, 0)
  const [year, setYear] = useState(initial.getFullYear())
  const [month, setMonth] = useState(initial.getMonth())
  const [selectedValue, setSelectedValue] = useState<string>(() => toIsoDateLocal(initial))
  const [initialized, setInitialized] = useState(false)

  const weeks = useMemo(() => buildWeeks(year, month), [year, month])

  useEffect(() => {
    const current = selectedValue
    const hasCurrent = weeks.some((w) => w.value === current)
    const fallback = weeks[0]?.value
    if (!hasCurrent && fallback) {
      setSelectedValue(fallback)
      if (initialized) {
        const suffix = hash ? `${hash}` : ""
        const base = targetPath ?? `/rooms/${encodeURIComponent(roomCode)}`
        router.push(`${base}?start_date=${fallback}${suffix}`)
      }
    }
    if (!initialized) {
      setInitialized(true)
    }
  }, [weeks, selectedValue, roomCode, hash, router, initialized])

  useEffect(() => {
    // Wenn der aktuelle Wert nicht in der neuen Monats-/Jahres-Auswahl liegt,
    // wähle die erste Woche, deren Start im ausgewählten Monat liegt.
    const hasCurrent = weeks.some((w) => w.value === selectedValue)
    if (hasCurrent) return

    const inMonth = weeks.find(
      (w) => w.start.getMonth() === month && w.start.getFullYear() === year,
    )
    const fallback = inMonth?.value || weeks[0]?.value
    if (fallback && fallback !== selectedValue) {
      setSelectedValue(fallback)
      if (initialized) {
        const suffix = hash ? `${hash}` : ""
        const base = targetPath ?? `/rooms/${encodeURIComponent(roomCode)}`
        router.push(`${base}?start_date=${fallback}${suffix}`)
      }
    }
  }, [weeks, month, year, selectedValue, initialized, hash, roomCode, router, targetPath])

  useEffect(() => {
    const nextInitial = new Date(initialStartDateISO)
    nextInitial.setHours(0, 0, 0, 0)
    const nextIso = toIsoDateLocal(nextInitial)
    setYear(nextInitial.getFullYear())
    setMonth(nextInitial.getMonth())
    setSelectedValue(nextIso)
  }, [initialStartDateISO])

  // Halte Jahr/Monat mit der ausgewählten Woche synchron (z.B. nach Navigation über Buttons)
  useEffect(() => {
    if (!selectedValue) return
    const parts = selectedValue.split("-").map((p) => Number(p))
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      const [y, m /*1-based*/, d] = parts
      const selYear = y
      const selMonth = m - 1
      const selDay = d
      // Nur wenn sich Jahr/Monat unterscheiden, anpassen, um Schleifen zu vermeiden
      if (selYear !== year) {
        setYear(selYear)
      }
      if (selMonth !== month) {
        setMonth(selMonth)
      }
      // Falls ausgewählte Woche aus anderem Monat stammt (z.B. Start Ende Vormonat),
      // nichts weiter tun – die andere Logik kümmert sich um Wochen-Fallbacks.
    }
  }, [selectedValue]) 

  const handleChange = (value: string) => {
    if (!value) return
    setSelectedValue(value)
    const suffix = hash ? `${hash}` : ""
    const base = targetPath ?? `/rooms/${encodeURIComponent(roomCode)}`
    router.push(`${base}?start_date=${value}${suffix}`)
  }

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear()
    return [currentYear - 1, currentYear, currentYear + 1, currentYear + 2]
  }, [])

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        className="rounded-md border px-2 py-1 text-sm"
        value={year}
        onChange={(e) => setYear(Number(e.target.value))}
      >
        {yearOptions.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>

      <select
        className="rounded-md border px-2 py-1 text-sm"
        value={month}
        onChange={(e) => setMonth(Number(e.target.value))}
      >
        {Array.from({ length: 12 }, (_, idx) => (
          <option key={idx} value={idx}>
            {new Intl.DateTimeFormat("de-DE", { month: "long" }).format(new Date(Date.UTC(2000, idx, 1)))}
          </option>
        ))}
      </select>

      <select
        className="rounded-md border px-2 py-1 text-sm"
        value={selectedValue}
        onChange={(e) => handleChange(e.target.value)}
      >
        {weeks.map((week) => (
          <option key={week.value} value={week.value}>
            {week.label}
          </option>
        ))}
      </select>
    </div>
  )
}
