(() => {
  let appState = null;
  let draftSources = [];
  let draftTheme = "light";
  let draftHistoryMode = "off";
  let dragIndex = null;

  const $ = (id) => document.getElementById(id);

  const isEmbeddedTab = window.self !== window.top;
  const tabBar = $("tabBar");
  const tabList = $("tabList");
  const newTabBtn = $("newTabBtn");
  const tabFramesHost = $("tabFramesHost");
  const viewerNewTabBtn = $("viewerNewTabBtn");
  const bookmarksBar = $("bookmarksBar");
  const viewerBookmarkBtn = $("viewerBookmarkBtn");
  const bookmarkContextMenu = $("bookmarkContextMenu");
  let bookmarksState = [];
  let currentViewerBookmarkMeta = { url: "", title: "", icon: "🌐" };
  let tabSeq = 1;
  let primaryTabActiveInRoster = true;
  const tabsState = [
    { id: "primary", title: "Offline Mallards", icon: "🦆", url: "/", isPrimary: true, frameEl: null },
  ];
  let activeTabId = "primary";

  function notifyParentTabMeta(title, icon) {
    if (!isEmbeddedTab) return;
    try {
      window.parent.postMessage({ type: "mallards-tab-update", title, icon }, window.location.origin);
    } catch {
      // Ignore cross-origin or detached parent
    }
  }

  function updatePrimaryTabMeta(title, icon) {
    if (isEmbeddedTab) {
      notifyParentTabMeta(title, icon);
      return;
    }
    const primary = tabsState.find((t) => t.id === "primary");
    if (primary) {
      primary.title = title || "Offline Mallards";
      primary.icon = icon || "🦆";
      renderTabs();
    }
  }

  function renderTabs() {
    if (isEmbeddedTab || !tabBar || !tabList) return;
    tabBar.classList.remove("hidden");
    document.body.classList.add("has-tab-bar");
    tabList.innerHTML = "";
    tabsState.forEach((tab) => {
      const btn = document.createElement("div");
      btn.className = "tab-item" + (tab.id === activeTabId ? " active" : "");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", tab.id === activeTabId ? "true" : "false");
      btn.title = tab.title;

      const iconSpan = document.createElement("span");
      iconSpan.className = "tab-icon";
      iconSpan.textContent = tab.icon || "🦆";

      const titleSpan = document.createElement("span");
      titleSpan.className = "tab-title";
      titleSpan.textContent = tab.title || "New Tab";

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "tab-close";
      closeBtn.title = "Close tab";
      closeBtn.setAttribute("aria-label", `Close ${tab.title}`);
      closeBtn.textContent = "✕";
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeTab(tab.id);
      });

      btn.addEventListener("click", () => switchTab(tab.id));
      btn.addEventListener("auxclick", (e) => {
        if (e.button === 1) {
          e.preventDefault();
          closeTab(tab.id);
        }
      });

      btn.appendChild(iconSpan);
      btn.appendChild(titleSpan);
      btn.appendChild(closeBtn);
      tabList.appendChild(btn);
    });
    const activeEl = tabList.querySelector(".tab-item.active");
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      activeEl.scrollIntoView({ inline: "nearest", block: "nearest" });
    }
  }

  function broadcastToTabFrames(msg) {
    if (isEmbeddedTab) return;
    tabsState.forEach((t) => {
      if (t.frameEl && t.frameEl.contentWindow) {
        try {
          t.frameEl.contentWindow.postMessage(msg, window.location.origin);
        } catch {
          // Ignore sandboxed/cross-origin iframes
        }
      }
    });
  }

  [tabBar, bookmarksBar].forEach((bar) => {
    if (!bar) return;
    bar.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && bar.scrollWidth > bar.clientWidth) {
        e.preventDefault();
        bar.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  });

  let viewerWasOpenOnPrimary = false;

  function switchTab(tabId) {
    if (isEmbeddedTab) return;
    const target = tabsState.find((t) => t.id === tabId);
    if (!target) return;
    const prevWasPrimary = activeTabId === "primary";
    if (prevWasPrimary && !target.isPrimary && viewerOverlay && !viewerOverlay.classList.contains("hidden")) {
      viewerWasOpenOnPrimary = true;
      viewerOverlay.classList.add("hidden");
    }
    activeTabId = tabId;
    if (target.isPrimary) {
      if (tabFramesHost) tabFramesHost.classList.add("hidden");
      tabsState.forEach((t) => {
        if (t.frameEl) t.frameEl.classList.add("hidden");
      });
      if (viewerWasOpenOnPrimary && viewerOverlay) {
        viewerOverlay.classList.remove("hidden");
        document.body.style.overflow = "hidden";
        viewerWasOpenOnPrimary = false;
      } else {
        document.body.style.overflow = "";
      }
    } else {
      if (tabFramesHost) tabFramesHost.classList.remove("hidden");
      document.body.style.overflow = "hidden";
      tabsState.forEach((t) => {
        if (t.frameEl) {
          t.frameEl.classList.toggle("hidden", t.id !== tabId);
        }
      });
    }
    renderTabs();
  }

  function hideBookmarkContextMenu() {
    if (!bookmarkContextMenu) return;
    bookmarkContextMenu.classList.add("hidden");
    bookmarkContextMenu.innerHTML = "";
  }

  function syncViewerBookmarkStar() {
    if (!viewerBookmarkBtn) return;
    const url = currentViewerBookmarkMeta.url || "";
    const found = bookmarksState.some((b) => b.url === url);
    viewerBookmarkBtn.textContent = found ? "⭐" : "☆";
    viewerBookmarkBtn.classList.toggle("bookmarked", found);
    viewerBookmarkBtn.title = found ? "Remove bookmark" : "Bookmark this page";
  }

  function openBookmarkInApp(bm, forceNewTab = false) {
    if (!bm || !bm.url) return;
    if (forceNewTab || (!isEmbeddedTab && activeTabId !== "primary")) {
      openNewTab(bm.url, bm.title, bm.icon || "🌐", { reuseIfOpen: !forceNewTab });
    } else {
      openInViewer(bm.url, bm.title);
    }
  }

  function openBookmarkContextMenu(bm, clientX, clientY) {
    if (!bookmarkContextMenu || !bm) return;
    const isFav = Boolean(bm.favorite);
    bookmarkContextMenu.innerHTML = `
      <button type="button" class="bookmark-ctx-item" data-action="open">🌐 Open</button>
      <button type="button" class="bookmark-ctx-item" data-action="newtab">⧉ Open in New Tab</button>
      <div class="bookmark-ctx-divider"></div>
      <button type="button" class="bookmark-ctx-item" data-action="favorite">${isFav ? "☆ Remove from Favorites" : "⭐ Add to Favorites"}</button>
      <button type="button" class="bookmark-ctx-item" data-action="rename">✏️ Rename</button>
      <button type="button" class="bookmark-ctx-item danger" data-action="delete">🗑️ Delete Bookmark</button>
    `;
    bookmarkContextMenu.classList.remove("hidden");
    const rect = bookmarkContextMenu.getBoundingClientRect();
    const x = Math.min(clientX, window.innerWidth - rect.width - 8);
    const y = Math.min(clientY, window.innerHeight - rect.height - 8);
    bookmarkContextMenu.style.left = `${Math.max(8, x)}px`;
    bookmarkContextMenu.style.top = `${Math.max(8, y)}px`;

    bookmarkContextMenu.querySelectorAll(".bookmark-ctx-item").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const action = btn.dataset.action;
        hideBookmarkContextMenu();
        if (action === "open") {
          openBookmarkInApp(bm, false);
        } else if (action === "newtab") {
          openBookmarkInApp(bm, true);
        } else if (action === "favorite") {
          const res = await fetch("/api/bookmarks/update", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: bm.id, favorite: !isFav }),
          });
          if (res.ok) {
            const data = await res.json();
            bookmarksState = Array.isArray(data.items) ? data.items : bookmarksState;
            renderBookmarksBar();
            showToast(!isFav ? `Added "${bm.title}" to Favorites (will show in search)!` : `Removed "${bm.title}" from Favorites.`);
          }
        } else if (action === "rename") {
          const nextTitle = window.prompt("Bookmark name:", bm.title);
          if (nextTitle && nextTitle.trim()) {
            const res = await fetch("/api/bookmarks/update", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: bm.id, title: nextTitle.trim() }),
            });
            if (res.ok) {
              const data = await res.json();
              bookmarksState = Array.isArray(data.items) ? data.items : bookmarksState;
              renderBookmarksBar();
            }
          }
        } else if (action === "delete") {
          const res = await fetch("/api/bookmarks/delete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: bm.id }),
          });
          if (res.ok) {
            const data = await res.json();
            bookmarksState = Array.isArray(data.items) ? data.items : [];
            renderBookmarksBar();
            syncViewerBookmarkStar();
            showToast("Bookmark removed.");
          }
        }
      });
    });
  }

  function renderBookmarksBar() {
    if (isEmbeddedTab || !bookmarksBar) return;
    if (!bookmarksState.length) {
      bookmarksBar.classList.add("hidden");
      document.body.classList.remove("has-bookmarks-bar");
      bookmarksBar.innerHTML = "";
      return;
    }
    bookmarksBar.classList.remove("hidden");
    document.body.classList.add("has-bookmarks-bar");
    bookmarksBar.innerHTML = "";
    const sorted = [...bookmarksState].sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)));
    sorted.forEach((bm) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "bookmark-chip" + (bm.favorite ? " is-favorite" : "");
      chip.title = `${bm.title} (${bm.url}) — Right-click for Favorites & options`;

      if (bm.favorite) {
        const star = document.createElement("span");
        star.className = "bookmark-fav-star";
        star.textContent = "⭐";
        chip.appendChild(star);
      } else {
        const icon = document.createElement("span");
        icon.textContent = bm.icon || "🌐";
        chip.appendChild(icon);
      }

      const label = document.createElement("span");
      label.className = "bookmark-chip-label";
      label.textContent = bm.title;
      chip.appendChild(label);

      chip.addEventListener("click", (e) => {
        openBookmarkInApp(bm, e.metaKey || e.ctrlKey);
      });
      chip.addEventListener("auxclick", (e) => {
        if (e.button === 1) {
          e.preventDefault();
          openBookmarkInApp(bm, true);
        }
      });
      chip.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openBookmarkContextMenu(bm, e.clientX, e.clientY);
      });
      bookmarksBar.appendChild(chip);
    });
  }

  async function loadBookmarks() {
    try {
      const res = await fetch("/api/bookmarks");
      if (!res.ok) {
        bookmarksState = [];
        renderBookmarksBar();
        syncViewerBookmarkStar();
        return;
      }
      const data = await res.json();
      bookmarksState = Array.isArray(data?.items) ? data.items : [];
      renderBookmarksBar();
      syncViewerBookmarkStar();
    } catch {
      // Ignore bookmark load errors
    }
  }

  if (!isEmbeddedTab) {
    window.addEventListener("message", (e) => {
      if (e.origin !== window.location.origin || !e.data) return;
      if (e.data.type === "om-bookmarks-updated") {
        loadBookmarks().then(() => broadcastToTabFrames({ type: "om-bookmarks-updated" }));
      } else if (e.data.type === "om-profile-updated") {
        refreshAfterProfileChange();
      } else if (e.data.type === "om-open-new-tab" && e.data.url) {
        openNewTab(e.data.url, e.data.title || "New Tab", e.data.icon || "🌐", e.data.opts || {});
      }
    });
  } else {
    window.addEventListener("message", (e) => {
      if (e.origin !== window.location.origin || !e.data) return;
      if (e.data.type === "om-theme-updated" && (e.data.theme === "dark" || e.data.theme === "light")) {
        applyTheme(e.data.theme, true);
      } else if (e.data.type === "om-wallpaper-updated" && e.data.config) {
        if (appState && appState.config) {
          Object.assign(appState.config, e.data.config);
        }
        updateWallpaperPreview();
        applyHomeWallpaper();
        syncColorControls();
      } else if (e.data.type === "om-bookmarks-updated") {
        loadBookmarks();
      } else if (e.data.type === "om-profile-updated") {
        loadConfig();
        loadBookmarks();
        hideHistoryDropdown(homeHistoryDropdown);
        hideHistoryDropdown(headerHistoryDropdown);
      }
    });
  }

  if (viewerBookmarkBtn) {
    viewerBookmarkBtn.addEventListener("click", async () => {
      const url = currentViewerBookmarkMeta.url || viewerExternalBtn?.getAttribute("href") || "";
      if (!url || url === "#") return;
      const title = viewerUrlInput?.value.trim() || currentViewerBookmarkMeta.title || url;
      try {
        const res = await fetch("/api/bookmarks/toggle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url, title, icon: "🌐" }),
        });
        if (!res.ok) return;
        const data = await res.json();
        bookmarksState = Array.isArray(data.items) ? data.items : bookmarksState;
        renderBookmarksBar();
        syncViewerBookmarkStar();
        if (isEmbeddedTab && window.parent) {
          window.parent.postMessage({ type: "om-bookmarks-updated" }, window.location.origin);
        } else {
          broadcastToTabFrames({ type: "om-bookmarks-updated" });
        }
        showToast(data.bookmarked ? "Bookmarked! Right-click it on the bar to Add to Favorites." : "Removed from bookmarks.");
      } catch {
        showToast("Could not update bookmark.");
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (bookmarkContextMenu && !bookmarkContextMenu.contains(e.target)) {
      hideBookmarkContextMenu();
    }
  });
  window.addEventListener("blur", hideBookmarkContextMenu);

  function openNewTab(url = "/", title = "New Tab", icon = "🦆", opts = {}) {
    if (isEmbeddedTab) {
      if (window.parent && window.parent !== window) {
        try {
          window.parent.postMessage(
            { type: "om-open-new-tab", url, title, icon, opts },
            window.location.origin
          );
          return;
        } catch {
          // Fallback below
        }
      }
      if (opts.fallbackViewer || url.startsWith("/html/") || url.startsWith("/reads/")) {
        openInViewer(url, title);
      } else {
        window.location.href = url;
      }
      return;
    }
    if (opts.reuseIfOpen) {
      const existing = tabsState.find((t) => !t.isPrimary && t.url === url);
      if (existing) {
        switchTab(existing.id);
        return;
      }
    }
    if (url === "/" && !primaryTabActiveInRoster) {
      primaryTabActiveInRoster = true;
      const primary = { id: "primary", title: "Offline Mallards", icon: "🦆", url: "/", isPrimary: true, frameEl: null };
      tabsState.push(primary);
      navRequestId += 1;
      setAiModeActive(false);
      history.pushState({}, "", "/");
      showView("home");
      switchTab("primary");
      homeSearchInput.focus();
      return;
    }
    const id = `tab-${++tabSeq}`;
    const iframe = document.createElement("iframe");
    iframe.className = "tab-iframe hidden";
    iframe.title = title || "Offline Mallards Tab";
    const isUntrustedLocal = url.startsWith("/html/") || url.startsWith("/reads/");
    if (isUntrustedLocal) {
      iframe.setAttribute("sandbox", "allow-scripts allow-forms allow-popups");
    }
    iframe.src = url;
    iframe.dataset.tabId = id;
    if (tabFramesHost) tabFramesHost.appendChild(iframe);
    tabsState.push({ id, title, icon, url, isPrimary: false, frameEl: iframe });
    switchTab(id);
  }

  function closeTab(tabId) {
    if (isEmbeddedTab) return;
    const idx = tabsState.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    const tab = tabsState[idx];

    if (tabsState.length === 1) {
      if (tab.isPrimary) {
        navRequestId += 1;
        cancelResultsLoader();
        clearActiveToolIntervals();
        if (aiAbortController) {
          aiAbortController.abort();
          aiAbortController = null;
        }
        viewerWasOpenOnPrimary = false;
        if (viewerOverlay) viewerOverlay.classList.add("hidden");
        if (viewerFrame) viewerFrame.src = "about:blank";
        document.body.style.overflow = "";
        setAiModeActive(false);
        history.pushState({}, "", "/");
        showView("home");
        homeSearchInput.focus();
        return;
      }
      if (tab.frameEl) tab.frameEl.remove();
      tabsState.splice(0, 1);
      primaryTabActiveInRoster = true;
      tabsState.push({ id: "primary", title: "Offline Mallards", icon: "🦆", url: "/", isPrimary: true, frameEl: null });
      navRequestId += 1;
      setAiModeActive(false);
      history.pushState({}, "", "/");
      showView("home");
      switchTab("primary");
      return;
    }

    if (tab.isPrimary) {
      primaryTabActiveInRoster = false;
      viewerWasOpenOnPrimary = false;
      cancelResultsLoader();
      clearActiveToolIntervals();
      if (aiAbortController) {
        aiAbortController.abort();
        aiAbortController = null;
      }
      if (viewerOverlay) viewerOverlay.classList.add("hidden");
      if (viewerFrame) viewerFrame.src = "about:blank";
      document.body.style.overflow = "";
    } else if (tab.frameEl) {
      tab.frameEl.remove();
    }
    tabsState.splice(idx, 1);

    if (activeTabId === tabId) {
      const next = tabsState[Math.min(idx, tabsState.length - 1)];
      switchTab(next.id);
    } else {
      renderTabs();
    }
  }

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
  const homeHistoryDropdown = $("homeHistoryDropdown");
  const headerHistoryDropdown = $("headerHistoryDropdown");
  const historyDaysWrap = $("historyDaysWrap");
  const historyDaysInput = $("historyDaysInput");
  const clearHistoryBtn = $("clearHistoryBtn");
  const historyModeBtns = Array.from(document.querySelectorAll(".history-mode-btn"));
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
  const translatorCardHost = $("translatorCardHost");
  const toolCardHost = $("toolCardHost");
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
  const translatorEnabledToggle = $("translatorEnabledToggle");
  const translatorSettingsFields = $("translatorSettingsFields");
  const translatorDirInput = $("translatorDirInput");
  const translatorStorageBadge = $("translatorStorageBadge");
  const translatorPacksList = $("translatorPacksList");
  let translatorStatusCache = null;
  let translatorEnginePromise = null;
  let translatorInstance = null;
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

  function applyTheme(theme, fromBroadcast = false) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    themeQuickIcon.textContent = t === "dark" ? "☀️" : "🌙";
    themeLightBtn.classList.toggle("active", t === "light");
    themeDarkBtn.classList.toggle("active", t === "dark");
    if (!fromBroadcast && !isEmbeddedTab) {
      broadcastToTabFrames({ type: "om-theme-updated", theme: t });
    }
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
      broadcastToTabFrames({
        type: "om-wallpaper-updated",
        config: {
          home_bg_mode: data.config.home_bg_mode,
          home_bg_color: data.config.home_bg_color,
          home_wallpaper_url: data.config.home_wallpaper_url,
          home_wallpaper_dim: data.config.home_wallpaper_dim,
        },
      });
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
    if (name !== "results") {
      clearActiveToolIntervals();
    }
    browseView.classList.toggle("hidden", name !== "browse");

    const showCompactHeader = name !== "home";
    headerLogo.classList.toggle("hidden", !showCompactHeader);
    headerSearchForm.classList.toggle("hidden", !showCompactHeader);
    topbar.classList.toggle("scrolled", showCompactHeader);
    applyHomeWallpaper();
    if (name === "home") {
      updatePrimaryTabMeta("Offline Mallards", "🦆");
    } else if (name === "ai") {
      updatePrimaryTabMeta("AI Mode", "✨");
    } else if (name === "browse") {
      updatePrimaryTabMeta("Browse Library", "📂");
    } else if (name === "wikiPicker") {
      updatePrimaryTabMeta("Wiki Picker", "📚");
    } else if (name === "results") {
      const q = (homeSearchInput?.value || headerSearchInput?.value || "").trim();
      updatePrimaryTabMeta(q ? `${q} - Search` : "Search", "🔍");
    }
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
    currentViewerBookmarkMeta = { url, title: displayLabel || url, icon: "🌐" };
    syncViewerBookmarkStar();
    updatePrimaryTabMeta(displayLabel || url, "🌐");
  }

  function closeViewer(goHome = false) {
    viewerOverlay.classList.add("hidden");
    viewerFrame.src = "about:blank";
    document.body.style.overflow = "";
    if (goHome) {
      history.pushState({}, "", "/");
      showView("home");
      homeSearchInput.focus();
    } else {
      showView(currentView);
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
    if (q && appState?.config?.search_history_mode && appState.config.search_history_mode !== "off") {
      fetch("/api/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      }).catch(() => {});
    }

    const cleanedLower = q.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();
    const isWikiShortcut = cleanedLower.endsWith("." + getShortcutExts().wiki);
    if (isWikiShortcut) {
      showView("wikiPicker");
      wikiPickerTitle.textContent = "Finding matching wikis...";
      wikiPickerSub.textContent = `Checking your enabled Kiwix archives for "${q}"`;
      wikiPickerList.innerHTML = "";
    }

    const prepareShortcutResultsView = () => {
      cancelResultsLoader();
      clearActiveToolIntervals();
      if (resultsAutocorrectHost) {
        resultsAutocorrectHost.innerHTML = "";
        resultsAutocorrectHost.classList.add("hidden");
      }
      if (translatorCardHost) {
        translatorCardHost.innerHTML = "";
        translatorCardHost.classList.add("hidden");
      }
      if (toolCardHost) {
        toolCardHost.innerHTML = "";
        toolCardHost.classList.add("hidden");
      }
      if (resultsContent) {
        resultsContent.style.opacity = "1";
        resultsContent.classList.remove("hidden");
      }
      showView("results");
    };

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
        prepareShortcutResultsView();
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
      prepareShortcutResultsView();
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
      prepareShortcutResultsView();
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
      prepareShortcutResultsView();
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
      prepareShortcutResultsView();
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
      prepareShortcutResultsView();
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
      if (typeof syncProfileUI === "function") syncProfileUI();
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
    inlineCodes.forEach((codeHtml, i) => {
      htmlStr = htmlStr.replace(`@@INLINECODE_${i}@@`, () => codeHtml);
    });
    inlineMaths.forEach((expr, i) => {
      htmlStr = htmlStr.replace(`@@MATHINLINE_${i}@@`, () => expr);
    });
    mathBlocks.forEach((block, i) => {
      htmlStr = htmlStr.replace(`@@MATHBLOCK_${i}@@`, () => block);
    });
    codeBlocks.forEach((block, i) => {
      htmlStr = htmlStr.replace(`@@CODEBLOCK_${i}@@`, () => block);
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
    clearActiveToolIntervals();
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
    if (translatorCardHost) {
      translatorCardHost.innerHTML = "";
      translatorCardHost.classList.add("hidden");
    }
    if (toolCardHost) {
      toolCardHost.innerHTML = "";
      toolCardHost.classList.add("hidden");
    }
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
      finishResultsLoader(loader, async () => {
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

    finishResultsLoader(loader, async () => {
      const dupLabel = data.duplicate_label || "Show other results with same name";
      resultsMeta.textContent = `${data.total_grouped} result${data.total_grouped === 1 ? "" : "s"} (${data.elapsed_ms} ms)` +
        (data.total_raw > data.total_grouped ? ` · ${data.total_raw - data.total_grouped} same-name duplicate${data.total_raw - data.total_grouped === 1 ? "" : "s"} grouped` : "");

      resultsList.innerHTML = "";
      const translatorShown = await renderTranslatorCardIfMatched(effectiveQuery, reqId);
      if (reqId !== navRequestId) return;
      const toolShown = renderToolCardIfMatched(effectiveQuery);
      if (data.kiwix_error) {
        const warn = document.createElement("div");
        warn.className = "empty-state";
        warn.style.marginBottom = "12px";
        warn.innerHTML = `<p><strong>Kiwix search warning:</strong> ${escapeHtml(data.kiwix_error)}</p>`;
        resultsList.appendChild(warn);
      }

      if (!data.results.length) {
        if (translatorShown || toolShown) return;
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
    if (translatorEnabledToggle) {
      const tEnabled = Boolean(appState.config.translator_enabled);
      translatorEnabledToggle.checked = tEnabled;
      if (translatorSettingsFields) translatorSettingsFields.classList.toggle("disabled", !tEnabled);
      if (translatorDirInput) translatorDirInput.value = appState.config.translator_dir || "";
      loadTranslatorStatus();
    }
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
    draftHistoryMode = appState.config.search_history_mode || "off";
    if (historyDaysInput) {
      historyDaysInput.value = String(appState.config.search_history_days || 7);
    }
    syncHistoryModeUI();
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
        translator_enabled: translatorEnabledToggle ? translatorEnabledToggle.checked : false,
        translator_dir: translatorDirInput ? translatorDirInput.value.trim() : "",
        duplicate_label: duplicateLabelInput.value.trim(),
        shortcut_exts: shortcutExts,
        search_history_mode: draftHistoryMode,
        search_history_days: historyDaysInput ? Math.max(1, Math.min(3650, parseInt(historyDaysInput.value, 10) || 7)) : 7,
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
  function syncHistoryModeUI() {
    historyModeBtns.forEach((btn) => {
      const active = btn.dataset.historyMode === draftHistoryMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    if (historyDaysWrap) {
      historyDaysWrap.classList.toggle("hidden", draftHistoryMode !== "disk");
    }
  }

  historyModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      draftHistoryMode = btn.dataset.historyMode || "off";
      syncHistoryModeUI();
    });
  });

  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener("click", async () => {
      try {
        const res = await fetch("/api/history/clear", { method: "POST" });
        if (res.ok) {
          hideHistoryDropdown(homeHistoryDropdown);
          hideHistoryDropdown(headerHistoryDropdown);
          showToast("Search history cleared.");
        }
      } catch {
        showToast("Could not clear search history.");
      }
    });
  }

  const historyDebounceTimers = new WeakMap();
  let historyDropdownSeq = 0;

  function hideHistoryDropdown(dropdown) {
    if (!dropdown) return;
    historyDropdownSeq += 1;
    const t = historyDebounceTimers.get(dropdown);
    if (t) {
      clearTimeout(t);
      historyDebounceTimers.delete(dropdown);
    }
    dropdown.classList.add("hidden");
    dropdown.innerHTML = "";
  }

  async function showHistoryDropdown(inputEl, dropdownEl) {
    if (!inputEl || !dropdownEl) return;
    const mode = appState?.config?.search_history_mode || "off";
    if (mode === "off") {
      hideHistoryDropdown(dropdownEl);
      return;
    }
    const reqSeq = ++historyDropdownSeq;
    const q = inputEl.value.trim();
    try {
      const res = await fetch(`/api/history?q=${encodeURIComponent(q)}&limit=10`);
      if (reqSeq !== historyDropdownSeq || document.activeElement !== inputEl) return;
      if (!res.ok) return;
      const data = await res.json();
      if (reqSeq !== historyDropdownSeq || document.activeElement !== inputEl) return;
      const items = Array.isArray(data?.items) ? data.items : [];
      if (!items.length) {
        hideHistoryDropdown(dropdownEl);
        return;
      }
      const modeLabel = data.mode === "ram" ? "RAM Only" : `SSD (${data.days}d)`;
      dropdownEl.innerHTML = `
        <div class="search-history-header">
          <span>Recent Searches</span>
          <span>${escapeHtml(modeLabel)}</span>
        </div>
        ${items
          .map(
            (it) => `
          <div class="search-history-item" role="option" data-query="${escapeHtml(it.query)}">
            <span class="search-history-icon" aria-hidden="true">🕒</span>
            <span class="search-history-query">${escapeHtml(it.query)}</span>
            <button type="button" class="search-history-del" title="Remove from history" aria-label="Remove">✕</button>
          </div>`
          )
          .join("")}
      `;
      dropdownEl.classList.remove("hidden");

      dropdownEl.querySelectorAll(".search-history-item").forEach((row) => {
        const queryVal = row.dataset.query || "";
        const delBtn = row.querySelector(".search-history-del");
        if (delBtn) {
          delBtn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
          });
          delBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            e.stopPropagation();
            await fetch("/api/history/delete", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ query: queryVal }),
            });
            showHistoryDropdown(inputEl, dropdownEl);
          });
        }
        row.addEventListener("mousedown", (e) => {
          e.preventDefault();
        });
        row.addEventListener("click", () => {
          inputEl.value = queryVal;
          hideHistoryDropdown(dropdownEl);
          runSearch(queryVal);
        });
      });
    } catch {
      hideHistoryDropdown(dropdownEl);
    }
  }

  function bindSearchHistoryInput(inputEl, dropdownEl) {
    if (!inputEl || !dropdownEl) return;
    inputEl.addEventListener("focus", () => showHistoryDropdown(inputEl, dropdownEl));
    inputEl.addEventListener("input", () => {
      const prev = historyDebounceTimers.get(dropdownEl);
      if (prev) clearTimeout(prev);
      const t = setTimeout(() => {
        historyDebounceTimers.delete(dropdownEl);
        showHistoryDropdown(inputEl, dropdownEl);
      }, 80);
      historyDebounceTimers.set(dropdownEl, t);
    });
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        hideHistoryDropdown(dropdownEl);
        return;
      }
      if (dropdownEl.classList.contains("hidden")) return;
      const rows = Array.from(dropdownEl.querySelectorAll(".search-history-item"));
      if (!rows.length) return;
      const idx = rows.findIndex((r) => r.classList.contains("active"));
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = idx < rows.length - 1 ? idx + 1 : 0;
        rows.forEach((r, i) => r.classList.toggle("active", i === next));
        inputEl.value = rows[next].dataset.query || inputEl.value;
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prev = idx > 0 ? idx - 1 : rows.length - 1;
        rows.forEach((r, i) => r.classList.toggle("active", i === prev));
        inputEl.value = rows[prev].dataset.query || inputEl.value;
      }
    });
  }

  bindSearchHistoryInput(homeSearchInput, homeHistoryDropdown);
  bindSearchHistoryInput(headerSearchInput, headerHistoryDropdown);
  document.addEventListener("click", (e) => {
    if (homeSearchForm && !homeSearchForm.contains(e.target)) {
      hideHistoryDropdown(homeHistoryDropdown);
    }
    if (headerSearchForm && !headerSearchForm.contains(e.target)) {
      hideHistoryDropdown(headerHistoryDropdown);
    }
  });

  homeSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    hideHistoryDropdown(homeHistoryDropdown);
    runSearch(homeSearchInput.value);
  });
  $("homeSubmitBtn").addEventListener("click", () => {
    hideHistoryDropdown(homeHistoryDropdown);
    runSearch(homeSearchInput.value);
  });
  headerSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    hideHistoryDropdown(headerHistoryDropdown);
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

  const topMenuBtn = $("topMenuBtn");
  const topMenuPopover = $("topMenuPopover");
  const topMenuWrap = $("topMenuWrap");
  const topMenuMoreBtn = $("topMenuMoreBtn");
  const topMenuMorePanel = $("topMenuMorePanel");
  const topMenuMoreArrow = $("topMenuMoreArrow");

  function closeTopMenu() {
    if (!topMenuPopover || !topMenuBtn) return;
    topMenuPopover.classList.add("hidden");
    topMenuBtn.setAttribute("aria-expanded", "false");
  }

  if (topMenuMoreBtn && topMenuMorePanel) {
    topMenuMoreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = topMenuMorePanel.classList.contains("hidden");
      topMenuMorePanel.classList.toggle("hidden", !willOpen);
      topMenuMoreBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
      if (topMenuMoreArrow) topMenuMoreArrow.textContent = willOpen ? "▴" : "▾";
    });
  }

  if (topMenuBtn && topMenuPopover) {
    topMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = topMenuPopover.classList.contains("hidden");
      topMenuPopover.classList.toggle("hidden", !willOpen);
      topMenuBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
    });
    document.addEventListener("click", (e) => {
      if (topMenuWrap && !topMenuWrap.contains(e.target)) {
        closeTopMenu();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeTopMenu();
    });
  }

  $("browseBtn").addEventListener("click", () => {
    closeTopMenu();
    openBrowse(true);
  });
  $("homeBrowseBtn").addEventListener("click", () => openBrowse(true));
  wikiSearchFallbackBtn.addEventListener("click", () => runRegularSearch(lastWikiTerm, true));
  $("settingsBtn").addEventListener("click", () => {
    closeTopMenu();
    openSettings();
  });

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
  if (translatorEnabledToggle) {
    translatorEnabledToggle.addEventListener("change", () => {
      if (translatorSettingsFields) {
        translatorSettingsFields.classList.toggle("disabled", !translatorEnabledToggle.checked);
      }
    });
  }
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
      if (bookmarkContextMenu && !bookmarkContextMenu.classList.contains("hidden")) {
        hideBookmarkContextMenu();
      } else if (!wallpaperPopover.classList.contains("hidden")) {
        wallpaperPopover.classList.add("hidden");
      } else if (duckmailModal && !duckmailModal.classList.contains("hidden")) {
        duckmailModal.classList.add("hidden");
      } else if (profileModal && !profileModal.classList.contains("hidden")) {
        profileModal.classList.add("hidden");
      } else if (utilityModal && !utilityModal.classList.contains("hidden")) {
        closeUtilityModal();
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
    if (e.defaultPrevented) return;
    const link = e.target.closest("a.result-title, a.picker-card, a.browse-card, a.ai-source-card, a.ai-cite");
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href || href === "#") return;
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      const label = (link.textContent || "").trim() || href;
      openNewTab(href, label, "🌐");
      return;
    }
    if (e.button !== 0 || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openInViewer(href, href);
  });

  document.addEventListener("auxclick", (e) => {
    if (e.button !== 1) return;
    const link = e.target.closest("a.result-title, a.picker-card, a.browse-card, a.ai-source-card, a.ai-cite");
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href || href === "#") return;
    e.preventDefault();
    const label = (link.textContent || "").trim() || href;
    openNewTab(href, label, "🌐");
  });

  if (newTabBtn) {
    newTabBtn.addEventListener("click", () => openNewTab("/", "New Tab", "🦆"));
  }

  if (viewerNewTabBtn) {
    viewerNewTabBtn.addEventListener("click", () => {
      const url = viewerExternalBtn?.getAttribute("href") || viewerFrame?.src || "";
      if (!url || url === "#" || url === "about:blank") return;
      const label = viewerUrlInput?.value.trim() || url;
      closeViewer(false);
      openNewTab(url, label, "🌐");
    });
  }

  const builtInAppTabs = [
    { id: "ducktubeNavBtn", url: "/ducktube", title: "DuckTube", icon: "🎬" },
    { id: "littlereadsNavBtn", url: "/littlereads", title: "Little Reads", icon: "📖" },
    { id: "duckmapsNavBtn", url: "/maps", title: "DuckMaps", icon: "🗺️" },
    { id: "duckaudiosNavBtn", url: "/duckaudios", title: "DuckAudios", icon: "🎵" },
  ];
  builtInAppTabs.forEach((app) => {
    const el = $(app.id);
    if (!el) return;
    el.addEventListener("click", (e) => {
      if (isEmbeddedTab || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      closeTopMenu();
      openNewTab(app.url, app.title, app.icon, { reuseIfOpen: true });
    });
  });

  if (!isEmbeddedTab) {
    window.addEventListener("message", (e) => {
      if (e.origin !== window.location.origin) return;
      if (!e.data || e.data.type !== "mallards-tab-update") return;
      const tab = tabsState.find((t) => t.frameEl && t.frameEl.contentWindow === e.source);
      if (tab) {
        tab.title = e.data.title || tab.title;
        tab.icon = e.data.icon || tab.icon;
        renderTabs();
      }
    });
    renderTabs();
  }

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

  // --- Offline Translator (Bergamot WASM) ---
  const TRANSLATOR_LANG_ALIASES = {
    english: "en", en: "en",
    spanish: "es", espanol: "es", es: "es",
    french: "fr", francais: "fr", fr: "fr",
    german: "de", deutsch: "de", de: "de",
    italian: "it", italiano: "it", it: "it",
    portuguese: "pt", portugues: "pt", pt: "pt",
    russian: "ru", ru: "ru",
    ukrainian: "uk", uk: "uk",
    polish: "pl", polski: "pl", pl: "pl",
    dutch: "nl", nl: "nl",
    czech: "cs", cs: "cs",
    bulgarian: "bg", bg: "bg",
    estonian: "et", et: "et",
    persian: "fa", farsi: "fa", fa: "fa",
    icelandic: "is", is: "is",
    norwegian: "nb", nb: "nb", nn: "nn",
  };

  async function loadTranslatorStatus() {
    try {
      const res = await fetch("/api/translator/status");
      if (!res.ok) return null;
      translatorStatusCache = await res.json();
      renderTranslatorPacksUI(translatorStatusCache);
      return translatorStatusCache;
    } catch {
      return null;
    }
  }

  const translatorBusyLangs = new Map();

  function renderTranslatorPacksUI(status) {
    if (!status || !translatorPacksList) return;
    if (translatorStorageBadge) {
      translatorStorageBadge.textContent = `${status.total_size_label || "0 B"} used`;
    }
    translatorPacksList.innerHTML = "";
    for (const pack of status.packs || []) {
      const busyAction = translatorBusyLangs.get(pack.code);
      const row = document.createElement("div");
      row.className = "translator-pack-row";
      row.innerHTML = `
        <div class="translator-pack-info">
          <strong>${escapeHtml(pack.name)}</strong>
          <span class="translator-pack-meta">${escapeHtml(pack.code.toUpperCase())} · ${escapeHtml(pack.size_label)}</span>
        </div>
        <div class="translator-pack-actions">
          ${pack.installed
            ? `<span class="translator-installed-pill">Installed</span><button type="button" class="secondary-btn translator-pack-btn" data-action="delete" data-lang="${escapeHtml(pack.code)}">Remove</button>`
            : `<button type="button" class="primary-btn translator-pack-btn" data-action="download" data-lang="${escapeHtml(pack.code)}">Download</button>`
          }
        </div>
      `;
      const btn = row.querySelector(".translator-pack-btn");
      if (busyAction) {
        btn.disabled = true;
        btn.textContent = busyAction === "download" ? "Downloading..." : "Removing...";
      }
      btn.addEventListener("click", async () => {
        const action = btn.dataset.action;
        const lang = btn.dataset.lang;
        translatorBusyLangs.set(lang, action);
        btn.disabled = true;
        btn.textContent = action === "download" ? "Downloading..." : "Removing...";
        try {
          const endpoint = action === "download" ? "/api/translator/download" : "/api/translator/delete";
          const res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lang }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
          translatorBusyLangs.delete(lang);
          translatorStatusCache = data.status;
          translatorInstance = null;
          translatorEnginePromise = null;
          renderTranslatorPacksUI(data.status);
          showToast(action === "download" ? `Downloaded ${pack.name} pack.` : `Removed ${pack.name} pack.`);
        } catch (err) {
          translatorBusyLangs.delete(lang);
          showToast(`Translator error: ${err.message || err}`);
          if (translatorStatusCache) {
            renderTranslatorPacksUI(translatorStatusCache);
          } else {
            btn.disabled = false;
            btn.textContent = action === "download" ? "Download" : "Remove";
          }
        }
      });
      translatorPacksList.appendChild(row);
    }
  }

  function parseTranslatorQuery(raw) {
    const q = (raw || "").trim();
    if (!q) return null;
    const low = q.toLowerCase();
    if (low === "translate" || low === "translator" || low === "ducktranslate") {
      return { text: "", from: "en", to: null };
    }
    let m = q.match(/^translate\s+(.+?)\s+(?:to|into|in)\s+([a-zA-Z]+)$/i);
    if (m) {
      const langCode = TRANSLATOR_LANG_ALIASES[m[2].toLowerCase()];
      if (langCode) return { text: m[1].trim(), from: langCode === "en" ? null : "en", to: langCode };
    }
    m = q.match(/^(.+?)\s+(?:to|in)\s+([a-zA-Z]+)$/i);
    if (m) {
      const langCode = TRANSLATOR_LANG_ALIASES[m[2].toLowerCase()];
      if (langCode && m[1].trim().length > 0 && m[1].trim().length <= 200) {
        return { text: m[1].trim(), from: langCode === "en" ? null : "en", to: langCode };
      }
    }
    m = q.match(/^translate\s+(.+)$/i);
    if (m) {
      return { text: m[1].trim(), from: "en", to: null };
    }
    return null;
  }

  async function getBergamotTranslator() {
    if (translatorInstance) return translatorInstance;
    if (!translatorEnginePromise) {
      translatorEnginePromise = (async () => {
        const mod = await import("/translator-assets/engine/translator.js");
        const instance = new mod.LatencyOptimisedTranslator({
          workerUrl: "/translator-assets/engine/worker/translator-worker.js",
          registryUrl: "/api/translator/registry.json",
          pivotLanguage: "en",
        });
        translatorInstance = instance;
        return instance;
      })().catch((err) => {
        translatorEnginePromise = null;
        throw err;
      });
    }
    return translatorEnginePromise;
  }

  async function renderTranslatorCardIfMatched(query, reqId = undefined) {
    if (!translatorCardHost || !appState?.config?.translator_enabled) return false;
    const parsed = parseTranslatorQuery(query);
    if (!parsed) return false;

    const status = await loadTranslatorStatus();
    if (!status) return false;
    if (reqId !== undefined && reqId !== navRequestId) return false;

    const langs = status.installed_languages || [];
    translatorCardHost.classList.remove("hidden");

    if (!status.engine_installed || langs.length < 2) {
      translatorCardHost.innerHTML = `
        <div class="translator-card">
          <div class="translator-card-header">
            <span class="translator-title">🌐 Offline Translator</span>
            <span class="translator-badge">Setup Required</span>
          </div>
          <p class="translator-empty-msg">No language packs downloaded yet. Connect to Wi-Fi once and download a language pack in Settings to translate offline.</p>
          <button type="button" id="translatorOpenSettingsBtn" class="primary-btn" style="margin-top:10px;">Open Translator Settings</button>
        </div>
      `;
      const openBtn = $("translatorOpenSettingsBtn");
      if (openBtn) openBtn.addEventListener("click", () => openSettings());
      return true;
    }

    const installedCodes = new Set(langs.map((l) => l.code));
    const nonEn = langs.find((l) => l.code !== "en")?.code || langs[0].code;
    let fromLang = parsed.from && installedCodes.has(parsed.from) ? parsed.from : (parsed.to === "en" ? nonEn : "en");
    let toLang = parsed.to && installedCodes.has(parsed.to) ? parsed.to : (fromLang === "en" ? nonEn : "en");
    if (fromLang === toLang) {
      toLang = fromLang === "en" ? nonEn : "en";
    }

    const optionsHtml = langs
      .map((l) => `<option value="${escapeHtml(l.code)}">${escapeHtml(l.name)}</option>`)
      .join("");

    const missingNotice = parsed.to && !installedCodes.has(parsed.to)
      ? `<div class="translator-missing-banner">Language <strong>${escapeHtml(parsed.to.toUpperCase())}</strong> is not downloaded yet. <button type="button" class="link-btn" id="translatorMissingSettingsBtn">Download in Settings</button></div>`
      : "";

    translatorCardHost.innerHTML = `
      <div class="translator-card">
        <div class="translator-card-header">
          <span class="translator-title">🌐 Offline Translator</span>
          <span class="translator-badge">Bergamot WASM · 100% Offline</span>
        </div>
        ${missingNotice}
        <div class="translator-controls">
          <select id="trFromSelect" class="text-input translator-select">${optionsHtml}</select>
          <button type="button" id="trSwapBtn" class="secondary-btn translator-swap-btn" title="Swap languages">⇄</button>
          <select id="trToSelect" class="text-input translator-select">${optionsHtml}</select>
        </div>
        <div class="translator-panes">
          <div class="translator-pane">
            <textarea id="trSourceInput" class="translator-textarea" rows="4" placeholder="Enter text to translate...">${escapeHtml(parsed.text)}</textarea>
            <div class="translator-pane-footer">
              <span id="trCharCount" class="translator-pane-meta">${parsed.text.length} chars</span>
              <button type="button" id="trClearBtn" class="ghost-btn translator-mini-btn">Clear</button>
            </div>
          </div>
          <div class="translator-pane translator-output-pane">
            <div id="trTargetOutput" class="translator-output" aria-live="polite"></div>
            <div class="translator-pane-footer">
              <span id="trStatusMeta" class="translator-pane-meta">Ready</span>
              <button type="button" id="trCopyBtn" class="ghost-btn translator-mini-btn">Copy</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const missingBtn = $("translatorMissingSettingsBtn");
    if (missingBtn) missingBtn.addEventListener("click", () => openSettings());

    const fromSel = $("trFromSelect");
    const toSel = $("trToSelect");
    const swapBtn = $("trSwapBtn");
    const srcInput = $("trSourceInput");
    const outBox = $("trTargetOutput");
    const statusMeta = $("trStatusMeta");
    const charCount = $("trCharCount");
    const clearBtn = $("trClearBtn");
    const copyBtn = $("trCopyBtn");

    fromSel.value = fromLang;
    toSel.value = toLang;

    let debounceTimer = null;
    let translateSeq = 0;

    async function runTranslate() {
      const seq = ++translateSeq;
      clearTimeout(debounceTimer);
      const text = srcInput.value;
      if (charCount) charCount.textContent = `${text.length} chars`;
      if (!text.trim()) {
        outBox.textContent = "";
        statusMeta.textContent = "Ready";
        return;
      }
      const from = fromSel.value;
      const to = toSel.value;
      if (from === to) {
        outBox.textContent = text;
        statusMeta.textContent = "Same language";
        return;
      }
      statusMeta.textContent = "Translating...";
      try {
        const translator = await getBergamotTranslator();
        const res = await translator.translate({ from, to, text });
        if (seq !== translateSeq) return;
        outBox.textContent = res?.target?.text || "";
        statusMeta.textContent = "Translated offline";
      } catch (err) {
        if (seq !== translateSeq) return;
        statusMeta.textContent = `Error: ${err.message || err}`;
      }
    }

    srcInput.addEventListener("input", () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(runTranslate, 220);
    });
    fromSel.addEventListener("change", runTranslate);
    toSel.addEventListener("change", runTranslate);
    swapBtn.addEventListener("click", () => {
      const prevFrom = fromSel.value;
      fromSel.value = toSel.value;
      toSel.value = prevFrom;
      if (outBox.textContent.trim()) {
        srcInput.value = outBox.textContent;
      }
      runTranslate();
    });
    clearBtn.addEventListener("click", () => {
      translateSeq += 1;
      clearTimeout(debounceTimer);
      srcInput.value = "";
      outBox.textContent = "";
      if (charCount) charCount.textContent = "0 chars";
      statusMeta.textContent = "Ready";
      srcInput.focus();
    });
    copyBtn.addEventListener("click", async () => {
      if (!outBox.textContent) return;
      try {
        await navigator.clipboard.writeText(outBox.textContent);
        showToast("Translation copied.");
      } catch {
        showToast("Could not copy translation.");
      }
    });

    if (parsed.text) {
      runTranslate();
    }
    return true;
  }

  // --- Utility Modal (Shortcuts, Duckie Papers, Storage, LibreOffice) ---
  const utilityModal = $("utilityModal");
  const utilityModalTitle = $("utilityModalTitle");
  const utilityModalBody = $("utilityModalBody");
  let utilityModalSeq = 0;
  let activePaperFlush = null;

  function openUtilityModal(title, bodyHtml) {
    if (!utilityModal || !utilityModalTitle || !utilityModalBody) return 0;
    if (typeof activePaperFlush === "function") {
      activePaperFlush();
      activePaperFlush = null;
    }
    utilityModalSeq += 1;
    utilityModalTitle.textContent = title;
    utilityModalBody.innerHTML = bodyHtml;
    utilityModal.classList.remove("hidden");
    return utilityModalSeq;
  }

  function closeUtilityModal() {
    if (typeof activePaperFlush === "function") {
      activePaperFlush();
      activePaperFlush = null;
    }
    utilityModalSeq += 1;
    if (utilityModal) utilityModal.classList.add("hidden");
  }
  window.addEventListener("beforeunload", () => {
    if (typeof activePaperFlush === "function") activePaperFlush();
  });

  if ($("closeUtilityModalBtn")) $("closeUtilityModalBtn").addEventListener("click", closeUtilityModal);
  if ($("utilityModalDoneBtn")) $("utilityModalDoneBtn").addEventListener("click", closeUtilityModal);
  if (utilityModal) {
    utilityModal.addEventListener("click", (e) => {
      if (e.target === utilityModal) closeUtilityModal();
    });
  }

  function updateHomeStatusLine() {
    if (!statusLine || !appState?.stats) return;
    const s = appState.stats;
    statusLine.textContent = `${s.html_app_count} HTML app${s.html_app_count === 1 ? "" : "s"} · ${s.enabled_zim_count}/${s.zim_count} Kiwix archives enabled (${s.zim_total_size})`;
  }

  if ($("rescanLibBtn")) {
    $("rescanLibBtn").addEventListener("click", async () => {
      closeTopMenu();
      try {
        const res = await fetch("/api/rescan");
        const data = await res.json();
        if (res.ok && data?.config) {
          appState = data;
          updateHomeStatusLine();
          showToast(`Rescanned: ${data.stats?.html_app_count || 0} HTML apps, ${data.stats?.zim_count || 0} Kiwix files.`);
        } else {
          showToast("Could not rescan library.");
        }
      } catch {
        showToast("Could not rescan library.");
      }
    });
  }

  if ($("shortcutsHelpBtn")) {
    $("shortcutsHelpBtn").addEventListener("click", () => {
      closeTopMenu();
      const exts = getShortcutExts();
      openUtilityModal(
        "Shortcuts & Search Tips",
        `
        <div class="utility-list">
          <div class="utility-row"><code>name.${escapeHtml(exts.html)}</code><span>Open a local HTML app or built-in app (e.g. <code>ducktube.com</code>)</span></div>
          <div class="utility-row"><code>topic.${escapeHtml(exts.wiki)}</code><span>Open exact Kiwix article picker</span></div>
          <div class="utility-row"><code>video.${escapeHtml(exts.watch)}</code><span>Play a DuckTube video</span></div>
          <div class="utility-row"><code>track.${escapeHtml(exts.listen)}</code><span>Play a DuckAudios track</span></div>
          <div class="utility-row"><code>file.${escapeHtml(exts.read)}</code><span>Open a Little Reads file</span></div>
          <div class="utility-row"><code>place.${escapeHtml(exts.map)}</code><span>Open a DuckMaps map or pin</span></div>
          <div class="utility-row"><code>translate ...</code><span>Inline Offline Translator (when enabled in Settings)</span></div>
          <div class="utility-row"><code>timer</code> / <code>stopwatch</code><span>Inline Timer &amp; Stopwatch</span></div>
          <div class="utility-row"><code>calculator</code> / <code>calc</code><span>Simple, Scientific &amp; Graphing Calculator</span></div>
          <div class="utility-row"><code>random number</code><span>Pick a random number between two numbers</span></div>
        </div>
        `
      );
    });
  }

  if ($("moreLuckyBtn")) {
    $("moreLuckyBtn").addEventListener("click", async () => {
      closeTopMenu();
      try {
        const res = await fetch("/api/lucky");
        const data = await res.json();
        if (!data?.ok || !data.item) {
          showToast(data?.error || "Nothing found to open yet.");
          return;
        }
        showToast(`I'm Feeling Duck-y: ${data.item.title} (${data.item.type})`);
        const itemUrl = data.item.url || "/";
        if (itemUrl.startsWith("/html/") || itemUrl.startsWith("/reads/")) {
          openInViewer(itemUrl, data.item.title || itemUrl);
        } else {
          openNewTab(itemUrl, data.item.title || data.item.type || "Lucky", "🍀");
        }
      } catch {
        showToast("Could not pick a random item.");
      }
    });
  }

  if ($("morePapersBtn")) {
    $("morePapersBtn").addEventListener("click", () => {
      closeTopMenu();
      const unlockedProf = appState?.profile?.unlocked ? appState.profile.active_profile : null;
      const saved = unlockedProf ? (unlockedProf.duckie_papers || "") : (localStorage.getItem("duckie_papers_note") || "");
      openUtilityModal(
        "📝 Duckie Papers",
        `
        <p class="setting-help" style="margin-bottom:10px;">${unlockedProf ? `Saved to ${escapeHtml(unlockedProf.email)}` : "A casual offline note pad — saved locally in Guest mode."}</p>
        <textarea id="duckiePapersInput" class="duckie-papers-textarea" rows="10" placeholder="Jot down anything...">${escapeHtml(saved)}</textarea>
        <div class="duckie-papers-footer">
          <span id="duckiePapersStats" class="translator-pane-meta">${saved.length} chars</span>
          <div style="display:flex;gap:8px;">
            <button type="button" id="duckiePapersClearBtn" class="secondary-btn">Clear</button>
            <button type="button" id="duckiePapersDownloadBtn" class="primary-btn">Save .txt</button>
          </div>
        </div>
        `
      );
      const ta = $("duckiePapersInput");
      const stats = $("duckiePapersStats");
      const targetProfId = unlockedProf ? unlockedProf.id : null;
      let saveTimer = null;
      let pendingVal = null;
      const flushPaper = () => {
        if (!saveTimer) return;
        clearTimeout(saveTimer);
        saveTimer = null;
        if (pendingVal === null || !targetProfId) return;
        const curProf = appState?.profile?.unlocked ? appState.profile.active_profile : null;
        if (!curProf || curProf.id !== targetProfId) return;
        const valToSave = pendingVal;
        pendingVal = null;
        fetch("/api/profiles/update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ duckie_papers: valToSave }),
          keepalive: true,
        }).catch(() => {});
      };
      activePaperFlush = flushPaper;
      const persistPaper = (val) => {
        if (unlockedProf) {
          unlockedProf.duckie_papers = val;
          pendingVal = val;
          clearTimeout(saveTimer);
          saveTimer = setTimeout(flushPaper, 300);
        } else {
          localStorage.setItem("duckie_papers_note", val);
        }
      };
      if (ta) {
        ta.addEventListener("input", () => {
          persistPaper(ta.value);
          if (stats) stats.textContent = `${ta.value.length} chars`;
        });
        ta.focus();
      }
      if ($("duckiePapersClearBtn")) {
        $("duckiePapersClearBtn").addEventListener("click", () => {
          if (!ta) return;
          ta.value = "";
          persistPaper("");
          if (stats) stats.textContent = "0 chars";
        });
      }
      if ($("duckiePapersDownloadBtn")) {
        $("duckiePapersDownloadBtn").addEventListener("click", () => {
          const blob = new Blob([ta ? ta.value : ""], { type: "text/plain;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "duckie-papers.txt";
          a.click();
          URL.revokeObjectURL(url);
        });
      }
    });
  }

  if ($("moreStorageBtn")) {
    $("moreStorageBtn").addEventListener("click", async () => {
      closeTopMenu();
      const seq = openUtilityModal("💾 Storage Breakdown", `<p class="setting-help">Scanning libraries...</p>`);
      try {
        const res = await fetch("/api/storage");
        const data = await res.json();
        if (seq !== utilityModalSeq) return;
        const total = Math.max(1, data.total_bytes || 1);
        const rowsHtml = (data.items || [])
          .map((item) => {
            const pct = Math.round(((item.bytes || 0) / total) * 100);
            return `
              <div class="storage-row">
                <div class="storage-row-head">
                  <strong>${escapeHtml(item.label)}</strong>
                  <span>${escapeHtml(item.size_label)}</span>
                </div>
                <div class="storage-bar-track"><div class="storage-bar-fill" style="width:${pct}%"></div></div>
              </div>
            `;
          })
          .join("");
        utilityModalBody.innerHTML = `
          <div class="storage-total-banner">Total library size: <strong>${escapeHtml(data.total_size_label || "0 B")}</strong></div>
          <div class="storage-list">${rowsHtml}</div>
        `;
      } catch {
        if (seq !== utilityModalSeq) return;
        utilityModalBody.innerHTML = `<p class="setting-help">Could not load storage breakdown.</p>`;
      }
    });
  }

  if ($("moreLibreOfficeBtn")) {
    $("moreLibreOfficeBtn").addEventListener("click", async () => {
      closeTopMenu();
      const seq = openUtilityModal("📄 LibreOffice", `<p class="setting-help">Checking for LibreOffice on this PC...</p>`);
      try {
        const res = await fetch("/api/libreoffice/status");
        const data = await res.json();
        if (seq !== utilityModalSeq) return;
        if (!data.installed) {
          utilityModalBody.innerHTML = `
            <p class="setting-help"><strong>LibreOffice was not detected on this PC.</strong></p>
            <p class="setting-help" style="margin-top:8px;">Just like Kiwix and Ollama, LibreOffice is never bundled inside Offline Mallards. If you install LibreOffice separately, you can launch Writer, Calc, and Impress from here offline.</p>
          `;
          return;
        }
        utilityModalBody.innerHTML = `
          <p class="setting-help" style="margin-bottom:12px;">Detected at <code>${escapeHtml(data.path)}</code></p>
          <div class="libreoffice-grid">
            <button type="button" class="primary-btn lo-launch-btn" data-mode="writer">📝 New Document (Writer)</button>
            <button type="button" class="primary-btn lo-launch-btn" data-mode="calc">📊 New Spreadsheet (Calc)</button>
            <button type="button" class="primary-btn lo-launch-btn" data-mode="impress">📽️ New Presentation (Impress)</button>
          </div>
        `;
        utilityModalBody.querySelectorAll(".lo-launch-btn").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const mode = btn.dataset.mode;
            const r = await fetch("/api/libreoffice/launch", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mode }),
            });
            const out = await r.json();
            if (out.ok) showToast(`Launched LibreOffice ${mode}.`);
            else showToast(out.error || "Could not launch LibreOffice.");
          });
        });
      } catch {
        if (seq !== utilityModalSeq) return;
        utilityModalBody.innerHTML = `<p class="setting-help">Could not check LibreOffice status.</p>`;
      }
    });
  }

  function openToolViaSearch(queryStr) {
    closeTopMenu();
    runNonAiSearch(queryStr, true, { skipAutocorrect: true });
  }
  if ($("moreTimerBtn")) $("moreTimerBtn").addEventListener("click", () => openToolViaSearch("timer"));
  if ($("moreCalcBtn")) $("moreCalcBtn").addEventListener("click", () => openToolViaSearch("calculator"));
  if ($("moreRandomBtn")) $("moreRandomBtn").addEventListener("click", () => openToolViaSearch("random number"));

  // --- Inline Google-Style Tools (Timer/Stopwatch, Calculator, Random Number) ---
  let activeTimerInterval = null;
  let activeStopwatchInterval = null;

  function clearActiveToolIntervals() {
    if (activeTimerInterval) {
      clearInterval(activeTimerInterval);
      activeTimerInterval = null;
    }
    if (activeStopwatchInterval) {
      clearInterval(activeStopwatchInterval);
      activeStopwatchInterval = null;
    }
  }

  function parseToolQuery(raw) {
    const low = (raw || "").trim().toLowerCase();
    if (!low) return null;
    if (low === "timer" || low === "countdown" || low === "alarm") return { tool: "timer" };
    if (low === "stopwatch") return { tool: "stopwatch" };
    if (low === "calculator" || low === "calc") return { tool: "calc", mode: "simple" };
    if (low === "scientific calculator") return { tool: "calc", mode: "scientific" };
    if (low === "graphing calculator" || low === "graph") return { tool: "calc", mode: "graphing" };
    if (low === "random number" || low === "rng" || low === "random") return { tool: "random" };
    return null;
  }

  function renderToolsFooterHtml(currentTool) {
    const items = [
      { id: "timer", label: "⏱️ Timer" },
      { id: "stopwatch", label: "⏱️ Stopwatch" },
      { id: "calc", label: "🧮 Calculator" },
      { id: "random", label: "🎯 Random Number" },
    ];
    return `
      <div class="tool-card-footer">
        <span class="tool-footer-label">Tools:</span>
        <div class="tool-footer-pills">
          ${items
            .map(
              (it) =>
                `<button type="button" class="tool-footer-pill${currentTool === it.id ? " active" : ""}" data-switch-tool="${it.id}">${it.label}</button>`
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function bindToolsFooter(container, currentTool = null) {
    container.querySelectorAll("[data-switch-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.switchTool;
        if (currentTool && next === currentTool) return;
        renderToolCard(next);
      });
    });
  }

  function playTimerChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.15, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.32);
      });
    } catch {}
  }

  function safeEvalMath(expr, xVal = 0) {
    let s = (expr || "").trim().toLowerCase();
    if (!s) return NaN;
    s = s.replace(/\^/g, "**");
    const allowedWords = new Set(["sin", "cos", "tan", "asin", "acos", "atan", "sqrt", "abs", "log", "ln", "exp", "floor", "ceil", "round", "pi", "e", "x"]);
    const words = s.match(/[a-z_]+/g) || [];
    for (const w of words) {
      if (!allowedWords.has(w)) throw new Error("Unsupported symbol");
    }
    if (/[^0-9a-z_+\-*/%().,\s]/.test(s)) throw new Error("Invalid characters");
    s = s
      .replace(/\bpi\b/g, "Math.PI")
      .replace(/\be\b/g, "Math.E")
      .replace(/\blog\(/g, "Math.log10(")
      .replace(/\bln\(/g, "Math.log(")
      .replace(/\b(sin|cos|tan|asin|acos|atan|sqrt|abs|exp|floor|ceil|round)\(/g, "Math.$1(");
    // Disambiguate unary +/- before exponentiation (e.g. -x**2, -x**2**3, -sin(cos(x))**2)
    const wrapUnaryExp = (src) => {
      let out = src;
      const isUnaryPos = (idx) => {
        let j = idx - 1;
        while (j >= 0 && /\s/.test(out[j])) j--;
        if (j < 0) return true;
        return "(,+-*/%".includes(out[j]);
      };
      const scanAtom = (start) => {
        let i = start;
        while (i < out.length && /\s/.test(out[i])) i++;
        if (i >= out.length) return -1;
        if (out[i] === "(") {
          let depth = 0;
          while (i < out.length) {
            if (out[i] === "(") depth++;
            else if (out[i] === ")") {
              depth--;
              if (depth === 0) return i + 1;
            }
            i++;
          }
          return -1;
        }
        const m = out.slice(i).match(/^(?:Math\.[a-zA-Z0-9_]+|[a-zA-Z0-9_.]+)/);
        if (!m) return -1;
        i += m[0].length;
        if (out[i] === "(") {
          let depth = 0;
          while (i < out.length) {
            if (out[i] === "(") depth++;
            else if (out[i] === ")") {
              depth--;
              if (depth === 0) return i + 1;
            }
            i++;
          }
          return -1;
        }
        return i;
      };
      for (let pass = 0; pass < 16; pass++) {
        let changed = false;
        for (let i = 0; i < out.length; i++) {
          if ((out[i] === "-" || out[i] === "+") && isUnaryPos(i)) {
            let baseStart = i + 1;
            while (baseStart < out.length && /\s/.test(out[baseStart])) baseStart++;
            const baseEnd = scanAtom(baseStart);
            if (baseEnd === -1) continue;
            let k = baseEnd;
            while (k < out.length && /\s/.test(out[k])) k++;
            if (out.slice(k, k + 2) === "**") {
              // Extend over the full right-associative exponentiation chain
              let chainEnd = baseEnd;
              while (true) {
                let p = chainEnd;
                while (p < out.length && /\s/.test(out[p])) p++;
                if (out.slice(p, p + 2) !== "**") break;
                p += 2;
                while (p < out.length && /\s/.test(out[p])) p++;
                if (out[p] === "+" || out[p] === "-") p++;
                const nextEnd = scanAtom(p);
                if (nextEnd === -1) break;
                chainEnd = nextEnd;
              }
              out = out.slice(0, baseStart) + "(" + out.slice(baseStart, chainEnd) + ")" + out.slice(chainEnd);
              changed = true;
              break;
            }
          }
        }
        if (!changed) break;
      }
      return out;
    };
    s = wrapUnaryExp(s);
    const fn = new Function("x", `"use strict"; return (${s});`);
    return fn(xVal);
  }

  function renderToolCard(toolName, initialCalcMode = "simple") {
    if (!toolCardHost) return false;
    clearActiveToolIntervals();
    toolCardHost.classList.remove("hidden");

    if (toolName === "timer" || toolName === "stopwatch") {
      let mode = toolName;
      let timerTotalMs = 5 * 60 * 1000;
      let timerRemainingMs = timerTotalMs;
      let timerRunning = false;
      let timerEndAt = 0;

      let swElapsedMs = 0;
      let swRunning = false;
      let swStartAt = 0;
      const laps = [];

      const fmtTimer = (ms) => {
        const s = Math.max(0, Math.ceil(ms / 1000));
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = s % 60;
        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
      };
      const fmtSw = (ms) => {
        const cs = Math.floor((ms % 1000) / 10);
        const s = Math.floor(ms / 1000) % 60;
        const m = Math.floor(ms / 60000);
        return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
      };

      const clearTimerTicker = () => {
        if (activeTimerInterval) {
          clearInterval(activeTimerInterval);
          activeTimerInterval = null;
        }
      };
      const clearSwTicker = () => {
        if (activeStopwatchInterval) {
          clearInterval(activeStopwatchInterval);
          activeStopwatchInterval = null;
        }
      };
      const ensureTimerTicker = () => {
        clearTimerTicker();
        if (!timerRunning) return;
        activeTimerInterval = setInterval(() => {
          timerRemainingMs = Math.max(0, timerEndAt - Date.now());
          const d = $("timerDisplay");
          if (d) d.textContent = fmtTimer(timerRemainingMs);
          if (timerRemainingMs <= 0) {
            timerRunning = false;
            clearTimerTicker();
            const sb = $("tmStartBtn");
            if (sb) sb.textContent = "Start";
            playTimerChime();
            showToast("Timer finished!");
          }
        }, 200);
      };

      const render = () => {
        clearSwTicker();
        if (timerRunning) {
          timerRemainingMs = Math.max(0, timerEndAt - Date.now());
          if (timerRemainingMs <= 0) {
            timerRunning = false;
            clearTimerTicker();
          }
        }
        if (swRunning) {
          swElapsedMs = Date.now() - swStartAt;
        }
        const totalSec = Math.max(0, Math.round(timerTotalMs / 1000));
        const initH = Math.floor(totalSec / 3600);
        const initM = Math.floor((totalSec % 3600) / 60);
        const initS = totalSec % 60;
        toolCardHost.innerHTML = `
          <div class="tool-card">
            <div class="tool-card-top">
              <div class="tool-mode-tabs">
                <button type="button" class="tool-mode-tab${mode === "timer" ? " active" : ""}" data-tm="timer">⏱️ Timer</button>
                <button type="button" class="tool-mode-tab${mode === "stopwatch" ? " active" : ""}" data-tm="stopwatch">⏱️ Stopwatch</button>
              </div>
              <span class="translator-badge">Offline Tool</span>
            </div>
            ${mode === "timer" ? `
              <div class="tool-big-display" id="timerDisplay">${fmtTimer(timerRemainingMs)}</div>
              <div class="timer-inputs-row">
                <label>H <input id="tmH" type="number" min="0" max="99" value="${initH}" class="text-input timer-num-input" /></label>
                <label>M <input id="tmM" type="number" min="0" max="59" value="${initM}" class="text-input timer-num-input" /></label>
                <label>S <input id="tmS" type="number" min="0" max="59" value="${initS}" class="text-input timer-num-input" /></label>
                <button type="button" class="secondary-btn tm-preset" data-sec="60">1m</button>
                <button type="button" class="secondary-btn tm-preset" data-sec="300">5m</button>
                <button type="button" class="secondary-btn tm-preset" data-sec="600">10m</button>
              </div>
              <div class="tool-btn-row">
                <button type="button" id="tmStartBtn" class="primary-btn">${timerRunning ? "Pause" : "Start"}</button>
                <button type="button" id="tmResetBtn" class="secondary-btn">Reset</button>
              </div>
            ` : `
              <div class="tool-big-display" id="swDisplay">${fmtSw(swElapsedMs)}</div>
              <div class="tool-btn-row">
                <button type="button" id="swStartBtn" class="primary-btn">${swRunning ? "Pause" : "Start"}</button>
                <button type="button" id="swLapBtn" class="secondary-btn">Lap</button>
                <button type="button" id="swResetBtn" class="secondary-btn">Reset</button>
              </div>
              <div id="swLaps" class="sw-laps-list">${laps.map((l, i) => `<div>Lap ${i + 1}: <strong>${escapeHtml(l)}</strong></div>`).join("")}</div>
            `}
            ${renderToolsFooterHtml(mode)}
          </div>
        `;
        bindToolsFooter(toolCardHost, mode);
        toolCardHost.querySelectorAll("[data-tm]").forEach((b) => {
          b.addEventListener("click", () => {
            if (b.dataset.tm === mode) return;
            mode = b.dataset.tm;
            render();
          });
        });

        if (timerRunning) {
          ensureTimerTicker();
        }

        if (mode === "timer") {
          const disp = $("timerDisplay");
          const hEl = $("tmH");
          const mEl = $("tmM");
          const sEl = $("tmS");
          const startBtn = $("tmStartBtn");
          const resetBtn = $("tmResetBtn");
          const readInputsMs = () => {
            const h = Math.max(0, Number(hEl.value) || 0);
            const m = Math.max(0, Number(mEl.value) || 0);
            const s = Math.max(0, Number(sEl.value) || 0);
            return (h * 3600 + m * 60 + s) * 1000;
          };
          [hEl, mEl, sEl].forEach((el) => el.addEventListener("change", () => {
            if (!timerRunning) {
              timerTotalMs = readInputsMs();
              timerRemainingMs = timerTotalMs;
              disp.textContent = fmtTimer(timerRemainingMs);
            }
          }));
          toolCardHost.querySelectorAll(".tm-preset").forEach((b) => {
            b.addEventListener("click", () => {
              const sec = Number(b.dataset.sec) || 60;
              timerRunning = false;
              clearTimerTicker();
              hEl.value = "0";
              mEl.value = String(Math.floor(sec / 60));
              sEl.value = String(sec % 60);
              timerTotalMs = sec * 1000;
              timerRemainingMs = timerTotalMs;
              disp.textContent = fmtTimer(timerRemainingMs);
              startBtn.textContent = "Start";
            });
          });
          startBtn.addEventListener("click", () => {
            if (timerRunning) {
              timerRemainingMs = Math.max(0, timerEndAt - Date.now());
              timerRunning = false;
              clearTimerTicker();
              startBtn.textContent = "Start";
            } else {
              if (timerRemainingMs <= 0) timerRemainingMs = readInputsMs();
              if (timerRemainingMs <= 0) return;
              timerEndAt = Date.now() + timerRemainingMs;
              timerRunning = true;
              startBtn.textContent = "Pause";
              ensureTimerTicker();
            }
          });
          resetBtn.addEventListener("click", () => {
            timerRunning = false;
            clearTimerTicker();
            timerRemainingMs = readInputsMs();
            disp.textContent = fmtTimer(timerRemainingMs);
            startBtn.textContent = "Start";
          });
        } else {
          const disp = $("swDisplay");
          const startBtn = $("swStartBtn");
          const lapBtn = $("swLapBtn");
          const resetBtn = $("swResetBtn");
          const lapsEl = $("swLaps");
          const startSwTicker = () => {
            clearSwTicker();
            activeStopwatchInterval = setInterval(() => {
              swElapsedMs = Date.now() - swStartAt;
              disp.textContent = fmtSw(swElapsedMs);
            }, 30);
          };
          if (swRunning) {
            startSwTicker();
          }
          startBtn.addEventListener("click", () => {
            if (swRunning) {
              swElapsedMs = Date.now() - swStartAt;
              swRunning = false;
              clearSwTicker();
              startBtn.textContent = "Start";
            } else {
              swStartAt = Date.now() - swElapsedMs;
              swRunning = true;
              startBtn.textContent = "Pause";
              startSwTicker();
            }
          });
          lapBtn.addEventListener("click", () => {
            const cur = swRunning ? Date.now() - swStartAt : swElapsedMs;
            laps.push(fmtSw(cur));
            lapsEl.innerHTML = laps.map((l, i) => `<div>Lap ${i + 1}: <strong>${escapeHtml(l)}</strong></div>`).join("");
          });
          resetBtn.addEventListener("click", () => {
            swRunning = false;
            clearSwTicker();
            swElapsedMs = 0;
            laps.length = 0;
            disp.textContent = fmtSw(0);
            lapsEl.innerHTML = "";
            startBtn.textContent = "Start";
          });
        }
      };
      render();
      return true;
    }

    if (toolName === "calc") {
      let calcMode = initialCalcMode || "simple";
      let expr = "";
      let resultText = "0";
      let graphExpr = "sin(x)";
      let xMin = -10;
      let xMax = 10;

      const drawGraph = () => {
        const canvas = $("calcGraphCanvas");
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        const isDark = document.documentElement.getAttribute("data-theme") === "dark";
        const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)";
        const axisColor = isDark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.35)";
        const lineColor = isDark ? "#8ab4f8" : "#1a73e8";

        const parsedMinX = Number(xMin);
        const parsedMaxX = Number(xMax);
        const minX = Number.isFinite(parsedMinX) ? parsedMinX : -10;
        const maxX = Number.isFinite(parsedMaxX) && parsedMaxX > minX ? parsedMaxX : minX + 20;
        const yMin = -10;
        const yMax = 10;

        const toPxX = (x) => ((x - minX) / (maxX - minX)) * w;
        const toPxY = (y) => h - ((y - yMin) / (yMax - yMin)) * h;

        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 1;
        const xSpan = maxX - minX;
        const rawStep = xSpan / 20;
        const xStep = rawStep <= 1 ? 1 : Math.pow(10, Math.floor(Math.log10(rawStep)));
        const firstGx = Math.ceil(minX / xStep) * xStep;
        for (let i = 0; i <= 200; i++) {
          const gx = firstGx + i * xStep;
          if (gx > maxX) break;
          const px = toPxX(gx);
          ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
        }
        for (let gy = yMin; gy <= yMax; gy++) {
          const py = toPxY(gy);
          ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
        }

        ctx.strokeStyle = axisColor;
        ctx.lineWidth = 1.5;
        if (minX <= 0 && maxX >= 0) {
          const ax = toPxX(0);
          ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax, h); ctx.stroke();
        }
        const ay = toPxY(0);
        ctx.beginPath(); ctx.moveTo(0, ay); ctx.lineTo(w, ay); ctx.stroke();

        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        let started = false;
        const errEl = $("calcGraphError");
        if (errEl) errEl.textContent = "";
        try {
          for (let px = 0; px <= w; px++) {
            const x = minX + (px / w) * (maxX - minX);
            const y = safeEvalMath(graphExpr, x);
            if (!Number.isFinite(y) || Math.abs(y) > 1e5) {
              started = false;
              continue;
            }
            const py = toPxY(y);
            if (!started) {
              ctx.moveTo(px, py);
              started = true;
            } else {
              ctx.lineTo(px, py);
            }
          }
          ctx.stroke();
        } catch (err) {
          if (errEl) errEl.textContent = err.message || "Invalid expression";
        }
      };

      const renderCalc = () => {
        const sciButtons = calcMode === "scientific"
          ? ["sin(", "cos(", "tan(", "sqrt(", "log(", "ln(", "pi", "e", "(", ")", "^", "abs("]
          : [];
        const baseButtons = [
          "7", "8", "9", "/",
          "4", "5", "6", "*",
          "1", "2", "3", "-",
          "0", ".", "=", "+",
        ];

        toolCardHost.innerHTML = `
          <div class="tool-card">
            <div class="tool-card-top">
              <div class="tool-mode-tabs">
                <button type="button" class="tool-mode-tab${calcMode === "simple" ? " active" : ""}" data-cm="simple">Simple</button>
                <button type="button" class="tool-mode-tab${calcMode === "scientific" ? " active" : ""}" data-cm="scientific">Scientific</button>
                <button type="button" class="tool-mode-tab${calcMode === "graphing" ? " active" : ""}" data-cm="graphing">Graphing</button>
              </div>
              <span class="translator-badge">Offline Calculator</span>
            </div>
            ${calcMode === "graphing" ? `
              <div class="calc-graph-controls">
                <label class="calc-graph-label">y = <input id="calcGraphInput" type="text" class="text-input" value="${escapeHtml(graphExpr)}" placeholder="sin(x)" /></label>
                <label class="calc-range-label">xMin <input id="calcXMin" type="number" class="text-input" value="${xMin}" /></label>
                <label class="calc-range-label">xMax <input id="calcXMax" type="number" class="text-input" value="${xMax}" /></label>
                <button type="button" id="calcPlotBtn" class="primary-btn">Plot</button>
              </div>
              <div id="calcGraphError" class="translator-pane-meta" style="color:#d93025;margin-bottom:6px;"></div>
              <canvas id="calcGraphCanvas" class="calc-graph-canvas" width="560" height="260"></canvas>
            ` : `
              <div class="calc-display">
                <input id="calcExprInput" type="text" class="calc-expr-input" value="${escapeHtml(expr)}" placeholder="Click here to type math, e.g. (12 + 8) * 3" />
                <div id="calcResultOut" class="calc-result-out">${escapeHtml(resultText)}</div>
              </div>
              ${sciButtons.length ? `<div class="calc-sci-grid">${sciButtons.map((b) => `<button type="button" class="secondary-btn calc-key" data-k="${escapeHtml(b)}">${escapeHtml(b === "(" ? "(" : b.replace("(", ""))}</button>`).join("")}</div>` : ""}
              <div class="calc-grid">
                ${baseButtons.map((b) => `<button type="button" class="${b === "=" ? "primary-btn" : "secondary-btn"} calc-key" data-k="${escapeHtml(b)}">${escapeHtml(b)}</button>`).join("")}
                ${calcMode === "simple" ? `
                  <button type="button" class="secondary-btn calc-key" data-k="(">(</button>
                  <button type="button" class="secondary-btn calc-key" data-k=")">)</button>
                ` : ""}
                <button type="button" id="calcBackBtn" class="secondary-btn${calcMode === "scientific" ? " calc-span-2" : ""}">⌫</button>
                <button type="button" id="calcClearBtn" class="secondary-btn${calcMode === "scientific" ? " calc-span-2" : ""}">C</button>
              </div>
            `}
            ${renderToolsFooterHtml("calc")}
          </div>
        `;
        bindToolsFooter(toolCardHost, "calc");
        toolCardHost.querySelectorAll("[data-cm]").forEach((b) => {
          b.addEventListener("click", () => {
            calcMode = b.dataset.cm;
            renderCalc();
          });
        });

        if (calcMode === "graphing") {
          const gIn = $("calcGraphInput");
          const minIn = $("calcXMin");
          const maxIn = $("calcXMax");
          const plot = () => {
            graphExpr = gIn.value;
            xMin = Number(minIn.value);
            xMax = Number(maxIn.value);
            drawGraph();
          };
          $("calcPlotBtn").addEventListener("click", plot);
          gIn.addEventListener("keydown", (e) => { if (e.key === "Enter") plot(); });
          drawGraph();
        } else {
          const exprIn = $("calcExprInput");
          const outEl = $("calcResultOut");
          const evaluate = () => {
            expr = exprIn.value;
            if (!expr.trim()) {
              resultText = "0";
              outEl.textContent = "0";
              return;
            }
            try {
              const val = safeEvalMath(expr);
              resultText = Number.isFinite(val) ? String(Number(val.toPrecision(12))) : "Error";
            } catch {
              resultText = "Error";
            }
            outEl.textContent = resultText;
          };
          exprIn.addEventListener("input", () => { expr = exprIn.value; });
          exprIn.addEventListener("keydown", (e) => { if (e.key === "Enter") evaluate(); });
          toolCardHost.querySelectorAll(".calc-key").forEach((btn) => {
            btn.addEventListener("click", () => {
              const k = btn.dataset.k;
              if (k === "=") {
                evaluate();
              } else {
                exprIn.value += k;
                expr = exprIn.value;
              }
            });
          });
          $("calcBackBtn").addEventListener("click", () => {
            exprIn.value = exprIn.value.slice(0, -1);
            expr = exprIn.value;
          });
          $("calcClearBtn").addEventListener("click", () => {
            exprIn.value = "";
            expr = "";
            resultText = "0";
            outEl.textContent = "0";
          });
        }
      };
      renderCalc();
      return true;
    }

    if (toolName === "random") {
      toolCardHost.innerHTML = `
        <div class="tool-card">
          <div class="tool-card-top">
            <span class="translator-title">🎯 Random Number Generator</span>
            <span class="translator-badge">Offline Tool</span>
          </div>
          <div class="rng-row">
            <label>Min <input id="rngMin" type="number" class="text-input rng-input" value="1" /></label>
            <label>Max <input id="rngMax" type="number" class="text-input rng-input" value="100" /></label>
            <button type="button" id="rngGenBtn" class="primary-btn">Generate</button>
          </div>
          <div id="rngOut" class="tool-big-display">—</div>
          ${renderToolsFooterHtml("random")}
        </div>
      `;
      bindToolsFooter(toolCardHost, "random");
      const gen = () => {
        const minRaw = $("rngMin").value.trim();
        const maxRaw = $("rngMax").value.trim();
        if (!minRaw || !maxRaw) {
          $("rngOut").textContent = "Enter both Min and Max";
          return;
        }
        const a = Math.trunc(Number(minRaw));
        const b = Math.trunc(Number(maxRaw));
        if (!Number.isFinite(a) || !Number.isFinite(b)) {
          $("rngOut").textContent = "Invalid range";
          return;
        }
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const span = hi - lo + 1;
        if (!Number.isFinite(span)) {
          $("rngOut").textContent = "Range too large";
          return;
        }
        const pick = Math.floor(Math.random() * span) + lo;
        $("rngOut").textContent = String(pick);
      };
      $("rngGenBtn").addEventListener("click", gen);
      gen();
      return true;
    }

    return false;
  }

  function renderToolCardIfMatched(query) {
    const parsed = parseToolQuery(query);
    if (!parsed) return false;
    return renderToolCard(parsed.tool, parsed.mode);
  }

  // --- Profiles, Unlock Modal & DuckMail ---
  const profileCornerBtn = $("profileCornerBtn");
  const profileModal = $("profileModal");
  const profileModalBody = $("profileModalBody");
  const unlockModal = $("unlockModal");
  const unlockModalBody = $("unlockModalBody");
  const duckmailModal = $("duckmailModal");
  const duckmailModalBody = $("duckmailModalBody");
  const profileAvatarFileInput = $("profileAvatarFileInput");
  const PFP_EMOJIS = ["🦆", "🦊", "🐼", "🐸", "🦉", "🐝", "🚀", "🎮", "🎵", "📚", "🌟", "🔥"];
  const PFP_COLORS = ["#2563eb", "#7c3aed", "#db2777", "#dc2626", "#d97706", "#059669", "#0891b2", "#334155"];

  let unlockPromptDismissed = false;
  let pendingAvatarCallback = null;

  function renderAvatarHtml(profile, sizeClass = "") {
    if (!profile) return `<span class="profile-avatar ${sizeClass}">?</span>`;
    const ptype = profile.pfp_type || "default";
    const pval = profile.pfp_value || "";
    const initial = ((profile.display_name || profile.username || profile.email || "D")[0] || "D").toUpperCase();
    if (ptype === "image" && pval) {
      return `<span class="profile-avatar ${sizeClass}"><img src="${escapeHtml(pval)}" alt="${escapeHtml(profile.display_name || "Profile")}" /></span>`;
    }
    if (ptype === "emoji" && pval) {
      return `<span class="profile-avatar ${sizeClass}" style="background: var(--surface-2); border: 1px solid var(--border);">${escapeHtml(pval)}</span>`;
    }
    if (ptype === "color" && pval) {
      return `<span class="profile-avatar ${sizeClass}" style="background: ${escapeHtml(pval)};">${escapeHtml(initial)}</span>`;
    }
    return `<span class="profile-avatar ${sizeClass}">${escapeHtml(initial)}</span>`;
  }

  function syncProfileUI() {
    if (!profileCornerBtn) return;
    if (isEmbeddedTab) {
      profileCornerBtn.classList.add("hidden");
      return;
    }
    const pstate = appState?.profile;
    if (!pstate || pstate.guest) {
      profileCornerBtn.className = "profile-corner-btn";
      profileCornerBtn.innerHTML = `<span>Sign in</span>`;
      profileCornerBtn.title = "Sign in or create an offline profile";
      if (unlockModal) unlockModal.classList.add("hidden");
      return;
    }
    if (pstate.locked && pstate.locked_profile) {
      profileCornerBtn.className = "profile-corner-btn is-avatar";
      profileCornerBtn.innerHTML = `${renderAvatarHtml(pstate.locked_profile)}<span>🔒 Unlock</span>`;
      profileCornerBtn.title = `Unlock ${pstate.locked_profile.email}`;
      if (!unlockPromptDismissed && unlockModal && unlockModal.classList.contains("hidden")) {
        openUnlockModal(pstate.locked_profile);
      }
      return;
    }
    if (pstate.unlocked && pstate.active_profile) {
      const prof = pstate.active_profile;
      const unread = Number(prof.unread_mail_count || 0);
      profileCornerBtn.className = "profile-corner-btn is-avatar";
      profileCornerBtn.innerHTML = `${renderAvatarHtml(prof)}<span>${escapeHtml(prof.display_name || prof.username)}</span>${unread > 0 ? `<span class="profile-mail-dot" title="${unread} unread DuckMail"></span>` : ""}`;
      profileCornerBtn.title = `${prof.email}${unread > 0 ? ` (${unread} unread DuckMail)` : ""}`;
      if (unlockModal) unlockModal.classList.add("hidden");
    }
  }

  async function refreshAfterProfileChange() {
    await loadConfig();
    await loadBookmarks();
    hideHistoryDropdown(homeHistoryDropdown);
    hideHistoryDropdown(headerHistoryDropdown);
    broadcastToTabFrames({ type: "om-profile-updated" });
  }

  function openUnlockModal(lockedProfile) {
    if (!unlockModal || !unlockModalBody || !lockedProfile) return;
    unlockModalBody.innerHTML = `
      <div class="profile-card-hero">
        ${renderAvatarHtml(lockedProfile, "lg")}
        <div class="profile-card-meta">
          <div class="profile-card-name">${escapeHtml(lockedProfile.display_name || lockedProfile.username)}</div>
          <div class="profile-card-email">${escapeHtml(lockedProfile.email)}</div>
        </div>
      </div>
      <form id="unlockProfileForm" class="profile-form-grid">
        <div class="profile-field">
          <label for="unlockPasswordInput">Profile Password</label>
          <input id="unlockPasswordInput" type="password" placeholder="Enter password to unlock profile &amp; apps..." autocomplete="current-password" required />
        </div>
        ${lockedProfile.password_hint ? `<div style="display:flex;align-items:center;gap:8px;"><button type="button" id="toggleUnlockHintBtn" class="secondary-btn small-btn">Show Hint</button><span id="unlockHintText" class="profile-hint-box hidden">Hint: ${escapeHtml(lockedProfile.password_hint)}</span></div>` : ""}
        <div id="unlockErrorMsg" class="profile-error hidden"></div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px;">
          <button type="button" id="unlockSwitchAccountBtn" class="secondary-btn">Switch Account</button>
          <button type="submit" class="primary-btn">Unlock</button>
        </div>
      </form>
    `;
    unlockModal.classList.remove("hidden");
    const pwInput = $("unlockPasswordInput");
    if (pwInput) setTimeout(() => pwInput.focus(), 30);

    if ($("toggleUnlockHintBtn")) {
      $("toggleUnlockHintBtn").addEventListener("click", () => {
        $("unlockHintText")?.classList.toggle("hidden");
      });
    }
    if ($("unlockSwitchAccountBtn")) {
      $("unlockSwitchAccountBtn").addEventListener("click", () => {
        unlockPromptDismissed = true;
        unlockModal.classList.add("hidden");
        openProfileModal("switch");
      });
    }
    $("unlockProfileForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("unlockErrorMsg");
      if (errEl) errEl.classList.add("hidden");
      try {
        const res = await fetch("/api/profiles/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile_id: lockedProfile.id, password: pwInput.value }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Incorrect password.");
        unlockPromptDismissed = false;
        unlockModal.classList.add("hidden");
        await refreshAfterProfileChange();
        showToast(`Unlocked ${lockedProfile.display_name || lockedProfile.email}`);
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || "Could not unlock profile.";
          errEl.classList.remove("hidden");
        }
      }
    });
  }

  if ($("unlockUseGuestBtn")) {
    $("unlockUseGuestBtn").addEventListener("click", async () => {
      await fetch("/api/profiles/guest", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      unlockPromptDismissed = false;
      unlockModal.classList.add("hidden");
      await refreshAfterProfileChange();
      showToast("Switched to Guest Mode");
    });
  }

  function buildPfpPickerHtml(currentType, currentValue) {
    const emojisHtml = PFP_EMOJIS.map((em) => `<button type="button" class="pfp-emoji-btn ${currentType === "emoji" && currentValue === em ? "active" : ""}" data-pfp-emoji="${em}">${em}</button>`).join("");
    const colorsHtml = PFP_COLORS.map((c) => `<button type="button" class="pfp-emoji-btn ${currentType === "color" && currentValue === c ? "active" : ""}" data-pfp-color="${c}" style="background:${c};"></button>`).join("");
    return `
      <div class="profile-field">
        <label>Profile Picture</label>
        <div class="pfp-picker-row">
          <button type="button" class="profile-tab-btn ${currentType === "default" ? "active" : ""}" data-pfp-mode="default">Default</button>
          <button type="button" class="profile-tab-btn ${currentType === "emoji" ? "active" : ""}" data-pfp-mode="emoji">Emoji</button>
          <button type="button" class="profile-tab-btn ${currentType === "color" ? "active" : ""}" data-pfp-mode="color">Base Color</button>
          <button type="button" class="profile-tab-btn ${currentType === "image" ? "active" : ""}" data-pfp-mode="image">Picture</button>
        </div>
        <div id="pfpEmojiBox" class="pfp-emoji-grid ${currentType === "emoji" ? "" : "hidden"}">${emojisHtml}</div>
        <div id="pfpColorBox" class="pfp-emoji-grid ${currentType === "color" ? "" : "hidden"}">${colorsHtml}</div>
        <div id="pfpImageBox" class="${currentType === "image" ? "" : "hidden"}" style="margin-top:8px;">
          <button type="button" id="pfpChooseImageBtn" class="secondary-btn small-btn">Choose Image...</button>
          <span id="pfpImageLabel" class="translator-pane-meta" style="margin-left:8px;">${currentType === "image" && currentValue ? "Custom image selected" : "PNG, JPG, WEBP, GIF (max 2 MB)"}</span>
        </div>
      </div>
    `;
  }

  function wirePfpPicker(stateObj, onPreviewChange) {
    profileModalBody.querySelectorAll("[data-pfp-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-pfp-mode");
        stateObj.pfp_type = mode;
        if (mode === "default") {
          stateObj.pfp_value = "";
        } else if (mode === "emoji") {
          if (!PFP_EMOJIS.includes(stateObj.pfp_value)) stateObj.pfp_value = "🦆";
        } else if (mode === "color") {
          if (!/^#[0-9a-fA-F]{6}$/.test(stateObj.pfp_value || "")) stateObj.pfp_value = "#2563eb";
        } else if (mode === "image") {
          const v = stateObj.pfp_value || "";
          if (!v.startsWith("data:image/") && !v.startsWith("/profile-avatars/")) stateObj.pfp_value = "";
        }
        profileModalBody.querySelectorAll("[data-pfp-mode]").forEach((b) => b.classList.toggle("active", b === btn));
        profileModalBody.querySelectorAll("[data-pfp-emoji]").forEach((b) => b.classList.toggle("active", mode === "emoji" && b.getAttribute("data-pfp-emoji") === stateObj.pfp_value));
        profileModalBody.querySelectorAll("[data-pfp-color]").forEach((b) => b.classList.toggle("active", mode === "color" && b.getAttribute("data-pfp-color") === stateObj.pfp_value));
        $("pfpEmojiBox")?.classList.toggle("hidden", mode !== "emoji");
        $("pfpColorBox")?.classList.toggle("hidden", mode !== "color");
        $("pfpImageBox")?.classList.toggle("hidden", mode !== "image");
        if (onPreviewChange) onPreviewChange();
      });
    });
    profileModalBody.querySelectorAll("[data-pfp-emoji]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stateObj.pfp_type = "emoji";
        stateObj.pfp_value = btn.getAttribute("data-pfp-emoji");
        profileModalBody.querySelectorAll("[data-pfp-emoji]").forEach((b) => b.classList.toggle("active", b === btn));
        if (onPreviewChange) onPreviewChange();
      });
    });
    profileModalBody.querySelectorAll("[data-pfp-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stateObj.pfp_type = "color";
        stateObj.pfp_value = btn.getAttribute("data-pfp-color");
        profileModalBody.querySelectorAll("[data-pfp-color]").forEach((b) => b.classList.toggle("active", b === btn));
        if (onPreviewChange) onPreviewChange();
      });
    });
    if ($("pfpChooseImageBtn") && profileAvatarFileInput) {
      $("pfpChooseImageBtn").addEventListener("click", () => {
        pendingAvatarCallback = (dataUrl) => {
          stateObj.pfp_type = "image";
          stateObj.pfp_value = dataUrl;
          if ($("pfpImageLabel")) $("pfpImageLabel").textContent = "Image ready";
          if (onPreviewChange) onPreviewChange();
        };
        profileAvatarFileInput.value = "";
        profileAvatarFileInput.click();
      });
    }
  }

  if (profileAvatarFileInput) {
    profileAvatarFileInput.addEventListener("change", () => {
      const file = profileAvatarFileInput.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        showToast("Profile image must be 2 MB or smaller.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string" && pendingAvatarCallback) {
          pendingAvatarCallback(reader.result);
        }
      };
      reader.readAsDataURL(file);
    });
  }

  function openProfileModal(defaultTab = null) {
    if (!profileModal || !profileModalBody) return;
    const pstate = appState?.profile || { guest: true, profiles: [] };
    const unlockedProf = pstate.unlocked ? pstate.active_profile : null;
    const tab = defaultTab || (unlockedProf ? "account" : (pstate.profiles?.length ? "switch" : "create"));

    const tabsHtml = `
      <div class="profile-tabs">
        ${unlockedProf ? `<button type="button" class="profile-tab-btn ${tab === "account" ? "active" : ""}" data-ptab="account">My Profile</button>` : ""}
        <button type="button" class="profile-tab-btn ${tab === "switch" ? "active" : ""}" data-ptab="switch">Switch / Sign In</button>
        <button type="button" class="profile-tab-btn ${tab === "create" ? "active" : ""}" data-ptab="create">+ Create Profile</button>
      </div>
    `;

    if (tab === "account" && unlockedProf) {
      const editState = { pfp_type: unlockedProf.pfp_type || "default", pfp_value: unlockedProf.pfp_value || "" };
      const unread = Number(unlockedProf.unread_mail_count || 0);
      profileModalBody.innerHTML = `
        ${tabsHtml}
        <div class="profile-card-hero">
          <div id="editPfpPreview">${renderAvatarHtml(unlockedProf, "lg")}</div>
          <div class="profile-card-meta">
            <div class="profile-card-name">${escapeHtml(unlockedProf.display_name || unlockedProf.username)}</div>
            <div class="profile-card-email">${escapeHtml(unlockedProf.email)}</div>
          </div>
          <button type="button" id="openMailFromProfileBtn" class="secondary-btn small-btn">✉️ DuckMail${unread > 0 ? ` (${unread})` : ""}</button>
        </div>
        <form id="editProfileForm" class="profile-form-grid">
          <div class="profile-field">
            <label for="editDisplayNameInput">Display Name</label>
            <input id="editDisplayNameInput" type="text" value="${escapeHtml(unlockedProf.display_name || "")}" maxlength="60" required />
          </div>
          ${buildPfpPickerHtml(editState.pfp_type, editState.pfp_value)}
          <div class="profile-field">
            <label for="editPasswordHintInput">Password Hint (optional)</label>
            <input id="editPasswordHintInput" type="text" value="${escapeHtml(unlockedProf.password_hint || "")}" maxlength="120" placeholder="Helps you remember your password offline" />
          </div>
          <div id="editProfileErr" class="profile-error hidden"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;margin-top:6px;">
            <div style="display:flex;gap:8px;">
              <button type="button" id="lockProfileBtn" class="secondary-btn">🔒 Lock</button>
              <button type="button" id="signOutGuestBtn" class="secondary-btn">Sign out (Guest)</button>
            </div>
            <button type="submit" class="primary-btn">Save Profile</button>
          </div>
        </form>
      `;
      wirePfpPicker(editState, () => {
        const prev = $("editPfpPreview");
        if (prev) prev.innerHTML = renderAvatarHtml({ ...unlockedProf, ...editState }, "lg");
      });
      $("openMailFromProfileBtn")?.addEventListener("click", () => {
        profileModal.classList.add("hidden");
        openDuckmailModal();
      });
      $("lockProfileBtn")?.addEventListener("click", async () => {
        await fetch("/api/profiles/lock", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        profileModal.classList.add("hidden");
        unlockPromptDismissed = false;
        await refreshAfterProfileChange();
      });
      $("signOutGuestBtn")?.addEventListener("click", async () => {
        await fetch("/api/profiles/guest", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        profileModal.classList.add("hidden");
        unlockPromptDismissed = false;
        await refreshAfterProfileChange();
        showToast("Signed out to Guest Mode");
      });
      $("editProfileForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = $("editProfileErr");
        errEl?.classList.add("hidden");
        try {
          if (editState.pfp_type === "image" && (editState.pfp_value || "").startsWith("data:image/")) {
            const upRes = await fetch("/api/profiles/avatar", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ data_url: editState.pfp_value }),
            });
            const upData = await upRes.json();
            if (!upRes.ok || !upData.ok) throw new Error(upData.error || "Could not upload picture.");
            editState.pfp_value = upData.url;
          }
          const res = await fetch("/api/profiles/update", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              display_name: $("editDisplayNameInput").value,
              password_hint: $("editPasswordHintInput").value,
              pfp_type: editState.pfp_type,
              pfp_value: editState.pfp_value,
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || "Could not update profile.");
          await refreshAfterProfileChange();
          profileModal.classList.add("hidden");
          showToast("Profile updated");
        } catch (err) {
          if (errEl) {
            errEl.textContent = err.message || "Update failed.";
            errEl.classList.remove("hidden");
          }
        }
      });
    } else if (tab === "switch") {
      const profiles = pstate.profiles || [];
      const listHtml = profiles.length
        ? profiles.map((p) => `
          <div class="profile-list-item">
            ${renderAvatarHtml(p)}
            <div class="profile-card-meta">
              <div class="profile-card-name">${escapeHtml(p.display_name || p.username)}</div>
              <div class="profile-card-email">${escapeHtml(p.email)}</div>
            </div>
            <button type="button" class="primary-btn small-btn" data-pick-profile="${escapeHtml(p.id)}">Sign in</button>
          </div>
        `).join("")
        : `<p class="setting-help">No profiles created yet. Create your first custom email profile!</p>`;
      profileModalBody.innerHTML = `
        ${tabsHtml}
        <div>${listHtml}</div>
        <div id="switchUnlockBox" class="hidden" style="margin-top:12px;"></div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px;">
          <button type="button" id="switchToGuestBtn" class="secondary-btn">Continue as Guest</button>
        </div>
      `;
      profileModalBody.querySelectorAll("[data-pick-profile]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const pid = btn.getAttribute("data-pick-profile");
          const target = profiles.find((x) => x.id === pid);
          if (!target) return;
          const box = $("switchUnlockBox");
          box.classList.remove("hidden");
          box.innerHTML = `
            <form id="switchUnlockForm" class="profile-form-grid">
              <div class="profile-field">
                <label for="switchPwInput">Password for ${escapeHtml(target.email)}</label>
                <input id="switchPwInput" type="password" placeholder="Enter password..." required />
              </div>
              ${target.password_hint ? `<div class="profile-hint-box">Hint: ${escapeHtml(target.password_hint)}</div>` : ""}
              <div id="switchPwErr" class="profile-error hidden"></div>
              <div style="display:flex;justify-content:flex-end;">
                <button type="submit" class="primary-btn">Unlock &amp; Switch</button>
              </div>
            </form>
          `;
          $("switchPwInput")?.focus();
          $("switchUnlockForm")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const errEl = $("switchPwErr");
            errEl?.classList.add("hidden");
            try {
              const res = await fetch("/api/profiles/unlock", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ profile_id: target.id, password: $("switchPwInput").value }),
              });
              const data = await res.json();
              if (!res.ok || !data.ok) throw new Error(data.error || "Incorrect password.");
              unlockPromptDismissed = false;
              profileModal.classList.add("hidden");
              await refreshAfterProfileChange();
              showToast(`Signed in as ${target.display_name || target.email}`);
            } catch (err) {
              if (errEl) {
                errEl.textContent = err.message || "Could not sign in.";
                errEl.classList.remove("hidden");
              }
            }
          });
        });
      });
      $("switchToGuestBtn")?.addEventListener("click", async () => {
        await fetch("/api/profiles/guest", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        profileModal.classList.add("hidden");
        await refreshAfterProfileChange();
        showToast("Switched to Guest Mode");
      });
    } else {
      const createState = { pfp_type: "default", pfp_value: "" };
      profileModalBody.innerHTML = `
        ${tabsHtml}
        <form id="createProfileForm" class="profile-form-grid">
          <div class="profile-field">
            <label for="newProfileEmail">Custom Email (username@domain.tld)</label>
            <input id="newProfileEmail" type="text" placeholder="e.g. alex@duck.local" required />
          </div>
          <div class="profile-field">
            <label for="newProfileName">Display Name</label>
            <input id="newProfileName" type="text" placeholder="e.g. Alex" maxlength="60" />
          </div>
          <div class="profile-field">
            <label for="newProfilePw">Password (at least 3 characters)</label>
            <input id="newProfilePw" type="password" placeholder="Unlocks your profile &amp; built-in apps" required />
          </div>
          <div class="profile-field">
            <label for="newProfileHint">Password Hint (optional)</label>
            <input id="newProfileHint" type="text" placeholder="e.g. favorite duck color" maxlength="120" />
          </div>
          ${buildPfpPickerHtml("default", "")}
          <div id="createProfileErr" class="profile-error hidden"></div>
          <div style="display:flex;justify-content:flex-end;margin-top:6px;">
            <button type="submit" class="primary-btn">Create Profile</button>
          </div>
        </form>
      `;
      wirePfpPicker(createState);
      $("createProfileForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = $("createProfileErr");
        errEl?.classList.add("hidden");
        try {
          const isDataImg = createState.pfp_type === "image" && (createState.pfp_value || "").startsWith("data:image/");
          const res = await fetch("/api/profiles/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: $("newProfileEmail").value,
              display_name: $("newProfileName").value,
              password: $("newProfilePw").value,
              password_hint: $("newProfileHint").value,
              pfp_type: isDataImg ? "default" : createState.pfp_type,
              pfp_value: isDataImg ? "" : createState.pfp_value,
            }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || "Could not create profile.");
          let avatarUploadFailed = false;
          if (isDataImg) {
            const avRes = await fetch("/api/profiles/avatar", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ data_url: createState.pfp_value }),
            });
            const avData = await avRes.json().catch(() => ({}));
            if (!avRes.ok || !avData.ok) avatarUploadFailed = true;
          }
          unlockPromptDismissed = false;
          profileModal.classList.add("hidden");
          await refreshAfterProfileChange();
          showToast(avatarUploadFailed ? "Profile created, but avatar image failed to upload." : "Profile created & signed in!");
        } catch (err) {
          if (errEl) {
            errEl.textContent = err.message || "Could not create profile.";
            errEl.classList.remove("hidden");
          }
        }
      });
    }

    profileModalBody.querySelectorAll("[data-ptab]").forEach((btn) => {
      btn.addEventListener("click", () => openProfileModal(btn.getAttribute("data-ptab")));
    });
    profileModal.classList.remove("hidden");
  }

  let duckmailReqSeq = 0;

  async function openDuckmailModal(activeView = "inbox", selectedMsgId = null) {
    if (!duckmailModal || !duckmailModalBody) return;
    if (!appState?.profile?.unlocked) {
      showToast("Sign in to a profile to open DuckMail.");
      openProfileModal();
      return;
    }
    const reqSeq = ++duckmailReqSeq;
    duckmailModal.classList.remove("hidden");
    duckmailModalBody.innerHTML = `<p class="setting-help">Loading DuckMail...</p>`;
    try {
      const res = await fetch("/api/mail");
      const data = await res.json();
      if (reqSeq !== duckmailReqSeq || duckmailModal.classList.contains("hidden")) return;
      if (!data.ok) {
        duckmailModalBody.innerHTML = `<p class="setting-help">Unlock a profile to view DuckMail.</p>`;
        return;
      }
      const unreadCount = (data.inbox || []).filter((m) => !m.read).length;
      const navHtml = `
        <div class="profile-tabs" style="justify-content:space-between;align-items:center;">
          <div style="display:flex;gap:6px;">
            <button type="button" class="profile-tab-btn ${activeView === "inbox" ? "active" : ""}" data-mail-tab="inbox">Inbox (${unreadCount})</button>
            <button type="button" class="profile-tab-btn ${activeView === "sent" ? "active" : ""}" data-mail-tab="sent">Sent (${(data.sent || []).length})</button>
            <button type="button" class="profile-tab-btn ${activeView === "compose" ? "active" : ""}" data-mail-tab="compose">✏️ Compose</button>
          </div>
          <span class="translator-pane-meta">${escapeHtml(data.email || "")}</span>
        </div>
      `;

      if (activeView === "compose") {
        const contactOpts = (data.contacts || []).map((c) => `<option value="${escapeHtml(c.email)}">${escapeHtml(c.display_name)} (${escapeHtml(c.email)})</option>`).join("");
        duckmailModalBody.innerHTML = `
          ${navHtml}
          <form id="duckmailComposeForm" class="profile-form-grid">
            <div class="profile-field">
              <label for="mailToInput">To (local profile email)</label>
              <input id="mailToInput" list="duckmailContactsList" type="text" placeholder="e.g. family@duck.local" required />
              <datalist id="duckmailContactsList">${contactOpts}</datalist>
            </div>
            <div class="profile-field">
              <label for="mailSubjectInput">Subject</label>
              <input id="mailSubjectInput" type="text" placeholder="Subject..." maxlength="140" />
            </div>
            <div class="profile-field">
              <label for="mailBodyInput">Message</label>
              <textarea id="mailBodyInput" rows="6" placeholder="Write your offline DuckMail..." required></textarea>
            </div>
            <div id="mailSendErr" class="profile-error hidden"></div>
            <div style="display:flex;justify-content:flex-end;">
              <button type="submit" class="primary-btn">Send DuckMail</button>
            </div>
          </form>
        `;
        $("duckmailComposeForm")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = $("mailSendErr");
          errEl?.classList.add("hidden");
          try {
            const sRes = await fetch("/api/mail/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                to_email: $("mailToInput").value,
                subject: $("mailSubjectInput").value,
                body: $("mailBodyInput").value,
              }),
            });
            const sData = await sRes.json();
            if (!sRes.ok || !sData.ok) throw new Error(sData.error || "Could not send.");
            showToast("DuckMail sent!");
            openDuckmailModal("sent");
          } catch (err) {
            if (errEl) {
              errEl.textContent = err.message || "Failed to send.";
              errEl.classList.remove("hidden");
            }
          }
        });
      } else {
        const list = activeView === "sent" ? (data.sent || []) : (data.inbox || []);
        const selected = selectedMsgId ? list.find((m) => m.id === selectedMsgId) : null;
        if (selected) {
          if (activeView === "inbox" && !selected.read) {
            fetch("/api/mail/read", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: selected.id }),
            }).then(() => loadConfig()).catch(() => {});
          }
          const dt = selected.created_at ? new Date(selected.created_at * 1000).toLocaleString() : "";
          duckmailModalBody.innerHTML = `
            ${navHtml}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <button type="button" id="mailBackListBtn" class="secondary-btn small-btn">← Back</button>
              <button type="button" id="mailDeleteMsgBtn" class="secondary-btn small-btn">🗑 Delete</button>
            </div>
            <div class="duckmail-row-subj" style="font-size:16px;">${escapeHtml(selected.subject)}</div>
            <div class="translator-pane-meta" style="margin-top:4px;">From: ${escapeHtml(selected.from_name)} (${escapeHtml(selected.from_email)}) → To: ${escapeHtml(selected.to_email)} · ${escapeHtml(dt)}</div>
            <div class="duckmail-reader-body">${escapeHtml(selected.body)}</div>
          `;
          $("mailBackListBtn")?.addEventListener("click", () => openDuckmailModal(activeView));
          $("mailDeleteMsgBtn")?.addEventListener("click", async () => {
            await fetch("/api/mail/delete", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: selected.id }),
            });
            await loadConfig();
            openDuckmailModal(activeView);
          });
        } else {
          const rowsHtml = list.length
            ? list.map((m) => {
                const dt = m.created_at ? new Date(m.created_at * 1000).toLocaleDateString() : "";
                return `
                  <div class="duckmail-row ${activeView === "inbox" && !m.read ? "unread" : ""}" data-mail-id="${escapeHtml(m.id)}">
                    <div class="duckmail-row-top">
                      <span>${escapeHtml(activeView === "sent" ? `To: ${m.to_email}` : `${m.from_name} (${m.from_email})`)}</span>
                      <span>${escapeHtml(dt)}</span>
                    </div>
                    <div class="duckmail-row-subj">${escapeHtml(m.subject)}</div>
                    <div class="duckmail-row-prev">${escapeHtml(m.body)}</div>
                  </div>
                `;
              }).join("")
            : `<p class="setting-help">No messages in ${activeView}.</p>`;
          duckmailModalBody.innerHTML = `${navHtml}<div class="duckmail-list">${rowsHtml}</div>`;
          duckmailModalBody.querySelectorAll("[data-mail-id]").forEach((row) => {
            row.addEventListener("click", () => openDuckmailModal(activeView, row.getAttribute("data-mail-id")));
          });
        }
      }

      duckmailModalBody.querySelectorAll("[data-mail-tab]").forEach((btn) => {
        btn.addEventListener("click", () => openDuckmailModal(btn.getAttribute("data-mail-tab")));
      });
    } catch (err) {
      duckmailModalBody.innerHTML = `<p class="profile-error">Could not load DuckMail.</p>`;
    }
  }

  if (profileCornerBtn) {
    profileCornerBtn.addEventListener("click", () => {
      if (appState?.profile?.locked && appState?.profile?.locked_profile) {
        unlockPromptDismissed = false;
        openUnlockModal(appState.profile.locked_profile);
      } else {
        openProfileModal();
      }
    });
  }
  if ($("closeProfileModalBtn")) $("closeProfileModalBtn").addEventListener("click", () => profileModal?.classList.add("hidden"));
  if (profileModal) {
    profileModal.addEventListener("click", (e) => {
      if (e.target === profileModal) profileModal.classList.add("hidden");
    });
  }
  if ($("closeDuckmailModalBtn")) $("closeDuckmailModalBtn").addEventListener("click", () => duckmailModal?.classList.add("hidden"));
  if (duckmailModal) {
    duckmailModal.addEventListener("click", (e) => {
      if (e.target === duckmailModal) duckmailModal.classList.add("hidden");
    });
  }
  if ($("duckmailNavBtn")) {
    $("duckmailNavBtn").addEventListener("click", () => {
      closeTopMenu();
      openDuckmailModal();
    });
  }

  // Init
  loadBookmarks();
  loadConfig().then(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("q")) runNonAiSearch(params.get("q"), false, { skipAutocorrect: params.get("no_correct") === "1" });
    else if (params.get("view") === "browse") openBrowse(false);
    else if (params.get("view") === "ai" && appState?.config?.ollama_enabled) openAiModeWithPrompt("", false);
    else showView("home");
  });
})();
