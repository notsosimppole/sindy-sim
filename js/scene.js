const loops = new WeakMap();

const CLAY = "#e08a5a";
const INK = "#f4efe4";
const TEAL = "#5dcec2";
const MUTED = "#9c9488";
const GRID = "#322c26";

function size(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 320;
  const h = canvas.clientHeight || 200;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function at(series, index) {
  if (!series || !series.length) return null;
  const i = Math.min(series.length - 1, Math.max(0, Math.floor(index)));
  return series[i];
}

function finiteSpan(series, xi, yi) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  if (!series) return null;
  for (let i = 0; i < series.length; i += 1) {
    const row = series[i];
    if (!row) continue;
    const x = row[xi];
    const y = row[yi];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (Math.abs(x) > 1e3 || Math.abs(y) > 1e3) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, maxX, minY, maxY };
}

function unionSpan(a, b) {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX),
    maxX: Math.max(a.maxX, b.maxX),
    minY: Math.min(a.minY, b.minY),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

function padSpan(span) {
  const dx = span.maxX - span.minX || 1;
  const dy = span.maxY - span.minY || 1;
  const pad = 0.12;
  return {
    minX: span.minX - pad * dx,
    maxX: span.maxX + pad * dx,
    minY: span.minY - pad * dy,
    maxY: span.maxY + pad * dy,
  };
}

function mapper(span, box) {
  const sx = (box.r - box.l) / (span.maxX - span.minX || 1);
  const sy = (box.b - box.t) / (span.maxY - span.minY || 1);
  const s = Math.min(sx, sy);
  const cx = (span.minX + span.maxX) / 2;
  const cy = (span.minY + span.maxY) / 2;
  const mx = (box.l + box.r) / 2;
  const my = (box.t + box.b) / 2;
  return (x, y) => [mx + (x - cx) * s, my - (y - cy) * s];
}

function strokePath(ctx, series, xi, yi, map, color, width, dash) {
  if (!series || series.length < 2) return;
  ctx.save();
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < series.length; i += 1) {
    const row = series[i];
    if (!row || !Number.isFinite(row[xi]) || !Number.isFinite(row[yi])) continue;
    const [px, py] = map(row[xi], row[yi]);
    if (!started) {
      ctx.moveTo(px, py);
      started = true;
    } else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash || []);
  ctx.stroke();
  ctx.restore();
}

function trail(ctx, series, index, xi, yi, map, color) {
  const i = Math.floor(index);
  const start = Math.max(0, i - 28);
  ctx.beginPath();
  for (let k = start; k <= i && k < series.length; k += 1) {
    const row = series[k];
    if (!row || !Number.isFinite(row[xi]) || !Number.isFinite(row[yi])) continue;
    const [px, py] = map(row[xi], row[yi]);
    if (k === start) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function dot(ctx, x, y, color, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function label(ctx, text, x, y) {
  ctx.fillStyle = MUTED;
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(text, x, y);
}

function drawPoint(ctx, w, h, spec, index, box) {
  const xi = spec.x ?? 0;
  const yi = spec.y ?? 1;
  const span = spec.fixed
    ? { minX: spec.fixed[0], maxX: spec.fixed[1], minY: spec.fixed[2], maxY: spec.fixed[3] }
    : padSpan(unionSpan(finiteSpan(spec.measured, xi, yi), finiteSpan(spec.replay, xi, yi)) || { minX: -1, maxX: 1, minY: -1, maxY: 1 });
  const map = mapper(span, box);
  strokePath(ctx, spec.measured, xi, yi, map, "rgba(224, 138, 90, 0.35)", 1.2);
  if (spec.replay) strokePath(ctx, spec.replay, xi, yi, map, "rgba(244, 239, 228, 0.28)", 1.2, [4, 3]);
  if (spec.measured) trail(ctx, spec.measured, index, xi, yi, map, CLAY);
  const here = at(spec.measured, index);
  if (here && Number.isFinite(here[xi]) && Number.isFinite(here[yi])) {
    const [px, py] = map(here[xi], here[yi]);
    dot(ctx, px, py, CLAY, 5);
  }
  const replayHere = at(spec.replay, index);
  if (replayHere && Number.isFinite(replayHere[xi]) && Number.isFinite(replayHere[yi])) {
    const [px, py] = map(replayHere[xi], replayHere[yi]);
    dot(ctx, px, py, INK, 4);
  }
}

function drawPendulumRod(ctx, pivotX, pivotY, length, theta, color, dashed) {
  const x = pivotX + length * Math.sin(theta);
  const y = pivotY + length * Math.cos(theta);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash(dashed ? [5, 4] : []);
  ctx.stroke();
  ctx.restore();
  dot(ctx, x, y, color, 9);
  dot(ctx, pivotX, pivotY, MUTED, 3);
}

function drawPendulum(ctx, w, h, spec, index) {
  const row = at(spec.measured, index);
  const replay = at(spec.replay, index);
  const pivotX = w / 2;
  const pivotY = 28;
  const length = Math.min(w * 0.28, h - 56);
  if (row) drawPendulumRod(ctx, pivotX, pivotY, length, row[0], CLAY, false);
  if (replay) drawPendulumRod(ctx, pivotX, pivotY, length, replay[0], INK, true);
  label(ctx, "measured", 16, h - 16);
  label(ctx, "replay", 96, h - 16);
}

function drawWakeLine(ctx, x0, x1, cy, gain, xAmp, yAmp, color, dashed) {
  ctx.save();
  ctx.beginPath();
  const steps = 64;
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const phase = t * Math.PI * 5;
    const disp = (xAmp * Math.sin(phase) + yAmp * Math.cos(phase)) * gain;
    const px = x0 + t * (x1 - x0);
    const py = cy - disp;
    if (s === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash(dashed ? [5, 4] : []);
  ctx.stroke();
  ctx.restore();
}

function drawCylinder(ctx, w, h, spec, index) {
  const row = at(spec.measured, index);
  const replay = at(spec.replay, index);
  const cy = h / 2;
  const radius = Math.min(26, h * 0.16);
  const cx = 64;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#2a2420";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  label(ctx, "cylinder", cx - 24, cy + radius + 16);
  const x0 = cx + radius + 12;
  const x1 = w - 20;
  const gain = h * 0.42;
  if (row) drawWakeLine(ctx, x0, x1, cy, gain, row[0], row[1], CLAY, false);
  if (replay) drawWakeLine(ctx, x0, x1, cy, gain, replay[0], replay[1], INK, true);
  if (row) {
    for (let s = 1; s <= 4; s += 1) {
      const t = s / 5;
      const phase = t * Math.PI * 5;
      const disp = (row[0] * Math.sin(phase) + row[1] * Math.cos(phase)) * gain;
      const sign = s % 2 === 0 ? 1 : -1;
      const px = x0 + t * (x1 - x0);
      const py = cy - disp + sign * 14;
      dot(ctx, px, py, s % 2 === 0 ? TEAL : CLAY, 4);
    }
  }
}

function drawLevel(ctx, w, h, spec, index) {
  const row = at(spec.measured, index);
  const replay = at(spec.replay, index);
  const max = spec.max > 0 ? spec.max : 1;
  const left = w * 0.28;
  const right = w * 0.72;
  const top = 28;
  const bottom = h - 28;
  ctx.strokeStyle = GRID;
  ctx.strokeRect(left, top, right - left, bottom - top);
  const value = row ? Math.max(0, row[0]) : 0;
  const frac = Math.min(1, value / max);
  const fillTop = bottom - frac * (bottom - top);
  ctx.fillStyle = "rgba(224, 138, 90, 0.85)";
  ctx.fillRect(left, fillTop, right - left, bottom - fillTop);
  if (replay && Number.isFinite(replay[0])) {
    const mark = bottom - Math.min(1, Math.max(0, replay[0]) / max) * (bottom - top);
    ctx.beginPath();
    ctx.moveTo(left, mark);
    ctx.lineTo(right, mark);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  label(ctx, "fill is measured", 16, h - 14);
  label(ctx, "line is replay", w * 0.55, h - 14);
}

function drawBeads(ctx, w, h, spec, index) {
  const min = spec.min ?? 0;
  const max = spec.max ?? 1;
  const tracks = spec.tracks || [];
  tracks.forEach((track, which) => {
    const y = 48 + which * ((h - 70) / Math.max(tracks.length, 1));
    const left = 48;
    const right = w - 28;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 2;
    ctx.stroke();
    label(ctx, track.name, 12, y + 4);
    const value = track.values && track.values.length ? track.values[Math.min(track.values.length - 1, Math.floor(index))] : null;
    if (!Number.isFinite(value)) return;
    const clamped = Math.min(max, Math.max(min, value));
    const px = left + ((clamped - min) / (max - min || 1)) * (right - left);
    dot(ctx, px, y, track.color, 7);
    ctx.fillStyle = track.color;
    ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(value.toFixed(3), px - 16, y - 12);
  });
}

function drawZBar(ctx, w, h, value, replayValue, maxAbs) {
  const x = w - 36;
  const top = 28;
  const bottom = h - 28;
  const mid = (top + bottom) / 2;
  const scale = (bottom - top) / 2 / (maxAbs || 1);
  ctx.strokeStyle = GRID;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x, bottom);
  ctx.moveTo(x - 8, mid);
  ctx.lineTo(x + 8, mid);
  ctx.stroke();
  if (Number.isFinite(value)) dot(ctx, x, mid - value * scale, CLAY, 5);
  if (Number.isFinite(replayValue)) dot(ctx, x, mid - replayValue * scale, INK, 4);
  label(ctx, "z", x - 18, mid + 4);
}

function render(canvas, spec, index) {
  const { ctx, w, h } = size(canvas);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#161410";
  ctx.fillRect(0, 0, w, h);
  const time = (spec.dt || 0.02) * Math.floor(index);
  const stamp = `t = ${time.toFixed(2)}`;
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  label(ctx, stamp, w - ctx.measureText(stamp).width - 12, 18);

  if (spec.kind === "pendulum") drawPendulum(ctx, w, h, spec, index);
  else if (spec.kind === "cylinder") drawCylinder(ctx, w, h, spec, index);
  else if (spec.kind === "level") drawLevel(ctx, w, h, spec, index);
  else if (spec.kind === "beads") drawBeads(ctx, w, h, spec, index);
  else if (spec.kind === "pair") {
    const gap = 12;
    const width = (w - gap) / spec.panels.length;
    spec.panels.forEach((panel, which) => {
      const box = { l: which * width + 16, r: (which + 1) * width - 16, t: 36, b: h - 22 };
      ctx.strokeStyle = GRID;
      ctx.strokeRect(box.l, box.t, box.r - box.l, box.b - box.t);
      label(ctx, panel.title, box.l + 8, box.t + 16);
      drawPoint(ctx, w, h, { ...panel, measured: panel.measured, replay: panel.replay }, index, {
        l: box.l + 8,
        r: box.r - 8,
        t: box.t + 22,
        b: box.b - 8,
      });
    });
  } else if (spec.kind === "point-z") {
    const box = { l: 16, r: w - 64, t: 36, b: h - 16 };
    ctx.strokeStyle = GRID;
    ctx.strokeRect(box.l, box.t, box.r - box.l, box.b - box.t);
    drawPoint(ctx, w, h, spec, index, box);
    const row = at(spec.measured, index);
    const replay = at(spec.replay, index);
    const span = finiteSpan(spec.measured, 2, 2);
    const maxAbs = span ? Math.max(1, Math.abs(span.minX), Math.abs(span.maxX)) : 1;
    drawZBar(ctx, w, h, row && row[2], replay && replay[2], maxAbs);
  } else {
    const box = { l: 16, r: w - 16, t: 36, b: h - 16 };
    ctx.strokeStyle = GRID;
    ctx.strokeRect(box.l, box.t, box.r - box.l, box.b - box.t);
    drawPoint(ctx, w, h, spec, index, box);
  }
}

function sceneLength(spec) {
  if (spec.length) return spec.length;
  if (spec.measured && spec.measured.length) return spec.measured.length;
  if (spec.tracks && spec.tracks[0] && spec.tracks[0].values) return spec.tracks[0].values.length;
  if (spec.panels && spec.panels[0] && spec.panels[0].measured) return spec.panels[0].measured.length;
  return 0;
}

function bindReset(canvas) {
  const button = canvas.closest("figure")?.querySelector("button.restart");
  if (!button || button.dataset.bound) return;
  button.dataset.bound = "1";
  button.addEventListener("click", () => {
    const loop = loops.get(canvas);
    if (!loop) return;
    loop.index = 0;
    loop.last = 0;
  });
}

export function playScene(canvas, spec) {
  if (!canvas || !spec || !sceneLength(spec)) return;
  bindReset(canvas);
  let loop = loops.get(canvas);
  if (!loop) {
    loop = { spec, index: 0, last: 0, raf: 0 };
    loops.set(canvas, loop);
    const tick = (now) => {
      if (!canvas.isConnected) {
        cancelAnimationFrame(loop.raf);
        loops.delete(canvas);
        return;
      }
      if (!loop.last) loop.last = now;
      const elapsed = (now - loop.last) / 1000;
      loop.last = now;
      const current = loop.spec;
      const n = sceneLength(current);
      const dt = current.dt || 0.02;
      const speed = current.speed ?? 1;
      const step = (elapsed * speed) / dt;
      loop.index = current.hold ? Math.min(n - 1, loop.index + step) : (loop.index + step) % n;
      render(canvas, current, loop.index);
      loop.raf = requestAnimationFrame(tick);
    };
    loop.raf = requestAnimationFrame(tick);
    return;
  }
  if (loop.spec.token !== spec.token) loop.index = 0;
  loop.spec = spec;
}
