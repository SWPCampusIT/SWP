import Link from "next/link"
import { notFound } from "next/navigation"

type InvitePageParams = Promise<{ code: string }>

type InviteDetail = {
  invite: {
    invite_code: string
    room_code: string
    room_name: string | null
    building_code: string
    floor: number
    start_time: string
    end_time: string
    purpose: string
    description: string | null
    status: string
    recurrence_end?: string | null
    recurring_note?: string | null
  }
}

const APP_BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")

async function fetchInviteDetail(code: string): Promise<InviteDetail | null> {
  try {
    const response = await fetch(`${APP_BASE_URL}/api/bookings/invites/${encodeURIComponent(code)}`, {
      cache: "no-store",
    })
    if (!response.ok) {
      return null
    }
    return response.json()
  } catch (error) {
    console.error("Fehler beim Laden der Einladung:", error)
    return null
  }
}

export default async function InvitePage({ params }: { params: InvitePageParams }) {
  const { code } = await params
  const detail = await fetchInviteDetail(code)
  if (!detail?.invite) {
    notFound()
  }
  const invite = detail.invite

  return (
    <div className="container mx-auto px-4 py-12">
      <div className="mx-auto max-w-2xl rounded-2xl border bg-white p-8 shadow-lg">
        <div className="mb-6">
          <p className="text-sm text-muted-foreground">Einladungscode</p>
          <p className="text-xl font-semibold">{invite.invite_code}</p>
        </div>
        <h1 className="text-3xl font-bold mb-2">Einladung für Raum {invite.room_code}</h1>
        {invite.room_name && <p className="text-lg text-muted-foreground mb-4">{invite.room_name}</p>}
        <div className="space-y-3 text-sm text-muted-foreground">
          <p>Gebäude {invite.building_code}, {invite.floor}. Etage</p>
          <p>{formatInviteRange(invite.start_time, invite.end_time)}</p>
          <p>{invite.purpose}</p>
          {invite.description && <p>{invite.description}</p>}
          <p>Status: <span className="font-semibold text-gray-900">{invite.status}</span></p>
          {invite.recurring_note ? (
            <p className="font-semibold text-blue-700">{invite.recurring_note}</p>
          ) : invite.recurrence_end ? (
            <p className="text-muted-foreground">
              Regelmäßige Buchung bis {new Date(invite.recurrence_end).toLocaleDateString("de-DE")}
            </p>
          ) : null}
        </div>
        <div className="mt-6 space-y-3 text-sm">
          <p>
            Bitte melde dich mit deiner Hochschuladresse an. Die Einladung erscheint anschließend auf der Startseite in deiner
            Message-Box. Dort kannst du sie annehmen oder ablehnen.
          </p>
          <p>
            <Link href="/login" className="text-blue-600 hover:underline">
              Zur Anmeldung
            </Link>{" "}
            oder{" "}
            <Link href="/" className="text-blue-600 hover:underline">
              zurück zur Startseite
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  )
}

function formatInviteRange(startIso: string, endIso: string) {
  const start = new Date(startIso)
  const end = new Date(endIso)
  const dateFormatter = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" })
  const timeFormatter = new Intl.DateTimeFormat("de-DE", { timeStyle: "short" })
  return `${dateFormatter.format(start)}, ${timeFormatter.format(start)} - ${timeFormatter.format(end)}`
}
