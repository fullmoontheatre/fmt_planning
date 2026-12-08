/**
 * Comprehensive Multi-Page PDF Report Generator (Zero External Dependencies)
 *
 * Generates a print-ready A4 PDF report containing:
 *  - Page 1: Site summary, coordinates, timezone/DST info, and the full 2-year Full Moon table
 *  - Pages 2..N: One dedicated page per Full Moon event with its high-resolution
 *    7-day Polar Moon Path Diagram (-3d to +3d), legend, DST transition note (if any),
 *    event telemetry, and Rhino orthogonal versors.
 *
 * Renders via a hidden iframe + window.print() so it works 100% offline and avoids popup blockers.
 */

import {
  computeMoonPathWindow,
  formatDMS,
  getMoonPosition,
  getSunAltitude,
} from "./astronomy.js";
import { MoonPolarChart, getDayOffsetColor } from "./polarChart.js";
import {
  findDstTransitionInRange,
  getOffsetMinutesAtDate,
  getTimeZoneInfo,
} from "./timezone.js";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInOffset(utcDate, offsetMinutes) {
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
  };
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function buildLegendHtml(colorMode, hasDstTransition) {
  const dstItem = hasDstTransition
    ? `<span class="leg-item"><span class="dot-dst"></span> DST Clock Change</span>`
    : "";

  const scaleHtml =
    colorMode === "altitude"
      ? `
      <div class="leg-scales">
        <span class="leg-bar-wrap">
          <strong>Night</strong> 0° <span class="bar-night"></span> 90°
        </span>
        <span class="leg-bar-wrap">
          <strong>Day</strong> 0° <span class="bar-day"></span> 90°
        </span>
      </div>`
      : `
      <div class="leg-scales">
        ${[-3, -2, -1, 0, 1, 2, 3]
          .map((d) => {
            const lbl = d === 0 ? "Full Moon (0d)" : d > 0 ? `+${d}d` : `${d}d`;
            return `<span class="leg-item"><span class="dot-day" style="background:${getDayOffsetColor(
              d
            )}"></span>${lbl}</span>`;
          })
          .join("")}
      </div>`;

  return `
    <div class="diagram-legend">
      <div class="leg-markers">
        <span class="leg-item"><span class="dot-fm"></span> Exact Full Moon Event</span>
        <span class="leg-item"><span class="dot-high"></span> Highest Moon Culmination</span>
        ${dstItem}
      </div>
      ${scaleHtml}
    </div>
  `;
}

/**
 * Generate and launch the browser Print / Save-as-PDF dialog for the full report.
 */
export async function exportComprehensivePdfReport({
  location,
  startDate,
  fullMoons,
  tzMode,
  ianaTimeZone,
  theme = "dark",
  chartOptions,
  onProgress,
}) {
  if (!fullMoons || fullMoons.length === 0) return;
  const isDark = theme !== "light";

  // Offscreen high-DPI canvas for rendering each Full Moon's polar diagram
  const offCanvas = document.createElement("canvas");
  const offChart = new MoonPolarChart(offCanvas, null);

  const tzForDate = (utcDate) => {
    const info = getTimeZoneInfo(ianaTimeZone, utcDate);
    return { ...info, label: info.abbr || info.offsetLabel };
  };

  const tableRowsHtml = [];
  const diagramPagesHtml = [];

  for (let i = 0; i < fullMoons.length; i++) {
    const ev = fullMoons[i];
    if (onProgress) onProgress(i + 1, fullMoons.length);
    await nextFrame();

    const fmTz = tzForDate(ev.date);
    const hiTz = tzForDate(ev.highest.date);
    const fmFmt = formatInOffset(ev.date, fmTz.offsetMinutes);
    const hiFmt = formatInOffset(ev.highest.date, hiTz.offsetMinutes);

    const sizeBadge = ev.isSupermoon
      ? ` <span class="pill pill-super">Super</span>`
      : ev.isMicromoon
        ? ` <span class="pill pill-micro">Micro</span>`
        : "";
    const dstBadge = fmTz.isDST
      ? ` <span class="pill pill-dst">DST</span>`
      : "";

    tableRowsHtml.push(`
      <tr>
        <td class="num">${i + 1}</td>
        <td class="mono"><strong>${fmFmt.dateStr}</strong>${sizeBadge}</td>
        <td>${fmFmt.dow} · <span class="moon-name">${escapeHtml(ev.moonName)}</span></td>
        <td class="mono">${fmFmt.timeStr} ${escapeHtml(fmTz.label)}${dstBadge}</td>
        <td class="mono">${ev.azimuth.toFixed(1)}° / ${ev.altitude.toFixed(1)}°</td>
        <td class="mono">${hiFmt.timeStr} (${hiFmt.dateStr.slice(5)})</td>
        <td class="mono">${ev.highest.azimuth.toFixed(1)}° / ${ev.highest.altitude.toFixed(1)}°</td>
        <td class="mono">${Math.round(ev.distanceKm).toLocaleString()} km</td>
        <td class="center">${ev.highest.phaseEmoji}</td>
      </tr>
    `);

    // Compute 7-day Moon Path window (-3d to +3d)
    const pathData = computeMoonPathWindow(ev, location.lat, location.lon, {
      daysBefore: 3,
      daysAfter: 3,
      stepMinutes: 10,
      tzOffsetMinutes: fmTz.offsetMinutes,
      getOffsetMinutes:
        tzMode === "utc"
          ? null
          : (d) => getOffsetMinutesAtDate(ianaTimeZone, d),
    });

    const rawDst =
      tzMode === "utc"
        ? null
        : findDstTransitionInRange(
            ianaTimeZone,
            pathData.rangeStart,
            pathData.rangeEnd
          );
    if (rawDst) {
      const pos = getMoonPosition(rawDst.utcDate, location.lat, location.lon);
      const sunAlt = getSunAltitude(rawDst.utcDate, location.lat, location.lon);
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

    offChart.setData(pathData, {
      ...chartOptions,
      theme,
      fixedWidth: 720,
      fixedDpr: 2,
      tzLabel: fmTz.label,
      tzOffsetMinutes: fmTz.offsetMinutes,
      getOffsetMinutes:
        tzMode === "utc"
          ? null
          : (d) => getOffsetMinutesAtDate(ianaTimeZone, d),
      locationLabel: location.label,
    });

    const imgDataUrl = offCanvas.toDataURL("image/png");
    const startFmt = formatInOffset(pathData.rangeStart, fmTz.offsetMinutes);
    const endFmt = formatInOffset(pathData.rangeEnd, fmTz.offsetMinutes);
    const dstSummary = fmTz.isDST
      ? `DST Active (${fmTz.abbr}, ${fmTz.offsetLabel})`
      : fmTz.observesDST
        ? `Standard Time (${fmTz.abbr}, ${fmTz.offsetLabel})`
        : `${fmTz.abbr} (${fmTz.offsetLabel})`;

    const dstWindowNote = pathData.dstTransition
      ? `<div class="dst-note">⏱ Daylight Saving Time ${
          pathData.dstTransition.direction === "spring_forward"
            ? "starts (+1h)"
            : "ends (-1h)"
        } during this 7-day window (${escapeHtml(
          pathData.dstTransition.oldAbbr
        )} → ${escapeHtml(pathData.dstTransition.newAbbr)}).</div>`
      : "";

    const v = ev.versors;
    const hv = ev.highest.versors;

    diagramPagesHtml.push(`
      <section class="diagram-page">
        <div class="page-head">
          <div>
            <div class="kicker">Full Moon #${i + 1} of ${fullMoons.length} · ${escapeHtml(location.label)}</div>
            <h2>${fmFmt.dateStr} (${fmFmt.dow}) — ${escapeHtml(ev.moonName)}</h2>
            <div class="sub">7-Day Moon Path Window: ${startFmt.dateStr} to ${endFmt.dateStr} (±3 days) · ${escapeHtml(dstSummary)}</div>
          </div>
          <div class="page-phase">${ev.highest.phaseEmoji}</div>
        </div>

        ${dstWindowNote}

        <div class="diagram-frame">
          <img src="${imgDataUrl}" alt="Moon Path Diagram for ${fmFmt.dateStr}" />
        </div>

        ${buildLegendHtml(chartOptions.colorMode, Boolean(pathData.dstTransition))}

        <div class="meta-grid">
          <div class="meta-card">
            <div class="meta-label">Exact Full Moon</div>
            <div class="meta-val">${fmFmt.dateStr} ${fmFmt.timeStr} ${escapeHtml(fmTz.label)}</div>
            <div class="meta-sub">Az ${ev.azimuth.toFixed(2)}° · Alt ${ev.altitude.toFixed(2)}° (${ev.aboveHorizon ? "Above Horizon" : "Below Horizon"})</div>
          </div>
          <div class="meta-card">
            <div class="meta-label">Highest Culmination</div>
            <div class="meta-val">${hiFmt.dateStr} ${hiFmt.timeStr} ${escapeHtml(hiTz.label)}</div>
            <div class="meta-sub">Az ${ev.highest.azimuth.toFixed(2)}° · Alt ${ev.highest.altitude.toFixed(2)}°</div>
          </div>
          <div class="meta-card">
            <div class="meta-label">Distance &amp; Illumination</div>
            <div class="meta-val">${Math.round(ev.distanceKm).toLocaleString()} km</div>
            <div class="meta-sub">Illumination ${(ev.illumination * 100).toFixed(2)}%${ev.isSupermoon ? " · Supermoon" : ev.isMicromoon ? " · Micromoon" : ""}</div>
          </div>
          <div class="meta-card">
            <div class="meta-label">Rhino Orthogonal Versors</div>
            <div class="meta-val">(${hv.x.toFixed(3)}, ${hv.y.toFixed(3)}, ${hv.z.toFixed(3)})</div>
            <div class="meta-sub">FM: (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})</div>
          </div>
        </div>
      </section>
    `);
  }

  const endDate = new Date(startDate.getTime());
  endDate.setUTCFullYear(endDate.getUTCFullYear() + 2);
  const startIso = startDate.toISOString().slice(0, 10);
  const endIso = endDate.toISOString().slice(0, 10);
  const dmsText = `${formatDMS(location.lat, "N", "S")} · ${formatDMS(
    location.lon,
    "E",
    "W"
  )}`;

  const reportHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Full Moon Theatre Planning Report — ${escapeHtml(location.label)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      color: ${isDark ? "#f1f5f9" : "#0f172a"};
      background: ${isDark ? "#060b17" : "#ffffff"};
      font-size: 10.5pt;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .mono {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }
    .cover-header {
      border-bottom: 2px solid ${isDark ? "#fbbf24" : "#0f172a"};
      padding-bottom: 10px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .cover-header h1 {
      margin: 0;
      font-size: 17pt;
      letter-spacing: -0.02em;
    }
    .cover-header .subtitle {
      margin: 2px 0 0;
      font-size: 9.5pt;
      color: ${isDark ? "#94a3b8" : "#475569"};
    }
    .site-box {
      background: ${isDark ? "#0c1427" : "#f8fafc"};
      border: 1px solid ${isDark ? "#1e293b" : "#cbd5e1"};
      border-radius: 6px;
      padding: 8px 12px;
      margin-bottom: 12px;
      display: grid;
      grid-template-columns: 1.4fr 1fr;
      gap: 6px 16px;
      font-size: 8.8pt;
    }
    .site-box strong { color: ${isDark ? "#f8fafc" : "#0f172a"}; }
    .site-box .muted { color: ${isDark ? "#94a3b8" : "#475569"}; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
    }
    thead th {
      background: ${isDark ? "#111d36" : "#0f172a"};
      color: #f8fafc;
      text-align: left;
      padding: 5px 6px;
      font-weight: 600;
      font-size: 7.4pt;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    tbody td {
      padding: 4.5px 6px;
      border-bottom: 1px solid ${isDark ? "#1e293b" : "#e2e8f0"};
      white-space: nowrap;
    }
    tbody tr:nth-child(even) { background: ${isDark ? "#0c1427" : "#f8fafc"}; }
    td.num { color: ${isDark ? "#94a3b8" : "#64748b"}; width: 24px; }
    td.center { text-align: center; }
    .pill {
      display: inline-block;
      padding: 0.5px 4px;
      border-radius: 3px;
      font-size: 6.5pt;
      font-weight: 700;
      text-transform: uppercase;
      vertical-align: middle;
    }
    .pill-super { background: ${isDark ? "rgba(251,191,36,0.2)" : "#fef3c7"}; color: ${isDark ? "#fde68a" : "#92400e"}; border: 1px solid #f59e0b; }
    .pill-micro { background: ${isDark ? "#1e293b" : "#e2e8f0"}; color: ${isDark ? "#cbd5e1" : "#334155"}; }
    .pill-dst { background: ${isDark ? "rgba(251,191,36,0.2)" : "#fef3c7"}; color: ${isDark ? "#fde68a" : "#b45309"}; border: 1px solid #fbbf24; }
    .diagram-page {
      page-break-before: always;
      break-before: page;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .page-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1.5px solid ${isDark ? "#1e293b" : "#cbd5e1"};
      padding-bottom: 8px;
    }
    .kicker {
      font-size: 8pt;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: ${isDark ? "#94a3b8" : "#64748b"};
      font-weight: 700;
    }
    .page-head h2 {
      margin: 2px 0;
      font-size: 15pt;
    }
    .page-head .sub {
      font-size: 8.8pt;
      color: ${isDark ? "#94a3b8" : "#475569"};
    }
    .page-phase { font-size: 24pt; }
    .dst-note {
      background: ${isDark ? "#2a123f" : "#fdf4ff"};
      border: 1px solid #e879f9;
      color: ${isDark ? "#f0abfc" : "#86198f"};
      border-radius: 5px;
      padding: 5px 10px;
      font-size: 8.5pt;
      font-weight: 600;
    }
    .diagram-frame {
      background: ${isDark ? "#060b17" : "#ffffff"};
      border: 1px solid ${isDark ? "#1e293b" : "#e2e8f0"};
      border-radius: 8px;
      padding: 8px;
      text-align: center;
    }
    .diagram-frame img {
      max-width: 100%;
      max-height: 155mm;
      height: auto;
      display: block;
      margin: 0 auto;
    }
    .diagram-legend {
      background: ${isDark ? "#0c1427" : "#f8fafc"};
      border: 1px solid ${isDark ? "#1e293b" : "#cbd5e1"};
      border-radius: 6px;
      padding: 6px 10px;
      font-size: 8pt;
      display: flex;
      flex-direction: column;
      gap: 5px;
      align-items: center;
    }
    .leg-markers, .leg-scales {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      flex-wrap: wrap;
    }
    .leg-item, .leg-bar-wrap {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .dot-fm {
      width: 9px; height: 9px; border-radius: 50%;
      background: #fef9c3; border: 2px solid #f59e0b;
    }
    .dot-high {
      width: 9px; height: 9px; border-radius: 50%;
      border: 2px dashed ${isDark ? "#38bdf8" : "#0284c7"};
    }
    .dot-dst {
      width: 9px; height: 9px; border-radius: 50%;
      background: #fae8ff; border: 2px solid ${isDark ? "#e879f9" : "#c026d3"};
    }
    .dot-day {
      width: 8px; height: 8px; border-radius: 50%; display: inline-block;
    }
    .bar-night {
      display: inline-block; width: 90px; height: 8px; border-radius: 99px;
      background: linear-gradient(90deg, rgb(146,64,14), rgb(234,179,8), rgb(254,249,195));
      border: 1px solid ${isDark ? "#334155" : "#cbd5e1"};
    }
    .bar-day {
      display: inline-block; width: 90px; height: 8px; border-radius: 99px;
      background: linear-gradient(90deg, rgb(30,58,138), rgb(59,130,246), rgb(224,242,254));
      border: 1px solid ${isDark ? "#334155" : "#cbd5e1"};
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
    }
    .meta-card {
      background: ${isDark ? "#0c1427" : "#f8fafc"};
      border: 1px solid ${isDark ? "#1e293b" : "#cbd5e1"};
      border-radius: 6px;
      padding: 7px 10px;
    }
    .meta-label {
      font-size: 7.2pt;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: ${isDark ? "#94a3b8" : "#64748b"};
      font-weight: 700;
      margin-bottom: 2px;
    }
    .meta-val {
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 9pt;
      font-weight: 700;
      color: ${isDark ? "#f8fafc" : "#0f172a"};
    }
    .meta-sub {
      font-size: 7.8pt;
      color: ${isDark ? "#94a3b8" : "#475569"};
      margin-top: 1px;
    }
  </style>
</head>
<body>
  <section class="summary-page">
    <div class="cover-header">
      <div>
        <h1>Full Moon Theatre Planning Report</h1>
        <p class="subtitle">2-Year Full Moon Ephemeris &amp; 7-Day Polar Moon Path Diagrams (&minus;3d to +3d)</p>
      </div>
      <div class="mono" style="font-size:8pt;color:#475569;text-align:right">
        Period: ${startIso} → ${endIso}<br />
        Events: ${fullMoons.length} Full Moons
      </div>
    </div>

    <div class="site-box">
      <div>
        <strong>Location:</strong> ${escapeHtml(location.label)}<br />
        <span class="muted">${escapeHtml(location.address)}</span>
      </div>
      <div>
        <strong>Coordinates:</strong> <span class="mono">${location.lat.toFixed(5)}°, ${location.lon.toFixed(5)}°</span><br />
        <span class="muted mono">${escapeHtml(dmsText)}</span><br />
        <strong>Timezone:</strong> ${escapeHtml(ianaTimeZone)} (${tzMode === "utc" ? "UTC" : "Auto DST"})
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Date</th>
          <th>Day</th>
          <th>Full Moon Time</th>
          <th>FM Az / Alt</th>
          <th>Highest Moon</th>
          <th>Max Az / Alt</th>
          <th>Distance</th>
          <th class="center">Phase</th>
        </tr>
      </thead>
      <tbody>
        ${tableRowsHtml.join("")}
      </tbody>
    </table>
  </section>

  ${diagramPagesHtml.join("")}
</body>
</html>`;

  // Mount in a hidden iframe and trigger the browser's Print / Save as PDF dialog
  const oldFrame = document.getElementById("pdfReportPrintFrame");
  if (oldFrame) oldFrame.remove();

  const iframe = document.createElement("iframe");
  iframe.id = "pdfReportPrintFrame";
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  await new Promise((resolve) => {
    iframe.onload = () => {
      setTimeout(() => {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        resolve();
      }, 150);
    };
    iframe.srcdoc = reportHtml;
  });
}
