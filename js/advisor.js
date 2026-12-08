import {
  state,
  ROLE_PRIORITY_WEIGHT,
  deepClone,
  doesTriggerMatchUnit,
  escapeHtml,
  formatNum,
  getUnitDisambig,
  renderItemIcon,
  renderSourceBadge,
  renderSynIcon,
  renderUnitIcon,
  roleShort,
  showToast
} from "./state.js";
import {
  buildCompMeta,
  classifyItemVector,
  computeActiveSynergies,
  computePopulationState,
  computeSlotStats,
  evalSlotCombatPower,
  findEmptyHexForUnit,
  getItemCraftComponents,
  getItemGrantedSynergy,
  getSlotEffectiveSynergies,
  getUnitBuildMatchLevel,
  getUnitCopyLimitState,
  resolveCompUnit,
  scoreItemForUnit
} from "./calc.js";

let advisorHooks = {
  renderSimulator: () => {}
};

export function registerAdvisorHooks(nextHooks) {
  advisorHooks = { ...advisorHooks, ...nextHooks };
}

export function rolePriority(roleStr) {
  return ROLE_PRIORITY_WEIGHT[roleStr] || 2;
}

export function saveAdvisorSnapshot(label) {
  state.sim.lastAdvisorSnapshot = {
    team: deepClone(state.sim.team),
    summonPlacements: deepClone(state.sim.summonPlacements || {}),
    dismissedSummons: [...(state.sim.dismissedSummons || [])],
    pinnedAdvisorCompId: state.sim.pinnedAdvisorCompId || null,
    benchItems: [...(state.sim.benchItems || [])],
    lineupName: state.sim.lineupName,
    label: label || "軍師操作"
  };
}

export function undoAdvisorAction() {
  const snap = state.sim.lastAdvisorSnapshot;
  if (!snap) return;
  state.sim.team = deepClone(snap.team);
  state.sim.summonPlacements = deepClone(snap.summonPlacements || {});
  state.sim.dismissedSummons = [...(snap.dismissedSummons || [])];
  state.sim.pinnedAdvisorCompId = snap.pinnedAdvisorCompId || null;
  state.sim.benchItems = [...(snap.benchItems || [])];
  state.sim.lineupName = snap.lineupName || "自訂陣容";
  const titleInput = document.getElementById("simLineupName");
  if (titleInput) titleInput.value = state.sim.lineupName;
  state.sim.selectedSlotId = state.sim.team.length ? state.sim.team[0].slotId : null;
  state.sim.lastAdvisorSnapshot = null;
  advisorHooks.renderSimulator();
  showToast(`已還原「${snap.label}」前的棋盤狀態。`, "success");
}

export function formatUnitLabel(u) {
  if (!u) return "";
  const dis = getUnitDisambig(u);
  return dis ? `${u.name}(${roleShort(u.quality)})` : u.name;
}

export function computeReequipSuggestions(activeSyns, computedSlots) {
  if (computedSlots.length < 2) return [];
  const candidates = [];

  for (const srcEntry of computedSlots) {
    const slotA = srcEntry.slot;
    const calcA = srcEntry.calc;
    const unitA = calcA.unit;

    for (let idxA = 0; idxA < 3; idxA++) {
      const itemIdX = slotA.items[idxA];
      if (!itemIdX) continue;
      const itemX = state.maps.itemById.get(itemIdX);
      if (!itemX) continue;

      const exclA = itemX.conditional_bonus && doesTriggerMatchUnit(itemX.conditional_bonus.trigger, unitA, calcA.emblemInfo ? calcA.emblemInfo.effectiveSynergies : null) ? 1 : 0;
      const buildA = getUnitBuildMatchLevel(itemX, unitA);
      const affA = scoreItemForUnit(itemX, unitA).score;
      const emblemSyn = getItemGrantedSynergy(itemX);
      const isRedundantEmblemOnA = !!(emblemSyn && calcA.emblemInfo && calcA.emblemInfo.duplicateEmblems.some(d => d.item.item_id === itemX.item_id));

      let bestForItem = null;
      for (const dstEntry of computedSlots) {
        const slotB = dstEntry.slot;
        const calcB = dstEntry.calc;
        const unitB = calcB.unit;
        if (slotB.slotId === slotA.slotId) continue;
        if (slotB.unit_id === slotA.unit_id && slotB.star <= slotA.star && !isRedundantEmblemOnA) continue;
        if (slotB.items.includes(itemIdX) && (itemX.category === "前塵舊物" || emblemSyn)) continue;

        const emblemFixGain = (isRedundantEmblemOnA && !(calcB.emblemInfo && calcB.emblemInfo.effectiveSynergies.has(emblemSyn))) ? 1 : 0;

        const emptyIdxB = slotB.items.findIndex(x => !x);
        const candidateIdxBList = emptyIdxB >= 0 ? [emptyIdxB] : [0, 1, 2];

        for (const idxB of candidateIdxBList) {
          const itemIdY = slotB.items[idxB];
          if (itemIdY === itemIdX) continue;
          const itemY = itemIdY ? state.maps.itemById.get(itemIdY) : null;

          const simItemsA = slotA.items.slice();
          simItemsA[idxA] = itemIdY || null;
          const simItemsB = slotB.items.slice();
          simItemsB[idxB] = itemIdX;

          const afterA = computeSlotStats({ ...slotA, items: simItemsA }, activeSyns);
          const afterB = computeSlotStats({ ...slotB, items: simItemsB }, activeSyns);

          const beforeDps = calcA.final.estDps + calcB.final.estDps;
          const afterDps = afterA.final.estDps + afterB.final.estDps;
          const deltaDps = afterDps - beforeDps;

          const beforeEhp = calcA.final.ehp + calcB.final.ehp;
          const afterEhp = afterA.final.ehp + afterB.final.ehp;
          const deltaEhp = afterEhp - beforeEhp;

          const beforePower = evalSlotCombatPower(calcA) + evalSlotCombatPower(calcB);
          const afterPower = evalSlotCombatPower(afterA) + evalSlotCombatPower(afterB);
          const deltaPower = afterPower - beforePower;

          const exclB = itemX.conditional_bonus && doesTriggerMatchUnit(itemX.conditional_bonus.trigger, unitB, afterB.emblemInfo ? afterB.emblemInfo.effectiveSynergies : null) ? 1 : 0;
          const exclYBefore = itemY && itemY.conditional_bonus && doesTriggerMatchUnit(itemY.conditional_bonus.trigger, unitB, calcB.emblemInfo ? calcB.emblemInfo.effectiveSynergies : null) ? 1 : 0;
          const exclYAfter = itemY && itemY.conditional_bonus && doesTriggerMatchUnit(itemY.conditional_bonus.trigger, unitA, afterA.emblemInfo ? afterA.emblemInfo.effectiveSynergies : null) ? 1 : 0;
          const exclGain = (exclB - exclA) + (exclYAfter - exclYBefore);

          const buildB = getUnitBuildMatchLevel(itemX, unitB);
          const buildYBefore = itemY ? getUnitBuildMatchLevel(itemY, unitB).level : 0;
          const buildYAfter = itemY ? getUnitBuildMatchLevel(itemY, unitA).level : 0;
          const buildGain = (buildB.level - buildA.level) + (buildYAfter - buildYBefore);

          const affB = scoreItemForUnit(itemX, unitB).score;
          const affYBefore = itemY ? scoreItemForUnit(itemY, unitB).score : 0;
          const affYAfter = itemY ? scoreItemForUnit(itemY, unitA).score : 0;
          const affGain = (affB - affA) + (affYAfter - affYBefore);

          const swapNonCoreBonus = itemY
            ? (itemY.category === "初品裝備" ? 25 : (buildYBefore === 0 ? 12 : 0))
            : 8;

          const qualifies = (emblemFixGain > 0)
            || (exclGain > 0)
            || (buildGain > 0 && deltaPower >= -15)
            || (deltaPower >= 35 && (deltaDps > 25 || deltaEhp > 450));
          if (!qualifies) continue;

          const rankScore = emblemFixGain * 300 + exclGain * 240 + buildGain * 60 + deltaPower * 0.45 + affGain * 0.35 + swapNonCoreBonus;
          if (!bestForItem || rankScore > bestForItem.rankScore) {
            bestForItem = {
              slotA, idxA, itemX, unitA,
              slotB, idxB, itemY, unitB,
              deltaDps, deltaEhp, deltaPower,
              exclGain, emblemFixGain, buildGain, buildNameB: buildB.buildName,
              rankScore
            };
          }
        }
      }
      if (bestForItem) candidates.push(bestForItem);
    }
  }

  candidates.sort((a, b) => b.rankScore - a.rankScore);
  const chosen = [];
  const seenPairs = new Set();
  for (const c of candidates) {
    const pairKey = [c.slotA.slotId + ":" + c.idxA, c.slotB.slotId + ":" + c.idxB].sort().join("|");
    if (seenPairs.has(pairKey)) continue;
    if (chosen.some(x => x.slotA.slotId === c.slotA.slotId && x.idxA === c.idxA)) continue;
    seenPairs.add(pairKey);
    chosen.push(c);
    if (chosen.length >= 2) break;
  }
  return chosen;
}

export function analyzeBoardProfile(activeSyns) {
  const boardUnitIds = new Set(state.sim.team.map(s => s.unit_id));
  const slotByUnitId = new Map();
  for (const s of state.sim.team) {
    if (!slotByUnitId.has(s.unit_id) || s.star > slotByUnitId.get(s.unit_id).star) {
      slotByUnitId.set(s.unit_id, s);
    }
  }

  const synCounts = new Map();
  for (const info of activeSyns) {
    synCounts.set(info.syn.name, info.count);
  }

  const allOwnedItems = [];
  const ownedItemNames = new Set();
  const ownedCompIds = new Set();
  const vec = { phys: 0, ap: 0, tank: 0 };

  for (const s of state.sim.team) {
    for (let i = 0; i < 3; i++) {
      const iid = s.items[i];
      if (!iid) continue;
      const it = state.maps.itemById.get(iid);
      if (!it) continue;
      allOwnedItems.push({ source: "slot", slot: s, equipIdx: i, item: it });
      ownedItemNames.add(it.name);
      if (it.category === "初品裝備") ownedCompIds.add(it.item_id);
      const iv = classifyItemVector(it);
      vec.phys += iv.phys;
      vec.ap += iv.ap;
      vec.tank += iv.tank;
    }
  }
  (state.sim.benchItems || []).forEach((iid, bIdx) => {
    const it = state.maps.itemById.get(iid);
    if (!it) return;
    allOwnedItems.push({ source: "bench", slot: null, benchIdx: bIdx, item: it });
    ownedItemNames.add(it.name);
    if (it.category === "初品裝備") ownedCompIds.add(it.item_id);
    const iv = classifyItemVector(it);
    vec.phys += iv.phys;
    vec.ap += iv.ap;
    vec.tank += iv.tank;
  });

  const vecSum = vec.phys + vec.ap + vec.tank;
  const normVec = vecSum > 0
    ? { phys: vec.phys / vecSum, ap: vec.ap / vecSum, tank: vec.tank / vecSum, total: vecSum }
    : { phys: 0.34, ap: 0.33, tank: 0.33, total: 0 };

  let biasLabel = "裝備均衡";
  if (vecSum > 0.2) {
    if (normVec.phys >= normVec.ap + 0.12 && normVec.phys >= normVec.tank + 0.08) biasLabel = "偏物理輸出裝";
    else if (normVec.ap >= normVec.phys + 0.12 && normVec.ap >= normVec.tank + 0.08) biasLabel = "偏法系回氣裝";
    else if (normVec.tank >= normVec.phys + 0.1 && normVec.tank >= normVec.ap + 0.1) biasLabel = "偏前排坦度裝";
    else biasLabel = "物法雙修 / 均衡裝";
  }

  let twoStarLowCount = 0;
  let costSum = 0;
  for (const s of state.sim.team) {
    const u = state.maps.unitById.get(s.unit_id);
    if (!u) continue;
    costSum += u.cost;
    if (u.cost <= 3 && s.star >= 2) twoStarLowCount++;
  }

  return {
    boardUnitIds,
    slotByUnitId,
    synCounts,
    allOwnedItems,
    ownedItemNames,
    ownedCompIds,
    equipBias: { ...normVec, label: biasLabel },
    twoStarLowCount,
    avgCost: state.sim.team.length ? (costSum / state.sim.team.length) : 0
  };
}

export function findBestUnitBuildItemFromComponent(compItem, unit, topComp) {
  if (!compItem || !unit) return null;
  const compUnitMap = new Map();
  if (topComp) {
    for (const cu of (topComp.units || [])) {
      const u = resolveCompUnit(cu);
      if (u) compUnitMap.set(u.unit_id, cu);
    }
  }
  const cu = compUnitMap.get(unit.unit_id);
  const builds = state.maps.buildsByUnitId.get(unit.unit_id) || [];

  const candidates = state.items.filter(it => {
    if (it.category !== "成品裝備") return false;
    const craft = getItemCraftComponents(it);
    return craft.components.some(c => c.item_id === compItem.item_id);
  });

  let best = null;
  for (const fin of candidates) {
    let priority = scoreItemForUnit(fin, unit).score * 0.05;
    let buildName = "";
    let isCore = false;

    if (cu && Array.isArray(cu.recommended_items) && cu.recommended_items.includes(fin.name)) {
      priority += 60;
      isCore = true;
    }
    for (const b of builds) {
      if (Array.isArray(b.core_items) && b.core_items.includes(fin.name)) {
        priority += 100;
        buildName = b.build_name || "";
        isCore = true;
        break;
      }
      if (Array.isArray(b.alternative_items) && b.alternative_items.includes(fin.name)) {
        priority += 45;
        if (!buildName) buildName = b.build_name || "";
      }
    }
    if (!best || priority > best.priority) {
      best = { item: fin, priority, buildName, isCore };
    }
  }
  return best;
}

export function computeComponentSniping(boardProfile, topComp) {
  const ownedComps = boardProfile.allOwnedItems.filter(x => x.item.category === "初品裝備");
  const tips = [];
  const seen = new Set();

  // Rank board slots so carries/tanks get priority for bench components
  const rankedSlots = state.sim.team.slice().sort((a, b) => {
    const ua = state.maps.unitById.get(a.unit_id);
    const ub = state.maps.unitById.get(b.unit_id);
    const ra = ua ? roleShort(ua.quality) : "戰";
    const rb = ub ? roleShort(ub.quality) : "戰";
    const carryBias = (r) => (r === "射" || r === "術" || r === "影") ? 2 : (r === "戰" ? 1 : 0);
    return (b.star - a.star) || ((ub ? ub.cost : 1) - (ua ? ua.cost : 1)) || (carryBias(rb) - carryBias(ra));
  });

  for (const owned of ownedComps) {
    const compX = owned.item;
    const buildsInto = state.maps.buildsInto.get(compX.item_id) || [];

    let targetSlot = owned.slot;
    let targetUnit = targetSlot ? state.maps.unitById.get(targetSlot.unit_id) : null;

    if (!targetUnit && rankedSlots.length > 0) {
      let bestTarget = null;
      for (const s of rankedSlots) {
        const u = state.maps.unitById.get(s.unit_id);
        if (!u) continue;
        const emptySlots = s.items.filter(x => !x).length;
        if (emptySlots === 0) continue;
        const match = findBestUnitBuildItemFromComponent(compX, u, topComp);
        const sc = (match ? match.priority : 0) + u.cost * 8 + s.star * 10;
        if (!bestTarget || sc > bestTarget.sc) bestTarget = { s, u, sc };
      }
      if (bestTarget) {
        targetSlot = bestTarget.s;
        targetUnit = bestTarget.u;
      }
    }

    if (buildsInto.length > 0) {
      let bestRecipe = null;
      for (const fin of buildsInto) {
        if (fin.category === "轉職代面") continue;
        const ings = getItemCraftComponents(fin).components;
        if (ings.length === 0) continue;
        const partner = ings.find(c => c.item_id !== compX.item_id) || ings[0];
        const canCraftNow = partner.item_id === compX.item_id
          ? ownedComps.filter(o => o.item.item_id === compX.item_id).length >= 2
          : boardProfile.ownedCompIds.has(partner.item_id);

        let prio = targetUnit ? scoreItemForUnit(fin, targetUnit).score * 0.05 : 10;
        let bName = "";
        if (targetUnit) {
          const bm = getUnitBuildMatchLevel(fin, targetUnit);
          prio += bm.level * 50;
          bName = bm.buildName;
        }
        if (canCraftNow) prio += 40;
        if (!bestRecipe || prio > bestRecipe.prio) {
          bestRecipe = { fin, partner, canCraftNow, prio, bName };
        }
      }
      if (bestRecipe) {
        const key = `rec|${targetUnit ? targetUnit.unit_id : "none"}|${compX.item_id}|${bestRecipe.fin.item_id}`;
        if (!seen.has(key)) {
          seen.add(key);
          tips.push({
            mode: "recipe",
            owned,
            compX,
            snipeComp: bestRecipe.partner,
            targetItem: bestRecipe.fin,
            targetSlot,
            targetUnit,
            canCraftNow: bestRecipe.canCraftNow,
            buildName: bestRecipe.bName,
            priority: bestRecipe.prio
          });
        }
      }
    } else {
      let bestMatch = targetUnit ? findBestUnitBuildItemFromComponent(compX, targetUnit, topComp) : null;
      if (!bestMatch) {
        const familyFin = state.items
          .filter(it => it.category === "成品裝備" && getItemCraftComponents(it).components.some(c => c.item_id === compX.item_id))
          .map(it => ({ item: it, prio: targetUnit ? scoreItemForUnit(it, targetUnit).score : 0 }))
          .sort((a, b) => b.prio - a.prio)[0];
        if (familyFin) bestMatch = { item: familyFin.item, priority: familyFin.prio * 0.05, buildName: "", isCore: false };
      }

      if (bestMatch && bestMatch.item) {
        // Check if another loose component exists on bench/board that can pair-craft a finished item
        const partnerOwned = ownedComps.find(o => o !== owned && (o.source === "bench" || (targetSlot && o.slot && o.slot.slotId !== targetSlot.slotId)));
        let nextSnipeComp = null;
        let nextSnipeItem = null;
        if (targetUnit) {
          const builds = state.maps.buildsByUnitId.get(targetUnit.unit_id) || [];
          const activeBuild = builds.find(b => b.build_name === bestMatch.buildName) || builds[0];
          if (activeBuild && Array.isArray(activeBuild.core_items)) {
            for (const inm of activeBuild.core_items) {
              if (inm === bestMatch.item.name) continue;
              const it2 = state.maps.itemByName.get(inm);
              if (!it2 || it2.category !== "成品裝備") continue;
              const alreadyEquipped = targetSlot && targetSlot.items.includes(it2.item_id);
              if (alreadyEquipped) continue;
              const comps2 = getItemCraftComponents(it2).components;
              if (comps2.length > 0 && !boardProfile.ownedCompIds.has(comps2[0].item_id)) {
                nextSnipeComp = comps2[0];
                nextSnipeItem = it2;
                break;
              }
            }
          }
        }

        const key = `fam|${targetUnit ? targetUnit.unit_id : "none"}|${compX.item_id}|${bestMatch.item.item_id}`;
        if (!seen.has(key)) {
          seen.add(key);
          tips.push({
            mode: "family",
            owned,
            compX,
            partnerComp: partnerOwned ? partnerOwned.item : null,
            targetItem: bestMatch.item,
            nextSnipeComp,
            nextSnipeItem,
            targetSlot,
            targetUnit,
            buildName: bestMatch.buildName,
            priority: bestMatch.priority + (owned.source === "slot" ? 15 : 5) + (partnerOwned ? 12 : 0)
          });
        }
      }
    }
  }

  // Recommend completing BiS core items for units with empty equipment slots
  if (rankedSlots.length > 0) {
    let equipBisCount = 0;
    for (const s of rankedSlots) {
      if (equipBisCount >= 2 || tips.length >= 4) break;
      const freeSlots = s.items.filter(x => !x).length;
      if (freeSlots === 0) continue;
      const u = state.maps.unitById.get(s.unit_id);
      if (!u) continue;

      const builds = state.maps.buildsByUnitId.get(u.unit_id) || [];
      const b = builds[0];
      let chosenItem = null;
      let buildName = "";

      if (b && Array.isArray(b.core_items)) {
        for (const inm of b.core_items) {
          const it = state.maps.itemByName.get(inm);
          if (!it || it.category === "初品裝備" || it.category === "轉職代面") continue;
          if (s.items.includes(it.item_id)) continue;
          chosenItem = it;
          buildName = b.build_name || "";
          break;
        }
      }

      if (!chosenItem) {
        chosenItem = state.items
          .filter(it => it.category === "成品裝備" && !s.items.includes(it.item_id))
          .map(it => ({ it, sc: scoreItemForUnit(it, u).score }))
          .sort((a, b2) => b2.sc - a.sc)[0]?.it || null;
      }

      if (chosenItem) {
        const key = `bis|${s.slotId}|${chosenItem.item_id}`;
        const alreadyPlanned = tips.some(t => t.targetSlot && t.targetSlot.slotId === s.slotId && t.targetItem && t.targetItem.item_id === chosenItem.item_id);
        if (!seen.has(key) && !alreadyPlanned) {
          seen.add(key);
          const comps = getItemCraftComponents(chosenItem).components;
          tips.push({
            mode: "equip_bis",
            compX: null,
            snipeComp: comps[0] || null,
            targetItem: chosenItem,
            targetSlot: s,
            targetUnit: u,
            buildName,
            priority: u.cost * 9 + s.star * 6 - tips.length * 2
          });
          equipBisCount++;
        }
      }
    }
  }

  tips.sort((a, b) => b.priority - a.priority);
  return tips.slice(0, 4);
}

export function computeSynergyUnlocksForAddedUnits(boardUnitIds, addedUnitIds, activeSyns) {
  const beforeTierMap = new Map();
  for (const info of activeSyns) {
    beforeTierMap.set(info.syn.name, info.activeTier ? info.activeTier.count : 0);
  }

  const mergedIds = new Set(boardUnitIds);
  for (const uid of addedUnitIds) mergedIds.add(uid);

  const newCounts = new Map();
  for (const uid of mergedIds) {
    const u = state.maps.unitById.get(uid);
    if (!u) continue;
    for (const sn of (u.synergies || [])) {
      newCounts.set(sn, (newCounts.get(sn) || 0) + 1);
    }
  }

  for (const slot of state.sim.team) {
    const { grantedSynergies } = getSlotEffectiveSynergies(slot);
    for (const { synName } of grantedSynergies) {
      newCounts.set(synName, (newCounts.get(synName) || 0) + 1);
    }
  }

  const unlocked = [];
  for (const [sn, cnt] of newCounts.entries()) {
    const syn = state.maps.synByName.get(sn);
    if (!syn) continue;
    const tiers = (syn.tiers || []).slice().sort((a, b) => a.count - b.count);
    let newTierCount = 0;
    for (const t of tiers) {
      if (cnt >= t.count) newTierCount = t.count;
    }
    const prevTierCount = beforeTierMap.get(sn) || 0;
    if (newTierCount > prevTierCount) {
      unlocked.push({ name: sn, tierCount: newTierCount, totalCount: cnt });
    }
  }
  unlocked.sort((a, b) => b.tierCount - a.tierCount);
  return unlocked;
}

export function computeTwoUnitSplashes(boardProfile, comp) {
  const splashes = [];
  const seenSyns = new Set();

  const oneOfTwo = [];
  for (const [sn, cnt] of boardProfile.synCounts.entries()) {
    const syn = state.maps.synByName.get(sn);
    if (!syn) continue;
    const tier2 = (syn.tiers || []).find(t => t.count === 2);
    if (cnt === 1 && tier2) {
      oneOfTwo.push({ syn, tier2 });
    }
  }

  for (const { syn, tier2 } of oneOfTwo) {
    const candidates = state.units
      .filter(u => !boardProfile.boardUnitIds.has(u.unit_id) && (u.synergies || []).includes(syn.name))
      .map(u => {
        const extraSynHits = (u.synergies || []).filter(s => s !== syn.name && boardProfile.synCounts.has(s)).length;
        const compHit = comp && state.maps.compMeta.get(comp.comp_id)?.unitIds.has(u.unit_id) ? 1 : 0;
        return { u, score: compHit * 30 + extraSynHits * 20 - u.cost * 4 };
      })
      .sort((a, b) => b.score - a.score);
    if (candidates.length > 0) {
      seenSyns.add(syn.name);
      splashes.push({
        kind: "complete_pair",
        syn,
        tierDesc: tier2.effect_desc || "",
        units: [candidates[0].u]
      });
      if (splashes.length >= 2) return splashes;
    }
  }

  const compUnitIds = comp ? (state.maps.compMeta.get(comp.comp_id)?.unitIds || new Set()) : new Set();
  const pairCandidates = [];
  for (const syn of state.synergies) {
    if (seenSyns.has(syn.name)) continue;
    const tier2 = (syn.tiers || []).find(t => t.count === 2);
    if (!tier2) continue;
    const members = state.units
      .filter(u => (u.synergies || []).includes(syn.name) && u.cost <= 3 && !boardProfile.boardUnitIds.has(u.unit_id))
      .sort((a, b) => {
        const aHit = compUnitIds.has(a.unit_id) ? 1 : 0;
        const bHit = compUnitIds.has(b.unit_id) ? 1 : 0;
        return (bHit - aHit) || (a.cost - b.cost);
      });
    if (members.length >= 2) {
      const u1 = members[0];
      const u2 = members[1];
      const compHits = (compUnitIds.has(u1.unit_id) ? 1 : 0) + (compUnitIds.has(u2.unit_id) ? 1 : 0);
      const boardBridge = [...(u1.synergies || []), ...(u2.synergies || [])].filter(s => s !== syn.name && boardProfile.synCounts.has(s)).length;
      const prio = compHits * 25 + boardBridge * 15 - (u1.cost + u2.cost) * 3;
      pairCandidates.push({ kind: "fresh_pair", syn, tierDesc: tier2.effect_desc || "", units: [u1, u2], prio });
    }
  }
  pairCandidates.sort((a, b) => b.prio - a.prio);
  for (const p of pairCandidates) {
    splashes.push(p);
    if (splashes.length >= 2) break;
  }
  return splashes;
}

export function computePivotItemReassign(keepSlots, sellSlots, buyEntries, benchIds) {
  const poolItems = [];
  for (const s of sellSlots) {
    const fromUnit = state.maps.unitById.get(s.unit_id);
    for (const iid of (s.items || [])) {
      if (!iid) continue;
      const it = state.maps.itemById.get(iid);
      if (it) poolItems.push({ fromLabel: fromUnit ? fromUnit.name : "打工卡", item: it });
    }
  }
  for (const iid of (benchIds || [])) {
    const it = state.maps.itemById.get(iid);
    if (it) poolItems.push({ fromLabel: "備戰散件", item: it });
  }
  if (poolItems.length === 0) return [];

  const receivers = [];
  for (const s of keepSlots) {
    const u = state.maps.unitById.get(s.unit_id);
    if (!u) continue;
    const freeCount = s.items.filter(x => !x).length;
    if (freeCount > 0) {
      receivers.push({
        unit: u,
        role: "保留前排",
        recItems: new Set(),
        freeCount,
        slotId: s.slotId
      });
    }
  }
  for (const entry of buyEntries) {
    if (!entry.unit) continue;
    const existing = receivers.find(r => r.unit.unit_id === entry.unit.unit_id);
    if (existing) {
      for (const nm of (entry.cu.recommended_items || [])) existing.recItems.add(nm);
      existing.role = entry.cu.role || existing.role;
    } else {
      receivers.push({
        unit: entry.unit,
        role: entry.cu.role || "救場核心",
        recItems: new Set(entry.cu.recommended_items || []),
        freeCount: 3,
        slotId: null
      });
    }
  }

  const plan = [];
  for (const entry of poolItems) {
    let bestRec = null;
    for (const rec of receivers) {
      if (rec.freeCount <= 0) continue;
      const inCompRec = rec.recItems.has(entry.item.name) ? 1 : 0;
      const buildMatch = getUnitBuildMatchLevel(entry.item, rec.unit).level;
      const aff = scoreItemForUnit(entry.item, rec.unit).score * 0.04;
      const sc = inCompRec * 120 + buildMatch * 45 + rolePriority(rec.role) * 8 + aff;
      if (!bestRec || sc > bestRec.sc) bestRec = { rec, sc };
    }
    if (bestRec) {
      bestRec.rec.freeCount--;
      plan.push({
        fromLabel: entry.fromLabel,
        item: entry.item,
        toUnit: bestRec.rec.unit,
        toRole: bestRec.rec.role
      });
    }
  }
  return plan;
}

export function scoreCompForDirection(cp, dirKey, boardProfile) {
  const meta = state.maps.compMeta.get(cp.comp_id) || buildCompMeta(cp);
  const totalUnits = Math.max(1, meta.unitEntries.length);

  let overlapWeighted = 0;
  let overlapCount = 0;
  let twoStarMatchCount = 0;
  let keepTankOrTwoStar = 0;

  for (const { cu, unit } of meta.unitEntries) {
    const slot = boardProfile.slotByUnitId.get(unit.unit_id);
    if (!slot) continue;
    overlapCount++;
    const rw = rolePriority(cu.role);
    overlapWeighted += (8 + rw * 2.5 + (slot.star - 1) * 5);
    if (slot.star >= 2 && (cu.target_star === 3 || unit.cost <= 3)) {
      twoStarMatchCount++;
    }
    const r = roleShort(unit.quality);
    if (r === "禦" || r === "戰" || slot.star >= 2) {
      keepTankOrTwoStar += (slot.star >= 2 ? 2 : 1);
    }
  }

  const completionRatio = overlapCount / totalUnits;

  let synProgress = 0;
  for (const [sn, reqCnt] of meta.coreSynMap.entries()) {
    const curCnt = boardProfile.synCounts.get(sn) || 0;
    if (curCnt > 0) {
      synProgress += Math.min(1, curCnt / Math.max(1, reqCnt)) * (reqCnt >= 4 ? 14 : 9);
    }
  }

  let directItemHits = 0;
  let compFamilyHits = 0;
  for (const owned of boardProfile.allOwnedItems) {
    if (meta.itemNames.has(owned.item.name)) {
      directItemHits++;
    } else if (owned.item.category === "初品裝備" && meta.compFamilies.has(owned.item.item_id)) {
      compFamilyHits++;
    } else {
      const craft = getItemCraftComponents(owned.item);
      if (craft.components.some(c => meta.compFamilies.has(c.item_id))) {
        compFamilyHits += 0.5;
      }
    }
  }

  const vecDot = (boardProfile.equipBias.phys * meta.vector.phys)
    + (boardProfile.equipBias.ap * meta.vector.ap)
    + (boardProfile.equipBias.tank * meta.vector.tank);
  const equipVecScore = boardProfile.equipBias.total > 0 ? vecDot * 45 : 0;

  const tags = cp.tags || [];
  const cat = cp.category || cp.archetype || "";

  if (dirKey === "ceiling") {
    return overlapWeighted * 1.4
      + completionRatio * 48
      + synProgress * 1.1
      + directItemHits * 11
      + compFamilyHits * 6
      + equipVecScore * 0.85
      + (tags.includes("高上限吃雞") ? 6 : 0)
      + (cat === "大聯結主軸" ? 2 : 0);
  }

  if (dirKey === "tempo") {
    const lowCostFocus = (cp.target_level <= 7 ? 10 : 4) + (cat === "低費追三流" ? (boardProfile.twoStarLowCount > 0 ? 14 : 6) : (state.sim.team.length <= 5 ? 8 : 2));
    return overlapWeighted * 1.35
      + completionRatio * 44
      + twoStarMatchCount * 22
      + synProgress * 0.9
      + directItemHits * 9
      + compFamilyHits * 5
      + equipVecScore * 0.7
      + lowCostFocus;
  }

  // dirKey === "rescue"
  const sellCount = Math.max(0, state.sim.team.length - overlapCount);
  return directItemHits * 20
    + compFamilyHits * 10
    + equipVecScore * 1.7
    + keepTankOrTwoStar * 15
    + overlapWeighted * 0.95
    + synProgress * 0.7
    - sellCount * 4.5
    + (cat === "逆風救場鎖血" ? 4 : 3);
}

export function computeCompMissingItems(meta, boardProfile) {
  const missingItems = [];
  const seenItemNames = new Set();
  const sortedCoreHolders = meta.unitEntries.slice().sort((a, b) => rolePriority(b.cu.role) - rolePriority(a.cu.role));
  for (const { cu, unit } of sortedCoreHolders) {
    if (cu.role !== "主C" && cu.role !== "主坦" && cu.role !== "副C") continue;
    for (const inm of (cu.recommended_items || [])) {
      if (boardProfile.ownedItemNames.has(inm) || seenItemNames.has(inm)) continue;
      const it = state.maps.itemByName.get(inm);
      if (!it) continue;
      seenItemNames.add(inm);
      missingItems.push({ item: it, unit, role: cu.role, comps: getItemCraftComponents(it).components });
      if (missingItems.length >= 4) break;
    }
    if (missingItems.length >= 4) break;
  }
  return missingItems;
}

export function computeThreeDirections(boardProfile, activeSyns) {
  const comps = state.recommendations.team_comps || [];
  const pickBest = (predicate, dirKey, excludeIds) => {
    const pool = comps.filter(cp => predicate(cp) && !excludeIds.has(cp.comp_id));
    const fallbackPool = pool.length ? pool : comps.filter(cp => !excludeIds.has(cp.comp_id));
    let best = null;
    for (const cp of fallbackPool) {
      const sc = scoreCompForDirection(cp, dirKey, boardProfile);
      if (!best || sc > best.score) best = { comp: cp, score: sc };
    }
    return best;
  };

  const usedIds = new Set();
  const pinnedComp = state.sim.pinnedAdvisorCompId
    ? state.maps.compById.get(state.sim.pinnedAdvisorCompId)
    : null;

  let d1Pick = null;
  if (pinnedComp) {
    d1Pick = {
      comp: pinnedComp,
      score: scoreCompForDirection(pinnedComp, "ceiling", boardProfile),
      isPinned: true
    };
    usedIds.add(pinnedComp.comp_id);
  } else {
    d1Pick = pickBest(
      cp => cp.category === "大聯結主軸" || cp.category === "小聯結拼多多",
      "ceiling",
      usedIds
    );
    if (d1Pick) usedIds.add(d1Pick.comp.comp_id);
  }

  const d2Pick = pickBest(
    cp => cp.category === "低費追三流" || cp.category === "前期打工體系",
    "tempo",
    usedIds
  );
  if (d2Pick) usedIds.add(d2Pick.comp.comp_id);

  const d3Pick = pickBest(
    cp => cp.category === "逆風救場鎖血" || cp.category === "中期完全重洗",
    "rescue",
    usedIds
  );

  const enrichCeiling = (pick) => {
    if (!pick) return null;
    const cp = pick.comp;
    const meta = state.maps.compMeta.get(cp.comp_id) || buildCompMeta(cp);
    const ownedInComp = meta.unitEntries.filter(e => boardProfile.boardUnitIds.has(e.unit.unit_id));
    const missingEntries = meta.unitEntries
      .filter(e => !boardProfile.boardUnitIds.has(e.unit.unit_id))
      .sort((a, b) => rolePriority(b.cu.role) - rolePriority(a.cu.role) || b.unit.cost - a.unit.cost);

    const topMissing = missingEntries.slice(0, 3);
    const unlockedSyns = computeSynergyUnlocksForAddedUnits(
      boardProfile.boardUnitIds,
      topMissing.map(e => e.unit.unit_id),
      activeSyns
    );

    const missingItems = computeCompMissingItems(meta, boardProfile);

    return {
      comp: cp,
      isPinned: !!pick.isPinned,
      ownedCount: ownedInComp.length,
      totalCount: meta.unitEntries.length,
      missingEntries,
      topMissing,
      unlockedSyns,
      missingItems
    };
  };

  const enrichTempo = (pick) => {
    if (!pick) return null;
    const cp = pick.comp;
    const meta = state.maps.compMeta.get(cp.comp_id) || buildCompMeta(cp);
    const ownedInComp = meta.unitEntries.filter(e => boardProfile.boardUnitIds.has(e.unit.unit_id));
    const missingEntries = meta.unitEntries
      .filter(e => !boardProfile.boardUnitIds.has(e.unit.unit_id))
      .sort((a, b) => rolePriority(b.cu.role) - rolePriority(a.cu.role) || a.unit.cost - b.unit.cost);

    const timingStr = String(cp.reroll_timing || "");
    const lvlMatch = timingStr.match(/([4-8](?:\s*[-至到]\s*[5-8])?\s*(?:人口|等))/);
    const rerollLevelSummary = lvlMatch
      ? `停在 ${lvlMatch[1]} 慢 D 搜牌`
      : `建議停在 ${cp.target_level || 6} 人口節奏搜牌`;

    const threeStarTargets = meta.unitEntries
      .filter(({ cu, unit }) => unit.cost <= 3 && (cu.target_star === 3 || cu.role === "主C" || cu.role === "主坦" || cu.role === "副C"))
      .map(({ cu, unit }) => {
        const slot = boardProfile.slotByUnitId.get(unit.unit_id);
        return {
          unit,
          role: cu.role,
          onBoardStar: slot ? slot.star : 0,
          explicitThree: cu.target_star === 3
        };
      })
      .sort((a, b) => (b.onBoardStar >= 2 ? 1 : 0) - (a.onBoardStar >= 2 ? 1 : 0) || (b.explicitThree ? 1 : 0) - (a.explicitThree ? 1 : 0) || a.unit.cost - b.unit.cost)
      .slice(0, 4);

    const twoUnitSplashes = computeTwoUnitSplashes(boardProfile, cp);

    return {
      comp: cp,
      ownedCount: ownedInComp.length,
      totalCount: meta.unitEntries.length,
      missingEntries,
      rerollLevelSummary,
      rerollTimingFull: timingStr,
      threeStarTargets,
      twoUnitSplashes
    };
  };

  const enrichRescue = (pick) => {
    if (!pick) return null;
    const cp = pick.comp;
    const meta = state.maps.compMeta.get(cp.comp_id) || buildCompMeta(cp);
    const keepSlots = state.sim.team.filter(s => meta.unitIds.has(s.unit_id));
    const sellSlots = state.sim.team.filter(s => !meta.unitIds.has(s.unit_id));
    const buyEntries = meta.unitEntries
      .filter(e => !boardProfile.boardUnitIds.has(e.unit.unit_id))
      .sort((a, b) => rolePriority(b.cu.role) - rolePriority(a.cu.role) || b.unit.cost - a.unit.cost);

    const itemTransfers = computePivotItemReassign(keepSlots, sellSlots, buyEntries, state.sim.benchItems);

    return {
      comp: cp,
      ownedCount: keepSlots.length,
      totalCount: meta.unitEntries.length,
      keepSlots,
      sellSlots,
      buyEntries,
      itemTransfers
    };
  };

  return {
    ceiling: enrichCeiling(d1Pick),
    tempo: enrichTempo(d2Pick),
    rescue: enrichRescue(d3Pick)
  };
}

export function executeAdvisorReequip(slotIdA, idxA, slotIdB, idxB) {
  const slotA = state.sim.team.find(s => s.slotId === slotIdA);
  const slotB = state.sim.team.find(s => s.slotId === slotIdB);
  if (!slotA || !slotB) return;
  const itemIdX = slotA.items[idxA];
  if (!itemIdX) return;
  const itemX = state.maps.itemById.get(itemIdX);
  const unitB = state.maps.unitById.get(slotB.unit_id);
  const embSyn = getItemGrantedSynergy(itemX);
  if (embSyn && unitB && ((unitB.synergies || []).includes(embSyn) || slotB.items.some(id => id && getItemGrantedSynergy(state.maps.itemById.get(id)) === embSyn))) {
    showToast(`提示：「${unitB.name}」已擁有【${embSyn}】聯結，禁止換入衝突代面！`, "error");
    return;
  }

  let targetIdxB = (Number.isInteger(idxB) && idxB >= 0 && idxB < 3) ? idxB : slotB.items.findIndex(x => !x);
  if (targetIdxB === -1) {
    const compIdx = slotB.items.findIndex(id => {
      const it = id ? state.maps.itemById.get(id) : null;
      return it && it.category === "初品裝備";
    });
    if (compIdx >= 0) {
      targetIdxB = compIdx;
    } else if (unitB) {
      let worstIdx = 0;
      let worstScore = Infinity;
      for (let i = 0; i < 3; i++) {
        const it = slotB.items[i] ? state.maps.itemById.get(slotB.items[i]) : null;
        if (!it) { worstIdx = i; break; }
        const sc = scoreItemForUnit(it, unitB).score + getUnitBuildMatchLevel(it, unitB).level * 200;
        if (sc < worstScore) { worstScore = sc; worstIdx = i; }
      }
      targetIdxB = worstIdx;
    } else {
      targetIdxB = 2;
    }
  }

  saveAdvisorSnapshot("一鍵換裝");
  const itemIdY = slotB.items[targetIdxB] || null;
  const itemY = itemIdY ? state.maps.itemById.get(itemIdY) : null;
  slotB.items[targetIdxB] = itemIdX;
  slotA.items[idxA] = itemIdY;
  state.sim.selectedSlotId = slotB.slotId;
  advisorHooks.renderSimulator();
  showToast(
    itemY
      ? `已將【${itemX ? itemX.name : "裝備"}】換給「${unitB ? unitB.name : "目標弈子"}」（並對調【${itemY.name}】）！`
      : `已將【${itemX ? itemX.name : "裝備"}】換裝至「${unitB ? unitB.name : "目標弈子"}」！`,
    "success"
  );
}

export function executeAdvisorCraft(sourceType, sourceSlotId, srcIdx, targetSlotId, targetItemId, partnerCompId) {
  const targetItem = state.maps.itemById.get(targetItemId);
  if (!targetItem) return;
  saveAdvisorSnapshot(`合成【${targetItem.name}】`);

  let clearedSlot = null;
  let clearedIdx = -1;

  if (sourceType === "slot") {
    const srcSlot = state.sim.team.find(s => s.slotId === sourceSlotId);
    if (srcSlot && srcIdx >= 0 && srcIdx < 3) {
      srcSlot.items[srcIdx] = null;
      clearedSlot = srcSlot;
      clearedIdx = srcIdx;
    }
  } else if (sourceType === "bench") {
    if (srcIdx >= 0 && srcIdx < state.sim.benchItems.length) {
      state.sim.benchItems.splice(srcIdx, 1);
    }
  }

  if (partnerCompId) {
    const bIdx = (state.sim.benchItems || []).indexOf(partnerCompId);
    if (bIdx >= 0) {
      state.sim.benchItems.splice(bIdx, 1);
    } else {
      for (const s of state.sim.team) {
        const si = s.items.findIndex((id, k) => id === partnerCompId && !(clearedSlot && s.slotId === clearedSlot.slotId && k === clearedIdx));
        if (si >= 0) {
          s.items[si] = null;
          break;
        }
      }
    }
  }

  const dstSlot = state.sim.team.find(s => s.slotId === targetSlotId)
    || clearedSlot
    || state.sim.team.find(s => s.items.some(x => !x))
    || state.sim.team[0];

  if (dstSlot) {
    let putIdx = (clearedSlot && dstSlot.slotId === clearedSlot.slotId && clearedIdx >= 0 && !dstSlot.items[clearedIdx])
      ? clearedIdx
      : dstSlot.items.findIndex(x => !x);
    if (putIdx === -1) {
      const compIdx = dstSlot.items.findIndex(id => {
        const it = id ? state.maps.itemById.get(id) : null;
        return it && it.category === "初品裝備";
      });
      putIdx = compIdx >= 0 ? compIdx : 2;
    }
    dstSlot.items[putIdx] = targetItemId;
    state.sim.selectedSlotId = dstSlot.slotId;
  }

  const dstUnit = dstSlot ? state.maps.unitById.get(dstSlot.unit_id) : null;
  advisorHooks.renderSimulator();
  showToast(`已一鍵合成並為「${dstUnit ? dstUnit.name : "目標弈子"}」裝備【${targetItem.name}】！`, "success");
}

export function executeAdvisorEquipNow(slotId, itemId) {
  const slot = state.sim.team.find(s => s.slotId === slotId);
  const item = state.maps.itemById.get(itemId);
  if (!slot || !item) return;
  const unit = state.maps.unitById.get(slot.unit_id);
  const embSyn = getItemGrantedSynergy(item);
  if (embSyn && unit && ((unit.synergies || []).includes(embSyn) || slot.items.some(id => id && getItemGrantedSynergy(state.maps.itemById.get(id)) === embSyn))) {
    showToast(`提示：「${unit.name}」已擁有【${embSyn}】聯結，禁止穿戴衝突代面！`, "error");
    return;
  }

  saveAdvisorSnapshot(`一鍵穿戴【${item.name}】`);
  let putIdx = slot.items.findIndex(x => !x);
  if (putIdx === -1) {
    const compIdx = slot.items.findIndex(id => {
      const it = id ? state.maps.itemById.get(id) : null;
      return it && it.category === "初品裝備";
    });
    putIdx = compIdx >= 0 ? compIdx : 2;
  }
  slot.items[putIdx] = itemId;
  state.sim.selectedSlotId = slot.slotId;

  advisorHooks.renderSimulator();
  showToast(`已為「${unit ? unit.name : "目標弈子"}」一鍵穿戴【${item.name}】！`, "success");
}

function tryEquipMissingItemToBoard(unitId, item) {
  const unit = state.maps.unitById.get(unitId);
  if (!unit || !item) return { ok: false, reason: "invalid", unit };

  const matchingSlots = state.sim.team
    .filter(s => s.unit_id === unitId)
    .sort((a, b) => (b.star || 1) - (a.star || 1));
  if (matchingSlots.length === 0) {
    return { ok: false, reason: "not_on_board", unit };
  }

  const targetSlot = matchingSlots.find(s => s.items.some(x => !x));
  if (!targetSlot) {
    return { ok: false, reason: "full", unit };
  }

  const embSyn = getItemGrantedSynergy(item);
  if (embSyn && ((unit.synergies || []).includes(embSyn) || targetSlot.items.some(id => id && getItemGrantedSynergy(state.maps.itemById.get(id)) === embSyn))) {
    return { ok: false, reason: "emblem_conflict", unit, embSyn };
  }

  const emptyIdx = targetSlot.items.findIndex(x => !x);
  if (emptyIdx === -1) {
    return { ok: false, reason: "full", unit };
  }

  targetSlot.items[emptyIdx] = item.item_id;

  // Consume one matching loose component from bench if available so held-components stays in sync
  let consumedCompName = "";
  if (item.category === "成品裝備" && Array.isArray(state.sim.benchItems) && state.sim.benchItems.length > 0) {
    const reqComps = getItemCraftComponents(item).components;
    for (const c of reqComps) {
      const bIdx = state.sim.benchItems.indexOf(c.item_id);
      if (bIdx >= 0) {
        state.sim.benchItems.splice(bIdx, 1);
        consumedCompName = c.name;
        break;
      }
    }
  }

  return { ok: true, slot: targetSlot, unit, consumedCompName };
}

export function executeAdvisorEquipMissing(unitId, itemId) {
  const unit = state.maps.unitById.get(unitId);
  const item = state.maps.itemById.get(itemId);
  if (!unit || !item) return;

  const preTeam = deepClone(state.sim.team);
  const preBench = [...(state.sim.benchItems || [])];
  const preSummonPlacements = deepClone(state.sim.summonPlacements || {});
  const preDismissedSummons = [...(state.sim.dismissedSummons || [])];
  const prePinned = state.sim.pinnedAdvisorCompId || null;
  const preLineupName = state.sim.lineupName;

  const res = tryEquipMissingItemToBoard(unitId, item);
  if (!res.ok) {
    if (res.reason === "not_on_board") {
      showToast(`場上尚未部署「${unit.name}」，請先點擊缺陣弈子或「一鍵補齊」再裝備【${item.name}】！`, "error");
    } else if (res.reason === "full") {
      showToast(`「${unit.name}」裝備欄已滿 (3/3)，不可突破單弈子裝備上限，請先卸下或調整裝備！`, "error");
    } else if (res.reason === "emblem_conflict") {
      showToast(`「${unit.name}」已擁有【${res.embSyn}】聯結，禁止穿戴衝突代面！`, "error");
    }
    return;
  }

  state.sim.lastAdvisorSnapshot = {
    team: preTeam,
    summonPlacements: preSummonPlacements,
    dismissedSummons: preDismissedSummons,
    pinnedAdvisorCompId: prePinned,
    benchItems: preBench,
    lineupName: preLineupName,
    label: `一鍵裝備【${item.name}】`
  };
  state.sim.selectedSlotId = res.slot.slotId;
  advisorHooks.renderSimulator();
  const benchNote = res.consumedCompName ? `（已自動消耗手頭散件【${res.consumedCompName}】）` : "";
  showToast(`已為「${unit.name}」一鍵裝備【${item.name}】${benchNote}！`, "success");
}

export function executeAdvisorEquipAllMissing(compId) {
  const cp = state.maps.compById.get(compId);
  if (!cp) return;
  const activeSyns = computeActiveSynergies();
  const boardProfile = analyzeBoardProfile(activeSyns);
  const meta = state.maps.compMeta.get(cp.comp_id) || buildCompMeta(cp);
  const missingItems = computeCompMissingItems(meta, boardProfile);
  if (missingItems.length === 0) {
    showToast("目前核心缺裝已全數具備。", "success");
    return;
  }

  const preSnap = {
    team: deepClone(state.sim.team),
    summonPlacements: deepClone(state.sim.summonPlacements || {}),
    dismissedSummons: [...(state.sim.dismissedSummons || [])],
    pinnedAdvisorCompId: state.sim.pinnedAdvisorCompId || null,
    benchItems: [...(state.sim.benchItems || [])],
    lineupName: state.sim.lineupName,
    label: ""
  };

  let equippedCount = 0;
  let lastSlotId = null;
  const consumedComps = [];
  const fullUnits = new Set();
  const notOnBoardUnits = new Set();
  const conflictItems = new Set();

  for (const m of missingItems) {
    const res = tryEquipMissingItemToBoard(m.unit.unit_id, m.item);
    if (res.ok) {
      equippedCount++;
      lastSlotId = res.slot.slotId;
      if (res.consumedCompName) consumedComps.push(res.consumedCompName);
    } else if (res.reason === "full") {
      fullUnits.add(m.unit.name);
    } else if (res.reason === "not_on_board") {
      notOnBoardUnits.add(m.unit.name);
    } else if (res.reason === "emblem_conflict") {
      conflictItems.add(m.item.name);
    }
  }

  if (equippedCount === 0) {
    const reasons = [];
    if (fullUnits.size) reasons.push(`裝備欄已滿 (3/3)：${Array.from(fullUnits).join("、")}`);
    if (notOnBoardUnits.size) reasons.push(`尚未上陣：${Array.from(notOnBoardUnits).join("、")}`);
    if (conflictItems.size) reasons.push(`代面衝突：${Array.from(conflictItems).join("、")}`);
    showToast(`無法全部一鍵裝備（${reasons.join("；") || "無可穿戴目標"}）！`, "error");
    return;
  }

  preSnap.label = `全部一鍵裝備（${equippedCount} 件）`;
  state.sim.lastAdvisorSnapshot = preSnap;
  if (lastSlotId) state.sim.selectedSlotId = lastSlotId;
  advisorHooks.renderSimulator();

  const notes = [];
  if (consumedComps.length) notes.push(`消耗手頭散件：${consumedComps.join("、")}`);
  if (fullUnits.size) notes.push(`${Array.from(fullUnits).join("、")} 裝備欄已滿 (3/3) 未替換`);
  if (notOnBoardUnits.size) notes.push(`${Array.from(notOnBoardUnits).join("、")} 尚未上陣`);
  showToast(`已一鍵裝備 ${equippedCount} 件核心裝備${notes.length ? `（${notes.join("；")}）` : ""}！`, "success");
}

export function fillMissingUnitsForComp(compId) {
  const cp = state.maps.compById.get(compId);
  if (!cp) return;
  const meta = state.maps.compMeta.get(compId) || buildCompMeta(cp);
  const currentIds = new Set(state.sim.team.map(s => s.unit_id));

  const missing = meta.unitEntries
    .filter(e => !currentIds.has(e.unit.unit_id))
    .sort((a, b) => rolePriority(b.cu.role) - rolePriority(a.cu.role) || b.unit.cost - a.unit.cost);

  if (missing.length === 0) {
    showToast(`「${cp.title}」陣容弈子已全數在場上！`, "success");
    return;
  }

  const pop = computePopulationState();
  const availablePop = pop.maxCap - pop.current;
  if (availablePop <= 0) {
    showToast(`棋盤人口已達上限 (${pop.current}/${pop.maxCap})，請先移出部分弈子或提升人口上限再補齊。`, "error");
    return;
  }

  saveAdvisorSnapshot(`補齊【${cp.title}】`);
  let addedCount = 0;
  let focusSlotId = null;

  for (const { cu, unit } of missing) {
    const curPop = computePopulationState();
    if (curPop.current >= curPop.maxCap) break;
    if (!getUnitCopyLimitState(unit.unit_id).canAdd) continue;
    const pos = findEmptyHexForUnit(unit);
    if (!pos) break;
    const newSlot = {
      slotId: "slot_" + (state.sim.nextSlotSeq++),
      unit_id: unit.unit_id,
      star: cu.target_star || (unit.cost <= 2 ? 2 : 2),
      row: pos.row,
      col: pos.col,
      items: [null, null, null]
    };
    state.sim.team.push(newSlot);
    addedCount++;
    if (cu.role === "主C" || !focusSlotId) focusSlotId = newSlot.slotId;
  }

  if (focusSlotId) state.sim.selectedSlotId = focusSlotId;
  if (state.sim.lineupName === "自訂陣容" || !state.sim.lineupName) {
    state.sim.lineupName = cp.title;
    const titleInput = document.getElementById("simLineupName");
    if (titleInput) titleInput.value = cp.title;
  }

  advisorHooks.renderSimulator();
  showToast(`已補齊 ${addedCount} 名缺陣弈子至棋盤，即時面板與聯結已更新！`, "success");
}

export function executeAdvisorPivot(compId) {
  const cp = state.maps.compById.get(compId);
  if (!cp) return;
  const meta = state.maps.compMeta.get(compId) || buildCompMeta(cp);

  saveAdvisorSnapshot(`轉陣【${cp.title}】`);

  const keepSlots = state.sim.team.filter(s => meta.unitIds.has(s.unit_id));
  const sellSlots = state.sim.team.filter(s => !meta.unitIds.has(s.unit_id));
  const buyEntries = meta.unitEntries
    .filter(e => !keepSlots.some(k => k.unit_id === e.unit.unit_id))
    .sort((a, b) => rolePriority(b.cu.role) - rolePriority(a.cu.role) || b.unit.cost - a.unit.cost);

  const plan = computePivotItemReassign(keepSlots, sellSlots, buyEntries, state.sim.benchItems);

  state.sim.team = keepSlots;
  let addedCount = 0;
  let focusSlotId = keepSlots.length ? keepSlots[0].slotId : null;

  for (const { cu, unit } of buyEntries) {
    const curPop = computePopulationState();
    if (curPop.current >= curPop.maxCap) break;
    if (!getUnitCopyLimitState(unit.unit_id).canAdd) continue;
    const pos = findEmptyHexForUnit(unit);
    if (!pos) break;
    const newSlot = {
      slotId: "slot_" + (state.sim.nextSlotSeq++),
      unit_id: unit.unit_id,
      star: cu.target_star || 2,
      row: pos.row,
      col: pos.col,
      items: [null, null, null]
    };
    state.sim.team.push(newSlot);
    addedCount++;
    if (cu.role === "主C" || !focusSlotId) focusSlotId = newSlot.slotId;
  }

  const consumedBenchIds = [];
  for (const tr of plan) {
    const dstSlot = state.sim.team.find(s => s.unit_id === tr.toUnit.unit_id && s.items.some(x => !x));
    if (!dstSlot) continue;
    const freeIdx = dstSlot.items.findIndex(x => !x);
    if (freeIdx >= 0) {
      dstSlot.items[freeIdx] = tr.item.item_id;
      if (tr.fromLabel === "備戰散件") consumedBenchIds.push(tr.item.item_id);
    }
  }
  for (const cid of consumedBenchIds) {
    const idx = state.sim.benchItems.indexOf(cid);
    if (idx >= 0) state.sim.benchItems.splice(idx, 1);
  }

  state.sim.lineupName = cp.title;
  const titleInput = document.getElementById("simLineupName");
  if (titleInput) titleInput.value = cp.title;
  state.sim.selectedSlotId = focusSlotId;

  advisorHooks.renderSimulator();
  showToast(`一鍵轉陣完成：保留 ${keepSlots.length} 張、賣出 ${sellSlots.length} 張、換入 ${addedCount} 張救場卡！`, "success");
}

export function toggleAdvisorPin(compId) {
  if (!compId) return;
  const cp = state.maps.compById.get(compId);
  if (!cp) return;
  if (state.sim.pinnedAdvisorCompId === compId) {
    state.sim.pinnedAdvisorCompId = null;
    advisorHooks.renderSimulator();
    showToast(`已解除追蹤【${cp.title}】，恢復動態推薦排序。`);
  } else {
    state.sim.pinnedAdvisorCompId = compId;
    advisorHooks.renderSimulator();
    showToast(`已鎖定追蹤【${cp.title}】，補齊缺口弈子時將維持置頂不跳走！`, "success");
  }
}

export function loadAdvisorDemoPreset(presetKey) {
  saveAdvisorSnapshot("載入實戰範例");
  state.sim.team = [];
  state.sim.summonPlacements = {};
  state.sim.dismissedSummons = [];
  state.sim.pinnedAdvisorCompId = null;
  state.sim.benchItems = [];

  const addDemoUnit = (uid, star, row, col, itemNames) => {
    const u = state.maps.unitById.get(uid);
    if (!u) return;
    const eq = [null, null, null];
    (itemNames || []).slice(0, 3).forEach((nm, i) => {
      const it = state.maps.itemByName.get(nm);
      if (it) eq[i] = it.item_id;
    });
    state.sim.team.push({
      slotId: "slot_" + (state.sim.nextSlotSeq++),
      unit_id: u.unit_id,
      star: star || 2,
      row, col,
      items: eq
    });
  };

  if (presetKey === "demo_phys") {
    addDemoUnit("unit_020", 2, 0, 3, ["滿月玦", "千山甲"]);
    addDemoUnit("unit_006", 2, 0, 2, ["鐵衣冑"]);
    addDemoUnit("unit_022", 1, 2, 2, []);
    addDemoUnit("unit_042", 1, 3, 4, ["乘風腕"]);
    const comp = state.maps.itemByName.get("貫星玦");
    if (comp) state.sim.benchItems.push(comp.item_id);
    state.sim.lineupName = "實戰範例：前期換裝與轉陣";
  } else {
    addDemoUnit("unit_002", 2, 0, 3, ["洗劍佩", "冷月玦"]);
    addDemoUnit("unit_003", 2, 0, 2, ["千山甲"]);
    addDemoUnit("unit_013", 1, 3, 2, []);
    addDemoUnit("unit_022", 2, 1, 4, ["暗雪佩"]);
    state.sim.lineupName = "實戰範例：逆風法裝救場";
  }

  const titleInput = document.getElementById("simLineupName");
  if (titleInput) titleInput.value = state.sim.lineupName;
  state.sim.selectedSlotId = state.sim.team.length ? state.sim.team[0].slotId : null;
  advisorHooks.renderSimulator();
  showToast("已載入實戰推演範例，右側軍師已即時生成優化與三向決策！", "success");
}

export function renderAdvisorUnitChip(u, extraClass, tagText, clickableAdd, compId) {
  if (!u) return "";
  const dis = getUnitDisambig(u);
  const compAttr = compId ? ` data-advisor-comp-id="${escapeHtml(compId)}"` : "";
  const attr = clickableAdd ? `data-advisor-add-unit="${escapeHtml(u.unit_id)}"${compAttr} title="點擊立即部署 ${escapeHtml(u.name)} 至棋盤並鎖定追蹤此陣容"` : "";
  return `
    <span class="advisor-unit-chip ${escapeHtml(extraClass || "")}" ${attr}>
      ${renderUnitIcon(u, "mini")}
      <span class="adv-uname" style="font-weight:700;">${escapeHtml(u.name)}${dis ? `<span style="opacity:0.8;font-size:10px;">(${escapeHtml(roleShort(u.quality))})</span>` : ""}</span>
      ${tagText ? `<span class="muted-note" style="font-size:10px;">${escapeHtml(tagText)}</span>` : ""}
    </span>`;
}

export function renderTacticalAdvisor(activeSyns, computedSlots) {
  const panel = document.getElementById("simAdvisorPanel");
  const body = document.getElementById("simAdvisorBody");
  const biasPill = document.getElementById("advisorBiasPill");
  const summarySub = document.getElementById("advisorSummarySub");
  const undoBtn = document.getElementById("btnAdvisorUndo");
  const toggleBtn = document.getElementById("btnAdvisorToggle");
  if (!panel || !body) return;

  panel.classList.toggle("collapsed", !!state.sim.advisorCollapsed);
  if (toggleBtn) toggleBtn.textContent = state.sim.advisorCollapsed ? "展開 ▴" : "收合 ▾";
  if (undoBtn) {
    if (state.sim.lastAdvisorSnapshot) {
      undoBtn.style.display = "inline-flex";
      undoBtn.title = `還原「${state.sim.lastAdvisorSnapshot.label}」前的狀態`;
    } else {
      undoBtn.style.display = "none";
    }
  }

  const boardProfile = analyzeBoardProfile(activeSyns);
  if (biasPill) {
    biasPill.textContent = boardProfile.equipBias.total > 0 ? boardProfile.equipBias.label : (state.sim.team.length ? "待配裝備" : "即時監控");
  }

  const dirs = computeThreeDirections(boardProfile, activeSyns);
  state.sim.lastTopAdvisorCompId = dirs.ceiling ? dirs.ceiling.comp.comp_id : null;
  state.sim.lastTopAdvisorMissingIds = dirs.ceiling ? dirs.ceiling.missingEntries.map(e => e.unit.unit_id) : [];
  const topComp = dirs.ceiling ? dirs.ceiling.comp : null;
  const reequipList = computeReequipSuggestions(activeSyns, computedSlots);
  const snipeList = computeComponentSniping(boardProfile, topComp);
  const pop = computePopulationState(activeSyns);

  if (summarySub) {
    const alertCnt = reequipList.length + snipeList.length;
    if (!state.loading.recsLoaded && state.loading.recsLoading) {
      summarySub.textContent = "正在背景載入 100 套實戰陣容與軍師路線資料...";
    } else {
      summarySub.textContent = state.sim.team.length
        ? `場上 ${pop.current}/${pop.maxCap} 人 · ${alertCnt} 項雷達提示 · 3 條實戰路線已同步`
        : "點選棋盤弈子或下方備戰散件，即刻自動演算建議";
    }
  }

  // 1. Loose Component Bench Bar (6 base components)
  const compItems = state.items.filter(it => it.category === "初品裝備");
  const benchCounts = new Map();
  for (const iid of (state.sim.benchItems || [])) {
    benchCounts.set(iid, (benchCounts.get(iid) || 0) + 1);
  }

  const benchBarHtml = `
    <div class="advisor-bench-bar">
      <div class="advisor-bench-head">
        <span>備戰席散件（點擊加入手頭散件）</span>
        ${state.sim.benchItems.length ? `<button class="btn btn-xs" id="btnClearBenchItems" type="button" style="padding:1px 6px;font-size:10.5px;">清空 (${state.sim.benchItems.length})</button>` : '<span class="muted-note" style="font-size:10.5px;">納入合成/路線演算</span>'}
      </div>
      <div class="advisor-bench-grid">
        ${compItems.map(it => {
          const cnt = benchCounts.get(it.item_id) || 0;
          return `
            <button class="bench-comp-btn ${cnt > 0 ? "has-owned" : ""}" data-bench-add="${escapeHtml(it.item_id)}" data-tip-item="${escapeHtml(it.item_id)}" type="button">
              ${renderItemIcon(it, "xs")}
              <span style="max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(it.name)}</span>
              ${cnt > 0 ? `<span class="bench-cnt num">${cnt}</span>` : ""}
            </button>`;
        }).join("")}
      </div>
      ${state.sim.benchItems.length ? `
        <div class="bench-owned-strip">
          <span class="muted-note" style="font-size:10.5px;">手頭散件：</span>
          ${state.sim.benchItems.map((iid, idx) => {
            const it = state.maps.itemById.get(iid);
            if (!it) return "";
            return `
              <span class="bench-owned-chip" data-tip-item="${escapeHtml(it.item_id)}">
                ${renderItemIcon(it, "xs")}
                <span>${escapeHtml(it.name)}</span>
                <button class="bench-owned-x" data-bench-remove="${idx}" type="button" title="移除此散件">✕</button>
              </span>`;
          }).join("")}
        </div>` : ""}
    </div>`;

  // 2. Top Equipment Optimization & Crafting Radar
  const radarAlertsHtml = [];

  for (const r of reequipList) {
    const deltaParts = [];
    if (r.emblemFixGain > 0) deltaParts.push('<span class="stat-pill gold" style="font-size:10px;">★ 修正重複代面</span>');
    if (r.exclGain > 0) deltaParts.push('<span class="stat-pill gold" style="font-size:10px;">★ 觸發專屬</span>');
    if (r.buildNameB) deltaParts.push(`<span class="stat-pill" style="font-size:10px;">契合【${escapeHtml(r.buildNameB)}】</span>`);
    if (Math.round(r.deltaDps) !== 0) {
      const neg = r.deltaDps < 0;
      deltaParts.push(`<span class="stat-pill ${neg ? "neg" : ""}" style="font-size:10px;">總DPS ${r.deltaDps > 0 ? "+" : ""}${formatNum(r.deltaDps)}</span>`);
    }
    if (Math.round(r.deltaEhp) !== 0 && Math.abs(r.deltaEhp) >= 100) {
      const neg = r.deltaEhp < 0;
      deltaParts.push(`<span class="stat-pill ${neg ? "neg" : ""}" style="font-size:10px;">總EHP ${r.deltaEhp > 0 ? "+" : ""}${formatNum(r.deltaEhp)}</span>`);
    }

    const swapNote = r.itemY ? `（與【${escapeHtml(r.itemY.name)}】對調）` : "（移入空槽）";
    radarAlertsHtml.push(`
      <div class="radar-alert is-reequip">
        <div>
          <strong style="color:var(--jade-text);">🔄 換裝增值：</strong>建議將【${escapeHtml(formatUnitLabel(r.unitA))}】的
          <strong style="color:var(--gold-bright);" data-tip-item="${escapeHtml(r.itemX.item_id)}" data-tip-unit="${escapeHtml(r.unitB.unit_id)}">【${escapeHtml(r.itemX.name)}】</strong>
          改給【${escapeHtml(formatUnitLabel(r.unitB))}】${swapNote}
        </div>
        <div class="radar-alert-foot">
          <div class="radar-delta-row">${deltaParts.join("")}</div>
          <button class="btn btn-jade btn-xs" data-advisor-reequip="${escapeHtml(r.slotA.slotId)}|${r.idxA}|${escapeHtml(r.slotB.slotId)}|${r.idxB}" type="button">⚡ 一鍵換裝</button>
        </div>
      </div>`);
  }

  for (const s of snipeList) {
    const targetName = s.targetUnit ? formatUnitLabel(s.targetUnit) : "核心弈子";
    const targetSlotId = s.targetSlot ? s.targetSlot.slotId : "";
    if (s.mode === "recipe") {
      const srcSpec = s.owned.source === "slot"
        ? `slot|${s.owned.slot.slotId}|${s.owned.equipIdx}|${targetSlotId}|${s.targetItem.item_id}|${s.snipeComp.item_id}`
        : `bench||${s.owned.benchIdx}|${targetSlotId}|${s.targetItem.item_id}|${s.snipeComp.item_id}`;
      radarAlertsHtml.push(`
        <div class="radar-alert is-snipe">
          <div>
            <strong style="color:var(--sky-text);">🎯 關鍵合成：</strong>${s.canCraftNow
              ? `現有 <strong data-tip-item="${escapeHtml(s.compX.item_id)}">【${escapeHtml(s.compX.name)}】</strong> + <strong style="color:var(--gold-bright);" data-tip-item="${escapeHtml(s.snipeComp.item_id)}">【${escapeHtml(s.snipeComp.name)}】</strong> 可合成 <strong style="color:var(--gold-bright);" data-tip-item="${escapeHtml(s.targetItem.item_id)}" data-tip-unit="${s.targetUnit ? escapeHtml(s.targetUnit.unit_id) : ""}">【${escapeHtml(s.targetItem.name)}】</strong>`
              : `選秀／野怪優先搶 <strong style="color:var(--gold-bright);" data-tip-item="${escapeHtml(s.snipeComp.item_id)}">【${escapeHtml(s.snipeComp.name)}】</strong>，即可與現有 <strong data-tip-item="${escapeHtml(s.compX.item_id)}">【${escapeHtml(s.compX.name)}】</strong> 合成 <strong style="color:var(--gold-bright);" data-tip-item="${escapeHtml(s.targetItem.item_id)}" data-tip-unit="${s.targetUnit ? escapeHtml(s.targetUnit.unit_id) : ""}">【${escapeHtml(s.targetItem.name)}】</strong>`
            } 給【${escapeHtml(targetName)}】
          </div>
          <div class="radar-alert-foot">
            <div class="radar-delta-row">
              ${renderItemIcon(s.compX, "xs")} <span class="muted-note">+</span> ${renderItemIcon(s.snipeComp, "xs")} <span class="muted-note">→</span> ${renderItemIcon(s.targetItem, "xs")}
              ${s.buildName ? `<span class="stat-pill muted" style="font-size:10px;">${escapeHtml(s.buildName)}</span>` : ""}
            </div>
            ${s.targetSlot ? `<button class="btn btn-gold btn-xs" data-advisor-craft="${escapeHtml(srcSpec)}" type="button">✨ 一鍵合成</button>` : ""}
          </div>
        </div>`);
    } else if (s.mode === "family") {
      const partnerId = s.partnerComp ? s.partnerComp.item_id : "";
      const srcSpec = s.owned.source === "slot"
        ? `slot|${s.owned.slot.slotId}|${s.owned.equipIdx}|${targetSlotId}|${s.targetItem.item_id}|${partnerId}`
        : `bench||${s.owned.benchIdx}|${targetSlotId}|${s.targetItem.item_id}|${partnerId}`;
      const pairPrefix = s.partnerComp
        ? `現有 <strong data-tip-item="${escapeHtml(s.compX.item_id)}">【${escapeHtml(s.compX.name)}】</strong> + <strong data-tip-item="${escapeHtml(s.partnerComp.item_id)}">【${escapeHtml(s.partnerComp.name)}】</strong> 可合成`
        : `現有 <strong data-tip-item="${escapeHtml(s.compX.item_id)}">【${escapeHtml(s.compX.name)}】</strong> 可升級合成`;
      const nextLine = s.nextSnipeComp && s.nextSnipeItem
        ? `；後續優先搶 <strong style="color:var(--gold-bright);" data-tip-item="${escapeHtml(s.nextSnipeComp.item_id)}">【${escapeHtml(s.nextSnipeComp.name)}】</strong> 補合成 <strong data-tip-item="${escapeHtml(s.nextSnipeItem.item_id)}">【${escapeHtml(s.nextSnipeItem.name)}】</strong>`
        : "";
      radarAlertsHtml.push(`
        <div class="radar-alert is-snipe">
          <div>
            <strong style="color:var(--sky-text);">🎯 ${s.partnerComp ? "散件一鍵合成" : "散件升級神裝"}：</strong>${pairPrefix}【${escapeHtml(targetName)}】核心
            <strong style="color:var(--gold-bright);" data-tip-item="${escapeHtml(s.targetItem.item_id)}" data-tip-unit="${s.targetUnit ? escapeHtml(s.targetUnit.unit_id) : ""}">【${escapeHtml(s.targetItem.name)}】</strong>${nextLine}
          </div>
          <div class="radar-alert-foot">
            <div class="radar-delta-row">
              ${renderItemIcon(s.compX, "xs")} ${s.partnerComp ? `<span class="muted-note">+</span> ${renderItemIcon(s.partnerComp, "xs")}` : ""} <span class="muted-note">→</span> ${renderItemIcon(s.targetItem, "xs")}
              ${s.buildName ? `<span class="stat-pill muted" style="font-size:10px;">${escapeHtml(s.buildName)}</span>` : ""}
            </div>
            ${s.targetSlot ? `<button class="btn btn-gold btn-xs" data-advisor-craft="${escapeHtml(srcSpec)}" type="button">✨ 一鍵合成</button>` : ""}
          </div>
        </div>`);
    } else if (s.mode === "equip_bis" && s.targetSlot) {
      radarAlertsHtml.push(`
        <div class="radar-alert is-snipe">
          <div>
            <strong style="color:var(--gold-bright);">⚡ 神裝補齊：</strong>為有空槽的【${escapeHtml(targetName)}】補上核心神裝
            <strong style="color:var(--gold-bright);" data-tip-item="${escapeHtml(s.targetItem.item_id)}" data-tip-unit="${s.targetUnit ? escapeHtml(s.targetUnit.unit_id) : ""}">【${escapeHtml(s.targetItem.name)}】</strong>
            ${s.snipeComp ? `<span class="muted-note">（需初品 ${escapeHtml(s.snipeComp.name)}）</span>` : ""}
          </div>
          <div class="radar-alert-foot">
            <div class="radar-delta-row">
              ${renderItemIcon(s.targetItem, "xs")}
              ${s.buildName ? `<span class="stat-pill muted" style="font-size:10px;">${escapeHtml(s.buildName)}</span>` : ""}
            </div>
            <button class="btn btn-gold btn-xs" data-advisor-equip-now="${escapeHtml(s.targetSlot.slotId)}|${escapeHtml(s.targetItem.item_id)}" type="button">⚡ 一鍵穿戴</button>
          </div>
        </div>`);
    }
  }

  const radarHtml = `
    <div class="advisor-radar">
      <div class="advisor-radar-title">
        <span>📡 裝備優化與合成雷達</span>
        <span class="muted-note num" style="font-size:10.5px;">${radarAlertsHtml.length ? radarAlertsHtml.length + " 條建議" : "配置良好"}</span>
      </div>
      ${radarAlertsHtml.length
        ? radarAlertsHtml.join("")
        : `<div class="muted-note" style="font-size:11.5px;">${state.sim.team.length < 2 && !state.sim.benchItems.length ? "放置 2 名以上弈子並配戴裝備／散件，將自動偵測最佳換裝與散件合成路線。" : "目前場上裝備分配合理，尚無急需互換的裝備。"}</div>`}
    </div>`;

  const emptyGuideHtml = state.sim.team.length === 0 ? `
    <div class="advisor-empty-hero">
      <div style="font-weight:700;color:var(--gold-bright);">💡 實戰軍師已就緒（無需按鈕・即時聯動）</div>
      <div>直接在左側棋盤放置目前抽到的弈子與裝備（或點擊上方「備戰席散件」），下方 3 張實戰路線將即時為你演算下一步。也可先載入情境快速體驗：</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="btn btn-gold btn-xs" data-advisor-preset="demo_phys" type="button">⚔ 載入範例：物理打工＋錯位裝備</button>
        <button class="btn btn-jade btn-xs" data-advisor-preset="demo_pivot" type="button">🛡 載入範例：逆風法裝重洗</button>
      </div>
    </div>` : "";

  function renderUnitChipHelper(u, cls, tag, compId) {
    return renderAdvisorUnitChip(u, cls, tag, true, compId);
  }

  // 3. Three Strategic Direction Cards
  const renderCeilingCard = (d1) => {
    if (!d1) return "";
    const cp = d1.comp;
    const isPinned = !!d1.isPinned;
    const pct = Math.round((d1.ownedCount / Math.max(1, d1.totalCount)) * 100);
    const synBreakHtml = d1.unlockedSyns.length
      ? `差 ${d1.topMissing.map(e => `【${escapeHtml(formatUnitLabel(e.unit))}】`).join(" + ")} 即可開出 <strong>${d1.unlockedSyns.map(u => `${u.tierCount} ${escapeHtml(u.name)}`).join(" / ")}</strong>`
      : (d1.missingEntries.length
        ? `補齊關鍵高費卡即可解鎖 <strong>${(cp.core_synergies || []).slice(0, 2).map(s => `${s.count} ${escapeHtml(s.name)}`).join(" + ")}</strong> 完整強度`
        : "核心陣容弈子已全數齊備，可依對手調整站位與三星！");

    const missingUnitsHtml = d1.topMissing.length
      ? d1.topMissing.map(e => renderUnitChipHelper(e.unit, "is-missing", `${e.unit.cost}費·${e.cu.role}`, cp.comp_id)).join("")
      : '<span class="stat-pill" style="font-size:11px;">✓ 本陣容關鍵弈子已齊全</span>';

    const missingItemsHtml = d1.missingItems.length
      ? d1.missingItems.map(m => {
          const matchingSlots = state.sim.team.filter(s => s.unit_id === m.unit.unit_id);
          const hasFreeSlot = matchingSlots.some(s => s.items.some(x => !x));
          const compHintHtml = m.comps.length
            ? m.comps.map(c => (
                boardProfile.ownedCompIds.has(c.item_id)
                  ? `<span style="color:var(--jade-text);font-weight:700;">✓已持有 ${escapeHtml(c.name)}</span>`
                  : `需 ${escapeHtml(c.name)}`
              )).join(" + ")
            : escapeHtml(m.item.category);
          const btnTitle = !matchingSlots.length
            ? `場上尚未部署「${m.unit.name}」，點擊查看說明`
            : (!hasFreeSlot ? `「${m.unit.name}」裝備欄已滿 (3/3)，不可突破上限` : `一鍵為「${m.unit.name}」裝備【${m.item.name}】`);
          return `
            <span class="advisor-item-chip ${matchingSlots.length && !hasFreeSlot ? "is-slot-full" : ""}" data-tip-item="${escapeHtml(m.item.item_id)}" data-tip-unit="${escapeHtml(m.unit.unit_id)}">
              ${renderItemIcon(m.item, "xs")}
              <span class="adv-item-meta"><strong>${escapeHtml(m.item.name)}</strong> <span class="muted-note" style="font-size:10px;">(${escapeHtml(m.unit.name)} · ${compHintHtml})</span></span>
              <button class="btn ${hasFreeSlot ? "btn-jade" : ""} btn-xs advisor-missing-equip-btn ${!hasFreeSlot ? "is-blocked" : ""}" data-advisor-equip-missing="${escapeHtml(m.unit.unit_id)}|${escapeHtml(m.item.item_id)}" type="button" title="${escapeHtml(btnTitle)}">⚡ 一鍵裝備</button>
            </span>`;
        }).join("")
      : '<span class="muted-note" style="font-size:11px;">主C／主坦核心神裝已具備或無急缺。</span>';

    return `
      <article class="advisor-card path-ceiling ${isPinned ? "is-pinned" : ""}" data-advisor-card-idx="0">
        <div class="advisor-card-head">
          <div style="min-width:0;">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:3px;">
              ${isPinned ? '<span class="advisor-pin-badge">📌 跟進中</span>' : '<span class="advisor-dir-tag" style="margin-bottom:0;">👑 方向一：順風上限 / 最佳契合</span>'}
              ${renderSourceBadge(state.recommendations.source_type)}
            </div>
            <h3 class="advisor-comp-name">${escapeHtml(cp.title)}</h3>
            <div class="muted-note" style="font-size:10.5px;margin-top:2px;">${escapeHtml(cp.category)} · 目標 ${escapeHtml(cp.target_level)} 人口</div>
          </div>
          <div class="advisor-progress-wrap num">
            <div style="font-size:12px;font-weight:800;color:var(--gold-bright);">${d1.ownedCount}/${d1.totalCount} 弈子</div>
            <div class="advisor-progress-track"><div class="advisor-progress-fill" style="width:${pct}%;"></div></div>
          </div>
        </div>

        <div>
          <div class="advisor-section-lbl"><span>急需補齊關鍵弈子（點擊單張加入）</span><span class="num">尚缺 ${d1.missingEntries.length}</span></div>
          <div class="advisor-chip-flow">${missingUnitsHtml}</div>
        </div>

        <div class="advisor-callout">${synBreakHtml}</div>

        <div>
          <div class="advisor-section-lbl">
            <span>核心缺裝與所需散件</span>
            ${d1.missingItems.length ? `<button class="btn btn-gold btn-xs" data-advisor-equip-all-missing="${escapeHtml(cp.comp_id)}" type="button" style="padding:2px 7px;font-size:10.5px;">⚡ 全部一鍵裝備</button>` : ""}
          </div>
          <div class="advisor-chip-flow">${missingItemsHtml}</div>
        </div>

        <div class="advisor-card-foot">
          <button class="btn btn-xs advisor-pin-btn ${isPinned ? "is-pinned" : ""}" data-advisor-pin="${escapeHtml(cp.comp_id)}" type="button">
            ${isPinned ? "✕ 解除追蹤" : "📌 追蹤此陣容"}
          </button>
          <button class="btn btn-gold btn-xs" data-advisor-fill="${escapeHtml(cp.comp_id)}" type="button" ${d1.missingEntries.length === 0 ? "disabled" : ""}>
            ⚡ 一鍵補齊缺少的弈子${d1.missingEntries.length ? ` (+${d1.missingEntries.length})` : ""}
          </button>
        </div>
      </article>`;
  };

  const renderTempoCard = (d2) => {
    if (!d2) return "";
    const cp = d2.comp;
    const pct = Math.round((d2.ownedCount / Math.max(1, d2.totalCount)) * 100);

    const threeTargetsHtml = d2.threeStarTargets.length
      ? d2.threeStarTargets.map(t => {
          const cls = t.onBoardStar >= 2 ? "is-reroll-hot" : "is-missing";
          const tag = t.onBoardStar >= 2 ? `${t.onBoardStar}★追★★★` : `${t.unit.cost}費·追3★`;
          return renderUnitChipHelper(t.unit, cls, tag, cp.comp_id);
        }).join("")
      : '<span class="muted-note" style="font-size:11px;">此過渡體系以 2★ 穩血為主，不強制追三。</span>';

    const splashesHtml = d2.twoUnitSplashes.map(sp => {
      const unitTags = sp.units.map(u => renderUnitChipHelper(u, "is-buy", `${u.cost}費`, cp.comp_id)).join("");
      const actionDesc = sp.kind === "complete_pair" ? `補 1 張即開 2 ${sp.syn.name}` : `2 人外掛開 2 ${sp.syn.name}`;
      return `
        <div style="display:flex;flex-direction:column;gap:4px;padding:6px 8px;border-radius:7px;background:var(--surface-inset);border:1px solid var(--border-soft);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;">
            <span style="display:inline-flex;align-items:center;gap:4px;font-weight:700;color:var(--jade-text);">${renderSynIcon(sp.syn, "xs")}${escapeHtml(actionDesc)}</span>
            <span class="muted-note" style="font-size:10px;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(sp.tierDesc)}">${escapeHtml(sp.tierDesc)}</span>
          </div>
          <div class="advisor-chip-flow">${unitTags}</div>
        </div>`;
    }).join("");

    return `
      <article class="advisor-card path-tempo" data-advisor-card-idx="1">
        <div class="advisor-card-head">
          <div style="min-width:0;">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:3px;">
              <span class="advisor-dir-tag" style="margin-bottom:0;">🔥 方向二：低費穩血 / 追三節奏</span>
              ${renderSourceBadge(state.recommendations.source_type)}
            </div>
            <h3 class="advisor-comp-name">${escapeHtml(cp.title)}</h3>
            <div class="muted-note" style="font-size:10.5px;margin-top:2px;">${escapeHtml(cp.category)} · 目標 ${escapeHtml(cp.target_level)} 人口</div>
          </div>
          <div class="advisor-progress-wrap num">
            <div style="font-size:12px;font-weight:800;color:var(--jade-text);">${d2.ownedCount}/${d2.totalCount} 弈子</div>
            <div class="advisor-progress-track"><div class="advisor-progress-fill" style="width:${pct}%;"></div></div>
          </div>
        </div>

        <div class="advisor-callout">
          <strong>⏱ ${escapeHtml(d2.rerollLevelSummary)}</strong>
          ${d2.rerollTimingFull ? `<div class="muted-note" style="font-size:11px;margin-top:2px;">${escapeHtml(d2.rerollTimingFull)}</div>` : ""}
        </div>

        <div>
          <div class="advisor-section-lbl"><span>具追 ★★★ 價值低費核心（1-3費）</span></div>
          <div class="advisor-chip-flow">${threeTargetsHtml}</div>
        </div>

        ${splashesHtml ? `
        <div>
          <div class="advisor-section-lbl"><span>高性價比 2 人小聯結拼圖（點擊加入）</span></div>
          <div style="display:flex;flex-direction:column;gap:5px;">${splashesHtml}</div>
        </div>` : ""}

        <div class="advisor-card-foot">
          <button class="btn btn-xs advisor-pin-btn" data-advisor-pin="${escapeHtml(cp.comp_id)}" type="button">📌 追蹤此陣容</button>
          <button class="btn btn-jade btn-xs" data-advisor-fill="${escapeHtml(cp.comp_id)}" type="button" ${d2.missingEntries.length === 0 ? "disabled" : ""}>
            ⚡ 一鍵補齊缺少的弈子${d2.missingEntries.length ? ` (+${d2.missingEntries.length})` : ""}
          </button>
        </div>
      </article>`;
  };

  const renderRescueCard = (d3) => {
    if (!d3) return "";
    const cp = d3.comp;
    const pct = Math.round((d3.ownedCount / Math.max(1, d3.totalCount)) * 100);
    const pr = cp.pivot_and_rescue || {};

    const sellChips = d3.sellSlots.map(s => {
      const u = state.maps.unitById.get(s.unit_id);
      return renderAdvisorUnitChip(u, "is-sell", `${s.star}★ 賣`, false);
    }).join("");

    const keepChips = d3.keepSlots.map(s => {
      const u = state.maps.unitById.get(s.unit_id);
      return renderAdvisorUnitChip(u, "is-keep", `${s.star}★ 留`, false);
    }).join("");

    const buyChips = d3.buyEntries.slice(0, 5).map(e =>
      renderUnitChipHelper(e.unit, "is-buy", `+${e.cu.role}`, cp.comp_id)
    ).join("");

    const transferHtml = d3.itemTransfers.length
      ? d3.itemTransfers.slice(0, 4).map(tr => `
          <span class="advisor-item-chip" data-tip-item="${escapeHtml(tr.item.item_id)}" data-tip-unit="${escapeHtml(tr.toUnit.unit_id)}">
            ${renderItemIcon(tr.item, "xs")}
            <span><strong>${escapeHtml(tr.item.name)}</strong> → <strong style="color:var(--jade-text);">${escapeHtml(formatUnitLabel(tr.toUnit))}</strong></span>
          </span>`).join("")
      : `<span class="muted-note" style="font-size:11px;">${escapeHtml(pr.key_swap_steps || "保留場上現有坦克與散件，直接重搜救場體系穩住血量。")}</span>`;

    return `
      <article class="advisor-card path-rescue" data-advisor-card-idx="2">
        <div class="advisor-card-head">
          <div style="min-width:0;">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:3px;">
              <span class="advisor-dir-tag" style="margin-bottom:0;">🛡 方向三：逆風救場 / 中期重洗</span>
              ${renderSourceBadge(state.recommendations.source_type)}
            </div>
            <h3 class="advisor-comp-name">${escapeHtml(cp.title)}</h3>
            <div class="muted-note" style="font-size:10.5px;margin-top:2px;">${escapeHtml(cp.category)} · 最少替換保分</div>
          </div>
          <div class="advisor-progress-wrap num">
            <div style="font-size:12px;font-weight:800;color:var(--crimson-text);">留 ${d3.keepSlots.length} / 換 ${d3.sellSlots.length}</div>
            <div class="advisor-progress-track"><div class="advisor-progress-fill" style="width:${pct}%;"></div></div>
          </div>
        </div>

        <div class="advisor-swap-grid">
          ${keepChips ? `<div><span class="muted-note" style="font-size:10.5px;display:block;margin-bottom:3px;">保留骨幹 (${d3.keepSlots.length})：</span><div class="advisor-chip-flow">${keepChips}</div></div>` : ""}
          ${sellChips ? `<div><span class="muted-note" style="font-size:10.5px;display:block;margin-bottom:3px;color:var(--crimson-text);">賣掉打工卡 (${d3.sellSlots.length})：</span><div class="advisor-chip-flow">${sellChips}</div></div>` : ""}
          <div><span class="muted-note" style="font-size:10.5px;display:block;margin-bottom:3px;color:var(--jade-text);">換入救場卡 (${d3.buyEntries.length})：</span><div class="advisor-chip-flow">${buyChips || '<span class="stat-pill" style="font-size:11px;">已齊全</span>'}</div></div>
        </div>

        <div>
          <div class="advisor-section-lbl"><span>裝備重分配方案</span></div>
          <div class="advisor-chip-flow">${transferHtml}</div>
        </div>

        ${pr.trigger_condition ? `<div class="advisor-callout"><strong>救場時機：</strong>${escapeHtml(pr.trigger_condition)}</div>` : ""}

        <div class="advisor-card-foot">
          <button class="btn btn-xs advisor-pin-btn" data-advisor-pin="${escapeHtml(cp.comp_id)}" type="button">📌 追蹤此陣容</button>
          ${d3.sellSlots.length > 0 ? `<button class="btn btn-danger btn-xs" data-advisor-pivot="${escapeHtml(cp.comp_id)}" type="button">🔄 一鍵轉陣＋移裝</button>` : ""}
          <button class="btn btn-gold btn-xs" data-advisor-fill="${escapeHtml(cp.comp_id)}" type="button" ${d3.buyEntries.length === 0 ? "disabled" : ""}>
            ⚡ 一鍵補齊缺少的弈子${d3.buyEntries.length ? ` (+${d3.buyEntries.length})` : ""}
          </button>
        </div>
      </article>`;
  };

  const mobDirTabsHtml = `
    <div class="advisor-mobile-tabs" id="advisorMobTabs">
      <button class="adv-mob-tab ${state.sim.advisorMobileDir === 0 ? "active" : ""}" data-advisor-mob-dir="0" type="button">👑 順風上限</button>
      <button class="adv-mob-tab ${state.sim.advisorMobileDir === 1 ? "active" : ""}" data-advisor-mob-dir="1" type="button">🔥 追三節奏</button>
      <button class="adv-mob-tab ${state.sim.advisorMobileDir === 2 ? "active" : ""}" data-advisor-mob-dir="2" type="button">🛡 逆風救場</button>
    </div>`;

  const pathsBodyHtml = (!state.loading.recsLoaded && state.loading.recsLoading)
    ? '<div class="empty-state" style="padding:20px;">⏳ 正在載入 100 套實戰陣容與配裝資料庫，稍候自動生成三向決策...</div>'
    : [
        renderCeilingCard(dirs.ceiling),
        renderTempoCard(dirs.tempo),
        renderRescueCard(dirs.rescue)
      ].join("");

  body.innerHTML = [
    benchBarHtml,
    radarHtml,
    emptyGuideHtml,
    mobDirTabsHtml,
    '<div class="advisor-paths" id="advisorPathsScroll">',
    pathsBodyHtml,
    '</div>'
  ].join("");
}
