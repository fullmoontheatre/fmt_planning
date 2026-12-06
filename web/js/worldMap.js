/**
 * High-Detail Self-Contained SVG World Map (Natural Earth 110m Countries)
 *
 * Uses equirectangular SVG coordinates: x = lon + 180 (0..360), y = 90 - lat (0..180).
 * Zero external network/tile dependencies; razor-sharp vector coastlines and
 * country borders at any zoom level via SVG viewBox & non-scaling-stroke.
 *
 * Supports smooth animated zooming to any continent (when selecting a preset),
 * clicking the view badge to reset to the full World view, and clicking anywhere
 * on the map to pick coordinates.
 */

import { WORLD_COUNTRIES } from "./worldSvgPaths.js";

const SVG_NS = "http://www.w3.org/2000/svg";

// 2:1 aspect-ratio SVG viewBoxes { x, y, w, h, label } where x = lon+180, y = 90-lat
export const CONTINENT_BOUNDS = {
  world: {
    label: "World",
    x: 0,
    y: 0,
    w: 360,
    h: 180,
  },
  europe: {
    label: "Europe",
    x: 166, // lon -14
    y: 28,  // lat +62
    w: 56,  // lon +42
    h: 28,  // lat +34
  },
  north_america: {
    label: "North America",
    x: 12,
    y: 16,
    w: 120,
    h: 60,
  },
  south_america: {
    label: "South America",
    x: 72,
    y: 74,
    w: 144,
    h: 72,
  },
  africa: {
    label: "Africa",
    x: 132,
    y: 50,
    w: 156,
    h: 78,
  },
  asia: {
    label: "Asia",
    x: 204,
    y: 14,
    w: 156,
    h: 78,
  },
  oceania: {
    label: "Oceania",
    x: 284,
    y: 90,
    w: 96,
    h: 48,
  },
};

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export class WorldMiniMap {
  constructor(container, { onPickLocation, onSelectPreset } = {}) {
    this.container = container;
    this.onPickLocation = onPickLocation;
    this.onSelectPreset = onSelectPreset;

    this.location = { lat: 0, lon: 0, label: "" };
    this.presets = [];
    this.activeViewKey = "world";
    this.vb = { ...CONTINENT_BOUNDS.world };
    this._animFrame = null;

    this._buildDOM();
    this._bindEvents();
  }

  _buildDOM() {
    this.container.innerHTML = "";
    this.container.classList.add("world-map-svg-host");

    // Main SVG
    this.svg = createSvgEl("svg", {
      viewBox: "0 0 360 180",
      preserveAspectRatio: "xMidYMid meet",
      class: "world-svg",
      role: "img",
      "aria-label": "World map showing selected location",
    });

    // Defs: ocean gradient + gold marker glow
    const defs = createSvgEl("defs");
    const oceanGrad = createSvgEl("linearGradient", {
      id: "wmOceanGrad",
      x1: "0",
      y1: "0",
      x2: "0",
      y2: "1",
    });
    oceanGrad.appendChild(createSvgEl("stop", { offset: "0%", "stop-color": "#070f21" }));
    oceanGrad.appendChild(createSvgEl("stop", { offset: "50%", "stop-color": "#0b1731" }));
    oceanGrad.appendChild(createSvgEl("stop", { offset: "100%", "stop-color": "#060d1c" }));
    defs.appendChild(oceanGrad);

    const glowGrad = createSvgEl("radialGradient", { id: "wmGoldGlow" });
    glowGrad.appendChild(createSvgEl("stop", { offset: "0%", "stop-color": "#fde047", "stop-opacity": "0.9" }));
    glowGrad.appendChild(createSvgEl("stop", { offset: "45%", "stop-color": "#fbbf24", "stop-opacity": "0.35" }));
    glowGrad.appendChild(createSvgEl("stop", { offset: "100%", "stop-color": "#fbbf24", "stop-opacity": "0" }));
    defs.appendChild(glowGrad);
    this.svg.appendChild(defs);

    // Ocean rect
    this.svg.appendChild(
      createSvgEl("rect", { x: 0, y: 0, width: 360, height: 180, fill: "url(#wmOceanGrad)" })
    );

    // Graticule layer
    this.graticuleGroup = createSvgEl("g", { class: "wm-graticule" });
    this._buildGraticule();
    this.svg.appendChild(this.graticuleGroup);

    // Countries layer (177 Natural Earth polygons)
    this.countriesGroup = createSvgEl("g", { class: "wm-countries" });
    for (const c of WORLD_COUNTRIES) {
      const path = createSvgEl("path", {
        d: c.d,
        class: "wm-country",
        "data-name": c.n,
        "vector-effect": "non-scaling-stroke",
      });
      this.countriesGroup.appendChild(path);
    }
    this.svg.appendChild(this.countriesGroup);

    // Presets layer
    this.presetsGroup = createSvgEl("g", { class: "wm-presets" });
    this.svg.appendChild(this.presetsGroup);

    // Active marker layer (crosshairs + beacon)
    this.markerGroup = createSvgEl("g", {
      class: "wm-marker",
      "pointer-events": "none",
    });
    this.crossH = createSvgEl("line", {
      class: "wm-crosshair",
      "vector-effect": "non-scaling-stroke",
    });
    this.crossV = createSvgEl("line", {
      class: "wm-crosshair",
      "vector-effect": "non-scaling-stroke",
    });
    this.markerHalo = createSvgEl("circle", { fill: "url(#wmGoldGlow)" });
    this.markerRing = createSvgEl("circle", {
      fill: "none",
      stroke: "#fde047",
      "stroke-width": "1.6",
      "vector-effect": "non-scaling-stroke",
    });
    this.markerCore = createSvgEl("circle", { fill: "#fef9c3" });
    this.markerGroup.append(
      this.crossH,
      this.crossV,
      this.markerHalo,
      this.markerRing,
      this.markerCore
    );
    this.svg.appendChild(this.markerGroup);

    this.container.appendChild(this.svg);

    // Top-right view badge (click to reset to World)
    this.viewBadge = document.createElement("button");
    this.viewBadge.type = "button";
    this.viewBadge.className = "wm-view-badge";
    this.viewBadge.textContent = "World";
    this.container.appendChild(this.viewBadge);

    // Bottom-left hover coordinate pill
    this.coordPill = document.createElement("div");
    this.coordPill.className = "wm-coord-pill";
    this.coordPill.hidden = true;
    this.container.appendChild(this.coordPill);
  }

  _buildGraticule() {
    for (let lon = -150; lon <= 150; lon += 15) {
      const x = lon + 180;
      const isMajor = lon % 30 === 0;
      this.graticuleGroup.appendChild(
        createSvgEl("line", {
          x1: x,
          y1: 0,
          x2: x,
          y2: 180,
          class: lon === 0 ? "wm-grid-zero" : isMajor ? "wm-grid-major" : "wm-grid-minor",
          "vector-effect": "non-scaling-stroke",
        })
      );
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const y = 90 - lat;
      const isMajor = lat % 30 === 0;
      this.graticuleGroup.appendChild(
        createSvgEl("line", {
          x1: 0,
          y1: y,
          x2: 360,
          y2: y,
          class: lat === 0 ? "wm-grid-zero" : isMajor ? "wm-grid-major" : "wm-grid-minor",
          "vector-effect": "non-scaling-stroke",
        })
      );
    }
  }

  _bindEvents() {
    this.viewBadge.addEventListener("click", (e) => {
      e.stopPropagation();
      if (this.activeViewKey !== "world") {
        this.zoomTo("world", true);
      }
    });

    this.svg.addEventListener("mousemove", (e) => {
      const { lat, lon } = this._eventToLatLon(e);
      const presetLabel = e.target?.getAttribute?.("data-preset-label");
      const countryName = e.target?.getAttribute?.("data-name");
      const prefix = presetLabel
        ? `${presetLabel} · `
        : countryName
        ? `${countryName} · `
        : "";
      this.coordPill.textContent = `${prefix}${lat.toFixed(2)}°, ${lon.toFixed(2)}°`;
      this.coordPill.hidden = false;
    });

    this.svg.addEventListener("mouseleave", () => {
      this.coordPill.hidden = true;
    });

    this.svg.addEventListener("click", (e) => {
      const presetIdx = e.target?.getAttribute?.("data-preset-index");
      if (presetIdx !== null && presetIdx !== undefined && this.onSelectPreset) {
        const preset = this.presets[Number(presetIdx)];
        if (preset) {
          this.onSelectPreset(preset);
          return;
        }
      }
      if (!this.onPickLocation) return;
      const { lat, lon } = this._eventToLatLon(e);
      this.onPickLocation(lat, lon);
    });
  }

  _eventToLatLon(e) {
    const rect = this.svg.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const sx = this.vb.x + rx * this.vb.w;
    const sy = this.vb.y + ry * this.vb.h;
    return {
      lon: Math.max(-180, Math.min(180, sx - 180)),
      lat: Math.max(-90, Math.min(90, 90 - sy)),
    };
  }

  zoomTo(viewKey = "world", animate = true) {
    const target = CONTINENT_BOUNDS[viewKey] || CONTINENT_BOUNDS.world;
    this.activeViewKey = CONTINENT_BOUNDS[viewKey] ? viewKey : "world";

    if (this._animFrame) {
      cancelAnimationFrame(this._animFrame);
      this._animFrame = null;
    }

    if (!animate) {
      this.vb = { ...target };
      this.render();
      return;
    }

    const start = { ...this.vb };
    const duration = 380;
    const t0 = performance.now();

    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      this.vb = {
        label: target.label,
        x: start.x + (target.x - start.x) * ease,
        y: start.y + (target.y - start.y) * ease,
        w: start.w + (target.w - start.w) * ease,
        h: start.h + (target.h - start.h) * ease,
      };
      this.render();
      if (p < 1) {
        this._animFrame = requestAnimationFrame(step);
      } else {
        this._animFrame = null;
      }
    };
    this._animFrame = requestAnimationFrame(step);
  }

  setState({ location, presets, zoomView, animate = true }) {
    if (location) this.location = location;
    if (presets) this.presets = presets;

    if (zoomView) {
      this.zoomTo(zoomView, animate);
      return;
    }

    // If active location falls outside the zoomed continent, zoom out to World
    if (location && this.activeViewKey !== "world") {
      const b = CONTINENT_BOUNDS[this.activeViewKey];
      const sx = location.lon + 180;
      const sy = 90 - location.lat;
      const padX = b.w * 0.05;
      const padY = b.h * 0.05;
      if (
        sx < b.x + padX ||
        sx > b.x + b.w - padX ||
        sy < b.y + padY ||
        sy > b.y + b.h - padY
      ) {
        this.zoomTo("world", animate);
        return;
      }
    }

    this.render();
  }

  render() {
    const { x, y, w, h } = this.vb;
    this.svg.setAttribute(
      "viewBox",
      `${x.toFixed(3)} ${y.toFixed(3)} ${w.toFixed(3)} ${h.toFixed(3)}`
    );

    // Scale marker radii proportionally to viewBox width so they stay constant pixel size
    const unit = w / 340;

    // Update preset site dots (clear blue markers, clickable)
    while (this.presetsGroup.firstChild) {
      this.presetsGroup.removeChild(this.presetsGroup.firstChild);
    }
    this.presets.forEach((p, idx) => {
      const px = p.lon + 180;
      const py = 90 - p.lat;
      const dot = createSvgEl("circle", {
        cx: px.toFixed(3),
        cy: py.toFixed(3),
        r: (4.0 * unit).toFixed(3),
        fill: "#38bdf8",
        stroke: "#071022",
        "stroke-width": "1.2",
        class: "wm-preset-dot",
        "data-preset-index": String(idx),
        "data-preset-label": p.label,
        "vector-effect": "non-scaling-stroke",
      });
      const title = createSvgEl("title");
      title.textContent = p.label;
      dot.appendChild(title);
      this.presetsGroup.appendChild(dot);
    });

    // Update active location marker & crosshairs
    if (this.location) {
      const mx = this.location.lon + 180;
      const my = 90 - this.location.lat;

      this.crossH.setAttribute("x1", String(x));
      this.crossH.setAttribute("x2", String(x + w));
      this.crossH.setAttribute("y1", mx ? String(my) : String(my));
      this.crossH.setAttribute("y2", String(my));

      this.crossV.setAttribute("x1", String(mx));
      this.crossV.setAttribute("x2", String(mx));
      this.crossV.setAttribute("y1", String(y));
      this.crossV.setAttribute("y2", String(y + h));

      this.markerHalo.setAttribute("cx", String(mx));
      this.markerHalo.setAttribute("cy", String(my));
      this.markerHalo.setAttribute("r", (15 * unit).toFixed(3));

      this.markerRing.setAttribute("cx", String(mx));
      this.markerRing.setAttribute("cy", String(my));
      this.markerRing.setAttribute("r", (5.8 * unit).toFixed(3));

      this.markerCore.setAttribute("cx", String(mx));
      this.markerCore.setAttribute("cy", String(my));
      this.markerCore.setAttribute("r", (3.0 * unit).toFixed(3));
    }

    // Update top-right view badge
    const isZoomed = this.activeViewKey !== "world";
    this.viewBadge.textContent = isZoomed
      ? `${this.vb.label} · World ↺`
      : "World";
    this.viewBadge.classList.toggle("zoomed", isZoomed);
  }
}
