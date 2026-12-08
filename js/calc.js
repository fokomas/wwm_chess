import {
  state,
  DIRECT_CALC_KEYS,
  ITEM_CATEGORIES,
  ITEM_SUFFIX_TO_COMP_NAME,
  ROLE_AFFINITY,
  compareSynergiesCanonical,
  doesTriggerMatchUnit,
  parseNonSynergyRatio,
  roleShort,
  valAtStar
} from "./state.js";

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

// === Hex Positioning Helper ===
export function findEmptyHexForUnit(unit) {
  const occupied = new Set(state.sim.team.map(s => `${s.row},${s.col}`));
  const role = unit ? roleShort(unit.quality) : "戰";
  const isFront = role === "禦" || role === "戰";
  const rowOrder = isFront ? [0, 1, 2, 3] : [3, 2, 1, 0];
  const colOrder = [3, 2, 4, 1, 5, 0, 6];
  for (const r of rowOrder) {
    for (const c of colOrder) {
      if (!occupied.has(`${r},${c}`)) return { row: r, col: c };
    }
  }
  return null;
}

// === Live Synergy Engine & Stat Calculator ===
export function computeActiveSynergies() {
  const uniqueUnitIds = new Set(state.sim.team.map(s => s.unit_id));
  const counts = new Map();
  for (const uid of uniqueUnitIds) {
    const u = state.maps.unitById.get(uid);
    if (!u) continue;
    for (const sn of (u.synergies || [])) {
      counts.set(sn, (counts.get(sn) || 0) + 1);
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

export function computeSlotStats(slot, activeSynergies) {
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

  const bucket = {
    item: {},
    synergy: {},
    exclusive: {},
    specialTriggers: []
  };

  const addTo = (b, k, v) => {
    if (!Number.isFinite(v)) return;
    b[k] = (b[k] || 0) + v;
  };

  // 1. Items + Exclusive conditional bonus
  const equippedItems = [];
  for (const itemId of (slot.items || [])) {
    if (!itemId) continue;
    const it = state.maps.itemById.get(itemId);
    if (!it) continue;
    equippedItems.push(it);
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
    if (it.conditional_bonus && doesTriggerMatchUnit(it.conditional_bonus.trigger, u)) {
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

  // 2. Active Synergies
  for (const synInfo of activeSynergies) {
    if (!synInfo.activeTier) continue;
    const tier = synInfo.activeTier;
    const hasSyn = (u.synergies || []).includes(synInfo.syn.name);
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

  const sumKey = (k) => (bucket.item[k] || 0) + (bucket.synergy[k] || 0) + (bucket.exclusive[k] || 0);

  const flatHp = sumKey("hp");
  const hpPct = sumKey("hp_pct");
  const flatAtk = sumKey("atk");
  const atkPct = sumKey("atk_pct");
  const flatDef = sumKey("def");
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
  const finalDef = Math.max(0, Math.round(baseDef + flatDef));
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

export function evalSlotCombatPower(calc) {
  const r = roleShort(calc.unit.quality);
  const f = calc.final;
  if (r === "禦") return f.ehp * 0.09 + f.estDps * 0.35 + f.manaRegen * 22;
  if (r === "戰") return f.estDps * 0.9 + f.ehp * 0.045 + f.manaRegen * 18;
  if (r === "術") return f.estDps * 1.0 + f.manaRegen * 55 + f.manaOnHit * 20 + f.ehp * 0.015;
  return f.estDps * 1.15 + f.ehp * 0.015 + f.manaRegen * 12;
}
