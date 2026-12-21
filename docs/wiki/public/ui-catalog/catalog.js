(() => {
  const SKIN_DIR = "apps/desktop/src/renderer/skins/bear";
  const BUTTON_GROUPS = new Set([
    "主按钮（实心）",
    "次按钮（描边）",
    "文字链按钮",
    "图标/选择控件",
    "胶囊/标签按钮",
    "标签页/分段按钮",
    "列表行/单元格按钮",
    "无框按钮",
    "通用",
  ]);
  const STATE_LABELS = {
    hover: "悬停",
    active: "按下",
    focus: "聚焦",
    disabled: "禁用",
    checked: "选中",
    aria: "无障碍",
    data: "数据",
    is: "状态类",
    open: "展开",
  };
  const GROUP_SAMPLES = {
    "主按钮（实心）": "开始上课",
    "次按钮（描边）": "返回",
    "无框按钮": "放大",
    "通用": "按钮",
    "文字链按钮": "展开 →",
    "图标/选择控件": "×",
    "胶囊/标签按钮": "今日要点",
    "标签页/分段按钮": "术语",
    "列表行/单元格按钮": "D8 显式通项",
  };
  const COLOR_VALUE = /^(#|rgb|hsl|oklch|color\()/i;
  const state = { query: "", screen: null, theme: "auto", uiState: "normal" };
  let inventory = null;
  let componentsByCls = new Map();
  let colorTokens = [];
  let sizeTokens = [];
  let lineTokens = [];
  let fontTokens = [];
  let spaceTokens = [];
  let radiusTokens = [];
  let reduceMotion = false;

  const esc = (value) =>
    String(value ?? "")
      .split("&")
      .join("&amp;")
      .split("<")
      .join("&lt;")
      .split(">")
      .join("&gt;")
      .split('"')
      .join("&quot;")
      .split("'")
      .join("&#39;");

  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  const lineRef = (file, line, selector) => {
    const name = file || "skin.css";
    const full = `${SKIN_DIR}/${name}:${line}`;
    const title = selector ? `${full}\n${selector}` : full;
    return `<button type="button" class="cat-line-ref" data-copy="${esc(full)}" title="${esc(title)}">${esc(name)}:${line}</button>`;
  };

  const shortSelector = (selector) => {
    const cleaned = String(selector ?? "")
      .replace(/\[data-skin="bear"\]\s*/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const chars = Array.from(cleaned);
    return chars.length > 40 ? `${chars.slice(0, 39).join("")}…` : cleaned;
  };

  const groupDomId = (name) => {
    const index = inventory.groups.findIndex((group) => group.name === name);
    return `cat-group-${index < 0 ? "x" : index}`;
  };

  const isColorToken = (token) => {
    if (!token) return false;
    const light = String(token.light ?? "").trim();
    const dark = String(token.dark ?? "").trim();
    if (COLOR_VALUE.test(light) || COLOR_VALUE.test(dark)) return true;
    const ref = /^var\(\s*(--[A-Za-z0-9_-]+)\s*\)$/.exec(light);
    if (ref) {
      const target = inventory.tokens.find((item) => item.name === ref[1]);
      if (target && target !== token) return isColorToken(target);
    }
    return !/^--(fs|lh|sp|r|font|bear-body-size)/.test(token.name);
  };

  const isRoundMainButton = (component) => {
    const base = component.base ?? {};
    if (base["border-radius"] === "50%") return true;
    return base.width !== undefined && base.height !== undefined && base.width === base.height;
  };

  const sampleLabel = (component) => {
    if (component.group === "主按钮（实心）" && isRoundMainButton(component)) return "↑";
    return GROUP_SAMPLES[component.group] ?? "示例";
  };

  const ancestorClasses = (component) => {
    if (Object.keys(component.base ?? {}).length > 0) return [];
    const first = (component.scopedOverrides ?? [])[0];
    if (!first) return [];
    const selector = String(first.selector).split(",")[0] ?? "";
    const cleaned = selector.replace(/\[data-skin="bear"\]/g, "");
    const parts = cleaned.split(/\s*[>+~]\s*|\s+/).filter(Boolean);
    const escaped = component.cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const subjectPattern = new RegExp(`\\.${escaped}(?![A-Za-z0-9_-])`);
    let subjectIndex = parts.findIndex((part) => subjectPattern.test(part));
    if (subjectIndex < 0) subjectIndex = parts.length - 1;
    const classes = [];
    for (const part of parts.slice(0, subjectIndex)) {
      for (const match of part.matchAll(/\.(bear-[A-Za-z0-9_-]+)/g)) {
        if (match[1] !== component.cls && !classes.includes(match[1])) classes.push(match[1]);
      }
    }
    return classes;
  };

  const sampleHtml = (component) => {
    const cls = esc(component.cls);
    const label = sampleLabel(component);
    let node;
    if (BUTTON_GROUPS.has(component.group)) {
      node = `<button type="button" class="cat-sample ${cls}" data-example>${esc(label)}</button>`;
    } else if (component.group === "输入框") {
      node = `<input class="cat-sample ${cls}" data-example placeholder="输入…" aria-label="输入…">`;
    } else {
      node = `<div class="cat-sample ${cls}" data-example>${esc(label)}</div>`;
    }
    const wrapped = ancestorClasses(component).reduceRight(
      (inner, name) => `<div class="${esc(name)}">${inner}</div>`,
      node,
    );
    return `<div class="bear-root" data-bear-scale="1">${wrapped}</div>`;
  };

  const propsSummary = (props) =>
    Object.entries(props ?? {})
      .map(([name, value]) => `${esc(name)}: ${esc(value)}`)
      .join("；");

  const cardHtml = (component) => {
    const baseRows = Object.entries(component.base ?? {});
    const baseTable = baseRows.length
      ? `<table class="cat-props"><tbody>${baseRows
          .map(([name, value]) => `<tr><td>${esc(name)}</td><td><code>${esc(value)}</code></td></tr>`)
          .join("")}</tbody></table>`
      : `<div class="cat-muted">没有自己的基础规则，只在下面这些地方被定义</div>`;
    const states = component.states ?? [];
    const statesHtml = states.length
      ? `<div class="cat-sub">状态</div><ul class="cat-states">${states
          .map(
            (item) =>
              `<li><span class="cat-state-name">${esc(STATE_LABELS[item.state] ?? item.state)}</span><span class="cat-ov-props">${propsSummary(item.props)}</span>${lineRef(item.file, item.line, item.selector)}</li>`,
          )
          .join("")}</ul>`
      : "";
    const overrides = component.scopedOverrides ?? [];
    const overridesHtml = overrides.length
      ? `<div class="cat-sub">在别处被改</div><ul class="cat-overrides">${overrides
          .map(
            (item) =>
              `<li><code title="${esc(item.selector)}">${esc(shortSelector(item.selector))}</code><span class="cat-ov-props">${propsSummary(item.props)}</span>${lineRef(item.file, item.line, item.selector)}</li>`,
          )
          .join("")}</ul>`
      : "";
    const counts = new Map();
    for (const use of component.usedIn ?? []) {
      counts.set(use.screen, (counts.get(use.screen) ?? 0) + 1);
    }
    const pills = [...counts.entries()]
      .map(([screen, count]) => `<span class="cat-pill">${esc(screen)} ${count}</span>`)
      .join("");
    const usedList = (component.usedIn ?? [])
      .map(
        (use) =>
          `<li><code>${esc(use.file)}:${use.line}</code>${use.tag ? ` <span class="cat-muted">${esc(use.tag)}</span>` : ""}</li>`,
      )
      .join("");
    const usedHtml = `<div class="cat-sub">用在</div><div class="cat-pills">${pills || '<span class="cat-muted">没有直接用到</span>'}</div><details class="cat-details"><summary>文件:行（${(component.usedIn ?? []).length}）</summary><ul>${usedList || "<li>无</li>"}</ul></details>`;
    const baseRules = (component.rules ?? []).filter((rule) => !rule.scoped);
    const editHtml = `<div class="cat-sub">去哪改</div><div class="cat-edit"><ul>${baseRules
      .map(
        (rule) =>
          `<li>${lineRef(rule.file, rule.line, rule.selector)} <code title="${esc(rule.selector)}">${esc(shortSelector(rule.selector))}</code></li>`,
      )
      .join("") || "<li>没有基础规则</li>"}</ul></div>`;
    return `<section class="cat-card" id="cat-card-${esc(component.cls)}" data-cls="${esc(component.cls)}">
      <div class="cat-card-head"><code class="cat-cls">.${esc(component.cls)}</code>${component.inheritsSize ? '<span class="cat-badge">尺寸靠继承</span>' : ""}</div>
      <div class="cat-card-body">
        <div class="cat-stage">${sampleHtml(component)}</div>
        <div class="cat-spec">
          <div class="cat-sub">基础属性</div>${baseTable}
          ${statesHtml}
          ${overridesHtml}
          ${usedHtml}
          ${editHtml}
        </div>
      </div>
    </section>`;
  };

  const renderCardsInto = (body, group, members, query, showAll) => {
    const limit = !query && !showAll && members.length > 12 ? 12 : members.length;
    body.dataset.rendered = "1";
    const cards = members.slice(0, limit).map((cls) => cardHtml(componentsByCls.get(cls))).join("");
    const more =
      limit < members.length
        ? `<button type="button" class="cat-more" data-more-group="${esc(group.name)}">显示全部 ${members.length} 个</button>`
        : "";
    body.innerHTML = cards + more;
  };

  const spreadHtml = (group) => {
    const spread = group.spread ?? {};
    const parts = [
      ["字号", "font-size"],
      ["高度", "height"],
      ["圆角", "border-radius"],
    ].map(([label, key]) => {
      const values = spread[key] ?? [];
      const rendered = values.length
        ? values
            .map(
              (value) =>
                `<span class="cat-spread-val${value === "继承" ? " cat-inherit" : ""}">${esc(value)}</span>`,
            )
            .join(" / ")
        : "—";
      return `${label} ${values.length} 种（${rendered}）`;
    });
    return `现在 ${group.members.length} 种写法：${parts.join("、")}`;
  };

  const renderComponents = (query) => {
    const container = document.getElementById("cat-components");
    if (!container) return;
    container.innerHTML = "";
    for (const group of inventory.groups) {
      const matched = query
        ? group.members.filter((cls) => cls.toLowerCase().includes(query))
        : group.members;
      if (query && matched.length === 0) continue;
      const isOther = group.name === "其它";
      const collapsed = isOther && !query;
      const section = document.createElement("section");
      section.className = "cat-group";
      section.id = groupDomId(group.name);
      section.dataset.group = group.name;
      const matchedNote = query ? ` · 匹配 ${matched.length}` : "";
      section.innerHTML = `<div class="cat-group-head"><h2>${esc(group.name)}<span class="cat-count">${group.members.length} 个${matchedNote}</span></h2>${
        isOther
          ? `<button type="button" class="cat-toggle" data-toggle-group="${esc(group.name)}">${collapsed ? "展开" : "收起"}</button>`
          : ""
      }</div><div class="cat-spread">${spreadHtml(group)}</div>`;
      const body = document.createElement("div");
      body.className = "cat-group-body";
      body.hidden = collapsed;
      section.appendChild(body);
      container.appendChild(section);
      if (!collapsed) renderCardsInto(body, group, matched, query, false);
    }
    applyUiState();
    positionExamples();
  };

  const animRule = (keyframe) => {
    const first = keyframe.uses?.[0];
    const duration = first?.duration ?? "1s";
    const easing = first?.easing ?? "linear";
    const iteration = first?.iteration === "infinite" ? " infinite" : "";
    return `${keyframe.name} ${duration} ${easing}${iteration}`;
  };

  const screensForSelector = (selector) => {
    const names = selector.match(/bear-[A-Za-z0-9_-]+/g) ?? [];
    const screens = new Set();
    for (const name of names) {
      const component = componentsByCls.get(name);
      if (component) for (const screen of component.screens ?? []) screens.add(screen);
    }
    return screens.size ? [...screens].sort(cmp).join(" / ") : "—";
  };

  const animCardHtml = (keyframe) => {
    const steps = Object.values(keyframe.steps ?? {});
    const shimmer =
      keyframe.name.includes("shimmer") ||
      keyframe.name.endsWith("-sk") ||
      steps.some((props) => Object.prototype.hasOwnProperty.call(props, "background-position"));
    const rule = animRule(keyframe);
    const uses = (keyframe.uses ?? [])
      .map(
        (use) =>
          `<div class="cat-anim-use"><code>${esc(use.selector)}</code><br>${esc(use.duration ?? "—")} · ${esc(use.easing ?? "—")}${use.iteration === "infinite" ? " · 无限循环" : ""} · ${esc(screensForSelector(use.selector))} ${lineRef(use.file, use.line)}</div>`,
      )
      .join("");
    return `<div class="cat-anim-card" role="button" tabindex="0" data-anim="${esc(keyframe.name)}" data-anim-rule="${esc(rule)}">
      <div class="cat-anim-box"><div class="cat-anim-dot${shimmer ? " cat-anim-shimmer" : ""}"></div></div>
      <div class="cat-anim-meta"><b>${esc(keyframe.name)}</b> · ${esc(rule)}</div>
      <div class="cat-anim-uses">${uses || '<div class="cat-muted">没有使用点</div>'}</div>
    </div>`;
  };

  const playAnimCard = (card) => {
    if (reduceMotion) return;
    const dot = card.querySelector(".cat-anim-dot");
    if (!dot) return;
    const rule = card.dataset.animRule;
    dot.style.animation = "none";
    void dot.offsetWidth;
    dot.style.animation = rule;
  };

  const renderAnimations = () => {
    const box = document.getElementById("cat-anims");
    if (!box) return;
    box.innerHTML = (inventory.keyframes ?? []).map(animCardHtml).join("");
    for (const card of box.querySelectorAll(".cat-anim-card")) {
      const dot = card.querySelector(".cat-anim-dot");
      if (dot && !reduceMotion) dot.style.animation = card.dataset.animRule;
    }
  };

  const renderTransitions = () => {
    const box = document.getElementById("cat-trans-body");
    if (!box) return;
    const groups = new Map();
    for (const item of inventory.transitions ?? []) {
      const key = `${item.duration ?? "—"} / ${item.easing ?? "—"}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    box.innerHTML = [...groups.entries()]
      .map(
        ([key, items]) =>
          `<div class="cat-trans-group" data-trans-group><div class="cat-trans-head">${esc(key)} <span class="cat-count">${items.length} 处</span></div><div class="cat-table-wrap"><table class="cat-table"><thead><tr><th>选择器</th><th class="cat-col-val">属性</th><th class="cat-col-line">行号</th></tr></thead><tbody>${items
            .map(
              (item) =>
                `<tr data-trans-row data-search="${esc(`${item.selector} ${item.property} ${item.duration ?? ""} ${item.easing ?? ""}`.toLowerCase())}"><td><code>${esc(item.selector)}</code></td><td>${esc(item.property)}</td><td>${lineRef(item.file, item.line)}</td></tr>`,
            )
            .join("")}</tbody></table></div></div>`,
      )
      .join("");
  };

  const distribution = (values) => {
    const counts = new Map();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    const entries = [...counts.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]));
    const shown = entries.slice(0, 6).map(([value, count]) => `${esc(value)} ${count}`);
    const tail = entries.length > 6 ? ` · 等 ${entries.length} 种` : "";
    return `${shown.join(" · ")}${tail}`;
  };

  const renderHardcoded = () => {
    const box = document.getElementById("cat-hard-body");
    if (!box) return;
    const tables = [
      ["px 字号", inventory.hardcoded?.fontSize ?? []],
      ["px 圆角", inventory.hardcoded?.radius ?? []],
      ["颜色", inventory.hardcoded?.color ?? []],
    ];
    box.innerHTML = tables
      .map(([title, rows]) => {
        const dist = distribution(rows.map((row) => row.value));
        return `<details class="cat-hard"><summary><b>${title}</b> · 共 ${rows.length} 处 · ${dist}</summary><div class="cat-hard-body"><div class="cat-dist">按值分布：${dist}</div><div class="cat-table-wrap"><table class="cat-table"><thead><tr><th class="cat-col-val">值</th><th>选择器</th><th class="cat-col-line">行号</th></tr></thead><tbody>${rows
          .map(
            (row) =>
              `<tr><td>${esc(row.value)}</td><td><code>${esc(row.selector)}</code></td><td>${lineRef(row.file, row.line)}</td></tr>`,
          )
          .join("")}</tbody></table></div></div></details>`;
      })
      .join("");
  };

  const renderTokens = () => {
    const colorsEl = document.getElementById("cat-colors");
    if (colorsEl) {
      colorsEl.innerHTML = `<div class="cat-swatch-grid">${colorTokens
        .map((token) => {
          const light = token.light ?? "";
          const dark = token.dark ?? light;
          const bg = `linear-gradient(90deg, ${light} 0 50%, ${dark} 50% 100%)`;
          return `<div class="cat-token" data-token="${esc(token.name)}"><i class="cat-swatch-color" style="background:${esc(bg)}"></i><div class="cat-swatch-rows"><code>${esc(token.name)}</code><span>浅 ${esc(token.light ?? "—")}</span><span>深 ${esc(token.dark ?? "—")}</span><span>${token.uses} 处</span></div></div>`;
        })
        .join("")}</div>`;
    }
    const typeEl = document.getElementById("cat-type-body");
    if (typeEl) {
      typeEl.innerHTML = `<div class="cat-swatch-grid">${sizeTokens
        .map(
          (token) =>
            `<div class="cat-token cat-scale-row" data-token="${esc(token.name)}"><span class="cat-k"><code>${esc(token.name)}</code> ${esc(token.light ?? "")}</span><span class="cat-sample-text" style="font-size:${esc(token.light ?? "16px")}">按钮、标签、旁注</span><span class="cat-n">${token.uses} 处</span></div>`,
        )
        .join("")}</div><div class="cat-sub">行高</div>${lineTokens
        .map(
          (token) =>
            `<div class="cat-token cat-scale-row" data-token="${esc(token.name)}"><span class="cat-k"><code>${esc(token.name)}</code> ${esc(token.light ?? "")}</span><span style="line-height:${esc(token.light ?? "normal")}">字号行高成对，读起来更稳。</span><span class="cat-n">${token.uses} 处</span></div>`,
        )
        .join("")}<div class="cat-sub">字体</div>${fontTokens
        .map(
          (token) =>
            `<div class="cat-token cat-scale-row" data-token="${esc(token.name)}"><span class="cat-k"><code>${esc(token.name)}</code></span><span style="font-family:${esc(token.light ?? "")}">学根 Bear 123</span><span class="cat-n">${token.uses} 处</span></div>`,
        )
        .join("")}`;
    }
    const spaceEl = document.getElementById("cat-space-body");
    if (spaceEl) {
      spaceEl.innerHTML = `<div class="cat-space-grid">${spaceTokens
        .map(
          (token) =>
            `<div class="cat-token cat-space-item" data-token="${esc(token.name)}"><code>${esc(token.name)}</code> ${esc(token.light ?? "")} · ${token.uses} 处<div class="cat-space-bar" style="width:${esc(token.light ?? "8px")}"></div></div>`,
        )
        .join("")}</div>`;
    }
    const radiusEl = document.getElementById("cat-radius-body");
    if (radiusEl) {
      radiusEl.innerHTML = `<div class="cat-radii">${radiusTokens
        .map(
          (token) =>
            `<div class="cat-token cat-radius-item" data-token="${esc(token.name)}" style="border-radius:${esc(token.light ?? "8px")}"><span><code>${esc(token.name)}</code> ${esc(token.light ?? "")}</span></div>`,
        )
        .join("")}</div>`;
    }
  };

  const renderScreenDetail = (name) => {
    const detail = document.getElementById("cat-screen-detail");
    if (!detail) return;
    const info = inventory.screens[name];
    if (!info) {
      detail.innerHTML = "";
      return;
    }
    const classSet = new Set(info.classes ?? []);
    const groupsHtml = inventory.groups
      .map((group) => {
        const members = group.members.filter((cls) => classSet.has(cls));
        if (members.length === 0) return "";
        return `<div class="cat-scr-group"><div class="cat-scr-group-name">${esc(group.name)} · ${members.length}</div><div class="cat-pills">${members
          .map(
            (cls) =>
              `<a class="cat-cls-link" href="#cat-card-${esc(cls)}" data-jump="${esc(cls)}">${esc(cls)}</a>`,
          )
          .join("")}</div></div>`;
      })
      .join("");
    const tokenPills = (info.tokens ?? []).length
      ? info.tokens.map((token) => `<span class="cat-pill cat-pill-link">${esc(token)}</span>`).join("")
      : '<span class="cat-muted">无</span>';
    const animPills = (info.keyframes ?? []).length
      ? info.keyframes.map((name) => `<span class="cat-pill cat-pill-link">${esc(name)}</span>`).join("")
      : '<span class="cat-muted">无</span>';
    detail.innerHTML = `<h3>${esc(name)}</h3><div class="cat-muted">用到 ${(info.classes ?? []).length} 个类名</div><div class="cat-sub">类名（按组）</div>${groupsHtml}<div class="cat-sub">变量</div><div class="cat-pills">${tokenPills}</div><div class="cat-sub">动画</div><div class="cat-pills">${animPills}</div>`;
  };

  const renderScreens = () => {
    const list = document.getElementById("cat-screen-list");
    const detail = document.getElementById("cat-screen-detail");
    if (!list || !detail) return;
    const names = Object.keys(inventory.screens ?? {});
    if (!state.screen || !inventory.screens[state.screen]) state.screen = names[0] ?? null;
    list.innerHTML = names
      .map(
        (name) =>
          `<button type="button" class="${name === state.screen ? "cat-on" : ""}" data-screen="${esc(name)}">${esc(name)}<span>${(inventory.screens[name].classes ?? []).length}</span></button>`,
      )
      .join("");
    if (state.screen) renderScreenDetail(state.screen);
  };

  const buildNav = () => {
    const body = document.getElementById("cat-nav-body");
    if (!body) return;
    const parts = ['<div class="cat-nav-grp">基础件</div>'];
    for (const group of inventory.groups) {
      parts.push(
        `<a href="#${groupDomId(group.name)}" data-nav="${esc(group.name)}">${esc(group.name)}<span>${group.members.length}</span></a>`,
      );
    }
    parts.push('<div class="cat-nav-grp">动效</div>');
    parts.push(`<a href="#cat-anim" data-nav>动画<span>${inventory.keyframes.length}</span></a>`);
    parts.push(`<a href="#cat-trans" data-nav>过渡时长<span>${inventory.transitions.length}</span></a>`);
    parts.push('<div class="cat-nav-grp">变量</div>');
    parts.push(`<a href="#cat-color" data-nav>颜色<span>${colorTokens.length}</span></a>`);
    parts.push(`<a href="#cat-type" data-nav>字号<span>${sizeTokens.length + lineTokens.length + fontTokens.length}</span></a>`);
    parts.push(`<a href="#cat-space" data-nav>间距<span>${spaceTokens.length}</span></a>`);
    parts.push(`<a href="#cat-radius" data-nav>圆角<span>${radiusTokens.length}</span></a>`);
    parts.push('<div class="cat-nav-grp">反查</div>');
    parts.push(
      `<a href="#cat-screen" data-nav>按界面查<span>${Object.keys(inventory.screens ?? {}).length} 个界面</span></a>`,
    );
    body.innerHTML = parts.join("");
  };

  const renderShell = () => {
    const content = document.getElementById("cat-content");
    if (!content) return;
    content.innerHTML = `<div id="cat-components"></div>
      <section id="cat-anim"><h2>动画</h2><p class="cat-lede">共 ${inventory.keyframes.length} 个 @keyframes。点卡片重播；系统开了「减少动态效果」时不播。</p><div class="cat-anims" id="cat-anims"></div></section>
      <section id="cat-trans"><h2>过渡时长</h2><p class="cat-lede">按「时长 + 曲线」分组，共 ${inventory.transitions.length} 处 transition。</p><div id="cat-trans-body"></div></section>
      <section id="cat-color"><h2>颜色</h2><p class="cat-lede">颜色变量共 ${colorTokens.length} 个；浅色与深色两个值都写在色块下面。</p><div id="cat-colors"></div></section>
      <section id="cat-type"><h2>字号</h2><p class="cat-lede">字号、行高与字体变量样张。</p><div id="cat-type-body"></div></section>
      <section id="cat-space"><h2>间距</h2><p class="cat-lede">间距变量样张。</p><div id="cat-space-body"></div></section>
      <section id="cat-radius"><h2>圆角</h2><p class="cat-lede">圆角变量样张。</p><div id="cat-radius-body"></div></section>
      <section id="cat-hard"><h2>写死的数值</h2><p class="cat-lede">没有走变量的 px 字号、px 圆角与颜色；展开看每一处的值与行号。</p><div id="cat-hard-body"></div></section>
      <section id="cat-screen"><h2>按界面查</h2><p class="cat-lede">选一个界面，看它用了哪些类名、变量、动画；点类名跳到它的卡。</p><div class="cat-screens"><div class="cat-screen-list" id="cat-screen-list"></div><div class="cat-screen-detail" id="cat-screen-detail"></div></div></section>`;
  };

  const positionExamples = (root = document) => {
    for (const sample of root.querySelectorAll("[data-example]")) {
      const position = window.getComputedStyle(sample).position;
      if (position === "fixed" || position === "sticky") {
        sample.style.position = "absolute";
        sample.style.top = "8px";
        sample.style.left = "8px";
      }
    }
  };

  const applyUiState = () => {
    for (const sample of document.querySelectorAll("[data-example]")) {
      sample.removeAttribute("data-force-hover");
      sample.removeAttribute("disabled");
      if ("disabled" in sample && typeof sample.disabled === "boolean") sample.disabled = false;
      if (state.uiState === "hover") sample.setAttribute("data-force-hover", "");
      if (state.uiState === "disabled") {
        if ("disabled" in sample && typeof sample.disabled === "boolean") sample.disabled = true;
        else sample.setAttribute("disabled", "");
      }
    }
  };

  const filterOthers = (query) => {
    for (const card of document.querySelectorAll(".cat-anim-card")) {
      card.hidden = Boolean(query) && !card.dataset.anim.toLowerCase().includes(query);
    }
    for (const token of document.querySelectorAll(".cat-token")) {
      token.hidden = Boolean(query) && !token.dataset.token.toLowerCase().includes(query);
    }
    for (const row of document.querySelectorAll("[data-trans-row]")) {
      row.hidden = Boolean(query) && !row.dataset.search.includes(query);
    }
    for (const group of document.querySelectorAll("[data-trans-group]")) {
      group.hidden = Boolean(query) && !group.querySelector("tr:not([hidden])");
    }
  };

  const fallbackCopy = (text, source) => {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.left = "-9999px";
    area.style.top = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    if (copied) {
      document.body.removeChild(area);
      markCopied(source);
      return;
    }
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(area);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    area.addEventListener("blur", () => area.remove(), { once: true });
    window.setTimeout(() => {
      if (area.parentNode) area.remove();
    }, 5000);
  };

  const markCopied = (source) => {
    if (!source) return;
    source.classList.add("cat-copied");
    window.setTimeout(() => source.classList.remove("cat-copied"), 1200);
  };

  const copyText = (text, source) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => markCopied(source),
        () => fallbackCopy(text, source),
      );
    } else {
      fallbackCopy(text, source);
    }
  };

  const revealClass = (cls) => {
    const component = componentsByCls.get(cls);
    if (!component) return;
    if (state.query) {
      state.query = "";
      const search = document.getElementById("cat-search");
      if (search) search.value = "";
      renderComponents("");
      filterOthers("");
    }
    const section = document.getElementById(groupDomId(component.group));
    if (section) {
      const body = section.querySelector(".cat-group-body");
      const toggle = section.querySelector(".cat-toggle");
      if (body && body.hidden) {
        body.hidden = false;
        if (toggle) toggle.textContent = "收起";
        if (body.dataset.rendered !== "1") {
          const group = inventory.groups.find((item) => item.name === component.group);
          renderCardsInto(body, group, group.members, "", true);
          applyUiState();
          positionExamples();
        }
      }
      let card = document.getElementById(`cat-card-${cls}`);
      if (!card && body) {
        const group = inventory.groups.find((item) => item.name === component.group);
        renderCardsInto(body, group, group.members, "", true);
        applyUiState();
        positionExamples();
        card = document.getElementById(`cat-card-${cls}`);
      }
      if (card) {
        card.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        card.classList.add("cat-flash");
        window.setTimeout(() => card.classList.remove("cat-flash"), 1600);
      }
    }
  };

  const bindEvents = () => {
    const search = document.getElementById("cat-search");
    if (search) {
      search.addEventListener("input", () => {
        state.query = search.value.trim().toLowerCase();
        renderComponents(state.query);
        filterOthers(state.query);
      });
    }
    const theme = document.getElementById("cat-theme");
    if (theme) {
      theme.addEventListener("click", (event) => {
        const button = event.target.closest("[data-theme-choice]");
        if (!button) return;
        state.theme = button.dataset.themeChoice;
        for (const item of theme.querySelectorAll("[data-theme-choice]")) {
          item.classList.toggle("cat-on", item === button);
        }
        if (state.theme === "auto") document.documentElement.removeAttribute("data-theme");
        else document.documentElement.dataset.theme = state.theme;
      });
    }
    const navToggle = document.getElementById("cat-nav-toggle");
    if (navToggle) {
      navToggle.addEventListener("click", () => {
        const nav = document.getElementById("cat-nav");
        if (!nav) return;
        const open = nav.classList.toggle("cat-open");
        navToggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }
    const uiState = document.getElementById("cat-state");
    if (uiState) {
      uiState.addEventListener("click", (event) => {
        const button = event.target.closest("[data-ui-state]");
        if (!button) return;
        state.uiState = button.dataset.uiState;
        for (const item of uiState.querySelectorAll("[data-ui-state]")) {
          item.classList.toggle("cat-on", item === button);
        }
        applyUiState();
      });
    }
    document.addEventListener("click", (event) => {
      const lineButton = event.target.closest(".cat-line-ref");
      if (lineButton) {
        event.preventDefault();
        copyText(lineButton.dataset.copy, lineButton);
        return;
      }
      const more = event.target.closest("[data-more-group]");
      if (more) {
        const group = inventory.groups.find((item) => item.name === more.dataset.moreGroup);
        if (!group) return;
        const body = more.closest(".cat-group-body");
        if (body) {
          renderCardsInto(body, group, group.members, state.query, true);
          applyUiState();
          positionExamples();
        }
        return;
      }
      const toggle = event.target.closest("[data-toggle-group]");
      if (toggle) {
        const group = inventory.groups.find((item) => item.name === toggle.dataset.toggleGroup);
        if (!group) return;
        const section = toggle.closest(".cat-group");
        const body = section?.querySelector(".cat-group-body");
        if (!body) return;
        body.hidden = !body.hidden;
        toggle.textContent = body.hidden ? "展开" : "收起";
        if (!body.hidden && body.dataset.rendered !== "1") {
          renderCardsInto(body, group, group.members, state.query, false);
          applyUiState();
          positionExamples();
        }
        return;
      }
      const screenButton = event.target.closest("[data-screen]");
      if (screenButton) {
        state.screen = screenButton.dataset.screen;
        for (const item of document.querySelectorAll("#cat-screen-list [data-screen]")) {
          item.classList.toggle("cat-on", item === screenButton);
        }
        renderScreenDetail(state.screen);
        return;
      }
      const jump = event.target.closest("[data-jump]");
      if (jump) {
        event.preventDefault();
        revealClass(jump.dataset.jump);
        return;
      }
      const animCard = event.target.closest(".cat-anim-card");
      if (animCard) playAnimCard(animCard);
    });
    const anims = document.getElementById("cat-anims");
    if (anims) {
      anims.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const card = event.target.closest(".cat-anim-card");
        if (!card) return;
        event.preventDefault();
        playAnimCard(card);
      });
    }
  };

  const init = () => {
    reduceMotion = Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    componentsByCls = new Map((inventory.components ?? []).map((component) => [component.cls, component]));
    colorTokens = (inventory.tokens ?? []).filter((token) => isColorToken(token));
    sizeTokens = (inventory.tokens ?? []).filter(
      (token) => token.name.startsWith("--fs-") || token.name === "--bear-body-size",
    );
    lineTokens = (inventory.tokens ?? []).filter((token) => token.name.startsWith("--lh-"));
    fontTokens = (inventory.tokens ?? []).filter((token) => token.name.startsWith("--font-"));
    spaceTokens = (inventory.tokens ?? []).filter((token) => token.name.startsWith("--sp-"));
    radiusTokens = (inventory.tokens ?? []).filter((token) => token.name.startsWith("--r-"));
    buildNav();
    renderShell();
    renderComponents("");
    renderAnimations();
    renderTransitions();
    renderTokens();
    renderHardcoded();
    renderScreens();
    positionExamples();
    bindEvents();
  };

  const boot = async () => {
    try {
      const response = await fetch("./inventory.json", { cache: "no-store" });
      if (!response.ok) throw new Error("inventory missing");
      inventory = await response.json();
      const app = document.getElementById("cat-app");
      if (app) app.hidden = false;
      init();
    } catch {
      const app = document.getElementById("cat-app");
      if (app) app.hidden = true;
      const nav = document.getElementById("cat-nav");
      if (nav) nav.hidden = true;
      const missing = document.getElementById("cat-missing");
      if (missing) missing.hidden = false;
    }
  };

  boot();
})();
