# Changelog

## Unreleased

### Fixed
- Slash commands are now registered on startup (ClientReady), not only via the standalone deploy script — the first production start had zero registered commands because the script had not been run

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
