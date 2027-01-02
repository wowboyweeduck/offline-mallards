(() => {
  const $ = (id) => document.getElementById(id);

  const lrSearchForm = $("lrSearchForm");
  const lrSearchInput = $("lrSearchInput");
  const lrTotalStoragePill = $("lrTotalStoragePill");
  const lrRefreshBtn = $("lrRefreshBtn");
  const lrThemeBtn = $("lrThemeBtn");
  const lrStorageHeadline = $("lrStorageHeadline");
  const lrStorageSub = $("lrStorageSub");
  const lrReadsPath = $("lrReadsPath");
  const lrTypeChips = $("lrTypeChips");
  const lrShelfWrap = $("lrShelfWrap");
  const lrShelfSelect = $("lrShelfSelect");
  const lrBarPdf = $("lrBarPdf");
  const lrBarMarkdown = $("lrBarMarkdown");
  const lrBarText = $("lrBarText");
  const lrBarHtml = $("lrBarHtml");
  const lrBarImage = $("lrBarImage");
  const lrReaderView = $("lrReaderView");
  const lrReaderBadge = $("lrReaderBadge");
  const lrReaderTitle = $("lrReaderTitle");
  const lrTextControls = $("lrTextControls");
  const lrFontDecBtn = $("lrFontDecBtn");
  const lrFontIncBtn = $("lrFontIncBtn");
  const lrPaperBtn = $("lrPaperBtn");
  const lrWrapBtn = $("lrWrapBtn");
  const lrImgControls = $("lrImgControls");
  const lrZoomBtn = $("lrZoomBtn");
  const lrFocusBtn = $("lrFocusBtn");
  const lrOpenTabBtn = $("lrOpenTabBtn");
  const lrCloseReaderBtn = $("lrCloseReaderBtn");
  const lrReaderBody = $("lrReaderBody");
  const lrReaderFile = $("lrReaderFile");
  const lrReaderSize = $("lrReaderSize");
  const lrAsideList = $("lrAsideList");
  const lrGrid = $("lrGrid");
  const lrEmptyState = $("lrEmptyState");
  const lrFolderHint = $("lrFolderHint");
  const lrBrand = $("lrBrand");

  const CAT_LABELS = {
    pdf: "PDF",
    markdown: "Markdown",
    text: "Text",
    html: "HTML",
    image: "Images",
  };
  const CAT_ICONS = {
    pdf: "📕",
    markdown: "📘",
    text: "📄",
    html: "🌐",
    image: "🖼️",
  };
  const PAPERS = ["default", "sepia", "dark"];
  const LAST_READ_KEY = "littleReads.lastReadId";

  let lrData = null;
  let activeCatFilter = "all";
  let activeShelfFilter = "all";
  let currentItem = null;
  let readsReqId = 0;
  let fontSizePx = 17;
  let paperMode = "default";
  let wrapLines = true;
  let imgActualSize = false;
  let focusMode = false;

  function applyTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    lrThemeBtn.textContent = t === "dark" ? "☀️" : "🌙";
  }

  function escapeHtml(str) {
    return (str == null ? "" : String(str))
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getLastReadId() {
    try {
      return localStorage.getItem(LAST_READ_KEY) || "";
    } catch {
      return "";
    }
  }

  function setLastReadId(id) {
    try {
      localStorage.setItem(LAST_READ_KEY, id);
    } catch {
      // ignore storage errors
    }
  }

  function coverHtml(item, showRecent = true) {
    const icon = CAT_ICONS[item.category] || "📄";
    const imgTag = item.cover_url
      ? `<img src="${escapeHtml(item.cover_url)}" alt="${escapeHtml(item.title)}" loading="lazy" />`
      : `<span class="lr-cover-icon">${icon}</span><span class="lr-cover-label">${escapeHtml(item.type_label)}</span>`;
    const isLast = showRecent && getLastReadId() === item.id;
    return `
      <div class="lr-cover cat-${escapeHtml(item.category)}">
        ${imgTag}
        <span class="lr-cover-badge">${escapeHtml(item.type_label)}</span>
        ${isLast ? `<span class="lr-recent-badge">Last read</span>` : ""}
      </div>`;
  }

  function renderMarkdown(raw) {
    const codeBlocks = [];
    const inlineCodes = [];
    let text = String(raw || "").replace(/\r\n/g, "\n");
    text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_m, code) => {
      const token = `\n@@LR_CODE_${codeBlocks.length}@@\n`;
      codeBlocks.push(`<pre><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
      return token;
    });
    text = text.replace(/`([^`\n]+)`/g, (_m, code) => {
      const token = `@@LR_ICODE_${inlineCodes.length}@@`;
      inlineCodes.push(`<code>${escapeHtml(code)}</code>`);
      return token;
    });

    const inline = (line) => {
      let s = escapeHtml(line);
      s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/(?!\/)[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      return s;
    };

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
      if (/^@@LR_CODE_\d+@@$/.test(trimmed)) {
        closeLists();
        out.push(trimmed);
        continue;
      }
      if (/^([-*_]){3,}$/.test(trimmed)) {
        closeLists();
        out.push("<hr />");
        continue;
      }
      const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (hMatch) {
        closeLists();
        const lvl = hMatch[1].length;
        out.push(`<h${lvl}>${inline(hMatch[2])}</h${lvl}>`);
        continue;
      }
      const bqMatch = trimmed.match(/^>\s+(.*)$/);
      if (bqMatch) {
        closeLists();
        out.push(`<blockquote>${inline(bqMatch[1])}</blockquote>`);
        continue;
      }
      const ulMatch = trimmed.match(/^[-*•]\s+(.*)$/);
      if (ulMatch) {
        if (inOl) { out.push("</ol>"); inOl = false; }
        if (!inUl) { out.push("<ul>"); inUl = true; }
        out.push(`<li>${inline(ulMatch[1])}</li>`);
        continue;
      }
      const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
      if (olMatch) {
        if (inUl) { out.push("</ul>"); inUl = false; }
        if (!inOl) { out.push("<ol>"); inOl = true; }
        out.push(`<li>${inline(olMatch[1])}</li>`);
        continue;
      }
      closeLists();
      out.push(`<p>${inline(trimmed)}</p>`);
    }
    closeLists();

    let html = out.join("\n");
    codeBlocks.forEach((block, i) => {
      html = html.replace(`@@LR_CODE_${i}@@`, () => block);
    });
    inlineCodes.forEach((codeHtml, i) => {
      html = html.replace(`@@LR_ICODE_${i}@@`, () => codeHtml);
    });
    return html;
  }

  function renderStorage(storage, readsDir, shelves) {
    lrTotalStoragePill.textContent = `${storage.total_size_label} used`;
    lrStorageHeadline.textContent = `${storage.total_size_label} used`;
    const itemWord = storage.total_items === 1 ? "read" : "reads";
    lrStorageSub.textContent = ` · ${storage.total_items} ${itemWord} in your offline library`;
    lrReadsPath.textContent = readsDir;
    lrFolderHint.textContent = readsDir;

    const total = storage.total_bytes || 0;
    const cats = storage.categories || {};
    const pct = (b) => (total > 0 ? ((b / total) * 100).toFixed(2) + "%" : "0%");

    lrBarPdf.style.width = pct(cats.pdf?.bytes || 0);
    lrBarMarkdown.style.width = pct(cats.markdown?.bytes || 0);
    lrBarText.style.width = pct(cats.text?.bytes || 0);
    lrBarHtml.style.width = pct(cats.html?.bytes || 0);
    lrBarImage.style.width = pct(cats.image?.bytes || 0);

    lrTypeChips.querySelectorAll(".lr-chip").forEach((btn) => {
      const cat = btn.dataset.cat;
      if (cat === "all") {
        btn.textContent = `All (${storage.total_items})`;
      } else if (CAT_LABELS[cat]) {
        btn.textContent = `${CAT_LABELS[cat]} (${cats[cat]?.count || 0})`;
      }
      btn.classList.toggle("active", cat === activeCatFilter);
    });

    if (shelves && shelves.length > 1) {
      lrShelfWrap.classList.remove("hidden");
      lrShelfSelect.innerHTML =
        `<option value="all">All shelves</option>` +
        shelves.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
      lrShelfSelect.value = shelves.includes(activeShelfFilter) ? activeShelfFilter : "all";
      activeShelfFilter = lrShelfSelect.value;
    } else {
      lrShelfWrap.classList.add("hidden");
      activeShelfFilter = "all";
    }
  }

  let lrLibFilter = "all";
  function syncReadsEngageButtons() {
    const likeBtn = document.getElementById("lrLikeBtn");
    const saveBtn = document.getElementById("lrSaveBtn");
    if (!currentItem || !window.MallardsAppAccount) return;
    const liked = window.MallardsAppAccount.isLiked(currentItem.id);
    const saved = window.MallardsAppAccount.isSaved(currentItem.id);
    if (likeBtn) {
      likeBtn.classList.toggle("active", liked);
      likeBtn.innerHTML = `👍 <span>${liked ? "Liked" : "Like"}</span>`;
    }
    if (saveBtn) {
      saveBtn.classList.toggle("active", saved);
      saveBtn.innerHTML = `🔖 <span>${saved ? "Saved" : "Save"}</span>`;
    }
  }

  function getFilteredItems() {
    if (!lrData) return [];
    return lrData.items.filter((it) => {
      if (activeCatFilter !== "all" && it.category !== activeCatFilter) return false;
      if (activeShelfFilter !== "all" && it.shelf !== activeShelfFilter) return false;
      if (window.MallardsAppAccount) {
        if (lrLibFilter === "liked" && !window.MallardsAppAccount.isLiked(it.id)) return false;
        if (lrLibFilter === "saved" && !window.MallardsAppAccount.isSaved(it.id)) return false;
      }
      return true;
    });
  }

  function renderGrid() {
    const items = getFilteredItems();
    if (!items.length) {
      lrGrid.innerHTML = "";
      lrEmptyState.classList.remove("hidden");
      const h2 = lrEmptyState.querySelector("h2");
      const hasAny = (lrData?.storage?.total_items || 0) > 0;
      if (h2) h2.textContent = hasAny ? "No matching reads" : "No reads yet";
      return;
    }
    lrEmptyState.classList.add("hidden");
    const lastReadId = getLastReadId();

    lrGrid.innerHTML = items
      .map((it) => {
        const shelfText = it.shelf !== "General" ? `${it.shelf} · ` : "";
        return `
          <article class="lr-card ${it.id === lastReadId ? "last-read" : ""}" data-read-id="${escapeHtml(it.id)}">
            ${coverHtml(it, true)}
            <div class="lr-card-body">
              <div class="lr-card-title">${escapeHtml(it.title)}</div>
              <div class="lr-card-meta">${escapeHtml(shelfText)}${escapeHtml(it.size_label)}</div>
            </div>
          </article>`;
      })
      .join("");

    lrGrid.querySelectorAll(".lr-card").forEach((card) => {
      card.addEventListener("click", () => {
        const item = lrData.items.find((it) => it.id === card.dataset.readId);
        if (item) openRead(item);
      });
    });
  }

  function renderAside() {
    const items = getFilteredItems();
    lrAsideList.innerHTML = items
      .map((it) => `
        <div class="lr-aside-item ${currentItem && it.id === currentItem.id ? "active" : ""}" data-read-id="${escapeHtml(it.id)}">
          ${coverHtml(it, false)}
          <div>
            <div class="lr-aside-title">${escapeHtml(it.title)}</div>
            <div class="lr-card-meta">${escapeHtml(it.type_label)} · ${escapeHtml(it.size_label)}</div>
          </div>
        </div>`)
      .join("");

    lrAsideList.querySelectorAll(".lr-aside-item").forEach((el) => {
      el.addEventListener("click", () => {
        const item = lrData.items.find((it) => it.id === el.dataset.readId);
        if (item) openRead(item);
      });
    });
  }

  function applyReaderSurface() {
    lrReaderBody.classList.remove("paper-sepia", "paper-dark");
    if (paperMode === "sepia") {
      lrReaderBody.classList.add("paper-sepia");
      lrPaperBtn.textContent = "Sepia";
    } else if (paperMode === "dark") {
      lrReaderBody.classList.add("paper-dark");
      lrPaperBtn.textContent = "Dark";
    } else {
      lrPaperBtn.textContent = "Paper";
    }

    const prose = lrReaderBody.querySelector(".lr-prose, .lr-plain-text");
    if (prose) {
      prose.style.fontSize = `${fontSizePx}px`;
    }
    const plain = lrReaderBody.querySelector(".lr-plain-text");
    if (plain) {
      plain.classList.toggle("wrap", wrapLines);
      lrWrapBtn.classList.toggle("active", wrapLines);
    }
  }

  async function openRead(item) {
    currentItem = item;
    setLastReadId(item.id);
    lrReaderView.classList.remove("hidden");
    lrReaderTitle.textContent = item.title;
    lrReaderBadge.textContent = item.type_label;
    lrReaderFile.textContent = item.rel_path;
    lrReaderSize.textContent = `${item.shelf} · ${item.size_label}`;
    lrOpenTabBtn.href = item.url;
    syncReadsEngageButtons();

    const isTextLike = item.category === "markdown" || item.category === "text";
    lrTextControls.classList.toggle("hidden", !isTextLike);
    lrWrapBtn.classList.toggle("hidden", item.category !== "text");
    lrImgControls.classList.toggle("hidden", item.category !== "image");
    imgActualSize = false;
    lrZoomBtn.textContent = "Actual size";

    lrReaderBody.classList.remove("paper-sepia", "paper-dark");

    if (item.category === "pdf") {
      lrReaderBody.innerHTML = `<iframe class="lr-pdf-frame" src="${escapeHtml(item.url)}#toolbar=1" title="${escapeHtml(item.title)}"></iframe>`;
    } else if (item.category === "html") {
      lrReaderBody.innerHTML = `<iframe class="lr-html-frame" sandbox="allow-scripts allow-forms" src="${escapeHtml(item.url)}" title="${escapeHtml(item.title)}"></iframe>`;
    } else if (item.category === "image") {
      lrReaderBody.innerHTML = `
        <div class="lr-img-wrap" id="lrImgWrap">
          <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.title)}" />
        </div>`;
    } else {
      lrReaderBody.innerHTML = `<div class="lr-prose"><em>Loading...</em></div>`;
      try {
        const res = await fetch(item.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (currentItem?.id !== item.id) return;
        if (item.category === "markdown") {
          lrReaderBody.innerHTML = `<article class="lr-prose">${renderMarkdown(text)}</article>`;
        } else {
          lrReaderBody.innerHTML = `<pre class="lr-plain-text ${wrapLines ? "wrap" : ""}">${escapeHtml(text)}</pre>`;
        }
        applyReaderSurface();
      } catch (err) {
        if (currentItem?.id !== item.id) return;
        lrReaderBody.innerHTML = `<div class="lr-prose"><p>Could not load file: ${escapeHtml(err.message || err)}</p></div>`;
      }
    }

    renderAside();
    renderGrid();
    const qs = new URLSearchParams();
    const q = lrSearchInput.value.trim();
    if (q) qs.set("q", q);
    qs.set("r", item.id);
    history.replaceState({}, "", `/littlereads?${qs.toString()}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeReader() {
    currentItem = null;
    lrReaderBody.innerHTML = "";
    lrReaderView.classList.add("hidden");
    history.replaceState({}, "", "/littlereads");
  }

  async function loadReads(query = "") {
    const reqId = ++readsReqId;
    try {
      const res = await fetch(`/api/littlereads?q=${encodeURIComponent(query)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (reqId !== readsReqId) return;
      lrData = data;
    } catch (err) {
      if (reqId !== readsReqId) return;
      lrStorageHeadline.textContent = "Could not load reads";
      lrStorageSub.textContent = ` · ${err.message || err}`;
      lrGrid.innerHTML = "";
      lrEmptyState.classList.remove("hidden");
      return;
    }
    renderStorage(lrData.storage, lrData.reads_dir, lrData.shelves);
    renderGrid();
    if (currentItem) {
      const stillExists = lrData.items.find((it) => it.id === currentItem.id);
      if (stillExists) {
        currentItem = stillExists;
        renderAside();
      } else {
        closeReader();
      }
    }
  }

  // Events
  lrSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    loadReads(lrSearchInput.value.trim());
  });

  lrSearchInput.addEventListener("search", () => {
    loadReads(lrSearchInput.value.trim());
  });

  lrRefreshBtn.addEventListener("click", () => loadReads(lrSearchInput.value.trim()));

  lrBrand.addEventListener("click", (e) => {
    e.preventDefault();
    lrSearchInput.value = "";
    activeCatFilter = "all";
    activeShelfFilter = "all";
    lrLibFilter = "all";
    document.querySelectorAll("[data-lr-lib]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-lr-lib") === "all"));
    closeReader();
    loadReads("");
  });

  lrTypeChips.addEventListener("click", (e) => {
    const chip = e.target.closest(".lr-chip");
    if (!chip) return;
    activeCatFilter = chip.dataset.cat;
    if (lrData) {
      renderStorage(lrData.storage, lrData.reads_dir, lrData.shelves);
      renderGrid();
      if (currentItem) renderAside();
    }
  });

  lrShelfSelect.addEventListener("change", () => {
    activeShelfFilter = lrShelfSelect.value;
    renderGrid();
    if (currentItem) renderAside();
  });

  lrCloseReaderBtn.addEventListener("click", closeReader);

  lrFocusBtn.addEventListener("click", () => {
    focusMode = !focusMode;
    lrReaderView.classList.toggle("focus-mode", focusMode);
    lrFocusBtn.classList.toggle("active", focusMode);
    lrFocusBtn.textContent = focusMode ? "⤡ Sidebar" : "⤢ Focus";
  });

  lrFontDecBtn.addEventListener("click", () => {
    fontSizePx = Math.max(12, fontSizePx - 1);
    applyReaderSurface();
  });

  lrFontIncBtn.addEventListener("click", () => {
    fontSizePx = Math.min(28, fontSizePx + 1);
    applyReaderSurface();
  });

  lrPaperBtn.addEventListener("click", () => {
    const nextIdx = (PAPERS.indexOf(paperMode) + 1) % PAPERS.length;
    paperMode = PAPERS[nextIdx];
    applyReaderSurface();
  });

  lrWrapBtn.addEventListener("click", () => {
    wrapLines = !wrapLines;
    applyReaderSurface();
  });

  lrZoomBtn.addEventListener("click", () => {
    imgActualSize = !imgActualSize;
    const wrap = $("lrImgWrap");
    if (wrap) wrap.classList.toggle("actual-size", imgActualSize);
    lrZoomBtn.textContent = imgActualSize ? "Fit view" : "Actual size";
  });

  lrThemeBtn.addEventListener("click", async () => {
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
    const readId = params.get("r") || "";
    if (q) lrSearchInput.value = q;

    document.querySelectorAll("[data-lr-lib]").forEach((btn) => {
      btn.addEventListener("click", () => {
        lrLibFilter = btn.getAttribute("data-lr-lib") || "all";
        document.querySelectorAll("[data-lr-lib]").forEach((b) => b.classList.toggle("active", b === btn));
        if (lrData) {
          renderGrid();
          if (currentItem) renderAside();
        }
      });
    });
    document.getElementById("lrLikeBtn")?.addEventListener("click", async () => {
      if (!currentItem || !window.MallardsAppAccount) return;
      await window.MallardsAppAccount.toggle("like", currentItem.id);
      syncReadsEngageButtons();
      if (lrData) {
        renderGrid();
        renderAside();
      }
    });
    document.getElementById("lrSaveBtn")?.addEventListener("click", async () => {
      if (!currentItem || !window.MallardsAppAccount) return;
      await window.MallardsAppAccount.toggle("save", currentItem.id);
      syncReadsEngageButtons();
      if (lrData) {
        renderGrid();
        renderAside();
      }
    });
    if (window.MallardsAppAccount) {
      await window.MallardsAppAccount.init({
        appName: "littlereads",
        appLabel: "Little Reads",
        onChange: () => {
          syncReadsEngageButtons();
          if (lrData) {
            renderGrid();
            if (currentItem) renderAside();
          }
        },
      });
    }

    await loadReads(q);
    if (readId && lrData) {
      const found = lrData.items.find((it) => it.id === readId);
      if (found) openRead(found);
    }
  }

  if (window.self !== window.top && window.parent) {
    try {
      window.parent.postMessage({ type: "mallards-tab-update", title: "Little Reads", icon: "📖" }, window.location.origin);
    } catch (_) {}
  }

  init();
})();
