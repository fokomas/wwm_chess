import {
  state,
  ITEM_CATEGORIES,
  MAX_SIM_VARIABLES,
  VAR_TIERS,
  buildItemHoverTitle,
  collectItemStatEntries,
  doesTriggerMatchUnit,
  escapeHtml,
  formatNum,
  formatPct,
  formatStatEntry,
  getUnitDisambig,
  normalizeSearch,
  renderIconMarkup,
  renderItemIcon,
  renderSynIcon,
  renderUnitIcon,
  renderVarIcon,
  roleShort,
  sanitizeUrl,
  showToast,
  valAtStar
} from "./state.js";
import {
  buildSimBoardContext,
  computeActiveSynergies,
  computePopulationState,
  computeSlotStats,
  computeSummonUnits,
  findEmptyHexForUnit,
  getItemGrantedSynergy,
  getItemPopBonus,
  getSelectedSimVariables,
  getSimVariableEffectSummary,
  getUnitCopyLimitState,
  hasSimVariableMath,
  isSimulatorCombatVariable,
  scoreItemForUnit,
  syncSummonPlacements
} from "./calc.js";
import { renderTacticalAdvisor } from "./advisor.js";

function getCurrentPopState() {
  return computePopulationState(computeActiveSynergies());
}

// === Hex Board, Star & Summon Placement Helpers ===
export function getSlotAtHex(row, col) {
  return state.sim.team.find(s => s.row === row && s.col === col) || null;
}

export function getPlacedSummonIdAtHex(row, col) {
  const placements = state.sim.summonPlacements || {};
  for (const [sid, pos] of Object.entries(placements)) {
    if (pos && pos.row === row && pos.col === col) return sid;
  }
  return null;
}

export function setSlotStar(slotId, nextStar) {
  const slot = state.sim.team.find(s => s.slotId === slotId);
  if (!slot) return;
  const clamped = Math.max(1, Math.min(3, Number(nextStar) || 1));
  const u = state.maps.unitById.get(slot.unit_id);

  let mergedCount = 0;
  if (clamped >= 3) {
    const others = state.sim.team.filter(s => s.unit_id === slot.unit_id && s.slotId !== slot.slotId);
    if (others.length > 0) {
      mergedCount = others.length;
      state.sim.team = state.sim.team.filter(s => s.unit_id !== slot.unit_id || s.slotId === slot.slotId);
    }
  }
  slot.star = clamped;
  state.sim.selectedSlotId = slot.slotId;
  renderSimulator();
  if (mergedCount > 0) {
    showToast(`「${u ? u.name : "弈子"}」已升至 3★，已自動合併移除其餘 ${mergedCount} 隻同名弈子（3★ 場上限 1 隻）。`, "success");
  }
}

export function placeUnitAtHex(unitId, row, col) {
  const u = state.maps.unitById.get(unitId);
  if (!u) return false;
  const existingAtTarget = getSlotAtHex(row, col);
  const copyLimit = getUnitCopyLimitState(unitId, existingAtTarget ? existingAtTarget.slotId : null);
  if (!copyLimit.canAdd) {
    showToast(`無法加入「${u.name}」：${copyLimit.reason}`, "error");
    return false;
  }

  if (existingAtTarget) {
    existingAtTarget.unit_id = unitId;
    existingAtTarget.star = 1;
    state.sim.selectedSlotId = existingAtTarget.slotId;
    renderSimulator();
    showToast(`已將 (${row + 1}排${col + 1}列) 替換為「${u.name}」`, "success");
    return true;
  }

  const pop = getCurrentPopState();
  if (pop.current >= pop.maxCap) {
    showToast(`隊伍人口已達上限 (${pop.current}/${pop.maxCap})，請先移除一名弈子或提升人口上限。`, "error");
    return false;
  }

  // If a summon occupies (row, col), relocate it cleanly to another empty hex
  const occupyingSummonId = getPlacedSummonIdAtHex(row, col);
  if (occupyingSummonId && state.sim.summonPlacements) {
    delete state.sim.summonPlacements[occupyingSummonId];
  }

  const newSlot = {
    slotId: "slot_" + (state.sim.nextSlotSeq++),
    unit_id: unitId,
    star: 1,
    row,
    col,
    items: [null, null, null]
  };
  if (!state.sim.pinnedAdvisorCompId && state.sim.lastTopAdvisorCompId && (state.sim.lastTopAdvisorMissingIds || []).includes(unitId)) {
    state.sim.pinnedAdvisorCompId = state.sim.lastTopAdvisorCompId;
  }
  state.sim.team.push(newSlot);
  if (occupyingSummonId) {
    const newPos = findEmptyHexForUnit(null, true);
    if (newPos) state.sim.summonPlacements[occupyingSummonId] = newPos;
  }
  state.sim.selectedSlotId = newSlot.slotId;
  renderSimulator();
  return true;
}

export function moveOrSwapHex(fromSlotId, toRow, toCol) {
  const src = state.sim.team.find(s => s.slotId === fromSlotId);
  if (!src) return;
  if (src.row === toRow && src.col === toCol) return;
  const dst = getSlotAtHex(toRow, toCol);
  if (dst) {
    dst.row = src.row;
    dst.col = src.col;
  } else {
    const dstSummonId = getPlacedSummonIdAtHex(toRow, toCol);
    if (dstSummonId && state.sim.summonPlacements) {
      state.sim.summonPlacements[dstSummonId] = { row: src.row, col: src.col };
    }
  }
  src.row = toRow;
  src.col = toCol;
  state.sim.selectedSlotId = src.slotId;
  renderSimulator();
}

export function moveOrSwapSummonHex(summonId, toRow, toCol) {
  if (!state.sim.summonPlacements || !state.sim.summonPlacements[summonId]) return;
  const srcPos = state.sim.summonPlacements[summonId];
  if (srcPos.row === toRow && srcPos.col === toCol) return;

  const dstUnit = getSlotAtHex(toRow, toCol);
  if (dstUnit) {
    dstUnit.row = srcPos.row;
    dstUnit.col = srcPos.col;
  } else {
    const dstSummonId = getPlacedSummonIdAtHex(toRow, toCol);
    if (dstSummonId && dstSummonId !== summonId) {
      state.sim.summonPlacements[dstSummonId] = { row: srcPos.row, col: srcPos.col };
    }
  }
  state.sim.summonPlacements[summonId] = { row: toRow, col: toCol };
  renderSimulator();
}

export function deploySummonToBoard(summonId) {
  const activeSyns = computeActiveSynergies();
  const computedSlots = state.sim.team.map(slot => ({ slot, calc: computeSlotStats(slot, activeSyns) }));
  const summons = computeSummonUnits(activeSyns, computedSlots);
  const sm = summons.find(s => s.id === summonId);
  if (!sm) return false;
  if (!sm.placeable) {
    showToast(`【${sm.name}】為戰鬥中觸發之不可擺位召喚單位，無法放置於棋盤格上。`, "error");
    return false;
  }
  if (state.sim.summonPlacements && state.sim.summonPlacements[summonId]) {
    return true;
  }
  const pop = computePopulationState(activeSyns);
  if (sm.popCost > 0 && pop.current + sm.popCost > pop.maxCap) {
    showToast(`人口已達上限 (${pop.current}/${pop.maxCap})，無法上陣【${sm.name}】（佔 ${sm.popCost} 人口）！`, "error");
    return false;
  }
  const pos = findEmptyHexForUnit(null, sm.preferFront);
  if (!pos) {
    showToast("棋盤已無空位可擺放召喚單位。", "error");
    return false;
  }
  if (!state.sim.summonPlacements) state.sim.summonPlacements = {};
  state.sim.summonPlacements[summonId] = pos;
  state.sim.dismissedSummons = (state.sim.dismissedSummons || []).filter(id => id !== summonId);
  renderSimulator();
  showToast(`已將召喚單位【${sm.name}】部署至第${pos.row + 1}排${pos.col + 1}列${sm.popCost ? `（+${sm.popCost} 人口）` : ""}`, "success");
  return true;
}

export function removeSummonFromBoard(summonId) {
  if (!state.sim.summonPlacements || !state.sim.summonPlacements[summonId]) return;
  delete state.sim.summonPlacements[summonId];
  if (!Array.isArray(state.sim.dismissedSummons)) state.sim.dismissedSummons = [];
  if (!state.sim.dismissedSummons.includes(summonId)) {
    state.sim.dismissedSummons.push(summonId);
  }
  hideEquipTooltip();
  renderSimulator();
  const isMuYuan = summonId === "summon_muyuan";
  showToast(isMuYuan ? "已將【木鳶】移出棋盤（已用人口 -1）。" : "已將召喚單位移出棋盤（可於下方卡片重新擺位）。");
}

export function equipItemToSlot(slotId, itemId, preferredIdx) {
  const slot = state.sim.team.find(s => s.slotId === slotId);
  const it = state.maps.itemById.get(itemId);
  if (!slot || !it) return false;
  const u = state.maps.unitById.get(slot.unit_id);
  let idx = preferredIdx != null ? preferredIdx : slot.items.findIndex(x => !x);
  if (idx === -1) idx = 2;

  const grantedSyn = getItemGrantedSynergy(it);
  const popAdd = getItemPopBonus(it);
  const hasNativeSyn = !!(grantedSyn && u && (u.synergies || []).includes(grantedSyn));
  const hasOtherEmblemSyn = !!(grantedSyn && slot.items.some((otherId, k) => {
    if (!otherId) return false;
    if (preferredIdx != null && k === idx) return false;
    const otherIt = state.maps.itemById.get(otherId);
    return otherIt && getItemGrantedSynergy(otherIt) === grantedSyn;
  }));

  // Hard block on emblem conflict: keep warning toast and abort without equipping
  if (grantedSyn && (hasNativeSyn || hasOtherEmblemSyn)) {
    showToast(
      hasNativeSyn
        ? `提示：「${u ? u.name : "該弈子"}」原本已擁有【${grantedSyn}】聯結，禁止重複穿戴【${it.name}】！`
        : `提示：「${u ? u.name : "該弈子"}」已穿戴同款【${grantedSyn}】代面，禁止重複穿戴！`,
      "error"
    );
    return false;
  }

  slot.items[idx] = itemId;
  state.sim.selectedSlotId = slotId;
  renderSimulator();

  if (grantedSyn) {
    showToast(`已為「${u ? u.name : ""}」穿戴【${it.name}】，額外獲得【${grantedSyn}】聯結！`, "success");
  } else if (popAdd > 0) {
    showToast(`已為「${u ? u.name : ""}」穿戴【${it.name}】，陣容人口上限即時 +${popAdd}！`, "success");
  } else {
    showToast(`已為「${u ? u.name : ""}」穿戴【${it.name}】`, "success");
  }
  return true;
}

export function removeSlotById(slotId) {
  state.sim.team = state.sim.team.filter(s => s.slotId !== slotId);
  if (state.sim.selectedSlotId === slotId) {
    state.sim.selectedSlotId = state.sim.team.length ? state.sim.team[0].slotId : null;
  }
  hideEquipTooltip();
  renderSimulator();
}

// === Global Hover Tooltips ===
export function showEquipTooltip(itemId, unitId, x, y) {
  const tip = document.getElementById("globalEquipTooltip");
  const it = state.maps.itemById.get(itemId);
  if (!tip || !it) return;
  const u = unitId ? state.maps.unitById.get(unitId) : null;
  const isExcl = u && it.conditional_bonus && doesTriggerMatchUnit(it.conditional_bonus.trigger, u);
  const itStats = collectItemStatEntries(it);
  const condStats = isExcl && it.conditional_bonus.stats ? Object.entries(it.conditional_bonus.stats) : [];

  tip.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
      ${renderItemIcon(it, "sm")}
      <div style="min-width:0;flex:1;">
        <div style="font-weight:700;font-size:13px;color:var(--gold-bright);">${escapeHtml(it.name)}</div>
        <span class="cat-badge ${escapeHtml(it.category)}" style="margin-top:2px;">${escapeHtml(it.category)}</span>
      </div>
    </div>
    ${itStats.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;">${
      itStats.map(([k, v]) => {
        const fs = formatStatEntry(k, v);
        return `<span class="stat-pill ${fs.negative ? "neg" : ""}" style="font-size:10.5px;">${escapeHtml(fs.text)}</span>`;
      }).join("")
    }</div>` : ""}
    ${it.passive_desc ? `<div style="font-size:11px;color:var(--text-sub);line-height:1.45;margin-bottom:5px;">${escapeHtml(it.passive_desc)}</div>` : ""}
    ${isExcl ? `<div style="margin-bottom:4px;"><span class="exclusive-tag">★ 已觸發：${escapeHtml(it.conditional_bonus.trigger)}</span>${
      condStats.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;">${
        condStats.map(([k, v]) => `<span class="stat-pill gold" style="font-size:10.5px;">${escapeHtml(formatStatEntry(k, v).text)}</span>`).join("")
      }</div>` : ""
    }</div>` : (it.conditional_bonus && it.conditional_bonus.trigger ? `<div class="muted-note" style="font-size:10.5px;">專屬：${escapeHtml(it.conditional_bonus.trigger)}</div>` : "")}
  `;
  tip.classList.add("visible");
  positionEquipTooltip(x, y);
}

export function showUnitTooltip(unitId, slotId, x, y) {
  const tip = document.getElementById("globalEquipTooltip");
  const u = unitId ? state.maps.unitById.get(unitId) : null;
  if (!tip || !u) return;

  const slot = slotId ? state.sim.team.find(s => s.slotId === slotId) : null;
  const activeSyns = slot ? computeActiveSynergies() : null;
  const calc = slot ? computeSlotStats(slot, activeSyns) : null;
  const star = slot ? (slot.star || 1) : 1;
  const dis = getUnitDisambig(u);
  const r = roleShort(u.quality);
  const sk = u.skill || {};
  const manaInit = sk.mana && sk.mana.initial != null ? sk.mana.initial : 0;
  const manaMax = sk.mana ? valAtStar(sk.mana.max, star) : 0;

  const synList = calc && calc.emblemInfo
    ? Array.from(calc.emblemInfo.effectiveSynergies)
    : (u.synergies || []);
  const grantedSet = new Set(calc && calc.emblemInfo ? calc.emblemInfo.grantedSynergies.map(g => g.synName) : []);

  const statsBlock = calc
    ? `
      <div class="unit-tip-stats num">
        <div><span class="muted-note">氣血 HP</span><strong>${formatNum(calc.final.hp)}</strong></div>
        <div><span class="muted-note">攻擊 ATK</span><strong>${formatNum(calc.final.atk)}</strong></div>
        <div><span class="muted-note">防禦 / 攻速</span><strong>${formatNum(calc.final.def)} / ${calc.final.aspd.toFixed(2)}</strong></div>
        <div><span class="muted-note">估算秒傷</span><strong style="color:var(--gold-bright);">${formatNum(calc.final.estDps)}</strong></div>
        <div><span class="muted-note">有效生命</span><strong style="color:var(--jade-text);">${formatNum(calc.final.ehp)}</strong></div>
        <div><span class="muted-note">射程 / 俠氣</span><strong>${calc.final.range}格 / ${formatNum(calc.final.maxMana)}</strong></div>
      </div>`
    : `
      <div class="unit-tip-stats num">
        <div><span class="muted-note">1★ / 2★ 氣血</span><strong>${formatNum(valAtStar(u.stats.hp, 1))} / ${formatNum(valAtStar(u.stats.hp, 2))}</strong></div>
        <div><span class="muted-note">1★ / 2★ 攻擊</span><strong>${formatNum(valAtStar(u.stats.atk, 1))} / ${formatNum(valAtStar(u.stats.atk, 2))}</strong></div>
        <div><span class="muted-note">防禦 / 攻速</span><strong>${formatNum(u.stats.def)} / ${escapeHtml(u.stats.aspd)}</strong></div>
        <div><span class="muted-note">射程</span><strong>${escapeHtml(u.stats.range)} 格</strong></div>
        <div><span class="muted-note">俠氣</span><strong>${escapeHtml(manaInit)} / ${formatNum(manaMax)}</strong></div>
        <div><span class="muted-note">會心率</span><strong>${formatPct(u.stats.crit_rate)}</strong></div>
      </div>`;

  const posTag = slot ? `${slot.row < 2 ? "前" : "後"}${slot.row + 1}-${slot.col + 1}` : "";
  const eqHtml = calc && calc.equippedItems.length > 0
    ? `<div class="unit-tip-eq-row">${calc.equippedItems.map(it =>
        `<span class="stat-pill muted" style="font-size:10px;display:inline-flex;align-items:center;gap:3px;">${renderItemIcon(it, "xs")}${escapeHtml(it.name)}</span>`
      ).join("")}</div>`
    : "";

  const skillDesc = String(sk.desc || "").trim();
  const shortSkillDesc = skillDesc.length > 110 ? skillDesc.slice(0, 110) + "…" : skillDesc;

  tip.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
      ${renderUnitIcon(u, "sm")}
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
          <span style="font-weight:700;font-size:13px;color:var(--gold-bright);">${escapeHtml(u.name)}</span>
          ${slot ? `<span class="stat-pill gold num" style="font-size:10px;padding:0 5px;">${star}★</span>` : ""}
          ${dis ? `<span class="disambig-badge" style="font-size:9.5px;">${escapeHtml(dis)}</span>` : ""}
        </div>
        <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">
          ${Number(u.cost) || 1}費 · ${escapeHtml(r)}・${escapeHtml(u.quality ? u.quality.slice(2) : "")}${posTag ? ` · 站位 ${escapeHtml(posTag)}` : ""}
        </div>
      </div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;">
      ${synList.map(sn => `<span class="syn-chip ${grantedSet.has(sn) ? "lit" : ""}" style="font-size:10px;padding:1px 6px;">${renderSynIcon(sn, "xs")}${escapeHtml(sn)}${grantedSet.has(sn) ? " ✦" : ""}</span>`).join("")}
    </div>
    ${statsBlock}
    ${sk.name ? `<div style="font-size:11px;color:var(--text-sub);line-height:1.45;"><strong style="color:var(--gold);">技能【${escapeHtml(sk.name)}】：</strong>${escapeHtml(shortSkillDesc)}</div>` : ""}
    ${eqHtml}
  `;
  tip.classList.add("visible");
  positionEquipTooltip(x, y);
}

export function positionEquipTooltip(x, y) {
  const tip = document.getElementById("globalEquipTooltip");
  if (!tip || !tip.classList.contains("visible")) return;
  const pad = 14;
  const rect = tip.getBoundingClientRect();
  let left = x + pad;
  let top = y - rect.height - 10;
  if (left + rect.width > window.innerWidth - 10) left = Math.max(10, x - rect.width - pad);
  if (top < 10) top = y + 16;
  if (top + rect.height > window.innerHeight - 10) {
    top = Math.max(10, window.innerHeight - rect.height - 10);
  }
  tip.style.left = left + "px";
  tip.style.top = top + "px";
}

export function hideEquipTooltip() {
  const tip = document.getElementById("globalEquipTooltip");
  if (tip) tip.classList.remove("visible");
}

export function showTierTooltip(spec, x, y) {
  const tip = document.getElementById("globalEquipTooltip");
  if (!tip || !spec) return;
  const [perspId, tierKey, entId] = spec.split("|");
  const persp = state.maps.tierPerspById.get(perspId);
  if (!persp || !persp.tiers || !Array.isArray(persp.tiers[tierKey])) return;
  const entry = persp.tiers[tierKey].find(e => e.id === entId);
  if (!entry) return;

  const tierColors = { T0: "#f87171", T1: "#fbbf24", T2: "#38bdf8", T3: "#94a3b8" };
  const tierSubs = { T0: "版本答案 / 必搶", T1: "核心主力 / 極強", T2: "合格過渡 / 拼圖", T3: "特定條件可用" };
  let iconHtml = "";
  let metaLine = "";
  let extraDescHtml = "";

  if (persp.entity_type === "item") {
    const it = state.maps.itemById.get(entId);
    iconHtml = renderItemIcon(it || { item_id: entId, name: entry.name, icon: entry.icon }, "sm");
    const keyStats = it ? collectItemStatEntries(it).slice(0, 3).map(([k, v]) => formatStatEntry(k, v).text).join(" · ") : "";
    metaLine = it ? `${it.category}${keyStats ? " · " + keyStats : ""}` : "裝備";
  } else if (persp.entity_type === "unit") {
    const u = state.maps.unitById.get(entId);
    iconHtml = renderUnitIcon(u || { unit_id: entId, name: entry.name, icon: entry.icon, cost: 1 }, "sm");
    metaLine = u ? `${u.cost}費 · ${(u.synergies || []).join(" / ")} · 耗藍 ${u.mana_cost ?? "-"}` : "弈子";
  } else if (persp.entity_type === "variable") {
    const v = state.maps.varById.get(entId);
    const r = entry.rarity || (v && v.rarity) || "藍";
    const c = entry.category || (v && v.category) || "";
    const timing = (v && v.trigger_timing) ? ` · ${v.trigger_timing}` : "";
    iconHtml = renderVarIcon(v || { var_id: entId, icon: entry.icon, name: entry.name, rarity: r }, "sm");
    metaLine = `${r}階 · ${c}${timing}`;
    if (v && v.desc) {
      extraDescHtml = `<div style="font-size:11.5px;color:var(--text-sub);line-height:1.5;margin-bottom:6px;padding:5px 7px;border-radius:6px;background:var(--surface-inset);border:1px solid var(--border-soft);">${escapeHtml(v.desc)}</div>`;
    }
  } else {
    const s = state.maps.synById.get(entId);
    iconHtml = renderSynIcon(s || entry.name, "sm");
    const bps = s && Array.isArray(s.tiers) ? s.tiers.map(t => t.count).join("/") + "人" : "";
    metaLine = bps ? `階段門檻：${bps}` : "聯結";
  }

  const bestArr = Array.isArray(entry.best_with) ? entry.best_with : [];
  const footerText = persp.entity_type === "variable"
    ? "點擊前往變數圖鑑查看（手機端點擊開啟完整詳情）"
    : "點擊卡片前往圖鑑詳情 · 點「＋模擬器」直接加入";
  tip.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
      ${iconHtml}
      <div style="min-width:0;flex:1;">
        <div style="display:flex;align-items:center;gap:6px;">
          <span style="font-size:11px;font-weight:900;padding:1px 6px;border-radius:4px;background:${tierColors[tierKey] || "#94a3b8"};color:#0b0f16;">${escapeHtml(tierKey)}</span>
          <span style="font-weight:700;font-size:13px;color:var(--gold-bright);">${escapeHtml(entry.name)}</span>
        </div>
        <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">${escapeHtml(metaLine)}</div>
      </div>
    </div>
    ${extraDescHtml}
    <div style="font-size:11.5px;color:var(--text-main);line-height:1.5;margin-bottom:6px;">
      <strong style="color:var(--gold);">${escapeHtml(tierSubs[tierKey] || tierKey)} · 點評：</strong>${escapeHtml(entry.reason || "")}
    </div>
    ${entry.scenario ? `<div style="font-size:11px;color:var(--jade-text);margin-bottom:4px;"><strong>適用場景：</strong>${escapeHtml(entry.scenario)}</div>` : ""}
    ${bestArr.length ? `<div style="font-size:11px;color:var(--text-sub);margin-bottom:4px;"><strong>最佳適配：</strong>${bestArr.map(x => escapeHtml(x)).join("、")}</div>` : ""}
    <div style="font-size:10px;color:var(--text-muted);border-top:1px solid var(--border-soft);padding-top:4px;margin-top:4px;">${footerText}</div>
  `;
  tip.classList.add("visible");
  positionEquipTooltip(x, y);
}

// === Mobile Simulator Sheet ===
export function openMobileSimSheet(mode, slotId) {
  state.mobileSimSheet = {
    open: true,
    mode: mode || "pickUnit",
    slotId: slotId || null,
    search: "",
    cost: "",
    syn: ""
  };
  const backdrop = document.getElementById("mobileSimSheet");
  if (backdrop) backdrop.classList.add("open");
  renderMobileSimSheet();
}

export function closeMobileSimSheet() {
  state.mobileSimSheet.open = false;
  const backdrop = document.getElementById("mobileSimSheet");
  if (backdrop) backdrop.classList.remove("open");
}

export function renderMobileSimSheet() {
  if (!state.mobileSimSheet.open) return;
  const titleEl = document.getElementById("mobileSimSheetTitle");
  const subEl = document.getElementById("mobileSimSheetSub");
  const bodyEl = document.getElementById("mobileSimSheetBody");
  if (!bodyEl) return;

  if (state.mobileSimSheet.mode === "editSlot") {
    const slot = state.sim.team.find(s => s.slotId === state.mobileSimSheet.slotId);
    if (!slot) { closeMobileSimSheet(); return; }
    const u = state.maps.unitById.get(slot.unit_id);
    if (titleEl) titleEl.textContent = `${u ? u.name : "弈子"} (${slot.star}★)`;
    if (subEl) subEl.textContent = u ? `${u.cost}費 · ${u.quality} · ${(u.synergies || []).join(" / ")}` : "";

    const eqCards = [0, 1, 2].map(idx => {
      const iid = slot.items[idx];
      const it = iid ? state.maps.itemById.get(iid) : null;
      return `
        <button class="btn ${it ? "btn-gold" : ""}" data-mob-slot-equip="${slot.slotId}:${idx}" type="button" style="flex:1;flex-direction:column;min-height:68px;padding:6px;gap:4px;">
          ${it ? renderItemIcon(it, "sm") : '<span style="font-size:18px;color:var(--text-muted);">＋</span>'}
          <span style="font-size:11px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${it ? escapeHtml(it.name) : `裝備槽 ${idx + 1}`}</span>
        </button>`;
    }).join("");

    bodyEl.innerHTML = `
      <div class="inspector-section">
        <div class="inspector-sec-title">星級切換</div>
        <div style="display:flex;gap:8px;">
          ${[1, 2, 3].map(st => `<button class="btn ${slot.star === st ? "btn-gold" : ""}" data-mob-set-star="${slot.slotId}:${st}" type="button" style="flex:1;justify-content:center;">${st}★</button>`).join("")}
        </div>
      </div>
      <div class="inspector-section">
        <div class="inspector-sec-title">裝備配置（點擊換裝／補裝）</div>
        <div style="display:flex;gap:8px;">${eqCards}</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-jade" data-mob-jump-unit="${escapeHtml(u.unit_id)}" type="button" style="flex:1;justify-content:center;">查看弈子攻略</button>
        <button class="btn btn-danger" data-mob-remove-slot="${slot.slotId}" type="button" style="flex:1;justify-content:center;">移出棋盤 ✕</button>
      </div>`;
    return;
  }

  // mode === "pickUnit"
  const pop = getCurrentPopState();
  if (titleEl) titleEl.textContent = `部署弈子至隊伍 (${pop.current}/${pop.maxCap})`;
  if (subEl) subEl.textContent = "點擊任意弈子立即加入空位";
  const q = normalizeSearch((state.mobileSimSheet.search || "").trim());
  const pool = state.units
    .filter(u => {
      if (state.mobileSimSheet.cost && String(u.cost) !== state.mobileSimSheet.cost) return false;
      if (state.mobileSimSheet.syn && !(u.synergies || []).includes(state.mobileSimSheet.syn)) return false;
      if (q) {
        const hay = normalizeSearch([u.name, u.quality, ...(u.synergies || [])].join(" "));
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => (b.cost - a.cost) || a.unit_id.localeCompare(b.unit_id));

  bodyEl.innerHTML = `
    <input id="mobSimUnitSearch" class="input" type="text" value="${escapeHtml(state.mobileSimSheet.search)}" placeholder="搜尋弈子名稱或聯結...">
    <div class="chip-group">
      ${["", "1", "2", "3", "4", "5"].map(c => `<button class="filter-chip ${state.mobileSimSheet.cost === c ? "active" : ""}" data-mob-pick-cost="${c}" type="button">${c ? c + "費" : "全部"}</button>`).join("")}
    </div>
    <div style="display:grid;grid-template-columns:repeat(4, minmax(0, 1fr));gap:8px;">
      ${pool.map(u => {
        const limit = getUnitCopyLimitState(u.unit_id);
        return `
        <button class="mob-slot-card cost-${Number(u.cost) || 1} ${!limit.canAdd ? "is-limit-reached" : ""}" data-mob-add-unit="${escapeHtml(u.unit_id)}" type="button" ${!limit.canAdd ? `disabled title="${escapeHtml(limit.reason)}"` : ""} style="min-height:78px;">
          <span class="mob-slot-star num">${!limit.canAdd ? escapeHtml(limit.shortLabel) : `${u.cost}費`}</span>
          ${renderUnitIcon(u, "sm")}
          <span class="mob-slot-name">${escapeHtml(u.name)}</span>
        </button>`;
      }).join("") || '<div class="empty-state" style="grid-column:1/-1;">無符合弈子</div>'}
    </div>`;
}

export function showSimVarTooltip(varId, x, y) {
  const tip = document.getElementById("globalEquipTooltip");
  const v = varId ? state.maps.varById.get(varId) : null;
  if (!tip || !v) return;
  const effSummary = getSimVariableEffectSummary(v);
  tip.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
      ${renderVarIcon(v, "sm")}
      <div style="min-width:0;flex:1;">
        <div style="font-weight:700;font-size:13px;color:var(--gold-bright);">${escapeHtml(v.name)}</div>
        <div style="font-size:10.5px;color:var(--text-muted);">${escapeHtml(v.rarity)}階 · ${escapeHtml(v.category)}${v.trigger_timing ? ` · ${escapeHtml(v.trigger_timing)}` : ""}</div>
      </div>
    </div>
    <div style="font-size:11.5px;color:var(--text-main);line-height:1.5;margin-bottom:6px;">${escapeHtml(v.desc || "")}</div>
    ${effSummary ? `<div style="font-size:11px;color:var(--jade-text);"><strong>模擬器計算：</strong>${escapeHtml(effSummary)}</div>` : ""}
  `;
  tip.classList.add("visible");
  positionEquipTooltip(x, y);
}

// === Main Simulator Renderer ===
export function renderSimulator() {
  if (state.sim.selectedSlotId && !state.sim.team.some(s => s.slotId === state.sim.selectedSlotId)) {
    state.sim.selectedSlotId = state.sim.team.length ? state.sim.team[0].slotId : null;
  } else if (!state.sim.selectedSlotId && state.sim.team.length) {
    state.sim.selectedSlotId = state.sim.team[0].slotId;
  }

  const activeSyns = computeActiveSynergies();
  const boardCtx = buildSimBoardContext(activeSyns);
  const computedSlots = state.sim.team.map(slot => ({
    slot,
    calc: computeSlotStats(slot, activeSyns, boardCtx)
  }));
  const summons = syncSummonPlacements(activeSyns, computedSlots, boardCtx);
  const pop = computePopulationState(activeSyns);

  const simWorkspace = document.querySelector(".sim-workspace");
  if (simWorkspace) simWorkspace.classList.toggle("advisor-collapsed", !!state.sim.advisorCollapsed);

  const simTabLbl = document.getElementById("simTabLabel");
  if (simTabLbl) simTabLbl.textContent = `隊伍模擬器 (${pop.current}/${pop.maxCap})`;
  const mobBadge = document.getElementById("mobSimBadge");
  if (mobBadge) {
    mobBadge.style.display = pop.current > 0 ? "inline-flex" : "none";
    mobBadge.textContent = String(pop.current);
  }

  let totalDps = 0, totalEhp = 0, totalHp = 0;
  for (const c of computedSlots) {
    totalDps += c.calc.final.estDps;
    totalEhp += c.calc.final.ehp;
    totalHp += c.calc.final.hp;
  }
  for (const sm of summons) {
    if (!sm.placeable || sm.isPlaced) {
      totalDps += sm.final.estDps;
      totalEhp += sm.final.ehp;
      totalHp += sm.final.hp;
    }
  }

  const kpiPop = document.getElementById("kpiPop");
  const kpiPopBonus = document.getElementById("kpiPopBonus");
  const popPill = document.getElementById("stagePopPill");
  const kpiDps = document.getElementById("kpiTotalDps");
  const kpiEhp = document.getElementById("kpiTotalEhp");
  const kpiHp = document.getElementById("kpiTotalHp");
  if (kpiPop) kpiPop.textContent = `${pop.current} / ${pop.maxCap}`;
  if (kpiPopBonus) {
    if (pop.bonus > 0) {
      kpiPopBonus.style.display = "inline-flex";
      kpiPopBonus.textContent = `+${pop.bonus}`;
    } else {
      kpiPopBonus.style.display = "none";
      kpiPopBonus.textContent = "";
    }
  }
  if (popPill) {
    popPill.classList.toggle("is-expanded", pop.bonus > 0);
    popPill.classList.toggle("is-overcap", pop.isOverCap);
    const srcText = pop.sources.length
      ? `（含 ${pop.sources.map(s => `${s.label} +${s.delta}`).join("、")}）`
      : "";
    const smPopText = pop.summonPop > 0 ? `（含木鳶佔 ${pop.summonPop} 人口）` : "";
    popPill.title = `已用 ${pop.current} 人${smPopText} ／ 基礎上限 ${pop.baseCap} 人${srcText}，目前上限 ${pop.maxCap} 人`;
  }
  if (kpiDps) kpiDps.textContent = formatNum(totalDps);
  if (kpiEhp) kpiEhp.textContent = formatNum(totalEhp);
  if (kpiHp) kpiHp.textContent = formatNum(totalHp);

  // 0. Mobile Compact Roster Grid
  const mobGrid = document.getElementById("simMobileSlotsGrid");
  if (mobGrid) {
    const orderedMob = state.sim.team.slice().sort((a, b) => (a.row * 10 + a.col) - (b.row * 10 + b.col));
    const mobSlotCount = Math.max(pop.maxCap, orderedMob.length);
    const cellsHtml = [];
    for (let i = 0; i < mobSlotCount; i++) {
      const slot = orderedMob[i];
      if (!slot) {
        cellsHtml.push(`
          <button class="mob-slot-card empty" data-mob-open-add="1" type="button" title="點擊部署弈子">
            <span style="font-size:18px;line-height:1;">＋</span>
            <span style="font-size:10px;">空位</span>
          </button>`);
      } else {
        const u = state.maps.unitById.get(slot.unit_id);
        const isSel = state.sim.selectedSlotId === slot.slotId;
        const pips = [0, 1, 2].map(eqIdx => {
          const iid = slot.items[eqIdx];
          const it = iid ? state.maps.itemById.get(iid) : null;
          if (!it) return '<span class="mob-eq-pip"></span>';
          const src = sanitizeUrl(it.icon || (it.item_id && !it.is_virtual ? `assets/items/${it.item_id}.webp` : ""));
          return src
            ? `<span class="mob-eq-pip filled"><img src="${escapeHtml(src)}" alt="${escapeHtml(it.name)}" data-fallback-img="1"></span>`
            : `<span class="mob-eq-pip filled" title="${escapeHtml(it.name)}">✦</span>`;
        }).join("");
        cellsHtml.push(`
          <button class="mob-slot-card cost-${Number(u ? u.cost : 1) || 1} ${isSel ? "selected" : ""}" data-mob-edit-slot="${escapeHtml(slot.slotId)}" type="button">
            <span class="mob-slot-star num">${slot.star}★</span>
            ${renderUnitIcon(u, "xs")}
            <span class="mob-slot-name">${escapeHtml(u ? u.name : "?")}</span>
            <span class="mob-slot-eq-pips">${pips}</span>
          </button>`);
      }
    }
    mobGrid.innerHTML = cellsHtml.join("");
  }
  if (state.mobileSimSheet.open) renderMobileSimSheet();

  // 1. 4x7 Hex Board (Regular units + Placeable Summons)
  const computedBySlotId = new Map(computedSlots.map(x => [x.slot.slotId, x.calc]));
  const summonByHexKey = new Map();
  for (const sm of summons) {
    if (sm.placeable && sm.isPlaced && sm.pos) {
      summonByHexKey.set(`${sm.pos.row},${sm.pos.col}`, sm);
    }
  }
  const hexBoardEl = document.getElementById("simHexBoard");
  if (hexBoardEl) {
    const hexRowsHtml = [];
    for (let r = 0; r < 4; r++) {
      const shiftCls = (r === 0 || r === 2) ? "odd-shift" : "";
      const cells = [];
      for (let c = 0; c < 7; c++) {
        const slot = getSlotAtHex(r, c);
        const placedSummon = !slot ? summonByHexKey.get(`${r},${c}`) : null;
        if (!slot && !placedSummon) {
          const rowTag = (r < 2 ? "前" : "後") + (r + 1);
          cells.push(`
            <div class="hex-cell-wrap">
              <div class="hex-cell" data-hex-row="${r}" data-hex-col="${c}" title="拖放弈子或召喚單位至此（${rowTag}排第${c + 1}格）">
                <div class="hex-inner">
                  <span class="hex-empty-coord">${rowTag}</span>
                </div>
              </div>
            </div>`);
        } else if (placedSummon) {
          const sImg = sanitizeUrl(placedSummon.icon);
          const sCh = escapeHtml(placedSummon.name.charAt(0));
          const popTitle = placedSummon.popCost > 0 ? `佔 ${placedSummon.popCost} 人口` : "不佔人口";
          cells.push(`
            <div class="hex-cell-wrap">
              <span class="hex-star-pill num" title="召喚單位星級（跟隨召喚來源）">${placedSummon.star}★</span>
              <button class="hex-remove-btn" data-remove-summon="${escapeHtml(placedSummon.id)}" type="button" title="移出棋盤${placedSummon.popCost ? ` (-${placedSummon.popCost}人口)` : ""}">✕</button>
              <div class="hex-cell occupied is-summon ${placedSummon.popCost > 0 ? "is-pop-summon" : ""}" draggable="true" data-hex-row="${r}" data-hex-col="${c}" data-summon-id="${escapeHtml(placedSummon.id)}" title="${escapeHtml(`${placedSummon.name}（召喚單位 · ${popTitle}）\n拖曳可於棋盤自由移動或互換站位`)}">
                <div class="hex-inner">
                  ${sImg
                    ? `<img class="hex-portrait" src="${escapeHtml(sImg)}" alt="${escapeHtml(placedSummon.name)}" data-fallback-img="1"><span class="hex-fallback-char" style="display:none;">${sCh}</span>`
                    : `<span class="hex-fallback-char">${sCh}</span>`}
                  <span class="hex-summon-badge ${placedSummon.popCost > 0 ? "is-pop" : ""}">${placedSummon.popCost > 0 ? "1人口" : "召喚"}</span>
                  <div class="hex-name-bar">${escapeHtml(placedSummon.name)}</div>
                </div>
              </div>
            </div>`);
        } else {
          const u = state.maps.unitById.get(slot.unit_id);
          const calc = computedBySlotId.get(slot.slotId);
          const dupItems = new Set(((calc && calc.emblemInfo && calc.emblemInfo.duplicateEmblems) || []).map(d => d.item.item_id));
          const isSel = state.sim.selectedSlotId === slot.slotId;
          const imgSrc = sanitizeUrl(u && (u.icon || (u.unit_id ? `assets/units/${u.unit_id}.webp` : "")));
          const fallbackCh = escapeHtml((u ? u.name : "?").charAt(0));
          const miniEquips = [0, 1, 2].map(idx => {
            const itemId = slot.items[idx];
            const it = itemId ? state.maps.itemById.get(itemId) : null;
            if (!it) {
              return `<button class="hex-mini-slot" data-hex-open-item="${escapeHtml(slot.slotId)}:${idx}" type="button" title="點擊從右側裝備欄穿戴">+</button>`;
            }
            const src = sanitizeUrl(it.icon || (it.item_id && !it.is_virtual ? `assets/items/${it.item_id}.webp` : ""));
            const isRedundant = dupItems.has(it.item_id);
            const titleMsg = isRedundant
              ? `⚠ 重複聯結（不重複計算）· ${it.name}（點擊卸下）`
              : `${it.name}（點擊卸下）`;
            return `<button class="hex-mini-slot filled cat-${escapeHtml(it.category)} ${isRedundant ? "is-redundant" : ""}" data-unequip="${escapeHtml(slot.slotId)}" data-equip-idx="${idx}" data-tip-item="${escapeHtml(it.item_id)}" data-tip-unit="${escapeHtml(u.unit_id)}" type="button" title="${escapeHtml(titleMsg)}">
              ${src
                ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(it.name)}" data-fallback-img="1"><span class="icon-fallback" style="display:none;font-size:10px;">${escapeHtml(it.name.charAt(0))}</span>`
                : `<span class="icon-fallback" style="font-size:10px;">${escapeHtml(it.name.charAt(0))}</span>`}
            </button>`;
          }).join("");

          cells.push(`
            <div class="hex-cell-wrap">
              <button class="hex-star-pill num" data-cycle-star="${escapeHtml(slot.slotId)}" type="button" title="點擊切換星級">${slot.star}★</button>
              <button class="hex-remove-btn" data-remove-slot="${escapeHtml(slot.slotId)}" type="button" title="移出棋盤">✕</button>
              <div class="hex-cell occupied cost-${Number(u.cost) || 1} ${isSel ? "selected-hex" : ""}" draggable="true" data-hex-row="${r}" data-hex-col="${c}" data-slot-id="${escapeHtml(slot.slotId)}" data-select-slot="${escapeHtml(slot.slotId)}" data-tip-unit-card="${escapeHtml(u.unit_id)}" data-tip-slot="${escapeHtml(slot.slotId)}">
                <div class="hex-inner">
                  ${imgSrc
                    ? `<img class="hex-portrait" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(u.name)}" data-fallback-img="1"><span class="hex-fallback-char" style="display:none;">${fallbackCh}</span>`
                    : `<span class="hex-fallback-char">${fallbackCh}</span>`}
                  <div class="hex-name-bar">${escapeHtml(u.name)}</div>
                </div>
              </div>
              <div class="hex-equip-strip">${miniEquips}</div>
            </div>`);
        }
      }
      hexRowsHtml.push(`<div class="hex-row ${shiftCls}">${cells.join("")}</div>`);
    }
    hexBoardEl.innerHTML = hexRowsHtml.join("");
  }

  // 2. Compact Active Synergies Strip
  const synWrap = document.getElementById("simSynergiesWrap");
  if (synWrap) {
    if (activeSyns.length === 0) {
      synWrap.innerHTML = '<span class="muted-note">尚未啟動任何聯結：拖曳或點擊右側弈子放置於棋盤上。</span>';
    } else {
      synWrap.innerHTML = activeSyns.map(info => {
        const achieved = !!info.activeTier;
        const target = info.activeTier ? info.activeTier.target : (info.tiers[0] ? info.tiers[0].target : "synergy_units");
        const scopeText = target === "all_allies"
          ? `全隊（非本聯結 ${Math.round(info.nonSynergyRatio * 100)}%）`
          : (target === "self" ? "自身" : "本聯結");
        const nextNeed = info.nextTier ? ` · 差${info.nextTier.count - info.count}人` : " · 滿階";
        const tierList = info.tiers.map(t => t.count).join("/");
        const tipDesc = info.activeTier ? info.activeTier.effect_desc : (info.tiers[0] ? `(${info.tiers[0].count}人啟用) ${info.tiers[0].effect_desc}` : "");
        return `
          <div class="syn-strip-pill ${achieved ? "achieved" : ""}" title="${escapeHtml(`${info.syn.name} [${scopeText}]\n${tipDesc}`)}">
            ${renderSynIcon(info.syn, "sm")}
            <span style="font-weight:${achieved ? "700" : "500"};">${escapeHtml(info.syn.name)}</span>
            <span class="syn-cnt num">${info.count}<span style="font-weight:400;color:var(--text-muted);">/${escapeHtml(tierList)}</span></span>
            ${info.emblemCount > 0 ? `<span class="syn-emblem-tag num" title="包含代面轉職提供的額外聯結人數">+${info.emblemCount}代面</span>` : ""}
            ${info.varCount > 0 ? `<span class="syn-var-tag num" title="包含擴編變數提供的額外聯結計數">+${info.varCount}變數</span>` : ""}
            <span class="muted-note" style="font-size:10.5px;">${escapeHtml(achieved ? scopeText : nextNeed)}</span>
          </div>`;
      }).join("");
    }
  }

  // 2.2 Selected In-Game Variables Bar (Max 3 per game)
  const varsBar = document.getElementById("simVarsBar");
  if (varsBar) {
    const selectedVars = getSelectedSimVariables();
    const slotCardsHtml = [0, 1, 2].map(idx => {
      const v = selectedVars[idx] || null;
      if (!v) {
        return `
          <button class="sim-var-slot empty" data-open-var-modal="${idx}" type="button" title="點擊選擇第 ${idx + 1} 個局內變數（最多 3 個）">
            <span class="sim-var-plus">＋</span>
            <span class="sim-var-empty-lbl">變數槽 ${idx + 1}</span>
          </button>`;
      }
      const eff = getSimVariableEffectSummary(v);
      const isActiveMath = hasSimVariableMath(v);
      return `
        <div class="sim-var-slot filled rarity-${escapeHtml(v.rarity)}" data-open-var-modal="${idx}" data-tip-sim-var="${escapeHtml(v.var_id)}">
          ${renderVarIcon(v, "xs")}
          <div class="sim-var-slot-info">
            <div class="sim-var-slot-title">
              <span class="sim-var-slot-name">${escapeHtml(v.name)}</span>
              <span class="var-tier-pill ${escapeHtml(v.rarity)}" style="font-size:9px;padding:0 5px;">${escapeHtml(v.rarity)}</span>
            </div>
            <div class="sim-var-slot-sub ${isActiveMath ? "is-math" : ""}">${escapeHtml(eff || v.category)}</div>
          </div>
          <button class="sim-var-remove" data-remove-sim-var="${idx}" type="button" title="移除此變數">✕</button>
        </div>`;
    }).join("");

    const jhActive = selectedVars.some(v => v.var_id === "var_213") && pop.maxCap >= 9;
    varsBar.innerHTML = `
      <div class="sim-vars-head">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span style="font-size:11.5px;font-weight:700;color:var(--gold);">◆ 局內戰力變數 <span class="num">(${selectedVars.length}/${MAX_SIM_VARIABLES})</span></span>
          <span class="muted-note" style="font-size:10.5px;">單局最多 3 個・即時納入全隊數值與聯結計算</span>
          ${jhActive ? `<span class="stat-pill jade" style="font-size:10px;padding:0 6px;">⚔ 江無浪已助陣（${pop.maxCap >= 10 ? "10人口斬殺態" : "9人口助陣"}）</span>` : ""}
        </div>
        ${selectedVars.length > 0 ? `<button class="btn btn-xs" id="btnClearSimVars" type="button">清空變數</button>` : ""}
      </div>
      <div class="sim-vars-slots">${slotCardsHtml}</div>`;
  }

  // 2.5 Summoned Units / Minions Cards (千機並驅 / 容鳶 / 張萬師)
  const summonsWrap = document.getElementById("simSummonsWrap");
  if (summonsWrap) {
    if (summons.length === 0) {
      summonsWrap.innerHTML = "";
    } else {
      summonsWrap.innerHTML = `
        <div class="summons-section">
          <div class="summons-head">
            <span style="font-weight:700;color:var(--gold-bright);">⚙ 召喚單位／機關造物（${summons.length} 隻）</span>
            <span class="muted-note" style="font-size:11px;">除桃靨劍姬外均可於棋盤自由拖放擺位 · 木鳶上場計入 1 人口</span>
          </div>
          <div class="summons-grid">
            ${summons.map(sm => {
              const posLabel = sm.isPlaced && sm.pos
                ? `${sm.pos.row < 2 ? "前" : "後"}${sm.pos.row + 1}-${sm.pos.col + 1}`
                : "";
              const popBadge = sm.popCost > 0
                ? `<span class="summon-tag is-pop-cost">佔 ${sm.popCost} 人口</span>`
                : `<span class="summon-tag is-pop">不佔人口</span>`;
              const footHtml = !sm.placeable
                ? `<div class="summon-card-foot"><span class="muted-note">戰鬥中觸發 · 不佔棋盤格</span><span class="summon-tag is-unplaceable">不可擺位</span></div>`
                : (sm.isPlaced
                  ? `<div class="summon-card-foot"><span class="muted-note">已擺位：<strong style="color:var(--jade-text);">${escapeHtml(posLabel)}</strong>（可拖曳換位）</span><button class="btn btn-xs btn-danger" data-remove-summon="${escapeHtml(sm.id)}" type="button">移出棋盤${sm.popCost ? ` (-${sm.popCost}人口)` : ""}</button></div>`
                  : `<div class="summon-card-foot"><span class="muted-note">未上場（待上陣）</span><button class="btn btn-xs btn-gold" data-deploy-summon="${escapeHtml(sm.id)}" type="button">＋ 上場擺位${sm.popCost ? ` (+${sm.popCost}人口)` : ""}</button></div>`);
              return `
              <div class="summon-card">
                <div class="summon-card-top">
                  ${renderIconMarkup(sm.icon, sm.name, "unit-icon-wrap sm", sm.name)}
                  <div style="min-width:0;flex:1;">
                    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                      <strong style="font-size:13px;color:var(--text-main);">${escapeHtml(sm.name)}</strong>
                      <span class="stat-pill gold num" style="font-size:10px;padding:0 5px;">${sm.star}★</span>
                      <span class="summon-tag">召喚單位</span>
                      ${popBadge}
                      ${!sm.placeable ? '<span class="summon-tag is-unplaceable">不可擺位</span>' : ""}
                    </div>
                    <div class="muted-note" style="font-size:10.5px;margin-top:2px;">${escapeHtml(sm.sourceLabel)}</div>
                  </div>
                </div>
                <div class="summon-stats-grid num">
                  <div><span class="muted-note">氣血</span><strong>${formatNum(sm.final.hp)}</strong></div>
                  <div><span class="muted-note">攻擊</span><strong>${formatNum(sm.final.atk)}</strong></div>
                  <div><span class="muted-note">攻速</span><strong>${sm.final.aspd.toFixed(2)}</strong></div>
                  <div><span class="muted-note">秒傷 DPS</span><strong style="color:var(--gold-bright);">${formatNum(sm.final.estDps)}</strong></div>
                  <div><span class="muted-note">承傷 EHP</span><strong style="color:var(--jade-text);">${formatNum(sm.final.ehp)}</strong></div>
                </div>
                ${sm.note ? `<div class="muted-note" style="font-size:10.5px;line-height:1.4;">${escapeHtml(sm.note)}</div>` : ""}
                ${footHtml}
              </div>`;
            }).join("")}
          </div>
        </div>`;
    }
  }

  // 3. Clean Calm Stats Section
  document.querySelectorAll("#simStatsViewToggle .seg-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.statsView === state.sim.statsView);
  });

  const statsBody = document.getElementById("simStatsBody");
  const drawerEl = document.getElementById("simUnitFocusDrawer");

  if (statsBody && drawerEl) {
    if (computedSlots.length === 0) {
      statsBody.innerHTML = '<div class="empty-state">棋盤尚無弈子，放置後將在此顯示簡潔戰力總表。</div>';
      drawerEl.innerHTML = "";
    } else {
      const sorted = computedSlots.slice().sort((a, b) => {
        const dir = state.sim.sortDir;
        switch (state.sim.sortKey) {
          case "dps": return (a.calc.final.estDps - b.calc.final.estDps) * dir;
          case "ehp": return (a.calc.final.ehp - b.calc.final.ehp) * dir;
          case "hp":  return (a.calc.final.hp - b.calc.final.hp) * dir;
          case "atk": return (a.calc.final.atk - b.calc.final.atk) * dir;
          case "aspd": return (a.calc.final.aspd - b.calc.final.aspd) * dir;
          default: return ((a.slot.row * 10 + a.slot.col) - (b.slot.row * 10 + b.slot.col)) * dir;
        }
      });

      if (state.sim.statsView === "table") {
        const arrow = (k) => state.sim.sortKey === k ? (state.sim.sortDir > 0 ? " ▲" : " ▼") : "";
        statsBody.innerHTML = `
          <div class="calm-table-wrap">
            <table class="calm-table num">
              <thead>
                <tr>
                  <th data-sort-stats="pos">弈子 / 站位${arrow("pos")}</th>
                  <th>星級</th>
                  <th>裝備 (點擊卸下/補裝)</th>
                  <th data-sort-stats="hp">氣血 HP${arrow("hp")}</th>
                  <th data-sort-stats="atk">攻擊 ATK${arrow("atk")}</th>
                  <th data-sort-stats="aspd">攻速${arrow("aspd")}</th>
                  <th data-sort-stats="dps">估算秒傷${arrow("dps")}</th>
                  <th data-sort-stats="ehp">有效生命${arrow("ehp")}</th>
                  <th style="text-align:center;">移除</th>
                </tr>
              </thead>
              <tbody>
                ${sorted.map(({ slot, calc }) => {
                  const u = calc.unit;
                  const f = calc.final;
                  const dis = getUnitDisambig(u);
                  const isSel = state.sim.selectedSlotId === slot.slotId;
                  const posTag = (slot.row < 2 ? "前" : "後") + (slot.row + 1) + "-" + (slot.col + 1);
                  const eqBtns = [0, 1, 2].map(idx => {
                    const iid = slot.items[idx];
                    const it = iid ? state.maps.itemById.get(iid) : null;
                    if (!it) {
                      return `<button class="table-eq-btn" data-open-equip="${escapeHtml(slot.slotId)}" data-equip-idx="${idx}" type="button" title="點擊選擇裝備">+</button>`;
                    }
                    const src = sanitizeUrl(it.icon || (it.item_id && !it.is_virtual ? `assets/items/${it.item_id}.webp` : ""));
                    return `<button class="table-eq-btn filled cat-${escapeHtml(it.category)}" data-unequip="${escapeHtml(slot.slotId)}" data-equip-idx="${idx}" data-tip-item="${escapeHtml(it.item_id)}" data-tip-unit="${escapeHtml(u.unit_id)}" type="button" title="${escapeHtml(it.name)}（點擊卸下）">
                      ${src
                        ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(it.name)}" data-fallback-img="1"><span class="icon-fallback" style="display:none;font-size:10px;">${escapeHtml(it.name.charAt(0))}</span>`
                        : `<span class="icon-fallback" style="font-size:10px;">${escapeHtml(it.name.charAt(0))}</span>`}
                    </button>`;
                  }).join("");
                  const emblemBadges = ((calc.emblemInfo && calc.emblemInfo.grantedSynergies) || [])
                    .map(g => `<span class="emblem-grant-pill">✦ ${escapeHtml(g.synName)}</span>`).join("");
                  const dupBadges = ((calc.emblemInfo && calc.emblemInfo.duplicateEmblems) || [])
                    .map(d => `<span class="emblem-warn-pill" title="該弈子原本已擁有【${escapeHtml(d.synName)}】，不重複計算人數">⚠ 重複 ${escapeHtml(d.synName)}</span>`).join("");
                  return `
                    <tr class="${isSel ? "selected-row" : ""}" data-select-slot="${escapeHtml(slot.slotId)}">
                      <td>
                        <div style="display:flex;align-items:center;gap:8px;">
                          ${renderUnitIcon(u, "xs")}
                          <div>
                            <div style="font-weight:700;color:var(--text-main);">${escapeHtml(u.name)}${dis ? ` <span class="disambig-badge">${escapeHtml(dis)}</span>` : ""}</div>
                            <div class="muted-note" style="font-size:10.5px;">${escapeHtml(posTag)} · ${u.cost}費 ${escapeHtml(roleShort(u.quality))}${emblemBadges}${dupBadges}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div class="star-toggle">
                          ${[1, 2, 3].map(st => `<button class="star-btn ${slot.star === st ? "active" : ""}" data-star="${escapeHtml(slot.slotId)}:${st}" type="button">${st}★</button>`).join("")}
                        </div>
                      </td>
                      <td><div class="table-equip-row">${eqBtns}</div></td>
                      <td>${formatNum(f.hp)}</td>
                      <td>${formatNum(f.atk)}</td>
                      <td>${f.aspd.toFixed(2)}</td>
                      <td style="font-weight:700;color:var(--gold-bright);">${formatNum(f.estDps)}</td>
                      <td style="font-weight:700;color:var(--jade-text);">${formatNum(f.ehp)}</td>
                      <td style="text-align:center;"><button class="btn btn-danger btn-xs" data-remove-slot="${escapeHtml(slot.slotId)}" type="button" title="移除">✕</button></td>
                    </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>`;
      } else {
        const maxDps = Math.max(1, ...sorted.map(x => x.calc.final.estDps));
        const maxEhp = Math.max(1, ...sorted.map(x => x.calc.final.ehp));
        statsBody.innerHTML = `
          <div class="bars-wrap num">
            ${sorted.map(({ slot, calc }) => {
              const u = calc.unit;
              const f = calc.final;
              const isSel = state.sim.selectedSlotId === slot.slotId;
              const dpsPct = Math.round((f.estDps / maxDps) * 100);
              const ehpPct = Math.round((f.ehp / maxEhp) * 100);
              return `
                <div class="bar-row ${isSel ? "selected-row" : ""}" data-select-slot="${escapeHtml(slot.slotId)}">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                    ${renderUnitIcon(u, "xs")}
                    <div style="min-width:0;">
                      <div style="font-weight:700;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(u.name)} <span style="color:var(--gold-bright);">${slot.star}★</span></div>
                      <div class="muted-note" style="font-size:10.5px;">攻 ${formatNum(f.atk)} · 血 ${formatNum(f.hp)}</div>
                    </div>
                  </div>
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:11px;">
                      <span class="muted-note">估算秒傷</span>
                      <strong style="color:var(--gold-bright);">${formatNum(f.estDps)}</strong>
                    </div>
                    <div class="bar-track"><div class="bar-fill-dps" style="width:${dpsPct}%;"></div></div>
                  </div>
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:11px;">
                      <span class="muted-note">有效生命</span>
                      <strong style="color:var(--jade-text);">${formatNum(f.ehp)}</strong>
                    </div>
                    <div class="bar-track"><div class="bar-fill-ehp" style="width:${ehpPct}%;"></div></div>
                  </div>
                </div>`;
            }).join("")}
          </div>`;
      }

      const focusItem = computedSlots.find(x => x.slot.slotId === state.sim.selectedSlotId) || computedSlots[0];
      if (focusItem) {
        const { slot, calc } = focusItem;
        const u = calc.unit;
        const f = calc.final;
        const bdKeys = [
          ["hp", "氣血(固定)", "flat"], ["hp_pct", "氣血%", "pct"],
          ["atk", "攻擊(固定)", "flat"], ["atk_pct", "攻擊%", "pct"],
          ["def", "防禦(固定)", "flat"], ["def_pct", "防禦%", "pct"],
          ["aspd_pct", "攻速%", "pct"],
          ["crit_rate", "會心率", "pct"], ["crit_dmg", "會心倍率", "pct"],
          ["damage_reduction", "傷害減免", "pct"], ["dmg_amp", "傷害加成", "pct"],
          ["lifesteal", "吸血", "pct"], ["mana", "俠氣回復/s", "flat"]
        ];
        const fmtCell = (val, kind) => {
          if (!val) return "-";
          if (kind === "pct") return formatPct(val, true);
          const s = val > 0 ? "+" : "";
          return s + (Number.isInteger(val) ? val : Number(val.toFixed(2)));
        };
        const bdRows = bdKeys.map(([k, label, kind]) => {
          const vi = calc.bucket.item[k] || 0;
          const vs = calc.bucket.synergy[k] || 0;
          const ve = calc.bucket.exclusive[k] || 0;
          const vv = (calc.bucket.variable && calc.bucket.variable[k]) || 0;
          if (!vi && !vs && !ve && !vv) return "";
          return `<tr><td>${label}</td><td>${fmtCell(vi, kind)}</td><td>${fmtCell(vs, kind)}</td><td>${fmtCell(ve, kind)}</td><td>${fmtCell(vv, kind)}</td></tr>`;
        }).join("");

        drawerEl.innerHTML = `
          <div class="unit-focus-drawer">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
              <div style="display:flex;align-items:center;gap:8px;">
                ${renderUnitIcon(u, "xs")}
                <strong style="color:var(--gold-bright);">焦點面板：${escapeHtml(u.name)} (${slot.star}★)</strong>
                <span class="muted-note">第${slot.row + 1}排${slot.col + 1}列</span>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:5px;">
                <span class="stat-pill muted num">防禦 ${formatNum(f.def)}</span>
                <span class="stat-pill muted num">會心 ${formatPct(f.critRate)} × ${Math.round(f.critMult * 100)}%</span>
                <span class="stat-pill muted num">最大俠氣 ${formatNum(f.maxMana)}</span>
                <span class="stat-pill muted num">射程 ${f.range}格</span>
                ${f.damageReduction > 0 ? `<span class="stat-pill num">減傷 ${formatPct(f.damageReduction)}</span>` : ""}
                ${f.dmgAmp !== 0 ? `<span class="stat-pill gold num">增傷 ${formatPct(f.dmgAmp, true)}</span>` : ""}
                ${f.lifesteal > 0 ? `<span class="stat-pill num">吸血 ${formatPct(f.lifesteal)}</span>` : ""}
                ${f.manaRegen !== 0 ? `<span class="stat-pill num">回氣 +${Number(f.manaRegen.toFixed(1))}/s</span>` : ""}
              </div>
            </div>
            ${calc.bucket.specialTriggers.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:7px;">${
              calc.bucket.specialTriggers.map(sp => `<span class="exclusive-tag">★ ${escapeHtml(sp.itemName)}：${escapeHtml(formatStatEntry(sp.key, sp.val).text)}</span>`).join("")
            }</div>` : ""}
            ${(calc.bucket.varNotes && calc.bucket.varNotes.length) ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:7px;">${
              calc.bucket.varNotes.map(n => `<span class="var-note-tag">◆ ${escapeHtml(n)}</span>`).join("")
            }</div>` : ""}
            ${(calc.emblemInfo && (calc.emblemInfo.grantedSynergies.length || calc.emblemInfo.duplicateEmblems.length)) ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:7px;">${
              calc.emblemInfo.grantedSynergies.map(g => `<span class="emblem-grant-pill">✦ 代面轉職：已獲得【${escapeHtml(g.synName)}】聯結並計入全隊人數</span>`).join("")
            }${
              calc.emblemInfo.duplicateEmblems.map(d => `<span class="emblem-warn-pill">⚠ ${escapeHtml(d.item.name)}：該弈子原本已擁有【${escapeHtml(d.synName)}】，不重複計算人數</span>`).join("")
            }</div>` : ""}
            <details class="breakdown-details">
              <summary>展開【${escapeHtml(u.name)}】數值來源構成明細（基礎 + 裝備 + 聯結 + 專屬 + 變數）</summary>
              <div class="muted-note num" style="margin-top:4px;">
                基礎(${slot.star}★)：生命 ${formatNum(calc.base.baseHp)} · 攻擊 ${formatNum(calc.base.baseAtk)} · 防禦 ${formatNum(calc.base.baseDef)} · 攻速 ${calc.base.baseAspd} · 會心 ${formatPct(calc.base.baseCritRate)} / ${Math.round(calc.base.baseCritDmg * 100)}%
              </div>
              ${bdRows ? `<table class="breakdown-table num"><thead><tr><th>屬性</th><th>裝備</th><th>聯結</th><th>專屬觸發</th><th>變數</th></tr></thead><tbody>${bdRows}</tbody></table>` : '<div class="muted-note" style="margin-top:4px;">目前無額外數值加成</div>'}
            </details>
          </div>`;
      } else {
        drawerEl.innerHTML = "";
      }
    }
  }

  // 4. Right Picker Panel (弈子 / 裝備 / 變數)
  document.querySelectorAll(".picker-tab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.pickerTab === state.sim.pickerTab);
  });
  const drawer = document.getElementById("pickerFilterDrawer");
  if (drawer) drawer.style.display = (state.sim.pickerFilterOpen || state.sim.pickerTab === "variables") ? "flex" : "none";
  const pUnitFilters = document.getElementById("pickerUnitFilters");
  const pItemFilters = document.getElementById("pickerItemFilters");
  const pVarFilters = document.getElementById("pickerVarFilters");
  if (pUnitFilters) pUnitFilters.style.display = state.sim.pickerTab === "units" ? "flex" : "none";
  if (pItemFilters) pItemFilters.style.display = state.sim.pickerTab === "items" ? "flex" : "none";
  if (pVarFilters) pVarFilters.style.display = state.sim.pickerTab === "variables" ? "flex" : "none";

  const q = normalizeSearch(state.sim.poolSearch.trim());
  const pickerGrid = document.getElementById("simPickerGrid");
  const dropHint = document.getElementById("pickerDropHint");
  const poolMeta = document.getElementById("poolMeta");

  if (pickerGrid) {
    if (state.sim.pickerTab === "units") {
      const poolCountMap = new Map();
      for (const s of state.sim.team) poolCountMap.set(s.unit_id, (poolCountMap.get(s.unit_id) || 0) + 1);

      const filteredPool = state.units
        .filter(u => {
          if (state.sim.poolCost && String(u.cost) !== state.sim.poolCost) return false;
          if (state.sim.poolRole && roleShort(u.quality) !== state.sim.poolRole) return false;
          if (state.sim.poolSyn && !(u.synergies || []).includes(state.sim.poolSyn)) return false;
          if (q) {
            const hay = normalizeSearch([u.name, u.quality, ...(u.synergies || []), u.skill ? u.skill.name : ""].join(" "));
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .slice()
        .sort((a, b) => (b.cost - a.cost) || a.unit_id.localeCompare(b.unit_id));

      if (poolMeta) poolMeta.textContent = `${filteredPool.length} 名弈子`;
      if (dropHint) dropHint.textContent = "拖曳弈子到左側六角格，或直接點擊自動佈陣（依費用由高到低排列）";

      pickerGrid.innerHTML = filteredPool.map(u => {
        const dis = getUnitDisambig(u);
        const placed = poolCountMap.get(u.unit_id) || 0;
        const limit = getUnitCopyLimitState(u.unit_id);
        const src = sanitizeUrl(u.icon || `assets/units/${u.unit_id}.webp`);
        const ch = escapeHtml(u.name.charAt(0));
        return `
          <div class="picker-tile cost-${Number(u.cost) || 1} ${!limit.canAdd ? "is-limit-reached" : ""}" draggable="${limit.canAdd ? "true" : "false"}" data-drag-unit="${escapeHtml(u.unit_id)}" data-pool-add="${escapeHtml(u.unit_id)}" data-tip-unit-card="${escapeHtml(u.unit_id)}">
            ${src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(u.name)}" loading="lazy" data-fallback-img="1"><span class="icon-fallback" style="display:none;">${ch}</span>` : `<span class="icon-fallback">${ch}</span>`}
            <span class="picker-tile-badge num">${u.cost}</span>
            ${!limit.canAdd
              ? `<span class="picker-tile-placed num" style="background:rgba(248,113,113,0.92);color:#fff;">${escapeHtml(limit.shortLabel)}</span>`
              : (placed ? `<span class="picker-tile-placed num">×${placed}</span>` : "")}
            <div class="picker-tile-name">${escapeHtml(u.name)}${dis ? `<span style="color:var(--gold-bright);">(${escapeHtml(roleShort(u.quality))})</span>` : ""}</div>
          </div>`;
      }).join("") || '<div class="empty-state" style="grid-column:1/-1;">無符合條件的弈子</div>';
    } else if (state.sim.pickerTab === "variables") {
      if (pVarFilters) {
        const rBtns = VAR_TIERS.map(r => {
          const active = state.sim.pickerVarRarity === r ? "active" : "";
          const cls = r ? ` var-chip-${escapeHtml(r)}` : "";
          return `<button class="filter-chip${cls} ${active}" data-picker-var-rarity="${escapeHtml(r)}" type="button">${escapeHtml(r ? r + "階" : "全部稀有度")}</button>`;
        }).join("");
        pVarFilters.innerHTML = `<div style="display:flex;gap:4px;flex-wrap:wrap;">${rBtns}</div>`;
      }

      const selectedSet = new Set(state.sim.variables || []);
      const filteredVars = state.variables
        .filter(v => {
          if (!isSimulatorCombatVariable(v)) return false;
          if (state.sim.pickerVarRarity && v.rarity !== state.sim.pickerVarRarity) return false;
          if (q) {
            const hay = normalizeSearch([v.name, v.rarity, v.category, v.desc, ...(v.best_for_synergies || []), ...(v.sub_tags || [])].join(" "));
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .slice()
        .sort((a, b) => {
          const aSel = selectedSet.has(a.var_id) ? 1 : 0;
          const bSel = selectedSet.has(b.var_id) ? 1 : 0;
          if (bSel !== aSel) return bSel - aSel;
          const aMath = hasSimVariableMath(a) ? 1 : 0;
          const bMath = hasSimVariableMath(b) ? 1 : 0;
          if (bMath !== aMath) return bMath - aMath;
          return a.var_id.localeCompare(b.var_id);
        });

      if (poolMeta) poolMeta.textContent = `${filteredVars.length} 戰力變數 (${selectedSet.size}/${MAX_SIM_VARIABLES})`;
      if (dropHint) dropHint.textContent = "僅顯示戰力相關變數，點擊直接加入／移除（單局最多 3 個）";

      pickerGrid.innerHTML = filteredVars.map(v => {
        const isSel = selectedSet.has(v.var_id);
        const src = sanitizeUrl(v.icon || `assets/variables/${v.var_id}.webp`);
        const ch = escapeHtml(v.name.charAt(0));
        return `
          <div class="picker-tile picker-var-tile rarity-${escapeHtml(v.rarity)} ${isSel ? "is-var-selected" : ""}" data-picker-var="${escapeHtml(v.var_id)}" data-tip-sim-var="${escapeHtml(v.var_id)}">
            ${src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(v.name)}" loading="lazy" data-fallback-img="1"><span class="icon-fallback" style="display:none;">${ch}</span>` : `<span class="icon-fallback">${ch}</span>`}
            <span class="picker-tile-badge var-badge-${escapeHtml(v.rarity)}">${escapeHtml(v.rarity)}</span>
            ${isSel ? '<span class="picker-tile-placed" style="background:var(--jade);color:#061214;">已選</span>' : ""}
            <div class="picker-tile-name">${escapeHtml(v.name)}</div>
          </div>`;
      }).join("") || '<div class="empty-state" style="grid-column:1/-1;">無符合條件的戰力變數</div>';
    } else {
      const catTabs = ["全部"].concat(ITEM_CATEGORIES);
      if (pItemFilters) {
        pItemFilters.innerHTML = catTabs.map(c =>
          `<button class="filter-chip ${state.sim.pickerCat === c ? "active" : ""}" data-picker-cat="${escapeHtml(c)}" type="button">${escapeHtml(c)}</button>`
        ).join("");
      }

      const focusSlot = state.sim.team.find(s => s.slotId === state.sim.selectedSlotId);
      const focusUnit = focusSlot ? state.maps.unitById.get(focusSlot.unit_id) : null;

      const filteredItems = state.items
        .filter(it => {
          if (state.sim.pickerCat !== "全部" && it.category !== state.sim.pickerCat) return false;
          if (q) {
            const statsTxt = collectItemStatEntries(it).map(([k, v]) => formatStatEntry(k, v).text);
            const hay = normalizeSearch([it.name, it.category, it.passive_desc || "", (it.conditional_bonus && it.conditional_bonus.trigger) || "", ...statsTxt].join(" "));
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .map(it => focusUnit ? { item: it, ...scoreItemForUnit(it, focusUnit) } : { item: it, exclusive: false, score: 0 })
        .sort((a, b) => (b.exclusive ? 1 : 0) - (a.exclusive ? 1 : 0) || b.score - a.score);

      if (poolMeta) poolMeta.textContent = `${filteredItems.length} 件裝備`;
      if (dropHint) {
        dropHint.textContent = focusUnit
          ? `目前焦點：【${focusUnit.name}】— 拖放裝備至棋盤，或點擊直接為其穿戴`
          : "拖放裝備至左側任一已上陣弈子格，或先選取弈子後點擊穿戴";
      }

      pickerGrid.innerHTML = filteredItems.map(({ item, exclusive }) => {
        const src = sanitizeUrl(item.icon || (item.item_id && !item.is_virtual ? `assets/items/${item.item_id}.webp` : ""));
        const ch = escapeHtml(item.name.charAt(0));
        const gSyn = getItemGrantedSynergy(item);
        const isDup = !!(gSyn && focusUnit && (focusUnit.synergies || []).includes(gSyn));
        return `
          <div class="picker-tile cat-${escapeHtml(item.category)} ${exclusive ? "exclusive-tile" : ""}" draggable="true" data-drag-item="${escapeHtml(item.item_id)}" data-picker-equip="${escapeHtml(item.item_id)}" data-tip-item="${escapeHtml(item.item_id)}" data-tip-unit="${focusUnit ? escapeHtml(focusUnit.unit_id) : ""}">
            ${src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(item.name)}" loading="lazy" data-fallback-img="1"><span class="icon-fallback" style="display:none;">${ch}</span>` : `<span class="icon-fallback">${ch}</span>`}
            ${exclusive ? '<span class="picker-tile-placed" title="專屬推薦">★</span>' : (isDup ? '<span class="picker-tile-placed" style="background:rgba(248,113,113,0.9);color:#fff;" title="該弈子原本已擁有此聯結，穿戴不會重複計算">重複</span>' : "")}
            <div class="picker-tile-name">${escapeHtml(item.name)}</div>
          </div>`;
      }).join("") || '<div class="empty-state" style="grid-column:1/-1;">無符合條件的裝備</div>';
    }
  }

  renderTacticalAdvisor(activeSyns, computedSlots);
}

// === Equipment Picker Modal ===
export function openEquipModal(slotId, equipIndex) {
  state.sim.modal.open = true;
  state.sim.modal.slotId = slotId;
  state.sim.modal.itemIndex = equipIndex;
  state.sim.modal.search = "";
  const inp = document.getElementById("modalItemSearch");
  if (inp) inp.value = "";
  const modal = document.getElementById("equipModal");
  if (modal) modal.classList.add("open");
  renderEquipModal();
}

export function closeEquipModal() {
  state.sim.modal.open = false;
  const modal = document.getElementById("equipModal");
  if (modal) modal.classList.remove("open");
}

export function renderEquipModal() {
  if (!state.sim.modal.open) return;
  const slot = state.sim.team.find(s => s.slotId === state.sim.modal.slotId);
  if (!slot) { closeEquipModal(); return; }
  const u = state.maps.unitById.get(slot.unit_id);

  document.getElementById("equipModalTitle").textContent = `為 ${u.name}（裝備槽 ${state.sim.modal.itemIndex + 1}）選擇裝備`;
  document.getElementById("equipModalSub").textContent = `定位：${u.quality} ｜ 聯結：${(u.synergies || []).join(" · ")}`;

  const tabs = ["全部"].concat(ITEM_CATEGORIES);
  document.getElementById("modalCatTabs").innerHTML = tabs.map(c =>
    `<button class="filter-chip ${state.sim.modal.category === c ? "active" : ""}" data-modal-cat="${escapeHtml(c)}" type="button">${escapeHtml(c)}</button>`
  ).join("");

  const q = normalizeSearch(state.sim.modal.search.trim());
  const scored = state.items
    .filter(it => {
      if (state.sim.modal.category !== "全部" && it.category !== state.sim.modal.category) return false;
      if (q) {
        const statsTxt = collectItemStatEntries(it).map(([k, v]) => formatStatEntry(k, v).text);
        const hay = normalizeSearch([it.name, it.category, it.passive_desc || "", (it.conditional_bonus && it.conditional_bonus.trigger) || "", ...statsTxt].join(" "));
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map(it => ({ item: it, ...scoreItemForUnit(it, u) }))
    .sort((a, b) => (b.exclusive ? 1 : 0) - (a.exclusive ? 1 : 0) || b.score - a.score);

  const grid = document.getElementById("modalItemGrid");
  if (scored.length === 0) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">沒有符合條件的裝備</div>';
    return;
  }

  grid.innerHTML = scored.map(({ item, exclusive }) => {
    const stats = collectItemStatEntries(item);
    const firstStat = stats.length ? formatStatEntry(stats[0][0], stats[0][1]).text : (item.passive_desc ? (item.category === "轉職代面" ? item.passive_name || "特殊效果" : "特效裝備") : "");
    const gSyn = getItemGrantedSynergy(item);
    const isDup = !!(gSyn && u && (u.synergies || []).includes(gSyn));
    return `
      <div class="modal-item-tile cat-${escapeHtml(item.category)} ${exclusive ? "exclusive" : ""}" data-pick-item="${escapeHtml(item.item_id)}" title="${escapeHtml(buildItemHoverTitle(item))}">
        ${exclusive ? '<span class="slot-excl-star" style="top:6px;right:6px;" title="專屬推薦">★</span>' : ""}
        ${renderItemIcon(item, "md")}
        <div style="font-weight:700;font-size:12px;color:var(--text-main);line-height:1.25;word-break:break-word;">${escapeHtml(item.name)}</div>
        <span class="cat-badge ${escapeHtml(item.category)}" style="font-size:10px;padding:0 6px;">${escapeHtml(item.category)}</span>
        ${isDup ? `<span class="emblem-warn-pill" style="font-size:9.5px;margin:0;">⚠ 已有【${escapeHtml(gSyn)}】</span>` : (firstStat ? `<span class="muted-note" style="font-size:10.5px;color:${exclusive ? "var(--gold-bright)" : "var(--text-sub)"};">${escapeHtml(firstStat)}</span>` : "")}
      </div>`;
  }).join("");
}

// === Variable Picker Modal & Actions (Max 3 per game) ===
export function openVarModal(slotIdx) {
  state.sim.varModal.open = true;
  state.sim.varModal.slotIdx = Math.max(0, Math.min(MAX_SIM_VARIABLES - 1, Number(slotIdx) || 0));
  state.sim.varModal.search = "";
  const inp = document.getElementById("modalVarSearch");
  if (inp) inp.value = "";
  const modal = document.getElementById("varModal");
  if (modal) modal.classList.add("open");
  renderVarModal();
}

export function closeVarModal() {
  state.sim.varModal.open = false;
  const modal = document.getElementById("varModal");
  if (modal) modal.classList.remove("open");
}

export function renderVarModal() {
  if (!state.sim.varModal.open) return;
  const idx = state.sim.varModal.slotIdx;
  const curList = state.sim.variables || [];
  const curId = curList[idx] || null;
  const curVar = curId ? state.maps.varById.get(curId) : null;
  const titleEl = document.getElementById("varModalTitle");
  if (titleEl) titleEl.textContent = `選擇第 ${idx + 1} 格變數（上限 ${MAX_SIM_VARIABLES} 個）${curVar ? " · 目前：" + curVar.name : ""}`;

  const rmBtn = document.getElementById("btnModalRemoveVar");
  if (rmBtn) rmBtn.style.display = curVar ? "inline-flex" : "none";

  const rarityWrap = document.getElementById("varModalRarityTabs");
  if (rarityWrap) {
    rarityWrap.innerHTML = VAR_TIERS.map(r => {
      const cls = r ? ` var-chip-${escapeHtml(r)}` : "";
      const active = state.sim.varModal.rarity === r ? "active" : "";
      return `<button class="filter-chip${cls} ${active}" data-var-modal-rarity="${escapeHtml(r)}" type="button">${escapeHtml(r ? r + "階" : "全部稀有度")}</button>`;
    }).join("");
  }

  const q = normalizeSearch((state.sim.varModal.search || "").trim());
  const selectedSet = new Set(curList);
  const filtered = state.variables
    .filter(v => {
      if (!isSimulatorCombatVariable(v)) return false;
      if (state.sim.varModal.rarity && v.rarity !== state.sim.varModal.rarity) return false;
      if (q) {
        const hay = normalizeSearch([v.name, v.rarity, v.category, v.desc, ...(v.best_for_synergies || []), ...(v.sub_tags || [])].join(" "));
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => {
      const aMath = hasSimVariableMath(a) ? 1 : 0;
      const bMath = hasSimVariableMath(b) ? 1 : 0;
      if (bMath !== aMath) return bMath - aMath;
      return a.var_id.localeCompare(b.var_id);
    });

  const grid = document.getElementById("modalVarGrid");
  if (!grid) return;
  if (filtered.length === 0) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">沒有符合條件的戰力變數</div>';
    return;
  }

  grid.innerHTML = filtered.map(v => {
    const isSel = selectedSet.has(v.var_id);
    const eff = getSimVariableEffectSummary(v);
    return `
      <div class="modal-item-tile modal-var-tile rarity-${escapeHtml(v.rarity)} ${isSel ? "is-var-selected" : ""}" data-pick-var-modal="${escapeHtml(v.var_id)}" title="${escapeHtml(v.desc)}">
        ${renderVarIcon(v, "md")}
        <div style="font-weight:700;font-size:12px;color:var(--text-main);line-height:1.25;">${escapeHtml(v.name)}</div>
        <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:center;">
          <span class="var-tier-pill ${escapeHtml(v.rarity)}" style="font-size:9.5px;padding:0 5px;">${escapeHtml(v.rarity)}階</span>
        </div>
        ${eff ? `<span class="var-modal-eff">${escapeHtml(eff)}</span>` : `<span class="muted-note" style="font-size:10px;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(v.desc)}</span>`}
        ${isSel ? '<span class="slot-excl-star" style="top:5px;right:6px;font-size:10px;color:var(--jade-text);" title="已在槽位中">✓</span>' : ""}
      </div>`;
  }).join("");
}

export function addSimVariable(varId, targetSlotIdx) {
  const v = state.maps.varById.get(varId);
  if (!v) return false;
  if (!Array.isArray(state.sim.variables)) state.sim.variables = [];
  const existingIdx = state.sim.variables.indexOf(varId);

  if (targetSlotIdx == null) {
    // Toggle from right picker
    if (existingIdx !== -1) {
      state.sim.variables.splice(existingIdx, 1);
      renderSimulator();
      showToast(`已移除變數【${v.name}】。`);
      return true;
    }
    if (state.sim.variables.length >= MAX_SIM_VARIABLES) {
      showToast(`一局最多只能使用 ${MAX_SIM_VARIABLES} 個變數，請先移除一個再加入。`, "error");
      return false;
    }
    state.sim.variables.push(varId);
    renderSimulator();
    showToast(`已加入變數【${v.name}】(${state.sim.variables.length}/${MAX_SIM_VARIABLES})`, "success");
    return true;
  }

  // Replace or place at specific slotIdx from modal
  if (existingIdx !== -1 && existingIdx !== targetSlotIdx) {
    state.sim.variables.splice(existingIdx, 1);
  }
  if (targetSlotIdx < state.sim.variables.length) {
    state.sim.variables[targetSlotIdx] = varId;
  } else if (state.sim.variables.length < MAX_SIM_VARIABLES) {
    state.sim.variables.push(varId);
  }
  renderSimulator();
  showToast(`已套用變數【${v.name}】(${state.sim.variables.length}/${MAX_SIM_VARIABLES})`, "success");
  return true;
}

export function removeSimVariable(slotIdx) {
  if (!Array.isArray(state.sim.variables)) return;
  if (slotIdx >= 0 && slotIdx < state.sim.variables.length) {
    const removed = state.maps.varById.get(state.sim.variables[slotIdx]);
    state.sim.variables.splice(slotIdx, 1);
    hideEquipTooltip();
    renderSimulator();
    if (removed) showToast(`已移除變數【${removed.name}】。`);
  }
}

export function clearSimVariables() {
  state.sim.variables = [];
  hideEquipTooltip();
  renderSimulator();
  showToast("已清空所有局內變數。");
}

// === Team Actions & One-Click Loaders ===
export function addUnitToTeam(unitId) {
  const u = state.maps.unitById.get(unitId);
  if (!u) return false;
  const copyLimit = getUnitCopyLimitState(unitId);
  if (!copyLimit.canAdd) {
    showToast(`無法加入「${u.name}」：${copyLimit.reason}`, "error");
    return false;
  }
  const pop = getCurrentPopState();
  if (pop.current >= pop.maxCap) {
    showToast(`隊伍人口已達上限 (${pop.current}/${pop.maxCap})，請先移除一名弈子或提升人口上限。`, "error");
    return false;
  }
  const pos = findEmptyHexForUnit(u);
  if (!pos) {
    showToast("棋盤已無空位。", "error");
    return false;
  }
  const newSlot = {
    slotId: "slot_" + (state.sim.nextSlotSeq++),
    unit_id: unitId,
    star: 1,
    row: pos.row,
    col: pos.col,
    items: [null, null, null]
  };
  if (!state.sim.pinnedAdvisorCompId && state.sim.lastTopAdvisorCompId && (state.sim.lastTopAdvisorMissingIds || []).includes(unitId)) {
    state.sim.pinnedAdvisorCompId = state.sim.lastTopAdvisorCompId;
  }
  state.sim.team.push(newSlot);
  state.sim.selectedSlotId = newSlot.slotId;
  renderSimulator();
  const nextPop = getCurrentPopState();
  showToast(`已將「${u.name}」部署至第${pos.row + 1}排${pos.col + 1}列 (${nextPop.current}/${nextPop.maxCap})`, "success");
  return true;
}

export function copyTeamSummary() {
  if (state.sim.team.length === 0) {
    showToast("目前隊伍為空，無法複製配置。", "error");
    return;
  }
  const activeSyns = computeActiveSynergies();
  const pop = computePopulationState(activeSyns);
  const synLines = activeSyns
    .filter(s => s.activeTier)
    .map(s => `${s.syn.name}(${s.count}/${s.activeTier.count}${s.emblemCount ? `, +${s.emblemCount}代面` : ""}${s.varCount ? `, +${s.varCount}變數` : ""})`)
    .join("、") || "無啟用聯結";

  const selectedVars = getSelectedSimVariables();
  const varLine = selectedVars.length
    ? `局內變數 (${selectedVars.length}/${MAX_SIM_VARIABLES})：` + selectedVars.map(v => `${v.name}(${v.rarity})`).join("、")
    : "";

  let totalDps = 0, totalEhp = 0, totalHp = 0;
  const ordered = state.sim.team.slice().sort((a, b) => (a.row * 10 + a.col) - (b.row * 10 + b.col));
  const computedList = ordered.map(slot => ({ slot, calc: computeSlotStats(slot, activeSyns) }));
  const summons = syncSummonPlacements(activeSyns, computedList);

  const unitLines = computedList.map(({ slot, calc }, i) => {
    totalDps += calc.final.estDps;
    totalEhp += calc.final.ehp;
    totalHp += calc.final.hp;
    const dis = getUnitDisambig(calc.unit);
    const eqNames = calc.equippedItems.map(it => it.name).join(", ") || "無裝備";
    const posLabel = `${slot.row < 2 ? "前" : "後"}${slot.row + 1}-${slot.col + 1}`;
    return `${i + 1}. [${posLabel}] ${calc.unit.name}${dis ? "[" + dis + "]" : ""} (${slot.star}★ / ${calc.unit.cost}費) | 裝備: ${eqNames} | 生命 ${formatNum(calc.final.hp)} · 攻擊 ${formatNum(calc.final.atk)} · DPS ${formatNum(calc.final.estDps)} · EHP ${formatNum(calc.final.ehp)}`;
  });

  const activeSummons = summons.filter(sm => !sm.placeable || sm.isPlaced);
  for (const sm of activeSummons) {
    totalDps += sm.final.estDps;
    totalEhp += sm.final.ehp;
    totalHp += sm.final.hp;
  }
  const summonLines = activeSummons.length
    ? ["召喚單位：" + activeSummons.map(sm => `${sm.name}(${sm.star}★${sm.popCost ? ", 佔1人口" : ", 不佔人口"}, DPS ${formatNum(sm.final.estDps)}, EHP ${formatNum(sm.final.ehp)})`).join("、")]
    : [];

  const title = (state.sim.lineupName || "自訂陣容").trim();
  const text = [
    `【燕雲十六聲 · 江湖弈｜${title}】(${pop.current}/${pop.maxCap})`,
    ...(varLine ? [varLine] : []),
    `啟用聯結：${synLines}`,
    `隊伍總計：總秒傷 ${formatNum(totalDps)} ｜ 總EHP ${formatNum(totalEhp)} ｜ 總生命 ${formatNum(totalHp)}`,
    ...unitLines,
    ...summonLines
  ].join("\n");

  const fallbackCopy = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast("已複製陣容配置到剪貼簿！", "success");
    } catch (e) {
      showToast("複製失敗，請手動選取內容。", "error");
    }
    ta.remove();
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => showToast("已複製陣容配置到剪貼簿！", "success"),
      () => fallbackCopy()
    );
  } else {
    fallbackCopy();
  }
}

export function applyBuildToSimulator(unitId, buildIdx, switchTabFn) {
  const u = state.maps.unitById.get(unitId);
  const builds = state.maps.buildsByUnitId.get(unitId) || [];
  const build = builds[buildIdx];
  if (!u || !build) return;

  let slot = state.sim.team.find(s => s.unit_id === unitId);
  if (!slot) {
    const copyLimit = getUnitCopyLimitState(unitId);
    if (!copyLimit.canAdd) {
      showToast(`無法加入「${u.name}」：${copyLimit.reason}`, "error");
      return;
    }
    const pop = getCurrentPopState();
    if (pop.current >= pop.maxCap) {
      showToast(`模擬器已滿 ${pop.maxCap} 人口，請先移除一名弈子再套用。`, "error");
      return;
    }
    const pos = findEmptyHexForUnit(u);
    slot = {
      slotId: "slot_" + (state.sim.nextSlotSeq++),
      unit_id: unitId,
      star: u.cost <= 3 ? 2 : 2,
      row: pos ? pos.row : 0,
      col: pos ? pos.col : 0,
      items: [null, null, null]
    };
    state.sim.team.push(slot);
  }

  const eqIds = [null, null, null];
  (build.core_items || []).slice(0, 3).forEach((inm, i) => {
    const it = state.maps.itemByName.get(inm);
    if (it) eqIds[i] = it.item_id;
  });
  slot.items = eqIds;
  state.sim.selectedSlotId = slot.slotId;

  if (switchTabFn) switchTabFn("simulator");
  renderSimulator();
  showToast(`已將「${u.name}」的【${build.build_name}】3 件核心裝備套用至模擬器！`, "success");
}

export function loadCompIntoSimulator(compId, switchTabFn) {
  const cp = state.maps.compById.get(compId);
  if (!cp) return;

  const frontQueue = [];
  const backQueue = [];
  for (const c of [3, 2, 4, 1, 5, 0, 6]) { frontQueue.push({ row: 0, col: c }); }
  for (const c of [3, 2, 4, 1, 5, 0, 6]) { frontQueue.push({ row: 1, col: c }); }
  for (const c of [3, 2, 4, 1, 5, 0, 6]) { backQueue.push({ row: 3, col: c }); }
  for (const c of [3, 2, 4, 1, 5, 0, 6]) { backQueue.push({ row: 2, col: c }); }

  const used = new Set();
  const takePos = (preferFront) => {
    const primary = preferFront ? frontQueue : backQueue;
    const secondary = preferFront ? backQueue : frontQueue;
    for (const p of primary) {
      const k = `${p.row},${p.col}`;
      if (!used.has(k)) { used.add(k); return p; }
    }
    for (const p of secondary) {
      const k = `${p.row},${p.col}`;
      if (!used.has(k)) { used.add(k); return p; }
    }
    return { row: 0, col: 0 };
  };

  state.sim.team = [];
  state.sim.summonPlacements = {};
  state.sim.dismissedSummons = [];
  state.sim.pinnedAdvisorCompId = null;
  state.sim.lineupName = cp.title || "自訂陣容";
  const titleInput = document.getElementById("simLineupName");
  if (titleInput) titleInput.value = state.sim.lineupName;

  const capLimit = Math.max(state.sim.basePopCap || 10, 10);
  let focusSlotId = null;
  for (const cu of (cp.units || []).slice(0, capLimit)) {
    const u = (cu.unit_id && state.maps.unitById.get(cu.unit_id)) || state.units.find(x => x.name === cu.name);
    if (!u) continue;
    const copyLimit = getUnitCopyLimitState(u.unit_id);
    if (!copyLimit.canAdd) continue;
    const r = roleShort(u.quality);
    const rng = Number(u.stats && u.stats.range) || 1;
    const isFront = cu.role === "主坦" || ((r === "禦" || r === "戰") && rng <= 2 && cu.role !== "主C");
    const pos = takePos(isFront);
    const eqIds = [null, null, null];
    (cu.recommended_items || []).slice(0, 3).forEach((inm, idx) => {
      const it = state.maps.itemByName.get(inm);
      if (it) eqIds[idx] = it.item_id;
    });
    const slot = {
      slotId: "slot_" + (state.sim.nextSlotSeq++),
      unit_id: u.unit_id,
      star: cu.target_star || 2,
      row: pos.row,
      col: pos.col,
      items: eqIds
    };
    state.sim.team.push(slot);
    if (cu.role === "主C" || !focusSlotId) focusSlotId = slot.slotId;
  }

  state.sim.selectedSlotId = focusSlotId;
  if (switchTabFn) switchTabFn("simulator");
  renderSimulator();
  showToast(`已一鍵載入【${cp.title}】（${state.sim.team.length} 名弈子與推薦裝備）！`, "success");
}

// === Drag & Drop + Tooltip Event Delegation ===
export function initBuilderDragAndDrop() {
  let dragPayload = null; // { kind: "unit" | "item" | "hexSlot" | "summonHex", id, slotId, summonId }

  document.addEventListener("dragstart", (e) => {
    hideEquipTooltip();
    const unitTile = e.target.closest("[data-drag-unit]");
    if (unitTile) {
      if (unitTile.classList.contains("is-limit-reached")) {
        e.preventDefault();
        return;
      }
      dragPayload = { kind: "unit", id: unitTile.dataset.dragUnit };
      e.dataTransfer.effectAllowed = "copyMove";
      e.dataTransfer.setData("text/plain", "unit:" + dragPayload.id);
      return;
    }
    const itemTile = e.target.closest("[data-drag-item]");
    if (itemTile) {
      dragPayload = { kind: "item", id: itemTile.dataset.dragItem };
      e.dataTransfer.effectAllowed = "copy";
      e.dataTransfer.setData("text/plain", "item:" + dragPayload.id);
      hideEquipTooltip();
      return;
    }
    const summonCell = e.target.closest(".hex-cell.is-summon[data-summon-id]");
    if (summonCell) {
      dragPayload = { kind: "summonHex", summonId: summonCell.dataset.summonId };
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", "summon:" + dragPayload.summonId);
      return;
    }
    const hexCell = e.target.closest(".hex-cell.occupied[data-slot-id]");
    if (hexCell) {
      dragPayload = { kind: "hexSlot", slotId: hexCell.dataset.slotId };
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", "slot:" + dragPayload.slotId);
    }
  });

  document.addEventListener("dragend", () => {
    dragPayload = null;
    document.querySelectorAll(".hex-cell.drag-over").forEach(el => el.classList.remove("drag-over"));
    const pp = document.getElementById("simPickerPanel");
    if (pp) pp.classList.remove("drop-remove-ready");
  });

  document.addEventListener("dragover", (e) => {
    if (!dragPayload) return;
    const hexCell = e.target.closest(".hex-cell[data-hex-row]");
    if (hexCell) {
      if (dragPayload.kind === "item" && (!hexCell.classList.contains("occupied") || hexCell.classList.contains("is-summon"))) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = (dragPayload.kind === "hexSlot" || dragPayload.kind === "summonHex") ? "move" : "copy";
      document.querySelectorAll(".hex-cell.drag-over").forEach(el => {
        if (el !== hexCell) el.classList.remove("drag-over");
      });
      hexCell.classList.add("drag-over");
      return;
    }
    if ((dragPayload.kind === "hexSlot" || dragPayload.kind === "summonHex") && e.target.closest("#simPickerPanel")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      document.getElementById("simPickerPanel").classList.add("drop-remove-ready");
    }
  });

  document.addEventListener("dragleave", (e) => {
    const hexCell = e.target.closest(".hex-cell[data-hex-row]");
    if (hexCell && !hexCell.contains(e.relatedTarget)) {
      hexCell.classList.remove("drag-over");
    }
    const pp = document.getElementById("simPickerPanel");
    if (pp && !pp.contains(e.relatedTarget)) {
      pp.classList.remove("drop-remove-ready");
    }
  });

  document.addEventListener("drop", (e) => {
    if (!dragPayload) return;
    const payload = dragPayload;
    dragPayload = null;
    document.querySelectorAll(".hex-cell.drag-over").forEach(el => el.classList.remove("drag-over"));
    const pp = document.getElementById("simPickerPanel");
    if (pp) pp.classList.remove("drop-remove-ready");

    const hexCell = e.target.closest(".hex-cell[data-hex-row]");
    if (hexCell) {
      e.preventDefault();
      const row = Number(hexCell.dataset.hexRow);
      const col = Number(hexCell.dataset.hexCol);
      if (payload.kind === "unit") {
        placeUnitAtHex(payload.id, row, col);
      } else if (payload.kind === "hexSlot") {
        moveOrSwapHex(payload.slotId, row, col);
      } else if (payload.kind === "summonHex") {
        moveOrSwapSummonHex(payload.summonId, row, col);
      } else if (payload.kind === "item") {
        const targetSlot = getSlotAtHex(row, col);
        if (targetSlot) equipItemToSlot(targetSlot.slotId, payload.id, null);
      }
      return;
    }

    if (payload.kind === "hexSlot" && e.target.closest("#simPickerPanel")) {
      e.preventDefault();
      removeSlotById(payload.slotId);
      showToast("已將弈子移出棋盤。");
    } else if (payload.kind === "summonHex" && e.target.closest("#simPickerPanel")) {
      e.preventDefault();
      removeSummonFromBoard(payload.summonId);
    }
  });
}

export function initTooltipDelegation() {
  const tipSelector = "[data-tip-item], [data-tip-tier], [data-tip-unit-card], [data-tip-sim-var]";
  document.addEventListener("mouseover", (e) => {
    const tipTarget = e.target.closest("[data-tip-item]");
    if (tipTarget) {
      showEquipTooltip(tipTarget.dataset.tipItem, tipTarget.dataset.tipUnit || "", e.clientX, e.clientY);
      return;
    }
    const simVarTarget = e.target.closest("[data-tip-sim-var]");
    if (simVarTarget) {
      showSimVarTooltip(simVarTarget.dataset.tipSimVar, e.clientX, e.clientY);
      return;
    }
    const tierTipTarget = e.target.closest("[data-tip-tier]");
    if (tierTipTarget) {
      showTierTooltip(tierTipTarget.dataset.tipTier, e.clientX, e.clientY);
      return;
    }
    const unitTipTarget = e.target.closest("[data-tip-unit-card]");
    if (unitTipTarget) {
      showUnitTooltip(unitTipTarget.dataset.tipUnitCard, unitTipTarget.dataset.tipSlot || "", e.clientX, e.clientY);
    }
  });
  document.addEventListener("mousemove", (e) => {
    if (e.target.closest(tipSelector)) {
      positionEquipTooltip(e.clientX, e.clientY);
    }
  });
  document.addEventListener("mouseout", (e) => {
    const tipTarget = e.target.closest(tipSelector);
    if (tipTarget && (!e.relatedTarget || !tipTarget.contains(e.relatedTarget))) {
      const nextTip = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest(tipSelector) : null;
      if (!nextTip) hideEquipTooltip();
    }
  });
  document.addEventListener("mouseleave", (e) => {
    if (e.target && (e.target.id === "simHexBoard" || e.target.id === "simPickerGrid")) {
      hideEquipTooltip();
    }
  }, true);
}

export function loadComboIntoSimulator(comboId, switchTabFn) {
  const cb = state.maps.comboById.get(comboId);
  if (!cb) return;
  const unitPieces = (cb.pieces || []).filter(p => p.type === "unit" && state.maps.unitById.has(p.id));
  const itemPieces = (cb.pieces || []).filter(p => (p.type === "item" || p.type === "emblem") && state.maps.itemById.has(p.id));
  const varPieces = (cb.pieces || []).filter(p => p.type === "variable" && isSimulatorCombatVariable(state.maps.varById.get(p.id)));

  if (varPieces.length > 0) {
    state.sim.variables = varPieces.slice(0, MAX_SIM_VARIABLES).map(p => p.id);
  }

  let addedSlot = null;
  for (const up of unitPieces) {
    let existing = state.sim.team.find(s => s.unit_id === up.id);
    if (!existing) {
      if (addUnitToTeam(up.id)) {
        existing = state.sim.team[state.sim.team.length - 1];
      }
    }
    if (existing && !addedSlot) addedSlot = existing;
  }

  let equippedCount = 0;
  if (addedSlot) {
    state.sim.selectedSlotId = addedSlot.slotId;
    for (const ip of itemPieces) {
      if (addedSlot.items.includes(ip.id)) continue;
      const emptyIdx = addedSlot.items.findIndex(x => !x);
      if (emptyIdx !== -1) {
        addedSlot.items[emptyIdx] = ip.id;
        equippedCount++;
      }
    }
  } else if (itemPieces.length > 0 && state.sim.selectedSlotId) {
    const selSlot = state.sim.team.find(s => s.slotId === state.sim.selectedSlotId);
    if (selSlot) {
      for (const ip of itemPieces) {
        const emptyIdx = selSlot.items.findIndex(x => !x);
        if (emptyIdx !== -1) {
          selSlot.items[emptyIdx] = ip.id;
          equippedCount++;
        }
      }
    }
  }

  if (typeof switchTabFn === "function") switchTabFn("simulator");
  renderSimulator();
  const varSuffix = varPieces.length > 0 ? `、${Math.min(MAX_SIM_VARIABLES, varPieces.length)} 個變數` : "";
  if (addedSlot) {
    showToast(`已將【${cb.title}】核心弈子、${equippedCount} 件裝備${varSuffix}帶入模擬器！`, "success");
  } else if (equippedCount > 0 || varPieces.length > 0) {
    showToast(`已套用【${cb.title}】${equippedCount ? equippedCount + " 件裝備" : ""}${varSuffix}！`, "success");
  } else {
    showToast(`已切換至模擬器：請先放上欲測試的弈子，再穿戴【${cb.title}】所需裝備。`);
  }
}
