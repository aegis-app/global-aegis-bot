# Global Aegis

> **Archived on 2026-12-05.** This repository has been archived.
> Development and operation have been consolidated into the English
> profile **A.G.A.S** in
> [aegis-app/aegis-bot](https://github.com/aegis-app/aegis-bot), where
> the service is developed and provided from now on. The final version
> is **v1.1.3**.

| Item | Value |
| --- | --- |
| Version | 1.1.3 |
| Status | Live (in production) |
| Runs on | mabu server |
| Implementation | TypeScript + discord.js v14 / Node.js |

A Discord bot that posts **worldwide earthquake alerts** in English.
It is the global sibling of **A.E.G.I.S**, which covers Japan: Global
Aegis handles everything *outside* Japan, so the two bots never
duplicate each other's alerts.

Data comes exclusively from **A.A.S (Aegis Alert Service)**, the
family's disaster-information hub. Global Aegis subscribes to the
hub's event stream and posts an alert embed to every subscribed
channel whose filters match the earthquake.

## Features

- Foreign (non-Japan) earthquakes only — filtered from the A.A.S stream
- Per-channel subscriptions with a minimum magnitude and a region filter
- Region classification (Kamchatka & Kuril, Taiwan, Philippines,
  Indonesia, Asia, Oceania, Pacific, Americas, Europe, Africa)
- Stale-event guard: old earthquakes re-delivered by a source are
  baselined silently; stale updates are re-posted only if their
  magnitude increases, while fresh updates are always re-posted
- English alert embeds with UTC + relative timestamps, a Google Maps
  link, source agencies (USGS, EMSC, BMKG, Taiwan CWA, JMA) and
  tsunami notes when the source provides them

## Commands

| Command | Description | Permission |
| --- | --- | --- |
| `/subscribe [min_magnitude] [region]` | Subscribe the current channel (defaults: M5.0+, all regions) | Manage Channels |
| `/unsubscribe` | Remove the current channel's subscription | Manage Channels |
| `/subscriptions` | List this server's subscriptions | — |
| `/latest` | The 10 most recent worldwide earthquakes seen | — |
| `/status` | A.A.S connection state, uptime and this channel's subscription | — |
| `/test` | Post a clearly-labelled test alert to the current channel | Manage Channels |
| `/help` | Usage summary | — |

## Setup

1. Create a Discord application + bot (the maintainer does this;
   the token is supplied out-of-band).
2. Copy `.env.example` to `.env` and fill in the values.
3. `npm install && npm run build`
4. `npm start` (or pm2 with `ecosystem.config.cjs`) — the global slash commands are registered automatically on startup. (`npm run deploy` remains available to register without starting the bot.)

## Environment variables

| Variable | Description |
| --- | --- |
| `DISCORD_TOKEN` | Discord bot token (required) |
| `A2S_BASE_URL` | Base URL of the A.A.S hub, e.g. `http://<host>:8730` (optional, default `http://localhost:8730`) |
| `A2S_TOKEN` | Named client token issued by the A.A.S hub for this bot (required) |
| `SUBSCRIPTIONS_FILE` | Subscription store path (optional, default `data/subscriptions.json`; `SUBSCRIPTIONS_PATH` is a deprecated alias) |

## Coverage note

Alerts can only cover what A.A.S ingests. Today the hub ingests
foreign earthquakes for the Kamchatka–Kuril, Taiwan, Philippines and
Indonesia regions (USGS / EMSC / BMKG / Taiwan CWA) plus JMA foreign
reports. Global Aegis is ready for worldwide coverage — its region
filters already span the globe — and its reach grows as the hub's
ingest expands. See DESIGN.md for the decision records.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow
(Issue → branch → PR → CI → Rebase and merge) and
[DESIGN.md](DESIGN.md) for design decisions.
Tests: `npm test` (build + node:test).

## License

MIT — see [LICENSE](LICENSE).
