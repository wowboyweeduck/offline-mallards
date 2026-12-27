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
  const wikiPickerView = $("wikiPickerView");
  const wikiPickerTitle = $("wikiPickerTitle");
  const wikiPickerSub = $("wikiPickerSub");
  const wikiPickerList = $("wikiPickerList");
  const wikiSearchFallbackBtn = $("wikiSearchFallbackBtn");
  const browseView = $("browseView");
  let lastWikiTerm = "";
  const homeSearchForm = $("homeSearchForm");
  const homeSearchInput = $("homeSearchInput");
  const statusLine = $("statusLine");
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
  const duplicateLabelInput = $("duplicateLabelInput");
  const sourcesList = $("sourcesList");
  const kiwixNotice = $("kiwixNotice");
  const themeLightBtn = $("themeLightBtn");
  const themeDarkBtn = $("themeDarkBtn");
  const toastEl = $("toast");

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
    const div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
  }

  let currentView = "home";

  function showView(name) {
    currentView = name;
    homeView.classList.toggle("hidden", name !== "home");
    resultsView.classList.toggle("hidden", name !== "results");
    wikiPickerView.classList.toggle("hidden", name !== "wikiPicker");
    browseView.classList.toggle("hidden", name !== "browse");

    const showCompactHeader = name !== "home";
    headerLogo.classList.toggle("hidden", !showCompactHeader);
    headerSearchForm.classList.toggle("hidden", !showCompactHeader);
    topbar.classList.toggle("scrolled", showCompactHeader);
  }

  function openInViewer(url, displayLabel = "") {
    if (!url) return;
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
    return cleaned.endsWith(".com") || cleaned.endsWith(".wiki");
  }

  async function runShortcut(raw, pushUrl = true) {
    const q = (raw || "").trim();
    homeSearchInput.value = q;
    headerSearchInput.value = q;
    if (pushUrl) history.pushState({}, "", `/?q=${encodeURIComponent(q)}`);

    const cleanedLower = q.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();
    if (cleanedLower.endsWith(".wiki")) {
      showView("wikiPicker");
      wikiPickerTitle.textContent = "Finding matching wikis...";
      wikiPickerSub.textContent = `Checking your enabled Kiwix archives for "${q}"`;
      wikiPickerList.innerHTML = "";
    }

    const res = await fetch(`/api/resolve?input=${encodeURIComponent(q)}`);
    const data = await res.json();

    if (data.type === "html_redirect") {
      showToast(`Opening ${data.name}...`);
      openInViewer(data.url, data.raw);
      return;
    }

    if (data.type === "html_not_found") {
      showView("results");
      resultsMeta.textContent = `Shortcut: ${data.raw}`;
      resultsList.innerHTML = `
        <div class="empty-state">
          <p>No local HTML folder matched <strong>${escapeHtml(data.raw)}</strong>.</p>
          <p style="margin-top:8px;font-size:0.86rem;">Put a folder inside <code>html_files/</code> (for example <code>duck_soccer/</code> for <code>duck_soccer.com</code>).</p>
          <button type="button" id="fallbackSearchBtn" class="secondary-btn" style="margin-top:14px;">Search for "${escapeHtml(data.term)}" instead</button>
        </div>`;
      $("fallbackSearchBtn").addEventListener("click", () => runRegularSearch(data.term, true));
      return;
    }

    if (data.type === "wiki_picker") {
      lastWikiTerm = data.term;
      showView("wikiPicker");
      wikiPickerTitle.textContent = `Choose a wiki for "${data.term}"`;
      if (!data.matches.length) {
        wikiPickerSub.textContent = `No enabled Kiwix archive has an exact page named "${data.term}".`;
        wikiPickerList.innerHTML = `
          <div class="empty-state">
            <p>Try searching all results below, or check your enabled Kiwix files in Settings (⚙️).</p>
          </div>`;
      } else {
        wikiPickerSub.textContent = `${data.matches.length} wiki archive${data.matches.length === 1 ? "" : "s"} matched — ordered by your hierarchy.`;
        wikiPickerList.innerHTML = data.matches.map((m, idx) => `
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
    const res = await fetch("/api/config");
    appState = await res.json();
    applyTheme(appState.config.theme);
    const s = appState.stats;
    statusLine.textContent = `${s.html_app_count} HTML app${s.html_app_count === 1 ? "" : "s"} · ${s.enabled_zim_count}/${s.zim_count} Kiwix archives enabled (${s.zim_total_size})`;
    return appState;
  }

  async function runSearch(query, pushUrl = true) {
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
    return runRegularSearch(q, pushUrl);
  }

  async function runRegularSearch(query, pushUrl = true) {
    const q = (query || "").trim();
    if (!q) {
      if (pushUrl) history.pushState({}, "", "/");
      showView("home");
      homeSearchInput.focus();
      return;
    }

    homeSearchInput.value = q;
    headerSearchInput.value = q;
    if (pushUrl) history.pushState({}, "", `/?q=${encodeURIComponent(q)}`);

    showView("results");
    resultsMeta.textContent = "Searching...";
    resultsList.innerHTML = "";

    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();

    const dupLabel = data.duplicate_label || "Show other results with same name";
    resultsMeta.textContent = `${data.total_grouped} result${data.total_grouped === 1 ? "" : "s"} (${data.elapsed_ms} ms)` +
      (data.total_raw > data.total_grouped ? ` · ${data.total_raw - data.total_grouped} same-name duplicate${data.total_raw - data.total_grouped === 1 ? "" : "s"} grouped` : "");

    if (!data.results.length) {
      resultsList.innerHTML = `
        <div class="empty-state">
          <p>No results found for <strong>${escapeHtml(q)}</strong>.</p>
          <p style="margin-top:8px;font-size:0.86rem;">Check Settings (⚙️) to make sure your Kiwix files and HTML folder are enabled.</p>
        </div>`;
      return;
    }

    resultsList.innerHTML = "";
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
  }

  async function openBrowse() {
    history.pushState({}, "", "/?view=browse");
    showView("browse");
    const res = await fetch("/api/browse");
    const data = await res.json();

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
        const href = z.open_url ? `href="${escapeHtml(z.open_url)}"` : "";
        return `
          <a class="browse-card ${disabled ? "disabled" : ""}" ${href}>
            <div class="browse-card-title">📚 ${escapeHtml(z.book_title || z.name)}</div>
            <div class="browse-card-desc">${escapeHtml(z.filename)}</div>
            <div class="browse-card-desc">${escapeHtml(z.size_label || "")} · ${z.enabled ? "Enabled in search" : "Hidden from search"}</div>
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

      const subtitle = src.type === "html"
        ? "Folder names (underscores → spaces)"
        : `${src.filename || src.id}${src.size_label ? " · " + src.size_label : ""}`;

      row.innerHTML = `
        <span class="source-rank">#${index + 1}</span>
        <input type="checkbox" ${src.enabled ? "checked" : ""} aria-label="Enable ${escapeHtml(src.name)}" />
        <div class="source-info">
          <div class="source-name">${src.type === "html" ? "📄 " : "📚 "}${escapeHtml(src.book_title || src.name)}</div>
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
        if (dragIndex === null || dragIndex === index) return;
        const [moved] = draftSources.splice(dragIndex, 1);
        draftSources.splice(index, 0, moved);
        renderDraftSources();
      });

      sourcesList.appendChild(row);
    });
  }

  async function openSettings() {
    await loadConfig();
    draftTheme = appState.config.theme || "light";
    draftSources = appState.sources.map((s) => ({ ...s }));

    kiwixDirInput.value = appState.config.kiwix_dir;
    htmlDirInput.value = appState.config.html_dir;
    duplicateLabelInput.value = appState.config.duplicate_label;
    applyTheme(draftTheme);
    renderDraftSources();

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
    settingsModal.classList.add("hidden");
  }

  async function saveSettings() {
    const saveBtn = $("saveSettingsBtn");
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";
    try {
      const payload = {
        theme: draftTheme,
        kiwix_dir: kiwixDirInput.value.trim(),
        html_dir: htmlDirInput.value.trim(),
        duplicate_label: duplicateLabelInput.value.trim(),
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
      appState = await res.json();
      applyTheme(appState.config.theme);
      const st = appState.stats;
      statusLine.textContent = `${st.html_app_count} HTML app${st.html_app_count === 1 ? "" : "s"} · ${st.enabled_zim_count}/${st.zim_count} Kiwix archives enabled (${st.zim_total_size})`;
      settingsModal.classList.add("hidden");
      showToast("Settings saved!");

      // Refresh current view
      const params = new URLSearchParams(window.location.search);
      if (params.get("q")) runSearch(params.get("q"), false);
      else if (params.get("view") === "browse") openBrowse();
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
    history.pushState({}, "", "/");
    showView("home");
    homeSearchInput.focus();
  });

  $("browseBtn").addEventListener("click", openBrowse);
  $("homeBrowseBtn").addEventListener("click", openBrowse);
  wikiSearchFallbackBtn.addEventListener("click", () => runRegularSearch(lastWikiTerm, true));
  $("settingsBtn").addEventListener("click", openSettings);
  $("closeSettingsBtn").addEventListener("click", closeSettings);
  $("cancelSettingsBtn").addEventListener("click", closeSettings);
  $("saveSettingsBtn").addEventListener("click", saveSettings);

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

  $("themeQuickBtn").addEventListener("click", async () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    const res = await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: next }),
    });
    appState = await res.json();
  });

  // Intercept plain clicks on result/browse/picker links to open inside the viewer bar
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest("a.result-title, a.picker-card, a.browse-card");
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href || href === "#") return;
    e.preventDefault();
    const titleEl = link.querySelector(".result-title, .browse-card-title");
    const label = (titleEl ? titleEl.textContent : link.textContent).trim();
    openInViewer(href, `${label} — ${href}`);
  });

  $("viewerHomeBtn").addEventListener("click", () => closeViewer(true));
  $("viewerBackBtn").addEventListener("click", () => closeViewer(false));
  $("viewerCloseBtn").addEventListener("click", () => closeViewer(false));
  viewerUrlForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const next = viewerUrlInput.value.trim();
    if (!next) return;
    if (next.startsWith("http://") || next.startsWith("https://") || next.startsWith("/html/")) {
      openInViewer(next, next);
    } else {
      closeViewer(false);
      runSearch(next);
    }
  });

  window.addEventListener("popstate", () => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("q")) runSearch(params.get("q"), false);
    else if (params.get("view") === "browse") openBrowse();
    else showView("home");
  });

  // Init
  loadConfig().then(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("q")) runSearch(params.get("q"), false);
    else if (params.get("view") === "browse") openBrowse();
    else showView("home");
  });
})();
