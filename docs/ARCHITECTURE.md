# 燕雲十六聲 · 江湖弈 架構總覽 (Zero-Build Native ES Modules)

本專案採用零編譯原生 ES Modules 架構，公開部署目錄與開發／工具檔案分離（僅部署 `public/` 至 GitHub Pages）；本機預覽請執行 `powershell -ExecutionPolicy Bypass -File serve.ps1` 開啟 `http://localhost:8080/`。

## 目錄結構與檔案職責
```
.github/workflows/deploy.yml  # GitHub Actions 靜態部署（僅上傳與發佈 public/）
serve.ps1                     # 免安裝 PowerShell HttpListener 本機伺服器（僅服務 public/，含正確 MIME）
docs/
  ├── ARCHITECTURE.md         # 專案架構總覽
  └── CODING_STANDARD.md      # 開發規範與工程基線
scripts/                      # 本機圖片裁切與資料維護腳本（不隨網站發佈）
raw_images/                   # 本機原始素材與核對圖（.gitignore 忽略，不入庫亦不發佈）
public/                       # 公開靜態網站根目錄（唯一部署至公海的目錄）
  ├── .nojekyll               # 停用 GitHub Pages Jekyll 處理
  ├── index.html              # 精簡 HTML 骨架，引入 css/style.css 與 js/main.js（含版本膠囊、更新日誌 Modal 與頁尾免責聲明）
  ├── css/style.css           # 完整 UI 樣式表（亮/暗主題、六角棋盤、召喚單位卡片、RWD 手機版）
  ├── assets/                 # 靜態圖示資源（units/*.webp、items/*.webp、synergies/*.webp）
  ├── data/
  │   ├── units.json          # 弈子基礎屬性、星級成長與技能資料
  │   ├── items.json          # 初品/成品/前塵舊物屬性、被動與專屬觸發
  │   ├── synergies.json      # 聯結（勢力/職業/專屬）階梯與 buff 數值
  │   ├── tier_lists.json     # 多維實戰強度榜（裝備/弈子/聯結視角）
  │   ├── variables.json      # 局內變數／奇遇／強化符文（預留擴展）
  │   └── recommendations.json# 單卡流派與 100 套推薦陣容（656 KB，背景/按需 Lazy Load）
  └── js/
      ├── state.js            # 全局狀態 state、v0.1.1 版本與更新日誌、URL/HTML 安全防護、共用渲染工具
      ├── calc.js             # 純數值引擎（面板/DPS/EHP、召喚單位精算、代面轉職、動態人口上限）
      ├── data.js             # fetch('./data/*.json') 非同步載入、recommendations 懶載入、執行期轉職代面與擴容道具合成
      ├── advisor.js          # 實戰智能軍師（一鍵換裝／一鍵合成／一鍵穿戴、3 向路線匹配）
      ├── ui-encyclopedia.js  # 弈子圖鑑（含聯結快篩）、裝備圖鑑、變數圖鑑與手機詳情抽屜
      ├── ui-builder.js       # 4x7 六角棋盤模擬器、動態人口擴容、召喚物卡片、代面防呆提示、Tooltip
      ├── ui-comps.js         # 100 套推薦陣容庫與多維強度榜（Tier List）渲染
      └── main.js             # 入口：初始化載入、圖片降級事件委派、Release Notes Modal、window.App 橋接
```

## 核心介面速查 (`state` & `window.App`)
- **全局狀態 (`js/state.js` -> `export const state`)**：
  - 版本與日誌：`APP_VERSION`, `RELEASE_NOTES`
  - 數據集：`items`, `units`, `synergies`, `variables`, `recommendations`, `tierLists`
  - 索引快查 (`state.maps`)：`unitById`, `itemById`, `itemByName`, `synByName`, `synById`, `varById`, `buildsInto`, `buildsByUnitId`, `compById`, `compMeta`, `tierPerspById`
  - 載入狀態 (`state.loading`)：`coreReady`, `recsLoaded`, `recsLoading`, `recsError`
  - 分頁與篩選：`activeTab`, `theme`, `unitEncy`, `itemEncy`, `varEncy`, `comps`, `tier`, `mobileSheet`, `mobileSimSheet`
  - 模擬器 (`state.sim`)：`lineupName`, `team[]`, `basePopCap`, `selectedSlotId`, `benchItems[]`, `pickerTab`, `statsView`, `sortKey`, `modal`, `lastAdvisorSnapshot`
- **全域橋接 (`window.App` in `js/main.js`)**：
  - 暴露 `{ state, switchTab, renderAll, renderUnitsTab, renderItemsTab, renderVariablesTab, renderSimulator, renderComps, renderTierList, applyTheme, ensureRecommendationsLoaded, openReleaseNotesModal }`
- **事件機制**：全站採 `document` 事件委派（`data-*` 屬性驅動），無行內 `onclick` 作用域問題。
- **模組相依方向（無循環依賴）**：`state.js` ← `calc.js` ← `data.js` / `advisor.js` / `ui-*.js` ← `main.js`。
