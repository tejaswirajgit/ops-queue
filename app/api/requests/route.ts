import { NextResponse } from "next/server";
import { createRequest, getDb } from "../../../lib/db";
import { validateNewRequest } from "../../../lib/validate";

// POST /api/requests  { title, priority, skill, effortPoints }
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  const result = validateNewRequest(body);
  if (!result.ok) {
    return NextResponse.json({ error: "Validation failed", fields: result.errors }, { status: 422 });
  }

  try {
    const created = createRequest(getDb(), result.value);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Could not save the request" }, { status: 500 });
  }
}
