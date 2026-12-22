# AI 視覺戰術沙盤競技場 — V3.3.2 修改紀錄

| 項目 | 內容 |
|---|---|
| 版本 | V3.3.2（基底：V3.3.1） |
| 日期 | 2026-11-30（台北時間） |
| 修改者 | Claude（Opus 5.5），依作者指示 |
| 目標 | 第二部分（Gemini 4 Hydrogen vs Gemini 4 Neon）前置：正確記錄思考 token、可設定思考強度、每場估算費用 |
| 伺服器 / 引擎 | **未改動** |
| 完整差異 | `V3.3.1-to-V3.3.2.patch` |

---

## 1. 起因

V3.3.1 的 24 場實測中，Gemini 回傳的 `candidatesTokenCount` **不含思考 token**（Gemini 另外以 `thoughtsTokenCount` 回報），所以紀錄中的輸出 token 偏低；而思考 token 按輸出計費，是成本和延遲的主要來源之一。Gemini 4 Neon 預設的思考量可能很高，若不記錄，費用會被嚴重低估。

---

## 2. 修改清單

| 編號 | 檔案 | 內容 |
|---|---|---|
| V332-01 | `agents/vision_agent.mjs` | 記錄 `thoughtTokens`（Gemini：`thoughtsTokenCount`；OpenAI：`reasoning_tokens`，已含在 completion 內，不重複計費）與 `cachedTokens`（Gemini：`cachedContentTokenCount`；OpenAI：`cached_tokens`；Anthropic：`cache_read_input_tokens`） |
| V332-02 | `agents/vision_agent.mjs` | 新增 `AI_THINKING_LEVEL`：有設定時送出 `generationConfig.thinkingConfig.thinkingLevel`，沒設定就用模型預設；`start` 紀錄中記下這個值 |
| V332-03 | `agents/vision_agent.mjs` | 費用估算：內建 `gemini-4-hydrogen`（1.50 / 7.50 / 快取 0.075）與 `gemini-4-neon`（3.00 / 15.00 / 快取 0.15）的公開牌價（USD / 1M，2026-11 查詢），可用 `AI_PRICE_INPUT`、`AI_PRICE_OUTPUT`、`AI_PRICE_CACHED` 覆寫；每次呼叫記錄 `costUsd`；未知模型不計費（顯示 `-`） |
| V332-04 | `tools/run_series.mjs` | `match.md` 的 AI 統計表新增「思考強度」「輸入 / 快取 / 輸出 / 思考 token」「估算費用」；`series-summary.md` 新增每場費用與合計 |
| V332-05 | `tools/run_matrix.mjs` | 穩定度表新增「場均思考 token」「估算費用（合計）」，總表新增費用合計 |
| V332-06 | `PART2_RUNBOOK.md` | 新增：第二部分執行手冊（試跑 → 挑戰 PC2 → AI 對 AI、回報格式、費用估算） |

---

## 3. 測試

| 測試 | 內容 | 結果 |
|---|---|---|
| V31-1 ~ V331-5 | 既有 25 項 | 25/25 |
| V332-1 | 牌價預設、環境變數覆寫、未知模型不計費；費用公式（快取打折、思考按輸出計、OpenAI 不重複計） | ✅ |
| V332-2 | 模擬 Gemini API：有設定時送出 `thinkingLevel`、沒設定時不送；正確讀取思考與快取 token；金鑰放在標頭而不是網址；單次 Neon 呼叫費用約 US$0.035 | ✅ |
| V332-3 | AI 對 AI（兩個 mock，雙方各自的環境變數）：兩方都有紀錄、名稱正確、0 違規、傷害分析可重現 | ✅ |
| **合計** | | **28/28**（約 152 秒） |

反向驗證：讓費用計算漏掉思考 token → V332-1、V332-2 失敗（符合預期），已還原。本輪沒有修改任何既有測試。

---

## 4. 限制

| 項目 | 說明 |
|---|---|
| 沒有真實模型 | 雲端環境連不到 Gemini API；`thinkingLevel` 的可用值與兩個新模型的實際思考量，要由 Neon 試跑確認 |
| 牌價會變 | 內建牌價為 2026-11 的公開價格；費用估算僅供參考，實際以 Google 帳單為準 |
| 隱性快取 | 是否命中由 Google 決定，無法事先保證 |

---

## 5. 檔案清單

| 檔案 | 狀態 |
|---|---|
| `agents/vision_agent.mjs`、`tools/run_series.mjs`、`tools/run_matrix.mjs`、`tests/v33.test.mjs` | 修改 |
| `PART2_RUNBOOK.md`、`CHANGELOG-V3.3.2.md`、`V3.3.1-to-V3.3.2.patch` | 新增 |
| 其他 | 與 V3.3.1 相同 |
