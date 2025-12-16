import { NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

type RoomApiParams = Promise<{ code: string }>

export async function GET(
  req: Request,
  { params }: { params: RoomApiParams },
) {
  const { code } = await params
  const headers = new Headers()
  req.headers.forEach((value, key) => {
    if (key.toLowerCase() === "host") {
      return
    }
    headers.set(key, value)
  })
  const response = await fetch(`${BACKEND_API_URL}/rooms/${encodeURIComponent(code)}`, {
    method: "GET",
    cache: "no-store",
    credentials: "include",
    headers,
  })

  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}
