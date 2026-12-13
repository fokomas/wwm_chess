// === Traditional / Simplified Chinese Search Tolerance ===
const S2T_PAIRS = "剑劍气氣御禦战戰术術风風云雲铁鐵边邊关關谋謀隐隱飞飛伤傷击擊会會装裝备備旧舊陈陳张張义義万萬龙龍马馬鸟鳥鹅鵝侠俠门門师師双雙无無杀殺业業护護连連阵陣机機并並驱驅体體灭滅欢歡宝寶头頭随隨书書画畫枪槍环環镜鏡钩鉤锦錦丝絲缕縷红紅银銀莲蓮岁歲国國华華东東长長开開灵靈虚虛实實尘塵减減增增总總计計数數值率阶階级級类類属屬效触觸发發动動静靜输輸威胁脅置队隊敌敵脉脈脏臟魂乐樂离離荣榮败敗进進归歸转轉变變异異古来來声聲阴陰阳陽乾坤震巽离離兑兌表里裡终終始源基枝叶葉花实實干幹落飘搖荡蕩涌湧视視观觀听聽闻聞尝嘗試验驗测測推模拟擬配编編组組锻鑄熔炼煉淬磨雕绘繪写寫读讀记記錄载載传傳继續断斷绝絕联聯结結汇匯导導复複制製贴貼删刪清重设設更补補余餘极極达達于於为為与與及或虽雖然则則即若犹猶规規矩许許愿願获獲隐藏顯露闭閉锁鎖启啟停驻駐待迎辞別".split("");
const S2T_MAP = {};
for (let i = 0; i + 1 < S2T_PAIRS.length; i += 2) {
  S2T_MAP[S2T_PAIRS[i]] = S2T_PAIRS[i + 1];
}

export function normalizeSearch(str) {
  if (!str) return "";
  let out = "";
  const lower = String(str).toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    out += S2T_MAP[ch] || ch;
  }
  return out;
}

export const APP_VERSION = "v0.2.0";

export const RELEASE_NOTES = [
  {
    version: "v0.2.0",
    badge: "最新發佈",
    isLatest: true,
    items: [
      {
        title: "全新【特強組合（Combo）】與模擬器變數實算",
        desc: "新增 26 組特強 Combo 查詢分頁並支援一鍵帶入；模擬器正式實裝「單局上限 3 個變數」即時計算（支援擴編聯結+1、全隊光環、六角鄰格站位、裝備專屬變數強化與數值明細拆解）。"
      },
      {
        title: "變數圖鑑正式啟用與 253 枚原圖圖示",
        desc: "完整收錄藍（61）、紫（129）、橙（63）共 253 筆局內變數與奇遇，支援稀有度、類型、適配聯結與關鍵字搜尋，全面實裝裁切透明 WebP 圖示。"
      },
      {
        title: "局內同色三選一變數強度榜",
        desc: "依遊戲實際同色選擇規則，於強度榜新增「藍階變數／紫階變數／橙階變數」三大混合榜單，同階橫評戰力、經驗、經濟與裝備代面並提供類型快篩。"
      }
    ]
  },
  {
    version: "v0.1.1",
    badge: "歷史版本",
    isLatest: false,
    items: [
      {
        title: "智能軍師一鍵實裝",
        desc: "裝備優化與合成雷達新增「一鍵換裝」、「一鍵合成」與「一鍵穿戴」，免手動逐格調整。"
      },
      {
        title: "召喚物戰力精算",
        desc: "陣容模擬器正式支援「千機並驅」與「容鳶」召喚單位，自動計入全隊總輸出（DPS）與總承傷（EHP）。"
      },
      {
        title: "代面轉職與人口擴容",
        desc: "支援穿戴「代面」道具自動計算額外聯結人數，並支援特殊道具與效果動態提升陣容人口上限。"
      }
    ]
  },
  {
    version: "v0.1.0",
    badge: "初始版本",
    isLatest: false,
    items: [
      {
        title: "資料庫與模擬器基礎系統",
        desc: "推出弈子、裝備、變數（預留）三大獨立圖鑑、100 套實戰推薦陣容庫、多維度強度榜（Tier List）及隊伍編成計算器。"
      }
    ]
  }
];

// === Constants & Label Dictionaries ===
export const ROLES = [
  { key: "禦", full: "禦・抵禦傷害", short: "禦" },
  { key: "戰", full: "戰・攻守兼備", short: "戰" },
  { key: "術", full: "術・技能輸出", short: "術" },
  { key: "射", full: "射・普攻輸出", short: "射" },
  { key: "影", full: "影・威脅後排", short: "影" }
];

export const ITEM_CATEGORIES = ["初品裝備", "成品裝備", "前塵舊物", "轉職代面"];

export const STAT_META = {
  hp: { label: "氣血", type: "flat" },
  hp_pct: { label: "氣血", type: "pct" },
  atk: { label: "攻擊", type: "flat" },
  atk_pct: { label: "攻擊", type: "pct" },
  def: { label: "防禦", type: "flat" },
  def_pct: { label: "防禦", type: "pct" },
  mdef: { label: "內防", type: "flat" },
  aspd_pct: { label: "攻速", type: "pct" },
  crit_rate: { label: "會心率", type: "pct" },
  crit_dmg: { label: "會心傷害", type: "pct" },
  mana: { label: "每秒俠氣回復", type: "flat" },
  lifesteal: { label: "吸血", type: "pct" },
  mana_on_hit: { label: "普攻回氣", type: "flat" },
  max_mana: { label: "最大俠氣", type: "flat" },
  range: { label: "射程", type: "flat", unit: "格" },
  damage_reduction: { label: "傷害減免", type: "pct" },
  dmg_amp: { label: "傷害加成", type: "pct" },
  crit_dmg_on_kill: { label: "擊殺疊加會心傷害", type: "pct" },
  stagger_dmg_pct: { label: "真氣傷害提升", type: "pct" },
  min_max_mana: { label: "最大俠氣下限", type: "flat" },
  kill_mana_restore_pct: { label: "擊殺回復俠氣", type: "pct" },
  execute_threshold: { label: "斬殺線", type: "pct" },
  on_hit_hp_dmg_pct: { label: "普攻附帶目標氣血傷害", type: "pct" },
  on_hit_atk_dmg_pct: { label: "普攻附帶自身攻擊傷害", type: "pct" },
  aspd_per_1pct_missing_hp: { label: "每損1%氣血提速", type: "pct" },
  stun_duration: { label: "暈眩時長", type: "flat", unit: "秒" },
  pop_cap: { label: "人口上限", type: "flat" }
};

export const DIRECT_CALC_KEYS = new Set([
  "hp", "hp_pct", "atk", "atk_pct", "def", "aspd_pct",
  "crit_rate", "crit_dmg", "mana", "lifesteal", "damage_reduction",
  "dmg_amp", "mana_on_hit", "max_mana", "range"
]);

export const ROLE_AFFINITY = {
  "禦": { hp: 0.006, hp_pct: 12, def: 0.08, damage_reduction: 16, mana: 1.8, max_mana: -0.15, lifesteal: 5, aspd_pct: 2, atk: 0.005, atk_pct: 2 },
  "戰": { hp: 0.004, hp_pct: 8, atk: 0.025, atk_pct: 9, def: 0.05, lifesteal: 10, aspd_pct: 7, crit_rate: 6, crit_dmg: 3, mana: 1.5, damage_reduction: 10 },
  "術": { mana: 3.5, mana_on_hit: 1.2, max_mana: -0.4, atk: 0.028, atk_pct: 10, dmg_amp: 12, crit_rate: 6, crit_dmg: 4, aspd_pct: 5, hp_pct: 2 },
  "射": { aspd_pct: 13, atk: 0.032, atk_pct: 12, crit_rate: 12, crit_dmg: 8, lifesteal: 7, range: 2.5, dmg_amp: 11, hp_pct: 1 },
  "影": { crit_rate: 12, crit_dmg: 9, atk: 0.03, atk_pct: 11, aspd_pct: 9, lifesteal: 8, dmg_amp: 11, mana: 1.5, max_mana: -0.2 }
};

export const SYNERGY_CLASS_NAMES = new Set([
  "戍鎧", "鐵壁", "甲士", "奇謀", "氣海", "聚傷",
  "穿雲", "飛芒", "暗行", "血隱", "烈刀"
]);

export const ITEM_SUFFIX_TO_COMP_NAME = {
  "環": "銳金環",
  "佩": "暗雪佩",
  "冠": "陣雲冠",
  "甲": "鐵衣冑",
  "冑": "鐵衣冑",
  "玦": "貫星玦",
  "腕": "乘風腕"
};

export const ITEM_STAT_FILTERS = [
  { key: "", label: "全部屬性" },
  { key: "atk", label: "攻擊提升" },
  { key: "aspd", label: "攻速提速" },
  { key: "crit", label: "會心 / 暴傷" },
  { key: "hp", label: "氣血 / 護盾" },
  { key: "def", label: "防禦 / 減傷" },
  { key: "mana", label: "回氣 / 法系" },
  { key: "lifesteal", label: "吸血 / 減療" },
  { key: "exclusive", label: "含專屬觸發" }
];

export const VAR_TIERS = ["", "藍", "紫", "橙"];
export const VAR_CATEGORIES = ["", "戰力", "經驗", "經濟", "裝備/代面"];

export const COMBO_CATEGORIES = ["", "前塵專屬", "機制永動", "數值質變", "大聯結上限", "英雄專屬", "營運神速"];
export const COMBO_TIERS = ["", "神話級", "版本T0", "黑科技"];
export const COMBO_PIECE_TYPES = [
  { key: "", label: "全部元素" },
  { key: "unit", label: "含弈子" },
  { key: "item", label: "含裝備" },
  { key: "variable", label: "含變數" },
  { key: "emblem", label: "含代面" },
  { key: "synergy", label: "含聯結" }
];

export const ROLE_PRIORITY_WEIGHT = {
  "主C": 6,
  "主坦": 5,
  "副C": 4,
  "控制救場": 3,
  "小聯結外掛": 2,
  "前期打工": 1
};

export const MAX_SIM_VARIABLES = 3;
export const COMP_CATEGORIES = ["", "大聯結主軸", "低費追三流", "前期打工體系", "小聯結拼多多", "逆風救場鎖血", "中期完全重洗"];

export const TIER_META_LABELS = {
  T0: "版本答案 / 必搶",
  T1: "核心主力 / 極強",
  T2: "合格過渡 / 拼圖",
  T3: "特定條件可用"
};

// === Application State ===
export const state = {
  items: [],
  units: [],
  synergies: [],
  variables: [],
  combos: [],
  recommendations: { source_type: "algorithmic_simulation", unit_builds: [], team_comps: [] },
  tierLists: { meta: {}, groups: [], perspectives: [] },
  loading: {
    coreReady: false,
    recsLoaded: false,
    recsLoading: false,
    recsError: null
  },
  maps: {
    unitById: new Map(),
    itemById: new Map(),
    itemByName: new Map(),
    synByName: new Map(),
    synById: new Map(),
    varById: new Map(),
    comboById: new Map(),
    nameCounts: new Map(),
    buildsInto: new Map(), // item_id -> Item[]
    buildsByUnitId: new Map(),
    compById: new Map(),
    compMeta: new Map(),
    tierPerspById: new Map()
  },
  activeTab: "units",
  theme: "dark",
  unitEncy: {
    search: "",
    cost: "",
    role: "",
    synergy: "",
    selectedId: "",
    selectedBuildIdx: 0,
    mobileSynExpanded: false
  },
  itemEncy: {
    search: "",
    category: "",
    statFilter: "",
    selectedId: ""
  },
  varEncy: {
    search: "",
    tier: "",
    category: "",
    synergy: ""
  },
  mobileSheet: {
    open: false,
    kind: "",
    id: ""
  },
  mobileSimSheet: {
    open: false,
    mode: "pickUnit",
    slotId: null,
    search: "",
    cost: "",
    syn: ""
  },
  comps: {
    search: "",
    category: "",
    synergy: "",
    unitId: "",
    tag: ""
  },
  comboUI: {
    search: "",
    category: "",
    tier: "",
    pieceType: ""
  },
  tier: {
    activePerspectiveId: "",
    search: "",
    categoryFilter: ""
  },
  sim: {
    lineupName: "自訂陣容",
    team: [], // [{ slotId, unit_id, star, row, col, items: [null, null, null] }]
    variables: [], // selected var_id list (max 3 per game)
    summonPlacements: {}, // { [summonId]: { row, col } }
    dismissedSummons: [], // summonId[] manually removed from board
    basePopCap: 10,
    nextSlotSeq: 1,
    selectedSlotId: null,
    pickerTab: "units",
    pickerFilterOpen: false,
    pickerCat: "全部",
    pickerVarRarity: "",
    statsView: "table",
    sortKey: "pos",
    sortDir: 1,
    poolSearch: "",
    poolCost: "",
    poolRole: "",
    poolSyn: "",
    benchItems: [], // loose component item_id list on bench
    advisorCollapsed: false,
    advisorMobileDir: 0,
    pinnedAdvisorCompId: null,
    lastTopAdvisorCompId: null,
    lastTopAdvisorMissingIds: [],
    lastAdvisorSnapshot: null,
    modal: {
      open: false,
      slotId: null,
      itemIndex: 0,
      category: "全部",
      search: ""
    },
    varModal: {
      open: false,
      slotIdx: 0,
      rarity: "",
      search: ""
    }
  }
};

// === Theme ===
export function applyTheme(themeName) {
  const t = themeName === "light" ? "light" : "dark";
  state.theme = t;
  if (t === "light") {
    document.documentElement.setAttribute("data-theme", "light");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  const btn = document.getElementById("btnThemeToggle");
  if (btn) {
    btn.textContent = t === "light" ? "☾ 暗色" : "☀ 亮色";
    btn.title = t === "light" ? "切換至暗色水墨模式" : "切換至亮色宣紙模式";
  }
  try { localStorage.setItem("jianghu_chess_theme", t); } catch (e) {}
}

export function initTheme() {
  let saved = "dark";
  try { saved = localStorage.getItem("jianghu_chess_theme") || "dark"; } catch (e) {}
  applyTheme(saved);
}

// === Synergy Taxonomy & Canonical Deterministic Ordering ===
export function getSynergyMaxTier(syn) {
  const tiers = (syn && Array.isArray(syn.tiers)) ? syn.tiers : [];
  let max = 0;
  for (const t of tiers) {
    const c = Number(t.count) || 0;
    if (c > max) max = c;
  }
  return max;
}

export function inferSynergyType(syn) {
  if (!syn) return "勢力";
  if (syn.type === "勢力" || syn.type === "職業" || syn.type === "專屬") return syn.type;
  if (getSynergyMaxTier(syn) === 1) return "專屬";
  return SYNERGY_CLASS_NAMES.has(syn.name) ? "職業" : "勢力";
}

export function compareSynergiesCanonical(a, b) {
  const typeRank = (t) => (t === "勢力" ? 0 : (t === "職業" ? 1 : 2));
  const ta = typeRank(inferSynergyType(a));
  const tb = typeRank(inferSynergyType(b));
  if (ta !== tb) return ta - tb;
  const maxA = getSynergyMaxTier(a);
  const maxB = getSynergyMaxTier(b);
  if (maxB !== maxA) return maxB - maxA;
  const lenA = (a && a.tiers ? a.tiers.length : 0);
  const lenB = (b && b.tiers ? b.tiers.length : 0);
  if (lenB !== lenA) return lenB - lenA;
  const cmpName = String((a && a.name) || "").localeCompare(String((b && b.name) || ""), "zh-Hant");
  if (cmpName !== 0) return cmpName;
  return String((a && a.synergy_id) || "").localeCompare(String((b && b.synergy_id) || ""));
}

export function getGroupedSynergies() {
  const factions = [];
  const classes = [];
  const uniques = [];
  for (const s of state.synergies) {
    const tp = inferSynergyType(s);
    if (tp === "職業") classes.push(s);
    else if (tp === "專屬") uniques.push(s);
    else factions.push(s);
  }
  return { factions, classes, uniques };
}

export function buildGroupedSynSelectOptions(allLabel) {
  const { factions, classes, uniques } = getGroupedSynergies();
  const fmtOpt = (s) => {
    const maxT = getSynergyMaxTier(s);
    return `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}（${maxT}人）</option>`;
  };
  const parts = [`<option value="">${escapeHtml(allLabel || "全部聯結")}</option>`];
  if (factions.length) {
    parts.push(`<optgroup label="門派 / 勢力類聯結">${factions.map(fmtOpt).join("")}</optgroup>`);
  }
  if (classes.length) {
    parts.push(`<optgroup label="職業 / 定位類聯結">${classes.map(fmtOpt).join("")}</optgroup>`);
  }
  if (uniques.length) {
    parts.push(`<optgroup label="專屬 / 獨行類聯結">${uniques.map(fmtOpt).join("")}</optgroup>`);
  }
  return parts.join("");
}

export function sanitizeUrl(url) {
  if (url == null) return "";
  const raw = String(url).trim();
  if (!raw) return "";
  if (/^(?:https?:)?\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw, "https://example.invalid");
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return raw;
    } catch (e) {
      return "";
    }
    return "";
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return "";
  if (raw.startsWith("//")) return "";
  return raw;
}

export function renderSourceBadge(sourceType, referenceUrl, referenceLabel) {
  const safeUrl = sanitizeUrl(referenceUrl);
  if (safeUrl) {
    return `<a class="source-tag" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(referenceLabel || "攻略來源 ↗")}</a>`;
  }
  if (sourceType === "algorithmic_simulation") {
    return `<span class="source-tag" title="由本地面板、技能機制與羈絆權重自動計算推演，未引用外部攻略網頁">數值機制推演</span>`;
  }
  return "";
}

// === Shared Helpers ===
export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function escapeHtml(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderIconMarkup(src, fallbackChar, wrapClass, altText) {
  const ch = escapeHtml((fallbackChar || "?").charAt(0));
  const safeCls = escapeHtml(wrapClass || "");
  const safeSrc = sanitizeUrl(src);
  if (!safeSrc) {
    return `<span class="icon-wrap ${safeCls}"><span class="icon-fallback">${ch}</span></span>`;
  }
  return `<span class="icon-wrap ${safeCls}"><img src="${escapeHtml(safeSrc)}" alt="${escapeHtml(altText || "")}" loading="lazy" data-fallback-img="1"><span class="icon-fallback" style="display:none;">${ch}</span></span>`;
}

export function renderItemIcon(item, sizeClass) {
  if (!item) return renderIconMarkup("", "?", `item-icon-wrap ${sizeClass || "sm"}`, "");
  const catCls = item.category ? `cat-${escapeHtml(item.category)}` : "";
  const src = item.icon || (item.item_id && !item.is_virtual ? `assets/items/${item.item_id}.webp` : "");
  return renderIconMarkup(src, item.name, `item-icon-wrap ${sizeClass || "sm"} ${catCls}`, item.name);
}

export function renderUnitIcon(unit, sizeClass) {
  if (!unit) return renderIconMarkup("", "?", `unit-icon-wrap ${sizeClass || "md"}`, "");
  const costNum = Number(unit.cost);
  const costCls = Number.isFinite(costNum) && costNum > 0 ? `cost-${costNum}` : "";
  const src = unit.icon || (unit.unit_id ? `assets/units/${unit.unit_id}.webp` : "");
  return renderIconMarkup(src, unit.name, `unit-icon-wrap ${sizeClass || "md"} ${costCls}`, unit.name);
}

export function renderSynIcon(synOrName, sizeClass) {
  const syn = typeof synOrName === "string" ? state.maps.synByName.get(synOrName) : synOrName;
  const name = syn ? syn.name : (typeof synOrName === "string" ? synOrName : "?");
  const src = syn ? (syn.icon || (syn.synergy_id ? `assets/synergies/${syn.synergy_id}.webp` : "")) : "";
  return renderIconMarkup(src, name, `syn-icon-wrap ${sizeClass || "sm"}`, name);
}

export function renderVarIcon(varOrEntry, sizeClass) {
  const id = (varOrEntry && (varOrEntry.var_id || varOrEntry.id)) ? (varOrEntry.var_id || varOrEntry.id) : "";
  const fullVar = id ? state.maps.varById.get(id) : null;
  const v = fullVar || varOrEntry || {};
  const name = v.name || "變";
  const rarity = v.rarity || v.tier || "藍";
  const src = v.icon || (id ? `assets/variables/${id}.webp` : "");
  const safeSize = escapeHtml(sizeClass || "md");
  const safeRarity = escapeHtml(rarity);
  return renderIconMarkup(src, name, `var-icon-wrap ${safeSize} rarity-${safeRarity}`, name);
}

export function buildItemHoverTitle(item) {
  if (!item) return "";
  const stats = collectItemStatEntries(item).map(([k, v]) => formatStatEntry(k, v).text).join(" · ");
  const parts = [`${item.name}（${item.category}）`];
  if (stats) parts.push(stats);
  if (item.passive_desc) parts.push(item.passive_desc);
  if (item.conditional_bonus && item.conditional_bonus.trigger) parts.push(`★ ${item.conditional_bonus.trigger}`);
  return parts.join("\n");
}

export function valAtStar(v, star) {
  if (Array.isArray(v)) {
    if (v.length === 0) return 0;
    const idx = Math.min(Math.max(0, (star || 1) - 1), v.length - 1);
    const n = Number(v[idx]);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function roleShort(quality) {
  if (!quality) return "戰";
  return String(quality).charAt(0);
}

export function getBaseUnitName(name) {
  return String(name || "").replace(/[（(][^）)]*[）)]/g, "").trim();
}

export function getUnitDisambig(unit) {
  if (!unit) return "";
  if ((state.maps.nameCounts.get(unit.name) || 0) <= 1) return "";
  const skillName = unit.skill && unit.skill.name ? unit.skill.name : "";
  return roleShort(unit.quality) + (skillName ? "・" + skillName : "");
}

export function parseNonSynergyRatio(syn) {
  if (!syn || !syn.desc) return 1.0;
  const m = String(syn.desc).match(/非[^，。]*?(?:獲得|提升)(\d+)%/);
  return m ? Number(m[1]) / 100 : 1.0;
}

export function parseTriggerSpec(trigger) {
  if (!trigger || typeof trigger !== "string") return null;
  const trimmed = trigger.trim();
  const synMatch = trimmed.match(/^(.+?)弈子攜帶時$/);
  if (synMatch) return { kind: "synergy", target: synMatch[1].trim() };
  const unitMatch = trimmed.match(/^(.+?)攜帶時$/);
  if (unitMatch) return { kind: "unit", target: unitMatch[1].trim() };
  return { kind: "text", target: trimmed };
}

export function doesTriggerMatchUnit(trigger, unit, effectiveSynergies) {
  if (!trigger || !unit) return false;
  const spec = parseTriggerSpec(trigger);
  if (!spec) return false;
  if (spec.kind === "synergy") {
    if (effectiveSynergies instanceof Set) return effectiveSynergies.has(spec.target);
    if (Array.isArray(effectiveSynergies)) return effectiveSynergies.includes(spec.target);
    return Array.isArray(unit.synergies) && unit.synergies.includes(spec.target);
  }
  if (spec.kind === "unit") {
    return unit.name === spec.target || getBaseUnitName(unit.name) === spec.target;
  }
  return false;
}

export function formatNum(n, decimals) {
  if (!Number.isFinite(n)) return "0";
  if (decimals != null) return Number(n.toFixed(decimals)).toLocaleString("en-US");
  return Math.round(n).toLocaleString("en-US");
}

export function formatPct(n, signed) {
  if (!Number.isFinite(n)) return "0%";
  const val = Math.round(n * 1000) / 10;
  const str = (Number.isInteger(val) ? val : val.toFixed(1)) + "%";
  if (signed && val > 0) return "+" + str;
  return str;
}

export function formatStatEntry(key, val) {
  const meta = STAT_META[key];
  const num = Number(val);
  if (!Number.isFinite(num)) return { text: `${key}: ${val}`, negative: false };
  const sign = num > 0 ? "+" : "";
  if (meta) {
    if (meta.type === "pct") {
      const pctVal = Math.round(num * 1000) / 10;
      const pctStr = (Number.isInteger(pctVal) ? pctVal : pctVal.toFixed(1)) + "%";
      return { text: `${sign}${pctStr} ${meta.label}`, negative: num < 0 };
    }
    const unit = meta.unit || "";
    const disp = Number.isInteger(num) ? num.toLocaleString("en-US") : Number(num.toFixed(2));
    return { text: `${sign}${disp}${unit} ${meta.label}`, negative: num < 0 };
  }
  return { text: `${key}: ${sign}${num}`, negative: num < 0 };
}

export function collectItemStatEntries(item) {
  const entries = [];
  if (item.base_stats) {
    for (const [k, v] of Object.entries(item.base_stats)) {
      if (typeof v === "number" && v !== 0) entries.push([k, v, "base"]);
    }
  }
  if (item.extra_stats) {
    for (const [k, v] of Object.entries(item.extra_stats)) {
      if (typeof v === "number" && v !== 0) entries.push([k, v, "extra"]);
    }
  }
  return entries;
}

export function showToast(msg, variant) {
  const stack = document.getElementById("toastStack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = "toast" + (variant ? " " + variant : "");
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s";
    setTimeout(() => el.remove(), 260);
  }, 3200);
}
