import { NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

export async function GET(
  _req: Request,
  { params }: { params: { code: string } },
) {
  const response = await fetch(`${BACKEND_API_URL}/rooms/${encodeURIComponent(params.code)}`, {
    method: "GET",
    cache: "no-store",
  })

  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}
