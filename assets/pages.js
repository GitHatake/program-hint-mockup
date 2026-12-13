/* 投稿フォーム・修正提案・このサイトについて（デモ）
 * - 投稿・修正提案はサーバーに送らず、このブラウザの localStorage にだけ保存する
 * - app.js より先に読み込み、window.HINT_EXTRA（投稿の読み出し）と window.HINT_PAGES（各ページ）を用意する
 * - 入力された文字列は必ず textContent で表示する（el() 経由）
 */
(() => {
  "use strict";

  const KEY_POSTS = "phint.posts.v1";
  const KEY_DRAFT = "phint.draft.v1";
  const KEY_SUGGEST = "phint.suggestions.v1";
  const LIMIT = { short: 80, long: 4000 }; // 1 項目の文字数の上限（デモで localStorage を圧迫しないため）

  const PREFS = ["北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県",
    "埼玉県", "千葉県", "東京都", "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県",
    "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県", "鳥取県", "島根県",
    "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県", "佐賀県", "長崎県", "熊本県",
    "大分県", "宮崎県", "鹿児島県", "沖縄県"];
  const RISKS = ["刃物", "火", "水辺", "高所", "夜間", "その他の危険"];
  const PLACE_TYPES = ["屋内", "野外", "どちらでも"];

  // ------------------------------------------------------------ 保存（壊れたデータでも画面を壊さない）
  function read(key, fallback) {
    try {
      const v = window.localStorage.getItem(key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  }
  function write(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false; // 保存できない環境（プライベートモード・容量超過）
    }
  }

  const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const strList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  const secs = (v) => (Array.isArray(v) ? v.filter((s) => s && typeof s.text === "string" && s.text.trim())
    .map((s) => ({ label: typeof s.label === "string" ? s.label : null, text: str(s.text, LIMIT.long) })) : []);

  /** 保存された投稿を、画面が期待する形にそろえる（形が合わないものは捨てる） */
  function sanitizePost(p, depts) {
    if (!p || typeof p !== "object" || typeof p.id !== "string" || !/^c-[a-z0-9]+$/.test(p.id)) return null;
    const dept = strList(p.dept).filter((d) => depts.includes(d));
    const title = str(p.title, LIMIT.short).trim();
    const summary = p.summary && typeof p.summary.text === "string" ? p.summary.text.trim() : "";
    if (!dept.length || !title || !summary) return null;
    const r = p.resources && typeof p.resources === "object" ? p.resources : {};
    const cats = {};
    if (p.categories && typeof p.categories === "object") {
      Object.entries(p.categories).forEach(([k, v]) => { const l = strList(v); if (l.length) cats[str(k, 40)] = l; });
    }
    return {
      id: p.id, dept, source: "community", status: "pending", no: "", title, altTitles: [],
      summary: { label: null, text: str(summary, LIMIT.long) },
      aims: secs(p.aims), steps: secs(p.steps), guidance: secs(p.guidance), safety: secs(p.safety),
      reflection: secs(p.reflection), development: secs(p.development), advancement: [], appendix: [],
      resources: Object.fromEntries(["people", "time", "place", "materials", "budget", "leaders"]
        .map((k) => [k, str(r[k], LIMIT.long)])),
      categories: cats, themes: strList(p.themes), season: "", pdfs: [],
      author: str(p.author, LIMIT.short), region: PREFS.includes(p.region) ? p.region : "",
      createdAt: str(p.createdAt, 40), basedOn: typeof p.basedOn === "string" ? str(p.basedOn, 20) : null,
    };
  }

  function loadPosts() {
    const depts = (window.HINT_DATA && window.HINT_DATA.taxonomy.depts.map((d) => d.code)) || [];
    const raw = read(KEY_POSTS, []);
    return (Array.isArray(raw) ? raw : []).map((p) => sanitizePost(p, depts)).filter(Boolean);
  }
  window.HINT_EXTRA = loadPosts;

  // ------------------------------------------------------------ 入力部品
  function makeField(ctx, spec, form, onChange) {
    const { el } = ctx;
    const id = `f-${spec.key}`;
    const err = el("p", { class: "field-error", id: `${id}-err`, role: "alert", hidden: true });
    let input;
    if (spec.type === "textarea") {
      input = el("textarea", { id, rows: spec.rows || 4, maxlength: LIMIT.long });
      input.value = form[spec.key] || "";
    } else if (spec.type === "select") {
      input = el("select", { id }, el("option", { value: "", text: "選んでください（任意）" }),
        spec.options.map((o) => el("option", { value: o, text: o })));
      input.value = form[spec.key] || "";
    } else {
      input = el("input", { id, type: spec.type || "text", maxlength: LIMIT.short, autocomplete: spec.autocomplete || "off" });
      input.value = form[spec.key] || "";
    }
    if (spec.placeholder) input.placeholder = spec.placeholder;
    input.setAttribute("aria-describedby", `${id}-err${spec.help ? ` ${id}-help` : ""}`);
    input.addEventListener("input", () => { form[spec.key] = input.value; onChange(); });
    return {
      node: el("div", { class: "field" },
        el("label", { for: id }, spec.label, spec.required ? el("span", { class: "req", text: "必須" }) : el("span", { class: "opt", text: spec.optLabel || "任意" })),
        spec.help ? el("p", { class: "field-help", id: `${id}-help`, text: spec.help }) : null,
        input,
        spec.example ? el("details", { class: "example" }, el("summary", { text: "例を見る" }),
          el("p", { class: "example-text", text: spec.example })) : null,
        err),
      input, err, spec,
    };
  }

  function checkGroup(ctx, { key, label, options, required, help }, form, onChange) {
    const { el } = ctx;
    const selected = new Set(form[key] || []);
    const err = el("p", { class: "field-error", id: `f-${key}-err`, role: "alert", hidden: true });
    const boxes = options.map(([value, text]) => {
      const box = el("input", { type: "checkbox", value });
      box.checked = selected.has(value);
      box.addEventListener("change", () => {
        if (box.checked) selected.add(value); else selected.delete(value);
        form[key] = options.map(([v]) => v).filter((v) => selected.has(v));
        onChange(key);
      });
      return el("label", { class: "check" }, box, text);
    });
    return {
      node: el("fieldset", { class: "field", "aria-describedby": `f-${key}-err` },
        el("legend", {}, label, required ? el("span", { class: "req", text: "必須" }) : el("span", { class: "opt", text: "任意" })),
        help ? el("p", { class: "field-help", text: help }) : null,
        el("div", { class: "checks" }, boxes), err),
      input: boxes[0] && boxes[0].querySelector("input"), err,
      spec: { key, required, label },
    };
  }

  // ------------------------------------------------------------ 投稿フォーム
  const EXAMPLES = {
    title: "例: 新聞紙タワー選手権",
    summary: "組ごとに新聞紙とテープだけで、できるだけ高いタワーを作って高さを競う。雨の日の集会や、すきま時間にもできる。",
    aims: "・限られた材料で工夫する力\n・組の中で役割を分担し、協力する力",
    people: "例: 3人から（組・班単位）",
    time: "例: 30分程度（隊集会の一部で実施）",
    placeNote: "例: 天井の高さが 2m 以上ある室内",
    materials: "・新聞紙（1組 10枚）\n・セロハンテープ（1組 1つ）\n・メジャー",
    steps: "1. ルールを説明する（5分）\n2. 組で作戦会議（5分）\n3. タワーを作る（15分）\n4. 高さを測って発表する（5分）",
    safety: "・はさみを使う場合は、使い方を確認してから配る\n・倒れたタワーを踏んで滑らないよう、片付けてから次に進む",
    guidance: "・作戦会議では、全員が一度は意見を言えるよう声をかける",
    reflection: "・うまくいった工夫、うまくいかなかったことを組で話し合う",
    development: "・材料を変える（割りばし・紙コップ）\n・少人数なら 1人ずつ作って比べる",
  };

  /** 元にしたヒントから、フォームの初期値を作る（アレンジ投稿） */
  function formFromHint(h) {
    const join = (items) => (items || []).map((s) => (s.label ? `【${s.label}】\n${s.text}` : s.text)).join("\n\n");
    const r = h.resources;
    return {
      title: `${h.title}（アレンジ）`.slice(0, LIMIT.short), dept: [...h.dept],
      summary: h.summary.text, aims: join(h.aims),
      people: r.people, time: r.time, placeType: "", placeNote: r.place,
      materials: r.materials, budget: r.budget, leaders: r.leaders,
      steps: join(h.steps), risks: [], safety: join(h.safety), guidance: join(h.guidance),
      reflection: join(h.reflection), development: join(h.development),
      categories: JSON.parse(JSON.stringify(h.categories || {})), themes: [...(h.themes || [])],
      author: "", region: "", email: "", basedOn: h.id,
    };
  }

  function emptyForm() {
    return { title: "", dept: [], summary: "", aims: "", people: "", time: "", placeType: "", placeNote: "",
      materials: "", budget: "", leaders: "", steps: "", risks: [], safety: "", guidance: "", reflection: "",
      development: "", categories: {}, themes: [], author: "", region: "", email: "", basedOn: null };
  }

  function buildPost(form) {
    const sec = (label, text) => (text && text.trim() ? [{ label, text: text.trim() }] : []);
    const place = [form.placeType, form.placeNote.trim()].filter(Boolean).join("　");
    const cats = {};
    Object.entries(form.categories).forEach(([axis, values]) => { if (values.length) cats[axis] = values; });
    return {
      id: `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      dept: form.dept, title: form.title.trim(),
      summary: { label: null, text: form.summary.trim() },
      aims: sec(null, form.aims), steps: sec(null, form.steps),
      guidance: sec(null, form.guidance),
      safety: sec(form.risks.length ? `危険を伴う活動: ${form.risks.join("・")}` : null, form.safety),
      reflection: sec(null, form.reflection), development: sec(null, form.development),
      resources: { people: form.people.trim(), time: form.time.trim(), place, materials: form.materials.trim(),
        budget: form.budget.trim(), leaders: form.leaders.trim() },
      categories: cats, themes: form.themes, author: form.author.trim(), region: form.region,
      createdAt: new Date().toISOString(), basedOn: form.basedOn,
      // 連絡用メールは運営からの確認にだけ使う（一覧・詳細には出さない）。デモではこのブラウザの中にだけ残る
      contact: form.email.trim(),
    };
  }

  /** 手順・結果の画面に替わったら、その見出しへフォーカスを移す（読み上げで画面が変わったことが伝わるように。app.js の focusHeading） */
  const focusIn = (root, selector) => window.HintApp.focusHeading(root.querySelector(selector), true);

  function postPage(fromId, ctx) {
    const { el, byId, TAX, DEPT_NAME, refresh } = ctx;
    const base = fromId ? byId[fromId] : null;
    const saved = read(KEY_DRAFT, null);
    let restored = false;
    let form;
    if (base) form = formFromHint(base);
    else if (saved && typeof saved === "object" && !saved.basedOn) { form = Object.assign(emptyForm(), saved); restored = true; }
    else form = emptyForm();
    let step = 0;
    const root = el("div", { class: "post" });
    const saveDraft = () => { if (!form.basedOn) write(KEY_DRAFT, form); };

    const STEPS = ["基本", "概要とねらい", "必要リソース", "進め方と安全", "分類と投稿者", "確認"];

    function stepFields(onChange) {
      const F = (spec) => makeField(ctx, spec, form, onChange);
      switch (step) {
        case 0: return [
          F({ key: "title", label: "プログラム名称", required: true, example: EXAMPLES.title, placeholder: "短く、内容が伝わる名前" }),
          checkGroup(ctx, { key: "dept", label: "対象部門", required: true, help: "複数選べます。",
            options: TAX.depts.map((d) => [d.code, d.name]) }, form, (k) => { pruneCategories(); onChange(k); }),
        ];
        case 1: return [
          F({ key: "summary", label: "概要", required: true, type: "textarea", rows: 4,
            help: "どんな活動か、1〜3 文で。カードにも表示されます。", example: EXAMPLES.summary }),
          F({ key: "aims", label: "ねらい（育てたい力）", required: true, type: "textarea", rows: 4,
            help: "この活動でスカウトに何が育つか。", example: EXAMPLES.aims }),
        ];
        case 2: return [
          F({ key: "people", label: "人数（最少人数・目安）", required: true, example: EXAMPLES.people }),
          F({ key: "time", label: "所要時間", required: true, example: EXAMPLES.time }),
          placeField(onChange),
          F({ key: "placeNote", label: "場所の条件", optLabel: "任意", example: EXAMPLES.placeNote }),
          F({ key: "materials", label: "準備物・資材", optLabel: "推奨", type: "textarea", rows: 4, example: EXAMPLES.materials }),
          F({ key: "budget", label: "予算" }),
          F({ key: "leaders", label: "指導者の体制", help: "成人の支援が必要な場面など。" }),
        ];
        case 3: return [
          F({ key: "steps", label: "進め方", optLabel: "推奨", type: "textarea", rows: 6, example: EXAMPLES.steps }),
          checkGroup(ctx, { key: "risks", label: "危険を伴う活動を含みますか", help: "当てはまるものがあれば、安全上の留意点が必須になります。",
            options: RISKS.map((r) => [r, r]) }, form, onChange),
          F({ key: "safety", label: "安全上の留意点", required: form.risks.length > 0, optLabel: "推奨",
            type: "textarea", rows: 4, example: EXAMPLES.safety }),
          F({ key: "guidance", label: "指導のポイント", type: "textarea", rows: 3, example: EXAMPLES.guidance }),
          F({ key: "reflection", label: "ふりかえり", type: "textarea", rows: 3, example: EXAMPLES.reflection }),
          F({ key: "development", label: "アレンジ・発展", type: "textarea", rows: 3,
            help: "少人数のとき、雨の日、ほかの部門向けなど。", example: EXAMPLES.development }),
        ];
        case 4: return [
          ...categoryFields(onChange),
          checkGroup(ctx, { key: "themes", label: "テーマ", help: "当てはまるものがあれば。部門をまたいで探すときに使われます。",
            options: TAX.themes.map((t) => [t, t]) }, form, onChange),
          F({ key: "author", label: "表示名", help: "例「静岡 ○○団 BS 隊指導者」。個人名は書かなくてかまいません。", autocomplete: "nickname" }),
          F({ key: "region", label: "地域", type: "select", options: PREFS }),
          F({ key: "email", label: "連絡用メールアドレス", type: "email", autocomplete: "email",
            help: "公開されません。確認のとき運営から連絡するためだけに使います（このモックアップでは送信されません）。" }),
        ];
        default: return [];
      }
    }

    function placeField(onChange) {
      const err = el("p", { class: "field-error", id: "f-placeType-err", role: "alert", hidden: true });
      const radios = PLACE_TYPES.map((t) => {
        const r = el("input", { type: "radio", name: "placeType", value: t });
        r.checked = form.placeType === t;
        r.addEventListener("change", () => { form.placeType = t; onChange("placeType"); });
        return el("label", { class: "check" }, r, t);
      });
      return { node: el("fieldset", { class: "field", "aria-describedby": "f-placeType-err" },
        el("legend", {}, "場所", el("span", { class: "req", text: "必須" })),
        el("div", { class: "checks" }, radios), err), input: radios[0].querySelector("input"), err,
        spec: { key: "placeType", required: true, label: "場所" } };
    }

    /** 選んだ部門の現行の分類（木の葉章・アクティビティ など）から選ぶ */
    function categoryFields(onChange) {
      const err = el("p", { class: "field-error", id: "f-categories-err", role: "alert", hidden: true });
      const groups = form.dept.flatMap((d) => Object.entries(TAX.categories[d] || {}).map(([axis, values]) => {
        const sel = new Set(form.categories[axis] || []);
        return el("div", { class: "cat-group" }, el("p", { class: "cat-axis", text: `${DEPT_NAME[d]}: ${axis}` }),
          el("div", { class: "checks" }, values.map((v) => {
            const box = el("input", { type: "checkbox", value: v });
            box.checked = sel.has(v);
            box.addEventListener("change", () => {
              if (box.checked) sel.add(v); else sel.delete(v);
              form.categories[axis] = values.filter((x) => sel.has(x));
              onChange("categories");
            });
            return el("label", { class: "check" }, box, v);
          })));
      }));
      return [{ node: el("fieldset", { class: "field", "aria-describedby": "f-categories-err" },
        el("legend", {}, "分類", el("span", { class: "req", text: "必須" })),
        el("p", { class: "field-help", text: "選んだ部門の、今のヒント集と同じ分類から 1 つ以上。" }), groups, err),
        input: groups[0] && groups[0].querySelector("input"), err,
        spec: { key: "categories", required: true, label: "分類" } }];
    }

    function pruneCategories() {
      const allowed = new Set(form.dept.flatMap((d) => Object.keys(TAX.categories[d] || {})));
      Object.keys(form.categories).forEach((axis) => { if (!allowed.has(axis)) delete form.categories[axis]; });
    }

    function isEmpty(key) {
      const v = form[key];
      if (key === "categories") return !Object.values(form.categories).some((l) => l.length);
      if (Array.isArray(v)) return v.length === 0;
      return !String(v || "").trim();
    }

    function validate(fields) {
      let first = null;
      fields.forEach((f) => {
        const required = f.spec.required || (f.spec.key === "safety" && form.risks.length > 0);
        const bad = required && isEmpty(f.spec.key);
        let msg = bad ? `「${f.spec.label}」を入力してください。` : "";
        if (!bad && f.spec.key === "email" && form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
          msg = "メールアドレスの形を確認してください。";
        }
        f.err.textContent = msg;
        f.err.hidden = !msg;
        if (f.input) f.input.setAttribute("aria-invalid", String(!!msg));
        if (msg && !first) first = f;
      });
      if (first && first.input) first.input.focus();
      return !first;
    }

    function render() {
      let fields = [];
      const rerenderOn = new Set(["dept", "risks"]); // 選び直すと他の欄の必須・選択肢が変わる項目
      const onChange = (key) => {
        saveDraft();
        if (rerenderOn.has(key)) {
          const y = window.scrollY; // 描き直しで画面が上に飛ばないようにする
          render();
          window.scrollTo(0, y);
        }
      };
      const head = el("div", { class: "post-head" },
        el("h2", { text: base ? "アレンジを投稿する" : "ヒントを投稿する" }),
        el("p", { class: "lead", text: "登録は不要です。書けるところだけで投稿でき、あとから追記の提案もできます。投稿は日本連盟（プログラム委員会）が確認してから公開されます。" }),
        base ? el("p", { class: "note" }, "元にしたヒント: ", el("a", { href: `#/hint/${base.id}`, text: base.title }),
          "（内容をコピーしています。変えたところが分かるように書き直してください）") : null,
        restored && step === 0 ? el("p", { class: "note" }, "書きかけの下書きを読み込みました。 ",
          el("button", { class: "btn btn-small", type: "button", onclick: () => {
            write(KEY_DRAFT, null); form = emptyForm(); restored = false; step = 0; render();
          } }, "下書きを消して最初から")) : null,
        el("ol", { class: "steps", "aria-label": "入力の手順" }, STEPS.map((t, i) =>
          el("li", { class: i === step ? "current" : i < step ? "done" : "", "aria-current": i === step ? "step" : null },
            el("span", { class: "step-no", text: `${i + 1}` }), el("span", { class: "step-name", text: t })))));

      let body;
      if (step < STEPS.length - 1) {
        fields = stepFields(onChange);
        body = el("form", { class: "post-form", novalidate: true, onsubmit: (e) => { e.preventDefault(); next(); } },
          el("h3", { text: `${step + 1}. ${STEPS[step]}` }), fields.map((f) => f.node),
          el("div", { class: "post-nav" },
            step > 0 ? el("button", { class: "btn", type: "button", onclick: () => { step -= 1; render(); root.scrollIntoView({ block: "start" }); focusIn(root, ".post-form h3"); } }, "戻る") : el("a", { class: "btn", href: "#/" }, "やめる"),
            el("button", { class: "btn btn-primary", type: "submit" }, "次へ")));
      } else {
        const post = window.HintApp.detailBody(previewHint(), { noActions: true });
        body = el("div", { class: "post-form" },
          el("h3", { text: `${step + 1}. 確認` }),
          el("p", { text: "公開されるときの見え方です。よければ「投稿する」を押してください。" }),
          el("div", { class: "preview" }, post),
          form.email.trim() ? el("p", { class: "field-help", text: `連絡用メールアドレス（公開されません）: ${form.email.trim()}` }) : null,
          el("div", { class: "post-nav" },
            el("button", { class: "btn", type: "button", onclick: () => { step -= 1; render(); root.scrollIntoView({ block: "start" }); focusIn(root, ".post-form h3"); } }, "戻る"),
            el("button", { class: "btn btn-primary", type: "button", onclick: submit }, "投稿する")));
      }
      root.replaceChildren(head, body);

      function next() {
        if (!validate(fields)) return;
        step += 1;
        render();
        root.scrollIntoView({ block: "start" });
        focusIn(root, ".post-form h3");
      }
    }

    function previewHint() {
      const p = buildPost(form);
      return sanitizePost(Object.assign({}, p, { id: "c-preview" }), TAX.depts.map((d) => d.code));
    }

    function submit() {
      const post = buildPost(form);
      const posts = read(KEY_POSTS, []);
      const list = Array.isArray(posts) ? posts : [];
      list.push(post);
      if (!write(KEY_POSTS, list)) {
        root.replaceChildren(el("h2", { text: "保存できませんでした" }),
          el("p", { text: "このブラウザでは保存できない設定（プライベートモードなど）か、保存できる量を超えています。" }),
          el("a", { class: "btn", href: "#/" }, "一覧に戻る"));
        focusIn(root, "h2");
        return;
      }
      write(KEY_DRAFT, null);
      refresh();
      root.replaceChildren(
        el("h2", { text: "投稿ありがとうございました" }),
        el("p", { text: "日本連盟（プログラム委員会）の確認後に公開されます。確認では、安全・個人情報・スカウト活動として適切か、の 3 点を見ます。" }),
        el("p", { class: "note", text: "このモックアップでは、投稿はこのブラウザの中だけに保存され、一覧に「確認待ち（デモ）」として表示されます。ほかの人には見えません。" }),
        el("div", { class: "post-nav" },
          el("a", { class: "btn btn-primary", href: `#/hint/${post.id}` }, "投稿したヒントを見る"),
          el("a", { class: "btn", href: "#/" }, "一覧に戻る")));
      focusIn(root, "h2");
    }

    render();
    return [root];
  }

  // ------------------------------------------------------------ 修正の提案
  function suggestPage(id, ctx) {
    const { el, byId } = ctx;
    const h = id ? byId[id] : null;
    if (!h) {
      return [el("h2", { text: "ヒントが見つかりません" }), el("a", { class: "btn", href: "#/" }, "一覧に戻る")];
    }
    const root = el("div", { class: "post" });
    const ITEMS = ["概要", "ねらい（育てたい力）", "必要リソース", "進め方", "指導のポイント", "安全上の留意点", "分類・テーマ", "その他"];
    const target = el("select", { id: "s-target" }, ITEMS.map((t) => el("option", { value: t, text: t })));
    const text = el("textarea", { id: "s-text", rows: 6, maxlength: LIMIT.long, "aria-describedby": "s-text-err" });
    const email = el("input", { id: "s-email", type: "email", maxlength: LIMIT.short, autocomplete: "email" });
    const err = el("p", { class: "field-error", id: "s-text-err", role: "alert", hidden: true });
    root.append(
      el("h2", { text: "修正を提案する" }),
      el("p", {}, "対象のヒント: ", el("a", { href: `#/hint/${h.id}`, text: h.title })),
      el("p", { class: "lead", text: "掲載中のヒントは、投稿した人も含めて直接は編集できません。気づいた点を送っていただくと、運営が確認して反映します。" }),
      el("form", { class: "post-form", novalidate: true, onsubmit: (e) => {
        e.preventDefault();
        if (!text.value.trim()) {
          err.textContent = "「提案の内容」を入力してください。"; err.hidden = false;
          text.setAttribute("aria-invalid", "true"); text.focus(); return;
        }
        const list = read(KEY_SUGGEST, []);
        const items = Array.isArray(list) ? list : [];
        items.push({ hintId: h.id, target: target.value, text: text.value.trim(), contact: email.value.trim(), createdAt: new Date().toISOString() });
        const okSave = write(KEY_SUGGEST, items);
        root.replaceChildren(el("h2", { text: okSave ? "提案ありがとうございました" : "保存できませんでした" }),
          el("p", { text: okSave ? "運営が確認して、必要なものをヒントに反映します。" : "このブラウザでは保存できない設定のようです。" }),
          el("p", { class: "note", text: "このモックアップでは送信されず、このブラウザの中だけに保存されます。" }),
          el("div", { class: "post-nav" }, el("a", { class: "btn btn-primary", href: `#/hint/${h.id}` }, "ヒントに戻る"),
            el("a", { class: "btn", href: "#/" }, "一覧に戻る")));
        focusIn(root, "h2");
      } },
      el("div", { class: "field" }, el("label", { for: "s-target" }, "どの項目について", el("span", { class: "req", text: "必須" })), target),
      el("div", { class: "field" }, el("label", { for: "s-text" }, "提案の内容", el("span", { class: "req", text: "必須" })),
        el("p", { class: "field-help", text: "例: 必要リソースに「人数: 4人から」を追記してほしい。実際にやってみたら 3 人では難しかった。" }), text, err),
      el("div", { class: "field" }, el("label", { for: "s-email" }, "連絡用メールアドレス", el("span", { class: "opt", text: "任意" })),
        el("p", { class: "field-help", text: "公開されません。確認のため運営から連絡することがあります。" }), email),
      el("div", { class: "post-nav" }, el("a", { class: "btn", href: `#/hint/${h.id}` }, "やめる"),
        el("button", { class: "btn btn-primary", type: "submit" }, "提案を送る"))));
    return [root];
  }

  // ------------------------------------------------------------ このサイトについて
  function aboutPage(_, ctx) {
    const { el, refresh } = ctx;
    const posts = loadPosts();
    const sec = (title, ...children) => el("section", { class: "sec" }, el("h3", { text: title }), children);
    return [
      el("h2", { text: "このサイトについて" }),
      el("p", { class: "note" }, el("strong", { text: "これは検討用の非公式モックアップです。" }),
        "ボーイスカウト日本連盟の公式サイトではありません。完成版のイメージを委員会で共有するために作っています。"),
      sec("趣旨", el("p", { text: "全国の指導者が、自分たちの隊で実践したプログラムのアイデアを持ち寄り、みんなで育てていくヒント集です。会員登録は不要で、誰でも投稿できます。これまでの「プログラムヒント集」（ビーバー・カブ・ボーイ）の内容も、すべて引き継いで掲載しています。" })),
      sec("掲載の流れ（案）", el("ol", {},
        el("li", { text: "指導者が投稿する（登録不要）" }),
        el("li", { text: "日本連盟（プログラム委員会）が確認する" }),
        el("li", { text: "公開する（「指導者の投稿」として表示）" }),
        el("li", { text: "使った人が「やってみた」を押したり、アレンジを投稿したり、修正を提案したりして、ヒントが育っていく" }))),
      sec("確認の観点（案）", el("ul", {},
        el("li", { text: "安全: 危険を伴う活動に、安全上の留意点が書かれているか" }),
        el("li", { text: "個人情報・肖像: 個人名や顔のわかる写真、連絡先などが含まれていないか" }),
        el("li", { text: "スカウト活動として適切か: スカウト運動の目的や方法に沿っているか" }))),
      sec("安全と Safe from Harm について", el("p", { text: "スカウトの安全を最優先にしてください。投稿には、スカウトの個人名、顔のわかる写真、学校名など、個人を特定できる情報を載せないでください。実施するときは、各隊の安全基準と、日本連盟の Safe from Harm の考え方に沿ってください。" })),
      sec("投稿内容の扱い（案）", el("p", { text: "投稿されたヒントは、全国の指導者がスカウト活動のために自由に使い、アレンジできるものとして公開します。運営は、表記の統一や安全のために内容を直すことがあります。" })),
      sec("運営・問い合わせ", el("p", { text: "完成版での運営体制・問い合わせ先は検討中です。" })),
      sec("このモックアップでの動作", el("p", { text: "投稿・修正の提案・「やってみた」は、サーバーに送られず、お使いのブラウザの中だけに保存されます。" }),
        el("p", { text: `このブラウザに保存されているデモ投稿: ${posts.length} 件` }),
        el("button", { class: "btn", type: "button", onclick: () => {
          try {
            [KEY_POSTS, KEY_DRAFT, KEY_SUGGEST, "phint.tried.v1"].forEach((k) => window.localStorage.removeItem(k));
          } catch (e) { /* 保存できない環境では消すものもない */ }
          // 「やってみた」は app.js がメモリにも持っているので、読み込み直して画面をそろえる
          location.hash = "#/";
          location.reload();
        } }, "このブラウザのデモデータをすべて消す")),
      el("p", {}, el("a", { class: "btn", href: "#/" }, "一覧に戻る")),
    ];
  }

  window.HINT_PAGES = {
    post: (from, ctx) => postPage(from, ctx),
    suggest: (id, ctx) => suggestPage(id, ctx),
    about: (_, ctx) => aboutPage(_, ctx),
  };
})();
