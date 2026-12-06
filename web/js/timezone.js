/**
 * Timezone & Automatic Daylight Saving Time (DST) Engine
 *
 * Uses the browser's built-in Intl.DateTimeFormat IANA timezone database to:
 *  - Resolve an IANA timezone for any location (from preset, Nominatim country code, or lat/lon)
 *  - Compute the exact UTC offset (in minutes) for any specific date, automatically applying DST
 *  - Detect whether DST is active on a given date and return the local abbreviation (e.g. CEST, BST)
 */

// Single-timezone (or primary) country-code -> IANA timezone mapping
const COUNTRY_TO_TZ = {
  gb: "Europe/London",
  ie: "Europe/Dublin",
  pt: "Europe/Lisbon",
  fr: "Europe/Paris",
  es: "Europe/Madrid",
  it: "Europe/Rome",
  de: "Europe/Berlin",
  ch: "Europe/Zurich",
  at: "Europe/Vienna",
  be: "Europe/Brussels",
  nl: "Europe/Amsterdam",
  lu: "Europe/Luxembourg",
  dk: "Europe/Copenhagen",
  no: "Europe/Oslo",
  se: "Europe/Stockholm",
  pl: "Europe/Warsaw",
  cz: "Europe/Prague",
  sk: "Europe/Bratislava",
  hu: "Europe/Budapest",
  hr: "Europe/Zagreb",
  si: "Europe/Ljubljana",
  rs: "Europe/Belgrade",
  gr: "Europe/Athens",
  fi: "Europe/Helsinki",
  ro: "Europe/Bucharest",
  bg: "Europe/Sofia",
  ua: "Europe/Kyiv",
  tr: "Europe/Istanbul",
  is: "Atlantic/Reykjavik",
  ma: "Africa/Casablanca",
  eg: "Africa/Cairo",
  za: "Africa/Johannesburg",
  ke: "Africa/Nairobi",
  ng: "Africa/Lagos",
  sa: "Asia/Riyadh",
  ae: "Asia/Dubai",
  il: "Asia/Jerusalem",
  in: "Asia/Kolkata",
  cn: "Asia/Shanghai",
  jp: "Asia/Tokyo",
  kr: "Asia/Seoul",
  sg: "Asia/Singapore",
  th: "Asia/Bangkok",
  vn: "Asia/Ho_Chi_Minh",
  ph: "Asia/Manila",
  nz: "Pacific/Auckland",
  ar: "America/Argentina/Buenos_Aires",
  cl: "America/Santiago",
  co: "America/Bogota",
  pe: "America/Lima",
};

/**
 * Resolve an IANA timezone identifier for a location using (in priority order):
 *  1. Explicit `timeZone` property (e.g. on presets)
 *  2. Nominatim `countryCode` + longitude disambiguation for multi-zone countries
 *  3. Geographic `(lat, lon)` heuristic fallback
 */
export function resolveTimeZone({ lat, lon, countryCode, timeZone }) {
  if (timeZone) return timeZone;

  const cc = (countryCode || "").toLowerCase();

  // Multi-timezone countries disambiguated by longitude
  if (cc === "us") {
    if (lon < -150) return "Pacific/Honolulu";
    if (lon < -130) return "America/Anchorage";
    if (lon < -114.5) return "America/Los_Angeles";
    if (lon < -102) return "America/Denver";
    if (lon < -86) return "America/Chicago";
    return "America/New_York";
  }
  if (cc === "ca") {
    if (lon < -115) return "America/Vancouver";
    if (lon < -102) return "America/Edmonton";
    if (lon < -88) return "America/Winnipeg";
    if (lon < -67) return "America/Toronto";
    return "America/Halifax";
  }
  if (cc === "mx") {
    if (lon < -114) return "America/Tijuana";
    if (lon < -105) return "America/Mazatlan";
    return "America/Mexico_City";
  }
  if (cc === "au") {
    if (lon < 129) return "Australia/Perth";
    if (lon < 141) return "Australia/Adelaide";
    return "Australia/Sydney";
  }
  if (cc === "br") {
    if (lon < -60) return "America/Manaus";
    return "America/Sao_Paulo";
  }
  if (cc === "ru") {
    if (lon < 45) return "Europe/Moscow";
    if (lon < 75) return "Asia/Yekaterinburg";
    if (lon < 105) return "Asia/Krasnoyarsk";
    return "Asia/Vladivostok";
  }

  if (cc && COUNTRY_TO_TZ[cc]) {
    return COUNTRY_TO_TZ[cc];
  }

  // Coordinate-based regional heuristic fallback (for map clicks / raw lat,lon)
  if (lat >= 35 && lat <= 72 && lon >= -11 && lon <= 40) {
    if (lon < -1 && lat >= 49.5) return "Europe/London";
    if (lon < 2.2 && lat >= 50 && lat <= 60.5) return "Europe/London";
    if (lon < -6 && lat < 42.5) return "Europe/Lisbon";
    if (lon >= 20) return "Europe/Athens";
    return "Europe/Paris";
  }
  if (lat >= 24 && lat <= 50 && lon >= -125 && lon <= -66) {
    if (lon < -114.5) return "America/Los_Angeles";
    if (lon < -102) return "America/Denver";
    if (lon < -86) return "America/Chicago";
    return "America/New_York";
  }
  if (lat >= -45 && lat <= -10 && lon >= 112 && lon <= 155) {
    if (lon < 129) return "Australia/Perth";
    if (lon < 141) return "Australia/Adelaide";
    return "Australia/Sydney";
  }
  if (lat >= -48 && lat <= -34 && lon >= 166 && lon <= 179) {
    return "Pacific/Auckland";
  }
  if (lat >= 30 && lat <= 46 && lon >= 129 && lon <= 146) {
    return "Asia/Tokyo";
  }

  // Generic fixed Etc/GMT fallback (note: Etc/GMT sign is inverted in IANA)
  const hours = Math.max(-12, Math.min(14, Math.round(lon / 15)));
  if (hours === 0) return "UTC";
  return hours > 0 ? `Etc/GMT-${hours}` : `Etc/GMT+${Math.abs(hours)}`;
}

/**
 * Extract exact UTC offset in minutes for an IANA timezone at a given UTC Date.
 */
export function getOffsetMinutesAtDate(timeZone, utcDate) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(utcDate);

    const map = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = Number(p.value);
    }
    const asUTC = Date.UTC(
      map.year,
      map.month - 1,
      map.day,
      map.hour === 24 ? 0 : map.hour,
      map.minute,
      map.second
    );
    return Math.round((asUTC - utcDate.getTime()) / 60000);
  } catch {
    return 0;
  }
}

/**
 * Format an offset in minutes as "UTC+2", "UTC-5", "UTC+5:30", or "UTC".
 */
export function formatOffsetLabel(offsetMinutes) {
  if (offsetMinutes === 0) return "UTC";
  const sign = offsetMinutes > 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0
    ? `UTC${sign}${h}`
    : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
}

/**
 * Get the short timezone abbreviation (e.g. "CET", "CEST", "GMT", "BST") for a date.
 */
function getShortTzAbbr(timeZone, utcDate) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      timeZoneName: "short",
    }).formatToParts(utcDate);
    const tzPart = parts.find((p) => p.type === "timeZoneName");
    return tzPart ? tzPart.value : formatOffsetLabel(getOffsetMinutesAtDate(timeZone, utcDate));
  } catch {
    return "UTC";
  }
}

/**
 * Inspect full timezone & Daylight Saving Time (DST) info for a given IANA
 * timezone at a specific UTC Date.
 *
 * Returns:
 *  - timeZone: IANA identifier (e.g. "Europe/Paris")
 *  - offsetMinutes: exact UTC offset in minutes on `utcDate`
 *  - offsetLabel: e.g. "UTC+2"
 *  - abbr: e.g. "CEST" or "CET" or "BST"
 *  - observesDST: boolean (true if zone shifts between Jan 1 and Jul 1)
 *  - isDST: boolean (true if DST is currently active on `utcDate`)
 */
export function getTimeZoneInfo(timeZone, utcDate) {
  if (!timeZone || timeZone === "UTC") {
    return {
      timeZone: "UTC",
      offsetMinutes: 0,
      offsetLabel: "UTC",
      abbr: "UTC",
      observesDST: false,
      isDST: false,
    };
  }

  const year = utcDate.getUTCFullYear();
  const janOffset = getOffsetMinutesAtDate(timeZone, new Date(Date.UTC(year, 0, 1, 12, 0)));
  const julOffset = getOffsetMinutesAtDate(timeZone, new Date(Date.UTC(year, 6, 1, 12, 0)));
  const observesDST = janOffset !== julOffset;
  const standardOffset = Math.min(janOffset, julOffset);
  const offsetMinutes = getOffsetMinutesAtDate(timeZone, utcDate);
  const isDST = observesDST && offsetMinutes > standardOffset;

  return {
    timeZone,
    offsetMinutes,
    offsetLabel: formatOffsetLabel(offsetMinutes),
    abbr: getShortTzAbbr(timeZone, utcDate),
    observesDST,
    isDST,
  };
}

/**
 * Find the exact Daylight Saving Time transition moment (if any) inside
 * [rangeStart, rangeEnd] for a given IANA timezone.
 *
 * Returns null if no transition occurs in the window, or:
 *  { utcDate, oldOffsetMinutes, newOffsetMinutes, deltaMinutes,
 *    direction ("spring_forward" | "fall_back"), oldAbbr, newAbbr }
 */
export function findDstTransitionInRange(timeZone, rangeStart, rangeEnd) {
  if (!timeZone || timeZone === "UTC") return null;

  const startMs = rangeStart.getTime();
  const endMs = rangeEnd.getTime();
  const hourMs = 3600 * 1000;

  let prevMs = startMs;
  let prevOffset = getOffsetMinutesAtDate(timeZone, new Date(prevMs));

  for (let ms = startMs + hourMs; ms <= endMs + hourMs; ms += hourMs) {
    const probeMs = Math.min(ms, endMs);
    const currOffset = getOffsetMinutesAtDate(timeZone, new Date(probeMs));
    if (currOffset !== prevOffset) {
      // Binary search to exact transition minute
      let lo = prevMs;
      let hi = probeMs;
      while (hi - lo > 60 * 1000) {
        const mid = Math.floor((lo + hi) / 2);
        const midOffset = getOffsetMinutesAtDate(timeZone, new Date(mid));
        if (midOffset === prevOffset) lo = mid;
        else hi = mid;
      }
      const transitionDate = new Date(hi);
      const beforeDate = new Date(hi - 60 * 1000);
      const deltaMinutes = currOffset - prevOffset;
      return {
        utcDate: transitionDate,
        oldOffsetMinutes: prevOffset,
        newOffsetMinutes: currOffset,
        deltaMinutes,
        direction: deltaMinutes > 0 ? "spring_forward" : "fall_back",
        oldAbbr: getShortTzAbbr(timeZone, beforeDate),
        newAbbr: getShortTzAbbr(timeZone, transitionDate),
      };
    }
    prevMs = probeMs;
    prevOffset = currOffset;
    if (probeMs >= endMs) break;
  }

  return null;
}
