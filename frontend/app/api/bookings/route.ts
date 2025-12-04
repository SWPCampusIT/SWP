import { cookies } from "next/headers"
import { NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

async function readCookieHeader() {
  const store = await cookies()
  const items = store.getAll()
  if (items.length === 0) {
    return undefined
  }
  return items.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ")
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const query = url.searchParams.toString()
  const target = `${BACKEND_API_URL}/bookings${query ? `?${query}` : ""}`

  const headers: Record<string, string> = {}
  const cookieHeader = await readCookieHeader()
  if (cookieHeader) {
    headers.Cookie = cookieHeader
  }

  const response = await fetch(target, {
    method: "GET",
    headers,
    cache: "no-store",
  })

  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}

export async function POST(req: Request) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  }
  const cookieHeader = await readCookieHeader()
  if (cookieHeader) {
    headers.Cookie = cookieHeader
  }

  const body = await req.text()
  const response = await fetch(`${BACKEND_API_URL}/bookings`, {
    method: "POST",
    headers,
    body,
    cache: "no-store",
  })

  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}
