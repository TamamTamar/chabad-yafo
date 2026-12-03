// WGS84, latitude / longitude. Verified against OSM on 2026-12-03.
// IDs are stable donation identifiers; labels may change independently.
export const lightingMapLocations = [
    { id: "שוק הפשפשים", name: "שוק הפשפשים", address: "עולי ציון 8, יפו", latitude: 32.053570, longitude: 34.756111, source: "https://www.openstreetmap.org/node/2079219890", general: false },
    { id: "נמל יפו", name: "נמל יפו", address: "רציף העלייה השנייה, צפון נמל יפו · מיקום כללי", latitude: 32.053985, longitude: 34.750271, source: "https://www.openstreetmap.org/node/1147284797", general: true },
    { id: "הגשר", name: "תיאטרון גשר", address: "שדרות ירושלים 9, יפו", latitude: 32.0560976, longitude: 34.7600771, source: "https://www.openstreetmap.org/node/683699083", general: false },
    { id: "בית חב״ד", name: "בית חב״ד", address: "עולי ציון 30, יפו", latitude: 32.051687, longitude: 34.758067, source: "https://www.openstreetmap.org/node/2079035851", general: false },
    { id: "המצפור", name: "פארק החורשות", address: "פארק החורשות · מיקום כללי", latitude: 32.0450125, longitude: 34.7709307, source: "https://www.openstreetmap.org/way/152185115", general: true },
] as const;

// Retained until an exact location is supplied. Never render or geocode by guess.
export const pendingLightingMapLocations = [
    { id: "פיקוס", name: "פיקוס", latitude: null, longitude: null, status: "awaiting-location" },
] as const;
