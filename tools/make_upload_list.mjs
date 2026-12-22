/**
 * 依 full_replays/index.csv 產生 YouTube 上傳清單（85 支完整回放）
 *
 * 用法：
 *   node make_upload_list.mjs [--dir F:\ai-tactical-arena-video\full_replays] [--main-url https://youtu.be/xxxx]
 * 輸出（寫在 --dir 裡）：
 *   上傳清單.csv   每支影片一列：播放清單／檔案／標題／說明／標籤／公開設定／類別／語言
 *   播放清單.md    9 個播放清單的名稱、說明與影片順序
 */
import fs from 'node:fs';
import path from 'node:path';
import { matchTitle, sides } from './replay_card.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const DIR = path.resolve(opt('dir', 'F:\\ai-tactical-arena-video\\full_replays'));
const MAIN_URL = opt('main-url', '（主影片網址：上架後填入）');
const REPO = 'https://github.com/aandi-soundlight/ai-tactical-arena';

// ---------- 讀 CSV（含 BOM、雙引號欄位） ----------
function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [h, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
}
const csvCell = (s) => `"${String(s).replace(/"/g, '""')}"`;

// ---------- 名稱與說明 ----------
const MODEL = {
  '3.6 Flash・首戰・要塞': { name: 'Gemini 3.6 Flash 首戰（要塞）', think: '中', note: '本場紀錄檔標示為 3.5 Flash，實際呼叫的是 3.6 Flash；當時尚未加入戰術提示詞。', order: 0 },
  '3.6 Flash・中・有提示詞': { name: 'Gemini 3.6 Flash 思考中（有提示詞）', think: '中', note: '本組在系統提示中加入依遊戲原始碼整理的戰術提示詞（搶中繼點優先）。', order: 1 },
  '3.6 Flash・中・無提示詞': { name: 'Gemini 3.6 Flash 思考中（無提示詞）', think: '中', note: '本組沒有戰術提示詞，作為 A/B 測試的對照組。', order: 2 },
  '3.8 Flash・中': { name: 'Gemini 3.8 Flash 思考中', think: '中', note: '', order: 3 },
  '4 Hydrogen・中': { name: 'Gemini 4 Hydrogen 思考中', think: '中', note: '', order: 4 },
  '4 Hydrogen・高': { name: 'Gemini 4 Hydrogen 思考高', think: '高', note: 'Hydrogen 預設思考強度為「高」；與「中」的 12 場勝場相同。', order: 5 },
  '3.8 Flash・中・Antigravity': { name: 'Gemini 3.8 Flash 思考中（Antigravity）', think: '中', note: '由 Antigravity 中的 Gemini 3.8 Flash 讀戰報、寫指令檔。', order: 6 },
  '4 Hydrogen・中・Antigravity': { name: 'Gemini 4 Hydrogen 思考中（Antigravity）', think: '中', note: '由 Antigravity 中的 Gemini 4 Hydrogen 讀戰報、寫指令檔。', order: 7 },
  'Sonnet 5.5・Claude 桌面版': { name: 'Claude Sonnet 5.5（Claude 桌面版）', think: '—', note: '在 Claude 桌面版執行，與 Gemini 組平台不同，跨平台比較僅供參考。', order: 8 },
};
const VERSION = {
  看圖決策版: { tag: '看圖決策', desc: '看圖決策版：AI 只能看伺服器畫好的 816×480 迷霧截圖下令，拿不到任何座標或血量數據；交戰中每次下令鎖 10 秒。' },
  資訊決策版: { tag: '資訊決策', desc: '資訊決策版（模式 C）：遊戲每 10 秒暫停一次，AI 讀一份只含迷霧內資訊的文字戰報再下令，排除看圖與反應速度的差異，只比戰術。' },
};
const PC_DESC = { PC1: 'PC1（內建電腦 Bot，第 1 級）', PC2: 'PC2（內建電腦 Bot，第 2 級）' };
const MAP_OF = (file) => (file.includes('fortress') ? '要塞破襲' : '太極雙環');

// ---------- 產生 ----------
const rows = parseCsv(fs.readFileSync(path.join(DIR, 'index.csv'), 'utf8'));
const groups = {};
for (const r of rows) (groups[`${r['版本']}|${r['模型設定']}`] ||= []).push(r);

const playlists = [];
for (const [key, list] of Object.entries(groups)) {
  const [ver, short] = key.split('|');
  const m = MODEL[short] || { name: short, think: '', note: '', order: 99 };
  const wins = list.filter((r) => r['結果'] === '勝').length;
  list.sort((a, b) => (a['對手'] + a['AI邊'] + a['場次'].padStart(2, '0')).localeCompare(b['對手'] + b['AI邊'] + b['場次'].padStart(2, '0')));
  playlists.push({
    ver, short, m, wins, list,
    title: `AI 戰術沙盤｜${ver}｜${m.name}（${wins} 勝／${list.length} 場）`,
    desc: `${VERSION[ver]?.desc || ver}\n${m.name} 對內建電腦 Bot 的全部 ${list.length} 場完整回放，AI ${wins} 勝。${m.note ? '\n' + m.note : ''}\n主影片：${MAIN_URL}\n原始碼與回放檔：${REPO}`,
  });
}
playlists.sort((a, b) => a.m.order - b.m.order);

const out = [['播放清單', '清單內順序', '檔案', '標題', '說明', '標籤', '公開設定', '類別', '語言']];
for (const p of playlists) {
  p.list.forEach((r, i) => {
    const file = r['影片'].replace(/\\/g, '/');
    const id = path.basename(file).replace(/\.mp4$/, '').split('_').slice(4).join('_');
    const side = r['AI邊'] === 'AI藍方' ? '藍方' : '紅方';
    const row = { version: p.ver, short: p.short, pc: r['對手'], side: r['AI邊'], idx: r['場次'], result: r['結果'] };
    const title = matchTitle(row);
    const sd = sides(row);
    const desc = [
      `AI 視覺戰術沙盤競技場｜完整回放（${p.ver}）`,
      '',
      VERSION[p.ver]?.desc || '',
      '',
      `模型：${p.m.name}${p.m.think && p.m.think !== '—' ? `（思考強度：${p.m.think}）` : ''}`,
      `藍方：${sd.aiBlue ? sd.blue : PC_DESC[r['對手']] || r['對手']}`,
      `紅方：${sd.aiBlue ? PC_DESC[r['對手']] || r['對手'] : sd.red}`,
      `AI 為${side}｜第 ${r['場次']} 場｜地圖：${MAP_OF(file)}`,
      `結果：AI ${r['結果']}${r['結束原因'] ? `（${r['結束原因']}）` : ''}`,
      r['終局評分'] ? `終局評分：${r['終局評分']}` : '',
      `回放 ID：${id}（可在 repo 的 3D 工作室重播並重算驗證）`,
      p.m.note ? `\n備註：${p.m.note}` : '',
      '',
      `本組成績：AI ${p.wins} 勝／${p.list.length} 場`,
      `主影片：${MAIN_URL}`,
      `原始碼、規則書與全部回放：${REPO}`,
      '',
      '畫面為 3D 復盤工作室依回放檔重算的實際對戰；片頭 3 秒為本場資訊卡，之後為整場 1x 播放。',
      '',
      '#AI #Gemini #Claude #AIBenchmark #遊戲開發',
    ].filter((l, k, a) => !(l === '' && a[k - 1] === '')).join('\n');
    const tags = ['AI 視覺戰術沙盤競技場', 'AI benchmark', p.ver, p.m.name, r['對手'], 'Gemini', 'Claude', '回放'].join(',');
    out.push([p.title, i + 1, file, title, desc, tags, '公開', '科學與科技', '中文（台灣）']);
  });
}
fs.writeFileSync(path.join(DIR, '上傳清單.csv'), '\uFEFF' + out.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n', 'utf8');

const md = ['# YouTube 播放清單（9 個）', '', `主影片：${MAIN_URL}`, ''];
playlists.forEach((p, k) => {
  md.push(`## ${k + 1}. ${p.title}`, '', '**清單說明**', '', '```', p.desc, '```', '', '| 順序 | 標題 | 檔案 |', '|---:|---|---|');
  p.list.forEach((r, i) => md.push(`| ${i + 1} | ${out.find((o) => o[2] === r['影片'].replace(/\\/g, '/'))[3]} | ${r['影片']} |`));
  md.push('');
});
fs.writeFileSync(path.join(DIR, '播放清單.md'), md.join('\n'), 'utf8');

const longest = Math.max(...out.slice(1).map((o) => [...o[3]].length));
console.log(`✅ ${out.length - 1} 支影片、${playlists.length} 個播放清單｜最長標題 ${longest} 字`);
for (const p of playlists) console.log(`  ${p.title}`);
