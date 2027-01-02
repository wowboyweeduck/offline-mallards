(() => {
  const $ = (id) => document.getElementById(id);

  const tnSearchForm = $("tnSearchForm");
  const tnSearchInput = $("tnSearchInput");
  const tnTotalStoragePill = $("tnTotalStoragePill");
  const tnRefreshBtn = $("tnRefreshBtn");
  const tnThemeBtn = $("tnThemeBtn");
  const tnStorageHeadline = $("tnStorageHeadline");
  const tnStorageSub = $("tnStorageSub");
  const tnAudioPath = $("tnAudioPath");
  const tnFormatChips = $("tnFormatChips");
  const tnAlbumWrap = $("tnAlbumWrap");
  const tnAlbumSelect = $("tnAlbumSelect");
  const tnBarWav = $("tnBarWav");
  const tnBarMp3 = $("tnBarMp3");
  const tnBarFlac = $("tnBarFlac");
  const tnBarOgg = $("tnBarOgg");
  const tnBarM4a = $("tnBarM4a");
  const tnBarOther = $("tnBarOther");

  const tnArtwork = $("tnArtwork");
  const tnNowStatus = $("tnNowStatus");
  const tnNowFormat = $("tnNowFormat");
  const tnNowTitle = $("tnNowTitle");
  const tnNowSub = $("tnNowSub");
  const tnVisualizer = $("tnVisualizer");
  const tnCurrentTime = $("tnCurrentTime");
  const tnDurationTime = $("tnDurationTime");
  const tnSeekBar = $("tnSeekBar");
  const tnShuffleBtn = $("tnShuffleBtn");
  const tnPrevBtn = $("tnPrevBtn");
  const tnPlayBtn = $("tnPlayBtn");
  const tnNextBtn = $("tnNextBtn");
  const tnRepeatBtn = $("tnRepeatBtn");
  const tnSpeedSelect = $("tnSpeedSelect");
  const tnMuteBtn = $("tnMuteBtn");
  const tnVolumeBar = $("tnVolumeBar");
  const tnAudio = $("tnAudio");

  const tnTabLibrary = $("tnTabLibrary");
  const tnTabAlbums = $("tnTabAlbums");
  const tnPlayAllBtn = $("tnPlayAllBtn");
  const tnShuffleAllBtn = $("tnShuffleAllBtn");
  const tnTrackList = $("tnTrackList");
  const tnAlbumGrid = $("tnAlbumGrid");
  const tnEmptyState = $("tnEmptyState");
  const tnFilteredEmptyState = $("tnFilteredEmptyState");
  const tnFilteredEmptyTitle = $("tnFilteredEmptyTitle");
  const tnFilteredEmptyText = $("tnFilteredEmptyText");
  const tnClearFiltersBtn = $("tnClearFiltersBtn");
  const tnFolderHint = $("tnFolderHint");

  const ALBUM_GRADIENTS = [
    ["#7c3aed", "#ec4899"],
    ["#2563eb", "#06b6d4"],
    ["#059669", "#10b981"],
    ["#ea580c", "#f59e0b"],
    ["#db2777", "#8b5cf6"],
    ["#0f766e", "#3b82f6"],
    ["#4f46e5", "#a855f7"],
    ["#be123c", "#f97316"],
  ];

  let allTracks = [];
  let visibleTracks = [];
  let albums = [];
  let totalLibraryTracks = 0;
  let activeCategory = "all";
  let activeAlbum = "all";
  let activeView = "tracks"; // tracks | albums
  let currentTrackId = null;
  let shuffleOn = false;
  let repeatMode = "off"; // off | all | one
  let isSeeking = false;
  let libraryReqId = 0;
  let lastLoadedQuery = "";
  let pendingDeepLink = new URLSearchParams(window.location.search).get("t") || "";

  let audioCtx = null;
  let analyser = null;
  let mediaSource = null;
  let freqData = null;
  let visualizerFailed = false;
  let rafId = null;
  let themeAccent = "#7c3aed";
  let themeAccent2 = "#ec4899";

  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = (h * 31 + str.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
  }

  function gradientFor(seed) {
    const pair = ALBUM_GRADIENTS[hashString(seed || "duck") % ALBUM_GRADIENTS.length];
    return `linear-gradient(135deg, ${pair[0]}, ${pair[1]})`;
  }

  function formatTime(secs) {
    if (!Number.isFinite(secs) || secs < 0) return "0:00";
    const total = Math.floor(secs);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function escapeHtml(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function refreshThemeColors() {
    const style = getComputedStyle(document.documentElement);
    themeAccent = style.getPropertyValue("--accent").trim() || "#7c3aed";
    themeAccent2 = style.getPropertyValue("--accent-2").trim() || "#ec4899";
  }

  function applyTheme(theme) {
    const resolved = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", resolved);
    tnThemeBtn.textContent = resolved === "dark" ? "☀️" : "🌙";
    refreshThemeColors();
  }

  async function initTheme() {
    try {
      const res = await fetch("/api/config");
      if (res.ok) {
        const data = await res.json();
        applyTheme(data?.config?.theme || "light");
        return;
      }
    } catch {}
    applyTheme("light");
  }

  function initVolume() {
    let saved = 0.85;
    try {
      const v = parseFloat(localStorage.getItem("da_volume"));
      if (Number.isFinite(v) && v >= 0 && v <= 1) saved = v;
    } catch {}
    tnAudio.volume = saved;
    tnVolumeBar.value = String(saved);
    updateMuteIcon();
  }

  function updateMuteIcon() {
    const muted = tnAudio.muted || tnAudio.volume === 0;
    if (muted) {
      tnMuteBtn.textContent = "🔇";
      tnMuteBtn.setAttribute("aria-label", "Unmute");
      tnMuteBtn.title = "Unmute (M)";
    } else if (tnAudio.volume < 0.5) {
      tnMuteBtn.textContent = "🔉";
      tnMuteBtn.setAttribute("aria-label", "Mute");
      tnMuteBtn.title = "Mute (M)";
    } else {
      tnMuteBtn.textContent = "🔊";
      tnMuteBtn.setAttribute("aria-label", "Mute");
      tnMuteBtn.title = "Mute (M)";
    }
  }

  function resetPlayerUI(statusText = "Ready to play") {
    tnAudio.pause();
    tnAudio.removeAttribute("src");
    tnAudio.load();
    currentTrackId = null;
    tnNowStatus.textContent = statusText;
    tnNowFormat.classList.add("hidden");
    tnNowTitle.textContent = "Select a track to listen";
    tnNowSub.textContent = "Pick any audio file below or press Space to play.";
    tnArtwork.style.background = "";
    tnArtwork.innerHTML = `<span class="tn-artwork-icon">🎧</span>`;
    tnArtwork.classList.remove("playing");
    tnPlayBtn.textContent = "▶";
    tnPlayBtn.setAttribute("aria-label", "Play");
    tnCurrentTime.textContent = "0:00";
    tnDurationTime.textContent = "0:00";
    tnSeekBar.value = "0";
    document.title = "DuckAudios — Offline Mallards";
    stopVisualizerLoop();
    syncAudioEngageButtons();
  }

  function ensureVisualizer() {
    if (visualizerFailed) return;
    if (audioCtx) {
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      return;
    }
    let ctx = null;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        visualizerFailed = true;
        return;
      }
      ctx = new AudioCtx();
      const nextAnalyser = ctx.createAnalyser();
      nextAnalyser.fftSize = 64;
      nextAnalyser.smoothingTimeConstant = 0.8;
      const src = ctx.createMediaElementSource(tnAudio);
      src.connect(nextAnalyser);
      nextAnalyser.connect(ctx.destination);
      audioCtx = ctx;
      analyser = nextAnalyser;
      mediaSource = src;
      freqData = new Uint8Array(nextAnalyser.frequencyBinCount);
    } catch {
      const toClose = audioCtx || ctx;
      if (toClose) {
        toClose.close().catch(() => {});
      }
      audioCtx = null;
      analyser = null;
      freqData = null;
      visualizerFailed = true;
    }
  }

  function drawVisualizerIdle() {
    const ctx = tnVisualizer.getContext("2d");
    if (!ctx) return;
    const w = tnVisualizer.width;
    const h = tnVisualizer.height;
    ctx.clearRect(0, 0, w, h);
    const bars = 24;
    const gap = 4;
    const barW = (w - gap * (bars + 1)) / bars;
    ctx.fillStyle = themeAccent;
    ctx.globalAlpha = 0.25;
    for (let i = 0; i < bars; i++) {
      const bh = 6 + (Math.sin(i * 0.6) + 1) * 5;
      const x = gap + i * (barW + gap);
      const y = (h - bh) / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, bh, 3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function stopVisualizerLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    drawVisualizerIdle();
  }

  function startVisualizerLoop() {
    if (rafId) return;
    const ctx = tnVisualizer.getContext("2d");
    if (!ctx) return;
    const draw = () => {
      if (tnAudio.paused || tnAudio.ended) {
        stopVisualizerLoop();
        return;
      }
      rafId = requestAnimationFrame(draw);
      const w = tnVisualizer.width;
      const h = tnVisualizer.height;
      ctx.clearRect(0, 0, w, h);

      const bars = 24;
      const gap = 4;
      const barW = (w - gap * (bars + 1)) / bars;
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, themeAccent);
      grad.addColorStop(1, themeAccent2);
      ctx.fillStyle = grad;

      if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
        for (let i = 0; i < bars; i++) {
          const val = freqData[i % freqData.length] / 255;
          const bh = Math.max(5, val * (h - 10));
          const x = gap + i * (barW + gap);
          const y = h - bh - 5;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, bh, 3);
          ctx.fill();
        }
      } else {
        const t = performance.now() / 180;
        for (let i = 0; i < bars; i++) {
          const val = (Math.sin(t + i * 0.55) + 1) * 0.38 + 0.15;
          const bh = Math.max(5, val * (h - 12));
          const x = gap + i * (barW + gap);
          const y = h - bh - 5;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, bh, 3);
          ctx.fill();
        }
      }
    };
    draw();
  }

  function updateStorageUI(data) {
    const storage = data.storage || {};
    const cats = storage.categories || {};
    const totalLabel = storage.total_size_label || "0 B";
    totalLibraryTracks = storage.total_tracks || 0;
    const totalBytes = Math.max(1, storage.total_bytes || 0);

    tnTotalStoragePill.textContent = `${totalLabel} used`;
    tnStorageHeadline.textContent = `${totalLabel} used`;
    tnStorageSub.textContent = ` · ${totalLibraryTracks} ${totalLibraryTracks === 1 ? "track" : "tracks"} in your offline library`;
    tnAudioPath.textContent = data.audio_dir || "";
    tnFolderHint.textContent = data.audio_dir || "./audio";

    const chipLabels = {
      all: `All (${totalLibraryTracks})`,
      wav: `WAV (${cats.wav?.count || 0})`,
      mp3: `MP3 (${cats.mp3?.count || 0})`,
      flac: `FLAC (${cats.flac?.count || 0})`,
      ogg: `OGG (${cats.ogg?.count || 0})`,
      m4a: `M4A (${cats.m4a?.count || 0})`,
      other: `Other (${cats.other?.count || 0})`,
    };
    tnFormatChips.querySelectorAll(".tn-chip").forEach((btn) => {
      const cat = btn.dataset.cat;
      if (chipLabels[cat]) btn.textContent = chipLabels[cat];
      btn.classList.toggle("active", cat === activeCategory);
    });

    const pct = (key) => `${(((cats[key]?.bytes || 0) / totalBytes) * 100).toFixed(2)}%`;
    tnBarWav.style.width = pct("wav");
    tnBarMp3.style.width = pct("mp3");
    tnBarFlac.style.width = pct("flac");
    tnBarOgg.style.width = pct("ogg");
    tnBarM4a.style.width = pct("m4a");
    tnBarOther.style.width = pct("other");

    albums = Array.isArray(data.albums) ? data.albums : [];
    if (albums.length > 1) {
      tnAlbumWrap.classList.remove("hidden");
      const prev = activeAlbum;
      tnAlbumSelect.innerHTML = `<option value="all">All albums</option>` +
        albums.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join("");
      tnAlbumSelect.value = albums.includes(prev) ? prev : "all";
      activeAlbum = tnAlbumSelect.value;
    } else {
      tnAlbumWrap.classList.add("hidden");
      activeAlbum = "all";
    }
  }

  function showEmptyState(show, title = "", text = "") {
    if (!show) {
      tnEmptyState.classList.add("hidden");
      tnFilteredEmptyState.classList.add("hidden");
      return;
    }
    if (totalLibraryTracks === 0) {
      tnEmptyState.classList.remove("hidden");
      tnFilteredEmptyState.classList.add("hidden");
    } else {
      tnEmptyState.classList.add("hidden");
      tnFilteredEmptyTitle.textContent = title || "No matching tracks";
      tnFilteredEmptyText.textContent = text || "Try adjusting your search or format/album filters.";
      tnFilteredEmptyState.classList.remove("hidden");
    }
  }

  let tnLibFilter = "all";
  function syncAudioEngageButtons() {
    const likeBtn = $("tnLikeBtn");
    const saveBtn = $("tnSaveBtn");
    if (!window.MallardsAppAccount) return;
    const liked = currentTrackId ? window.MallardsAppAccount.isLiked(currentTrackId) : false;
    const saved = currentTrackId ? window.MallardsAppAccount.isSaved(currentTrackId) : false;
    if (likeBtn) {
      likeBtn.classList.toggle("active", liked);
      likeBtn.innerHTML = `👍 <span>${liked ? "Liked" : "Like"}</span>`;
    }
    if (saveBtn) {
      saveBtn.classList.toggle("active", saved);
      saveBtn.innerHTML = `🔖 <span>${saved ? "Saved" : "Save"}</span>`;
    }
  }

  function applyFilters() {
    visibleTracks = allTracks.filter((t) => {
      if (activeCategory !== "all" && t.category !== activeCategory) return false;
      if (activeAlbum !== "all" && t.album !== activeAlbum) return false;
      if (window.MallardsAppAccount) {
        if (tnLibFilter === "liked" && !window.MallardsAppAccount.isLiked(t.id)) return false;
        if (tnLibFilter === "saved" && !window.MallardsAppAccount.isSaved(t.id)) return false;
      }
      return true;
    });
    const hasQueue = visibleTracks.length > 0;
    tnPlayAllBtn.disabled = !hasQueue;
    tnShuffleAllBtn.disabled = !hasQueue;
    renderTrackList();
    renderAlbumGrid();
  }

  function syncActiveTrackRow() {
    tnTrackList.querySelectorAll(".tn-track-row").forEach((row, idx) => {
      const id = row.dataset.id;
      const isActive = id === currentTrackId;
      row.classList.toggle("active", isActive);
      const numEl = row.querySelector(".tn-track-num");
      if (!numEl || numEl.querySelector("img")) return;
      numEl.textContent = isActive && !tnAudio.paused ? "♫" : String(idx + 1);
    });
  }

  function renderTrackList() {
    if (activeView !== "tracks") {
      tnTrackList.classList.add("hidden");
      return;
    }
    if (!visibleTracks.length) {
      tnTrackList.innerHTML = "";
      tnTrackList.classList.add("hidden");
      showEmptyState(true);
      return;
    }
    showEmptyState(false);
    tnTrackList.classList.remove("hidden");

    tnTrackList.innerHTML = visibleTracks
      .map((t, idx) => {
        const isActive = t.id === currentTrackId;
        const iconHtml = t.cover_url
          ? `<img src="${escapeHtml(t.cover_url)}" alt="" loading="lazy" />`
          : isActive && !tnAudio.paused
            ? "♫"
            : String(idx + 1);
        return `
          <div class="tn-track-row${isActive ? " active" : ""}" data-id="${escapeHtml(t.id)}" role="button" tabindex="0">
            <div class="tn-track-num">${iconHtml}</div>
            <div class="tn-track-info">
              <div class="tn-track-title">${escapeHtml(t.title)}</div>
              <div class="tn-track-file">${escapeHtml(t.filename)}</div>
            </div>
            <div class="tn-track-album">${escapeHtml(t.album)}</div>
            <div class="tn-track-fmt">${escapeHtml(t.format_label)}</div>
            <div class="tn-track-size">${escapeHtml(t.size_label)}</div>
          </div>`;
      })
      .join("");

    tnTrackList.querySelectorAll(".tn-track-row").forEach((row) => {
      const trigger = () => playTrackById(row.dataset.id, true);
      row.addEventListener("click", trigger);
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          trigger();
        }
      });
    });
  }

  function renderAlbumGrid() {
    if (activeView !== "albums") {
      tnAlbumGrid.classList.add("hidden");
      return;
    }
    let sourceTracks = activeCategory === "all"
      ? allTracks
      : allTracks.filter((t) => t.category === activeCategory);
    if (tnLibFilter === "liked" && window.MallardsAppAccount) {
      sourceTracks = sourceTracks.filter((t) => window.MallardsAppAccount.isLiked(t.id));
    } else if (tnLibFilter === "saved" && window.MallardsAppAccount) {
      sourceTracks = sourceTracks.filter((t) => window.MallardsAppAccount.isSaved(t.id));
    }
    if (!sourceTracks.length) {
      tnAlbumGrid.innerHTML = "";
      tnAlbumGrid.classList.add("hidden");
      showEmptyState(true, "No matching albums", "Try clearing your search or format filter.");
      return;
    }
    showEmptyState(false);
    tnAlbumGrid.classList.remove("hidden");

    const map = new Map();
    sourceTracks.forEach((t) => {
      if (!map.has(t.album)) map.set(t.album, []);
      map.get(t.album).push(t);
    });

    tnAlbumGrid.innerHTML = Array.from(map.entries())
      .map(([albumName, tracks]) => {
        const cover = tracks.find((t) => t.cover_url)?.cover_url || "";
        const coverHtml = cover
          ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy" />`
          : `<span>💿</span>`;
        return `
          <div class="tn-album-card" data-album="${escapeHtml(albumName)}" role="button" tabindex="0">
            <div class="tn-album-cover" style="background:${gradientFor(albumName)}">${coverHtml}</div>
            <div class="tn-album-title">${escapeHtml(albumName)}</div>
            <div class="tn-muted">${tracks.length} ${tracks.length === 1 ? "track" : "tracks"}</div>
          </div>`;
      })
      .join("");

    tnAlbumGrid.querySelectorAll(".tn-album-card").forEach((card) => {
      const openAlbum = () => {
        activeAlbum = card.dataset.album || "all";
        if (tnAlbumSelect) tnAlbumSelect.value = activeAlbum;
        activeView = "tracks";
        tnTabLibrary.classList.add("active");
        tnTabAlbums.classList.remove("active");
        applyFilters();
        if (visibleTracks.length) playTrackById(visibleTracks[0].id, true);
      };
      card.addEventListener("click", openAlbum);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          openAlbum();
        }
      });
    });
  }

  function setView(view) {
    activeView = view;
    tnTabLibrary.classList.toggle("active", view === "tracks");
    tnTabAlbums.classList.toggle("active", view === "albums");
    renderTrackList();
    renderAlbumGrid();
  }

  function updateNowPlayingMeta(track) {
    if (!track) return;
    tnNowTitle.textContent = track.title;
    tnNowSub.textContent = `${track.album} · ${track.size_label} · ${track.rel_path}`;
    tnNowFormat.textContent = track.format_label;
    tnNowFormat.classList.remove("hidden");
    tnArtwork.style.background = gradientFor(track.album + ":" + track.title);
    tnArtwork.innerHTML = track.cover_url
      ? `<img src="${escapeHtml(track.cover_url)}" alt="${escapeHtml(track.title)}" />`
      : `<span class="tn-artwork-icon">🎵</span>`;
    document.title = `${track.title} — DuckAudios`;
  }

  function safePlay() {
    ensureVisualizer();
    const p = tnAudio.play();
    if (p && typeof p.catch === "function") {
      p.catch((err) => {
        if (err && err.name === "AbortError") return;
        tnNowStatus.textContent = err && err.name === "NotAllowedError"
          ? "Click ▶ to start playback"
          : "Cannot play this audio format in your browser";
        tnPlayBtn.textContent = "▶";
        tnPlayBtn.setAttribute("aria-label", "Play");
        tnArtwork.classList.remove("playing");
        stopVisualizerLoop();
      });
    }
  }

  function playTrackById(id, autoplay = true) {
    const track = allTracks.find((t) => t.id === id);
    if (!track) return;
    const isSame = currentTrackId === track.id;
    currentTrackId = track.id;
    updateNowPlayingMeta(track);
    if (!isSame || !tnAudio.getAttribute("src")) {
      tnCurrentTime.textContent = "0:00";
      tnDurationTime.textContent = "0:00";
      tnSeekBar.value = "0";
      tnAudio.src = track.url;
      tnAudio.load();
    }
    tnAudio.playbackRate = parseFloat(tnSpeedSelect.value) || 1;
    if (autoplay) {
      safePlay();
    }
    syncActiveTrackRow();
    syncAudioEngageButtons();
  }

  function getQueue() {
    return visibleTracks;
  }

  function playNext(fromEnded = false) {
    if (fromEnded && repeatMode === "one" && currentTrackId) {
      tnAudio.currentTime = 0;
      safePlay();
      return;
    }
    const queue = getQueue();
    if (!queue.length) return;
    if (shuffleOn && queue.length > 1) {
      const candidates = queue.filter((t) => t.id !== currentTrackId);
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      playTrackById(pick.id, true);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrackId);
    if (idx === -1) {
      playTrackById(queue[0].id, true);
      return;
    }
    if (idx + 1 < queue.length) {
      playTrackById(queue[idx + 1].id, true);
    } else if (repeatMode === "all" || !fromEnded) {
      playTrackById(queue[0].id, true);
    } else {
      tnNowStatus.textContent = "Playback ended";
      tnPlayBtn.textContent = "▶";
      tnPlayBtn.setAttribute("aria-label", "Play");
      tnArtwork.classList.remove("playing");
      stopVisualizerLoop();
      syncActiveTrackRow();
    }
  }

  function playPrev() {
    const queue = getQueue();
    if (!queue.length) return;
    if (tnAudio.currentTime > 3) {
      tnAudio.currentTime = 0;
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrackId);
    const prevIdx = idx <= 0 ? queue.length - 1 : idx - 1;
    playTrackById(queue[prevIdx].id, true);
  }

  function togglePlayPause() {
    if (!currentTrackId) {
      const queue = getQueue();
      if (queue.length) playTrackById(queue[0].id, true);
      return;
    }
    if (tnAudio.paused) {
      safePlay();
    } else {
      tnAudio.pause();
    }
  }

  async function loadLibrary(query = "") {
    const reqId = ++libraryReqId;
    lastLoadedQuery = query;
    try {
      const url = query
        ? `/api/duckaudios?q=${encodeURIComponent(query)}`
        : "/api/duckaudios";
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (reqId !== libraryReqId) return;

      allTracks = Array.isArray(data.tracks) ? data.tracks : [];
      updateStorageUI(data);
      applyFilters();

      if (pendingDeepLink && !query) {
        const target = allTracks.find((t) => t.id === pendingDeepLink);
        pendingDeepLink = "";
        if (target) {
          playTrackById(target.id, true);
          return;
        }
      }

      if (currentTrackId && !allTracks.some((t) => t.id === currentTrackId) && !query) {
        resetPlayerUI("Track removed");
      }

      if (!currentTrackId && allTracks.length) {
        currentTrackId = allTracks[0].id;
        updateNowPlayingMeta(allTracks[0]);
        tnAudio.src = allTracks[0].url;
        tnNowStatus.textContent = "Ready to play";
        syncActiveTrackRow();
        syncAudioEngageButtons();
      }
    } catch (err) {
      if (reqId !== libraryReqId) return;
      console.error(err);
      allTracks = [];
      visibleTracks = [];
      totalLibraryTracks = -1;
      tnStorageHeadline.textContent = "Could not load audio library";
      tnStorageSub.textContent = ` · ${err.message || err}`;
      tnTrackList.innerHTML = "";
      tnAlbumGrid.innerHTML = "";
      tnTrackList.classList.add("hidden");
      tnAlbumGrid.classList.add("hidden");
      tnEmptyState.classList.add("hidden");
      tnFilteredEmptyTitle.textContent = "Error loading library";
      tnFilteredEmptyText.textContent = String(err.message || err);
      tnFilteredEmptyState.classList.remove("hidden");
      tnPlayAllBtn.disabled = true;
      tnShuffleAllBtn.disabled = true;
    }
  }

  // Event listeners
  tnSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    loadLibrary(tnSearchInput.value.trim());
  });

  tnSearchInput.addEventListener("search", () => {
    const q = tnSearchInput.value.trim();
    if (q !== lastLoadedQuery) {
      loadLibrary(q);
    }
  });

  tnRefreshBtn.addEventListener("click", () => {
    loadLibrary(tnSearchInput.value.trim());
  });

  tnClearFiltersBtn.addEventListener("click", () => {
    tnSearchInput.value = "";
    activeCategory = "all";
    activeAlbum = "all";
    tnLibFilter = "all";
    document.querySelectorAll("[data-tn-lib]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tn-lib") === "all"));
    if (tnAlbumSelect) tnAlbumSelect.value = "all";
    loadLibrary("");
  });

  tnThemeBtn.addEventListener("click", async () => {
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

  tnFormatChips.addEventListener("click", (e) => {
    const btn = e.target.closest(".tn-chip");
    if (!btn) return;
    activeCategory = btn.dataset.cat || "all";
    tnFormatChips.querySelectorAll(".tn-chip").forEach((c) => c.classList.toggle("active", c === btn));
    applyFilters();
  });

  tnAlbumSelect.addEventListener("change", () => {
    activeAlbum = tnAlbumSelect.value || "all";
    applyFilters();
  });

  tnTabLibrary.addEventListener("click", () => {
    tnLibFilter = "all";
    document.querySelectorAll("[data-tn-lib]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tn-lib") === "all"));
    applyFilters();
    setView("tracks");
  });
  tnTabAlbums.addEventListener("click", () => setView("albums"));

  tnPlayAllBtn.addEventListener("click", () => {
    const queue = getQueue();
    if (queue.length) playTrackById(queue[0].id, true);
  });

  tnShuffleAllBtn.addEventListener("click", () => {
    const queue = getQueue();
    if (!queue.length) return;
    shuffleOn = true;
    tnShuffleBtn.classList.add("active");
    tnShuffleBtn.setAttribute("aria-pressed", "true");
    const pick = queue[Math.floor(Math.random() * queue.length)];
    playTrackById(pick.id, true);
  });

  tnPlayBtn.addEventListener("click", togglePlayPause);
  tnNextBtn.addEventListener("click", () => playNext(false));
  tnPrevBtn.addEventListener("click", playPrev);

  tnShuffleBtn.addEventListener("click", () => {
    shuffleOn = !shuffleOn;
    tnShuffleBtn.classList.toggle("active", shuffleOn);
    tnShuffleBtn.setAttribute("aria-pressed", String(shuffleOn));
  });

  tnRepeatBtn.addEventListener("click", () => {
    repeatMode = repeatMode === "off" ? "all" : repeatMode === "all" ? "one" : "off";
    tnRepeatBtn.classList.toggle("active", repeatMode !== "off");
    tnRepeatBtn.classList.toggle("repeat-one", repeatMode === "one");
    tnRepeatBtn.setAttribute("aria-label", `Repeat ${repeatMode}`);
    tnRepeatBtn.title = `Repeat: ${repeatMode} (R)`;
  });

  tnSpeedSelect.addEventListener("change", () => {
    tnAudio.playbackRate = parseFloat(tnSpeedSelect.value) || 1;
  });

  tnMuteBtn.addEventListener("click", () => {
    if (tnAudio.muted || tnAudio.volume === 0) {
      tnAudio.muted = false;
      if (tnAudio.volume === 0) {
        tnAudio.volume = 0.5;
        tnVolumeBar.value = "0.5";
        try {
          localStorage.setItem("da_volume", "0.5");
        } catch {}
      }
    } else {
      tnAudio.muted = true;
    }
    updateMuteIcon();
  });

  tnVolumeBar.addEventListener("input", () => {
    const v = parseFloat(tnVolumeBar.value);
    tnAudio.volume = Number.isFinite(v) ? v : 0.85;
    tnAudio.muted = v === 0;
    updateMuteIcon();
    try {
      localStorage.setItem("da_volume", String(tnAudio.volume));
    } catch {}
  });

  tnSeekBar.addEventListener("input", () => {
    isSeeking = true;
    if (Number.isFinite(tnAudio.duration) && tnAudio.duration > 0) {
      tnCurrentTime.textContent = formatTime((parseFloat(tnSeekBar.value) / 1000) * tnAudio.duration);
    }
  });

  const finishSeek = () => {
    isSeeking = false;
  };
  tnSeekBar.addEventListener("change", () => {
    if (Number.isFinite(tnAudio.duration) && tnAudio.duration > 0) {
      tnAudio.currentTime = (parseFloat(tnSeekBar.value) / 1000) * tnAudio.duration;
    }
    isSeeking = false;
  });
  tnSeekBar.addEventListener("pointerup", finishSeek);
  tnSeekBar.addEventListener("pointercancel", finishSeek);
  tnSeekBar.addEventListener("blur", finishSeek);

  tnAudio.addEventListener("play", () => {
    tnPlayBtn.textContent = "⏸";
    tnPlayBtn.setAttribute("aria-label", "Pause");
    tnNowStatus.textContent = "Now Playing";
    tnArtwork.classList.add("playing");
    syncActiveTrackRow();
    startVisualizerLoop();
  });

  tnAudio.addEventListener("pause", () => {
    tnPlayBtn.textContent = "▶";
    tnPlayBtn.setAttribute("aria-label", "Play");
    if (currentTrackId && tnNowStatus.textContent === "Now Playing") {
      tnNowStatus.textContent = "Paused";
    }
    tnArtwork.classList.remove("playing");
    syncActiveTrackRow();
    syncAudioEngageButtons();
  });

  tnAudio.addEventListener("error", () => {
    if (!currentTrackId) return;
    tnNowStatus.textContent = "Cannot play this audio file (missing or unsupported codec)";
    tnPlayBtn.textContent = "▶";
    tnPlayBtn.setAttribute("aria-label", "Play");
    tnArtwork.classList.remove("playing");
    stopVisualizerLoop();
    syncActiveTrackRow();
    syncAudioEngageButtons();
  });

  tnAudio.addEventListener("ended", () => playNext(true));

  tnAudio.addEventListener("loadedmetadata", () => {
    tnDurationTime.textContent = formatTime(tnAudio.duration);
  });

  tnAudio.addEventListener("timeupdate", () => {
    if (!isSeeking && Number.isFinite(tnAudio.duration) && tnAudio.duration > 0) {
      tnCurrentTime.textContent = formatTime(tnAudio.currentTime);
      tnSeekBar.value = String(Math.round((tnAudio.currentTime / tnAudio.duration) * 1000));
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    const tag = (target && target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.code === "Space") {
      if (target && typeof target.closest === "function" && target.closest("button, a, [role='button']")) {
        return;
      }
      e.preventDefault();
      togglePlayPause();
    } else if (e.key === "ArrowRight") {
      if (Number.isFinite(tnAudio.duration)) {
        tnAudio.currentTime = Math.min(tnAudio.duration, tnAudio.currentTime + 5);
      }
    } else if (e.key === "ArrowLeft") {
      tnAudio.currentTime = Math.max(0, tnAudio.currentTime - 5);
    } else if (e.key.toLowerCase() === "n") {
      playNext(false);
    } else if (e.key.toLowerCase() === "p") {
      playPrev();
    } else if (e.key.toLowerCase() === "m") {
      tnMuteBtn.click();
    } else if (e.key.toLowerCase() === "s") {
      tnShuffleBtn.click();
    } else if (e.key.toLowerCase() === "r") {
      tnRepeatBtn.click();
    }
  });

  initTheme();
  initVolume();
  drawVisualizerIdle();
  document.querySelectorAll("[data-tn-lib]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-tn-lib") || "all";
      tnLibFilter = tnLibFilter === mode ? "all" : mode;
      document.querySelectorAll("[data-tn-lib]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tn-lib") === tnLibFilter));
      applyFilters();
      if (activeView !== "tracks") {
        setView("tracks");
      } else {
        renderTrackList();
      }
    });
  });
  $("tnLikeBtn")?.addEventListener("click", async () => {
    if (!currentTrackId || !window.MallardsAppAccount) return;
    await window.MallardsAppAccount.toggle("like", currentTrackId);
    syncAudioEngageButtons();
    applyFilters();
    renderTrackList();
  });
  $("tnSaveBtn")?.addEventListener("click", async () => {
    if (!currentTrackId || !window.MallardsAppAccount) return;
    await window.MallardsAppAccount.toggle("save", currentTrackId);
    syncAudioEngageButtons();
    applyFilters();
    renderTrackList();
  });
  if (window.self !== window.top && window.parent) {
    try {
      window.parent.postMessage({ type: "mallards-tab-update", title: "DuckAudios", icon: "🎵" }, window.location.origin);
    } catch (_) {}
  }

  (async function initAudioApp() {
    let libraryLoaded = false;
    if (window.MallardsAppAccount) {
      await window.MallardsAppAccount.init({
        appName: "duckaudios",
        appLabel: "DuckAudios",
        onChange: () => {
          syncAudioEngageButtons();
          if (libraryLoaded) {
            applyFilters();
            renderTrackList();
          }
        },
      });
    }
    await loadLibrary();
    libraryLoaded = true;
  })();
})();
