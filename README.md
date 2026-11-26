# Extraction Review

PDFs come in, an LLM extracts typed values, and a reviewer approves or corrects every value
next to the exact passage it came from. When a revised PDF arrives, reviews whose evidence did
not change carry over and only the changed values come back for review.

## Run it

```sh
cp .env.example .env        # then set ANTHROPIC_API_KEY
docker compose up
```

Open **http://localhost:8080**. Migrations run and version 1 of the three fixture documents is
seeded and queued automatically; they reach `Extracted` within a few seconds.

What to click first: the landing page explains the flow in three steps; **Review waiting values** opens
the queue, which leads with how many values need review and accepts a dropped PDF.

1. **Invoice — Meridian Office Supplies.** Values that need you are on top, each beside its
   quote; click a card to highlight the quote in the document text on the right. Approve a few,
   correct one (e.g. vendor name, with a note).
2. **Upload new version** on the same page with `fixtures/documents/invoice-001.v2.pdf`. When it
   finishes, exactly two values are back in *Needs review* (due date, total), each showing the
   v1 value and v1 review beside it. The other three are *Carried over* with their v1 review,
   including your correction. The version picker still shows v1 with its reviews.
3. **Market report.** `median_household_income` is not in the document, so it is shown as a gap
   with a reason rather than a guess.

Without a key, the seeded documents end up visibly `Failed` with a reason and a **Retry** button:
add the key, `docker compose restart worker`, then retry.

| Service | Port | Role |
|---|---|---|
| web | 8080 | React review UI (nginx, proxies `/api` to the API) |
| api | 3000 | NestJS HTTP API |
| worker | — | BullMQ worker + reconciler |
| postgres | 5433 | system of record |
| redis | 6380 | job queue |

Development without Docker for the apps: `docker compose up -d postgres redis`, then
`pnpm install && pnpm build`, and run `apps/api`, `apps/worker` (with `DATABASE_URL`,
`REDIS_URL`, `ANTHROPIC_API_KEY` set) and `pnpm --filter @lomi/web dev`.

### API

| Method | Path | |
|---|---|---|
| `POST` | `/documents` | multipart `type` + `file` (+ optional `title`). `202` immediately, status `queued` |
| `POST` | `/documents/:id/versions` | multipart `file`. `202`, supersedes an unfinished previous version |
| `GET` | `/documents` | list with current version, status and review progress |
| `GET` | `/documents/:id[?version=N]` | current (or any earlier) version, status, values with evidence, review and previous-version value |
| `POST` | `/values/:id/review` | `{ "action": "approve" }` or `{ "action": "correct", "value": "...", "note": "..." }` |
| `GET` | `/documents/:id/progress` | `{ pending, approved, corrected, carriedOver, total }` |
| `POST` | `/documents/:id/retry` | re-queue a `failed` current version |
| `GET` | `/documents/:id/versions/:n/text` | the parsed text of version N (used for highlighting) |

Errors are `{ statusCode, code, message }` with a stable `code` (e.g. `FILE_NOT_PDF`,
`VALUE_NOT_CURRENT`, `NOT_RETRYABLE`).

## Monorepo layout

pnpm workspaces + Turborepo. `turbo.json` wires `db:generate → build → typecheck / lint / test`
with dependency ordering and caching; `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
run the whole graph.

```
apps/api            NestJS HTTP API. Writes documents/versions/reviews, enqueues jobs. Never calls the LLM.
apps/worker         NestJS application context: BullMQ worker + reconciler. Owns extraction and carry-over.
apps/web            Vite + React + TanStack Query review UI.
packages/contracts  Shared types (API response shapes, enums), the field config, value normalization.
                    The only package the browser imports.
packages/db         Prisma schema, migrations, generated client.
packages/extraction Pure extraction logic: PDF text, prompt + structured-output schema, Anthropic client,
                    evidence validation, carry-over comparison. No database, fully unit-tested.
packages/queue      The job contract: queue name, payload type, and the one enqueue function both apps use.
```

The boundaries follow who may depend on what: the web app gets types and pure functions only;
the API cannot reach the LLM; the risky logic (validation, carry-over) lives in a package that
can be tested without Postgres, Redis or a network; and the producer and consumer of a job share
one definition of its id and options, so they cannot drift apart.

## Schema

```
Document 1─* DocumentVersion 1─* ExtractedValue 1─* Review
                    │ baseVersionId ─┐      │ previousValueId ─┐       │ carriedFromReviewId ─┐
                    └───────────────┘      └──────────────────┘       └─────────────────────┘
             DocumentVersion 1─* ExtractionRun
```

- **DocumentVersion** holds the PDF bytes, the **parsed text** of that version, the extraction
  `status` (`queued | extracting | extracted | failed | superseded`), `attempts`, `leaseExpiresAt`
  and `baseVersionId` (the version it was diffed against). Parsed text is stored rather than
  re-parsed so evidence validation and highlighting for version N always use exactly the text the
  model saw, even after a parser upgrade or after N+1 exists. The current version is the highest
  `versionNumber`; the document's status is the current version's status.
- **ExtractedValue** is one row per `(versionId, fieldKey)`, enforced by a unique index. It keeps
  the normalized `value` (or `null` + `gapReason` for a gap), the verbatim `evidence`, the
  `reviewState` (`pending | approved | corrected | carried_over`), the `comparison` with its base
  version (`first_version | unchanged | changed`) and `previousValueId`, the same field in the
  base version, which is how the UI shows "what it was and how it was reviewed".
- **Review** is append-only. A correction is an annotation: the extracted value and its evidence
  are never overwritten, and the effective value is the latest review's correction, otherwise the
  extracted value. That keeps provenance intact (what the model said, what the human said, and
  when), and makes carry-over a copy of a review row (`carriedFromReviewId` points at the
  original) instead of a mutation.
- **ExtractionRun** stores every attempt: prompt, raw model response, model id, outcome
  (`succeeded | failed | discarded`) and error, so any extraction can be debugged after the fact.

Nothing is deleted. Earlier versions, their values and their reviews stay queryable with
`GET /documents/:id?version=N`.

## Extraction coordination: Redis coordinates, Postgres decides

Redis only carries "please look at version X". Every fact anyone can see (status, attempts,
failure reasons, values, reviews, run history) is in Postgres, so losing Redis loses no information.

1. **Upload.** The API validates the file is a PDF, inserts the version as `queued` in Postgres,
   then enqueues a BullMQ job whose `jobId` is the version id, and returns `202`. Parsing and the
   LLM happen in the worker, so upload time doesn't depend on the LLM. If the enqueue fails
   (Redis down), the upload still succeeds and the row is still `queued`: step 5 picks it up.
2. **Claim.** The worker claims with one conditional `UPDATE` (`queued`, or `extracting` with an
   expired lease → `extracting`, `attempts + 1`, lease = now + 45 s). Zero rows updated means
   someone else owns it or it is done, so the job is a no-op. The new `attempts` value is a
   **fencing token**: every later write includes `attempts = <token>` in its `WHERE`.
3. **Work.** A heartbeat extends the lease every 15 s while the PDF is parsed (text is saved on
   the version), the LLM is called, and the answer is validated.
4. **Commit.** One transaction: first the fenced status update to `extracted` (which also locks
   the row), then the values and carry-over, then the run record. If the fenced update matches no
   row (the version was superseded, or a newer attempt reclaimed it), nothing is written and the
   run is recorded as `discarded`. Combined with the unique `(versionId, fieldKey)` index, the
   same version can't get duplicate values from a retry, a crash recovery, a double click or a
   duplicate job.
5. **Reconciler.** Every worker, on boot and every 15 s, asks Postgres for versions that are
   `queued` (and past any backoff) or `extracting` with an expired lease, and enqueues them again
   (same `jobId`, so already-queued ones are ignored). This one loop covers a killed or restarted
   worker, a failed enqueue at upload, and `FLUSHALL`.
6. **Failure is a state.** Parse errors, auth/validation errors, refusals and schema mismatches
   mark the version `failed` with a readable reason; transient errors (429, 5xx, timeouts) go back
   to `queued` with a backoff, and become `failed` after 3 attempts. `POST /documents/:id/retry`
   resets a failed version and re-queues it.

What happens in each failure case:

| Event | Outcome |
|---|---|
| `docker compose restart` / worker killed mid-extraction | lease expires (45 s), the next reconciler pass re-enqueues, a new attempt claims it and completes (about a minute end to end when measured) |
| `FLUSHALL` + restart | jobs are gone; the reconciler rebuilds the queue from Postgres on boot. No values or reviews are touched (they never lived in Redis) |
| Postgres down | API returns 500, nothing is enqueued without a row; worker jobs fail and are re-found by the reconciler once Postgres is back |
| Same version extracted twice | the claim lets only one run work; the fenced commit + unique index prevent duplicates |
| Old attempt wakes up after being reclaimed | its fencing token is stale, so its commit is discarded |

## How extraction and evidence validation work

- PDF text is extracted with `pdf-parse`. The text is sent to Claude (`claude-opus-5-5` by
  default, override with `ANTHROPIC_MODEL`) using **structured outputs** with a per-document-type
  JSON schema: for every expected field, `{ value | null, evidence | null, gap_reason | null }`.
  The prompt asks for ISO dates and plain numbers, and for the shortest verbatim passage as
  evidence.
- Every answer is checked in code before it is stored:
  1. The evidence must appear **verbatim in that version's parsed text**. The only thing
     normalized is runs of whitespace (PDF line wrapping); case, punctuation and digits must
     match exactly. If it doesn't, the value becomes a **gap** (`value: null`) with a reason.
  2. The value must match its type (real ISO date, decimal number) after normalization.
  3. The value must be **stated by its own evidence**: a money/percent/number value has to be one
     of the numbers in the quote, a date's year, month and day have to appear in it, a string
     has to be contained in it. This catches a real quote paired with the wrong number (e.g.
     subtotal quoted, total claimed).
  4. A field the model could not find is a gap with the model's reason, never a guess.
- The prompt, raw response, model, token counts and estimated cost of every attempt are stored on
  `ExtractionRun`, and the UI shows the model, tokens and cost for each extracted version.
- **Cost guard**: the worker stops calling the model after `DAILY_EXTRACTION_LIMIT` runs per UTC day
  (200 by default, 50 on the public Render deployment). Further documents fail visibly with the
  reason and can be retried after midnight UTC, so a public demo cannot run up the API bill.

### Accuracy and cost check

`fixtures/expected-values.json` is ground truth for all four fixture versions (21 fields, including
the field that must be a gap). `pnpm eval` runs the real pipeline (PDF parse, model, evidence
validation) on every fixture, scores each field, flags any value invented for a field the document
doesn't contain, and prints tokens and estimated cost. It exits non-zero on any wrong field, so it
can gate a prompt or model change. Latest run:

```
Model: claude-opus-5-5
Accuracy: 21/21 fields (100.0%), hallucinated values: 0
Usage: 5897 input + 1398 output tokens, estimated cost USD 0.0515
```

It calls the paid API (a few cents per run), so it runs on demand rather than in CI.

## Re-extraction and carry-over

**What "unchanged" means.** For each field of version N+1, compare it with the same field in
the base version (the latest *extracted* version before it). The field is unchanged when

- the normalized values are equal (case-insensitive for strings), **and**
- the base version's evidence passage still appears verbatim, anywhere, in N+1's text.

Location is ignored on purpose, so inserted paragraphs, a new heading or reflowed lines don't
count as changes. It also doesn't rely on the model quoting the same way on both runs: on the
fixture, the model may quote `INV-2025-0847` once and `Invoice Number: INV-2025-0847` the next
time, or write the vendor in different casing, and the field still counts as unchanged. Requiring
the old passage to survive means a value that is equal only by coincidence, with its supporting
text gone, is re-opened for review.

- Unchanged and reviewed → the review is copied (`carried_over`, linked to the original).
- Unchanged but never reviewed → stays `pending` (there is nothing to carry).
- Changed → `pending`, and the UI shows the previous value, its quote and its review beside it.

On the revised invoice this yields exactly `due_date` and `total_amount` for re-review
(covered by a test that runs against the real fixture text).

**A new version while the previous one is still extracting: supersede.** The upload is accepted
and becomes current immediately; the unfinished version is marked `superseded` in the same
transaction. If its extraction is mid-flight, its fenced commit finds the status changed and is
discarded (the run is kept as `discarded`). The new version diffs against the latest version
that actually finished. Rejecting would make clients retry for no benefit, and queueing would
spend an LLM call on a version nobody will review.

## Security

- **Rate limiting per client IP** (`@nestjs/throttler` with a Redis-backed fixed-window store,
  so limits hold across API replicas): 120 requests/min overall, 10 uploads/min, 60 reviews/min.
  Over the limit returns `429 RATE_LIMITED` with `X-RateLimit-*` headers.
- **IP blocking**: an IP that hits the rate limit 5 times within 10 minutes is banned for
  15 minutes (`403 IP_BLOCKED`). The ban lives in Redis, so every replica enforces it. A static
  denylist is configured with `BLOCKED_IPS=1.2.3.4,5.6.7.8`. All thresholds are environment
  variables (`RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `IP_BAN_STRIKES`, `IP_BAN_STRIKE_WINDOW_MS`,
  `IP_BAN_MS`). If Redis is unreachable these checks fail open and log the error, so a Redis
  outage doesn't take the API down with it.
- **Client IP resolution**: the API trusts `X-Forwarded-For` only from loopback by default. Compose
  pins nginx to `172.28.0.10` and sets `TRUST_PROXY` to exactly that address; nginx resolves the
  client address itself and overwrites the header. The API port is published on `127.0.0.1` only,
  and direct callers come from the Docker gateway, which is not trusted, so a spoofed header
  cannot change the address used for limits and bans.
- **Edge limits in nginx**: 20 req/s per IP with a burst of 40 on `/api`, `client_max_body_size`,
  `server_tokens off`, and CSP / `X-Frame-Options` / `nosniff` / `Referrer-Policy` headers.
- **API hardening**: Helmet headers, `x-powered-by` removed, 50 KB JSON body limit, 10 MB PDF
  limit with a `%PDF-` signature check, whitelisting DTO validation (unknown fields rejected),
  ids in URLs validated against a strict pattern, Prisma parameterized queries only, and error
  bodies with a stable `code` and no stack traces.
- **LLM output is untrusted**: the document text could contain instructions, so nothing the model
  returns is stored unless its evidence is found verbatim in the document and supports the
  value; everything goes to a human before it counts.
- **Error handling**: every function catches its errors and logs, rethrows or returns a coded
  failure. A global exception filter gives every failure, including body-parser and upload-size
  errors, the same `{ statusCode, code, message }` shape without stack traces. API and worker
  log unhandled rejections and exit on uncaught exceptions so Docker restarts them clean; the
  worker's state is in Postgres, so a restart loses nothing. The UI has an error boundary and
  logs every failed query or mutation.
- **Compile-time checks**: `strict` plus `noUncheckedIndexedAccess`, `noImplicitReturns`,
  `noFallthroughCasesInSwitch`, `noImplicitOverride` and unused-code checks; type-aware lint rules
  for floating or misused promises, exhaustive switches and optional chaining; `any` is rejected
  everywhere except catch variables.

Not done here, needed before production: authentication and per-tenant authorization (see below).

## Open decisions and what I chose

| Decision | Choice | Why |
|---|---|---|
| Correction model | annotation (Review rows) | provenance, cheap carry-over, nothing overwritten |
| Parsed text | stored per version | evidence/UI for version N always match what the model saw |
| UI updates | polling every 2 s, **only while** something is `queued`/`extracting` | status changes a handful of times per document; SSE/WebSockets would add a long-lived connection layer through nginx for nothing. Reviews are user-initiated and refetch on success |
| Concurrent versions | supersede | see above |
| Where parsing happens | worker | upload stays instant, parse failures become a retryable state like any other |
| Who may be reviewed | only the current, extracted version | reviewing a superseded version would never carry forward; old versions are read-only history |
| Gaps | reviewable: "Confirm not present" or correct with a value | a gap is a finding that needs a human too |
| Structured output vs forced tool call | structured outputs (`output_config.format`) | schema-valid JSON without a tool round trip |

## Deploy (Render)

`render.yaml` is a Render Blueprint that runs entirely on free plans:

| Piece | Render type | Plan |
|---|---|---|
| API + UI + worker | one Docker web service: `scripts/render-start.sh` migrates, seeds, starts the worker under a restart loop, then runs the API, which serves the built UI on the same origin | free |
| Postgres | database, private network only | free |
| Redis | Key Value, private network only, `noeviction` | free |

In Render: **New → Blueprint**, use the public repository URL, and enter `ANTHROPIC_API_KEY`.

Trade-offs of the free tier, all covered by the design:
- Render has no free background worker, so the worker shares the web container. It is still a
  separate process, so a crash in one doesn't take down the other; locally and on paid plans it
  is its own service.
- The free service sleeps after ~15 minutes without traffic, which pauses the worker too. On wake
  the reconciler re-queues any unfinished extraction from Postgres, so nothing is lost; the first
  request after a sleep can take up to a minute.
- The free Key Value instance has no persistence; a restart only empties the queue, which the
  reconciler rebuilds.

Serving the UI from the API keeps one origin, so there are no service hostnames to hard-code and
no CORS to open.

Client IP on Render was measured, not assumed: requests arrive as client → Cloudflare edge →
Render's internal proxy, and both proxy hops change per request, so a positional
`X-Forwarded-For` hop count keys rate limits on a different proxy address every time. Render's
edge sets `CF-Connecting-IP` to the real client and rejects requests that try to supply it, so
the API uses `CLIENT_IP_HEADER=cf-connecting-ip`, honored only when the direct peer is in Render's
private range (`TRUST_PROXY=10.0.0.0/8`) and the value is a valid IP. A spoofed
`X-Forwarded-For` entry is ignored. `LOG_IP_HEADERS=true` logs the forwarding headers if this ever
needs re-checking.

## Tests

```sh
docker compose up -d postgres redis
pnpm test
```

GitHub Actions runs on every push and pull request: build, lint, typecheck and the full test suite
against real Postgres and Redis service containers; `pnpm audit` failing on high or critical
advisories; both Docker images building; and CodeQL security analysis (also weekly). High and
critical advisories in transitive dev tooling (vitest's `tinypool`, the Prisma CLI's config
loader) are pinned to patched versions with pnpm overrides.

The tests cover the parts most likely to break:

- `packages/extraction`: evidence validation against the real fixture PDFs (hallucinated quote
  → gap, real quote with the wrong value → gap, whitespace vs real edits, missing fields,
  malformed types), normalization, and carry-over on invoice v1 → v2 yielding exactly the two
  changed fields despite different quoting and casing.
- `apps/worker` (real Postgres + Redis, stubbed LLM): running twice doesn't duplicate values,
  two concurrent runs → one does the work, a dead worker's version is reclaimed and its stale
  commit discarded, permanent vs transient failures and backoff, unreadable PDF → `failed`, the
  reconciler rebuilding the queue after Redis loses everything, end-to-end carry-over with a
  carried correction, and superseding a version mid-extraction.
- `apps/api` (supertest): `202` on upload with one job enqueued, input validation, coded errors,
  approve/correct as annotations with normalization, progress counts, supersede + history +
  `VALUE_NOT_CURRENT`, retry rules; and security: per-IP rate limit → ban, denylist, other IPs
  unaffected, security headers, invalid ids, oversized bodies.
- `apps/web`: quote highlighting across line breaks.

Tests use separate databases (`lomi_test`, `lomi_api_test`) and Redis DBs 1 and 2, created with
`prisma migrate deploy`.

## What I cut, and what I'd do next

- **Auth and multi-tenancy.** Not asked for. Next: Clerk or similar, an `organizationId` on
  `Document`, and a reviewer id on `Review`.
- **File storage.** PDFs are in Postgres (`bytea`) because they are one page and it keeps the
  system to two stateful services. At scale they belong in object storage with a key on the version.
- **OCR.** Scanned PDFs with no text layer fail with a clear reason (`PDF contains no extractable
  text`) rather than being sent to a vision model.
- **Per-field confidence and multi-page citations.** Evidence is a passage, not page + offsets.
- **Live LLM tests in CI.** The real model is exercised by `pnpm eval` on demand; CI uses a stub.
- **Next:** dead-letter view of `failed` runs with the stored prompt/response; a reviewer
  activity log; keyboard-driven review (j/k, a, c).

## At 10,000 documents

- **List and progress queries**: paginate `GET /documents` (cursor on `createdAt`), keep a
  denormalized `currentVersionId` and per-version progress counters updated in the review
  transaction instead of `groupBy` on read.
- **Reconciler**: the scan is index-backed (`status, leaseExpiresAt`) and batched; with many
  workers I would run it on one leader (Redis lock) and keep it as a safety net, not the main path.
- **Throughput and cost**: worker concurrency and replica count become the knobs, with a
  provider-aware rate limiter (BullMQ limiter) instead of relying on 429 backoff; prompt caching
  for the shared system prompt; a cheaper model for simple document types once an eval shows it
  holds quality; Message Batches for bulk back-fills.
- **Storage**: PDFs to S3/GCS, parsed text possibly too; partition or archive `ExtractionRun`.
- **Review UX**: queue-centric UI ("next value needing review across all documents") instead
  of document-by-document, with assignment so two reviewers don't review the same value.
- **Observability**: metrics on queue depth, attempt outcomes, gap rate per field, and evidence
  validation failure rate per model/prompt version. That last one is the hallucination signal.
