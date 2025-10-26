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

  const cookieHeader = req.headers.get("cookie");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cookieHeader) {
    headers.cookie = cookieHeader;
  }

  const response = await fetch(`${BACKEND_API_URL}/auth/login`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    cache: "no-store",
    credentials: "include",
  });

  let data: unknown = null;
  try {
    data = await response.json();
  } catch (error) {
    // Leere Antworten ignorieren
  }

  // cookie in Browser setzen
  const setCookie = response.headers.get("set-cookie");
  const nextResponse = NextResponse.json(data, { status: response.status });
  if (setCookie) {
    nextResponse.headers.set("set-cookie", setCookie);
  }
  return nextResponse;
}
