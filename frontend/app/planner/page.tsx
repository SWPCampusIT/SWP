import Link from "next/link"
import { cookies } from "next/headers"
import { notFound } from "next/navigation"
import PlannerClient from "@/components/planner-client"

type MeResponse = {
  id: number
  email: string
  roles: string[]
}

type RoomPayload = {
  code: string
  name: string | null
  building_code: string
  floor: number
}

type BookingEntry = {
  booking_id: string
  room: RoomPayload
  start_time: string
  end_time: string
  purpose: string
  description: string | null
  group_type: string
  max_participants: number
  confirmed_participants: number
  status: string
  owner_id: number
  participant_status: string | null
  invites: {
    invite_id: number
    invitee_email: string
    invitee_name: string | null
    status: string
    recurring_note?: string | null
  }[]
}

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")

async function fetchMe(cookieHeader: string): Promise<MeResponse | null> {
  const res = await fetch(`${APP_BASE_URL}/api/auth/me`, {
    headers: { cookie: cookieHeader },
    cache: "no-store",
  })
  if (!res.ok) return null
  return res.json()
}

async function fetchBookings(cookieHeader: string): Promise<BookingEntry[] | null> {
  const res = await fetch(`${APP_BASE_URL}/api/bookings?include_invites=true`, {
    headers: { cookie: cookieHeader },
    cache: "no-store",
  })
  if (!res.ok) return null
  const data = await res.json()
  return Array.isArray(data?.bookings) ? (data.bookings as BookingEntry[]) : null
}

function toMonday(date: Date) {
  const d = new Date(date)
  const day = d.getDay() === 0 ? 7 : d.getDay()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - (day - 1))
  return d
}

function parseStartDate(value?: string) {
  if (!value) return null
  const parts = value.split("-").map(Number)
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) return null
  const parsed = new Date(parts[0], parts[1] - 1, parts[2])
  if (Number.isNaN(parsed.getTime())) return null
  return parsed
}

function formatISODate(d: Date) {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

type PlannerSearchParams = { start_date?: string }

export default async function PlannerPage({
  searchParams,
}: {
  searchParams?: PlannerSearchParams | Promise<PlannerSearchParams>
}) {
  const cookieStore = await cookies()
  const cookieHeader = cookieStore
    .getAll()
    .map((entry) => `${entry.name}=${entry.value}`)
    .join("; ")

  const me = await fetchMe(cookieHeader)
  if (!me) {
    return (
      <div className="container mx-auto px-4 py-12">
        <div className="mx-auto max-w-2xl text-center space-y-3">
          <h1 className="text-3xl font-bold">Planer</h1>
          <p className="text-red-600 font-semibold">Bitte melde dich an, um deinen persönlichen Planer zu sehen.</p>
        </div>
      </div>
    )
  }

  const resolvedSearchParams = await searchParams
  const weekStartParam = parseStartDate(resolvedSearchParams?.start_date)
  const currentMonday = toMonday(new Date())
  const weekStart = weekStartParam ? toMonday(weekStartParam) : currentMonday
  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekEnd.getDate() + 7)

  const bookings = (await fetchBookings(cookieHeader)) || []
  const isAdmin = me.roles.map((r) => r.toLowerCase()).includes("admin")
  const CANCELLED = new Set(["cancelled", "rejected"])
  const activeBookings = bookings.filter((entry) => !CANCELLED.has((entry.status || "").toLowerCase()))
  const visibleBookings = isAdmin
    ? activeBookings
    : activeBookings.filter(
        (entry) =>
          entry.owner_id === me.id ||
          entry.participant_status === "accepted",
      )

  const filtered = visibleBookings.filter((entry) => {
    const start = new Date(entry.start_time)
    return start >= weekStart && start < weekEnd
  })

  const plannerDays = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekStart)
    day.setDate(day.getDate() + index)
    const iso = formatISODate(day)
    const label = new Intl.DateTimeFormat("de-DE", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
    }).format(day)
    const entries = filtered.filter((entry) => {
      const entryDate = new Date(entry.start_time)
      return formatISODate(entryDate) === iso
    })
    return { date: iso, label, entries }
  })

  const prevWeek = new Date(weekStart)
  prevWeek.setDate(prevWeek.getDate() - 7)
  const nextWeek = new Date(weekStart)
  nextWeek.setDate(nextWeek.getDate() + 7)

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex flex-col gap-2 mb-6">
        <h1 className="text-3xl font-bold">Planer</h1>
        <p className="text-muted-foreground">
          Deine Buchungen übersichtlich als Wochenansicht. Klicke auf den Raum oder Details, um mehr zu sehen.
        </p>
      </div>

      <PlannerClient
        weekStartIso={formatISODate(weekStart)}
        prevWeekIso={formatISODate(prevWeek)}
        nextWeekIso={formatISODate(nextWeek)}
        plannerDays={plannerDays}
        viewerId={me.id}
        isAdmin={isAdmin}
      />
    </div>
  )
}
