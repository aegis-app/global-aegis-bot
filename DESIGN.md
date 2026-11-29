# Global Aegis — Design

## Purpose

Global Aegis is a Discord bot that delivers **worldwide earthquake
alerts in English**, using the A.A.S (Aegis Alert System) hub as its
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

## Region boxes

Classification is a pure function of lat/lon; the first matching
box wins, so the four ingest regions beat the continental boxes.

| Region id | Lat | Lon | Notes |
| --- | --- | --- | --- |
| kamchatka-kuril | 41–61 | 142–163 | A.A.S ingest region |
| taiwan | 20–26.5 | 118–123.5 | A.A.S ingest region |
| philippines | 4–19.5 | 116–127.5 | A.A.S ingest region |
| indonesia | −11–6 | 94–141 | A.A.S ingest region |
| asia | 0–80 | 60–180 | rest of Asia |
| oceania | −50–0 | 110–180 | Australia, New Zealand, SW Pacific |
| pacific | −60–10 | −180–−120 | island chains east of 180°; leftover open-Pacific points (lon >160 or <−120 outside every box) also classify here |
| americas | −60–75 | −170–−30 | North & South America |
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
