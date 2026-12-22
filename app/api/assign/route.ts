import { NextResponse } from "next/server";
import { getDb, runAssignment } from "../../../lib/db";

// POST /api/assign -> { assignedCount, unassigned: [{ id, reason }] }
export function POST() {
  try {
    return NextResponse.json(runAssignment(getDb()));
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Assignment failed, nothing was changed" }, { status: 500 });
  }
}
