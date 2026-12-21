/* ==========================================================================
   Bibliography File Parsers (.RIS, .CSV/.TSV, .BibTeX, .XML PubMed/Scopus/WoS)
   + Duplicate Detector (DOI normalization + Levenshtein/Jaccard Fuzzy Match)
   ========================================================================== */

(function () {
  function makeId(prefix) {
    return (prefix || "art") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function cleanText(str) {
    if (!str) return "";
    return String(str)
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeDoi(doi) {
    if (!doi) return "";
    return String(doi)
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
      .replace(/^doi:\s*/i, "")
      .replace(/[.,;)\]]+$/, "")
      .trim();
  }

  function normalizeTitle(title) {
    if (!title) return "";
    return String(title)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* -------- RIS / NBIB / ENW PARSER -------- */
  function parseRIS(text) {
    const lines = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const records = [];
    let cur = null;
    let lastTag = "";

    function flush() {
      if (cur && (cur.title || cur.abstract)) {
        records.push({
          id: makeId("ris"),
          title: cleanText(cur.title) || "(Tanpa Judul)",
          authors: cur.authors.join("; "),
          year: parseInt(cur.year, 10) || "",
          journal: cleanText(cur.journal),
          doi: normalizeDoi(cur.doi),
          keywords: cur.keywords.join("; "),
          abstract: cleanText(cur.abstract),
          status: "pending",
          decisionSource: "none",
          exclusionReason: "",
          notes: cleanText(cur.notes),
        });
      }
      cur = null;
      lastTag = "";
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Support RIS (TY  - ), NBIB (PMID- / FAU - / TI  -), and EndNote (%T )
      const m = line.match(/^([A-Z0-9]{2,4})\s*-\s?(.*)$/);
      if (m) {
        const tag = m[1].trim();
        const val = m[2].trim();
        if (tag === "TY" || tag === "PMID") {
          flush();
          cur = { title: "", authors: [], year: "", journal: "", doi: "", keywords: [], abstract: "", notes: "" };
          lastTag = tag;
          continue;
        }
        if (tag === "ER") {
          flush();
          continue;
        }
        if (!cur) {
          cur = { title: "", authors: [], year: "", journal: "", doi: "", keywords: [], abstract: "", notes: "" };
        }
        lastTag = tag;
        if (tag === "TI" || tag === "T1" || tag === "CT") {
          cur.title = cur.title ? cur.title + " " + val : val;
        } else if (tag === "AB" || tag === "N2") {
          cur.abstract = cur.abstract ? cur.abstract + " " + val : val;
        } else if (tag === "AU" || tag === "A1" || tag === "A2" || tag === "FAU") {
          if (val) cur.authors.push(val);
        } else if (tag === "PY" || tag === "Y1" || tag === "DA" || tag === "DP") {
          const ym = val.match(/\b(19|20)\d{2}\b/);
          if (ym) cur.year = ym[0];
        } else if (tag === "JF" || tag === "JO" || tag === "T2" || tag === "JA" || tag === "SO" || tag === "JT" || tag === "TA") {
          if (!cur.journal) cur.journal = val;
        } else if (tag === "DO" || (tag === "AID" && /\[doi\]/i.test(val)) || (tag === "LID" && /\[doi\]/i.test(val))) {
          if (!cur.doi) cur.doi = val.replace(/\s*\[doi\]/i, "");
        } else if (tag === "KW" || tag === "OT" || tag === "MH") {
          if (val) cur.keywords.push(val);
        } else if (tag === "N1") {
          cur.notes = cur.notes ? cur.notes + " | " + val : val;
        }
      } else if (cur && lastTag && line.trim()) {
        if (lastTag === "AB" || lastTag === "N2") cur.abstract += " " + line.trim();
        else if (lastTag === "TI" || lastTag === "T1") cur.title += " " + line.trim();
      }
    }
    flush();
    return records;
  }

  /* -------- CSV / TSV PARSER (RFC 4180 aware) -------- */
  function detectDelimiter(sample) {
    const firstLine = sample.split(/\r?\n/)[0] || "";
    const counts = {
      ",": (firstLine.match(/,/g) || []).length,
      ";": (firstLine.match(/;/g) || []).length,
      "\t": (firstLine.match(/\t/g) || []).length,
    };
    let best = ",";
    let max = -1;
    for (const [d, c] of Object.entries(counts)) {
      if (c > max) { max = c; best = d; }
    }
    return best;
  }

  function parseCSVRows(text, delim) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    const clean = text.replace(/^\uFEFF/, "");

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(field);
          field = "";
        } else if (ch === "\r" && next === "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
          i++;
        } else if (ch === "\n" || ch === "\r") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  function findCol(headers, candidates) {
    const low = headers.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
    for (const cand of candidates) {
      const idx = low.findIndex((h) => h === cand || h.includes(cand));
      if (idx !== -1) return idx;
    }
    return -1;
  }

  function parseCSV(text) {
    const delim = detectDelimiter(text);
    const rows = parseCSVRows(text, delim).filter((r) => r.some((cell) => cell && cell.trim() !== ""));
    if (rows.length < 2) return [];
    const headers = rows[0];
    const iTitle = findCol(headers, ["title", "judul", "articletitle", "ti", "primarytitle"]);
    const iAbs = findCol(headers, ["abstract", "abstrak", "summary", "ab", "description", "note"]);
    const iAuth = findCol(headers, ["authors", "author", "penulis", "au", "creator"]);
    const iYear = findCol(headers, ["year", "tahun", "publicationyear", "py", "date"]);
    const iJour = findCol(headers, ["journal", "source", "sourcetitle", "venue", "publicationtitle", "jurnal"]);
    const iDoi = findCol(headers, ["doi", "digitalobjectidentifier", "do"]);
    const iKw = findCol(headers, ["keywords", "authorkeywords", "indexkeywords", "kw", "katakunci"]);
    const iNotes = findCol(headers, ["notes", "catatan"]);

    const records = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const title = cleanText(iTitle >= 0 ? row[iTitle] : row[0]);
      const abs = cleanText(iAbs >= 0 ? row[iAbs] : "");
      if (!title && !abs) continue;
      const yearRaw = iYear >= 0 ? String(row[iYear] || "") : "";
      const ym = yearRaw.match(/\b(19|20)\d{2}\b/);
      records.push({
        id: makeId("csv"),
        title: title || "(Tanpa Judul)",
        authors: cleanText(iAuth >= 0 ? row[iAuth] : ""),
        year: ym ? parseInt(ym[0], 10) : "",
        journal: cleanText(iJour >= 0 ? row[iJour] : ""),
        doi: normalizeDoi(iDoi >= 0 ? row[iDoi] : ""),
        keywords: cleanText(iKw >= 0 ? row[iKw] : ""),
        abstract: abs,
        status: "pending",
        decisionSource: "none",
        exclusionReason: "",
        notes: cleanText(iNotes >= 0 ? row[iNotes] : ""),
      });
    }
    return records;
  }

  /* -------- BIBTEX PARSER -------- */
  function extractBibValue(str, startIdx) {
    let i = startIdx;
    while (i < str.length && /\s/.test(str[i])) i++;
    if (i >= str.length) return { value: "", next: i };
    const ch = str[i];
    if (ch === "{") {
      let depth = 1;
      let j = i + 1;
      while (j < str.length && depth > 0) {
        if (str[j] === "{" && str[j - 1] !== "\\") depth++;
        else if (str[j] === "}" && str[j - 1] !== "\\") depth--;
        j++;
      }
      return { value: str.slice(i + 1, j - 1), next: j };
    }
    if (ch === '"') {
      let j = i + 1;
      while (j < str.length && !(str[j] === '"' && str[j - 1] !== "\\")) j++;
      return { value: str.slice(i + 1, j), next: j + 1 };
    }
    let j = i;
    while (j < str.length && !/[,}]/.test(str[j])) j++;
    return { value: str.slice(i, j).trim(), next: j };
  }

  function cleanBib(v) {
    return cleanText(String(v || "").replace(/[{}]/g, ""));
  }

  function parseBibTeX(text) {
    const records = [];
    const entryStartRe = /@[a-zA-Z]+\s*\{/g;
    let match;
    while ((match = entryStartRe.exec(text)) !== null) {
      let depth = 1;
      let idx = match.index + match[0].length;
      const bodyStart = idx;
      while (idx < text.length && depth > 0) {
        if (text[idx] === "{") depth++;
        else if (text[idx] === "}") depth--;
        idx++;
      }
      const body = text.slice(bodyStart, idx - 1);
      const commaIdx = body.indexOf(",");
      if (commaIdx === -1) continue;
      const fieldsStr = body.slice(commaIdx + 1);
      const fields = {};
      let p = 0;
      while (p < fieldsStr.length) {
        while (p < fieldsStr.length && /[\s,]/.test(fieldsStr[p])) p++;
        if (p >= fieldsStr.length) break;
        const eq = fieldsStr.indexOf("=", p);
        if (eq === -1) break;
        const key = fieldsStr.slice(p, eq).trim().toLowerCase();
        const extracted = extractBibValue(fieldsStr, eq + 1);
        fields[key] = extracted.value;
        p = extracted.next;
      }
      const title = cleanBib(fields.title);
      const abs = cleanBib(fields.abstract);
      if (!title && !abs) continue;
      const ym = String(fields.year || "").match(/\b(19|20)\d{2}\b/);
      records.push({
        id: makeId("bib"),
        title: title || "(Tanpa Judul)",
        authors: cleanBib(fields.author).replace(/\s+and\s+/gi, "; "),
        year: ym ? parseInt(ym[0], 10) : "",
        journal: cleanBib(fields.journal || fields.booktitle || fields.publisher),
        doi: normalizeDoi(cleanBib(fields.doi)),
        keywords: cleanBib(fields.keywords || fields.author_keywords),
        abstract: abs,
        status: "pending",
        decisionSource: "none",
        exclusionReason: "",
        notes: "",
      });
    }
    return records;
  }

  /* -------- XML PARSER (PubMed, Scopus, WoS, EndNote) -------- */
  function getFirstText(parent, tags) {
    for (const tag of tags) {
      const el = parent.getElementsByTagName(tag)[0];
      if (el && el.textContent && el.textContent.trim()) {
        return cleanText(el.textContent);
      }
    }
    return "";
  }

  function parseXML(text) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "text/xml");
    const records = [];

    // 1. PubMed XML
    const pubmedNodes = Array.from(doc.getElementsByTagName("PubmedArticle"));
    if (pubmedNodes.length > 0) {
      for (const node of pubmedNodes) {
        const title = getFirstText(node, ["ArticleTitle"]);
        const absParts = Array.from(node.getElementsByTagName("AbstractText")).map((el) => {
          const lbl = el.getAttribute("Label");
          return (lbl ? lbl + ": " : "") + cleanText(el.textContent);
        });
        const authors = Array.from(node.getElementsByTagName("Author")).map((a) => {
          const last = getFirstText(a, ["LastName"]);
          const fore = getFirstText(a, ["ForeName", "Initials"]);
          const col = getFirstText(a, ["CollectiveName"]);
          return col || [last, fore].filter(Boolean).join(", ");
        }).filter(Boolean).join("; ");

        const yearText = getFirstText(node, ["PubDate", "Year", "MedlineDate"]);
        const ym = yearText.match(/\b(19|20)\d{2}\b/);
        const journal = getFirstText(node, ["Title", "ISOAbbreviation"]);
        let doi = "";
        for (const aid of Array.from(node.getElementsByTagName("ArticleId"))) {
          if ((aid.getAttribute("IdType") || "").toLowerCase() === "doi") {
            doi = normalizeDoi(aid.textContent);
            break;
          }
        }
        const kws = Array.from(node.getElementsByTagName("Keyword"))
          .concat(Array.from(node.getElementsByTagName("DescriptorName")))
          .map((el) => cleanText(el.textContent))
          .filter(Boolean)
          .slice(0, 12)
          .join("; ");

        if (title || absParts.length) {
          records.push({
            id: makeId("xml"),
            title: title || "(Tanpa Judul)",
            authors,
            year: ym ? parseInt(ym[0], 10) : "",
            journal,
            doi,
            keywords: kws,
            abstract: absParts.join(" "),
            status: "pending",
            decisionSource: "none",
            exclusionReason: "",
            notes: "",
          });
        }
      }
      return records;
    }

    // 2. Generic EndNote / WoS / Scopus XML (<record>, <REC>, <article>, <entry>)
    const candidateNodes = ["record", "REC", "article", "entry", "item", "reference"]
      .map((t) => Array.from(doc.getElementsByTagName(t)))
      .find((arr) => arr.length > 0) || [];

    for (const node of candidateNodes) {
      const title = getFirstText(node, ["title", "article_title", "dc:title", "TI", "titles"]);
      const abstract = getFirstText(node, ["abstract", "dc:description", "AB", "summary"]);
      if (!title && !abstract) continue;
      const authorEls = Array.from(node.getElementsByTagName("author")).concat(
        Array.from(node.getElementsByTagName("display_name"))
      );
      const authors = authorEls.map((e) => cleanText(e.textContent)).filter(Boolean).join("; ")
        || getFirstText(node, ["authors", "creator", "AU"]);
      const yearStr = getFirstText(node, ["year", "pubyear", "pub_year", "date", "PY"]);
      const ym = yearStr.match(/\b(19|20)\d{2}\b/);
      const journal = getFirstText(node, ["secondary-title", "full-title", "journal", "publicationName", "source", "JF"]);
      const doi = normalizeDoi(getFirstText(node, ["electronic-resource-num", "doi", "prism:doi", "DO"]));
      const keywords = Array.from(node.getElementsByTagName("keyword"))
        .map((k) => cleanText(k.textContent)).filter(Boolean).join("; ")
        || getFirstText(node, ["keywords", "authkeywords"]);

      records.push({
        id: makeId("xml"),
        title: title || "(Tanpa Judul)",
        authors,
        year: ym ? parseInt(ym[0], 10) : "",
        journal,
        doi,
        keywords,
        abstract,
        status: "pending",
        decisionSource: "none",
        exclusionReason: "",
        notes: "",
      });
    }
    return records;
  }

  /* -------- UNIFIED FILE PARSER -------- */
  function parseFile(filename, content) {
    const clean = String(content || "").replace(/^\uFEFF/, "");
    const ext = (filename.split(".").pop() || "").toLowerCase();
    const head = clean.slice(0, 800).trim();
    if (ext === "ris" || ext === "nbib" || ext === "enw" || /^(?:TY|PMID)\s*-/m.test(head)) return { format: ext.toUpperCase() || "RIS", records: parseRIS(clean) };
    if (ext === "bib" || ext === "bibtex" || /^@[a-zA-Z]+\s*\{/m.test(head)) return { format: "BibTeX", records: parseBibTeX(clean) };
    if (ext === "xml" || head.startsWith("<?xml") || /<(PubmedArticle|records|REC|article)/i.test(head)) return { format: "XML", records: parseXML(clean) };
    if (ext === "csv" || ext === "tsv") return { format: ext.toUpperCase(), records: parseCSV(clean) };
    // Fallback auto-detect
    if (head.includes(",") || head.includes("\t") || head.includes(";")) return { format: "CSV", records: parseCSV(clean) };
    return { format: "UNKNOWN", records: [] };
  }

  /* -------- FUZZY SIMILARITY (Token Jaccard + Levenshtein) -------- */
  function levenshteinRatio(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const lenA = a.length;
    const lenB = b.length;
    if (Math.abs(lenA - lenB) / Math.max(lenA, lenB) > 0.35) return 0;
    // Fast DP with two rows
    let prev = new Array(lenB + 1);
    let cur = new Array(lenB + 1);
    for (let j = 0; j <= lenB; j++) prev[j] = j;
    for (let i = 1; i <= lenA; i++) {
      cur[0] = i;
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= lenB; j++) {
        const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      const tmp = prev; prev = cur; cur = tmp;
    }
    return 1 - prev[lenB] / Math.max(lenA, lenB);
  }

  function tokenJaccard(a, b) {
    const sa = new Set(a.split(" ").filter((t) => t.length > 1));
    const sb = new Set(b.split(" ").filter((t) => t.length > 1));
    if (!sa.size || !sb.size) return 0;
    let inter = 0;
    sa.forEach((t) => { if (sb.has(t)) inter++; });
    return inter / (sa.size + sb.size - inter);
  }

  function titleSimilarity(a, b) {
    const na = normalizeTitle(a);
    const nb = normalizeTitle(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    const jac = tokenJaccard(na, nb);
    if (jac < 0.55) return jac; // fast reject for thousands of abstracts!
    const lev = levenshteinRatio(na, nb);
    return Math.max(jac, lev * 0.6 + jac * 0.4);
  }

  function deduplicate(articles, threshold) {
    const thresh = typeof threshold === "number" ? threshold : 0.85;
    const kept = [];
    const removed = [];
    const doiMap = new Map();
    const normTitleSet = new Map();

    for (const art of articles) {
      const doi = normalizeDoi(art.doi);
      const nt = normalizeTitle(art.title);

      // 1. Exact DOI match
      if (doi && doiMap.has(doi)) {
        removed.push({
          title: art.title,
          matchedWith: doiMap.get(doi).title,
          reason: "DOI identik (" + doi + ")",
          similarity: 1,
        });
        continue;
      }

      // 2. Exact normalized title match
      if (nt && nt.length > 10 && normTitleSet.has(nt)) {
        removed.push({
          title: art.title,
          matchedWith: normTitleSet.get(nt).title,
          reason: "Judul identik (100%)",
          similarity: 1,
        });
        continue;
      }

      // 3. Fuzzy title match against kept articles (token-length quick guard)
      let dupMatch = null;
      let dupSim = 0;
      if (nt.length > 12) {
        const firstTokens = new Set(nt.split(" ").filter((t) => t.length > 2));
        for (let k = 0; k < kept.length; k++) {
          const prev = kept[k];
          const pnt = normalizeTitle(prev.title);
          if (Math.abs(pnt.length - nt.length) / Math.max(pnt.length, nt.length) > 0.3) continue;
          // Quick shared-token pre-check
          const prevTokens = pnt.split(" ").filter((t) => t.length > 2);
          let overlap = 0;
          for (let j = 0; j < prevTokens.length; j++) {
            if (firstTokens.has(prevTokens[j])) overlap++;
          }
          if (overlap < Math.max(2, Math.floor(Math.min(firstTokens.size, prevTokens.length) * 0.55))) continue;

          const sim = titleSimilarity(nt, pnt);
          if (sim >= thresh) {
            dupMatch = prev;
            dupSim = sim;
            break;
          }
        }
      }

      if (dupMatch) {
        removed.push({
          title: art.title,
          matchedWith: dupMatch.title,
          reason: "Kemiripan judul " + Math.round(dupSim * 100) + "% (fuzzy match)",
          similarity: dupSim,
        });
        continue;
      }

      kept.push(art);
      if (doi) doiMap.set(doi, art);
      if (nt && nt.length > 10) normTitleSet.set(nt, art);
    }

    return { kept, removed };
  }

  window.LupiParsers = {
    parseFile,
    parseRIS,
    parseCSV,
    parseBibTeX,
    parseXML,
    normalizeDoi,
    normalizeTitle,
    titleSimilarity,
    deduplicate,
  };
})();
