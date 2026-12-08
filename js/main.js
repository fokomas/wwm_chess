import {
  state,
  importState,
  VARIABLES_SCHEMA_SAMPLE,
  applyTheme,
  initTheme,
  showToast
} from "./state.js";
import {
  downloadJson,
  ensureRecommendationsLoaded,
  handleJsonImport,
  initCoreData,
  registerDataHooks,
  resetToBuiltInData,
  scheduleRecommendationsPrefetch
} from "./data.js";
import {
  executeAdvisorCraft,
  executeAdvisorPivot,
  executeAdvisorReequip,
  fillMissingUnitsForComp,
  loadAdvisorDemoPreset,
  registerAdvisorHooks,
  undoAdvisorAction
} from "./advisor.js";
import {
  closeMobileDetailSheet,
  openMobileDetailSheet,
  renderItemDetailPanel,
  renderItemsTab,
  renderUnitDetailPanel,
  renderUnitsTab,
  renderVariablesTab
} from "./ui-encyclopedia.js";
import {
  addUnitToTeam,
  applyBuildToSimulator,
  closeEquipModal,
  closeMobileSimSheet,
  copyTeamSummary,
  equipItemToSlot,
  hideEquipTooltip,
  initBuilderDragAndDrop,
  initTooltipDelegation,
  loadCompIntoSimulator,
  openEquipModal,
  openMobileSimSheet,
  removeSlotById,
  renderEquipModal,
  renderMobileSimSheet,
  renderSimulator
} from "./ui-builder.js";
import { renderComps, renderTierList } from "./ui-comps.js";

// === Global Render & Tab Switching ===
export function renderAll() {
  renderUnitsTab();
  renderItemsTab();
  renderVariablesTab();
  renderSimulator();
  renderComps();
  renderTierList();
}

export function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".tab-btn, .mob-nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-view").forEach(sec => {
    sec.classList.toggle("active", sec.id === "tab-" + tabName);
  });
  closeMobileDetailSheet();
  closeMobileSimSheet();

  // On-demand lazy load for heavy recommendations.json (656 KB) when entering Comps or Simulator
  if ((tabName === "comps" || tabName === "simulator") && !state.loading.recsLoaded) {
    ensureRecommendationsLoaded();
    if (tabName === "comps") renderComps();
    if (tabName === "simulator") renderSimulator();
  }
}

// === Wire Module Callbacks ===
registerAdvisorHooks({
  renderSimulator
});

registerDataHooks({
  renderAll,
  switchTab,
  onRecommendationsReady: () => {
    renderUnitDetailPanel();
    renderItemDetailPanel();
    renderSimulator();
    renderComps();
  }
});

// === Event Delegation ===
function bindEvents() {
  initBuilderDragAndDrop();
  initTooltipDelegation();

  document.addEventListener("click", (e) => {
    const t = e.target;

    // Close export dropdown if clicking outside
    const expMenu = document.getElementById("exportDropdown");
    if (expMenu && !t.closest(".dropdown") && expMenu.classList.contains("open")) {
      expMenu.classList.remove("open");
    }

    if (t.closest("#btnThemeToggle")) {
      applyTheme(state.theme === "light" ? "dark" : "light");
      return;
    }

    const tabBtn = t.closest(".tab-btn, .mob-nav-btn");
    if (tabBtn) { switchTab(tabBtn.dataset.tab); return; }

    if (t.closest("#btnImportJson")) {
      importState.targetTab = null;
      const inp = document.getElementById("jsonImportInput");
      inp.value = "";
      inp.click();
      return;
    }

    if (t.closest("#btnImportVariables, #btnImportVariablesHero")) {
      importState.targetTab = "variables";
      const inp = document.getElementById("jsonImportInput");
      inp.value = "";
      inp.click();
      return;
    }

    if (t.closest("#btnCopyVarTemplate")) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(VARIABLES_SCHEMA_SAMPLE).then(
          () => showToast("已複製 variables.json 範本格式到剪貼簿！", "success"),
          () => showToast("複製失敗，請手動選取範本內容。", "error")
        );
      } else {
        showToast("請手動選取下方 JSON 範本複製。", "error");
      }
      return;
    }

    if (t.closest("#btnExportMenu")) {
      if (expMenu) expMenu.classList.toggle("open");
      return;
    }

    const expBtn = t.closest("[data-export]");
    if (expBtn) {
      const kind = expBtn.dataset.export;
      if (expMenu) expMenu.classList.remove("open");
      const doExport = async () => {
        if ((kind === "recommendations" || kind === "all") && !state.loading.recsLoaded) {
          await ensureRecommendationsLoaded();
        }
        if (kind === "items") downloadJson("items.json", state.items);
        else if (kind === "units") downloadJson("units.json", state.units);
        else if (kind === "synergies") downloadJson("synergies.json", state.synergies);
        else if (kind === "recommendations") downloadJson("recommendations.json", state.recommendations);
        else if (kind === "tier_lists") downloadJson("tier_lists.json", state.tierLists);
        else if (kind === "variables") downloadJson("variables.json", state.variables);
        else downloadJson("all_data.json", { items: state.items, units: state.units, synergies: state.synergies, recommendations: state.recommendations, tier_lists: state.tierLists, variables: state.variables });
        showToast(`已匯出 ${kind === "all" ? "all_data.json" : kind + ".json"}`, "success");
      };
      doExport();
      return;
    }

    if (t.closest("#btnResetData")) {
      resetToBuiltInData();
      return;
    }

    // Tab 1A: Units Encyclopedia Filters
    const unitCostChip = t.closest("[data-unit-cost]");
    if (unitCostChip) {
      state.unitEncy.cost = unitCostChip.dataset.unitCost;
      renderUnitsTab();
      return;
    }
    const unitRoleChip = t.closest("[data-unit-role]");
    if (unitRoleChip) {
      state.unitEncy.role = unitRoleChip.dataset.unitRole;
      renderUnitsTab();
      return;
    }
    const unitSynBtn = t.closest("[data-unit-syn]");
    if (unitSynBtn) {
      const sn = unitSynBtn.dataset.unitSyn || "";
      state.unitEncy.synergy = (sn && state.unitEncy.synergy === sn) ? "" : sn;
      renderUnitsTab();
      return;
    }
    if (t.closest("#btnClearUnitSyn")) {
      state.unitEncy.synergy = "";
      renderUnitsTab();
      return;
    }
    if (t.closest("#btnMobileSynExpand")) {
      state.unitEncy.mobileSynExpanded = !state.unitEncy.mobileSynExpanded;
      renderUnitsTab();
      return;
    }
    if (t.closest("#btnClearUnitFilters")) {
      state.unitEncy.search = "";
      state.unitEncy.cost = "";
      state.unitEncy.role = "";
      state.unitEncy.synergy = "";
      const us = document.getElementById("unitSearch");
      if (us) us.value = "";
      renderUnitsTab();
      return;
    }

    // Tab 1B: Items Encyclopedia Filters
    const itemCatBtn = t.closest("[data-item-cat]");
    if (itemCatBtn) {
      state.itemEncy.category = itemCatBtn.dataset.itemCat || "";
      renderItemsTab();
      return;
    }
    const itemStatBtn = t.closest("[data-item-stat]");
    if (itemStatBtn) {
      state.itemEncy.statFilter = itemStatBtn.dataset.itemStat || "";
      renderItemsTab();
      return;
    }
    if (t.closest("#btnClearItemFilters")) {
      state.itemEncy.search = "";
      state.itemEncy.category = "";
      state.itemEncy.statFilter = "";
      const is = document.getElementById("itemSearch");
      if (is) is.value = "";
      renderItemsTab();
      return;
    }

    // Tab 1C: Variables Encyclopedia Filters
    const varTierBtn = t.closest("[data-var-tier]");
    if (varTierBtn) {
      state.varEncy.tier = varTierBtn.dataset.varTier || "";
      renderVariablesTab();
      return;
    }
    const varCatBtn = t.closest("[data-var-cat]");
    if (varCatBtn) {
      state.varEncy.category = varCatBtn.dataset.varCat || "";
      renderVariablesTab();
      return;
    }
    if (t.closest("#btnClearVarFilters")) {
      state.varEncy.search = "";
      state.varEncy.tier = "";
      state.varEncy.category = "";
      state.varEncy.synergy = "";
      const vs = document.getElementById("varSearch");
      if (vs) vs.value = "";
      const vsyn = document.getElementById("varSynSelect");
      if (vsyn) vsyn.value = "";
      renderVariablesTab();
      return;
    }

    // Select Unit / Jump Unit -> Units Encyclopedia (with Mobile Bottom Sheet)
    const selUnit = t.closest("[data-select-unit], [data-jump-unit]");
    if (selUnit) {
      const uid = selUnit.dataset.selectUnit || selUnit.dataset.jumpUnit;
      const isJump = !!selUnit.dataset.jumpUnit;
      state.unitEncy.selectedId = uid;
      state.unitEncy.selectedBuildIdx = 0;
      if (isJump && state.activeTab !== "units") switchTab("units");
      if (!state.loading.recsLoaded) ensureRecommendationsLoaded();
      renderUnitsTab();
      if (window.innerWidth <= 767) {
        openMobileDetailSheet("unit", uid);
      }
      return;
    }

    const buildTabBtn = t.closest("[data-build-idx]");
    if (buildTabBtn) {
      state.unitEncy.selectedBuildIdx = Number(buildTabBtn.dataset.buildIdx) || 0;
      renderUnitDetailPanel();
      return;
    }

    const applyBuildBtn = t.closest("[data-apply-build]");
    if (applyBuildBtn) {
      const [uid, idxStr] = (applyBuildBtn.dataset.applyBuild || "").split(":");
      if (uid) applyBuildToSimulator(uid, Number(idxStr) || 0, switchTab);
      return;
    }

    const compCatBtn = t.closest("[data-comp-cat]");
    if (compCatBtn) {
      state.comps.category = compCatBtn.dataset.compCat || "";
      renderComps();
      return;
    }

    const compTagBtn = t.closest("[data-comp-tag]");
    if (compTagBtn) {
      const tg = compTagBtn.dataset.compTag || "";
      state.comps.tag = (tg && state.comps.tag === tg) ? "" : tg;
      renderComps();
      return;
    }

    if (t.closest("#btnClearCompsFilters")) {
      state.comps.search = "";
      state.comps.category = "";
      state.comps.synergy = "";
      state.comps.unitId = "";
      state.comps.tag = "";
      document.getElementById("compsSearch").value = "";
      document.getElementById("compsSynSelect").value = "";
      const cuSel = document.getElementById("compsUnitSelect");
      if (cuSel) cuSel.value = "";
      renderComps();
      return;
    }

    const loadCompBtn = t.closest("[data-load-comp]");
    if (loadCompBtn) {
      loadCompIntoSimulator(loadCompBtn.dataset.loadComp, switchTab);
      return;
    }

    const compJumpBtn = t.closest("[data-comp-jump-unit]");
    if (compJumpBtn) {
      const uid = compJumpBtn.dataset.compJumpUnit;
      state.unitEncy.selectedId = uid;
      state.unitEncy.selectedBuildIdx = 0;
      switchTab("units");
      renderUnitsTab();
      if (window.innerWidth <= 767) openMobileDetailSheet("unit", uid);
      return;
    }

    // Tab 4: Tier List interactions
    const tierPerspBtn = t.closest("[data-tier-persp]");
    if (tierPerspBtn) {
      state.tier.activePerspectiveId = tierPerspBtn.dataset.tierPersp;
      renderTierList();
      return;
    }

    const tierAddSimBtn = t.closest("[data-tier-add-sim]");
    if (tierAddSimBtn) {
      const [entType, entId] = (tierAddSimBtn.dataset.tierAddSim || "").split("|");
      hideEquipTooltip();
      if (entType === "unit") {
        if (addUnitToTeam(entId)) {
          switchTab("simulator");
          renderSimulator();
        }
      } else if (entType === "item") {
        const it = state.maps.itemById.get(entId);
        if (state.sim.selectedSlotId && state.sim.team.some(s => s.slotId === state.sim.selectedSlotId)) {
          equipItemToSlot(state.sim.selectedSlotId, entId, null);
          switchTab("simulator");
          renderSimulator();
        } else {
          state.sim.pickerTab = "items";
          state.sim.pickerCat = (it && it.category) ? it.category : "全部";
          state.sim.poolSearch = it ? it.name : "";
          const ps = document.getElementById("poolSearch");
          if (ps) ps.value = state.sim.poolSearch;
          switchTab("simulator");
          renderSimulator();
          showToast(`已切換至模擬器裝備池並定位【${it ? it.name : entId}】，請先選擇或拖放至棋盤弈子。`);
        }
      } else if (entType === "synergy") {
        const syn = state.maps.synById.get(entId);
        if (syn) {
          state.sim.pickerTab = "units";
          state.sim.pickerFilterOpen = true;
          state.sim.poolSyn = syn.name;
          state.sim.poolSearch = "";
          const ps = document.getElementById("poolSearch");
          if (ps) ps.value = "";
          const psyn = document.getElementById("poolSynFilter");
          if (psyn) psyn.value = syn.name;
          switchTab("simulator");
          renderSimulator();
          showToast(`已篩選「${syn.name}」聯結弈子，可點擊或拖放加入棋盤。`, "success");
        }
      }
      return;
    }

    const tierJumpBtn = t.closest("[data-tier-jump]");
    if (tierJumpBtn) {
      const [entType, entId] = (tierJumpBtn.dataset.tierJump || "").split("|");
      hideEquipTooltip();
      if (entType === "unit") {
        state.unitEncy.selectedId = entId;
        state.unitEncy.selectedBuildIdx = 0;
        switchTab("units");
        renderUnitsTab();
        if (window.innerWidth <= 767) openMobileDetailSheet("unit", entId);
      } else if (entType === "item") {
        state.itemEncy.selectedId = entId;
        switchTab("items");
        renderItemsTab();
        if (window.innerWidth <= 767) openMobileDetailSheet("item", entId);
      } else if (entType === "synergy") {
        const syn = state.maps.synById.get(entId);
        if (syn) {
          state.unitEncy.synergy = syn.name;
          switchTab("units");
          renderUnitsTab();
        }
      }
      return;
    }

    const selItem = t.closest("[data-select-item], [data-jump-item]");
    if (selItem) {
      const iid = selItem.dataset.selectItem || selItem.dataset.jumpItem;
      const isJump = !!selItem.dataset.jumpItem;
      state.itemEncy.selectedId = iid;
      if (isJump && state.activeTab !== "items") switchTab("items");
      renderItemsTab();
      if (window.innerWidth <= 767) {
        openMobileDetailSheet("item", iid);
      }
      return;
    }

    const jumpSyn = t.closest("[data-jump-syn]");
    if (jumpSyn) {
      const sn = jumpSyn.dataset.jumpSyn;
      state.unitEncy.synergy = sn;
      switchTab("units");
      renderUnitsTab();
      return;
    }

    // Mobile Bottom Sheet controls
    if (t.id === "mobileDetailSheet" || t.closest("#btnCloseMobileDetail")) {
      closeMobileDetailSheet();
      return;
    }
    if (t.id === "mobileSimSheet" || t.closest("#btnCloseMobileSimSheet")) {
      closeMobileSimSheet();
      return;
    }
    if (t.closest("#btnMobAddUnit") || t.closest("[data-mob-open-add]")) {
      openMobileSimSheet("pickUnit", null);
      return;
    }
    const mobEditSlotBtn = t.closest("[data-mob-edit-slot]");
    if (mobEditSlotBtn) {
      const sid = mobEditSlotBtn.dataset.mobEditSlot;
      state.sim.selectedSlotId = sid;
      openMobileSimSheet("editSlot", sid);
      renderSimulator();
      return;
    }
    const mobPickCostBtn = t.closest("[data-mob-pick-cost]");
    if (mobPickCostBtn) {
      state.mobileSimSheet.cost = mobPickCostBtn.dataset.mobPickCost || "";
      renderMobileSimSheet();
      return;
    }
    const mobAddUnitBtn = t.closest("[data-mob-add-unit]");
    if (mobAddUnitBtn) {
      if (addUnitToTeam(mobAddUnitBtn.dataset.mobAddUnit)) {
        if (state.sim.team.length >= 10) closeMobileSimSheet();
      }
      return;
    }
    const mobSetStarBtn = t.closest("[data-mob-set-star]");
    if (mobSetStarBtn) {
      const [sid, stStr] = (mobSetStarBtn.dataset.mobSetStar || "").split(":");
      const slot = state.sim.team.find(s => s.slotId === sid);
      if (slot) {
        slot.star = Number(stStr) || 1;
        renderSimulator();
      }
      return;
    }
    const mobSlotEquipBtn = t.closest("[data-mob-slot-equip]");
    if (mobSlotEquipBtn) {
      const [sid, idxStr] = (mobSlotEquipBtn.dataset.mobSlotEquip || "").split(":");
      closeMobileSimSheet();
      openEquipModal(sid, Number(idxStr) || 0);
      return;
    }
    const mobJumpUnitBtn = t.closest("[data-mob-jump-unit]");
    if (mobJumpUnitBtn) {
      const uid = mobJumpUnitBtn.dataset.mobJumpUnit;
      closeMobileSimSheet();
      state.unitEncy.selectedId = uid;
      state.unitEncy.selectedBuildIdx = 0;
      switchTab("units");
      renderUnitsTab();
      if (window.innerWidth <= 767) openMobileDetailSheet("unit", uid);
      return;
    }
    const mobRemoveSlotBtn = t.closest("[data-mob-remove-slot]");
    if (mobRemoveSlotBtn) {
      removeSlotById(mobRemoveSlotBtn.dataset.mobRemoveSlot);
      closeMobileSimSheet();
      return;
    }
    const advMobDirBtn = t.closest("[data-advisor-mob-dir]");
    if (advMobDirBtn) {
      const idx = Number(advMobDirBtn.dataset.advisorMobDir) || 0;
      state.sim.advisorMobileDir = idx;
      document.querySelectorAll("[data-advisor-mob-dir]").forEach(b => b.classList.toggle("active", Number(b.dataset.advisorMobDir) === idx));
      const card = document.querySelector(`[data-advisor-card-idx="${idx}"]`);
      if (card && card.scrollIntoView) {
        card.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
      return;
    }

    // Add unit from Inspector
    const inspAdd = t.closest("[data-add-unit]");
    if (inspAdd) {
      addUnitToTeam(inspAdd.dataset.addUnit);
      return;
    }

    // Tab 2 actions
    const pickerTabBtn = t.closest("[data-picker-tab]");
    if (pickerTabBtn) {
      state.sim.pickerTab = pickerTabBtn.dataset.pickerTab;
      renderSimulator();
      return;
    }
    if (t.closest("#btnTogglePickerFilters")) {
      state.sim.pickerFilterOpen = !state.sim.pickerFilterOpen;
      renderSimulator();
      return;
    }
    const pickerCatBtn = t.closest("[data-picker-cat]");
    if (pickerCatBtn) {
      state.sim.pickerCat = pickerCatBtn.dataset.pickerCat;
      renderSimulator();
      return;
    }
    const statsViewBtn = t.closest("[data-stats-view]");
    if (statsViewBtn) {
      state.sim.statsView = statsViewBtn.dataset.statsView;
      renderSimulator();
      return;
    }
    const sortHdr = t.closest("[data-sort-stats]");
    if (sortHdr) {
      const k = sortHdr.dataset.sortStats;
      if (state.sim.sortKey === k) state.sim.sortDir = -state.sim.sortDir;
      else { state.sim.sortKey = k; state.sim.sortDir = k === "pos" ? 1 : -1; }
      renderSimulator();
      return;
    }

    const poolAdd = t.closest("[data-pool-add]");
    if (poolAdd) {
      addUnitToTeam(poolAdd.dataset.poolAdd);
      return;
    }
    const pickerEquip = t.closest("[data-picker-equip]");
    if (pickerEquip) {
      if (!state.sim.selectedSlotId) {
        showToast("請先在棋盤點選一位弈子，或直接將裝備拖放到弈子上。", "error");
        return;
      }
      equipItemToSlot(state.sim.selectedSlotId, pickerEquip.dataset.pickerEquip, null);
      return;
    }

    const cycleStar = t.closest("[data-cycle-star]");
    if (cycleStar) {
      e.stopPropagation();
      const slot = state.sim.team.find(s => s.slotId === cycleStar.dataset.cycleStar);
      if (slot) {
        slot.star = (slot.star % 3) + 1;
        state.sim.selectedSlotId = slot.slotId;
        renderSimulator();
      }
      return;
    }
    const starBtn = t.closest("[data-star]");
    if (starBtn) {
      e.stopPropagation();
      const [slotId, starStr] = starBtn.dataset.star.split(":");
      const slot = state.sim.team.find(s => s.slotId === slotId);
      if (slot) {
        slot.star = Number(starStr);
        state.sim.selectedSlotId = slot.slotId;
        renderSimulator();
      }
      return;
    }
    const unequipBtn = t.closest("[data-unequip]");
    if (unequipBtn) {
      e.stopPropagation();
      const slot = state.sim.team.find(s => s.slotId === unequipBtn.dataset.unequip);
      if (slot) {
        slot.items[Number(unequipBtn.dataset.equipIdx)] = null;
        hideEquipTooltip();
        renderSimulator();
      }
      return;
    }
    const hexOpenItem = t.closest("[data-hex-open-item]");
    if (hexOpenItem) {
      e.stopPropagation();
      const [slotId, idxStr] = hexOpenItem.dataset.hexOpenItem.split(":");
      state.sim.selectedSlotId = slotId;
      state.sim.pickerTab = "items";
      renderSimulator();
      openEquipModal(slotId, Number(idxStr));
      return;
    }
    const openEquip = t.closest("[data-open-equip]");
    if (openEquip) {
      e.stopPropagation();
      openEquipModal(openEquip.dataset.openEquip, Number(openEquip.dataset.equipIdx));
      return;
    }
    const removeSlot = t.closest("[data-remove-slot]");
    if (removeSlot) {
      e.stopPropagation();
      removeSlotById(removeSlot.dataset.removeSlot);
      return;
    }
    const selectSlot = t.closest("[data-select-slot]");
    if (selectSlot) {
      state.sim.selectedSlotId = selectSlot.dataset.selectSlot;
      renderSimulator();
      return;
    }

    if (t.closest("#btnClearTeam")) {
      state.sim.team = [];
      state.sim.selectedSlotId = null;
      renderSimulator();
      showToast("已清空隊伍陣容。");
      return;
    }
    if (t.closest("#btnCopyTeam")) {
      copyTeamSummary();
      return;
    }

    // Live Tactical Advisor actions
    if (t.closest("#btnAdvisorToggle")) {
      state.sim.advisorCollapsed = !state.sim.advisorCollapsed;
      const panel = document.getElementById("simAdvisorPanel");
      const btn = document.getElementById("btnAdvisorToggle");
      if (panel) panel.classList.toggle("collapsed", state.sim.advisorCollapsed);
      if (btn) btn.textContent = state.sim.advisorCollapsed ? "展開 ▴" : "收合 ▾";
      return;
    }
    if (t.closest("#btnAdvisorUndo")) {
      undoAdvisorAction();
      return;
    }
    const benchAddBtn = t.closest("[data-bench-add]");
    if (benchAddBtn) {
      if (state.sim.benchItems.length >= 12) {
        showToast("備戰席散件上限為 12 件，請先移除或合成。", "error");
        return;
      }
      state.sim.benchItems.push(benchAddBtn.dataset.benchAdd);
      renderSimulator();
      return;
    }
    const benchRemoveBtn = t.closest("[data-bench-remove]");
    if (benchRemoveBtn) {
      const idx = Number(benchRemoveBtn.dataset.benchRemove);
      if (Number.isInteger(idx) && idx >= 0 && idx < state.sim.benchItems.length) {
        state.sim.benchItems.splice(idx, 1);
        hideEquipTooltip();
        renderSimulator();
      }
      return;
    }
    if (t.closest("#btnClearBenchItems")) {
      state.sim.benchItems = [];
      renderSimulator();
      showToast("已清空備戰席散件。");
      return;
    }
    const advReequipBtn = t.closest("[data-advisor-reequip]");
    if (advReequipBtn) {
      const [slotIdA, idxAStr, slotIdB, idxBStr] = (advReequipBtn.dataset.advisorReequip || "").split("|");
      executeAdvisorReequip(slotIdA, Number(idxAStr), slotIdB, Number(idxBStr));
      return;
    }
    const advCraftBtn = t.closest("[data-advisor-craft]");
    if (advCraftBtn) {
      const [srcType, srcId, idxStr, targetItemId, partnerCompId] = (advCraftBtn.dataset.advisorCraft || "").split("|");
      executeAdvisorCraft(srcType, srcId, Number(idxStr), targetItemId, partnerCompId || "");
      return;
    }
    const advFillBtn = t.closest("[data-advisor-fill]");
    if (advFillBtn) {
      fillMissingUnitsForComp(advFillBtn.dataset.advisorFill);
      return;
    }
    const advPivotBtn = t.closest("[data-advisor-pivot]");
    if (advPivotBtn) {
      executeAdvisorPivot(advPivotBtn.dataset.advisorPivot);
      return;
    }
    const advAddUnitBtn = t.closest("[data-advisor-add-unit]");
    if (advAddUnitBtn) {
      addUnitToTeam(advAddUnitBtn.dataset.advisorAddUnit);
      return;
    }
    const advPresetBtn = t.closest("[data-advisor-preset]");
    if (advPresetBtn) {
      loadAdvisorDemoPreset(advPresetBtn.dataset.advisorPreset);
      return;
    }

    // Modal interactions
    if (t.id === "equipModal" || t.closest("#btnCloseEquipModal")) {
      closeEquipModal();
      return;
    }
    if (t.closest("#btnModalUnequip")) {
      const slot = state.sim.team.find(s => s.slotId === state.sim.modal.slotId);
      if (slot) {
        slot.items[state.sim.modal.itemIndex] = null;
        renderSimulator();
      }
      closeEquipModal();
      return;
    }
    const modalCat = t.closest("[data-modal-cat]");
    if (modalCat) {
      state.sim.modal.category = modalCat.dataset.modalCat;
      renderEquipModal();
      return;
    }
    const pickItem = t.closest("[data-pick-item]");
    if (pickItem) {
      const slot = state.sim.team.find(s => s.slotId === state.sim.modal.slotId);
      if (slot) {
        slot.items[state.sim.modal.itemIndex] = pickItem.dataset.pickItem;
        renderSimulator();
      }
      closeEquipModal();
      return;
    }
  });

  // Input & Change listeners
  document.getElementById("unitSearch")?.addEventListener("input", (e) => {
    state.unitEncy.search = e.target.value;
    renderUnitsTab();
  });
  document.getElementById("itemSearch")?.addEventListener("input", (e) => {
    state.itemEncy.search = e.target.value;
    renderItemsTab();
  });
  document.getElementById("varSearch")?.addEventListener("input", (e) => {
    state.varEncy.search = e.target.value;
    renderVariablesTab();
  });
  document.getElementById("varSynSelect")?.addEventListener("change", (e) => {
    state.varEncy.synergy = e.target.value;
    renderVariablesTab();
  });

  document.getElementById("compsSearch")?.addEventListener("input", (e) => {
    state.comps.search = e.target.value;
    renderComps();
  });
  document.getElementById("compsSynSelect")?.addEventListener("change", (e) => {
    state.comps.synergy = e.target.value;
    renderComps();
  });
  document.getElementById("compsUnitSelect")?.addEventListener("change", (e) => {
    state.comps.unitId = e.target.value;
    renderComps();
  });
  document.getElementById("tierSearch")?.addEventListener("input", (e) => {
    state.tier.search = e.target.value;
    renderTierList();
  });

  document.getElementById("simLineupName")?.addEventListener("input", (e) => {
    state.sim.lineupName = e.target.value;
  });
  document.getElementById("poolSearch")?.addEventListener("input", (e) => {
    state.sim.poolSearch = e.target.value;
    renderSimulator();
  });
  document.getElementById("poolCostFilter")?.addEventListener("change", (e) => {
    state.sim.poolCost = e.target.value;
    renderSimulator();
  });
  document.getElementById("poolRoleFilter")?.addEventListener("change", (e) => {
    state.sim.poolRole = e.target.value;
    renderSimulator();
  });
  document.getElementById("poolSynFilter")?.addEventListener("change", (e) => {
    state.sim.poolSyn = e.target.value;
    renderSimulator();
  });
  document.getElementById("modalItemSearch")?.addEventListener("input", (e) => {
    state.sim.modal.search = e.target.value;
    renderEquipModal();
  });
  document.getElementById("mobileSimSheetBody")?.addEventListener("input", (e) => {
    if (e.target && e.target.id === "mobSimUnitSearch") {
      state.mobileSimSheet.search = e.target.value;
      const pos = e.target.selectionStart;
      renderMobileSimSheet();
      const inp = document.getElementById("mobSimUnitSearch");
      if (inp) {
        inp.focus();
        try { inp.setSelectionRange(pos, pos); } catch (err) {}
      }
    }
  });
  document.getElementById("jsonImportInput")?.addEventListener("change", (e) => {
    handleJsonImport(e.target.files);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (state.sim.modal.open) closeEquipModal();
      if (state.mobileSheet.open) closeMobileDetailSheet();
      if (state.mobileSimSheet.open) closeMobileSimSheet();
    }
  });
}

// === Global Namespace Bridge (Safe access outside module scope) ===
window.App = {
  state,
  switchTab,
  renderAll,
  renderUnitsTab,
  renderItemsTab,
  renderVariablesTab,
  renderSimulator,
  renderComps,
  renderTierList,
  applyTheme,
  ensureRecommendationsLoaded,
  resetToBuiltInData
};

// === Boot ===
async function boot() {
  initTheme();
  bindEvents();
  const ok = await initCoreData();
  if (ok) {
    scheduleRecommendationsPrefetch();
  }
}

boot();
