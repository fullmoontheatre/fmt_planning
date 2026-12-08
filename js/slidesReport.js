/**
 * PowerPoint (.pptx) & Google Slides Report Generator
 *
 * Builds a complete 16:9 widescreen presentation mirroring the PDF report:
 *  - Slide 1: Cover & Site Overview (location, coordinates, timezone/DST, 2-year period)
 *  - Slides 2..3: Native 2-Year Full Moon Ephemeris Table (paginated ~13 rows/slide)
 *  - Slides 4..N: One dedicated slide per Full Moon event featuring its high-DPI
 *    7-day Polar Moon Path Diagram (-3d to +3d), DST transition note (if any),
 *    event telemetry cards, and Rhino orthogonal versors.
 *
 * Reflects the active Dark or Light mode theme.
 */

import {
  computeMoonPathWindow,
  formatDMS,
  getMoonPosition,
  getSunAltitude,
} from "./astronomy.js";
import { MoonPolarChart } from "./polarChart.js";
import { PptxPresentation } from "./pptxBuilder.js";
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

function getSlidePalette(theme) {
  if (theme === "light") {
    return {
      bg: "F8FAFC",
      card: "FFFFFF",
      cardAlt: "F1F5F9",
      border: "CBD5E1",
      text: "0F172A",
      muted: "475569",
      accent: "D97706",
      accentText: "92400E",
      cyan: "0284C7",
      dstBg: "FDF4FF",
      dstBorder: "A21CAF",
      dstText: "86198F",
      tblHeaderBg: "0F172A",
      tblHeaderFg: "F8FAFC",
      tblRowEven: "FFFFFF",
      tblRowOdd: "F1F5F9",
      tblRowFg: "0F172A",
      tblBorder: "CBD5E1",
    };
  }
  return {
    bg: "060B17",
    card: "0C1427",
    cardAlt: "111D36",
    border: "1E293B",
    text: "F1F5F9",
    muted: "94A3B8",
    accent: "FBBF24",
    accentText: "FDE68A",
    cyan: "38BDF8",
    dstBg: "2A123F",
    dstBorder: "E879F9",
    dstText: "F0ABFC",
    tblHeaderBg: "111D36",
    tblHeaderFg: "F8FAFC",
    tblRowEven: "0C1427",
    tblRowOdd: "091020",
    tblRowFg: "E2E8F0",
    tblBorder: "1E293B",
  };
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Build the complete PptxPresentation Blob for all Full Moon events.
 */
async function buildSlidesReportBlob({
  location,
  startDate,
  fullMoons,
  tzMode,
  ianaTimeZone,
  theme = "dark",
  chartOptions,
  onProgress,
}) {
  const pal = getSlidePalette(theme);
  const pptx = new PptxPresentation();

  const tzForDate = (utcDate) => {
    const info = getTimeZoneInfo(ianaTimeZone, utcDate);
    return { ...info, label: info.abbr || info.offsetLabel };
  };

  const endDate = new Date(startDate.getTime());
  endDate.setUTCFullYear(endDate.getUTCFullYear() + 2);
  const startIso = startDate.toISOString().slice(0, 10);
  const endIso = endDate.toISOString().slice(0, 10);
  const dmsText = `${formatDMS(location.lat, "N", "S")}  ·  ${formatDMS(
    location.lon,
    "E",
    "W"
  )}`;

  // ---- SLIDE 1: Cover & Site Summary ----
  const cover = pptx.addSlide(pal.bg);
  cover.addRect({ x: 0.65, y: 0.75, w: 0.12, h: 2.05, fill: pal.accent });
  cover.addText({
    x: 0.95,
    y: 0.72,
    w: 11.6,
    h: 2.2,
    lines: [
      {
        text: "FULL MOON THEATRE PLANNING",
        size: 13,
        color: pal.accent,
        bold: true,
        spaceAfter: 6,
      },
      {
        text: location.label,
        size: 36,
        color: pal.text,
        bold: true,
        spaceAfter: 8,
      },
      {
        text: "2-Year Full Moon Ephemeris & 7-Day Polar Moon Path Diagrams (−3d to +3d)",
        size: 16,
        color: pal.muted,
      },
    ],
  });

  // Site metadata card on cover
  cover.addRect({
    x: 0.65,
    y: 3.35,
    w: 12.0,
    h: 2.85,
    fill: pal.card,
    border: pal.border,
  });
  cover.addText({
    x: 0.95,
    y: 3.55,
    w: 6.2,
    h: 2.45,
    lines: [
      { text: "SITE LOCATION", size: 10, color: pal.accent, bold: true, spaceAfter: 4 },
      { text: location.address || location.label, size: 14, color: pal.text, spaceAfter: 14 },
      { text: "COORDINATES", size: 10, color: pal.accent, bold: true, spaceAfter: 4 },
      {
        text: `${location.lat.toFixed(5)}°, ${location.lon.toFixed(5)}°`,
        size: 14,
        color: pal.text,
        font: "Consolas",
        spaceAfter: 4,
      },
      { text: dmsText, size: 12, color: pal.muted, font: "Consolas" },
    ],
  });
  cover.addText({
    x: 7.45,
    y: 3.55,
    w: 4.9,
    h: 2.45,
    lines: [
      { text: "PLANNING WINDOW", size: 10, color: pal.accent, bold: true, spaceAfter: 4 },
      {
        text: `${startIso}  →  ${endIso}`,
        size: 15,
        color: pal.text,
        font: "Consolas",
        bold: true,
        spaceAfter: 4,
      },
      {
        text: `${fullMoons.length} Full Moon Events`,
        size: 13,
        color: pal.cyan,
        spaceAfter: 14,
      },
      { text: "TIMEZONE & DST", size: 10, color: pal.accent, bold: true, spaceAfter: 4 },
      {
        text: `${ianaTimeZone} (${tzMode === "utc" ? "UTC" : "Automatic DST"})`,
        size: 13,
        color: pal.text,
      },
    ],
  });

  cover.addText({
    x: 0.65,
    y: 6.7,
    w: 12.0,
    h: 0.4,
    lines: [
      {
        text: "Generated by Full Moon Theatre Planning · Jean Meeus ELP-2000/82 Lunar Ephemeris",
        size: 10,
        color: pal.muted,
      },
    ],
  });

  // ---- Prepare Table Rows ----
  const allRows = fullMoons.map((ev, idx) => {
    const fmTz = tzForDate(ev.date);
    const hiTz = tzForDate(ev.highest.date);
    const fmFmt = formatInOffset(ev.date, fmTz.offsetMinutes);
    const hiFmt = formatInOffset(ev.highest.date, hiTz.offsetMinutes);
    const tag = ev.isSupermoon ? " [Super]" : ev.isMicromoon ? " [Micro]" : "";
    const dst = fmTz.isDST ? " DST" : "";
    return [
      String(idx + 1),
      `${fmFmt.dateStr}${tag}`,
      `${fmFmt.dow} · ${ev.moonName}`,
      `${fmFmt.timeStr} ${fmTz.label}${dst}`,
      `${ev.azimuth.toFixed(1)}° / ${ev.altitude.toFixed(1)}°`,
      `${hiFmt.timeStr} (${hiFmt.dateStr.slice(5)})`,
      `${ev.highest.azimuth.toFixed(1)}° / ${ev.highest.altitude.toFixed(1)}°`,
      `${Math.round(ev.distanceKm).toLocaleString()} km`,
      ev.highest.phaseEmoji,
    ];
  });

  // ---- SLIDES 2..3: Paginated 2-Year Full Moon Table ----
  const ROWS_PER_SLIDE = 14;
  const totalTablePages = Math.ceil(allRows.length / ROWS_PER_SLIDE);
  const colWidths = [0.45, 1.55, 2.35, 1.55, 1.45, 1.35, 1.45, 1.35, 0.7];
  const tableHeaders = [
    "#",
    "Date",
    "Day · Full Moon Name",
    "Full Moon Time",
    "FM Az / Alt",
    "Highest Moon",
    "Max Az / Alt",
    "Distance",
    "Phase",
  ];

  for (let p = 0; p < totalTablePages; p++) {
    const slice = allRows.slice(p * ROWS_PER_SLIDE, (p + 1) * ROWS_PER_SLIDE);
    const tSlide = pptx.addSlide(pal.bg);
    tSlide.addText({
      x: 0.55,
      y: 0.3,
      w: 12.2,
      h: 0.72,
      lines: [
        {
          text: `2-Year Full Moon Events — ${location.label}${
            totalTablePages > 1 ? ` (Part ${p + 1} of ${totalTablePages})` : ""
          }`,
          size: 20,
          color: pal.text,
          bold: true,
          spaceAfter: 2,
        },
        {
          text: `${startIso} to ${endIso} · ${ianaTimeZone} (${
            tzMode === "utc" ? "UTC" : "Auto DST"
          })`,
          size: 11,
          color: pal.muted,
        },
      ],
    });

    tSlide.addTable({
      x: 0.55,
      y: 1.12,
      colWidths,
      headerHeight: 0.38,
      rowHeight: 0.38,
      headers: tableHeaders,
      rows: slice,
      style: {
        headerBg: pal.tblHeaderBg,
        headerFg: pal.tblHeaderFg,
        rowBgEven: pal.tblRowEven,
        rowBgOdd: pal.tblRowOdd,
        rowFg: pal.tblRowFg,
        border: pal.tblBorder,
        fontSize: 9.5,
        headerFontSize: 9.5,
      },
    });
  }

  // ---- SLIDES 4..N: Individual Full Moon Diagram Slides ----
  const offCanvas = document.createElement("canvas");
  const offChart = new MoonPolarChart(offCanvas, null);

  for (let i = 0; i < fullMoons.length; i++) {
    const ev = fullMoons[i];
    if (onProgress) onProgress(i + 1, fullMoons.length);
    await nextFrame();

    const fmTz = tzForDate(ev.date);
    const hiTz = tzForDate(ev.highest.date);
    const fmFmt = formatInOffset(ev.date, fmTz.offsetMinutes);
    const hiFmt = formatInOffset(ev.highest.date, hiTz.offsetMinutes);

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
    const imgAspect = offCanvas.width / offCanvas.height;

    const startFmt = formatInOffset(pathData.rangeStart, fmTz.offsetMinutes);
    const endFmt = formatInOffset(pathData.rangeEnd, fmTz.offsetMinutes);
    const dstSummary = fmTz.isDST
      ? `DST Active (${fmTz.abbr}, ${fmTz.offsetLabel})`
      : fmTz.observesDST
        ? `Standard Time (${fmTz.abbr}, ${fmTz.offsetLabel})`
        : `${fmTz.abbr} (${fmTz.offsetLabel})`;

    const slide = pptx.addSlide(pal.bg);

    // Header
    slide.addText({
      x: 0.55,
      y: 0.25,
      w: 12.2,
      h: 0.85,
      lines: [
        {
          text: `FULL MOON #${i + 1} OF ${fullMoons.length}  ·  ${location.label.toUpperCase()}`,
          size: 10,
          color: pal.accent,
          bold: true,
          spaceAfter: 2,
        },
        {
          text: `${fmFmt.dateStr} (${fmFmt.dow}) — ${ev.moonName} ${ev.highest.phaseEmoji}`,
          size: 21,
          color: pal.text,
          bold: true,
          spaceAfter: 2,
        },
        {
          text: `7-Day Moon Path Window: ${startFmt.dateStr} to ${endFmt.dateStr} (±3 days) · ${dstSummary}`,
          size: 10.5,
          color: pal.muted,
        },
      ],
    });

    // Left: Polar Moon Path Diagram PNG (aspect-ratio preserved inside 7.6" x 5.95" box)
    const boxW = 7.65;
    const boxH = 5.95;
    let drawW = boxW;
    let drawH = drawW / imgAspect;
    if (drawH > boxH) {
      drawH = boxH;
      drawW = drawH * imgAspect;
    }
    const drawX = 0.55 + (boxW - drawW) / 2;
    const drawY = 1.2 + (boxH - drawH) / 2;

    slide.addRect({
      x: 0.55,
      y: 1.2,
      w: boxW,
      h: boxH,
      fill: pal.card,
      border: pal.border,
    });
    slide.addImage(
      { x: drawX, y: drawY, w: drawW, h: drawH, dataUrl: imgDataUrl },
      () => pptx.allocateMediaName()
    );

    // Right column: Telemetry & Rhino Versor cards
    const rx = 8.45;
    const rw = 4.35;
    let ry = 1.2;

    const addMetricCard = (title, mainVal, subVal, accentBorder = false) => {
      const ch = 1.12;
      slide.addText({
        x: rx,
        y: ry,
        w: rw,
        h: ch,
        fill: pal.card,
        border: accentBorder ? pal.accent : pal.border,
        pad: 0.1,
        lines: [
          {
            text: title.toUpperCase(),
            size: 9,
            color: accentBorder ? pal.accent : pal.muted,
            bold: true,
            spaceAfter: 4,
          },
          {
            text: mainVal,
            size: 13.5,
            color: pal.text,
            font: "Consolas",
            bold: true,
            spaceAfter: 3,
          },
          { text: subVal, size: 10, color: pal.muted },
        ],
      });
      ry += ch + 0.14;
    };

    const v = ev.versors;
    const hv = ev.highest.versors;

    addMetricCard(
      "Exact Full Moon Event",
      `${fmFmt.dateStr} ${fmFmt.timeStr} ${fmTz.label}`,
      `Az ${ev.azimuth.toFixed(2)}° · Alt ${ev.altitude.toFixed(2)}° (${
        ev.aboveHorizon ? "Above Horizon" : "Below Horizon"
      })`,
      true
    );
    addMetricCard(
      "Highest Moon (Culmination)",
      `${hiFmt.dateStr} ${hiFmt.timeStr} ${hiTz.label}`,
      `Az ${ev.highest.azimuth.toFixed(2)}° · Alt ${ev.highest.altitude.toFixed(2)}° ${ev.highest.phaseEmoji}`
    );
    addMetricCard(
      "Earth–Moon Distance & Illumination",
      `${Math.round(ev.distanceKm).toLocaleString()} km`,
      `Illumination ${(ev.illumination * 100).toFixed(2)}%${
        ev.isSupermoon ? " · Supermoon" : ev.isMicromoon ? " · Micromoon" : ""
      }`
    );
    addMetricCard(
      "Rhino Orthogonal Versors (x, y, z)",
      `(${hv.x.toFixed(3)}, ${hv.y.toFixed(3)}, ${hv.z.toFixed(3)})`,
      `Exact FM: (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})`
    );

    if (pathData.dstTransition) {
      const dst = pathData.dstTransition;
      slide.addText({
        x: rx,
        y: ry,
        w: rw,
        h: 0.88,
        fill: pal.dstBg,
        border: pal.dstBorder,
        pad: 0.09,
        lines: [
          {
            text: `⏱ DST ${
              dst.direction === "spring_forward" ? "STARTS (+1h)" : "ENDS (-1h)"
            }`,
            size: 9.5,
            color: pal.dstText,
            bold: true,
            spaceAfter: 3,
          },
          {
            text: `Clock shifts ${dst.oldAbbr} → ${dst.newAbbr} during this 7-day window.`,
            size: 9.5,
            color: pal.text,
          },
        ],
      });
    }
  }

  return {
    blob: pptx.buildBlob(),
    slideCount: pptx.slides.length,
  };
}

function makeSlug(label) {
  return String(label || "location")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export async function exportPowerPointReport(options) {
  const { blob, slideCount } = await buildSlidesReportBlob(options);
  const slug = makeSlug(options.location.label);
  const filename = `full-moon-report-${slug}.pptx`;
  triggerBlobDownload(blob, filename);
  return { filename, slideCount };
}

export async function exportGoogleSlidesReport(options) {
  const { blob, slideCount } = await buildSlidesReportBlob(options);
  const slug = makeSlug(options.location.label);
  const filename = `full-moon-report-${slug}-google-slides.pptx`;
  triggerBlobDownload(blob, filename);
  return { filename, slideCount };
}
