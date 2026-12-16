const sessions = new WeakMap();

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

function nice(min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) return [min - 1, max + 1];
  const span = max - min;
  return [min - 0.06 * span, max + 0.06 * span];
}

function ticks(min, max, count = 4) {
  const span = max - min || 1;
  const step = span / count;
  const out = [];
  for (let i = 0; i <= count; i++) out.push(min + step * i);
  return out;
}

function theme() {
  const css = getComputedStyle(document.documentElement);
  const pick = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return {
    plot: pick("--plot", "#161410"),
    grid: pick("--plot-grid", "#322c26"),
    tick: pick("--plot-tick", "#9c9488"),
    axis: pick("--ink", "#f3efe6"),
    guide: pick("--series-teal", "#5dcec2"),
    panel: pick("--panel", "#1c1a17"),
  };
}

function formatTick(value) {
  const abs = Math.abs(value);
  if (!Number.isFinite(value)) return "";
  if (abs !== 0 && (abs >= 1000 || abs < 0.01)) return value.toExponential(1);
  if (abs >= 100) return value.toFixed(0);
  if (abs >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function attach(canvas) {
  let state = sessions.get(canvas);
  if (state) return state;
  state = { kind: "series", opts: null, view: null, hover: null, drag: null, geom: null };
  sessions.set(canvas, state);
  canvas.classList.add("plot");
  canvas.title = "Scroll to zoom, drag to pan, double-click to reset";
  canvas.addEventListener("wheel", (event) => onWheel(canvas, event), { passive: false });
  canvas.addEventListener("pointerdown", (event) => onDown(canvas, event));
  canvas.addEventListener("pointermove", (event) => onMove(canvas, event));
  canvas.addEventListener("pointerup", (event) => onUp(canvas, event));
  canvas.addEventListener("pointercancel", (event) => onUp(canvas, event));
  canvas.addEventListener("pointerleave", () => onLeave(canvas));
  canvas.addEventListener("dblclick", () => {
    state.view = null;
    state.hover = null;
    render(canvas);
  });
  return state;
}

function render(canvas) {
  const state = sessions.get(canvas);
  if (!state) return;
  if (state.kind === "scatter") paintScatter(canvas, state);
  else paintSeries(canvas, state);
}

function localPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function onWheel(canvas, event) {
  const state = sessions.get(canvas);
  if (!state?.geom) return;
  event.preventDefault();
  const factor = Math.exp(event.deltaY * 0.0016);
  const geom = state.geom;
  const point = localPoint(canvas, event);
  const x = geom.unx(point.x);
  const y = geom.uny(point.y);
  const view = geom.view;
  const next = {
    xmin: x - (x - view.xmin) * factor,
    xmax: x + (view.xmax - x) * factor,
    ymin: y - (y - view.ymin) * factor,
    ymax: y + (view.ymax - y) * factor,
  };
  const base = geom.base;
  const spansIn = next.xmax - next.xmin > (base.xmax - base.xmin) * 1e-4
    && next.ymax - next.ymin > (base.ymax - base.ymin) * 1e-4;
  const coversBase = next.xmin <= base.xmin && next.xmax >= base.xmax
    && next.ymin <= base.ymin && next.ymax >= base.ymax;
  state.view = !spansIn || coversBase ? null : next;
  render(canvas);
}

function onDown(canvas, event) {
  const state = sessions.get(canvas);
  if (!state?.geom) return;
  canvas.setPointerCapture(event.pointerId);
  const point = localPoint(canvas, event);
  state.drag = {
    x: point.x,
    y: point.y,
    view: { ...state.geom.view },
    moved: false,
  };
}

function onMove(canvas, event) {
  const state = sessions.get(canvas);
  if (!state?.geom) return;
  const point = localPoint(canvas, event);
  if (state.drag) {
    const dx = point.x - state.drag.x;
    const dy = point.y - state.drag.y;
    if (!state.drag.moved && dx * dx + dy * dy < 9) return;
    state.drag.moved = true;
    const geom = state.geom;
    const spanX = state.drag.view.xmax - state.drag.view.xmin;
    const spanY = state.drag.view.ymax - state.drag.view.ymin;
    const plotW = geom.w - geom.box.l - geom.box.r;
    const plotH = geom.h - geom.box.t - geom.box.b;
    state.view = {
      xmin: state.drag.view.xmin - (dx / plotW) * spanX,
      xmax: state.drag.view.xmax - (dx / plotW) * spanX,
      ymin: state.drag.view.ymin + (dy / plotH) * spanY,
      ymax: state.drag.view.ymax + (dy / plotH) * spanY,
    };
    state.hover = null;
    canvas.style.cursor = "grabbing";
    render(canvas);
    return;
  }
  const hit = hitTest(state.geom, point.x, point.y);
  const same = state.hover
    && hit
    && state.hover.name === hit.name
    && state.hover.x === hit.x
    && state.hover.y === hit.y;
  if (same) return;
  state.hover = hit;
  canvas.style.cursor = hit ? "pointer" : "crosshair";
  render(canvas);
}

function onUp(canvas, event) {
  const state = sessions.get(canvas);
  if (!state) return;
  state.drag = null;
  canvas.style.cursor = "crosshair";
  if (event) onMove(canvas, event);
}

function onLeave(canvas) {
  const state = sessions.get(canvas);
  if (!state) return;
  state.drag = null;
  if (!state.hover) return;
  state.hover = null;
  render(canvas);
}

function dataRange(series, logY) {
  let xmin = Infinity;
  let xmax = -Infinity;
  let ymin = Infinity;
  let ymax = -Infinity;
  series.forEach((item) => {
    for (let i = 0; i < item.x.length; i++) {
      const x = item.x[i];
      const y = logY ? Math.log10(Math.max(item.y[i], 1e-8)) : item.y[i];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      xmin = Math.min(xmin, x);
      xmax = Math.max(xmax, x);
      ymin = Math.min(ymin, y);
      ymax = Math.max(ymax, y);
    }
  });
  return { xmin, xmax, ymin, ymax };
}

function legendItems(series) {
  const items = [];
  const seen = new Set();
  series.forEach((item, index) => {
    const name = item.name || `Series ${index + 1}`;
    const key = `${name}|${item.color}|${(item.dash || []).join(",")}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ name, color: item.color, dash: item.dash || [] });
  });
  return items;
}

function layoutChrome(ctx, items, hint, w) {
  ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
  const rows = [[{ text: hint, hint: true, width: ctx.measureText(hint).width + 8 }]];
  let row = [];
  let x = 8;
  items.forEach((item) => {
    const width = 22 + ctx.measureText(item.name).width + 14;
    if (x + width > w - 6 && row.length) {
      rows.push(row);
      row = [];
      x = 8;
    }
    row.push({ ...item, width });
    x += width;
  });
  if (row.length) rows.push(row);
  return { rows, height: 6 + rows.length * 16 };
}

function drawChrome(ctx, chrome, w, colors) {
  ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
  ctx.textBaseline = "middle";
  chrome.rows.forEach((row, rowIndex) => {
    let x = 8;
    const y = 4 + rowIndex * 16 + 8;
    row.forEach((item) => {
      if (item.hint) {
        ctx.fillStyle = colors.tick;
        ctx.textAlign = "left";
        ctx.fillText(item.text, x, y);
        x += item.width;
        return;
      }
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(item.dash.length ? [3, 2] : []);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 14, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = colors.axis;
      ctx.textAlign = "left";
      ctx.fillText(item.name, x + 18, y);
      x += item.width;
    });
  });
}

function paintSeries(canvas, state) {
  const { ctx, w, h } = size(canvas);
  const colors = theme();
  const opts = state.opts;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = colors.plot;
  ctx.fillRect(0, 0, w, h);
  const series = (opts.series || []).filter((item) => item.x && item.x.length > 1);
  if (!series.length) {
    empty(ctx, w, h, "No trajectory");
    state.geom = null;
    return;
  }
  const hint = state.view ? "Double-click resets the view" : "Scroll zooms · drag pans";
  const chrome = layoutChrome(ctx, legendItems(series), hint, w);
  drawChrome(ctx, chrome, w, colors);
  const box = { l: 56, r: 12, t: chrome.height + 8, b: 32 };
  const fitted = dataRange(series, opts.logY);
  let [xmin, xmax] = nice(fitted.xmin, fitted.xmax);
  let [ymin, ymax] = nice(fitted.ymin, fitted.ymax);
  const base = { xmin, xmax, ymin, ymax };
  const view = state.view || base;
  xmin = view.xmin;
  xmax = view.xmax;
  ymin = view.ymin;
  ymax = view.ymax;
  const px = (x) => box.l + ((x - xmin) / (xmax - xmin || 1)) * (w - box.l - box.r);
  const py = (y) => box.t + (1 - (y - ymin) / (ymax - ymin || 1)) * (h - box.t - box.b);
  const geom = {
    w, h, box, view: { xmin, xmax, ymin, ymax }, base,
    logY: Boolean(opts.logY),
    xLabel: opts.xLabel,
    yLabel: opts.yLabel,
    series,
    px, py,
    unx: (p) => xmin + ((p - box.l) / (w - box.l - box.r || 1)) * (xmax - xmin),
    uny: (p) => ymax - ((p - box.t) / (h - box.t - box.b || 1)) * (ymax - ymin),
  };
  state.geom = geom;
  grid(ctx, box, w, h, xmin, xmax, ymin, ymax, px, py, opts.logY, colors);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.l, box.t, w - box.l - box.r, h - box.t - box.b);
  ctx.clip();
  series.forEach((item) => {
    const hot = state.hover && state.hover.name === (item.name || item.color);
    strokeSeries(ctx, item, px, py, opts.logY, hot);
  });
  (opts.vlines || []).forEach((line) => {
    if (!Number.isFinite(line.x)) return;
    const x = px(line.x);
    if (x < box.l || x > w - box.r) return;
    ctx.strokeStyle = line.color || colors.guide;
    ctx.lineWidth = 1;
    ctx.setLineDash(line.dash || [3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, box.t);
    ctx.lineTo(x, h - box.b);
    ctx.stroke();
    ctx.setLineDash([]);
    if (line.label) {
      ctx.fillStyle = colors.tick;
      ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(line.label, Math.min(x + 4, w - box.r - 48), box.t + 4);
    }
  });
  ctx.restore();
  ctx.strokeStyle = colors.axis;
  ctx.lineWidth = 1;
  ctx.strokeRect(box.l, box.t, w - box.l - box.r, h - box.t - box.b);
  labels(ctx, w, h, box, opts.xLabel, opts.yLabel, colors);
  if (state.hover) tip(ctx, state.hover, w, h, colors);
}

function strokeSeries(ctx, item, px, py, logY, hot) {
  ctx.beginPath();
  ctx.strokeStyle = item.color;
  ctx.lineWidth = hot ? 2.8 : item.width || 1.6;
  ctx.setLineDash(item.dash || []);
  let started = false;
  for (let i = 0; i < item.x.length; i++) {
    const yRaw = logY ? Math.log10(Math.max(item.y[i], 1e-8)) : item.y[i];
    if (!Number.isFinite(item.x[i]) || !Number.isFinite(yRaw)) {
      started = false;
      continue;
    }
    const x = px(item.x[i]);
    const y = py(yRaw);
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function paintScatter(canvas, state) {
  const { ctx, w, h } = size(canvas);
  const colors = theme();
  const opts = state.opts;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = colors.plot;
  ctx.fillRect(0, 0, w, h);
  const clouds = (opts.clouds || []).filter((cloud) => cloud.points && cloud.points.length);
  const lines = (opts.hlines || []).map((y) => ({
    name: `training μ = ${formatTick(y)}`,
    color: "rgba(224, 138, 90, 0.85)",
    dash: [4, 3],
    horizontal: y,
  }));
  if (!clouds.length && !lines.length) {
    empty(ctx, w, h, "No points");
    state.geom = null;
    return;
  }
  const legend = legendItems(clouds.map((cloud, index) => ({
    name: cloud.name || `Cloud ${index + 1}`,
    color: cloud.color,
    dash: [],
  })));
  if (lines.length) legend.push({ name: "training μ", color: "rgba(224, 138, 90, 0.85)", dash: [4, 3] });
  const hint = state.view ? "Double-click resets the view" : "Scroll zooms · drag pans";
  const chrome = layoutChrome(ctx, legend, hint, w);
  drawChrome(ctx, chrome, w, colors);
  const box = { l: 56, r: 12, t: chrome.height + 8, b: 32 };
  let xmin = Infinity;
  let xmax = -Infinity;
  let ymin = Infinity;
  let ymax = -Infinity;
  clouds.forEach((cloud) => {
    cloud.points.forEach(([x, y]) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      xmin = Math.min(xmin, x);
      xmax = Math.max(xmax, x);
      ymin = Math.min(ymin, y);
      ymax = Math.max(ymax, y);
    });
  });
  lines.forEach((line) => {
    ymin = Math.min(ymin, line.horizontal);
    ymax = Math.max(ymax, line.horizontal);
  });
  if (opts.xRange) [xmin, xmax] = opts.xRange;
  if (opts.yRange) [ymin, ymax] = opts.yRange;
  [xmin, xmax] = nice(xmin, xmax);
  [ymin, ymax] = nice(ymin, ymax);
  const base = { xmin, xmax, ymin, ymax };
  const view = state.view || base;
  xmin = view.xmin;
  xmax = view.xmax;
  ymin = view.ymin;
  ymax = view.ymax;
  const px = (x) => box.l + ((x - xmin) / (xmax - xmin || 1)) * (w - box.l - box.r);
  const py = (y) => box.t + (1 - (y - ymin) / (ymax - ymin || 1)) * (h - box.t - box.b);
  const geom = {
    w, h, box, view: { xmin, xmax, ymin, ymax }, base,
    logY: false,
    xLabel: opts.xLabel,
    yLabel: opts.yLabel,
    clouds,
    lines,
    px, py,
    unx: (p) => xmin + ((p - box.l) / (w - box.l - box.r || 1)) * (xmax - xmin),
    uny: (p) => ymax - ((p - box.t) / (h - box.t - box.b || 1)) * (ymax - ymin),
  };
  state.geom = geom;
  grid(ctx, box, w, h, xmin, xmax, ymin, ymax, px, py, false, colors);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.l, box.t, w - box.l - box.r, h - box.t - box.b);
  ctx.clip();
  lines.forEach((line) => {
    ctx.beginPath();
    ctx.strokeStyle = line.color;
    ctx.lineWidth = state.hover && state.hover.name === line.name ? 2.4 : 1;
    ctx.setLineDash([4, 3]);
    ctx.moveTo(px(xmin), py(line.horizontal));
    ctx.lineTo(px(xmax), py(line.horizontal));
    ctx.stroke();
    ctx.setLineDash([]);
  });
  clouds.forEach((cloud) => {
    ctx.fillStyle = cloud.color;
    const hot = state.hover && state.hover.name === (cloud.name || cloud.color);
    cloud.points.forEach(([x, y]) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const s = (cloud.size || 1.6) + (hot ? 0.8 : 0);
      ctx.fillRect(px(x), py(y), s, s);
    });
  });
  ctx.restore();
  ctx.strokeStyle = colors.axis;
  ctx.lineWidth = 1;
  ctx.strokeRect(box.l, box.t, w - box.l - box.r, h - box.t - box.b);
  labels(ctx, w, h, box, opts.xLabel, opts.yLabel, colors);
  if (state.hover) tip(ctx, state.hover, w, h, colors);
}

function hitTest(geom, px, py) {
  if (px < geom.box.l || px > geom.w - geom.box.r || py < geom.box.t || py > geom.h - geom.box.b) return null;
  let best = null;
  const consider = (candidate) => {
    if (!best || candidate.dist < best.dist) best = candidate;
  };
  (geom.series || []).forEach((item) => {
    const name = item.name || item.color;
    for (let i = 1; i < item.x.length; i++) {
      const y0 = geom.logY ? Math.log10(Math.max(item.y[i - 1], 1e-8)) : item.y[i - 1];
      const y1 = geom.logY ? Math.log10(Math.max(item.y[i], 1e-8)) : item.y[i];
      if (!Number.isFinite(item.x[i - 1]) || !Number.isFinite(item.x[i]) || !Number.isFinite(y0) || !Number.isFinite(y1)) continue;
      const hit = segment(px, py, geom.px(item.x[i - 1]), geom.py(y0), geom.px(item.x[i]), geom.py(y1));
      if (hit.dist > 10) continue;
      const shownY = item.y[i - 1] + hit.t * (item.y[i] - item.y[i - 1]);
      const shownX = item.x[i - 1] + hit.t * (item.x[i] - item.x[i - 1]);
      consider({
        dist: hit.dist,
        name,
        color: item.color,
        x: shownX,
        y: shownY,
        px: hit.x,
        py: hit.y,
        xLabel: geom.xLabel,
        yLabel: geom.yLabel,
      });
    }
  });
  (geom.lines || []).forEach((line) => {
    const y = geom.py(line.horizontal);
    const dist = Math.abs(py - y);
    if (dist > 8) return;
    consider({
      dist,
      name: line.name,
      color: line.color,
      x: geom.unx(px),
      y: line.horizontal,
      px,
      py: y,
      xLabel: geom.xLabel,
      yLabel: geom.yLabel,
    });
  });
  (geom.clouds || []).forEach((cloud) => {
    const name = cloud.name || cloud.color;
    const step = Math.max(1, Math.floor(cloud.points.length / 800));
    for (let i = 0; i < cloud.points.length; i += step) {
      const [x, y] = cloud.points[i];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const sx = geom.px(x);
      const sy = geom.py(y);
      const dist = Math.hypot(px - sx, py - sy);
      if (dist > 8) continue;
      consider({
        dist,
        name,
        color: cloud.color,
        x,
        y,
        px: sx,
        py: sy,
        xLabel: geom.xLabel,
        yLabel: geom.yLabel,
      });
    }
  });
  return best;
}

function segment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / len;
  t = Math.max(0, Math.min(1, t));
  const x = x1 + t * dx;
  const y = y1 + t * dy;
  return { dist: Math.hypot(px - x, py - y), x, y, t };
}

function dot(ctx, x, y, color) {
  ctx.beginPath();
  ctx.fillStyle = color;
  ctx.arc(x, y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#12110f";
  ctx.stroke();
}

function tip(ctx, hover, w, h, colors) {
  dot(ctx, hover.px, hover.py, hover.color);
  const lines = [
    hover.name,
    `${hover.xLabel || "x"} = ${formatTick(hover.x)}`,
    `${hover.yLabel || "y"} = ${formatTick(hover.y)}`,
  ];
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  const width = Math.max(...lines.map((line) => ctx.measureText(line).width)) + 16;
  const height = 18 + lines.length * 15;
  let x = hover.px + 12;
  let y = hover.py - height - 8;
  if (x + width > w - 6) x = hover.px - width - 12;
  if (y < 4) y = hover.py + 12;
  if (y + height > h - 4) y = h - height - 4;
  ctx.fillStyle = colors.panel;
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, width, height, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = hover.color;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(lines[0], x + 8, y + 6);
  ctx.fillStyle = colors.axis;
  ctx.fillText(lines[1], x + 8, y + 22);
  ctx.fillText(lines[2], x + 8, y + 37);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawSeries(canvas, opts) {
  if (!canvas) return;
  const state = attach(canvas);
  state.kind = "series";
  state.opts = opts;
  render(canvas);
}

export function drawPaths(canvas, opts) {
  const series = (opts.paths || []).filter((path) => path.x && path.x.length > 1).map((path) => ({
    x: path.x,
    y: path.y,
    color: path.color,
    dash: path.dash,
    width: path.width,
    name: path.name,
  }));
  const extra = opts.guide ? opts.guide.points : [];
  if (extra.length) {
    series.push({
      x: extra.map((point) => point[0]),
      y: extra.map((point) => point[1]),
      color: opts.guide.color || theme().guide,
      dash: [4, 3],
      width: 1.4,
      name: opts.guide.name || "guide",
    });
  }
  drawSeries(canvas, { series, xLabel: opts.xLabel, yLabel: opts.yLabel });
}

export function drawScatter(canvas, opts) {
  if (!canvas) return;
  const state = attach(canvas);
  state.kind = "scatter";
  state.opts = opts;
  render(canvas);
}

export function drawBars(canvas, opts) {
  const { ctx, w, h } = size(canvas);
  const colors = theme();
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = colors.plot;
  ctx.fillRect(0, 0, w, h);
  const values = opts.values;
  const n = values.length;
  const gap = 16;
  const left = 16;
  const width = (w - left * 2 - gap * (n - 1)) / n;
  values.forEach((item, i) => {
    const score = Math.max(0, Math.min(1, item.value));
    const barH = score * (h - 48);
    const x = left + i * (width + gap);
    ctx.fillStyle = item.color;
    ctx.fillRect(x, h - 28 - barH, width, barH);
    ctx.fillStyle = colors.axis;
    ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(item.label, x + width / 2, h - 10);
    ctx.fillText(item.value.toFixed(3), x + width / 2, h - 34 - barH);
  });
}

function grid(ctx, box, w, h, xmin, xmax, ymin, ymax, px, py, logY, colors) {
  ctx.strokeStyle = colors.grid;
  ctx.fillStyle = colors.tick;
  ctx.lineWidth = 1;
  ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ticks(ymin, ymax).forEach((tick) => {
    const y = py(tick);
    ctx.beginPath();
    ctx.moveTo(box.l, y);
    ctx.lineTo(w - box.r, y);
    ctx.stroke();
    const shown = logY ? 10 ** tick : tick;
    ctx.fillText(formatTick(shown), box.l - 6, y);
  });
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ticks(xmin, xmax).forEach((tick) => {
    const x = px(tick);
    ctx.fillText(formatTick(tick), x, h - box.b + 6);
  });
}

function labels(ctx, w, h, box, xLabel, yLabel, colors) {
  ctx.fillStyle = colors.axis;
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  if (xLabel) ctx.fillText(xLabel, box.l + (w - box.l - box.r) / 2, h - 1);
  if (yLabel) {
    ctx.save();
    ctx.translate(14, box.t + (h - box.t - box.b) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = "middle";
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }
}

function empty(ctx, w, h, message) {
  ctx.fillStyle = theme().tick;
  ctx.font = "13px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(message, w / 2, h / 2);
}
