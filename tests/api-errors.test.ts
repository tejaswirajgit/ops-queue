import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { POST as runAssign } from "../app/api/assign/route";
import { GET as getQueue } from "../app/api/queue/route";
import { POST as postRequest } from "../app/api/requests/route";

// point the db at a path that can't be created (a folder inside a plain file)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ops-queue-err-"));
const notAFolder = path.join(dir, "file.txt");
fs.writeFileSync(notAFolder, "");
process.env.DB_PATH = path.join(notAFolder, "queue.db");
delete (globalThis as { opsQueueDb?: unknown }).opsQueueDb;

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("API when the database is broken", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});

  it("returns a JSON 500 instead of crashing", async () => {
    const valid = { title: "Fix login", priority: 1, skill: "ui", effortPoints: 1 };
    const responses = [
      await getQueue(),
      await runAssign(),
      await postRequest(new Request("http://localhost/api/requests", { method: "POST", body: JSON.stringify(valid) })),
    ];
    for (const res of responses) {
      expect(res.status).toBe(500);
      expect((await res.json()).error).toEqual(expect.any(String));
    }
  });
});
