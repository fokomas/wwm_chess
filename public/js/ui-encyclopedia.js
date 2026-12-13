import {
  state,
  ITEM_CATEGORIES,
  ITEM_STAT_FILTERS,
  ROLES,
  VAR_CATEGORIES,
  VAR_TIERS,
  buildItemHoverTitle,
  collectItemStatEntries,
  doesTriggerMatchUnit,
  escapeHtml,
  formatNum,
  formatPct,
  formatStatEntry,
  getGroupedSynergies,
  getUnitDisambig,
  inferSynergyType,
  normalizeSearch,
  parseNonSynergyRatio,
  renderItemIcon,
  renderSourceBadge,
  renderSynIcon,
  renderUnitIcon,
  renderVarIcon,
  roleShort,
  valAtStar
} from "./state.js";
import {
  getItemCraftComponents,
  getRecommendedItemsForUnit,
  getRecommendedUnitsForItem,
  getUnitBuildMatchLevel,
  getUnitCopyLimitState,
  scoreItemForUnit
} from "./calc.js";

// === Tab 1A: Units Encyclopedia & Integrated Synergy Filter ===
export function renderUnitsTab() {
  const costWrap = document.getElementById("unitCostChips");
  const costVals = ["", "1", "2", "3", "4", "5"];
  if (costWrap) {
    costWrap.innerHTML = '<span class="chip-label">費用</span>' + costVals.map(v => {
      const active = state.unitEncy.cost === v ? "active" : "";
      const label = v === "" ? "全部" : `${v}費`;
      return `<button class="filter-chip ${active}" data-unit-cost="${v}" type="button">${label}</button>`;
    }).join("");
  }

  const roleWrap = document.getElementById("unitRoleChips");
  const roleVals = [{ key: "", label: "全部" }].concat(ROLES.map(r => ({ key: r.key, label: r.key })));
  if (roleWrap) {
    roleWrap.innerHTML = '<span class="chip-label">定位</span>' + roleVals.map(r => {
      const active = state.unitEncy.role === r.key ? "active" : "";
      return `<button class="filter-chip ${active}" data-unit-role="${r.key}" type="button">${r.label}</button>`;
    }).join("");
  }

  // Integrated Top Synergy Quick-Filter Badge Bar (Grouped: 勢力 vs 職業, Ordered by Max Tier desc)
  const synBox = document.getElementById("unitSynFilterBox");
  const synRowsEl = document.getElementById("unitSynBadgeRows");
  const clearSynBtn = document.getElementById("btnClearUnitSyn");
  const expSynBtn = document.getElementById("btnMobileSynExpand");
  if (synBox) synBox.classList.toggle("mob-expanded", !!state.unitEncy.mobileSynExpanded);
  if (clearSynBtn) clearSynBtn.style.display = state.unitEncy.synergy ? "inline-flex" : "none";
  if (expSynBtn) expSynBtn.textContent = state.unitEncy.mobileSynExpanded ? "收合聯結 ▴" : "展開全部聯結 ▾";

  if (synRowsEl) {
    const { factions, classes, uniques } = getGroupedSynergies();
    const renderBadge = (s) => {
      const isAct = state.unitEncy.synergy === s.name;
      const tierStr = (s.tiers || []).map(t => t.count).join("/");
      return `
        <button class="syn-filter-badge ${isAct ? "active" : ""}" data-unit-syn="${escapeHtml(s.name)}" type="button" title="${escapeHtml(s.name)}（${tierStr}人）">
          ${renderSynIcon(s, "xs")}
          <span>${escapeHtml(s.name)}</span>
          ${tierStr ? `<span class="syn-badge-tier-tag num">${escapeHtml(tierStr)}</span>` : ""}
        </button>`;
    };
    synRowsEl.innerHTML = `
      <div class="syn-group-row" style="margin-bottom:5px;">
        <span class="syn-group-lbl">門派 / 勢力</span>
        <div class="syn-badge-strip">${factions.map(renderBadge).join("")}</div>
      </div>
      <div class="syn-group-row" style="margin-bottom:5px;">
        <span class="syn-group-lbl">職業 / 定位</span>
        <div class="syn-badge-strip">${classes.map(renderBadge).join("")}</div>
      </div>
      ${uniques.length ? `
      <div class="syn-group-row">
        <span class="syn-group-lbl">專屬 / 獨行</span>
        <div class="syn-badge-strip">${uniques.map(renderBadge).join("")}</div>
      </div>` : ""}`;
  }

  // Expanded Synergy Buff Banner
  const bannerEl = document.getElementById("unitSynBuffBanner");
  if (bannerEl) {
    const activeSyn = state.unitEncy.synergy ? state.maps.synByName.get(state.unitEncy.synergy) : null;
    if (!activeSyn) {
      bannerEl.style.display = "none";
      bannerEl.innerHTML = "";
    } else {
      bannerEl.style.display = "block";
      const ratio = parseNonSynergyRatio(activeSyn);
      const hasAllAllies = (activeSyn.tiers || []).some(t => t.target === "all_allies");
      const synUnitsCount = state.units.filter(u => (u.synergies || []).includes(activeSyn.name)).length;
      const tiersHtml = (activeSyn.tiers || []).map(t => {
        const targetLabel = t.target === "all_allies" ? "全隊友軍" : (t.target === "self" ? "自身" : "本聯結弈子");
        const bonuses = Object.entries(t.stat_bonus || {});
        return `
          <div class="syn-buff-tier-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <strong style="color:var(--gold-bright);font-size:12.5px;" class="num">${t.count} 弈子啟用</strong>
              <span class="stat-pill muted" style="font-size:10px;">${targetLabel}</span>
            </div>
            ${bonuses.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;">${
              bonuses.map(([k, v]) => {
                const f = formatStatEntry(k, v);
                return `<span class="stat-pill ${f.negative ? "neg" : "gold"}" style="font-size:10.5px;">${escapeHtml(f.text)}</span>`;
              }).join("")
            }</div>` : ""}
            <div style="font-size:11.5px;color:var(--text-sub);line-height:1.45;">${escapeHtml(t.effect_desc || "")}</div>
          </div>`;
      }).join("");

      bannerEl.innerHTML = `
        <div class="syn-buff-banner">
          <div class="syn-buff-head">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              ${renderSynIcon(activeSyn, "md")}
              <div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong style="font-family:var(--font-serif);font-size:17px;color:var(--gold-bright);">${escapeHtml(activeSyn.name)}</strong>
                  <span class="stat-pill gold" style="font-size:10.5px;">${escapeHtml(inferSynergyType(activeSyn))}聯結</span>
                  <span class="count-pill num">${synUnitsCount} 名所屬弈子</span>
                  ${hasAllAllies ? `<span class="stat-pill" style="font-size:10.5px;">非本聯結友軍享 ${Math.round(ratio * 100)}% 效果</span>` : ""}
                </div>
                ${activeSyn.desc ? `<div class="muted-note" style="font-size:12px;margin-top:3px;">${escapeHtml(activeSyn.desc)}</div>` : ""}
              </div>
            </div>
            <button class="btn btn-xs" data-unit-syn="" type="button">收合橫幅 ✕</button>
          </div>
          <div class="syn-buff-tiers">${tiersHtml}</div>
        </div>`;
    }
  }

  // Filtered Units Grid
  const q = normalizeSearch(state.unitEncy.search.trim());
  const activeSynFilter = state.unitEncy.synergy;
  const filteredUnits = state.units.filter(u => {
    if (state.unitEncy.cost && String(u.cost) !== state.unitEncy.cost) return false;
    if (state.unitEncy.role && roleShort(u.quality) !== state.unitEncy.role) return false;
    if (activeSynFilter && !(u.synergies || []).includes(activeSynFilter)) return false;
    if (q) {
      const sk = u.skill || {};
      const hay = normalizeSearch([
        u.name, u.quality, ...(u.synergies || []),
        sk.name, sk.type, sk.desc,
        ...(sk.tiers || []).map(t => t.note || "")
      ].join(" "));
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const metaEl = document.getElementById("unitsGridMeta");
  if (metaEl) metaEl.textContent = `${filteredUnits.length} / ${state.units.length}`;

  const unitsGrid = document.getElementById("unitsMainGrid");
  if (unitsGrid) {
    if (filteredUnits.length === 0) {
      unitsGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">沒有符合篩選條件的弈子</div>';
    } else {
      unitsGrid.innerHTML = filteredUnits.map(u => {
        const r = roleShort(u.quality);
        const dis = getUnitDisambig(u);
        const isSelected = state.unitEncy.selectedId === u.unit_id;
        const hp1 = valAtStar(u.stats.hp, 1);
        const atk1 = valAtStar(u.stats.atk, 1);
        const synHtml = (u.synergies || []).map(sn =>
          `<span class="syn-chip ${sn === activeSynFilter ? "lit" : ""}">${renderSynIcon(sn, "xs")}${escapeHtml(sn)}</span>`
        ).join("");
        return `
          <div class="entity-card cost-${u.cost} ${isSelected ? "selected" : ""}" data-select-unit="${escapeHtml(u.unit_id)}">
            <div class="mob-card-inner" style="display:flex;align-items:center;gap:9px;">
              ${renderUnitIcon(u, "md")}
              <div style="min-width:0;flex:1;width:100%;">
                <div class="card-top" style="align-items:center;">
                  <div class="card-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(u.name)}</div>
                  <span class="cost-badge num mob-hide">${u.cost}費</span>
                </div>
                <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:3px;justify-content:flex-start;" class="mob-hide">
                  <span class="role-badge role-${escapeHtml(r)}">${escapeHtml(r)}</span>
                  ${dis ? `<span class="disambig-badge">${escapeHtml(dis)}</span>` : ""}
                </div>
              </div>
            </div>
            <div class="muted-note mob-hide" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">技能：${escapeHtml(u.skill ? u.skill.name : "")}</div>
            <div class="syn-chips mob-hide">${synHtml}</div>
            <div class="card-stats-mini num mob-hide">
              <span>1★氣血 ${formatNum(hp1)}</span>
              <span>攻擊 ${formatNum(atk1)}</span>
            </div>
            <div style="font-size:10px;color:var(--cost-color, var(--gold));font-weight:700;display:none;" class="mob-only-meta num">${u.cost}費 · ${escapeHtml(r)}</div>
          </div>`;
      }).join("");
    }
  }

  renderUnitDetailPanel();
}

export function renderUnitDetailHtml(u) {
  if (!u) return '<div class="empty-state">請選擇弈子</div>';
  const r = roleShort(u.quality);
  const dis = getUnitDisambig(u);
  const baseCritDmg = u.stats && u.stats.crit_dmg != null ? u.stats.crit_dmg : 1.5;
  const sk = u.skill || {};
  const manaInit = sk.mana && sk.mana.initial != null ? sk.mana.initial : 0;
  const manaMaxText = sk.mana
    ? (Array.isArray(sk.mana.max) ? sk.mana.max.join(" / ") : (sk.mana.max != null ? sk.mana.max : 0))
    : "0";

  const tiersHtml = (sk.tiers || []).map(t => {
    const vals = Object.entries(t.values || {});
    return `
      <div class="tier-box">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
          <strong style="color:var(--gold-bright);" class="num">${t.star}★ 數值</strong>
        </div>
        ${vals.length > 0 ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px;">${
          vals.map(([k, v]) => `<span class="stat-pill muted">${escapeHtml(k)}: ${escapeHtml(v)}</span>`).join("")
        }</div>` : ""}
        ${t.note ? `<div class="muted-note" style="font-size:11.5px;">${escapeHtml(t.note)}</div>` : (vals.length === 0 ? '<div class="muted-note">暫無詳細數值</div>' : "")}
      </div>`;
  }).join("");

  const builds = state.maps.buildsByUnitId.get(u.unit_id) || [];
  let buildsHtml = "";
  if (builds.length > 0) {
    const bIdx = Math.min(Math.max(0, state.unitEncy.selectedBuildIdx || 0), builds.length - 1);
    const curBuild = builds[bIdx];
    const coreCards = (curBuild.core_items || []).map(inm => {
      const it = state.maps.itemByName.get(inm);
      if (!it) return `<div class="build-item-box"><span style="font-size:11.5px;">${escapeHtml(inm)}</span></div>`;
      const isExcl = it.conditional_bonus && doesTriggerMatchUnit(it.conditional_bonus.trigger, u);
      return `
        <div class="build-item-box" data-jump-item="${escapeHtml(it.item_id)}" data-tip-item="${escapeHtml(it.item_id)}" data-tip-unit="${escapeHtml(u.unit_id)}">
          ${renderItemIcon(it, "sm")}
          <div style="font-size:11.5px;font-weight:700;color:var(--text-main);line-height:1.2;">${isExcl ? "★ " : ""}${escapeHtml(it.name)}</div>
          <span class="cat-badge ${escapeHtml(it.category)}" style="font-size:9.5px;padding:0 5px;">${escapeHtml(it.category)}</span>
        </div>`;
    }).join("");
    const altChips = (curBuild.alternative_items || []).map(inm => {
      const it = state.maps.itemByName.get(inm);
      if (!it) return `<span class="stat-pill muted">${escapeHtml(inm)}</span>`;
      return `<span class="syn-chip clickable" data-jump-item="${escapeHtml(it.item_id)}" data-tip-item="${escapeHtml(it.item_id)}" data-tip-unit="${escapeHtml(u.unit_id)}">${renderItemIcon(it, "xs")}${escapeHtml(it.name)}</span>`;
    }).join("");
    buildsHtml = `
      <div class="build-tabs">
        ${builds.map((b, idx) => `<button class="build-tab-btn ${idx === bIdx ? "active" : ""}" data-build-idx="${idx}" type="button">${escapeHtml(b.build_name)}</button>`).join("")}
      </div>
      <div class="build-core-row">${coreCards}</div>
      ${altChips ? `<div style="margin-bottom:8px;"><span class="muted-note" style="font-size:11px;margin-right:6px;">替代裝備：</span><span style="display:inline-flex;flex-wrap:wrap;gap:4px;vertical-align:middle;">${altChips}</span></div>` : ""}
      <div class="tier-box" style="margin-bottom:9px;font-size:12px;color:var(--text-sub);line-height:1.55;">
        <strong style="color:var(--gold);display:block;margin-bottom:3px;">技能與裝備配合原理</strong>
        ${escapeHtml(curBuild.synergy_reason || "")}
      </div>
      <button class="btn btn-gold" style="width:100%;justify-content:center;" data-apply-build="${escapeHtml(u.unit_id)}:${bIdx}" type="button">
        ⚡ 一鍵將【${escapeHtml(curBuild.build_name)}】套用至模擬器
      </button>`;
  } else {
    const recItems = getRecommendedItemsForUnit(u);
    const loadingHint = (!state.loading.recsLoaded && state.loading.recsLoading)
      ? '<div class="muted-note" style="font-size:11.5px;margin-bottom:8px;">⏳ 正在背景載入多流派神裝配置，目前暫顯示自動適配推薦...</div>'
      : "";
    buildsHtml = loadingHint + ITEM_CATEGORIES.map(cat => {
      const arr = recItems[cat] || [];
      return `
        <div style="margin-bottom:8px;">
          <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:4px;">${escapeHtml(cat)}</div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            ${arr.map(({ item, exclusive }) => {
              const topStats = collectItemStatEntries(item).slice(0, 2).map(([k, v]) => formatStatEntry(k, v).text).join(" · ");
              return `
              <div class="mini-link-card" data-jump-item="${escapeHtml(item.item_id)}" title="${escapeHtml(buildItemHoverTitle(item))}">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  ${renderItemIcon(item, "xs")}
                  <div style="min-width:0;">
                    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                      <span style="font-weight:600;font-size:12.5px;">${escapeHtml(item.name)}</span>
                      ${exclusive ? '<span class="exclusive-tag">★ 專屬</span>' : ""}
                    </div>
                    ${topStats ? `<div class="muted-note" style="font-size:10.5px;">${escapeHtml(topStats)}</div>` : ""}
                  </div>
                </div>
                <span class="muted-note" style="font-size:11px;flex-shrink:0;">查看 →</span>
              </div>`;
            }).join("")}
          </div>
        </div>`;
    }).join("");
  }

  const synRoutesHtml = (u.synergies || []).map(sn => {
    const syn = state.maps.synByName.get(sn);
    const tierStr = syn ? (syn.tiers || []).map(t => t.count).join(" / ") + " 人" : "";
    const mates = state.units.filter(x => x.unit_id !== u.unit_id && (x.synergies || []).includes(sn));
    return `
      <div class="tier-box">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
          <span class="syn-chip lit clickable" data-jump-syn="${escapeHtml(sn)}">${renderSynIcon(sn, "xs")}${escapeHtml(sn)}</span>
          <span class="muted-note num">門檻: ${escapeHtml(tierStr)}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;">
          ${mates.map(m => {
            const md = getUnitDisambig(m);
            return `<span class="syn-chip clickable" data-jump-unit="${escapeHtml(m.unit_id)}">${renderUnitIcon(m, "mini")}${escapeHtml(m.name)}${md ? " (" + escapeHtml(roleShort(m.quality)) + ")" : ""} · ${m.cost}費</span>`;
          }).join("") || '<span class="muted-note">獨立聯結</span>'}
        </div>
      </div>`;
  }).join("");

  const srcBadge = renderSourceBadge(state.recommendations.source_type);
  const copyLimit = getUnitCopyLimitState(u.unit_id);
  const addBtnHtml = copyLimit.canAdd
    ? `<button class="btn btn-gold btn-xs" data-add-unit="${escapeHtml(u.unit_id)}" type="button" style="flex-shrink:0;">+ 加入模擬器</button>`
    : `<button class="btn btn-xs is-disabled" data-add-unit="${escapeHtml(u.unit_id)}" type="button" disabled title="${escapeHtml(copyLimit.reason)}" style="flex-shrink:0;">${copyLimit.hasThreeStar ? "已 3★（不可再加）" : "已達上限 (3/3)"}</button>`;

  return `
    <div class="inspector-section">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px;">
        <div style="display:flex;align-items:center;gap:11px;min-width:0;">
          ${renderUnitIcon(u, "lg")}
          <div style="min-width:0;">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              <h3 style="margin:0;font-family:var(--font-serif);font-size:20px;color:var(--gold-bright);">${escapeHtml(u.name)}</h3>
              ${dis ? `<span class="disambig-badge">${escapeHtml(dis)}</span>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:6px;margin-top:5px;flex-wrap:wrap;">
              <span class="cost-badge cost-${Number(u.cost) || 1} num">${Number(u.cost) || 1} 費</span>
              <span class="role-badge role-${escapeHtml(r)}">${escapeHtml(u.quality)}</span>
            </div>
          </div>
        </div>
        ${addBtnHtml}
      </div>
      <div class="syn-chips">
        ${(u.synergies || []).map(sn => `<span class="syn-chip lit clickable" data-jump-syn="${escapeHtml(sn)}">${renderSynIcon(sn, "xs")}${escapeHtml(sn)}</span>`).join("")}
      </div>
    </div>

    <div class="inspector-section">
      <h4 class="inspector-sec-title"><span>基礎屬性與星級成長</span><span class="muted-note">單位ID: ${escapeHtml(u.unit_id)}</span></h4>
      <table class="stat-table num">
        <thead><tr><th>屬性</th><th>1★</th><th>2★</th><th>3★</th></tr></thead>
        <tbody>
          <tr><td>氣血 (HP)</td><td>${formatNum(valAtStar(u.stats.hp, 1))}</td><td>${formatNum(valAtStar(u.stats.hp, 2))}</td><td>${formatNum(valAtStar(u.stats.hp, 3))}</td></tr>
          <tr><td>攻擊 (ATK)</td><td>${formatNum(valAtStar(u.stats.atk, 1))}</td><td>${formatNum(valAtStar(u.stats.atk, 2))}</td><td>${formatNum(valAtStar(u.stats.atk, 3))}</td></tr>
          <tr><td>最大俠氣</td><td>${formatNum(valAtStar(sk.mana ? sk.mana.max : 0, 1))}</td><td>${formatNum(valAtStar(sk.mana ? sk.mana.max : 0, 2))}</td><td>${formatNum(valAtStar(sk.mana ? sk.mana.max : 0, 3))}</td></tr>
        </tbody>
      </table>
      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">
        <span class="stat-pill muted num">防禦 ${formatNum(u.stats.def)}</span>
        <span class="stat-pill muted num">攻速 ${escapeHtml(u.stats.aspd)}</span>
        <span class="stat-pill muted num">射程 ${escapeHtml(u.stats.range)} 格</span>
        <span class="stat-pill muted num">會心率 ${formatPct(u.stats.crit_rate)}</span>
        <span class="stat-pill muted num">會心倍率 ${Math.round(baseCritDmg * 100)}%</span>
      </div>
    </div>

    <div class="inspector-section">
      <h4 class="inspector-sec-title">
        <span>技能：${escapeHtml(sk.name || "無")}</span>
        <span class="stat-pill gold">${escapeHtml(sk.type || "主動")} · 俠氣 ${escapeHtml(manaInit)} / ${escapeHtml(manaMaxText)}</span>
      </h4>
      <div style="font-size:12.5px;color:var(--text-sub);white-space:pre-line;margin-bottom:9px;">${escapeHtml(sk.desc || "")}</div>
      ${tiersHtml}
    </div>

    <div class="inspector-section">
      <h4 class="inspector-sec-title"><span>多流派神裝配置</span><span style="display:inline-flex;align-items:center;gap:5px;">${srcBadge}<span class="muted-note num">${builds.length ? builds.length + " 套流派" : "自動適配"}</span></span></h4>
      ${buildsHtml}
    </div>

    <div class="inspector-section">
      <h4 class="inspector-sec-title">推薦聯結路線與同道弈子</h4>
      ${synRoutesHtml}
    </div>`;
}

export function renderUnitDetailPanel() {
  const u = state.maps.unitById.get(state.unitEncy.selectedId);
  const html = renderUnitDetailHtml(u);
  const desktopBody = document.getElementById("unitDetailBody");
  const desktopMeta = document.getElementById("unitDetailMeta");
  if (desktopBody) desktopBody.innerHTML = html;
  if (desktopMeta) desktopMeta.textContent = u ? `${u.name} · ${u.cost}費` : "點擊左側弈子查看";
  if (state.mobileSheet.open && state.mobileSheet.kind === "unit") {
    const mBody = document.getElementById("mobileDetailBody");
    const mTitle = document.getElementById("mobileDetailTitle");
    if (mBody) mBody.innerHTML = html;
    if (mTitle) mTitle.textContent = u ? `${u.name}（${u.cost}費 ${roleShort(u.quality)}）` : "弈子詳情";
  }
}

// === Tab 1B: Items Encyclopedia & Craft Tree ===
export function itemMatchesStatFilter(it, filterKey) {
  if (!filterKey) return true;
  const stats = Object.assign({}, it.base_stats || {}, it.extra_stats || {}, (it.conditional_bonus && it.conditional_bonus.stats) || {});
  const desc = String(it.passive_desc || "");
  switch (filterKey) {
    case "atk": return (stats.atk || 0) > 0 || (stats.atk_pct || 0) > 0 || (stats.dmg_amp || 0) > 0 || /攻擊|傷害加成/.test(desc);
    case "aspd": return (stats.aspd_pct || 0) > 0 || /攻速|攻擊速度/.test(desc);
    case "crit": return (stats.crit_rate || 0) > 0 || (stats.crit_dmg || 0) > 0 || /會心/.test(desc);
    case "hp": return (stats.hp || 0) > 0 || (stats.hp_pct || 0) > 0 || /護盾|氣血/.test(desc);
    case "def": return (stats.def || 0) > 0 || (stats.damage_reduction || 0) > 0 || /防禦|減傷|降低/.test(desc);
    case "mana": return (stats.mana || 0) > 0 || (stats.mana_on_hit || 0) > 0 || (stats.max_mana || 0) < 0 || /俠氣|技能/.test(desc);
    case "lifesteal": return (stats.lifesteal || 0) > 0 || /吸取|吸血|減療|回復/.test(desc);
    case "exclusive": return !!(it.conditional_bonus && it.conditional_bonus.trigger);
    default: return true;
  }
}

export function renderItemsTab() {
  const catWrap = document.getElementById("itemCatTabs");
  const catCounts = new Map();
  for (const it of state.items) catCounts.set(it.category, (catCounts.get(it.category) || 0) + 1);
  if (catWrap) {
    const catVals = [""].concat(ITEM_CATEGORIES);
    catWrap.innerHTML = '<span class="chip-label">分類</span>' + catVals.map(c => {
      const cnt = c ? (catCounts.get(c) || 0) : state.items.length;
      const active = state.itemEncy.category === c ? "active" : "";
      return `<button class="comp-cat-btn ${active}" data-item-cat="${escapeHtml(c)}" type="button">${escapeHtml(c || "全部")} <span class="num" style="opacity:0.8;">(${cnt})</span></button>`;
    }).join("");
  }

  const statWrap = document.getElementById("itemStatChips");
  if (statWrap) {
    statWrap.innerHTML = '<span class="chip-label">屬性篩選</span>' + ITEM_STAT_FILTERS.map(f => {
      const active = state.itemEncy.statFilter === f.key ? "active" : "";
      return `<button class="filter-chip ${active}" data-item-stat="${escapeHtml(f.key)}" type="button">${escapeHtml(f.label)}</button>`;
    }).join("");
  }

  const q = normalizeSearch(state.itemEncy.search.trim());
  const filteredItems = state.items.filter(it => {
    if (state.itemEncy.category && it.category !== state.itemEncy.category) return false;
    if (!itemMatchesStatFilter(it, state.itemEncy.statFilter)) return false;
    if (q) {
      const statTexts = collectItemStatEntries(it).map(([k, v]) => formatStatEntry(k, v).text);
      const cond = it.conditional_bonus || {};
      const hay = normalizeSearch([
        it.name, it.category, it.passive_name || "", it.passive_desc || "",
        cond.trigger || "", ...statTexts
      ].join(" "));
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const metaEl = document.getElementById("itemsGridMeta");
  if (metaEl) metaEl.textContent = `${filteredItems.length} / ${state.items.length}`;

  const itemsGrid = document.getElementById("itemsMainGrid");
  if (itemsGrid) {
    if (filteredItems.length === 0) {
      itemsGrid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">沒有符合篩選條件的裝備</div>';
    } else {
      itemsGrid.innerHTML = filteredItems.map(it => {
        const isSelected = state.itemEncy.selectedId === it.item_id;
        const statEntries = collectItemStatEntries(it).slice(0, 3);
        const hasExcl = it.conditional_bonus && it.conditional_bonus.trigger;
        return `
          <div class="entity-card cat-${escapeHtml(it.category)} ${isSelected ? "selected" : ""}" data-select-item="${escapeHtml(it.item_id)}" title="${escapeHtml(buildItemHoverTitle(it))}">
            <div class="mob-card-inner" style="display:flex;align-items:center;gap:10px;">
              ${renderItemIcon(it, "md")}
              <div style="min-width:0;flex:1;width:100%;">
                <div class="card-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(it.name)}</div>
                <div style="margin-top:3px;" class="mob-hide"><span class="cat-badge ${escapeHtml(it.category)}">${escapeHtml(it.category)}</span></div>
              </div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:4px;" class="mob-hide">
              ${statEntries.map(([k, v]) => {
                const f = formatStatEntry(k, v);
                return `<span class="stat-pill ${f.negative ? "neg" : ""}">${escapeHtml(f.text)}</span>`;
              }).join("")}
            </div>
            ${hasExcl ? `<div class="mob-hide"><span class="exclusive-tag">★ ${escapeHtml(it.conditional_bonus.trigger)}</span></div>` : ""}
            ${it.passive_desc ? `<div class="muted-note mob-hide" style="font-size:11.5px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(it.passive_desc)}</div>` : ""}
          </div>`;
      }).join("");
    }
  }

  renderItemDetailPanel();
}

export function renderItemDetailHtml(it) {
  if (!it) return '<div class="empty-state">請選擇裝備</div>';
  const statEntries = collectItemStatEntries(it);
  const cond = it.conditional_bonus || {};
  const condStats = Object.entries(cond.stats || {});

  const ingredients = (it.recipe || []).map(ref => state.maps.itemById.get(ref) || state.maps.itemByName.get(ref) || { name: ref, item_id: null });
  const explicitBuildsInto = state.maps.buildsInto.get(it.item_id) || [];

  let craftTreeHtml = "";
  if (ingredients.length > 0 || explicitBuildsInto.length > 0) {
    craftTreeHtml = `
      ${ingredients.length ? `
        <div style="margin-bottom:8px;">
          <div class="muted-note" style="margin-bottom:5px;">合成公式（點擊材料跳轉）：</div>
          <div class="recipe-formula-row">
            ${ingredients.map((ing, idx) => `
              ${idx > 0 ? '<span class="recipe-op">+</span>' : ""}
              <div class="recipe-node" ${ing.item_id ? `data-jump-item="${escapeHtml(ing.item_id)}"` : ""}>
                ${renderItemIcon(ing, "xs")}
                <span>${escapeHtml(ing.name)}</span>
              </div>
            `).join("")}
            <span class="recipe-op">=</span>
            <div class="recipe-node" style="border-color:var(--gold);cursor:default;">
              ${renderItemIcon(it, "xs")}
              <span style="color:var(--gold-bright);font-weight:700;">${escapeHtml(it.name)}</span>
            </div>
          </div>
        </div>` : ""}
      ${explicitBuildsInto.length ? `
        <div>
          <div class="muted-note" style="margin-bottom:5px;">可合成為以下成品裝備：</div>
          <div class="craft-branch-list">
            ${explicitBuildsInto.map(res => `
              <div class="craft-branch-node" data-jump-item="${escapeHtml(res.item_id)}">
                ${renderItemIcon(res, "xs")}
                <span style="font-size:12px;font-weight:600;">${escapeHtml(res.name)}</span>
              </div>`).join("")}
          </div>
        </div>` : ""}`;
  } else if (it.category === "初品裝備") {
    const familyCompleted = state.items.filter(x =>
      x.category === "成品裝備" && getItemCraftComponents(x).components.some(c => c.item_id === it.item_id)
    );
    craftTreeHtml = familyCompleted.length ? `
      <div class="craft-tree-box">
        <div class="muted-note">同系進階路線（${escapeHtml(it.name)} → 4 種成品神裝，點擊查看）：</div>
        <div class="craft-branch-list">
          ${familyCompleted.map(res => {
            const topStat = collectItemStatEntries(res).slice(0, 1).map(([k, v]) => formatStatEntry(k, v).text).join("");
            return `
              <div class="craft-branch-node" data-jump-item="${escapeHtml(res.item_id)}" title="${escapeHtml(buildItemHoverTitle(res))}">
                ${renderItemIcon(res, "xs")}
                <div style="min-width:0;">
                  <div style="font-size:12px;font-weight:700;color:var(--text-main);">${escapeHtml(res.name)}</div>
                  ${topStat ? `<div class="muted-note" style="font-size:10px;">${escapeHtml(topStat)}</div>` : ""}
                </div>
              </div>`;
          }).join("")}
        </div>
      </div>` : '<div class="muted-note">暫無對應進階裝備。</div>';
  } else if (it.category === "成品裝備") {
    const craft = getItemCraftComponents(it);
    const baseComp = craft.components[0];
    const siblings = baseComp
      ? state.items.filter(x => x.category === "成品裝備" && x.item_id !== it.item_id && getItemCraftComponents(x).components.some(c => c.item_id === baseComp.item_id))
      : [];
    craftTreeHtml = baseComp ? `
      <div class="craft-tree-box">
        <div class="muted-note">所需初品胚子 → 成品路線：</div>
        <div class="recipe-formula-row">
          <div class="recipe-node" data-jump-item="${escapeHtml(baseComp.item_id)}">
            ${renderItemIcon(baseComp, "xs")}
            <span>${escapeHtml(baseComp.name)}（初品）</span>
          </div>
          <span class="recipe-op">→</span>
          <div class="recipe-node" style="border-color:var(--gold);cursor:default;">
            ${renderItemIcon(it, "xs")}
            <span style="color:var(--gold-bright);font-weight:700;">${escapeHtml(it.name)}</span>
          </div>
        </div>
        ${siblings.length ? `
          <div class="muted-note" style="font-size:11px;">同初品其他進階分支：</div>
          <div class="craft-branch-list">
            ${siblings.map(sib => `
              <div class="craft-branch-node" data-jump-item="${escapeHtml(sib.item_id)}">
                ${renderItemIcon(sib, "xs")}
                <span style="font-size:11.5px;font-weight:600;">${escapeHtml(sib.name)}</span>
              </div>`).join("")}
          </div>` : ""}
      </div>` : '<div class="muted-note">未歸屬初品胚子系列。</div>';
  } else if (it.category === "轉職代面") {
    craftTreeHtml = `<div class="muted-note">${it.grant_synergy
      ? `「轉職代面」特殊道具：穿戴後可將【${escapeHtml(it.grant_synergy)}】計入全隊聯結人數並獲得對應屬性加成（若弈子原本已擁有該聯結則不重複計算）。`
      : "特殊擴容道具：無法由初品裝備合成，穿戴後可即時提升陣容人口上限。"}</div>`;
  } else {
    craftTreeHtml = '<div class="muted-note">「前塵舊物」為特殊傳承裝備，無法由初品裝備合成（部分可觸發專屬聯結／弈子效果）。</div>';
  }

  const buildHits = [];
  const seenUids = new Set();
  for (const u of state.units) {
    const bm = getUnitBuildMatchLevel(it, u);
    if (bm.level === 2) {
      seenUids.add(u.unit_id);
      buildHits.push({ unit: u, exclusive: !!(cond.trigger && doesTriggerMatchUnit(cond.trigger, u)), buildName: bm.buildName, score: 2000 + scoreItemForUnit(it, u).score });
    }
  }
  const affUnits = getRecommendedUnitsForItem(it)
    .filter(x => !seenUids.has(x.unit.unit_id))
    .map(x => ({ ...x, buildName: "" }));
  const bestUnits = buildHits.sort((a, b) => b.score - a.score).concat(affUnits).slice(0, 8);

  return `
    <div class="inspector-section">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;">
        ${renderItemIcon(it, "lg")}
        <div style="min-width:0;flex:1;">
          <h3 style="margin:0;font-family:var(--font-serif);font-size:19px;color:var(--gold-bright);">${escapeHtml(it.name)}</h3>
          <div style="margin-top:5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="cat-badge ${escapeHtml(it.category)}">${escapeHtml(it.category)}</span>
            <span class="muted-note num">${escapeHtml(it.item_id)}</span>
          </div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">
        ${statEntries.map(([k, v]) => {
          const f = formatStatEntry(k, v);
          return `<span class="stat-pill ${f.negative ? "neg" : ""}">${escapeHtml(f.text)}</span>`;
        }).join("") || '<span class="muted-note">無基礎屬性加成</span>'}
      </div>
    </div>

    ${(it.passive_desc || it.passive_name) ? `
    <div class="inspector-section">
      <h4 class="inspector-sec-title">${escapeHtml(it.passive_name || "被動與特效")}</h4>
      <div style="font-size:12.5px;color:var(--text-sub);white-space:pre-line;">${escapeHtml(it.passive_desc || "")}</div>
    </div>` : ""}

    ${cond.trigger ? `
    <div class="inspector-section" style="border-color:rgba(214,178,94,0.45);background:rgba(214,178,94,0.06);">
      <h4 class="inspector-sec-title"><span>★ 專屬觸發條件</span><span class="exclusive-tag">${escapeHtml(cond.trigger)}</span></h4>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">
        ${condStats.map(([k, v]) => {
          const f = formatStatEntry(k, v);
          return `<span class="stat-pill gold">${escapeHtml(f.text)}</span>`;
        }).join("")}
      </div>
    </div>` : ""}

    <div class="inspector-section">
      <h4 class="inspector-sec-title">初品 ↔ 成品 雙向合成樹狀公式</h4>
      ${craftTreeHtml}
    </div>

    <div class="inspector-section">
      <h4 class="inspector-sec-title"><span>最適配穿戴的弈子（點擊跳轉）</span>${renderSourceBadge(state.recommendations.source_type)}</h4>
      <div style="display:flex;flex-direction:column;gap:5px;">
        ${bestUnits.map(({ unit, exclusive, buildName }) => {
          const dis = getUnitDisambig(unit);
          const r = roleShort(unit.quality);
          return `
            <div class="mini-link-card" data-jump-unit="${escapeHtml(unit.unit_id)}">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                ${renderUnitIcon(unit, "xs")}
                <div style="min-width:0;">
                  <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                    <span style="font-weight:600;">${escapeHtml(unit.name)}</span>
                    ${dis ? `<span class="disambig-badge">${escapeHtml(dis)}</span>` : ""}
                    ${exclusive ? '<span class="exclusive-tag">★ 專屬</span>' : ""}
                  </div>
                  ${buildName ? `<div class="muted-note" style="font-size:10.5px;">流派核心：${escapeHtml(buildName)}</div>` : ""}
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                <span class="role-badge role-${escapeHtml(r)}">${escapeHtml(r)}</span>
                <span class="cost-badge cost-${Number(unit.cost) || 1} num">${Number(unit.cost) || 1}費</span>
              </div>
            </div>`;
        }).join("")}
      </div>
    </div>`;
}

export function renderItemDetailPanel() {
  const it = state.maps.itemById.get(state.itemEncy.selectedId);
  const html = renderItemDetailHtml(it);
  const desktopBody = document.getElementById("itemDetailBody");
  const desktopMeta = document.getElementById("itemDetailMeta");
  if (desktopBody) desktopBody.innerHTML = html;
  if (desktopMeta) desktopMeta.textContent = it ? `${it.name} · ${it.category}` : "點擊左側裝備查看";
  if (state.mobileSheet.open && state.mobileSheet.kind === "item") {
    const mBody = document.getElementById("mobileDetailBody");
    const mTitle = document.getElementById("mobileDetailTitle");
    if (mBody) mBody.innerHTML = html;
    if (mTitle) mTitle.textContent = it ? `${it.name}（${it.category}）` : "裝備詳情";
  }
}

// === Tab 1C: Variables / Augments Encyclopedia ===
export function renderVariablesTab() {
  const tierCounts = new Map();
  const catCounts = new Map();
  for (const v of state.variables) {
    const r = v.rarity || v.tier || "";
    if (r) tierCounts.set(r, (tierCounts.get(r) || 0) + 1);
    if (v.category) catCounts.set(v.category, (catCounts.get(v.category) || 0) + 1);
  }

  const tierWrap = document.getElementById("varTierChips");
  if (tierWrap) {
    tierWrap.innerHTML = '<span class="chip-label">稀有度</span>' + VAR_TIERS.map(t => {
      const active = state.varEncy.tier === t ? "active" : "";
      const cnt = t ? (tierCounts.get(t) || 0) : state.variables.length;
      const clsExtra = t ? ` var-chip-${escapeHtml(t)}` : "";
      return `<button class="filter-chip${clsExtra} ${active}" data-var-tier="${escapeHtml(t)}" type="button">${escapeHtml(t ? t + "階" : "全部")} <span class="num" style="opacity:0.75;">(${cnt})</span></button>`;
    }).join("");
  }
  const catWrap = document.getElementById("varCatChips");
  if (catWrap) {
    catWrap.innerHTML = '<span class="chip-label">類型</span>' + VAR_CATEGORIES.map(c => {
      const active = state.varEncy.category === c ? "active" : "";
      const cnt = c ? (catCounts.get(c) || 0) : state.variables.length;
      return `<button class="filter-chip ${active}" data-var-cat="${escapeHtml(c)}" type="button">${escapeHtml(c || "全部")} <span class="num" style="opacity:0.75;">(${cnt})</span></button>`;
    }).join("");
  }

  const bodyEl = document.getElementById("variablesBody");
  const metaEl = document.getElementById("varsMeta");
  if (!bodyEl) return;

  if (state.variables.length === 0) {
    if (metaEl) metaEl.textContent = "0 筆變數";
    bodyEl.innerHTML = '<div class="panel empty-state">尚未載入局內變數資料，請確認 data/variables.json 連線狀態。</div>';
    return;
  }

  const q = normalizeSearch(state.varEncy.search.trim());
  const filtered = state.variables.filter(v => {
    const rarity = v.rarity || v.tier || "";
    if (state.varEncy.tier && rarity !== state.varEncy.tier) return false;
    if (state.varEncy.category && v.category !== state.varEncy.category) return false;
    if (state.varEncy.synergy && !(v.best_for_synergies || []).includes(state.varEncy.synergy)) return false;
    if (q) {
      const hay = normalizeSearch([
        v.name,
        rarity,
        v.category,
        v.desc,
        v.trigger_timing || "",
        ...(v.sub_tags || []),
        ...(v.best_for_synergies || [])
      ].join(" "));
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (metaEl) metaEl.textContent = `${filtered.length} / ${state.variables.length} 筆變數`;
  if (filtered.length === 0) {
    bodyEl.innerHTML = '<div class="panel empty-state">沒有符合篩選條件的變數或強化符文，可點「清除篩選」重設。</div>';
    return;
  }

  bodyEl.innerHTML = `
    <div class="var-grid">
      ${filtered.map(v => {
        const rarity = v.rarity || v.tier || "";
        const tierCls = rarity ? `var-tier-${escapeHtml(rarity)}` : "";
        const catCls = v.category === "戰力"
          ? "crimson"
          : (v.category === "經驗" ? "jade" : (v.category === "經濟" ? "gold" : "muted"));
        const subTagsHtml = (v.sub_tags || []).slice(0, 3).map(tg =>
          `<span class="var-subtag">${escapeHtml(tg)}</span>`
        ).join("");
        const synsHtml = (v.best_for_synergies || []).map(sn => {
          if (sn === "通用") {
            return `<span class="syn-chip muted-syn">通用陣容</span>`;
          }
          return `<span class="syn-chip lit clickable" data-jump-syn="${escapeHtml(sn)}">${renderSynIcon(sn, "xs")}${escapeHtml(sn)}</span>`;
        }).join("");
        return `
          <article class="var-card ${tierCls}" data-var-card="${escapeHtml(v.var_id)}">
            <div class="var-card-head">
              <div style="display:flex;align-items:center;gap:9px;min-width:0;">
                ${renderVarIcon(v, "sm")}
                <div style="min-width:0;">
                  <h3 class="var-card-title">${escapeHtml(v.name || "")}</h3>
                  ${v.trigger_timing ? `<div class="var-card-meta-row"><span class="var-timing-pill">${escapeHtml(v.trigger_timing)}</span></div>` : ""}
                </div>
              </div>
              <div class="var-card-badges">
                ${rarity ? `<span class="var-tier-pill ${escapeHtml(rarity)}">${escapeHtml(rarity)}階</span>` : ""}
                ${v.category ? `<span class="stat-pill ${catCls}">${escapeHtml(v.category)}</span>` : ""}
              </div>
            </div>
            <div class="var-card-desc">${escapeHtml(v.desc || "")}</div>
            ${subTagsHtml ? `<div class="var-subtags">${subTagsHtml}</div>` : ""}
            ${synsHtml ? `<div class="syn-chips var-card-syns">${synsHtml}</div>` : ""}
          </article>`;
      }).join("")}
    </div>`;
}

export function renderVariableDetailHtml(v, tierSpec) {
  if (!v) return '<div class="empty-state">找不到該變數資料</div>';
  const rarity = v.rarity || v.tier || "";
  let tierEntry = null;
  let tierKey = "";
  if (tierSpec) {
    const [perspId, tk, entId] = tierSpec.split("|");
    const persp = state.maps.tierPerspById.get(perspId);
    if (persp && persp.tiers && Array.isArray(persp.tiers[tk])) {
      tierEntry = persp.tiers[tk].find(e => e.id === entId) || null;
      tierKey = tk;
    }
  }
  const synsHtml = (v.best_for_synergies || []).map(sn => {
    if (sn === "通用") return `<span class="syn-chip">通用陣容</span>`;
    return `<span class="syn-chip lit clickable" data-jump-syn="${escapeHtml(sn)}">${renderSynIcon(sn, "xs")}${escapeHtml(sn)}</span>`;
  }).join("");

  return `
    <div class="inspector-section">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;">
        ${renderVarIcon(v, "lg")}
        <div style="min-width:0;flex:1;">
          <h3 style="margin:0;font-family:var(--font-serif);font-size:19px;color:var(--gold-bright);">${escapeHtml(v.name)}</h3>
          <div style="margin-top:5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            ${rarity ? `<span class="var-tier-pill ${escapeHtml(rarity)}">${escapeHtml(rarity)}階</span>` : ""}
            ${v.category ? `<span class="stat-pill gold">${escapeHtml(v.category)}</span>` : ""}
            ${v.trigger_timing ? `<span class="var-timing-pill">${escapeHtml(v.trigger_timing)}</span>` : ""}
          </div>
        </div>
      </div>
    </div>
    <div class="inspector-section">
      <h4 class="inspector-sec-title">完整效果原文</h4>
      <div style="font-size:13.5px;color:var(--text-main);line-height:1.65;white-space:pre-line;">${escapeHtml(v.desc || "")}</div>
      ${(v.sub_tags && v.sub_tags.length) ? `
        <div class="var-subtags" style="margin-top:10px;">
          ${v.sub_tags.map(tg => `<span class="var-subtag">${escapeHtml(tg)}</span>`).join("")}
        </div>` : ""}
    </div>
    ${tierEntry ? `
    <div class="inspector-section" style="border-color:rgba(214,178,94,0.45);background:rgba(214,178,94,0.06);">
      <h4 class="inspector-sec-title"><span>實戰強度榜點評</span><span class="stat-pill gold">${escapeHtml(tierKey)}</span></h4>
      <div style="font-size:13px;color:var(--text-main);line-height:1.6;margin-bottom:6px;">${escapeHtml(tierEntry.reason || "")}</div>
      ${tierEntry.scenario ? `<div style="font-size:12px;color:var(--jade-text);margin-bottom:4px;"><strong>選取時機：</strong>${escapeHtml(tierEntry.scenario)}</div>` : ""}
      ${(tierEntry.best_with && tierEntry.best_with.length) ? `<div style="font-size:12px;color:var(--text-sub);"><strong>適配場景：</strong>${tierEntry.best_with.map(x => escapeHtml(x)).join("、")}</div>` : ""}
    </div>` : ""}
    <div class="inspector-section">
      <h4 class="inspector-sec-title">適配聯結</h4>
      <div class="syn-chips">${synsHtml}</div>
    </div>
    <div style="display:flex;justify-content:flex-end;padding-top:4px;">
      <button class="btn btn-gold" data-jump-var="${escapeHtml(v.var_id)}" type="button">前往變數圖鑑查看 ↗</button>
    </div>`;
}

// === Mobile Detail Bottom Sheet ===
export function openMobileDetailSheet(kind, id, extraSpec) {
  state.mobileSheet = { open: true, kind, id };
  const backdrop = document.getElementById("mobileDetailSheet");
  if (backdrop) backdrop.classList.add("open");
  if (kind === "unit") renderUnitDetailPanel();
  else if (kind === "item") renderItemDetailPanel();
  else if (kind === "variable") {
    const v = state.maps.varById.get(id);
    const mBody = document.getElementById("mobileDetailBody");
    const mTitle = document.getElementById("mobileDetailTitle");
    if (mBody) mBody.innerHTML = renderVariableDetailHtml(v, extraSpec);
    if (mTitle) mTitle.textContent = v ? `${v.name}（${v.rarity || ""}階・${v.category || ""}）` : "變數詳情";
  }
}

export function closeMobileDetailSheet() {
  state.mobileSheet.open = false;
  const backdrop = document.getElementById("mobileDetailSheet");
  if (backdrop) backdrop.classList.remove("open");
}
