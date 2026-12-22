import { NextResponse } from "next/server";
import { getDb, getQueue } from "../../../lib/db";

export const dynamic = "force-dynamic";

// GET /api/queue -> { agents, requests }
export function GET() {
  try {
    return NextResponse.json(getQueue(getDb()));
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Could not load the queue" }, { status: 500 });
  }
}
