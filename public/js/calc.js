import {
  state,
  DIRECT_CALC_KEYS,
  ITEM_CATEGORIES,
  ITEM_SUFFIX_TO_COMP_NAME,
  MAX_SIM_VARIABLES,
  ROLE_AFFINITY,
  compareSynergiesCanonical,
  doesTriggerMatchUnit,
  inferSynergyType,
  parseNonSynergyRatio,
  roleShort,
  valAtStar
} from "./state.js";

// === Variable Calculation Rules & Helpers (Max 3 per game) ===
export const VAR_SYNERGY_EXPANSIONS = {
  var_038: "穿雲",
  var_039: "聚傷",
  var_040: "氣海",
  var_041: "奇謀",
  var_044: "甲士",
  var_045: "戍鎧",
  var_046: "烈刀",
  var_047: "血隱",
  var_048: "暗行",
  var_049: "飛芒",
  var_055: "鐵壁"
};

const VAR_TEAM_FLAT_AURA = {
  var_001: { lifesteal: 0.16 },
  var_067: { lifesteal: 0.27 },
  var_222: { lifesteal: 0.40 },
  var_051: { mana: 1 },
  var_063: { mana: 1 },
  var_052: { crit_rate: 0.18 },
  var_069: { crit_rate: 0.18 },
  var_053: { aspd_pct: 0.06 },
  var_062: { aspd_pct: 0.06 },
  var_115: { crit_rate: 0.16, crit_dmg: 0.35 },
  var_195: { crit_rate: 0.25, crit_dmg: 0.60 },
  var_194: { hp: 1000, hp_pct: 0.20 },
  var_215: { hp_pct: 0.10, def_pct: 0.10, atk_pct: 0.10, dmg_amp: 0.10, damage_reduction: 0.10 },
  var_107: { def: 20 },
  var_109: { atk_pct: 0.05 },
  var_013: { dmg_amp: 0.25 },
  var_126: { dmg_amp: 0.43 },
  var_191: { atk_pct: 0.12 },
  var_196: { atk_pct: 0.25 },
  var_119: { aspd_pct: 0.24 }
};

const VAR_ITEM_ENHANCERS = {
  var_070: { itemName: "伏巒甲", stats: { def: 200 }, label: "+200 防禦" },
  var_071: { itemName: "執銳佩", stats: { mana: 6 }, label: "+6 回氣/s" },
  var_080: { itemName: "流雲冠", stats: { hp_pct: 0.20 }, label: "+20% 氣血" },
  var_081: { itemName: "高天冠", stats: { hp_pct: 0.20 }, label: "+20% 氣血" },
  var_087: { itemName: "庚明環", stats: { dmg_amp: 0.48 }, label: "+48% 增傷" }
};

const VAR_COMBAT_SUMMARIES = {
  var_001: "全隊 +16% 吸血",
  var_002: "每非唯一聯結 +4% 增傷",
  var_003: "前排僅2人時各 +800血/+100防",
  var_008: "後排 -20%血/+20%增傷",
  var_009: "鄰格友軍各 +14 防禦",
  var_012: "無裝備弈子 +70 防禦",
  var_013: "8秒後全隊 +25% 增傷",
  var_015: "孤立雙鄰 +10%攻速/+30防",
  var_019: "孤立站位 25% 最大氣血護盾",
  var_051: "全隊 +1 回氣/s",
  var_052: "全隊 +18% 會心率",
  var_053: "全隊 +6% 攻速",
  var_061: "單兵/殘局 +75%增傷/+20%吸血",
  var_062: "全隊 +6% 攻速",
  var_063: "全隊 +1 回氣/s",
  var_067: "全隊 +27% 吸血",
  var_069: "全隊 +18% 會心率",
  var_070: "伏巒甲額外 +200 防禦",
  var_071: "執銳佩額外 +6 回氣/s",
  var_080: "流雲冠額外 +20% 氣血",
  var_081: "高天冠額外 +20% 氣血",
  var_087: "庚明環額外 +48% 增傷",
  var_090: "每件裝備 +270血/+27攻",
  var_094: "穿雲 +5%攻速/+5%攻擊",
  var_095: "聚傷雙重施法(第2次50%)",
  var_097: "奇謀二三排雙效且全效+50%",
  var_098: "每3費弈子全隊 +4%攻/+160血",
  var_107: "全隊 +20防(半血以下+120)",
  var_109: "全隊 +5%攻擊(可疊至6層)",
  var_110: "同弈子前+2000血/後+160攻",
  var_112: "後排 -20%血/+32%增傷",
  var_113: "鄰格友軍各 +22 防禦",
  var_115: "全隊 +16%會心/+35%爆傷",
  var_117: "5費弈子 +12%氣血/+12%攻速",
  var_119: "每3秒+8%攻速(以3層+24%計)",
  var_120: "全隊 +5%攻(1費雙倍+10%)",
  var_122: "孤立站位 40% 最大氣血護盾",
  var_123: "場上有5費時1~4費 +10%減傷",
  var_126: "8秒後全隊 +43% 增傷",
  var_127: "孤立雙鄰 +15%攻速/+50防",
  var_128: "全隊 +40防(依等級再+5/級)",
  var_129: "每非唯一聯結 +6.5% 增傷",
  var_161: "汴京行弈子 +5% 減傷",
  var_162: "浪淘沙弈子 +5% 增傷",
  var_191: "8秒後全隊 +12% 攻擊",
  var_192: "每非唯一聯結 +4%傷/+12防",
  var_194: "全隊 +1000血/+20%氣血",
  var_195: "全隊 +25%會心/+60%爆傷",
  var_196: "滿層 +25%攻 +12%無視防禦",
  var_213: "9級起江無浪助陣(10級斬殺)",
  var_215: "全隊 +10%血防攻/增傷/減傷",
  var_222: "全隊 +40% 吸血",
  var_241: "每件裝備 +480血/+48攻"
};

const SIM_COMBAT_VAR_EXTRA_IDS = new Set([
  "var_070", "var_071", "var_076", "var_077", "var_078",
  "var_080", "var_081", "var_087", "var_117", "var_187"
]);
const SIM_EXCLUDED_VAR_IDS = new Set(["var_025", "var_250"]);

export function isSimulatorCombatVariable(v) {
  if (!v || !v.var_id) return false;
  if (SIM_EXCLUDED_VAR_IDS.has(v.var_id)) return false;
  return v.category === "戰力" || !!VAR_SYNERGY_EXPANSIONS[v.var_id] || SIM_COMBAT_VAR_EXTRA_IDS.has(v.var_id);
}

export function getSelectedSimVariables() {
  const ids = Array.isArray(state.sim.variables) ? state.sim.variables.slice(0, MAX_SIM_VARIABLES) : [];
  return ids.map(id => state.maps.varById.get(id)).filter(Boolean);
}

export function hasSimVariableMath(v) {
  if (!v || !v.var_id) return false;
  return !!(VAR_SYNERGY_EXPANSIONS[v.var_id] || VAR_COMBAT_SUMMARIES[v.var_id]);
}

export function getSimVariableEffectSummary(v) {
  if (!v) return "";
  if (VAR_SYNERGY_EXPANSIONS[v.var_id]) {
    return `${VAR_SYNERGY_EXPANSIONS[v.var_id]}聯結 +1`;
  }
  return VAR_COMBAT_SUMMARIES[v.var_id] || "";
}

function getHexNeighbors(row, col) {
  // Rows 0 and 2 have .odd-shift (shifted right by +0.5 hex)
  const sameRow = [[row, col - 1], [row, col + 1]];
  const adjCols = (row % 2 === 0) ? [col, col + 1] : [col - 1, col];
  const out = [...sameRow];
  for (const nr of [row - 1, row + 1]) {
    if (nr < 0 || nr >= 4) continue;
    for (const nc of adjCols) out.push([nr, nc]);
  }
  return out.filter(([r, c]) => r >= 0 && r < 4 && c >= 0 && c < 7);
}

export function buildSimBoardContext(activeSynergies) {
  const team = state.sim.team || [];
  const slotByCoord = new Map();
  const unitIdCounts = new Map();
  let frontRowCount = 0;
  let threeCostCount = 0;
  let hasFiveCost = false;

  for (const slot of team) {
    slotByCoord.set(`${slot.row},${slot.col}`, slot);
    unitIdCounts.set(slot.unit_id, (unitIdCounts.get(slot.unit_id) || 0) + 1);
    if (slot.row === 0) frontRowCount++;
    const u = state.maps.unitById.get(slot.unit_id);
    if (u) {
      if (Number(u.cost) === 3) threeCostCount++;
      if (Number(u.cost) === 5) hasFiveCost = true;
    }
  }

  const neighborSlotsById = new Map();
  for (const slot of team) {
    const adj = [];
    for (const [nr, nc] of getHexNeighbors(slot.row, slot.col)) {
      const nb = slotByCoord.get(`${nr},${nc}`);
      if (nb && nb.slotId !== slot.slotId) adj.push(nb);
    }
    neighborSlotsById.set(slot.slotId, adj);
  }

  const isLonelyPairById = new Map();
  for (const slot of team) {
    const adj = neighborSlotsById.get(slot.slotId) || [];
    if (adj.length === 1) {
      const partnerAdj = neighborSlotsById.get(adj[0].slotId) || [];
      isLonelyPairById.set(slot.slotId, partnerAdj.length === 1);
    } else {
      isLonelyPairById.set(slot.slotId, false);
    }
  }

  let activeNonUniqueSynCount = 0;
  let qimouInfo = null;
  for (const synInfo of (activeSynergies || [])) {
    if (!synInfo || !synInfo.activeTier) continue;
    if (inferSynergyType(synInfo.syn) !== "專屬") activeNonUniqueSynCount++;
    if (synInfo.syn.name === "奇謀") qimouInfo = synInfo;
  }

  return {
    teamSize: team.length,
    frontRowCount,
    unitIdCounts,
    threeCostCount,
    hasFiveCost,
    neighborSlotsById,
    isLonelyPairById,
    activeNonUniqueSynCount,
    qimouInfo,
    selectedVars: getSelectedSimVariables()
  };
}

// === Equipment Craft & Vector Helpers + Comp Metadata Precomputation ===
export function getItemCraftComponents(item) {
  if (!item) return { mode: "none", components: [] };
  if (Array.isArray(item.recipe) && item.recipe.length > 0) {
    const comps = item.recipe
      .map(ref => state.maps.itemById.get(ref) || state.maps.itemByName.get(ref))
      .filter(Boolean);
    if (comps.length > 0) return { mode: "recipe", components: comps };
  }
  if (item.category === "成品裝備") {
    const lastChar = String(item.name || "").slice(-1);
    const compName = ITEM_SUFFIX_TO_COMP_NAME[lastChar];
    let compItem = compName ? state.maps.itemByName.get(compName) : null;
    if (!compItem) {
      const bs = item.base_stats || {};
      if (bs.mana) compItem = state.maps.itemByName.get("暗雪佩");
      else if (bs.crit_rate || bs.crit_dmg) compItem = state.maps.itemByName.get("貫星玦");
      else if (bs.aspd_pct) compItem = state.maps.itemByName.get("乘風腕");
      else if (bs.atk || bs.atk_pct) compItem = state.maps.itemByName.get("銳金環");
      else if (bs.def) compItem = state.maps.itemByName.get("陣雲冠");
      else if (bs.hp || bs.hp_pct) compItem = state.maps.itemByName.get("鐵衣冑");
    }
    if (compItem) return { mode: "family", components: [compItem] };
  }
  return { mode: "none", components: [] };
}

export function classifyItemVector(item) {
  const vec = { phys: 0, ap: 0, tank: 0 };
  if (!item) return vec;
  const stats = Object.assign({}, item.base_stats || {}, item.extra_stats || {});
  const pDesc = String(item.passive_desc || "");

  vec.phys += (stats.atk_pct || 0) * 8 + (stats.aspd_pct || 0) * 18 + (stats.crit_rate || 0) * 6 + (stats.crit_dmg || 0) * 2.5 + (stats.lifesteal || 0) * 5;
  vec.ap += (stats.mana || 0) * 2.5 + (stats.mana_on_hit || 0) * 0.6 + (stats.dmg_amp || 0) * 8 + (stats.crit_rate || 0) * 3.5 + (stats.atk_pct || 0) * 3;
  if (stats.max_mana && stats.max_mana < 0) vec.ap += Math.abs(stats.max_mana) * 0.12;
  vec.tank += (stats.hp || 0) / 350 + (stats.hp_pct || 0) * 10 + (stats.def || 0) / 30 + (stats.damage_reduction || 0) * 15;

  const lastChar = String(item.name || "").slice(-1);
  if (lastChar === "環" || lastChar === "腕") vec.phys += 1.2;
  else if (lastChar === "佩") vec.ap += 1.6;
  else if (lastChar === "玦") { vec.phys += 0.8; vec.ap += 0.8; }
  else if (lastChar === "甲" || lastChar === "冠" || lastChar === "冑") vec.tank += 1.8;

  if (/回氣|俠氣|技能/.test(pDesc)) vec.ap += 1.1;
  if (/普攻|攻速|暴擊|會心|攻擊|流血/.test(pDesc)) vec.phys += 1.0;
  if (/護盾|減傷|治療|防禦|減療|氣血/.test(pDesc)) vec.tank += 1.1;
  return vec;
}

export function getUnitBuildMatchLevel(item, unit) {
  if (!item || !unit) return { level: 0, buildName: "" };
  const builds = state.maps.buildsByUnitId.get(unit.unit_id) || [];
  for (const b of builds) {
    if (Array.isArray(b.core_items) && b.core_items.includes(item.name)) {
      return { level: 2, buildName: b.build_name || "" };
    }
  }
  for (const b of builds) {
    if (Array.isArray(b.alternative_items) && b.alternative_items.includes(item.name)) {
      return { level: 1, buildName: b.build_name || "" };
    }
  }
  return { level: 0, buildName: "" };
}

export function resolveCompUnit(cu) {
  if (!cu) return null;
  if (cu.unit_id && state.maps.unitById.has(cu.unit_id)) return state.maps.unitById.get(cu.unit_id);
  return state.units.find(x => x.name === cu.name) || null;
}

export function buildCompMeta(cp) {
  const unitIds = new Set();
  const unitEntries = [];
  const itemNames = new Set();
  const compFamilies = new Set();
  const vec = { phys: 0, ap: 0, tank: 0 };

  for (const cu of (cp.units || [])) {
    const u = resolveCompUnit(cu);
    if (u) {
      unitIds.add(u.unit_id);
      unitEntries.push({ cu, unit: u });
      const r = roleShort(u.quality);
      const w = cu.role === "主C" ? 1.4 : (cu.role === "副C" ? 0.9 : (cu.role === "主坦" ? 1.2 : 0.4));
      if (r === "術") vec.ap += w;
      else if (r === "射" || r === "影") vec.phys += w;
      else if (r === "禦") vec.tank += w;
      else { vec.phys += w * 0.5; vec.tank += w * 0.4; }
    }
    for (const inm of (cu.recommended_items || [])) {
      itemNames.add(inm);
      const it = state.maps.itemByName.get(inm);
      if (it) {
        const iv = classifyItemVector(it);
        const iw = (cu.role === "主C" || cu.role === "主坦") ? 1.5 : 1.0;
        vec.phys += iv.phys * iw;
        vec.ap += iv.ap * iw;
        vec.tank += iv.tank * iw;
        const craft = getItemCraftComponents(it);
        for (const c of craft.components) compFamilies.add(c.item_id);
      }
    }
  }

  const coreSynMap = new Map();
  for (const cs of (cp.core_synergies || [])) {
    if (cs && cs.name) coreSynMap.set(cs.name, Number(cs.count) || 1);
  }

  const sumV = vec.phys + vec.ap + vec.tank || 1;
  return {
    unitIds,
    unitEntries,
    itemNames,
    compFamilies,
    coreSynMap,
    vector: {
      phys: vec.phys / sumV,
      ap: vec.ap / sumV,
      tank: vec.tank / sumV
    }
  };
}

// === Recommendation Scoring ===
export function scoreItemForUnit(item, unit) {
  const exclusive = item.conditional_bonus && doesTriggerMatchUnit(item.conditional_bonus.trigger, unit);
  const role = roleShort(unit.quality);
  const weights = ROLE_AFFINITY[role] || ROLE_AFFINITY["戰"];
  let score = exclusive ? 1000 : 0;

  const combine = (obj) => {
    if (!obj) return;
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v !== "number") continue;
      const w = weights[k] || 0;
      score += v * w;
    }
  };
  combine(item.base_stats);
  combine(item.extra_stats);
  if (exclusive && item.conditional_bonus && item.conditional_bonus.stats) {
    combine(item.conditional_bonus.stats);
  }
  return { score, exclusive };
}

export function getRecommendedItemsForUnit(unit) {
  const byCat = {};
  for (const cat of ITEM_CATEGORIES) {
    const list = state.items
      .filter(it => it.category === cat)
      .map(it => ({ item: it, ...scoreItemForUnit(it, unit) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    byCat[cat] = list;
  }
  return byCat;
}

export function getRecommendedUnitsForItem(item) {
  return state.units
    .map(u => ({ unit: u, ...scoreItemForUnit(item, u) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

// === Unit Copy Limit Helper (Max 3 copies / 3★ locks entity count to 1) ===
export function getUnitCopyLimitState(unitId, excludeSlotId) {
  const matching = state.sim.team.filter(s => s.unit_id === unitId && (!excludeSlotId || s.slotId !== excludeSlotId));
  const count = matching.length;
  const hasThreeStar = matching.some(s => (s.star || 1) >= 3);
  const canAdd = !hasThreeStar && count < 3;
  let reason = "";
  let shortLabel = "";
  if (hasThreeStar) {
    reason = "已達 3★，視為已消耗全部 3 隻同名卡，不可再加入同名弈子。";
    shortLabel = "已 3★";
  } else if (count >= 3) {
    reason = "場上已達同名弈子上限 (3/3)，不可再加入。";
    shortLabel = "已達上限";
  }
  return { count, hasThreeStar, canAdd, reason, shortLabel };
}

// === Hex Positioning Helper ===
export function findEmptyHexForUnit(unit, preferFrontOverride) {
  const occupied = new Set(state.sim.team.map(s => `${s.row},${s.col}`));
  const placements = state.sim.summonPlacements || {};
  for (const pos of Object.values(placements)) {
    if (pos && Number.isInteger(pos.row) && Number.isInteger(pos.col)) {
      occupied.add(`${pos.row},${pos.col}`);
    }
  }
  const role = unit ? roleShort(unit.quality) : "戰";
  const isFront = preferFrontOverride != null ? !!preferFrontOverride : (role === "禦" || role === "戰");
  const rowOrder = isFront ? [0, 1, 2, 3] : [3, 2, 1, 0];
  const colOrder = [3, 2, 4, 1, 5, 0, 6];
  for (const r of rowOrder) {
    for (const c of colOrder) {
      if (!occupied.has(`${r},${c}`)) return { row: r, col: c };
    }
  }
  return null;
}

// === Emblem (代面) & Population Cap Helpers ===
export function getItemGrantedSynergy(item) {
  if (!item) return null;
  const explicit = item.grant_synergy || item.emblem_synergy || item.extra_synergy;
  if (explicit && state.maps.synByName.has(explicit)) return explicit;

  const name = String(item.name || "").trim();
  const nameMatch = name.match(/^(.+?)(?:代面|轉職|徽章|紋章)$/);
  if (nameMatch) {
    const candidate = nameMatch[1].trim();
    if (state.maps.synByName.has(candidate)) return candidate;
  }

  const desc = String(item.passive_desc || "");
  const descMatch = desc.match(/(?:獲得|視為|賦予|增加)[^，。]*?[【「]?([^，。】」]+?)[】」]?(?:聯結|羈絆|身份|弈子)/);
  if (descMatch) {
    const candidate = descMatch[1].trim();
    if (state.maps.synByName.has(candidate)) return candidate;
  }
  return null;
}

export function getItemPopBonus(item) {
  if (!item) return 0;
  const direct = item.pop_bonus
    ?? (item.extra_stats && (item.extra_stats.pop_cap ?? item.extra_stats.max_pop))
    ?? (item.base_stats && item.base_stats.pop_cap);
  if (typeof direct === "number" && Number.isFinite(direct) && direct > 0) {
    return Math.floor(direct);
  }
  const desc = String(item.passive_desc || "");
  const m1 = desc.match(/(?:陣容|隊伍|最大)?(?:人口|上陣人數|出戰人數)(?:上限)?\s*\+?\s*(\d+)/);
  if (m1) return Math.max(0, parseInt(m1[1], 10) || 0);
  const m2 = desc.match(/可額外上陣\s*(\d+)/);
  if (m2) return Math.max(0, parseInt(m2[1], 10) || 0);
  return 0;
}

export function getSynergyPopBonus(activeSynergies) {
  let total = 0;
  const sources = [];
  for (const synInfo of (activeSynergies || [])) {
    if (!synInfo || !synInfo.activeTier) continue;
    const tier = synInfo.activeTier;
    const sb = tier.stat_bonus || {};
    let delta = Number(sb.pop_cap || sb.max_pop || 0) || 0;
    if (!delta && tier.effect_desc) {
      const m = String(tier.effect_desc).match(/(?:陣容|隊伍|最大)?(?:人口|上陣人數|出戰人數)(?:上限)?\s*\+?\s*(\d+)/);
      if (m) delta = parseInt(m[1], 10) || 0;
    }
    if (delta > 0) {
      total += delta;
      sources.push({ label: `${synInfo.syn.name} (${tier.count}人)`, delta });
    }
  }
  return { total, sources };
}

export function getSlotEffectiveSynergies(slot) {
  const u = slot ? state.maps.unitById.get(slot.unit_id) : null;
  const nativeSynergies = new Set(u ? (u.synergies || []) : []);
  const effectiveSynergies = new Set(nativeSynergies);
  const grantedSynergies = [];
  const duplicateEmblems = [];

  for (const itemId of ((slot && slot.items) || [])) {
    if (!itemId) continue;
    const it = state.maps.itemById.get(itemId);
    if (!it) continue;
    const synName = getItemGrantedSynergy(it);
    if (!synName) continue;
    if (effectiveSynergies.has(synName)) {
      duplicateEmblems.push({
        item: it,
        synName,
        reason: nativeSynergies.has(synName) ? "native" : "duplicate_item"
      });
    } else {
      effectiveSynergies.add(synName);
      grantedSynergies.push({ item: it, synName });
    }
  }

  return { nativeSynergies, effectiveSynergies, grantedSynergies, duplicateEmblems };
}

export function computePopulationState(activeSynergies) {
  const baseCap = Math.max(1, Math.min(10, Number(state.sim.basePopCap) || 10));
  let itemBonus = 0;
  const sources = [];

  for (const slot of state.sim.team) {
    const u = state.maps.unitById.get(slot.unit_id);
    for (const itemId of (slot.items || [])) {
      if (!itemId) continue;
      const it = state.maps.itemById.get(itemId);
      if (!it) continue;
      const delta = getItemPopBonus(it);
      if (delta > 0) {
        itemBonus += delta;
        sources.push({ label: `${it.name}（${u ? u.name : "弈子"}）`, delta });
      }
    }
  }

  const synPop = getSynergyPopBonus(activeSynergies);
  const bonus = itemBonus + synPop.total;
  for (const s of synPop.sources) sources.push(s);
  const maxCap = Math.min(28, baseCap + bonus);

  // Regular units cost 1 pop each; among summons, ONLY 「木鳶」 (summon_muyuan) costs 1 pop when deployed
  const unitPop = state.sim.team.length;
  const hasRongYuan = state.sim.team.some(slot => {
    const u = state.maps.unitById.get(slot.unit_id);
    return u && (u.name === "容鳶" || (u.synergies || []).includes("鳶影隨身"));
  });
  const placements = state.sim.summonPlacements || {};
  const summonPop = (hasRongYuan && placements.summon_muyuan) ? 1 : 0;
  const current = unitPop + summonPop;

  return {
    current,
    unitPop,
    summonPop,
    baseCap,
    bonus,
    maxCap,
    isOverCap: current > maxCap,
    sources
  };
}

// === Live Synergy Engine & Stat Calculator ===
export function computeActiveSynergies() {
  const uniqueUnitIds = new Set(state.sim.team.map(s => s.unit_id));
  const counts = new Map();
  const emblemCounts = new Map();
  const varCounts = new Map();

  for (const uid of uniqueUnitIds) {
    const u = state.maps.unitById.get(uid);
    if (!u) continue;
    for (const sn of (u.synergies || [])) {
      counts.set(sn, (counts.get(sn) || 0) + 1);
    }
  }

  for (const slot of state.sim.team) {
    const { grantedSynergies } = getSlotEffectiveSynergies(slot);
    for (const { synName } of grantedSynergies) {
      counts.set(synName, (counts.get(synName) || 0) + 1);
      emblemCounts.set(synName, (emblemCounts.get(synName) || 0) + 1);
    }
  }

  for (const v of getSelectedSimVariables()) {
    const synName = VAR_SYNERGY_EXPANSIONS[v.var_id];
    if (synName && state.maps.synByName.has(synName)) {
      counts.set(synName, (counts.get(synName) || 0) + 1);
      varCounts.set(synName, (varCounts.get(synName) || 0) + 1);
    }
  }

  const result = [];
  for (const [synName, count] of counts.entries()) {
    if (count <= 0) continue; // 0-count unactivated synergies remain hidden
    const syn = state.maps.synByName.get(synName);
    if (!syn) continue;
    const tiers = (syn.tiers || []).slice().sort((a, b) => a.count - b.count);
    let activeTier = null;
    let nextTier = null;
    for (const t of tiers) {
      if (count >= t.count) activeTier = t;
      else if (!nextTier) nextTier = t;
    }
    result.push({
      syn,
      count,
      emblemCount: emblemCounts.get(synName) || 0,
      varCount: varCounts.get(synName) || 0,
      tiers,
      activeTier,
      nextTier,
      nonSynergyRatio: parseNonSynergyRatio(syn)
    });
  }

  result.sort((a, b) => {
    const aAct = a.activeTier ? 1 : 0;
    const bAct = b.activeTier ? 1 : 0;
    if (aAct !== bAct) return bAct - aAct; // Activated synergies always on top
    if (aAct && bAct) {
      if (b.activeTier.count !== a.activeTier.count) return b.activeTier.count - a.activeTier.count;
      if (b.count !== a.count) return b.count - a.count;
    } else {
      const progA = a.nextTier ? (a.count / Math.max(1, a.nextTier.count)) : 0;
      const progB = b.nextTier ? (b.count / Math.max(1, b.nextTier.count)) : 0;
      if (Math.abs(progB - progA) > 0.0001) return progB - progA; // Unactivated sorted by completion %
      if (b.count !== a.count) return b.count - a.count;
    }
    return compareSynergiesCanonical(a.syn, b.syn);
  });

  return result;
}

export function computeSlotStats(slot, activeSynergies, boardCtxInput) {
  const u = state.maps.unitById.get(slot.unit_id);
  const star = slot.star || 1;
  const baseHp = valAtStar(u.stats.hp, star);
  const baseAtk = valAtStar(u.stats.atk, star);
  const baseDef = Number(u.stats.def) || 0;
  const baseAspd = Number(u.stats.aspd) || 0.7;
  const baseCritRate = Number(u.stats.crit_rate) || 0;
  const baseCritDmg = u.stats.crit_dmg != null ? Number(u.stats.crit_dmg) : 1.5;
  const baseRange = Number(u.stats.range) || 1;
  const baseMaxMana = u.skill && u.skill.mana ? valAtStar(u.skill.mana.max, star) : 0;

  const emblemInfo = getSlotEffectiveSynergies(slot);
  const boardCtx = boardCtxInput || buildSimBoardContext(activeSynergies);

  const bucket = {
    item: {},
    synergy: {},
    exclusive: {},
    variable: {},
    specialTriggers: [],
    varNotes: []
  };

  const addTo = (b, k, v) => {
    if (!Number.isFinite(v)) return;
    b[k] = (b[k] || 0) + v;
  };

  // 1. Items + Exclusive conditional bonus
  const equippedItems = [];
  let popBonus = 0;
  for (const itemId of (slot.items || [])) {
    if (!itemId) continue;
    const it = state.maps.itemById.get(itemId);
    if (!it) continue;
    equippedItems.push(it);
    popBonus += getItemPopBonus(it);
    if (it.base_stats) {
      for (const [k, v] of Object.entries(it.base_stats)) {
        if (typeof v === "number" && v !== 0) addTo(bucket.item, k, v);
      }
    }
    if (it.extra_stats) {
      for (const [k, v] of Object.entries(it.extra_stats)) {
        if (typeof v === "number" && v !== 0) addTo(bucket.item, k, v);
      }
    }
    if (it.conditional_bonus && doesTriggerMatchUnit(it.conditional_bonus.trigger, u, emblemInfo.effectiveSynergies)) {
      const cStats = it.conditional_bonus.stats || {};
      for (const [k, v] of Object.entries(cStats)) {
        if (typeof v !== "number") continue;
        if (DIRECT_CALC_KEYS.has(k)) {
          addTo(bucket.exclusive, k, v);
        } else {
          bucket.specialTriggers.push({ itemName: it.name, key: k, val: v });
        }
      }
    }
  }

  // 2. Active Synergies (including 代面 granted synergies)
  for (const synInfo of activeSynergies) {
    if (!synInfo.activeTier) continue;
    const tier = synInfo.activeTier;
    const hasSyn = emblemInfo.effectiveSynergies.has(synInfo.syn.name);
    let mult = 0;
    if (tier.target === "all_allies") {
      mult = hasSyn ? 1.0 : synInfo.nonSynergyRatio;
    } else {
      mult = hasSyn ? 1.0 : 0;
    }
    if (mult <= 0) continue;
    for (const [k, v] of Object.entries(tier.stat_bonus || {})) {
      if (typeof v === "number" && v !== 0) addTo(bucket.synergy, k, v * mult);
    }
  }

  // 3. Selected In-Game Variables (max 3 per game)
  const adjNeighbors = boardCtx.neighborSlotsById.get(slot.slotId) || [];
  const adjCount = adjNeighbors.length;
  const isLonelyPair = !!boardCtx.isLonelyPairById.get(slot.slotId);
  const itemCount = equippedItems.length;
  const unitCost = Number(u.cost) || 1;
  const isDuplicateUnit = (boardCtx.unitIdCounts.get(slot.unit_id) || 0) >= 2;
  const eqItemNames = new Set(equippedItems.map(it => it.name));

  for (const v of boardCtx.selectedVars) {
    const vid = v.var_id;

    // A. Team-wide flat/percentage aura
    const flatAura = VAR_TEAM_FLAT_AURA[vid];
    if (flatAura) {
      for (const [k, val] of Object.entries(flatAura)) addTo(bucket.variable, k, val);
    }

    // B. Item-specific enhancer variables
    const itemEnh = VAR_ITEM_ENHANCERS[vid];
    if (itemEnh && eqItemNames.has(itemEnh.itemName)) {
      for (const [k, val] of Object.entries(itemEnh.stats)) addTo(bucket.variable, k, val);
      bucket.varNotes.push(`${v.name}：已觸發【${itemEnh.itemName}】${itemEnh.label}`);
    }

    // C. Conditional / Dynamic Board-State variables
    switch (vid) {
      case "var_002":
        if (boardCtx.activeNonUniqueSynCount > 0) {
          addTo(bucket.variable, "dmg_amp", 0.04 * boardCtx.activeNonUniqueSynCount);
        }
        break;
      case "var_129":
        if (boardCtx.activeNonUniqueSynCount > 0) {
          addTo(bucket.variable, "dmg_amp", 0.065 * boardCtx.activeNonUniqueSynCount);
        }
        break;
      case "var_192":
        if (boardCtx.activeNonUniqueSynCount > 0) {
          addTo(bucket.variable, "dmg_amp", 0.04 * boardCtx.activeNonUniqueSynCount);
          addTo(bucket.variable, "def", 12 * boardCtx.activeNonUniqueSynCount);
        }
        break;
      case "var_003": // 唯有彼此
        if (slot.row === 0 && boardCtx.frontRowCount === 2) {
          addTo(bucket.variable, "hp", 800);
          addTo(bucket.variable, "def", 100);
          bucket.varNotes.push("唯有彼此：第一排僅2人，+800 氣血 / +100 防禦");
        }
        break;
      case "var_008": // 專業輸出
        if (slot.row >= 2) {
          addTo(bucket.variable, "hp_pct", -0.20);
          addTo(bucket.variable, "dmg_amp", 0.20);
          bucket.varNotes.push("專業輸出：後排氣血-20%，+20% 增傷");
        }
        break;
      case "var_112": // 專業輸出・粹
        if (slot.row >= 2) {
          addTo(bucket.variable, "hp_pct", -0.20);
          addTo(bucket.variable, "dmg_amp", 0.32);
          bucket.varNotes.push("專業輸出・粹：後排氣血-20%，+32% 增傷");
        }
        break;
      case "var_009": // 守望相助
        if (adjCount > 0) {
          addTo(bucket.variable, "def", 14 * adjCount);
          bucket.varNotes.push(`守望相助：${adjCount} 名鄰格友軍 +${14 * adjCount} 防禦`);
        }
        break;
      case "var_113": // 守望相助・粹
        if (adjCount > 0) {
          addTo(bucket.variable, "def", 22 * adjCount);
          bucket.varNotes.push(`守望相助・粹：${adjCount} 名鄰格友軍 +${22 * adjCount} 防禦`);
        }
        break;
      case "var_012": // 赤手空拳
        if (itemCount === 0) {
          addTo(bucket.variable, "def", 70);
          bucket.varNotes.push("赤手空拳：未穿戴裝備 +70 防禦");
        }
        break;
      case "var_015": // 如虎添翼
        if (isLonelyPair) {
          addTo(bucket.variable, "aspd_pct", 0.10);
          addTo(bucket.variable, "def", 30);
          bucket.varNotes.push("如虎添翼：單獨相鄰 +10% 攻速 / +30 防禦");
        }
        break;
      case "var_127": // 如虎添翼・粹
        if (isLonelyPair) {
          addTo(bucket.variable, "aspd_pct", 0.15);
          addTo(bucket.variable, "def", 50);
          bucket.varNotes.push("如虎添翼・粹：單獨相鄰 +15% 攻速 / +50 防禦");
        }
        break;
      case "var_019": // 一腔孤勇
        if (adjCount === 0) bucket.varNotes.push("一腔孤勇：開戰獲 25% 最大氣血護盾（10秒）");
        break;
      case "var_122": // 一腔孤勇・粹
        if (adjCount === 0) bucket.varNotes.push("一腔孤勇・粹：開戰獲 40% 最大氣血護盾（10秒）");
        break;
      case "var_061": // 全村希望
        if (boardCtx.teamSize === 1) {
          addTo(bucket.variable, "dmg_amp", 0.75);
          addTo(bucket.variable, "lifesteal", 0.20);
          bucket.varNotes.push("全村希望：單兵生效 +75% 增傷 / +20% 吸血");
        } else {
          bucket.varNotes.push("全村希望：最後存活時獲 +75% 增傷 / +20% 吸血");
        }
        break;
      case "var_090": // 群英薈萃
        if (itemCount > 0) {
          addTo(bucket.variable, "hp", 270 * itemCount);
          addTo(bucket.variable, "atk", 27 * itemCount);
          bucket.varNotes.push(`群英薈萃：${itemCount} 件裝備 +${270 * itemCount} 血 / +${27 * itemCount} 攻`);
        }
        break;
      case "var_241": // 披堅執銳
        if (itemCount > 0) {
          addTo(bucket.variable, "hp", 480 * itemCount);
          addTo(bucket.variable, "atk", 48 * itemCount);
          bucket.varNotes.push(`披堅執銳：${itemCount} 件裝備 +${480 * itemCount} 血 / +${48 * itemCount} 攻`);
        }
        break;
      case "var_094": // 連戰連捷
        if (emblemInfo.effectiveSynergies.has("穿雲")) {
          addTo(bucket.variable, "aspd_pct", 0.05);
          addTo(bucket.variable, "atk_pct", 0.05);
          bucket.varNotes.push("連戰連捷：穿雲基礎 +5% 攻速/攻擊（擊敗可再疊20層）");
        }
        break;
      case "var_097": // 兼濟天下
        if (boardCtx.qimouInfo && boardCtx.qimouInfo.activeTier) {
          const qt = boardCtx.qimouInfo.activeTier;
          const hasQimou = emblemInfo.effectiveSynergies.has("奇謀");
          const mult = hasQimou ? 1.0 : boardCtx.qimouInfo.nonSynergyRatio;
          if (mult > 0) {
            for (const [k, val] of Object.entries(qt.stat_bonus || {})) {
              if (typeof val === "number" && val !== 0) addTo(bucket.variable, k, val * 0.5 * mult);
            }
            if (slot.row === 1 || slot.row === 2) {
              bucket.varNotes.push("兼濟天下：二三排兼得雙效且奇謀全效果 +50%");
            }
          }
        }
        break;
      case "var_098": // 天道殺機
        if (boardCtx.threeCostCount > 0) {
          addTo(bucket.variable, "atk_pct", 0.04 * boardCtx.threeCostCount);
          addTo(bucket.variable, "hp", 160 * boardCtx.threeCostCount);
        }
        break;
      case "var_110": // 並蒂雙生
        if (isDuplicateUnit) {
          if (slot.row < 2) {
            addTo(bucket.variable, "hp", 2000);
            bucket.varNotes.push("並蒂雙生：前兩排同名 +2000 氣血");
          } else {
            addTo(bucket.variable, "atk", 160);
            bucket.varNotes.push("並蒂雙生：後兩排同名 +160 攻擊");
          }
        }
        break;
      case "var_117": // 宗師風範
        if (unitCost === 5) {
          addTo(bucket.variable, "hp_pct", 0.12);
          addTo(bucket.variable, "aspd_pct", 0.12);
          bucket.varNotes.push("宗師風範：5費弈子 +12% 氣血 / +12% 攻速");
        }
        break;
      case "var_120": // 戰意激增
        addTo(bucket.variable, "atk_pct", unitCost === 1 ? 0.10 : 0.05);
        break;
      case "var_123": // 宗師庇護
        if (boardCtx.hasFiveCost && unitCost >= 1 && unitCost <= 4) {
          addTo(bucket.variable, "damage_reduction", 0.10);
          bucket.varNotes.push("宗師庇護：場上有5費，1~4費 +10% 減傷");
        }
        break;
      case "var_128": { // 身經百戰: 基礎40防 + 依基礎人口上限推算升級次數
        const lvlUps = Math.max(0, (Number(state.sim.basePopCap) || 10) - 3);
        addTo(bucket.variable, "def", 40 + lvlUps * 5);
        break;
      }
      case "var_161": // 故土相依
        if (emblemInfo.effectiveSynergies.has("汴京行")) {
          addTo(bucket.variable, "damage_reduction", 0.05);
        }
        break;
      case "var_162": // 互相幫扶
        if (emblemInfo.effectiveSynergies.has("浪淘沙")) {
          addTo(bucket.variable, "dmg_amp", 0.05);
        }
        break;
      default:
        break;
    }
  }

  const sumKey = (k) => (bucket.item[k] || 0) + (bucket.synergy[k] || 0) + (bucket.exclusive[k] || 0) + (bucket.variable[k] || 0);

  const flatHp = sumKey("hp");
  const hpPct = sumKey("hp_pct");
  const flatAtk = sumKey("atk");
  const atkPct = sumKey("atk_pct");
  const flatDef = sumKey("def");
  const defPct = sumKey("def_pct");
  const aspdPct = sumKey("aspd_pct");
  const critRateBonus = sumKey("crit_rate");
  const critDmgBonus = sumKey("crit_dmg");
  const dmgAmp = sumKey("dmg_amp");
  const damageReduction = sumKey("damage_reduction");
  const lifesteal = sumKey("lifesteal");
  const manaRegen = sumKey("mana");
  const manaOnHit = sumKey("mana_on_hit");
  const maxManaAdj = sumKey("max_mana");
  const rangeBonus = sumKey("range");

  // Exact required formulas
  const finalHp = Math.max(1, Math.round((baseHp + flatHp) * (1 + hpPct)));
  const finalAtk = Math.max(1, Math.round((baseAtk + flatAtk) * (1 + atkPct)));
  const finalDef = Math.max(0, Math.round((baseDef + flatDef) * (1 + defPct)));
  const finalAspd = Math.min(5.0, Math.max(0.1, baseAspd * (1 + aspdPct)));
  const finalCritRate = Math.min(1.0, Math.max(0, baseCritRate + critRateBonus));
  const finalCritMult = Math.max(1.0, baseCritDmg + critDmgBonus);
  const estDps = finalAtk * finalAspd * (1 + finalCritRate * (finalCritMult - 1)) * (1 + dmgAmp);
  const clampedDr = Math.min(0.85, Math.max(0, damageReduction));
  const ehp = finalHp * (1 + finalDef / 100) / (1 - clampedDr);

  return {
    unit: u,
    star,
    equippedItems,
    emblemInfo,
    popBonus,
    base: { baseHp, baseAtk, baseDef, baseAspd, baseCritRate, baseCritDmg, baseRange, baseMaxMana },
    bucket,
    final: {
      hp: finalHp,
      atk: finalAtk,
      def: finalDef,
      aspd: finalAspd,
      critRate: finalCritRate,
      critMult: finalCritMult,
      estDps,
      ehp,
      dmgAmp,
      damageReduction: clampedDr,
      lifesteal,
      manaRegen,
      manaOnHit,
      maxMana: Math.max(0, baseMaxMana + maxManaAdj),
      range: baseRange + rangeBonus
    }
  };
}

// === Summon Units Engine (千機並驅 / 容鳶 / 張萬師) ===
function computeSummonFinalStats(spec, activeSynergies, boardCtxInput) {
  const star = spec.star || 1;
  const baseHp = valAtStar(spec.hp, star);
  const baseAtk = valAtStar(spec.atk, star);
  const baseDef = Number(spec.def) || 0;
  const baseAspd = Number(spec.aspd) || 0.75;
  const baseCritRate = Number(spec.crit_rate) || 0.25;
  const baseCritDmg = Number(spec.crit_dmg) || 1.5;

  const synSet = new Set(spec.synergies || []);
  const bonus = {};
  const addBonus = (k, v) => {
    if (typeof v === "number" && Number.isFinite(v) && v !== 0) {
      bonus[k] = (bonus[k] || 0) + v;
    }
  };

  if (spec.extraPctAll) {
    addBonus("hp_pct", spec.extraPctAll);
    addBonus("atk_pct", spec.extraPctAll);
    addBonus("def_pct", spec.extraPctAll);
  }
  if (spec.extraDmgAmp) addBonus("dmg_amp", spec.extraDmgAmp);

  for (const it of (spec.inheritedItems || [])) {
    if (it.base_stats) {
      for (const [k, v] of Object.entries(it.base_stats)) addBonus(k, v);
    }
    if (it.extra_stats) {
      for (const [k, v] of Object.entries(it.extra_stats)) addBonus(k, v);
    }
  }

  for (const synInfo of (activeSynergies || [])) {
    if (!synInfo.activeTier) continue;
    const tier = synInfo.activeTier;
    const hasSyn = synSet.has(synInfo.syn.name);
    let mult = 0;
    if (tier.target === "all_allies") mult = hasSyn ? 1.0 : synInfo.nonSynergyRatio;
    else if (hasSyn) mult = 1.0;
    if (mult <= 0) continue;
    for (const [k, v] of Object.entries(tier.stat_bonus || {})) {
      addBonus(k, v * mult);
    }
  }

  // Apply team-wide variable auras to summons as well
  const boardCtx = boardCtxInput || buildSimBoardContext(activeSynergies);
  for (const v of boardCtx.selectedVars) {
    const flatAura = VAR_TEAM_FLAT_AURA[v.var_id];
    if (flatAura) {
      for (const [k, val] of Object.entries(flatAura)) addBonus(k, val);
    }
    if (v.var_id === "var_002" && boardCtx.activeNonUniqueSynCount > 0) {
      addBonus("dmg_amp", 0.04 * boardCtx.activeNonUniqueSynCount);
    } else if (v.var_id === "var_129" && boardCtx.activeNonUniqueSynCount > 0) {
      addBonus("dmg_amp", 0.065 * boardCtx.activeNonUniqueSynCount);
    } else if (v.var_id === "var_192" && boardCtx.activeNonUniqueSynCount > 0) {
      addBonus("dmg_amp", 0.04 * boardCtx.activeNonUniqueSynCount);
      addBonus("def", 12 * boardCtx.activeNonUniqueSynCount);
    } else if (v.var_id === "var_098" && boardCtx.threeCostCount > 0) {
      addBonus("atk_pct", 0.04 * boardCtx.threeCostCount);
      addBonus("hp", 160 * boardCtx.threeCostCount);
    } else if (v.var_id === "var_128") {
      const lvlUps = Math.max(0, (Number(state.sim.basePopCap) || 10) - 3);
      addBonus("def", 40 + lvlUps * 5);
    }
  }

  const finalHp = Math.max(1, Math.round((baseHp + (bonus.hp || 0)) * (1 + (bonus.hp_pct || 0))));
  const finalAtk = Math.max(1, Math.round((baseAtk + (bonus.atk || 0)) * (1 + (bonus.atk_pct || 0))));
  const finalDef = Math.max(0, Math.round((baseDef + (bonus.def || 0)) * (1 + (bonus.def_pct || 0))));
  const finalAspd = Math.min(5.0, Math.max(0.1, baseAspd * (1 + (bonus.aspd_pct || 0))));
  const finalCritRate = Math.min(1.0, Math.max(0, baseCritRate + (bonus.crit_rate || 0)));
  const finalCritMult = Math.max(1.0, baseCritDmg + (bonus.crit_dmg || 0));
  const dmgAmp = bonus.dmg_amp || 0;
  const estDps = finalAtk * finalAspd * (1 + finalCritRate * (finalCritMult - 1)) * (1 + dmgAmp);
  const clampedDr = Math.min(0.85, Math.max(0, bonus.damage_reduction || 0));
  const ehp = finalHp * (1 + finalDef / 100) / (1 - clampedDr);

  return {
    id: spec.id,
    name: spec.name,
    role: spec.role,
    star,
    icon: spec.icon || "",
    sourceLabel: spec.sourceLabel,
    note: spec.note || "",
    popCost: Number(spec.popCost) || 0,
    placeable: spec.placeable !== false,
    preferFront: spec.preferFront !== false,
    final: {
      hp: finalHp,
      atk: finalAtk,
      def: finalDef,
      aspd: finalAspd,
      critRate: finalCritRate,
      critMult: finalCritMult,
      estDps,
      ehp
    }
  };
}

export function computeSummonUnits(activeSynergies, computedSlots, boardCtxInput) {
  const summons = [];
  const slots = computedSlots || [];
  const boardCtx = boardCtxInput || buildSimBoardContext(activeSynergies);

  // 1. 千機並驅 (syn_003): 木螂 / 木牛 / 金人太簇
  const qianjiInfo = (activeSynergies || []).find(s => s.syn.name === "千機並驅" && s.activeTier && s.activeTier.count >= 3);
  if (qianjiInfo) {
    let totalStar = 0;
    for (const slot of state.sim.team) {
      const { effectiveSynergies } = getSlotEffectiveSynergies(slot);
      if (effectiveSynergies.has("千機並驅")) {
        totalStar += (slot.star || 1);
      }
    }
    const summonStar = totalStar >= 14 ? 3 : (totalStar >= 6 ? 2 : 1);
    const tierCount = qianjiInfo.activeTier.count;
    const tierPct = tierCount >= 9 ? 1.2 : (tierCount >= 7 ? 0.6 : (tierCount >= 5 ? 0.4 : 0.2));
    const synIcon = qianjiInfo.syn.icon || (qianjiInfo.syn.synergy_id ? `assets/synergies/${qianjiInfo.syn.synergy_id}.webp` : "");
    const srcLabel = `千機並驅 ${tierCount}人（總俠階 ${totalStar}★ → ${summonStar}★ · 屬性 +${Math.round(tierPct * 100)}%）`;

    const mulangCount = tierCount >= 5 ? 2 : 1;
    for (let i = 1; i <= mulangCount; i++) {
      summons.push(computeSummonFinalStats({
        id: `summon_mulang_${i}`,
        name: mulangCount > 1 ? `木螂 #${i}` : "木螂",
        role: "戰・機關造物",
        star: summonStar,
        hp: [950, 1710, 3250],
        atk: [85, 130, 210],
        def: 45,
        aspd: 0.75,
        synergies: ["千機並驅"],
        extraPctAll: tierPct,
        icon: synIcon,
        sourceLabel: srcLabel,
        note: "千機機關造物，繼承千機總俠階成長與屬性增幅"
      }, activeSynergies, boardCtx));
    }

    if (tierCount >= 5) {
      summons.push(computeSummonFinalStats({
        id: "summon_muniu",
        name: "木牛",
        role: "禦・前排機關",
        star: summonStar,
        hp: [1850, 3330, 6400],
        atk: [110, 165, 260],
        def: 75,
        aspd: 0.60,
        synergies: ["千機並驅"],
        extraPctAll: tierPct,
        icon: synIcon,
        sourceLabel: srcLabel,
        note: "5 千機並驅召喚，高氣血防禦前排機關"
      }, activeSynergies, boardCtx));
    }

    if (tierCount >= 7) {
      summons.push(computeSummonFinalStats({
        id: "summon_jinren",
        name: "金人太簇",
        role: "戰・巨型機關",
        star: summonStar,
        hp: [3200, 5760, 11500],
        atk: [210, 320, 520],
        def: 95,
        aspd: 0.80,
        synergies: ["千機並驅"],
        extraPctAll: tierPct,
        extraDmgAmp: tierCount >= 9 ? 0.2 : 0,
        icon: synIcon,
        sourceLabel: srcLabel,
        note: tierCount >= 9
          ? "9 千機並驅強化：普攻可造成暈眩，技能造成大量固定值傷害"
          : "7 千機並驅召喚高階大型機關，大幅提升全隊輸出與承傷"
      }, activeSynergies, boardCtx));
    }
  }

  // 2. 容鳶 (unit_062 / 鳶影隨身): 召喚獨立木鳶
  const rongEntries = slots
    .filter(({ calc }) => calc.unit && (calc.unit.name === "容鳶" || (calc.unit.synergies || []).includes("鳶影隨身")))
    .sort((a, b) => (b.slot.star || 1) - (a.slot.star || 1));
  if (rongEntries.length > 0) {
    const topRong = rongEntries[0];
    const rStar = topRong.slot.star || 1;
    const rUnit = topRong.calc.unit;
    summons.push(computeSummonFinalStats({
      id: "summon_muyuan",
      name: "木鳶",
      role: "戰・獨立機關",
      star: rStar,
      hp: [1722, 4305, 17220],
      atk: [178, 267, 444],
      def: 80,
      aspd: 0.85,
      synergies: [],
      icon: rUnit.icon || (rUnit.unit_id ? `assets/units/${rUnit.unit_id}.webp` : ""),
      sourceLabel: `容鳶・鳶影隨身（同容鳶 ${rStar}★）`,
      note: "獨立作戰召喚單位，上場計入 1 個人口，可於棋盤自由擺位",
      popCost: 1,
      placeable: true,
      preferFront: true
    }, activeSynergies, boardCtx));
  }

  // 3. 張萬師 (unit_057 / 劍姬，舞起來！): 召喚桃靨劍姬（繼承張萬師裝備；不可擺位）
  const zhangEntries = slots
    .filter(({ calc }) => calc.unit && calc.unit.name === "張萬師")
    .sort((a, b) => (b.slot.star || 1) - (a.slot.star || 1));
  if (zhangEntries.length > 0) {
    const topZhang = zhangEntries[0];
    const zStar = topZhang.slot.star || 1;
    const zUnit = topZhang.calc.unit;
    const trigHits = zStar >= 3 ? 8 : 12;
    summons.push(computeSummonFinalStats({
      id: "summon_jianji",
      name: "桃靨劍姬",
      role: "戰・技能召喚",
      star: zStar,
      hp: [1400, 2521, 5924],
      atk: [162, 242, 364],
      def: 65,
      aspd: 0.95,
      synergies: [],
      inheritedItems: topZhang.calc.equippedItems || [],
      icon: zUnit.icon || (zUnit.unit_id ? `assets/units/${zUnit.unit_id}.webp` : ""),
      sourceLabel: `張萬師被動（${zStar}★・繼承裝備）`,
      note: `攻擊 ${trigHits} 次後召喚登場，完整繼承張萬師穿戴裝備屬性（戰鬥中觸發，不佔棋盤格）`,
      popCost: 0,
      placeable: false
    }, activeSynergies, boardCtx));
  }

  return summons;
}

export function syncSummonPlacements(activeSynergies, computedSlots, boardCtxInput) {
  const summons = computeSummonUnits(activeSynergies, computedSlots, boardCtxInput);
  if (!state.sim.summonPlacements || typeof state.sim.summonPlacements !== "object") {
    state.sim.summonPlacements = {};
  }
  if (!Array.isArray(state.sim.dismissedSummons)) {
    state.sim.dismissedSummons = [];
  }

  const activeIds = new Set(summons.map(s => s.id));
  const placements = state.sim.summonPlacements;

  // 1. Clean up stale placements & dismissed flags for summons no longer active
  for (const sid of Object.keys(placements)) {
    const sm = summons.find(x => x.id === sid);
    if (!sm || !sm.placeable) delete placements[sid];
  }
  state.sim.dismissedSummons = state.sim.dismissedSummons.filter(sid => activeIds.has(sid));
  const dismissedSet = new Set(state.sim.dismissedSummons);

  // 2. Ensure existing summon placements do not collide with regular units or each other
  const occupied = new Set(state.sim.team.map(s => `${s.row},${s.col}`));
  for (const sm of summons) {
    if (!sm.placeable) continue;
    const p = placements[sm.id];
    if (!p) continue;
    const key = `${p.row},${p.col}`;
    if (occupied.has(key)) {
      delete placements[sm.id];
      const nextPos = findEmptyHexForUnit(null, sm.preferFront);
      if (nextPos) {
        placements[sm.id] = nextPos;
        occupied.add(`${nextPos.row},${nextPos.col}`);
      }
    } else {
      occupied.add(key);
    }
  }

  // 3. Auto-place newly active placeable summons (respecting popCost vs maxCap)
  const pop = computePopulationState(activeSynergies);
  let usedPop = pop.current;
  for (const sm of summons) {
    if (!sm.placeable) continue;
    if (placements[sm.id] || dismissedSet.has(sm.id)) continue;
    if (sm.popCost > 0 && usedPop + sm.popCost > pop.maxCap) {
      continue; // Stay in standby until pop cap allows
    }
    const pos = findEmptyHexForUnit(null, sm.preferFront);
    if (pos) {
      placements[sm.id] = pos;
      occupied.add(`${pos.row},${pos.col}`);
      usedPop += sm.popCost;
    }
  }

  return summons.map(sm => {
    const pos = sm.placeable ? (placements[sm.id] || null) : null;
    return {
      ...sm,
      isPlaced: !!pos,
      pos
    };
  });
}

export function evalSlotCombatPower(calc) {
  const r = roleShort(calc.unit.quality);
  const f = calc.final;
  if (r === "禦") return f.ehp * 0.09 + f.estDps * 0.35 + f.manaRegen * 22;
  if (r === "戰") return f.estDps * 0.9 + f.ehp * 0.045 + f.manaRegen * 18;
  if (r === "術") return f.estDps * 1.0 + f.manaRegen * 55 + f.manaOnHit * 20 + f.ehp * 0.015;
  return f.estDps * 1.15 + f.ehp * 0.015 + f.manaRegen * 12;
}
