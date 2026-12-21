/* ==========================================================================
   LupiScreen Exporters: .CSV (UTF-8 BOM), .RIS, and Genuine Offline .XLSX
   (Zero external CDN dependencies — pure JS OOXML stored-ZIP builder!)
   ========================================================================== */

(function () {
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 250);
  }

  function safeFilename(name, ext) {
    const clean = String(name || "lupiscreen-export")
      .toLowerCase()
      .replace(/[^a-z0-9\-_]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "lupiscreen-export";
    return clean + "-" + new Date().toISOString().slice(0, 10) + "." + ext;
  }

  function csvCell(val) {
    const s = String(val == null ? "" : val).replace(/\r?\n/g, " ");
    if (/[",;\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function buildRows(project, scoresById) {
    const headers = [
      "ID",
      "Status",
      "Sumber Keputusan",
      "Skor Hybrid (%)",
      "Skor Keyword (%)",
      "Skor ML TF-IDF (%)",
      "Rekomendasi AI",
      "Kata Kunci Inklusi Cocok",
      "Kata Kunci Eksklusi Terpicu",
      "Alasan Eksklusi",
      "Catatan Peneliti",
      "Judul",
      "Penulis",
      "Tahun",
      "Jurnal",
      "DOI",
      "Keywords",
      "Abstrak",
    ];
    const rows = [headers];
    (project.articles || []).forEach((art, idx) => {
      const sc = scoresById[art.id] || {};
      rows.push([
        idx + 1,
        art.status || "pending",
        art.decisionSource || "none",
        sc.hybridScore ?? "",
        sc.keywordScore ?? "",
        sc.mlScore ?? "",
        sc.recommendation || "",
        (sc.matchedIncTerms || []).join("; "),
        (sc.matchedExcTerms || []).join("; "),
        art.exclusionReason || (sc.excReasons || []).join("; "),
        art.notes || "",
        art.title || "",
        art.authors || "",
        art.year || "",
        art.journal || "",
        art.doi || "",
        art.keywords || "",
        art.abstract || "",
      ]);
    });
    return rows;
  }

  /* -------- .CSV EXPORT -------- */
  function exportCSV(project, scoresById) {
    const rows = buildRows(project, scoresById);
    const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8;" }), safeFilename(project.name, "csv"));
  }

  /* -------- .RIS EXPORT -------- */
  function exportRIS(project, scoresById) {
    const lines = [];
    (project.articles || []).forEach((art) => {
      const sc = scoresById[art.id] || {};
      lines.push("TY  - JOUR");
      lines.push("TI  - " + (art.title || ""));
      if (art.authors) {
        art.authors.split(/;\s*/).forEach((au) => {
          if (au.trim()) lines.push("AU  - " + au.trim());
        });
      }
      if (art.year) lines.push("PY  - " + art.year);
      if (art.journal) lines.push("JO  - " + art.journal);
      if (art.doi) lines.push("DO  - " + art.doi);
      if (art.keywords) {
        art.keywords.split(/;\s*/).forEach((kw) => {
          if (kw.trim()) lines.push("KW  - " + kw.trim());
        });
      }
      if (art.abstract) lines.push("AB  - " + art.abstract);
      const reason = art.exclusionReason || (sc.excReasons || []).join("; ");
      lines.push(
        "N1  - LupiScreen Status: " + (art.status || "pending").toUpperCase()
        + " | Hybrid Score: " + (sc.hybridScore ?? 0) + "%"
        + " | Source: " + (art.decisionSource || "none")
        + (reason ? " | Exclusion Reason: " + reason : "")
        + (art.notes ? " | Notes: " + art.notes : "")
      );
      lines.push("ER  - ");
      lines.push("");
    });
    downloadBlob(new Blob([lines.join("\r\n")], { type: "application/x-research-info-systems;charset=utf-8;" }), safeFilename(project.name, "ris"));
  }

  /* -------- GENUINE PURE-JS .XLSX (OOXML STORED ZIP) -------- */
  function xmlEsc(s) {
    return String(s == null ? "" : s)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function colLetters(colIdx) {
    let s = "";
    let n = colIdx + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function buildSheetXml(rows) {
    let body = "";
    for (let r = 0; r < rows.length; r++) {
      body += `<row r="${r + 1}">`;
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const val = row[c];
        const ref = colLetters(c) + (r + 1);
        const isNum = r > 0 && typeof val === "number" && isFinite(val);
        if (isNum) {
          body += `<c r="${ref}"><v>${val}</v></c>`;
        } else {
          const styleAttr = r === 0 ? ' s="1"' : "";
          body += `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${xmlEsc(val)}</t></is></c>`;
        }
      }
      body += "</row>";
    }
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${body}</sheetData>
</worksheet>`;
  }

  // CRC32 table for ZIP headers
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[i] = c >>> 0;
  }
  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function buildStoredZip(files) {
    const enc = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    for (const file of files) {
      const nameBytes = enc.encode(file.name);
      const dataBytes = enc.encode(file.content);
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 + name)
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0, true);
      lh.setUint16(8, 0, true); // stored (no compression)
      lh.setUint16(10, 0, true);
      lh.setUint16(12, 0x5421, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, size, true);
      lh.setUint32(22, size, true);
      lh.setUint16(26, nameBytes.length, true);
      lh.setUint16(28, 0, true);

      localChunks.push(new Uint8Array(lh.buffer), nameBytes, dataBytes);

      // Central directory header (46 + name)
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0, true);
      ch.setUint16(10, 0, true);
      ch.setUint16(12, 0, true);
      ch.setUint16(14, 0x5421, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, size, true);
      ch.setUint32(24, size, true);
      ch.setUint16(28, nameBytes.length, true);
      ch.setUint16(30, 0, true);
      ch.setUint16(32, 0, true);
      ch.setUint16(34, 0, true);
      ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true);
      ch.setUint32(42, offset, true);

      centralChunks.push(new Uint8Array(ch.buffer), nameBytes);
      offset += 30 + nameBytes.length + size;
    }

    const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true);
    eocd.setUint16(4, 0, true);
    eocd.setUint16(6, 0, true);
    eocd.setUint16(8, files.length, true);
    eocd.setUint16(10, files.length, true);
    eocd.setUint32(12, centralSize, true);
    eocd.setUint32(16, offset, true);
    eocd.setUint16(20, 0, true);

    return new Blob([...localChunks, ...centralChunks, new Uint8Array(eocd.buffer)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }

  function exportXLSX(project, scoresById) {
    const rows = buildRows(project, scoresById);
    const sheetXml = buildSheetXml(rows);

    const files = [
      {
        name: "[Content_Types].xml",
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
      },
      {
        name: "_rels/.rels",
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
      },
      {
        name: "xl/workbook.xml",
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Screening Results" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
      },
      {
        name: "xl/_rels/workbook.xml.rels",
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
      },
      {
        name: "xl/styles.xml",
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF4338CA"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`,
      },
      {
        name: "xl/worksheets/sheet1.xml",
        content: sheetXml,
      },
    ];

    const blob = buildStoredZip(files);
    downloadBlob(blob, safeFilename(project.name, "xlsx"));
  }

  /* -------- SAMPLE DOWNLOADS FOR TESTING IMPORTER -------- */
  function downloadSampleRIS() {
    const sample = `TY  - JOUR
TI  - Explainable Active Learning for Systematic Literature Reviews Using Hybrid Rules
AU  - Wijaya, R.
AU  - Hartono, D.
PY  - 2025
JO  - Journal of Academic Informatics
DO  - 10.1000/lupiscreen.2025.001
KW  - systematic review
KW  - active learning
KW  - title and abstract screening
AB  - We present an explainable active learning system combining boolean keyword screening and TF-IDF ranking to accelerate systematic literature review workflows while achieving high recall and workload reduction.
ER  - 

TY  - JOUR
TI  - Automated Detection of Aquaculture Disease in Shrimp Farms Using Computer Vision
AU  - Lim, S.
PY  - 2024
JO  - Smart Aquaculture Journal
DO  - 10.1000/lupiscreen.2024.002
KW  - aquaculture
KW  - image segmentation
AB  - This paper uses convolutional neural networks for shrimp disease image segmentation inside aquaculture ponds and does not address systematic reviews or text screening.
ER  - 

TY  - JOUR
TI  - Explainable Active Learning for Systematic Literature Reviews Using Hybrid Rules
AU  - Wijaya, R.
AU  - Hartono, D.
PY  - 2025
JO  - J. Acad. Informatics
DO  - 10.1000/lupiscreen.2025.001
AB  - Intentional duplicate record inside sample RIS file to demonstrate automatic DOI deduplication.
ER  - 
`;
    downloadBlob(new Blob([sample], { type: "application/x-research-info-systems;charset=utf-8;" }), "sample-lupiscreen.ris");
  }

  function downloadSampleCSV() {
    const csv = `\uFEFFTitle,Authors,Year,Journal,DOI,Keywords,Abstract
"BERT and TF-IDF Ensemble for Biomedical Abstract Screening","Santoso, A.; Dewi, L.",2025,"BMC Informatics","10.1000/lupiscreen.csv.101","natural language processing; abstract screening; systematic review","Evaluating a hybrid BERT and TF-IDF active learning pipeline for title and abstract screening in biomedical systematic reviews achieving 96% recall and 65% workload reduction."
"High-Fat Diet Effects in Murine Animal Models","Tanaka, M.",2023,"Preclinical Biology","10.1000/lupiscreen.csv.102","murine; mice; animal model","Experimental trial examining hepatic lipid accumulation in mice fed high-fat diets over 12 weeks."
`;
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8;" }), "sample-lupiscreen.csv");
  }

  function exportSvgElement(svgEl, filename) {
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const src = serializer.serializeToString(svgEl);
    downloadBlob(new Blob([src], { type: "image/svg+xml;charset=utf-8" }), filename);
  }

  window.LupiExporters = {
    exportCSV,
    exportRIS,
    exportXLSX,
    downloadSampleRIS,
    downloadSampleCSV,
    exportSvgElement,
  };
})();
