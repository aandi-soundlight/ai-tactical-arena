import { TICK_RATE } from '/v3/src/constants.js';
import { GameEngineV31 as GameEngine } from '/v33/engineV31.js';
import { decidePcCommand, getDefaultPreMatch } from '/v3/src/pcCommander.js';
import { StudioAudio3D, computeBgmTier, countAliveMobileUnits } from '/v3/studio3d/audio3d.js';
import { encodeGif } from '/v3/studio/gifEncoder.js';
import { analyzeReplay } from '/v33/studio/highlightAnalyzerV31.js';
import { StudioRenderer3D } from '/v3/studio3d/renderer3d.js';
import { TOD_LABEL, applyTimeOfDay, pickTimeOfDay } from './timeOfDay.js';

const canvas = document.getElementById('studioCanvas');
const renderer = new StudioRenderer3D(canvas);
const audio = new StudioAudio3D();

const serverReplaySelect = document.getElementById('serverReplaySelect');
const btnRefreshReplays = document.getElementById('btnRefreshReplays');
const inputReplayFile = document.getElementById('inputReplayFile');
const demoMapSelect = document.getElementById('demoMapSelect');
const btnGenDemo = document.getElementById('btnGenDemo');
const studioStatus = document.getElementById('studioStatus');
const dropZone = document.getElementById('dropZone');

const highlightTrack = document.getElementById('highlightTrack');
const timelineSlider = document.getElementById('timelineSlider');
const btnPlayPause = document.getElementById('btnPlayPause');
const timeLabel = document.getElementById('timeLabel');
const chkAutoHighlight = document.getElementById('chkAutoHighlight');
const chkHighlightSlowZoom = document.getElementById('chkHighlightSlowZoom');
const camModeSelect = document.getElementById('camModeSelect');
const btnResetCam = document.getElementById('btnResetCam');
const speedSelect = document.getElementById('speedSelect');
const viewSelect = document.getElementById('viewSelect');
const todSelect = document.getElementById('todSelect');
const todParam = new URLSearchParams(window.location.search).get('tod');
if (todParam && [...todSelect.options].some((o) => o.value === todParam)) todSelect.value = todParam;

function syncTimeOfDay() {
  if (!replayData) return;
  const name = todSelect.value === 'auto' ? pickTimeOfDay(replayData) : todSelect.value;
  applyTimeOfDay(renderer, name);
  todSelect.options[0].textContent = `時段：依場次（${TOD_LABEL[pickTimeOfDay(replayData)]}）`;
  renderCurrentFrame('1x');
}
todSelect.addEventListener('change', syncTimeOfDay);
const chkAudio = document.getElementById('chkAudio');
const bgmStyleSelect = document.getElementById('bgmStyleSelect');
const volumeSlider = document.getElementById('volumeSlider');
const inputCustomBgm = document.getElementById('inputCustomBgm');

const btnPngStill = document.getElementById('btnPngStill');
const btnPngPoster = document.getElementById('btnPngPoster');
const btnExportGif = document.getElementById('btnExportGif');
const btnRecHighlight = document.getElementById('btnRecHighlight');
const btnRecNormal = document.getElementById('btnRecNormal');
const exportStatus = document.getElementById('exportStatus');

let replayData = null;
let analysis = null;
let engine = new GameEngine({ mapId: 'fortress', seed: 20261125 });
let playing = false;
let rafId = null;
let lastFrameTime = 0;
let simAcc = 0;
let cmdIndex = 0;
let activeThoughts = { blue: '', red: '' };
let seenWeatherIds = new Set();
let prevBrokenBridges = new Set();
let mediaRecorder = null;
let recordedChunks = [];
let recordingMode = null;

function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function updateTimeLabel() {
  const cur = Math.floor(engine.tick / TICK_RATE);
  const total = Math.floor((replayData?.totalTicks || 0) / TICK_RATE);
  timeLabel.textContent = `${formatSec(cur)} / ${formatSec(total)}`;
}

function syncTrackedEventsFromEngine() {
  seenWeatherIds = new Set((engine.activeWeather || []).map((w) => w.id));
  prevBrokenBridges = new Set((engine.map?.bridges || []).filter((b) => b.broken).map((b) => b.id));
}

function renderHighlightTrack() {
  highlightTrack.innerHTML = '';
  if (!analysis || analysis.totalTicks <= 0) return;
  for (const h of analysis.highlights) {
    const el = document.createElement('div');
    el.className = `hl-mark ${h.priority >= 3 ? 'p3' : ''}`;
    el.style.left = `${(h.startTick / analysis.totalTicks) * 100}%`;
    el.style.width = `${Math.max(0.8, ((h.endTick - h.startTick) / analysis.totalTicks) * 100)}%`;
    el.title = h.reason;
    highlightTrack.appendChild(el);
  }
}

function syncThoughtsUpTo(tick) {
  activeThoughts = { blue: '', red: '' };
  cmdIndex = 0;
  const cmds = replayData?.commands || [];
  while (cmdIndex < cmds.length && cmds[cmdIndex].tick <= tick) {
    const c = cmds[cmdIndex];
    if (c.payload?.thought) activeThoughts[c.team] = c.payload.thought;
    cmdIndex++;
  }
}

function currentSpeedInfo() {
  if (!analysis) {
    return { mult: 1, label: '1x', hl: { active: false, reason: '', focusX: 8, focusY: 5 }, slowMo: false };
  }
  const hl = analysis.getHighlightAt(engine.tick);
  if (chkAutoHighlight.checked) {
    if (hl.active) {
      if (chkHighlightSlowZoom.checked) {
        return { mult: 0.5, label: '0.5x 慢動作', hl, slowMo: true };
      }
      return { mult: 1, label: '1x 高光', hl, slowMo: false };
    }
    return { mult: 4, label: '4x 快轉', hl, slowMo: false };
  }
  const m = Number(speedSelect.value) || 1;
  return { mult: m, label: `${m}x`, hl, slowMo: false };
}

function renderCurrentFrame(speedLabel = '1x', hlOverride = null, slowMoOverride = null) {
  const sp = currentSpeedInfo();
  const hl = hlOverride || sp.hl;
  const slowMo = slowMoOverride === null ? sp.slowMo : slowMoOverride;
  const bgmTier = computeBgmTier(engine, hl);
  const mobileCounts = countAliveMobileUnits(engine);
  const scores = analysis?.getScoreAt ? analysis.getScoreAt(engine.tick) : null;

  renderer.render(engine, {
    viewMode: viewSelect.value,
    highlight: hl,
    speedLabel,
    analysis,
    activeThoughts,
    highlightZoomPip: chkHighlightSlowZoom.checked,
    slowMo,
    bgmTier,
    mobileCounts,
    scores,
  });
}

function loadReplay(replay, sourceTag = '') {
  replayData = replay;
  playing = false;
  btnPlayPause.textContent = '▶ 播放';
  audio.stopBgm();
  analysis = analyzeReplay(replay);
  engine = GameEngine.fromReplay(replay);
  renderer.resetCamera();
  syncThoughtsUpTo(0);
  syncTrackedEventsFromEngine();

  timelineSlider.max = String(Math.max(1, analysis.totalTicks));
  timelineSlider.value = '0';
  timelineSlider.disabled = false;
  btnPlayPause.disabled = false;
  btnPngStill.disabled = false;
  btnPngPoster.disabled = false;
  btnExportGif.disabled = false;
  btnRecHighlight.disabled = false;
  btnRecNormal.disabled = false;

  renderHighlightTrack();
  updateTimeLabel();
  const fs = analysis.finalScores;
  const scoreSummary = fs ? `｜終局評分 藍 ${fs.blue.total}(${fs.blue.grade}) vs 紅 ${fs.red.total}(${fs.red.grade})` : '';
  const tagTxt = sourceTag ? `${sourceTag}｜` : '';
  studioStatus.textContent = `${tagTxt}已載入：${engine.map.nameZh}｜${analysis.highlights.length} 段高光${scoreSummary}`;
  exportStatus.textContent = `3D 就緒（偵測到 ${analysis.highlights.length} 個高光區間）`;
  renderCurrentFrame('1x');
  syncTimeOfDay();
  startLoop();
}

async function refreshServerReplays(selectedId = '') {
  try {
    const res = await fetch('/api/replays');
    const data = await res.json();
    const list = data.replays || [];
    serverReplaySelect.innerHTML = '';
    if (list.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '伺服器尚無完賽戰報';
      serverReplaySelect.appendChild(opt);
      return;
    }
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = `選擇伺服器戰報 (${list.length}筆)...`;
    serverReplaySelect.appendChild(placeholder);

    for (const r of list) {
      const opt = document.createElement('option');
      opt.value = r.id;
      const winTxt = r.winner === 'blue' ? '藍勝' : r.winner === 'red' ? '紅勝' : '平手';
      const scTxt = r.scores ? ` [${r.scores.blue.total}:${r.scores.red.total}]` : '';
      opt.textContent = `${r.mapNameZh} | ${r.bluePlayer} vs ${r.redPlayer} (${winTxt}${scTxt})`;
      if (selectedId && r.id === selectedId) opt.selected = true;
      serverReplaySelect.appendChild(opt);
    }
  } catch {
    serverReplaySelect.innerHTML = '<option value="">無法取得伺服器戰報</option>';
  }
}

async function loadServerReplayById(id) {
  if (!id) return false;
  try {
    studioStatus.textContent = `正在從伺服器下載戰報 ${id}...`;
    const res = await fetch(`/api/replays/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const vsTxt = data.players ? `${data.players.blue} vs ${data.players.red}` : '連線對戰';
    loadReplay(data, vsTxt);
    return true;
  } catch (err) {
    studioStatus.textContent = `載入戰報失敗: ${err.message}`;
    return false;
  }
}

function generateDemoReplay() {
  const mapId = demoMapSelect.value;
  const budgets = mapId === 'fortress' ? { blue: 100, red: 120 } : { blue: 100, red: 100 };
  const seed = Math.floor(Math.random() * 900000) + 100000;
  const eng = new GameEngine({
    mapId,
    seed,
    budgets,
    preMatch: {
      blue: getDefaultPreMatch(mapId, 'blue', budgets.blue, 3),
      red: getDefaultPreMatch(mapId, 'red', budgets.red, 2),
    },
  });
  while (!eng.finished) {
    eng.step();
    if (eng.lockRemaining.blue <= 0 && eng.tick % 10 === 1) {
      const c = decidePcCommand(eng, 'blue', 3);
      if (c) eng.submitCommand('blue', c);
    }
    if (eng.lockRemaining.red <= 0 && eng.tick % 10 === 1) {
      const c = decidePcCommand(eng, 'red', 2);
      if (c) eng.submitCommand('red', c);
    }
  }
  const rep = eng.exportReplay();
  rep.players = { blue: 'PC Lv.3 (示範)', red: 'PC Lv.2 (示範)' };
  loadReplay(rep, '示範對戰');
}

function stepReplayOneTick() {
  const cmds = replayData.commands || [];
  while (cmdIndex < cmds.length && cmds[cmdIndex].tick === engine.tick) {
    const c = cmds[cmdIndex];
    engine.submitCommand(c.team, c.payload, false);
    if (c.payload?.thought) activeThoughts[c.team] = c.payload.thought;
    cmdIndex++;
  }
  const prevFxCount = engine.fx.length;
  engine.step();

  for (const w of engine.activeWeather) {
    if (!seenWeatherIds.has(w.id)) {
      seenWeatherIds.add(w.id);
      if (playing && chkAudio.checked) audio.playWeatherEvent(w.type);
    }
  }
  for (const b of engine.map.bridges) {
    if (b.broken && !prevBrokenBridges.has(b.id)) {
      prevBrokenBridges.add(b.id);
      if (playing && chkAudio.checked) audio.playBridgeBroken();
    } else if (!b.broken && prevBrokenBridges.has(b.id)) {
      prevBrokenBridges.delete(b.id);
    }
  }

  if (playing && chkAudio.checked) {
    for (let i = prevFxCount; i < engine.fx.length; i++) {
      const fx = engine.fx[i];
      if (fx.type === 'muzzle') audio.playShot();
      else if (fx.type === 'explosion') audio.playExplosion();
      else if (fx.type === 'orbital') audio.playOrbital();
    }
  }
}

function startLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  lastFrameTime = performance.now();
  simAcc = 0;

  const frame = (now) => {
    const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    const sp = currentSpeedInfo();

    if (playing && replayData) {
      simAcc += dt * sp.mult;
      while (simAcc >= 0.05 && engine.tick < replayData.totalTicks && !engine.finished) {
        stepReplayOneTick();
        simAcc -= 0.05;
      }

      const nextSp = currentSpeedInfo();
      audio.setTier(computeBgmTier(engine, nextSp.hl));
      audio.updateActiveWeather(engine.activeWeather);

      timelineSlider.value = String(engine.tick);
      updateTimeLabel();

      if (engine.tick >= replayData.totalTicks || engine.finished) {
        playing = false;
        btnPlayPause.textContent = '▶ 播放';
        audio.stopBgm();
        if (mediaRecorder && mediaRecorder.state === 'recording') {
          setTimeout(() => stopRecording(), 700);
        }
      }
    }

    const drawSp = currentSpeedInfo();
    renderCurrentFrame(drawSp.label, drawSp.hl, drawSp.slowMo);
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

function startVideoRecording(mode) {
  if (!replayData) return;
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    stopRecording();
    return;
  }

  recordingMode = mode;
  chkAutoHighlight.checked = mode === 'highlight';
  engine = GameEngine.fromReplay(replayData);
  renderer.resetCamera();
  syncThoughtsUpTo(0);
  syncTrackedEventsFromEngine();

  const vStream = canvas.captureStream(30);
  const aStream = chkAudio.checked ? audio.getAudioStream() : null;
  const tracks = [...vStream.getVideoTracks()];
  if (aStream) tracks.push(...aStream.getAudioTracks());
  const combined = new MediaStream(tracks);

  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : 'video/webm';

  recordedChunks = [];
  mediaRecorder = new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: 6000000 });
  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) recordedChunks.push(e.data);
  };
  mediaRecorder.onstop = () => {
    const blob = new Blob(recordedChunks, { type: 'video/webm' });
    const suffix = recordingMode === 'highlight' ? 'highlights' : `speed-${speedSelect.value}x`;
    downloadBlob(blob, `arena-3d-1080p-${replayData.mapId}-${suffix}.webm`);
    exportStatus.textContent = `3D 影片錄製完成 (${(blob.size / (1024 * 1024)).toFixed(2)} MB)`;
    btnRecHighlight.textContent = '🎬 錄製 1080P 自動高光影片';
    btnRecNormal.textContent = '🎬 錄製 1080P 目前倍速影片';
    recordingMode = null;
  };

  mediaRecorder.start(250);
  playing = true;
  btnPlayPause.textContent = '⏸ 暫停';
  if (chkAudio.checked) audio.startBgm();
  if (mode === 'highlight') btnRecHighlight.textContent = '⏹ 停止並儲存影片';
  else btnRecNormal.textContent = '⏹ 停止並儲存影片';
  exportStatus.textContent = `正在錄製 3D 1080P ${mode === 'highlight' ? '自動高光' : '定速'}影片...`;
  startLoop();
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
  }
}

async function exportHighlightGif() {
  if (!replayData || !analysis) return;
  playing = false;
  btnPlayPause.textContent = '▶ 播放';
  audio.stopBgm();
  btnExportGif.disabled = true;

  const savedTick = engine.tick;
  const startTick = savedTick === 0 ? analysis.getBestHighlightTick() : Math.max(0, savedTick - 20);
  exportStatus.textContent = '正在渲染 3D 高光 GIF 影格...';

  const gifW = 640;
  const gifH = 360;
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = gifW;
  tmpCanvas.height = gifH;
  const tmpCtx = tmpCanvas.getContext('2d');

  engine.seekToTick(startTick, replayData.commands);
  syncThoughtsUpTo(startTick);
  syncTrackedEventsFromEngine();

  const frames = [];
  const totalGifFrames = 54;
  for (let f = 0; f < totalGifFrames && engine.tick < replayData.totalTicks; f++) {
    for (let s = 0; s < 2 && engine.tick < replayData.totalTicks; s++) {
      stepReplayOneTick();
    }
    const hl = analysis.getHighlightAt(engine.tick);
    renderCurrentFrame(hl.active && chkHighlightSlowZoom.checked ? '0.5x GIF' : '1x GIF', hl, hl.active && chkHighlightSlowZoom.checked);
    tmpCtx.drawImage(canvas, 0, 0, gifW, gifH);
    frames.push(tmpCtx.getImageData(0, 0, gifW, gifH).data);
    if (f % 10 === 0) {
      exportStatus.textContent = `3D GIF 擷取中 ${Math.round((f / totalGifFrames) * 100)}%`;
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  exportStatus.textContent = '正在進行 GIF LZW 編碼...';
  await new Promise((r) => setTimeout(r, 10));
  const gifBytes = encodeGif(frames, gifW, gifH, 9);
  const blob = new Blob([gifBytes], { type: 'image/gif' });
  downloadBlob(blob, `arena-3d-highlight-${replayData.mapId}-${startTick}.gif`);
  exportStatus.textContent = `3D GIF 匯出完成 (${(blob.size / (1024 * 1024)).toFixed(2)} MB)`;

  engine.seekToTick(savedTick, replayData.commands);
  syncThoughtsUpTo(savedTick);
  syncTrackedEventsFromEngine();
  renderCurrentFrame('1x');
  btnExportGif.disabled = false;
}

// Mouse controls
let dragMode = null;
let lastMouse = { x: 0, y: 0 };

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  dragMode = e.button === 2 ? 'pan' : 'orbit';
  lastMouse = { x: e.clientX, y: e.clientY };
  if (camModeSelect.value === 'auto' || camModeSelect.value === 'orbit') {
    camModeSelect.value = 'free';
    renderer.setCameraMode('free');
  }
});
window.addEventListener('mousemove', (e) => {
  if (!dragMode) return;
  const dx = e.clientX - lastMouse.x;
  const dy = e.clientY - lastMouse.y;
  lastMouse = { x: e.clientX, y: e.clientY };
  if (dragMode === 'orbit') renderer.orbitBy(dx, dy);
  else renderer.panBy(dx, dy);
});
window.addEventListener('mouseup', () => {
  dragMode = null;
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (camModeSelect.value === 'auto' || camModeSelect.value === 'orbit') {
      camModeSelect.value = 'free';
      renderer.setCameraMode('free');
    }
    renderer.zoomBy(e.deltaY);
  },
  { passive: false }
);

camModeSelect.addEventListener('change', () => renderer.setCameraMode(camModeSelect.value));
btnResetCam.addEventListener('click', () => {
  renderer.resetCamera();
  camModeSelect.value = 'auto';
  renderer.setCameraMode('auto');
});

btnRefreshReplays.addEventListener('click', () => refreshServerReplays(serverReplaySelect.value));
serverReplaySelect.addEventListener('change', () => {
  if (serverReplaySelect.value) loadServerReplayById(serverReplaySelect.value);
});
btnGenDemo.addEventListener('click', generateDemoReplay);

inputReplayFile.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    loadReplay(JSON.parse(await file.text()), '本機匯入');
  } catch (err) {
    exportStatus.textContent = `匯入失敗: ${err.message}`;
  }
});

dropZone.addEventListener('dragover', (e) => e.preventDefault());
dropZone.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  try {
    loadReplay(JSON.parse(await file.text()), '拖放匯入');
  } catch (err) {
    exportStatus.textContent = `匯入失敗: ${err.message}`;
  }
});

btnPlayPause.addEventListener('click', () => {
  if (!replayData) return;
  if (engine.tick >= replayData.totalTicks || engine.finished) {
    engine.seekToTick(0, replayData.commands);
    syncThoughtsUpTo(0);
    syncTrackedEventsFromEngine();
  }
  playing = !playing;
  btnPlayPause.textContent = playing ? '⏸ 暫停' : '▶ 播放';
  if (playing && chkAudio.checked) {
    audio.setTier(computeBgmTier(engine, currentSpeedInfo().hl));
    audio.startBgm();
  } else {
    audio.stopBgm();
  }
  startLoop();
});

timelineSlider.addEventListener('input', () => {
  if (!replayData) return;
  playing = false;
  btnPlayPause.textContent = '▶ 播放';
  audio.stopBgm();
  const t = Number(timelineSlider.value);
  engine.seekToTick(t, replayData.commands);
  syncThoughtsUpTo(t);
  syncTrackedEventsFromEngine();
  updateTimeLabel();
  renderCurrentFrame(currentSpeedInfo().label);
});

chkAudio.addEventListener('change', () => {
  audio.setEnabled(chkAudio.checked);
  if (chkAudio.checked && playing) audio.startBgm();
});

bgmStyleSelect.addEventListener('change', () => audio.setMusicStyle(bgmStyleSelect.value));
volumeSlider.addEventListener('input', () => audio.setVolume(Number(volumeSlider.value)));
inputCustomBgm.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) {
    audio.loadCustomAudioFile(file);
    exportStatus.textContent = `已載入自訂配樂：${file.name}`;
  }
});

btnPngStill.addEventListener('click', () => {
  renderCurrentFrame(currentSpeedInfo().label);
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, `arena-3d-1080p-${engine.mapId}-t${engine.tick}.png`);
  }, 'image/png');
  exportStatus.textContent = '已下載 3D 1080P 劇照 PNG';
});

btnPngPoster.addEventListener('click', () => {
  if (!replayData || !analysis) return;
  const posterCanvas = document.createElement('canvas');
  const endEng = GameEngine.fromReplay(replayData);
  endEng.seekToTick(replayData.totalTicks, replayData.commands);
  renderer.renderPosterToCanvas(posterCanvas, endEng, analysis, replayData);
  posterCanvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, `arena-3d-poster-${replayData.mapId}-${replayData.seed}.png`);
  }, 'image/png');
  exportStatus.textContent = '已下載 3D 1080P 戰報海報 PNG';
});

btnExportGif.addEventListener('click', exportHighlightGif);
btnRecHighlight.addEventListener('click', () => startVideoRecording('highlight'));
btnRecNormal.addEventListener('click', () => startVideoRecording('normal'));

// Startup: auto-load ?replay=ID if supplied
(async () => {
  const params = new URLSearchParams(window.location.search);
  const replayId = params.get('replay');
  await refreshServerReplays(replayId || '');
  if (replayId) {
    const ok = await loadServerReplayById(replayId);
    if (ok) return;
  }
  generateDemoReplay();
})();
