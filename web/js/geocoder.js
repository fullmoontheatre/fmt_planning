/**
 * World Address Geocoding Module
 * Uses OpenStreetMap Nominatim (same service as Full_Moon_Theatre_Planning.ipynb),
 * plus direct "lat, lon" coordinate parsing and curated venue presets from the notebook.
 */

export const PRESET_LOCATIONS = [
  {
    label: "Gourgoubès",
    address: "Le Mas de Gourgoubès, Saint-André-de-Buèges, Occitanie, France",
    lat: 43.837,
    lon: 3.645,
    continent: "europe",
    timeZone: "Europe/Paris",
  },
  {
    label: "South Downs National Park",
    address: "South Downs National Park, England, United Kingdom",
    lat: 50.911,
    lon: -0.367,
    continent: "europe",
    timeZone: "Europe/London",
  },
  {
    label: "Baglio LiberaMeLiberaTutti",
    address: "Baglio LiberaMeLiberaTutti, Fontanasalsa, Misiliscemi, Trapani, Sicily, Italy",
    lat: 37.99,
    lon: 12.6,
    continent: "europe",
    timeZone: "Europe/Rome",
  },
  {
    label: "Hooke Park",
    address: "Hooke Park, Beaminster, Dorset, United Kingdom",
    lat: 50.8006,
    lon: -2.6629,
    continent: "europe",
    timeZone: "Europe/London",
  },
  {
    label: "Moret-sur-Loing",
    address: "Moret-sur-Loing, Seine-et-Marne, Île-de-France, France",
    lat: 48.3744,
    lon: 2.815,
    continent: "europe",
    timeZone: "Europe/Paris",
  },
  {
    label: "Saint-Roman-de-Codières",
    address: "Saint-Roman-de-Codières, Gard, Occitanie, France",
    lat: 44.003,
    lon: 3.77861,
    continent: "europe",
    timeZone: "Europe/Paris",
  },
  {
    label: "Monastère de Ségriès",
    address: "Monastère de Ségriès, 04360 Moustiers-Sainte-Marie, France",
    lat: 43.8561,
    lon: 6.175,
    continent: "europe",
    timeZone: "Europe/Paris",
  },
];

/**
 * Try to parse direct coordinate input such as "44.003, 3.77861" or "44.003 3.77861".
 */
export function parseDirectCoordinates(query) {
  const cleaned = query.trim();
  const match = cleaned.match(
    /^([+-]?\d+(?:\.\d+)?)\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)$/
  );
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lon = parseFloat(match[2]);
  if (
    Number.isNaN(lat) ||
    Number.isNaN(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  return {
    label: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
    address: `Custom Coordinates (${lat.toFixed(5)}°, ${lon.toFixed(5)}°)`,
    lat,
    lon,
  };
}

/**
 * Search for an address anywhere in the world using OpenStreetMap Nominatim.
 * Returns an array of candidate locations: { label, address, lat, lon }.
 */
export async function geocodeAddress(query) {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new Error("Please enter a city, venue, address, or coordinates.");
  }

  // Support direct "lat, lon" input without network roundtrip
  const direct = parseDirectCoordinates(trimmed);
  if (direct) {
    return [direct];
  }

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", trimmed);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "1");

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Geocoding service returned HTTP ${response.status}. Try again or enter coordinates (lat, lon).`
    );
  }

  const results = await response.json();
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error(
      `No locations found for "${trimmed}". Try a broader place name or enter "lat, lon".`
    );
  }

  return results.map((item) => {
    const lat = parseFloat(item.lat);
    const lon = parseFloat(item.lon);
    const shortName =
      item.name ||
      item.display_name.split(",").slice(0, 2).join(", ").trim();
    return {
      label: shortName,
      address: item.display_name,
      lat,
      lon,
      countryCode: item.address?.country_code || "",
    };
  });
}

/**
 * Estimate standard solar UTC offset (in minutes, rounded to nearest 60 min)
 * from longitude as a convenient fallback when browser timezone differs from location.
 */
export function estimateSolarOffsetMinutes(lonDeg) {
  return Math.round(lonDeg / 15) * 60;
}
