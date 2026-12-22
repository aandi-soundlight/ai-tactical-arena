# AI 視覺戰術沙盤競技場（AI Tactical Arena）

> 封鎖遊戲內部數據，讓 AI **只能看截圖**（或只能讀迷霧內的文字戰報）來指揮部隊，比較不同模型的戰術判斷。
> 影片：〔上架後填入連結〕

| 項目 | 內容 |
|---|---|
| 純視覺模式 | `v33/`（V3.3.4）：伺服器把迷霧視角畫成 816×480 JPEG，AI 只看圖、只能調參數；收到任何狀態 JSON 即判違規 |
| 模式 C | `V3.3.2_BOT/`（r1.1）：每 10 秒暫停，提供迷霧內文字戰報，雙方同時下令；種子固定、可重現；零依賴 |
| 3D 復盤工作室 | `v33/studio3d/`：播放任何一場的回放（兩種模式都可以） |
| 引擎 | `v3/src/`：確定性模擬，所有回放都能重算驗證 |
| 結果 | [`docs/RESULTS.md`](docs/RESULTS.md)、`results/` |

---

## 快速開始

需要 [Node.js](https://nodejs.org) 22 以上。

```bash
git clone https://github.com/aandi-soundlight/ai-tactical-arena.git
cd ai-tactical-arena
```

| 想做的事 | 指令 | 需要 |
|---|---|---|
| 不花錢試跑模式 C | `node V3.3.2_BOT/tools/run_bot_series.mjs --matches 1 --blue ai --red pc2 --blue-env "AI_PROVIDER=mock"` | 只要 Node.js |
| Windows 一鍵選單 | 雙擊 `V3.3.2_BOT/啟動BOT對戰.bat` | 同上 |
| 自我測試 | `node --test V3.3.2_BOT/tests/bot.test.mjs`、`node --test v33/tests/v33.test.mjs` | 純視覺需先 `cd v33 && npm install` |
| 看回放（3D） | `cd v33 && npm install && cd .. && node v33/server.mjs`，瀏覽器開 `http://localhost:8787/v33/studio3d/` | Node.js |
| 把模式 C 回放加進 3D 工作室 | `node V3.3.2_BOT/tools/import_to_studio.mjs --from V3.3.2_BOT/records --to v33/replays` | 同上 |

---

## 用你的模型測試

金鑰**只放在環境變數**，不要寫在指令列或檔案裡。

| 來源 | 設定 | 純視覺 | 模式 C |
|---|---|:-:|:-:|
| Gemini | `GEMINI_API_KEY`，`AI_PROVIDER=gemini`，可加 `AI_THINKING_LEVEL=medium` | ✅ | ✅ |
| Claude | `ANTHROPIC_API_KEY`，`AI_PROVIDER=anthropic`，可加 `AI_EFFORT=medium` | ✅ | ✅ |
| OpenAI | `OPENAI_API_KEY`，`AI_PROVIDER=openai` | ✅ | ✅ |
| **開源模型（Ollama）** | `AI_PROVIDER=ollama`，`AI_MODEL=<模型名>`（預設連 `http://localhost:11434`） | 需支援圖片的模型 | 任何文字模型 |
| **開源模型（OpenAI 相容：LM Studio、vLLM…）** | `AI_PROVIDER=openai`，`AI_BASE_URL=http://localhost:<port>`，`AI_MODEL=<模型名>` | 需支援圖片的模型 | 任何文字模型 |
| AI 代理（Claude 桌面、Antigravity…） | 模式 C 用 `--blue external`：程式寫出戰報檔，代理寫回指令檔 | — | ✅ |

**標準測試（12 場：PC1／PC2 × 藍／紅 × 3）**

```bash
# 純視覺
node v33/tools/run_matrix.mjs --env "AI_PROVIDER=ollama,AI_MODEL=<模型>,AGENT_NAME=<名稱>"
# 模式 C
node V3.3.2_BOT/tools/run_bot_matrix.mjs --env "AI_PROVIDER=ollama,AI_MODEL=<模型>,AGENT_NAME=<名稱>"
```

詳細說明：`v33/README.md`、`V3.3.2_BOT/README_BOT.md`。

---

## 目前結果（摘要）

純視覺（太極地圖，各 12 場，有戰術提示詞，API）：

| 模型 | 思考 | 勝場 | AI 主營剩餘 | 12 場費用 |
|---|---|---:|---:|---:|
| Gemini 3.6 Flash | 中 | 5 | 514 | 約 US$1.8 |
| Gemini 3.8 Flash | 中 | 6 | 375 | US$1.50 |
| Gemini 4 Hydrogen | 高 | 11 | 1,826 | US$4.74 |
| Gemini 4 Hydrogen | 中 | 11 | 1,619 | US$4.28 |

模式 C（對 PC2，6 場，同種子）：

| 模型 | 平台 | 勝場 | AI 主營 | 對手主營 |
|---|---|---:|---:|---:|
| Gemini 4 Hydrogen | Antigravity | 6 | 1,522 | 20 |
| Gemini 3.8 Flash | Antigravity | 5 | 1,142 | 144 |
| Claude Sonnet 5.5 | Claude 桌面 | 5 | 1,250 | 371 |
| mock（固定戰術基準） | — | 5 | 970 | 480 |

限制：每個模型 6–12 場，樣本小；跨平台只能參考。完整表格與注意事項見 [`docs/RESULTS.md`](docs/RESULTS.md)。

---

## 提交你的結果

歡迎提交任何模型（尤其開源模型）的測試結果：開 Issue 選「提交測試結果」，或發 PR 到 `results/community/<你的名稱>/`。請附上：

| 檔案 | 用途 |
|---|---|
| `series-summary.md` 或 `matrix-summary.md` | 摘要 |
| 每場的 `match.json`、`replay.json` | **任何人都能用引擎重算回放**，確認結果一致 |
| 模型、版本、思考設定、平台 | 寫在 Issue 或 PR 說明 |

詳見 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

---

## 目錄

```
v2/vendor/       3D 工作室使用的 three.js
v3/              遊戲引擎、地圖、PC Bot、評分、V3 前端與 3D 元件
v33/             純視覺伺服器、vision_agent、測試、3D 工作室、回放（v33/replays）
V3.3.2_BOT/      模式 C：文字戰報、同步回合、text_agent、external 參賽者
docs/            結果分析、影片數據圖
results/         各模型的比賽摘要與紀錄
tools/           發布前檢查工具
```

---

## 🎬 自己產生完整回放影片

repo 內附的回放檔（`results/vision/**/replays/*.replay.json` 與 `v33/replays/C-*.replay.json`）都能在 3D 工作室重播。想一次把全部對戰輸出成影片，可以用 `tools/render_all_replays.mjs`。

### 需要

| 項目 | 說明 |
|---|---|
| Node.js 20 以上 | 執行伺服器與腳本 |
| ffmpeg／ffprobe | 放在 PATH 中，用來轉檔 |
| Playwright＋Chromium | `npm i -D playwright` 後執行 `npx playwright install chromium` |
| 有 GPU 的電腦 | 3D 畫面用 WebGL 即時繪製；錄製時瀏覽器視窗不要最小化，也不要讓電腦睡眠 |

### 步驟

```bash
# 1. 在 repo 根目錄啟動伺服器（保持執行）
node v33/server.mjs

# 2. 另開一個終端機，先列出清單與預估時間（不錄）
node tools/render_all_replays.mjs --release . --out ./full_replays --list

# 3. 試錄一場，確認畫面、音效與結算畫面
node tools/render_all_replays.mjs --release . --out ./full_replays --filter 62X3BW

# 4. 全部錄製（已存在的影片會跳過，中斷後重跑同一個指令即可續錄）
node tools/render_all_replays.mjs --release . --out ./full_replays
```

### 常用選項

| 選項 | 作用 | 預設 |
|---|---|---|
| `--filter 關鍵字` | 只錄版本、模型、對手或回放 ID 含關鍵字的場次，例如 `資訊決策版`、`3.8 Flash`、`PC2` | 全部 |
| `--speed 1\|2\|4` | 完整版的播放倍速 | `1` |
| `--style highlight` | 精華版：平時 4 倍快轉，高光時刻 0.5 倍慢動作 | `full` |
| `--view god\|blue\|red` | 上帝視角或單方迷霧視角 | `god` |
| `--cam auto\|tactical\|orbit` | 鏡頭模式 | `auto` |
| `--no-audio` | 不錄遊戲音效 | 錄 |
| `--crf N` | H.264 品質，數字越大檔案越小 | `20` |

### 輸出

- 每場一支 1080p MP4：開頭 3 秒資訊卡（版本、模型、對手、AI 所在方、勝負、終局評分），接著是整場回放。
- 依「看圖決策版／資訊決策版 → 模型設定」分資料夾，檔名例：`PC2_AI紅方_第02場_勝_match-2026-11-30T04-52-31-62X3BW-taiji.mp4`。
- 自動產生 `INDEX.md` 與 `index.csv`（Excel 可直接開）。
- 參考數據：作者電腦上 1x 錄完 85 場約 5.5 小時，總容量約 2.1 GB。

### 選用工具

| 腳本 | 用途 |
|---|---|
| `tools/normalize_audio.mjs` | 把所有影片的遊戲音效調到 −16 LUFS（只重新編碼聲音，畫面不動），適合上傳前使用 |
| `tools/make_upload_list.mjs` | 依 `index.csv` 產生 YouTube 上傳清單（標題、說明、播放清單） |
| `tools/recard_replays.mjs` | 把已錄好影片的開頭資訊卡換成新格式（不用重錄） |

> 疑難排解：若錄到一半逾時，通常是 3D 分頁被瀏覽器當成背景分頁而降頻。請確認視窗沒有被最小化或完全遮住。

---

## 授權

程式碼：MIT（`LICENSE`）。規則書、戰術提示詞、文件與圖表：CC BY 4.0（`LICENSE-docs.md`）。`v2/vendor/three.min.js` 依其原授權（MIT）。

---

### English summary

AI Tactical Arena tests how well AI models command units when they can **only see fog-of-war screenshots** (vision mode, `v33/`) or **only read a fog-filtered text report every 10 seconds** with the game paused (mode C, `V3.3.2_BOT/`). Every match is deterministic and ships a replay that anyone can re-simulate. Supports Gemini, Claude, OpenAI, **Ollama / any OpenAI-compatible local server**, and file-based external agents. Contributions of results for other models — especially open-source ones — are welcome.
