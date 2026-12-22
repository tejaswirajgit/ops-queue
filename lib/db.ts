import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import seed from "../seed.json";
import { assign, processingOrder, remainingCapacity, type Agent, type Request } from "./assign";
import type { NewRequest } from "./validate";

type DB = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS agents (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  skills    TEXT NOT NULL,              -- JSON array, e.g. ["api","ui"]
  capacity  INTEGER NOT NULL CHECK (capacity >= 0)
);

CREATE TABLE IF NOT EXISTS requests (
  id                 TEXT PRIMARY KEY,
  title              TEXT NOT NULL,
  priority           INTEGER NOT NULL CHECK (priority IN (1, 2, 3)),
  skill              TEXT NOT NULL CHECK (skill IN ('api', 'ui', 'data', 'security')),
  effort_points      INTEGER NOT NULL CHECK (effort_points BETWEEN 1 AND 5),
  created_at         TEXT NOT NULL,       -- ISO 8601, UTC
  assigned_agent_id  TEXT REFERENCES agents(id),
  unassigned_reason  TEXT CHECK (unassigned_reason IN ('no_matching_skill', 'no_capacity'))
);
`;

const SELECT_REQUESTS = `
SELECT id, title, priority, skill,
       effort_points     AS effortPoints,
       created_at        AS createdAt,
       assigned_agent_id AS assignedAgentId,
       unassigned_reason AS unassignedReason
FROM requests`;

export function openDb(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  seedIfEmpty(db);
  return db;
}

// Only seeds a brand new database, so restarts keep whatever is already there.
function seedIfEmpty(db: DB) {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM agents").get() as { n: number };
  if (n > 0) return;

  const insertAgent = db.prepare("INSERT INTO agents (id, name, skills, capacity) VALUES (?, ?, ?, ?)");
  const insertRequest = db.prepare(
    "INSERT INTO requests (id, title, priority, skill, effort_points, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  );
  db.transaction(() => {
    for (const a of seed.agents) {
      insertAgent.run(a.id, a.name, JSON.stringify(a.skills), a.capacityPoints);
    }
    for (const r of seed.requests) {
      const createdAt = new Date(r.createdAt).toISOString();
      insertRequest.run(r.id, r.title, r.priority, r.skill, r.effortPoints, createdAt);
    }
  })();
}

function getAgents(db: DB): Agent[] {
  const rows = db.prepare("SELECT id, name, skills, capacity FROM agents ORDER BY id").all() as
    (Omit<Agent, "skills"> & { skills: string })[];
  return rows.map((a) => ({ ...a, skills: JSON.parse(a.skills) }));
}

function getRequests(db: DB): Request[] {
  return db.prepare(SELECT_REQUESTS).all() as Request[];
}

export function getQueue(db: DB) {
  const agents = getAgents(db);
  const requests = getRequests(db).sort(processingOrder);
  const remaining = remainingCapacity(agents, requests);
  return {
    agents: agents.map((a) => ({ ...a, remaining: remaining.get(a.id)! })),
    requests,
  };
}

export function createRequest(db: DB, input: NewRequest): Request {
  const create = db.transaction(() => {
    // ids continue the seed's R101, R102... sequence
    const { n } = db
      .prepare("SELECT MAX(CAST(SUBSTR(id, 2) AS INTEGER)) AS n FROM requests")
      .get() as { n: number | null };
    const id = `R${(n ?? 100) + 1}`;
    const createdAt = new Date().toISOString();
    db.prepare(
      "INSERT INTO requests (id, title, priority, skill, effort_points, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(id, input.title, input.priority, input.skill, input.effortPoints, createdAt);
    return { id, ...input, createdAt, assignedAgentId: null, unassignedReason: null };
  });
  return create.immediate();
}

export function runAssignment(db: DB) {
  // IMMEDIATE takes the write lock up front, so two runs can't read the same
  // capacity numbers and both hand it out.
  const run = db.transaction(() => {
    const outcomes = assign(getAgents(db), getRequests(db));
    const update = db.prepare(
      // the IS NULL guard is a second line of defence: an assigned row is never touched
      "UPDATE requests SET assigned_agent_id = ?, unassigned_reason = ? WHERE id = ? AND assigned_agent_id IS NULL",
    );
    for (const o of outcomes) update.run(o.agentId, o.reason, o.requestId);

    return {
      assignedCount: outcomes.filter((o) => o.agentId).length,
      unassigned: outcomes
        .filter((o) => !o.agentId)
        .map((o) => ({ id: o.requestId, reason: o.reason! })),
    };
  });
  return run.immediate();
}

// One connection per server process. Kept on globalThis so dev-mode hot reloads
// don't open a new connection every time a file changes.
const g = globalThis as unknown as { opsQueueDb?: DB };

export function getDb(): DB {
  g.opsQueueDb ??= openDb(process.env.DB_PATH ?? path.join(process.cwd(), "data", "ops-queue.db"));
  return g.opsQueueDb;
}
