import { landmark } from "@travelfit/contracts";

// Wikidata structured labels, types and displayed P625 degrees/minutes/seconds.
// CSMVS is the local search abbreviation. Neither site point identifies a gate.
const common = { kind: "landmark_reference", retrieved: "2026-12-19", license: "CC0-1.0" };
export const gateway = landmark.parse({
  ...common, id: "gateway-india", name: "Gateway of India", aliases: [],
  category: "triumphal arch", wikidata: "Q864862", revision: "2488080637",
  point: { longitude: 72 + 50/60 + 4.9/3600, latitude: 18 + 55/60 + 18.5/3600 },
});
export const museum = landmark.parse({
  ...common, id: "csmvs", name: "Chhatrapati Shivaji Maharaj Vastu Sangrahalaya",
  aliases: ["Prince of Wales Museum", "Chhatrapati Shivaji Maharaj Museum", "CSMVS"],
  category: "museum", wikidata: "Q1071500", revision: "2494849483",
  point: { longitude: 72 + 49/60 + 56/3600, latitude: 18 + 55/60 + 36/3600 },
});
