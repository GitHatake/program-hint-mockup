/* プログラムヒント集 モックアップ
 * - データは data/hints.js（window.HINT_DATA）。fetch しないので file:// で開いても動く
 * - データ由来の文字列は必ず textContent で入れる（innerHTML は使わない。投稿された文章を安全に表示するため）
 */
(() => {
  "use strict";

  const DATA = window.HINT_DATA;
  if (!DATA || !Array.isArray(DATA.hints)) {
    document.getElementById("main").textContent = "データ（data/hints.js）を読み込めませんでした。";
    return;
  }
  const TAX = DATA.taxonomy;
  const DEPTS = TAX.depts.map((d) => d.code);
  const DEPT_NAME = Object.fromEntries(TAX.depts.map((d) => [d.code, d.name]));
  const SOURCE_NAME = TAX.sources;
  // 部門のアイコン（飾り。読み上げでは部門名を使う）: ビーバー・カブ（オオカミの子）・ボーイ（コンパス）
  const DEPT_EMOJI = { all: "📚", BVS: "🦫", CS: "🐺", BS: "🧭" };
  const deptBubble = (h) => el("span", { class: `dept-bubble dept-${h.dept[0]}`, "aria-hidden": "true", text: DEPT_EMOJI[h.dept[0]] || "📚" });

  // ------------------------------------------------------------ ブラウザ内の保存（デモ用）
  const store = {
    get(key, fallback) {
      try {
        const v = window.localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback; // 保存できない環境（プライベートモードなど）では保存なしで動かす
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    },
  };
  const KEY_TRIED = "phint.tried.v1";

  // ------------------------------------------------------------ データ
  const norm = (s) => String(s || "").normalize("NFKC").toLowerCase();
  const squash = (s) => norm(s).replace(/\s+/g, "");
  const sectionKeys = ["aims", "steps", "guidance", "safety", "reflection", "development", "advancement", "appendix"];

  function haystack(h) {
    const parts = [h.title, ...(h.altTitles || []), h.summary.text, h.season, ...Object.values(h.resources)];
    sectionKeys.forEach((k) => (h[k] || []).forEach((s) => parts.push(s.label || "", s.text)));
    Object.values(h.categories).forEach((vs) => parts.push(...vs));
    parts.push(...h.themes, ...h.dept.map((d) => DEPT_NAME[d]));
    return squash(parts.join(" "));
  }

  /** 表示するヒント（日本連盟ヒント集 ＋ 将来の投稿）。投稿はフェーズ 3 で追加する */
  function loadHints() {
    const extra = typeof window.HINT_EXTRA === "function" ? window.HINT_EXTRA() : [];
    return [...DATA.hints, ...extra].map((h, i) => Object.assign({}, h, { _order: i, _hay: haystack(h) }));
  }
  let HINTS = loadHints();
  const byId = () => Object.fromEntries(HINTS.map((h) => [h.id, h]));

  // ------------------------------------------------------------ 状態
  const state = {
    dept: "all",
    cats: {}, // 分類軸 → Set(値)。部門タブを選んだときだけ使う
    themes: new Set(),
    sources: new Set(),
    q: "",
    sort: "no",
  };
  const tried = new Set(store.get(KEY_TRIED, []));

  // ------------------------------------------------------------ DOM ヘルパー
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    });
    children.flat(Infinity).forEach((c) => {
      if (c === null || c === undefined || c === false) return;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    });
    return node;
  }
  const $ = (id) => document.getElementById(id);
  const firstLine = (s) => String(s || "").split("\n")[0];

  // ------------------------------------------------------------ 絞り込み
  function matches(h) {
    if (state.dept !== "all" && !h.dept.includes(state.dept)) return false;
    if (state.dept !== "all") {
      for (const [axis, sel] of Object.entries(state.cats)) {
        if (sel.size && !(h.categories[axis] || []).some((v) => sel.has(v))) return false;
      }
    }
    if (state.themes.size && !h.themes.some((t) => state.themes.has(t))) return false;
    if (state.sources.size && !state.sources.has(h.source)) return false;
    if (state.q) {
      const tokens = norm(state.q).split(/\s+/).filter(Boolean);
      if (!tokens.every((t) => h._hay.includes(t))) return false;
    }
    return true;
  }

  function sorted(list) {
    const deptRank = (h) => DEPTS.indexOf(h.dept[0]);
    const byNo = (a, b) => deptRank(a) - deptRank(b) || Number(a.no) - Number(b.no) || a._order - b._order;
    if (state.sort === "new") {
      // 投稿（新しい順）→ 日本連盟ヒント集（番号順）
      return [...list].sort((a, b) =>
        (b.createdAt || "").localeCompare(a.createdAt || "") || byNo(a, b));
    }
    if (state.sort === "tried") {
      return [...list].sort((a, b) => triedCount(b) - triedCount(a) || byNo(a, b));
    }
    return [...list].sort(byNo);
  }
  const triedCount = (h) => (h.triedBase || 0) + (tried.has(h.id) ? 1 : 0);

  function activeFilterCount() {
    let n = state.themes.size + state.sources.size;
    if (state.dept !== "all") Object.values(state.cats).forEach((s) => (n += s.size));
    return n;
  }

  // ------------------------------------------------------------ 一覧
  function renderTabs() {
    const tabs = $("tabs");
    tabs.replaceChildren();
    const entries = [["all", "すべて"], ...DEPTS.map((d) => [d, DEPT_NAME[d]])];
    entries.forEach(([code, name]) => {
      const n = code === "all" ? HINTS.length : HINTS.filter((h) => h.dept.includes(code)).length;
      tabs.append(el("button", {
        class: `tab dept-${code}`, type: "button", "aria-pressed": String(state.dept === code),
        onclick: () => { state.dept = code; state.cats = {}; renderAll(); },
      }, el("span", { class: "emoji", "aria-hidden": "true", text: DEPT_EMOJI[code] }),
      name, el("span", { class: "n", text: `${n} 件` })));
    });
  }

  function chip(label, pressed, onClick, count) {
    return el("button", { class: "chip", type: "button", "aria-pressed": String(pressed), onclick: onClick },
      label, count !== undefined ? el("span", { class: "n", text: count }) : null);
  }

  function toggle(set, value) {
    if (set.has(value)) set.delete(value); else set.add(value);
    renderAll();
  }

  function renderFilters() {
    const body = $("filters-body");
    body.replaceChildren();
    const scope = state.dept === "all" ? HINTS : HINTS.filter((h) => h.dept.includes(state.dept));
    if (state.dept !== "all") {
      Object.entries(TAX.categories[state.dept] || {}).forEach(([axis, values]) => {
        const sel = state.cats[axis] || (state.cats[axis] = new Set());
        body.append(el("div", { class: "facet" },
          el("p", { class: "facet-name", text: axis }),
          el("div", { class: "chips" }, values.map((v) => chip(v, sel.has(v), () => toggle(sel, v),
            scope.filter((h) => (h.categories[axis] || []).includes(v)).length)))));
      });
    }
    body.append(el("div", { class: "facet" },
      el("p", { class: "facet-name", text: "テーマ（部門をまたいで探す）" }),
      el("div", { class: "chips" }, TAX.themes.map((t) => chip(t, state.themes.has(t), () => toggle(state.themes, t),
        scope.filter((h) => h.themes.includes(t)).length)))));
    body.append(el("div", { class: "facet" },
      el("p", { class: "facet-name", text: "出典" }),
      el("div", { class: "chips" }, Object.entries(SOURCE_NAME).map(([code, name]) =>
        chip(name, state.sources.has(code), () => toggle(state.sources, code),
          scope.filter((h) => h.source === code).length)))));
    const n = activeFilterCount();
    $("filter-count").textContent = n ? `${n} 件選択中` : "";
    if (n) {
      body.append(el("button", {
        class: "btn clear-filters", type: "button",
        onclick: () => { state.cats = {}; state.themes.clear(); state.sources.clear(); renderAll(); },
      }, "絞り込みをすべて外す"));
    }
  }

  /** カードに出す要点（情報があるものだけ、最大 3 つ）: [アイコンの種類, 名前, 値] */
  function facts(h) {
    const r = h.resources;
    const out = [];
    if (r.people) out.push(["people", "人数", firstLine(r.people)]);
    if (r.time) out.push(["time", "時間", r.time.split("\n").join(" / ")]);
    const place = r.place ? firstLine(r.place) : (h.categories["実施場所"] || []).join("・");
    if (place) out.push(["place", "場所", place]);
    const season = h.season ? firstLine(h.season) : (h.categories["季節"] || []).join("・");
    if (season) out.push(["season", "季節", season]);
    return out.slice(0, 3);
  }

  function card(h) {
    const cats = Object.values(h.categories).flat();
    const tags = [...cats.slice(0, 3).map((c) => el("li", { text: c })),
      ...h.themes.slice(0, 2).map((t) => el("li", { class: "theme", text: t }))];
    const pending = h.status === "pending";
    // カードは <article>。題名をリンクにし、CSS でリンクの押せる範囲をカード全体に広げる
    return el("li", {},
      el("article", { class: `card dept-${h.dept[0]}`, "data-id": h.id },
      el("div", { class: "card-top" },
        deptBubble(h),
        el("span", { class: `dept-label dept-${h.dept[0]}`, text: h.dept.map((d) => DEPT_NAME[d]).join("・") }),
        h.source === "official" ? el("span", { class: "card-no", text: `No.${h.no}` }) : null),
      el("h3", { class: "card-title" },
        el("a", { class: "card-link", href: hintHref(h.id), onclick: (e) => noteOpenFromList(e, h.id), text: h.title })),
      el("p", { class: "card-summary", text: h.summary.text }),
      el("ul", { class: "facts" }, facts(h).map(([kind, name, v]) =>
        el("li", { class: `fact fact-${kind}`, title: `${name}: ${v}` },
          el("span", { class: "visually-hidden", text: `${name}: ` }), el("span", { class: "fact-value", text: v })))),
      el("ul", { class: "tags" }, tags),
      el("div", { class: "card-foot" },
        // 出典はほとんどが「日本連盟ヒント集」なので、カードでは投稿のときだけ示す（詳細ではいつも示す）
        h.source === "official" ? el("span", {}) :
          el("span", { class: `badge ${pending ? "pending" : h.source}`, text: pending ? "確認待ち（デモ）" : SOURCE_NAME[h.source] }),
        el("span", { class: "tried-count", text: `やってみた ${triedCount(h)}` }))));
  }

  function renderList() {
    const list = sorted(HINTS.filter(matches));
    const cards = $("cards");
    cards.replaceChildren(...list.map(card));
    $("empty").hidden = list.length > 0;
    $("count").textContent = `${list.length} 件のヒント`;
  }

  function renderAll() {
    renderTabs();
    renderFilters();
    renderList();
  }

  // ------------------------------------------------------------ 詳細
  const SECTIONS = [
    ["aims", "ねらい（育てたい力）"],
    ["@resources", "必要リソース"],
    ["steps", "進め方"],
    ["guidance", "指導のポイント"],
    ["safety", "安全上の留意点"],
    ["reflection", "ふりかえり"],
    ["development", "アレンジ・発展"],
    ["advancement", "進歩課目との関連"],
    ["appendix", "付録"],
  ];
  const RESOURCE_ROWS = [["people", "人数"], ["time", "時間"], ["place", "場所"], ["@season", "季節"],
    ["materials", "準備物"], ["budget", "予算"], ["leaders", "指導者の体制"]];

  function textSection(title, items) {
    if (!items || !items.length) return null;
    return el("section", { class: "sec" }, el("h3", { text: title }),
      items.map((s) => [s.label ? el("h4", { text: s.label }) : null, el("p", { class: "text", text: s.text })]));
  }

  function resourceSection(h) {
    const rows = RESOURCE_ROWS.map(([k, name]) => [name, k === "@season" ? h.season : h.resources[k]])
      .filter(([, v]) => v && v.trim());
    if (!rows.length) return null;
    return el("section", { class: "sec" }, el("h3", { text: "必要リソース" }),
      el("table", { class: "res-table" }, el("tbody", {}, rows.map(([name, v]) =>
        el("tr", {}, el("th", { scope: "row", text: name }), el("td", { text: v }))))));
  }

  /** opts.forPrint: 印刷用の写し（id を付けない。モーダルの aria-labelledby と重複させないため）
   *  opts.noActions: 操作ボタンを出さない（投稿前の確認画面で使う） */
  function detailBody(h, opts = {}) {
    const forPrint = !!opts.forPrint;
    const isTried = tried.has(h.id);
    const tags = [...Object.entries(h.categories).flatMap(([axis, vs]) => vs.map((v) => el("li", { title: axis, text: v }))),
      ...h.themes.map((t) => el("li", { class: "theme", text: t }))];
    const head = el("header", { class: "detail-head" },
      el("div", { class: "card-top" },
        deptBubble(h),
        el("span", { class: `dept-label dept-${h.dept[0]}`, text: h.dept.map((d) => DEPT_NAME[d]).join("・") }),
        h.source === "official" ? el("span", { class: "card-no", text: `No.${h.no}` }) : null,
        el("span", { class: `badge ${h.status === "pending" ? "pending" : h.source}`,
          text: h.status === "pending" ? "確認待ち（デモ）" : SOURCE_NAME[h.source] })),
      el("h2", { class: "detail-title", id: forPrint ? null : "detail-title", text: h.title }),
      h.altTitles && h.altTitles.length ? el("p", { class: "alt-titles", text: `別名: ${h.altTitles.join(" ／ ")}` }) : null,
      h.author || h.region ? el("p", { class: "alt-titles", text: `投稿: ${h.author || "（名前なし）"}${h.region ? `（${h.region}）` : ""}` }) : null,
      h.basedOn ? el("p", { class: "alt-titles" }, "元にしたヒント: ",
        byId()[h.basedOn] ? el("a", { href: `#/hint/${encodeURIComponent(h.basedOn)}`, text: byId()[h.basedOn].title }) : h.basedOn) : null,
      el("ul", { class: "tags" }, tags),
      opts.noActions ? null : el("div", { class: "detail-actions" },
        // いちばん押してほしい「やってみた！」を主ボタンに。押したあとは縁取りの「やってみた（済）」になる
        el("button", {
          class: `btn ${isTried ? "tried-on" : "btn-primary"}`, type: "button", "aria-pressed": String(isTried),
          onclick: () => toggleTried(h.id),
        }, isTried ? "✓ やってみた！（済）" : "✓ やってみた！", el("span", { class: "n", text: ` ${triedCount(h)}` })),
        el("a", { class: "btn", href: `#/post?from=${encodeURIComponent(h.id)}` }, "アレンジを投稿"),
        el("button", { class: "btn", type: "button", onclick: () => window.print() }, "印刷する"),
        el("a", { class: "btn", href: `#/suggest/${encodeURIComponent(h.id)}` }, "修正を提案")));

    // 閉じるは右上の丸いボタン（StageFlow のモーダルと同じ位置）。下へ読み進めても右上に残る（.detail-bar）
    const bar = opts.noActions || forPrint ? null : el("div", { class: "detail-bar" },
      el("button", { class: "btn btn-icon close", type: "button", "aria-label": "閉じる", title: "閉じる", onclick: () => closeHint() },
        el("span", { "aria-hidden": "true", text: "×" })));

    const parts = [bar, head];
    if (h.sourceNote) parts.push(el("p", { class: "note", text: `ご注意: ${h.sourceNote}` }));
    parts.push(el("section", { class: "sec" }, el("h3", { text: "概要" }),
      h.summary.label ? el("h4", { text: h.summary.label }) : null,
      el("p", { class: "text", text: h.summary.text })));
    SECTIONS.forEach(([key, title]) => {
      parts.push(key === "@resources" ? resourceSection(h) : textSection(title, h[key]));
    });
    if (h.pdfs && h.pdfs.length) {
      parts.push(el("section", { class: "sec" }, el("h3", { text: "元資料" }),
        el("ul", { class: "pdf-links" }, h.pdfs.map((p) =>
          el("li", {}, el("a", { href: p.url, target: "_blank", rel: "noopener" }, p.label))))));
    }
    parts.push(el("p", { class: "print-foot", text: "プログラムヒント集（検討用の非公式モックアップ）より印刷" }));
    return parts.filter(Boolean);
  }

  /** 詳細をモーダルと印刷用の写しの両方に描く */
  function renderDetail(h) {
    $("detail-body").replaceChildren(...detailBody(h));
    $("print-area").replaceChildren(...detailBody(h, { forPrint: true }));
    document.body.classList.add("has-hint");
  }

  function toggleTried(id) {
    if (tried.has(id)) tried.delete(id); else tried.add(id);
    store.set(KEY_TRIED, [...tried]);
    const h = byId()[id];
    if (h) renderDetail(h);
    renderList();
  }

  const hintHref = (id) => `#/hint/${encodeURIComponent(id)}`;
  // 一覧のカードから開いたか（閉じるときに履歴を戻すか、一覧の URL にするかを決める）と、どのカードから開いたか
  let openedFromList = false;
  let openerId = null;
  /** カードのリンクを押したとき。Ctrl・Shift などを押しながらのとき（新しいタブ・窓で開く）は、この画面では開かない */
  function noteOpenFromList(e, id) {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    openedFromList = true;
    openerId = id;
  }
  function closeHint() {
    const dlg = $("detail");
    if (dlg.open) dlg.close(); // close イベントで URL を戻す
  }
  $("detail").addEventListener("close", () => {
    document.body.classList.remove("has-hint");
    $("print-area").replaceChildren();
    if (location.hash.startsWith("#/hint/")) {
      if (openedFromList) history.back();
      else location.hash = "#/";
    }
    // ブラウザは開く前のカードへフォーカスを戻すが、「やってみた」で一覧を描き直すと元のカードはなくなっている。
    // そのときは同じヒントの新しいカードへ戻す（キーボードで操作している人が、一覧の先頭からやり直さずにすむように）
    const lost = !document.activeElement || document.activeElement === document.body;
    if (openerId && lost) {
      const link = document.querySelector(`.card[data-id="${CSS.escape(openerId)}"] .card-link`);
      if (link) link.focus();
    }
    openedFromList = false;
    openerId = null;
  });
  // 背景（::backdrop）をクリックしたら閉じる
  $("detail").addEventListener("click", (e) => {
    if (e.target === $("detail")) closeHint();
  });

  /** スマホの詳細シート: いちばん上まで戻した状態で下へ引くと、指についてきて、十分に引いたら閉じる（上端のつまみの合図どおり）。
   *  上へ・横への動きや、途中まで読み進めた状態からの動きは、ふつうのスクロールのまま */
  function setupSheetSwipe() {
    const dlg = $("detail");
    const isSheet = window.matchMedia("(max-width: 639px)"); // CSS で詳細がシートになる幅と同じ
    const START_PX = 8;   // これより小さい動きは「押す」とみなす（タップでボタンが押せるように）
    const CLOSE_PX = 100; // これ以上引いたら閉じる（画面の高さの 1〜2 割。うっかり閉じない程度）
    let startX = 0, startY = null, dy = 0, dragging = false;

    const settle = () => {
      dlg.style.transition = "transform 200ms ease-out"; // 戻る動き（動きを抑える設定では CSS 側で 0 秒になる）
      dlg.style.transform = "";
      dlg.addEventListener("transitionend", () => { dlg.style.transition = ""; }, { once: true });
    };
    dlg.addEventListener("touchstart", (e) => {
      startY = null;
      dragging = false;
      if (!isSheet.matches || e.touches.length !== 1 || dlg.scrollTop > 0) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dy = 0;
    }, { passive: true });
    dlg.addEventListener("touchmove", (e) => {
      if (startY === null) return;
      const ddx = e.touches[0].clientX - startX;
      const ddy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(ddy) < START_PX) return;
        if (ddy < 0 || Math.abs(ddx) > Math.abs(ddy)) { startY = null; return; } // 上・横はふつうのスクロール
        dragging = true;
        dlg.style.transition = "none";
      }
      e.preventDefault(); // 引いている間は、中身の跳ね返りやページの引っぱり更新を起こさない
      dy = Math.max(0, ddy);
      dlg.style.transform = `translateY(${dy}px)`;
    }, { passive: false });
    dlg.addEventListener("touchend", () => {
      if (!dragging) { startY = null; return; }
      dragging = false;
      startY = null;
      if (dy >= CLOSE_PX) {
        dlg.style.transition = "";
        dlg.style.transform = "";
        closeHint();
      } else {
        settle();
      }
    });
    dlg.addEventListener("touchcancel", () => {
      if (dragging) settle();
      dragging = false;
      startY = null;
    });
  }

  function showHint(id) {
    const h = byId()[id];
    const dlg = $("detail");
    if (!h) {
      if (dlg.open) dlg.close();
      return false;
    }
    renderDetail(h);
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    document.title = `${h.title}｜プログラムヒント集（モックアップ）`;
    return true;
  }

  // ------------------------------------------------------------ 固定ページ（フェーズ 3 で中身を作る）
  const PAGES = window.HINT_PAGES || {};
  function showPage(name, arg) {
    const page = $("view-page");
    const render = PAGES[name];
    page.replaceChildren(...(render ? render(arg, { el, HINTS, byId: byId(), TAX, DEPT_NAME, store, refresh })
      : [el("h2", { text: "準備中" }), el("p", { text: "このページはまだありません。" }), el("a", { href: "#/" }, "一覧に戻る")]));
    $("view-list").hidden = true;
    page.hidden = false;
    window.scrollTo(0, 0);
    focusHeading(page.querySelector("h2"));
  }

  /** 画面が切り替わったら、その見出しへフォーカスを移す（読み上げで、画面が変わったことと題名が伝わるように）。
   *  scroll: 見出しが見える位置まで動かす（既定は動かさない。呼ぶ側でスクロール位置を決めているため） */
  function focusHeading(node, scroll = false) {
    if (!node) return;
    node.setAttribute("tabindex", "-1");
    node.focus({ preventScroll: !scroll });
  }

  /** 投稿などでデータが変わったときに一覧を作り直す */
  function refresh() {
    HINTS = loadHints();
    renderAll();
  }

  // ------------------------------------------------------------ 画面の切り替え（URL の # で決める）
  /** スマホの下部メニューで、いまの画面を示す */
  function markNav(view) {
    document.querySelectorAll("#bottom-nav .nav-tab").forEach((a) => {
      if (a.dataset.view === view) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  function route() {
    const hash = decodeURIComponent(location.hash || "#/");
    const pageMatch = hash.match(/^#\/(post|about)/);
    markNav(pageMatch ? pageMatch[1] : "list");
    const dlg = $("detail");
    const m = hash.match(/^#\/hint\/([\w-]+)$/);
    if (m) {
      $("view-list").hidden = false;
      $("view-page").hidden = true;
      if (!showHint(m[1])) location.replace("#/");
      return;
    }
    if (dlg.open) dlg.close();
    document.title = "プログラムヒント集（モックアップ）";
    const p = hash.match(/^#\/(post|about|suggest)(?:\/([\w-]+))?(?:\?from=([\w-]+))?$/);
    if (p) {
      showPage(p[1], p[2] || p[3] || null);
      return;
    }
    $("view-page").hidden = true;
    $("view-list").hidden = false;
  }

  // ------------------------------------------------------------ 起動
  let timer = null;
  $("q").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.q = e.target.value.trim();
      if (!$("view-list").hidden) renderList();
      else { location.hash = "#/"; renderList(); }
    }, 150); // 入力のたびに描き直さないよう少し待つ（体感の遅れが出ない程度）
  });
  $("search-form").addEventListener("submit", (e) => e.preventDefault());
  $("sort").addEventListener("change", (e) => { state.sort = e.target.value; renderList(); });
  // 「本文へ移る」: 一覧なら件数の行へ（次の Tab で並び替え・カードへ）、ほかのページならその見出しへ
  $("skip-link").addEventListener("click", (e) => {
    e.preventDefault();
    focusHeading($("view-list").hidden ? $("view-page").querySelector("h2") : $("count"), true);
  });
  window.addEventListener("hashchange", route);
  setupSheetSwipe();

  window.HintApp = { refresh, el, detailBody, focusHeading };
  renderAll();
  route();
  document.documentElement.classList.remove("loading"); // index.html の読み込み中の印を外す
})();
