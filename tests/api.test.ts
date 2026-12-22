import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { POST as runAssign } from "../app/api/assign/route";
import { GET as getQueue } from "../app/api/queue/route";
import { POST as postRequest } from "../app/api/requests/route";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ops-queue-api-"));
process.env.DB_PATH = path.join(dir, "api.db");

afterAll(() => {
  const g = globalThis as unknown as { opsQueueDb?: { close(): void } };
  g.opsQueueDb?.close();
  delete g.opsQueueDb;
  fs.rmSync(dir, { recursive: true, force: true });
});

const post = (body: string) =>
  postRequest(
    new Request("http://localhost/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    }),
  );

describe("API", () => {
  it("returns 400 for malformed JSON", async () => {
    const res = await post("{not json");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON/);
  });

  it("returns 422 with per-field errors for invalid input", async () => {
    const res = await post(JSON.stringify({ title: "x", priority: 9, skill: "ui", effortPoints: 3 }));
    expect(res.status).toBe(422);
    expect(Object.keys((await res.json()).fields)).toEqual(["title", "priority"]);
  });

  it("creates a request with a server-generated id and createdAt", async () => {
    const res = await post(JSON.stringify({ title: "Rotate API keys", priority: 1, skill: "security", effortPoints: 2 }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ id: "R110", title: "Rotate API keys", assignedAgentId: null });
    expect(Number.isNaN(Date.parse(body.createdAt))).toBe(false);
  });

  it("runs assignment and the result shows up in the queue", async () => {
    const summary = await (await runAssign()).json();
    expect(summary.assignedCount).toBe(6);
    expect(summary.unassigned.map((u: { id: string }) => u.id)).toEqual(["R105", "R110", "R106", "R108"]);

    const { requests } = await (await getQueue()).json();
    expect(requests.find((r: { id: string }) => r.id === "R110").unassignedReason).toBe("no_matching_skill");
  });
});
