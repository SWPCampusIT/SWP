import { NextResponse } from "next/server";

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000";

export async function POST(req: Request) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch (error) {
    return NextResponse.json(
      { message: "Ungueltiger JSON-Body." },
      { status: 400 }
    );
  }

const response = await fetch(`${BACKEND_API_URL}/auth/register`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
  cache: "no-store",
})


  let data: unknown = null;
  try {
    data = await response.json();
  } catch (error) {
    // Ignoriere leere Antworten
  }

  return NextResponse.json(data, { status: response.status });
}