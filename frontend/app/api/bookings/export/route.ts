import { NextResponse } from "next/server"
import { getSessionCookieHeader } from "../cookies"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

export async function GET(req: Request) {
  const url = new URL(req.url)
  const format = (url.searchParams.get("format") || "csv").toLowerCase()
  const backendUrl = `${BACKEND_API_URL}/bookings/export?format=${encodeURIComponent(format)}`

  const headers: Record<string, string> = {}
  const cookieHeader = await getSessionCookieHeader()
  if (cookieHeader) {
    headers.Cookie = cookieHeader
  }

  const response = await fetch(backendUrl, {
    method: "GET",
    headers,
    cache: "no-store",
  })

  if (!response.ok) {
    const data = await response.json().catch(() => null)
    return NextResponse.json(data, { status: response.status })
  }

  const buffer = await response.arrayBuffer()
  const contentType = response.headers.get("content-type") || "application/octet-stream"
  const contentDisposition = response.headers.get("content-disposition") || `attachment; filename="buchungsdaten.${format === "excel" ? "xls" : "csv"}"`

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": contentDisposition,
    },
  })
}
