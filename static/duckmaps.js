(() => {
  "use strict";

  const TILE_SIZE = 256;
  const MIN_ZOOM = 0;
  const MAX_ZOOM = 20;
  const MAX_CACHE_TILES = 300;
  const MAX_PARENT_FALLBACK = 6;

  const $ = (id) => document.getElementById(id);

  // Elements
  const canvas = $("dmCanvas");
  const ctx = canvas.getContext("2d");
  const dmSidebar = $("dmSidebar");
  const dmSidebarToggleBtn = $("dmSidebarToggleBtn");
  const dmRefreshBtn = $("dmRefreshBtn");
  const dmThemeBtn = $("dmThemeBtn");
  const dmStoragePill = $("dmStoragePill");
  const dmSearchForm = $("dmSearchForm");
  const dmSearchInput = $("dmSearchInput");

  const dmTabMaps = $("dmTabMaps");
  const dmTabPins = $("dmTabPins");
  const dmPanelMaps = $("dmPanelMaps");
  const dmPanelPins = $("dmPanelPins");
  const dmMapsCount = $("dmMapsCount");
  const dmPinsCount = $("dmPinsCount");
  const dmMapsDirLabel = $("dmMapsDirLabel");
  const dmMapsSizeLabel = $("dmMapsSizeLabel");
  const dmMapList = $("dmMapList");
  const dmVectorNote = $("dmVectorNote");
  const dmPinList = $("dmPinList");
  const dmAddPinBtn = $("dmAddPinBtn");

  const dmPinModeBanner = $("dmPinModeBanner");
  const dmCancelPinModeBtn = $("dmCancelPinModeBtn");
  const dmSetupCard = $("dmSetupCard");
  const dmSetupPath = $("dmSetupPath");
  const dmDismissSetupBtn = $("dmDismissSetupBtn");

  const dmZoomInBtn = $("dmZoomInBtn");
  const dmZoomOutBtn = $("dmZoomOutBtn");
  const dmFitBoundsBtn = $("dmFitBoundsBtn");
  const dmDropPinToolBtn = $("dmDropPinToolBtn");
  const dmResetViewBtn = $("dmResetViewBtn");

  const dmPinPopover = $("dmPinPopover");
  const dmPopDot = $("dmPopDot");
  const dmPopName = $("dmPopName");
  const dmPopCoords = $("dmPopCoords");
  const dmPopNote = $("dmPopNote");
  const dmPopCloseBtn = $("dmPopCloseBtn");
  const dmPopEditBtn = $("dmPopEditBtn");
  const dmPopDeleteBtn = $("dmPopDeleteBtn");

  const dmScaleBar = $("dmScaleBar");
  const dmScaleLabel = $("dmScaleLabel");
  const dmZoomLabel = $("dmZoomLabel");
  const dmCoordLabel = $("dmCoordLabel");
  const dmAttribLabel = $("dmAttribLabel");

  const dmPinModal = $("dmPinModal");
  const dmPinModalTitle = $("dmPinModalTitle");
  const dmPinModalCloseBtn = $("dmPinModalCloseBtn");
  const dmPinForm = $("dmPinForm");
  const dmPinNameInput = $("dmPinNameInput");
  const dmPinLatInput = $("dmPinLatInput");
  const dmPinLonInput = $("dmPinLonInput");
  const dmPinNoteInput = $("dmPinNoteInput");
  const dmColorRow = $("dmColorRow");
  const dmPinCancelBtn = $("dmPinCancelBtn");
  const dmToast = $("dmToast");

  // State
  let maps = [];
  let mapsDir = "maps/";
  let activeMap = null;
  let pins = [];
  let selectedPinId = null;
  let editingPinId = null;
  let selectedPinColor = "#2563eb";
  let pinMode = false;
  let setupDismissed = false;
  let mapsReqId = 0;
  let savingPin = false;

  // View state (Web Mercator center lat/lon + fractional zoom)
  let viewLat = 20.0;
  let viewLon = 0.0;
  let viewZoom = 2.0;
  let animState = null;

  // Interaction state
  let width = 0;
  let height = 0;
  let dpr = 1;
  let renderQueued = false;
  let isDragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragLastX = 0;
  let dragLastY = 0;
  let lastCursorLat = 0;
  let lastCursorLon = 0;
  let activePointers = new Map();
  let lastPinchDist = 0;

  // Tile cache: key -> { img, status: 'loading'|'loaded'|'empty', lastUsed }
  const tileCache = new Map();
  let tileUseCounter = 0;
  let toastTimer = null;

  // ---- Utilities ----
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg) {
    dmToast.textContent = msg;
    dmToast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dmToast.classList.add("hidden"), 2600);
  }

  function clampLat(lat) {
    return Math.max(-85.05112878, Math.min(85.05112878, lat));
  }

  function wrapLon(lon) {
    let l = ((lon + 180) % 360 + 360) % 360 - 180;
    return l;
  }

  function worldSize(z) {
    return TILE_SIZE * Math.pow(2, z);
  }

  function latLonToWorld(lat, lon, z) {
    const scale = worldSize(z);
    const x = ((lon + 180) / 360) * scale;
    const rad = (clampLat(lat) * Math.PI) / 180;
    const y = (0.5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI)) * scale;
    return { x, y };
  }

  function worldToLatLon(wx, wy, z) {
    const scale = worldSize(z);
    const lon = (wx / scale) * 360 - 180;
    const n = Math.PI - (2 * Math.PI * wy) / scale;
    const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return { lat: clampLat(lat), lon: wrapLon(lon) };
  }

  function screenToLatLon(sx, sy) {
    const center = latLonToWorld(viewLat, viewLon, viewZoom);
    const wx = center.x + (sx - width / 2);
    const wy = center.y + (sy - height / 2);
    return worldToLatLon(wx, wy, viewZoom);
  }

  function latLonToScreen(lat, lon) {
    const center = latLonToWorld(viewLat, viewLon, viewZoom);
    const pt = latLonToWorld(lat, lon, viewZoom);
    const scale = worldSize(viewZoom);
    let dx = pt.x - center.x;
    if (dx > scale / 2) dx -= scale;
    if (dx < -scale / 2) dx += scale;
    return { x: width / 2 + dx, y: height / 2 + (pt.y - center.y) };
  }

  function parseCoords(text) {
    const m = String(text || "").trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    const lat = parseFloat(m[1]);
    const lon = parseFloat(m[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    return { lat, lon };
  }

  // ---- Theme ----
  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    dmThemeBtn.textContent = t === "dark" ? "☀️" : "🌙";
    scheduleRender();
  }

  async function initTheme() {
    try {
      const res = await fetch("/api/config");
      if (res.ok) {
        const data = await res.json();
        applyTheme(data?.config?.theme || "light");
        return;
      }
    } catch (_) {}
    applyTheme("light");
  }

  async function toggleTheme() {
    const prev = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = prev === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (_) {
      applyTheme(prev);
      showToast("Could not save theme preference.");
    }
  }

  // ---- Tile Cache ----
  function getTileEntry(mapObj, z, x, y) {
    const key = `${mapObj.id}:${z}:${x}:${y}`;
    let entry = tileCache.get(key);
    if (entry) {
      entry.lastUsed = ++tileUseCounter;
      return entry;
    }

    if (tileCache.size >= MAX_CACHE_TILES) {
      let oldestKey = null;
      let oldestUse = Infinity;
      for (const [k, v] of tileCache.entries()) {
        if (v.lastUsed < oldestUse) {
          oldestUse = v.lastUsed;
          oldestKey = k;
        }
      }
      if (oldestKey) tileCache.delete(oldestKey);
    }

    entry = { img: null, status: "loading", lastUsed: ++tileUseCounter };
    tileCache.set(key, entry);

    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      entry.img = img;
      entry.status = "loaded";
      scheduleRender();
    };
    img.onerror = () => {
      entry.status = "empty";
    };
    img.src = mapObj.tile_url
      .replace("{z}", String(z))
      .replace("{x}", String(x))
      .replace("{y}", String(y));
    return entry;
  }

  // ---- Rendering ----
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      render();
    });
  }

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    scheduleRender();
  }

  function getCssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function drawGraticule() {
    let step = 30;
    if (viewZoom >= 4) step = 10;
    if (viewZoom >= 6) step = 5;
    if (viewZoom >= 8) step = 1;
    if (viewZoom >= 10) step = 0.5;
    if (viewZoom >= 12) step = 0.1;
    if (viewZoom >= 14) step = 0.05;
    if (viewZoom >= 16) step = 0.01;

    const topLeft = screenToLatLon(0, 0);
    const botRight = screenToLatLon(width, height);
    const minorColor = getCssVar("--grid-minor");
    const majorColor = getCssVar("--grid-major");
    const axisColor = getCssVar("--grid-axis");
    const labelColor = getCssVar("--grid-label");

    const minLat = Math.max(-85, Math.floor(Math.min(topLeft.lat, botRight.lat) / step) * step);
    const maxLat = Math.min(85, Math.ceil(Math.max(topLeft.lat, botRight.lat) / step) * step);

    ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";

    // Latitude lines
    for (let lat = minLat; lat <= maxLat + step * 0.01; lat += step) {
      const rLat = Math.round(lat * 10000) / 10000;
      const pt = latLonToScreen(rLat, viewLon);
      if (pt.y < -2 || pt.y > height + 2) continue;
      ctx.beginPath();
      ctx.strokeStyle = Math.abs(rLat) < 1e-6 ? axisColor : (Math.abs(rLat % (step * 2)) < 1e-6 ? majorColor : minorColor);
      ctx.lineWidth = Math.abs(rLat) < 1e-6 ? 1.5 : 1;
      ctx.moveTo(0, pt.y);
      ctx.lineTo(width, pt.y);
      ctx.stroke();

      ctx.fillStyle = labelColor;
      const lbl = `${Math.abs(rLat).toFixed(step < 1 ? 2 : 0)}°${rLat === 0 ? "" : rLat > 0 ? "N" : "S"}`;
      ctx.fillText(lbl, 8, pt.y - 3);
    }

    // Longitude lines relative to center
    const center = latLonToWorld(viewLat, viewLon, viewZoom);
    const spanDeg = (width / worldSize(viewZoom)) * 360;
    const startLon = Math.floor((viewLon - spanDeg / 2 - step) / step) * step;
    const endLon = Math.ceil((viewLon + spanDeg / 2 + step) / step) * step;

    ctx.textBaseline = "top";
    for (let lon = startLon; lon <= endLon + step * 0.01; lon += step) {
      const rLon = Math.round(lon * 10000) / 10000;
      const wpt = latLonToWorld(0, rLon, viewZoom);
      const sx = width / 2 + (wpt.x - center.x);
      if (sx < -2 || sx > width + 2) continue;
      const wWrapped = Math.round(wrapLon(rLon) * 10000) / 10000;
      ctx.beginPath();
      ctx.strokeStyle = Math.abs(wWrapped) < 1e-6 ? axisColor : (Math.abs(wWrapped % (step * 2)) < 1e-6 ? majorColor : minorColor);
      ctx.lineWidth = Math.abs(wWrapped) < 1e-6 ? 1.5 : 1;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();

      ctx.fillStyle = labelColor;
      const lbl = `${Math.abs(wWrapped).toFixed(step < 1 ? 2 : 0)}°${wWrapped === 0 ? "" : wWrapped > 0 ? "E" : "W"}`;
      ctx.fillText(lbl, sx + 4, 8);
    }
  }

  function drawTiles(mapObj) {
    if (!mapObj || mapObj.is_vector) return;
    const minZ = Number.isFinite(mapObj.minzoom) ? mapObj.minzoom : 0;
    const maxZ = Number.isFinite(mapObj.maxzoom) ? mapObj.maxzoom : MAX_ZOOM;
    if (viewZoom < minZ - 2) {
      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
      const msg = `Zoom in to z${minZ}+ to view "${mapObj.title}" tiles`;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      const tw = ctx.measureText(msg).width;
      const bw = tw + 24;
      const bh = 32;
      ctx.beginPath();
      ctx.roundRect((width - bw) / 2, height - 92, bw, bh, 999);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(msg, width / 2, height - 76);
      ctx.restore();
      return;
    }

    const targetZ = Math.max(0, Math.min(MAX_ZOOM, Math.round(viewZoom)));
    const tileZ = Math.max(minZ, Math.min(maxZ, targetZ));
    const scale = Math.pow(2, viewZoom - tileZ);
    const drawSize = TILE_SIZE * scale;
    const numTiles = Math.pow(2, tileZ);

    const centerWorld = latLonToWorld(viewLat, viewLon, tileZ);
    const halfW = width / (2 * scale);
    const halfH = height / (2 * scale);

    let startX = Math.floor((centerWorld.x - halfW) / TILE_SIZE);
    let endX = Math.floor((centerWorld.x + halfW) / TILE_SIZE);
    let startY = Math.max(0, Math.floor((centerWorld.y - halfH) / TILE_SIZE));
    let endY = Math.min(numTiles - 1, Math.floor((centerWorld.y + halfH) / TILE_SIZE));

    // Clamp to map bounds if known to avoid requesting out-of-bounds tiles
    if (Array.isArray(mapObj.bounds) && mapObj.bounds.length === 4) {
      const [w, s, e, n] = mapObj.bounds;
      const pNW = latLonToWorld(n, w, tileZ);
      const pSE = latLonToWorld(s, e, tileZ);
      const bMinX = Math.floor(Math.min(pNW.x, pSE.x) / TILE_SIZE);
      const bMaxX = Math.floor(Math.max(pNW.x, pSE.x) / TILE_SIZE);
      const bMinY = Math.max(0, Math.floor(Math.min(pNW.y, pSE.y) / TILE_SIZE));
      const bMaxY = Math.min(numTiles - 1, Math.floor(Math.max(pNW.y, pSE.y) / TILE_SIZE));
      startY = Math.max(startY, bMinY);
      endY = Math.min(endY, bMaxY);
      if (endX - startX < numTiles) {
        startX = Math.max(startX, bMinX);
        endX = Math.min(endX, bMaxX);
      }
    }

    // Hard safety cap so extreme zoom/viewport combinations can never freeze the browser
    const MAX_TILES_PER_FRAME = 144;
    if ((endX - startX + 1) * (endY - startY + 1) > MAX_TILES_PER_FRAME) {
      return;
    }

    ctx.imageSmoothingEnabled = true;

    for (let ty = startY; ty <= endY; ty++) {
      for (let tx = startX; tx <= endX; tx++) {
        const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
        const dx = width / 2 + (tx * TILE_SIZE - centerWorld.x) * scale;
        const dy = height / 2 + (ty * TILE_SIZE - centerWorld.y) * scale;

        const entry = getTileEntry(mapObj, tileZ, wrappedX, ty);
        if (entry.status === "loaded" && entry.img) {
          ctx.drawImage(entry.img, dx, dy, drawSize + 0.5, drawSize + 0.5);
          continue;
        }

        // Parent tile fallback to avoid flashes while loading
        for (let dz = 1; dz <= MAX_PARENT_FALLBACK; dz++) {
          const pz = tileZ - dz;
          if (pz < mapObj.minzoom) break;
          const factor = 1 << dz;
          const px = Math.floor(wrappedX / factor);
          const py = Math.floor(ty / factor);
          const pKey = `${mapObj.id}:${pz}:${px}:${py}`;
          const pEntry = tileCache.get(pKey);
          if (pEntry && pEntry.status === "loaded" && pEntry.img) {
            const subW = TILE_SIZE / factor;
            const sx = (wrappedX - px * factor) * subW;
            const sy = (ty - py * factor) * subW;
            ctx.drawImage(pEntry.img, sx, sy, subW, subW, dx, dy, drawSize + 0.5, drawSize + 0.5);
            break;
          }
        }
      }
    }
  }

  function drawPins() {
    for (const pin of pins) {
      const pt = latLonToScreen(pin.lat, pin.lon);
      if (pt.x < -30 || pt.x > width + 30 || pt.y < -40 || pt.y > height + 30) continue;
      const isSelected = pin.id === selectedPinId;
      const r = isSelected ? 11 : 8;

      ctx.save();
      ctx.translate(pt.x, pt.y);

      // Shadow
      ctx.beginPath();
      ctx.ellipse(0, 2, 6, 3, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fill();

      // Teardrop pin
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-r * 1.25, -r * 1.1, -r * 1.15, -r * 2.5, 0, -r * 2.65);
      ctx.bezierCurveTo(r * 1.15, -r * 2.5, r * 1.25, -r * 1.1, 0, 0);
      ctx.closePath();
      ctx.fillStyle = pin.color || "#2563eb";
      ctx.fill();
      ctx.lineWidth = isSelected ? 2.5 : 1.8;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      // Inner white dot
      ctx.beginPath();
      ctx.arc(0, -r * 1.65, r * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();

      // Label pill
      ctx.font = "700 11px system-ui, -apple-system, Segoe UI, sans-serif";
      const tw = ctx.measureText(pin.name).width;
      const lx = -tw / 2 - 5;
      const ly = 5;
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.beginPath();
      ctx.roundRect(lx, ly, tw + 10, 18, 5);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pin.name, 0, ly + 9);

      ctx.restore();
    }
  }

  function updateHud() {
    dmZoomLabel.textContent = `z${viewZoom.toFixed(1)}`;
    dmCoordLabel.textContent = `${lastCursorLat.toFixed(4)}, ${lastCursorLon.toFixed(4)}`;

    // Scale bar calculation (meters per pixel at current latitude)
    const metersPerPx = (156543.03392 * Math.cos((viewLat * Math.PI) / 180)) / Math.pow(2, viewZoom);
    const maxPx = 110;
    const rawMeters = Math.max(1, metersPerPx * maxPx);
    const pow10 = Math.pow(10, Math.floor(Math.log10(rawMeters)));
    const norm = rawMeters / pow10;
    const niceMult = norm >= 5 ? 5 : norm >= 2 ? 2 : 1;
    const niceMeters = niceMult * pow10;
    const barPx = Math.max(24, Math.min(130, niceMeters / metersPerPx));
    dmScaleBar.style.width = `${Math.round(barPx)}px`;
    dmScaleLabel.textContent = niceMeters >= 1000 ? `${(niceMeters / 1000).toFixed(niceMeters >= 10000 ? 0 : 1)} km` : `${Math.round(niceMeters)} m`;
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = getCssVar("--canvas-bg");
    ctx.fillRect(0, 0, width, height);

    drawGraticule();
    if (activeMap) drawTiles(activeMap);
    drawPins();
    updateHud();
  }

  // ---- Animation ----
  function flyTo(lat, lon, zoom, duration = 380) {
    const startLat = viewLat;
    const startLon = viewLon;
    const startZoom = viewZoom;
    let dLon = lon - startLon;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    const targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
    const t0 = performance.now();
    const token = {};
    animState = token;

    function step(now) {
      if (animState !== token) return;
      const t = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      viewLat = clampLat(startLat + (lat - startLat) * ease);
      viewLon = wrapLon(startLon + dLon * ease);
      viewZoom = startZoom + (targetZoom - startZoom) * ease;
      scheduleRender();
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        animState = null;
      }
    }
    requestAnimationFrame(step);
  }

  function zoomAt(screenX, screenY, deltaZ) {
    animState = null;
    const before = screenToLatLon(screenX, screenY);
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, viewZoom + deltaZ));
    if (Math.abs(nextZoom - viewZoom) < 1e-6) return;
    viewZoom = nextZoom;
    const afterPt = latLonToWorld(before.lat, before.lon, viewZoom);
    const newCenterX = afterPt.x - (screenX - width / 2);
    const newCenterY = afterPt.y - (screenY - height / 2);
    const newCenter = worldToLatLon(newCenterX, newCenterY, viewZoom);
    viewLat = newCenter.lat;
    viewLon = newCenter.lon;
    scheduleRender();
  }

  function fitMapBounds(mapObj) {
    if (!mapObj) {
      flyTo(20, 0, 2);
      return;
    }
    if (Array.isArray(mapObj.bounds) && mapObj.bounds.length === 4) {
      const [w, s, e, n] = mapObj.bounds;
      const cLat = (n + s) / 2;
      const cLon = (w + e) / 2;
      let z = mapObj.minzoom ?? 2;
      for (let testZ = Math.min(MAX_ZOOM, mapObj.maxzoom ?? 16); testZ >= 0; testZ--) {
        const p1 = latLonToWorld(n, w, testZ);
        const p2 = latLonToWorld(s, e, testZ);
        if (Math.abs(p2.x - p1.x) <= width * 0.85 && Math.abs(p2.y - p1.y) <= height * 0.85) {
          z = testZ;
          break;
        }
      }
      flyTo(cLat, cLon, z);
      return;
    }
    if (Array.isArray(mapObj.center) && mapObj.center.length >= 2) {
      flyTo(mapObj.center[0], mapObj.center[1], mapObj.center[2] ?? mapObj.minzoom ?? 4);
    }
  }

  let lastMapQuery = "";

  // ---- Data Loading ----
  async function loadMaps(query = "") {
    lastMapQuery = (query || "").trim();
    const reqId = ++mapsReqId;
    try {
      const url = query ? `/api/maps?q=${encodeURIComponent(query)}` : "/api/maps";
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (reqId !== mapsReqId) return;
      maps = Array.isArray(data.maps) ? data.maps : [];
      mapsDir = data.maps_dir || "maps/";
      dmMapsDirLabel.textContent = mapsDir;
      dmMapsDirLabel.title = mapsDir;
      dmSetupPath.textContent = mapsDir;
      const st = data.storage || {};
      const totalMaps = st.total_maps ?? maps.length;
      dmMapsCount.textContent = String(totalMaps);
      dmMapsSizeLabel.textContent = st.total_size_label || "0 B";
      dmStoragePill.textContent = `${totalMaps} map${totalMaps === 1 ? "" : "s"} · ${st.total_size_label || "0 B"}`;

      const hasVector = maps.some((m) => m.is_vector);
      dmVectorNote.classList.toggle("hidden", !hasVector);

      const hasRaster = maps.some((m) => !m.is_vector);
      if (!lastMapQuery) {
        dmSetupCard.classList.toggle("hidden", hasRaster || setupDismissed);
      }

      renderMapList();
      if (!activeMap && hasRaster) {
        const firstRaster = maps.find((m) => !m.is_vector);
        if (firstRaster) selectMap(firstRaster, (firstRaster.minzoom ?? 0) > viewZoom + 2);
      } else if (activeMap && !query) {
        const still = maps.find((m) => m.id === activeMap.id);
        activeMap = still || null;
        if (!activeMap && hasRaster) {
          const nextRaster = maps.find((m) => !m.is_vector);
          selectMap(nextRaster, (nextRaster.minzoom ?? 0) > viewZoom + 2);
        } else if (!activeMap) {
          dmAttribLabel.classList.add("hidden");
        }
      }
      scheduleRender();
    } catch (err) {
      showToast("Could not load offline maps.");
    }
  }

  function selectMap(mapObj, shouldFly = true) {
    activeMap = mapObj || null;
    if (activeMap && activeMap.attribution) {
      dmAttribLabel.textContent = activeMap.attribution.replace(/<[^>]+>/g, "").trim();
      dmAttribLabel.classList.remove("hidden");
    } else {
      dmAttribLabel.classList.add("hidden");
    }
    renderMapList();
    if (shouldFly && activeMap) {
      fitMapBounds(activeMap);
    }
    scheduleRender();
  }

  function renderMapList() {
    if (!maps.length) {
      dmMapList.innerHTML = lastMapQuery
        ? `<div class="dm-empty-list">No maps match <strong>${escapeHtml(lastMapQuery)}</strong>.</div>`
        : `<div class="dm-empty-list">No maps found in <strong>${escapeHtml(mapsDir)}</strong>.<br>Add <code>.mbtiles</code> or <code>{z}/{x}/{y}.png</code> folders and press ↻.</div>`;
      return;
    }
    dmMapList.innerHTML = maps
      .map((m) => {
        const isActive = activeMap && activeMap.id === m.id;
        const badgeCls = m.is_vector ? "vector" : m.kind;
        const badgeText = m.is_vector ? "VECTOR PBF" : m.type_label;
        return `
          <button type="button" class="dm-item-card ${isActive ? "active" : ""} ${m.is_vector ? "vector-warn" : ""}" data-map-id="${escapeHtml(m.id)}">
            <div class="dm-item-top">
              <span class="dm-item-title">${escapeHtml(m.title)}</span>
              <span class="dm-type-badge ${badgeCls}">${escapeHtml(badgeText)}</span>
            </div>
            <div class="dm-item-sub">${escapeHtml((m.format || "").toUpperCase())} · z${m.minzoom}–${m.maxzoom} · ${Number(m.tile_count || 0).toLocaleString()} tiles · ${escapeHtml(m.size_label || "")}</div>
          </button>
        `;
      })
      .join("");

    dmMapList.querySelectorAll("[data-map-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = maps.find((item) => item.id === btn.dataset.mapId);
        if (!m) return;
        if (m.is_vector) {
          showToast("Vector .pbf MBTiles are not yet supported — use raster PNG/JPG/WebP tiles.");
          return;
        }
        selectMap(m, true);
      });
    });
  }

  async function loadPins() {
    try {
      const res = await fetch("/api/maps/pins");
      if (!res.ok) return;
      const data = await res.json();
      pins = Array.isArray(data.pins) ? data.pins : [];
      dmPinsCount.textContent = String(pins.length);
      renderPinList();
      scheduleRender();
    } catch (_) {}
  }

  let dmLibFilter = "all";
  function syncPinEngageButtons() {
    const likeBtn = document.getElementById("dmPopLikeBtn");
    const saveBtn = document.getElementById("dmPopSaveBtn");
    if (!selectedPinId || !window.MallardsAppAccount) return;
    const liked = window.MallardsAppAccount.isLiked(selectedPinId);
    const saved = window.MallardsAppAccount.isSaved(selectedPinId);
    if (likeBtn) {
      likeBtn.classList.toggle("active", liked);
      likeBtn.innerHTML = `👍 <span>${liked ? "Liked" : "Like"}</span>`;
    }
    if (saveBtn) {
      saveBtn.classList.toggle("active", saved);
      saveBtn.innerHTML = `🔖 <span>${saved ? "Saved" : "Save"}</span>`;
    }
  }

  function renderPinList() {
    let list = pins;
    if (window.MallardsAppAccount) {
      if (dmLibFilter === "liked") list = list.filter((p) => window.MallardsAppAccount.isLiked(p.id));
      else if (dmLibFilter === "saved") list = list.filter((p) => window.MallardsAppAccount.isSaved(p.id));
    }
    if (!list.length) {
      dmPinList.innerHTML = `<div class="dm-empty-list">${pins.length ? "No matching pins in this filter." : "No pins saved yet.<br>Click <strong>+ Drop Pin Mode</strong> or right-click anywhere on the map to add one."}</div>`;
      return;
    }
    dmPinList.innerHTML = list
      .map((p) => {
        const isSel = p.id === selectedPinId;
        return `
          <button type="button" class="dm-item-card ${isSel ? "active" : ""}" data-pin-id="${escapeHtml(p.id)}">
            <div class="dm-item-top">
              <span class="dm-item-title">
                <span class="dm-pin-dot" style="background:${escapeHtml(p.color || "#2563eb")}"></span>
                ${escapeHtml(p.name)}
              </span>
            </div>
            <div class="dm-item-sub">${Number(p.lat).toFixed(4)}, ${Number(p.lon).toFixed(4)}${p.note ? " · " + escapeHtml(p.note) : ""}</div>
          </button>
        `;
      })
      .join("");

    dmPinList.querySelectorAll("[data-pin-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = pins.find((item) => item.id === btn.dataset.pinId);
        if (!p) return;
        selectPin(p, true);
      });
    });
  }

  function selectPin(pin, shouldFly = false) {
    if (!pin) {
      selectedPinId = null;
      dmPinPopover.classList.add("hidden");
      renderPinList();
      scheduleRender();
      return;
    }
    selectedPinId = pin.id;
    dmPopDot.style.background = pin.color || "#2563eb";
    dmPopName.textContent = pin.name;
    syncPinEngageButtons();
    dmPopCoords.textContent = `${Number(pin.lat).toFixed(5)}, ${Number(pin.lon).toFixed(5)}`;
    dmPopNote.textContent = pin.note || "";
    dmPopNote.classList.toggle("hidden", !pin.note);
    dmPinPopover.classList.remove("hidden");
    renderPinList();
    if (shouldFly) {
      flyTo(pin.lat, pin.lon, pin.zoom ?? Math.max(viewZoom, 10));
    } else {
      scheduleRender();
    }
  }

  function setPinMode(enabled) {
    pinMode = enabled;
    canvas.classList.toggle("pin-mode", pinMode);
    dmPinModeBanner.classList.toggle("hidden", !pinMode);
    dmDropPinToolBtn.classList.toggle("active", pinMode);
  }

  function setPinColorUI(color) {
    selectedPinColor = color;
    dmColorRow.querySelectorAll(".dm-color-swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.color.toLowerCase() === color.toLowerCase());
    });
  }

  function openPinModal({ id = null, name = "", lat = viewLat, lon = viewLon, note = "", color = "#2563eb" } = {}) {
    editingPinId = id;
    dmPinModalTitle.textContent = id ? "Edit Pin" : "Add Pin";
    dmPinNameInput.value = name;
    dmPinLatInput.value = Math.max(-85.0511, Math.min(85.0511, Number(lat))).toFixed(5);
    dmPinLonInput.value = Number(lon).toFixed(5);
    dmPinNoteInput.value = note;
    setPinColorUI(color);
    dmPinModal.classList.remove("hidden");
    setTimeout(() => dmPinNameInput.focus(), 20);
  }

  function closePinModal() {
    dmPinModal.classList.add("hidden");
    editingPinId = null;
  }

  async function savePinForm(e) {
    e.preventDefault();
    if (savingPin) return;
    savingPin = true;
    const submitBtn = dmPinForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    const existingPin = editingPinId ? pins.find((p) => p.id === editingPinId) : null;
    const payload = {
      id: editingPinId || undefined,
      name: dmPinNameInput.value.trim(),
      lat: parseFloat(dmPinLatInput.value),
      lon: parseFloat(dmPinLonInput.value),
      note: dmPinNoteInput.value.trim(),
      color: selectedPinColor,
      zoom: existingPin && existingPin.zoom != null ? existingPin.zoom : viewZoom,
    };
    try {
      const res = await fetch("/api/maps/pins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data?.error || "Could not save pin.");
        return;
      }
      pins = Array.isArray(data.pins) ? data.pins : pins;
      dmPinsCount.textContent = String(pins.length);
      closePinModal();
      selectPin(data.pin, false);
      showToast(`Saved pin "${data.pin.name}".`);
    } catch (_) {
      showToast("Could not save pin.");
    } finally {
      savingPin = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function deleteSelectedPin() {
    if (!selectedPinId) return;
    const target = pins.find((p) => p.id === selectedPinId);
    try {
      const res = await fetch(`/api/maps/pins/${encodeURIComponent(selectedPinId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        showToast("Could not delete pin.");
        return;
      }
      const data = await res.json();
      pins = Array.isArray(data.pins) ? data.pins : pins.filter((p) => p.id !== selectedPinId);
      dmPinsCount.textContent = String(pins.length);
      selectPin(null);
      showToast(target ? `Deleted "${target.name}".` : "Pin deleted.");
    } catch (_) {
      showToast("Could not delete pin.");
    }
  }

  function findPinAtScreen(sx, sy) {
    for (let i = pins.length - 1; i >= 0; i--) {
      const p = pins[i];
      const pt = latLonToScreen(p.lat, p.lon);
      const dx = sx - pt.x;
      const dy = sy - (pt.y - 14);
      if (dx * dx + dy * dy <= 18 * 18) return p;
    }
    return null;
  }

  // ---- Tabs ----
  function switchTab(tab) {
    const isMaps = tab === "maps";
    dmTabMaps.classList.toggle("active", isMaps);
    dmTabMaps.setAttribute("aria-selected", String(isMaps));
    dmTabPins.classList.toggle("active", !isMaps);
    dmTabPins.setAttribute("aria-selected", String(!isMaps));
    dmPanelMaps.classList.toggle("hidden", !isMaps);
    dmPanelPins.classList.toggle("hidden", isMaps);
  }

  // ---- Pointer Events ----
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 2) return;
    animState = null;
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (activePointers.size === 1) {
      isDragging = true;
      dragMoved = false;
      dragStartX = dragLastX = e.offsetX;
      dragStartY = dragLastY = e.offsetY;
      canvas.classList.add("dragging");
    } else if (activePointers.size === 2) {
      dragMoved = true;
      const pts = [...activePointers.values()];
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const ll = screenToLatLon(e.offsetX, e.offsetY);
    lastCursorLat = ll.lat;
    lastCursorLon = ll.lon;

    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    }

    if (activePointers.size === 2) {
      dragMoved = true;
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (lastPinchDist > 0 && dist > 0) {
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        zoomAt(midX, midY, Math.log2(dist / lastPinchDist));
      }
      lastPinchDist = dist;
      return;
    }

    if (isDragging) {
      const dx = e.offsetX - dragLastX;
      const dy = e.offsetY - dragLastY;
      if (Math.hypot(e.offsetX - dragStartX, e.offsetY - dragStartY) > 4) {
        dragMoved = true;
      }
      dragLastX = e.offsetX;
      dragLastY = e.offsetY;
      const center = latLonToWorld(viewLat, viewLon, viewZoom);
      const next = worldToLatLon(center.x - dx, center.y - dy, viewZoom);
      viewLat = next.lat;
      viewLon = next.lon;
      scheduleRender();
    } else {
      updateHud();
    }
  });

  function endPointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = 0;
    if (activePointers.size === 1) {
      const [remaining] = activePointers.values();
      dragLastX = remaining.x;
      dragLastY = remaining.y;
    }
    if (isDragging && activePointers.size === 0) {
      isDragging = false;
      canvas.classList.remove("dragging");
      if (e.type === "pointerup" && !dragMoved) {
        if (pinMode) {
          const ll = screenToLatLon(e.offsetX, e.offsetY);
          setPinMode(false);
          openPinModal({ lat: ll.lat, lon: ll.lon });
        } else {
          const hit = findPinAtScreen(e.offsetX, e.offsetY);
          if (hit) selectPin(hit, false);
          else selectPin(null);
        }
      }
    }
  }

  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const delta = -Math.sign(e.deltaY) * (Math.abs(e.deltaY) > 40 ? 0.65 : 0.35);
      zoomAt(e.offsetX, e.offsetY, delta);
    },
    { passive: false }
  );

  canvas.addEventListener("dblclick", (e) => {
    e.preventDefault();
    zoomAt(e.offsetX, e.offsetY, 1.0);
  });

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const ll = screenToLatLon(e.offsetX, e.offsetY);
    openPinModal({ lat: ll.lat, lon: ll.lon });
  });

  // ---- Controls & UI Events ----
  dmSidebarToggleBtn.addEventListener("click", () => {
    dmSidebar.classList.toggle("collapsed");
    setTimeout(resizeCanvas, 20);
  });
  dmRefreshBtn.addEventListener("click", async () => {
    tileCache.clear();
    await loadMaps(dmSearchInput.value.trim());
    await loadPins();
    showToast("Maps folder rescanned.");
  });
  dmThemeBtn.addEventListener("click", toggleTheme);

  dmTabMaps.addEventListener("click", () => switchTab("maps"));
  dmTabPins.addEventListener("click", () => switchTab("pins"));

  dmZoomInBtn.addEventListener("click", () => zoomAt(width / 2, height / 2, 1));
  dmZoomOutBtn.addEventListener("click", () => zoomAt(width / 2, height / 2, -1));
  dmFitBoundsBtn.addEventListener("click", () => fitMapBounds(activeMap));
  dmResetViewBtn.addEventListener("click", () => flyTo(20, 0, 2));
  dmDropPinToolBtn.addEventListener("click", () => setPinMode(!pinMode));
  dmAddPinBtn.addEventListener("click", () => setPinMode(true));
  dmCancelPinModeBtn.addEventListener("click", () => setPinMode(false));
  dmDismissSetupBtn.addEventListener("click", () => {
    setupDismissed = true;
    dmSetupCard.classList.add("hidden");
  });

  dmPopCloseBtn.addEventListener("click", () => selectPin(null));
  dmPopEditBtn.addEventListener("click", () => {
    const p = pins.find((item) => item.id === selectedPinId);
    if (p) openPinModal(p);
  });
  dmPopDeleteBtn.addEventListener("click", deleteSelectedPin);

  dmPinModalCloseBtn.addEventListener("click", closePinModal);
  dmPinCancelBtn.addEventListener("click", closePinModal);
  dmPinModal.addEventListener("click", (e) => {
    if (e.target === dmPinModal) closePinModal();
  });
  dmPinForm.addEventListener("submit", savePinForm);
  dmColorRow.querySelectorAll(".dm-color-swatch").forEach((sw) => {
    sw.addEventListener("click", () => setPinColorUI(sw.dataset.color));
  });

  dmSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = dmSearchInput.value.trim();
    const coords = parseCoords(raw);
    if (coords) {
      flyTo(coords.lat, coords.lon, Math.max(viewZoom, 10));
      showToast(`Jumped to ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`);
      return;
    }
    const low = raw.toLowerCase();
    const isPinsTab = dmTabPins && dmTabPins.classList.contains("active");
    const matchedPin = raw && isPinsTab
      ? pins.find((p) => p.name.toLowerCase().includes(low))
      : raw
        ? pins.find((p) => p.name.toLowerCase() === low)
        : null;
    if (matchedPin) {
      switchTab("pins");
      selectPin(matchedPin, true);
      return;
    }
    switchTab("maps");
    loadMaps(raw);
  });

  window.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea") {
      if (e.key === "Escape") {
        closePinModal();
        document.activeElement.blur();
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      setPinMode(false);
      closePinModal();
      selectPin(null);
    } else if (e.key === "/") {
      e.preventDefault();
      dmSearchInput.focus();
    } else if (e.key === "+" || e.key === "=") {
      zoomAt(width / 2, height / 2, 0.75);
    } else if (e.key === "-" || e.key === "_") {
      zoomAt(width / 2, height / 2, -0.75);
    } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      if (tag === "button" || tag === "a" || tag === "select") return;
      const step = 90;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      const center = latLonToWorld(viewLat, viewLon, viewZoom);
      const next = worldToLatLon(center.x + dx, center.y + dy, viewZoom);
      viewLat = next.lat;
      viewLon = next.lon;
      scheduleRender();
    }
  });

  window.addEventListener("resize", resizeCanvas);

  // ---- Init ----
  async function init() {
    resizeCanvas();
    await initTheme();
    document.querySelectorAll("[data-dm-lib]").forEach((btn) => {
      btn.addEventListener("click", () => {
        dmLibFilter = btn.getAttribute("data-dm-lib") || "all";
        document.querySelectorAll("[data-dm-lib]").forEach((b) => b.classList.toggle("active", b === btn));
        renderPinList();
      });
    });
    document.getElementById("dmPopLikeBtn")?.addEventListener("click", async () => {
      if (!selectedPinId || !window.MallardsAppAccount) return;
      await window.MallardsAppAccount.toggle("like", selectedPinId);
      syncPinEngageButtons();
      renderPinList();
    });
    document.getElementById("dmPopSaveBtn")?.addEventListener("click", async () => {
      if (!selectedPinId || !window.MallardsAppAccount) return;
      await window.MallardsAppAccount.toggle("save", selectedPinId);
      syncPinEngageButtons();
      renderPinList();
    });
    if (window.MallardsAppAccount) {
      await window.MallardsAppAccount.init({
        appName: "duckmaps",
        appLabel: "DuckMaps",
        onChange: () => {
          syncPinEngageButtons();
          renderPinList();
        },
      });
    }
    await Promise.all([loadMaps(), loadPins()]);

    const params = new URLSearchParams(window.location.search);
    const reqMapId = params.get("m");
    const reqPinId = params.get("pin");
    if (reqMapId) {
      const found = maps.find((m) => m.id === reqMapId);
      if (found && !found.is_vector) selectMap(found, true);
    }
    if (reqPinId) {
      const foundPin = pins.find((p) => p.id === reqPinId);
      if (foundPin) {
        switchTab("pins");
        selectPin(foundPin, true);
      }
    }
  }

  if (window.self !== window.top && window.parent) {
    try {
      window.parent.postMessage({ type: "mallards-tab-update", title: "DuckMaps", icon: "🗺️" }, window.location.origin);
    } catch (_) {}
  }

  init();
})();
