# Changelog

## v1.1.3 (2026-12-05)

### Fixed
- README meta tables still said 1.1.1 after the v1.1.2 release; synced to 1.1.2 (the common spec requires the meta table to move in the same commit as a version bump) (stage 5 re-audit fix)

### Changed
- The A.A.S expansion is now "Aegis Alert Service" everywhere it appears — README (EN/JA), DESIGN.md, the package description, and the user-visible alert embed footer previously said "Aegis Alert System" in places; unified to the family's official name "Service"
- DESIGN.md now references the formalized Aegis family common spec (master copy in the aegis-bot repository) and records this bot's deliberate divergences (English UI, quake-only coverage, no edit-in-place updates, null-magnitude rule) (Aegis family unification, stage 5; no code changes)

## v1.1.2 (2026-12-01)

### Fixed
- Source names: an A.A.S source id with no display name no longer renders raw in the Sources field and alert footer — it falls back to the neutral "Unknown source". The `dmdss` route (JMA telegrams) is now named "JMA", matching aegis-bot's attribution (Aegis family unification, stage 2)

## v1.1.1 (2026-11-30)

### Fixed
- Region classification: the Aleutian chain now classifies as Americas on both sides of the date line — a new Americas band (lat 45–62, lon 170–180) ahead of the Asia box covers the chain's western end at positive longitudes, and the Americas box now reaches lon −180. The Rat Islands (51.6, 177.0) previously fell into Asia (other) because the Americas box (lon −170…−30) could never match them. The box table is back in exact sync with aegis-bot, which received the same fix first (2026-11-30)

## v1.1.0 (2026-11-29)

### Added
- `/help` now answers with an embed, and `/status` also shows the bot's uptime and the current channel's own subscription state
- Graceful shutdown on SIGINT/SIGTERM (A.A.S intake stop + Discord disconnect, exit 0)
- SECURITY.md and CODE_OF_CONDUCT.md

### Changed
- Spec unification with A.E.G.I.S (Aegis Bot common spec, Issue #4):
  - Fresh quake updates now notify even when the magnitude is unchanged; stale updates still notify only on a magnitude increase
  - Events replayed over SSE before the first connection's `ready` frame are baselined even when the REST seed window missed them, and REST recovery now processes events in `updatedAt` ascending order
  - `/status` and `/latest` now reply publicly instead of ephemerally
  - Alert embed footers now name the actual source agencies (e.g. "Data: USGS, EMSC via A.A.S (Aegis Alert System)")
  - Log lines now carry an ISO timestamp and a component name: `[<time>] [<component>] <message>`, and the startup sequence emits them in the common order
  - `A2S_BASE_URL` is now optional (default `http://localhost:8730`); the subscription path variable is now `SUBSCRIPTIONS_FILE` (`SUBSCRIPTIONS_PATH` still honoured as a deprecated alias)

### Fixed
- Slash commands are now registered on startup, not only via the standalone deploy script — the first production start had zero registered commands because the script had not been run
- `/test` now requires the Manage Channels permission, enforced by both a definition-side gate and a runtime re-check (the re-check also covers `/subscribe` and `/unsubscribe`)
- Subscriptions stored with an unknown region id are dropped on load instead of silently never matching; saved subscription JSON now ends with a trailing newline, and missing `createdAt`/`updatedAt` default to load time instead of the epoch

## v1.0.0 (2026-11-29)

### Added
- Initial release of Global Aegis, a separate sibling bot of A.E.G.I.S for worldwide earthquake alerts
- A.A.S intake over SSE (`/v1/stream`) with REST `since=` recovery, `(key, updatedAt)` dedupe and startup seeding
- Foreign-only filtering (`kind: "quake"` + `foreign: true`)
- Stale-event guard: events first seen ≥60 minutes after origin are baselined; updates re-notify only on magnitude increase
- Region classification (10 regions + other) from hypocentre coordinates
- Per-channel subscriptions in `data/subscriptions.json` with minimum magnitude and region filters
- Slash commands: `/subscribe`, `/unsubscribe`, `/subscriptions`, `/latest`, `/status`, `/test`, `/help`
- English alert embeds with magnitude colour bands, UTC + relative origin time, Google Maps link, source agency names and tsunami notes
- Presence showing the A.A.S connection state ("A.A.S Global | {ping}ms | Connected")
