# ops-queue

Request triage / assignment app for the QuickOps full stack assessment.

You can add requests, filter the queue and run the assignment. Requests that can't be assigned stay in the list with a reason (`no_matching_skill` or `no_capacity`).

Next.js 16 + TypeScript, SQLite (better-sqlite3), Vitest for tests.

![screenshot](docs/screenshot.png)

Narrow screen: [docs/screenshot-mobile.png](docs/screenshot-mobile.png)

## Setup

Needs Node 20+ (I ran it on Node 24).

```
npm install
npm run dev
```

Open http://localhost:3000. Use localhost, not your network IP. Next 16 blocks dev assets on other hosts by default, so the page just sits on "Loading queue...".

Other commands:

```
npm test                     # tests
npm run build && npm start   # production build
```

The database is `data/ops-queue.db`. It's created and seeded from seed.json on the first request. The seed doesn't run again after that, so new requests and assignments are still there after a restart. Delete the `data` folder to start fresh. You can change the location with the `DB_PATH` env var.

The test script has `--root .` because without it vitest on Windows finds 0 tests when the drive letter casing doesn't match (f:\ vs F:\).

## API

**GET /api/queue**

Returns agents and requests. Agents have `capacity` and `remaining`. Requests have `assignedAgentId` and `unassignedReason` (both null until assignment has run). Requests come back sorted in processing order.

**POST /api/requests**

```json
{ "title": "Fix mobile menu", "priority": 1, "skill": "ui", "effortPoints": 1 }
```

title 3-120 chars, priority 1/2/3, skill api/ui/data/security, effortPoints 1-5. id and createdAt are generated on the server. Returns 201 with the new request.

**POST /api/assign**

Runs the assignment and returns something like:

```json
{ "assignedCount": 6, "unassigned": [{ "id": "R105", "reason": "no_matching_skill" }] }
```

Errors: 400 if the body isn't valid JSON, 422 if validation fails (with a `fields` object, one message per field). Wrong method gives 405. If something goes wrong with the database you get a 500 with a JSON `error` message (and a failed assignment run rolls back, so nothing is half saved).

## Design Notes

### Data model

Two tables, `agents` and `requests`.

Agent skills are stored as a JSON array string since I only ever read them all at once. The assignment is just two columns on the request, `assigned_agent_id` and `unassigned_reason`. A request can only have one agent so I didn't see a reason for a separate assignments table. There are CHECK constraints on priority, skill, effort and reason, so the DB rejects bad values as well as the API.

Remaining capacity isn't stored. It's calculated each time as capacity minus the effort of requests assigned to that agent, so it can't get out of sync.

### Algorithm

The logic is in `lib/assign.ts` as a pure function: agents + requests in, list of outcomes out. Keeping the DB out of it made it a lot easier to test.

1. work out each agent's remaining capacity from the existing assignments
2. take the unassigned requests and sort by priority, then createdAt, then id
3. for each request:
   - nobody has the skill -> `no_matching_skill`
   - some agents have the skill but none has enough capacity left -> `no_capacity`
   - otherwise pick the agent with the most capacity left after taking it (lowest id on a tie) and subtract the effort

`runAssignment` in `lib/db.ts` runs this inside a transaction and saves the results. It uses BEGIN IMMEDIATE so two runs at the same time can't hand out the same capacity. The UPDATE also has `WHERE assigned_agent_id IS NULL` as an extra safety check, so an existing assignment never gets overwritten.

Running it again with no new requests doesn't change anything. Capacity only goes down, so whatever didn't fit before still doesn't fit.

With the seed data the first run assigns 6. R101, R104 and R109 go to Dev, R102 and R107 to Anika, and R103 to Mira. R105 is no_matching_skill (nobody has security) and R106 and R108 are no_capacity. R109 is the tie-break case: Dev and Mira both end up at 0, so A2 wins.

### Assumptions

- unassigned requests get retried on every run and their reason is updated. Only assigned ones are fixed
- skill is checked before capacity, so if nobody has the skill it's always no_matching_skill
- there's no "done" status, so capacity never comes back
- new requests aren't assigned when they're created. They show "Waiting for next run" until someone clicks Run assignment
- new ids carry on from the seed (R110, R111...). Ids are compared as numbers so R9 comes before R10
- createdAt is set by the server in UTC. If the client sends id or createdAt they're ignored
- the title is trimmed before the length check. priority and effortPoints have to be numbers, "2" as a string is rejected
- the seed only loads into an empty database

### What I'd improve with more time

A way to mark requests as done so agents get capacity back. Right now the queue only fills up, and eventually every new request is no_capacity. It would need a status column and an endpoint to complete a request, and the next run would then pick up the old no_capacity requests again.

## Tests

`npm test` runs 27 tests in 5 files:

- `assign.test.ts`: the assignment rules. Full seed result, skill mismatch, not enough capacity (including capacity already used), exact fit, most remaining capacity wins, tie-break on lowest id, ordering, assigned requests not touched, rerun with no changes
- `validate.test.ts`: validation edge cases (title 2/3/120/121 chars, bad priority/skill/effort, non-object body)
- `db.test.ts`: against a real sqlite file. Seeding, second run doesn't change anything, data still there after reopening
- `api.test.ts`: route handlers. 400, 422, 201 and the assign summary
- `api-errors.test.ts`: with a broken database path every route returns a JSON 500 instead of crashing

## Not done

- no e2e/browser tests for the UI, I checked it manually including the narrow layout
- no editing/deleting requests, no pagination
- the database is a local sqlite file, so it only works on one machine. On serverless hosting (e.g. Vercel) the data wouldn't be kept, that would need a hosted DB like Postgres

## Time spent

About 1 hour, including testing and writing this README.
