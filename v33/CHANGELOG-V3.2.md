# AI 視覺戰術沙盤競技場 — V3.2 修改紀錄

| 項目 | 內容 |
|---|---|
| 版本 | V3.2（基底：V3.1 第三輪安全強化版） |
| 日期 | 2026-11-30（台北時間） |
| 修改者 | Claude（Opus 5.5），依作者指示 |
| 修改範圍 | 伺服器端 `roomManager.js`、`server.mjs`；版本字串與網址命名空間；新增 5 項測試 |
| 引擎確定性 | **未改動** `v3/src/*`（引擎、計分、地圖、PC AI）與 `engineV31.js` |
| 完整差異 | 同資料夾 `V3.1-to-V3.2.patch`（`git diff --no-index v31 v32`，903 行） |

---

## 1. 來源版本（可追溯基準）

修改前從 Google Drive 下載的 V3.1 檔案（V3.1 資料夾 `1AkUfhNgIXf5_OHeDsbQEOGl_IF_Gh96G`，2026-11-29 15:5x UTC 版本）：

| 檔案 | Drive 檔案 ID | V3.1 sha256（前 12 碼） |
|---|---|---|
| `roomManager.js` | `1EQIIz_93hL4xBQxE8Gh8sFyDFzOhwU9q` | `41f864e95ffd` |
| `server.mjs` | `1LgFylXfSxTLdEvimwse13jIOixeG7dv6` | `d61f25fd62e3` |
| `tests/v31.test.mjs` | `1IbC_Ma2O3LVPNarE0RWDkn3SeiaX_qdX` | — |
| 其他 V3.1 檔案 | 見 V3.1 資料夾 | 內容未改，只改版本字串或網址 |

相依的 V3.0 引擎（V3.0 資料夾 `17X0TrdEgZ9ylAvLVmIejeDWF4G4UAS7r` → `src/`）：`engine.js`、`constants.js`、`maps.js`、`pcCommander.js`、`scoring.js`，以及 `public/renderer-v2.js`、`public/aiClient.js`。**這些檔案沒有修改。**

基準測試：V3.1 原樣執行 `v31.test.mjs`，**10/10 通過**（補上測試環境替身檔之後，見第 5 節）。

---

## 2. 修改清單

### V32-01 房間洩漏（高）

| 項目 | 內容 |
|---|---|
| 問題 | 人類對 PC、或外部 AI 對 PC 時，參賽者斷線逾時被判負後，只呼叫 `_finishMatch`，沒有呼叫 `_maybeCleanupRoom`。房間已經沒人卻一直留在記憶體，且計入 `maxRooms`（預設 20）。累積 20 次後，所有人都會收到 `SERVER_FULL` |
| 修正 | `_finishMatch()` 最後檢查房間是否已空（新增 `_isRoomEmpty()`）；已空就呼叫 `_scheduleEmptyRoomExpiry()`，預設 5 分鐘後刪除。期間有人加入，計時器會被 `joinRoom` 取消 |
| 檔案 / 函式 | `roomManager.js` → `_finishMatch()`、新增 `_isRoomEmpty()` |
| 測試 | `V32-1`：設 `maxRooms: 1`；人類斷線逾時判負後，房間被清除，且能再建新房 |

### V32-02 回放玩家名稱遺失（中）

| 項目 | 內容 |
|---|---|
| 問題 | `leaveRoom` 與斷線逾時這兩條路徑，會先清空 `seat.playerName` 再呼叫 `_finishMatch`，回放、索引與戰報都顯示成「HUMAN」 |
| 修正 | 新增 `_rememberPlayerName(room, team)`：對戰中清空席位前，把名稱存進 `room.finalPlayerNames`。`_finishMatch` 依序採用「席位名稱 → 保留名稱 → 控制器名稱」。判負原因文字也會帶上玩家名稱（例如「藍方 Alice 主動離開對戰判負」）。`startMatch` 時重設 |
| 檔案 / 函式 | `roomManager.js` → `leaveRoom()`、斷線逾時計時器、`_finishMatch()`、`startMatch()`、新增 `_rememberPlayerName()` |
| 測試 | `V32-2`：分別驗證主動離開與斷線逾時兩種情況，回放的 `players.blue`、`meta.bluePlayer`、`winReason` 與 `index.json` 都有正確名稱 |

### V32-03 競技房暫停沒有時間上限（低）

| 項目 | 內容 |
|---|---|
| 問題 | 競技房每人限暫停 2 次，但每次可以無限期暫停。人類對外部 AI 時，Agent 通常不會主動恢復 |
| 修正 | 競技房的暫停會啟動計時器，`maxPauseMs`（預設 60 秒）到了自動恢復，並在聊天室公告。手動恢復時清除計時器。`room_update` 新增 `pauseEndsAt`，供前端顯示倒數。完賽、清房、`destroy()` 時都會清除計時器 |
| 檔案 / 函式 | `roomManager.js` → `togglePause()`、新增 `_clearPauseTimer()`、`_autoResume()`；`server.mjs` → `createOnlineServer({ maxPauseMs })` |
| 測試 | `V32-3`：暫停期間引擎不前進，超時後自動恢復，暫停次數照扣；手動恢復後舊計時器不會再觸發 |
| 非競技房 | 行為不變：房主可以隨時暫停或恢復，沒有時限 |

### V32-04 射擊特效洩漏迷霧中射手位置（低）

| 項目 | 內容 |
|---|---|
| 問題 | 線段型特效（`beam`、`heal`、`orbital`）只要有一端在視野內就整條送出，迷霧中射手的精確座標會被看到 |
| 修正 | 新增並匯出 `clipSegmentToRevealed(engine, team, f)`：從可見端每 0.25 格取樣，在第一個迷霧點之前截斷。在迷霧中的那一端改成視野邊緣的座標，並標記 `clipped: true`。兩端都可見時原樣送出；兩端都不可見時不送（與 V3.1 相同）。觀戰者與完賽後的全圖視角不受影響 |
| 檔案 / 函式 | `roomManager.js` → `serializeStateForRole()`、新增 `clipSegmentToRevealed()` |
| 測試 | `V32-4`：用假引擎測三種情況，再用真實引擎透過 `serializeStateForRole` 整合驗證；觀戰者仍看到完整彈道 |
| 前端相容 | `renderer-v2.js` 本來就畫 `x1,y1 → x2,y2` 的線段，多一個 `clipped` 欄位不影響繪製 |

### V32-05 版本與網址命名空間

| 項目 | 內容 |
|---|---|
| 版本字串 | `/api/health`、WS `welcome`、回放 `meta.version` 改為 `'3.2'`；頁面標題、啟動訊息、Bot 範例改為 V3.2 |
| 網址 | `/v31/studio3d/`、`/v31/studio/`、`/v31/engineV31.js` 改為 `/v32/...`，前端連結與 `match_end.studioUrl` 同步更新 |
| 舊網址相容 | 新增 `/v31/*` 以 301 轉址到 `/v32/*`（保留查詢字串），舊書籤和分享出去的回放連結仍然可用 |
| 改名檔案 | `start-v31.bat` → `start-v32.bat`（改執行 `v32\server.mjs`）；`examples/ws_agent_v31.mjs` → `ws_agent_v32.mjs`；`tests/v31.test.mjs` → `tests/v32.test.mjs` |
| 刻意保留舊名 | `engineV31.js`、`studio/highlightAnalyzerV31.js` 與類別 `GameEngineV31`：投降回放的引擎語意從 V3.1 起沒變，改名會牽動前端 import，風險大於好處。前端 `localStorage` 的 `v31_*` 鍵也保留，升級後不會丟失已存的玩家名稱和重連資訊 |
| 測試 | `V32-5`：`/v31/studio3d/?replay=abc` → 301 到 `/v32/studio3d/?replay=abc`；`/api/health` 回報 3.2 |

---

## 3. 測試結果

指令（在專案根目錄執行）：

```powershell
node --test v32/tests/v32.test.mjs
```

| 測試 | 結果 |
|---|---|
| V31-1 ~ V31-10（沿用 V3.1 全部測試，只改路徑與版本斷言） | 10/10 通過 |
| V32-1 ~ V32-5（新增） | 5/5 通過 |
| **合計** | **15/15 通過，連續執行 10 次 0 失敗** |
| V3.1 原檔 `v31/tests/v31.test.mjs`（確認舊版不受影響） | 10/10 通過 |
| `node --check` 全部 JS / MJS 檔案 | 通過 |

### 反向驗證（證明新測試抓得到 bug）

逐一把四項修正拿掉、再跑對應測試：

| 拿掉的修正 | 對應測試 | 結果 |
|---|---|---|
| V32-01 房間洩漏 | V32-1 | ❌ 失敗（符合預期） |
| V32-02 名稱保留 | V32-2 | ❌ 失敗（符合預期） |
| V32-03 暫停時限 | V32-3 | ❌ 失敗（符合預期） |
| V32-04 特效裁切 | V32-4 | ❌ 失敗（符合預期） |

驗證完都已還原，還原後的檔案和最終版逐字相同。

---

## 4. 開發過程中修改測試的紀錄（公開說明）

| 次序 | 測試 | 原因 | 改了什麼 | 是否放寬檢查 |
|---|---|---|---|---|
| 1 | V32-2 | 偶發失敗（10 次約 2 次）：`_finishMatch` 先寫回放檔、再寫 `index.json`；測試一看到回放檔就讀索引，有時索引還沒寫完 | 改成輪詢等待 `index.json` 出現該筆紀錄，再檢查名稱 | **否**，斷言內容不變，只修正測試的時序。真正的客戶端要等兩個檔案都寫完才會收到 `match_end`，不受這個時序影響 |

除此之外，沿用的 V31-1 ~ V31-10 只改了三處：網址 `/v31/` → `/v32/`、`meta.version` 預期值 `'3.1'` → `'3.2'`、`path.resolve('v31/...')` → `'v32/...'`。

---

## 5. 測試環境說明與限制

| 項目 | 說明 |
|---|---|
| 執行環境 | 雲端 Linux 工作區，Node.js v22.23.5（你的電腦是 Node v24） |
| 替身檔 | 測試 V31-6 的靜態路由會檢查 `/v3/studio3d/renderer3d.js` 和 `/v2/vendor/three.min.js` 是否回傳 200。工作區沒有下載這兩個大型素材，只放了空白替身檔讓路由測試能跑。**替身檔沒有上傳**，你本機的專案用的是真檔案 |
| 未執行的測試 | `v3/tests/v3.test.mjs`、`v2/tests/*.test.mjs`、`tests/engine.test.mjs`。這些測的是引擎和工作室；V3.2 沒有改這些模組，但仍建議在本機補跑一次完整回歸（見第 7 節） |
| 未改動的檔案 | `wsProtocol.js`、`engineV31.js`、`public/remoteAdapter.js`、`public/styles.css`、`studio/highlightAnalyzerV31.js` 與 V3.0 全部檔案的內容完全沒動 |
| 前端 | `app.js` 只改了網址和下載檔名。`pauseEndsAt` 倒數目前沒有顯示在畫面上（暫停時限已用聊天室公告），日後可以補做 |

---

## 6. 檔案清單（V3.2 資料夾）

| 檔案 | 大小（bytes） | sha256（前 12 碼） | 狀態 |
|---|---|---|---|
| `roomManager.js` | 65304 | `39a1fb5d2e20` | **修改**（V32-01 ~ 04、版本） |
| `server.mjs` | 17221 | `f7c5e0e75124` | **修改**（`maxPauseMs`、轉址、版本、網址） |
| `tests/v32.test.mjs` | 45626 | `933cda617c3b` | **修改**（改名，新增 V32-1 ~ 5） |
| `README.md` | 3573 | `62a3d06fd1ff` | 修改（V3.2 說明、路徑） |
| `public/app.js` | 60988 | `6a6b4499c7dc` | 修改（只改網址與檔名） |
| `public/index.html` | 16868 | `5aeff0e9cb2e` | 修改（只改標題與網址） |
| `studio3d/index.html` | 5184 | `df49f6cd6a17` | 修改（只改標題與 import 網址） |
| `studio3d/studio3dApp.js` | 21214 | `706e73ffe729` | 修改（只改 import 網址） |
| `start-v32.bat` | 221 | `49882f24b965` | 改名與路徑 |
| `examples/ws_agent_v32.mjs` | 3661 | `72dd93448dd4` | 改名與版本文字 |
| `wsProtocol.js` | 7431 | `2fd36de8c2f1` | 未改 |
| `engineV31.js` | 2434 | `9edf1b236f33` | 未改 |
| `public/remoteAdapter.js` | 3999 | `9843ec54fc2e` | 未改 |
| `public/styles.css` | 9558 | `8e0470bd0570` | 未改 |
| `studio/highlightAnalyzerV31.js` | 10396 | `6b3c8f5c1595` | 未改 |
| `V3.1-to-V3.2.patch` | — | — | 新增（完整差異） |
| `CHANGELOG-V3.2.md` | — | — | 新增（本文件） |

用 PowerShell 驗證單一檔案：`(Get-FileHash v32\roomManager.js -Algorithm SHA256).Hash.Substring(0,12).ToLower()`

---

## 7. 本機安裝與驗證步驟

1. 把 Drive 的 `V3.2/` 內容放到 `ai-tactical-arena\v32\`，和 `v3\`、`v2\`、`v31\` 同一層。V3.1 保留不動。
2. 啟動：雙擊 `v32\start-v32.bat`，或在專案根目錄執行 `node v32/server.mjs`。
3. 完整回歸測試：
   ```powershell
   node --test v32/tests/v32.test.mjs v31/tests/v31.test.mjs v3/tests/v3.test.mjs v2/tests/studio3d.test.mjs v2/tests/studio.test.mjs v2/tests/v2.test.mjs tests/engine.test.mjs
   ```
4. 用第 6 節的 sha256 核對檔案是否完整。

---

## 8. 尚未處理（留待日後）

| 項目 | 風險 | 說明 |
|---|---|---|
| 房主持有雙方的 Agent token | 低 | 這是設計上的取捨：token 由房主分發。如果要防房主冒用對手的 Bot，可以改成 Agent 自帶密鑰註冊 |
| 戰報事件靠解析中文文字過濾 | 低 | 現在可以正常運作，但比較脆弱。建議日後由引擎直接輸出結構化欄位（`team`、`grid`） |
| `bridges[].brokenBy` 全域可見 | 低 | 雙方都看得到是誰炸斷了橋 |
| WS 建房沒有依 IP 限流 | 低 | 只在 `HOST=0.0.0.0` 開放區網時有影響 |
| 前端沒有暫停倒數 | 介面 | `pauseEndsAt` 已經提供，前端還沒顯示 |

---

## 9. 版本沿革

| 版本 | 日期 | 摘要 |
|---|---|---|
| V3.0 | 2026-11-29 | 單機版、評分系統、3D 工作室 |
| V3.1 | 2026-11-29 | 連線版：權威伺服器、迷霧反作弊、房間、外部 AI；經過三輪安全強化（22 項 + A–E） |
| **V3.2** | **2026-11-30** | 房間洩漏、回放名稱、暫停時限、特效裁切、`/v32/` 命名空間與舊網址轉址；測試 10 → 15 項 |
