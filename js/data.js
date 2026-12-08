import {
  state,
  importState,
  buildGroupedSynSelectOptions,
  compareSynergiesCanonical,
  deepClone,
  escapeHtml,
  inferSynergyType,
  roleShort,
  showToast
} from "./state.js";
import { buildCompMeta } from "./calc.js";

const DATA_URLS = {
  items: "./data/items.json",
  units: "./data/units.json",
  synergies: "./data/synergies.json",
  tierLists: "./data/tier_lists.json",
  variables: "./data/variables.json",
  recommendations: "./data/recommendations.json"
};

const builtinCache = {
  items: null,
  units: null,
  synergies: null,
  tierLists: null,
  variables: null,
  recommendations: null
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
    const [items, units, synergies, tierLists, variables] = await Promise.all([
      fetchJson(DATA_URLS.items),
      fetchJson(DATA_URLS.units),
      fetchJson(DATA_URLS.synergies),
      fetchJson(DATA_URLS.tierLists),
      fetchJson(DATA_URLS.variables).catch(() => [])
    ]);

    builtinCache.items = deepClone(items);
    builtinCache.units = deepClone(units);
    builtinCache.synergies = deepClone(synergies);
    builtinCache.tierLists = deepClone(tierLists);
    builtinCache.variables = deepClone(Array.isArray(variables) ? variables : []);

    state.loading.coreReady = true;
    loadData(items, units, synergies, null, tierLists, true, variables);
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
      builtinCache.recommendations = deepClone(recs);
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

export async function resetToBuiltInData() {
  if (!builtinCache.items || !builtinCache.units || !builtinCache.synergies) {
    await initCoreData();
  }
  let recs = builtinCache.recommendations;
  if (!recs) {
    recs = await ensureRecommendationsLoaded();
  }
  loadData(
    builtinCache.items,
    builtinCache.units,
    builtinCache.synergies,
    recs,
    builtinCache.tierLists,
    false,
    builtinCache.variables
  );
  showToast("已重設為內建初始資料。", "success");
}

// === Index / Lookup Rebuilding ===
export function loadData(items, units, synergies, recommendations, tierLists, isInitial, variables) {
  state.items = deepClone(items || []);
  state.units = deepClone(units || []);
  state.synergies = deepClone(synergies || []).map(s => ({ ...s, type: inferSynergyType(s) }));
  state.synergies.sort(compareSynergiesCanonical);

  const varSrc = variables !== undefined ? variables : (isInitial ? [] : state.variables);
  state.variables = deepClone(Array.isArray(varSrc) ? varSrc : []);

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
  for (const v of state.variables) {
    if (v && (v.var_id || v.name)) m.varById.set(v.var_id || v.name, v);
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
  const recsLabel = (!state.loading.recsLoaded && state.loading.recsLoading) ? "載入中..." : `${compCnt} 陣容`;
  const countText = `${state.units.length} 弈子 · ${state.synergies.length} 聯結 · ${state.items.length} 裝備 · ${recsLabel} · ${perspCnt} 榜單`;

  const pillEl = document.getElementById("headerCountPill");
  if (pillEl) pillEl.textContent = countText;
  const expItems = document.getElementById("expItemsCount");
  if (expItems) expItems.textContent = `${state.items.length} 筆`;
  const expUnits = document.getElementById("expUnitsCount");
  if (expUnits) expUnits.textContent = `${state.units.length} 筆`;
  const expSyns = document.getElementById("expSynsCount");
  if (expSyns) expSyns.textContent = `${state.synergies.length} 筆`;
  const expRecs = document.getElementById("expRecsCount");
  if (expRecs) expRecs.textContent = (!state.loading.recsLoaded && state.loading.recsLoading) ? "載入中..." : `${compCnt} 套陣容`;
  const expTiers = document.getElementById("expTiersCount");
  if (expTiers) expTiers.textContent = `${perspCnt} 榜單`;
  const expVarsEl = document.getElementById("expVarsCount");
  if (expVarsEl) expVarsEl.textContent = `${varCnt} 筆`;
  const varsLbl = document.getElementById("varsTabLabel");
  if (varsLbl) varsLbl.textContent = varCnt > 0 ? `變數圖鑑 (${varCnt})` : "變數圖鑑";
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
    varSynSel.innerHTML = buildGroupedSynSelectOptions("全部適配聯結");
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

// === Import / Export ===
export function handleJsonImport(files) {
  if (!files || files.length === 0) return;
  let nextItems = state.items;
  let nextUnits = state.units;
  let nextSyns = state.synergies;
  let nextRecs = state.recommendations;
  let nextTiers = state.tierLists;
  let nextVars = state.variables;
  const updatedParts = [];
  const errors = [];

  const readPromises = Array.from(files).map(file => new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        resolve({ file, parsed });
      } catch (err) {
        resolve({ file, error: err.message });
      }
    };
    reader.onerror = () => resolve({ file, error: "讀取檔案失敗" });
    reader.readAsText(file, "UTF-8");
  }));

  Promise.all(readPromises).then(results => {
    for (const r of results) {
      if (r.error) {
        errors.push(`${r.file.name}: ${r.error}`);
        continue;
      }
      const data = r.parsed;
      const fname = r.file.name.toLowerCase();

      if (data && !Array.isArray(data) && typeof data === "object") {
        let matched = false;
        if (Array.isArray(data.items)) { nextItems = data.items; updatedParts.push(`items(${data.items.length})`); matched = true; }
        if (Array.isArray(data.units)) { nextUnits = data.units; updatedParts.push(`units(${data.units.length})`); matched = true; }
        if (Array.isArray(data.synergies)) { nextSyns = data.synergies; updatedParts.push(`synergies(${data.synergies.length})`); matched = true; }
        if (Array.isArray(data.variables)) { nextVars = data.variables; updatedParts.push(`variables(${data.variables.length})`); matched = true; }
        if (data.recommendations && typeof data.recommendations === "object") {
          nextRecs = data.recommendations;
          updatedParts.push("recommendations");
          matched = true;
        } else if (Array.isArray(data.unit_builds) || Array.isArray(data.team_comps)) {
          nextRecs = {
            source_type: data.source_type || nextRecs.source_type,
            unit_builds: Array.isArray(data.unit_builds) ? data.unit_builds : nextRecs.unit_builds,
            team_comps: Array.isArray(data.team_comps) ? data.team_comps : nextRecs.team_comps
          };
          updatedParts.push(`推薦(${nextRecs.team_comps.length}陣容)`);
          matched = true;
        }
        if (data.tier_lists && typeof data.tier_lists === "object" && Array.isArray(data.tier_lists.perspectives)) {
          nextTiers = data.tier_lists;
          updatedParts.push(`tier_lists(${nextTiers.perspectives.length}榜)`);
          matched = true;
        } else if (Array.isArray(data.perspectives)) {
          nextTiers = data;
          updatedParts.push(`強度榜(${data.perspectives.length}榜)`);
          matched = true;
        }
        if (!matched) errors.push(`${r.file.name}: 無法辨識整合 JSON 格式`);
        continue;
      }

      if (!Array.isArray(data)) {
        errors.push(`${r.file.name}: 頂層必須為陣列或物件`);
        continue;
      }
      const first = data[0] || {};
      if (first.var_id || fname.includes("variable") || (importState.targetTab === "variables" && (data.length === 0 || first.tier || first.best_for_synergies))) {
        nextVars = data;
        updatedParts.push(`變數(${data.length})`);
      } else if (first.perspective_id && first.tiers) {
        nextTiers = { meta: state.tierLists.meta || {}, groups: state.tierLists.groups || [], perspectives: data };
        updatedParts.push(`強度榜(${data.length}榜)`);
      } else if (first.item_id || (fname.includes("item") && !first.unit_id && !first.synergy_id)) {
        nextItems = data;
        updatedParts.push(`裝備(${data.length})`);
      } else if (first.unit_id && first.builds) {
        nextRecs = { source_type: nextRecs.source_type, unit_builds: data, team_comps: nextRecs.team_comps };
        updatedParts.push(`出裝(${data.length})`);
      } else if (first.comp_id) {
        nextRecs = { source_type: nextRecs.source_type, unit_builds: nextRecs.unit_builds, team_comps: data };
        updatedParts.push(`陣容(${data.length})`);
      } else if (first.unit_id || (fname.includes("unit") && !first.item_id && !first.synergy_id)) {
        nextUnits = data;
        updatedParts.push(`弈子(${data.length})`);
      } else if (first.synergy_id || fname.includes("synerg")) {
        nextSyns = data;
        updatedParts.push(`聯結(${data.length})`);
      } else {
        errors.push(`${r.file.name}: 無法從檔名或欄位特徵判斷類型`);
      }
    }

    const targetTab = importState.targetTab;
    importState.targetTab = null;

    if (updatedParts.length > 0) {
      loadData(nextItems, nextUnits, nextSyns, nextRecs, nextTiers, false, nextVars);
      if (targetTab) hooks.switchTab(targetTab);
      showToast(`已熱更新資料：${updatedParts.join("、")}`, "success");
    }
    if (errors.length > 0) {
      showToast("部分檔案匯入失敗：" + errors.join("；"), "error");
    }
  });
}

export function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
