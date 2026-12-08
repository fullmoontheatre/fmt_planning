/**
 * Full Moon Theatre Planning — Main Web Application Controller
 */

import {
  computeMoonPathWindow,
  formatDMS,
  getMoonPosition,
  getSunAltitude,
  getUpcomingFullMoons,
} from "./astronomy.js";
import {
  PRESET_LOCATIONS,
  geocodeAddress,
} from "./geocoder.js";
import { exportComprehensivePdfReport } from "./pdfReport.js";
import { MoonPolarChart, getDayOffsetColor } from "./polarChart.js";
import {
  exportGoogleSlidesReport,
  exportPowerPointReport,
} from "./slidesReport.js";
import {
  findDstTransitionInRange,
  getOffsetMinutesAtDate,
  getTimeZoneInfo,
  resolveTimeZone,
} from "./timezone.js";
import { WorldMiniMap } from "./worldMap.js";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

// Application State
const state = {
  location: { ...PRESET_LOCATIONS[0] }, // Default: Gourgoubès
  startDate: new Date(),
  tzMode: "location", // "location" (auto DST) | "utc" | "local"
  theme: "dark", // "dark" | "light"
  fullMoons: [],
  selectedEventId: null,
  colorMode: "altitude", // "altitude" | "day"
  showHourLabels: true,
  showDayLabels: true,
  showArcLines: true,
  fisheyeImage: null,
  fisheyeOpacity: 0.45,
};

// DOM Elements
const els = {
  tzSelect: document.getElementById("tzSelect"),
  startDateGroup: document.getElementById("startDateGroup"),
  startDateInput: document.getElementById("startDateInput"),
  startDatePickerBtn: document.getElementById("startDatePickerBtn"),
  calendarPopover: document.getElementById("calendarPopover"),
  searchForm: document.getElementById("searchForm"),
  addressInput: document.getElementById("addressInput"),
  searchBtn: document.getElementById("searchBtn"),
  geoBtn: document.getElementById("geoBtn"),
  candidates: document.getElementById("searchCandidates"),
  presetChips: document.getElementById("presetChips"),
  statusMessage: document.getElementById("statusMessage"),
  locName: document.getElementById("locName"),
  locAddress: document.getElementById("locAddress"),
  dstStatusBadge: document.getElementById("dstStatusBadge"),
  latInput: document.getElementById("latInput"),
  lonInput: document.getElementById("lonInput"),
  locDms: document.getElementById("locDms"),
  tableSubtitle: document.getElementById("tableSubtitle"),
  fullMoonTbody: document.getElementById("fullMoonTbody"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  exportPdfBtn: document.getElementById("exportPdfBtn"),
  exportPptxBtn: document.getElementById("exportPptxBtn"),
  exportGSlidesBtn: document.getElementById("exportGSlidesBtn"),
  gSlidesModal: document.getElementById("gSlidesModal"),
  gSlidesModalDesc: document.getElementById("gSlidesModalDesc"),
  closeGSlidesModalBtn: document.getElementById("closeGSlidesModalBtn"),
  doneGSlidesModalBtn: document.getElementById("doneGSlidesModalBtn"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  exportPngBtn: document.getElementById("exportPngBtn"),
  chartTitle: document.getElementById("chartTitle"),
  chartSubtitle: document.getElementById("chartSubtitle"),
  chartCanvas: document.getElementById("moonPolarCanvas"),
  worldMapCanvas: document.getElementById("worldMiniMap"),
  chartTooltip: document.getElementById("chartTooltip"),
  chartLegend: document.getElementById("chartLegend"),
  eventDetails: document.getElementById("eventDetails"),
  toggleHourLabels: document.getElementById("toggleHourLabels"),
  toggleDayLabels: document.getElementById("toggleDayLabels"),
  toggleArcLines: document.getElementById("toggleArcLines"),
  fisheyeFileInput: document.getElementById("fisheyeFileInput"),
  loadSampleFisheyeBtn: document.getElementById("loadSampleFisheyeBtn"),
  clearFisheyeBtn: document.getElementById("clearFisheyeBtn"),
  fisheyeOpacity: document.getElementById("fisheyeOpacity"),
};

const polarChart = new MoonPolarChart(els.chartCanvas, els.chartTooltip);
const worldMap = new WorldMiniMap(els.worldMapCanvas, {
  onPickLocation: (lat, lon) => {
    setLocation({
      label: `${lat.toFixed(3)}°, ${lon.toFixed(3)}°`,
      address: `Selected on World Map (${lat.toFixed(4)}°, ${lon.toFixed(4)}°)`,
      lat,
      lon,
    });
  },
  onSelectPreset: (preset) => {
    setLocation(preset, { zoomView: preset.continent || "world" });
  },
});

// ---- Timezone & Auto-DST Helpers ----

function getActiveIanaTimeZone() {
  if (state.tzMode === "utc") return "UTC";
  if (state.tzMode === "local") {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  }
  return resolveTimeZone(state.location);
}

function getTzForDate(utcDate) {
  const iana = getActiveIanaTimeZone();
  const info = getTimeZoneInfo(iana, utcDate);
  return {
    ...info,
    label: info.abbr || info.offsetLabel,
  };
}

function renderDstBadge(referenceDate) {
  const tzInfo = getTzForDate(referenceDate);
  if (state.tzMode === "utc") {
    els.dstStatusBadge.className = "dst-badge dst-none";
    els.dstStatusBadge.textContent = "UTC · No DST";
    els.dstStatusBadge.title = "Coordinated Universal Time does not observe Daylight Saving Time";
    return;
  }

  if (tzInfo.isDST) {
    els.dstStatusBadge.className = "dst-badge dst-active";
    els.dstStatusBadge.textContent = `☀ DST Active · ${tzInfo.abbr} (${tzInfo.offsetLabel})`;
    els.dstStatusBadge.title = `Daylight Saving Time is active in ${tzInfo.timeZone} on the selected date`;
  } else if (tzInfo.observesDST) {
    els.dstStatusBadge.className = "dst-badge dst-standard";
    els.dstStatusBadge.textContent = `☾ Standard Time (DST Inactive) · ${tzInfo.abbr} (${tzInfo.offsetLabel})`;
    els.dstStatusBadge.title = `${tzInfo.timeZone} observes DST, but Standard Time is active on the selected date`;
  } else {
    els.dstStatusBadge.className = "dst-badge dst-none";
    els.dstStatusBadge.textContent = `No DST · ${tzInfo.abbr} (${tzInfo.offsetLabel})`;
    els.dstStatusBadge.title = `${tzInfo.timeZone} does not observe Daylight Saving Time`;
  }
}

function formatInTimezone(utcDate, offsetMinutes) {
  const d = new Date(utcDate.getTime() + offsetMinutes * 60 * 1000);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const dow = WEEKDAYS[d.getUTCDay()];
  const hour = String(d.getUTCHours()).padStart(2, "0");
  const minute = String(d.getUTCMinutes()).padStart(2, "0");
  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hour}:${minute}`,
    dow,
    year,
    month,
    day,
  };
}

// ---- UI Status ----

function showStatus(msg, type = "info") {
  els.statusMessage.textContent = msg;
  els.statusMessage.className = `status-banner ${type}`;
  els.statusMessage.hidden = false;
}

function hideStatus() {
  els.statusMessage.hidden = true;
}

// ---- Renderers ----

function renderPresets() {
  els.presetChips.innerHTML = "";
  for (const preset of PRESET_LOCATIONS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "chip" +
      (Math.abs(preset.lat - state.location.lat) < 0.001 &&
      Math.abs(preset.lon - state.location.lon) < 0.001
        ? " active"
        : "");
    btn.textContent = preset.label;
    btn.addEventListener("click", () => {
      setLocation(preset, { zoomView: preset.continent || "world" });
    });
    els.presetChips.appendChild(btn);
  }
}

function renderLocationSummary() {
  const { label, address, lat, lon } = state.location;
  els.locName.textContent = label;
  els.locAddress.textContent = address !== label ? address : "";
  if (document.activeElement !== els.latInput) {
    els.latInput.value = Number(lat.toFixed(5));
  }
  if (document.activeElement !== els.lonInput) {
    els.lonInput.value = Number(lon.toFixed(5));
  }
  els.locDms.textContent = `${formatDMS(lat, "N", "S")} · ${formatDMS(
    lon,
    "E",
    "W"
  )}`;
}

function renderFullMoonTable() {
  const iana = getActiveIanaTimeZone();
  const startTz = getTzForDate(state.startDate);
  els.fullMoonTbody.innerHTML = "";

  const startStr = formatInTimezone(state.startDate, startTz.offsetMinutes).dateStr;
  const endDate = new Date(state.startDate.getTime());
  endDate.setUTCFullYear(endDate.getUTCFullYear() + 2);
  const endTz = getTzForDate(endDate);
  const endStr = formatInTimezone(endDate, endTz.offsetMinutes).dateStr;
  els.tableSubtitle.textContent = `${state.fullMoons.length} Full Moon events from ${startStr} to ${endStr} (${iana}, Auto DST). Click a row to plot ±3 days.`;

  for (const ev of state.fullMoons) {
    const fmTz = getTzForDate(ev.date);
    const hiTz = getTzForDate(ev.highest.date);
    const fmFmt = formatInTimezone(ev.date, fmTz.offsetMinutes);
    const hiFmt = formatInTimezone(ev.highest.date, hiTz.offsetMinutes);

    const tr = document.createElement("tr");
    if (ev.id === state.selectedEventId) {
      tr.classList.add("selected");
    }

    const sizeTag = ev.isSupermoon
      ? `<span class="tag-pill tag-super" title="Perigee Full Moon (&lt; 362,000 km)">Super</span>`
      : ev.isMicromoon
      ? `<span class="tag-pill tag-micro" title="Apogee Full Moon (&gt; 404,000 km)">Micro</span>`
      : "";

    const dstTag = fmTz.isDST
      ? `<span class="tag-pill tag-dst" title="Daylight Saving Time active (${fmTz.abbr}, ${fmTz.offsetLabel})">DST</span>`
      : "";

    const horizonTitle = ev.aboveHorizon
      ? "Moon is above horizon at exact Full Moon instant"
      : "Moon is below horizon at exact Full Moon instant";

    tr.innerHTML = `
      <td>
        <div class="date-cell">
          <span class="date-main mono">${fmFmt.dateStr}${sizeTag}</span>
          <span class="date-dow">${fmFmt.dow} · <span class="moon-name">${ev.moonName}</span></span>
        </div>
      </td>
      <td class="mono">
        <span class="horizon-dot ${ev.aboveHorizon ? "up" : "down"}" title="${horizonTitle}"></span>
        ${fmFmt.timeStr} <span class="sub-val">${fmTz.label}</span>${dstTag}
      </td>
      <td class="mono">
        ${ev.azimuth.toFixed(1)}° <span class="sub-val">/ ${ev.altitude.toFixed(1)}°</span>
      </td>
      <td class="mono">
        ${hiFmt.timeStr} <span class="sub-val">${hiFmt.dateStr.slice(5)}</span>
      </td>
      <td class="mono">
        ${ev.highest.azimuth.toFixed(1)}° <span class="sub-val">/ ${ev.highest.altitude.toFixed(1)}°</span>
      </td>
      <td class="col-center phase-emoji" title="Phase at culmination">${ev.highest.phaseEmoji}</td>
    `;

    tr.addEventListener("click", () => {
      selectFullMoon(ev.id);
    });

    els.fullMoonTbody.appendChild(tr);
  }
}

function renderLegend(hasDstTransition = false) {
  const dstLegendItem = hasDstTransition
    ? `<span class="legend-item"><span class="dot-dst"></span> DST Clock Change</span>`
    : "";
  const markersHtml = `
    <div class="legend-markers">
      <span class="legend-item"><span class="dot-fm"></span> Exact Full Moon Event</span>
      <span class="legend-item"><span class="dot-high"></span> Highest Moon Culmination</span>
      ${dstLegendItem}
    </div>
  `;

  if (state.colorMode === "altitude") {
    els.chartLegend.innerHTML = `
      ${markersHtml}
      <div class="altitude-colorbars">
        <div class="hour-colorbar">
          <span class="colorbar-title">Night</span>
          <span class="mono">0°</span>
          <div class="night-gradient"></div>
          <span class="mono">90°</span>
        </div>
        <div class="hour-colorbar">
          <span class="colorbar-title">Day</span>
          <span class="mono">0°</span>
          <div class="day-gradient"></div>
          <span class="mono">90°</span>
        </div>
      </div>
    `;
  } else {
    const offsets = [-3, -2, -1, 0, 1, 2, 3];
    const swatches = offsets
      .map((d) => {
        const label =
          d === 0 ? "Full Moon (0d)" : d > 0 ? `+${d}d` : `${d}d`;
        return `<span class="day-swatch"><i style="background:${getDayOffsetColor(
          d
        )}"></i>${label}</span>`;
      })
      .join("");
    els.chartLegend.innerHTML = `
      ${markersHtml}
      <div class="day-swatches">${swatches}</div>
    `;
  }
}

function renderSelectedMoonPath() {
  const ev = state.fullMoons.find((e) => e.id === state.selectedEventId);
  if (!ev) return;

  const iana = getActiveIanaTimeZone();
  const tzInfo = getTzForDate(ev.date);
  const { offsetMinutes, label: tzLabel } = tzInfo;
  renderDstBadge(ev.date);

  const pathData = computeMoonPathWindow(
    ev,
    state.location.lat,
    state.location.lon,
    {
      daysBefore: 3,
      daysAfter: 3,
      stepMinutes: 10,
      tzOffsetMinutes: offsetMinutes,
      getOffsetMinutes:
        state.tzMode === "utc"
          ? null
          : (d) => getOffsetMinutesAtDate(iana, d),
    }
  );

  // Detect if a Daylight Saving Time transition falls inside the 7-day target period
  const rawDst =
    state.tzMode === "utc"
      ? null
      : findDstTransitionInRange(iana, pathData.rangeStart, pathData.rangeEnd);
  if (rawDst) {
    const pos = getMoonPosition(
      rawDst.utcDate,
      state.location.lat,
      state.location.lon
    );
    const sunAlt = getSunAltitude(
      rawDst.utcDate,
      state.location.lat,
      state.location.lon
    );
    pathData.dstTransition = {
      ...rawDst,
      azimuth: pos.azimuth,
      altitude: pos.altitude,
      aboveHorizon: pos.altitude > 0,
      illumination: pos.illumination,
      distanceKm: pos.distanceKm,
      sunAltitude: sunAlt,
      isDay: sunAlt > 0,
    };
  } else {
    pathData.dstTransition = null;
  }

  const fmFmt = formatInTimezone(ev.date, offsetMinutes);
  const startFmt = formatInTimezone(pathData.rangeStart, offsetMinutes);
  const endFmt = formatInTimezone(pathData.rangeEnd, offsetMinutes);
  const hiTz = getTzForDate(ev.highest.date);
  const hiFmt = formatInTimezone(ev.highest.date, hiTz.offsetMinutes);

  const dstSummary = tzInfo.isDST
    ? "DST Active"
    : tzInfo.observesDST
      ? "Standard Time"
      : "No DST";

  els.chartTitle.textContent = `Moon Path Diagram — ${fmFmt.dateStr} (${fmFmt.dow})`;
  els.chartSubtitle.textContent = `${state.location.label} · ${startFmt.dateStr} to ${endFmt.dateStr} (±3 days around Full Moon, ${tzLabel} · ${dstSummary})`;

  polarChart.setData(pathData, {
    theme: state.theme,
    colorMode: state.colorMode,
    showHourLabels: state.showHourLabels,
    showDayLabels: state.showDayLabels,
    showArcLines: state.showArcLines,
    fisheyeImage: state.fisheyeImage,
    fisheyeOpacity: state.fisheyeOpacity,
    tzLabel,
    tzOffsetMinutes: offsetMinutes,
    getOffsetMinutes:
      state.tzMode === "utc"
        ? null
        : (d) => getOffsetMinutesAtDate(iana, d),
    locationLabel: state.location.label,
  });

  renderLegend(Boolean(pathData.dstTransition));

  // Details & Rhino orthogonal versors (matching notebook)
  const v = ev.versors;
  const hv = ev.highest.versors;
  els.eventDetails.innerHTML = `
    <div class="detail-card highlight">
      <div class="detail-label">Exact Full Moon Event</div>
      <div class="detail-value">${fmFmt.dateStr} ${fmFmt.timeStr} ${tzLabel}</div>
      <div class="detail-sub">Az ${ev.azimuth.toFixed(2)}° · Alt ${ev.altitude.toFixed(2)}° (${ev.aboveHorizon ? "Above Horizon" : "Below Horizon"}) · ${dstSummary}</div>
    </div>
    <div class="detail-card">
      <div class="detail-label">Highest Moon (Culmination)</div>
      <div class="detail-value">${hiFmt.dateStr} ${hiFmt.timeStr} ${hiTz.label}</div>
      <div class="detail-sub">Az ${ev.highest.azimuth.toFixed(2)}° · Alt ${ev.highest.altitude.toFixed(2)}° ${ev.highest.phaseEmoji}</div>
    </div>
    <div class="detail-card">
      <div class="detail-label">Earth–Moon Distance</div>
      <div class="detail-value">${Math.round(ev.distanceKm).toLocaleString()} km</div>
      <div class="detail-sub">Illumination ${(ev.illumination * 100).toFixed(2)}%${ev.isSupermoon ? " · Supermoon" : ev.isMicromoon ? " · Micromoon" : ""}</div>
    </div>
    <div class="detail-card">
      <div class="detail-label">Rhino Versor (Highest Moon)</div>
      <div class="detail-value" title="Exact Full Moon versor: (${v.x.toFixed(4)}, ${v.y.toFixed(4)}, ${v.z.toFixed(4)})">(${hv.x.toFixed(3)}, ${hv.y.toFixed(3)}, ${hv.z.toFixed(3)})</div>
      <div class="detail-sub">Orthogonal (x, y, z) unit vector</div>
    </div>
  `;
}

// ---- Actions ----

function recalculateAll({ zoomView, animate = true } = {}) {
  state.fullMoons = getUpcomingFullMoons(
    state.location.lat,
    state.location.lon,
    state.startDate,
    2
  );
  if (
    !state.selectedEventId ||
    !state.fullMoons.some((e) => e.id === state.selectedEventId)
  ) {
    state.selectedEventId = state.fullMoons[0]?.id || null;
  }
  renderPresets();
  renderLocationSummary();
  worldMap.setState({
    location: state.location,
    presets: PRESET_LOCATIONS,
    zoomView,
    animate,
  });
  renderFullMoonTable();
  renderSelectedMoonPath();
}

function setLocation(loc, { zoomView, animate = true } = {}) {
  state.location = { ...loc };
  els.addressInput.value = loc.label;
  els.candidates.hidden = true;
  hideStatus();
  recalculateAll({ zoomView, animate });
}

function selectFullMoon(eventId) {
  state.selectedEventId = eventId;
  renderFullMoonTable();
  renderSelectedMoonPath();
}

function exportTableCSV() {
  const header = [
    "date",
    "day_of_week",
    "full_moon_name",
    "full_moon_time",
    "timezone",
    "dst_active",
    "full_moon_azimuth_deg",
    "full_moon_altitude_deg",
    "above_horizon",
    "highest_moon_date",
    "highest_moon_time",
    "highest_moon_azimuth_deg",
    "highest_moon_altitude_deg",
    "distance_km",
  ];
  const rows = state.fullMoons.map((ev) => {
    const fmTz = getTzForDate(ev.date);
    const hiTz = getTzForDate(ev.highest.date);
    const fm = formatInTimezone(ev.date, fmTz.offsetMinutes);
    const hi = formatInTimezone(ev.highest.date, hiTz.offsetMinutes);
    return [
      fm.dateStr,
      fm.dow,
      `"${ev.moonName}"`,
      fm.timeStr,
      `${fmTz.abbr} (${fmTz.offsetLabel})`,
      fmTz.isDST ? "yes" : "no",
      ev.azimuth.toFixed(3),
      ev.altitude.toFixed(3),
      ev.aboveHorizon ? "yes" : "no",
      hi.dateStr,
      hi.timeStr,
      ev.highest.azimuth.toFixed(3),
      ev.highest.altitude.toFixed(3),
      Math.round(ev.distanceKm),
    ].join(",");
  });

  const csv = [header.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `full-moons-2yr-${state.location.label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---- Event Wiring ----

els.searchForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const query = els.addressInput.value.trim();
  if (!query) return;

  els.searchBtn.disabled = true;
  els.searchBtn.textContent = "Searching…";
  hideStatus();
  els.candidates.hidden = true;

  try {
    const results = await geocodeAddress(query);
    if (results.length === 1) {
      setLocation(results[0]);
    } else {
      // Auto-select top match immediately, and show dropdown for easy refinement
      setLocation(results[0]);
      els.candidates.innerHTML = "";
      for (const cand of results) {
        const li = document.createElement("li");
        li.innerHTML = `
          <span class="cand-title">${cand.label}</span>
          <span class="cand-sub">${cand.address} (${cand.lat.toFixed(3)}°, ${cand.lon.toFixed(3)}°)</span>
        `;
        li.addEventListener("click", () => {
          setLocation(cand);
        });
        els.candidates.appendChild(li);
      }
      els.candidates.hidden = false;
    }
  } catch (err) {
    showStatus(err.message || "Unable to geocode address.", "error");
  } finally {
    els.searchBtn.disabled = false;
    els.searchBtn.textContent = "Search Location";
  }
});

// Close candidates dropdown when clicking outside
document.addEventListener("click", (e) => {
  if (!els.searchForm.contains(e.target)) {
    els.candidates.hidden = true;
  }
});

els.geoBtn.addEventListener("click", () => {
  if (!navigator.geolocation) {
    showStatus("Geolocation is not supported by your browser.", "error");
    return;
  }
  showStatus("Requesting browser location…", "info");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setLocation({
        label: "My Current Location",
        address: `Browser Geolocation (${pos.coords.latitude.toFixed(4)}°, ${pos.coords.longitude.toFixed(4)}°)`,
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
      });
    },
    (err) => {
      showStatus(`Geolocation failed: ${err.message}`, "error");
    }
  );
});

els.tzSelect.addEventListener("change", () => {
  state.tzMode = els.tzSelect.value;
  renderFullMoonTable();
  renderSelectedMoonPath();
});

function applyManualCoordinates() {
  const lat = parseFloat(els.latInput.value);
  const lon = parseFloat(els.lonInput.value);
  if (
    Number.isNaN(lat) ||
    Number.isNaN(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    showStatus(
      "Latitude must be between -90 and 90, and Longitude between -180 and 180.",
      "error"
    );
    return;
  }
  setLocation({
    label: `${lat.toFixed(4)}°, ${lon.toFixed(4)}°`,
    address: `Custom Coordinates (${lat.toFixed(5)}°, ${lon.toFixed(5)}°)`,
    lat,
    lon,
  });
}

[els.latInput, els.lonInput].forEach((input) => {
  input.addEventListener("change", applyManualCoordinates);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyManualCoordinates();
      input.blur();
    }
  });
});

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

let calViewYear = state.startDate.getUTCFullYear();
let calViewMonth = state.startDate.getUTCMonth();

function parseFlexibleDate(text) {
  const cleaned = text.trim();
  if (!cleaned) return null;

  // YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD
  let m = cleaned.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    const [, y, mo, d] = m.map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, d, 0, 0, 0));
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === mo - 1 &&
      dt.getUTCDate() === d
    ) {
      return dt;
    }
    return null;
  }

  // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY
  m = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) {
    const [, d, mo, y] = m.map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, d, 0, 0, 0));
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === mo - 1 &&
      dt.getUTCDate() === d
    ) {
      return dt;
    }
    return null;
  }

  // Fallback for natural date strings like "15 Jun 2027" or "Jun 15, 2027"
  const parsedMs = Date.parse(cleaned);
  if (!Number.isNaN(parsedMs)) {
    const tmp = new Date(parsedMs);
    return new Date(
      Date.UTC(tmp.getFullYear(), tmp.getMonth(), tmp.getDate(), 0, 0, 0)
    );
  }
  return null;
}

function setStartDate(dateObj) {
  state.startDate = dateObj;
  // Reset selected event so the Moon Path Diagram immediately jumps to the new start window
  state.selectedEventId = null;
  calViewYear = dateObj.getUTCFullYear();
  calViewMonth = dateObj.getUTCMonth();
  const iso = dateObj.toISOString().slice(0, 10);
  els.startDateInput.value = iso;
  hideStatus();
  recalculateAll();
}

function applyTypedStartDate() {
  const parsed = parseFlexibleDate(els.startDateInput.value);
  if (!parsed) {
    showStatus(
      "Invalid start date. Use YYYY-MM-DD (e.g. 2026-06-15) or DD/MM/YYYY.",
      "error"
    );
    els.startDateInput.value = state.startDate.toISOString().slice(0, 10);
    return;
  }
  closeCalendar();
  setStartDate(parsed);
}

function positionCalendarInViewport() {
  const pop = els.calendarPopover;
  const anchorRect = els.startDateGroup.getBoundingClientRect();
  const popW = pop.offsetWidth || 264;
  const popH = pop.offsetHeight || 290;
  const margin = 8;

  // Prefer right-aligned below the start date control, then clamp strictly inside viewport
  let left = anchorRect.right - popW;
  if (left < margin) left = margin;
  if (left + popW > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - popW - margin);
  }

  let top = anchorRect.bottom + 6;
  if (top + popH > window.innerHeight - margin) {
    top = Math.max(margin, anchorRect.top - popH - 6);
  }

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function renderCalendar() {
  const pop = els.calendarPopover;
  const selectedIso = state.startDate.toISOString().slice(0, 10);
  const now = new Date();
  const todayIso = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  )
    .toISOString()
    .slice(0, 10);

  const firstOfMonth = new Date(Date.UTC(calViewYear, calViewMonth, 1));
  // Monday-first grid (0=Mon .. 6=Sun)
  const startDow = (firstOfMonth.getUTCDay() + 6) % 7;
  const gridStart = new Date(Date.UTC(calViewYear, calViewMonth, 1 - startDow));

  let cellsHtml = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getTime() + i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const isOther = d.getUTCMonth() !== calViewMonth;
    const isSelected = iso === selectedIso;
    const isToday = iso === todayIso;
    const classes = [
      "cal-day",
      isOther ? "other-month" : "",
      isToday ? "today" : "",
      isSelected ? "selected" : "",
    ]
      .filter(Boolean)
      .join(" ");
    cellsHtml += `<button type="button" class="${classes}" data-iso="${iso}">${d.getUTCDate()}</button>`;
  }

  pop.innerHTML = `
    <div class="cal-header">
      <button type="button" class="cal-nav-btn" data-cal-nav="-1" title="Previous month">‹</button>
      <span class="cal-title">${MONTH_NAMES[calViewMonth]} ${calViewYear}</span>
      <button type="button" class="cal-nav-btn" data-cal-nav="1" title="Next month">›</button>
    </div>
    <div class="cal-weekdays">
      <span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span>
    </div>
    <div class="cal-grid">${cellsHtml}</div>
    <div class="cal-footer">
      <button type="button" class="cal-today-btn" data-cal-today="1">Today</button>
      <span class="mono" style="font-size:0.72rem;color:var(--text-muted)">${selectedIso}</span>
    </div>
  `;

  pop.querySelectorAll("[data-cal-nav]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const delta = Number(btn.dataset.calNav);
      const next = new Date(Date.UTC(calViewYear, calViewMonth + delta, 1));
      calViewYear = next.getUTCFullYear();
      calViewMonth = next.getUTCMonth();
      renderCalendar();
      positionCalendarInViewport();
    });
  });

  pop.querySelectorAll(".cal-day").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const parsed = parseFlexibleDate(btn.dataset.iso);
      if (parsed) {
        closeCalendar();
        setStartDate(parsed);
      }
    });
  });

  pop.querySelector("[data-cal-today]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const t = new Date();
    closeCalendar();
    setStartDate(
      new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()))
    );
  });
}

function openCalendar() {
  calViewYear = state.startDate.getUTCFullYear();
  calViewMonth = state.startDate.getUTCMonth();
  renderCalendar();
  els.calendarPopover.hidden = false;
  els.startDatePickerBtn.setAttribute("aria-expanded", "true");
  positionCalendarInViewport();
}

function closeCalendar() {
  els.calendarPopover.hidden = true;
  els.startDatePickerBtn.setAttribute("aria-expanded", "false");
}

els.startDateInput.addEventListener("change", applyTypedStartDate);
els.startDateInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    applyTypedStartDate();
  }
});

els.startDatePickerBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (els.calendarPopover.hidden) openCalendar();
  else closeCalendar();
});

document.addEventListener("click", (e) => {
  if (
    !els.calendarPopover.hidden &&
    !els.startDateGroup.contains(e.target)
  ) {
    closeCalendar();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.calendarPopover.hidden) {
    closeCalendar();
  }
});

document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document
      .querySelectorAll(".seg-btn")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.colorMode = btn.dataset.colorMode;
    polarChart.updateOptions({ colorMode: state.colorMode });
    renderLegend(Boolean(polarChart.data?.dstTransition));
  });
});

els.toggleHourLabels.addEventListener("change", () => {
  state.showHourLabels = els.toggleHourLabels.checked;
  polarChart.updateOptions({ showHourLabels: state.showHourLabels });
});

els.toggleDayLabels.addEventListener("change", () => {
  state.showDayLabels = els.toggleDayLabels.checked;
  polarChart.updateOptions({ showDayLabels: state.showDayLabels });
});

els.toggleArcLines.addEventListener("change", () => {
  state.showArcLines = els.toggleArcLines.checked;
  polarChart.updateOptions({ showArcLines: state.showArcLines });
});

els.exportCsvBtn.addEventListener("click", exportTableCSV);

els.exportPdfBtn.addEventListener("click", async () => {
  if (!state.fullMoons.length) return;
  const origLabel = els.exportPdfBtn.textContent;
  els.exportPdfBtn.disabled = true;
  try {
    await exportComprehensivePdfReport({
      location: state.location,
      startDate: state.startDate,
      fullMoons: state.fullMoons,
      tzMode: state.tzMode,
      ianaTimeZone: getActiveIanaTimeZone(),
      theme: state.theme,
      chartOptions: {
        theme: state.theme,
        colorMode: state.colorMode,
        showHourLabels: state.showHourLabels,
        showDayLabels: state.showDayLabels,
        showArcLines: state.showArcLines,
        fisheyeImage: state.fisheyeImage,
        fisheyeOpacity: state.fisheyeOpacity,
      },
      onProgress: (done, total) => {
        els.exportPdfBtn.textContent = `Rendering (${done}/${total})…`;
      },
    });
  } catch (err) {
    showStatus(`Failed to generate PDF report: ${err.message}`, "error");
  } finally {
    els.exportPdfBtn.disabled = false;
    els.exportPdfBtn.textContent = origLabel;
  }
});

function buildCommonReportOptions(onProgress) {
  return {
    location: state.location,
    startDate: state.startDate,
    fullMoons: state.fullMoons,
    tzMode: state.tzMode,
    ianaTimeZone: getActiveIanaTimeZone(),
    theme: state.theme,
    chartOptions: {
      theme: state.theme,
      colorMode: state.colorMode,
      showHourLabels: state.showHourLabels,
      showDayLabels: state.showDayLabels,
      showArcLines: state.showArcLines,
      fisheyeImage: state.fisheyeImage,
      fisheyeOpacity: state.fisheyeOpacity,
    },
    onProgress,
  };
}

els.exportPptxBtn.addEventListener("click", async () => {
  if (!state.fullMoons.length) return;
  const origLabel = els.exportPptxBtn.textContent;
  els.exportPptxBtn.disabled = true;
  try {
    const { filename, slideCount } = await exportPowerPointReport(
      buildCommonReportOptions((done, total) => {
        els.exportPptxBtn.textContent = `Slides (${done}/${total})…`;
      })
    );
    showStatus(
      `Downloaded PowerPoint report "${filename}" (${slideCount} slides).`,
      "info"
    );
  } catch (err) {
    showStatus(`Failed to generate PowerPoint report: ${err.message}`, "error");
  } finally {
    els.exportPptxBtn.disabled = false;
    els.exportPptxBtn.textContent = origLabel;
  }
});

function closeGSlidesModal() {
  els.gSlidesModal.hidden = true;
}

els.closeGSlidesModalBtn.addEventListener("click", closeGSlidesModal);
els.doneGSlidesModalBtn.addEventListener("click", closeGSlidesModal);
els.gSlidesModal.addEventListener("click", (e) => {
  if (e.target === els.gSlidesModal) closeGSlidesModal();
});

els.exportGSlidesBtn.addEventListener("click", async () => {
  if (!state.fullMoons.length) return;
  const origLabel = els.exportGSlidesBtn.textContent;
  els.exportGSlidesBtn.disabled = true;
  try {
    const { filename, slideCount } = await exportGoogleSlidesReport(
      buildCommonReportOptions((done, total) => {
        els.exportGSlidesBtn.textContent = `Slides (${done}/${total})…`;
      })
    );
    els.gSlidesModalDesc.innerHTML = `Downloaded <strong>${filename}</strong> (${slideCount} slides) in Google Slides–compatible 16:9 format.`;
    els.gSlidesModal.hidden = false;
  } catch (err) {
    showStatus(`Failed to generate Google Slides deck: ${err.message}`, "error");
  } finally {
    els.exportGSlidesBtn.disabled = false;
    els.exportGSlidesBtn.textContent = origLabel;
  }
});

els.exportPngBtn.addEventListener("click", () => {
  const ev = state.fullMoons.find((e) => e.id === state.selectedEventId);
  const dateTag = ev ? ev.date.toISOString().slice(0, 10) : "diagram";
  polarChart.exportPNG(`moon-path-${dateTag}.png`);
});

// Fisheye image overlay handlers
function applyFisheyeImage(img) {
  state.fisheyeImage = img;
  els.clearFisheyeBtn.hidden = false;
  polarChart.updateOptions({
    fisheyeImage: state.fisheyeImage,
    fisheyeOpacity: state.fisheyeOpacity,
  });
}

els.fisheyeFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => applyFisheyeImage(img);
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

els.loadSampleFisheyeBtn.addEventListener("click", () => {
  const candidates = [
    "./assets/fmt-up_corrected.jpg",
    "./img/fmt-up_corrected.jpg",
  ];
  els.loadSampleFisheyeBtn.disabled = true;
  els.loadSampleFisheyeBtn.textContent = "Loading…";

  const tryLoad = (idx) => {
    if (idx >= candidates.length) {
      els.loadSampleFisheyeBtn.disabled = false;
      els.loadSampleFisheyeBtn.textContent = "Load Repo Sample (fmt-up_corrected.jpg)";
      showStatus(
        "Could not load sample fisheye image. Try uploading a local fisheye image instead.",
        "error"
      );
      return;
    }
    const img = new Image();
    img.onload = () => {
      els.loadSampleFisheyeBtn.disabled = false;
      els.loadSampleFisheyeBtn.textContent = "Load Repo Sample (fmt-up_corrected.jpg)";
      applyFisheyeImage(img);
      hideStatus();
    };
    img.onerror = () => tryLoad(idx + 1);
    img.src = candidates[idx];
  };

  tryLoad(0);
});

els.clearFisheyeBtn.addEventListener("click", () => {
  state.fisheyeImage = null;
  els.clearFisheyeBtn.hidden = true;
  els.fisheyeFileInput.value = "";
  polarChart.updateOptions({ fisheyeImage: null });
});

els.fisheyeOpacity.addEventListener("input", () => {
  state.fisheyeOpacity = parseFloat(els.fisheyeOpacity.value);
  polarChart.updateOptions({ fisheyeOpacity: state.fisheyeOpacity });
});

// Responsive canvas redraw on resize
let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    polarChart.render();
    worldMap.render();
    if (!els.calendarPopover.hidden) {
      positionCalendarInViewport();
    }
  }, 100);
});

function applyTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", state.theme);
  els.themeToggleBtn.textContent =
    state.theme === "light" ? "☾ Dark" : "☀ Light";
  try {
    localStorage.setItem("fmt_theme", state.theme);
  } catch {
    // Ignore storage errors
  }
  polarChart.updateOptions({ theme: state.theme });
}

els.themeToggleBtn.addEventListener("click", () => {
  applyTheme(state.theme === "dark" ? "light" : "dark");
});

// ---- Initialize ----
(function init() {
  let savedTheme = "dark";
  try {
    const stored = localStorage.getItem("fmt_theme");
    if (stored === "light" || stored === "dark") savedTheme = stored;
  } catch {
    // Ignore storage errors
  }
  applyTheme(savedTheme);

  const today = new Date();
  state.startDate = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  );
  els.startDateInput.value = state.startDate.toISOString().slice(0, 10);
  els.addressInput.value = state.location.label;
  recalculateAll({
    zoomView: state.location.continent || "world",
    animate: false,
  });
})();
