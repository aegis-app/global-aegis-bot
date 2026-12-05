# Global Aegis — Design

## Purpose

Global Aegis is a Discord bot that delivers **worldwide earthquake
alerts in English**, using the A.A.S (Aegis Alert Service) hub as its
only data source. It is a separate sibling of A.E.G.I.S (the
Japan-focused bot), created by the owner's decision on 2026-11-29.

## Architecture

```
A.A.S hub ──SSE /v1/stream──▶ A2sClient ──▶ foreign-quake filter
                                              │
REST /v1/events?since= (recovery + seeding)   ▼
                                    DedupeTracker (key, updatedAt)
                                              │
                                        QuakeGuard (stale guard)
                                              │
                              SubscriptionStore.matching (M + region)
                                              │
                                        Discord channels
```

- Intake mirrors the A.E.G.I.S bot's protocol: SSE for live events,
  REST `since=` recovery after reconnects, dedupe by `(key, updatedAt)`.
- On startup the retained events are seeded as baselines so a
  restart never re-alerts history.
- Subscriptions persist to `data/subscriptions.json` (atomic save:
  temp file + rename; a corrupt file is moved aside and recovered).

## Decision records

### 1. A separate bot, not a mode of A.E.G.I.S (2026-11-29)
The owner chose a separate bot. A.E.G.I.S is Japanese, Japan-mapped
and intensity-based; Global Aegis is English, magnitude-based and
region-filtered. Mixing them would compromise both notification
designs, and a separate Discord application lets servers invite
exactly the coverage they want.

### 2. Foreign-only filter
Only events with `kind === "quake"` and `foreign === true` are
processed. Everything else in the A.A.S stream (domestic quakes,
EEW, tsunami, weather, …) is A.E.G.I.S territory and is dropped at
intake.

### 3. Coverage follows the hub's ingest
A.A.S currently ingests foreign earthquakes for four regions —
Kamchatka–Kuril, Taiwan, the Philippines and Indonesia — from USGS,
EMSC, BMKG and Taiwan CWA, plus JMA foreign reports. Global Aegis
therefore alerts mainly for those regions today. Its region table
already spans the globe, so coverage expands automatically when the
hub's ingest expands; no bot change is needed per new region.

### 4. Stale guard keyed on magnitude
Adapted from the A.E.G.I.S lesson: a source can re-deliver an old
telegram and A.A.S then stores it with a fresh `updatedAt`, which a
naive bot would post as breaking news. Foreign events have no JMA
intensity, so the guard uses magnitude instead:

- First seen ≥60 minutes after the origin time → record a baseline,
  do not notify.
- A known event re-notifies only when its magnitude exceeds the
  maximum seen so far.
- Unparseable origin time → the guard does not apply (notify).

*Updated by decision 9 (2026-11-29): a fresh event (<60 minutes
from its origin) now re-notifies on every update, even when the
magnitude is unchanged — the "exceeds the maximum" rule applies
only once the event has turned stale. The other rules above are
unchanged.*

The origin time is `originTime` (falling back to `time`), the field
A.A.S provides precisely because foreign telegrams carry no origin
time in their representative `time` field.

### 5. No map image in v1
A.E.G.I.S renders report maps, but its map engine is Japan-centric.
Global Aegis instead links each alert to Google Maps
(`https://www.google.com/maps?q={lat},{lon}`). A world/regional map
renderer is roadmap, not v1 scope.

### 6. Presence is the connection display
The presence shows `A.A.S Global | {ping}ms | Connected`
(`Reconnecting` while the hub stream is down), mirroring A.E.G.I.S.
Because the presence itself carries connection state, this bot is
exempt from the fleet presence cycle.

### 7. Plain JSON store, no database
One subscription per channel with three fields of state does not
justify a database; the JSON store keeps operations identical in
style to A.E.G.I.S's subscription file and needs no Node flags.

### 8. Command registration runs on startup (2026-11-29)
Global commands are registered from the ClientReady handler on
every startup (`registerCommands` in `src/deploy.ts`), not only
via the standalone `npm run deploy` script. Incident that forced
this: v1.0.0's first production start on 2026-11-29 came up with
ZERO registered commands, because registration existed only in
the separate script and nobody had run it — the bot was online
and delivering alerts, but no slash command existed anywhere.
The commands were registered manually once to unblock users, and
registration then moved into startup so any fresh deploy
self-heals. A registration failure is logged as an error only;
it never crashes or disconnects the bot, so alert delivery keeps
flowing. `npm run deploy` remains available for registering
without starting the bot.

### 9. Spec unification with A.E.G.I.S (2026-11-29, Issue #4)
A cross-repo audit compared this bot with A.E.G.I.S and drafted
an "Aegis Bot common spec" (adopted in the section below). This
bot conforms, changing behaviour where the audit called for it:

- B-1: fresh updates notify even when the magnitude is
  unchanged (decision 4 updated accordingly); stale updates
  still notify only on a magnitude increase.
- B-2: events in SSE frames before the first `ready` boundary
  of the first connection are baselined through the same path
  as the REST seed, so replayed events the seed window
  (limit 200) missed never produce an alert; a genuine
  post-`ready` update to one of them still does.
- B-3: REST recovery processes events in `updatedAt` ascending
  order.
- B-4: `/test` requires Manage Channels, and `/subscribe`,
  `/unsubscribe` and `/test` re-check the permission at
  runtime (definition gate + runtime re-check).
- B-5: the subscription path variable is `SUBSCRIPTIONS_FILE`
  (`SUBSCRIPTIONS_PATH` remains a deprecated alias); all
  environment reading moved into `src/config.ts`;
  `A2S_BASE_URL` is optional with the `http://localhost:8730`
  default (trailing slashes stripped).
- Store: unknown region ids are dropped on load; saved JSON
  ends with a trailing newline; missing `createdAt`/`updatedAt`
  default to load time.
- Logging: one central logger producing
  `[<ISO time>] [<component>] <message>`; the startup sequence
  is deterministic (store load → login → command registration
  → REST seed → intake start — registration moved out of the
  ClientReady handler from decision 8 into this sequence) and
  its log lines emit in the common order. Broken SSE frames
  are logged throttled (1st, then every 100th) without content.
- Commands: `/help` answers with an embed; `/status` and
  `/latest` reply publicly; `/status` shows uptime and this
  channel's own subscription state.
- Embeds: alert footers name the actual source agencies
  (e.g. `Data: USGS, EMSC via A.A.S (Aegis Alert Service)`);
  non-alert embeds keep the plain brand footer.
- Operations: graceful shutdown on SIGINT/SIGTERM (stop
  intake, destroy the Discord client, exit 0); SECURITY.md
  and CODE_OF_CONDUCT.md added.

### 10. Aleutian date-line fix for region classification (2026-11-30)
Decision: the region box table gains an Americas band
(lat 45–62, lon 170–180) ahead of the Asia box, and the
Americas box's longitude floor widens from −170 to −180.
Reason: the Aleutian chain straddles the date line, and its
western half (Near Islands, Rat Islands) sits at positive
longitudes 170–180, which the Americas box (lon −170…−30)
could never match — the 2026-11-30 Rat Islands M7.5
(51.6, 177.0) classified as Asia (other) here, while −179
fell to Pacific and −165 to Americas: one chain, three
regions. North of lat 62 stays Asia (Chukotka). A deliberate
side effect, accepted for parity: the open north Pacific
point (45.0, −175.0), previously Pacific, now falls inside
the widened Americas box. The fix was made first in
aegis-bot (whose classifier was ported from this one) and is
applied here unchanged, so the two bots' box tables — and
therefore their region classifications — are in exact sync
again, as the common spec requires of shared tables.

## Aegis Bot common spec (adopted 2026-11-29, Issue #4)

This bot follows the common spec shared with A.E.G.I.S,
adopted from the 2026-11-29 cross-repo audit. Product-specific
values (target events, primary metric, language, maps) are
defined by this document and are not spec violations.
Process declaration for §11: `ecosystem.config.cjs` — name
`global-aegis-bot`, `--env-file=.env`, autorestart,
`max_memory_restart: 300M` (from the measured footprint).

### 0. Scope
- [x] Applies to bots that receive events from A.A.S (Aegis Alert Service) and notify Discord
- [x] Product differences (event kinds, primary filter metric, display language, maps) are not violations, but each bot's DESIGN.md states them

### 1. Runtime
- [x] TypeScript (ESM) + discord.js v14 + Node.js 20+
- [x] tsconfig `strict: true`, module resolution NodeNext
- [x] package.json scripts: `build` (tsc), `test` (build + `node --test`), `start` (`--env-file=.env`), `deploy` (command registration)

### 2. Configuration
- [x] Required env vars are `DISCORD_TOKEN` and `A2S_TOKEN`
- [x] `A2S_BASE_URL` is optional, default `http://localhost:8730`, trailing slashes stripped
- [x] Subscription path is `SUBSCRIPTIONS_FILE`, default `data/subscriptions.json`
- [x] Every env var the code reads is listed in `.env.example` and the README config table
- [x] Tokens never appear in logs, the repository or test data; A.A.S is called with `Authorization: Bearer`

### 3. A.A.S intake
- [x] Live intake via SSE (`GET /v1/stream`); gap recovery via REST (`GET /v1/events?since=`)
- [x] Dedupe on the `(key, updatedAt)` pair, with a size cap (5,000)
- [x] Reconnect backoff doubles from 1s, capped at 60s
- [x] Recovered events are processed in `updatedAt` ascending order
- [x] A baseline of known events is established before live delivery starts; pre-start knowledge never alerts as new

### 4. Event guard
- [x] A quake 60+ minutes past its origin (60 exactly included) is stale
- [x] A stale quake's first sighting never notifies; the primary metric's maximum is recorded as the baseline
- [x] A stale quake's update notifies only when the primary metric exceeds the baseline
- [x] A fresh quake's update notifies even when the primary metric is unchanged
- [x] An unparseable origin time disables the guard
- [x] The subscription filter's handling of an unknown primary metric is documented per product and pinned by tests (here: unknown magnitude never matches)

### 5. Subscription store
- [x] Subscriptions are per channel; the file format is `{ "subscriptions": [...] }` JSON
- [x] Saves are atomic (temp file + rename) and the directory is created automatically
- [x] A corrupt file is moved aside to a backup, the bot starts empty, and the event is always logged
- [x] Records are validated for required fields and types; enumerated fields are checked against their candidate set; invalid records are skipped

### 6. Commands
- [x] Commands register automatically on startup; a failure never crashes the bot; the standalone registration script remains
- [x] Subscription-changing and test-posting commands are guarded by both the definition-side Manage Channels gate and a runtime re-check
- [x] Admin actions, permission errors and help reply ephemerally; information queries reply publicly by default
- [x] `/status` always includes the A.A.S connection state, uptime and this channel's subscription state
- [x] `/help` answers with an embed
- [x] `/test` posts are visibly marked as tests, distinct from real alerts
- [x] Command exceptions are logged, and an unanswered interaction gets an ephemeral error reply

### 7. Presence
- [x] Presence is `Watching`, formatted `A.A.S[ product id] | {ping}ms | {connection state}`
- [x] Updated at startup and every 60 seconds; it reflects the A.A.S connection state
- [x] Bots with this display are exempt from the fleet presence cycle

### 8. Logging
- [x] Log lines are `[<ISO time>] [<component>] <message>`; message language follows the product language (English here)
- [x] Startup emits state lines in the order: subscriptions loaded → logged in → commands registered → baseline/seed → A2S connected
- [x] Tokens and secrets are never logged

### 9. Embeds
- [x] The footer identifies the actual sources and the A.A.S route
- [x] Colour tiers follow the primary metric's severity
- [x] Event embeds set `setTimestamp` to the origin time and also show the absolute time in the body
- [x] Without a visual aid (map), the embed degrades to a link or text only; the notification itself is never dropped

### 10. Error handling & operations
- [x] Recovery is limited to three layers — A.A.S reconnect loop, discord.js reconnection, pm2 autorestart; no home-grown watchdog
- [x] SIGINT/SIGTERM performs a graceful shutdown (stop intake, disconnect Discord)
- [x] Send failures are caught per subscription and never stop delivery to others
- [x] Partial startup failures (master fetch, seed, command registration) never take the whole bot down

### 11. Process / deployment
- [x] The process is declared in the repo's `ecosystem.config.cjs` (name, script, `--env-file=.env`, autorestart, memory limit)
- [x] The memory limit is based on measured usage and recorded in DESIGN.md (300M, see above)
- [x] Build scripts (`build.sh` / `build.bat`) stop on failure and run install, tests, build and an artifact message

### 12. Repository / documents
- [x] README: English primary, Japanese secondary, both with a meta table (version / status / runs on / implementation) kept in step with deployments
- [x] DESIGN.md decision records take the form: number, date, decision, reason
- [x] CHANGELOG keeps a permanent `Unreleased` section and fixed version headings/categories
- [x] LICENSE is MIT; SECURITY.md and CODE_OF_CONDUCT.md are present
- [x] Issue templates include `config.yml`, and type labels are applied automatically
- [x] CI runs on `push(main)` / `pull_request` / `workflow_dispatch`: `npm ci` → build → test
- [x] Releases bump the version on `main`, tag `vX.Y.Z`, and publish a notes-only GitHub Release
- [x] Development flow: Issue → branch → PR → CI → Rebase and merge; commits are Conventional Commits (English)

### 13. Tests
- [x] Tests use the standard `node:test`; file names mirror the module under test
- [x] Shared fixtures live in `tests/helpers.ts`
- [x] Guard, dedupe, subscription filter and store corruption recovery are pinned by tests, including boundary values

### 14. Comments
- [x] Every source file starts with a `// ===` banner and an emoji + module-name heading
- [x] Section headings and item comments carry subject-matched emoji markers
- [x] Comment language follows the product language (English here)
- [x] The comment convention is written down in CONTRIBUTING

## Region boxes

Classification is a pure function of lat/lon; the first matching
box wins, so the four ingest regions beat the continental boxes.

| Region id | Lat | Lon | Notes |
| --- | --- | --- | --- |
| kamchatka-kuril | 41–61 | 142–163 | A.A.S ingest region |
| taiwan | 20–26.5 | 118–123.5 | A.A.S ingest region |
| philippines | 4–19.5 | 116–127.5 | A.A.S ingest region |
| indonesia | −11–6 | 94–141 | A.A.S ingest region |
| americas (Aleutian band) | 45–62 | 170–180 | western Aleutians at positive longitudes, ahead of the Asia box (decision 10) |
| asia | 0–80 | 60–180 | rest of Asia |
| oceania | −50–0 | 110–180 | Australia, New Zealand, SW Pacific |
| pacific | −60–10 | −180–−120 | island chains east of 180°; leftover open-Pacific points (lon >160 or <−120 outside every box) also classify here |
| americas | −60–75 | −180–−30 | North & South America, incl. the eastern Aleutians |
| europe | 35–72 | −25–60 | incl. Iceland, Mediterranean |
| africa | −35–35 | −20–55 | |
| other | — | — | no coordinates, or outside every box |

These are deliberate approximations for subscription filtering,
tested per box, not geographic truth.

## Roadmap (not in v1)

- World/regional map rendering for alerts
- Per-region default thresholds tuned with operating experience
- Tsunami-specific alerting if the hub gains dedicated foreign
  tsunami sources

## Aegis family common spec

This component follows the "Aegis family common spec" (master copy:
`docs/COMMON-SPEC.md` in the aegis-bot repository, formalized
2026-12-01). The spec text is not copied here; read the master.
The two-bot checklist above remains this bot's adoption record for
the bot-specific parts. This component's deliberate divergences
from the family spec are product differences, recorded here:

- **English UI**: all user-visible text is English (the family
  label canon is Japanese; this bot renders the English source
  names and its own English wording instead).
- **Quake-only coverage**: only foreign quake events are handled,
  by product design; the other 14 kinds are out of scope, not
  dropped silently.
- **No edit-in-place updates**: alerts are new posts only; the
  bot does not edit a message as an event series progresses
  (aegis-bot does). Fresh updates still post under the shared
  freshness rules.
- **Null-magnitude events never notify**: a product rule kept
  since v1.0.0.
- **Presence**: the A.A.S connection-status presence is shared
  with aegis-bot; like aegis-bot, this bot is exempt from the
  fleet presence cycle.
