import { NextResponse } from "next/server"
import { getSessionCookieHeader } from "../cookies"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

type BookingParams = Promise<{ bookingId: string }>

export async function GET(
  _req: Request,
  { params }: { params: BookingParams },
) {
  const { bookingId } = await params
  const headers: Record<string, string> = {}
  const cookieHeader = await getSessionCookieHeader()
  if (cookieHeader) {
    headers.Cookie = cookieHeader
  }

  const response = await fetch(`${BACKEND_API_URL}/bookings/${encodeURIComponent(bookingId)}`, {
    method: "GET",
    headers,
    cache: "no-store",
  })

  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}

export async function PATCH(
  req: Request,
  { params }: { params: BookingParams },
) {
  const { bookingId } = await params
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  }
  const cookieHeader = await getSessionCookieHeader()
  if (cookieHeader) {
    headers.Cookie = cookieHeader
  }

  const body = await req.text()
  const response = await fetch(`${BACKEND_API_URL}/bookings/${encodeURIComponent(bookingId)}`, {
    method: "PATCH",
    headers,
    body,
    cache: "no-store",
  })

  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}
