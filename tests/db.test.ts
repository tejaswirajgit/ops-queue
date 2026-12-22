import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequest, getQueue, openDb, runAssignment } from "../lib/db";

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ops-queue-"));
  file = path.join(dir, "test.db");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("database", () => {
  it("seeds the supplied data on first run, all unassigned", () => {
    const db = openDb(file);
    const { agents, requests } = getQueue(db);
    expect(agents.map((a) => [a.id, a.capacity, a.remaining])).toEqual([
      ["A1", 4, 4],
      ["A2", 5, 5],
      ["A3", 3, 3],
    ]);
    expect(requests).toHaveLength(9);
    expect(requests.every((r) => r.assignedAgentId === null && r.unassignedReason === null)).toBe(true);
    db.close();
  });

  it("a second run with no new requests assigns nothing and leaves the state identical", () => {
    const db = openDb(file);
    const first = runAssignment(db);
    expect(first).toEqual({
      assignedCount: 6,
      unassigned: [
        { id: "R105", reason: "no_matching_skill" },
        { id: "R106", reason: "no_capacity" },
        { id: "R108", reason: "no_capacity" },
      ],
    });

    const before = getQueue(db);
    const second = runAssignment(db);
    expect(second).toEqual({ assignedCount: 0, unassigned: first.unassigned });
    expect(getQueue(db)).toEqual(before);
    db.close();
  });

  it("keeps new requests and assignments after a restart, without re-seeding", () => {
    let db = openDb(file);
    runAssignment(db);
    const created = createRequest(db, { title: "Fix mobile menu", priority: 1, skill: "ui", effortPoints: 1 });
    expect(created.id).toBe("R110");
    const before = getQueue(db);
    db.close();

    db = openDb(file); // simulates a server restart
    expect(getQueue(db)).toEqual(before);
    expect(getQueue(db).requests).toHaveLength(10);
    db.close();
  });
});
