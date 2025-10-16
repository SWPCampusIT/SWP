import { NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

export async function GET(req: Request) {
  const url = new URL(req.url)
  const token = url.searchParams.get("token")
  if (!token) {
    return NextResponse.json({ detail: "Token fehlt." }, { status: 400 })
  }

  const response = await fetch(`${BACKEND_API_URL}/auth/confirm-email?token=${encodeURIComponent(token)}`, {
    method: "GET",
    cache: "no-store",
  })

  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}
