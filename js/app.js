/* ==========================================================================
   LupiScreen Main Application Controller
   - localStorage Persistence (multi-project support)
   - Landing Showcase Carousel (01/04 matching reference image!)
   - Smart 3-Column Screening Workspace (Card View & Focus Mode)
   - Dynamic Active Learning TF-IDF Re-Ranking & Keyboard Shortcuts
   - Multi-Format Import & Deduplication Report
   - Real-time Analytics Dashboard & PRISMA Diagram
   ========================================================================== */

(function () {
  const STORAGE_KEY = "lupiscreen_state_v1";
  const THEME_KEY = "lupiscreen_theme_v1";

  const { escapeHtml, scoreAll, highlightText } = window.LupiEngine;

  const SHOWCASE_SLIDES = [
    {
      idx: "01",
      title: "SMART KEYWORD SCORING",
      desc: "Masukkan kriteria inklusi & eksklusi dengan operator boolean (AND, OR, NOT), frasa, serta bobot prioritas. Seluruh abstrak dinilai otomatis 0–100% tanpa cek manual satu per satu.",
      tag: "BOOLEAN + WEIGHT",
      mascot: "assets/mascot/mascot-thumbsup.png",
      bubble: "Skor 94%! Sangat cocok!",
      cardTitle: 'Active Learning with <mark class="hl-inc">TF-IDF</mark> for <mark class="hl-inc">Citation Screening</mark>',
      cardBody: 'Manual title and <mark class="hl-inc">abstract screening</mark> is labor-intensive in any <mark class="hl-inc">systematic review</mark>. Our <mark class="hl-inc">active learning</mark> pipeline achieved 95% <mark class="hl-inc">recall</mark> and 61.4% workload reduction.',
      score: 94,
      barColor: "#16A34A",
    },
    {
      idx: "02",
      title: "AUTO-HIGHLIGHT PINTAR",
      desc: "Kata kunci inklusi disorot hijau lembut dan pemicu eksklusi disorot merah langsung di dalam judul dan abstrak—mengurangi beban baca peneliti hingga 30%!",
      tag: "VISUAL ERGONOMICS",
      mascot: "assets/mascot/mascot-read.png",
      bubble: "Merah = langsung waspada!",
      cardTitle: 'Effects of Diet on Steatosis in a <mark class="hl-exc">Murine Animal Model</mark>',
      cardBody: 'Forty C57BL/6 <mark class="hl-exc">mice</mark> were assigned to feeding protocols. Histology in this <mark class="hl-exc">animal model</mark> showed lipid accumulation compared to <mark class="hl-exc">rat</mark> controls.',
      score: 8,
      barColor: "#DC2626",
    },
    {
      idx: "03",
      title: "ACTIVE LEARNING TF-IDF",
      desc: "Setiap keputusan manual (Include / Exclude) langsung melatih model TF-IDF + Cosine Similarity di browser dan mengurutkan sisa artikel paling relevan ke posisi teratas!",
      tag: "HYBRID AI RE-RANK",
      mascot: "assets/mascot/mascot-starry.png",
      bubble: "Urutan diperbarui AI!",
      cardTitle: 'Hybrid <mark class="hl-inc">Boolean</mark> Rules &amp; <mark class="hl-inc">Machine Learning</mark> Re-Ranking',
      cardBody: 'Blending weighted keyword rules with incremental <mark class="hl-inc">active learning</mark> surfaces borderline relevant studies earlier in the queue with transparent <mark class="hl-inc">screening</mark> explanations.',
      score: 89,
      barColor: "#4338CA",
    },
    {
      idx: "04",
      title: "PRISMA & EKSPOR INSTAN",
      desc: "Pantau jumlah awal, duplikat dihapus, lolos screening, dan alasan penolakan lewat diagram PRISMA interaktif—lalu ekspor ke .CSV, .XLSX, atau .RIS sekali klik!",
      tag: "REPRODUCIBLE REVIEW",
      mascot: "assets/mascot/mascot-flower.png",
      bubble: "Siap masuk Bab 3/4!",
      cardTitle: 'Transparent PRISMA 2020 Flow &amp; Multi-Format Export',
      cardBody: 'Automatically tracks initial database counts, DOI &amp; fuzzy deduplication removals, and exclusion reasons ready for Zotero, Mendeley, Excel, or publication figures.',
      score: 91,
      barColor: "#EA580C",
    },
  ];

  const FOLDER_COLORS = ["orange", "indigo", "green", "amber", "rose"];
  const COLOR_HEX = {
    orange: "#EA580C",
    indigo: "#4338CA",
    green: "#16A34A",
    amber: "#D97706",
    rose: "#E11D48",
  };

  // Runtime state (loaded asynchronously from IndexedDB in init())
  let state = {
    activeProjectId: window.LupiSampleData.defaultProject.id,
    projects: [normalizeProject(clone(window.LupiSampleData.defaultProject), 0)],
  };
  let pendingSavePromise = Promise.resolve(true);
  let ui = {
    activeNav: "home",
    viewMode: "cards", // "cards" | "focus"
    cardsLimit: 50,
    reviewingCompleted: false,
    selectedId: null,
    highlightEnabled: true,
    rightCollapsed: false,
    ruleTab: "include",
    search: "",
    folderSearch: "",
    editingProjectId: null,
    kwModalProjectId: null,
    mpkRuleType: "include",
    modalColor: "orange",
    importColor: "indigo",
    statusFilter: "all",
    minScore: 0,
    yearFrom: "",
    yearTo: "",
    sortBy: "hybrid_desc",
    engineMode: "hybrid",
    slideIdx: 0,
    carouselPaused: false,
    lastRerankTime: 0,
  };
  let scoringCache = { scoresById: {}, mlActive: false, manualPosCount: 0, manualNegCount: 0, topCorpusKeywords: [] };
  let carouselTimer = null;
  let toastIdCounter = 0;

  /* -------- STATE LOAD / SAVE -------- */
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getCategoryMeta(catId) {
    const cats = window.LupiSampleData.keywordCategories || [];
    return cats.find((c) => c.id === catId) || cats[0] || { id: "custom", label: "Kustom", shortLabel: "Kustom", description: "", rules: [] };
  }

  function cloneCategoryRules(catId) {
    const meta = getCategoryMeta(catId);
    return clone(meta.rules || []).map((r, i) => ({
      ...r,
      id: "r-" + Date.now().toString(36) + "-" + i + "-" + Math.random().toString(36).slice(2, 4),
    }));
  }

  function populateCategorySelects() {
    const cats = window.LupiSampleData.keywordCategories || [];
    const optionsHtml = cats.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`).join("");
    ["import-kw-category", "np-kw-category", "mpk-category-select"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = optionsHtml;
    });
    updateCategoryHint("import-kw-category", "import-kw-cat-hint");
    updateCategoryHint("np-kw-category", "np-kw-cat-hint");
    updateCategoryHint("mpk-category-select", "mpk-cat-hint");
  }

  function updateCategoryHint(selectId, hintId) {
    const sel = document.getElementById(selectId);
    const hint = document.getElementById(hintId);
    if (!sel || !hint) return;
    const meta = getCategoryMeta(sel.value);
    const incC = (meta.rules || []).filter((r) => r.type === "include").length;
    const excC = (meta.rules || []).filter((r) => r.type === "exclude").length;
    hint.textContent = `${meta.description} (${incC} aturan inklusi • ${excC} aturan eksklusi)`;
  }

  function normalizeProject(p, idx) {
    if (!p.color) p.color = FOLDER_COLORS[(idx || 0) % FOLDER_COLORS.length];
    if (!p.keywordCategory) p.keywordCategory = p.id === "proj-demo-slr" ? "ai-slr" : "custom";
    if (!Array.isArray(p.sourceFiles)) {
      p.sourceFiles = p.id === "proj-demo-slr"
        ? [{ filename: "dataset-sampel-slr.ris", format: "SAMPLE", count: (p.articles || []).length, uploadedAt: p.createdAt || new Date().toISOString() }]
        : [];
    }
    return p;
  }

  async function loadStateAsync() {
    try {
      if (window.LupiStorage) {
        const stored = await window.LupiStorage.loadState();
        if (stored && Array.isArray(stored.projects) && stored.projects.length > 0) {
          stored.projects = stored.projects.map(normalizeProject);
          return stored;
        }
      }
    } catch (e) {
      console.warn("Could not read IndexedDB storage:", e);
    }
    const def = normalizeProject(clone(window.LupiSampleData.defaultProject), 0);
    return {
      activeProjectId: def.id,
      projects: [def],
    };
  }

  function saveState() {
    if (window.LupiStorage) {
      pendingSavePromise = window.LupiStorage.saveState(state).catch((e) => {
        console.warn("Save failed:", e);
        return false;
      });
      return pendingSavePromise;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("Could not save localStorage:", e);
    }
    return Promise.resolve(true);
  }

  function getActiveProject() {
    return state.projects.find((p) => p.id === state.activeProjectId) || state.projects[0];
  }

  /* -------- TOAST NOTIFICATION -------- */
  function showToast(message, type, mascotName) {
    const stack = document.getElementById("toast-stack");
    const el = document.createElement("div");
    el.className = "toast " + (type || "info");
    const img = mascotName || (type === "inc" ? "thumbsup" : type === "exc" ? "cry" : type === "maybe" ? "think" : "wave");
    el.innerHTML = `<img src="assets/mascot/mascot-${img}.png" alt="" /><span>${escapeHtml(message)}</span>`;
    stack.appendChild(el);
    const myId = ++toastIdCounter;
    el.dataset.tid = myId;
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      el.style.transition = "all 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  /* -------- THEME -------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
    const icon = document.getElementById("theme-icon");
    if (icon) icon.textContent = theme === "dark" ? "☀" : "☾";
    if (ui.activeNav === "analytics") renderAnalytics();
    if (ui.activeNav === "prisma") renderPrisma();
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(cur === "dark" ? "light" : "dark");
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function on(id, event, handler) {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
  }

  /* -------- NAVIGATION (MULTI-PAGE READY FOR GITHUB PAGES) -------- */
  const PAGE_FILES = {
    home: "index.html",
    projects: "projects.html",
    screening: "screening.html",
    import: "import.html",
    analytics: "analytics.html",
    prisma: "prisma.html",
  };

  async function navigate(viewName) {
    const targetFile = PAGE_FILES[viewName];
    const currentPage = document.body.dataset.page || "home";
    if (targetFile && viewName !== currentPage) {
      await saveState();
      window.location.href = targetFile;
      return;
    }
    ui.activeNav = viewName;
    if (viewName === "home") renderHomeStats();
    if (viewName === "projects") renderProjectsView();
    if (viewName === "screening") renderScreeningView();
    if (viewName === "import") renderImportFolderPreview();
    if (viewName === "analytics") renderAnalytics();
    if (viewName === "prisma") renderPrisma();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* -------- SCORING & STATS -------- */
  function recomputeScores(showRerankBadge) {
    const proj = getActiveProject();
    scoringCache = scoreAll(proj, {
      mode: ui.engineMode,
      hybridMlWeight: proj.thresholds?.hybridMlWeight ?? 45,
    });
    if (showRerankBadge) {
      ui.lastRerankTime = Date.now();
    }
    updateGlobalBadges();
  }

  function computeProjectStats(proj) {
    const arts = proj.articles || [];
    let manualInc = 0, manualExc = 0, autoInc = 0, autoExc = 0, maybe = 0, pending = 0;
    const reasonCountsMap = new Map();

    arts.forEach((a) => {
      if (a.status === "include") {
        if (a.decisionSource === "auto") autoInc++; else manualInc++;
      } else if (a.status === "exclude") {
        if (a.decisionSource === "auto") autoExc++; else manualExc++;
        const sc = scoringCache.scoresById[a.id];
        const reason = (a.exclusionReason || (sc?.excReasons && sc.excReasons[0]) || "Tidak memenuhi kriteria inklusi").trim();
        reasonCountsMap.set(reason, (reasonCountsMap.get(reason) || 0) + 1);
      } else if (a.status === "maybe") {
        maybe++;
      } else {
        pending++;
      }
    });

    const total = arts.length;
    const reviewed = total - pending;
    const manualReviewed = manualInc + manualExc + maybe;
    const avgScore = total ? Math.round(arts.reduce((s, a) => s + (scoringCache.scoresById[a.id]?.hybridScore ?? 0), 0) / total) : 0;
    const dupsRemoved = proj.duplicatesRemoved || 0;
    const identified = Math.max(proj.initialCount || 0, total + dupsRemoved);

    const reasonCounts = Array.from(reasonCountsMap.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);

    return {
      total,
      reviewed,
      manualReviewed,
      manualInc,
      manualExc,
      autoInc,
      autoExc,
      included: manualInc + autoInc,
      excluded: manualExc + autoExc,
      maybe,
      pending,
      avgScore,
      identified,
      duplicatesRemoved: dupsRemoved,
      screened: total,
      reasonCounts,
    };
  }

  function updateGlobalBadges() {
    const proj = getActiveProject();
    const st = computeProjectStats(proj);
    const navBadge = document.getElementById("nav-remaining-badge");
    if (navBadge) navBadge.textContent = st.pending;

    const projBadge = document.getElementById("nav-projects-badge");
    if (projBadge) projBadge.textContent = state.projects.length;

    const activeFolderLbl = document.getElementById("import-active-folder-label");
    if (activeFolderLbl) activeFolderLbl.textContent = proj.name;

    const pill = document.getElementById("ml-status-pill");
    const txt = document.getElementById("ml-status-text");
    if (pill && txt) {
      if (scoringCache.mlActive) {
        pill.classList.add("active-ml");
        txt.textContent = `AI Aktif (${scoringCache.manualPosCount}+ / ${scoringCache.manualNegCount}− dilatih)`;
      } else {
        pill.classList.remove("active-ml");
        txt.textContent = "Hybrid: Keyword + TF-IDF";
      }
    }
  }

  /* -------- FILTER & SORT ARTICLES -------- */
  function getFilteredArticles() {
    const proj = getActiveProject();
    const q = ui.search.trim().toLowerCase();
    const yf = parseInt(ui.yearFrom, 10);
    const yt = parseInt(ui.yearTo, 10);

    let list = (proj.articles || []).filter((a) => {
      const sc = scoringCache.scoresById[a.id];
      const disp = sc?.displayScore ?? 0;

      if (ui.statusFilter !== "all" && a.status !== ui.statusFilter) return false;
      if (disp < ui.minScore) return false;
      if (!isNaN(yf) && a.year && a.year < yf) return false;
      if (!isNaN(yt) && a.year && a.year > yt) return false;

      if (q) {
        const hay = [a.title, a.abstract, a.authors, a.journal, a.doi, a.keywords, a.notes].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const sa = scoringCache.scoresById[a.id] || {};
      const sb = scoringCache.scoresById[b.id] || {};
      switch (ui.sortBy) {
        case "ml_desc": return (sb.mlScore ?? 0) - (sa.mlScore ?? 0);
        case "keyword_desc": return (sb.keywordScore ?? 0) - (sa.keywordScore ?? 0);
        case "hybrid_asc": return (sa.hybridScore ?? 0) - (sb.hybridScore ?? 0);
        case "year_desc": return (b.year || 0) - (a.year || 0);
        case "title_asc": return (a.title || "").localeCompare(b.title || "");
        default: return (sb.hybridScore ?? 0) - (sa.hybridScore ?? 0);
      }
    });

    return list;
  }

  /* -------- LANDING SHOWCASE CAROUSEL -------- */
  function renderShowcaseSlide() {
    const s = SHOWCASE_SLIDES[ui.slideIdx];
    document.getElementById("slide-idx").textContent = s.idx;
    document.getElementById("slide-title").textContent = s.title;
    document.getElementById("slide-desc").textContent = s.desc;
    const frame = document.getElementById("showcase-frame");
    frame.innerHTML = `
      <div class="mock-topbar">
        <div class="mock-dots"><span></span><span></span><span></span></div>
        <span class="mock-tag">${s.tag}</span>
      </div>
      <div class="mock-body">
        <div class="mock-card">
          <h4>${s.cardTitle}</h4>
          <p>${s.cardBody}</p>
          <div class="mock-score-bar">
            <div class="mock-score-fill" style="width:${s.score}%; background:${s.barColor}"></div>
          </div>
          <div style="margin-top:6px; font-size:0.75rem; font-weight:800; color:${s.barColor}">
            Skor Relevansi: ${s.score}%
          </div>
        </div>
        <div class="mock-mascot-box">
          <img src="${s.mascot}" alt="Lupi preview" />
          <div class="mock-bubble">${s.bubble}</div>
        </div>
      </div>
    `;
  }

  function startCarousel() {
    stopCarousel();
    carouselTimer = setInterval(() => {
      if (!ui.carouselPaused && ui.activeNav === "home") {
        ui.slideIdx = (ui.slideIdx + 1) % SHOWCASE_SLIDES.length;
        renderShowcaseSlide();
      }
    }, 5200);
  }
  function stopCarousel() {
    if (carouselTimer) clearInterval(carouselTimer);
  }

  function renderHomeStats() {
    const st = computeProjectStats(getActiveProject());
    const el = document.getElementById("home-stats-strip");
    if (!el) return;
    el.innerHTML = `
      <div class="hstat-card">
        <div>
          <div class="hstat-label">Total Artikel</div>
          <div class="hstat-value">${st.total}</div>
        </div>
        <span class="hstat-pill indigo">Siap Diuji</span>
      </div>
      <div class="hstat-card">
        <div>
          <div class="hstat-label">Skor Rata-Rata</div>
          <div class="hstat-value">${st.avgScore}%</div>
        </div>
        <span class="hstat-pill maybe">Auto-Scored</span>
      </div>
      <div class="hstat-card">
        <div>
          <div class="hstat-label">Lolos / Include</div>
          <div class="hstat-value">${st.included}</div>
        </div>
        <span class="hstat-pill inc">Include</span>
      </div>
      <div class="hstat-card">
        <div>
          <div class="hstat-label">Ditolak / Exclude</div>
          <div class="hstat-value">${st.excluded}</div>
        </div>
        <span class="hstat-pill exc">Exclude</span>
      </div>
    `;
  }

  /* -------- RENDER SCREENING WORKSPACE -------- */
  function renderProjectSwitcher() {
    const sel = document.getElementById("project-select");
    sel.innerHTML = state.projects
      .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === state.activeProjectId ? "selected" : ""}>${escapeHtml(p.name)} (${p.articles.length})</option>`)
      .join("");
  }

  function renderSidebarStatsAndRules() {
    const proj = getActiveProject();
    const st = computeProjectStats(proj);

    document.getElementById("side-reviewed-count").textContent = st.reviewed;
    document.getElementById("side-total-count").textContent = st.total;
    const pct = st.total ? Math.round((st.reviewed / st.total) * 100) : 0;
    document.getElementById("side-progress-bar").style.width = pct + "%";
    document.getElementById("side-inc-count").textContent = st.included;
    document.getElementById("side-maybe-count").textContent = st.maybe;
    document.getElementById("side-exc-count").textContent = st.excluded;
    document.getElementById("side-pend-count").textContent = st.pending;

    // Expressive mood mascot!
    const moodImg = document.getElementById("side-mood-mascot");
    if (st.total > 0 && st.pending === 0) moodImg.src = "assets/mascot/mascot-jump.png";
    else if (scoringCache.mlActive) moodImg.src = "assets/mascot/mascot-starry.png";
    else if (st.reviewed > 0) moodImg.src = "assets/mascot/mascot-thumbsup.png";
    else moodImg.src = "assets/mascot/mascot-sit.png";

    // Sync sliders
    const autoInc = proj.thresholds?.autoInclude ?? 68;
    const autoExc = proj.thresholds?.autoExclude ?? 28;
    const mlW = proj.thresholds?.hybridMlWeight ?? 45;
    document.getElementById("auto-inc-slider").value = autoInc;
    document.getElementById("auto-inc-val").textContent = autoInc + "%";
    document.getElementById("auto-exc-slider").value = autoExc;
    document.getElementById("auto-exc-val").textContent = autoExc + "%";
    document.getElementById("hybrid-slider").value = mlW;
    document.getElementById("hybrid-weight-label").textContent = mlW + "% ML";

    // Render rules
    const incRules = proj.rules.filter((r) => r.type === "include");
    const excRules = proj.rules.filter((r) => r.type === "exclude");
    document.getElementById("inc-rule-count").textContent = incRules.length;
    document.getElementById("exc-rule-count").textContent = excRules.length;

    const renderRule = (r) => `
      <div class="rule-chip ${r.type === "include" ? "inc" : "exc"} ${r.enabled ? "" : "disabled"}">
        <div class="rule-chip-body" data-toggle-rule="${escapeHtml(r.id)}" title="Klik untuk aktif/nonaktifkan aturan">
          <div class="rule-chip-query">${escapeHtml(r.query)}</div>
          <div class="rule-chip-meta">Bobot ${r.weight}/5 • ${r.scope === "title" ? "Judul" : r.scope === "abstract" ? "Abstrak" : "Judul+Abstrak"}${r.reason ? " • " + escapeHtml(r.reason) : ""}</div>
        </div>
        <button class="rule-del-btn" data-delete-rule="${escapeHtml(r.id)}" title="Hapus aturan">✕</button>
      </div>`;

    document.getElementById("inc-rules-list").innerHTML = incRules.map(renderRule).join("") || `<div class="rp-match-empty">Belum ada aturan inklusi.</div>`;
    document.getElementById("exc-rules-list").innerHTML = excRules.map(renderRule).join("") || `<div class="rp-match-empty">Belum ada aturan eksklusi.</div>`;
  }

  function scoreClass(score) {
    if (score >= 65) return "score-high";
    if (score >= 35) return "score-mid";
    return "score-low";
  }

  function scoreColor(score) {
    if (score >= 65) return "var(--inc)";
    if (score >= 35) return "var(--maybe)";
    return "var(--exc)";
  }

  function statusLabel(art) {
    if (art.status === "include") return art.decisionSource === "auto" ? "Auto-Include" : "Include";
    if (art.status === "exclude") return art.decisionSource === "auto" ? "Auto-Exclude" : "Exclude";
    if (art.status === "maybe") return "Maybe";
    return "Belum Direview";
  }

  function renderScreeningView() {
    renderProjectSwitcher();
    renderSidebarStatsAndRules();

    const filtered = getFilteredArticles();
    document.getElementById("shown-count").textContent = filtered.length;

    const rerankEl = document.getElementById("rerank-banner");
    if (Date.now() - ui.lastRerankTime < 8000 && scoringCache.mlActive) {
      rerankEl.classList.remove("hidden");
    } else {
      rerankEl.classList.add("hidden");
    }

    // Ensure valid selected article
    if (filtered.length > 0) {
      if (!ui.selectedId || !filtered.some((a) => a.id === ui.selectedId)) {
        ui.selectedId = filtered[0].id;
      }
    } else {
      ui.selectedId = null;
    }

    const listEl = document.getElementById("article-list");
    const focusEl = document.getElementById("focus-stage");
    const emptyEl = document.getElementById("screening-empty");
    const centerEl = document.getElementById("ws-center");

    // Completion banner in center area whenever all articles are screened
    const projStats = computeProjectStats(getActiveProject());
    const isAllDone = projStats.total > 0 && projStats.pending === 0;
    let bannerEl = document.getElementById("completion-banner");
    if (isAllDone && ui.viewMode === "cards") {
      if (!bannerEl && centerEl) {
        bannerEl = document.createElement("div");
        bannerEl.id = "completion-banner";
        bannerEl.className = "completion-banner";
        centerEl.insertBefore(bannerEl, listEl);
      }
      if (bannerEl) {
        bannerEl.classList.remove("hidden");
        bannerEl.innerHTML = `
          <div class="completion-banner-left">
            <img src="assets/mascot/mascot-jump.png" alt="Screening selesai!" />
            <div>
              <h3>🎉 Screening Selesai!</h3>
              <p>Semua <strong>${projStats.total}</strong> artikel di folder ini sudah selesai ditinjau (${projStats.included} Include • ${projStats.maybe} Maybe • ${projStats.excluded} Exclude).</p>
            </div>
          </div>
          <div class="completion-actions">
            <a class="pill-btn pill-indigo" href="analytics.html" style="text-decoration:none">📊 Analitik</a>
            <a class="pill-btn pill-outline" href="prisma.html" style="text-decoration:none">◔ PRISMA</a>
            <button class="pill-btn pill-dark" data-export="xlsx">↓ Ekspor .XLSX</button>
          </div>`;
      }
    } else if (bannerEl) {
      bannerEl.classList.add("hidden");
    }

    // View mode toggle state
    document.querySelectorAll("[data-view-mode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.viewMode === ui.viewMode);
    });

    if (isAllDone && !ui.reviewingCompleted && (ui.viewMode === "focus" || (ui.statusFilter === "pending" && filtered.length === 0))) {
      emptyEl.classList.add("hidden");
      listEl.classList.add("hidden");
      focusEl.classList.remove("hidden");
      focusEl.innerHTML = `
        <div class="completion-card">
          <img src="assets/mascot/mascot-jump.png" alt="Lupi merayakan selesai screening" />
          <h2>🎉 Screening Selesai!</h2>
          <p>Hebat! Seluruh <strong>${projStats.total} artikel</strong> pada proyek ini sudah selesai di-screening. Tidak ada artikel tersisa di antrian.</p>
          <div class="completion-stats-pills">
            <span class="feature-chip chip-green">✓ Include: ${projStats.included}</span>
            <span class="feature-chip chip-amber">? Maybe: ${projStats.maybe}</span>
            <span class="feature-chip chip-orange">✕ Exclude: ${projStats.excluded}</span>
          </div>
          <div class="completion-actions" style="justify-content:center">
            <a class="cta-btn cta-primary" href="analytics.html">Lihat Analitik <span class="arrow-circle">→</span></a>
            <a class="cta-btn cta-outline" href="prisma.html">Diagram PRISMA</a>
            <button class="cta-btn cta-outline" data-export="xlsx">Ekspor .XLSX</button>
          </div>
          <div style="margin-top:16px">
            <button class="subtle-link-btn" id="btn-review-completed">Atau tinjau ulang artikel yang sudah dinilai</button>
          </div>
        </div>`;
      on("btn-review-completed", "click", () => {
        ui.reviewingCompleted = true;
        if (ui.statusFilter === "pending") {
          ui.statusFilter = "all";
          document.querySelectorAll("#status-filter-pills .fpill").forEach((b) => b.classList.toggle("active", b.dataset.status === "all"));
        }
        renderScreeningView();
      });
      renderInspector(null, 0, 0);
      return;
    }

    if (filtered.length === 0) {
      listEl.classList.add("hidden");
      focusEl.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      renderInspector(null, 0, 0);
      return;
    }
    emptyEl.classList.add("hidden");

    if (ui.viewMode === "cards") {
      listEl.classList.remove("hidden");
      focusEl.classList.add("hidden");
      const visible = filtered.slice(0, ui.cardsLimit);
      let cardsHtml = visible.map((art, idx) => renderArticleCard(art, idx)).join("");
      if (filtered.length > visible.length) {
        const rem = filtered.length - visible.length;
        cardsHtml += `
          <div class="load-more-bar" style="display:flex;justify-content:center;gap:10px;padding:16px 0">
            <button class="pill-btn pill-dark" id="btn-load-more-cards">Tampilkan +50 Lagi (${rem} tersisa)</button>
            <button class="pill-btn pill-outline" id="btn-load-all-cards">Tampilkan Semua (${filtered.length})</button>
          </div>`;
      }
      listEl.innerHTML = cardsHtml;
      on("btn-load-more-cards", "click", () => {
        ui.cardsLimit += 50;
        renderScreeningView();
      });
      on("btn-load-all-cards", "click", () => {
        ui.cardsLimit = filtered.length;
        renderScreeningView();
      });
    } else {
      listEl.classList.add("hidden");
      focusEl.classList.remove("hidden");
      const curIdx = filtered.findIndex((a) => a.id === ui.selectedId);
      const art = filtered[curIdx >= 0 ? curIdx : 0];
      focusEl.innerHTML = renderFocusCard(art, curIdx >= 0 ? curIdx : 0, filtered.length);
    }

    const selIdx = filtered.findIndex((a) => a.id === ui.selectedId);
    renderInspector(filtered[selIdx] || null, selIdx + 1, filtered.length);
  }

  function renderArticleCard(art, idx) {
    const sc = scoringCache.scoresById[art.id] || {};
    const disp = sc.displayScore ?? 0;
    const isSel = art.id === ui.selectedId;
    const titleHtml = highlightText(art.title, sc.matchedIncTerms, sc.matchedExcTerms, ui.highlightEnabled);
    const absHtml = highlightText(art.abstract, sc.matchedIncTerms, sc.matchedExcTerms, ui.highlightEnabled);

    const tags = [];
    (sc.matchedIncTerms || []).slice(0, 3).forEach((t) => tags.push(`<span class="rtag inc">+ ${escapeHtml(t)}</span>`));
    (sc.matchedExcTerms || []).slice(0, 2).forEach((t) => tags.push(`<span class="rtag exc">− ${escapeHtml(t)}</span>`));
    if (sc.mlActive) tags.push(`<span class="rtag ml">ML ${sc.mlScore}%</span>`);

    return `
      <article class="art-card ${isSel ? "selected" : ""} status-${art.status}" data-select-article="${escapeHtml(art.id)}">
        <div class="art-card-top">
          <div class="art-badges">
            <span class="status-pill ${art.status}">${statusLabel(art)}</span>
            ${art.status === "pending" ? `<span class="status-pill auto-tag">Saran: ${sc.recommendation === "include" ? "Include" : sc.recommendation === "exclude" ? "Exclude" : "Maybe"}</span>` : ""}
            <span style="font-size:0.75rem;color:var(--ink-muted);font-weight:700">#${idx + 1}</span>
          </div>
          <span class="score-badge ${scoreClass(disp)}" title="Skor Hybrid ${sc.hybridScore}% • Keyword ${sc.keywordScore}% • ML TF-IDF ${sc.mlScore}%">
            ${disp}%
          </span>
        </div>

        <h3 class="art-title">${titleHtml}</h3>
        <div class="art-meta">
          <span>${escapeHtml(art.authors || "Penulis tidak diketahui")}</span>
          ${art.year ? `<span><strong>${art.year}</strong></span>` : ""}
          ${art.journal ? `<span>${escapeHtml(art.journal)}</span>` : ""}
          ${art.doi ? `<span>DOI: ${escapeHtml(art.doi)}</span>` : ""}
        </div>

        <p class="art-abstract">${absHtml || "<em>(Abstrak tidak tersedia)</em>"}</p>

        <div class="art-score-bar-row">
          <div class="art-score-track">
            <div class="art-score-fill" style="width:${disp}%; background:${scoreColor(disp)}"></div>
          </div>
          <span class="art-score-breakdown">KW ${sc.keywordScore ?? 0}% • ML ${sc.mlScore ?? 0}%</span>
        </div>

        <div class="art-card-bottom">
          <div class="reason-tags">${tags.join("") || `<span class="rp-match-empty">Tidak ada kata kunci aturan terpicu</span>`}</div>
          <div class="quick-dec-btns" onclick="event.stopPropagation()">
            <button class="qbtn inc ${art.status === "include" ? "active" : ""}" data-decide="include" data-id="${escapeHtml(art.id)}" title="Include (I)">✓ Include</button>
            <button class="qbtn maybe ${art.status === "maybe" ? "active" : ""}" data-decide="maybe" data-id="${escapeHtml(art.id)}" title="Maybe (M)">? Maybe</button>
            <button class="qbtn exc ${art.status === "exclude" ? "active" : ""}" data-decide="exclude" data-id="${escapeHtml(art.id)}" title="Exclude (E)">✕ Exclude</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderFocusCard(art, idx, total) {
    const sc = scoringCache.scoresById[art.id] || {};
    const disp = sc.displayScore ?? 0;
    const titleHtml = highlightText(art.title, sc.matchedIncTerms, sc.matchedExcTerms, ui.highlightEnabled);
    const absHtml = highlightText(art.abstract, sc.matchedIncTerms, sc.matchedExcTerms, ui.highlightEnabled);

    return `
      <div class="focus-card">
        <div class="focus-nav-row">
          <div class="art-badges">
            <span class="status-pill ${art.status}">${statusLabel(art)}</span>
            <span class="score-badge ${scoreClass(disp)}">Relevansi ${disp}%</span>
            <span class="rtag ml">KW ${sc.keywordScore ?? 0}% • ML ${sc.mlScore ?? 0}%</span>
          </div>
          <div class="focus-nav-btns">
            <button class="mini-pill-btn" data-step="-1" ${idx <= 0 ? "disabled" : ""}>← Prev</button>
            <span style="font-size:0.84rem;font-weight:800">${idx + 1} / ${total}</span>
            <button class="mini-pill-btn" data-step="1" ${idx >= total - 1 ? "disabled" : ""}>Next →</button>
          </div>
        </div>

        <h2 class="focus-title">${titleHtml}</h2>
        <div class="focus-meta">
          <strong>${escapeHtml(art.authors || "Penulis tidak diketahui")}</strong>
          ${art.year ? ` • ${art.year}` : ""}
          ${art.journal ? ` • <em>${escapeHtml(art.journal)}</em>` : ""}
          ${art.doi ? ` • DOI: <code>${escapeHtml(art.doi)}</code>` : ""}
        </div>

        <div class="art-score-bar-row">
          <div class="art-score-track" style="height:12px">
            <div class="art-score-fill" style="width:${disp}%; background:${scoreColor(disp)}"></div>
          </div>
        </div>

        <div class="focus-abstract">${absHtml || "<em>(Abstrak tidak tersedia)</em>"}</div>

        <div class="reason-tags" style="margin-bottom:14px">
          ${(sc.matchedIncTerms || []).map((t) => `<span class="rtag inc">✓ ${escapeHtml(t)}</span>`).join("")}
          ${(sc.matchedExcTerms || []).map((t) => `<span class="rtag exc">✕ ${escapeHtml(t)}</span>`).join("")}
        </div>

        <div class="focus-action-dock">
          <button class="dec-big-btn inc ${art.status === "include" ? "active" : ""}" data-decide="include" data-id="${escapeHtml(art.id)}" data-advance="1">
            ✓ Include <kbd>I</kbd>
          </button>
          <button class="dec-big-btn maybe ${art.status === "maybe" ? "active" : ""}" data-decide="maybe" data-id="${escapeHtml(art.id)}" data-advance="1">
            ? Maybe <kbd>M</kbd>
          </button>
          <button class="dec-big-btn exc ${art.status === "exclude" ? "active" : ""}" data-decide="exclude" data-id="${escapeHtml(art.id)}" data-advance="1">
            ✕ Exclude <kbd>E</kbd>
          </button>
        </div>
      </div>
    `;
  }

  function renderInspector(art, indexNum, total) {
    const idxEl = document.getElementById("rp-article-index");
    const box = document.getElementById("inspector-content");
    if (!art) {
      idxEl.textContent = "—";
      box.innerHTML = `<div style="text-align:center;padding:24px 10px">
        <img src="assets/mascot/mascot-think.png" alt="" style="width:96px;margin-bottom:8px"/>
        <p class="rp-match-empty">Pilih artikel di area tengah untuk melihat alasan skor &amp; menulis catatan peneliti.</p>
      </div>`;
      return;
    }

    idxEl.textContent = `#${indexNum} / ${total}`;
    const sc = scoringCache.scoresById[art.id] || {};
    const disp = sc.displayScore ?? 0;
    const mascot = disp >= 65 ? "starry" : disp >= 35 ? "think" : "cry";

    box.innerHTML = `
      <div class="rp-score-hero">
        <img src="assets/mascot/mascot-${mascot}.png" alt="" class="rp-mascot" />
        <div>
          <div class="rp-score-num" style="color:${scoreColor(disp)}">${disp}%</div>
          <div class="rp-score-caption">
            ${sc.recommendation === "include" ? "Rekomendasi: LOLOS (Include)" : sc.recommendation === "exclude" ? "Rekomendasi: TOLAK (Exclude)" : "Rekomendasi: TINJAU (Maybe)"}
          </div>
        </div>
      </div>

      <div class="rp-section">
        <div class="rp-section-title">Keputusan Cepat</div>
        <div class="rp-decision-stack">
          <button class="rp-dec-btn inc ${art.status === "include" ? "active" : ""}" data-decide="include" data-id="${escapeHtml(art.id)}" data-advance="1">✓ Include</button>
          <button class="rp-dec-btn maybe ${art.status === "maybe" ? "active" : ""}" data-decide="maybe" data-id="${escapeHtml(art.id)}" data-advance="1">? Maybe</button>
          <button class="rp-dec-btn exc ${art.status === "exclude" ? "active" : ""}" data-decide="exclude" data-id="${escapeHtml(art.id)}" data-advance="1">✕ Exclude</button>
        </div>
        ${art.status !== "pending" ? `<button class="subtle-link-btn" style="margin-top:2px" data-decide="pending" data-id="${escapeHtml(art.id)}">Reset ke Belum Direview (U)</button>` : ""}
      </div>

      <div class="rp-section">
        <div class="rp-section-title">Rincian Skor Otomatis</div>
        <div class="rp-mini-scores">
          <div class="rp-mini-box">Skor Keyword<strong>${sc.keywordScore ?? 0}%</strong></div>
          <div class="rp-mini-box">ML TF-IDF<strong>${sc.mlScore ?? 0}%</strong></div>
        </div>
      </div>

      <div class="rp-section">
        <div class="rp-section-title" style="color:var(--inc)">Kata Kunci Inklusi Cocok (${(sc.matchedIncTerms || []).length})</div>
        <div class="rp-match-list">
          ${(sc.matchedIncTerms || []).map((t) => `<span class="rtag inc">+ ${escapeHtml(t)}</span>`).join("") || `<span class="rp-match-empty">Tidak ada yang cocok</span>`}
        </div>
      </div>

      <div class="rp-section">
        <div class="rp-section-title" style="color:var(--exc)">Eksklusi Terpicu (${(sc.matchedExcTerms || []).length})</div>
        <div class="rp-match-list">
          ${(sc.matchedExcTerms || []).map((t) => `<span class="rtag exc">− ${escapeHtml(t)}</span>`).join("") || `<span class="rp-match-empty">Aman — tidak ada eksklusi terpicu</span>`}
        </div>
      </div>

      <div class="rp-section">
        <label class="rp-section-title" for="rp-exc-reason" style="display:block">Alasan Eksklusi (PRISMA)</label>
        <input type="text" id="rp-exc-reason" list="exc-reason-presets" value="${escapeHtml(art.exclusionReason || (sc.excReasons?.join("; ") || ""))}" placeholder="Pilih kriteria eksklusi proyek atau ketik alasan..." class="rp-notes-area" style="min-height:auto;padding:7px 10px" />
        <datalist id="exc-reason-presets">
          ${getProjectExclusionCriteria(getActiveProject()).map((c) => `<option value="${escapeHtml(c)}"></option>`).join("")}
        </datalist>
        <div class="rp-match-list" id="rp-exc-chips" style="margin-top:6px">
          ${getProjectExclusionCriteria(getActiveProject()).map((c) =>
            `<button type="button" class="rtag exc ${art.exclusionReason === c ? "active-chip" : ""}" style="border:1px solid var(--exc-border);cursor:pointer" data-pick-exc-reason="${escapeHtml(c)}" title="Klik untuk pakai alasan ini">${escapeHtml(c)}</button>`
          ).join("")}
        </div>
      </div>

      <div class="rp-section">
        <label class="rp-section-title" for="rp-notes" style="display:block">Catatan Peneliti</label>
        <textarea id="rp-notes" class="rp-notes-area" placeholder="Tulis catatan verifikasi, temuan penting, atau alasan keputusan...">${escapeHtml(art.notes || "")}</textarea>
      </div>

      <div class="rp-nav-btns">
        <button class="mini-pill-btn" data-step="-1">← Sebelumnya</button>
        <button class="mini-pill-btn" data-step="1">Berikutnya →</button>
      </div>
    `;

    // Live bind notes & reason
    const notesEl = document.getElementById("rp-notes");
    notesEl.addEventListener("input", () => {
      art.notes = notesEl.value;
      saveState();
    });
    const reasonEl = document.getElementById("rp-exc-reason");
    reasonEl.addEventListener("input", () => {
      art.exclusionReason = reasonEl.value;
      saveState();
    });
    const chipsWrap = document.getElementById("rp-exc-chips");
    if (chipsWrap) {
      chipsWrap.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-pick-exc-reason]");
        if (!btn) return;
        const val = btn.dataset.pickExcReason;
        art.exclusionReason = val;
        reasonEl.value = val;
        saveState();
        chipsWrap.querySelectorAll("[data-pick-exc-reason]").forEach((b) => {
          b.style.outline = b.dataset.pickExcReason === val ? "2px solid var(--exc)" : "none";
        });
      });
    }
  }

  function getProjectExclusionCriteria(proj) {
    const list = [];
    const seen = new Set();
    const add = (val) => {
      const s = String(val || "").trim();
      if (s && !seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        list.push(s);
      }
    };
    // 1. All exclusion rules defined in this folder/project
    (proj?.rules || []).filter((r) => r.type === "exclude").forEach((r) => {
      add((r.reason && r.reason.trim()) ? r.reason.trim() : r.query);
    });
    // 2. Any exclusion reasons already used on articles in this folder/project
    (proj?.articles || []).forEach((a) => {
      if (a.status === "exclude" && a.exclusionReason) add(a.exclusionReason);
    });
    // 3. Fallback general reason if project has no exclusion rules yet
    if (!list.length) add("Tidak memenuhi kriteria inklusi");
    return list;
  }

  /* -------- DECIDE & ACTIVE LEARNING RE-RANK -------- */
  function decideArticle(articleId, status, advance) {
    const proj = getActiveProject();
    const filteredBefore = getFilteredArticles();
    const prevIdx = filteredBefore.findIndex((a) => a.id === articleId);
    const art = proj.articles.find((a) => a.id === articleId);
    if (!art) return;

    art.status = status;
    art.decisionSource = status === "pending" ? "none" : "manual";
    if (status === "exclude" && !art.exclusionReason) {
      const matchedReasons = scoringCache.scoresById[art.id]?.excReasons || [];
      if (matchedReasons.length > 0) {
        art.exclusionReason = matchedReasons.join("; ");
      } else {
        const projCriteria = getProjectExclusionCriteria(proj);
        if (projCriteria.length > 0) art.exclusionReason = projCriteria[0];
      }
    }

    // Check active learning retrain
    const willRerank = status === "include" || status === "exclude";
    recomputeScores(willRerank);
    saveState();

    // Advance only to remaining pending articles; if all done, stop screening & show completion!
    let justFinishedAll = false;
    if (advance && status !== "pending") {
      const filteredAfter = getFilteredArticles();
      const nextPending = filteredAfter.find((a) => a.id !== articleId && a.status === "pending");
      if (nextPending) {
        ui.selectedId = nextPending.id;
      } else {
        const projPending = (proj.articles || []).some((a) => a.status === "pending");
        if (!projPending && (proj.articles || []).length > 0) {
          justFinishedAll = true;
          ui.reviewingCompleted = false;
        }
      }
    }

    renderScreeningView();
    if (justFinishedAll) {
      showToast("🎉 Screening selesai! Semua artikel sudah ditinjau.", "inc", "jump");
    } else if (status === "include") {
      showToast("Ditandai Include! Active Learning memperbarui prioritas.", "inc");
    } else if (status === "exclude") {
      showToast("Ditandai Exclude! Model TF-IDF mempelajari pola penolakan.", "exc");
    } else if (status === "maybe") {
      showToast("Ditandai Maybe untuk ditinjau ulang.", "maybe");
    } else {
      showToast("Status dikembalikan ke Belum Direview.", "info");
    }
  }

  function stepSelection(delta) {
    const list = getFilteredArticles();
    if (!list.length) return;
    const idx = list.findIndex((a) => a.id === ui.selectedId);
    const next = Math.max(0, Math.min(list.length - 1, (idx >= 0 ? idx : 0) + delta));
    ui.selectedId = list[next].id;
    renderScreeningView();
    if (ui.viewMode === "cards") {
      const card = document.querySelector(`[data-select-article="${CSS.escape(ui.selectedId)}"]`);
      if (card) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function applyAutoThresholds() {
    const proj = getActiveProject();
    let incAdded = 0, excAdded = 0;
    proj.articles.forEach((art) => {
      if (art.decisionSource === "manual") return;
      const sc = scoringCache.scoresById[art.id];
      if (!sc) return;
      if (sc.recommendation === "include") {
        art.status = "include";
        art.decisionSource = "auto";
        incAdded++;
      } else if (sc.recommendation === "exclude") {
        art.status = "exclude";
        art.decisionSource = "auto";
        if (!art.exclusionReason && sc.excReasons?.[0]) art.exclusionReason = sc.excReasons[0];
        excAdded++;
      } else if (art.decisionSource === "auto") {
        art.status = "pending";
        art.decisionSource = "none";
      }
    });
    recomputeScores(false);
    saveState();
    renderScreeningView();
    showToast(`Auto-Tag selesai: ${incAdded} Auto-Include, ${excAdded} Auto-Exclude!`, "inc", "jump");
  }

  /* -------- ANALYTICS & PRISMA RENDER -------- */
  function renderAnalytics() {
    const proj = getActiveProject();
    const st = computeProjectStats(proj);

    document.getElementById("analytics-kpis").innerHTML = `
      <div class="kpi-card indigo"><div class="kpi-label">Total Artikel</div><div class="kpi-val">${st.total}</div><div class="kpi-sub">Duplikat dihapus: ${st.duplicatesRemoved}</div></div>
      <div class="kpi-card"><div class="kpi-label">Sudah Direview</div><div class="kpi-val">${st.reviewed}</div><div class="kpi-sub">${st.total ? Math.round((st.reviewed / st.total) * 100) : 0}% selesai</div></div>
      <div class="kpi-card inc"><div class="kpi-label">Lolos (Include)</div><div class="kpi-val">${st.included}</div><div class="kpi-sub">Manual ${st.manualInc} • Auto ${st.autoInc}</div></div>
      <div class="kpi-card exc"><div class="kpi-label">Ditolak (Exclude)</div><div class="kpi-val">${st.excluded}</div><div class="kpi-sub">Manual ${st.manualExc} • Auto ${st.autoExc}</div></div>
      <div class="kpi-card maybe"><div class="kpi-label">Maybe / Sisa</div><div class="kpi-val">${st.maybe + st.pending}</div><div class="kpi-sub">Maybe ${st.maybe} • Antrian ${st.pending}</div></div>
    `;

    window.LupiCharts.renderProgressDonut(document.getElementById("chart-progress-donut"), st);
    window.LupiCharts.renderScoreDistribution(document.getElementById("chart-score-dist"), proj.articles, scoringCache.scoresById);
    window.LupiCharts.renderTopKeywords(document.getElementById("chart-top-keywords"), scoringCache.topCorpusKeywords);
    window.LupiCharts.renderYearsChart(document.getElementById("chart-years"), proj.articles, scoringCache.scoresById);
  }

  function renderPrisma() {
    const proj = getActiveProject();
    const st = computeProjectStats(proj);
    window.LupiCharts.renderPrismaDiagram(document.getElementById("prisma-diagram-wrap"), st);

    const reasonsWrap = document.getElementById("prisma-reasons-summary");
    if (!st.reasonCounts.length) {
      reasonsWrap.innerHTML = `<div class="reason-stat-card" style="border-left-color:var(--primary)">
        <strong style="color:var(--primary)">0</strong>
        <div>Belum ada artikel ditolak. Klik <b>Auto-Tag</b> atau review manual di tab Screening.</div>
      </div>`;
    } else {
      reasonsWrap.innerHTML = st.reasonCounts.map((r) => `
        <div class="reason-stat-card">
          <strong>${r.count} artikel</strong>
          <div>${escapeHtml(r.reason)}</div>
        </div>`).join("");
    }
  }

  /* -------- PROJECT FOLDER MANAGER -------- */
  function quickFolderStats(proj) {
    const arts = proj.articles || [];
    let inc = 0, exc = 0, maybe = 0, pend = 0;
    arts.forEach((a) => {
      if (a.status === "include") inc++;
      else if (a.status === "exclude") exc++;
      else if (a.status === "maybe") maybe++;
      else pend++;
    });
    const total = arts.length;
    const reviewed = total - pend;
    return { total, reviewed, inc, exc, maybe, pend, pct: total ? Math.round((reviewed / total) * 100) : 0 };
  }

  function folderMascot(st) {
    if (st.total === 0) return "sit";
    if (st.pend === 0) return "jump";
    if (st.reviewed > 0) return "thumbsup";
    return "read";
  }

  function renderProjectsView() {
    const grid = document.getElementById("folders-grid");
    const countLbl = document.getElementById("folders-count-label");
    if (!grid) return;

    const q = (ui.folderSearch || "").trim().toLowerCase();
    const list = state.projects.filter((p) => {
      if (!q) return true;
      const filesText = (p.sourceFiles || []).map((f) => f.filename).join(" ");
      return [p.name, p.description, filesText].join(" ").toLowerCase().includes(q);
    });

    if (countLbl) countLbl.textContent = `${list.length} / ${state.projects.length} folder proyek`;

    const cardsHtml = list.map((p) => {
      const st = quickFolderStats(p);
      const isAct = p.id === state.activeProjectId;
      const color = p.color || "orange";
      const fileChips = (p.sourceFiles || []).slice(0, 3).map((f) =>
        `<span class="file-chip" title="${escapeHtml(f.filename)} (${f.count || 0} artikel)">📄 ${escapeHtml(f.filename)}</span>`
      ).join("") + ((p.sourceFiles || []).length > 3 ? `<span class="file-chip">+${p.sourceFiles.length - 3} file</span>` : "");

      const catMeta = getCategoryMeta(p.keywordCategory || "custom");
      const incCount = (p.rules || []).filter((r) => r.type === "include" && r.enabled).length;
      const excCount = (p.rules || []).filter((r) => r.type === "exclude" && r.enabled).length;

      return `
        <article class="folder-card fc-${color} ${isAct ? "active-folder" : ""}">
          <div class="folder-tab">📁 ${isAct ? "AKTIF" : "PROYEK"}</div>
          <div class="folder-head">
            <div class="folder-title-wrap">
              <h3 class="folder-name">${escapeHtml(p.name)}</h3>
              <p class="folder-desc">${escapeHtml(p.description || "Folder proyek literature review")}</p>
            </div>
            <img src="assets/mascot/mascot-${folderMascot(st)}.png" alt="" class="folder-mascot-thumb" />
          </div>

          <div class="folder-kw-badge" title="Kategori kata kunci dasar untuk analisis otomatis di Screening">
            <div class="folder-kw-badge-left">
              <span>🏷 ${escapeHtml(catMeta.shortLabel || catMeta.label)}</span>
            </div>
            <span class="folder-kw-counts">${incCount} In • ${excCount} Ex</span>
          </div>

          <div class="folder-files">
            ${fileChips || `<span class="file-chip" style="opacity:0.7">Belum ada file diunggah</span>`}
          </div>

          <div class="folder-stats-row">
            <span><strong>${st.total}</strong> artikel</span>
            <span style="color:var(--inc)">● ${st.inc} In</span>
            <span style="color:var(--maybe)">● ${st.maybe} Mb</span>
            <span style="color:var(--exc)">● ${st.exc} Ex</span>
            <span style="color:var(--ink-muted)">● ${st.pend} Sisa</span>
          </div>

          <div class="folder-progress-wrap">
            <div class="progress-track"><div class="progress-fill" style="width:${st.pct}%"></div></div>
            <span class="folder-pct">${st.pct}%</span>
          </div>

          <div class="folder-actions">
            <button class="pill-btn ${isAct ? "pill-indigo" : "pill-dark"}" style="padding:6px 12px;font-size:0.78rem" data-open-folder="${escapeHtml(p.id)}">
              ${isAct ? "Lanjut Screening →" : "Buka Folder"}
            </button>
            <div class="folder-icon-btns">
              <button class="tiny-icon-btn" data-edit-keywords="${escapeHtml(p.id)}" title="Atur kategori & kata kunci otomatis folder ini">🏷</button>
              <button class="tiny-icon-btn" data-upload-to-folder="${escapeHtml(p.id)}" title="Unggah file ke folder ini">↑</button>
              <button class="tiny-icon-btn" data-rename-folder="${escapeHtml(p.id)}" title="Ubah nama & warna folder">✎</button>
              <button class="tiny-icon-btn" data-delete-folder="${escapeHtml(p.id)}" title="Hapus folder proyek" ${state.projects.length <= 1 ? "disabled style='opacity:0.35'" : ""}>🗑</button>
            </div>
          </div>
        </article>
      `;
    }).join("");

    const addCard = `
      <div class="folder-create-card" id="card-create-new-folder" role="button" tabindex="0">
        <div class="folder-create-plus">＋</div>
        <strong style="font-family:var(--font-display);font-size:1.05rem">Buat Folder Proyek Baru</strong>
        <span style="font-size:0.8rem;color:var(--ink-muted)">Pisahkan tiap topik review atau file bibliografi</span>
      </div>`;

    grid.innerHTML = cardsHtml + addCard;

    const createCardEl = document.getElementById("card-create-new-folder");
    if (createCardEl) {
      createCardEl.addEventListener("click", () => openFolderModal(null));
    }
  }

  function renderImportFolderPreview() {
    const el = document.getElementById("import-folder-preview");
    if (!el) return;
    const activeLbl = document.getElementById("import-active-folder-label");
    if (activeLbl) activeLbl.textContent = getActiveProject().name;

    const items = state.projects.slice(0, 6).map((p) => {
      const col = COLOR_HEX[p.color || "orange"] || "#EA580C";
      const isAct = p.id === state.activeProjectId;
      return `
        <div class="ifp-item ${isAct ? "active" : ""}" data-open-folder="${escapeHtml(p.id)}" title="Klik untuk membuka folder proyek ini">
          <div class="ifp-left">
            <span class="ifp-dot" style="background:${col}"></span>
            <span>${escapeHtml(p.name)}</span>
          </div>
          <small style="font-weight:800;color:var(--ink-muted);white-space:nowrap">${(p.articles || []).length} art</small>
        </div>`;
    }).join("");

    el.innerHTML = `
      <div class="ifp-head">
        <span>📁 Folder Proyek (${state.projects.length})</span>
        <button class="subtle-link-btn" style="margin:0" data-nav="projects">Kelola semua →</button>
      </div>
      <div class="ifp-list">${items}</div>
    `;
  }

  function setPickerColor(pickerId, color) {
    const wrap = document.getElementById(pickerId);
    if (!wrap) return;
    wrap.querySelectorAll(".cdot").forEach((b) => {
      b.classList.toggle("active", b.dataset.color === color);
    });
  }

  function openFolderModal(projectId) {
    ui.editingProjectId = projectId || null;
    const titleEl = document.getElementById("modal-project-title");
    const nameEl = document.getElementById("np-name");
    const descEl = document.getElementById("np-desc");
    const btnEl = document.getElementById("btn-create-project");

    if (projectId) {
      const p = state.projects.find((x) => x.id === projectId);
      if (!p) return;
      titleEl.textContent = "Ubah Folder Proyek";
      nameEl.value = p.name;
      descEl.value = p.description || "";
      ui.modalColor = p.color || "orange";
      document.getElementById("np-kw-category").value = p.keywordCategory || "custom";
      btnEl.textContent = "Simpan Perubahan";
    } else {
      titleEl.textContent = "Buat Folder Proyek Baru";
      nameEl.value = "";
      descEl.value = "";
      ui.modalColor = FOLDER_COLORS[state.projects.length % FOLDER_COLORS.length];
      document.getElementById("np-kw-category").value = getActiveProject().keywordCategory || "ai-slr";
      btnEl.textContent = "Buat Folder";
    }
    updateCategoryHint("np-kw-category", "np-kw-cat-hint");
    setPickerColor("modal-color-picker", ui.modalColor);
    document.getElementById("modal-new-project").classList.remove("hidden");
    setTimeout(() => nameEl.focus(), 40);
  }

  /* -------- PER-PROJECT KEYWORD CATEGORY & RULES MODAL -------- */
  function openProjectKeywordsModal(projectId) {
    const p = state.projects.find((x) => x.id === projectId);
    if (!p) return;
    ui.kwModalProjectId = projectId;
    document.getElementById("mpk-title").textContent = `Kata Kunci: ${p.name}`;
    document.getElementById("mpk-subtitle").textContent = `Kategori ini menjadi dasar analisis otomatis & auto-highlight untuk ${(p.articles || []).length} artikel di folder ini.`;
    document.getElementById("mpk-category-select").value = p.keywordCategory || "custom";
    updateCategoryHint("mpk-category-select", "mpk-cat-hint");
    renderProjectKeywordsModal();
    document.getElementById("modal-project-keywords").classList.remove("hidden");
  }

  function renderProjectKeywordsModal() {
    const p = state.projects.find((x) => x.id === ui.kwModalProjectId);
    if (!p) return;
    const incRules = (p.rules || []).filter((r) => r.type === "include");
    const excRules = (p.rules || []).filter((r) => r.type === "exclude");
    document.getElementById("mpk-inc-count").textContent = incRules.length;
    document.getElementById("mpk-exc-count").textContent = excRules.length;

    const renderChip = (r) => `
      <div class="rule-chip ${r.type === "include" ? "inc" : "exc"} ${r.enabled ? "" : "disabled"}">
        <div class="rule-chip-body" data-mpk-toggle="${escapeHtml(r.id)}" title="Klik untuk aktif/nonaktifkan">
          <div class="rule-chip-query">${escapeHtml(r.query)}</div>
          <div class="rule-chip-meta">Bobot ${r.weight}/5 • ${r.scope === "title" ? "Judul" : r.scope === "abstract" ? "Abstrak" : "Judul+Abstrak"}${r.reason ? " • " + escapeHtml(r.reason) : ""}</div>
        </div>
        <button class="rule-del-btn" data-mpk-delete="${escapeHtml(r.id)}" title="Hapus aturan">✕</button>
      </div>`;

    document.getElementById("mpk-inc-list").innerHTML = incRules.map(renderChip).join("") || `<div class="rp-match-empty">Belum ada kata kunci inklusi.</div>`;
    document.getElementById("mpk-exc-list").innerHTML = excRules.map(renderChip).join("") || `<div class="rp-match-empty">Belum ada kata kunci eksklusi.</div>`;
  }

  function deleteFolder(projectId) {
    if (state.projects.length <= 1) {
      showToast("Minimal harus ada 1 folder proyek tersisa.", "maybe", "think");
      return;
    }
    const p = state.projects.find((x) => x.id === projectId);
    if (!p) return;
    if (!confirm(`Hapus folder proyek "${p.name}" beserta ${p.articles.length} artikel di dalamnya?`)) return;
    state.projects = state.projects.filter((x) => x.id !== projectId);
    if (state.activeProjectId === projectId) {
      state.activeProjectId = state.projects[0].id;
      ui.selectedId = null;
    }
    recomputeScores(false);
    saveState();
    renderProjectsView();
    renderProjectSwitcher();
    renderImportFolderPreview();
    renderHomeStats();
    showToast(`Folder "${p.name}" berhasil dihapus.`, "exc", "cry");
  }

  /* -------- IMPORT & DEDUPLICATION (MULTI-FILE + AUTO FOLDER!) -------- */
  function showImportReport(html) {
    const el = document.getElementById("import-report");
    el.innerHTML = html;
    el.classList.remove("hidden");
  }

  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file, "UTF-8");
    });
  }

  function makeNewFolderProject(name, desc, color, keywordCategory) {
    const template = getActiveProject();
    const catId = keywordCategory || template.keywordCategory || "ai-slr";
    return {
      id: "proj-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5),
      name,
      description: desc || "",
      color: color || FOLDER_COLORS[state.projects.length % FOLDER_COLORS.length],
      keywordCategory: catId,
      createdAt: new Date().toISOString(),
      initialCount: 0,
      duplicatesRemoved: 0,
      duplicateLog: [],
      sourceFiles: [],
      thresholds: clone(template.thresholds),
      rules: catId === template.keywordCategory ? clone(template.rules) : cloneCategoryRules(catId),
      articles: [],
    };
  }

  async function handleImportedFiles(fileList) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;

    const dedupOn = document.getElementById("opt-dedup-enable").checked;
    const thresh = (Number(document.getElementById("dedup-thresh-slider").value) || 85) / 100;
    const mode = document.querySelector('input[name="import-mode"]:checked')?.value || "folder_per_file";
    const importCatId = document.getElementById("import-kw-category")?.value || "ai-slr";

    let totalParsed = 0;
    let totalRemoved = 0;
    const createdFolders = [];
    const removedPreview = [];
    const errors = [];

    if (mode === "folder_per_file") {
      // Create 1 dedicated Project Folder per uploaded file!
      for (const file of files) {
        try {
          const content = await readFileAsText(file);
          const parsed = window.LupiParsers.parseFile(file.name, content);
          if (!parsed.records.length) {
            errors.push(file.name + " (tidak ada artikel valid)");
            continue;
          }
          const folderName = file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim() || file.name;
          const folder = makeNewFolderProject(
            folderName,
            `Folder otomatis dari file ${file.name} (${parsed.format})`,
            FOLDER_COLORS[state.projects.length % FOLDER_COLORS.length],
            importCatId
          );
          folder.initialCount = parsed.records.length;

          let kept = parsed.records;
          let removed = [];
          if (dedupOn) {
            const res = window.LupiParsers.deduplicate(parsed.records, thresh);
            kept = res.kept;
            removed = res.removed;
          }
          folder.articles = kept;
          folder.duplicatesRemoved = removed.length;
          folder.duplicateLog = removed;
          folder.sourceFiles.push({
            filename: file.name,
            format: parsed.format,
            count: parsed.records.length,
            duplicatesRemoved: removed.length,
            uploadedAt: new Date().toISOString(),
          });

          state.projects.push(folder);
          state.activeProjectId = folder.id;
          createdFolders.push(folder);
          totalParsed += parsed.records.length;
          totalRemoved += removed.length;
          removedPreview.push(...removed);
        } catch (err) {
          errors.push(file.name + " (gagal dibaca)");
        }
      }
    } else {
      // Either "new" (1 custom-named folder for all files) OR "append" (active folder)
      let targetProj = getActiveProject();
      if (mode === "new") {
        const customName = document.getElementById("import-custom-folder-name").value.trim()
          || files[0].name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ");
        targetProj = makeNewFolderProject(
          customName,
          `Gabungan ${files.length} file bibliografi`,
          ui.importColor,
          importCatId
        );
        state.projects.push(targetProj);
        state.activeProjectId = targetProj.id;
        createdFolders.push(targetProj);
      }

      let batchRecords = [];
      for (const file of files) {
        try {
          const content = await readFileAsText(file);
          const parsed = window.LupiParsers.parseFile(file.name, content);
          if (!parsed.records.length) {
            errors.push(file.name + " (tidak ada artikel valid)");
            continue;
          }
          totalParsed += parsed.records.length;
          batchRecords.push(...parsed.records);
          targetProj.sourceFiles.push({
            filename: file.name,
            format: parsed.format,
            count: parsed.records.length,
            uploadedAt: new Date().toISOString(),
          });
        } catch (err) {
          errors.push(file.name + " (gagal dibaca)");
        }
      }

      if (batchRecords.length > 0) {
        targetProj.initialCount = (targetProj.initialCount || targetProj.articles.length) + batchRecords.length;
        const combined = [...targetProj.articles, ...batchRecords];
        if (dedupOn) {
          const res = window.LupiParsers.deduplicate(combined, thresh);
          targetProj.articles = res.kept;
          targetProj.duplicatesRemoved = (targetProj.duplicatesRemoved || 0) + res.removed.length;
          targetProj.duplicateLog = [...(targetProj.duplicateLog || []), ...res.removed];
          totalRemoved = res.removed.length;
          removedPreview.push(...res.removed);
        } else {
          targetProj.articles = combined;
        }
      }
      document.getElementById("import-custom-folder-name").value = "";
    }

    if (totalParsed === 0) {
      showToast("Tidak ditemukan artikel valid pada file yang dipilih.", "exc", "cry");
      return;
    }

    ui.selectedId = null;
    recomputeScores(false);
    await saveState();
    renderProjectSwitcher();
    renderImportFolderPreview();
    renderHomeStats();

    const folderSummaryHtml = createdFolders.length
      ? `<div style="margin-top:8px"><strong>📁 ${createdFolders.length} Folder Proyek Baru Dibuat:</strong>
          <ul class="dup-list">${createdFolders.map((f) => `<li><b>${escapeHtml(f.name)}</b> — ${f.articles.length} artikel unik (${f.duplicatesRemoved} duplikat dihapus)</li>`).join("")}</ul>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            <button class="pill-btn pill-dark" style="padding:5px 12px;font-size:0.78rem" data-nav="projects">Lihat Semua Folder</button>
            <button class="pill-btn pill-indigo" style="padding:5px 12px;font-size:0.78rem" data-nav="screening">Mulai Screening →</button>
          </div>
        </div>`
      : `<div style="margin-top:6px">Digabung ke folder aktif: <strong>${escapeHtml(getActiveProject().name)}</strong> (${getActiveProject().articles.length} artikel)</div>`;

    showImportReport(`
      <h4>✓ Berhasil Impor ${files.length} File</h4>
      <div>Total artikel dibaca: <strong>${totalParsed}</strong> • Duplikat dihapus: <strong>${totalRemoved}</strong></div>
      ${folderSummaryHtml}
      ${errors.length ? `<div style="margin-top:6px;color:var(--exc);font-size:0.78rem">Dilewati: ${escapeHtml(errors.join(", "))}</div>` : ""}
      ${removedPreview.length && !createdFolders.length ? `<ul class="dup-list">${removedPreview.slice(0, 6).map((d) => `<li><b>${escapeHtml(d.title)}</b> — ${escapeHtml(d.reason)}</li>`).join("")}</ul>` : ""}
    `);

    showToast(
      createdFolders.length
        ? `${createdFolders.length} folder proyek dibuat! (${totalParsed} artikel, ${totalRemoved} duplikat dihapus)`
        : `Impor berhasil! ${totalParsed} dibaca, ${totalRemoved} duplikat dihapus.`,
      "inc",
      "jump"
    );
  }

  function runDedupOnActiveProject() {
    const proj = getActiveProject();
    const thresh = (Number(document.getElementById("dedup-thresh-slider").value) || 85) / 100;
    const before = proj.articles.length;
    const res = window.LupiParsers.deduplicate(proj.articles, thresh);
    proj.articles = res.kept;
    proj.duplicatesRemoved = (proj.duplicatesRemoved || 0) + res.removed.length;
    proj.duplicateLog = [...(proj.duplicateLog || []), ...res.removed];
    recomputeScores(false);
    saveState();
    renderScreeningView();
    renderHomeStats();

    showImportReport(`
      <h4>${res.removed.length ? "✓ Duplikat Berhasil Dibersihkan!" : "✓ Tidak Ada Duplikat Ditemukan"}</h4>
      <div>Sebelum: <strong>${before}</strong> • Dihapus: <strong>${res.removed.length}</strong> • Artikel unik tersisa: <strong>${proj.articles.length}</strong></div>
      ${res.removed.length ? `<ul class="dup-list">${res.removed.map((d) => `<li><b>${escapeHtml(d.title)}</b><br/><small>${escapeHtml(d.reason)}</small></li>`).join("")}</ul>` : ""}
    `);
    showToast(res.removed.length ? `${res.removed.length} artikel duplikat dihapus!` : "Proyek sudah bersih dari duplikat!", res.removed.length ? "inc" : "info", res.removed.length ? "thumbsup" : "flower");
  }

  function resetDemoData() {
    const fresh = normalizeProject(clone(window.LupiSampleData.defaultProject), 0);
    const idx = state.projects.findIndex((p) => p.id === fresh.id);
    if (idx >= 0) state.projects[idx] = fresh;
    else state.projects.unshift(fresh);
    state.activeProjectId = fresh.id;
    ui.selectedId = null;
    recomputeScores(false);
    saveState();
    renderScreeningView();
    renderProjectsView();
    renderImportFolderPreview();
    renderHomeStats();
    showToast("Dataset sampel (20 artikel, termasuk 2 duplikat) dimuat ulang!", "info", "wave");
  }

  /* -------- EXPORTS -------- */
  function handleExport(format) {
    const proj = getActiveProject();
    if (format === "csv") {
      window.LupiExporters.exportCSV(proj, scoringCache.scoresById);
      showToast("Berhasil mengekspor file .CSV!", "inc", "jump");
    } else if (format === "xlsx") {
      window.LupiExporters.exportXLSX(proj, scoringCache.scoresById);
      showToast("Berhasil mengekspor file .XLSX (Excel)!", "inc", "jump");
    } else if (format === "ris") {
      window.LupiExporters.exportRIS(proj, scoringCache.scoresById);
      showToast("Berhasil mengekspor file .RIS (Zotero/Mendeley)!", "inc", "jump");
    }
    document.getElementById("export-dropdown").classList.remove("open");
  }

  /* -------- WIRE EVENTS -------- */
  function bindEvents() {
    // Global nav & flush IndexedDB before following <a href="*.html"> links
    document.body.addEventListener("click", (e) => {
      const linkEl = e.target.closest('a[href$=".html"]');
      if (linkEl && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        const href = linkEl.getAttribute("href");
        if (href) {
          e.preventDefault();
          Promise.resolve(pendingSavePromise).then(() => saveState()).then(() => {
            window.location.href = href;
          });
          return;
        }
      }

      const navBtn = e.target.closest("[data-nav]");
      if (navBtn) {
        navigate(navBtn.dataset.nav);
        return;
      }

      const openFolderBtn = e.target.closest("[data-open-folder]");
      if (openFolderBtn) {
        state.activeProjectId = openFolderBtn.dataset.openFolder;
        ui.selectedId = null;
        recomputeScores(false);
        saveState();
        navigate("screening");
        return;
      }

      const uploadToFolderBtn = e.target.closest("[data-upload-to-folder]");
      if (uploadToFolderBtn) {
        state.activeProjectId = uploadToFolderBtn.dataset.uploadToFolder;
        saveState();
        const appendRadio = document.querySelector('input[name="import-mode"][value="append"]');
        if (appendRadio) {
          appendRadio.checked = true;
          document.getElementById("custom-folder-fields").classList.add("hidden");
        }
        recomputeScores(false);
        navigate("import");
        return;
      }

      const renameFolderBtn = e.target.closest("[data-rename-folder]");
      if (renameFolderBtn) {
        openFolderModal(renameFolderBtn.dataset.renameFolder);
        return;
      }

      const editKwBtn = e.target.closest("[data-edit-keywords]");
      if (editKwBtn) {
        openProjectKeywordsModal(editKwBtn.dataset.editKeywords);
        return;
      }

      const mpkToggle = e.target.closest("[data-mpk-toggle]");
      if (mpkToggle) {
        const p = state.projects.find((x) => x.id === ui.kwModalProjectId);
        const r = p?.rules?.find((x) => x.id === mpkToggle.dataset.mpkToggle);
        if (r) {
          r.enabled = !r.enabled;
          if (p.id === state.activeProjectId) recomputeScores(false);
          saveState();
          renderProjectKeywordsModal();
          renderProjectsView();
        }
        return;
      }

      const mpkDel = e.target.closest("[data-mpk-delete]");
      if (mpkDel) {
        const p = state.projects.find((x) => x.id === ui.kwModalProjectId);
        if (p) {
          p.rules = (p.rules || []).filter((x) => x.id !== mpkDel.dataset.mpkDelete);
          if (p.id === state.activeProjectId) recomputeScores(false);
          saveState();
          renderProjectKeywordsModal();
          renderProjectsView();
        }
        return;
      }

      const delFolderBtn = e.target.closest("[data-delete-folder]");
      if (delFolderBtn) {
        deleteFolder(delFolderBtn.dataset.deleteFolder);
        return;
      }

      const expBtn = e.target.closest("[data-export]");
      if (expBtn) {
        handleExport(expBtn.dataset.export);
        return;
      }

      const closeModal = e.target.closest("[data-close-modal]");
      if (closeModal) {
        document.getElementById(closeModal.dataset.closeModal).classList.add("hidden");
        return;
      }

      const modeBtn = e.target.closest("[data-view-mode]");
      if (modeBtn) {
        ui.viewMode = modeBtn.dataset.viewMode;
        if (ui.viewMode === "focus") ui.reviewingCompleted = false;
        renderScreeningView();
        return;
      }

      const statusPill = e.target.closest("[data-status]");
      if (statusPill) {
        ui.statusFilter = statusPill.dataset.status;
        document.querySelectorAll("#status-filter-pills .fpill").forEach((b) => b.classList.remove("active"));
        statusPill.classList.add("active");
        renderScreeningView();
        return;
      }

      const decBtn = e.target.closest("[data-decide]");
      if (decBtn) {
        decideArticle(decBtn.dataset.id, decBtn.dataset.decide, decBtn.dataset.advance === "1");
        return;
      }

      const stepBtn = e.target.closest("[data-step]");
      if (stepBtn) {
        stepSelection(Number(stepBtn.dataset.step));
        return;
      }

      const artCard = e.target.closest("[data-select-article]");
      if (artCard) {
        ui.selectedId = artCard.dataset.selectArticle;
        if (ui.rightCollapsed) {
          ui.rightCollapsed = false;
          document.getElementById("workspace-grid").classList.remove("right-collapsed");
        }
        renderScreeningView();
        return;
      }

      const toggleRule = e.target.closest("[data-toggle-rule]");
      if (toggleRule) {
        const proj = getActiveProject();
        const r = proj.rules.find((x) => x.id === toggleRule.dataset.toggleRule);
        if (r) {
          r.enabled = !r.enabled;
          recomputeScores(false);
          saveState();
          renderScreeningView();
        }
        return;
      }

      const delRule = e.target.closest("[data-delete-rule]");
      if (delRule) {
        const proj = getActiveProject();
        proj.rules = proj.rules.filter((x) => x.id !== delRule.dataset.deleteRule);
        recomputeScores(false);
        saveState();
        renderScreeningView();
        showToast("Aturan kata kunci dihapus.", "info", "think");
        return;
      }
    });

    // Theme & export dropdown & mobile nav
    on("btn-theme-toggle", "click", toggleTheme);
    on("btn-export-toggle", "click", (e) => {
      e.stopPropagation();
      byId("export-dropdown")?.classList.toggle("open");
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#export-dropdown")) {
        byId("export-dropdown")?.classList.remove("open");
      }
    });
    on("btn-mobile-menu", "click", () => {
      byId("mobile-nav")?.classList.toggle("open");
    });

    // Shortcuts modal
    on("btn-shortcuts", "click", () => {
      byId("modal-shortcuts")?.classList.remove("hidden");
    });

    // Landing showcase controls
    on("btn-scroll-showcase", "click", () => {
      byId("showcase-band")?.scrollIntoView({ behavior: "smooth" });
    });
    on("carousel-prev", "click", () => {
      ui.slideIdx = (ui.slideIdx - 1 + SHOWCASE_SLIDES.length) % SHOWCASE_SLIDES.length;
      renderShowcaseSlide();
    });
    on("carousel-next", "click", () => {
      ui.slideIdx = (ui.slideIdx + 1) % SHOWCASE_SLIDES.length;
      renderShowcaseSlide();
    });
    on("carousel-pause", "click", (e) => {
      ui.carouselPaused = !ui.carouselPaused;
      e.currentTarget.textContent = ui.carouselPaused ? "▶" : "‖";
    });
    on("btn-reset-demo-footer", "click", resetDemoData);

    // Workspace controls
    on("project-select", "change", (e) => {
      state.activeProjectId = e.target.value;
      ui.selectedId = null;
      recomputeScores(false);
      saveState();
      renderScreeningView();
    });

    on("btn-new-project", "click", () => openFolderModal(null));
    on("btn-projects-new-folder", "click", () => openFolderModal(null));
    on("folder-search-input", "input", (e) => {
      ui.folderSearch = e.target.value;
      renderProjectsView();
    });

    // Color pickers
    on("modal-color-picker", "click", (e) => {
      const btn = e.target.closest(".cdot");
      if (!btn) return;
      ui.modalColor = btn.dataset.color;
      setPickerColor("modal-color-picker", ui.modalColor);
    });
    on("import-color-picker", "click", (e) => {
      const btn = e.target.closest(".cdot");
      if (!btn) return;
      ui.importColor = btn.dataset.color;
      setPickerColor("import-color-picker", ui.importColor);
    });

    // Show/hide custom folder input on Import radio change
    document.querySelectorAll('input[name="import-mode"]').forEach((r) => {
      r.addEventListener("change", () => {
        const isNew = document.querySelector('input[name="import-mode"]:checked')?.value === "new";
        byId("custom-folder-fields")?.classList.toggle("hidden", !isNew);
      });
    });

    // Category select hints
    on("import-kw-category", "change", () => updateCategoryHint("import-kw-category", "import-kw-cat-hint"));
    on("np-kw-category", "change", () => updateCategoryHint("np-kw-category", "np-kw-cat-hint"));
    on("mpk-category-select", "change", () => updateCategoryHint("mpk-category-select", "mpk-cat-hint"));

    // Per-project Keyword Category Modal events
    on("mpk-tab-inc", "click", () => {
      ui.mpkRuleType = "include";
      byId("mpk-tab-inc")?.classList.add("active");
      byId("mpk-tab-exc")?.classList.remove("active");
    });
    on("mpk-tab-exc", "click", () => {
      ui.mpkRuleType = "exclude";
      byId("mpk-tab-exc")?.classList.add("active");
      byId("mpk-tab-inc")?.classList.remove("active");
    });
    on("mpk-apply-preset", "click", () => {
      const p = state.projects.find((x) => x.id === ui.kwModalProjectId);
      if (!p) return;
      const catId = byId("mpk-category-select").value;
      p.keywordCategory = catId;
      p.rules = cloneCategoryRules(catId);
      if (p.id === state.activeProjectId) recomputeScores(false);
      saveState();
      renderProjectKeywordsModal();
      renderProjectsView();
      if (ui.activeNav === "screening") renderScreeningView();
      showToast(`Template "${getCategoryMeta(catId).shortLabel}" diterapkan ke folder ${p.name}!`, "inc", "thumbsup");
    });
    on("mpk-btn-add", "click", () => {
      const p = state.projects.find((x) => x.id === ui.kwModalProjectId);
      if (!p) return;
      const q = byId("mpk-new-query").value.trim();
      if (!q) return showToast("Ketik kata kunci atau ekspresi boolean dulu!", "maybe", "think");
      p.rules = p.rules || [];
      p.rules.push({
        id: "r-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 4),
        type: ui.mpkRuleType,
        query: q,
        weight: Number(byId("mpk-new-weight").value) || 3,
        scope: byId("mpk-new-scope").value || "all",
        reason: byId("mpk-new-reason").value.trim(),
        enabled: true,
      });
      byId("mpk-new-query").value = "";
      byId("mpk-new-reason").value = "";
      if (p.id === state.activeProjectId) recomputeScores(false);
      saveState();
      renderProjectKeywordsModal();
      renderProjectsView();
      showToast("Kata kunci ditambahkan ke folder proyek!", ui.mpkRuleType === "include" ? "inc" : "exc", "thumbsup");
    });
    on("mpk-new-query", "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); byId("mpk-btn-add")?.click(); } });
    on("mpk-new-reason", "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); byId("mpk-btn-add")?.click(); } });
    on("mpk-btn-screen", "click", () => {
      if (ui.kwModalProjectId) {
        state.activeProjectId = ui.kwModalProjectId;
        ui.selectedId = null;
        recomputeScores(false);
        saveState();
      }
      byId("modal-project-keywords")?.classList.add("hidden");
      navigate("screening");
    });

    on("btn-create-project", "click", async () => {
      const name = byId("np-name").value.trim();
      if (!name) return showToast("Masukkan nama folder proyek terlebih dahulu!", "maybe", "think");
      const desc = byId("np-desc").value.trim();
      const catId = byId("np-kw-category")?.value || "ai-slr";

      if (ui.editingProjectId) {
        const p = state.projects.find((x) => x.id === ui.editingProjectId);
        if (p) {
          const catChanged = p.keywordCategory !== catId;
          p.name = name;
          p.description = desc;
          p.color = ui.modalColor;
          p.keywordCategory = catId;
          if (catChanged && (!(p.rules || []).length || confirm(`Terapkan juga template kata kunci "${getCategoryMeta(catId).shortLabel}" untuk folder ini?`))) {
            p.rules = cloneCategoryRules(catId);
          }
          if (p.id === state.activeProjectId) recomputeScores(false);
          saveState();
          renderProjectsView();
          if (ui.activeNav === "screening") renderProjectSwitcher();
          renderImportFolderPreview();
          updateGlobalBadges();
          byId("modal-new-project")?.classList.add("hidden");
          showToast(`Folder "${name}" diperbarui!`, "inc", "thumbsup");
        }
        ui.editingProjectId = null;
        return;
      }

      const np = makeNewFolderProject(name, desc, ui.modalColor, catId);
      state.projects.push(np);
      state.activeProjectId = np.id;
      ui.selectedId = null;
      await saveState();
      recomputeScores(false);
      byId("modal-new-project")?.classList.add("hidden");
      showToast(`Folder "${name}" dibuat! Silakan unggah file bibliografi.`, "inc", "flower");
      navigate("import");
    });

    on("btn-ws-autotag", "click", applyAutoThresholds);
    on("btn-run-autoscore", "click", () => {
      recomputeScores(scoringCache.mlActive);
      renderScreeningView();
      showToast("Semua judul & abstrak selesai dianalisis ulang!", "inc", "starry");
    });

    on("btn-toggle-right-panel", "click", () => {
      ui.rightCollapsed = !ui.rightCollapsed;
      byId("workspace-grid")?.classList.toggle("right-collapsed", ui.rightCollapsed);
    });
    on("btn-collapse-right", "click", () => {
      ui.rightCollapsed = true;
      byId("workspace-grid")?.classList.add("right-collapsed");
    });

    on("btn-toggle-left-drawer", "click", () => {
      byId("ws-left-sidebar")?.classList.add("open");
    });
    on("btn-close-left-drawer", "click", () => {
      byId("ws-left-sidebar")?.classList.remove("open");
    });

    // Filters
    on("search-input", "input", (e) => {
      ui.search = e.target.value;
      renderScreeningView();
    });
    on("score-range-min", "input", (e) => {
      ui.minScore = Number(e.target.value);
      const lbl = byId("score-min-val");
      if (lbl) lbl.textContent = ui.minScore + "%";
      renderScreeningView();
    });
    on("filter-year-from", "input", (e) => {
      ui.yearFrom = e.target.value;
      renderScreeningView();
    });
    on("filter-year-to", "input", (e) => {
      ui.yearTo = e.target.value;
      renderScreeningView();
    });
    on("sort-select", "change", (e) => {
      ui.sortBy = e.target.value;
      renderScreeningView();
    });
    on("engine-mode-select", "change", (e) => {
      ui.engineMode = e.target.value;
      recomputeScores(false);
      renderScreeningView();
    });
    on("hybrid-slider", "input", (e) => {
      const val = Number(e.target.value);
      getActiveProject().thresholds.hybridMlWeight = val;
      const lbl = byId("hybrid-weight-label");
      if (lbl) lbl.textContent = val + "% ML";
      recomputeScores(false);
      saveState();
      renderScreeningView();
    });
    on("toggle-highlight", "change", (e) => {
      ui.highlightEnabled = e.target.checked;
      renderScreeningView();
    });

    const resetAllFilters = () => {
      ui.search = "";
      ui.statusFilter = "all";
      ui.minScore = 0;
      ui.yearFrom = "";
      ui.yearTo = "";
      if (byId("search-input")) byId("search-input").value = "";
      if (byId("score-range-min")) byId("score-range-min").value = 0;
      if (byId("score-min-val")) byId("score-min-val").textContent = "0%";
      if (byId("filter-year-from")) byId("filter-year-from").value = "";
      if (byId("filter-year-to")) byId("filter-year-to").value = "";
      document.querySelectorAll("#status-filter-pills .fpill").forEach((b) => b.classList.toggle("active", b.dataset.status === "all"));
      renderScreeningView();
    };
    on("btn-reset-filters", "click", resetAllFilters);
    on("btn-empty-reset", "click", resetAllFilters);

    // Threshold sliders & Auto-Tag
    on("auto-inc-slider", "input", (e) => {
      const v = Number(e.target.value);
      getActiveProject().thresholds.autoInclude = v;
      if (byId("auto-inc-val")) byId("auto-inc-val").textContent = v + "%";
      recomputeScores(false);
      saveState();
    });
    on("auto-exc-slider", "input", (e) => {
      const v = Number(e.target.value);
      getActiveProject().thresholds.autoExclude = v;
      if (byId("auto-exc-val")) byId("auto-exc-val").textContent = v + "%";
      recomputeScores(false);
      saveState();
    });
    on("btn-apply-thresholds", "click", applyAutoThresholds);

    // Add Rule tabs & submit
    on("rtab-include", "click", () => {
      ui.ruleTab = "include";
      byId("rtab-include")?.classList.add("active");
      byId("rtab-exclude")?.classList.remove("active");
    });
    on("rtab-exclude", "click", () => {
      ui.ruleTab = "exclude";
      byId("rtab-exclude")?.classList.add("active");
      byId("rtab-include")?.classList.remove("active");
    });
    const addRuleInstant = () => {
      const queryEl = byId("new-rule-query");
      const reasonEl = byId("new-rule-reason");
      const query = (queryEl?.value || "").trim();
      if (!query) return showToast("Ketik kata kunci atau ekspresi boolean dulu!", "maybe", "think");
      const proj = getActiveProject();
      proj.rules.push({
        id: "r-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 4),
        type: ui.ruleTab,
        query,
        weight: Number(byId("new-rule-weight")?.value) || 3,
        scope: byId("new-rule-scope")?.value || "all",
        reason: (reasonEl?.value || "").trim(),
        enabled: true,
      });
      if (queryEl) queryEl.value = "";
      if (reasonEl) reasonEl.value = "";
      recomputeScores(false);

      // Re-sync any auto-tagged articles immediately while preserving manual decisions
      const hasAutoTagged = (proj.articles || []).some((a) => a.decisionSource === "auto");
      if (hasAutoTagged) {
        proj.articles.forEach((art) => {
          if (art.decisionSource === "manual") return;
          const sc = scoringCache.scoresById[art.id];
          if (!sc) return;
          if (sc.recommendation === "include") {
            art.status = "include";
            art.decisionSource = "auto";
          } else if (sc.recommendation === "exclude") {
            art.status = "exclude";
            art.decisionSource = "auto";
            if (!art.exclusionReason && sc.excReasons?.[0]) art.exclusionReason = sc.excReasons[0];
          } else if (art.decisionSource === "auto") {
            art.status = "pending";
            art.decisionSource = "none";
          }
        });
        recomputeScores(false);
      }

      saveState();
      renderScreeningView();
      showToast(`Kata kunci ${ui.ruleTab === "include" ? "inklusi" : "eksklusi"} diterapkan langsung!`, ui.ruleTab === "include" ? "inc" : "exc", "thumbsup");
    };
    on("btn-add-rule", "click", addRuleInstant);
    on("new-rule-query", "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addRuleInstant(); } });
    on("new-rule-reason", "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addRuleInstant(); } });

    // Import page (multi-file aware!)
    const dz = byId("file-dropzone");
    const fi = byId("file-input");
    on("btn-browse-file", "click", () => fi?.click());
    if (fi) {
      fi.addEventListener("change", (e) => {
        if (e.target.files?.length) handleImportedFiles(e.target.files);
        fi.value = "";
      });
    }
    if (dz) {
      dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
      dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
      dz.addEventListener("drop", (e) => {
        e.preventDefault();
        dz.classList.remove("dragover");
        if (e.dataTransfer.files?.length) handleImportedFiles(e.dataTransfer.files);
      });
    }
    on("dedup-thresh-slider", "input", (e) => {
      if (byId("dedup-thresh-val")) byId("dedup-thresh-val").textContent = e.target.value + "%";
    });
    on("btn-run-dedup-now", "click", runDedupOnActiveProject);
    on("btn-download-sample-ris", "click", () => window.LupiExporters.downloadSampleRIS());
    on("btn-download-sample-csv", "click", () => window.LupiExporters.downloadSampleCSV());
    on("btn-load-demo-project", "click", resetDemoData);

    // PRISMA SVG download
    on("btn-export-prisma-svg", "click", () => {
      window.LupiExporters.exportSvgElement(byId("prisma-svg-el"), "lupiscreen-prisma.svg");
      showToast("Diagram PRISMA (.SVG) berhasil diunduh!", "inc", "flower");
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") {
        if (e.key === "Escape") e.target.blur();
        return;
      }
      if (e.key === "?") {
        document.getElementById("modal-shortcuts").classList.toggle("hidden");
        return;
      }
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop").forEach((m) => m.classList.add("hidden"));
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "d") { toggleTheme(); return; }
      if (ui.activeNav !== "screening") return;

      if (key === "/") {
        e.preventDefault();
        document.getElementById("search-input").focus();
      } else if (key === "i" && ui.selectedId) {
        decideArticle(ui.selectedId, "include", true);
      } else if (key === "e" && ui.selectedId) {
        decideArticle(ui.selectedId, "exclude", true);
      } else if (key === "m" && ui.selectedId) {
        decideArticle(ui.selectedId, "maybe", true);
      } else if (key === "u" && ui.selectedId) {
        decideArticle(ui.selectedId, "pending", false);
      } else if (e.key === "ArrowRight" || key === "j") {
        e.preventDefault();
        stepSelection(1);
      } else if (e.key === "ArrowLeft" || key === "k") {
        e.preventDefault();
        stepSelection(-1);
      } else if (key === "f") {
        ui.viewMode = ui.viewMode === "cards" ? "focus" : "cards";
        renderScreeningView();
      } else if (key === "h") {
        ui.highlightEnabled = !ui.highlightEnabled;
        document.getElementById("toggle-highlight").checked = ui.highlightEnabled;
        renderScreeningView();
      }
    });
  }

  /* -------- INIT -------- */
  async function init() {
    const page = document.body.dataset.page || "home";
    ui.activeNav = page;

    const savedTheme = localStorage.getItem(THEME_KEY) || "light";
    applyTheme(savedTheme);

    state = await loadStateAsync();
    populateCategorySelects();
    recomputeScores(false);

    if (page === "home") {
      renderShowcaseSlide();
      renderHomeStats();
      startCarousel();
    } else if (page === "projects") {
      renderProjectsView();
    } else if (page === "screening") {
      renderScreeningView();
    } else if (page === "import") {
      renderImportFolderPreview();
    } else if (page === "analytics") {
      renderAnalytics();
    } else if (page === "prisma") {
      renderPrisma();
    }

    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
