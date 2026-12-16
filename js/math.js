const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rng) {
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function exponents(n, degree) {
  const out = [];
  const acc = new Array(n).fill(0);
  function rec(pos, left) {
    if (pos === n - 1) {
      acc[pos] = left;
      out.push(acc.slice());
      return;
    }
    for (let k = left; k >= 0; k--) {
      acc[pos] = k;
      rec(pos + 1, left - k);
    }
  }
  for (let d = 0; d <= degree; d++) rec(0, d);
  return out;
}

function sup(n) {
  return String(n)
    .split("")
    .map((d) => SUP[Number(d)])
    .join("");
}

export function termName(exp, vars) {
  const parts = [];
  exp.forEach((power, i) => {
    if (!power) return;
    parts.push(power === 1 ? vars[i] : vars[i] + sup(power));
  });
  return parts.join("") || "1";
}

export function rk4(f, x0, dt, n) {
  const dim = x0.length;
  const X = new Array(n);
  let x = x0.slice();
  X[0] = x.slice();
  for (let k = 0; k < n - 1; k++) {
    const k1 = f(x);
    const a2 = new Array(dim);
    const a3 = new Array(dim);
    const a4 = new Array(dim);
    for (let i = 0; i < dim; i++) a2[i] = x[i] + 0.5 * dt * k1[i];
    const k2 = f(a2);
    for (let i = 0; i < dim; i++) a3[i] = x[i] + 0.5 * dt * k2[i];
    const k3 = f(a3);
    for (let i = 0; i < dim; i++) a4[i] = x[i] + dt * k3[i];
    const k4 = f(a4);
    const next = new Array(dim);
    for (let i = 0; i < dim; i++) {
      next[i] = x[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
      if (!Number.isFinite(next[i]) || Math.abs(next[i]) > 1e6) return null;
    }
    x = next;
    X[k + 1] = x.slice();
  }
  return X;
}

/** Integrate ẋ = f(x, u) with a known input series sampled at the same Δt. */
export function rk4u(f, x0, uSeries, dt, n) {
  const dim = x0.length;
  const steps = Math.min(n, uSeries.length);
  const X = new Array(steps);
  let x = x0.slice();
  X[0] = x.slice();
  for (let k = 0; k < steps - 1; k++) {
    const u0 = uSeries[k];
    const u1 = uSeries[k + 1];
    const um = midControl(u0, u1);
    const k1 = f(x, u0);
    const a2 = new Array(dim);
    for (let i = 0; i < dim; i++) a2[i] = x[i] + 0.5 * dt * k1[i];
    const k2 = f(a2, um);
    const a3 = new Array(dim);
    for (let i = 0; i < dim; i++) a3[i] = x[i] + 0.5 * dt * k2[i];
    const k3 = f(a3, um);
    const a4 = new Array(dim);
    for (let i = 0; i < dim; i++) a4[i] = x[i] + dt * k3[i];
    const k4 = f(a4, u1);
    const next = new Array(dim);
    for (let i = 0; i < dim; i++) {
      next[i] = x[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
      if (!Number.isFinite(next[i]) || Math.abs(next[i]) > 1e6) return null;
    }
    x = next;
    X[k + 1] = x.slice();
  }
  return X;
}

function midControl(u0, u1) {
  if (typeof u0 === "number") return 0.5 * (u0 + u1);
  return u0.map((value, i) => 0.5 * (value + u1[i]));
}

export function differentiate(X, dt) {
  const n = X.length;
  const dim = X[0].length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = new Array(dim);
  for (let j = 0; j < dim; j++) {
    out[0][j] = (X[1][j] - X[0][j]) / dt;
    out[n - 1][j] = (X[n - 1][j] - X[n - 2][j]) / dt;
  }
  const scale = 1 / (2 * dt);
  for (let i = 1; i < n - 1; i++) {
    for (let j = 0; j < dim; j++) out[i][j] = (X[i + 1][j] - X[i - 1][j]) * scale;
  }
  return out;
}

function lstsq(A, b) {
  const m = A.length;
  const p = A[0].length;
  const norms = new Float64Array(p);
  for (let i = 0; i < m; i++) {
    const row = A[i];
    for (let j = 0; j < p; j++) norms[j] += row[j] * row[j];
  }
  for (let j = 0; j < p; j++) norms[j] = Math.sqrt(norms[j]) || 1;

  const Q = Array.from({ length: p }, () => new Float64Array(m));
  const R = Array.from({ length: p }, () => new Float64Array(p));
  const v = new Float64Array(m);
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < m; k++) v[k] = A[k][j] / norms[j];
    for (let i = 0; i < j; i++) {
      let dot = 0;
      const qi = Q[i];
      for (let k = 0; k < m; k++) dot += qi[k] * v[k];
      R[i][j] = dot;
      for (let k = 0; k < m; k++) v[k] -= dot * qi[k];
    }
    let norm = 0;
    for (let k = 0; k < m; k++) norm += v[k] * v[k];
    norm = Math.sqrt(norm);
    R[j][j] = norm;
    if (norm < 1e-10) continue;
    for (let k = 0; k < m; k++) Q[j][k] = v[k] / norm;
  }

  const qty = new Float64Array(p);
  for (let i = 0; i < p; i++) {
    if (R[i][i] < 1e-10) continue;
    let sum = 0;
    const qi = Q[i];
    for (let k = 0; k < m; k++) sum += qi[k] * b[k];
    qty[i] = sum;
  }
  const scaled = new Array(p).fill(0);
  for (let i = p - 1; i >= 0; i--) {
    if (R[i][i] < 1e-10) continue;
    let sum = qty[i];
    for (let j = i + 1; j < p; j++) sum -= R[i][j] * scaled[j];
    scaled[i] = sum / R[i][i];
  }
  return scaled.map((value, i) => value / norms[i]);
}

function takeColumns(A, idx) {
  return A.map((row) => idx.map((j) => row[j]));
}

export function stlsq(Theta, Y, threshold, maxIter = 12) {
  const nTargets = Y[0].length;
  const p = Theta[0].length;
  const columns = Array.from({ length: nTargets }, (_, t) => Y.map((row) => row[t]));
  let coef = columns.map((col) => lstsq(Theta, col));
  for (let iter = 0; iter < maxIter; iter++) {
    const next = Array.from({ length: nTargets }, () => new Array(p).fill(0));
    let same = true;
    for (let t = 0; t < nTargets; t++) {
      const idx = [];
      for (let j = 0; j < p; j++) if (Math.abs(coef[t][j]) >= threshold) idx.push(j);
      if (idx.length === 0) {
        for (let j = 0; j < p; j++) if (Math.abs(coef[t][j]) >= threshold) same = false;
        continue;
      }
      const fitted = lstsq(takeColumns(Theta, idx), columns[t]);
      for (let k = 0; k < idx.length; k++) next[t][idx[k]] = fitted[k];
      for (let j = 0; j < p; j++) {
        const before = Math.abs(coef[t][j]) >= threshold;
        const after = Math.abs(next[t][j]) >= threshold;
        if (before !== after) same = false;
      }
    }
    coef = next;
    if (same) break;
  }
  return coef;
}

export function libraryMatrix(samples, exps) {
  const rows = [];
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    let finite = true;
    for (let k = 0; k < x.length; k++) if (!Number.isFinite(x[k])) finite = false;
    if (!finite) continue;
    const row = new Array(exps.length);
    for (let j = 0; j < exps.length; j++) {
      let value = 1;
      const exp = exps[j];
      for (let k = 0; k < exp.length; k++) if (exp[k]) value *= x[k] ** exp[k];
      row[j] = value;
    }
    rows.push(row);
  }
  return rows;
}

export function alignTargets(samples, targets) {
  const rows = [];
  const ys = [];
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = targets[i];
    if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) continue;
    rows.push(x);
    ys.push(y);
  }
  return [rows, ys];
}

export function stridePairs(samples, targets, maxRows) {
  if (samples.length <= maxRows) return [samples, targets];
  const step = Math.ceil(samples.length / maxRows);
  const xs = [];
  const ys = [];
  for (let i = 0; i < samples.length; i += step) {
    xs.push(samples[i]);
    ys.push(targets[i]);
  }
  return [xs, ys];
}

export function polynomialField(coef, exps) {
  return function field(x) {
    const dim = coef.length;
    const out = new Array(dim).fill(0);
    for (let j = 0; j < exps.length; j++) {
      let value = 1;
      const exp = exps[j];
      for (let k = 0; k < exp.length; k++) if (exp[k]) value *= x[k] ** exp[k];
      for (let i = 0; i < dim; i++) out[i] += coef[i][j] * value;
    }
    return out;
  };
}

/**
 * SINDYc fit: build Θ(X, Υ) as a joint polynomial library on [state, control],
 * then STLSQ only on the state equations (same pattern as trainSINDYc / PySINDy u=).
 */
export function fitControlLibrary(states, controls, targets, degree, stateVars, controlVars, threshold) {
  const vars = stateVars.concat(controlVars);
  const samples = [];
  const ys = [];
  for (let i = 0; i < states.length; i++) {
    const x = states[i];
    const u = controls[i];
    const y = targets[i];
    if (!x || !y) continue;
    const uRow = typeof u === "number" ? [u] : u;
    if (x.some((v) => !Number.isFinite(v)) || y.some((v) => !Number.isFinite(v))) continue;
    if (uRow.some((v) => !Number.isFinite(v))) continue;
    samples.push(x.concat(uRow));
    ys.push(y);
  }
  const [xUse, yUse] = stridePairs(samples, ys, 2200);
  const exps = exponents(vars.length, degree);
  const names = exps.map((exp) => termName(exp, vars));
  const theta = libraryMatrix(xUse, exps);
  const coef = stlsq(theta, yUse, threshold);
  return { coef, names, exps, terms: countTerms(coef), stateDim: stateVars.length };
}

/** Field ẋ = Ξ Θ(x, u) from a SINDYc coefficient matrix. */
export function controlPolynomialField(coef, exps, stateDim) {
  return function field(x, u) {
    const uRow = typeof u === "number" ? [u] : u;
    const z = x.concat(uRow);
    const out = new Array(stateDim).fill(0);
    for (let j = 0; j < exps.length; j++) {
      let value = 1;
      const exp = exps[j];
      for (let k = 0; k < exp.length; k++) if (exp[k]) value *= z[k] ** exp[k];
      for (let i = 0; i < stateDim; i++) out[i] += coef[i][j] * value;
    }
    return out;
  };
}

export function fitColumns(samples, targets, columns, threshold) {
  const [xs, ys] = alignTargets(samples, targets);
  const [xUse, yUse] = stridePairs(xs, ys, 2200);
  const theta = xUse.map((x) => columns.map((c) => c.eval(x)));
  const coef = stlsq(theta, yUse, threshold);
  const names = columns.map((c) => c.name);
  return { coef, names, columns, terms: countTerms(coef) };
}

export function columnField(coef, columns) {
  return function field(x) {
    const dim = coef.length;
    const values = columns.map((c) => c.eval(x));
    const out = new Array(dim).fill(0);
    for (let j = 0; j < columns.length; j++) {
      for (let i = 0; i < dim; i++) out[i] += coef[i][j] * values[j];
    }
    return out;
  };
}

export function formatEquations(coef, names, lhs, tol = 5e-3) {
  return coef.map((row, i) => {
    const terms = [];
    row.forEach((value, j) => {
      if (Math.abs(value) >= tol) terms.push({ value, name: names[j] });
    });
    terms.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    const shown = terms.slice(0, 8);
    const pieces = shown.map((term, index) => {
      const sign = term.value < 0 ? "−" : index ? "+" : "";
      const mag = Math.abs(term.value).toFixed(3);
      const body = term.name === "1" ? mag : `${mag} ${term.name}`;
      return `${sign} ${body}`.trim();
    });
    const extra = terms.length - shown.length;
    const more = extra > 0 ? `   (+${extra} smaller terms)` : "";
    return `${lhs[i]} = ${pieces.length ? pieces.join(" ") : "0"}${more}`;
  });
}

export function countTerms(coef, tol = 5e-3) {
  let count = 0;
  coef.forEach((row) => row.forEach((value) => {
    if (Math.abs(value) >= tol) count += 1;
  }));
  return count;
}

export function lookup(coef, names, equation, term) {
  const column = names.indexOf(term);
  if (column < 0) return 0;
  return coef[equation][column] || 0;
}

export function noiseOn(matrix, std, rng) {
  if (std <= 0) return matrix;
  return matrix.map((row) => row.map((value) => value + std * gauss(rng)));
}

export function column(matrix, index) {
  return matrix.map((row) => row[index]);
}
