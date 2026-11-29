// ==========================================
// 🧪 Region classification tests
// ==========================================
import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyRegion } from "../src/regions.js";

test("kamchatka-kuril box wins over asia", () => {
  assert.equal(classifyRegion(52.8, 158.5), "kamchatka-kuril"); // Kamchatka
  assert.equal(classifyRegion(44.0, 147.0), "kamchatka-kuril"); // Kuril Islands
});

test("taiwan box", () => {
  assert.equal(classifyRegion(23.5, 120.8), "taiwan");
  assert.equal(classifyRegion(25.0, 121.5), "taiwan");
});

test("philippines box", () => {
  assert.equal(classifyRegion(13.5, 122.0), "philippines");
  assert.equal(classifyRegion(7.0, 126.0), "philippines"); // Mindanao
});

test("indonesia box wins over asia and oceania", () => {
  assert.equal(classifyRegion(-2.5, 118.0), "indonesia"); // Sulawesi
  assert.equal(classifyRegion(3.0, 98.5), "indonesia"); // Sumatra
  assert.equal(classifyRegion(-8.0, 115.0), "indonesia"); // Bali
});

test("asia fallback for the rest of the continent", () => {
  assert.equal(classifyRegion(35.0, 138.0), "asia"); // near Japan (foreign reports)
  assert.equal(classifyRegion(39.9, 116.4), "asia"); // Beijing
  assert.equal(classifyRegion(28.0, 84.0), "asia"); // Nepal
});

test("oceania box", () => {
  assert.equal(classifyRegion(-41.0, 174.0), "oceania"); // Wellington
  assert.equal(classifyRegion(-33.8, 151.2), "oceania"); // Sydney
});

test("pacific: island chains east of 180 and the open north Pacific", () => {
  assert.equal(classifyRegion(-15.5, -172.8), "pacific"); // Samoa
  assert.equal(classifyRegion(-17.6, -149.4), "pacific"); // Tahiti
  assert.equal(classifyRegion(45.0, -175.0), "pacific"); // open north Pacific, west of the Americas box
});

test("americas box", () => {
  assert.equal(classifyRegion(19.4, -99.1), "americas"); // Mexico City area
  assert.equal(classifyRegion(61.0, -150.0), "americas"); // Anchorage
  assert.equal(classifyRegion(-33.4, -70.6), "americas"); // Santiago
});

test("europe box", () => {
  assert.equal(classifyRegion(38.0, 23.7), "europe"); // Athens
  assert.equal(classifyRegion(64.0, -19.0), "europe"); // Iceland
});

test("africa box", () => {
  assert.equal(classifyRegion(-26.0, 28.0), "africa"); // Johannesburg
  assert.equal(classifyRegion(9.0, 38.7), "africa"); // Addis Ababa
});

test("missing coordinates classify as other", () => {
  assert.equal(classifyRegion(null, null), "other");
  assert.equal(classifyRegion(23.5, null), "other");
  assert.equal(classifyRegion(null, 120.8), "other");
});
