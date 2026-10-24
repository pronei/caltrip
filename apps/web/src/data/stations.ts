import type { Station } from "./types";

// The 31 stations, San Francisco to Gilroy, with fare zones as published on caltrain.com.
// Stand-in until @caltrip/data generates them from GTFS stops.txt.
const z = (zone: number, list: [id: string, name: string, short?: string][]): Station[] =>
  list.map(([id, name, short]) => ({ id, name, short: short ?? name, zone, facilities: {} }));

export const STATIONS: Station[] = [
  ...z(1, [["san-francisco", "San Francisco", "SF"], ["22nd-street", "22nd Street", "22nd St"], ["bayshore", "Bayshore"]]),
  ...z(2, [
    ["south-san-francisco", "South San Francisco", "S. San Francisco"], ["san-bruno", "San Bruno"], ["millbrae", "Millbrae"],
    ["broadway", "Broadway"], ["burlingame", "Burlingame"], ["san-mateo", "San Mateo"], ["hayward-park", "Hayward Park"],
    ["hillsdale", "Hillsdale"], ["belmont", "Belmont"], ["san-carlos", "San Carlos"],
  ]),
  ...z(3, [
    ["redwood-city", "Redwood City"], ["menlo-park", "Menlo Park"], ["palo-alto", "Palo Alto"], ["stanford", "Stanford"],
    ["california-avenue", "California Avenue", "California Ave"], ["san-antonio", "San Antonio"], ["mountain-view", "Mountain View"],
  ]),
  ...z(4, [
    ["sunnyvale", "Sunnyvale"], ["lawrence", "Lawrence"], ["santa-clara", "Santa Clara"], ["college-park", "College Park"],
    ["san-jose-diridon", "San Jose Diridon", "SJ Diridon"], ["tamien", "Tamien"],
  ]),
  ...z(5, [["capitol", "Capitol"], ["blossom-hill", "Blossom Hill"]]),
  ...z(6, [["morgan-hill", "Morgan Hill"], ["san-martin", "San Martin"], ["gilroy", "Gilroy"]]),
];

// Illustrative facilities for the scenario's station; the rest arrive with GTFS and live feeds.
const diridon = STATIONS.find((s) => s.id === "san-jose-diridon")!;
diridon.facilities = { elevators: [{ name: "Platform elevators", working: true, provenance: "illustrative" }], bikeRacks: true, parking: "parkmobile" };

export const stationById = (id: string): Station | undefined => STATIONS.find((s) => s.id === id);
export const stationName = (id: string): string => stationById(id)?.name ?? id;
