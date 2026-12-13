import {
  state,
  buildGroupedSynSelectOptions,
  compareSynergiesCanonical,
  deepClone,
  escapeHtml,
  inferSynergyType,
  roleShort,
  showToast
} from "./state.js";
import { buildCompMeta, getItemGrantedSynergy, getItemPopBonus } from "./calc.js";

const DATA_URLS = {
  items: "./data/items.json",
  units: "./data/units.json",
  synergies: "./data/synergies.json",
  tierLists: "./data/tier_lists.json",
  variables: "./data/variables.json",
  combos: "./data/combos.json",
  recommendations: "./data/recommendations.json"
};

let recsFetchPromise = null;

let hooks = {
  renderAll: () => {},
  onRecommendationsReady: () => {},
  switchTab: () => {}
};

export function registerDataHooks(nextHooks) {
  hooks = { ...hooks, ...nextHooks };
}

// === Loading Indicator UI ===
export function showLoadingBanner(message) {
  let el = document.getElementById("appLoadingOverlay");
  if (!el) {
    el = document.createElement("div");
    el.id = "appLoadingOverlay";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.style.cssText = [
      "position:fixed",
      "inset:0",
      "z-index:9999",
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "background:rgba(7,9,13,0.72)",
      "backdrop-filter:blur(4px)",
      "color:var(--gold-bright, #e8c97a)",
      "font-size:15px",
      "font-weight:700",
      "letter-spacing:0.04em"
    ].join(";");
    el.innerHTML = `<div style="padding:18px 28px;border-radius:12px;background:var(--bg-ink-1, #121722);border:1px solid var(--border-gold, rgba(214,178,94,0.45));box-shadow:0 12px 36px rgba(0,0,0,0.45);display:flex;align-items:center;gap:12px;">
      <span style="display:inline-block;width:16px;height:16px;border:2px solid rgba(214,178,94,0.3);border-top-color:var(--gold-bright, #e8c97a);border-radius:50%;animation:spin 0.8s linear infinite;"></span>
      <span id="appLoadingText">${escapeHtml(message || "正在載入江湖弈資料庫...")}</span>
    </div>`;
    if (!document.getElementById("appLoadingKeyframes")) {
      const st = document.createElement("style");
      st.id = "appLoadingKeyframes";
      st.textContent = "@keyframes spin{to{transform:rotate(360deg);}}";
      document.head.appendChild(st);
    }
    document.body.appendChild(el);
  } else {
    const txt = document.getElementById("appLoadingText");
    if (txt && message) txt.textContent = message;
    el.style.display = "flex";
  }
}

export function hideLoadingBanner() {
  const el = document.getElementById("appLoadingOverlay");
  if (el) el.remove();
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) {
    throw new Error(`無法載入 ${url} (HTTP ${res.status})`);
  }
  return res.json();
}

// === Core Initial Fetch (excludes heavy 656KB recommendations.json for fast first paint) ===
export async function initCoreData() {
  showLoadingBanner("正在載入弈子、裝備、聯結與強度榜資料...");
  try {
    const [items, units, synergies, tierLists, variables, combos] = await Promise.all([
      fetchJson(DATA_URLS.items),
      fetchJson(DATA_URLS.units),
      fetchJson(DATA_URLS.synergies),
      fetchJson(DATA_URLS.tierLists),
      fetchJson(DATA_URLS.variables).catch(() => []),
      fetchJson(DATA_URLS.combos).catch(() => [])
    ]);

    state.loading.coreReady = true;
    loadData(items, units, synergies, null, tierLists, true, variables, combos);
    hideLoadingBanner();
    return true;
  } catch (err) {
    hideLoadingBanner();
    console.error("[data.js] Core fetch failed:", err);
    const pill = document.getElementById("headerCountPill");
    if (pill) pill.textContent = "資料載入失敗（請透過本機 HTTP 伺服器或 GitHub Pages 開啟）";
    showToast(`資料載入失敗：${err.message}（請執行 serve.ps1 開啟 http://localhost:8080/）`, "error");
    return false;
  }
}

// === Lazy Load & Cache for recommendations.json (656 KB) ===
export function applyRecommendationsData(recommendations) {
  const recSrc = recommendations || { source_type: "algorithmic_simulation", unit_builds: [], team_comps: [] };
  state.recommendations = {
    source_type: recSrc.source_type || "algorithmic_simulation",
    unit_builds: deepClone(recSrc.unit_builds || []),
    team_comps: deepClone(recSrc.team_comps || [])
  };

  const m = state.maps;
  m.buildsByUnitId.clear();
  m.compById.clear();
  m.compMeta.clear();

  for (const ub of state.recommendations.unit_builds) {
    if (ub && ub.unit_id) m.buildsByUnitId.set(ub.unit_id, ub.builds || []);
  }
  for (const cp of state.recommendations.team_comps) {
    if (!cp || !cp.comp_id) continue;
    m.compById.set(cp.comp_id, cp);
    m.compMeta.set(cp.comp_id, buildCompMeta(cp));
  }

  state.loading.recsLoaded = true;
  state.loading.recsLoading = false;
  state.loading.recsError = null;
}

export async function ensureRecommendationsLoaded() {
  if (state.loading.recsLoaded) return state.recommendations;
  if (recsFetchPromise) return recsFetchPromise;

  state.loading.recsLoading = true;
  state.loading.recsError = null;
  populateSelectOptions();

  recsFetchPromise = fetchJson(DATA_URLS.recommendations)
    .then(recs => {
      applyRecommendationsData(recs);
      populateSelectOptions();
      hooks.onRecommendationsReady();
      return state.recommendations;
    })
    .catch(err => {
      console.error("[data.js] Failed to lazy-load recommendations.json:", err);
      state.loading.recsLoading = false;
      state.loading.recsError = err.message;
      recsFetchPromise = null;
      populateSelectOptions();
      showToast(`推薦陣容資料載入失敗：${err.message}`, "error");
      return state.recommendations;
    });

  return recsFetchPromise;
}

export function scheduleRecommendationsPrefetch() {
  const run = () => {
    if (!state.loading.recsLoaded && !state.loading.recsLoading) {
      ensureRecommendationsLoaded();
    }
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 1200 });
  } else {
    setTimeout(run, 300);
  }
}

// === Index / Lookup Rebuilding ===
export function loadData(items, units, synergies, recommendations, tierLists, isInitial, variables, combos) {
  state.items = deepClone(items || []);
  state.units = deepClone(units || []);
  state.synergies = deepClone(synergies || []).map(s => ({ ...s, type: inferSynergyType(s) }));
  state.synergies.sort(compareSynergiesCanonical);

  const varSrc = variables !== undefined ? variables : (isInitial ? [] : state.variables);
  state.variables = deepClone(Array.isArray(varSrc) ? varSrc : []);
  const comboSrc = combos !== undefined ? combos : (isInitial ? [] : state.combos);
  state.combos = deepClone(Array.isArray(comboSrc) ? comboSrc : []);

  if (recommendations) {
    state.recommendations = {
      source_type: recommendations.source_type || "algorithmic_simulation",
      unit_builds: deepClone(recommendations.unit_builds || []),
      team_comps: deepClone(recommendations.team_comps || [])
    };
    state.loading.recsLoaded = true;
    state.loading.recsLoading = false;
  } else if (!isInitial && state.recommendations) {
    // Keep existing recommendations on partial update
  } else {
    state.recommendations = { source_type: "algorithmic_simulation", unit_builds: [], team_comps: [] };
  }

  const tierSrc = tierLists || state.tierLists || { meta: {}, groups: [], perspectives: [] };
  state.tierLists = {
    meta: deepClone(tierSrc.meta || { source_type: "algorithmic_simulation" }),
    groups: deepClone(tierSrc.groups || []),
    perspectives: deepClone(tierSrc.perspectives || [])
  };
  if (!state.tierLists.meta.source_type) state.tierLists.meta.source_type = "algorithmic_simulation";

  const m = state.maps;
  m.unitById.clear();
  m.itemById.clear();
  m.itemByName.clear();
  m.synByName.clear();
  m.synById.clear();
  m.varById.clear();
  m.comboById.clear();
  m.nameCounts.clear();
  m.buildsInto.clear();
  m.buildsByUnitId.clear();
  m.compById.clear();
  m.compMeta.clear();
  m.tierPerspById.clear();

  for (const u of state.units) {
    m.unitById.set(u.unit_id, u);
    m.nameCounts.set(u.name, (m.nameCounts.get(u.name) || 0) + 1);
  }
  for (const it of state.items) {
    m.itemById.set(it.item_id, it);
    m.itemByName.set(it.name, it);
    m.buildsInto.set(it.item_id, []);
  }
  for (const it of state.items) {
    if (Array.isArray(it.recipe)) {
      for (const ref of it.recipe) {
        const ing = m.itemById.get(ref) || m.itemByName.get(ref);
        if (ing && m.buildsInto.has(ing.item_id)) {
          m.buildsInto.get(ing.item_id).push(it);
        }
      }
    }
  }
  for (const s of state.synergies) {
    m.synByName.set(s.name, s);
    m.synById.set(s.synergy_id, s);
  }

  // Synthesize runtime 代面 (Emblem) & +1 人口 items if not explicitly present in items.json
  const existingEmblemSyns = new Set();
  let hasPopBonusItem = false;
  for (const it of state.items) {
    const gSyn = getItemGrantedSynergy(it);
    if (gSyn) existingEmblemSyns.add(gSyn);
    if (getItemPopBonus(it) > 0) hasPopBonusItem = true;
  }

  for (const s of state.synergies) {
    if (inferSynergyType(s) === "專屬") continue;
    if (existingEmblemSyns.has(s.name)) continue;
    const emblemItem = {
      item_id: `emblem_${s.synergy_id}`,
      icon: s.icon || `assets/synergies/${s.synergy_id}.webp`,
      name: `${s.name}代面`,
      category: "轉職代面",
      recipe: [],
      base_stats: {},
      extra_stats: {},
      grant_synergy: s.name,
      is_virtual: true,
      passive_name: "轉職代面",
      passive_desc: `攜帶者額外獲得【${s.name}】聯結身份並計入全隊聯結人數與對應加成（若弈子原本已擁有【${s.name}】則不重複計算）。`,
      conditional_bonus: { trigger: null, stats: {} }
    };
    state.items.push(emblemItem);
    m.itemById.set(emblemItem.item_id, emblemItem);
    m.itemByName.set(emblemItem.name, emblemItem);
    m.buildsInto.set(emblemItem.item_id, []);
  }

  if (!hasPopBonusItem) {
    const popItem = {
      item_id: "special_pop_cap_1",
      icon: "",
      name: "行軍令・擴編（+1 人口）",
      category: "轉職代面",
      recipe: [],
      base_stats: {},
      extra_stats: { pop_cap: 1 },
      pop_bonus: 1,
      is_virtual: true,
      passive_name: "陣容擴容",
      passive_desc: "特殊道具：場上弈子攜帶時，陣容人口上限即時 +1（可多件疊加，允許額外擺放對應數量的弈子上場）。",
      conditional_bonus: { trigger: null, stats: {} }
    };
    state.items.push(popItem);
    m.itemById.set(popItem.item_id, popItem);
    m.itemByName.set(popItem.name, popItem);
    m.buildsInto.set(popItem.item_id, []);
  }
  for (const v of state.variables) {
    if (v && (v.var_id || v.name)) m.varById.set(v.var_id || v.name, v);
  }
  for (const cb of state.combos) {
    if (cb && cb.combo_id) m.comboById.set(cb.combo_id, cb);
  }
  for (const ub of state.recommendations.unit_builds) {
    if (ub && ub.unit_id) m.buildsByUnitId.set(ub.unit_id, ub.builds || []);
  }
  for (const cp of state.recommendations.team_comps) {
    if (!cp || !cp.comp_id) continue;
    m.compById.set(cp.comp_id, cp);
    m.compMeta.set(cp.comp_id, buildCompMeta(cp));
  }
  for (const tp of state.tierLists.perspectives) {
    if (tp && tp.perspective_id) m.tierPerspById.set(tp.perspective_id, tp);
  }
  if (!m.tierPerspById.has(state.tier.activePerspectiveId)) {
    const firstTp = state.tierLists.perspectives[0];
    state.tier.activePerspectiveId = firstTp ? firstTp.perspective_id : "";
  }

  // Reconcile team slots if hot-reloaded
  if (!isInitial) {
    let droppedUnits = 0;
    let droppedItems = 0;
    state.sim.team = state.sim.team.filter(slot => {
      if (!m.unitById.has(slot.unit_id)) {
        droppedUnits++;
        return false;
      }
      slot.items = slot.items.map(itemId => {
        if (!itemId) return null;
        if (!m.itemById.has(itemId)) {
          droppedItems++;
          return null;
        }
        return itemId;
      });
      return true;
    });
    state.sim.benchItems = (state.sim.benchItems || []).filter(itemId => m.itemById.has(itemId));
    state.sim.variables = (state.sim.variables || []).filter(vid => m.varById.has(vid)).slice(0, 3);
    if (droppedUnits || droppedItems) {
      showToast(`資料更新後已自動移除不存在的項目（${droppedUnits} 弈子、${droppedItems} 裝備）`);
    }
  }

  // Ensure valid selections in focused encyclopedias
  if (!m.unitById.has(state.unitEncy.selectedId)) {
    state.unitEncy.selectedId = state.units.length > 0 ? state.units[0].unit_id : "";
    state.unitEncy.selectedBuildIdx = 0;
  }
  if (!m.itemById.has(state.itemEncy.selectedId)) {
    state.itemEncy.selectedId = state.items.length > 0 ? state.items[0].item_id : "";
  }

  populateSelectOptions();
  hooks.renderAll();
}

export function populateSelectOptions() {
  const compCnt = state.recommendations.team_comps.length;
  const perspCnt = state.tierLists.perspectives.length;
  const varCnt = state.variables.length;
  const comboCnt = state.combos.length;
  const recsLabel = (!state.loading.recsLoaded && state.loading.recsLoading) ? "載入中..." : `${compCnt} 陣容`;
  const countText = `${state.units.length} 弈子 · ${state.synergies.length} 聯結 · ${state.items.length} 裝備 · ${varCnt} 變數 · ${comboCnt} 組合 · ${recsLabel}`;

  const pillEl = document.getElementById("headerCountPill");
  if (pillEl) pillEl.textContent = countText;
  const varsLbl = document.getElementById("varsTabLabel");
  if (varsLbl) varsLbl.textContent = varCnt > 0 ? `變數圖鑑 (${varCnt})` : "變數圖鑑";
  const combosLbl = document.getElementById("combosTabLabel");
  if (combosLbl) combosLbl.textContent = comboCnt > 0 ? `特強組合 (${comboCnt})` : "特強組合";
  const compsLbl = document.getElementById("compsTabLabel");
  if (compsLbl) {
    compsLbl.textContent = (!state.loading.recsLoaded && state.loading.recsLoading)
      ? "推薦陣容庫 (載入中...)"
      : `推薦陣容庫 (${compCnt})`;
  }
  const tierLbl = document.getElementById("tierTabLabel");
  if (tierLbl) tierLbl.textContent = `強度榜 (${perspCnt})`;

  const poolSynSel = document.getElementById("poolSynFilter");
  const compsSynSel = document.getElementById("compsSynSelect");
  const varSynSel = document.getElementById("varSynSelect");
  if (poolSynSel) {
    poolSynSel.innerHTML = buildGroupedSynSelectOptions("全部聯結");
    poolSynSel.value = state.sim.poolSyn;
  }
  if (compsSynSel) {
    compsSynSel.innerHTML = buildGroupedSynSelectOptions("包含全部聯結");
    compsSynSel.value = state.comps.synergy;
  }
  if (varSynSel) {
    const baseOpts = buildGroupedSynSelectOptions("全部適配聯結");
    varSynSel.innerHTML = baseOpts.replace(
      '<option value="">全部適配聯結</option>',
      '<option value="">全部適配聯結</option><option value="通用">通用（全陣容適用）</option>'
    );
    varSynSel.value = state.varEncy.synergy;
  }

  const compsUnitSel = document.getElementById("compsUnitSelect");
  if (compsUnitSel) {
    const sortedUnits = [...state.units].sort((a, b) => (a.cost - b.cost) || String(a.unit_id).localeCompare(String(b.unit_id)));
    const unitOpts = ['<option value="">包含全部弈子（查冷門卡配陣）</option>']
      .concat(sortedUnits.map(u => {
        const isDup = (state.maps.nameCounts.get(u.name) || 0) > 1;
        const label = `${u.cost}費 · ${u.name}${isDup ? "（" + roleShort(u.quality) + "）" : ""}`;
        return `<option value="${escapeHtml(u.unit_id)}">${escapeHtml(label)}</option>`;
      }))
      .join("");
    compsUnitSel.innerHTML = unitOpts;
    compsUnitSel.value = state.comps.unitId;
  }
}
