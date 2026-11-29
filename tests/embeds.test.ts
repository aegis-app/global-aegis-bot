import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAlertEmbed, magnitudeColor, magnitudeLabel, sourceNames } from "../src/embeds.js";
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
  assert.equal(data.footer?.text, "Global Aegis | Data via A.A.S (Aegis Alert System)");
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

test("null magnitude title has no M-number prefix", () => {
  const event = makeQuake({ magnitude: null, hypocenter: "Somewhere offshore" });
  const data = buildAlertEmbed(event).data;
  assert.equal(data.title, "Earthquake — Somewhere offshore");
});
