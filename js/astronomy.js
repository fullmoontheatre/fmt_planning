/**
 * Lunar Astronomy Engine
 * Implements Jean Meeus "Astronomical Algorithms" (2nd Ed.) for:
 *  - High-precision Full Moon UTC timestamps (Chapter 49)
 *  - Lunar geocentric & topocentric position: azimuth, altitude, distance (Chapters 47 & 13)
 *  - Illuminated fraction, phase age, phase name & emoji (Chapter 48)
 *  - Rhino orthogonal versors (matching Full_Moon_Theatre_Planning.ipynb)
 */

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const SYNODIC_MONTH = 29.530588861;
const EARTH_RADIUS_KM = 6378.14;

/** Normalize an angle in degrees to [0, 360). */
export function normalizeDeg(deg) {
  return ((deg % 360) + 360) % 360;
}

/** Convert a JS Date (UTC) to Julian Date. */
export function dateToJD(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

/** Convert Julian Date (UT) to JS Date. */
export function jdToDate(jd) {
  return new Date(Math.round((jd - 2440587.5) * 86400000));
}

/** Approximate Delta-T (TT - UT) in seconds for modern years (2005-2050). */
function deltaTSeconds(year) {
  const t = year - 2000;
  return 62.92 + 0.32217 * t + 0.005589 * t * t;
}

/**
 * Compute exact Full Moon Julian Date (UT) for a given integer lunation index n.
 * Full Moon corresponds to k = n + 0.5 (Meeus Ch. 49).
 */
function fullMoonJDForLunation(n) {
  const k = n + 0.5;
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  // Mean phase JDE
  let jde =
    2451550.09766 +
    SYNODIC_MONTH * k +
    0.00015437 * T2 -
    0.00000015 * T3 +
    0.00000000073 * T4;

  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const E2 = E * E;

  // Sun's mean anomaly (deg -> rad)
  const M =
    normalizeDeg(
      2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3
    ) * DEG2RAD;
  // Moon's mean anomaly
  const Mp =
    normalizeDeg(
      201.5643 +
        385.81693528 * k +
        0.0107582 * T2 +
        0.00001238 * T3 -
        0.000000058 * T4
    ) * DEG2RAD;
  // Moon's argument of latitude
  const F =
    normalizeDeg(
      160.7108 +
        390.67050284 * k -
        0.0016118 * T2 -
        0.00000227 * T3 +
        0.000000011 * T4
    ) * DEG2RAD;
  // Longitude of ascending node
  const Om =
    normalizeDeg(
      124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3
    ) * DEG2RAD;

  // Periodic corrections for Full Moon (Meeus Table 49.A)
  let corr =
    -0.40614 * Math.sin(Mp) +
    0.17302 * E * Math.sin(M) +
    0.01614 * Math.sin(2 * Mp) +
    0.01043 * Math.sin(2 * F) +
    0.00734 * E * Math.sin(Mp - M) -
    0.00515 * E * Math.sin(Mp + M) +
    0.00209 * E2 * Math.sin(2 * M) -
    0.00111 * Math.sin(Mp - 2 * F) -
    0.00057 * Math.sin(Mp + 2 * F) +
    0.00056 * E * Math.sin(2 * Mp + M) -
    0.00042 * Math.sin(3 * Mp) +
    0.00042 * E * Math.sin(M + 2 * F) +
    0.00038 * E * Math.sin(M - 2 * F) -
    0.00024 * E * Math.sin(2 * Mp - M) -
    0.00017 * Math.sin(Om) -
    0.00007 * Math.sin(Mp + 2 * M) +
    0.00004 * Math.sin(2 * Mp - 2 * F) +
    0.00004 * Math.sin(3 * M) +
    0.00003 * Math.sin(Mp + M - 2 * F) +
    0.00003 * Math.sin(2 * Mp + 2 * F) -
    0.00003 * Math.sin(Mp + M + 2 * F) +
    0.00003 * Math.sin(Mp - M + 2 * F) -
    0.00002 * Math.sin(Mp - M - 2 * F) -
    0.00002 * Math.sin(3 * Mp + M) +
    0.00002 * Math.sin(4 * Mp);

  // Additional planetary corrections (Meeus Ch. 49)
  const A1 = normalizeDeg(299.77 + 0.107408 * k - 0.009173 * T2) * DEG2RAD;
  const A2 = normalizeDeg(251.88 + 0.016321 * k) * DEG2RAD;
  const A3 = normalizeDeg(251.83 + 26.651886 * k) * DEG2RAD;
  const A4 = normalizeDeg(349.42 + 36.412478 * k) * DEG2RAD;
  const A5 = normalizeDeg(84.66 + 18.206239 * k) * DEG2RAD;
  const A6 = normalizeDeg(141.74 + 53.303771 * k) * DEG2RAD;
  const A7 = normalizeDeg(207.14 + 2.453732 * k) * DEG2RAD;
  const A8 = normalizeDeg(154.84 + 7.30686 * k) * DEG2RAD;
  const A9 = normalizeDeg(34.52 + 27.261239 * k) * DEG2RAD;
  const A10 = normalizeDeg(207.19 + 0.121824 * k) * DEG2RAD;
  const A11 = normalizeDeg(291.34 + 1.844379 * k) * DEG2RAD;
  const A12 = normalizeDeg(161.72 + 24.198154 * k) * DEG2RAD;
  const A13 = normalizeDeg(239.56 + 25.513099 * k) * DEG2RAD;
  const A14 = normalizeDeg(331.55 + 3.592518 * k) * DEG2RAD;

  corr +=
    0.000325 * Math.sin(A1) +
    0.000165 * Math.sin(A2) +
    0.000164 * Math.sin(A3) +
    0.000126 * Math.sin(A4) +
    0.00011 * Math.sin(A5) +
    0.000062 * Math.sin(A6) +
    0.00006 * Math.sin(A7) +
    0.000056 * Math.sin(A8) +
    0.000047 * Math.sin(A9) +
    0.000042 * Math.sin(A10) +
    0.00004 * Math.sin(A11) +
    0.000037 * Math.sin(A12) +
    0.000035 * Math.sin(A13) +
    0.000023 * Math.sin(A14);

  jde += corr;

  // Convert JDE (TT) to JD (UT)
  const approxYear = 2000 + k / 12.3685;
  const jdUT = jde - deltaTSeconds(approxYear) / 86400;
  return jdUT;
}

/**
 * Compute Sun's geocentric apparent ecliptic longitude (deg) and distance (AU)
 * for a given Julian Date.
 */
function sunEclipticCoords(jd) {
  const T = (jd - 2451545.0) / 36525.0;
  const L0 = normalizeDeg(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M =
    normalizeDeg(357.52911 + 35999.05029 * T - 0.0001537 * T * T) * DEG2RAD;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * M) +
    0.000289 * Math.sin(3 * M);
  const trueLon = normalizeDeg(L0 + C);
  const Om = normalizeDeg(125.04 - 1934.136 * T) * DEG2RAD;
  const appLon = normalizeDeg(trueLon - 0.00569 - 0.00478 * Math.sin(Om));
  return { lon: appLon };
}

/**
 * Compute the Sun's altitude (in degrees) for a given UTC Date and observer (lat, lon).
 * Positive altitude (> 0°) indicates daytime; <= 0° indicates night.
 */
export function getSunAltitude(date, latDeg, lonDeg) {
  const jdUT = dateToJD(date);
  const approxYear = date.getUTCFullYear() + date.getUTCMonth() / 12;
  const jdTT = jdUT + deltaTSeconds(approxYear) / 86400;
  const T = (jdTT - 2451545.0) / 36525.0;

  const { lon: appLonDeg } = sunEclipticCoords(jdTT);
  const appLon = appLonDeg * DEG2RAD;
  const Om = normalizeDeg(125.04452 - 1934.136261 * T) * DEG2RAD;
  const eps0 =
    23.43929111 - (46.815 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
  const dEps = (9.2 * Math.cos(Om)) / 3600;
  const eps = (eps0 + dEps) * DEG2RAD;

  const ra = Math.atan2(Math.cos(eps) * Math.sin(appLon), Math.cos(appLon));
  const dec = Math.asin(Math.sin(eps) * Math.sin(appLon));

  const Tu = (jdUT - 2451545.0) / 36525.0;
  const gmstDeg = normalizeDeg(
    280.46061837 +
      360.98564736629 * (jdUT - 2451545.0) +
      0.000387933 * Tu * Tu -
      (Tu * Tu * Tu) / 38710000
  );
  const lstRad = normalizeDeg(gmstDeg + lonDeg) * DEG2RAD;
  const H = lstRad - ra;

  const obsLatRad = latDeg * DEG2RAD;
  const sinAlt =
    Math.sin(obsLatRad) * Math.sin(dec) +
    Math.cos(obsLatRad) * Math.cos(dec) * Math.cos(H);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD2DEG;
}

/**
 * Main ELP-2000/82 periodic terms for Moon's longitude (L) and distance (R)
 * Meeus Table 47.A: [D, M, Mp, F, coeffL (0.000001 deg), coeffR (0.001 km)]
 */
const MOON_LR_TERMS = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379],
  [1, 1, 0, 0, 4987, -16675],
  [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650],
  [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003],
  [2, 0, -1, 2, -2602, 0],
  [2, -1, -2, 0, 2390, 10056],
];

/**
 * Main ELP-2000/82 periodic terms for Moon's latitude (B)
 * Meeus Table 47.B: [D, M, Mp, F, coeffB (0.000001 deg)]
 */
const MOON_B_TERMS = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065],
  [0, 1, -1, -1, -1870],
  [4, 0, -1, -1, 1828],
  [0, 1, 0, 1, -1794],
];

/**
 * Compute Moon's topocentric horizontal coordinates, distance, illumination,
 * phase age, phase name, and phase emoji for a given Date and observer (lat, lon).
 */
export function getMoonPosition(date, latDeg, lonDeg) {
  const jdUT = dateToJD(date);
  const approxYear = date.getUTCFullYear() + date.getUTCMonth() / 12;
  const jdTT = jdUT + deltaTSeconds(approxYear) / 86400;
  const T = (jdTT - 2451545.0) / 36525.0;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  // Fundamental arguments (deg)
  const Lp = normalizeDeg(
    218.3164477 +
      481267.88123421 * T -
      0.0015786 * T2 +
      T3 / 538841 -
      T4 / 65194000
  );
  const D = normalizeDeg(
    297.8501921 +
      445267.1114034 * T -
      0.0018819 * T2 +
      T3 / 545868 -
      T4 / 113065000
  );
  const M = normalizeDeg(
    357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000
  );
  const Mp = normalizeDeg(
    134.9633964 +
      477198.8675055 * T +
      0.0087414 * T2 +
      T3 / 69699 -
      T4 / 14712000
  );
  const F = normalizeDeg(
    93.272095 +
      483202.0175233 * T -
      0.0036539 * T2 -
      T3 / 3526000 +
      T4 / 863310000
  );

  const A1 = normalizeDeg(119.75 + 131.849 * T) * DEG2RAD;
  const A2 = normalizeDeg(53.09 + 479264.29 * T) * DEG2RAD;
  const A3 = normalizeDeg(313.45 + 481266.484 * T) * DEG2RAD;

  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const E2 = E * E;

  let sumL = 0;
  let sumR = 0;
  for (let i = 0; i < MOON_LR_TERMS.length; i++) {
    const [d, m, mp, f, cl, cr] = MOON_LR_TERMS[i];
    const arg = (d * D + m * M + mp * Mp + f * F) * DEG2RAD;
    const eFactor = Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E2 : 1;
    sumL += cl * eFactor * Math.sin(arg);
    sumR += cr * eFactor * Math.cos(arg);
  }
  sumL +=
    3958 * Math.sin(A1) +
    1962 * Math.sin((Lp - F) * DEG2RAD) +
    318 * Math.sin(A2);

  let sumB = 0;
  for (let i = 0; i < MOON_B_TERMS.length; i++) {
    const [d, m, mp, f, cb] = MOON_B_TERMS[i];
    const arg = (d * D + m * M + mp * Mp + f * F) * DEG2RAD;
    const eFactor = Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E2 : 1;
    sumB += cb * eFactor * Math.sin(arg);
  }
  sumB +=
    -2235 * Math.sin(Lp * DEG2RAD) +
    382 * Math.sin(A3) +
    175 * Math.sin(A1 - F * DEG2RAD) +
    175 * Math.sin(A1 + F * DEG2RAD) +
    127 * Math.sin((Lp - Mp) * DEG2RAD) -
    115 * Math.sin((Lp + Mp) * DEG2RAD);

  const lon = normalizeDeg(Lp + sumL / 1000000);
  const lat = sumB / 1000000;
  const distanceKm = 385000.56 + sumR / 1000;

  // Nutation & obliquity
  const Om = normalizeDeg(125.04452 - 1934.136261 * T) * DEG2RAD;
  const eps0 =
    23.43929111 -
    (46.815 * T + 0.00059 * T2 - 0.001813 * T3) / 3600;
  const dPsi = (-17.2 * Math.sin(Om)) / 3600;
  const dEps = (9.2 * Math.cos(Om)) / 3600;
  const eps = (eps0 + dEps) * DEG2RAD;
  const appLon = (lon + dPsi) * DEG2RAD;
  const latRad = lat * DEG2RAD;

  // Ecliptic -> Equatorial (geocentric)
  const sinLon = Math.sin(appLon);
  const cosLon = Math.cos(appLon);
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinEps = Math.sin(eps);
  const cosEps = Math.cos(eps);

  const ra = Math.atan2(
    sinLon * cosEps - Math.tan(latRad) * sinEps,
    cosLon
  );
  const dec = Math.asin(sinLat * cosEps + cosLat * sinEps * sinLon);

  // Greenwich Apparent Sidereal Time (GAST)
  const Tu = (jdUT - 2451545.0) / 36525.0;
  const gmstDeg = normalizeDeg(
    280.46061837 +
      360.98564736629 * (jdUT - 2451545.0) +
      0.000387933 * Tu * Tu -
      (Tu * Tu * Tu) / 38710000
  );
  const gastDeg = normalizeDeg(gmstDeg + dPsi * cosEps);
  const lstRad = normalizeDeg(gastDeg + lonDeg) * DEG2RAD;

  // Geocentric Hour Angle
  let H = lstRad - ra;

  // Topocentric parallax correction (Meeus Ch. 40)
  const obsLatRad = latDeg * DEG2RAD;
  const sinPi = EARTH_RADIUS_KM / distanceKm;
  // Earth flattening u, rho sin phi', rho cos phi'
  const u = Math.atan(0.99664719 * Math.tan(obsLatRad));
  const rhoSinPhi = 0.99664719 * Math.sin(u);
  const rhoCosPhi = Math.cos(u);

  const cosDec = Math.cos(dec);
  const sinDec = Math.sin(dec);
  const dRa = Math.atan2(
    -rhoCosPhi * sinPi * Math.sin(H),
    cosDec - rhoCosPhi * sinPi * Math.cos(H)
  );
  const topoH = H - dRa;
  const topoDec = Math.atan2(
    (sinDec - rhoSinPhi * sinPi) * Math.cos(dRa),
    cosDec - rhoCosPhi * sinPi * Math.cos(H)
  );

  // Horizontal coordinates (Azimuth measured clockwise from North: N=0, E=90, S=180, W=270)
  const sinObsLat = Math.sin(obsLatRad);
  const cosObsLat = Math.cos(obsLatRad);
  const sinTopoDec = Math.sin(topoDec);
  const cosTopoDec = Math.cos(topoDec);
  const cosTopoH = Math.cos(topoH);
  const sinTopoH = Math.sin(topoH);

  const altRad = Math.asin(
    Math.max(
      -1,
      Math.min(1, sinObsLat * sinTopoDec + cosObsLat * cosTopoDec * cosTopoH)
    )
  );
  const azFromSouth = Math.atan2(
    sinTopoH,
    cosTopoH * sinObsLat - Math.tan(topoDec) * cosObsLat
  );
  const azimuth = normalizeDeg(azFromSouth * RAD2DEG + 180);
  const altitude = altRad * RAD2DEG;

  // Phase & illumination (Meeus Ch. 48)
  const sun = sunEclipticCoords(jdTT);
  const elongation = normalizeDeg(lon - sun.lon); // 0=New, 90=FirstQ, 180=Full, 270=LastQ
  const psi = Math.acos(
    Math.max(-1, Math.min(1, Math.cos(latRad) * Math.cos(elongation * DEG2RAD)))
  );
  const phaseAngle = Math.PI - psi;
  const illumination = (1 + Math.cos(phaseAngle)) / 2;
  const age = (elongation / 360) * SYNODIC_MONTH;
  const { name: phaseName, emoji: phaseEmoji } = classifyPhase(elongation);

  return {
    azimuth,
    altitude,
    distanceKm,
    illumination,
    elongation,
    age,
    phaseName,
    phaseEmoji,
  };
}

function classifyPhase(elongationDeg) {
  const e = normalizeDeg(elongationDeg);
  if (e < 11.25 || e >= 348.75) return { name: "New Moon", emoji: "🌑" };
  if (e < 78.75) return { name: "Waxing Crescent", emoji: "🌒" };
  if (e < 101.25) return { name: "First Quarter", emoji: "🌓" };
  if (e < 168.75) return { name: "Waxing Gibbous", emoji: "🌔" };
  if (e < 191.25) return { name: "Full Moon", emoji: "🌕" };
  if (e < 258.75) return { name: "Waning Gibbous", emoji: "🌖" };
  if (e < 281.25) return { name: "Last Quarter", emoji: "🌗" };
  return { name: "Waning Crescent", emoji: "🌘" };
}

/**
 * Convert spherical coordinates (azimuth, altitude in degrees) to orthogonal
 * versors for 3D tools like Rhino — matching Full_Moon_Theatre_Planning.ipynb.
 */
export function sphericalToVersors(azimuthDeg, altitudeDeg, r = 1) {
  const az = azimuthDeg * DEG2RAD;
  const alt = ((altitudeDeg + 180) % 360) * DEG2RAD;
  const x = r * Math.sin(alt) * Math.cos(az);
  const y = -r * Math.sin(alt) * Math.sin(az);
  const z = -r * Math.cos(alt);
  return { x, y, z };
}

/**
 * Convert decimal degrees to (degrees, minutes, seconds) string.
 */
export function formatDMS(deg, posHemisphere, negHemisphere) {
  const hemisphere = deg >= 0 ? posHemisphere : negHemisphere;
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = ((mFloat - m) * 60).toFixed(1);
  return `${d}° ${String(m).padStart(2, "0")}′ ${s}″ ${hemisphere}`;
}

/**
 * Find the highest Moon altitude (culmination) within +/- 12 hours of the
 * exact Full Moon instant for the observer's location.
 */
function findHighestMoonNearFullMoon(fullMoonDate, latDeg, lonDeg) {
  const startMs = fullMoonDate.getTime() - 12 * 3600 * 1000;
  const endMs = fullMoonDate.getTime() + 12 * 3600 * 1000;
  let best = {
    date: fullMoonDate,
    altitude: -90,
    azimuth: 0,
    phaseEmoji: "🌕",
  };

  // Coarse scan every 5 minutes
  for (let ms = startMs; ms <= endMs; ms += 5 * 60 * 1000) {
    const d = new Date(ms);
    const pos = getMoonPosition(d, latDeg, lonDeg);
    if (pos.altitude > best.altitude) {
      best = {
        date: d,
        altitude: pos.altitude,
        azimuth: pos.azimuth,
        phaseEmoji: pos.phaseEmoji,
      };
    }
  }

  // Refine to 1-minute resolution around the coarse peak
  const refineStart = Math.max(startMs, best.date.getTime() - 5 * 60 * 1000);
  const refineEnd = Math.min(endMs, best.date.getTime() + 5 * 60 * 1000);
  for (let ms = refineStart; ms <= refineEnd; ms += 60 * 1000) {
    const d = new Date(ms);
    const pos = getMoonPosition(d, latDeg, lonDeg);
    if (pos.altitude > best.altitude) {
      best = {
        date: d,
        altitude: pos.altitude,
        azimuth: pos.azimuth,
        phaseEmoji: pos.phaseEmoji,
      };
    }
  }

  return best;
}

const MONTHLY_FULL_MOON_NAMES = [
  "Wolf Moon",
  "Snow Moon",
  "Worm Moon",
  "Pink Moon",
  "Flower Moon",
  "Strawberry Moon",
  "Buck Moon",
  "Sturgeon Moon",
  "Corn Moon",
  "Hunter's Moon",
  "Beaver Moon",
  "Cold Moon",
];

/**
 * Return the traditional name for a Full Moon (including Harvest Moon closest
 * to the September equinox and Blue Moon for a second Full Moon in one month).
 */
export function getFullMoonName(date, prevFullMoonDate = null) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();

  // Second full moon in the same calendar month -> Blue Moon
  if (
    prevFullMoonDate &&
    prevFullMoonDate.getUTCFullYear() === year &&
    prevFullMoonDate.getUTCMonth() === month
  ) {
    return "Blue Moon";
  }

  // Harvest Moon: the Full Moon closest to the September equinox (~Sep 22.5)
  if (month === 8 || month === 9) {
    const eqMs = Date.UTC(year, 8, 22, 18, 0, 0);
    const daysFromEq = Math.abs(date.getTime() - eqMs) / 86400000;
    if (daysFromEq <= SYNODIC_MONTH / 2) {
      return "Harvest Moon";
    }
  }

  return MONTHLY_FULL_MOON_NAMES[month] || "Full Moon";
}

/**
 * Generate the table of all Full Moon events over the next `yearsAhead` years
 * (default: 2 years) starting from `startDate`.
 */
export function getUpcomingFullMoons(
  latDeg,
  lonDeg,
  startDate = new Date(),
  yearsAhead = 2
) {
  const startMs = startDate.getTime();
  const endDate = new Date(startDate.getTime());
  endDate.setUTCFullYear(endDate.getUTCFullYear() + yearsAhead);
  const endMs = endDate.getTime();

  const startYear =
    startDate.getUTCFullYear() +
    (startDate.getUTCMonth() + startDate.getUTCDate() / 30) / 12;
  let n = Math.floor((startYear - 2000) * 12.3685) - 2;

  const events = [];
  let prevDate = null;
  for (let i = 0; i < 40; i++, n++) {
    const jd = fullMoonJDForLunation(n);
    const date = jdToDate(jd);
    const ms = date.getTime();
    if (ms < startMs) {
      prevDate = date;
      continue;
    }
    if (ms > endMs) break;

    const pos = getMoonPosition(date, latDeg, lonDeg);
    const highest = findHighestMoonNearFullMoon(date, latDeg, lonDeg);
    const versors = sphericalToVersors(pos.azimuth, pos.altitude);
    const highestVersors = sphericalToVersors(
      highest.azimuth,
      highest.altitude
    );
    const moonName = getFullMoonName(date, prevDate);
    prevDate = date;

    events.push({
      id: date.toISOString(),
      date,
      moonName,
      azimuth: pos.azimuth,
      altitude: pos.altitude,
      aboveHorizon: pos.altitude > 0,
      distanceKm: pos.distanceKm,
      illumination: pos.illumination,
      isSupermoon: pos.distanceKm < 362000,
      isMicromoon: pos.distanceKm > 404000,
      versors,
      highest: {
        date: highest.date,
        azimuth: highest.azimuth,
        altitude: highest.altitude,
        phaseEmoji: highest.phaseEmoji,
        versors: highestVersors,
      },
    });
  }

  return events;
}

/**
 * Compute Moon path points from (fullMoonDate - daysBefore) 00:00 to
 * (fullMoonDate + daysAfter) 23:50 in the specified UTC offset (minutes),
 * sampled every `stepMinutes` (default: 10 minutes, matching the notebook).
 *
 * Returns:
 *  - points: all above-horizon points with metadata
 *  - arcs: contiguous above-horizon segments for clean stroke rendering
 *  - hourlyPoints: points at minute === 0 for hourly annotations
 *  - dayMarkers: daily label anchor points
 *  - fullMoonPoint: exact full moon event data (azimuth, altitude, aboveHorizon)
 *  - highestPoint: highest moon culmination near the full moon
 *  - rangeStart, rangeEnd: Date bounds of the 7-day window
 */
export function computeMoonPathWindow(
  fullMoonEvent,
  latDeg,
  lonDeg,
  {
    daysBefore = 3,
    daysAfter = 3,
    stepMinutes = 10,
    tzOffsetMinutes = 0,
    getOffsetMinutes = null,
  } = {}
) {
  const offsetAt = (d) =>
    typeof getOffsetMinutes === "function"
      ? getOffsetMinutes(d)
      : tzOffsetMinutes;

  const fmOffsetMs = offsetAt(fullMoonEvent.date) * 60 * 1000;
  // Determine calendar day of full moon in the chosen display timezone
  const shiftedFM = new Date(fullMoonEvent.date.getTime() + fmOffsetMs);
  const fmYear = shiftedFM.getUTCFullYear();
  const fmMonth = shiftedFM.getUTCMonth();
  const fmDay = shiftedFM.getUTCDate();

  // Midnight of (fmDay - daysBefore) in display timezone, converted back to UTC ms
  const rangeStartUTC =
    Date.UTC(fmYear, fmMonth, fmDay - daysBefore, 0, 0, 0) - fmOffsetMs;
  const rangeEndUTC =
    Date.UTC(fmYear, fmMonth, fmDay + daysAfter, 23, 50, 0) - fmOffsetMs;

  const points = [];
  const arcs = [];
  const hourlyPoints = [];
  const dayMarkers = [];
  let currentArc = null;
  const seenDaysForMarker = new Set();

  const stepMs = stepMinutes * 60 * 1000;
  for (let ms = rangeStartUTC; ms <= rangeEndUTC; ms += stepMs) {
    const utcDate = new Date(ms);
    const ptOffsetMs = offsetAt(utcDate) * 60 * 1000;
    const displayDate = new Date(ms + ptOffsetMs);
    const pos = getMoonPosition(utcDate, latDeg, lonDeg);

    if (pos.altitude > 0) {
      const year = displayDate.getUTCFullYear();
      const month = displayDate.getUTCMonth() + 1;
      const day = displayDate.getUTCDate();
      const hour = displayDate.getUTCHours();
      const minute = displayDate.getUTCMinutes();
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(
        day
      ).padStart(2, "0")}`;
      const dayOffset = Math.round(
        (Date.UTC(year, month - 1, day) - Date.UTC(fmYear, fmMonth, fmDay)) /
          86400000
      );

      const sunAltitude = getSunAltitude(utcDate, latDeg, lonDeg);
      const pt = {
        utcDate,
        dateStr,
        year,
        month,
        day,
        hour,
        minute,
        dayOffset,
        azimuth: pos.azimuth,
        altitude: pos.altitude,
        sunAltitude,
        isDay: sunAltitude > 0,
        illumination: pos.illumination,
        distanceKm: pos.distanceKm,
        phaseEmoji: pos.phaseEmoji,
        isFullMoonDay: dayOffset === 0,
      };

      points.push(pt);

      if (!currentArc) {
        currentArc = [];
        arcs.push(currentArc);
      }
      currentArc.push(pt);

      if (minute === 0) {
        hourlyPoints.push(pt);
        // Place daily date label at midnight (00:00) if visible, matching the notebook
        if (hour === 0 && !seenDaysForMarker.has(dateStr)) {
          seenDaysForMarker.add(dateStr);
          dayMarkers.push(pt);
        }
      }
    } else {
      currentArc = null;
    }
  }

  // Fallback daily markers if a day's 00:00 was below the horizon: pick its highest visible point
  const byDay = new Map();
  for (const pt of points) {
    if (!seenDaysForMarker.has(pt.dateStr)) {
      const prev = byDay.get(pt.dateStr);
      if (!prev || pt.altitude > prev.altitude) {
        byDay.set(pt.dateStr, pt);
      }
    }
  }
  for (const pt of byDay.values()) {
    dayMarkers.push(pt);
  }

  const fmPos = getMoonPosition(fullMoonEvent.date, latDeg, lonDeg);
  const fmSunAlt = getSunAltitude(fullMoonEvent.date, latDeg, lonDeg);
  const fullMoonPoint = {
    utcDate: fullMoonEvent.date,
    azimuth: fmPos.azimuth,
    altitude: fmPos.altitude,
    aboveHorizon: fmPos.altitude > 0,
    sunAltitude: fmSunAlt,
    isDay: fmSunAlt > 0,
    illumination: fmPos.illumination,
    distanceKm: fmPos.distanceKm,
    versors: sphericalToVersors(fmPos.azimuth, fmPos.altitude),
  };

  return {
    points,
    arcs,
    hourlyPoints,
    dayMarkers,
    fullMoonPoint,
    highestPoint: fullMoonEvent.highest,
    rangeStart: new Date(rangeStartUTC),
    rangeEnd: new Date(rangeEndUTC),
  };
}
