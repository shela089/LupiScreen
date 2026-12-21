/* ==========================================================================
   LupiScreen Smart Keyword & Active Learning NLP Engine
   - Boolean Expression Parser (AND, OR, NOT, "phrases", parentheses)
   - Weighted Keyword Relevance Scoring (0–100%) + Explainable Reasons
   - Safe Non-Overlapping Auto-Highlight (Green = Include, Red = Exclude)
   - Client-Side TF-IDF + Cosine Similarity Rocchio Active Learning
   ========================================================================== */

(function () {
  const STOPWORDS = new Set([
    // English academic/common stopwords
    "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
    "been", "being", "have", "has", "had", "not", "but", "what", "all", "can",
    "will", "just", "should", "now", "also", "into", "over", "after", "before",
    "more", "most", "other", "some", "such", "than", "then", "them", "these",
    "those", "their", "there", "when", "where", "which", "while", "who", "whom",
    "each", "very", "both", "between", "through", "during", "about", "against",
    "under", "above", "across", "using", "used", "use", "based", "study", "studies",
    "paper", "article", "results", "result", "method", "methods", "approach",
    "show", "shows", "showed", "found", "data", "however", "whereas", "within",
    "may", "might", "could", "would", "two", "one", "three", "only", "well",
    "our", "its", "per", "among", "compared", "often", "new", "high", "low",
    "large", "small", "provide", "provides", "present", "presented", "report",
    "reported", "including", "include", "includes", "across", "toward", "towards",
    // Indonesian common stopwords
    "yang", "dan", "dari", "pada", "untuk", "dengan", "adalah", "dalam", "ini",
    "itu", "atau", "juga", "tidak", "akan", "oleh", "sebagai", "telah", "dapat",
    "lebih", "bahwa", "secara", "bisa", "hanya", "saat", "antara", "serta",
    "penelitian", "hasil", "metode", "studi", "jurnal", "artikel", "abstract",
  ]);

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /* -------- BOOLEAN QUERY TOKENIZER & PARSER -------- */
  function tokenizeQuery(query) {
    const tokens = [];
    let i = 0;
    const s = String(query || "").trim();
    while (i < s.length) {
      while (i < s.length && /\s/.test(s[i])) i++;
      if (i >= s.length) break;
      const ch = s[i];
      if (ch === "(" || ch === ")") {
        tokens.push({ type: ch, val: ch });
        i++;
      } else if (ch === "," || ch === ";") {
        // Treat comma / semicolon separated terms as OR for natural user input
        tokens.push({ type: "OR", val: "OR" });
        i++;
      } else if (ch === '"' || ch === "'") {
        const quote = ch;
        let j = i + 1;
        while (j < s.length && s[j] !== quote) j++;
        const phrase = s.slice(i + 1, j).trim();
        if (phrase) tokens.push({ type: "TERM", val: phrase });
        i = j + 1;
      } else {
        let j = i;
        while (j < s.length && !/[\s()",;]/.test(s[j])) j++;
        const word = s.slice(i, j).trim();
        const upper = word.toUpperCase();
        if (upper === "AND" || upper === "OR" || upper === "NOT") {
          tokens.push({ type: upper, val: upper });
        } else if (word) {
          tokens.push({ type: "TERM", val: word });
        }
        i = j;
      }
    }
    return tokens;
  }

  // Recursive descent parser supporting: OR < AND < NOT < ( ) < TERM
  // Implicit AND when two terms/groups appear adjacent without operator
  function parseBooleanAST(query) {
    const tokens = tokenizeQuery(query);
    if (!tokens.length) return null;
    let pos = 0;

    function peek() { return tokens[pos]; }
    function consume() { return tokens[pos++]; }

    function parseOr() {
      let left = parseAnd();
      while (peek() && peek().type === "OR") {
        consume();
        const right = parseAnd();
        left = { op: "OR", left, right };
      }
      return left;
    }

    function parseAnd() {
      let left = parseNot();
      while (peek()) {
        if (peek().type === "AND") {
          consume();
          const right = parseNot();
          left = { op: "AND", left, right };
        } else if (peek().type === "TERM" || peek().type === "(" || peek().type === "NOT") {
          const right = parseNot();
          left = { op: "AND", left, right };
        } else {
          break;
        }
      }
      return left;
    }

    function parseNot() {
      if (peek() && peek().type === "NOT") {
        consume();
        const expr = parsePrimary();
        return { op: "NOT", expr };
      }
      return parsePrimary();
    }

    function parsePrimary() {
      const t = peek();
      if (!t) return { op: "EMPTY" };
      if (t.type === "(") {
        consume();
        const expr = parseOr();
        if (peek() && peek().type === ")") consume();
        return expr;
      }
      if (t.type === "TERM") {
        consume();
        return { op: "TERM", val: t.val };
      }
      consume();
      return { op: "EMPTY" };
    }

    return parseOr();
  }

  function makeTermRegex(term) {
    const clean = term.trim();
    if (!clean) return null;
    // Support trailing wildcard (*) and flexible hyphen/space matching
    const hasWildcard = clean.endsWith("*");
    const core = hasWildcard ? clean.slice(0, -1) : clean;
    if (!core) return null;

    const parts = core.split(/[\s\-]+/).map(escapeRegExp);
    const body = parts.join("[\\s\\-]+");
    const lead = /^\w/.test(core) ? "\\b" : "";
    let trail = "";
    if (hasWildcard) {
      trail = "[a-z0-9\\-]*\\b";
    } else if (/\w$/.test(core)) {
      // For single words >= 5 chars (e.g. "indonesia", "pembelajaran"), allow light inflection suffixes (e.g. "indonesian")
      trail = (!/\s/.test(core) && core.length >= 5) ? "[a-z]{0,3}\\b" : "\\b";
    }
    return new RegExp(lead + body + trail, "gi");
  }

  function evalAST(node, textLower, textRaw, matchedTerms, negated) {
    if (!node || node.op === "EMPTY") return false;
    if (node.op === "TERM") {
      const re = makeTermRegex(node.val);
      if (!re) return false;
      const hit = re.test(textRaw);
      if (hit && !negated) matchedTerms.push(node.val);
      return hit;
    }
    if (node.op === "NOT") {
      return !evalAST(node.expr, textLower, textRaw, matchedTerms, true);
    }
    if (node.op === "AND") {
      const lTerms = [];
      const rTerms = [];
      const lOk = evalAST(node.left, textLower, textRaw, lTerms, negated);
      if (!lOk) return false;
      const rOk = evalAST(node.right, textLower, textRaw, rTerms, negated);
      if (rOk && !negated) matchedTerms.push(...lTerms, ...rTerms);
      return rOk;
    }
    if (node.op === "OR") {
      const lTerms = [];
      const rTerms = [];
      const lOk = evalAST(node.left, textLower, textRaw, lTerms, negated);
      const rOk = evalAST(node.right, textLower, textRaw, rTerms, negated);
      if (!negated) {
        if (lOk) matchedTerms.push(...lTerms);
        if (rOk) matchedTerms.push(...rTerms);
      }
      return lOk || rOk;
    }
    return false;
  }

  /* -------- COMPILE RULES -------- */
  function compileRules(rules) {
    return (rules || []).filter((r) => r.enabled && r.query && r.query.trim()).map((r) => ({
      ...r,
      ast: parseBooleanAST(r.query),
      weight: Math.max(1, Math.min(5, Number(r.weight) || 3)),
    }));
  }

  function getScopedText(art, scope) {
    if (scope === "title") return art.title || "";
    if (scope === "abstract") return (art.abstract || "") + " " + (art.keywords || "");
    return (art.title || "") + " . " + (art.abstract || "") + " . " + (art.keywords || "");
  }

  /* -------- TF-IDF + COSINE SIMILARITY ACTIVE LEARNING -------- */
  function tokenizeForML(text) {
    const clean = String(text || "").toLowerCase().replace(/[^a-z0-9\s\-]/g, " ");
    const raw = clean.split(/\s+/);
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const t = raw[i].replace(/^-+|-+$/g, "");
      if (t.length >= 3 && !STOPWORDS.has(t) && !/^\d+$/.test(t)) {
        out.push(t);
      }
    }
    return out;
  }

  function buildTfidfIndex(articles) {
    const N = articles.length;
    if (N === 0) return { vectors: [], idf: new Map() };

    const docTermCounts = new Array(N);
    const df = new Map();

    for (let i = 0; i < N; i++) {
      const art = articles[i];
      // Title gets 2x boost, keywords 1.5x
      const titleTokens = tokenizeForML(art.title);
      const absTokens = tokenizeForML(art.abstract);
      const kwTokens = tokenizeForML(art.keywords);

      const tf = new Map();
      for (const t of titleTokens) tf.set(t, (tf.get(t) || 0) + 2.0);
      for (const t of kwTokens) tf.set(t, (tf.get(t) || 0) + 1.5);
      for (const t of absTokens) tf.set(t, (tf.get(t) || 0) + 1.0);

      docTermCounts[i] = tf;
      tf.forEach((_, term) => {
        df.set(term, (df.get(term) || 0) + 1);
      });
    }

    const idf = new Map();
    df.forEach((count, term) => {
      idf.set(term, Math.log((N + 1) / (count + 1)) + 1);
    });

    // Normalized sparse TF-IDF vectors (Map<term, weight>)
    const vectors = new Array(N);
    for (let i = 0; i < N; i++) {
      const tf = docTermCounts[i];
      const vec = new Map();
      let sq = 0;
      tf.forEach((val, term) => {
        const w = (1 + Math.log(val)) * (idf.get(term) || 1);
        vec.set(term, w);
        sq += w * w;
      });
      const norm = Math.sqrt(sq) || 1;
      vec.forEach((w, term) => vec.set(term, w / norm));
      vectors[i] = vec;
    }

    return { vectors, idf };
  }

  function addVec(target, src, scale) {
    src.forEach((val, term) => {
      target.set(term, (target.get(term) || 0) + val * scale);
    });
  }

  function normalizeVec(vec) {
    let sq = 0;
    vec.forEach((v) => { sq += v * v; });
    const norm = Math.sqrt(sq);
    if (!norm) return vec;
    const out = new Map();
    vec.forEach((v, k) => out.set(k, v / norm));
    return out;
  }

  function cosine(a, b) {
    if (!a.size || !b.size) return 0;
    const [small, big] = a.size < b.size ? [a, b] : [b, a];
    let dot = 0;
    small.forEach((v, k) => {
      const bv = big.get(k);
      if (bv !== undefined) dot += v * bv;
    });
    return dot;
  }

  /* -------- SCORE ALL ARTICLES (KEYWORD + ACTIVE LEARNING) -------- */
  function scoreAll(project, options) {
    const articles = project.articles || [];
    const compiled = compileRules(project.rules);
    const incRules = compiled.filter((r) => r.type === "include");
    const excRules = compiled.filter((r) => r.type === "exclude");
    const maxIncWeight = incRules.reduce((s, r) => s + r.weight, 0) || 1;
    const maxSingleInc = incRules.reduce((m, r) => Math.max(m, r.weight), 3);
    const satTarget = Math.min(maxIncWeight, Math.max(5, maxSingleInc * 1.6));

    const mlWeightPct = options && typeof options.hybridMlWeight === "number"
      ? options.hybridMlWeight
      : (project.thresholds?.hybridMlWeight ?? 45);
    const mode = (options && options.mode) || "hybrid";

    // Step 1: Keyword & Boolean scoring
    const kwResults = new Array(articles.length);
    for (let i = 0; i < articles.length; i++) {
      const art = articles[i];
      const titleRaw = art.title || "";
      let incScoreSum = 0;
      let excPenaltySum = 0;
      const matchedInc = [];
      const matchedExc = [];
      const matchedIncTerms = new Set();
      const matchedExcTerms = new Set();
      const excReasons = [];

      for (const r of incRules) {
        const text = getScopedText(art, r.scope);
        const terms = [];
        if (evalAST(r.ast, text.toLowerCase(), text, terms, false)) {
          // Small bonus if matched directly in title
          const inTitle = terms.some((t) => {
            const re = makeTermRegex(t);
            return re ? re.test(titleRaw) : false;
          });
          incScoreSum += r.weight * (inTitle ? 1.18 : 1.0);
          matchedInc.push({ ruleId: r.id, query: r.query, reason: r.reason || r.query, terms: Array.from(new Set(terms)), weight: r.weight, inTitle });
          terms.forEach((t) => matchedIncTerms.add(t));
        }
      }

      for (const r of excRules) {
        const text = getScopedText(art, r.scope);
        const terms = [];
        if (evalAST(r.ast, text.toLowerCase(), text, terms, false)) {
          excPenaltySum += r.weight;
          const rLabel = (r.reason && r.reason.trim()) ? r.reason.trim() : r.query;
          matchedExc.push({ ruleId: r.id, query: r.query, reason: rLabel, terms: Array.from(new Set(terms)), weight: r.weight });
          terms.forEach((t) => matchedExcTerms.add(t));
          excReasons.push(rLabel);
        }
      }

      // Saturation-based keyword score: matching an inclusion rule reliably scores high (62–100%)
      // without being diluted when many other optional inclusion rules exist.
      let rawKw = 22;
      if (incRules.length === 0) {
        rawKw = 50;
      } else if (matchedInc.length > 0) {
        const ratio = Math.min(1, incScoreSum / satTarget);
        rawKw = 62 + ratio * 38;
      }
      // Strong penalty when any exclusion rule is triggered
      const penalty = excPenaltySum > 0 ? (35 + excPenaltySum * 14) : 0;
      const keywordScore = Math.max(0, Math.min(100, Math.round(rawKw - penalty)));

      kwResults[i] = {
        keywordScore,
        matchedInc,
        matchedExc,
        matchedIncTerms: Array.from(matchedIncTerms),
        matchedExcTerms: Array.from(matchedExcTerms),
        excReasons: Array.from(new Set(excReasons)),
      };
    }

    // Step 2: TF-IDF Active Learning (uses human-verified articles, or strong keyword seeds if >=0 human labels)
    const { vectors } = buildTfidfIndex(articles);
    const manualPos = [];
    const manualNeg = [];
    for (let i = 0; i < articles.length; i++) {
      const a = articles[i];
      if (a.decisionSource === "manual") {
        if (a.status === "include") manualPos.push(i);
        else if (a.status === "exclude") manualNeg.push(i);
      }
    }

    const mlActive = manualPos.length >= 1 || manualNeg.length >= 1;
    let posCentroid = new Map();
    let negCentroid = new Map();

    if (mlActive) {
      manualPos.forEach((idx) => addVec(posCentroid, vectors[idx], 1));
      manualNeg.forEach((idx) => addVec(negCentroid, vectors[idx], 1));
      posCentroid = normalizeVec(posCentroid);
      negCentroid = normalizeVec(negCentroid);
    } else {
      // Weak prior prototype from highest/lowest keyword articles so ML score is still informative
      for (let i = 0; i < articles.length; i++) {
        if (kwResults[i].keywordScore >= 72) addVec(posCentroid, vectors[i], 0.5);
        else if (kwResults[i].keywordScore <= 22) addVec(negCentroid, vectors[i], 0.5);
      }
      posCentroid = normalizeVec(posCentroid);
      negCentroid = normalizeVec(negCentroid);
    }

    const hasPrior = posCentroid.size > 0 || negCentroid.size > 0;
    const mlResults = new Array(articles.length);
    for (let i = 0; i < articles.length; i++) {
      let mlScore = 50;
      if (hasPrior) {
        const sPos = posCentroid.size ? cosine(vectors[i], posCentroid) : 0;
        const sNeg = negCentroid.size ? cosine(vectors[i], negCentroid) : 0;
        // Margin scaled via smooth sigmoid to 0–100%
        const margin = (sPos - sNeg) * (mlActive ? 7.5 : 5.5);
        mlScore = Math.round((1 / (1 + Math.exp(-margin))) * 100);
        // Pin manually labeled examples near extremes for clarity
        if (articles[i].decisionSource === "manual") {
          if (articles[i].status === "include") mlScore = Math.max(mlScore, 92);
          if (articles[i].status === "exclude") mlScore = Math.min(mlScore, 8);
        }
      }
      mlResults[i] = mlScore;
    }

    // Step 3: Blend into Hybrid Score
    const scoresById = {};
    const effectiveMlAlpha = mlActive ? (mlWeightPct / 100) : Math.min(0.22, mlWeightPct / 100);

    for (let i = 0; i < articles.length; i++) {
      const art = articles[i];
      const kw = kwResults[i];
      const mlScore = mlResults[i];
      let finalScore = kw.keywordScore;
      if (mode === "ml") {
        finalScore = mlScore;
      } else if (mode === "hybrid") {
        finalScore = Math.round(kw.keywordScore * (1 - effectiveMlAlpha) + mlScore * effectiveMlAlpha);
      }
      finalScore = Math.max(0, Math.min(100, finalScore));

      // Suggested recommendation
      const autoInc = project.thresholds?.autoInclude ?? 68;
      const autoExc = project.thresholds?.autoExclude ?? 28;
      let recommendation = "maybe";
      if (kw.matchedExc.length > 0 && (kw.matchedInc.length === 0 || finalScore < 55)) {
        recommendation = "exclude";
      } else if (finalScore >= autoInc && kw.matchedExc.length === 0) {
        recommendation = "include";
      } else if (finalScore <= autoExc) {
        recommendation = "exclude";
      }

      scoresById[art.id] = {
        ...kw,
        mlScore,
        hybridScore: finalScore,
        displayScore: mode === "keyword" ? kw.keywordScore : (mode === "ml" ? mlScore : finalScore),
        recommendation,
        mlActive,
      };
    }

    return {
      scoresById,
      mlActive,
      manualPosCount: manualPos.length,
      manualNegCount: manualNeg.length,
      topCorpusKeywords: computeTopKeywords(articles, scoresById),
    };
  }

  /* -------- TOP KEYWORDS EXTRACTION -------- */
  function computeTopKeywords(articles, scoresById) {
    const counts = new Map(); // term -> { count, type }
    const incTermsSet = new Set();
    const excTermsSet = new Set();

    Object.values(scoresById).forEach((s) => {
      s.matchedIncTerms.forEach((t) => incTermsSet.add(t.toLowerCase()));
      s.matchedExcTerms.forEach((t) => excTermsSet.add(t.toLowerCase()));
    });

    // Count matched rule terms first (high signal)
    articles.forEach((art) => {
      const sc = scoresById[art.id];
      if (!sc) return;
      sc.matchedIncTerms.forEach((t) => {
        const key = t.toLowerCase();
        const cur = counts.get(key) || { term: key, count: 0, type: "include" };
        cur.count += 1;
        cur.type = "include";
        counts.set(key, cur);
      });
      sc.matchedExcTerms.forEach((t) => {
        const key = t.toLowerCase();
        const cur = counts.get(key) || { term: key, count: 0, type: "exclude" };
        cur.count += 1;
        cur.type = "exclude";
        counts.set(key, cur);
      });

      // Also count frequent general corpus tokens
      const seenInDoc = new Set(tokenizeForML(art.title + " " + art.abstract));
      seenInDoc.forEach((tok) => {
        if (incTermsSet.has(tok) || excTermsSet.has(tok)) return;
        const cur = counts.get(tok) || { term: tok, count: 0, type: "neutral" };
        cur.count += 1;
        counts.set(tok, cur);
      });
    });

    return Array.from(counts.values())
      .sort((a, b) => {
        // Prefer slightly boosted rule keywords if counts tie
        const ba = a.type !== "neutral" ? 0.5 : 0;
        const bb = b.type !== "neutral" ? 0.5 : 0;
        return (b.count + bb) - (a.count + ba);
      })
      .slice(0, 14);
  }

  /* -------- SAFE NON-OVERLAPPING AUTO-HIGHLIGHT -------- */
  function highlightText(rawText, incTerms, excTerms, enabled) {
    const text = String(rawText || "");
    if (!enabled || (!incTerms?.length && !excTerms?.length)) {
      return escapeHtml(text);
    }

    const spans = [];
    const addMatches = (terms, type) => {
      if (!terms) return;
      // Sort longest phrases first for clean matching
      const sorted = Array.from(new Set(terms.filter(Boolean))).sort((a, b) => b.length - a.length);
      for (const term of sorted) {
        const re = makeTermRegex(term);
        if (!re) continue;
        let m;
        let guard = 0;
        while ((m = re.exec(text)) !== null && guard < 120) {
          guard++;
          if (m[0].length === 0) break;
          spans.push({ start: m.index, end: m.index + m[0].length, type });
        }
      }
    };

    // Exclusion gets slight priority on exact overlap so red flags are never hidden
    addMatches(excTerms, "exc");
    addMatches(incTerms, "inc");

    if (!spans.length) return escapeHtml(text);

    spans.sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      if (a.type !== b.type) return a.type === "exc" ? -1 : 1;
      return (b.end - b.start) - (a.end - a.start);
    });

    // Merge non-overlapping
    const picked = [];
    let lastEnd = 0;
    for (const s of spans) {
      if (s.start >= lastEnd) {
        picked.push(s);
        lastEnd = s.end;
      }
    }

    let html = "";
    let cursor = 0;
    for (const s of picked) {
      if (s.start > cursor) html += escapeHtml(text.slice(cursor, s.start));
      html += `<mark class="hl-${s.type}">${escapeHtml(text.slice(s.start, s.end))}</mark>`;
      cursor = s.end;
    }
    if (cursor < text.length) html += escapeHtml(text.slice(cursor));
    return html;
  }

  window.LupiEngine = {
    escapeHtml,
    tokenizeQuery,
    parseBooleanAST,
    scoreAll,
    highlightText,
  };
})();
