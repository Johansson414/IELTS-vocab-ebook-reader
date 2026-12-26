/* =====================================================================
   雅思词汇电子书交互式电子书 · 前端引擎
   - 完整 22 章 / 311 页双栏电子书渲染
   - 预留 AudioController 发音接口（支持后续无缝接入 audio/uk/*.mp3 & audio/us/*.mp3）
   - 词性转换 / 易混淆 / 近义词 常驻展示、点击发音 + 跨页跳转 + 返回历史
   - 错词标星预留（读取 window.STARRED_WORDS）
   ===================================================================== */

(function () {
  "use strict";

  const DATA = window.BOOK_DATA || window.DEMO_BOOK_DATA;
  const IS_DEMO = !window.BOOK_DATA;
  const RAW_STARS = Array.isArray(window.STARRED_WORDS) ? window.STARRED_WORDS : [];
  const STARRED_SET = new Set(RAW_STARS.map(w => String(w || "").trim().toLowerCase()).filter(Boolean));

  const STORAGE_KEY = IS_DEMO ? "ielts_vocab_reader_demo_v1" : "ielts_vocab_reader_v1";

  const state = {
    currentPage: 1,
    viewMode: "book", // "book" | "starred"
    audioMode: "hook", // "hook" (本地英音包) | "tts" (浏览器英音试听)
    audioStats: null, // { uk, us, archives, mode }
    theme: "paper",
    font: "md",
    jumpHistory: [],  // [{ page, wordId, label }]
    tocOpen: false,
    searchActiveIdx: -1,
    currentSearchMatches: [],
  };

  let pageMap = new Map();
  let chapterMap = new Map();
  let allEntries = [];
  let wordIdMap = new Map();
  let bookSlugSet = new Set();
  let toastTimer = null;

  // ---------- 预留音频控制器（第二阶段直接放入 MP3 即可生效） ----------
  const AudioController = {
    currentAudio: null,
    missingCache: new Set(),

    toSlug(word) {
      return String(word || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
    },

    pulse(el) {
      if (!el) return;
      el.classList.remove("playing");
      void el.offsetWidth;
      el.classList.add("playing");
      window.setTimeout(() => el.classList.remove("playing"), 700);
    },

    stop() {
      if (this.currentAudio) {
        try { this.currentAudio.pause(); } catch (_) {}
        this.currentAudio = null;
      }
      if (window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch (_) {}
      }
    },

    async play(word, el) {
      const clean = String(word || "").trim();
      if (!clean) return;
      this.pulse(el);
      this.stop();

      const slug = this.toSlug(clean);
      const localUrl = `audio/uk/${slug}.mp3`;

      // 1. 优先尝试播放英音本地文件或 zip 内存直读音频（http:// 与 file:// 均可生效）
      if (!this.missingCache.has(localUrl)) {
        try {
          const audio = new Audio(localUrl);
          this.currentAudio = audio;
          await audio.play();
          showToast(`正在播放：${clean}`);
          return;
        } catch (_) {
          this.missingCache.add(localUrl);
        }
      }

      // 2. 若用户手动开启了浏览器试听模式，使用 Web Speech API（英音 en-GB）预览
      if (state.audioMode === "tts" && "speechSynthesis" in window) {
        try {
          const utter = new SpeechSynthesisUtterance(clean);
          utter.lang = "en-GB";
          utter.rate = 0.92;
          const voices = window.speechSynthesis.getVoices() || [];
          const preferred = voices.find(v => v.lang && v.lang.toLowerCase().startsWith("en-gb"));
          if (preferred) utter.voice = preferred;
          window.speechSynthesis.speak(utter);
          showToast(`浏览器英音试听：${clean}`);
          return;
        } catch (_) {}
      }

      // 3. 兜底提示（正常情况下词书中全部单词均已有英音）
      showToast(`暂无音频：${clean}（请放入本地英音 .zip 或点右上角开启浏览器英音）`);
    },
  };
  window.AudioController = AudioController;

  // ---------- 工具函数 ----------
  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad3(num) {
    return String(num).padStart(3, "0");
  }

  function isStarred(word) {
    if (!word || STARRED_SET.size === 0) return false;
    return STARRED_SET.has(String(word).trim().toLowerCase());
  }

  function showToast(msg, duration = 2000) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      el.classList.add("hidden");
    }, duration);
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        currentPage: state.currentPage,
        audioMode: state.audioMode,
        theme: state.theme,
        font: state.font,
      }));
    } catch (_) {}
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.currentPage && p.currentPage >= 1 && DATA && p.currentPage <= DATA.pages.length) state.currentPage = p.currentPage;
      if (p.audioMode === "hook" || p.audioMode === "tts") state.audioMode = p.audioMode;
      if (["paper", "sepia", "dark"].includes(p.theme)) state.theme = p.theme;
      if (["sm", "md", "lg"].includes(p.font)) state.font = p.font;
    } catch (_) {}
  }

  function highlightHeadwordInSentence(sentence, word) {
    const safeSentence = esc(sentence);
    const clean = String(word || "").trim();
    if (!clean || clean.length < 2) return safeSentence;
    try {
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`\\b(${escaped}(?:s|es|ed|ing|d|er|est|ly)?)\\b`, "i");
      return safeSentence.replace(re, "<strong>$1</strong>");
    } catch (_) {
      return safeSentence;
    }
  }

  function speakerSvg(cls = "speaker-icon") {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
    </svg>`;
  }

  // ---------- 索引构建 ----------
  function buildIndexes() {
    pageMap.clear();
    chapterMap.clear();
    allEntries = [];
    wordIdMap.clear();
    bookSlugSet.clear();

    for (const ch of DATA.chapters || []) {
      chapterMap.set(ch.id, ch);
    }
    for (const p of DATA.pages || []) {
      pageMap.set(p.page, p);
      if (p.type === "vocab") {
        const list = [...(p.left || []), ...(p.right || [])];
        for (const e of list) {
          allEntries.push(e);
          if (e.id) wordIdMap.set(e.id, e);
          const sl = AudioController.toSlug(e.word);
          if (sl) bookSlugSet.add(sl);
        }
      }
    }
  }

  // ---------- 目录渲染 ----------
  function renderToc() {
    const listEl = document.getElementById("tocList");
    const sumEl = document.getElementById("tocSummary");
    if (!listEl) return;

    const totalWords = allEntries.length;
    sumEl.textContent = `${DATA.chapters.length} 章 · ${DATA.pages.length} 页 · ${totalWords} 词`;

    listEl.innerHTML = DATA.chapters.map(ch => `
      <button class="toc-item" data-chapter="${ch.id}" data-start-page="${ch.startPage}">
        <span class="toc-item-left">
          <span class="toc-num">${String(ch.id).padStart(2, "0")}</span>
          <span class="toc-name">${esc(ch.title)}</span>
        </span>
        <span class="toc-meta">P${pad3(ch.startPage)}–${pad3(ch.endPage)}</span>
      </button>
    `).join("");

    listEl.querySelectorAll(".toc-item").forEach(btn => {
      btn.addEventListener("click", () => {
        const sp = parseInt(btn.getAttribute("data-start-page"), 10);
        state.viewMode = "book";
        goToPage(sp, { pushHistory: false, scrollTop: true });
        if (window.innerWidth < 1380) setTocOpen(false);
      });
    });
  }

  function updateTocActive(chapterId) {
    document.querySelectorAll(".toc-item").forEach(btn => {
      const cid = parseInt(btn.getAttribute("data-chapter"), 10);
      btn.classList.toggle("active", state.viewMode === "book" && cid === chapterId);
    });
  }

  function setTocOpen(open) {
    state.tocOpen = open;
    document.body.classList.toggle("toc-open", open);
    const backdrop = document.getElementById("tocBackdrop");
    if (backdrop) backdrop.classList.toggle("hidden", !open);
  }

  // ---------- 扩展条渲染（仅保留词书中出现的词性转换 / 易混淆 / 近义词） ----------
  function renderExtensionRow(label, cls, items, currentPage, currentWordId) {
    if (!Array.isArray(items) || items.length === 0) return "";
    const inBookItems = items.filter(item => item.page && item.wordId && pageMap.has(item.page));
    if (inBookItems.length === 0) return "";
    const chips = inBookItems.map(item => {
      const word = item.word || "";
      const gloss = [item.pos, item.cn].filter(Boolean).join(" ");
      const shortGloss = gloss.length > 16 ? gloss.slice(0, 15) + "…" : gloss;
      const jumpBadge = `<button class="rel-jump" type="button" data-jump-page="${item.page}" data-jump-word-id="${esc(item.wordId)}" data-from-page="${currentPage}" data-from-word-id="${esc(currentWordId)}" title="跳转到该词所在页 P${pad3(item.page)}">P${pad3(item.page)} ↗</button>`;
      const starPrefix = isStarred(word) ? `<span style="color:var(--star-color);font-size:11px;">★</span>` : "";
      return `<span class="rel-chip">
        <button class="rel-word-btn" type="button" data-speak="${esc(word)}" title="点击发音：${esc(word)}">${starPrefix}${esc(word)}${speakerSvg("mini-speaker")}</button>
        ${shortGloss ? `<span class="rel-gloss" title="${esc(gloss)}">${esc(shortGloss)}</span>` : ""}
        ${jumpBadge}
      </span>`;
    }).join("");

    return `<div class="ext-row">
      <span class="ext-label ${cls}">${label}</span>
      <div class="ext-items">${chips}</div>
    </div>`;
  }

  // ---------- 单个单词卡片渲染 ----------
  function renderEntry(entry, pageNo) {
    const starred = isStarred(entry.word);
    const starHtml = starred ? `<span class="star-mark" title="标星错词">★</span>` : "";
    const ipaHtml = entry.ipa ? `<span class="ipa">${esc(entry.ipa)}</span>` : "";

    const examplesHtml = (entry.examples || []).map(ex => {
      const enHtml = ex.en ? `<span class="example-en">${highlightHeadwordInSentence(ex.en, entry.word)}</span>` : "";
      const cnHtml = ex.cn ? `<span class="example-cn">${esc(ex.cn)}</span>` : "";
      return `<p class="book-line"><span class="book-tag">［例］</span>${enHtml}${cnHtml}</p>`;
    }).join("");

    const collocationsHtml = (entry.collocations || []).length
      ? `<p class="book-line"><span class="book-tag">［搭］</span>${esc(entry.collocations.join("  "))}</p>`
      : "";

    const memoryHtml = (entry.memory_notes || []).length
      ? `<p class="book-line"><span class="book-tag">［记］</span>${esc(entry.memory_notes.join("  "))}</p>`
      : "";

    const etymHtml = (entry.etymology || []).length
      ? `<div class="etymology-box">${entry.etymology.map(t => esc(t)).join("<br>")}</div>`
      : "";

    const wfRow = renderExtensionRow("词性转换", "wf", entry.word_family, pageNo, entry.id);
    const cfRow = renderExtensionRow("易混淆", "cf", entry.confusables, pageNo, entry.id);
    const syRow = renderExtensionRow("近义词", "sy", entry.synonyms, pageNo, entry.id);
    const extHtml = (wfRow || cfRow || syRow)
      ? `<div class="extensions-block">${wfRow}${cfRow}${syRow}</div>`
      : "";

    return `<section class="word-entry" id="entry-${esc(entry.id)}" data-word-id="${esc(entry.id)}">
      <div class="word-header">
        ${starHtml}
        <button class="headword-btn" type="button" data-speak="${esc(entry.word)}" title="点击发音：${esc(entry.word)}">
          <span>${esc(entry.word)}</span>${speakerSvg()}
        </button>
        ${ipaHtml}
      </div>
      <div class="word-pos-cn">${esc(entry.pos_cn)}</div>
      <div class="book-block">
        ${examplesHtml}
        ${collocationsHtml}
        ${memoryHtml}
        ${etymHtml}
      </div>
      ${extHtml}
    </section>`;
  }

  // ---------- 渲染当前书页 ----------
  function renderCurrentPage(highlightWordId = null) {
    const sheet = document.getElementById("bookSheet");
    const pageNav = document.getElementById("pageNav");
    const starFilterBtn = document.getElementById("starFilterBtn");

    starFilterBtn.classList.toggle("active", state.viewMode === "starred");

    if (state.viewMode === "starred") {
      pageNav.classList.add("hidden");
      renderStarredView(sheet);
      document.getElementById("toolbarChapter").textContent = "标星错词";
      updateTocActive(-1);
      return;
    }

    pageNav.classList.remove("hidden");
    const pageData = pageMap.get(state.currentPage);
    if (!pageData) {
      sheet.innerHTML = `<div class="book-page-loading">未找到第 ${state.currentPage} 页内容</div>`;
      return;
    }

    const ch = chapterMap.get(pageData.chapter) || { id: pageData.chapter, title: pageData.chapterTitle || "" };
    document.getElementById("toolbarChapter").textContent = `Ch ${ch.id} ${ch.title}`;
    document.getElementById("pageInput").value = pageData.page;
    document.getElementById("prevPageBtn").disabled = pageData.page <= 1;
    document.getElementById("nextPageBtn").disabled = pageData.page >= DATA.pages.length;
    updateTocActive(ch.id);

    if (pageData.type === "opener") {
      const quoteEn = pageData.quote_en ? `<p class="opener-quote-en">${esc(pageData.quote_en)}</p>` : "";
      const quoteCn = pageData.quote_cn ? `<p class="opener-quote-cn">${esc(pageData.quote_cn)}</p>` : "";
      const preview = (pageData.preview_words || [])
        .filter(pw => bookSlugSet.has(AudioController.toSlug(pw.word)))
        .map(pw => `
        <button class="opener-word-pill" type="button" data-speak="${esc(pw.word)}" title="点击发音">
          <strong>${esc(pw.word)}</strong>
          <span>${esc(pw.pos_cn || "")}</span>
        </button>
      `).join("");

      sheet.innerHTML = `
        <div class="page-running-header">
          <span class="running-chapter"><span class="chapter-badge">CHAPTER ${ch.id}</span><span>${esc(ch.title)}</span></span>
          <span>P${pad3(pageData.page)}</span>
        </div>
        <div class="chapter-opener">
          ${(quoteEn || quoteCn) ? `<div class="opener-epigraph">${quoteEn}${quoteCn}</div>` : ""}
          <div class="opener-title-block">
            <div class="opener-chapter-no">Chapter ${ch.id}</div>
            <h1 class="opener-title-cn">${esc(ch.title)}</h1>
            <div class="opener-meta">P${pad3(ch.startPage)} – P${pad3(ch.endPage)} · 共 ${ch.wordCount || 0} 词</div>
          </div>
          ${preview ? `<div class="opener-preview">${preview}</div>` : ""}
          <button class="opener-start-btn" type="button" id="startChapterBtn">开始学习本章 →</button>
        </div>
        <footer class="book-footer">
          <div class="footer-brand-box">
            <span class="footer-page-no">${pad3(pageData.page)}</span>
            <span class="footer-book-name">雅思词汇电子书 · IELTS</span>
          </div>
          <div class="footer-word-index">
            <span class="footer-book-name">Chapter ${ch.id} ${esc(ch.title)}</span>
          </div>
        </footer>
      `;
      const startBtn = document.getElementById("startChapterBtn");
      if (startBtn) {
        startBtn.addEventListener("click", () => {
          goToPage(Math.min(pageData.page + 1, DATA.pages.length), { scrollTop: true });
        });
      }
      bindSheetInteractions(sheet);
      return;
    }

    const leftEntries = pageData.left || [];
    const rightEntries = pageData.right || [];
    const allPageWords = [...leftEntries, ...rightEntries];

    const footerWordsHtml = allPageWords.map(e => {
      const sDot = isStarred(e.word) ? `<span class="star-dot">★</span>` : "";
      return `<button class="footer-word-link" type="button" data-scroll-entry="${esc(e.id)}" data-speak="${esc(e.word)}">${sDot}${esc(e.word)}</button>`;
    }).join("");

    sheet.innerHTML = `
      <div class="page-running-header">
        <span class="running-chapter"><span class="chapter-badge">${ch.id}</span><span>Chapter ${ch.id} ${esc(ch.title)}</span></span>
        <span>本页 ${allPageWords.length} 词</span>
      </div>
      <div class="book-columns">
        <div class="book-col">
          ${leftEntries.map(e => renderEntry(e, pageData.page)).join("")}
        </div>
        <div class="book-col">
          ${rightEntries.map(e => renderEntry(e, pageData.page)).join("")}
        </div>
      </div>
      <footer class="book-footer">
        <div class="footer-brand-box">
          <span class="footer-page-no">${pad3(pageData.page)}</span>
          <span class="footer-book-name">雅思词汇电子书 · IELTS</span>
        </div>
        <div class="footer-word-index">
          ${footerWordsHtml}
        </div>
      </footer>
    `;

    bindSheetInteractions(sheet);

    if (highlightWordId) {
      window.requestAnimationFrame(() => {
        const target = document.getElementById(`entry-${highlightWordId}`);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          target.classList.remove("flash-highlight");
          void target.offsetWidth;
          target.classList.add("flash-highlight");
        }
      });
    }
  }

  function renderStarredView(sheet) {
    const starredEntries = allEntries.filter(e => isStarred(e.word));
    if (starredEntries.length === 0) {
      sheet.innerHTML = `
        <div class="starred-empty">
          <div class="starred-empty-icon">★</div>
          <h2>暂无标星错词</h2>
          <p>等你运行 <code>python3 scripts/update_stars.py word1 word2</code> 即可在单词前打上 <strong>★</strong> 星号，并自动汇总在这里方便集中复习。</p>
          <p style="font-size:12.5px;color:var(--text-muted);">预留文件：<code>data/starred_words.json</code> / <code>scripts/update_stars.py</code></p>
          <button class="opener-start-btn" type="button" id="backToBookBtn" style="margin-top:16px;">返回电子书</button>
        </div>
      `;
      document.getElementById("backToBookBtn").addEventListener("click", () => {
        state.viewMode = "book";
        renderCurrentPage();
      });
      return;
    }

    sheet.innerHTML = `
      <div class="page-running-header">
        <span class="running-chapter"><span class="chapter-badge">★</span><span>标星错词汇总</span></span>
        <span>共 ${starredEntries.length} 词</span>
      </div>
      <div class="starred-view">
        <div class="starred-grid">
          ${starredEntries.map(e => `
            <div class="starred-card" data-jump-page="${e.page}" data-jump-word-id="${esc(e.id)}">
              <div class="starred-card-top">
                <span class="starred-card-word"><span style="color:var(--star-color);margin-right:4px;">★</span>${esc(e.word)}</span>
                <span class="starred-card-page">P${pad3(e.page)} ↗</span>
              </div>
              <div class="starred-card-cn">${esc(e.pos_cn)}</div>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    sheet.querySelectorAll(".starred-card").forEach(card => {
      card.addEventListener("click", () => {
        const pg = parseInt(card.getAttribute("data-jump-page"), 10);
        const wid = card.getAttribute("data-jump-word-id");
        state.viewMode = "book";
        goToPage(pg, { highlightWordId: wid });
      });
    });
  }

  function bindSheetInteractions(sheet) {
    // 点击任意单词发音（主词、扉页词、词性转换/易混淆/近义词、页脚索引词）
    sheet.querySelectorAll("[data-speak]").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        const word = btn.getAttribute("data-speak");
        const scrollId = btn.getAttribute("data-scroll-entry");
        if (scrollId) {
          const target = document.getElementById(`entry-${scrollId}`);
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.classList.remove("flash-highlight");
            void target.offsetWidth;
            target.classList.add("flash-highlight");
          }
        }
        AudioController.play(word, btn);
      });
    });

    // 点击 Pxxx ↗ 跳转到对应词所在页，并压入返回历史
    sheet.querySelectorAll(".rel-jump").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        const targetPage = parseInt(btn.getAttribute("data-jump-page"), 10);
        const targetWordId = btn.getAttribute("data-jump-word-id") || null;
        const fromPage = parseInt(btn.getAttribute("data-from-page"), 10);
        const fromWordId = btn.getAttribute("data-from-word-id") || null;
        if (!isNaN(targetPage)) {
          pushJumpHistory(fromPage, fromWordId);
          state.viewMode = "book";
          goToPage(targetPage, { highlightWordId: targetWordId });
        }
      });
    });
  }

  // ---------- 跳转与返回历史 ----------
  function pushJumpHistory(page, wordId) {
    if (!page) return;
    state.jumpHistory.push({ page, wordId });
    if (state.jumpHistory.length > 25) state.jumpHistory.shift();
    updateBackButton();
  }

  function updateBackButton() {
    const btn = document.getElementById("backJumpBtn");
    const label = document.getElementById("backJumpLabel");
    if (!btn || !label) return;
    if (state.jumpHistory.length === 0) {
      btn.classList.add("hidden");
    } else {
      const top = state.jumpHistory[state.jumpHistory.length - 1];
      label.textContent = `P${pad3(top.page)}`;
      btn.classList.remove("hidden");
    }
  }

  function goBackJump() {
    if (state.jumpHistory.length === 0) return;
    const prev = state.jumpHistory.pop();
    updateBackButton();
    state.viewMode = "book";
    goToPage(prev.page, { highlightWordId: prev.wordId });
  }

  function goToPage(pageNo, options = {}) {
    const maxP = DATA.pages.length;
    const clamped = Math.max(1, Math.min(maxP, parseInt(pageNo, 10) || 1));
    state.currentPage = clamped;
    savePrefs();
    renderCurrentPage(options.highlightWordId || null);
    if (!options.highlightWordId && options.scrollTop !== false) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  // ---------- 全局即时搜索 ----------
  function runSearch(query) {
    const q = query.trim().toLowerCase();
    const resBox = document.getElementById("searchResults");
    const clearBtn = document.getElementById("searchClear");
    clearBtn.classList.toggle("hidden", !q);

    if (!q) {
      resBox.classList.add("hidden");
      state.currentSearchMatches = [];
      state.searchActiveIdx = -1;
      return;
    }

    // 纯数字或 pXXX 直接提示页码跳转
    const pageNumMatch = q.match(/^p?(\d{1,3})$/);
    const matches = [];
    if (pageNumMatch) {
      const pn = parseInt(pageNumMatch[1], 10);
      if (pn >= 1 && pn <= DATA.pages.length) {
        const pd = pageMap.get(pn);
        matches.push({
          type: "page",
          page: pn,
          word: `跳转到第 ${pad3(pn)} 页`,
          cn: pd ? `Chapter ${pd.chapter} ${pd.chapterTitle || ""}` : "",
        });
      }
    }

    // 前缀匹配 > 子串匹配 > 中文释义匹配
    const prefix = [];
    const contains = [];
    const cnMatch = [];
    for (const e of allEntries) {
      const wl = (e.word || "").toLowerCase();
      const cn = (e.pos_cn || "").toLowerCase();
      if (wl === q) {
        prefix.unshift({ type: "word", entry: e });
      } else if (wl.startsWith(q)) {
        prefix.push({ type: "word", entry: e });
      } else if (wl.includes(q)) {
        contains.push({ type: "word", entry: e });
      } else if (cn.includes(q)) {
        cnMatch.push({ type: "word", entry: e });
      }
      if (prefix.length >= 25) break;
    }

    const combined = [...matches, ...prefix, ...contains, ...cnMatch].slice(0, 20);
    state.currentSearchMatches = combined;
    state.searchActiveIdx = combined.length > 0 ? 0 : -1;

    if (combined.length === 0) {
      resBox.innerHTML = `<div class="search-empty">未找到 “${esc(query)}”</div>`;
      resBox.classList.remove("hidden");
      return;
    }

    resBox.innerHTML = combined.map((m, idx) => {
      if (m.type === "page") {
        return `<div class="search-item ${idx === 0 ? "active" : ""}" data-idx="${idx}">
          <span class="search-item-main">
            <span class="search-item-word">${esc(m.word)}</span>
            <span class="search-item-cn">${esc(m.cn)}</span>
          </span>
          <span class="search-item-page">P${pad3(m.page)}</span>
        </div>`;
      }
      const e = m.entry;
      const star = isStarred(e.word) ? `<span style="color:var(--star-color);margin-right:3px;">★</span>` : "";
      return `<div class="search-item ${idx === 0 ? "active" : ""}" data-idx="${idx}">
        <span class="search-item-main">
          <span class="search-item-word">${star}${esc(e.word)}</span>
          <span class="search-item-cn">${esc(e.pos_cn)}</span>
        </span>
        <span class="search-item-page">P${pad3(e.page)}</span>
      </div>`;
    }).join("");

    resBox.classList.remove("hidden");
    resBox.querySelectorAll(".search-item").forEach(item => {
      item.addEventListener("mousedown", ev => {
        ev.preventDefault();
        selectSearchResult(parseInt(item.getAttribute("data-idx"), 10));
      });
    });
  }

  function selectSearchResult(idx) {
    const m = state.currentSearchMatches[idx];
    if (!m) return;
    document.getElementById("searchResults").classList.add("hidden");
    document.getElementById("searchInput").blur();
    if (state.viewMode === "book") {
      pushJumpHistory(state.currentPage, null);
    }
    state.viewMode = "book";
    if (m.type === "page") {
      goToPage(m.page, { scrollTop: true });
    } else {
      goToPage(m.entry.page, { highlightWordId: m.entry.id });
    }
  }

  // ---------- 主题 / 字号 / 音频模式应用 ----------
  function applySettings() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("data-font", state.font);

    document.querySelectorAll("#themeGroup .seg-btn").forEach(b => {
      b.classList.toggle("active", b.getAttribute("data-theme") === state.theme);
    });
    document.querySelectorAll("#fontGroup .seg-btn").forEach(b => {
      b.classList.toggle("active", b.getAttribute("data-font") === state.font);
    });

    const audioBtn = document.getElementById("audioModeBtn");
    const audioLabel = document.getElementById("audioModeLabel");
    const stats = state.audioStats;
    const hasLocal = stats && stats.uk > 0;
    audioBtn.classList.remove("tts-on", "local-ready");
    if (hasLocal && state.audioMode !== "tts") {
      audioBtn.classList.add("local-ready");
      audioLabel.textContent = "英音就绪";
      const modeText = stats.mode === "zip-stream" ? "压缩包直读（无需解压）" : "本地音频文件";
      audioBtn.title = `已加载 ${modeText}：英音 ${stats.uk} 词`;
    } else if (state.audioMode === "tts" || (IS_DEMO && !hasLocal)) {
      audioBtn.classList.add("tts-on");
      audioLabel.textContent = IS_DEMO && !hasLocal ? "演示 · 浏览器英音" : "浏览器英音";
      audioBtn.title = "使用浏览器内置 en-GB 语音试听（放入本地音频 .zip 后自动优先播放）";
    } else {
      audioLabel.textContent = "英音发音";
    }
  }

  // ---------- 事件绑定 ----------
  function bindGlobalEvents() {
    document.getElementById("tocToggleBtn").addEventListener("click", () => setTocOpen(!state.tocOpen));
    document.getElementById("tocCloseBtn").addEventListener("click", () => setTocOpen(false));
    document.getElementById("tocBackdrop").addEventListener("click", () => setTocOpen(false));

    document.getElementById("bookBrand").addEventListener("click", () => {
      state.viewMode = "book";
      goToPage(1, { scrollTop: true });
    });

    document.getElementById("backJumpBtn").addEventListener("click", goBackJump);

    document.getElementById("starFilterBtn").addEventListener("click", () => {
      state.viewMode = state.viewMode === "starred" ? "book" : "starred";
      renderCurrentPage();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    document.getElementById("prevPageBtn").addEventListener("click", () => {
      if (state.currentPage > 1) goToPage(state.currentPage - 1);
    });
    document.getElementById("nextPageBtn").addEventListener("click", () => {
      if (state.currentPage < DATA.pages.length) goToPage(state.currentPage + 1);
    });

    const pageInput = document.getElementById("pageInput");
    pageInput.addEventListener("change", () => goToPage(pageInput.value));
    pageInput.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        goToPage(pageInput.value);
        pageInput.blur();
      }
    });

    document.querySelectorAll("#themeGroup .seg-btn").forEach(b => {
      b.addEventListener("click", () => {
        state.theme = b.getAttribute("data-theme");
        applySettings();
        savePrefs();
      });
    });

    document.querySelectorAll("#fontGroup .seg-btn").forEach(b => {
      b.addEventListener("click", () => {
        state.font = b.getAttribute("data-font");
        applySettings();
        savePrefs();
      });
    });

    document.getElementById("audioModeBtn").addEventListener("click", () => {
      state.audioMode = state.audioMode === "hook" ? "tts" : "hook";
      applySettings();
      savePrefs();
      showToast(state.audioMode === "tts"
        ? "已开启浏览器英音试听（有压缩包音频的词仍优先播放本地英音包）"
        : "已切换回 本地英音包模式"
      );
    });

    // 搜索框交互
    const searchInput = document.getElementById("searchInput");
    const searchResults = document.getElementById("searchResults");
    searchInput.addEventListener("input", () => runSearch(searchInput.value));
    searchInput.addEventListener("focus", () => {
      if (searchInput.value.trim()) runSearch(searchInput.value);
    });
    searchInput.addEventListener("blur", () => {
      window.setTimeout(() => searchResults.classList.add("hidden"), 160);
    });
    searchInput.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (state.currentSearchMatches.length) {
          state.searchActiveIdx = (state.searchActiveIdx + 1) % state.currentSearchMatches.length;
          updateSearchHighlight();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (state.currentSearchMatches.length) {
          state.searchActiveIdx = (state.searchActiveIdx - 1 + state.currentSearchMatches.length) % state.currentSearchMatches.length;
          updateSearchHighlight();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (state.searchActiveIdx >= 0) selectSearchResult(state.searchActiveIdx);
      } else if (e.key === "Escape") {
        searchResults.classList.add("hidden");
        searchInput.blur();
      }
    });
    document.getElementById("searchClear").addEventListener("click", () => {
      searchInput.value = "";
      runSearch("");
      searchInput.focus();
    });

    // 键盘快捷键
    document.addEventListener("keydown", e => {
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      const isTyping = tag === "input" || tag === "textarea";

      if (e.key === "/" && !isTyping) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
        return;
      }
      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        goBackJump();
        return;
      }
      if (isTyping) return;

      if (e.key === "ArrowLeft" && state.viewMode === "book" && state.currentPage > 1) {
        goToPage(state.currentPage - 1);
      } else if (e.key === "ArrowRight" && state.viewMode === "book" && state.currentPage < DATA.pages.length) {
        goToPage(state.currentPage + 1);
      } else if (e.key.toLowerCase() === "m") {
        setTocOpen(!state.tocOpen);
      }
    });
  }

  function updateSearchHighlight() {
    document.querySelectorAll("#searchResults .search-item").forEach((el, idx) => {
      el.classList.toggle("active", idx === state.searchActiveIdx);
      if (idx === state.searchActiveIdx) el.scrollIntoView({ block: "nearest" });
    });
  }

  // ---------- 启动 ----------
  function init() {
    if (!DATA || !Array.isArray(DATA.pages) || DATA.pages.length === 0) {
      const sheet = document.getElementById("bookSheet");
      sheet.innerHTML = `<div class="book-page-loading">尚未检测到书籍数据文件 data/book_data.js</div>`;
      return;
    }

    loadPrefs();
    buildIndexes();
    document.getElementById("totalPagesLabel").textContent = DATA.pages.length;
    document.getElementById("pageInput").max = DATA.pages.length;
    document.getElementById("starCount").textContent = STARRED_SET.size;

    applySettings();
    renderToc();
    bindGlobalEvents();

    // 支持大屏默认展开目录
    if (window.innerWidth >= 1440) {
      setTocOpen(true);
    }

    const brandTitleEl = document.getElementById("brandTitle");
    if (brandTitleEl && DATA.title) brandTitleEl.textContent = DATA.title;
    if (DATA.title) document.title = DATA.title;
    if (state.currentPage > DATA.pages.length) state.currentPage = 1;
    if (IS_DEMO && state.audioMode !== "tts") {
      state.audioMode = "tts";
      applySettings();
    }

    renderCurrentPage();

    // 探测零解压音频服务状态（/api/audio-status）
    if (location.protocol.startsWith("http")) {
      fetch("/api/audio-status", { cache: "no-store" })
        .then(r => (r.ok ? r.json() : null))
        .then(stats => {
          if (stats && (stats.uk > 0 || stats.us > 0)) {
            state.audioStats = stats;
            if (IS_DEMO && stats.uk > 0) state.audioMode = "hook";
            applySettings();
          }
        })
        .catch(() => {});
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
