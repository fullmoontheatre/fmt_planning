/**
 * Interactive Polar Moon Path Diagram Renderer (High-DPI HTML5 Canvas)
 *
 * Mirrors Full_Moon_Theatre_Planning.ipynb's polar projection:
 *  - North (0°) at top, Azimuth increases clockwise (E=90°, S=180°, W=270°)
 *  - Horizon (Altitude 0°) at outer rim, Zenith (Altitude 90°) at center
 *  - 7-day window (3 days before to 3 days after selected Full Moon) sampled every 10 min
 *  - Color scale: shades of yellow by Moon altitude when visible at night,
 *    and shades of blue by Moon altitude when visible during the day
 *  - Day labels placed at the beginning and end of each moon path arc on the
 *    left and right sides of the circular diagram
 *  - Clearly marks the exact Full Moon event (luminous beacon, crosshair & callout)
 *    and the Full Moon night's highest culmination
 */

function lerpColorStops(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.floor(scaled);
  const next = Math.min(stops.length - 1, idx + 1);
  const frac = scaled - idx;
  const r = Math.round(stops[idx][0] + (stops[next][0] - stops[idx][0]) * frac);
  const g = Math.round(stops[idx][1] + (stops[next][1] - stops[idx][1]) * frac);
  const b = Math.round(stops[idx][2] + (stops[next][2] - stops[idx][2]) * frac);
  return `rgb(${r}, ${g}, ${b})`;
}

// Nighttime Moon visibility (Dark theme): shades of yellow by altitude (0° -> 90°)
const NIGHT_YELLOW_STOPS_DARK = [
  [146, 64, 14],   // 0°  deep warm amber-ochre
  [202, 138, 4],   // 22° rich gold
  [234, 179, 8],   // 45° golden yellow
  [250, 204, 21],  // 68° bright yellow
  [254, 249, 195], // 90° luminous pale yellow
];

// Nighttime Moon visibility (Light theme): higher-contrast warm gold/amber shades
const NIGHT_YELLOW_STOPS_LIGHT = [
  [120, 53, 15],   // 0°  deep bronze
  [180, 83, 9],    // 22° rich amber
  [217, 119, 6],   // 45° warm gold
  [234, 179, 8],   // 68° golden yellow
  [250, 204, 21],  // 90° bright sunlit yellow
];

// Daytime Moon visibility (Dark theme): shades of blue by altitude (0° -> 90°)
const DAY_BLUE_STOPS_DARK = [
  [30, 58, 138],   // 0°  deep navy blue
  [29, 78, 216],   // 22° royal blue
  [59, 130, 246],  // 45° clear azure blue
  [56, 189, 248],  // 68° bright sky blue
  [224, 242, 254], // 90° pale ice blue
];

// Daytime Moon visibility (Light theme): crisp azure/cerulean shades
const DAY_BLUE_STOPS_LIGHT = [
  [30, 58, 138],   // 0°  deep navy
  [29, 78, 216],   // 22° cobalt blue
  [37, 99, 235],   // 45° royal blue
  [2, 132, 199],   // 68° cerulean
  [56, 189, 248],  // 90° bright sky blue
];

export function getAltitudeVisibilityColor(altitudeDeg, isDay, theme = "dark") {
  const t = Math.max(0, Math.min(1, altitudeDeg / 90));
  if (theme === "light") {
    return isDay
      ? lerpColorStops(DAY_BLUE_STOPS_LIGHT, t)
      : lerpColorStops(NIGHT_YELLOW_STOPS_LIGHT, t);
  }
  return isDay
    ? lerpColorStops(DAY_BLUE_STOPS_DARK, t)
    : lerpColorStops(NIGHT_YELLOW_STOPS_DARK, t);
}

/**
 * Day-offset palette (-3 to +3 days around Full Moon)
 */
const DAY_OFFSET_COLORS = {
  "-3": "#60a5fa",
  "-2": "#38bdf8",
  "-1": "#34d399",
  "0": "#fbbf24", // Full Moon day in bright lunar gold
  "1": "#fb923c",
  "2": "#f472b6",
  "3": "#a78bfa",
};

export function getDayOffsetColor(offset) {
  return DAY_OFFSET_COLORS[String(offset)] || "#94a3b8";
}

export class MoonPolarChart {
  constructor(canvas, tooltipEl) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.tooltipEl = tooltipEl;

    this.data = null;
    this.options = {
      theme: "dark", // "dark" | "light"
      colorMode: "altitude", // "altitude" (night yellow / day blue) | "day"
      showHourLabels: true,
      showDayLabels: true,
      showArcLines: true,
      fisheyeImage: null,
      fisheyeOpacity: 0.45,
      tzLabel: "UTC",
      tzOffsetMinutes: 0,
      getOffsetMinutes: null,
      locationLabel: "",
    };

    this.hoveredPoint = null;
    this._geometry = { cx: 0, cy: 0, radius: 0, width: 0, height: 0 };

    this._bindEvents();
  }

  _bindEvents() {
    this.canvas.addEventListener("mousemove", (e) => this._handleMouseMove(e));
    this.canvas.addEventListener("mouseleave", () => {
      this.hoveredPoint = null;
      if (this.tooltipEl) this.tooltipEl.hidden = true;
      this.render();
    });
  }

  setData(pathData, options = {}) {
    this.data = pathData;
    this.options = { ...this.options, ...options };
    this.hoveredPoint = null;
    this.render();
  }

  updateOptions(options = {}) {
    this.options = { ...this.options, ...options };
    this.render();
  }

  /**
   * Convert (azimuthDeg, altitudeDeg) to canvas (x, y) in CSS pixels.
   * North = top (-PI/2), clockwise, r = radius * (90 - alt) / 90.
   */
  _polarToXY(azimuthDeg, altitudeDeg) {
    const { cx, cy, radius } = this._geometry;
    const r = radius * ((90 - Math.max(0, Math.min(90, altitudeDeg))) / 90);
    const theta = ((azimuthDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(theta),
      y: cy + r * Math.sin(theta),
    };
  }

  _formatTime(utcDate) {
    const offsetMin =
      typeof this.options.getOffsetMinutes === "function"
        ? this.options.getOffsetMinutes(utcDate)
        : this.options.tzOffsetMinutes;
    const shifted = new Date(utcDate.getTime() + offsetMin * 60 * 1000);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const d = String(shifted.getUTCDate()).padStart(2, "0");
    const hh = String(shifted.getUTCHours()).padStart(2, "0");
    const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
    return { dateStr: `${y}-${m}-${d}`, timeStr: `${hh}:${mm}` };
  }

  _handleMouseMove(e) {
    if (!this.data) return;
    const rect = this.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    let closest = null;
    let minDist = 16;

    const fm = this.data.fullMoonPoint;
    if (fm.aboveHorizon) {
      const fxy = this._polarToXY(fm.azimuth, fm.altitude);
      const d = Math.hypot(mx - fxy.x, my - fxy.y);
      if (d < 20) {
        closest = { ...fm, isExactFullMoon: true };
        minDist = d;
      }
    }

    const dst = this.data.dstTransition;
    if (!closest && dst && dst.aboveHorizon) {
      const dxy = this._polarToXY(dst.azimuth, dst.altitude);
      const d = Math.hypot(mx - dxy.x, my - dxy.y);
      if (d < 18) {
        closest = { ...dst, isDstTransition: true };
        minDist = d;
      }
    }

    if (!closest) {
      for (const pt of this.data.points) {
        const xy = this._polarToXY(pt.azimuth, pt.altitude);
        const d = Math.hypot(mx - xy.x, my - xy.y);
        if (d < minDist) {
          minDist = d;
          closest = pt;
        }
      }
    }

    if (closest !== this.hoveredPoint) {
      this.hoveredPoint = closest;
      this.render();
    }

    if (closest && this.tooltipEl) {
      const { dateStr, timeStr } = this._formatTime(closest.utcDate);
      const badge = closest.isExactFullMoon
        ? `<div class="tooltip-badge">🌕 Exact Full Moon</div>`
        : closest.isDstTransition
          ? `<div class="tooltip-badge dst">${
              closest.direction === "spring_forward"
                ? "⏱ DST Starts (+1h)"
                : "⏱ DST Ends (-1h)"
            } · ${closest.oldAbbr} → ${closest.newAbbr}</div>`
          : closest.isFullMoonDay
            ? `<div class="tooltip-badge subtle">Full Moon Day (Day 0)</div>`
            : `<div class="tooltip-badge subtle">Day ${
                closest.dayOffset > 0 ? "+" + closest.dayOffset : closest.dayOffset
              }</div>`;

      const skyCondition = closest.isDay
        ? `Daytime (Sun ${closest.sunAltitude.toFixed(1)}°)`
        : `Night (Sun ${closest.sunAltitude.toFixed(1)}°)`;

      this.tooltipEl.innerHTML = `
        ${badge}
        <div class="tooltip-time">${dateStr} · ${timeStr} ${this.options.tzLabel}</div>
        <div class="tooltip-grid">
          <span>Sky</span><strong>${skyCondition}</strong>
          <span>Azimuth</span><strong>${closest.azimuth.toFixed(1)}°</strong>
          <span>Altitude</span><strong>${closest.altitude.toFixed(1)}°</strong>
          <span>Illumination</span><strong>${(
          closest.illumination * 100
        ).toFixed(1)}%</strong>
          <span>Distance</span><strong>${Math.round(
          closest.distanceKm
        ).toLocaleString()} km</strong>
        </div>
      `;
      this.tooltipEl.hidden = false;

      const containerRect = this.canvas.parentElement.getBoundingClientRect();
      const tipW = this.tooltipEl.offsetWidth || 210;
      const tipH = this.tooltipEl.offsetHeight || 130;
      let left = e.clientX - containerRect.left + 14;
      let top = e.clientY - containerRect.top - tipH / 2;
      if (left + tipW > containerRect.width - 8) {
        left = e.clientX - containerRect.left - tipW - 14;
      }
      top = Math.max(8, Math.min(containerRect.height - tipH - 8, top));
      this.tooltipEl.style.left = `${left}px`;
      this.tooltipEl.style.top = `${top}px`;
    } else if (this.tooltipEl) {
      this.tooltipEl.hidden = true;
    }
  }

  render() {
    const parent = this.canvas.parentElement;
    const cssWidth = this.options.fixedWidth
      ? this.options.fixedWidth
      : Math.min(parent?.clientWidth || 720, 760);
    // Reserve generous horizontal margins for side day labels and top/bottom corners for Full Moon badge
    const padX = Math.max(96, Math.round(cssWidth * 0.145));
    const padY = 58;
    const radius = Math.max(120, Math.min(265, Math.floor((cssWidth - padX * 2) / 2)));
    const cssHeight = radius * 2 + padY * 2;
    const dpr = this.options.fixedDpr || window.devicePixelRatio || 1;

    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const cx = cssWidth / 2;
    const cy = cssHeight / 2;
    this._geometry = { cx, cy, radius, width: cssWidth, height: cssHeight };
    const isLight = this.options.theme === "light";

    // 1. Sky dome background
    const skyGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    if (isLight) {
      skyGrad.addColorStop(0, "#ffffff");
      skyGrad.addColorStop(0.75, "#f8fafc");
      skyGrad.addColorStop(1, "#e2e8f0");
    } else {
      skyGrad.addColorStop(0, "#101b36");
      skyGrad.addColorStop(0.7, "#0b1328");
      skyGrad.addColorStop(1, "#070d1c");
    }
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = skyGrad;
    ctx.fill();

    // 2. Optional Fisheye sky overlay (horizontally flipped to match np.fliplr)
    if (this.options.fisheyeImage) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = this.options.fisheyeOpacity;
      ctx.translate(cx, cy);
      ctx.scale(-1, 1);
      ctx.drawImage(
        this.options.fisheyeImage,
        -radius,
        -radius,
        radius * 2,
        radius * 2
      );
      ctx.restore();
    }

    // 3. Polar grid: altitude rings (0°..80°)
    ctx.save();
    for (let alt = 0; alt <= 80; alt += 10) {
      const r = radius * ((90 - alt) / 90);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = isLight
        ? alt === 0
          ? "rgba(15, 23, 42, 0.5)"
          : alt % 30 === 0
            ? "rgba(15, 23, 42, 0.22)"
            : "rgba(15, 23, 42, 0.09)"
        : alt === 0
          ? "rgba(148, 163, 184, 0.55)"
          : alt % 30 === 0
            ? "rgba(148, 163, 184, 0.25)"
            : "rgba(148, 163, 184, 0.11)";
      ctx.lineWidth = alt === 0 ? 1.5 : 1;
      ctx.stroke();

      if (alt > 0 && alt % 20 === 0) {
        const labelPos = this._polarToXY(45, alt);
        ctx.fillStyle = isLight
          ? "rgba(51, 65, 85, 0.78)"
          : "rgba(148, 163, 184, 0.65)";
        ctx.font = "10px 'JetBrains Mono', ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${alt}°`, labelPos.x, labelPos.y);
      }
    }

    // Zenith crosshair
    ctx.beginPath();
    ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = isLight
      ? "rgba(51, 65, 85, 0.55)"
      : "rgba(148, 163, 184, 0.45)";
    ctx.fill();

    // 4. Azimuth spokes every 30° & compass labels
    const cardinalMap = {
      0: "N",
      45: "NE",
      90: "E",
      135: "SE",
      180: "S",
      225: "SW",
      270: "W",
      315: "NW",
    };

    for (let az = 0; az < 360; az += 30) {
      const theta = ((az - 90) * Math.PI) / 180;
      const x1 = cx + radius * Math.cos(theta);
      const y1 = cy + radius * Math.sin(theta);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(x1, y1);
      ctx.strokeStyle = isLight
        ? az % 90 === 0
          ? "rgba(15, 23, 42, 0.22)"
          : "rgba(15, 23, 42, 0.08)"
        : az % 90 === 0
          ? "rgba(148, 163, 184, 0.28)"
          : "rgba(148, 163, 184, 0.10)";
      ctx.lineWidth = 1;
      ctx.stroke();

      if (!cardinalMap[az]) {
        const lx = cx + (radius + 15) * Math.cos(theta);
        const ly = cy + (radius + 15) * Math.sin(theta);
        ctx.fillStyle = isLight
          ? "rgba(51, 65, 85, 0.7)"
          : "rgba(148, 163, 184, 0.5)";
        ctx.font = "9.5px 'JetBrains Mono', ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${az}°`, lx, ly);
      }
    }

    for (const [degStr, label] of Object.entries(cardinalMap)) {
      const deg = Number(degStr);
      const isMain = deg % 90 === 0;
      const theta = ((deg - 90) * Math.PI) / 180;
      const offset = isMain ? 18 : 15;
      const lx = cx + (radius + offset) * Math.cos(theta);
      const ly = cy + (radius + offset) * Math.sin(theta);
      ctx.fillStyle =
        deg === 0
          ? isLight
            ? "#dc2626"
            : "#f87171"
          : isMain
            ? isLight
              ? "#0f172a"
              : "#f1f5f9"
            : isLight
              ? "rgba(51, 65, 85, 0.85)"
              : "rgba(148, 163, 184, 0.72)";
      ctx.font = isMain
        ? "700 12.5px 'Inter', system-ui, sans-serif"
        : "600 10px 'Inter', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, lx, ly);
    }
    ctx.restore();

    if (!this.data) return;

    // 5. Draw continuous moon path arcs (colored smoothly per segment)
    if (this.options.showArcLines) {
      ctx.save();
      ctx.lineCap = "round";
      for (const arc of this.data.arcs) {
        if (arc.length < 2) continue;
        for (let i = 1; i < arc.length; i++) {
          const prev = arc[i - 1];
          const curr = arc[i];
          const p0 = this._polarToXY(prev.azimuth, prev.altitude);
          const p1 = this._polarToXY(curr.azimuth, curr.altitude);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          if (this.options.colorMode === "day") {
            ctx.strokeStyle = getDayOffsetColor(curr.dayOffset);
            ctx.globalAlpha = curr.isFullMoonDay ? 0.88 : 0.65;
          } else {
            ctx.strokeStyle = getAltitudeVisibilityColor(
              curr.altitude,
              curr.isDay,
              this.options.theme
            );
            ctx.globalAlpha = curr.isFullMoonDay ? 0.9 : 0.7;
          }
          ctx.lineWidth = curr.isFullMoonDay ? 3.8 : 2.6;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 6. Scatter points every 10 minutes (with distinct hourly tick dots)
    ctx.save();
    for (const pt of this.data.points) {
      const { x, y } = this._polarToXY(pt.azimuth, pt.altitude);
      const color =
        this.options.colorMode === "day"
          ? getDayOffsetColor(pt.dayOffset)
          : getAltitudeVisibilityColor(pt.altitude, pt.isDay, this.options.theme);
      const isHourly = pt.minute === 0;
      const r = isHourly ? (pt.isFullMoonDay ? 4.4 : 3.7) : 2.1;

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = pt.isFullMoonDay ? 1 : 0.9;
      ctx.fill();

      if (isHourly) {
        ctx.strokeStyle = isLight
          ? "rgba(255, 255, 255, 0.95)"
          : "rgba(6, 11, 23, 0.92)";
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    }
    ctx.restore();

    // 7. Hourly annotations anchored directly to their exact HH:00 dot
    if (this.options.showHourLabels) {
      ctx.save();
      ctx.font = "600 9.5px 'JetBrains Mono', ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const placedBoxes = [];
      const boxW = 34;
      const boxH = 13;

      // Prioritize Full Moon day first, then closest days to Full Moon
      const sortedHourly = [...this.data.hourlyPoints].sort((a, b) => {
        const da = Math.abs(a.dayOffset);
        const db = Math.abs(b.dayOffset);
        if (da !== db) return da - db;
        return a.hour - b.hour;
      });

      const overlaps = (rect) =>
        placedBoxes.some(
          (b) =>
            rect.x < b.x + b.w + 2 &&
            rect.x + rect.w + 2 > b.x &&
            rect.y < b.y + b.h + 2 &&
            rect.y + rect.h + 2 > b.y
        );

      const isDayMode = this.options.colorMode === "day";

      for (const pt of sortedHourly) {
        const { x, y } = this._polarToXY(pt.azimuth, pt.altitude);
        // Unit radial vector from center to dot (used to prefer outward/clean side)
        const dist = Math.hypot(x - cx, y - cy) || 1;
        const ux = (x - cx) / dist;
        const uy = (y - cy) / dist;

        // 4 tight candidate positions around the exact hourly dot
        const gap = 8;
        const candidates = [
          // radially outward
          { cx: x + ux * (gap + boxW * 0.35), cy: y + uy * (gap + boxH * 0.6) },
          // radially inward
          { cx: x - ux * (gap + boxW * 0.35), cy: y - uy * (gap + boxH * 0.6) },
          // directly above
          { cx: x, cy: y - gap - boxH / 2 },
          // directly below
          { cx: x, cy: y + gap + boxH / 2 },
        ];

        let chosen = null;
        for (const c of candidates) {
          const rect = {
            x: c.cx - boxW / 2,
            y: c.cy - boxH / 2,
            w: boxW,
            h: boxH,
          };
          // Keep label comfortably inside the sky dome circle
          const centerDist = Math.hypot(c.cx - cx, c.cy - cy);
          if (centerDist > radius - 10) continue;
          if (!overlaps(rect)) {
            chosen = { ...c, rect };
            break;
          }
        }
        if (!chosen) continue;

        placedBoxes.push(chosen.rect);

        const labelColor = isDayMode
          ? getDayOffsetColor(pt.dayOffset)
          : isLight
            ? pt.isDay
              ? "#0369a1"
              : "#92400e"
            : pt.isFullMoonDay
              ? "#fef08a"
              : pt.isDay
                ? "#bae6fd"
                : "#fde68a";

        // Crisp connector tick from the exact HH:00 dot to the label pill
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(chosen.cx, chosen.cy);
        ctx.strokeStyle = labelColor;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Subtle highlight ring on the exact labeled HH:00 dot
        ctx.beginPath();
        ctx.arc(x, y, pt.isFullMoonDay ? 5.6 : 4.7, 0, Math.PI * 2);
        ctx.strokeStyle = labelColor;
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Compact label pill
        ctx.fillStyle = isLight
          ? "rgba(255, 255, 255, 0.92)"
          : "rgba(7, 13, 28, 0.88)";
        ctx.strokeStyle = labelColor;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 0.8;
        this._roundRect(
          ctx,
          chosen.rect.x,
          chosen.rect.y,
          chosen.rect.w,
          chosen.rect.h,
          3
        );
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;

        const label = `${String(pt.hour).padStart(2, "0")}:00`;
        ctx.fillStyle = isLight && isDayMode ? "#0f172a" : labelColor;
        ctx.fillText(label, chosen.cx, chosen.cy + 0.5);
      }
      ctx.restore();
    }

    // 8. Day labels at the beginning and end of every moon path arc on the left & right sides
    if (this.options.showDayLabels) {
      this._renderSideArcDayLabels(ctx, cx, cy, radius, cssWidth, cssHeight);
    }

    // 9. Highlight Highest Culmination on Full Moon Night
    const hp = this.data.highestPoint;
    if (hp && hp.altitude > 0) {
      const hxy = this._polarToXY(hp.azimuth, hp.altitude);
      ctx.save();
      ctx.beginPath();
      ctx.arc(hxy.x, hxy.y, 7, 0, Math.PI * 2);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.moveTo(hxy.x, hxy.y - 4);
      ctx.lineTo(hxy.x + 4, hxy.y);
      ctx.lineTo(hxy.x, hxy.y + 4);
      ctx.lineTo(hxy.x - 4, hxy.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 10. CLEARLY MARK THE EXACT FULL MOON EVENT
    let usedCorner = null;
    const fm = this.data.fullMoonPoint;
    const fmFmt = this._formatTime(fm.utcDate);
    if (fm.aboveHorizon) {
      const fxy = this._polarToXY(fm.azimuth, fm.altitude);
      ctx.save();

      const halo = ctx.createRadialGradient(fxy.x, fxy.y, 4, fxy.x, fxy.y, 28);
      halo.addColorStop(0, "rgba(253, 224, 71, 0.85)");
      halo.addColorStop(0.45, "rgba(251, 191, 36, 0.32)");
      halo.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.beginPath();
      ctx.arc(fxy.x, fxy.y, 28, 0, Math.PI * 2);
      ctx.fillStyle = halo;
      ctx.fill();

      ctx.strokeStyle = "rgba(253, 224, 71, 0.65)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(fxy.x - 16, fxy.y);
      ctx.lineTo(fxy.x - 9, fxy.y);
      ctx.moveTo(fxy.x + 9, fxy.y);
      ctx.lineTo(fxy.x + 16, fxy.y);
      ctx.moveTo(fxy.x, fxy.y - 16);
      ctx.lineTo(fxy.x, fxy.y - 9);
      ctx.moveTo(fxy.x, fxy.y + 9);
      ctx.lineTo(fxy.x, fxy.y + 16);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(fxy.x, fxy.y, 11, 0, Math.PI * 2);
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(fxy.x, fxy.y, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = "#fef9c3";
      ctx.fill();
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const labelLine1 = `FULL MOON · ${fmFmt.timeStr} ${this.options.tzLabel}`;
      const labelLine2 = `Az ${fm.azimuth.toFixed(1)}° · Alt ${fm.altitude.toFixed(1)}°`;
      ctx.font = "700 10.5px 'Inter', system-ui, sans-serif";
      const w1 = ctx.measureText(labelLine1).width;
      ctx.font = "500 9.5px 'JetBrains Mono', ui-monospace, monospace";
      const w2 = ctx.measureText(labelLine2).width;
      const boxW = Math.max(w1, w2) + 18;
      const boxH = 34;

      // Place Full Moon callout strictly outside the circular diagram in the
      // nearest corner quadrant so it NEVER interferes with any moon path arcs
      const onRight = fxy.x >= cx;
      const onBottom = fxy.y >= cy;
      usedCorner = `${onBottom ? "b" : "t"}${onRight ? "r" : "l"}`;
      const bx = onRight ? cssWidth - boxW - 8 : 8;
      const by = onBottom ? cssHeight - boxH - 8 : 8;

      // Subtle leader line from the Full Moon beacon to the inner corner of the badge
      const anchorX = onRight ? bx : bx + boxW;
      const anchorY = onBottom ? by : by + boxH;
      ctx.beginPath();
      ctx.moveTo(fxy.x, fxy.y);
      ctx.lineTo(anchorX, anchorY);
      ctx.strokeStyle = "rgba(253, 224, 71, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = isLight
        ? "rgba(255, 251, 235, 0.96)"
        : "rgba(15, 23, 42, 0.96)";
      ctx.strokeStyle = isLight ? "#d97706" : "#fbbf24";
      ctx.lineWidth = 1.5;
      this._roundRect(ctx, bx, by, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = isLight ? "#92400e" : "#fde047";
      ctx.font = "700 10.5px 'Inter', system-ui, sans-serif";
      ctx.fillText(labelLine1, bx + 9, by + 5);
      ctx.fillStyle = isLight ? "#1e293b" : "#e2e8f0";
      ctx.font = "500 9.5px 'JetBrains Mono', ui-monospace, monospace";
      ctx.fillText(labelLine2, bx + 9, by + 19);
      ctx.restore();
    } else {
      const fxy = this._polarToXY(fm.azimuth, 0);
      ctx.save();
      ctx.beginPath();
      ctx.arc(fxy.x, fxy.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(251, 191, 36, 0.25)";
      ctx.fill();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);

      const note = `Exact Full Moon (${fmFmt.timeStr} ${this.options.tzLabel}) is below horizon (Alt ${fm.altitude.toFixed(1)}°, Az ${fm.azimuth.toFixed(0)}°)`;
      ctx.font = "600 10.5px 'Inter', system-ui, sans-serif";
      const nw = ctx.measureText(note).width + 18;
      const nx = Math.max(8, (cssWidth - nw) / 2);
      const ny = cssHeight - 25;
      ctx.fillStyle = "rgba(120, 53, 15, 0.88)";
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 1;
      this._roundRect(ctx, nx, ny, nw, 21, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fef3c7";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(note, cssWidth / 2, ny + 10.5);
      ctx.restore();
    }

    // 10b. Annotate Daylight Saving Time transition if it falls inside the 7-day window
    if (this.data.dstTransition) {
      this._renderDstTransition(
        ctx,
        this.data.dstTransition,
        cx,
        cy,
        cssWidth,
        cssHeight,
        usedCorner,
        !fm.aboveHorizon
      );
    }

    // 11. Hovered point highlight ring
    if (this.hoveredPoint && this.hoveredPoint.altitude > 0) {
      const hxy = this._polarToXY(
        this.hoveredPoint.azimuth,
        this.hoveredPoint.altitude
      );
      ctx.save();
      ctx.beginPath();
      ctx.arc(hxy.x, hxy.y, 7, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Place day labels outside the circular horizon rim at the lowest-altitude
   * point(s) of each moon path arc (moonrise on the east/right rim and moonset
   * on the west/left rim, excluding clipped mid-sky start/end points).
   */
  _renderSideArcDayLabels(ctx, cx, cy, radius, cssWidth, cssHeight) {
    const leftItems = [];
    const rightItems = [];
    const rRim = radius + 26;
    const HORIZON_TOL_DEG = 3.5;

    for (const arc of this.data.arcs) {
      if (arc.length < 2) continue;

      const startPt = arc[0];
      const endPt = arc[arc.length - 1];
      const chosen = [];

      // Keep only endpoints that reach the lowest altitude near the horizon
      if (startPt.altitude <= HORIZON_TOL_DEG) {
        chosen.push({ pt: startPt, kind: "start" });
      }
      if (endPt.altitude <= HORIZON_TOL_DEG) {
        chosen.push({ pt: endPt, kind: "end" });
      }

      // Fallback (e.g. circumpolar moon that never sets): pick single lowest-altitude point
      if (chosen.length === 0) {
        let lowest = arc[0];
        for (let i = 1; i < arc.length; i++) {
          if (arc[i].altitude < lowest.altitude) lowest = arc[i];
        }
        chosen.push({ pt: lowest, kind: "lowest" });
      }

      for (const { pt, kind } of chosen) {
        const xy = this._polarToXY(pt.azimuth, pt.altitude);
        const theta = ((pt.azimuth - 90) * Math.PI) / 180;
        const rimX = cx + rRim * Math.cos(theta);
        const rimY = cy + rRim * Math.sin(theta);
        const side = Math.cos(theta) >= 0 ? "right" : "left";

        const item = {
          pt,
          kind,
          anchorX: xy.x,
          anchorY: xy.y,
          rimX,
          rimY,
          labelY: rimY,
          text: pt.isFullMoonDay ? `${pt.dateStr} ★` : pt.dateStr,
        };
        if (side === "left") leftItems.push(item);
        else rightItems.push(item);
      }
    }

    const pillH = 16;
    const minGap = 17;
    const minY = 54;
    const maxY = cssHeight - 54;

    const layoutSide = (items) => {
      items.sort((a, b) => a.rimY - b.rimY);
      for (let i = 1; i < items.length; i++) {
        if (items[i].labelY < items[i - 1].labelY + minGap) {
          items[i].labelY = items[i - 1].labelY + minGap;
        }
      }
      if (items.length > 0 && items[items.length - 1].labelY > maxY) {
        items[items.length - 1].labelY = maxY;
        for (let i = items.length - 2; i >= 0; i--) {
          if (items[i].labelY > items[i + 1].labelY - minGap) {
            items[i].labelY = items[i + 1].labelY - minGap;
          }
        }
      }
      for (const item of items) {
        item.labelY = Math.max(minY, Math.min(maxY, item.labelY));
      }
    };

    layoutSide(leftItems);
    layoutSide(rightItems);

    ctx.save();
    ctx.font = "600 9.5px 'JetBrains Mono', ui-monospace, monospace";
    ctx.textBaseline = "middle";

    const isDayColorMode = this.options.colorMode === "day";

    const drawSide = (items, isRight) => {
      for (const item of items) {
        const isFM = item.pt.isFullMoonDay;
        const dayColor = getDayOffsetColor(item.pt.dayOffset);
        const textW = ctx.measureText(item.text).width;
        const boxW = textW + 10;

        // Hug the outer circular rim at labelY so each pill sits right outside
        // the nearest point of the arc to the circle
        const dy = item.labelY - cy;
        const dx =
          Math.abs(dy) < rRim ? Math.sqrt(rRim * rRim - dy * dy) : 0;
        const rawBoxX = isRight ? cx + dx + 4 : cx - dx - 4 - boxW;
        const boxX = Math.max(4, Math.min(cssWidth - boxW - 4, rawBoxX));
        const boxY = item.labelY - pillH / 2;

        // Short leader line from exact arc endpoint to nearest edge of pill
        const edgeX = isRight ? boxX : boxX + boxW;
        ctx.beginPath();
        ctx.moveTo(item.anchorX, item.anchorY);
        ctx.lineTo(edgeX, item.labelY);
        ctx.strokeStyle = isDayColorMode
          ? dayColor
          : isFM
            ? "rgba(251, 191, 36, 0.72)"
            : item.pt.isDay
              ? "rgba(56, 189, 248, 0.45)"
              : "rgba(250, 204, 21, 0.42)";
        ctx.globalAlpha = isDayColorMode ? 0.72 : 1;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;

        // Small endpoint dot on the arc
        ctx.beginPath();
        ctx.arc(item.anchorX, item.anchorY, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = isDayColorMode
          ? dayColor
          : isFM
            ? "#fde047"
            : "#cbd5e1";
        ctx.fill();

        // Date pill
        const isLightTheme = this.options.theme === "light";
        ctx.fillStyle = isLightTheme
          ? isFM
            ? "rgba(254, 243, 199, 0.96)"
            : "rgba(255, 255, 255, 0.95)"
          : isFM
            ? "rgba(251, 191, 36, 0.2)"
            : "rgba(12, 20, 39, 0.92)";
        ctx.strokeStyle = isDayColorMode
          ? dayColor
          : isFM
            ? isLightTheme
              ? "#d97706"
              : "rgba(251, 191, 36, 0.8)"
            : item.pt.isDay
              ? isLightTheme
                ? "rgba(2, 132, 199, 0.65)"
                : "rgba(56, 189, 248, 0.45)"
              : isLightTheme
                ? "rgba(180, 83, 9, 0.65)"
                : "rgba(234, 179, 8, 0.45)";
        ctx.lineWidth = 1;
        this._roundRect(ctx, boxX, boxY, boxW, pillH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isLightTheme
          ? isDayColorMode
            ? "#0f172a"
            : isFM
              ? "#92400e"
              : item.pt.isDay
                ? "#0369a1"
                : "#92400e"
          : isDayColorMode
            ? dayColor
            : isFM
              ? "#fef08a"
              : item.pt.isDay
                ? "#bae6fd"
                : "#fde68a";
        ctx.textAlign = "center";
        ctx.fillText(item.text, boxX + boxW / 2, item.labelY + 0.5);
      }
    };

    drawSide(leftItems, false);
    drawSide(rightItems, true);
    ctx.restore();
  }

  _renderDstTransition(
    ctx,
    dst,
    cx,
    cy,
    cssWidth,
    cssHeight,
    usedCorner,
    bottomBannerActive
  ) {
    const isSpring = dst.direction === "spring_forward";
    const deltaText = isSpring ? "+1h" : "-1h";
    const oldShift = new Date(
      dst.utcDate.getTime() + dst.oldOffsetMinutes * 60 * 1000
    );
    const newShift = new Date(
      dst.utcDate.getTime() + dst.newOffsetMinutes * 60 * 1000
    );
    const fmtHM = (d) =>
      `${String(d.getUTCHours()).padStart(2, "0")}:${String(
        d.getUTCMinutes()
      ).padStart(2, "0")}`;
    const dateStr = `${newShift.getUTCFullYear()}-${String(
      newShift.getUTCMonth() + 1
    ).padStart(2, "0")}-${String(newShift.getUTCDate()).padStart(2, "0")}`;

    const dxy = dst.aboveHorizon
      ? this._polarToXY(dst.azimuth, dst.altitude)
      : this._polarToXY(dst.azimuth, 0);

    ctx.save();

    // Draw DST marker on the moon path arc (or dashed on horizon rim if below horizon)
    if (dst.aboveHorizon) {
      const halo = ctx.createRadialGradient(dxy.x, dxy.y, 2, dxy.x, dxy.y, 20);
      halo.addColorStop(0, "rgba(232, 121, 249, 0.78)");
      halo.addColorStop(0.5, "rgba(192, 132, 252, 0.28)");
      halo.addColorStop(1, "rgba(192, 132, 252, 0)");
      ctx.beginPath();
      ctx.arc(dxy.x, dxy.y, 20, 0, Math.PI * 2);
      ctx.fillStyle = halo;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(dxy.x, dxy.y, 8, 0, Math.PI * 2);
      ctx.strokeStyle = "#f0abfc";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(dxy.x, dxy.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#fae8ff";
      ctx.fill();
      ctx.strokeStyle = "#a21caf";
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(dxy.x, dxy.y, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(232, 121, 249, 0.22)";
      ctx.fill();
      ctx.strokeStyle = "#e879f9";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Callout badge strictly in a free outer corner (never overlapping arcs or Full Moon badge)
    const line1 = `⏱ ${isSpring ? "DST STARTS" : "DST ENDS"} (${deltaText}) · ${dst.oldAbbr} → ${dst.newAbbr}`;
    const line2 = dst.aboveHorizon
      ? `${dateStr} ${fmtHM(oldShift)}→${fmtHM(newShift)} · Az ${dst.azimuth.toFixed(0)}° Alt ${dst.altitude.toFixed(0)}°`
      : `${dateStr} ${fmtHM(oldShift)}→${fmtHM(newShift)} · Below horizon`;

    ctx.font = "700 10px 'Inter', system-ui, sans-serif";
    const w1 = ctx.measureText(line1).width;
    ctx.font = "500 9px 'JetBrains Mono', ui-monospace, monospace";
    const w2 = ctx.measureText(line2).width;
    const boxW = Math.max(w1, w2) + 18;
    const boxH = 34;

    const corners = [
      { key: "tl", bx: 8, by: 8, ax: 8 + boxW, ay: 8 + boxH },
      { key: "tr", bx: cssWidth - boxW - 8, by: 8, ax: cssWidth - boxW - 8, ay: 8 + boxH },
      { key: "bl", bx: 8, by: cssHeight - boxH - 8, ax: 8 + boxW, ay: cssHeight - boxH - 8 },
      {
        key: "br",
        bx: cssWidth - boxW - 8,
        by: cssHeight - boxH - 8,
        ax: cssWidth - boxW - 8,
        ay: cssHeight - boxH - 8,
      },
    ];

    const available = corners.filter((c) => {
      if (c.key === usedCorner) return false;
      if (bottomBannerActive && (c.key === "bl" || c.key === "br")) return false;
      return true;
    });

    available.sort(
      (a, b) =>
        Math.hypot(dxy.x - a.ax, dxy.y - a.ay) -
        Math.hypot(dxy.x - b.ax, dxy.y - b.ay)
    );
    const pick = available[0] || corners[0];

    // Subtle leader line to the DST marker
    ctx.beginPath();
    ctx.moveTo(dxy.x, dxy.y);
    ctx.lineTo(pick.ax, pick.ay);
    ctx.strokeStyle = "rgba(232, 121, 249, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    const isLightTheme = this.options.theme === "light";
    ctx.fillStyle = isLightTheme
      ? "rgba(253, 244, 255, 0.96)"
      : "rgba(24, 12, 38, 0.96)";
    ctx.strokeStyle = isLightTheme ? "#a21caf" : "#e879f9";
    ctx.lineWidth = 1.4;
    this._roundRect(ctx, pick.bx, pick.by, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = isLightTheme ? "#86198f" : "#f0abfc";
    ctx.font = "700 10px 'Inter', system-ui, sans-serif";
    ctx.fillText(line1, pick.bx + 9, pick.by + 5);
    ctx.fillStyle = isLightTheme ? "#1e293b" : "#e2e8f0";
    ctx.font = "500 9px 'JetBrains Mono', ui-monospace, monospace";
    ctx.fillText(line2, pick.bx + 9, pick.by + 19);
    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  exportPNG(filename = "moon-path-diagram.png") {
    const link = document.createElement("a");
    link.download = filename;
    link.href = this.canvas.toDataURL("image/png");
    link.click();
  }
}
