import { NextRequest, NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

export async function POST(request: NextRequest, { params }: { params: { bookingId: string } }) {
  const cookieHeader = request.headers.get("cookie") || ""
  const response = await fetch(`${BACKEND_API_URL}/bookings/${encodeURIComponent(params.bookingId)}/join`, {
    method: "POST",
    headers: {
      cookie: cookieHeader,
      "Content-Type": "application/json",
    },
  })

  const body = await response.text()
  return new NextResponse(body, {
    status: response.status,
    headers: { "Content-Type": response.headers.get("Content-Type") || "application/json" },
  })
}
