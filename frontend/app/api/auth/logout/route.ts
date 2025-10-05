import { NextResponse } from "next/server";

const BACKEND_API_URL = process.env.BACKEND_API_URL || "http://localhost:8000";

export async function POST(req: Request) {
  const cookieHeader = req.headers.get("cookie");
  const headers: Record<string, string> = {};
  if (cookieHeader) {
    headers.cookie = cookieHeader;
  }

  const response = await fetch(`${BACKEND_API_URL}/auth/logout`, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers,
  });

  const data = await response.json().catch(() => null);
  const setCookie = response.headers.get("set-cookie");
  const nextResponse = NextResponse.json(data, { status: response.status });
  if (setCookie) {
    nextResponse.headers.set("set-cookie", setCookie);
  }
  return nextResponse;
}
