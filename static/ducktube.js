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
  const dtBar360 = $("dtBar360");
  const dtBar480 = $("dtBar480");
  const dtBar720 = $("dtBar720");
  const dtWatchView = $("dtWatchView");
  const dtVideoPlayer = $("dtVideoPlayer");
  const dtWatchTitle = $("dtWatchTitle");
  const dtQualityBtns = $("dtQualityBtns");
  const dtWatchSize = $("dtWatchSize");
  const dtWatchFile = $("dtWatchFile");
  const dtUpNextList = $("dtUpNextList");
  const dtVideoGrid = $("dtVideoGrid");
  const dtEmptyState = $("dtEmptyState");
  const dtFolderHints = $("dtFolderHints");
  const dtBrand = $("dtBrand");

  let dtData = null;
  let activeResFilter = "all";
  let currentVideo = null;
  let currentQuality = "";
  let activeLoadedMetadataHandler = null;
  let pendingSeekTime = null;
  let pendingWasPaused = null;

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    dtThemeBtn.textContent = t === "dark" ? "☀️" : "🌙";
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
  }

  function thumbHtml(video) {
    if (video.thumb_url) {
      return `<img src="${escapeHtml(video.thumb_url)}" alt="${escapeHtml(video.title)}" loading="lazy" />`;
    }
    return `<span class="dt-thumb-play">▶</span>`;
  }

  function renderStorage(storage, vidsDir) {
    dtTotalStoragePill.textContent = `${storage.total_gb_label} used`;
    dtStorageHeadline.textContent = `${storage.total_gb_label} used`;
    const vidWord = storage.total_videos === 1 ? "video" : "videos";
    dtStorageSub.textContent = ` · ${storage.total_videos} ${vidWord} across 360p / 480p / 720p`;
    dtVidsPath.textContent = vidsDir;

    const total = storage.total_bytes || 0;
    const res = storage.resolutions || {};
    const pct = (b) => (total > 0 ? ((b / total) * 100).toFixed(2) + "%" : "0%");

    dtBar360.style.width = pct(res["360p"]?.bytes || 0);
    dtBar480.style.width = pct(res["480p"]?.bytes || 0);
    dtBar720.style.width = pct(res["720p"]?.bytes || 0);

    dtResChips.querySelectorAll(".dt-chip").forEach((btn) => {
      const r = btn.dataset.res;
      if (r === "all") {
        btn.textContent = `All (${storage.total_videos})`;
      } else if (res[r]) {
        btn.textContent = `${r} · ${res[r].gb_label} (${res[r].count})`;
      }
      btn.classList.toggle("active", r === activeResFilter);
    });

    dtFolderHints.innerHTML = ["360p", "480p", "720p"]
      .map((r) => `<span class="dt-folder-pill">${escapeHtml(res[r]?.folder || `${vidsDir}/${r}`)}</span>`)
      .join("");
  }

  function getFilteredVideos() {
    if (!dtData) return [];
    if (activeResFilter === "all") return dtData.videos;
    return dtData.videos.filter((v) => v.available_resolutions.includes(activeResFilter));
  }

  function renderGrid() {
    const videos = getFilteredVideos();
    if (!videos.length) {
      dtVideoGrid.innerHTML = "";
      dtEmptyState.classList.remove("hidden");
      return;
    }
    dtEmptyState.classList.add("hidden");
    dtVideoGrid.innerHTML = videos
      .map((v) => {
        const badges = v.available_resolutions
          .map((r) => `<span class="dt-res-badge">${escapeHtml(r)}</span>`)
          .join("");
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
            <div class="dt-card-meta">${escapeHtml(v.available_resolutions.join(" · "))}</div>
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
    dtWatchFile.textContent = `${res}/${qInfo.filename}`;

    dtQualityBtns.querySelectorAll(".dt-quality-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.res === res);
    });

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

  function renderQualityButtons(video) {
    dtQualityBtns.innerHTML = video.available_resolutions
      .map((r) => `<button type="button" class="dt-quality-btn${r === currentQuality ? " active" : ""}" data-res="${escapeHtml(r)}">${escapeHtml(r)}</button>`)
      .join("");

    dtQualityBtns.querySelectorAll(".dt-quality-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchQuality(btn.dataset.res, true));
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

    renderQualityButtons(video);
    switchQuality(chosen, false);
    renderUpNext();
    history.replaceState({}, "", `/ducktube?v=${encodeURIComponent(video.id)}`);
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
    try {
      const res = await fetch(`/api/ducktube?q=${encodeURIComponent(query)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      dtData = await res.json();
    } catch (err) {
      dtStorageHeadline.textContent = "Could not load videos";
      dtStorageSub.textContent = ` · ${err.message || err}`;
      dtVideoGrid.innerHTML = "";
      dtEmptyState.classList.remove("hidden");
      return;
    }
    renderStorage(dtData.storage, dtData.vids_dir);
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
  dtSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    loadVideos(dtSearchInput.value.trim());
  });

  dtRefreshBtn.addEventListener("click", () => loadVideos(dtSearchInput.value.trim()));

  dtBrand.addEventListener("click", (e) => {
    e.preventDefault();
    dtSearchInput.value = "";
    activeResFilter = "all";
    closeWatch();
    loadVideos("");
  });

  dtResChips.addEventListener("click", (e) => {
    const chip = e.target.closest(".dt-chip");
    if (!chip) return;
    activeResFilter = chip.dataset.res;
    if (dtData) {
      renderStorage(dtData.storage, dtData.vids_dir);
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
      const cfg = await cfgRes.json();
      applyTheme(cfg.config.theme);
    } catch {
      applyTheme("light");
    }

    const params = new URLSearchParams(window.location.search);
    const q = params.get("q") || "";
    const vidId = params.get("v") || "";
    if (q) dtSearchInput.value = q;

    await loadVideos(q);
    if (vidId && dtData) {
      const found = dtData.videos.find((v) => v.id === vidId);
      if (found) openVideo(found);
    }
  }

  init();
})();
