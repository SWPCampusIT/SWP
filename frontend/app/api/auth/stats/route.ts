import { NextResponse } from "next/server"

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000"

/**
 * Diese API-Route dient als Proxy zu deinem FastAPI-Backend.
 * Sie ruft dort die Statistikdaten unter /stats ab und leitet sie ans Frontend weiter.
 *
 * Erwartetes Backend-Response-Format:
 * {
 *   rooms: number,
 *   users: number,
 *   satisfaction: number,
 *   availability: string
 * }
 */
export async function GET() {
  try {
    const res = await fetch(`${BACKEND_API_URL}/stats`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      cache: "no-store", // immer aktuelle Daten
    })

    // Fallback, falls das Backend keine gültige JSON-Antwort liefert
    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      data = { error: "Ungültige Antwort vom Backend" }
    }

    return NextResponse.json(data, { status: res.status })
  } catch (error) {
    console.error("Fehler beim Abrufen der Statistiken:", error)

    // Fallback / Dummy-Antwort bei Backend-Fehler
    return NextResponse.json(
      {
        rooms: null,
        users: null,
        satisfaction: null,
        availability: null,
        error: "Fehler beim Laden der Statistiken",
      },
      { status: 500 }
    )
  }
}
