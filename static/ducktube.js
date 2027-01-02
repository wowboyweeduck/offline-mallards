(() => {
  const $ = (id) => document.getElementById(id);

  const dtSearchForm = $("dtSearchForm");
  const dtSearchInput = $("dtSearchInput");
  const dtTotalStoragePill = $("dtTotalStoragePill");
  const dtRefreshBtn = $("dtRefreshBtn");
  const dtThemeBtn = $("dtThemeBtn");
  const dtStorageHeadline = $("dtStorageHeadline");
  const dtStorageSub = $("dtStorageSub");
  const dtVidsPath = $("dtVidsPath");
  const dtResChips = $("dtResChips");
  const dtStorageBar = $("dtStorageBar");
  const dtWatchView = $("dtWatchView");
  const dtVideoPlayer = $("dtVideoPlayer");
  const dtWatchTitle = $("dtWatchTitle");
  const dtQualityWrap = $("dtQualityWrap");
  const dtQualityMenuBtn = $("dtQualityMenuBtn");
  const dtQualityLabel = $("dtQualityLabel");
  const dtQualityMenu = $("dtQualityMenu");
  const dtWatchSize = $("dtWatchSize");
  const dtWatchFile = $("dtWatchFile");
  const dtUpNextList = $("dtUpNextList");
  const dtVideoGrid = $("dtVideoGrid");
  const dtEmptyState = $("dtEmptyState");
  const dtEmptyHint = $("dtEmptyHint");
  const dtFolderHints = $("dtFolderHints");
  const dtBrand = $("dtBrand");

  const SEG_COLORS = ["#3b82f6", "#8b5cf6", "#e11d48", "#10b981", "#f59e0b", "#06b6d4", "#ec4899"];

  let dtData = null;
  let activeResFilter = "all";
  let currentVideo = null;
  let currentQuality = "";
  let videosReqId = 0;
  let activeLoadedMetadataHandler = null;
  let pendingSeekTime = null;
  let pendingWasPaused = null;

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    dtThemeBtn.textContent = t === "dark" ? "☀️" : "🌙";
  }

  function escapeHtml(str) {
    return (str == null ? "" : String(str))
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function thumbHtml(video) {
    if (video.thumb_url) {
      return `<img src="${escapeHtml(video.thumb_url)}" alt="${escapeHtml(video.title)}" loading="lazy" />`;
    }
    return `<span class="dt-thumb-play">▶</span>`;
  }

  function renderStorage(storage, vidsDir, mode, folders) {
    const isAdv = mode === "advanced";
    const resOrder = Array.isArray(storage.res_order) ? storage.res_order : Object.keys(storage.resolutions || {});
    const res = storage.resolutions || {};

    dtTotalStoragePill.textContent = `${storage.total_gb_label} used`;
    dtStorageHeadline.textContent = `${storage.total_gb_label} used`;
    const vidWord = storage.total_videos === 1 ? "video" : "videos";
    if (isAdv && resOrder.length) {
      dtStorageSub.textContent = ` · ${storage.total_videos} ${vidWord} across ${resOrder.join(" / ")}`;
      dtVidsPath.textContent = `${resOrder.length} folder${resOrder.length === 1 ? "" : "s"} (Advanced)`;
    } else {
      dtStorageSub.textContent = ` · ${storage.total_videos} ${vidWord}`;
      dtVidsPath.textContent = vidsDir;
    }

    if (isAdv && resOrder.length) {
      if (activeResFilter !== "all" && !resOrder.includes(activeResFilter)) {
        activeResFilter = "all";
      }
      dtResChips.classList.remove("hidden");
      dtStorageBar.classList.remove("hidden");

      const total = storage.total_bytes || 0;
      const pct = (b) => (total > 0 ? ((b / total) * 100).toFixed(2) + "%" : "0%");

      dtResChips.innerHTML = [
        `<button type="button" class="dt-chip${activeResFilter === "all" ? " active" : ""}" data-res="all">All (${storage.total_videos})</button>`,
        ...resOrder.map((r) => {
          const info = res[r] || { gb_label: "0.00 GB", count: 0 };
          return `<button type="button" class="dt-chip${activeResFilter === r ? " active" : ""}" data-res="${escapeHtml(r)}">${escapeHtml(r)} · ${escapeHtml(info.gb_label)} (${info.count})</button>`;
        }),
      ].join("");

      dtStorageBar.innerHTML = resOrder
        .map((r, i) => {
          const color = SEG_COLORS[i % SEG_COLORS.length];
          const w = pct(res[r]?.bytes || 0);
          return `<div class="dt-bar-seg" style="width:${w};background:${color};" title="${escapeHtml(r)}: ${escapeHtml(res[r]?.gb_label || "0.00 GB")}"></div>`;
        })
        .join("");

      if (dtEmptyHint) {
        dtEmptyHint.innerHTML = `Drop video files into any of your resolution folders below, then press <strong>↻ Refresh</strong>:`;
      }
      dtFolderHints.innerHTML = (folders && folders.length ? folders : resOrder.map((r) => ({ label: r, path: res[r]?.folder || r })))
        .map((f) => `<span class="dt-folder-pill">${escapeHtml(f.label)}: ${escapeHtml(f.path)}</span>`)
        .join("");
    } else {
      activeResFilter = "all";
      dtResChips.classList.add("hidden");
      dtStorageBar.classList.add("hidden");
      dtResChips.innerHTML = "";
      dtStorageBar.innerHTML = "";
      if (dtEmptyHint) {
        dtEmptyHint.innerHTML = `Drop video files into the folder below, then press <strong>↻ Refresh</strong>:`;
      }
      dtFolderHints.innerHTML = `<span class="dt-folder-pill">${escapeHtml(vidsDir)}</span>`;
    }
  }

  function getFilteredVideos() {
    if (!dtData) return [];
    let list = dtData.videos;
    if (activeResFilter !== "all") {
      list = list.filter((v) => v.available_resolutions.includes(activeResFilter));
    }
    if (window.MallardsAppAccount) {
      if (dtLibFilter === "liked") list = list.filter((v) => window.MallardsAppAccount.isLiked(v.id));
      else if (dtLibFilter === "saved") list = list.filter((v) => window.MallardsAppAccount.isSaved(v.id));
    }
    return list;
  }

  let dtLibFilter = "all";
  function syncWatchEngageButtons() {
    const likeBtn = document.getElementById("dtLikeBtn");
    const saveBtn = document.getElementById("dtSaveBtn");
    if (!currentVideo || !window.MallardsAppAccount) return;
    const liked = window.MallardsAppAccount.isLiked(currentVideo.id);
    const saved = window.MallardsAppAccount.isSaved(currentVideo.id);
    if (likeBtn) {
      likeBtn.classList.toggle("active", liked);
      likeBtn.innerHTML = `${liked ? "👍" : "👍"} <span>${liked ? "Liked" : "Like"}</span>`;
    }
    if (saveBtn) {
      saveBtn.classList.toggle("active", saved);
      saveBtn.innerHTML = `${saved ? "🔖" : "🔖"} <span>${saved ? "Saved" : "Save"}</span>`;
    }
  }

  function renderGrid() {
    const videos = getFilteredVideos();
    if (!videos.length) {
      dtVideoGrid.innerHTML = "";
      dtEmptyState.classList.remove("hidden");
      const h2 = dtEmptyState.querySelector("h2");
      const hasAny = (dtData?.storage?.total_videos || 0) > 0;
      if (h2) h2.textContent = hasAny ? "No matching videos" : "No videos yet";
      return;
    }
    dtEmptyState.classList.add("hidden");
    dtVideoGrid.innerHTML = videos
      .map((v) => {
        const showBadges = dtData.mode === "advanced" || v.available_resolutions.length > 1;
        const badges = showBadges
          ? v.available_resolutions
              .map((r) => `<span class="dt-res-badge">${escapeHtml(r)}</span>`)
              .join("")
          : "";
        return `
          <article class="dt-card" data-vid-id="${escapeHtml(v.id)}">
            <div class="dt-thumb">
              ${thumbHtml(v)}
              <div class="dt-res-badges">${badges}</div>
            </div>
            <div class="dt-card-body">
              <div class="dt-card-title">${escapeHtml(v.title)}</div>
              <div class="dt-card-meta">${escapeHtml(v.total_gb_label)} (${escapeHtml(v.total_size_label)})</div>
            </div>
          </article>`;
      })
      .join("");

    dtVideoGrid.querySelectorAll(".dt-card").forEach((card) => {
      card.addEventListener("click", () => {
        const vid = dtData.videos.find((v) => v.id === card.dataset.vidId);
        if (vid) openVideo(vid);
      });
    });
  }

  function renderUpNext() {
    const videos = getFilteredVideos();
    dtUpNextList.innerHTML = videos
      .map((v) => `
        <div class="dt-upnext-item ${currentVideo && v.id === currentVideo.id ? "active" : ""}" data-vid-id="${escapeHtml(v.id)}">
          <div class="dt-thumb">${thumbHtml(v)}</div>
          <div>
            <div class="dt-upnext-title">${escapeHtml(v.title)}</div>
            <div class="dt-card-meta">${escapeHtml(dtData.mode === "advanced" || v.available_resolutions.length > 1 ? v.available_resolutions.join(" · ") : v.total_size_label)}</div>
          </div>
        </div>`)
      .join("");

    dtUpNextList.querySelectorAll(".dt-upnext-item").forEach((item) => {
      item.addEventListener("click", () => {
        const vid = dtData.videos.find((v) => v.id === item.dataset.vidId);
        if (vid) openVideo(vid);
      });
    });
  }

  function clearPendingQualityListener() {
    if (activeLoadedMetadataHandler) {
      dtVideoPlayer.removeEventListener("loadedmetadata", activeLoadedMetadataHandler);
      activeLoadedMetadataHandler = null;
    }
  }

  function switchQuality(res, keepTime = true) {
    if (!currentVideo || !currentVideo.qualities[res]) return;
    if (keepTime && res === currentQuality && dtVideoPlayer.src) return;
    const prevTime = keepTime
      ? (pendingSeekTime !== null ? pendingSeekTime : (dtVideoPlayer.currentTime || 0))
      : 0;
    const wasPaused = keepTime
      ? (pendingWasPaused !== null ? pendingWasPaused : dtVideoPlayer.paused)
      : false;

    clearPendingQualityListener();
    pendingSeekTime = keepTime ? prevTime : null;
    pendingWasPaused = keepTime ? wasPaused : null;

    currentQuality = res;
    const qInfo = currentVideo.qualities[res];
    dtVideoPlayer.src = qInfo.url;
    dtWatchSize.textContent = `${qInfo.gb_label} (${qInfo.size_label})`;
    dtWatchFile.textContent = dtData?.mode === "advanced" ? `${res} / ${qInfo.filename}` : qInfo.filename;

    if (dtQualityLabel) dtQualityLabel.textContent = res;
    if (dtQualityMenu) {
      dtQualityMenu.querySelectorAll(".dt-quality-option").forEach((opt) => {
        const active = opt.dataset.res === res;
        opt.classList.toggle("active", active);
        opt.setAttribute("aria-checked", active ? "true" : "false");
        const check = opt.querySelector(".dt-q-check");
        if (check) check.textContent = active ? "✓" : "";
      });
    }
    closeQualityMenu();

    const onLoaded = () => {
      clearPendingQualityListener();
      const targetTime = pendingSeekTime;
      const wasPausedFinal = pendingWasPaused;
      pendingSeekTime = null;
      pendingWasPaused = null;
      if (keepTime && targetTime > 0 && targetTime < dtVideoPlayer.duration) {
        dtVideoPlayer.currentTime = targetTime;
      }
      if (!keepTime || !wasPausedFinal) {
        dtVideoPlayer.play().catch(() => {});
      }
    };
    activeLoadedMetadataHandler = onLoaded;
    dtVideoPlayer.addEventListener("loadedmetadata", onLoaded);
  }

  function closeQualityMenu() {
    if (!dtQualityMenu || !dtQualityMenuBtn) return;
    dtQualityMenu.classList.add("hidden");
    dtQualityMenuBtn.setAttribute("aria-expanded", "false");
  }

  function renderQualityButtons(video) {
    if (!dtQualityWrap || !dtQualityMenu || !dtQualityLabel) return;
    const list = video.available_resolutions || [];
    if (list.length < 2) {
      dtQualityWrap.classList.add("hidden");
      closeQualityMenu();
      return;
    }
    dtQualityWrap.classList.remove("hidden");
    dtQualityLabel.textContent = currentQuality || video.default_resolution || list[list.length - 1];
    // Highest quality first, just like YouTube
    const ordered = [...list].reverse();
    dtQualityMenu.innerHTML =
      `<div class="dt-quality-menu-header">Quality</div>` +
      ordered
        .map((r) => {
          const info = video.qualities[r] || {};
          const active = r === currentQuality;
          return `
            <button type="button" class="dt-quality-option${active ? " active" : ""}" data-res="${escapeHtml(r)}" role="menuitemradio" aria-checked="${active ? "true" : "false"}">
              <span class="dt-q-check">${active ? "✓" : ""}</span>
              <span class="dt-q-label">${escapeHtml(r)}</span>
              <span class="dt-q-size">${escapeHtml(info.size_label || "")}</span>
            </button>`;
        })
        .join("");

    dtQualityMenu.querySelectorAll(".dt-quality-option").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        switchQuality(btn.dataset.res, true);
      });
    });
  }

  function openVideo(video, preferredRes = "") {
    currentVideo = video;
    dtWatchView.classList.remove("hidden");
    dtWatchTitle.textContent = video.title;

    const chosen =
      (preferredRes && video.qualities[preferredRes] && preferredRes) ||
      (activeResFilter !== "all" && video.qualities[activeResFilter] && activeResFilter) ||
      video.default_resolution;

    currentQuality = chosen;
    renderQualityButtons(video);
    switchQuality(chosen, false);
    renderUpNext();
    syncWatchEngageButtons();
    const qs = new URLSearchParams();
    const q = dtSearchInput.value.trim();
    if (q) qs.set("q", q);
    qs.set("v", video.id);
    history.replaceState({}, "", `/ducktube?${qs.toString()}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeWatch() {
    clearPendingQualityListener();
    pendingSeekTime = null;
    pendingWasPaused = null;
    currentVideo = null;
    dtVideoPlayer.pause();
    dtVideoPlayer.removeAttribute("src");
    dtVideoPlayer.load();
    dtWatchView.classList.add("hidden");
    history.replaceState({}, "", "/ducktube");
  }

  async function loadVideos(query = "") {
    const reqId = ++videosReqId;
    try {
      const res = await fetch(`/api/ducktube?q=${encodeURIComponent(query)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (reqId !== videosReqId) return;
      dtData = data;
    } catch (err) {
      if (reqId !== videosReqId) return;
      dtStorageHeadline.textContent = "Could not load videos";
      dtStorageSub.textContent = ` · ${err.message || err}`;
      dtVideoGrid.innerHTML = "";
      dtEmptyState.classList.remove("hidden");
      return;
    }
    renderStorage(dtData.storage, dtData.vids_dir, dtData.mode, dtData.folders);
    renderGrid();
    if (currentVideo) {
      const stillExists = dtData.videos.find((v) => v.id === currentVideo.id);
      if (stillExists) {
        currentVideo = stillExists;
        renderQualityButtons(stillExists);
        if (!stillExists.qualities[currentQuality] && stillExists.default_resolution) {
          switchQuality(stillExists.default_resolution, true);
        }
        renderUpNext();
      } else {
        closeWatch();
      }
    }
  }

  // Events
  dtVideoPlayer.addEventListener("error", () => {
    clearPendingQualityListener();
    pendingSeekTime = null;
    pendingWasPaused = null;
  });

  dtSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    loadVideos(dtSearchInput.value.trim());
  });

  dtSearchInput.addEventListener("search", () => {
    loadVideos(dtSearchInput.value.trim());
  });

  dtRefreshBtn.addEventListener("click", () => loadVideos(dtSearchInput.value.trim()));

  dtBrand.addEventListener("click", (e) => {
    e.preventDefault();
    dtSearchInput.value = "";
    activeResFilter = "all";
    dtLibFilter = "all";
    document.querySelectorAll("[data-dt-lib]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-dt-lib") === "all"));
    closeWatch();
    loadVideos("");
  });

  if (dtQualityMenuBtn) {
    dtQualityMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = dtQualityMenu.classList.contains("hidden");
      dtQualityMenu.classList.toggle("hidden", !willOpen);
      dtQualityMenuBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
    });
  }
  document.addEventListener("click", (e) => {
    if (dtQualityWrap && !dtQualityWrap.contains(e.target)) {
      closeQualityMenu();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeQualityMenu();
  });

  dtResChips.addEventListener("click", (e) => {
    const chip = e.target.closest(".dt-chip");
    if (!chip) return;
    activeResFilter = chip.dataset.res;
    if (dtData) {
      renderStorage(dtData.storage, dtData.vids_dir, dtData.mode, dtData.folders);
      renderGrid();
      if (currentVideo) renderUpNext();
    }
  });

  dtThemeBtn.addEventListener("click", async () => {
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
    } catch {
      applyTheme(prev);
    }
  });

  // Init
  async function init() {
    try {
      const cfgRes = await fetch("/api/config");
      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        applyTheme(cfg?.config?.theme || "light");
      } else {
        applyTheme("light");
      }
    } catch {
      applyTheme("light");
    }

    const params = new URLSearchParams(window.location.search);
    const q = params.get("q") || "";
    const vidId = params.get("v") || "";
    if (q) dtSearchInput.value = q;

    document.querySelectorAll("[data-dt-lib]").forEach((btn) => {
      btn.addEventListener("click", () => {
        dtLibFilter = btn.getAttribute("data-dt-lib") || "all";
        document.querySelectorAll("[data-dt-lib]").forEach((b) => b.classList.toggle("active", b === btn));
        if (dtData) {
          renderGrid();
          if (currentVideo) renderUpNext();
        }
      });
    });
    document.getElementById("dtLikeBtn")?.addEventListener("click", async () => {
      if (!currentVideo || !window.MallardsAppAccount) return;
      await window.MallardsAppAccount.toggle("like", currentVideo.id);
      syncWatchEngageButtons();
      if (dtData) {
        renderGrid();
        renderUpNext();
      }
    });
    document.getElementById("dtSaveBtn")?.addEventListener("click", async () => {
      if (!currentVideo || !window.MallardsAppAccount) return;
      await window.MallardsAppAccount.toggle("save", currentVideo.id);
      syncWatchEngageButtons();
      if (dtData) {
        renderGrid();
        renderUpNext();
      }
    });
    if (window.MallardsAppAccount) {
      await window.MallardsAppAccount.init({
        appName: "ducktube",
        appLabel: "DuckTube",
        onChange: () => {
          syncWatchEngageButtons();
          if (dtData) {
            renderGrid();
            if (currentVideo) renderUpNext();
          }
        },
      });
    }

    await loadVideos(q);
    if (vidId && dtData) {
      const found = dtData.videos.find((v) => v.id === vidId);
      if (found) openVideo(found);
    }
  }

  if (window.self !== window.top && window.parent) {
    try {
      window.parent.postMessage({ type: "mallards-tab-update", title: "DuckTube", icon: "🎬" }, window.location.origin);
    } catch (_) {}
  }

  init();
})();
