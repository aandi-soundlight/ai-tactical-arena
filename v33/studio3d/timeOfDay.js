// 日夜光影：只改 3D 回放的燈光、天空和霧，不碰引擎、回放資料，也不影響 AI 看到的 2D 截圖。
const NAMES = ['morning', 'day', 'dusk', 'night'];
export const TOD_LABEL = { morning: '清晨', day: '白天', dusk: '傍晚', night: '晚上', studio: '原本攝影棚' };
// sky=[地平線, 天頂]，sun/hemi/rim=[顏色, 強度]，env＝場地反光強度，relay＝中繼點燈光
const PRESET = {
  morning: { sky: ['#ffd9b0', '#8fb9dd'], sun: ['#ffd2a0', 2.1], pos: [-15, 7, 9], hemi: ['#ffe6cc', '#4a4636', 0.62], rim: ['#8ec5ff', 0.4], exposure: 1.05, fog: ['#d9c4b4', 0.012], env: 0.7, relay: 0 },
  day: { sky: ['#cfe9ff', '#5aa4e6'], sun: ['#fff8ea', 2.0], pos: [7, 20, 8], hemi: ['#e4f2ff', '#5a6a45', 0.7], rim: ['#ffffff', 0.2], exposure: 1.0, fog: ['#bfe0f8', 0.01], env: 0.75, relay: 0 },
  dusk: { sky: ['#ff9a5a', '#4a3a78'], sun: ['#ff8a3c', 2.5], pos: [16, 5, -4], hemi: ['#c79ad0', '#3a2c38', 0.5], rim: ['#6a7bff', 0.7], exposure: 1.05, fog: ['#8a5a6e', 0.016], env: 0.45, relay: 3 },
  night: { sky: ['#1b2f55', '#050a1c'], sun: ['#9dbcff', 0.8], pos: [-8, 16, -7], hemi: ['#4a6498', '#0c1220', 0.45], rim: ['#4a7dff', 0.55], exposure: 1.1, fog: ['#0a1430', 0.02], env: 0.2, relay: 5 },
};

/** 同一份回放永遠得到同一個時段；不同場次會不同。 */
export function pickTimeOfDay(replay) {
  const s = [replay.mapId, replay.seed, replay.totalTicks, replay.commands?.length, replay.winReason].join('|');
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return NAMES[(h >>> 0) % NAMES.length];
}

/** 換時段。要在地圖建好之後呼叫（先畫過一格）。name='studio' 會還原成原本的燈光。 */
export function applyTimeOfDay(r, name) {
  const THREE = globalThis.THREE;
  if (!THREE || !r?.scene || !r.webglSupported) return;
  const scene = r.scene;
  const hemi = scene.children.find((o) => o.isHemisphereLight);
  const [sun, rim] = scene.children.filter((o) => o.isDirectionalLight);
  if (!hemi || !sun || !rim) return;
  r._tod ??= {
    background: scene.background, fog: scene.fog, exposure: r.renderer.toneMappingExposure, lamps: [],
    sun: [sun.color.clone(), sun.intensity, sun.position.clone()], rim: [rim.color.clone(), rim.intensity],
    hemi: [hemi.color.clone(), hemi.groundColor.clone(), hemi.intensity],
  };
  const base = r._tod;
  base.lamps.forEach((l) => scene.remove(l));
  base.lamps = [];
  const p = PRESET[name];
  const env = p ? p.env : 1;
  r.mapGroup.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (!('envMapIntensity' in m)) continue;
      m.userData.todEnv ??= m.envMapIntensity;
      m.envMapIntensity = m.userData.todEnv * env;
    }
  });
  if (!p) {
    scene.background = base.background; scene.fog = base.fog; r.renderer.toneMappingExposure = base.exposure;
    sun.color.copy(base.sun[0]); sun.intensity = base.sun[1]; sun.position.copy(base.sun[2]);
    rim.color.copy(base.rim[0]); rim.intensity = base.rim[1];
    hemi.color.copy(base.hemi[0]); hemi.groundColor.copy(base.hemi[1]); hemi.intensity = base.hemi[2];
    return;
  }
  const c = document.createElement('canvas');
  c.width = 16; c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 512, 0, 0);
  grad.addColorStop(0, p.sky[0]); grad.addColorStop(1, p.sky[1]);
  g.fillStyle = grad; g.fillRect(0, 0, 16, 512);
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  scene.background = tex;
  scene.fog = new THREE.FogExp2(p.fog[0], p.fog[1]);
  r.renderer.toneMappingExposure = p.exposure;
  sun.color.set(p.sun[0]); sun.intensity = p.sun[1]; sun.position.set(...p.pos);
  rim.color.set(p.rim[0]); rim.intensity = p.rim[1];
  hemi.color.set(p.hemi[0]); hemi.groundColor.set(p.hemi[1]); hemi.intensity = p.hemi[2];
  if (p.relay) {
    for (const { group } of r.relayGroups.values()) {
      const lamp = new THREE.PointLight('#ffd08a', p.relay, 5, 1.8);
      group.getWorldPosition(lamp.position); lamp.position.y += 1.5;
      scene.add(lamp); base.lamps.push(lamp);
    }
  }
}
