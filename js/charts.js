/* ==========================================================================
   LupiScreen Custom Theme-Aware SVG Charts & PRISMA 2020 Flow Diagram
   (100% offline-ready, sharp Retina vector graphics, light/dark adaptive)
   ========================================================================== */

(function () {
  function esc(s) {
    return window.LupiEngine.escapeHtml(s);
  }

  function themeColors() {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    return {
      ink: dark ? "#F5F3EE" : "#1E1B18",
      muted: dark ? "#9A95A6" : "#78716C",
      grid: dark ? "#2E2B3E" : "#E5E0D5",
      surface: dark ? "#1E1C28" : "#FFFFFF",
      cream: dark ? "#242130" : "#FFFDF7",
      border: dark ? "#524D69" : "#1E1B18",
      inc: dark ? "#4ADE80" : "#16A34A",
      incSoft: dark ? "#1A3327" : "#DCFCE7",
      exc: dark ? "#F87171" : "#DC2626",
      excSoft: dark ? "#3B1E24" : "#FEE2E2",
      maybe: dark ? "#FBBF24" : "#D97706",
      maybeSoft: dark ? "#3B311A" : "#FEF3C7",
      indigo: dark ? "#818CF8" : "#4338CA",
      indigoSoft: dark ? "#252445" : "#EEF2FF",
      fox: dark ? "#FB923C" : "#EA580C",
      slate: dark ? "#64748B" : "#94A3B8",
    };
  }

  /* -------- 1. PROGRESS DONUT CHART -------- */
  function renderProgressDonut(container, stats) {
    const c = themeColors();
    const segments = [
      { label: "Include (Manual)", val: stats.manualInc, color: c.inc },
      { label: "Auto-Include", val: stats.autoInc, color: "#86EFAC" },
      { label: "Maybe", val: stats.maybe, color: c.maybe },
      { label: "Exclude (Manual)", val: stats.manualExc, color: c.exc },
      { label: "Auto-Exclude", val: stats.autoExc, color: "#FCA5A5" },
      { label: "Belum Direview", val: stats.pending, color: c.slate },
    ];
    const total = Math.max(1, stats.total);
    const radius = 72;
    const cx = 100;
    const cy = 100;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;
    const arcs = segments.filter((s) => s.val > 0).map((s) => {
      const len = (s.val / total) * circumference;
      const arc = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${s.color}" stroke-width="26"
        stroke-dasharray="${len.toFixed(2)} ${(circumference - len).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})">
        <title>${esc(s.label)}: ${s.val} (${Math.round((s.val / total) * 100)}%)</title>
      </circle>`;
      offset += len;
      return arc;
    }).join("");

    const pctDone = Math.round(((stats.total - stats.pending) / total) * 100);

    const legendHtml = segments.map((s) => `
      <div class="dl-row">
        <span class="dl-left"><span class="dl-swatch" style="background:${s.color}"></span>${esc(s.label)}</span>
        <strong>${s.val} <small style="color:${c.muted}">(${Math.round((s.val / total) * 100)}%)</small></strong>
      </div>`).join("");

    container.innerHTML = `
      <div class="donut-layout">
        <svg viewBox="0 0 200 200" width="210" height="210" role="img" aria-label="Donut progres screening">
          <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${c.grid}" stroke-width="26"/>
          ${arcs}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-family="Fredoka, sans-serif" font-size="30" font-weight="700" fill="${c.ink}">${pctDone}%</text>
          <text x="${cx}" y="${cy + 18}" text-anchor="middle" font-size="11" font-weight="700" fill="${c.muted}">SELESAI</text>
        </svg>
        <div class="donut-legend">${legendHtml}</div>
      </div>`;
  }

  /* -------- 2. SCORE DISTRIBUTION HISTOGRAM -------- */
  function renderScoreDistribution(container, articles, scoresById) {
    const c = themeColors();
    const bins = [
      { label: "0–19%", min: 0, max: 19, count: 0, color: c.exc },
      { label: "20–39%", min: 20, max: 39, count: 0, color: "#FB7185" },
      { label: "40–59%", min: 40, max: 59, count: 0, color: c.maybe },
      { label: "60–79%", min: 60, max: 79, count: 0, color: c.indigo },
      { label: "80–100%", min: 80, max: 100, count: 0, color: c.inc },
    ];
    articles.forEach((a) => {
      const sc = scoresById[a.id]?.hybridScore ?? 0;
      const b = bins.find((x) => sc >= x.min && sc <= x.max) || bins[0];
      b.count++;
    });

    const W = 440;
    const H = 225;
    const padL = 34;
    const padB = 34;
    const padT = 24;
    const padR = 16;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(1, ...bins.map((b) => b.count));

    const gridLines = [0, 0.5, 1].map((f) => {
      const y = padT + plotH * (1 - f);
      const val = Math.round(maxVal * f);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${c.grid}" stroke-dasharray="4 4"/>
              <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${c.muted}">${val}</text>`;
    }).join("");

    const bw = plotW / bins.length;
    const bars = bins.map((b, i) => {
      const h = (b.count / maxVal) * plotH;
      const x = padL + i * bw + 12;
      const w = bw - 24;
      const y = padT + plotH - h;
      return `<g>
        <rect x="${x}" y="${y}" width="${w}" height="${Math.max(2, h)}" rx="8" fill="${b.color}" stroke="${c.border}" stroke-width="1.5">
          <title>${b.label}: ${b.count} artikel</title>
        </rect>
        <text x="${x + w / 2}" y="${y - 6}" text-anchor="middle" font-family="Fredoka, sans-serif" font-size="13" font-weight="700" fill="${c.ink}">${b.count}</text>
        <text x="${x + w / 2}" y="${H - 12}" text-anchor="middle" font-size="11" font-weight="700" fill="${c.muted}">${b.label}</text>
      </g>`;
    }).join("");

    container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Distribusi skor relevansi">${gridLines}${bars}</svg>`;
  }

  /* -------- 3. TOP KEYWORDS HORIZONTAL BAR CHART -------- */
  function renderTopKeywords(container, keywords) {
    const c = themeColors();
    if (!keywords || !keywords.length) {
      container.innerHTML = `<p class="muted-text" style="text-align:center">Belum cukup kata kunci untuk ditampilkan.</p>`;
      return;
    }
    const list = keywords.slice(0, 12);
    const maxC = Math.max(1, ...list.map((k) => k.count));
    const rowH = 30;
    const padL = 175;
    const padR = 54;
    const padT = 10;
    const W = 880;
    const H = padT + list.length * rowH + 16;
    const barMaxW = W - padL - padR;

    const bars = list.map((k, i) => {
      const y = padT + i * rowH;
      const bw = Math.max(8, (k.count / maxC) * barMaxW);
      const fill = k.type === "include" ? c.inc : (k.type === "exclude" ? c.exc : c.indigo);
      const tag = k.type === "include" ? "✓ " : (k.type === "exclude" ? "✕ " : "");
      return `<g>
        <text x="${padL - 10}" y="${y + 17}" text-anchor="end" font-size="12" font-weight="700" fill="${c.ink}">${esc(tag + k.term)}</text>
        <rect x="${padL}" y="${y + 4}" width="${barMaxW}" height="18" rx="9" fill="${c.grid}" opacity="0.5"/>
        <rect x="${padL}" y="${y + 4}" width="${bw}" height="18" rx="9" fill="${fill}" stroke="${c.border}" stroke-width="1.2">
          <title>${esc(k.term)}: muncul di ${k.count} artikel</title>
        </rect>
        <text x="${padL + bw + 8}" y="${y + 17}" font-size="12" font-weight="800" fill="${c.ink}">${k.count}</text>
      </g>`;
    }).join("");

    container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Grafik kata kunci teratas">${bars}</svg>`;
  }

  /* -------- 4. PUBLICATION YEARS STACKED CHART -------- */
  function renderYearsChart(container, articles, scoresById) {
    const c = themeColors();
    const map = new Map();
    articles.forEach((a) => {
      const y = a.year || "N/A";
      const cur = map.get(y) || { year: y, inc: 0, exc: 0, other: 0 };
      const st = a.status !== "pending" ? a.status : (scoresById[a.id]?.recommendation || "maybe");
      if (st === "include") cur.inc++;
      else if (st === "exclude") cur.exc++;
      else cur.other++;
      map.set(y, cur);
    });
    const years = Array.from(map.values()).sort((a, b) => String(a.year).localeCompare(String(b.year)));
    if (!years.length) {
      container.innerHTML = `<p class="muted-text" style="text-align:center">Belum ada data tahun publikasi.</p>`;
      return;
    }

    const W = 880;
    const H = 220;
    const padL = 40;
    const padR = 20;
    const padT = 26;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxTotal = Math.max(1, ...years.map((d) => d.inc + d.exc + d.other));
    const slotW = plotW / years.length;
    const bw = Math.min(64, slotW * 0.56);

    const grid = [0, 0.5, 1].map((f) => {
      const y = padT + plotH * (1 - f);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${c.grid}" stroke-dasharray="4 4"/>
              <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${c.muted}">${Math.round(maxTotal * f)}</text>`;
    }).join("");

    const bars = years.map((d, i) => {
      const cx = padL + i * slotW + slotW / 2;
      const x = cx - bw / 2;
      const total = d.inc + d.exc + d.other;
      let curY = padT + plotH;
      const parts = [
        { val: d.inc, color: c.inc, name: "Include" },
        { val: d.other, color: c.maybe, name: "Maybe / Pending" },
        { val: d.exc, color: c.exc, name: "Exclude" },
      ].filter((p) => p.val > 0).map((p) => {
        const h = (p.val / maxTotal) * plotH;
        curY -= h;
        return `<rect x="${x}" y="${curY}" width="${bw}" height="${h}" rx="4" fill="${p.color}" stroke="${c.border}" stroke-width="1.2">
          <title>${d.year} — ${p.name}: ${p.val}</title>
        </rect>`;
      }).join("");
      return `<g>
        ${parts}
        <text x="${cx}" y="${curY - 6}" text-anchor="middle" font-size="12" font-weight="800" fill="${c.ink}">${total}</text>
        <text x="${cx}" y="${H - 12}" text-anchor="middle" font-size="12" font-weight="700" fill="${c.muted}">${esc(d.year)}</text>
      </g>`;
    }).join("");

    container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Distribusi tahun publikasi">
      <g transform="translate(${W - 290}, 10)" font-size="11" font-weight="700" fill="${c.ink}">
        <rect x="0" y="-8" width="10" height="10" rx="2" fill="${c.inc}"/><text x="14" y="1">Include</text>
        <rect x="74" y="-8" width="10" height="10" rx="2" fill="${c.maybe}"/><text x="88" y="1">Maybe/Sisa</text>
        <rect x="172" y="-8" width="10" height="10" rx="2" fill="${c.exc}"/><text x="186" y="1">Exclude</text>
      </g>
      ${grid}${bars}
    </svg>`;
  }

  /* -------- 5. PRISMA 2020 FLOW DIAGRAM (SVG) -------- */
  function renderPrismaDiagram(container, prisma) {
    const c = themeColors();
    const reasonsLines = prisma.reasonCounts.slice(0, 4).map((r, i) =>
      `<text x="536" y="${308 + i * 18}" font-size="11.5" fill="${c.ink}">• ${esc(r.reason.slice(0, 34))}${r.reason.length > 34 ? "…" : ""}: <tspan font-weight="800">${r.count}</tspan></text>`
    ).join("") || `<text x="536" y="308" font-size="11.5" fill="${c.muted}">Belum ada artikel ditolak</text>`;

    const box = (x, y, w, h, fill, stroke, lines, isBoldFirst) => {
      const content = lines.map((l, i) => {
        const weight = (i === 0 && isBoldFirst) ? "800" : (l.bold ? "800" : "600");
        const size = l.size || (i === 0 && isBoldFirst ? 13 : 12);
        const color = l.color || c.ink;
        return `<text x="${x + w / 2}" y="${y + 26 + i * 20}" text-anchor="middle" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(l.text || l)}</text>`;
      }).join("");
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>${content}`;
    };

    const svg = `<svg id="prisma-svg-el" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 540" width="860" height="540" style="font-family:'Plus Jakarta Sans',system-ui,sans-serif">
      <defs>
        <marker id="arrowP" markerWidth="10" markerHeight="10" refX="7" refY="3.5" orient="auto">
          <path d="M0,0 L8,3.5 L0,7 z" fill="${c.border}"/>
        </marker>
      </defs>

      <!-- Phase side labels -->
      <rect x="16" y="34" width="38" height="106" rx="10" fill="${c.indigoSoft}" stroke="${c.indigo}" stroke-width="1.8"/>
      <text x="35" y="87" text-anchor="middle" font-size="11" font-weight="800" fill="${c.indigo}" transform="rotate(-90 35 87)">IDENTIFIKASI</text>

      <rect x="16" y="182" width="38" height="206" rx="10" fill="${c.maybeSoft}" stroke="${c.maybe}" stroke-width="1.8"/>
      <text x="35" y="285" text-anchor="middle" font-size="11" font-weight="800" fill="${c.maybe}" transform="rotate(-90 35 285)">SCREENING</text>

      <rect x="16" y="424" width="38" height="90" rx="10" fill="${c.incSoft}" stroke="${c.inc}" stroke-width="1.8"/>
      <text x="35" y="469" text-anchor="middle" font-size="11" font-weight="800" fill="${c.inc}" transform="rotate(-90 35 469)">TERPILIH</text>

      <!-- Arrows -->
      <line x1="255" y1="136" x2="255" y2="184" stroke="${c.border}" stroke-width="2.2" marker-end="url(#arrowP)"/>
      <line x1="430" y1="86" x2="508" y2="86" stroke="${c.border}" stroke-width="2.2" marker-end="url(#arrowP)"/>

      <line x1="255" y1="286" x2="255" y2="318" stroke="${c.border}" stroke-width="2.2" marker-end="url(#arrowP)"/>
      <line x1="430" y1="236" x2="508" y2="236" stroke="${c.border}" stroke-width="2.2" marker-end="url(#arrowP)"/>
      <line x1="255" y1="398" x2="255" y2="428" stroke="${c.border}" stroke-width="2.2" marker-end="url(#arrowP)"/>

      <!-- 1. Identification -->
      ${box(80, 36, 350, 100, c.cream, c.border, [
        "Rekaman Teridentifikasi (Awal)",
        { text: `n = ${prisma.identified}`, bold: true, size: 18, color: c.indigo },
        { text: "Sumber: Dataset / RIS / CSV / BibTeX / XML", size: 11, color: c.muted },
      ], true)}

      <!-- Duplicates Removed -->
      ${box(516, 36, 320, 100, c.excSoft, c.exc, [
        "Duplikat Dihapus Otomatis",
        { text: `n = ${prisma.duplicatesRemoved}`, bold: true, size: 18, color: c.exc },
        { text: "Berdasarkan DOI & fuzzy title matching", size: 11, color: c.muted },
      ], true)}

      <!-- 2. Records Screened -->
      ${box(80, 190, 350, 96, c.surface, c.border, [
        "Judul & Abstrak Disaring (Screened)",
        { text: `n = ${prisma.screened}`, bold: true, size: 18, color: c.ink },
        { text: `Manual: ${prisma.manualReviewed}  •  Auto/Sisa: ${prisma.screened - prisma.manualReviewed}`, size: 11, color: c.muted },
      ], true)}

      <!-- Records Excluded + Reasons -->
      <rect x="516" y="190" width="320" height="206" rx="14" fill="${c.excSoft}" stroke="${c.exc}" stroke-width="2.2"/>
      <text x="676" y="218" text-anchor="middle" font-size="13" font-weight="800" fill="${c.ink}">Ditolak (Excluded)</text>
      <text x="676" y="244" text-anchor="middle" font-size="19" font-weight="800" fill="${c.exc}">n = ${prisma.excluded}</text>
      <text x="676" y="264" text-anchor="middle" font-size="10.8" font-weight="600" fill="${c.muted}">Manual: ${prisma.manualExc} • Auto-Exclude: ${prisma.autoExc}</text>
      <line x1="536" y1="278" x2="816" y2="278" stroke="${c.exc}" stroke-opacity="0.35"/>
      <text x="536" y="294" font-size="10.5" font-weight="800" fill="${c.exc}">ALASAN UTAMA:</text>
      ${reasonsLines}

      <!-- 3. Maybe / Full-text Assessment -->
      ${box(80, 322, 350, 76, c.maybeSoft, c.maybe, [
        "Perlu Tinjauan Lanjut (Maybe / Pending)",
        { text: `Maybe: n = ${prisma.maybe}  •  Belum Direview: n = ${prisma.pending}`, bold: true, size: 12.5, color: c.maybe },
      ], true)}

      <!-- 4. Included Studies -->
      ${box(80, 434, 350, 82, c.incSoft, c.inc, [
        "Artikel Lolos Screening (Included)",
        { text: `n = ${prisma.included}`, bold: true, size: 20, color: c.inc },
        { text: `Manual: ${prisma.manualInc}  •  Auto-Include: ${prisma.autoInc}`, size: 11, color: c.muted },
      ], true)}

      <!-- Mascot stamp label -->
      <rect x="516" y="434" width="320" height="82" rx="14" fill="${c.indigoSoft}" stroke="${c.indigo}" stroke-width="2" stroke-dasharray="6 4"/>
      <text x="676" y="468" text-anchor="middle" font-size="12.5" font-weight="800" fill="${c.indigo}">Ringkasan Efisiensi Screening</text>
      <text x="676" y="492" text-anchor="middle" font-size="12" font-weight="700" fill="${c.ink}">Tingkat Lolos: ${prisma.screened ? Math.round((prisma.included / prisma.screened) * 100) : 0}%  •  Ditolak: ${prisma.screened ? Math.round((prisma.excluded / prisma.screened) * 100) : 0}%</text>
    </svg>`;

    container.innerHTML = svg;
  }

  window.LupiCharts = {
    renderProgressDonut,
    renderScoreDistribution,
    renderTopKeywords,
    renderYearsChart,
    renderPrismaDiagram,
  };
})();
