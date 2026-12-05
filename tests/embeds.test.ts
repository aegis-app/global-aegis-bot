// ==========================================
// 🧪 Embed construction tests
// ==========================================
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alertFooterText,
  buildAlertEmbed,
  buildHelpEmbed,
  buildLatestEmbed,
  buildStatusEmbed,
  formatUptime,
  magnitudeColor,
  magnitudeLabel,
  sourceNames,
} from "../src/embeds.js";
import type { Subscription } from "../src/store.js";
import { makeQuake } from "./helpers.js";

test("colour thresholds by magnitude", () => {
  assert.equal(magnitudeColor(4.9), 0x2ecc71);
  assert.equal(magnitudeColor(5.4), 0x2ecc71);
  assert.equal(magnitudeColor(5.5), 0xf1c40f);
  assert.equal(magnitudeColor(6.4), 0xf1c40f);
  assert.equal(magnitudeColor(6.5), 0xe67e22);
  assert.equal(magnitudeColor(7.4), 0xe67e22);
  assert.equal(magnitudeColor(7.5), 0xe74c3c);
  assert.equal(magnitudeColor(9.1), 0xe74c3c);
  assert.equal(magnitudeColor(null), 0x95a5a6);
});

test("magnitude label formatting", () => {
  assert.equal(magnitudeLabel(6), "M6.0");
  assert.equal(magnitudeLabel(6.25), "M6.3");
  assert.equal(magnitudeLabel(null), "M?");
});

test("source display names", () => {
  assert.equal(sourceNames(["usgs"]), "USGS");
  assert.equal(sourceNames(["usgs", "emsc", "bmkg", "cwa", "p2p"]), "USGS, EMSC, BMKG, Taiwan CWA, JMA");
  assert.equal(sourceNames([]), "Unknown");
  // 📌 The DMDSS route carries JMA telegrams and names the same agency
  assert.equal(sourceNames(["dmdss"]), "JMA");
  assert.equal(sourceNames(["usgs", "dmdss"]), "USGS, JMA");
  // 📌 An unlisted source id is an internal route identifier and must
  // never render raw; it falls back to a neutral label
  assert.equal(sourceNames(["some-new-route"]), "Unknown source");
  assert.equal(sourceNames(["emsc", "some-new-route"]), "EMSC, Unknown source");
});

test("alert embed carries title, fields, maps link and footer", () => {
  const event = makeQuake({
    hypocenter: "Off the east coast of Taiwan",
    magnitude: 6.2,
    depthKm: 28,
    lat: 23.9,
    lon: 122.1,
    sources: ["cwa", "usgs"],
    originTime: "2026/11/29 09:00:00",
  });
  const data = buildAlertEmbed(event).data;
  assert.equal(data.title, "M6.2 Earthquake — Off the east coast of Taiwan");
  assert.equal(data.color, 0xf1c40f);
  assert.equal(data.footer?.text, "Global Aegis | Data: Taiwan CWA, USGS via A.A.S (Aegis Alert Service)");
  const fields = Object.fromEntries((data.fields ?? []).map((f) => [f.name, f.value]));
  assert.match(fields["Origin Time"], /2026-11-29 00:00:00 UTC/); // 09:00 JST = 00:00 UTC
  assert.match(fields["Origin Time"], /<t:\d+:R>/);
  assert.equal(fields["Depth"], "28 km");
  assert.match(fields["Location"], /23\.90, 122\.10/);
  assert.match(fields["Location"], /https:\/\/www\.google\.com\/maps\?q=23\.9,122\.1/);
  assert.equal(fields["Region"], "Taiwan");
  assert.equal(fields["Sources"], "Taiwan CWA, USGS");
  assert.equal(fields["Tsunami"], undefined);
});

test("tsunami text adds a Tsunami field; unknown depth renders as Unknown", () => {
  const event = makeQuake({ depthKm: null, tsunamiText: "Tsunami forecast in effect for coastal areas." });
  const data = buildAlertEmbed(event).data;
  const fields = Object.fromEntries((data.fields ?? []).map((f) => [f.name, f.value]));
  assert.equal(fields["Depth"], "Unknown");
  assert.equal(fields["Tsunami"], "Tsunami forecast in effect for coastal areas.");
});

test("alert footer names the actual source agencies", () => {
  assert.equal(
    alertFooterText(makeQuake({ sources: ["usgs", "emsc"] })),
    "Global Aegis | Data: USGS, EMSC via A.A.S (Aegis Alert Service)",
  );
  assert.equal(alertFooterText(makeQuake({ sources: [] })), "Global Aegis | Data: Unknown via A.A.S (Aegis Alert Service)");
});

test("help embed lists the commands and keeps the plain brand footer", () => {
  const data = buildHelpEmbed().data;
  assert.equal(data.title, "Global Aegis — Help");
  assert.equal(data.footer?.text, "Global Aegis | Data via A.A.S (Aegis Alert Service)");
  const names = (data.fields ?? []).map((f) => f.name);
  assert.deepEqual(names, [
    "/subscribe [min_magnitude] [region]",
    "/unsubscribe",
    "/subscriptions",
    "/latest",
    "/status",
    "/test",
  ]);
});

test("formatUptime renders compact durations", () => {
  assert.equal(formatUptime(0), "0s");
  assert.equal(formatUptime(42_000), "42s");
  assert.equal(formatUptime(5 * 60_000 + 7_000), "5m 7s");
  assert.equal(formatUptime(5 * 3_600_000 + 12 * 60_000), "5h 12m");
  assert.equal(formatUptime(3 * 86_400_000 + 4 * 3_600_000), "3d 4h");
});

function statusSub(partial: Partial<Subscription>): Subscription {
  return {
    guildId: "g1",
    channelId: "c1",
    minMagnitude: 5.0,
    region: "all",
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
    ...partial,
  };
}

test("status embed shows connection, uptime and this channel's subscription state", () => {
  const base = { connected: true, uptimeMs: 3_600_000, eventsReceived: 12, foreignSeen: 4, totalSubscriptions: 2 };
  const subscribed = buildStatusEmbed({ ...base, channelSubscription: statusSub({ minMagnitude: 6.0, region: "taiwan" }) }).data;
  const subFields = Object.fromEntries((subscribed.fields ?? []).map((f) => [f.name, f.value]));
  assert.equal(subFields["A.A.S connection"], "Connected");
  assert.equal(subFields["Uptime"], "1h 0m");
  assert.equal(subFields["This channel"], "Subscribed — M6.0+, Taiwan");

  const anonymous = buildStatusEmbed({ ...base, connected: false, channelSubscription: undefined }).data;
  const anonFields = Object.fromEntries((anonymous.fields ?? []).map((f) => [f.name, f.value]));
  assert.equal(anonFields["A.A.S connection"], "Reconnecting");
  assert.match(anonFields["This channel"], /^Not subscribed/);
});

test("latest embed lists quakes newest-first as given, with region and relative time", () => {
  const data = buildLatestEmbed([makeQuake({ hypocenter: "Near Taiwan", magnitude: 5.8, lat: 23.5, lon: 120.8 })]).data;
  assert.equal(data.title, "Latest worldwide earthquakes");
  assert.match(data.description ?? "", /\*\*M5\.8\*\* — Near Taiwan \(Taiwan, <t:\d+:R>\)/);
  assert.equal(data.footer?.text, "Global Aegis | Data via A.A.S (Aegis Alert Service)");
});

test("null magnitude title has no M-number prefix", () => {
  const event = makeQuake({ magnitude: null, hypocenter: "Somewhere offshore" });
  const data = buildAlertEmbed(event).data;
  assert.equal(data.title, "Earthquake — Somewhere offshore");
});
