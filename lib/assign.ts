export const SKILLS = ["api", "ui", "data", "security"] as const;
export type Skill = (typeof SKILLS)[number];
export type UnassignedReason = "no_matching_skill" | "no_capacity";

export type Agent = {
  id: string;
  name: string;
  skills: string[];
  capacity: number;
};

export type Request = {
  id: string;
  title: string;
  priority: number;
  skill: string;
  effortPoints: number;
  createdAt: string;
  assignedAgentId: string | null;
  unassignedReason: UnassignedReason | null;
};

export type Outcome = {
  requestId: string;
  agentId: string | null;
  reason: UnassignedReason | null;
};

// "R99" < "R100" — plain string compare would get that wrong once ids pass R999
const byId = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export function processingOrder(a: Request, b: Request) {
  return (
    a.priority - b.priority ||
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    byId(a.id, b.id)
  );
}

export function remainingCapacity(agents: Agent[], requests: Request[]) {
  const remaining = new Map(agents.map((a) => [a.id, a.capacity]));
  for (const r of requests) {
    if (r.assignedAgentId && remaining.has(r.assignedAgentId)) {
      remaining.set(r.assignedAgentId, remaining.get(r.assignedAgentId)! - r.effortPoints);
    }
  }
  return remaining;
}

/**
 * Works out what should happen to every unassigned request.
 * Pure function: takes the current state, returns outcomes, touches nothing.
 * Already-assigned requests are never in the output, so they can't be changed.
 */
export function assign(agents: Agent[], requests: Request[]): Outcome[] {
  const remaining = remainingCapacity(agents, requests);
  const queue = requests.filter((r) => !r.assignedAgentId).sort(processingOrder);
  const outcomes: Outcome[] = [];

  for (const req of queue) {
    const skilled = agents.filter((a) => a.skills.includes(req.skill));
    if (skilled.length === 0) {
      outcomes.push({ requestId: req.id, agentId: null, reason: "no_matching_skill" });
      continue;
    }

    let best: Agent | null = null;
    let bestLeft = -1;
    for (const agent of skilled) {
      const left = remaining.get(agent.id)! - req.effortPoints;
      if (left < 0) continue; // not enough capacity
      if (left > bestLeft || (left === bestLeft && byId(agent.id, best!.id) < 0)) {
        best = agent;
        bestLeft = left;
      }
    }

    if (!best) {
      outcomes.push({ requestId: req.id, agentId: null, reason: "no_capacity" });
      continue;
    }

    remaining.set(best.id, bestLeft);
    outcomes.push({ requestId: req.id, agentId: best.id, reason: null });
  }

  return outcomes;
}
