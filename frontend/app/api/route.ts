import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    message: "Next.js API routes are wired up.",
    timestamp: new Date().toISOString(),
  });
}

export async function POST(req: Request) {
  const body = await req.json();

  return NextResponse.json({
    received: body,
    note: "Replace this with your FastAPI proxy or other logic soon.",
  });
}
