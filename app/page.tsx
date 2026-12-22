"use client";

import { useEffect, useState, type FormEvent } from "react";
import { SKILLS, type Agent, type Request, type UnassignedReason } from "../lib/assign";
import { validateNewRequest } from "../lib/validate";

type Queue = { agents: (Agent & { remaining: number })[]; requests: Request[] };
type Notice = { kind: "success" | "error"; text: string } | null;

const PRIORITY_LABEL: Record<number, string> = { 1: "P1 · High", 2: "P2 · Medium", 3: "P3 · Low" };
const REASON_LABEL: Record<UnassignedReason, string> = {
  no_matching_skill: "No agent has this skill",
  no_capacity: "Not enough capacity",
};
const EMPTY_FORM = { title: "", priority: "2", skill: "api", effortPoints: "1" };

export default function QueuePage() {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [loadError, setLoadError] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"" | "create" | "assign">("");
  const [notice, setNotice] = useState<Notice>(null);

  async function load() {
    try {
      const res = await fetch("/api/queue", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setQueue(await res.json());
      setLoadError("");
    } catch (err) {
      setLoadError(`Couldn't load the queue: ${(err as Error).message}`);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function submitRequest(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    const payload = {
      title: form.title,
      priority: Number(form.priority),
      skill: form.skill,
      effortPoints: Number(form.effortPoints),
    };
    // same validator the API uses, so the user gets feedback before a round trip
    const check = validateNewRequest(payload);
    if (!check.ok) {
      setFormErrors(check.errors);
      return;
    }
    setFormErrors({});
    setBusy("create");
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormErrors(data.fields ?? {});
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      setForm(EMPTY_FORM);
      setNotice({ kind: "success", text: `Created ${data.id}. Run assignment to place it.` });
      await load();
    } catch (err) {
      setNotice({ kind: "error", text: `Couldn't create the request: ${(err as Error).message}` });
    } finally {
      setBusy("");
    }
  }

  async function runAssignment() {
    setNotice(null);
    setBusy("assign");
    try {
      const res = await fetch("/api/assign", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      const left = (data.unassigned as { id: string; reason: UnassignedReason }[]).map(
        (u) => `${u.id} (${REASON_LABEL[u.reason].toLowerCase()})`,
      );
      setNotice({
        kind: "success",
        text:
          `Assigned ${data.assignedCount} request${data.assignedCount === 1 ? "" : "s"}. ` +
          (left.length ? `Still unassigned: ${left.join(", ")}.` : "Nothing left unassigned."),
      });
      await load();
    } catch (err) {
      setNotice({ kind: "error", text: `Assignment failed: ${(err as Error).message}` });
    } finally {
      setBusy("");
    }
  }

  const agentNames = new Map(queue?.agents.map((a) => [a.id, a.name]));
  const rows = (queue?.requests ?? []).filter(
    (r) =>
      (priorityFilter === "all" || r.priority === Number(priorityFilter)) &&
      (assignmentFilter === "all" || (assignmentFilter === "assigned") === Boolean(r.assignedAgentId)),
  );

  return (
    <main>
      <header className="top">
        <h1>Ops Queue</h1>
        <button onClick={runAssignment} disabled={busy !== "" || !queue}>
          {busy === "assign" ? "Running…" : "Run assignment"}
        </button>
      </header>

      {notice && (
        <p className={`notice ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
          {notice.text}
        </p>
      )}

      {queue && (
        <ul className="agents">
          {queue.agents.map((a) => (
            <li key={a.id}>
              <strong>{a.name}</strong> <span className="muted">({a.id})</span>
              <div className="muted">{a.skills.join(", ")}</div>
              <div>
                {a.remaining} of {a.capacity} pts free
              </div>
            </li>
          ))}
        </ul>
      )}

      <section className="card">
        <h2>New request</h2>
        <form onSubmit={submitRequest} noValidate>
          <label className="wide">
            Title
            <input
              value={form.title}
              maxLength={120}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              aria-invalid={!!formErrors.title}
            />
            {formErrors.title && <span className="field-error">{formErrors.title}</span>}
          </label>
          <label>
            Priority
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="1">1 · High</option>
              <option value="2">2 · Medium</option>
              <option value="3">3 · Low</option>
            </select>
            {formErrors.priority && <span className="field-error">{formErrors.priority}</span>}
          </label>
          <label>
            Skill
            <select value={form.skill} onChange={(e) => setForm({ ...form, skill: e.target.value })}>
              {SKILLS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            {formErrors.skill && <span className="field-error">{formErrors.skill}</span>}
          </label>
          <label>
            Effort (1-5)
            <input
              type="number"
              min={1}
              max={5}
              step={1}
              value={form.effortPoints}
              onChange={(e) => setForm({ ...form, effortPoints: e.target.value })}
              aria-invalid={!!formErrors.effortPoints}
            />
            {formErrors.effortPoints && <span className="field-error">{formErrors.effortPoints}</span>}
          </label>
          <button type="submit" disabled={busy !== ""}>
            {busy === "create" ? "Adding…" : "Add request"}
          </button>
        </form>
      </section>

      <section className="card">
        <div className="filters">
          <label>
            Priority
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="all">All</option>
              <option value="1">P1 · High</option>
              <option value="2">P2 · Medium</option>
              <option value="3">P3 · Low</option>
            </select>
          </label>
          <label>
            Assignment
            <select value={assignmentFilter} onChange={(e) => setAssignmentFilter(e.target.value)}>
              <option value="all">All</option>
              <option value="assigned">Assigned</option>
              <option value="unassigned">Unassigned</option>
            </select>
          </label>
          {queue && (
            <span className="muted count">
              {rows.length} of {queue.requests.length} requests
            </span>
          )}
        </div>

        {loadError && (
          <p className="notice error" role="alert">
            {loadError} <button onClick={load}>Retry</button>
          </p>
        )}
        {!queue && !loadError && <p className="muted">Loading queue…</p>}
        {queue && rows.length === 0 && <p className="muted">No requests match these filters.</p>}

        {rows.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Title</th>
                <th>Priority</th>
                <th>Skill</th>
                <th>Effort</th>
                <th>Assignment</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td data-label="ID">{r.id}</td>
                  <td data-label="Title">{r.title}</td>
                  <td data-label="Priority">
                    <span className={`badge p${r.priority}`}>{PRIORITY_LABEL[r.priority]}</span>
                  </td>
                  <td data-label="Skill">{r.skill}</td>
                  <td data-label="Effort">
                    {r.effortPoints} pt{r.effortPoints === 1 ? "" : "s"}
                  </td>
                  <td data-label="Assignment">
                    {r.assignedAgentId ? (
                      <span className="badge ok">
                        {agentNames.get(r.assignedAgentId)} ({r.assignedAgentId})
                      </span>
                    ) : r.unassignedReason ? (
                      <span className="badge warn">Unassigned: {REASON_LABEL[r.unassignedReason]}</span>
                    ) : (
                      <span className="badge">Waiting for next run</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
