import { NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

export async function GET(req: Request) {
  const url = new URL(req.url)
  const query = url.searchParams.toString()
  const target = `${BACKEND_API_URL}/rooms/buildings${query ? `?${query}` : ""}`
  const headers = new Headers()
  req.headers.forEach((value, key) => {
    if (key.toLowerCase() === "host") return
    headers.set(key, value)
  })
  const response = await fetch(target, {
    method: "GET",
    cache: "no-store",
    credentials: "include",
    headers,
  })
  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}

export async function POST(req: Request) {
  const target = `${BACKEND_API_URL}/rooms/buildings`
  const headers = new Headers()
  req.headers.forEach((value, key) => {
    if (key.toLowerCase() === "host") return
    headers.set(key, value)
  })
  const response = await fetch(target, {
    method: "POST",
    cache: "no-store",
    credentials: "include",
    headers,
    body: await req.text(),
  })
  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}
