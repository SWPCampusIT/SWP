import { NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

type InviteParams = Promise<{ code: string }>

export async function GET(
  _req: Request,
  { params }: { params: InviteParams },
) {
  const { code } = await params
  const response = await fetch(`${BACKEND_API_URL}/bookings/invites/${encodeURIComponent(code)}`, {
    method: "GET",
    cache: "no-store",
  })

  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}
