# 江湖弈資料庫與模擬器 · 開發規範與工程基線 (CODING_STANDARD)

> 本文件為 `jianghu_chess` 專案之長期工程基線（Baseline），所有功能開發、資料擴充與重構皆須遵守以下規範，以確保可讀性、零建置相容性與乾淨的 Git Code Review。

---

## 1. 技術棧與零建置紅線（Zero-Build Architecture）

- **純靜態原生架構**：僅限使用標準 `HTML5`、`CSS3`、`Vanilla JS (Native ES Modules)` 與 `JSON`。
- **嚴禁引入**：禁止在專案內加入 `Node.js`、`npm` / `pnpm`、`Python`、`Webpack` / `Vite` 等任何打包編譯工具或第三方執行期相依套件。
- **本機預覽**：一律透過內建 PowerShell 腳本 `serve.ps1`（`powershell -ExecutionPolicy Bypass -File serve.ps1`）於 `http://localhost:8080/` 啟動驗證（僅服務 `public/` 目錄），確保正確 MIME Type（`.js` / `.json` / `.webp`）。
- **公開／非公開隔離**：僅 `public/` 內的靜態網站檔案可被部署至線上；開發腳本（`scripts/`）、文件（`docs/`）、本機工具（`serve.ps1`）與核對圖／原圖（`raw_images/`）嚴禁放進 `public/`。
- **編碼與換行**：全專案檔案統一使用 **UTF-8（無 BOM）** 與 **LF（`\n`）** 換行。

---

## 2. `public/data/*.json` 縮排、編輯與 Diff 基線（防大量假性 Delete）

> **歷史教訓**：使用 PowerShell `ConvertTo-Json` 或自動格式化工具直接覆寫既有大型 JSON，會將原本 2 格或混合縮排的數萬行資料全部重排，導致 Git 出現上萬行 Insert / Delete 而無法 Code Review。

### 2.1 編輯既有 JSON 的硬性規定
1. **禁止整檔重排（No Full-File Reformat）**：
   - 修改 `public/data/recommendations.json`、`public/data/tier_lists.json`、`public/data/units.json`、`public/data/items.json`、`public/data/synergies.json` 時，**嚴禁**將整份舊資料反序列化後再整檔覆寫。
   - **唯一允許做法**：保留 `HEAD` 原有行文與縮排完全不動，僅針對需要新增或修改的節點進行**定點拼接（Surgical Splice）**或局部文字替換。
2. **縮排風格**：
   - 新增至既有大型檔案（如 `recommendations.json`、`tier_lists.json`）的區塊，須與所在層級對齊（陣列項目基準縮排 **12 空白**，子層每層遞增 2 或 4 空白，同區塊內保持一致），並維持單一 `UTF-8 without BOM` + `LF` 輸出。
   - 全新建立的較小型 JSON 檔案統一採用 **2 空白縮排（2 spaces）**、無尾隨逗號。
3. **擴充編號規範**：
   - 推薦陣容庫（`team_comps`）採 `comp_001`、`comp_002` ... 順序遞增，**禁止刪除或重編既有 ID**。
   - 強度榜新增視角（`perspectives`）須註冊於對應 `group`（`items` / `units` / `synergies`）與真實存在的 `entity_type`。

### 2.2 資料一致性校驗規則（新增／修改資料必查）
- **弈子關聯**：所有 `unit_id` 與 `name` 必須與 `public/data/units.json` 完全一致（特別注意多形態同名卡如 `田英（禦）`、`田英（影）`、`田英（術）` 及特殊符號如 `把戲團-慶輕輕`、`玭兮璱兮`）。
- **裝備合法性**：`recommended_items` 內的名稱必須存在於 `public/data/items.json`，或為 `public/js/data.js` 依非專屬聯結動態生成的 `{聯結名}代面`。單一弈子推薦裝備 **最多 3 件**。
- **代面（Emblem）防呆**：
  - 同一陣容中不可出現重複 `unit_id`。
  - 攜帶 `{X}代面` 的弈子，其原生 `synergies` **不可**已包含 `X`，且同一弈子不可重複攜帶同款代面。
  - 陣容的 `core_synergies` 計數必須與「場上原生不重複弈子數 + 有效代面數」嚴格相符，且須對應 `public/data/synergies.json` 中的合法階梯門檻（`tiers[].count`）。
- **Diff 審查門檻**：提交前必須執行 `git diff --numstat public/data/`；若為純新增項目，既有項目的刪除行數（deletions）應為 `0`（或僅限單行逗號修補）。

---

## 3. JavaScript 架構與程式規範

### 3.1 模組相依方向（嚴禁循環依賴）
依據 [ARCHITECTURE.md](file:///c:/Users/Pnada%20Kingdom/Downloads/jianghu_chess/docs/ARCHITECTURE.md)，所有 ES Modules 必須維持單向無環相依：
```
public/js/state.js  ←  public/js/calc.js  ←  public/js/data.js / advisor.js / ui-*.js  ←  public/js/main.js
```
- 子模組（如 `advisor.js`、`data.js`）若需觸發 `renderSimulator()` 或 `renderAll()`，必須透過 `registerAdvisorHooks` / `registerDataHooks` 由 `main.js` 注入回呼，不可反向 `import` `main.js` 或 `ui-builder.js`。

### 3.2 程式碼品質基線
- **縮排與語法**：統一 **2 空白縮排**、雙引號字串、分號結尾、優先使用 `const` / `let`（禁用 `var`）。
- **禁止重複邏輯**：相似流程（例如缺裝計算、目標槽位檢核、統計彙總）必須抽成共用 Helper（如 `computeCompMissingItems`、`tryEquipMissingItemToBoard`），避免複製貼上導致規則分歧。
- **單一職責與早退（Early Return）**：保持函式精簡、嵌套淺層；不符合前置條件（如空值、滿欄、代面衝突）應於函式開頭盡早返回並給出明確 `showToast(..., "error")` 訊息。
- **保留既有註解與文件**：與當前修改無關的註解與區塊標題（`// === Section ===`）須完整保留。

### 3.3 狀態管理與遊戲硬性規則
- **單一狀態樹**：所有 UI 與模擬器狀態集中在 `public/js/state.js` 的 `state` 物件；修改棋盤（`state.sim.team`）或備戰散件（`state.sim.benchItems`）後，必須呼叫 `renderSimulator()` 保持六角棋盤、統計表、聯結條與智能軍師同步。
- **軍師操作可復原**：任何批次或自動化修改棋盤的軍師動作（一鍵換裝、合成、穿戴、裝備缺裝、補齊、轉陣），**確認可執行後**須先呼叫／建立 `state.sim.lastAdvisorSnapshot`，不可在驗證失敗未動到棋盤時覆蓋既有快照。
- **不可突破規則上限**：
  - 單一弈子裝備欄固定為 3 格（`[item0, item1, item2]`），滿 3 格時禁止默許覆蓋或擴張。
  - 同名弈子場上限與 3★ 鎖定須經 `getUnitCopyLimitState()` 檢查。
  - 人口上限須經 `computePopulationState()` 動態計算（含行軍令與木鳶）。

---

## 4. 事件委派、XSS 與資安防護

- **全站事件委派**：禁止在 HTML 模板字串寫行內 `onclick=`、`onchange=`、`onerror=`。所有互動透過 `data-*` 屬性或元素 `id` 在 `public/js/main.js` 統一委派處理。
- **HTML 跳脫**：所有動態插入 `innerHTML` 的資料（包含來自 JSON 的名稱、描述、陣容標題）一律須經 `escapeHtml()` 處理。
- **URL 淨化**：所有圖片路徑與外部連結（`icon`、`reference_url`）一律經 `sanitizeUrl()` 過濾，阻擋 `javascript:`、`data:` 等危險協定。
- **圖片降級**：所有動態 `<img>` 須加上 `data-fallback-img="1"` 並搭配相鄰降級字元元素，由 `public/js/main.js` 全域 `error` 監聽器統一降級顯示。

---

## 5. CSS 與 UI 一致性規範

- **主題相容**：禁止寫死純黑／純白顏色；一律使用 `public/css/style.css` 定義的 CSS 變數（`--text-main`、`--surface-inset`、`--border-soft`、`--gold-bright`、`--jade-text`、`--crimson-text` 等），確保亮色宣紙（`[data-theme="light"]`）與暗色水墨雙主題顯示正常。
- **RWD 響應式**：新增模擬器或圖鑑按鈕、卡片流時，須考慮 `767px` 以下手機版收折與換行（`flex-wrap: wrap`、`min-width: 0`）。
- **元件複用**：沿用 `.btn`、`.btn-xs`、`.btn-gold`、`.btn-jade`、`.stat-pill`、`.syn-chip` 與 `renderUnitIcon` / `renderItemIcon` / `renderSynIcon`。

---

## 6. 變更驗證與 Code Review 檢查清單（Checklist）

每次完成功能或資料更新後，提交前須依序確認：
1. [ ] **JSON 解析與完整性**：所有 `public/data/*.json` 可正常解析，無重複 ID、無無效引用、無代面衝突。
2. [ ] **Git Diff 乾淨度**：執行 `git diff --numstat`（或 `git diff --cached --numstat`），確認 `public/data/` 無全檔縮排重排或誤刪既有資料。
3. [ ] **無建置執行驗證**：透過 `serve.ps1` 開啟 `http://localhost:8080/` 實測改動頁面，確認 Console 零 JS 錯誤、Network 零 404/失敗請求。
4. [ ] **邊界測試**：模擬器操作已驗證滿裝備（3/3）、未上陣目標、代面重複／衝突、以及還原（Undo）功能皆行為正確。
