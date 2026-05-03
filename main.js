const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d", { alpha: true });

const state = {
  dpr: 1,
  w: 0,
  h: 0,
  cx: 0,
  cy: 0,
  t0: performance.now(),
  // Animation timing (seconds)
  period: 5.2, // full loop (cloud -> text -> cloud)
  hold: 0.55, // brief "settle" near text
  // Particles
  particles: [],
  // Text sampling
  text: "MWS AI",
  fontFamily: "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial",
  letterSpacingPx: 18,
  sampleStep: 4, // smaller = denser
  // Visuals
  cloudRadius: 0.46, // relative to min(w,h)
  jitter: 2.2, // target jitter
  glow: 0.85,
  colorA: { r: 168, g: 85, b: 247 }, // violet
  colorB: { r: 56, g: 189, b: 248 }, // cyan
  bgFade: 0.13,
};

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(c1, c2, t) {
  return {
    r: Math.round(lerp(c1.r, c2.r, t)),
    g: Math.round(lerp(c1.g, c2.g, t)),
    b: Math.round(lerp(c1.b, c2.b, t)),
  };
}

function rgba({ r, g, b }, a) {
  return `rgba(${r},${g},${b},${a})`;
}

function resize() {
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  state.dpr = dpr;

  const w = Math.floor(window.innerWidth);
  const h = Math.floor(window.innerHeight);

  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;

  state.w = w * dpr;
  state.h = h * dpr;
  state.cx = state.w * 0.5;
  state.cy = state.h * 0.5;

  buildTextTargets();
}

function buildTextTargets() {
  const off = document.createElement("canvas");
  const octx = off.getContext("2d", { willReadFrequently: true });

  off.width = state.w;
  off.height = state.h;

  const minDim = Math.min(state.w, state.h);
  const fontSize = Math.floor(minDim * 0.19);
  const y = Math.floor(state.cy + fontSize * 0.28);

  octx.clearRect(0, 0, off.width, off.height);
  octx.fillStyle = "white";
  octx.textBaseline = "alphabetic";
  octx.textAlign = "center";
  octx.font = `800 ${fontSize}px ${state.fontFamily}`;

  // Manual letter spacing by drawing characters with offsets
  const chars = [...state.text];
  const measures = chars.map((ch) => octx.measureText(ch).width);
  const totalWidth =
    measures.reduce((s, w) => s + w, 0) + state.letterSpacingPx * state.dpr * (chars.length - 1);
  let x = state.cx - totalWidth / 2;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const w = measures[i];
    octx.fillText(ch, x + w / 2, y);
    x += w + state.letterSpacingPx * state.dpr;
  }

  const img = octx.getImageData(0, 0, off.width, off.height);
  const data = img.data;

  const targets = [];
  const step = Math.max(2, Math.floor(state.sampleStep * state.dpr));
  for (let yy = 0; yy < off.height; yy += step) {
    for (let xx = 0; xx < off.width; xx += step) {
      const idx = (yy * off.width + xx) * 4;
      const a = data[idx + 3];
      if (a > 20) targets.push({ x: xx, y: yy });
    }
  }

  // Create/reseed particles to match targets count
  const need = targets.length;
  const have = state.particles.length;
  if (have < need) {
    for (let i = have; i < need; i++) state.particles.push(makeParticle());
  } else if (have > need) {
    state.particles.length = need;
  }

  // Shuffle targets so it feels organic
  for (let i = targets.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const tmp = targets[i];
    targets[i] = targets[j];
    targets[j] = tmp;
  }

  const minR = Math.min(state.w, state.h) * state.cloudRadius;
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    const t = targets[i];
    p.tx = t.x;
    p.ty = t.y;

    // (Re)seed cloud start around center
    const ang = Math.random() * Math.PI * 2;
    const rad = minR * Math.sqrt(Math.random());
    p.sx = state.cx + Math.cos(ang) * rad;
    p.sy = state.cy + Math.sin(ang) * rad;

    // Add individual phase offsets and drift params
    p.ph = Math.random() * Math.PI * 2;
    p.dr = lerp(0.6, 1.4, Math.random());
    p.sz = lerp(0.8, 1.35, Math.random()) * state.dpr;
    p.halo = lerp(0.25, 0.9, Math.random());
    p.cm = Math.random(); // color mix
  }
}

function makeParticle() {
  return {
    sx: 0,
    sy: 0,
    tx: 0,
    ty: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    sz: 1,
    ph: 0,
    dr: 1,
    halo: 0.6,
    cm: 0,
  };
}

function getLoopProgress(now) {
  const t = (now - state.t0) / 1000;
  const p = (t % state.period) / state.period; // 0..1

  // shape: 0..1..0 with a subtle hold near 1
  // We'll split into three regions: up, hold, down
  const holdFrac = state.hold / state.period;
  const up = 0.5 - holdFrac * 0.5;
  const downStart = 0.5 + holdFrac * 0.5;

  if (p < up) {
    const u = p / up;
    return easeInOutCubic(u);
  }
  if (p < downStart) return 1;
  const d = (p - downStart) / (1 - downStart);
  return 1 - easeInOutCubic(d);
}

function draw(now) {
  const prog = getLoopProgress(now); // 0..1..0
  const assemble = prog;

  // Motion blur-ish background fade
  ctx.save();
  ctx.scale(1, 1);
  ctx.fillStyle = `rgba(0,0,0,${state.bgFade})`;
  ctx.fillRect(0, 0, state.w, state.h);
  ctx.restore();

  // Subtle bloom layer using additive blending
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  const baseColor = mixColor(state.colorA, state.colorB, 0.5 + 0.5 * Math.sin(now / 1200));
  const minDim = Math.min(state.w, state.h);
  const cloudR = minDim * state.cloudRadius;

  // A bit more cohesion near assembled state
  const tight = smoothstep(0.55, 1.0, assemble);
  const jitter = state.jitter * state.dpr * (1 - tight * 0.85);
  const driftAmp = lerp(0.55, 0.12, tight) * state.dpr;

  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    const n = now / 1000;

    // Cloud position (swirly)
    const ang = p.ph + n * 0.55 * p.dr;
    const rad = cloudR * (0.15 + 0.85 * p.cm) * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(p.ph)));
    const cx = state.cx + Math.cos(ang) * rad;
    const cy = state.cy + Math.sin(ang * 0.92) * rad * 0.72;

    // Text target with a living shimmer
    const tx = p.tx + Math.cos(p.ph + n * 2.2) * jitter;
    const ty = p.ty + Math.sin(p.ph * 1.3 + n * 2.0) * jitter;

    // Blend cloud->text
    const x = lerp(cx, tx, assemble);
    const y = lerp(cy, ty, assemble);

    // Extra micro-drift that fades as it assembles
    const dx = Math.cos(p.ph * 2.1 + n * 1.7) * driftAmp * (1 - tight);
    const dy = Math.sin(p.ph * 1.8 + n * 1.5) * driftAmp * (1 - tight);

    const px = x + dx;
    const py = y + dy;

    const col = mixColor(state.colorA, state.colorB, p.cm);
    const a = lerp(0.18, 0.92, smoothstep(0.05, 1, assemble));
    const r = p.sz * lerp(1.2, 0.95, tight);

    // Outer glow
    ctx.fillStyle = rgba(col, a * 0.22 * state.glow * p.halo);
    ctx.beginPath();
    ctx.arc(px, py, r * 3.1, 0, Math.PI * 2);
    ctx.fill();

    // Core
    ctx.fillStyle = rgba(col, a);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  requestAnimationFrame(draw);
}

function init() {
  // Clear to solid black once (then we fade each frame)
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  resize();
  requestAnimationFrame(draw);
}

window.addEventListener("resize", resize, { passive: true });

// Allow quick tweaks from console
window.__MWS = state;

init();

