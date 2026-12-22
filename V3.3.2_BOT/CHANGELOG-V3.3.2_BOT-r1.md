# CHANGELOG V3.3.2_BOT-r1（2026-11-30）— 追溯紀錄

## 1. 決策紀錄

| # | 決策 | 決定者 | 日期 |
|---|---|---|---|
| 1 | 另開分支，命名 `V3.3.2_BOT`，獨立資料夾 | 作者 | 2026-11-30 |
| 2 | 從 V3.3.2 出發（不含 V3.3.3；V3.3.3 的 Claude 投入程度功能已移植進 text_agent） | 作者 | 2026-11-30 |
| 3 | 先做模式 C（同步回合）；模式 B（即時）、A（AI 寫腳本）之後再做 | 作者 | 2026-11-30 |
| 4 | AI 只看迷霧內資訊，規則與 PC Bot 相同 | 作者 | 2026-11-30 |
| 5 | 每 10 秒回報各單位狀態（血量、是否交戰、受幾單位攻擊等） | 作者 | 2026-11-30 |
| 6 | 更正：V3.3.1 `matrix-strategy` 的模型是 **gemini-3.6-flash、思考 medium**（作者以回放、API 回覆與 Google AI Studio 交叉確認） | 作者 | 2026-11-30 |

## 2. 來源與差異

| 檔案 | 來源 | 處理方式 | sha256 前 12 碼 |
|---|---|---|---|
| engine/constants.js | V3.0 `v3/src/constants.js` | 原封複製 | 06468870a796（與來源相同） |
| engine/engine.js | V3.0 `v3/src/engine.js` | 原封複製 | 16a5596cbafc（與來源相同） |
| engine/maps.js | V3.0 `v3/src/maps.js` | 原封複製 | f365e9715155（與來源相同） |
| engine/pcCommander.js | V3.0 `v3/src/pcCommander.js` | 原封複製 | e5fe96029351（與來源相同） |
| engine/scoring.js | V3.0 `v3/src/scoring.js` | 原封複製 | 5f3cdc8e6a38（與來源相同） |
| engine/engineV31.js | V3.3.2 `engineV31.js`（9edf1b236f33） | 只改 import 路徑 | 4cb8462752f8 |
| engine/engineBot.js | 新增 | 繼承 V3.1 引擎，只在 `_applyAttackDamage` 記錄「誰打了誰、多少傷害、是否擊殺」，不改模擬 | 3d4cd921de4c |
| bot/report.mjs | 新增；迷霧規則照 V3.2 `serializeStateForRole` | 每 10 秒戰報＋中文摘要 | dedd094a75ab |
| bot/players.mjs | 新增；PC 節奏照 V3.3.2 `roomManager._stepRoom` | PC／模型／external 三種參賽者 | 64f6b79c65fe |
| agents/text_agent.mjs | 改寫自 V3.3.2 `vision_agent.mjs`（9fdd36e16f58） | 拿掉圖片；保留指令檢查、費用、Gemini 思考強度；移植 V3.3.3 的 Claude effort／快取／max_tokens | 1bab4adcfcd8 |
| tools/run_bot_series.mjs | 新增（取代 V3.3.2 `run_series.mjs` 的 WebSocket 流程） | 同程式內同步回合 | 0229edf1d8a3 |
| tools/run_bot_matrix.mjs | 改寫自 V3.3.2 `run_matrix.mjs` | 預設 PC1/PC2 × 藍/紅 × 3；各組同種子 | 0fa265a68df5 |
| tools/analyze_damage.mjs | V3.3.2 `analyze_damage.mjs`（581a3f972565） | 只改 import 路徑與用法說明 | 9ea68b2dcc84 |
| BOT_RULES.md | 改寫自 V3.3 `AI_COMMANDER_RULES.md`（68a0eedee61d） | 第一、四節改為文字戰報與欄位說明；數值、地圖、勝負、指令格式不變 | 3e72272dfb8c |
| BOT_STRATEGY_PROMPT.md | 改寫自 V3.3.1 `AI_STRATEGY_PROMPT.md`（112f1ebfa568） | 「看圖」改為「看戰報欄位」；第 2 條改為「每道指令要撐 10 秒」 | d7cea35ba983 |
| 啟動BOT對戰.bat | 新增 | Windows 選單 | f7c3c54a74e0 |
| tests/bot.test.mjs | 新增 | 10 項 | 02a8e96acd41 |
| package.json | 新增 | `type: module`，無依賴 | 4be27c788202 |

## 3. 與 V3.3.2 的行為差異

| 項目 | V3.3.2（純視覺） | V3.3.2_BOT-r1（模式 C） |
|---|---|---|
| AI 收到的資訊 | 816×480 JPEG＋己方回執 | 己方迷霧內文字戰報（中文摘要＋JSON） |
| 決策時機 | 解鎖後 / 鎖定解除前 2 秒，遊戲不停 | 每 10 秒遊戲暫停，雙方同時決策 |
| 延遲影響 | 有（指令晚到） | 無（測試 BOT-5 證明） |
| 連線 | 本機 WebSocket 伺服器＋子程序 Agent | 同一程式內呼叫，不開連接埠 |
| 繪圖依賴 | @napi-rs/canvas | 無 |
| 種子 | 每場隨機 | 固定、可重現 |
| 鎖定中的指令 | 被拒絕 | 保留，在解鎖瞬間生效 |
| 桌面 AI 下場 | 不行 | external 模式（檔案交換） |

## 4. 驗證

| 項目 | 結果 |
|---|---|
| `node --test tests/bot.test.mjs` | **10/10 通過** |
| BOT-1 迷霧 | 3 個種子整局每 10 秒檢查雙方：列出的敵軍完全等於已探開格內的敵軍；迷霧中的敵人編號不出現在戰報任何位置；敵方主營在迷霧中只給 600 的倍數 |
| BOT-3 引擎一致 | 加了紀錄的引擎與原 V3.1 引擎重算結果逐單位血量相同 |
| BOT-5 延遲 | 同種子下 AI 每回合延遲 0 ms 與 40 ms，結果完全相同 |
| mock 12 場矩陣 | `records/verify-mock-matrix/`：mock（固定戰術：集中搶非己方中繼點）**11 勝 1 敗**，12 場回放重算全部一致，約 7 秒跑完 |

## 5. 已知限制與觀察

| # | 項目 | 說明 |
|---|---|---|
| 1 | **PC Bot 偏弱** | 簡單的 mock 戰術就能 11/12 勝。真實模型可能都接近全勝，造成天花板效應、看不出差別。建議加入 PC3，或以 AI 對 AI 為主要比較方式 |
| 2 | 不可與純視覺版比較 | 文字戰報比圖片清楚，成績要分開報告 |
| 3 | 攻擊者數量 | 迷霧中的攻擊者會透露「數量」（玩家看畫面也看得出自己在掉血），但不透露位置與兵種 |
| 4 | Gemini Flash 價格 | 沒有內建價格；要估算費用請用 `AI_PRICE_*` 填入 AI Studio 的價格 |
| 5 | 未用真實 API 實測 | 這次的開發環境沒有金鑰；請先用選單 2 跑 mock，再用選項 3/4 各試 1 場 |

## 6. 下一步

| 版本 | 內容 |
|---|---|
| r2 | 控制面板（localhost 網頁：選對手、看進度、看費用）＋ PC3 加入矩陣 |
| r3 | 模式 B（即時，不暫停；測速度） |
| r4 | 模式 A（AI 寫 `strategy.js`，在沙盒中執行） |
