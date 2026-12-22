import { describe, expect, it } from "vitest";
import seed from "../seed.json";
import { assign, type Agent, type Outcome, type Request } from "../lib/assign";

const agent = (id: string, skills: string[], capacity: number): Agent => ({ id, name: id, skills, capacity });

const request = (id: string, skill: string, effortPoints: number, extra: Partial<Request> = {}): Request => ({
  id,
  title: `Request ${id}`,
  priority: 1,
  skill,
  effortPoints,
  createdAt: "2026-11-10T09:00:00Z",
  assignedAgentId: null,
  unassignedReason: null,
  ...extra,
});

// what the db layer does with the outcomes
const apply = (requests: Request[], outcomes: Outcome[]): Request[] =>
  requests.map((r) => {
    const o = outcomes.find((x) => x.requestId === r.id);
    return o ? { ...r, assignedAgentId: o.agentId, unassignedReason: o.reason } : r;
  });

const seedAgents = seed.agents.map((a) => agent(a.id, a.skills, a.capacityPoints));
const seedRequests = seed.requests.map((r) => request(r.id, r.skill, r.effortPoints, r));

describe("assign", () => {
  it("produces the expected result for the supplied seed data", () => {
    // worked out by hand, in processing order
    expect(assign(seedAgents, seedRequests)).toEqual([
      { requestId: "R101", agentId: "A2", reason: null },
      { requestId: "R103", agentId: "A3", reason: null },
      { requestId: "R105", agentId: null, reason: "no_matching_skill" },
      { requestId: "R102", agentId: "A1", reason: null },
      { requestId: "R106", agentId: null, reason: "no_capacity" },
      { requestId: "R107", agentId: "A1", reason: null },
      { requestId: "R108", agentId: null, reason: "no_capacity" },
      { requestId: "R104", agentId: "A2", reason: null },
      { requestId: "R109", agentId: "A2", reason: null }, // A2 and A3 both end on 0 -> A2
    ]);
  });

  it("records no_matching_skill when nobody has the skill", () => {
    const out = assign([agent("A1", ["api"], 5)], [request("R1", "security", 1)]);
    expect(out).toEqual([{ requestId: "R1", agentId: null, reason: "no_matching_skill" }]);
  });

  it("records no_capacity when the skill exists but nobody has enough room", () => {
    const out = assign([agent("A1", ["api"], 2), agent("A2", ["ui"], 5)], [request("R1", "api", 3)]);
    expect(out).toEqual([{ requestId: "R1", agentId: null, reason: "no_capacity" }]);
  });

  it("counts effort from existing assignments against capacity", () => {
    const out = assign(
      [agent("A1", ["api"], 4)],
      [request("R1", "api", 3, { assignedAgentId: "A1" }), request("R2", "api", 2)],
    );
    expect(out).toEqual([{ requestId: "R2", agentId: null, reason: "no_capacity" }]);
  });

  it("allows an assignment that uses exactly the remaining capacity", () => {
    const out = assign([agent("A1", ["api"], 3)], [request("R1", "api", 3)]);
    expect(out[0].agentId).toBe("A1");
  });

  it("picks the agent with the most capacity left after assignment", () => {
    const out = assign([agent("A1", ["api"], 3), agent("A2", ["api"], 5)], [request("R1", "api", 2)]);
    expect(out[0].agentId).toBe("A2");
  });

  it("breaks ties on the lowest agent id, whatever order the agents come in", () => {
    const out = assign([agent("A3", ["api"], 4), agent("A1", ["api"], 4), agent("A2", ["api"], 4)], [
      request("R1", "api", 1),
    ]);
    expect(out[0].agentId).toBe("A1");
  });

  it("processes by priority, then createdAt, then id", () => {
    // one agent with room for exactly one request, so only the first in line gets it
    const solo = [agent("A1", ["api"], 3)];
    const winner = (reqs: Request[]) => assign(solo, reqs).find((o) => o.agentId)?.requestId;

    expect(
      winner([
        request("R1", "api", 3, { priority: 2, createdAt: "2026-11-10T08:00:00Z" }),
        request("R2", "api", 3, { priority: 1, createdAt: "2026-11-10T09:00:00Z" }),
      ]),
    ).toBe("R2");

    expect(
      winner([
        request("R1", "api", 3, { createdAt: "2026-11-10T09:30:00Z" }),
        request("R2", "api", 3, { createdAt: "2026-11-10T09:00:00Z" }),
      ]),
    ).toBe("R2");

    // same priority and timestamp: R9 comes before R10 (numeric, not string, order)
    expect(winner([request("R10", "api", 3), request("R9", "api", 3)])).toBe("R9");
  });

  it("never returns an outcome for a request that is already assigned", () => {
    const out = assign(
      [agent("A1", ["api"], 5), agent("A2", ["api"], 5)],
      [request("R1", "api", 1, { assignedAgentId: "A1" }), request("R2", "api", 1)],
    );
    expect(out.map((o) => o.requestId)).toEqual(["R2"]);
  });

  it("is idempotent: a second run with no new requests changes nothing", () => {
    const afterFirst = apply(seedRequests, assign(seedAgents, seedRequests));
    const second = assign(seedAgents, afterFirst);

    expect(second.every((o) => o.agentId === null)).toBe(true);
    expect(apply(afterFirst, second)).toEqual(afterFirst);
  });

  it("assigns a new request on a later run without touching earlier ones", () => {
    const afterFirst = apply(seedRequests, assign(seedAgents, seedRequests));
    // after the seed run only A3 has room (1 point)
    const withNew = [...afterFirst, request("R110", "ui", 1, { createdAt: "2026-12-01T00:00:00Z" })];
    const afterSecond = apply(withNew, assign(seedAgents, withNew));

    expect(afterSecond.find((r) => r.id === "R110")?.assignedAgentId).toBe("A3");
    expect(afterSecond.slice(0, afterFirst.length)).toEqual(afterFirst);
  });
});
