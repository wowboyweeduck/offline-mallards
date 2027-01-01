(() => {
  let appState = null;
  let draftSources = [];
  let draftTheme = "light";
  let dragIndex = null;

  const $ = (id) => document.getElementById(id);

  const topbar = $("topbar");
  const headerLogo = $("headerLogo");
  const headerSearchForm = $("headerSearchForm");
  const headerSearchInput = $("headerSearchInput");
  const homeView = $("homeView");
  const resultsView = $("resultsView");
  const aiView = $("aiView");
  const wikiPickerView = $("wikiPickerView");
  const wikiPickerTitle = $("wikiPickerTitle");
  const wikiPickerSub = $("wikiPickerSub");
  const wikiPickerList = $("wikiPickerList");
  const wikiSearchFallbackBtn = $("wikiSearchFallbackBtn");
  const browseView = $("browseView");
  let lastWikiTerm = "";
  const homeSearchForm = $("homeSearchForm");
  const homeSearchInput = $("homeSearchInput");
  const headerAiModeBtn = $("headerAiModeBtn");
  const homeAiModeBtn = $("homeAiModeBtn");
  const aiArchiveTag = $("aiArchiveTag");
  const aiMessages = $("aiMessages");
  const aiNewChatBtn = $("aiNewChatBtn");
  const aiExitBtn = $("aiExitBtn");
  const aiThinkingToggle = $("aiThinkingToggle");
  const aiWebSearchToggle = $("aiWebSearchToggle");
  const aiZimSelect = $("aiZimSelect");
  const aiZimPicker = aiZimSelect.closest(".ai-zim-picker");
  const aiModelSelect = $("aiModelSelect");
  const aiChatForm = $("aiChatForm");
  const aiChatInput = $("aiChatInput");
  const aiSendBtn = $("aiSendBtn");
  const aiStopBtn = $("aiStopBtn");
  const ollamaEnabledToggle = $("ollamaEnabledToggle");
  const ollamaSettingsFields = $("ollamaSettingsFields");
  const ollamaUrlInput = $("ollamaUrlInput");
  const ollamaRefreshBtn = $("ollamaRefreshBtn");
  const ollamaStatusBadge = $("ollamaStatusBadge");
  const ollamaDefaultModelSelect = $("ollamaDefaultModelSelect");
  const ollamaSearchZimSelect = $("ollamaSearchZimSelect");
  const ollamaMathModeSelect = $("ollamaMathModeSelect");
  let aiModeActive = false;
  let aiThinkingEnabled = true;
  let aiWebSearchEnabled = true;
  let aiCurrentModel = "";
  let aiCurrentZim = null;
  let aiConversation = [];
  let aiChatSessionId = 0;
  let aiAbortController = null;
  let ollamaModelsCache = [];
  const statusLine = $("statusLine");
  const resultsAutocorrectHost = $("resultsAutocorrectHost");
  const resultsLoaderHost = $("resultsLoaderHost");
  const resultsContent = $("resultsContent");
  const resultsMeta = $("resultsMeta");
  const resultsList = $("resultsList");
  const browseHtmlGrid = $("browseHtmlGrid");
  const browseZimGrid = $("browseZimGrid");
  const browseStats = $("browseStats");
  const viewerOverlay = $("viewerOverlay");
  const viewerFrame = $("viewerFrame");
  const viewerUrlForm = $("viewerUrlForm");
  const viewerUrlInput = $("viewerUrlInput");
  const viewerExternalBtn = $("viewerExternalBtn");
  const themeQuickIcon = $("themeQuickIcon");
  const settingsModal = $("settingsModal");
  const kiwixDirInput = $("kiwixDirInput");
  const htmlDirInput = $("htmlDirInput");
  const vidsDirInput = $("vidsDirInput");
  const readsDirInput = $("readsDirInput");
  const mapsDirInput = $("mapsDirInput");
  const audioDirInput = $("audioDirInput");
  const dtModeSimpleBtn = $("dtModeSimpleBtn");
  const dtModeAdvancedBtn = $("dtModeAdvancedBtn");
  const dtSimplePanel = $("dtSimplePanel");
  const dtAdvancedPanel = $("dtAdvancedPanel");
  const dtAdvancedFoldersList = $("dtAdvancedFoldersList");
  const dtAddFolderBtn = $("dtAddFolderBtn");
  let draftDuckTubeMode = "simple";
  let draftDuckTubeFolders = [];
  const duplicateLabelInput = $("duplicateLabelInput");
  const extHtmlInput = $("extHtmlInput");
  const extWikiInput = $("extWikiInput");
  const extWatchInput = $("extWatchInput");
  const extReadInput = $("extReadInput");
  const extMapInput = $("extMapInput");
  const extListenInput = $("extListenInput");
  const resetExtsBtn = $("resetExtsBtn");
  const DEFAULT_EXTS = { html: "com", wiki: "wiki", watch: "watch", read: "read", map: "map", listen: "listen" };
  const EXT_RE = /^[a-z0-9]{1,20}$/;

  function getShortcutExts() {
    const raw = appState?.config?.shortcut_exts || {};
    return {
      html: EXT_RE.test(raw.html || "") ? raw.html : DEFAULT_EXTS.html,
      wiki: EXT_RE.test(raw.wiki || "") ? raw.wiki : DEFAULT_EXTS.wiki,
      watch: EXT_RE.test(raw.watch || "") ? raw.watch : DEFAULT_EXTS.watch,
      read: EXT_RE.test(raw.read || "") ? raw.read : DEFAULT_EXTS.read,
      map: EXT_RE.test(raw.map || "") ? raw.map : DEFAULT_EXTS.map,
      listen: EXT_RE.test(raw.listen || "") ? raw.listen : DEFAULT_EXTS.listen,
    };
  }

  function syncSearchPlaceholders() {
    const exts = getShortcutExts();
    if (viewerUrlInput) {
      viewerUrlInput.placeholder = `Search or enter duck_soccer.${exts.html} / duck.${exts.wiki}...`;
    }
    if (aiModeActive) return;
    homeSearchInput.placeholder = `Search or try duck_soccer.${exts.html} or duck.${exts.wiki}...`;
    headerSearchInput.placeholder = `Search or type duck_soccer.${exts.html} / duck.${exts.wiki}...`;
  }
  const sourcesList = $("sourcesList");
  const kiwixNotice = $("kiwixNotice");
  const themeLightBtn = $("themeLightBtn");
  const themeDarkBtn = $("themeDarkBtn");
  const homeWallpaperBtn = $("homeWallpaperBtn");
  const wallpaperMenuWrap = $("wallpaperMenuWrap");
  const wallpaperPopover = $("wallpaperPopover");
  const closeWallpaperPopoverBtn = $("closeWallpaperPopoverBtn");
  const wpDefaultBtn = $("wpDefaultBtn");
  const wpColorBtn = $("wpColorBtn");
  const wpImageBtn = $("wpImageBtn");
  const wpColorPanel = $("wpColorPanel");
  const wpSwatchesGrid = $("wpSwatchesGrid");
  const wpRgbPreview = $("wpRgbPreview");
  const wpRgbR = $("wpRgbR");
  const wpRgbG = $("wpRgbG");
  const wpRgbB = $("wpRgbB");
  const wpRgbApplyBtn = $("wpRgbApplyBtn");
  const wallpaperFileInput = $("wallpaperFileInput");
  const wallpaperPreview = $("wallpaperPreview");
  const chooseWallpaperBtn = $("chooseWallpaperBtn");
  const removeWallpaperBtn = $("removeWallpaperBtn");
  const wallpaperDimInput = $("wallpaperDimInput");
  const wallpaperDimValue = $("wallpaperDimValue");
  const toastEl = $("toast");

  const BUILTIN_COLORS = [
    { name: "Sky Blue", hex: "#e3f2fd" },
    { name: "Mint", hex: "#e8f5e9" },
    { name: "Peach", hex: "#fff3e0" },
    { name: "Lavender", hex: "#f3e5f5" },
    { name: "Soft Rose", hex: "#fce4ec" },
    { name: "Midnight Navy", hex: "#1e3a5f" },
    { name: "Ocean Teal", hex: "#0f766e" },
    { name: "Forest Green", hex: "#166534" },
    { name: "Sunset Coral", hex: "#be123c" },
    { name: "Pure Charcoal", hex: "#18181b" },
  ];

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toastEl.classList.add("hidden"), 2600);
  }

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    themeQuickIcon.textContent = t === "dark" ? "☀️" : "🌙";
    themeLightBtn.classList.toggle("active", t === "light");
    themeDarkBtn.classList.toggle("active", t === "dark");
  }

  function escapeHtml(str) {
    return (str == null ? "" : String(str))
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let currentView = "home";
  let navRequestId = 0;
  let ollamaModelsReqId = 0;

  function hexToRgb(hex) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec((hex || "").trim());
    if (!m) return { r: 30, g: 58, b: 95 };
    return {
      r: parseInt(m[1], 16),
      g: parseInt(m[2], 16),
      b: parseInt(m[3], 16),
    };
  }

  function rgbToHex(r, g, b) {
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(Number(n) || 0)));
    return (
      "#" +
      [clamp(r), clamp(g), clamp(b)]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("")
    );
  }

  function isDarkHex(hex) {
    const { r, g, b } = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
  }

  function syncColorControls() {
    const mode = appState?.config?.home_bg_mode || "default";
    const activeColor = (appState?.config?.home_bg_color || "#1e3a5f").toLowerCase();

    wpDefaultBtn.classList.toggle("active", mode === "default");
    wpColorBtn.classList.toggle("active", mode === "color");
    wpImageBtn.classList.toggle("active", mode === "image");

    const { r, g, b } = hexToRgb(activeColor);
    wpRgbR.value = String(r);
    wpRgbG.value = String(g);
    wpRgbB.value = String(b);
    wpRgbPreview.style.background = activeColor;

    wpSwatchesGrid.querySelectorAll(".wp-swatch").forEach((btn) => {
      btn.classList.toggle("active", mode === "color" && btn.dataset.hex === activeColor);
    });
  }

  function renderBuiltinSwatches() {
    wpSwatchesGrid.innerHTML = "";
    BUILTIN_COLORS.forEach((c) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "wp-swatch";
      btn.style.background = c.hex;
      btn.dataset.hex = c.hex.toLowerCase();
      btn.title = c.name;
      btn.setAttribute("aria-label", c.name);
      btn.addEventListener("click", () => setHomeBgColor(c.hex));
      wpSwatchesGrid.appendChild(btn);
    });
  }

  async function saveHomeBgConfig(patch, toastMsg) {
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        showToast(data?.error || "Could not update home background.");
        return;
      }
      appState = data;
      updateWallpaperPreview();
      applyHomeWallpaper();
      syncColorControls();
      if (toastMsg) showToast(toastMsg);
    } catch {
      showToast("Could not update home background.");
    }
  }

  function setHomeBgColor(hex) {
    const clean = hex.toLowerCase();
    saveHomeBgConfig(
      { home_bg_mode: "color", home_bg_color: clean },
      "Home background color updated!"
    );
  }

  function applyHomeWallpaper(overrideDim = null) {
    const mode = appState?.config?.home_bg_mode || "default";
    const wpUrl = appState?.config?.home_wallpaper_url || "";
    const bgColor = appState?.config?.home_bg_color || "#1e3a5f";
    const dimPct = overrideDim !== null
      ? Number(overrideDim)
      : Number(appState?.config?.home_wallpaper_dim ?? 35);
    const dimAlpha = Math.max(0, Math.min(80, dimPct)) / 100;

    document.body.style.setProperty("--home-wallpaper-dim", String(dimAlpha));
    if (wpUrl) {
      const safeWpUrl = wpUrl.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      document.body.style.setProperty("--home-wallpaper-url", `url("${safeWpUrl}")`);
    } else {
      document.body.style.removeProperty("--home-wallpaper-url");
    }
    document.body.style.setProperty("--home-bg-color", bgColor);

    const onHome = currentView === "home";
    const showImage = onHome && mode === "image" && Boolean(wpUrl);
    const showColor = onHome && mode === "color";
    const darkColor = showColor && isDarkHex(bgColor);

    document.body.classList.toggle("has-home-wallpaper", showImage);
    document.body.classList.toggle("has-home-color", showColor);
    document.body.classList.toggle("has-home-dark-bg", darkColor);
  }

  function updateWallpaperPreview() {
    const wpUrl = appState?.config?.home_wallpaper_url || "";
    if (wpUrl) {
      const safeWpUrl = wpUrl.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      wallpaperPreview.style.backgroundImage = `url("${safeWpUrl}")`;
      wallpaperPreview.classList.add("has-image");
      wallpaperPreview.innerHTML = "";
      removeWallpaperBtn.classList.remove("hidden");
    } else {
      wallpaperPreview.style.backgroundImage = "";
      wallpaperPreview.classList.remove("has-image");
      wallpaperPreview.innerHTML = `<span class="wallpaper-empty-text">No custom wallpaper</span>`;
      removeWallpaperBtn.classList.add("hidden");
    }
  }

  function showView(name) {
    currentView = name;
    if (name !== "results") {
      cancelResultsLoader();
    }
    homeView.classList.toggle("hidden", name !== "home");
    resultsView.classList.toggle("hidden", name !== "results");
    aiView.classList.toggle("hidden", name !== "ai");
    wikiPickerView.classList.toggle("hidden", name !== "wikiPicker");
    browseView.classList.toggle("hidden", name !== "browse");

    const showCompactHeader = name !== "home";
    headerLogo.classList.toggle("hidden", !showCompactHeader);
    headerSearchForm.classList.toggle("hidden", !showCompactHeader);
    topbar.classList.toggle("scrolled", showCompactHeader);
    applyHomeWallpaper();
  }

  function openInViewer(url, displayLabel = "") {
    if (!url) return;
    const isUntrustedLocal = url.startsWith("/html/") || url.startsWith("/reads/");
    if (isUntrustedLocal) {
      viewerFrame.setAttribute("sandbox", "allow-scripts allow-forms allow-popups");
    } else {
      viewerFrame.removeAttribute("sandbox");
    }
    viewerFrame.src = url;
    viewerUrlInput.value = displayLabel || url;
    viewerExternalBtn.href = url;
    viewerOverlay.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeViewer(goHome = false) {
    viewerOverlay.classList.add("hidden");
    viewerFrame.src = "about:blank";
    document.body.style.overflow = "";
    if (goHome) {
      history.pushState({}, "", "/");
      showView("home");
      homeSearchInput.focus();
    }
  }

  function isUrlShortcut(query) {
    const cleaned = (query || "")
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split("/")[0]
      .toLowerCase();
    const exts = getShortcutExts();
    const hasPrefix = (ext) => cleaned.endsWith("." + ext) && cleaned.length > ext.length + 1;
    if (hasPrefix(exts.html) || hasPrefix(exts.wiki)) return true;
    // watch, read, map, and listen shortcuts require dashes/underscores instead of spaces
    if ((hasPrefix(exts.watch) || hasPrefix(exts.read) || hasPrefix(exts.map) || hasPrefix(exts.listen)) && !/\s/.test(cleaned)) {
      return true;
    }
    return false;
  }

  async function runShortcut(raw, pushUrl = true) {
    const reqId = ++navRequestId;
    const q = (raw || "").trim();
    homeSearchInput.value = q;
    headerSearchInput.value = q;
    if (pushUrl) history.pushState({}, "", `/?q=${encodeURIComponent(q)}`);

    const cleanedLower = q.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();
    const isWikiShortcut = cleanedLower.endsWith("." + getShortcutExts().wiki);
    if (isWikiShortcut) {
      showView("wikiPicker");
      wikiPickerTitle.textContent = "Finding matching wikis...";
      wikiPickerSub.textContent = `Checking your enabled Kiwix archives for "${q}"`;
      wikiPickerList.innerHTML = "";
    }

    let data;
    try {
      const res = await fetch(`/api/resolve?input=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    } catch (err) {
      if (reqId !== navRequestId) return;
      if (isWikiShortcut) {
        wikiPickerTitle.textContent = `Could not resolve "${q}"`;
        wikiPickerSub.textContent = "Server request failed.";
        wikiPickerList.innerHTML = `<div class="empty-state"><p>Could not reach the server (${escapeHtml(err.message || err)}). Please try again.</p></div>`;
      } else {
        showView("results");
        resultsMeta.textContent = `Shortcut: ${q}`;
        resultsList.innerHTML = `<div class="empty-state"><p>Could not resolve shortcut (${escapeHtml(err.message || err)}).</p></div>`;
      }
      showToast("Request failed. Is Offline Mallards running?");
      return;
    }
    if (reqId !== navRequestId) return;

    if (data.type === "html_redirect" || data.type === "watch_redirect" || data.type === "read_redirect" || data.type === "map_redirect" || data.type === "listen_redirect") {
      showToast(`Opening ${data.name}...`);
      openInViewer(data.url, data.raw);
      return;
    }

    if (data.type === "watch_not_found") {
      const wExt = getShortcutExts().watch;
      showView("results");
      resultsMeta.textContent = `Shortcut: ${data.raw}`;
      resultsList.innerHTML = `
        <div class="empty-state">
          <p>No DuckTube video matched <strong>${escapeHtml(data.raw)}</strong>.</p>
          <p style="margin-top:8px;font-size:0.86rem;">Put a video inside your DuckTube folder (use <code>-</code> or <code>_</code> instead of spaces with <code>.${escapeHtml(wExt)}</code>).</p>
          <button type="button" id="fallbackSearchBtn" class="secondary-btn" style="margin-top:14px;">Search for "${escapeHtml(data.term)}" instead</button>
        </div>`;
      $("fallbackSearchBtn").addEventListener("click", () => runRegularSearch(data.term, true));
      return;
    }

    if (data.type === "read_not_found") {
      const rExt = getShortcutExts().read;
      showView("results");
      resultsMeta.textContent = `Shortcut: ${data.raw}`;
      resultsList.innerHTML = `
        <div class="empty-state">
          <p>No Little Reads file matched <strong>${escapeHtml(data.raw)}</strong>.</p>
          <p style="margin-top:8px;font-size:0.86rem;">Put a PDF or document inside <code>reads/</code> (use <code>-</code> or <code>_</code> instead of spaces with <code>.${escapeHtml(rExt)}</code>).</p>
          <button type="button" id="fallbackSearchBtn" class="secondary-btn" style="margin-top:14px;">Search for "${escapeHtml(data.term)}" instead</button>
        </div>`;
      $("fallbackSearchBtn").addEventListener("click", () => runRegularSearch(data.term, true));
      return;
    }

    if (data.type === "map_not_found") {
      const mExt = getShortcutExts().map;
      showView("results");
      resultsMeta.textContent = `Shortcut: ${data.raw}`;
      resultsList.innerHTML = `
        <div class="empty-state">
          <p>No DuckMaps map or pin matched <strong>${escapeHtml(data.raw)}</strong>.</p>
          <p style="margin-top:8px;font-size:0.86rem;">Put an <code>.mbtiles</code> file or tile folder inside <code>maps/</code> (use <code>-</code> or <code>_</code> instead of spaces with <code>.${escapeHtml(mExt)}</code>).</p>
          <button type="button" id="fallbackSearchBtn" class="secondary-btn" style="margin-top:14px;">Search for "${escapeHtml(data.term)}" instead</button>
        </div>`;
      $("fallbackSearchBtn").addEventListener("click", () => runRegularSearch(data.term, true));
      return;
    }

    if (data.type === "listen_not_found") {
      const lExt = getShortcutExts().listen;
      showView("results");
      resultsMeta.textContent = `Shortcut: ${data.raw}`;
      resultsList.innerHTML = `
        <div class="empty-state">
          <p>No DuckAudios track matched <strong>${escapeHtml(data.raw)}</strong>.</p>
          <p style="margin-top:8px;font-size:0.86rem;">Put an audio file inside <code>audio/</code> (use <code>-</code> or <code>_</code> instead of spaces with <code>.${escapeHtml(lExt)}</code>).</p>
          <button type="button" id="fallbackSearchBtn" class="secondary-btn" style="margin-top:14px;">Search for "${escapeHtml(data.term)}" instead</button>
        </div>`;
      $("fallbackSearchBtn").addEventListener("click", () => runRegularSearch(data.term, true));
      return;
    }

    if (data.type === "html_not_found") {
      const hExt = getShortcutExts().html;
      showView("results");
      resultsMeta.textContent = `Shortcut: ${data.raw}`;
      resultsList.innerHTML = `
        <div class="empty-state">
          <p>No local HTML folder matched <strong>${escapeHtml(data.raw)}</strong>.</p>
          <p style="margin-top:8px;font-size:0.86rem;">Put a folder inside <code>html_files/</code> (for example <code>duck_soccer/</code> for <code>duck_soccer.${escapeHtml(hExt)}</code>).</p>
          <button type="button" id="fallbackSearchBtn" class="secondary-btn" style="margin-top:14px;">Search for "${escapeHtml(data.term)}" instead</button>
        </div>`;
      $("fallbackSearchBtn").addEventListener("click", () => runRegularSearch(data.term, true));
      return;
    }

    if (data.type === "wiki_picker") {
      lastWikiTerm = data.term;
      showView("wikiPicker");
      wikiPickerTitle.textContent = `Choose a wiki for "${data.term}"`;
      const kiwixErrHtml = data.kiwix_error
        ? `<div class="empty-state" style="margin-bottom:12px;"><p><strong>Kiwix error:</strong> ${escapeHtml(data.kiwix_error)}</p></div>`
        : "";
      if (!data.matches.length) {
        wikiPickerSub.textContent = data.kiwix_error
          ? "Kiwix search encountered an error."
          : `No enabled Kiwix archive has an exact page named "${data.term}".`;
        wikiPickerList.innerHTML = kiwixErrHtml + `
          <div class="empty-state">
            <p>Try searching all results below, or check your enabled Kiwix files in Settings (⚙️).</p>
          </div>`;
      } else {
        wikiPickerSub.textContent = `${data.matches.length} wiki archive${data.matches.length === 1 ? "" : "s"} matched — ordered by your hierarchy.`;
        wikiPickerList.innerHTML = kiwixErrHtml + data.matches.map((m, idx) => `
          <a class="picker-card" href="${escapeHtml(m.url)}">
            <div class="result-source-row">
              <span class="source-badge">#${idx + 1} · ${escapeHtml(m.source_name)}</span>
              <span>${escapeHtml(m.display_path)}</span>
            </div>
            <div class="result-title">${escapeHtml(m.title)}</div>
            ${m.snippet ? `<p class="result-snippet">${escapeHtml(m.snippet)}</p>` : ""}
          </a>`).join("");
      }
      return;
    }

    return runRegularSearch(q, false);
  }

  async function loadConfig() {
    try {
      const res = await fetch("/api/config");
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      appState = data;
      applyTheme(appState.config.theme);
      applyHomeWallpaper();
      syncAiAvailability();
      syncSearchPlaceholders();
      const s = appState.stats;
      statusLine.textContent = `${s.html_app_count} HTML app${s.html_app_count === 1 ? "" : "s"} · ${s.enabled_zim_count}/${s.zim_count} Kiwix archives enabled (${s.zim_total_size})`;
      return appState;
    } catch (err) {
      statusLine.textContent = "Could not connect to Offline Mallards server.";
      showToast(`Failed to load settings (${err.message || err}).`);
      return null;
    }
  }

  function getSelectedAiZimLabel(overrideFname = null) {
    const fname = overrideFname !== null
      ? overrideFname
      : (aiCurrentZim !== null ? aiCurrentZim : (appState?.config?.ollama_search_zim || ""));
    if (!fname) return "";
    const match = (appState?.sources || []).find((s) => s.type === "zim" && (s.filename === fname || s.id === fname));
    return match ? (match.book_title || match.name || fname) : fname;
  }

  function populateAiZimSelect() {
    const zims = (appState?.sources || []).filter((s) => s.type === "zim");
    aiZimSelect.innerHTML = `<option value="">None</option>`;
    zims.forEach((z) => {
      const opt = document.createElement("option");
      const val = z.filename || z.id;
      opt.value = val;
      opt.textContent = `${z.book_title || z.name}${z.enabled ? "" : " (disabled)"}`;
      if (!z.enabled) {
        opt.disabled = true;
      }
      aiZimSelect.appendChild(opt);
    });
    const matchedOpt = aiCurrentZim
      ? [...aiZimSelect.options].find((o) => o.value === aiCurrentZim && !o.disabled)
      : null;
    if (matchedOpt) {
      aiZimSelect.value = aiCurrentZim;
    } else {
      if (aiCurrentZim) aiCurrentZim = "";
      aiZimSelect.value = "";
    }
  }

  function syncAiAvailability() {
    const enabled = Boolean(appState?.config?.ollama_enabled);
    homeAiModeBtn.classList.toggle("hidden", !enabled);
    headerAiModeBtn.classList.toggle("hidden", !enabled);
    if (!enabled && aiModeActive) {
      setAiModeActive(false);
    }
    if (!aiCurrentModel && appState?.config?.ollama_model) {
      aiCurrentModel = appState.config.ollama_model;
    }
    if (aiCurrentZim === null) {
      aiCurrentZim = appState?.config?.ollama_search_zim || "";
    }
    populateAiZimSelect();
    const zimLabel = getSelectedAiZimLabel();
    if (zimLabel) {
      aiArchiveTag.textContent = `🌐 Web Search: ${zimLabel}`;
      aiArchiveTag.classList.remove("hidden");
      aiWebSearchToggle.title = `Look up context in ${zimLabel}`;
    } else {
      aiArchiveTag.textContent = "🌐 No Kiwix file picked";
      aiArchiveTag.classList.toggle("hidden", !enabled);
      aiWebSearchToggle.title = "Pick a Kiwix source below or in Settings to enable offline web search";
    }
  }

  function setAiModeActive(active) {
    aiModeActive = Boolean(active);
    homeAiModeBtn.classList.toggle("active", aiModeActive);
    headerAiModeBtn.classList.toggle("active", aiModeActive);
    homeAiModeBtn.setAttribute("aria-pressed", String(aiModeActive));
    headerAiModeBtn.setAttribute("aria-pressed", String(aiModeActive));
    homeSearchForm.classList.toggle("ai-active", aiModeActive);
    headerSearchForm.classList.toggle("ai-active", aiModeActive);
    const exts = getShortcutExts();
    homeSearchInput.placeholder = aiModeActive
      ? "Ask AI anything..."
      : `Search or try duck_soccer.${exts.html} or duck.${exts.wiki}...`;
    headerSearchInput.placeholder = aiModeActive
      ? "Ask AI anything..."
      : `Search or type duck_soccer.${exts.html} / duck.${exts.wiki}...`;
  }

  function syncAiToolbar() {
    aiThinkingToggle.classList.toggle("active", aiThinkingEnabled);
    aiThinkingToggle.setAttribute("aria-pressed", String(aiThinkingEnabled));
    aiWebSearchToggle.classList.toggle("active", aiWebSearchEnabled);
    aiWebSearchToggle.setAttribute("aria-pressed", String(aiWebSearchEnabled));
    if (aiZimPicker) {
      aiZimPicker.classList.toggle("inactive", !aiWebSearchEnabled);
    }
    aiZimSelect.disabled = !aiWebSearchEnabled;
    if ([...aiZimSelect.options].some((o) => o.value === aiCurrentZim)) {
      aiZimSelect.value = aiCurrentZim;
    }
    if (aiCurrentModel && [...aiModelSelect.options].some((o) => o.value === aiCurrentModel)) {
      aiModelSelect.value = aiCurrentModel;
    }
  }

  function populateModelSelect(selectEl, models, selectedValue, emptyLabel) {
    selectEl.innerHTML = "";
    if (!models.length) {
      const opt = document.createElement("option");
      opt.value = selectedValue || "";
      opt.textContent = selectedValue || emptyLabel;
      selectEl.appendChild(opt);
      return;
    }
    models.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.name;
      opt.textContent = m.size_label ? `${m.name} (${m.size_label})` : m.name;
      selectEl.appendChild(opt);
    });
    if (selectedValue && models.some((m) => m.name === selectedValue)) {
      selectEl.value = selectedValue;
    } else if (selectedValue) {
      const custom = document.createElement("option");
      custom.value = selectedValue;
      custom.textContent = `${selectedValue} (saved)`;
      selectEl.insertBefore(custom, selectEl.firstChild);
      selectEl.value = selectedValue;
    } else {
      selectEl.value = models[0].name;
    }
  }

  async function loadOllamaModels(overrideUrl = null, updateSettingsUi = false) {
    const reqId = ++ollamaModelsReqId;
    if (updateSettingsUi) {
      ollamaStatusBadge.className = "ollama-status-badge";
      ollamaStatusBadge.textContent = "Checking...";
    }
    const qs = overrideUrl ? `?url=${encodeURIComponent(overrideUrl)}` : "";
    try {
      const res = await fetch(`/api/ollama/models${qs}`);
      const data = await res.json();
      if (reqId !== ollamaModelsReqId) return;
      ollamaModelsCache = data.models || [];
      if (updateSettingsUi) {
        if (data.running) {
          ollamaStatusBadge.className = "ollama-status-badge ok";
          ollamaStatusBadge.textContent = `Connected · ${ollamaModelsCache.length} model${ollamaModelsCache.length === 1 ? "" : "s"}`;
        } else {
          ollamaStatusBadge.className = "ollama-status-badge err";
          ollamaStatusBadge.textContent = "Offline";
        }
        const preferred = ollamaDefaultModelSelect.value || appState?.config?.ollama_model || "";
        populateModelSelect(ollamaDefaultModelSelect, ollamaModelsCache, preferred, "No models found");
      }
      if (!aiCurrentModel) {
        aiCurrentModel = appState?.config?.ollama_model || (ollamaModelsCache[0]?.name || "");
      }
      populateModelSelect(aiModelSelect, ollamaModelsCache, aiCurrentModel, "No model");
      if (!aiCurrentModel && aiModelSelect.value) {
        aiCurrentModel = aiModelSelect.value;
      }
      return data;
    } catch {
      if (reqId !== ollamaModelsReqId) return { running: false, models: [] };
      if (updateSettingsUi) {
        ollamaStatusBadge.className = "ollama-status-badge err";
        ollamaStatusBadge.textContent = "Error";
      }
      return { running: false, models: [] };
    }
  }

  function populateZimSearchSelect(selectedZim) {
    ollamaSearchZimSelect.innerHTML = `<option value="">None (answer without Kiwix lookup)</option>`;
    const zims = (appState?.sources || []).filter((s) => s.type === "zim");
    zims.forEach((z) => {
      const opt = document.createElement("option");
      const val = z.filename || z.id;
      opt.value = val;
      opt.textContent = `${z.book_title || z.name} (${val})${z.enabled ? "" : " — disabled"}`;
      ollamaSearchZimSelect.appendChild(opt);
    });
    const wanted = selectedZim || "";
    if (wanted && !zims.some((z) => (z.filename || z.id) === wanted)) {
      const savedOpt = document.createElement("option");
      savedOpt.value = wanted;
      savedOpt.textContent = `${wanted} (saved)`;
      ollamaSearchZimSelect.appendChild(savedOpt);
    }
    ollamaSearchZimSelect.value = wanted;
  }

  function splitThinkTags(raw) {
    const thinkingParts = [];
    let content = raw || "";
    while (true) {
      const openIdx = content.indexOf("<think>");
      if (openIdx === -1) break;
      const closeIdx = content.indexOf("</think>", openIdx + 7);
      if (closeIdx !== -1) {
        const part = content.slice(openIdx + 7, closeIdx).trim();
        if (part) thinkingParts.push(part);
        content = content.slice(0, openIdx) + content.slice(closeIdx + 8);
      } else {
        const part = content.slice(openIdx + 7);
        if (part) thinkingParts.push(part);
        content = content.slice(0, openIdx);
        break;
      }
    }
    return { thinking: thinkingParts.join("\n\n").trim(), content: content.trimStart() };
  }

  function renderInlineMarkdown(escaped, sources) {
    let s = escaped;
    // Bold + italic
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    // Citation badges [1]
    if (sources && sources.length) {
      s = s.replace(/\[(\d{1,2})\]/g, (match, numStr) => {
        const idx = Number(numStr);
        const src = sources.find((item) => item.index === idx);
        if (!src) return match;
        return `<a class="ai-cite" href="${escapeHtml(src.url)}" data-title="${escapeHtml(src.title)}" title="${escapeHtml(src.title)}">${idx}</a>`;
      });
    }
    return s;
  }

  function getAiMathMode() {
    const mode = appState?.config?.ollama_math_mode;
    return mode === "unicode" ? "unicode" : "latex";
  }

  const katexCache = new Map();

  function renderLatexSafe(expr, displayMode) {
    const cleanExpr = String(expr || "").trim();
    if (!cleanExpr) return "";
    if (!window.katex || typeof window.katex.renderToString !== "function") {
      return escapeHtml(cleanExpr);
    }
    const cacheKey = (displayMode ? "D:" : "I:") + cleanExpr;
    if (katexCache.has(cacheKey)) {
      return katexCache.get(cacheKey);
    }
    try {
      const rendered = window.katex.renderToString(cleanExpr, {
        displayMode: Boolean(displayMode),
        throwOnError: false,
        strict: false,
      });
      const out = displayMode ? `<div class="ai-math-block">${rendered}</div>` : rendered;
      if (katexCache.size >= 500) {
        katexCache.delete(katexCache.keys().next().value);
      }
      katexCache.set(cacheKey, out);
      return out;
    } catch (_err) {
      return escapeHtml(cleanExpr);
    }
  }

  function renderAiMarkdown(rawText, sources = []) {
    if (!rawText) return "";
    const codeBlocks = [];
    const inlineCodes = [];
    const mathBlocks = [];
    const inlineMaths = [];
    const useLatex = getAiMathMode() === "latex" && window.katex && typeof window.katex.renderToString === "function";

    let text = String(rawText).replace(/\r\n/g, "\n");
    text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_m, code) => {
      const token = `\n@@CODEBLOCK_${codeBlocks.length}@@\n`;
      codeBlocks.push(`<pre><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
      return token;
    });
    text = text.replace(/`([^`\n]+)`/g, (_m, code) => {
      const token = `@@INLINECODE_${inlineCodes.length}@@`;
      inlineCodes.push(`<code>${escapeHtml(code)}</code>`);
      return token;
    });

    if (useLatex) {
      // Display math: \[ ... \] and $$ ... $$
      text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_m, expr) => {
        const token = `\n@@MATHBLOCK_${mathBlocks.length}@@\n`;
        mathBlocks.push(renderLatexSafe(expr, true));
        return token;
      });
      text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_m, expr) => {
        const token = `\n@@MATHBLOCK_${mathBlocks.length}@@\n`;
        mathBlocks.push(renderLatexSafe(expr, true));
        return token;
      });
      // Inline math: \( ... \)
      text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_m, expr) => {
        const token = `@@MATHINLINE_${inlineMaths.length}@@`;
        inlineMaths.push(renderLatexSafe(expr, false));
        return token;
      });
      // Safe single-line inline math: $ ... $ (avoids matching plain currency like "$5 and $10")
      text = text.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (_m, prefix, expr) => {
        const token = `${prefix}@@MATHINLINE_${inlineMaths.length}@@`;
        inlineMaths.push(renderLatexSafe(expr, false));
        return token;
      });
    }

    const lines = text.split("\n");
    const out = [];
    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (inOl) { out.push("</ol>"); inOl = false; }
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        closeLists();
        continue;
      }
      if (/^@@CODEBLOCK_\d+@@$/.test(trimmed) || /^@@MATHBLOCK_\d+@@$/.test(trimmed)) {
        closeLists();
        out.push(trimmed);
        continue;
      }
      const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (hMatch) {
        closeLists();
        const lvl = hMatch[1].length;
        out.push(`<h${lvl}>${renderInlineMarkdown(escapeHtml(hMatch[2]), sources)}</h${lvl}>`);
        continue;
      }
      const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
      if (ulMatch) {
        if (inOl) { out.push("</ol>"); inOl = false; }
        if (!inUl) { out.push("<ul>"); inUl = true; }
        out.push(`<li>${renderInlineMarkdown(escapeHtml(ulMatch[1]), sources)}</li>`);
        continue;
      }
      const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
      if (olMatch) {
        if (inUl) { out.push("</ul>"); inUl = false; }
        if (!inOl) { out.push("<ol>"); inOl = true; }
        out.push(`<li>${renderInlineMarkdown(escapeHtml(olMatch[1]), sources)}</li>`);
        continue;
      }
      closeLists();
      out.push(`<p>${renderInlineMarkdown(escapeHtml(trimmed), sources)}</p>`);
    }
    closeLists();

    let htmlStr = out.join("\n");
    codeBlocks.forEach((block, i) => {
      htmlStr = htmlStr.replace(`@@CODEBLOCK_${i}@@`, () => block);
    });
    mathBlocks.forEach((block, i) => {
      htmlStr = htmlStr.replace(`@@MATHBLOCK_${i}@@`, () => block);
    });
    inlineMaths.forEach((expr, i) => {
      htmlStr = htmlStr.replace(`@@MATHINLINE_${i}@@`, () => expr);
    });
    inlineCodes.forEach((codeHtml, i) => {
      htmlStr = htmlStr.replace(`@@INLINECODE_${i}@@`, () => codeHtml);
    });
    return htmlStr;
  }

  function ensureAiEmptyState() {
    if (!aiMessages.children.length) {
      const zimLabel = getSelectedAiZimLabel();
      aiMessages.innerHTML = `
        <div class="ai-empty">
          <h3>Ask Offline Mallards AI</h3>
          <p>Thinking and Web Search${zimLabel ? ` (${escapeHtml(zimLabel)})` : ""} start ON automatically — toggle them below anytime.</p>
        </div>`;
    }
  }

  function resetAiChat(keepDefaults = true) {
    aiChatSessionId += 1;
    if (aiAbortController) {
      aiAbortController.abort();
      aiAbortController = null;
    }
    aiConversation = [];
    aiMessages.innerHTML = "";
    if (keepDefaults) {
      aiThinkingEnabled = true;
      aiWebSearchEnabled = true;
      aiCurrentModel = appState?.config?.ollama_model || (ollamaModelsCache[0]?.name || aiCurrentModel);
      aiCurrentZim = appState?.config?.ollama_search_zim || "";
    }
    syncAiAvailability();
    syncAiToolbar();
    ensureAiEmptyState();
    setAiStreamingUi(false);
  }

  function setAiStreamingUi(streaming) {
    aiSendBtn.classList.toggle("hidden", streaming);
    aiStopBtn.classList.toggle("hidden", !streaming);
  }

  async function openAiModeWithPrompt(prompt, pushUrl = true) {
    if (!appState?.config?.ollama_enabled) {
      showToast("Enable Ollama AI Mode in Settings first.");
      return;
    }
    navRequestId += 1;
    const wasInAiView = currentView === "ai";
    setAiModeActive(true);
    if (pushUrl) {
      const params = new URLSearchParams(window.location.search);
      if (params.get("view") !== "ai" || params.has("q")) {
        history.pushState({}, "", "/?view=ai");
      }
    }
    showView("ai");
    syncAiAvailability();
    if (!wasInAiView && !aiConversation.length) {
      aiThinkingEnabled = true;
      aiWebSearchEnabled = true;
      aiCurrentModel = appState?.config?.ollama_model || (ollamaModelsCache[0]?.name || "");
      if (aiCurrentZim === null) {
        aiCurrentZim = appState?.config?.ollama_search_zim || "";
      }
    }
    const reqId = navRequestId;
    if (!ollamaModelsCache.length) {
      await loadOllamaModels();
      if (reqId !== navRequestId || currentView !== "ai") return;
    } else {
      populateModelSelect(aiModelSelect, ollamaModelsCache, aiCurrentModel, "No model");
    }
    syncAiToolbar();
    const trimmed = (prompt || "").trim();
    if (trimmed) {
      await sendAiPrompt(trimmed);
    } else {
      ensureAiEmptyState();
      aiChatInput.focus();
    }
  }

  async function sendAiPrompt(promptText) {
    const text = (promptText || "").trim();
    if (!text || aiAbortController) return;

    const emptyEl = aiMessages.querySelector(".ai-empty");
    if (emptyEl) emptyEl.remove();

    const activeModel = aiModelSelect.value || aiCurrentModel || appState?.config?.ollama_model || "";
    aiCurrentModel = activeModel;

    // User bubble
    const userMsgEl = document.createElement("div");
    userMsgEl.className = "ai-msg user";
    userMsgEl.innerHTML = `<div class="ai-user-bubble">${escapeHtml(text)}</div>`;
    aiMessages.appendChild(userMsgEl);

    const sessionId = aiChatSessionId;
    const userEntry = { role: "user", content: text };
    aiConversation.push(userEntry);
    let assistantPushed = false;

    // Assistant card
    const card = document.createElement("div");
    card.className = "ai-assistant-card";
    card.innerHTML = `
      <div class="ai-assistant-meta">
        <span class="ai-model-tag">${escapeHtml(activeModel || "No model")}</span>
        <span class="ai-status-text"><span class="ai-spinner"></span> Starting...</span>
      </div>
      <div class="ai-warning hidden"></div>
      <div class="ai-sources hidden">
        <div class="ai-sources-label">Sources from Kiwix</div>
        <div class="ai-sources-grid"></div>
      </div>
      <details class="ai-thinking-box hidden" open>
        <summary>💭 Thought process</summary>
        <div class="ai-thinking-body"></div>
      </details>
      <div class="ai-answer"></div>
      <div class="ai-error hidden"></div>
    `;
    aiMessages.appendChild(card);

    const statusEl = card.querySelector(".ai-status-text");
    const warningEl = card.querySelector(".ai-warning");
    const sourcesWrap = card.querySelector(".ai-sources");
    const sourcesGrid = card.querySelector(".ai-sources-grid");
    const thinkingBox = card.querySelector(".ai-thinking-box");
    const thinkingBody = card.querySelector(".ai-thinking-body");
    const answerEl = card.querySelector(".ai-answer");
    const errorEl = card.querySelector(".ai-error");

    const scrollBottom = () => {
      if (currentView !== "ai") return;
      window.scrollTo({ top: document.body.scrollHeight, behavior: "auto" });
    };
    scrollBottom();

    const controller = new AbortController();
    aiAbortController = controller;
    setAiStreamingUi(true);

    let rawThinking = "";
    let rawContent = "";
    let activeSources = [];
    let renderTimer = null;
    let renderRaf = null;
    let lastRenderAt = 0;

    const renderState = () => {
      const parsedInline = splitThinkTags(rawContent);
      const combinedThinking = (rawThinking + (parsedInline.thinking ? (rawThinking ? "\n" : "") + parsedInline.thinking : "")).trim();
      if (combinedThinking) {
        thinkingBox.classList.remove("hidden");
        thinkingBody.textContent = combinedThinking;
      }
      answerEl.innerHTML = renderAiMarkdown(parsedInline.content, activeSources);
    };

    const scheduleRender = () => {
      if (renderTimer || renderRaf) return;
      const elapsed = performance.now() - lastRenderAt;
      const run = () => {
        renderTimer = null;
        renderRaf = requestAnimationFrame(() => {
          renderRaf = null;
          lastRenderAt = performance.now();
          renderState();
          scrollBottom();
        });
      };
      if (elapsed >= 80) {
        run();
      } else {
        renderTimer = setTimeout(run, 80 - elapsed);
      }
    };

    const cancelScheduledRender = () => {
      if (renderTimer) {
        clearTimeout(renderTimer);
        renderTimer = null;
      }
      if (renderRaf) {
        cancelAnimationFrame(renderRaf);
        renderRaf = null;
      }
    };

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: aiConversation,
          model: activeModel,
          thinking: aiThinkingEnabled,
          web_search: aiWebSearchEnabled,
          search_zim: aiCurrentZim !== null ? aiCurrentZim : (appState?.config?.ollama_search_zim || ""),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let errText = `Request failed (HTTP ${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson.error) errText = errJson.error;
        } catch {}
        statusEl.textContent = "";
        errorEl.textContent = errText;
        errorEl.classList.remove("hidden");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let hadStreamError = false;

      const handleStreamLine = (line) => {
        if (!line.trim()) return;
        let evt;
        try { evt = JSON.parse(line); } catch { return; }

        if (evt.type === "status") {
          statusEl.innerHTML = `<span class="ai-spinner"></span> ${escapeHtml(evt.text || "Working...")}`;
        } else if (evt.type === "warning") {
          warningEl.textContent = evt.text || "";
          warningEl.classList.remove("hidden");
        } else if (evt.type === "sources" && Array.isArray(evt.sources) && evt.sources.length > 0) {
          activeSources = evt.sources;
          sourcesWrap.querySelector(".ai-sources-label").textContent =
            `Sources from ${evt.archive_name || "Kiwix"} (${activeSources.length})`;
          sourcesGrid.innerHTML = activeSources.map((s) => `
            <a class="ai-source-card" href="${escapeHtml(s.url)}" data-title="${escapeHtml(s.title)}" title="${escapeHtml(s.snippet || s.title)}">
              <span class="ai-source-num">${s.index}</span>
              <span class="ai-source-title">${escapeHtml(s.title)}</span>
            </a>`).join("");
          sourcesWrap.classList.remove("hidden");
        } else if (evt.type === "thinking") {
          rawThinking += evt.delta || "";
          statusEl.innerHTML = `<span class="ai-spinner"></span> Thinking...`;
          scheduleRender();
        } else if (evt.type === "content") {
          rawContent += evt.delta || "";
          statusEl.innerHTML = `<span class="ai-spinner"></span> Writing...`;
          scheduleRender();
        } else if (evt.type === "error") {
          hadStreamError = true;
          errorEl.textContent = evt.error || "Unknown error.";
          errorEl.classList.remove("hidden");
        } else if (evt.type === "done") {
          statusEl.textContent = activeSources.length
            ? `Answered using ${activeSources.length} Kiwix source${activeSources.length === 1 ? "" : "s"}`
            : "Done";
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) handleStreamLine(line);
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleStreamLine(buffer);

      cancelScheduledRender();
      const finalParsed = splitThinkTags(rawContent);
      const finalAssistantText = finalParsed.content.trim();
      if (finalAssistantText && !hadStreamError && sessionId === aiChatSessionId) {
        aiConversation.push({ role: "assistant", content: finalAssistantText });
        assistantPushed = true;
      }
      renderState();
      scrollBottom();
      if (!thinkingBox.classList.contains("hidden") && finalAssistantText) {
        thinkingBox.open = false;
      }
      if (statusEl.querySelector(".ai-spinner")) {
        statusEl.textContent = errorEl.classList.contains("hidden") ? "Done" : "";
      }
    } catch (err) {
      cancelScheduledRender();
      const partialText = splitThinkTags(rawContent).content.trim();
      if (rawContent || rawThinking) {
        renderState();
      }
      if (err.name === "AbortError") {
        statusEl.textContent = "Stopped";
        if (partialText && sessionId === aiChatSessionId) {
          aiConversation.push({ role: "assistant", content: partialText });
          assistantPushed = true;
        }
      } else {
        statusEl.textContent = "";
        errorEl.textContent = `Connection error: ${err.message || err}`;
        errorEl.classList.remove("hidden");
      }
    } finally {
      cancelScheduledRender();
      if (
        sessionId === aiChatSessionId &&
        !assistantPushed &&
        aiConversation.length &&
        aiConversation[aiConversation.length - 1] === userEntry
      ) {
        aiConversation.pop();
      }
      if (aiAbortController === controller) {
        aiAbortController = null;
        setAiStreamingUi(false);
      }
    }
  }

  async function runNonAiSearch(query, pushUrl = true, options = {}) {
    const q = (query || "").trim();
    if (!q) {
      if (pushUrl) history.pushState({}, "", "/");
      showView("home");
      homeSearchInput.focus();
      return;
    }
    if (isUrlShortcut(q)) {
      return runShortcut(q, pushUrl);
    }
    return runRegularSearch(q, pushUrl, options);
  }

  async function runSearch(query, pushUrl = true) {
    const q = (query || "").trim();
    if (!q) {
      if (pushUrl) history.pushState({}, "", "/");
      showView("home");
      homeSearchInput.focus();
      return;
    }
    if (aiModeActive && appState?.config?.ollama_enabled) {
      homeSearchInput.value = q;
      headerSearchInput.value = q;
      return openAiModeWithPrompt(q, pushUrl);
    }
    return runNonAiSearch(q, pushUrl);
  }

  // --- Results Circular Duck Loader ---
  const LOADER_RING_RADIUS = 56;
  const LOADER_RING_CIRCUMFERENCE = 2 * Math.PI * LOADER_RING_RADIUS;
  let activeLoader = null;

  function computeWaitingProgress(elapsedMs) {
    if (elapsedMs <= 0) return 0;
    // 0% -> 90%: 10% every 1 second (9000 ms total)
    if (elapsedMs <= 9000) {
      return (elapsedMs / 9000) * 90;
    }
    // 90% -> 99%: each +1% takes 2s, 3s, 4s, ..., 10s
    let remaining = elapsedMs - 9000;
    for (let pct = 90; pct < 99; pct++) {
      const stepMs = (pct - 88) * 1000;
      if (remaining < stepMs) {
        return pct + remaining / stepMs;
      }
      remaining -= stepMs;
    }
    return 99;
  }

  let lastAutocorrectChanges = [];

  function clearAutocorrectBanner() {
    lastAutocorrectChanges = [];
    if (!resultsAutocorrectHost) return;
    resultsAutocorrectHost.innerHTML = "";
    resultsAutocorrectHost.classList.add("hidden");
  }

  function bindAutocorrectBannerEvents(original) {
    if (!resultsAutocorrectHost) return;
    const btn = resultsAutocorrectHost.querySelector(".autocorrect-original-btn");
    const chk = resultsAutocorrectHost.querySelector(".autocorrect-remember-checkbox");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      if (chk && chk.checked) {
        const wordsToIgnore = lastAutocorrectChanges
          .map((c) => c && c.from)
          .filter((w) => typeof w === "string" && w.trim().length > 0);
        if (wordsToIgnore.length) {
          try {
            const res = await fetch("/api/autocorrect/ignore", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ words: wordsToIgnore }),
            });
            if (res.ok) {
              showToast(`Saved — won't autocorrect ${wordsToIgnore.map((w) => `"${w}"`).join(", ")} again`);
            }
          } catch {
            // Non-fatal; still proceed with the exact search.
          }
        }
      }
      runRegularSearch(original, true, { skipAutocorrect: true });
    });
  }

  function renderAutocorrectBanner(original, corrected, changes = []) {
    lastAutocorrectChanges = Array.isArray(changes) ? changes : [];
    if (!resultsAutocorrectHost) return;
    resultsAutocorrectHost.innerHTML = `
      <div class="autocorrect-banner" role="status" aria-live="polite">
        <div class="autocorrect-main">
          Showing results for <span class="autocorrect-corrected">${escapeHtml(corrected)}</span>
        </div>
        <div class="autocorrect-sub">
          <span>Search instead for <button type="button" class="autocorrect-original-btn">${escapeHtml(original)}</button></span>
          <label class="autocorrect-remember-label" title="Check this before clicking Search instead to save this word so it won't be autocorrected again">
            <input type="checkbox" class="autocorrect-remember-checkbox" />
            <span>Don't correct again</span>
          </label>
        </div>
      </div>`;
    bindAutocorrectBannerEvents(original);
    resultsAutocorrectHost.classList.remove("hidden");
  }

  function cancelResultsLoader() {
    if (activeLoader && activeLoader.rafId) {
      cancelAnimationFrame(activeLoader.rafId);
    }
    activeLoader = null;
    clearAutocorrectBanner();
    if (resultsLoaderHost) {
      resultsLoaderHost.innerHTML = "";
      resultsLoaderHost.classList.add("hidden");
      resultsLoaderHost.classList.remove("overlaying");
    }
    if (resultsContent) {
      resultsContent.style.opacity = "";
      resultsContent.classList.remove("hidden");
    }
  }

  function startResultsLoader(reqId, preserveBanner = false) {
    const savedBannerHtml = preserveBanner && resultsAutocorrectHost ? resultsAutocorrectHost.innerHTML : "";
    const savedChanges = preserveBanner ? lastAutocorrectChanges : [];
    const bannerWasVisible = preserveBanner && resultsAutocorrectHost && !resultsAutocorrectHost.classList.contains("hidden");
    cancelResultsLoader();
    if (preserveBanner && bannerWasVisible && resultsAutocorrectHost) {
      lastAutocorrectChanges = savedChanges;
      resultsAutocorrectHost.innerHTML = savedBannerHtml;
      resultsAutocorrectHost.classList.remove("hidden");
    }
    if (!resultsLoaderHost || !resultsContent) return null;

    resultsContent.classList.add("hidden");
    resultsContent.style.opacity = "0";
    resultsMeta.textContent = "";
    resultsList.innerHTML = "";

    const loaderEl = document.createElement("div");
    loaderEl.className = "results-loader";
    loaderEl.setAttribute("role", "status");
    loaderEl.setAttribute("aria-label", "Loading search results");

    const percentEl = document.createElement("div");
    percentEl.className = "results-loader-percent";
    percentEl.textContent = "0%";

    const ringWrap = document.createElement("div");
    ringWrap.className = "results-loader-ring-wrap";

    const svgNS = "http://www.w3.org/2000/svg";
    const ringSvg = document.createElementNS(svgNS, "svg");
    ringSvg.setAttribute("class", "results-loader-ring");
    ringSvg.setAttribute("viewBox", "0 0 132 132");
    ringSvg.setAttribute("aria-hidden", "true");

    const arc = document.createElementNS(svgNS, "circle");
    arc.setAttribute("class", "results-loader-ring-arc");
    arc.setAttribute("cx", "66");
    arc.setAttribute("cy", "66");
    arc.setAttribute("r", String(LOADER_RING_RADIUS));
    arc.style.strokeDasharray = String(LOADER_RING_CIRCUMFERENCE);
    arc.style.strokeDashoffset = String(LOADER_RING_CIRCUMFERENCE);
    ringSvg.appendChild(arc);

    const duckEl = document.createElement("div");
    duckEl.className = "results-loader-duck";
    duckEl.textContent = "🦆";

    ringWrap.appendChild(ringSvg);
    ringWrap.appendChild(duckEl);
    loaderEl.appendChild(percentEl);
    loaderEl.appendChild(ringWrap);

    resultsLoaderHost.innerHTML = "";
    resultsLoaderHost.appendChild(loaderEl);
    resultsLoaderHost.classList.remove("hidden");
    resultsLoaderHost.classList.remove("overlaying");

    const startTime = performance.now();
    const state = {
      reqId,
      phase: "waiting", // waiting -> finishing -> outro1 -> outro2 -> done
      startTime,
      lastFrameTime: startTime,
      progress: 0,
      duckAngle: 0,
      finishStartTime: 0,
      finishStartProgress: 0,
      outroStartTime: 0,
      outroStartAngle: 0,
      outroTargetAngle: 0,
      ringRemoved: false,
      resultsRevealed: false,
      onRevealResults: null,
      rafId: 0,
    };
    activeLoader = state;

    const applyProgressVisual = (pct) => {
      const clamped = Math.max(0, Math.min(100, pct));
      const offset = LOADER_RING_CIRCUMFERENCE * (1 - clamped / 100);
      arc.style.strokeDashoffset = String(offset);
      percentEl.textContent = `${Math.floor(clamped)}%`;
    };

    const tick = (now) => {
      if (activeLoader !== state || state.reqId !== navRequestId) {
        return;
      }

      const dtSec = Math.min(0.1, Math.max(0, (now - state.lastFrameTime) / 1000));
      state.lastFrameTime = now;

      if (state.phase === "waiting") {
        state.progress = computeWaitingProgress(now - state.startTime);
        applyProgressVisual(state.progress);
        state.duckAngle = (state.duckAngle + dtSec * 360) % 360;
        duckEl.style.transform = `rotate(${state.duckAngle}deg) scale(1)`;
      } else if (state.phase === "finishing") {
        // Smoothly go from n% -> 100% over 1.00s
        const t = Math.min(1, (now - state.finishStartTime) / 1000);
        const eased = 1 - Math.pow(1 - t, 3);
        state.progress = state.finishStartProgress + (100 - state.finishStartProgress) * eased;
        applyProgressVisual(state.progress);
        state.duckAngle = (state.duckAngle + dtSec * 360) % 360;
        duckEl.style.transform = `rotate(${state.duckAngle}deg) scale(1)`;

        if (t >= 1) {
          applyProgressVisual(100);
          state.phase = "outro1";
          state.outroStartTime = now;
          const normAngle = ((state.duckAngle % 360) + 360) % 360;
          state.outroStartAngle = normAngle;
          state.outroTargetAngle = normAngle >= 180 ? 360 : 0;
        }
      } else if (state.phase === "outro1") {
        // 0.00s -> 0.25s: ring + percent fade to 0, duck rotates back to upright (0deg)
        const t = Math.min(1, (now - state.outroStartTime) / 250);
        const opacity = 1 - t;
        ringSvg.style.opacity = String(opacity);
        percentEl.style.opacity = String(opacity);

        const eased = 1 - Math.pow(1 - t, 2);
        const angle = state.outroStartAngle + (state.outroTargetAngle - state.outroStartAngle) * eased;
        duckEl.style.transform = `rotate(${angle}deg) scale(1)`;

        if (t >= 1) {
          if (!state.ringRemoved) {
            state.ringRemoved = true;
            ringSvg.remove();
            percentEl.remove();
          }
          duckEl.style.transform = "rotate(0deg) scale(1)";

          // Prepare results to fade in over the remaining 1.00s
          if (!state.resultsRevealed) {
            state.resultsRevealed = true;
            if (typeof state.onRevealResults === "function") {
              state.onRevealResults();
            }
            resultsContent.style.opacity = "0";
            resultsContent.classList.remove("hidden");
            resultsLoaderHost.classList.add("overlaying");
          }

          state.phase = "outro2";
        }
      } else if (state.phase === "outro2") {
        // 0.25s -> 1.25s (1.00s): duck expands & fades to 0, results fade 0 -> 1
        const t = Math.min(1, (now - state.outroStartTime - 250) / 1000);
        const duckOpacity = 1 - t;
        const duckScale = 1 + t * 1.6;
        duckEl.style.opacity = String(duckOpacity);
        duckEl.style.transform = `rotate(0deg) scale(${duckScale})`;
        resultsContent.style.opacity = String(t);

        if (t >= 1) {
          duckEl.remove();
          resultsLoaderHost.innerHTML = "";
          resultsLoaderHost.classList.add("hidden");
          resultsLoaderHost.classList.remove("overlaying");
          resultsContent.style.opacity = "1";
          state.phase = "done";
          activeLoader = null;
          return;
        }
      }

      state.rafId = requestAnimationFrame(tick);
    };

    state.rafId = requestAnimationFrame(tick);
    return state;
  }

  function finishResultsLoader(loaderState, onRevealResults) {
    if (!loaderState || activeLoader !== loaderState) {
      if (typeof onRevealResults === "function") onRevealResults();
      if (resultsContent) {
        resultsContent.style.opacity = "1";
        resultsContent.classList.remove("hidden");
      }
      return;
    }
    loaderState.onRevealResults = onRevealResults;
    loaderState.phase = "finishing";
    loaderState.finishStartTime = performance.now();
    loaderState.finishStartProgress = loaderState.progress;
  }

  async function runRegularSearch(query, pushUrl = true, options = {}) {
    const reqId = ++navRequestId;
    const q = (query || "").trim();
    const skipAutocorrect = Boolean(options && options.skipAutocorrect);
    if (!q) {
      if (pushUrl) history.pushState({}, "", "/");
      showView("home");
      homeSearchInput.focus();
      return;
    }

    homeSearchInput.value = q;
    headerSearchInput.value = q;
    if (pushUrl) {
      const nextUrl = skipAutocorrect
        ? `/?q=${encodeURIComponent(q)}&no_correct=1`
        : `/?q=${encodeURIComponent(q)}`;
      history.pushState({}, "", nextUrl);
    }

    showView("results");
    clearAutocorrectBanner();

    let effectiveQuery = q;
    let hasCorrection = false;
    if (!skipAutocorrect) {
      try {
        const acRes = await fetch(`/api/autocorrect?q=${encodeURIComponent(q)}`);
        if (acRes.ok) {
          const acData = await acRes.json();
          if (reqId !== navRequestId) return;
          if (acData && acData.changed && acData.corrected) {
            effectiveQuery = acData.corrected;
            hasCorrection = true;
            renderAutocorrectBanner(q, effectiveQuery, acData.changes || []);
          }
        }
      } catch {
        // If autocorrect check fails, continue silently with the original query.
      }
    }
    if (reqId !== navRequestId) return;

    const loader = startResultsLoader(reqId, hasCorrection);
    if (hasCorrection && resultsAutocorrectHost) {
      // Re-bind click handler after startResultsLoader restored banner HTML
      bindAutocorrectBannerEvents(q);
    }

    let data;
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(effectiveQuery)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    } catch (err) {
      if (reqId !== navRequestId) return;
      finishResultsLoader(loader, () => {
        resultsMeta.textContent = "Search failed";
        resultsList.innerHTML = `
          <div class="empty-state">
            <p>Could not complete search (${escapeHtml(err.message || err)}).</p>
            <p style="margin-top:8px;font-size:0.86rem;">Make sure Offline Mallards is running and try again.</p>
          </div>`;
      });
      return;
    }
    if (reqId !== navRequestId) return;

    finishResultsLoader(loader, () => {
      const dupLabel = data.duplicate_label || "Show other results with same name";
      resultsMeta.textContent = `${data.total_grouped} result${data.total_grouped === 1 ? "" : "s"} (${data.elapsed_ms} ms)` +
        (data.total_raw > data.total_grouped ? ` · ${data.total_raw - data.total_grouped} same-name duplicate${data.total_raw - data.total_grouped === 1 ? "" : "s"} grouped` : "");

      resultsList.innerHTML = "";
      if (data.kiwix_error) {
        const warn = document.createElement("div");
        warn.className = "empty-state";
        warn.style.marginBottom = "12px";
        warn.innerHTML = `<p><strong>Kiwix search warning:</strong> ${escapeHtml(data.kiwix_error)}</p>`;
        resultsList.appendChild(warn);
      }

      if (!data.results.length) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.innerHTML = `
          <p>No results found for <strong>${escapeHtml(effectiveQuery)}</strong>.</p>
          <p style="margin-top:8px;font-size:0.86rem;">Check Settings (⚙️) to make sure your Kiwix files and HTML folder are enabled.</p>`;
        resultsList.appendChild(empty);
        return;
      }
      data.results.forEach((item, idx) => {
        const card = document.createElement("article");
        card.className = "result-card";

        const badgeClass = item.source_type === "html" ? "source-badge html" : "source-badge";
        card.innerHTML = `
          <div class="result-source-row">
            <span class="${badgeClass}">${escapeHtml(item.source_name)}</span>
            <span>${escapeHtml(item.display_path)}</span>
          </div>
          <a class="result-title" href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a>
          ${item.snippet ? `<p class="result-snippet">${escapeHtml(item.snippet)}</p>` : ""}
        `;

        const others = item.other_versions || [];
        if (others.length > 0) {
          const toggleBtn = document.createElement("button");
          toggleBtn.type = "button";
          toggleBtn.className = "dupes-toggle";
          toggleBtn.dataset.expanded = "false";
          toggleBtn.textContent = `▸ ${dupLabel} (${others.length})`;

          const dupBox = document.createElement("div");
          dupBox.className = "dupes-container hidden";
          dupBox.id = `dupes-${idx}`;
          dupBox.innerHTML = others.map((alt) => {
            const altBadge = alt.source_type === "html" ? "source-badge html" : "source-badge";
            return `
              <div class="dupe-item">
                <div class="result-source-row">
                  <span class="${altBadge}">${escapeHtml(alt.source_name)}</span>
                  <span>${escapeHtml(alt.display_path)}</span>
                </div>
                <a class="result-title" href="${escapeHtml(alt.url)}">${escapeHtml(alt.title)}</a>
                ${alt.snippet ? `<p class="result-snippet">${escapeHtml(alt.snippet)}</p>` : ""}
              </div>`;
          }).join("");

          toggleBtn.addEventListener("click", () => {
            const expanded = toggleBtn.dataset.expanded === "true";
            toggleBtn.dataset.expanded = String(!expanded);
            dupBox.classList.toggle("hidden", expanded);
            toggleBtn.textContent = expanded
              ? `▸ ${dupLabel} (${others.length})`
              : `▾ Hide other results (${others.length})`;
          });

          card.appendChild(toggleBtn);
          card.appendChild(dupBox);
        }

        resultsList.appendChild(card);
      });
    });
  }

  async function openBrowse(pushUrl = true) {
    const reqId = ++navRequestId;
    if (pushUrl) history.pushState({}, "", "/?view=browse");
    showView("browse");
    let data;
    try {
      const res = await fetch("/api/browse");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    } catch (err) {
      if (reqId !== navRequestId) return;
      browseStats.textContent = "Error loading library";
      const errHtml = `<div class="empty-state">Could not load offline library (${escapeHtml(err.message || err)}).</div>`;
      browseHtmlGrid.innerHTML = errHtml;
      browseZimGrid.innerHTML = errHtml;
      return;
    }
    if (reqId !== navRequestId) return;

    browseStats.textContent = `${data.stats.html_app_count} HTML · ${data.stats.zim_count} Kiwix (${data.stats.zim_total_size})`;

    if (!data.html_apps.length) {
      browseHtmlGrid.innerHTML = `<div class="empty-state">No HTML folders found yet.</div>`;
    } else {
      browseHtmlGrid.innerHTML = data.html_apps.map((app) => `
        <a class="browse-card" href="${escapeHtml(app.url)}">
          <div class="browse-card-title">📄 ${escapeHtml(app.name)}</div>
          <div class="browse-card-desc">${escapeHtml(app.description)}</div>
          <div class="browse-card-desc"><code>${escapeHtml(app.folder)}/</code></div>
        </a>`).join("");
    }

    if (!data.zims.length) {
      browseZimGrid.innerHTML = `<div class="empty-state">No .zim files found in your Kiwix folder.</div>`;
    } else {
      browseZimGrid.innerHTML = data.zims.map((z) => {
        const disabled = !z.enabled || !z.open_url;
        if (disabled) {
          return `
            <div class="browse-card disabled" aria-disabled="true">
              <div class="browse-card-title">📚 ${escapeHtml(z.book_title || z.name)}</div>
              <div class="browse-card-desc">${escapeHtml(z.filename)}</div>
              <div class="browse-card-desc">${escapeHtml(z.size_label || "")} · ${z.enabled ? "Loading in Kiwix..." : "Hidden from search"}</div>
            </div>`;
        }
        return `
          <a class="browse-card" href="${escapeHtml(z.open_url)}">
            <div class="browse-card-title">📚 ${escapeHtml(z.book_title || z.name)}</div>
            <div class="browse-card-desc">${escapeHtml(z.filename)}</div>
            <div class="browse-card-desc">${escapeHtml(z.size_label || "")} · Enabled in search</div>
          </a>`;
      }).join("");
    }
  }

  function renderDraftSources() {
    sourcesList.innerHTML = "";
    draftSources.forEach((src, index) => {
      const row = document.createElement("div");
      row.className = "source-item";
      row.draggable = true;
      row.dataset.index = String(index);

      const exts = getShortcutExts();
      const subtitle = src.type === "html"
        ? `Folder names (.${exts.html} · underscores/dashes → spaces)`
        : src.type === "ducktube"
          ? `Offline videos (.${exts.watch} · underscores/dashes → spaces)`
          : src.type === "littlereads"
            ? `Offline PDFs & docs (.${exts.read} · underscores/dashes → spaces)`
            : src.type === "duckmaps"
              ? `Offline maps & pins (.${exts.map} · MBTiles or tile folders)`
              : src.type === "duckaudios"
                ? `Offline audio (.${exts.listen} · underscores/dashes → spaces)`
                : `${src.filename || src.id}${src.size_label ? " · " + src.size_label : ""}`;
      const icon = src.type === "html"
        ? "📄 "
        : src.type === "ducktube"
          ? "▶ "
          : src.type === "littlereads"
            ? "📖 "
            : src.type === "duckmaps"
              ? "🗺️ "
              : src.type === "duckaudios"
                ? "🎵 "
                : "📚 ";

      row.innerHTML = `
        <span class="source-rank">#${index + 1}</span>
        <input type="checkbox" ${src.enabled ? "checked" : ""} aria-label="Enable ${escapeHtml(src.name)}" />
        <div class="source-info">
          <div class="source-name">${icon}${escapeHtml(src.book_title || src.name)}</div>
          <div class="source-sub">${escapeHtml(subtitle)}</div>
        </div>
        <div class="order-btns">
          <button type="button" class="mini-btn up-btn" title="Move up" ${index === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="mini-btn down-btn" title="Move down" ${index === draftSources.length - 1 ? "disabled" : ""}>↓</button>
        </div>
      `;

      const cb = row.querySelector("input[type='checkbox']");
      cb.addEventListener("change", () => {
        draftSources[index].enabled = cb.checked;
      });

      row.querySelector(".up-btn").addEventListener("click", () => {
        if (index === 0) return;
        [draftSources[index - 1], draftSources[index]] = [draftSources[index], draftSources[index - 1]];
        renderDraftSources();
      });

      row.querySelector(".down-btn").addEventListener("click", () => {
        if (index === draftSources.length - 1) return;
        [draftSources[index], draftSources[index + 1]] = [draftSources[index + 1], draftSources[index]];
        renderDraftSources();
      });

      // Drag and drop reordering
      row.addEventListener("dragstart", () => {
        dragIndex = index;
        row.classList.add("dragging");
      });
      row.addEventListener("dragend", () => {
        row.classList.remove("dragging");
        dragIndex = null;
      });
      row.addEventListener("dragover", (e) => {
        e.preventDefault();
      });
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        if (dragIndex === null || dragIndex === index) {
          dragIndex = null;
          return;
        }
        const [moved] = draftSources.splice(dragIndex, 1);
        draftSources.splice(index, 0, moved);
        dragIndex = null;
        renderDraftSources();
      });

      sourcesList.appendChild(row);
    });
  }

  async function openSettings() {
    const loaded = await loadConfig();
    if (!loaded) return;
    draftTheme = appState.config.theme || "light";
    draftSources = appState.sources.map((s) => ({ ...s }));

    kiwixDirInput.value = appState.config.kiwix_dir;
    htmlDirInput.value = appState.config.html_dir;
    vidsDirInput.value = appState.config.vids_dir || "";
    if (readsDirInput) readsDirInput.value = appState.config.reads_dir || "";
    if (mapsDirInput) mapsDirInput.value = appState.config.maps_dir || "";
    if (audioDirInput) audioDirInput.value = appState.config.audio_dir || "";
    draftDuckTubeMode = appState.config.ducktube_mode === "advanced" ? "advanced" : "simple";
    draftDuckTubeFolders = Array.isArray(appState.config.ducktube_folders)
      ? appState.config.ducktube_folders.map((f) => ({ label: f.label || "", path: f.path || "" }))
      : [];
    renderDuckTubeModeUI();
    duplicateLabelInput.value = appState.config.duplicate_label;
    const exts = getShortcutExts();
    if (extHtmlInput) extHtmlInput.value = exts.html;
    if (extWikiInput) extWikiInput.value = exts.wiki;
    if (extWatchInput) extWatchInput.value = exts.watch;
    if (extReadInput) extReadInput.value = exts.read;
    if (extMapInput) extMapInput.value = exts.map;
    if (extListenInput) extListenInput.value = exts.listen;
    const dim = Number(appState.config.home_wallpaper_dim ?? 35);
    wallpaperDimInput.value = String(dim);
    wallpaperDimValue.textContent = `${dim}%`;
    updateWallpaperPreview();
    applyTheme(draftTheme);
    renderDraftSources();

    const ollamaEnabled = Boolean(appState.config.ollama_enabled);
    ollamaEnabledToggle.checked = ollamaEnabled;
    ollamaSettingsFields.classList.toggle("disabled", !ollamaEnabled);
    ollamaUrlInput.value = appState.config.ollama_url || "http://127.0.0.1:11434";
    populateModelSelect(
      ollamaDefaultModelSelect,
      ollamaModelsCache,
      appState.config.ollama_model || "",
      "Refresh to load models"
    );
    populateZimSearchSelect(appState.config.ollama_search_zim || "");
    if (ollamaMathModeSelect) {
      ollamaMathModeSelect.value = getAiMathMode();
    }
    loadOllamaModels(ollamaUrlInput.value.trim(), true);

    if (appState.kiwix.error) {
      kiwixNotice.textContent = appState.kiwix.error;
      kiwixNotice.classList.remove("hidden");
    } else {
      kiwixNotice.classList.add("hidden");
    }
    settingsModal.classList.remove("hidden");
  }

  function closeSettings() {
    applyTheme(appState?.config?.theme || "light");
    applyHomeWallpaper();
    settingsModal.classList.add("hidden");
  }

  async function saveSettings() {
    const saveBtn = $("saveSettingsBtn");
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";
    try {
      const cleanExt = (el, fallback) => (el ? el.value : fallback).trim().replace(/^\.+/, "").toLowerCase();
      const shortcutExts = {
        html: cleanExt(extHtmlInput, DEFAULT_EXTS.html),
        wiki: cleanExt(extWikiInput, DEFAULT_EXTS.wiki),
        watch: cleanExt(extWatchInput, DEFAULT_EXTS.watch),
        read: cleanExt(extReadInput, DEFAULT_EXTS.read),
        map: cleanExt(extMapInput, DEFAULT_EXTS.map),
        listen: cleanExt(extListenInput, DEFAULT_EXTS.listen),
      };
      const extLabels = { html: "Local HTML", wiki: "Kiwix", watch: "DuckTube", read: "Little Reads", map: "DuckMaps", listen: "DuckAudios" };
      const seenExts = {};
      for (const [k, v] of Object.entries(shortcutExts)) {
        if (!EXT_RE.test(v)) {
          showToast(`${extLabels[k]} extension must be 1–20 letters or numbers with no spaces.`);
          return;
        }
        if (seenExts[v]) {
          showToast(`Duplicate extension ".${v}": ${extLabels[k]} and ${extLabels[seenExts[v]]} must be different.`);
          return;
        }
        seenExts[v] = k;
      }

      const cleanedDtFolders = draftDuckTubeFolders
        .map((f) => ({ label: (f.label || "").trim(), path: (f.path || "").trim() }))
        .filter((f) => f.path);

      if (draftDuckTubeMode === "advanced" && !cleanedDtFolders.length) {
        showToast("Add at least one resolution folder in Advanced mode (or switch to Simple mode).");
        return;
      }

      const payload = {
        theme: draftTheme,
        kiwix_dir: kiwixDirInput.value.trim(),
        html_dir: htmlDirInput.value.trim(),
        vids_dir: vidsDirInput.value.trim(),
        ducktube_mode: draftDuckTubeMode,
        ducktube_folders: cleanedDtFolders,
        reads_dir: readsDirInput ? readsDirInput.value.trim() : "",
        maps_dir: mapsDirInput ? mapsDirInput.value.trim() : "",
        audio_dir: audioDirInput ? audioDirInput.value.trim() : "",
        duplicate_label: duplicateLabelInput.value.trim(),
        shortcut_exts: shortcutExts,
        home_wallpaper_dim: Number(wallpaperDimInput.value),
        ollama_enabled: ollamaEnabledToggle.checked,
        ollama_url: ollamaUrlInput.value.trim(),
        ollama_model: ollamaDefaultModelSelect.value.trim(),
        ollama_search_zim: ollamaSearchZimSelect.value.trim(),
        ollama_math_mode: ollamaMathModeSelect ? ollamaMathModeSelect.value : "latex",
        sources: draftSources.map((s) => ({
          id: s.id,
          type: s.type,
          filename: s.filename,
          name: s.name,
          enabled: !!s.enabled,
        })),
      };
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        showToast(data?.error || `Failed to save settings (HTTP ${res.status}).`);
        return;
      }
      appState = data;
      applyTheme(appState.config.theme);
      applyHomeWallpaper();
      aiCurrentModel = appState.config.ollama_model || aiCurrentModel;
      aiCurrentZim = appState.config.ollama_search_zim || "";
      syncAiAvailability();
      syncSearchPlaceholders();
      const st = appState.stats;
      statusLine.textContent = `${st.html_app_count} HTML app${st.html_app_count === 1 ? "" : "s"} · ${st.enabled_zim_count}/${st.zim_count} Kiwix archives enabled (${st.zim_total_size})`;
      settingsModal.classList.add("hidden");
      showToast("Settings saved!");

      // Refresh current view without re-sending AI prompts
      const params = new URLSearchParams(window.location.search);
      if (currentView === "results" || currentView === "wikiPicker") {
        if (params.get("q")) {
          runNonAiSearch(params.get("q"), false, { skipAutocorrect: params.get("no_correct") === "1" });
        }
      } else if (currentView === "browse") {
        openBrowse(false);
      }
    } catch (err) {
      showToast(`Failed to save settings (${err.message || err}).`);
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Settings";
    }
  }

  // Event listeners
  homeSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    runSearch(homeSearchInput.value);
  });
  $("homeSubmitBtn").addEventListener("click", () => runSearch(homeSearchInput.value));
  headerSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    runSearch(headerSearchInput.value);
  });

  headerLogo.addEventListener("click", (e) => {
    e.preventDefault();
    navRequestId += 1;
    setAiModeActive(false);
    history.pushState({}, "", "/");
    showView("home");
    homeSearchInput.focus();
  });

  $("browseBtn").addEventListener("click", () => openBrowse(true));
  $("homeBrowseBtn").addEventListener("click", () => openBrowse(true));
  wikiSearchFallbackBtn.addEventListener("click", () => runRegularSearch(lastWikiTerm, true));
  $("settingsBtn").addEventListener("click", openSettings);

  const toggleAiModeFromBar = (inputEl) => {
    setAiModeActive(!aiModeActive);
    if (aiModeActive) {
      inputEl.focus();
    }
  };
  homeAiModeBtn.addEventListener("click", () => toggleAiModeFromBar(homeSearchInput));
  headerAiModeBtn.addEventListener("click", () => toggleAiModeFromBar(headerSearchInput));

  ollamaEnabledToggle.addEventListener("change", () => {
    ollamaSettingsFields.classList.toggle("disabled", !ollamaEnabledToggle.checked);
  });
  ollamaRefreshBtn.addEventListener("click", () => {
    loadOllamaModels(ollamaUrlInput.value.trim(), true);
  });

  aiThinkingToggle.addEventListener("click", () => {
    aiThinkingEnabled = !aiThinkingEnabled;
    syncAiToolbar();
  });
  aiWebSearchToggle.addEventListener("click", () => {
    aiWebSearchEnabled = !aiWebSearchEnabled;
    syncAiToolbar();
  });
  aiZimSelect.addEventListener("change", () => {
    aiCurrentZim = aiZimSelect.value;
    const label = getSelectedAiZimLabel(aiCurrentZim);
    if (label) {
      aiArchiveTag.textContent = `🌐 Web Search: ${label}`;
      aiArchiveTag.classList.remove("hidden");
      aiWebSearchToggle.title = `Look up context in ${label}`;
      showToast(`Web Search source: ${label}`);
    } else {
      aiArchiveTag.textContent = "🌐 No Kiwix file picked";
      aiWebSearchToggle.title = "Pick a Kiwix source below or in Settings to enable offline web search";
      showToast("Web Search source cleared");
    }
  });
  aiModelSelect.addEventListener("change", () => {
    aiCurrentModel = aiModelSelect.value;
    showToast(`Switched model to ${aiCurrentModel}`);
  });
  aiNewChatBtn.addEventListener("click", () => {
    resetAiChat(true);
    aiChatInput.focus();
  });
  aiExitBtn.addEventListener("click", () => {
    navRequestId += 1;
    setAiModeActive(false);
    history.pushState({}, "", "/");
    showView("home");
    homeSearchInput.focus();
  });
  aiStopBtn.addEventListener("click", () => {
    if (aiAbortController) {
      aiAbortController.abort();
    }
  });
  aiChatInput.addEventListener("input", () => {
    aiChatInput.style.height = "auto";
    aiChatInput.style.height = `${Math.min(aiChatInput.scrollHeight, 160)}px`;
  });
  aiChatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      aiChatForm.requestSubmit();
    }
  });
  aiChatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = aiChatInput.value.trim();
    if (!val || aiAbortController) return;
    aiChatInput.value = "";
    aiChatInput.style.height = "auto";
    sendAiPrompt(val);
  });
  async function pickFolderIntoInput(inputEl, title, triggerBtn) {
    if (!inputEl) return;
    const origText = triggerBtn ? triggerBtn.textContent : "";
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = "Opening…";
    }
    try {
      const res = await fetch("/api/pick-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initial_dir: inputEl.value.trim(),
          title: title || "Select Folder",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data?.error || "Folder picker unavailable — you can paste a path directly.");
        return;
      }
      if (!data.cancelled && data.path) {
        inputEl.value = data.path;
        inputEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    } catch {
      showToast("Could not open folder picker — you can paste a path directly.");
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = origText;
      }
    }
  }

  function renderDuckTubeModeUI() {
    const isAdv = draftDuckTubeMode === "advanced";
    if (dtModeSimpleBtn) dtModeSimpleBtn.classList.toggle("active", !isAdv);
    if (dtModeAdvancedBtn) dtModeAdvancedBtn.classList.toggle("active", isAdv);
    if (dtSimplePanel) dtSimplePanel.classList.toggle("hidden", isAdv);
    if (dtAdvancedPanel) dtAdvancedPanel.classList.toggle("hidden", !isAdv);
    renderDraftDuckTubeFolders();
  }

  function renderDraftDuckTubeFolders() {
    if (!dtAdvancedFoldersList) return;
    if (!draftDuckTubeFolders.length) {
      dtAdvancedFoldersList.innerHTML = `<div class="dt-adv-empty">No resolution folders added yet. Click <strong>+ Add Resolution Folder</strong> below.</div>`;
      return;
    }
    dtAdvancedFoldersList.innerHTML = draftDuckTubeFolders
      .map(
        (f, idx) => `
        <div class="dt-adv-row" data-idx="${idx}">
          <input type="text" class="text-input dt-adv-label" placeholder="720p" value="${escapeHtml(f.label || "")}" aria-label="Resolution label" />
          <input type="text" class="text-input dt-adv-path" placeholder="Folder path" value="${escapeHtml(f.path || "")}" aria-label="Folder path" />
          <button type="button" class="secondary-btn dt-adv-browse">Browse…</button>
          <button type="button" class="icon-btn dt-adv-remove" title="Remove folder" aria-label="Remove folder">✕</button>
        </div>`
      )
      .join("");

    dtAdvancedFoldersList.querySelectorAll(".dt-adv-row").forEach((row) => {
      const idx = Number(row.dataset.idx);
      const labelEl = row.querySelector(".dt-adv-label");
      const pathEl = row.querySelector(".dt-adv-path");
      const browseBtn = row.querySelector(".dt-adv-browse");
      const removeBtn = row.querySelector(".dt-adv-remove");

      labelEl.addEventListener("input", () => {
        if (draftDuckTubeFolders[idx]) draftDuckTubeFolders[idx].label = labelEl.value;
      });
      pathEl.addEventListener("input", () => {
        if (draftDuckTubeFolders[idx]) draftDuckTubeFolders[idx].path = pathEl.value;
      });
      browseBtn.addEventListener("click", () => {
        pickFolderIntoInput(pathEl, `Choose folder for ${labelEl.value.trim() || "videos"}`, browseBtn);
      });
      removeBtn.addEventListener("click", () => {
        draftDuckTubeFolders.splice(idx, 1);
        renderDraftDuckTubeFolders();
      });
    });
  }

  document.querySelectorAll(".browse-folder-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = $(btn.dataset.target);
      pickFolderIntoInput(target, btn.dataset.title || "Select Folder", btn);
    });
  });

  if (dtModeSimpleBtn) {
    dtModeSimpleBtn.addEventListener("click", () => {
      draftDuckTubeMode = "simple";
      renderDuckTubeModeUI();
    });
  }
  if (dtModeAdvancedBtn) {
    dtModeAdvancedBtn.addEventListener("click", () => {
      draftDuckTubeMode = "advanced";
      if (!draftDuckTubeFolders.length) {
        draftDuckTubeFolders.push({ label: "720p", path: vidsDirInput.value.trim() || "" });
      }
      renderDuckTubeModeUI();
    });
  }
  if (dtAddFolderBtn) {
    dtAddFolderBtn.addEventListener("click", () => {
      const used = new Set(draftDuckTubeFolders.map((f) => (f.label || "").trim().toLowerCase()));
      const suggestions = ["360p", "480p", "720p", "1080p", "1440p", "4K"];
      const nextLabel = suggestions.find((s) => !used.has(s.toLowerCase())) || "";
      draftDuckTubeFolders.push({ label: nextLabel, path: "" });
      renderDraftDuckTubeFolders();
    });
  }

  $("closeSettingsBtn").addEventListener("click", closeSettings);
  $("cancelSettingsBtn").addEventListener("click", closeSettings);
  $("saveSettingsBtn").addEventListener("click", saveSettings);
  if (resetExtsBtn) {
    resetExtsBtn.addEventListener("click", () => {
      if (extHtmlInput) extHtmlInput.value = DEFAULT_EXTS.html;
      if (extWikiInput) extWikiInput.value = DEFAULT_EXTS.wiki;
      if (extWatchInput) extWatchInput.value = DEFAULT_EXTS.watch;
      if (extReadInput) extReadInput.value = DEFAULT_EXTS.read;
      if (extMapInput) extMapInput.value = DEFAULT_EXTS.map;
      if (extListenInput) extListenInput.value = DEFAULT_EXTS.listen;
      showToast("Reset shortcut extensions to defaults (click Save Settings to apply).");
    });
  }

  settingsModal.addEventListener("click", (e) => {
    if (e.target === settingsModal) closeSettings();
  });

  themeLightBtn.addEventListener("click", () => {
    draftTheme = "light";
    applyTheme("light");
  });
  themeDarkBtn.addEventListener("click", () => {
    draftTheme = "dark";
    applyTheme("dark");
  });

  async function uploadWallpaperFile(file) {
    if (!file) return;
    try {
      const res = await fetch("/api/wallpaper", {
        method: "POST",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "X-Filename": encodeURIComponent(file.name),
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not upload wallpaper.");
        return;
      }
      appState = data;
      updateWallpaperPreview();
      applyHomeWallpaper();
      syncColorControls();
      wallpaperPopover.classList.add("hidden");
      showToast("Home wallpaper updated!");
    } catch {
      showToast("Failed to upload wallpaper.");
    } finally {
      wallpaperFileInput.value = "";
    }
  }

  renderBuiltinSwatches();

  homeWallpaperBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = wallpaperPopover.classList.contains("hidden");
    wallpaperPopover.classList.toggle("hidden", !willOpen);
    if (willOpen) {
      syncColorControls();
      wpColorPanel.classList.toggle("hidden", (appState?.config?.home_bg_mode || "default") !== "color");
    }
  });

  closeWallpaperPopoverBtn.addEventListener("click", () => {
    wallpaperPopover.classList.add("hidden");
  });

  wpDefaultBtn.addEventListener("click", () => {
    wpColorPanel.classList.add("hidden");
    wallpaperPopover.classList.add("hidden");
    saveHomeBgConfig({ home_bg_mode: "default" }, "Reset to default background.");
  });

  wpColorBtn.addEventListener("click", () => {
    wpColorPanel.classList.remove("hidden");
    syncColorControls();
  });

  wpImageBtn.addEventListener("click", () => {
    wallpaperFileInput.click();
  });

  function updateRgbPreviewOnly() {
    wpRgbPreview.style.background = rgbToHex(wpRgbR.value, wpRgbG.value, wpRgbB.value);
  }

  [wpRgbR, wpRgbG, wpRgbB].forEach((input) => {
    input.addEventListener("input", updateRgbPreviewOnly);
  });

  wpRgbApplyBtn.addEventListener("click", () => {
    setHomeBgColor(rgbToHex(wpRgbR.value, wpRgbG.value, wpRgbB.value));
  });

  document.addEventListener("click", (e) => {
    if (!wallpaperPopover.classList.contains("hidden") && !wallpaperMenuWrap.contains(e.target)) {
      wallpaperPopover.classList.add("hidden");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!wallpaperPopover.classList.contains("hidden")) {
        wallpaperPopover.classList.add("hidden");
      } else if (advisorModal && !advisorModal.classList.contains("hidden")) {
        closeAdvisorModal();
      } else if (!settingsModal.classList.contains("hidden")) {
        closeSettings();
      } else if (!viewerOverlay.classList.contains("hidden")) {
        closeViewer(false);
      }
    }
  });

  chooseWallpaperBtn.addEventListener("click", () => wallpaperFileInput.click());
  wallpaperFileInput.addEventListener("change", () => {
    if (wallpaperFileInput.files && wallpaperFileInput.files[0]) {
      uploadWallpaperFile(wallpaperFileInput.files[0]);
    }
  });

  removeWallpaperBtn.addEventListener("click", async () => {
    try {
      const res = await fetch("/api/wallpaper", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        showToast(data?.error || "Failed to remove wallpaper.");
        return;
      }
      appState = data;
      updateWallpaperPreview();
      applyHomeWallpaper();
      syncColorControls();
      showToast("Home wallpaper removed.");
    } catch {
      showToast("Failed to remove wallpaper.");
    }
  });

  wallpaperDimInput.addEventListener("input", () => {
    const val = Number(wallpaperDimInput.value);
    wallpaperDimValue.textContent = `${val}%`;
    applyHomeWallpaper(val);
  });

  $("themeQuickBtn").addEventListener("click", async () => {
    const prev = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = prev === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: next }),
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      appState = data;
    } catch {
      applyTheme(prev);
      showToast("Could not save theme change.");
    }
  });

  // Intercept plain clicks on result/browse/picker/AI source links to open inside the viewer bar
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest("a.result-title, a.picker-card, a.browse-card, a.ai-source-card, a.ai-cite");
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href || href === "#") return;
    e.preventDefault();
    openInViewer(href, href);
  });

  $("viewerHomeBtn").addEventListener("click", () => closeViewer(true));
  $("viewerBackBtn").addEventListener("click", () => closeViewer(false));
  $("viewerCloseBtn").addEventListener("click", () => closeViewer(false));
  viewerUrlForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const next = viewerUrlInput.value.trim();
    if (!next) return;
    if (isUrlShortcut(next)) {
      closeViewer(false);
      runShortcut(next);
    } else if (next.startsWith("http://") || next.startsWith("https://") || (next.startsWith("/") && !next.startsWith("//"))) {
      openInViewer(next, next);
    } else {
      closeViewer(false);
      setAiModeActive(false);
      runNonAiSearch(next);
    }
  });

  window.addEventListener("popstate", () => {
    if (!viewerOverlay.classList.contains("hidden")) {
      closeViewer(false);
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("q")) {
      setAiModeActive(false);
      runNonAiSearch(params.get("q"), false, { skipAutocorrect: params.get("no_correct") === "1" });
    } else if (params.get("view") === "browse") {
      openBrowse(false);
    } else if (params.get("view") === "ai" && appState?.config?.ollama_enabled) {
      openAiModeWithPrompt("", false);
    } else {
      navRequestId += 1;
      setAiModeActive(false);
      showView("home");
    }
  });

  // --- Setup Advisor Modal ---
  const openAdvisorBtn = $("openAdvisorBtn");
  const advisorModal = $("advisorModal");
  const closeAdvisorBtn = $("closeAdvisorBtn");
  const advisorDoneBtn = $("advisorDoneBtn");
  const advisorOfflineBtn = $("advisorOfflineBtn");
  const advisorOnlineBtn = $("advisorOnlineBtn");
  const advisorLastUpdated = $("advisorLastUpdated");
  const advisorUpdateListsBtn = $("advisorUpdateListsBtn");
  const advisorScanPcBtn = $("advisorScanPcBtn");
  const advisorScanSummary = $("advisorScanSummary");
  const advRamInput = $("advRamInput");
  const advCpuInput = $("advCpuInput");
  const advDiskInput = $("advDiskInput");
  const advVramInput = $("advVramInput");
  const advBudgetInput = $("advBudgetInput");
  const advisorGetRecsBtn = $("advisorGetRecsBtn");
  const advisorBenchmarkBtn = $("advisorBenchmarkBtn");
  const advisorBenchmarkOut = $("advisorBenchmarkOut");
  const advisorResults = $("advisorResults");

  let advisorOnlineMode = false;
  const advisorPrefs = {
    chat_style: "straightforward",
    is_coder: false,
    speed: "balanced",
  };

  function syncAdvisorModeUi() {
    if (!advisorOfflineBtn || !advisorOnlineBtn || !advisorUpdateListsBtn) return;
    advisorOfflineBtn.classList.toggle("active", !advisorOnlineMode);
    advisorOnlineBtn.classList.toggle("active", advisorOnlineMode);
    advisorUpdateListsBtn.classList.toggle("hidden", !advisorOnlineMode);
  }

  function renderAdvisorStateMeta(state) {
    if (!advisorLastUpdated || !state) return;
    const benchNote = state.local_benchmark_count ? ` · ${state.local_benchmark_count} tested locally` : "";
    if (state.last_updated) {
      advisorLastUpdated.textContent = `Last updated: ${state.last_updated} (${state.ollama_count} AIs · ${state.kiwix_count} Kiwix${benchNote})`;
    } else {
      advisorLastUpdated.textContent = `Starter list — not yet updated (${state.ollama_count} AIs · ${state.kiwix_count} Kiwix${benchNote})`;
    }
  }

  async function openAdvisorModal() {
    if (!advisorModal) return;
    advisorModal.classList.remove("hidden");
    syncAdvisorModeUi();
    try {
      const res = await fetch("/api/advisor/state");
      if (res.ok) {
        renderAdvisorStateMeta(await res.json());
      }
    } catch {
      // Keep default text if unreachable
    }
  }

  function closeAdvisorModal() {
    if (!advisorModal) return;
    advisorModal.classList.add("hidden");
  }

  if (openAdvisorBtn) {
    openAdvisorBtn.addEventListener("click", openAdvisorModal);
  }
  if (closeAdvisorBtn) {
    closeAdvisorBtn.addEventListener("click", closeAdvisorModal);
  }
  if (advisorDoneBtn) {
    advisorDoneBtn.addEventListener("click", closeAdvisorModal);
  }
  if (advisorModal) {
    advisorModal.addEventListener("click", (e) => {
      if (e.target === advisorModal) closeAdvisorModal();
    });
  }
  if (advisorOfflineBtn) {
    advisorOfflineBtn.addEventListener("click", () => {
      advisorOnlineMode = false;
      syncAdvisorModeUi();
    });
  }
  if (advisorOnlineBtn) {
    advisorOnlineBtn.addEventListener("click", () => {
      advisorOnlineMode = true;
      syncAdvisorModeUi();
    });
  }

  // Preference segmented buttons
  document.querySelectorAll("#advisorModal [data-pref]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.pref;
      const val = btn.dataset.value;
      if (key === "is_coder") {
        advisorPrefs.is_coder = val === "true";
      } else {
        advisorPrefs[key] = val;
      }
      const group = btn.parentElement;
      if (group) {
        group.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      }
    });
  });

  if (advisorScanPcBtn) {
    advisorScanPcBtn.addEventListener("click", async () => {
      const prevText = advisorScanPcBtn.textContent;
      advisorScanPcBtn.disabled = true;
      advisorScanPcBtn.textContent = "Scanning...";
      try {
        const res = await fetch("/api/advisor/specs");
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        if (data.ram_gb > 0) advRamInput.value = String(data.ram_gb);
        if (data.cpu_cores > 0) advCpuInput.value = String(data.cpu_cores);
        if (data.free_disk_gb > 0) {
          advDiskInput.value = String(data.free_disk_gb);
          // Suggest a comfortable default Kiwix budget (~40% of free space, capped at 120 GB)
          const suggested = Math.max(5, Math.min(120, Math.round(data.free_disk_gb * 0.4)));
          advBudgetInput.value = String(suggested);
        }
        advVramInput.value = String(data.vram_gb || 0);
        if (advisorScanSummary) {
          const gpuNote = data.gpu_name ? ` · GPU: ${data.gpu_name} (${data.vram_gb} GB VRAM)` : " · No NVIDIA GPU detected (CPU/RAM mode)";
          advisorScanSummary.textContent = `Detected ${data.os_name}: ${data.ram_gb} GB RAM · ${data.cpu_cores} cores · ${data.free_disk_gb} GB free${gpuNote}`;
          advisorScanSummary.classList.remove("hidden");
        }
        showToast("PC specs loaded — you can edit any field manually.");
      } catch (err) {
        showToast(`Could not scan PC specs (${err.message || err}).`);
      } finally {
        advisorScanPcBtn.disabled = false;
        advisorScanPcBtn.textContent = prevText;
      }
    });
  }

  if (advisorUpdateListsBtn) {
    advisorUpdateListsBtn.addEventListener("click", async () => {
      const prevText = advisorUpdateListsBtn.textContent;
      advisorUpdateListsBtn.disabled = true;
      advisorUpdateListsBtn.textContent = "Updating...";
      try {
        const res = await fetch("/api/advisor/update", { method: "POST" });
        const data = await res.json();
        if (data?.state) renderAdvisorStateMeta(data.state);
        if (!res.ok || !data?.ok) {
          showToast(data?.error || "Could not update lists right now.");
          return;
        }
        const parts = [];
        if (data.kiwix_updated) parts.push("Kiwix");
        if (data.ollama_updated) parts.push("Ollama");
        showToast(`Updated ${parts.join(" & ")} lists!`);
      } catch (err) {
        showToast(`Update failed (${err.message || err}).`);
      } finally {
        advisorUpdateListsBtn.disabled = false;
        advisorUpdateListsBtn.textContent = prevText;
      }
    });
  }

  if (advisorBenchmarkBtn) {
    advisorBenchmarkBtn.addEventListener("click", async () => {
      const prevText = advisorBenchmarkBtn.textContent;
      advisorBenchmarkBtn.disabled = true;
      advisorBenchmarkBtn.textContent = "Testing...";
      if (advisorBenchmarkOut) {
        advisorBenchmarkOut.innerHTML = `<p class="advisor-rec-meta">Running quick speed test on installed Ollama models...</p>`;
        advisorBenchmarkOut.classList.remove("hidden");
      }
      try {
        const res = await fetch("/api/advisor/benchmark", { method: "POST" });
        const data = await res.json();
        if (data?.state) renderAdvisorStateMeta(data.state);
        if (!res.ok || !data?.ok) {
          if (advisorBenchmarkOut) {
            advisorBenchmarkOut.innerHTML = `<p class="advisor-rec-meta">${escapeHtml(data?.error || "Could not run benchmark.")}</p>`;
          }
          return;
        }
        if (advisorBenchmarkOut) {
          const rows = (data.results || []).map((r, idx) => `
            <div class="advisor-bench-row">
              <div>
                <strong>#${idx + 1} ${escapeHtml(r.model)}</strong>
                <span class="advisor-cred-badge local">Tested on this PC</span>
              </div>
              <div class="advisor-rec-meta">
                <strong>${escapeHtml(r.tokens_per_sec)} tok/s</strong> (${escapeHtml(r.speed_tier)}) · ${escapeHtml(r.total_sec)}s total
              </div>
            </div>`).join("");
          const errNote = (data.errors || []).length
            ? `<p class="advisor-rec-meta">Skipped: ${escapeHtml(data.errors.join("; "))}</p>`
            : "";
          advisorBenchmarkOut.innerHTML = rows + errNote;
        }
        showToast("Benchmark saved! Re-run Get Recommendations to rank with real speeds.");
      } catch (err) {
        if (advisorBenchmarkOut) {
          advisorBenchmarkOut.innerHTML = `<p class="advisor-rec-meta">Benchmark failed (${escapeHtml(err.message || err)}).</p>`;
        }
      } finally {
        advisorBenchmarkBtn.disabled = false;
        advisorBenchmarkBtn.textContent = prevText;
      }
    });
  }

  function renderAdvisorResults(data) {
    if (!advisorResults) return;
    const ollamaRecs = data.ollama_recommendations || [];
    const aiSettings = data.suggested_ai_settings || {};
    const kiwixBundle = data.kiwix_bundle || [];
    const kiwixSkipped = data.kiwix_skipped || [];

    const ollamaHtml = ollamaRecs.map((m, idx) => {
      const bench = m.benchmark || {};
      const badgeCls = bench.source === "local_benchmark"
        ? "local"
        : (bench.source === "community" ? "community" : "");
      const speedText = bench.tokens_per_sec
        ? (bench.source === "local_benchmark"
            ? `${bench.tokens_per_sec} tok/s measured (${bench.speed_tier || ""})`
            : `~${bench.tokens_per_sec} tok/s ${bench.env_label || "est."}`)
        : "";
      return `
      <div class="advisor-rec-card">
        <div class="advisor-rec-top">
          <span class="advisor-rec-title">#${idx + 1} ${escapeHtml(m.name || m.id)}</span>
          <span class="advisor-rec-meta">~${escapeHtml(m.size_gb)} GB · ${escapeHtml(m.fit_label || "")}</span>
        </div>
        <div class="advisor-rec-actions">
          ${bench.credibility_label ? `<span class="advisor-cred-badge ${badgeCls}">${escapeHtml(bench.credibility_label)}</span>` : ""}
          ${speedText ? `<span class="advisor-rec-meta">${escapeHtml(speedText)}</span>` : ""}
        </div>
        <p class="advisor-rec-summary">${escapeHtml(m.summary || "")}</p>
        <div class="advisor-rec-meta">${escapeHtml(m.why || "")}</div>
        <div class="advisor-rec-actions">
          <code class="advisor-cmd-code">${escapeHtml(m.pull_cmd || ("ollama pull " + m.id))}</code>
          <button type="button" class="secondary-btn advisor-copy-btn" data-copy="${escapeHtml(m.pull_cmd || ("ollama pull " + m.id))}">Copy</button>
          ${advisorOnlineMode && m.url ? `<a class="secondary-btn advisor-link-btn" href="${escapeHtml(m.url)}" target="_blank" rel="noopener">Open on Ollama ↗</a>` : ""}
        </div>
      </div>`;
    }).join("");

    const topicLabels = {
      wikipedia: "Wikipedia",
      simple_wiki: "Simple Wiki",
      books: "Books",
      howto: "How-To",
      medical: "Medical",
      tech: "Tech",
      science: "Science",
      reference: "Reference",
    };

    const kiwixHtml = kiwixBundle.length
      ? kiwixBundle.map((z) => `
        <div class="advisor-rec-card">
          <div class="advisor-rec-top">
            <span class="advisor-rec-title">${escapeHtml(z.title)}</span>
            <span class="advisor-rec-meta">${escapeHtml(topicLabels[z.topic] || z.topic)} · ~${escapeHtml(z.size_gb)} GB${z.updated ? ` · ${escapeHtml(z.updated)}` : ""}</span>
          </div>
          ${z.summary ? `<p class="advisor-rec-summary">${escapeHtml(z.summary)}</p>` : ""}
          ${advisorOnlineMode && z.url ? `<div class="advisor-rec-actions"><a class="secondary-btn advisor-link-btn" href="${escapeHtml(z.url)}" target="_blank" rel="noopener">Download / View ↗</a></div>` : ""}
        </div>`).join("")
      : `<p class="advisor-rec-summary">No archives fit inside ${escapeHtml(data.budget_gb)} GB for the selected topics. Try raising your budget.</p>`;

    const skippedHtml = kiwixSkipped.length
      ? `<p class="advisor-rec-meta" style="margin-top:8px;">Too large for remaining budget: ${kiwixSkipped.map((z) => `${escapeHtml(z.title)} (~${escapeHtml(z.size_gb)} GB)`).join(", ")}</p>`
      : "";

    advisorResults.innerHTML = `
      <div class="advisor-rec-group">
        <h4>Recommended Ollama AI</h4>
        ${aiSettings.tip ? `<p class="advisor-tip">💡 ${escapeHtml(aiSettings.tip)}</p>` : ""}
        <div class="advisor-card-list">${ollamaHtml}</div>
      </div>
      <div class="advisor-rec-group">
        <h4>Best Kiwix Bundle for ${escapeHtml(data.budget_gb)} GB</h4>
        <div class="advisor-storage-summary">
          Estimated total: <strong>${escapeHtml(data.used_gb)} GB</strong> / ${escapeHtml(data.budget_gb)} GB (${escapeHtml(data.remaining_gb)} GB remaining)
        </div>
        <div class="advisor-card-list">${kiwixHtml}</div>
        ${skippedHtml}
      </div>`;

    advisorResults.querySelectorAll(".advisor-copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const text = btn.dataset.copy || "";
        try {
          await navigator.clipboard.writeText(text);
          showToast(`Copied: ${text}`);
        } catch {
          showToast(text);
        }
      });
    });

    if (data.cache_state) {
      renderAdvisorStateMeta(data.cache_state);
    }
    advisorResults.classList.remove("hidden");
    advisorResults.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  if (advisorGetRecsBtn) {
    advisorGetRecsBtn.addEventListener("click", async () => {
      const checkedTopics = Array.from(
        document.querySelectorAll("#advisorModal .advisor-topic-chip input:checked")
      ).map((el) => el.value);

      const payload = {
        specs: {
          ram_gb: Number(advRamInput.value) || 8,
          cpu_cores: Number(advCpuInput.value) || 4,
          free_disk_gb: Number(advDiskInput.value) || 50,
          vram_gb: Number(advVramInput.value) || 0,
        },
        prefs: { ...advisorPrefs },
        kiwix_plan: {
          budget_gb: Number(advBudgetInput.value) || 20,
          topics: checkedTopics,
        },
      };

      advisorGetRecsBtn.disabled = true;
      advisorGetRecsBtn.textContent = "Calculating...";
      try {
        const res = await fetch("/api/advisor/recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        renderAdvisorResults(data);
      } catch (err) {
        showToast(`Could not generate recommendations (${err.message || err}).`);
      } finally {
        advisorGetRecsBtn.disabled = false;
        advisorGetRecsBtn.textContent = "Get Recommendations";
      }
    });
  }

  // Init
  loadConfig().then(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("q")) runNonAiSearch(params.get("q"), false, { skipAutocorrect: params.get("no_correct") === "1" });
    else if (params.get("view") === "browse") openBrowse(false);
    else if (params.get("view") === "ai" && appState?.config?.ollama_enabled) openAiModeWithPrompt("", false);
    else showView("home");
  });
})();
