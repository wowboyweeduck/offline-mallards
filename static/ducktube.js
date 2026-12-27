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

  function switchQuality(res, keepTime = true) {
    if (!currentVideo || !currentVideo.qualities[res]) return;
    const prevTime = keepTime ? dtVideoPlayer.currentTime || 0 : 0;
    const wasPaused = dtVideoPlayer.paused;

    currentQuality = res;
    const qInfo = currentVideo.qualities[res];
    dtVideoPlayer.src = qInfo.url;
    dtWatchSize.textContent = `${qInfo.gb_label} (${qInfo.size_label})`;
    dtWatchFile.textContent = `${res}/${qInfo.filename}`;

    dtQualityBtns.querySelectorAll(".dt-quality-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.res === res);
    });

    const onLoaded = () => {
      if (keepTime && prevTime > 0 && prevTime < dtVideoPlayer.duration) {
        dtVideoPlayer.currentTime = prevTime;
      }
      if (!keepTime || !wasPaused) {
        dtVideoPlayer.play().catch(() => {});
      }
      dtVideoPlayer.removeEventListener("loadedmetadata", onLoaded);
    };
    dtVideoPlayer.addEventListener("loadedmetadata", onLoaded);
  }

  function openVideo(video, preferredRes = "") {
    currentVideo = video;
    dtWatchView.classList.remove("hidden");
    dtWatchTitle.textContent = video.title;

    const chosen =
      (preferredRes && video.qualities[preferredRes] && preferredRes) ||
      (activeResFilter !== "all" && video.qualities[activeResFilter] && activeResFilter) ||
      video.default_resolution;

    dtQualityBtns.innerHTML = video.available_resolutions
      .map((r) => `<button type="button" class="dt-quality-btn" data-res="${escapeHtml(r)}">${escapeHtml(r)}</button>`)
      .join("");

    dtQualityBtns.querySelectorAll(".dt-quality-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchQuality(btn.dataset.res, true));
    });

    switchQuality(chosen, false);
    renderUpNext();
    history.replaceState({}, "", `/ducktube?v=${encodeURIComponent(video.id)}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeWatch() {
    currentVideo = null;
    dtVideoPlayer.pause();
    dtVideoPlayer.removeAttribute("src");
    dtVideoPlayer.load();
    dtWatchView.classList.add("hidden");
    history.replaceState({}, "", "/ducktube");
  }

  async function loadVideos(query = "") {
    const res = await fetch(`/api/ducktube?q=${encodeURIComponent(query)}`);
    dtData = await res.json();
    renderStorage(dtData.storage, dtData.vids_dir);
    renderGrid();
    if (currentVideo) {
      const stillExists = dtData.videos.find((v) => v.id === currentVideo.id);
      if (stillExists) {
        currentVideo = stillExists;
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
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: next }),
    });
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
