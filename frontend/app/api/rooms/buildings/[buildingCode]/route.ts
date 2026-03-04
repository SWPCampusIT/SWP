import { NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

type Params = Promise<{ buildingCode: string }>

export async function PATCH(req: Request, { params }: { params: Params }) {
  const { buildingCode } = await params
  const target = `${BACKEND_API_URL}/rooms/buildings/${encodeURIComponent(buildingCode)}`
  const headers = new Headers()
  req.headers.forEach((value, key) => {
    if (key.toLowerCase() === "host") return
    headers.set(key, value)
  })
  const response = await fetch(target, {
    method: "PATCH",
    cache: "no-store",
    credentials: "include",
    headers,
    body: await req.text(),
  })
  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}

export async function DELETE(req: Request, { params }: { params: Params }) {
  const { buildingCode } = await params
  const url = new URL(req.url)
  const query = url.searchParams.toString()
  const target = `${BACKEND_API_URL}/rooms/buildings/${encodeURIComponent(buildingCode)}${query ? `?${query}` : ""}`
  const headers = new Headers()
  req.headers.forEach((value, key) => {
    if (key.toLowerCase() === "host") return
    headers.set(key, value)
  })
  const response = await fetch(target, {
    method: "DELETE",
    cache: "no-store",
    credentials: "include",
    headers,
  })
  const data = await response.json().catch(() => null)
  return NextResponse.json(data, { status: response.status })
}

