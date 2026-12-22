# AI 視覺戰術沙盤競技場 — V3.3 修改紀錄

| 項目 | 內容 |
|---|---|
| 版本 | V3.3（基底：V3.2，Drive `V3.2/` 2026-11-30 版） |
| 日期 | 2026-11-30（台北時間） |
| 修改者 | Claude（Opus 5.5），依作者指示 |
| 目標 | 第一部分：讓 AI **只看圖**、只下參數指令，自動連打 PC Bot 3–5 場並逐場留紀錄；可在 GitHub Actions 執行 |
| 為第二部分預留 | 連戰腳本已支援紅方也換成 AI（AI 對 AI）；**第二部分尚未實際測試**，等第一部分驗證通過再進行 |
| 引擎確定性 | **未改動** `v3/src/*`、`v3/public/renderer-v2.js`、`engineV31.js` |
| 完整差異 | `V3.2-to-V3.3.patch`（`git diff --no-index v32 v33`，不含 node_modules） |

---

## 1. 為什麼需要 V3.3

V3.2 的外部 AI 只收到 JSON（`state` + `snapshot`），不符合規則書「只能依圖片判讀」的憲章：JSON 雖然有迷霧過濾，座標和血量卻比圖片精確，AI 等於多拿了情報。V3.3 改由伺服器畫圖，並在伺服器端擋掉所有 JSON 敵情。

---

## 2. 修改清單

### V33-01 無頭戰場渲染器（新增 `vision/headlessRenderer.mjs`）

| 項目 | 內容 |
|---|---|
| 做法 | 直接載入 `v3/public/renderer-v2.js` 原始碼（**不複製、不修改**），只在記憶體中把 `/src/constants.js` 改指向本機路徑，再用 `@napi-rs/canvas` 提供 Canvas |
| 輸出 | 816×480 JPEG，與瀏覽器版 `captureTeamFrame()` 相同畫面；每張約 19 毫秒 |
| 反作弊補強 | renderer-v2 的頂部血條會畫出敵方主營的精確血量，與 V3.1 #5（迷霧中只給 25% 區間）不一致。新增 `buildTeamViewEngine()`：繪圖前用代理物件把迷霧中的敵方主營血量量化，**不改動真實引擎** |
| 相依套件 | 專案第一個 npm 套件 `@napi-rs/canvas`（有預先編譯版本，Windows／Linux 都不需要自行編譯）。**只有純視覺房間會載入**，一般房間照舊零依賴 |
| 字型 | Windows 內建中文字型即可；Linux／GitHub Actions 需要 `fonts-noto-cjk`（流程檔已自動安裝） |

### V33-02 純視覺房間（`roomManager.js`、`server.mjs`）

| 項目 | 內容 |
|---|---|
| 開關 | 建房參數 `visionOnly: true`（`POST /api/rooms`、WS `create_room`、大廳 `update_config` 都支援） |
| `frame` 內容 | 只有 `type, vision, tick, seconds, lock_remaining, in_combat, image_mime, image_b64, own`；`own` 是 `getTeamSnapshot(己方)`（己方單位編號、兵種、血量、所在格、目前參數、主營模式、開圖％） |
| 擋掉的資料 | 對純視覺 AI 席位一律不送 `state` 訊息（`_broadcastState`、`_sendStateToConn` 兩處都擋），`frame` 不含 `state`、`snapshot` |
| 開局 | `pre_match_request` 附上己方視角的戰前地形圖，以及坑位代號對照（`P1=D9`…，屬規則書第六節的公開資訊）；不再送 V3.1 的 `slots` 物件 |
| 渲染器載入 | 建立純視覺房間時預先載入；尚未載入完成就按開局會回 `VISION_RENDERER_LOADING`（連戰腳本會自動重試）；缺少套件回 `VISION_RENDERER_UNAVAILABLE` |
| 健康檢查 | `/api/health` 新增 `visionRenderer: ready / not_loaded / unavailable` |
| 一般房間 | 行為與 V3.2 完全相同（V31、V32 全部測試照舊通過） |

### V33-03 看圖 AI 程式（新增 `agents/vision_agent.mjs`）

| 項目 | 內容 |
|---|---|
| 供應商 | `gemini`、`openai`（含任何 OpenAI 相容端點）、`anthropic`、`ollama`、`mock`（不連網的流程測試） |
| 輸入給模型 | 系統提示 = `AI_COMMANDER_RULES.md` 全文；使用者訊息 = 戰場圖片 + 己方單位回執 + 時間／鎖定狀態。**程式手上沒有任何敵情 JSON 可以餵給模型** |
| 輸出驗證 | 只接受合法參數：兵種、姿態、集火、主營模式採白名單；格子必須是 `A1–P10` 或 `P1–P6`；撤退血線限 0–70；開局超過預算或超過 6 隻的部分從尾端裁掉；局中指令只接受己方存活單位的編號，多餘欄位一律丟棄 |
| 自我檢查 | 收到任何 `state`、含 `state` 的 frame、或非純視覺格式的開局請求，立即記錄 `violation` 並以代碼 3 退出（防止在錯誤設定的房間裡偷看） |
| 送出時機 | 收到「解鎖前 2 秒」的預截圖就開始思考；想好後**等伺服器回報已解鎖的畫面才送出**，以遊戲時間為準、不靠本機時鐘。開發中第一版用本機時鐘等待，加速測試時有 2 次被鎖定拒收，改版後為 0 |
| 紀錄 | 每次決策一行 JSONL：遊戲時間、看到的圖檔名、送給模型的文字、模型原始回應（前 2000 字）、驗證後的指令、延遲、token、伺服器回執（accepted / locked）、圖片到送出經過的秒數；當下的圖片另存 JPEG |
| 開局失敗 | 模型錯誤或格式不合法時，用保守預設（1 隻機器狗守 P1），並在紀錄標示「開局用預設」 |

### V33-04 自動連戰腳本（`tools/run_series.mjs` 改寫）

| 項目 | 內容 |
|---|---|
| 預設 | 純視覺房間、藍方 `vision_agent.mjs`、紅方 PC2、正常速度（tick 50ms） |
| 參數 | `--matches --map --blue --red --blue-env --red-env --tick --json --out` |
| 第二部分預留 | `--red` 給 Agent 指令即為 AI 對 AI；`--blue-env` / `--red-env` 讓兩方用不同模型與金鑰 |
| 每場紀錄 | `match-XX/match.md`（基本資料、評分細項、AI 統計、**「看到的圖 → 下的參數」逐筆對照表**，圖片可點開）、`match.json`、`agent-<方>.jsonl`、`frames-<方>/*.jpg`、Agent 主控台輸出 |
| 總表 | `series-summary.md`：每場勝負、評分、決策次數、平均延遲、違規次數 |
| 結束代碼 | 任一場失敗回傳 1，方便 CI 判斷 |

### V33-05 GitHub Actions 流程（新增 `ci/ai-vs-bot.yml`）

| 項目 | 內容 |
|---|---|
| 觸發 | 手動（`workflow_dispatch`）：場數 1–5、地圖、PC 等級、供應商、模型 ID、是否提交紀錄 |
| 步驟 | checkout → Node 22 → 安裝中文字型 → `npm ci` → 參數檢查 → **先跑完整測試** → 連戰 → 寫入 Job Summary → 上傳紀錄（保留 30 天）→（選）提交回 repo |
| 安全 | 金鑰放在 `secrets.AI_API_KEY`；所有輸入值先轉成環境變數再使用，避免指令注入；場數只接受 1–5 |
| 時間 | 正常速度每場最長 240 秒，加上模型延遲；5 場約 25 分鐘，流程上限 60 分鐘 |

### V33-06 規則書與版本

| 項目 | 內容 |
|---|---|
| `AI_COMMANDER_RULES.md` | 取自 Drive `V3.2/`（Gemini 4 Neon 撰寫，sha256 前 12 碼 `b829a6f68e8b`），只把第一章第 3 點「V3.2 兩種連線模式」改寫為「V3.3 純視覺連線模式」，其餘內容不變 |
| 版本 | 版本字串改 `3.3`；網址 `/v33/`；`/v31/*`、`/v32/*` 都以 301 轉址到 `/v33/*` |
| 改名 | `start-v33.bat`、`examples/ws_agent_v33.mjs`（JSON 模式範例 Bot，保留供比較）、`tests/v33.test.mjs` |

---

## 3. 測試結果

```powershell
node --test v33/tests/v33.test.mjs
```

| 測試 | 內容 | 結果 |
|---|---|---|
| V31-1 ~ V31-10 | V3.1 全部（路徑與版本字串跟著改） | 10/10 |
| V32-1 ~ V32-5 | V3.2 全部（V32-5 加測 `/v32/` 轉址） | 5/5 |
| V33-1 | 純視覺房間：AI 只收到 JPEG 與己方回執；欄位清單逐一比對；整段期間 0 則 `state`；圖片為 816×480 | ✅ |
| V33-2 | **圖片不洩漏迷霧資訊**：把迷霧中的敵軍移到另一個迷霧格 → 圖片逐位元組相同；敵方主營血量在同一個 25% 區間內變動 → 圖片相同；跨區間 → 圖片不同；敵軍移進視野 → 圖片不同；代理物件不改動真實引擎 | ✅ |
| V33-3 | AI 輸出驗證：預算裁切、非法值改預設、拒絕敵方編號、JSON 擷取、自我檢查 | ✅ |
| V33-4 | AI 被派進 JSON 房間時，以代碼 3 退出並留下違規紀錄 | ✅ |
| V33-5 | 連戰腳本端到端（mock 模型、加速）：產生總表、每場 MD、圖片、JSONL；違規 0、鎖定拒收 0 | ✅ |
| **合計** | | **20/20** |
| V3.2 原檔 `v32/tests/v32.test.mjs` | 確認舊版不受影響 | 15/15 |

### 反向驗證

| 拿掉的防線 | 對應測試 | 結果 |
|---|---|---|
| 伺服器端對純視覺 AI 的 `state` 阻擋 | V33-1 | ❌ 失敗（符合預期） |
| 迷霧中敵方主營血量模糊化 | V33-2 | ❌ 失敗（符合預期） |
| AI 程式的自我檢查 | V33-4 | ❌ 失敗（符合預期） |

驗證完都已還原。

### 開發過程紀錄（公開說明）

| 次序 | 狀況 | 處理 |
|---|---|---|
| 1 | 第一版 AI 程式用本機時鐘等待解鎖；加速測試時決策間隔拉長到約 18 秒，且有 2 次被鎖定拒收 | 改成以伺服器回報的遊戲時間為準（收到已解鎖畫面才送）；改版後間隔約 11 秒（交戰鎖 10 秒 + 等畫面約 1 秒），拒收 0 次 |
| 2 | 本輪沒有修改任何既有測試的斷言，只改路徑、版本字串，並新增 V33-1 ~ V33-5 | — |

---

## 4. 測試環境與限制

| 項目 | 說明 |
|---|---|
| 環境 | 雲端 Linux，Node.js v22.23.5；有 Noto CJK 字型 |
| **沒有用真實模型測試** | 這個雲端環境連不到 Gemini、OpenAI 等 API（連線被擋），所以只用 `mock` 模型驗證流程、防作弊和紀錄。真實模型的效果、延遲、JSON 格式穩定度，要在 GitHub Actions 或你的電腦上第一次跑時確認 |
| mock 模型 | 不讀圖片內容，只用己方回執做固定戰術，**不能代表 AI 實力**；它的戰績（加速模式下對 PC2 輸）只是流程證明 |
| 替身檔 | 與 V3.2 相同：工作區用空白的 `renderer3d.js`、`three.min.js` 讓靜態路由測試能跑，沒有上傳 |
| 未跑的測試 | `v3/`、`v2/`、`tests/engine.test.mjs`（V3.3 沒有修改這些模組；Neon 在本機跑 V3.2 時是 58/58） |
| 模型 ID | `ci/ai-vs-bot.yml` 的預設 `gemini-4-neon` 只是佔位，請以 Google AI Studio 顯示的 API 模型名稱為準 |
| 圖片新舊 | AI 在「解鎖前 2 秒」看圖、解鎖後才能送出，指令根據的畫面約有 2–3 秒延遲（紀錄中的 `imageAgeSec`）。這是規則書的鎖定機制本身造成的；模型越慢，延遲越大 |

---

## 5. 檔案清單（V3.3 資料夾，不含 node_modules）

完整 sha256 見 Drive 上傳紀錄；本機核對：`(Get-FileHash <檔案> -Algorithm SHA256).Hash.Substring(0,12).ToLower()`

| 檔案 | 狀態 |
|---|---|
| `vision/headlessRenderer.mjs` | 新增 |
| `agents/vision_agent.mjs` | 新增 |
| `ci/ai-vs-bot.yml` | 新增（需複製到 repo 的 `.github/workflows/`） |
| `package.json`、`package-lock.json`、`.gitignore` | 新增 |
| `AI_COMMANDER_RULES.md` | 取自 V3.2，改寫第一章第 3 點 |
| `tools/run_series.mjs` | 改寫 |
| `roomManager.js`、`server.mjs` | 修改（純視覺房間、版本、轉址） |
| `tests/v33.test.mjs` | 改名 + 新增 V33-1 ~ V33-5 |
| `README.md` | 修改 |
| `public/*`、`studio3d/*`、`start-v33.bat`、`examples/ws_agent_v33.mjs` | 只改版本字串與網址 |
| `wsProtocol.js`、`engineV31.js`、`studio/highlightAnalyzerV31.js`、`public/remoteAdapter.js`、`public/styles.css` | 未改 |
| `CHANGELOG-V3.2.md` | 保留（V3.2 紀錄） |
| `V3.2-to-V3.3.patch` | 新增（完整差異） |

---

## 6. 使用方式

### 第一部分（本機先試一場）
```powershell
cd ai-tactical-arena\v33; npm install; cd ..
$env:AI_PROVIDER="gemini"; $env:AI_MODEL="<模型ID>"; $env:AI_API_KEY="<金鑰>"
node v33/tools/run_series.mjs --matches 1 --map fortress --red pc2
```

### 第一部分（GitHub）
1. 把專案根目錄（含 `v2/`、`v3/`、`v33/`）推上 GitHub。
2. 把 `v33/ci/ai-vs-bot.yml` 複製到 `.github/workflows/ai-vs-bot.yml`。
3. 在 repo 的 Secrets 新增 `AI_API_KEY`。
4. Actions → AI vs Bot (vision-only) → Run workflow；跑完後到該次執行頁面下載 `match-records-<id>`。

### 第二部分（第一部分驗證後才進行）
```powershell
node v33/tools/run_series.mjs --matches 3 `
  --red "node v33/agents/vision_agent.mjs" `
  --blue-env "AI_PROVIDER=gemini,AI_MODEL=<A>" `
  --red-env  "AI_PROVIDER=openai,AI_MODEL=<B>"
```
金鑰建議用環境變數（`GEMINI_API_KEY`、`OPENAI_API_KEY`、`ANTHROPIC_API_KEY` 會依供應商自動讀取），不要寫在指令列。

---

## 7. 版本沿革

| 版本 | 日期 | 摘要 |
|---|---|---|
| V3.0 | 2026-11-29 | 單機版、評分系統、3D 工作室 |
| V3.1 | 2026-11-29 | 連線版：權威伺服器、迷霧反作弊、房間、外部 AI |
| V3.2 | 2026-11-30 | 房間洩漏、回放名稱、暫停時限、特效裁切 |
| **V3.3** | **2026-11-30** | **純視覺房間、無頭渲染器、看圖 AI 程式、自動連戰紀錄、GitHub Actions；測試 15 → 20 項** |
