import {
  state,
  COMBO_CATEGORIES,
  COMBO_PIECE_TYPES,
  COMBO_TIERS,
  COMP_CATEGORIES,
  TIER_META_LABELS,
  VAR_CATEGORIES,
  escapeHtml,
  normalizeSearch,
  renderItemIcon,
  renderSourceBadge,
  renderSynIcon,
  renderUnitIcon,
  renderVarIcon,
  sanitizeUrl
} from "./state.js";
import { getUnitCopyLimitState } from "./calc.js";

// === Tab 3: Meta Comps Library ===
export function renderComps() {
  const comps = state.recommendations.team_comps || [];
  const tabLbl = document.getElementById("compsTabLabel");
  const isRecsLoading = !state.loading.recsLoaded && state.loading.recsLoading;
  if (tabLbl) {
    tabLbl.textContent = isRecsLoading ? "推薦陣容庫 (載入中...)" : `推薦陣容庫 (${comps.length})`;
  }

  const catCounts = new Map();
  const tagCounts = new Map();
  for (const cp of comps) {
    const cat = cp.category || cp.archetype || "";
    catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
    for (const tg of (cp.tags || [])) {
      tagCounts.set(tg, (tagCounts.get(tg) || 0) + 1);
    }
  }

  const catChipsEl = document.getElementById("compsCatChips");
  if (catChipsEl) {
    catChipsEl.innerHTML = '<span class="chip-label">戰術場景</span>' + COMP_CATEGORIES.map(c => {
      const cnt = c ? (catCounts.get(c) || 0) : comps.length;
      const clsExtra = c === "逆風救場鎖血" ? "is-rescue" : (c === "中期完全重洗" ? "is-pivot" : "");
      return `<button class="comp-cat-btn ${clsExtra} ${state.comps.category === c ? "active" : ""}" data-comp-cat="${escapeHtml(c)}" type="button">${escapeHtml(c || "全部")} <span class="num" style="opacity:0.8;">(${cnt})</span></button>`;
    }).join("");
  }

  const topTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const tagBar = document.getElementById("compsTagChips");
  if (tagBar) {
    tagBar.innerHTML = '<span class="chip-label">特性標籤</span>' +
      `<button class="comp-tag-pill ${state.comps.tag === "" ? "active" : ""}" data-comp-tag="" type="button">全部標籤</button>` +
      topTags.map(tg =>
        `<button class="comp-tag-pill ${state.comps.tag === tg ? "active" : ""}" data-comp-tag="${escapeHtml(tg)}" type="button">${escapeHtml(tg)} (${tagCounts.get(tg)})</button>`
      ).join("");
  }

  const metaEl = document.getElementById("compsMeta");
  const grid = document.getElementById("compsGrid");
  if (!grid) return;

  if (isRecsLoading && comps.length === 0) {
    if (metaEl) metaEl.textContent = "載入中...";
    grid.innerHTML = '<div class="panel empty-state" style="grid-column:1/-1;">⏳ 正在按需載入 100 套推薦陣容資料庫，請稍候...</div>';
    return;
  }

  const q = normalizeSearch(state.comps.search.trim());
  const selUnitObj = state.comps.unitId ? state.maps.unitById.get(state.comps.unitId) : null;
  const filtered = comps.filter(cp => {
    const cpCat = cp.category || cp.archetype || "";
    if (state.comps.category && cpCat !== state.comps.category) return false;
    if (state.comps.synergy && !(cp.core_synergies || []).some(s => s.name === state.comps.synergy)) return false;
    if (state.comps.tag && !(cp.tags || []).includes(state.comps.tag)) return false;
    if (state.comps.unitId) {
      const hit = (cp.units || []).some(u =>
        u.unit_id ? u.unit_id === state.comps.unitId : (selUnitObj && u.name === selUnitObj.name)
      );
      if (!hit) return false;
    }
    if (q) {
      const pr = cp.pivot_and_rescue || {};
      const hay = normalizeSearch([
        cp.title, cpCat, cp.difficulty,
        ...(cp.tags || []),
        pr.from_comp, pr.trigger_condition, pr.key_swap_steps,
        cp.early_transition, cp.reroll_timing, cp.playstyle_note,
        ...(cp.core_synergies || []).map(s => s.name),
        ...(cp.units || []).flatMap(u => [u.name, u.role, ...(u.recommended_items || [])])
      ].join(" "));
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (metaEl) metaEl.textContent = `${filtered.length} / ${comps.length} 套`;
  if (filtered.length === 0) {
    grid.innerHTML = '<div class="panel empty-state" style="grid-column:1/-1;">沒有符合篩選條件的推薦陣容，可點「清除篩選」重新查詢</div>';
    return;
  }

  grid.innerHTML = filtered.map(cp => {
    const cpCat = cp.category || cp.archetype || "未分類";
    const boxCls = cpCat === "逆風救場鎖血" ? "is-rescue" : (cpCat === "中期完全重洗" ? "is-pivot" : "");
    const catBadgeCls = cpCat === "逆風救場鎖血" ? "crimson" : (cpCat === "中期完全重洗" ? "jade" : "muted");

    const synBadges = (cp.core_synergies || []).map(cs =>
      `<span class="syn-chip lit">${renderSynIcon(cs.name, "xs")}${escapeHtml(cs.name)} <strong class="num">${cs.count}</strong></span>`
    ).join("");

    const tagPills = (cp.tags || []).map(tg =>
      `<button class="comp-tag-pill ${state.comps.tag === tg ? "active" : ""}" data-comp-tag="${escapeHtml(tg)}" type="button">${escapeHtml(tg)}</button>`
    ).join("");

    const rosterHtml = (cp.units || []).map(cu => {
      const u = (cu.unit_id && state.maps.unitById.get(cu.unit_id)) || state.units.find(x => x.name === cu.name);
      const uid = u ? u.unit_id : (cu.unit_id || "");
      const stars = "★".repeat(Math.max(1, Math.min(3, cu.target_star || 2)));
      const roleCls = (cu.role === "主C" || cu.role === "主坦")
        ? "is-main"
        : (cu.role === "控制救場" ? "is-rescue" : ((cu.role === "前期打工" || cu.role === "小聯結外掛") ? "is-early" : ""));
      const itemIcons = (cu.recommended_items || []).slice(0, 3).map(inm => {
        const it = state.maps.itemByName.get(inm);
        if (!it) return "";
        const src = sanitizeUrl(it.icon || `assets/items/${it.item_id}.webp`);
        return `<span class="comp-mini-item cat-${escapeHtml(it.category)}" data-tip-item="${escapeHtml(it.item_id)}" data-tip-unit="${escapeHtml(uid)}">${src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(it.name)}" data-fallback-img="1">` : ""}</span>`;
      }).join("");
      return `
        <div class="comp-unit-tile">
          <div class="comp-unit-stars ${cu.target_star === 3 ? "star-3" : ""}">${stars}</div>
          <div style="cursor:pointer;" data-comp-jump-unit="${escapeHtml(uid)}" title="點擊前往圖鑑查看 ${escapeHtml(cu.name)}">${renderUnitIcon(u || { name: cu.name, unit_id: uid, cost: 1 }, "md")}</div>
          <div style="font-size:11px;font-weight:700;color:var(--text-main);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(cu.name)}</div>
          <span class="comp-unit-role ${roleCls}">${escapeHtml(cu.role || "")}</span>
          <div class="comp-unit-items">${itemIcons}</div>
        </div>`;
    }).join("");

    const pr = cp.pivot_and_rescue || {};
    const fromText = pr.from_comp || cp.early_transition || "";
    const trigText = pr.trigger_condition || "";
    const swapText = pr.key_swap_steps || cp.playstyle_note || "";
    const rescueTitle = cpCat === "中期完全重洗"
      ? "⚡ 中期重洗 Pivot 操作指南"
      : (cpCat === "逆風救場鎖血" ? "🛡 逆風鎖血救場指令" : "🧭 過渡轉型與止損預案");

    return `
      <article class="comp-card">
        <div class="comp-header">
          <div style="min-width:0;">
            <h3 class="comp-title">${escapeHtml(cp.title)}</h3>
            <div class="comp-badges">
              <span class="stat-pill gold num">${escapeHtml(cp.target_level)} 人口</span>
              <span class="stat-pill ${catBadgeCls}">${escapeHtml(cpCat)}</span>
              ${renderSourceBadge(cp.source_type || state.recommendations.source_type, cp.reference_url, cp.reference_title)}
            </div>
          </div>
          <button class="btn btn-gold btn-xs" data-load-comp="${escapeHtml(cp.comp_id)}" type="button" style="flex-shrink:0;">⚡ 一鍵載入至模擬器</button>
        </div>

        <div class="comp-syns-row">${synBadges}</div>
        ${tagPills ? `<div class="comp-tags-row">${tagPills}</div>` : ""}
        <div class="comp-roster">${rosterHtml}</div>

        <div class="comp-rescue-box ${boxCls}">
          <div class="comp-rescue-head">
            <span>${rescueTitle}</span>
            ${cp.reroll_timing ? `<span class="muted-note" style="font-weight:600;">⏱ ${escapeHtml(cp.reroll_timing)}</span>` : ""}
          </div>
          <div class="comp-rescue-grid">
            ${fromText ? `<div><span class="comp-rescue-label">${cpCat === "中期完全重洗" ? "原定路線：" : "過渡前體："}</span>${escapeHtml(fromText)}</div>` : ""}
            ${trigText ? `<div><span class="comp-rescue-label">觸發條件：</span>${escapeHtml(trigText)}</div>` : ""}
            ${swapText ? `<div class="comp-rescue-step"><span class="comp-rescue-label">換卡與鎖血步驟：</span>${escapeHtml(swapText)}</div>` : ""}
          </div>
        </div>
      </article>`;
  }).join("");
}

// === Tab 4: Multi-Perspective Tier List ===
export function renderTierList() {
  const switcher = document.getElementById("tierSwitcherPanel");
  const ladder = document.getElementById("tierLadder");
  const titleEl = document.getElementById("tierActiveTitle");
  const descEl = document.getElementById("tierActiveDesc");
  const countEl = document.getElementById("tierCountBadge");
  if (!switcher || !ladder) return;

  const persps = state.tierLists.perspectives || [];
  if (!persps.length) {
    switcher.innerHTML = "";
    titleEl.textContent = "尚未載入強度榜資料";
    descEl.textContent = "請確認本機 HTTP 伺服器或資料檔案連線狀態後重新整理頁面。";
    countEl.textContent = "0 項";
    ladder.innerHTML = '<div class="muted-note" style="padding:24px;text-align:center;">尚無強度榜資料。</div>';
    return;
  }

  const groups = (state.tierLists.groups && state.tierLists.groups.length)
    ? state.tierLists.groups
    : [
        { group_id: "items", label: "裝備視角" },
        { group_id: "units", label: "弈子職能視角" },
        { group_id: "synergies", label: "聯結視角" }
      ];

  const activeId = state.maps.tierPerspById.has(state.tier.activePerspectiveId)
    ? state.tier.activePerspectiveId
    : persps[0].perspective_id;
  state.tier.activePerspectiveId = activeId;
  const activePersp = state.maps.tierPerspById.get(activeId) || persps[0];

  switcher.innerHTML = groups.map(g => {
    const gPersps = persps.filter(p => p.group === g.group_id);
    if (!gPersps.length) return "";
    const btns = gPersps.map(p => {
      const varTint = (p.entity_type === "variable" && p.rarity) ? ` is-var-${escapeHtml(p.rarity)}` : "";
      return `
      <button class="tier-persp-btn${varTint} ${p.perspective_id === activePersp.perspective_id ? "active" : ""}"
              data-tier-persp="${escapeHtml(p.perspective_id)}" type="button">
        ${escapeHtml(p.short_label || p.title)}
      </button>`;
    }).join("");
    return `
      <div class="tier-group-row">
        <span class="tier-group-label">${escapeHtml(g.label)}</span>
        <div class="tier-persp-tabs">${btns}</div>
      </div>`;
  }).join("");

  titleEl.textContent = activePersp.title || activePersp.short_label;
  descEl.innerHTML = `${escapeHtml(activePersp.description || "")} ${renderSourceBadge(state.tierLists.meta && state.tierLists.meta.source_type)}`;

  const isVarPersp = activePersp.entity_type === "variable";
  const varFilterEl = document.getElementById("tierVarFilters");
  if (varFilterEl) {
    if (!isVarPersp) {
      varFilterEl.style.display = "none";
      varFilterEl.innerHTML = "";
    } else {
      const catCounts = new Map();
      let perspTotal = 0;
      for (const tk of ["T0", "T1", "T2", "T3"]) {
        const list = (activePersp.tiers && Array.isArray(activePersp.tiers[tk])) ? activePersp.tiers[tk] : [];
        for (const entry of list) {
          const vObj = state.maps.varById.get(entry.id);
          const c = entry.category || (vObj && vObj.category) || "";
          perspTotal++;
          if (c) catCounts.set(c, (catCounts.get(c) || 0) + 1);
        }
      }
      const catBtns = VAR_CATEGORIES.map(c => {
        const cnt = c ? (catCounts.get(c) || 0) : perspTotal;
        if (c && cnt === 0) return "";
        const active = state.tier.categoryFilter === c ? "active" : "";
        return `<button class="filter-chip ${active}" data-tier-var-cat="${escapeHtml(c)}" type="button">${escapeHtml(c || "全部混合（戰力＋經濟）")} <span class="num" style="opacity:0.78;">(${cnt})</span></button>`;
      }).join("");
      const rarityLabel = activePersp.rarity ? `<span class="var-tier-pill ${escapeHtml(activePersp.rarity)}">${escapeHtml(activePersp.rarity)}階三選一</span>` : "";
      varFilterEl.style.display = "flex";
      varFilterEl.innerHTML = `
        <div class="tier-var-filter-row">
          ${rarityLabel}
          <span class="chip-label" style="margin:0;">類型篩選</span>
          <div class="chip-group">${catBtns}</div>
        </div>`;
    }
  }

  const q = normalizeSearch((state.tier.search || "").trim());
  const tierOrder = ["T0", "T1", "T2", "T3"];
  let shownCount = 0;
  let totalCount = 0;

  ladder.innerHTML = tierOrder.map(tk => {
    const rawList = (activePersp.tiers && Array.isArray(activePersp.tiers[tk])) ? activePersp.tiers[tk] : [];
    totalCount += rawList.length;
    const filtered = rawList.filter(entry => {
      const vObj = isVarPersp ? state.maps.varById.get(entry.id) : null;
      if (isVarPersp) {
        const entryCat = entry.category || (vObj && vObj.category) || "";
        if (state.tier.categoryFilter && entryCat !== state.tier.categoryFilter) return false;
      }
      if (!q) return true;
      const hay = [
        entry.name,
        entry.reason,
        entry.scenario,
        entry.rarity || "",
        entry.category || "",
        vObj ? vObj.desc : "",
        ...(vObj && Array.isArray(vObj.sub_tags) ? vObj.sub_tags : []),
        ...(Array.isArray(entry.best_with) ? entry.best_with : [])
      ].join(" ");
      return normalizeSearch(hay).includes(q);
    });
    shownCount += filtered.length;

    const cardsHtml = filtered.length
      ? filtered.map(entry => {
          let iconMarkup = "";
          let subTag = "";
          let borderStyle = "";
          let cardExtraCls = "";

          if (activePersp.entity_type === "item") {
            const it = state.maps.itemById.get(entry.id);
            iconMarkup = renderItemIcon(it || { item_id: entry.id, name: entry.name, icon: entry.icon }, "md");
            subTag = it ? (it.category === "前塵舊物" ? "前塵" : it.category === "初品裝備" ? "初品" : it.category === "轉職代面" ? "代面" : "成品") : "裝備";
            if (it && it.category === "前塵舊物") borderStyle = "border-color:rgba(167,139,250,0.45);";
            else if (it && it.category === "轉職代面") borderStyle = "border-color:rgba(214,178,94,0.55);";
          } else if (activePersp.entity_type === "unit") {
            const u = state.maps.unitById.get(entry.id);
            iconMarkup = renderUnitIcon(u || { unit_id: entry.id, name: entry.name, icon: entry.icon, cost: 1 }, "md");
            subTag = u ? `${u.cost}費 · ${(u.synergies || [])[0] || ""}` : "弈子";
            const costNum = u ? Number(u.cost) : 0;
            if (costNum > 0) borderStyle = `border-color:color-mix(in srgb, var(--cost-${costNum}) 55%, transparent);`;
          } else if (activePersp.entity_type === "variable") {
            const v = state.maps.varById.get(entry.id);
            const r = entry.rarity || (v && v.rarity) || "藍";
            const c = entry.category || (v && v.category) || "";
            iconMarkup = renderVarIcon(v || { var_id: entry.id, icon: entry.icon, name: entry.name, rarity: r }, "md");
            subTag = c === "裝備/代面" ? "裝備・代面" : c;
            cardExtraCls = ` tier-var-card rarity-${escapeHtml(r)}`;
          } else {
            const s = state.maps.synById.get(entry.id);
            iconMarkup = renderSynIcon(s || entry.name, "md");
            const bps = s && Array.isArray(s.tiers) ? s.tiers.map(t => t.count).join("/") : "";
            subTag = bps ? `${bps}人` : "聯結";
          }

          let actionBtnHtml = "";
          if (activePersp.entity_type === "variable") {
            const cShort = (entry.category || "") === "戰力" ? "cat-combat" : ((entry.category || "") === "經驗" ? "cat-exp" : ((entry.category || "") === "經濟" ? "cat-econ" : "cat-equip"));
            actionBtnHtml = `<span class="tier-var-detail-tag ${cShort}">${escapeHtml((entry.category || "") === "裝備/代面" ? "裝備" : (entry.category || "詳情"))}</span>`;
          } else {
            const unitCopyLimit = activePersp.entity_type === "unit" ? getUnitCopyLimitState(entry.id) : null;
            actionBtnHtml = (unitCopyLimit && !unitCopyLimit.canAdd)
              ? `<button class="tier-sim-btn is-disabled" type="button" disabled title="${escapeHtml(unitCopyLimit.reason)}">${escapeHtml(unitCopyLimit.shortLabel)}</button>`
              : `<button class="tier-sim-btn" data-tier-add-sim="${escapeHtml(activePersp.entity_type)}|${escapeHtml(entry.id)}" type="button" title="加入或聯動模擬器">＋模擬器</button>`;
          }

          return `
            <div class="tier-card${cardExtraCls}" style="${borderStyle}"
                 data-tip-tier="${escapeHtml(activePersp.perspective_id)}|${tk}|${escapeHtml(entry.id)}"
                 data-tier-jump="${escapeHtml(activePersp.entity_type)}|${escapeHtml(entry.id)}">
              ${iconMarkup}
              <div class="tier-card-name" title="${escapeHtml(entry.name)}">${escapeHtml(entry.name)}</div>
              <div class="tier-card-sub">${escapeHtml(subTag)}</div>
              ${actionBtnHtml}
            </div>`;
        }).join("")
      : `<span class="muted-note" style="font-size:12px;align-self:center;">（此檔位無符合當前篩選條件的項目）</span>`;

    return `
      <div class="tier-row">
        <div class="tier-rank-col tier-rank-${escapeHtml(tk)}">
          <div class="tier-rank-badge">${escapeHtml(tk)}</div>
          <div class="tier-rank-sub">${escapeHtml(TIER_META_LABELS[tk] || "")}</div>
          <div class="tier-rank-count num">${filtered.length} 項</div>
        </div>
        <div class="tier-items-col">${cardsHtml}</div>
      </div>`;
  }).join("");

  const hasFilter = !!(q || (isVarPersp && state.tier.categoryFilter));
  countEl.textContent = hasFilter ? `${shownCount} / ${totalCount} 項` : `${totalCount} 項`;
}

// === Tab 5: Super Combos Finder ===
export function renderCombosTab() {
  const combos = state.combos || [];
  const catWrap = document.getElementById("comboCatChips");
  const tierWrap = document.getElementById("comboTierChips");
  const pieceWrap = document.getElementById("comboPieceChips");
  const metaEl = document.getElementById("combosMeta");
  const grid = document.getElementById("combosGrid");
  if (!grid) return;

  const catCounts = new Map();
  const tierCounts = new Map();
  for (const cb of combos) {
    if (cb.category) catCounts.set(cb.category, (catCounts.get(cb.category) || 0) + 1);
    if (cb.tier) tierCounts.set(cb.tier, (tierCounts.get(cb.tier) || 0) + 1);
  }

  if (catWrap) {
    catWrap.innerHTML = '<span class="chip-label">組合分類</span>' + COMBO_CATEGORIES.map(c => {
      const cnt = c ? (catCounts.get(c) || 0) : combos.length;
      const active = state.comboUI.category === c ? "active" : "";
      return `<button class="comp-cat-btn ${active}" data-combo-cat="${escapeHtml(c)}" type="button">${escapeHtml(c || "全部")} <span class="num" style="opacity:0.8;">(${cnt})</span></button>`;
    }).join("");
  }

  if (tierWrap) {
    tierWrap.innerHTML = '<span class="chip-label">強度等級</span>' + COMBO_TIERS.map(t => {
      const cnt = t ? (tierCounts.get(t) || 0) : combos.length;
      const active = state.comboUI.tier === t ? "active" : "";
      return `<button class="filter-chip ${active}" data-combo-tier="${escapeHtml(t)}" type="button">${escapeHtml(t || "全部")} <span class="num" style="opacity:0.75;">(${cnt})</span></button>`;
    }).join("");
  }

  if (pieceWrap) {
    pieceWrap.innerHTML = '<span class="chip-label">組成元素</span>' + COMBO_PIECE_TYPES.map(pt => {
      const active = state.comboUI.pieceType === pt.key ? "active" : "";
      return `<button class="filter-chip ${active}" data-combo-piece="${escapeHtml(pt.key)}" type="button">${escapeHtml(pt.label)}</button>`;
    }).join("");
  }

  if (!combos.length) {
    if (metaEl) metaEl.textContent = "0 組";
    grid.innerHTML = '<div class="panel empty-state" style="grid-column:1/-1;">尚未載入特強組合資料。</div>';
    return;
  }

  const q = normalizeSearch((state.comboUI.search || "").trim());
  const filtered = combos.filter(cb => {
    if (state.comboUI.category && cb.category !== state.comboUI.category) return false;
    if (state.comboUI.tier && cb.tier !== state.comboUI.tier) return false;
    if (state.comboUI.pieceType) {
      const hasType = (cb.pieces || []).some(p => p.type === state.comboUI.pieceType);
      if (!hasType) return false;
    }
    if (q) {
      const pieceExtras = (cb.pieces || []).flatMap(p => {
        const arr = [p.name, p.type];
        if (p.type === "variable") {
          const v = state.maps.varById.get(p.id);
          if (v) arr.push(v.desc, v.rarity, v.category, ...(v.best_for_synergies || []));
        } else if (p.type === "item" || p.type === "emblem") {
          const it = state.maps.itemById.get(p.id);
          if (it) arr.push(it.passive_desc || "", it.category || "");
        } else if (p.type === "unit") {
          const u = state.maps.unitById.get(p.id);
          if (u) arr.push(...(u.synergies || []), (u.skill && u.skill.name) || "");
        }
        return arr;
      });
      const hay = normalizeSearch([
        cb.title, cb.tier, cb.category, cb.summary, cb.synergy_mechanism, cb.play_tips,
        ...(cb.tags || []), ...pieceExtras
      ].join(" "));
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (metaEl) metaEl.textContent = `${filtered.length} / ${combos.length} 組`;
  if (filtered.length === 0) {
    grid.innerHTML = '<div class="panel empty-state" style="grid-column:1/-1;">沒有符合篩選條件的特強組合，可點「清除篩選」重新查詢</div>';
    return;
  }

  grid.innerHTML = filtered.map(cb => {
    const tierCls = cb.tier === "神話級" ? "is-mythic" : (cb.tier === "黑科技" ? "is-tech" : "is-t0");
    const hasSimLoadable = (cb.pieces || []).some(p => p.type === "unit" || p.type === "item" || p.type === "emblem");

    const piecesHtml = (cb.pieces || []).map((p, idx) => {
      let iconHtml = "";
      let badgeLabel = "";
      let dataAttrs = "";
      let extraTileCls = "";

      if (p.type === "unit") {
        const u = state.maps.unitById.get(p.id);
        iconHtml = renderUnitIcon(u || { unit_id: p.id, name: p.name, cost: 4 }, "md");
        badgeLabel = u ? `${u.cost}費弈子` : "弈子";
        dataAttrs = `data-jump-unit="${escapeHtml(p.id)}" title="點擊查看弈子詳情"`;
        extraTileCls = "piece-unit";
      } else if (p.type === "item" || p.type === "emblem") {
        const it = state.maps.itemById.get(p.id);
        iconHtml = renderItemIcon(it || { item_id: p.id, name: p.name, category: p.type === "emblem" ? "轉職代面" : "前塵舊物" }, "md");
        badgeLabel = p.type === "emblem" ? "代面" : (it && it.category === "前塵舊物" ? "前塵" : "裝備");
        dataAttrs = `data-jump-item="${escapeHtml(p.id)}" data-tip-item="${escapeHtml(p.id)}" title="點擊查看裝備詳情"`;
        extraTileCls = p.type === "emblem" ? "piece-emblem" : "piece-item";
      } else if (p.type === "variable") {
        const v = state.maps.varById.get(p.id);
        const r = (v && v.rarity) || "紫";
        iconHtml = renderVarIcon(v || { var_id: p.id, name: p.name, rarity: r }, "md");
        badgeLabel = `${r}階變數`;
        dataAttrs = `data-combo-jump-var="${escapeHtml(p.id)}" title="${escapeHtml(v ? v.desc : p.name)}"`;
        extraTileCls = `piece-var rarity-${escapeHtml(r)}`;
      } else {
        const s = state.maps.synById.get(p.id);
        iconHtml = renderSynIcon(s || p.name, "md");
        badgeLabel = "聯結";
        const synName = s ? s.name : p.name;
        dataAttrs = `data-jump-syn="${escapeHtml(synName)}" title="點擊查看「${escapeHtml(synName)}」聯結弈子"`;
        extraTileCls = "piece-syn";
      }

      const plusHtml = idx > 0 ? '<span class="combo-plus" aria-hidden="true">+</span>' : "";
      return `
        ${plusHtml}
        <div class="combo-piece-tile ${extraTileCls}" ${dataAttrs}>
          ${iconHtml}
          <div class="combo-piece-name">${escapeHtml(p.name)}</div>
          <span class="combo-piece-kind">${escapeHtml(badgeLabel)}</span>
        </div>`;
    }).join("");

    const tagsHtml = (cb.tags || []).map(tg =>
      `<button class="comp-tag-pill" data-combo-tag="${escapeHtml(tg)}" type="button">#${escapeHtml(tg)}</button>`
    ).join("");

    return `
      <article class="combo-card ${tierCls}">
        <div class="combo-card-head">
          <div style="min-width:0;flex:1;">
            <div class="combo-badges-row">
              <span class="combo-tier-badge ${tierCls}">${escapeHtml(cb.tier || "版本T0")}</span>
              <span class="stat-pill muted">${escapeHtml(cb.category || "聯動")}</span>
            </div>
            <h3 class="combo-title">${escapeHtml(cb.title)}</h3>
          </div>
          ${hasSimLoadable ? `<button class="btn btn-gold btn-xs" data-load-combo="${escapeHtml(cb.combo_id)}" type="button" style="flex-shrink:0;">⚡ 帶入模擬器</button>` : ""}
        </div>

        <div class="combo-summary">${escapeHtml(cb.summary || "")}</div>

        <div class="combo-formula-row">${piecesHtml}</div>

        <div class="combo-mech-box">
          <div class="combo-box-label">⚙ 數值與機制原理解析</div>
          <div class="combo-box-text">${escapeHtml(cb.synergy_mechanism || "")}</div>
        </div>

        ${cb.play_tips ? `
        <div class="combo-tips-box">
          <div class="combo-box-label">🎯 實戰成陣與站位要點</div>
          <div class="combo-box-text">${escapeHtml(cb.play_tips)}</div>
        </div>` : ""}

        ${tagsHtml ? `<div class="comp-tags-row" style="margin-top:auto;">${tagsHtml}</div>` : ""}
      </article>`;
  }).join("");
}
