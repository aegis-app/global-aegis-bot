// ==========================================
// 🌍 Region classification
// ==========================================
// 📌 A pure lat/lon → region-id mapping used for subscription
// filtering. The four regions A.A.S actively ingests today
// (Kamchatka–Kuril, Taiwan, Philippines, Indonesia) are checked
// first so they win over the broader continental boxes. The box
// table is documented in DESIGN.md; these are deliberate, tested
// approximations, not geographic truth.

export type RegionId =
  | "kamchatka-kuril"
  | "taiwan"
  | "philippines"
  | "indonesia"
  | "asia"
  | "oceania"
  | "pacific"
  | "americas"
  | "europe"
  | "africa"
  | "other";

export const REGION_IDS: readonly RegionId[] = [
  "kamchatka-kuril",
  "taiwan",
  "philippines",
  "indonesia",
  "asia",
  "oceania",
  "pacific",
  "americas",
  "europe",
  "africa",
  "other",
];

export const REGION_NAMES: Record<RegionId, string> = {
  "kamchatka-kuril": "Kamchatka & Kuril Islands",
  taiwan: "Taiwan",
  philippines: "Philippines",
  indonesia: "Indonesia",
  asia: "Asia (other)",
  oceania: "Oceania",
  pacific: "Pacific Ocean",
  americas: "Americas",
  europe: "Europe",
  africa: "Africa",
  other: "Other",
};

interface Box {
  region: RegionId;
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
}

// 📦 Boxes in priority order: the first match wins.
const BOXES: readonly Box[] = [
  { region: "kamchatka-kuril", latMin: 41, latMax: 61, lonMin: 142, lonMax: 163 },
  { region: "taiwan", latMin: 20, latMax: 26.5, lonMin: 118, lonMax: 123.5 },
  { region: "philippines", latMin: 4, latMax: 19.5, lonMin: 116, lonMax: 127.5 },
  { region: "indonesia", latMin: -11, latMax: 6, lonMin: 94, lonMax: 141 },
  { region: "asia", latMin: 0, latMax: 80, lonMin: 60, lonMax: 180 },
  { region: "oceania", latMin: -50, latMax: 0, lonMin: 110, lonMax: 180 },
  // 🌊 Open Pacific, including the island chains east of 180°.
  { region: "pacific", latMin: -60, latMax: 10, lonMin: -180, lonMax: -120 },
  { region: "americas", latMin: -60, latMax: 75, lonMin: -170, lonMax: -30 },
  { region: "europe", latMin: 35, latMax: 72, lonMin: -25, lonMax: 60 },
  { region: "africa", latMin: -35, latMax: 35, lonMin: -20, lonMax: 55 },
];

function inBox(lat: number, lon: number, b: Box): boolean {
  return lat >= b.latMin && lat <= b.latMax && lon >= b.lonMin && lon <= b.lonMax;
}

// 🌍 Classify a hypocentre. Missing coordinates classify as "other".
export function classifyRegion(lat: number | null, lon: number | null): RegionId {
  if (lat === null || lon === null || Number.isNaN(lat) || Number.isNaN(lon)) return "other";
  for (const box of BOXES) {
    if (inBox(lat, lon, box)) return box.region;
  }
  // 🌊 Remaining open-ocean points in the Pacific hemisphere
  // (e.g. north Pacific east of the date line) count as Pacific.
  if (lon > 160 || lon < -120) return "pacific";
  return "other";
}
