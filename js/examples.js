import {
  alignTargets,
  column,
  columnField,
  countTerms,
  differentiate,
  exponents,
  fitColumns,
  formatEquations,
  gauss,
  libraryMatrix,
  lookup,
  mulberry32,
  noiseOn,
  polynomialField,
  rk4,
  stlsq,
  stridePairs,
  termName,
} from "./math.js?v=2";
import { drawPaths, drawScatter, drawSeries } from "./plot.js";
import { playScene } from "./scene.js?v=5";

const INK = "#f4efe4";
const CLAY = "#e08a5a";
const TEAL = "#5dcec2";
const BLUE = "#8eb7e8";

function num(values, key) {
  return Number(values[key]);
}

function seedFrom(values) {
  const text = JSON.stringify(values);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function every(values, step) {
  if (step <= 1) return values;
  const out = [];
  for (let i = 0; i < values.length; i += step) out.push(values[i]);
  return out;
}

function trueLine(lhs, terms) {
  const pieces = [];
  terms.forEach(([value, name]) => {
    if (!value) return;
    const sign = value < 0 ? "−" : pieces.length ? "+" : "";
    const mag = Math.abs(value).toFixed(3);
    const body = name ? `${mag} ${name}` : mag;
    pieces.push(`${sign} ${body}`.trim());
  });
  return `${lhs} = ${pieces.length ? pieces.join(" ") : "0"}`;
}

function movingAverage(matrix, width) {
  if (width <= 1) return matrix;
  const half = Math.floor(width / 2);
  const n = matrix.length;
  const dim = matrix[0].length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const row = new Array(dim).fill(0);
    const start = Math.max(0, i - half);
    const end = Math.min(n - 1, i + half);
    const count = end - start + 1;
    for (let k = start; k <= end; k++) {
      for (let j = 0; j < dim; j++) row[j] += matrix[k][j];
    }
    for (let j = 0; j < dim; j++) row[j] /= count;
    out[i] = row;
  }
  return out;
}

function timeAxis(n, dt, step) {
  const out = [];
  for (let i = 0; i < n; i += step) out.push(i * dt);
  return out;
}

function insideLimit(row, limit) {
  return row.every((value) => Number.isFinite(value) && Math.abs(value) <= limit);
}

function boundedReplay(field, x0, dt, n, limit) {
  const full = rk4(field, x0, dt, n);
  if (full) return { traj: full, escaped: false };
  const traj = [x0.slice()];
  let x = x0.slice();
  let time = 0;
  const end = dt * (n - 1);
  while (time < end - 1e-12 && traj.length < n) {
    const remain = Math.min(dt, end - time);
    const step = rk4(field, x, remain, 2);
    if (step && insideLimit(step[1], limit)) {
      x = step[1];
      time += remain;
      traj.push(x.slice());
      continue;
    }
    let h = remain;
    let placed = false;
    for (let attempt = 0; attempt < 24; attempt++) {
      h *= 0.5;
      if (h < dt * 1e-8) break;
      const trial = rk4(field, x, h, 2);
      if (!trial || !insideLimit(trial[1], limit)) continue;
      x = trial[1];
      time += h;
      traj.push(x.slice());
      placed = true;
      break;
    }
    if (!placed) break;
  }
  return { traj: traj.length > 1 ? traj : null, escaped: true };
}

function fitLibrary(samples, targets, degree, vars, threshold) {
  const [xs, ys] = alignTargets(samples, targets);
  const [xUse, yUse] = stridePairs(xs, ys, 2200);
  const exps = exponents(vars.length, degree);
  const names = exps.map((exp) => termName(exp, vars));
  const theta = libraryMatrix(xUse, exps);
  const coef = stlsq(theta, yUse, threshold);
  return { coef, names, exps, terms: countTerms(coef) };
}

function slider(name, label, min, max, step, value) {
  return `<label>${label}<output></output>
    <input name="${name}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
  </label>`;
}

function sceneBlock(id, caption, reset) {
  const actions = reset ? `<span class="fig-actions"><button type="button" class="restart">Reset</button></span>` : "";
  return `<figure class="scene"><figcaption><span>${caption}</span>${actions}</figcaption><canvas id="${id}" class="scene"></canvas></figure>`;
}

export const examples = [
  {
    id: "oscillator",
    section: "4.1.1",
    title: "Damped oscillator",
    subtitle: "Linear terms, or the same coefficients on cubes",
    markup() {
      return `
      <section>
        <p class="section-label">Example 4.1.1 · Eq. (20)</p>
        <h2>Two-dimensional damped oscillator</h2>
        <p class="summary">The library runs through fifth-order polynomials either way. Sparse regression has to keep the linear pair, or the two cubic terms, and throw the rest away. The phase portrait is the check: the identified vector field is integrated from the same initial condition.</p>
        <form>
          ${slider("damping", "Damping ε", 0, 0.4, 0.01, 0.1)}
          ${slider("freq", "Coupling ω", 0.4, 4, 0.1, 2)}
          ${slider("degree", "Polynomial degree", 1, 5, 1, 5)}
          ${slider("threshold", "Threshold λ", 0.01, 0.3, 0.01, 0.05)}
          ${slider("noise", "State noise", 0, 0.15, 0.005, 0)}
        </form>
        ${sceneBlock("osc-scene", "In motion · linear and cubic", true)}
        <div class="split">
          <figure><figcaption>Linear system · x(t), y(t)</figcaption><canvas id="lin-time"></canvas></figure>
          <figure><figcaption>Linear system · phase portrait</figcaption><canvas id="lin-phase"></canvas></figure>
          <figure><figcaption>Cubic system · x(t), y(t)</figcaption><canvas id="cub-time"></canvas></figure>
          <figure><figcaption>Cubic system · phase portrait</figcaption><canvas id="cub-phase"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>Linear, identified</h3><pre class="eq" id="lin-eq"></pre></div>
          <div><h3>Linear, true</h3><pre class="eq" id="lin-true"></pre></div>
          <div><h3>Cubic, identified</h3><pre class="eq" id="cub-eq"></pre></div>
          <div><h3>Cubic, true</h3><pre class="eq" id="cub-true"></pre></div>
        </div>
        <p class="reading" id="reading"></p>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>x, data</li>
          <li><i style="background:${TEAL}"></i>y, data</li>
          <li><i class="dash"></i>identified model</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const eps = num(values, "damping");
      const w = num(values, "freq");
      const degree = num(values, "degree");
      const threshold = num(values, "threshold");
      const noise = num(values, "noise");
      const rng = mulberry32(seedFrom(values));
      const dt = 0.02;
      const n = 1400;
      const linear = (x) => [-eps * x[0] + w * x[1], -w * x[0] - eps * x[1]];
      const cubic = (x) => [-eps * x[0] ** 3 + w * x[1] ** 3, -w * x[0] ** 3 - eps * x[1] ** 3];
      const run = (field, x0) => {
        const clean = rk4(field, x0, dt, n);
        if (!clean) return null;
        const measured = noiseOn(clean, noise, rng);
        const deriv = differentiate(measured, dt).slice(2, -2);
        const states = measured.slice(2, -2);
        const fit = fitLibrary(states, deriv, degree, ["x", "y"], threshold);
        const model = polynomialField(fit.coef, fit.exps);
        const replay = rk4(model, x0, dt, n);
        return { clean, replay, fit, dt, n };
      };
      return {
        eps,
        w,
        degree,
        linear: run(linear, [2, 0]),
        cubic: run(cubic, [1, 0]),
      };
    },
    paint(root, result) {
      const panels = [];
      if (result.linear && result.linear.clean) {
        panels.push({ title: "linear", measured: result.linear.clean, replay: result.linear.replay });
      }
      if (result.cubic && result.cubic.clean) {
        panels.push({ title: "cubic", measured: result.cubic.clean, replay: result.cubic.replay });
      }
      playScene(root.querySelector("#osc-scene"), {
        kind: "pair",
        dt: 0.02,
        hold: true,
        token: result.linear && result.linear.clean,
        panels,
      });
      paintOscillator(root, "lin", result.linear, result);
      paintOscillator(root, "cub", result.cubic, result);
      const linTerms = result.linear ? result.linear.fit.terms : 0;
      const cubTerms = result.cubic ? result.cubic.fit.terms : 0;
      root.querySelector("#reading").textContent =
        `Both systems use ε = ${result.eps.toFixed(2)} and ω = ${result.w.toFixed(1)} inside a degree-${result.degree} polynomial library. ` +
        `The linear fit kept ${linTerms} terms; the cubic fit kept ${cubTerms}. ` +
        `Four terms is the paper's result (two per equation). A higher threshold deletes the damping. ` +
        `State noise, then a finite difference, is what makes extra terms appear.`;
    },
  },
  {
    id: "linear3",
    section: "4.1.2",
    title: "Three-dimensional linear system",
    subtitle: "Correct at degree 2–3, degenerate at degree 4–5",
    markup() {
      return `
      <section>
        <p class="section-label">Example 4.1.2 · Eq. (21)</p>
        <h2>Three-dimensional linear system</h2>
        <p class="summary">A spiral in x and y, plus an independent decay in z. Polynomials through degree 4 still leave the first regression sparse. At degree 5 that regression does not: powers of decaying exponentials can imitate one another, and the coefficients blow up before the threshold pulls them back.</p>
        <form>
          ${slider("eps", "In-plane damping", 0, 0.4, 0.01, 0.1)}
          ${slider("freq", "In-plane coupling", 0.4, 4, 0.1, 2)}
          ${slider("decay", "z decay", 0.05, 1, 0.05, 0.3)}
          ${slider("degree", "Polynomial degree", 1, 5, 1, 3)}
          ${slider("threshold", "Threshold λ", 0.01, 0.4, 0.01, 0.05)}
        </form>
        ${sceneBlock("lin3-scene", "In motion · spiral in x–y, bar is z", true)}
        <div class="split">
          <figure><figcaption>States and identified replay</figcaption><canvas id="lin3-time"></canvas></figure>
          <figure><figcaption>x–y plane</figcaption><canvas id="lin3-phase"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>Identified</h3><pre class="eq" id="eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="true-eq"></pre></div>
        </div>
        <p class="reading" id="reading"></p>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>x</li>
          <li><i style="background:${TEAL}"></i>y</li>
          <li><i style="background:${BLUE}"></i>z</li>
          <li><i class="dash"></i>identified</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const eps = num(values, "eps");
      const w = num(values, "freq");
      const decay = num(values, "decay");
      const degree = num(values, "degree");
      const threshold = num(values, "threshold");
      const field = (x) => [-eps * x[0] + w * x[1], -w * x[0] - eps * x[1], -decay * x[2]];
      const dt = 0.02;
      const n = 1600;
      const clean = rk4(field, [2, 0, 1], dt, n);
      const deriv = differentiate(clean, dt).slice(2, -2);
      const states = clean.slice(2, -2);
      const fit = fitLibrary(states, deriv, degree, ["x", "y", "z"], threshold);
      const dense = fitLibrary(states, deriv, degree, ["x", "y", "z"], 0);
      const replayed = boundedReplay(polynomialField(fit.coef, fit.exps), [2, 0, 1], dt, n, 8);
      return {
        clean,
        replay: replayed.traj,
        replayEscaped: replayed.escaped,
        fit,
        dt,
        n,
        degree,
        eps,
        w,
        decay,
        denseTerms: dense.terms,
      };
    },
    paint(root, result) {
      playScene(root.querySelector("#lin3-scene"), {
        kind: "point-z",
        dt: result.dt,
        hold: true,
        token: result.clean,
        measured: result.clean,
        replay: result.replay,
      });
      const step = 2;
      const t = timeAxis(result.n, result.dt, step);
      const replayT = result.replay ? timeAxis(result.replay.length, result.dt, step) : null;
      const series = [];
      ["x", "y", "z"].forEach((name, index) => {
        const color = [CLAY, TEAL, BLUE][index];
        series.push({
          name: `${name}, measured`,
          x: t,
          y: every(column(result.clean, index), step),
          color,
        });
        if (result.replay) {
          series.push({
            name: `${name}, identified`,
            x: replayT,
            y: every(column(result.replay, index), step),
            color: INK,
            dash: [5, 4],
          });
        }
      });
      drawSeries(root.querySelector("#lin3-time"), { series, xLabel: "t", yLabel: "state" });
      drawPaths(root.querySelector("#lin3-phase"), {
        paths: [
          { name: "measured, x–y", x: every(column(result.clean, 0), step), y: every(column(result.clean, 1), step), color: CLAY },
          result.replay && {
            name: "identified replay",
            x: every(column(result.replay, 0), step),
            y: every(column(result.replay, 1), step),
            color: INK,
            dash: [5, 4],
          },
        ].filter(Boolean),
        xLabel: "x",
        yLabel: "y",
      });
      root.querySelector("#eq").textContent = formatEquations(result.fit.coef, result.fit.names, ["x'", "y'", "z'"]).join("\n");
      root.querySelector("#true-eq").textContent = [
        trueLine("x'", [[-result.eps, "x"], [result.w, "y"]]),
        trueLine("y'", [[-result.w, "x"], [-result.eps, "y"]]),
        trueLine("z'", [[-result.decay, "z"]]),
      ].join("\n");
      const degenerate = result.denseTerms > 12;
      const escaped = result.replayEscaped
        ? ` The dashed replay stops where a component passes 8. Extra polynomial terms make that model unstable, so the trajectory leaves the measured range. Stopping there keeps the measured states on scale.`
        : "";
      const kept = `Thresholding keeps ${result.fit.terms} terms.`;
      root.querySelector("#reading").textContent = (degenerate
        ? `Before thresholding, degree ${result.degree} spreads this linear system across ${result.denseTerms} coefficients, some of them huge. Powers of e^{λt} can imitate one another, which is the degeneracy in §4.1.2. The paper saw the algorithm diverge at orders 4 and 5. ${kept}`
        : `Degree ${result.degree}: the first regression is already sparse, ${result.denseTerms} terms, and ${kept.charAt(0).toLowerCase()}${kept.slice(1)} The z equation should be just −${result.decay.toFixed(2)} z, decoupled from the spiral. Raise the degree to 5 to see the exponential degeneracy.`) + escaped;
    },
  },
  {
    id: "lorenz",
    section: "4.2",
    title: "Lorenz system",
    subtitle: "The attractor, not the single trajectory",
    markup() {
      return `
      <section>
        <p class="section-label">Example 4.2 · Eq. (22)</p>
        <h2>Lorenz system</h2>
        <p class="summary">Seven terms hide inside a polynomial library. With σ = 10, β = 8/3, ρ = 28 and the initial state (−8, 7, 27), the fit recovers them. Chaos makes the replay leave the measured trajectory even when the equation is right. The attractor in the x–z plane is the comparison that matters. Noise here is added to the derivatives, as in the paper.</p>
        <form>
          ${slider("sigma", "σ", 1, 20, 0.5, 10)}
          ${slider("rho", "ρ", 1, 40, 0.5, 28)}
          ${slider("beta", "β", 0.5, 4, 0.001, 2.667)}
          ${slider("noise", "Derivative noise η", 0, 3, 0.05, 0)}
          ${slider("threshold", "Threshold λ", 0.05, 2, 0.05, 0.5)}
          ${slider("degree", "Polynomial degree", 2, 5, 1, 5)}
        </form>
        ${sceneBlock("lz-scene", "In motion · particle on the attractor")}
        <div class="split">
          <figure><figcaption>Attractor, x–z</figcaption><canvas id="lz-attr"></canvas></figure>
          <figure><figcaption>x(t) and y(t), first 20 time units</figcaption><canvas id="lz-time"></canvas></figure>
          <figure><figcaption>Pointwise distance, data vs replay</figcaption><canvas id="lz-err"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>Identified</h3><pre class="eq" id="eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="lz-true"></pre></div>
        </div>
        <p class="reading" id="reading"></p>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>measured</li>
          <li><i class="dash"></i>replay of the identified system</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const sigma = num(values, "sigma");
      const rho = num(values, "rho");
      const beta = num(values, "beta");
      const noise = num(values, "noise");
      const threshold = num(values, "threshold");
      const degree = num(values, "degree");
      const rng = mulberry32(seedFrom(values));
      const field = (x) => [sigma * (x[1] - x[0]), x[0] * (rho - x[2]) - x[1], x[0] * x[1] - beta * x[2]];
      const dt = 0.005;
      const n = 4000;
      const clean = rk4(field, [-8, 7, 27], dt, n);
      const deriv = noiseOn(differentiate(clean, dt), noise, rng).slice(4, -4);
      const states = clean.slice(4, -4);
      const fit = fitLibrary(states, deriv, degree, ["x", "y", "z"], threshold);
      const replay = rk4(polynomialField(fit.coef, fit.exps), [-8, 7, 27], dt, n);
      return { clean, replay, fit, dt, n, sigma, rho, beta, noise, threshold };
    },
    paint(root, result) {
      playScene(root.querySelector("#lz-scene"), {
        kind: "point",
        x: 0,
        y: 2,
        dt: result.dt,
        speed: 3,
        token: result.clean,
        measured: result.clean,
        replay: result.replay,
      });
      const step = 4;
      const data = result.clean;
      drawPaths(root.querySelector("#lz-attr"), {
        paths: [
          { name: "measured attractor", x: every(column(data, 0), step), y: every(column(data, 2), step), color: CLAY },
          result.replay && {
            name: "identified replay",
            x: every(column(result.replay, 0), step),
            y: every(column(result.replay, 2), step),
            color: INK,
            dash: [4, 3],
          },
        ].filter(Boolean),
        xLabel: "x",
        yLabel: "z",
      });
      const t = timeAxis(result.n, result.dt, step);
      const series = [
        { name: "x, measured", x: t, y: every(column(data, 0), step), color: CLAY },
        { name: "y, measured", x: t, y: every(column(data, 1), step), color: TEAL },
      ];
      if (result.replay) {
        series.push(
          { name: "x, identified", x: t, y: every(column(result.replay, 0), step), color: INK, dash: [4, 3] },
          { name: "y, identified", x: t, y: every(column(result.replay, 1), step), color: INK, dash: [1, 3] },
        );
      }
      drawSeries(root.querySelector("#lz-time"), { series, xLabel: "t", yLabel: "x, y" });
      const errX = [];
      const errY = [];
      const limit = Math.min(data.length, result.replay ? result.replay.length : 0);
      for (let i = 0; i < limit; i += step) {
        const dx = data[i][0] - result.replay[i][0];
        const dy = data[i][1] - result.replay[i][1];
        const dz = data[i][2] - result.replay[i][2];
        errX.push(i * result.dt);
        errY.push(Math.sqrt(dx * dx + dy * dy + dz * dz));
      }
      drawSeries(root.querySelector("#lz-err"), {
        series: errX.length ? [{ name: "distance, data vs replay", x: errX, y: errY, color: CLAY }] : [],
        xLabel: "t",
        yLabel: "distance",
        logY: true,
      });
      root.querySelector("#eq").textContent = formatEquations(result.fit.coef, result.fit.names, ["x'", "y'", "z'"]).join("\n");
      root.querySelector("#lz-true").textContent = [
        trueLine("x'", [[-result.sigma, "x"], [result.sigma, "y"]]),
        trueLine("y'", [[result.rho, "x"], [-1, "y"], [-1, "xz"]]),
        trueLine("z'", [[1, "xy"], [-result.beta, "z"]]),
      ].join("\n");
      const names = result.fit.names;
      const coef = result.fit.coef;
      const got = [
        lookup(coef, names, 0, "x"),
        lookup(coef, names, 0, "y"),
        lookup(coef, names, 1, "x"),
        lookup(coef, names, 1, "xz"),
        lookup(coef, names, 2, "xy"),
        lookup(coef, names, 2, "z"),
      ];
      const truth = [-result.sigma, result.sigma, result.rho, -1, 1, -result.beta];
      let nume = 0;
      let den = 0;
      for (let i = 0; i < truth.length; i++) {
        nume += (got[i] - truth[i]) ** 2;
        den += truth[i] ** 2;
      }
      const rel = Math.sqrt(nume / den);
      root.querySelector("#reading").textContent =
        `${result.fit.terms} terms survived λ = ${result.threshold.toFixed(2)}. ` +
        `Relative error on the six Lorenz coefficients is ${(100 * rel).toFixed(2)}%. ` +
        `Table 4, at η = 1, is still essentially exact, and the clean fit in the paper is within about 0.03% on a longer record (t from 0 to 100, Δt = 0.001). ` +
        `This page uses t from 0 to 20 and Δt = 0.005. The distance curve grows even when those seven terms are right: that is Figure 6, a positive Lyapunov exponent, not a failed equation. ` +
        `Figure 4 keeps the attractor out to η = 10. The structure here breaks when λ deletes a real term.`;
    },
  },
  {
    id: "cylinder",
    section: "4.3",
    title: "Cylinder wake",
    subtitle: "Quadratic mean field, or a cubic model if the transient is withheld",
    markup() {
      return `
      <section>
        <p class="section-label">Example 4.3 · Eq. (24)</p>
        <h2>Vortex shedding behind a cylinder</h2>
        <p class="summary">The Navier–Stokes simulation lives in hundreds of thousands of grid points. POD plus a shift mode reduces it to three coordinates. Those coordinates obey a quadratic mean-field model. If the training trajectories never leave the slow manifold z = x² + y², the same motion looks like a cubic Hopf oscillator in x and y, and the shift mode disappears.</p>
        <form>
          ${slider("mu", "Growth μ", -0.2, 0.4, 0.01, 0.15)}
          ${slider("omega", "Frequency ω", 0.2, 3, 0.1, 1)}
          ${slider("A", "Shift coupling A", -2, 0.5, 0.05, -1)}
          ${slider("lambda", "Manifold rate λ", 0.5, 20, 0.5, 8)}
          ${slider("threshold", "Threshold λ_sparse", 0.01, 0.4, 0.01, 0.08)}
          <fieldset>
            <legend>Training data</legend>
            <label class="choice"><input type="radio" name="mode" value="off" checked> Include the transient off the manifold</label>
            <label class="choice"><input type="radio" name="mode" value="on"> Limit cycle only</label>
          </fieldset>
        </form>
        ${sceneBlock("cy-scene", "In motion · cylinder and wake")}
        <div class="split">
          <figure><figcaption>x–y</figcaption><canvas id="cy-phase"></canvas></figure>
          <figure><figcaption>Shift mode against the parabola z = x² + y²</figcaption><canvas id="cy-manifold"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>Identified</h3><pre class="eq" id="eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="true-eq"></pre></div>
        </div>
        <p class="reading" id="reading"></p>
      </section>`;
    },
    compute(values) {
      const p = {
        mu: num(values, "mu"),
        w: num(values, "omega"),
        A: num(values, "A"),
        lam: num(values, "lambda"),
      };
      const threshold = num(values, "threshold");
      const onCycle = values.mode === "on";
      const field = (x) => [
        p.mu * x[0] - p.w * x[1] + p.A * x[0] * x[2],
        p.w * x[0] + p.mu * x[1] + p.A * x[1] * x[2],
        -p.lam * (x[2] - x[0] ** 2 - x[1] ** 2),
      ];
      const dt = 0.015;
      const n = 1600;
      const ics = onCycle
        ? [0.25, 0.4, 0.55].map((amp) => [amp, 0, amp * amp])
        : [[0.05, 0, 1.2], [0.3, 0.1, 0], [-0.2, 0.1, 0.9]];
      const drop = onCycle ? 500 : 2;
      const shown = [];
      const states = [];
      const derivs = [];
      ics.forEach((ic) => {
        const traj = rk4(field, ic, dt, n);
        if (!traj) return;
        shown.push(traj);
        const deriv = differentiate(traj, dt);
        for (let i = drop; i < n - 2; i++) {
          states.push(onCycle ? [traj[i][0], traj[i][1]] : traj[i]);
          derivs.push(onCycle ? [deriv[i][0], deriv[i][1]] : deriv[i]);
        }
      });
      const vars = onCycle ? ["x", "y"] : ["x", "y", "z"];
      const lhs = onCycle ? ["x'", "y'"] : ["x'", "y'", "z'"];
      const fit = fitLibrary(states, derivs, 3, vars, threshold);
      let manifold = 0;
      let count = 0;
      shown.forEach((traj) => {
        for (let i = drop; i < traj.length; i += 5) {
          const r2 = traj[i][0] ** 2 + traj[i][1] ** 2;
          manifold += (traj[i][2] - r2) ** 2;
          count += 1;
        }
      });
      return { shown, fit, lhs, onCycle, p, manifold: Math.sqrt(manifold / Math.max(count, 1)), drop };
    },
    paint(root, result) {
      const traj = result.shown[0];
      let replay = null;
      if (traj && result.fit) {
        const model = polynomialField(result.fit.coef, result.fit.exps);
        const ic = result.onCycle ? [traj[0][0], traj[0][1]] : traj[0].slice();
        replay = rk4((state) => {
          const d = model(state);
          return result.onCycle ? d.slice(0, 2) : d;
        }, ic, 0.015, traj.length);
      }
      playScene(root.querySelector("#cy-scene"), {
        kind: "cylinder",
        dt: 0.015,
        speed: 1.5,
        token: traj,
        measured: traj,
        replay,
      });
      const paths = [];
      const manifoldPts = { x: [], y: [] };
      result.shown.forEach((traj, index) => {
        const step = 3;
        const start = result.onCycle ? result.drop : 0;
        paths.push({
          name: `trajectory ${index + 1}`,
          x: every(column(traj.slice(start), 0), step),
          y: every(column(traj.slice(start), 1), step),
          color: [CLAY, TEAL, BLUE][index % 3],
        });
        for (let i = 0; i < traj.length; i += 4) {
          manifoldPts.x.push(traj[i][0] ** 2 + traj[i][1] ** 2);
          manifoldPts.y.push(traj[i][2]);
        }
      });
      drawPaths(root.querySelector("#cy-phase"), { paths, xLabel: "x", yLabel: "y" });
      const rMax = Math.max(0.2, ...manifoldPts.x);
      drawPaths(root.querySelector("#cy-manifold"), {
        paths: [{ name: "samples of z", x: manifoldPts.x, y: manifoldPts.y, color: CLAY, width: 1.3 }],
        guide: {
          name: "slow manifold z = x² + y²",
          color: TEAL,
          points: [[0, 0], [rMax, rMax]],
        },
        xLabel: "x² + y²",
        yLabel: "z",
      });
      root.querySelector("#eq").textContent = formatEquations(result.fit.coef, result.fit.names, result.lhs).join("\n");
      const { mu, w, A, lam } = result.p;
      root.querySelector("#true-eq").textContent = [
        trueLine("x'", [[mu, "x"], [-w, "y"], [A, "xz"]]),
        trueLine("y'", [[w, "x"], [mu, "y"], [A, "yz"]]),
        trueLine("z'", [[lam, "x²"], [lam, "y²"], [-lam, "z"]]),
      ].join("\n");
      const radius = result.p.A < 0 && result.p.mu > 0 ? Math.sqrt(-result.p.mu / result.p.A) : 0;
      root.querySelector("#reading").textContent = result.onCycle
        ? `Only the limit cycle was used, so z was not a free coordinate. The fit is a model in x and y. On z = x² + y² the quadratic coupling A x z is the same signal as A x (x² + y²), a cubic Hopf term. Manifold residual during this window is ${result.manifold.toExponential(2)}. The paper's failure mode is this one: without the transient, the shift mode is invisible.`
        : `Trajectories start off z = x² + y² and fall onto it at rate λ = ${result.p.lam.toFixed(1)}. The identified model should keep the quadratic products x z and y z, and the z equation should pull toward the parabola. ` +
          (radius
            ? `With μ > 0 and A < 0 the shedding amplitude settles near r = ${radius.toFixed(2)}.`
            : `With this sign of μ and A there is no stable shedding cycle: the origin is attracting, or the amplitude runs away.`);
    },
  },
  {
    id: "logistic",
    section: "4.4.1",
    title: "Logistic map",
    subtitle: "One sparse map, ten values of μ, the whole cascade",
    markup() {
      return `
      <section>
        <p class="section-label">Example 4.4.1 · Eq. (26)</p>
        <h2>Logistic map</h2>
        <p class="summary">The update is x ↦ μ x (1 − x), plus Gaussian forcing of magnitude 0.025 in the paper. Training uses the ten parameter values marked in red on the diagram: 2.5, 2.75, 3, 3.25, 3.5, 3.75, 3.8, 3.85, 3.9, 3.95. The fit is not a separate model at each μ. μ is a coordinate, with μ ↦ μ, and the library has to pick μ x and −μ x².</p>
        <form>
          ${slider("noise", "Forcing magnitude", 0, 0.08, 0.005, 0.025)}
          ${slider("threshold", "Threshold λ", 0.01, 0.5, 0.01, 0.2)}
        </form>
        ${sceneBlock("lg-scene", "In motion · population at μ = 3.8")}
        <div class="split">
          <figure><figcaption>Training samples, full range. Red lines are the ten μ values.</figcaption><canvas id="lg-full"></canvas></figure>
          <figure><figcaption>Identified map, iterated with no forcing</figcaption><canvas id="lg-model"></canvas></figure>
          <figure><figcaption>Zoom, μ from 3.45 to 3.95</figcaption><canvas id="lg-zoom"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>Identified</h3><pre class="eq" id="eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="true-eq"></pre></div>
        </div>
        <p class="reading" id="reading"></p>
      </section>`;
    },
    compute(values) {
      const noise = num(values, "noise");
      const threshold = num(values, "threshold");
      const mus = [2.5, 2.75, 3, 3.25, 3.5, 3.75, 3.8, 3.85, 3.9, 3.95];
      const rng = mulberry32(seedFrom(values));
      const samples = [];
      const targets = [];
      mus.forEach((mu) => {
        let x = 0.4;
        for (let k = 0; k < 30; k++) x = mu * x * (1 - x);
        for (let k = 0; k < 80; k++) {
          const forced = mu * x * (1 - x) + noise * gauss(rng);
          samples.push([x, mu]);
          targets.push([forced, mu]);
          x = Math.min(1.4, Math.max(-0.2, forced));
        }
      });
      const fit = fitLibrary(samples, targets, 3, ["x", "μ"], threshold);
      const field = polynomialField(fit.coef, fit.exps);
      const map = (x, mu) => field([x, mu])[0];
      const coefMuX = lookup(fit.coef, fit.names, 0, "xμ");
      const coefMuX2 = lookup(fit.coef, fit.names, 0, "x²μ");
      return { mus, noise, fit, map, coefMuX, coefMuX2 };
    },
    paint(root, result) {
      const mu = 3.8;
      const iterate = (step) => {
        const values = [];
        let x = 0.4;
        for (let k = 0; k < 24; k += 1) x = step(x, mu);
        for (let k = 0; k < 64; k += 1) {
          if (!Number.isFinite(x)) break;
          values.push(x);
          x = step(x, mu);
        }
        return values;
      };
      const trueOrbit = iterate((x, m) => m * x * (1 - x));
      const modelOrbit = iterate(result.map);
      playScene(root.querySelector("#lg-scene"), {
        kind: "beads",
        dt: 0.15,
        token: result.fit,
        tracks: [
          { name: "true", values: trueOrbit, color: CLAY },
          { name: "identified", values: modelOrbit, color: INK },
        ],
      });
      const truth = collectBifurcation((x, mu) => mu * x * (1 - x), 1.5, 3.98, 180);
      const model = collectBifurcation(result.map, 1.5, 3.98, 180);
      const zoomTruth = truth.filter((point) => point[1] >= 3.45);
      const zoomModel = model.filter((point) => point[1] >= 3.45);
      drawScatter(root.querySelector("#lg-full"), {
        clouds: [{ name: "true map", points: truth, color: "rgba(243, 239, 230, 0.9)", size: 1.5 }],
        vlines: [],
        hlines: result.mus,
        xLabel: "x",
        yLabel: "μ",
        xRange: [-0.05, 1.05],
        yRange: [1.4, 4.05],
      });
      drawScatter(root.querySelector("#lg-model"), {
        clouds: [{ name: "identified map", points: model, color: CLAY, size: 1.5 }],
        xLabel: "x",
        yLabel: "μ",
        xRange: [-0.05, 1.05],
        yRange: [1.4, 4.05],
      });
      drawScatter(root.querySelector("#lg-zoom"), {
        clouds: [
          { name: "true map", points: zoomTruth, color: "rgba(243, 239, 230, 0.45)", size: 1.7 },
          { name: "identified map", points: zoomModel, color: CLAY, size: 1.7 },
        ],
        xLabel: "x",
        yLabel: "μ",
        xRange: [-0.05, 1.05],
        yRange: [3.4, 4],
      });
      root.querySelector("#eq").textContent = formatEquations(result.fit.coef, result.fit.names, ["x₊", "μ₊"]).join("\n");
      root.querySelector("#true-eq").textContent = [
        trueLine("x₊", [[1, "xμ"], [-1, "x²μ"]]),
        trueLine("μ₊", [[1, "μ"]]),
      ].join("\n");
      root.querySelector("#reading").textContent =
        `Forcing magnitude is ${result.noise.toFixed(3)} (the paper uses 0.025). ` +
        `The coefficient of μ x is ${result.coefMuX.toFixed(3)} and of μ x² is ${result.coefMuX2.toFixed(3)}. ` +
        `The map is μ x − μ x², so those should be near +1 and −1. Table 6 reports 0.9993 and −0.9989. ` +
        `Across only ten values of μ, the column x is nearly a multiple of μ x, so a threshold near 0.05 lets that collinear leftover stay. λ = 0.2 removes it and the refit lands on Table 6. ` +
        `The middle diagram is that map with the forcing turned off. ` +
        `If λ climbs far enough to delete μ x², the period-doubling cascade collapses.`;
    },
  },
  {
    id: "hopf",
    section: "4.4.2",
    title: "Hopf normal form",
    subtitle: "Several values of μ, one parameterized equation",
    markup() {
      return `
      <section>
        <p class="section-label">Example 4.4.2 · Eq. (27) and Table 7</p>
        <h2>Hopf normal form</h2>
        <p class="summary">For μ &lt; 0 the origin is attracting. For μ &gt; 0 a stable cycle appears, with radius √(μ / A). Training follows the paper's picture: trajectories that start outside the cycle, and trajectories that start inside it, at μ = −0.2, 0, 0.2, 0.4, 0.6. The signs match Table 7 and pysindy.utils.odes.hopf: ẋ carries −ω y, and ẏ carries +ω x.</p>
        <form>
          ${slider("omega", "Frequency ω", 0.2, 3, 0.1, 1)}
          ${slider("A", "Saturation A", 0.2, 2, 0.05, 1)}
          ${slider("noise", "State noise", 0, 0.08, 0.005, 0.02)}
          ${slider("threshold", "Threshold λ", 0.01, 0.4, 0.01, 0.1)}
        </form>
        ${sceneBlock("hp-scene", "In motion · μ = 0.4")}
        <div class="hopf-row" id="hopf-row"></div>
        <div class="split">
          <figure><figcaption>Measured cycle radius against √(μ / A)</figcaption><canvas id="hp-radius"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>Identified</h3><pre class="eq" id="eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="true-eq"></pre></div>
        </div>
        <p class="reading" id="reading"></p>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>started outside</li>
          <li><i style="background:${TEAL}"></i>started inside</li>
          <li><i class="dash"></i>identified model</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const w = num(values, "omega");
      const A = num(values, "A");
      const noise = num(values, "noise");
      const threshold = num(values, "threshold");
      const rng = mulberry32(seedFrom(values));
      const mus = [-0.2, 0, 0.2, 0.4, 0.6];
      const dt = 0.02;
      const n = 900;
      const samples = [];
      const derivs = [];
      const portraits = [];
      const field = (mu) => (x) => {
        const r2 = x[0] ** 2 + x[1] ** 2;
        return [mu * x[0] - w * x[1] - A * x[0] * r2, w * x[0] + mu * x[1] - A * x[1] * r2];
      };
      mus.forEach((mu) => {
        const starts = [[1.3, 0]];
        if (mu > 0) starts.push([0.15, 0]);
        const paths = [];
        starts.forEach((ic) => {
          const clean = rk4(field(mu), ic, dt, n);
          if (!clean) return;
          const measured = noiseOn(clean, noise, rng);
          const denoised = movingAverage(measured, noise > 0 ? 11 : 1);
          const deriv = differentiate(denoised, dt);
          for (let i = 8; i < n - 8; i += 2) {
            samples.push([denoised[i][0], denoised[i][1], mu]);
            derivs.push([deriv[i][0], deriv[i][1], 0]);
          }
          paths.push(measured);
        });
        portraits.push({ mu, paths });
      });
      const fit = fitLibrary(samples, derivs, 3, ["x", "y", "μ"], threshold);
      const modelField = polynomialField(fit.coef, fit.exps);
      portraits.forEach((portrait) => {
        portrait.replays = portrait.paths.map((path) =>
          rk4((x) => modelField([x[0], x[1], portrait.mu]).slice(0, 2), path[0], dt, n),
        );
      });
      const coefX = lookup(fit.coef, fit.names, 0, "x³");
      const coefY = lookup(fit.coef, fit.names, 1, "y³");
      return { w, A, noise, fit, portraits, coefX, coefY };
    },
    paint(root, result) {
      const portrait = result.portraits.find((item) => item.mu === 0.4) || result.portraits[0];
      playScene(root.querySelector("#hp-scene"), {
        kind: "point",
        dt: 0.02,
        fixed: [-1.8, 1.8, -1.8, 1.8],
        token: portrait && portrait.paths[0],
        measured: portrait && portrait.paths[0],
        replay: portrait && portrait.replays && portrait.replays[0],
      });
      const row = root.querySelector("#hopf-row");
      row.innerHTML = result.portraits
        .map((portrait) => `<figure><figcaption>μ = ${portrait.mu.toFixed(1)}</figcaption><canvas></canvas></figure>`)
        .join("");
      const canvases = row.querySelectorAll("canvas");
      const radii = { mu: [], measured: [], theory: [] };
      result.portraits.forEach((portrait, index) => {
        const paths = [];
        portrait.paths.forEach((path, which) => {
          paths.push({
            name: which === 0 ? "started outside" : "started inside",
            x: every(column(path, 0), 2),
            y: every(column(path, 1), 2),
            color: which === 0 ? CLAY : TEAL,
          });
          const replay = portrait.replays[which];
          if (replay) {
            paths.push({
              name: which === 0 ? "identified, from outside" : "identified, from inside",
              x: every(column(replay, 0), 2),
              y: every(column(replay, 1), 2),
              color: INK,
              dash: [4, 3],
            });
          }
        });
        drawPaths(canvases[index], { paths, xLabel: "x", yLabel: "y" });
        const last = portrait.paths[0][portrait.paths[0].length - 1];
        radii.mu.push(portrait.mu);
        radii.measured.push(Math.hypot(last[0], last[1]));
        radii.theory.push(portrait.mu > 0 ? Math.sqrt(portrait.mu / result.A) : 0);
      });
      drawSeries(root.querySelector("#hp-radius"), {
        series: [
          { name: "√(μ / A)", x: radii.mu, y: radii.theory, color: TEAL },
          { name: "measured radius", x: radii.mu, y: radii.measured, color: CLAY, dash: [4, 3] },
        ],
        xLabel: "μ",
        yLabel: "radius",
      });
      root.querySelector("#eq").textContent = formatEquations(result.fit.coef, result.fit.names, ["x'", "y'", "μ'"]).join("\n");
      root.querySelector("#true-eq").textContent = [
        trueLine("x'", [[1, "xμ"], [-result.w, "y"], [-result.A, "x³"], [-result.A, "xy²"]]),
        trueLine("y'", [[result.w, "x"], [1, "yμ"], [-result.A, "x²y"], [-result.A, "y³"]]),
        trueLine("μ'", []),
      ].join("\n");
      const cubicMiss = Math.abs(result.coefX + result.A) / result.A;
      root.querySelector("#reading").textContent =
        `ω = ${result.w.toFixed(1)}, A = ${result.A.toFixed(2)}, state noise ${result.noise.toFixed(3)}. ` +
        `The cubic coefficient on x³ is ${result.coefX.toFixed(3)}; the normal form wants −A = ${(-result.A).toFixed(3)}. ` +
        `Relative miss on that cubic term: ${(100 * cubicMiss).toFixed(1)}%. ` +
        `Table 7 keeps the same terms and misses the cubic coefficients by almost 8%, after a total-variation derivative. ` +
        `A short moving average stands in for that derivative here. More noise, or a higher threshold, removes the saturation and leaves a linear spiral. ` +
        `Teal is √(μ / A). Clay is the radius actually reached by the outer training trajectory.`;
    },
  },
  {
    id: "pendulum",
    section: "Fourier",
    title: "Pendulum",
    subtitle: "A sine in the library, or a polynomial imitating it",
    markup() {
      return `
      <section>
        <p class="section-label">Fourier library</p>
        <h2>Pendulum</h2>
        <p class="summary">The state is the angle and its velocity: θ̇ = ω and ω̇ = −(g/L) sin θ. Polynomials can only imitate that sine. The other library keeps the linear columns and adds sines and cosines of θ and ω. The phase portrait replays the identified field from the same initial angle.</p>
        <form>
          ${slider("grav", "g/L", 0.2, 3, 0.1, 1)}
          ${slider("amp", "Initial angle", 0.4, 3, 0.1, 2.4)}
          ${slider("degree", "Polynomial degree", 1, 5, 1, 5)}
          ${slider("freq", "Fourier frequencies", 1, 3, 1, 1)}
          ${slider("threshold", "Threshold λ", 0.02, 0.8, 0.02, 0.2)}
          ${slider("noise", "State noise", 0, 0.05, 0.005, 0)}
          <fieldset>
            <legend>Library</legend>
            <label class="choice"><input type="radio" name="library" value="poly" checked> Polynomials only</label>
            <label class="choice"><input type="radio" name="library" value="fourier"> Linear terms plus sines and cosines</label>
          </fieldset>
        </form>
        ${sceneBlock("pd-scene", "In motion · the pendulum")}
        <div class="split">
          <figure><figcaption>θ(t) and ω(t)</figcaption><canvas id="pd-time"></canvas></figure>
          <figure><figcaption>Phase portrait</figcaption><canvas id="pd-phase"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>Identified</h3><pre class="eq" id="pd-eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="pd-true"></pre></div>
        </div>
        <p class="reading" id="reading"></p>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>θ, data</li>
          <li><i style="background:${TEAL}"></i>ω, data</li>
          <li><i class="dash"></i>identified model</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const grav = num(values, "grav");
      const amp = num(values, "amp");
      const degree = num(values, "degree");
      const freq = num(values, "freq");
      const threshold = num(values, "threshold");
      const noise = num(values, "noise");
      const fourier = values.library === "fourier";
      const rng = mulberry32(seedFrom(values));
      const dt = 0.02;
      const n = 1000;
      const x0 = [amp, 0];
      const clean = rk4((x) => [x[1], -grav * Math.sin(x[0])], x0, dt, n);
      if (!clean) return { clean: null, fourier, grav, degree, freq };
      const smoothed = movingAverage(noiseOn(clean, noise, rng), noise > 0 ? 11 : 1);
      const deriv = differentiate(smoothed, dt).slice(2, -2);
      const states = smoothed.slice(2, -2);
      const columns = fourier ? fourierColumns(freq) : null;
      const fit = fourier
        ? fitColumns(states, deriv, columns, threshold)
        : fitLibrary(states, deriv, degree, ["θ", "ω"], threshold);
      const model = fourier ? columnField(fit.coef, fit.columns) : polynomialField(fit.coef, fit.exps);
      const replay = rk4(model, x0, dt, n);
      return { clean, replay, fit, dt, n, fourier, grav, degree, freq, threshold };
    },
    paint(root, result) {
      const eq = root.querySelector("#pd-eq");
      const reading = root.querySelector("#reading");
      const truth = root.querySelector("#pd-true");
      if (!result.clean) {
        eq.textContent = "Integration left the finite range.";
        truth.textContent = "";
        reading.textContent = "The trajectory left the finite range, so there is no fit.";
        return;
      }
      playScene(root.querySelector("#pd-scene"), {
        kind: "pendulum",
        dt: result.dt,
        token: result.clean,
        measured: result.clean,
        replay: result.replay,
      });
      const step = 2;
      const t = timeAxis(result.n, result.dt, step);
      const series = [
        { name: "θ, measured", x: t, y: every(column(result.clean, 0), step), color: CLAY },
        { name: "ω, measured", x: t, y: every(column(result.clean, 1), step), color: TEAL },
      ];
      if (result.replay) {
        series.push(
          { name: "θ, identified", x: t, y: every(column(result.replay, 0), step), color: INK, dash: [5, 4] },
          { name: "ω, identified", x: t, y: every(column(result.replay, 1), step), color: INK, dash: [1, 3] },
        );
      }
      drawSeries(root.querySelector("#pd-time"), { series, xLabel: "t", yLabel: "θ, ω" });
      drawPaths(root.querySelector("#pd-phase"), {
        paths: [
          { name: "measured orbit", x: every(column(result.clean, 0), step), y: every(column(result.clean, 1), step), color: CLAY },
          result.replay && {
            name: "identified replay",
            x: every(column(result.replay, 0), step),
            y: every(column(result.replay, 1), step),
            color: INK,
            dash: [5, 4],
          },
        ].filter(Boolean),
        xLabel: "θ",
        yLabel: "ω",
      });
      eq.textContent = formatEquations(result.fit.coef, result.fit.names, ["θ'", "ω'"]).join("\n");
      truth.textContent = [
        trueLine("θ'", [[1, "ω"]]),
        trueLine("ω'", [[-result.grav, "sin θ"]]),
      ].join("\n");
      const sine = lookup(result.fit.coef, result.fit.names, 1, "sin θ");
      const keptSine = Math.abs(sine) >= 5e-3;
      const library = result.fourier
        ? `linear terms plus sines and cosines through frequency ${result.freq}`
        : `polynomials through degree ${result.degree}`;
      reading.textContent =
        `Library: ${library}. The fit kept ${result.fit.terms} terms. ` +
        (keptSine
          ? `ω′ kept a sine of θ, coefficient ${sine.toFixed(3)} against −g/L = ${(-result.grav).toFixed(3)}. `
          : `ω′ did not keep a sine of θ. `) +
        `A polynomial library can only imitate sin θ.`;
    },
  },
  {
    id: "saturate",
    section: "Custom",
    title: "Saturating decay",
    subtitle: "The rational column, or polynomials filling in",
    markup() {
      return `
      <section>
        <p class="section-label">Custom library</p>
        <h2>Saturating decay</h2>
        <p class="summary">One positive state, ẋ = −V x / (K + x). Polynomials have to piece that saturation together. The custom library is three columns: a constant, a line, and x/(K+x), with this K taken from the slider.</p>
        <form>
          ${slider("V", "V", 0.2, 3, 0.1, 1)}
          ${slider("K", "K", 0.2, 3, 0.1, 1)}
          ${slider("degree", "Polynomial degree", 1, 5, 1, 5)}
          ${slider("threshold", "Threshold λ", 0.02, 0.5, 0.02, 0.08)}
          ${slider("noise", "State noise", 0, 0.02, 0.002, 0)}
          <fieldset>
            <legend>Library</legend>
            <label class="choice"><input type="radio" name="library" value="poly" checked> Polynomials only</label>
            <label class="choice"><input type="radio" name="library" value="custom"> Constant, line, and x/(K+x)</label>
          </fieldset>
        </form>
        ${sceneBlock("sat-scene", "In motion · the amount x", true)}
        <div class="split">
          <figure><figcaption>x(t)</figcaption><canvas id="sat-time"></canvas></figure>
          <figure><figcaption>dx/dt against x</figcaption><canvas id="sat-rate"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>Identified</h3><pre class="eq" id="sat-eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="sat-true"></pre></div>
        </div>
        <p class="reading" id="reading"></p>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>measured</li>
          <li><i class="dash"></i>identified model</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const V = num(values, "V");
      const K = num(values, "K");
      const degree = num(values, "degree");
      const threshold = num(values, "threshold");
      const noise = num(values, "noise");
      const custom = values.library === "custom";
      const rng = mulberry32(seedFrom(values));
      const dt = 0.05;
      const n = 800;
      const x0 = [4];
      const clean = rk4((x) => [-V * x[0] / (K + x[0])], x0, dt, n);
      if (!clean) return { clean: null, custom, V, K, degree };
      const measured = noise > 0 ? noiseOn(clean, noise, rng) : clean;
      const deriv = differentiate(measured, dt);
      const states = [];
      const targets = [];
      for (let i = 2; i < measured.length - 2; i++) {
        const x = measured[i][0];
        const dx = deriv[i][0];
        if (!Number.isFinite(x) || !Number.isFinite(dx) || x <= 0.05) continue;
        states.push([x]);
        targets.push([dx]);
      }
      const columns = custom
        ? [
            { name: "1", eval() { return 1; } },
            { name: "x", eval(x) { return x[0]; } },
            { name: "x/(K+x)", eval(x) { return x[0] / (K + x[0]); } },
          ]
        : null;
      const fit = custom
        ? fitColumns(states, targets, columns, threshold)
        : fitLibrary(states, targets, degree, ["x"], threshold);
      const model = custom ? columnField(fit.coef, fit.columns) : polynomialField(fit.coef, fit.exps);
      const replay = rk4(model, x0, dt, n);
      return {
        clean,
        replay,
        fit,
        dt,
        n,
        custom,
        V,
        K,
        degree,
        threshold,
        rateX: states.map((row) => row[0]),
        rateMeasured: targets.map((row) => row[0]),
        rateModel: states.map((row) => model(row)[0]),
      };
    },
    paint(root, result) {
      const eq = root.querySelector("#sat-eq");
      const reading = root.querySelector("#reading");
      const truth = root.querySelector("#sat-true");
      if (!result.clean) {
        eq.textContent = "Integration left the finite range.";
        truth.textContent = "";
        reading.textContent = "The trajectory left the finite range, so there is no fit.";
        return;
      }
      const peak = Math.max(...column(result.clean, 0), 1);
      playScene(root.querySelector("#sat-scene"), {
        kind: "level",
        dt: result.dt,
        hold: true,
        max: peak,
        token: result.clean,
        measured: result.clean,
        replay: result.replay,
      });
      const step = 2;
      const t = timeAxis(result.n, result.dt, step);
      const series = [
        { name: "x, measured", x: t, y: every(column(result.clean, 0), step), color: CLAY },
      ];
      if (result.replay) {
        series.push({
          name: "x, identified",
          x: t,
          y: every(column(result.replay, 0), step),
          color: INK,
          dash: [5, 4],
        });
      }
      drawSeries(root.querySelector("#sat-time"), { series, xLabel: "t", yLabel: "x" });
      const rateStep = Math.max(1, Math.ceil(result.rateX.length / 400));
      drawSeries(root.querySelector("#sat-rate"), {
        series: [
          {
            name: "measured derivative",
            x: every(result.rateX, rateStep),
            y: every(result.rateMeasured, rateStep),
            color: CLAY,
          },
          {
            name: "identified right-hand side",
            x: every(result.rateX, rateStep),
            y: every(result.rateModel, rateStep),
            color: INK,
            dash: [5, 4],
          },
        ],
        xLabel: "x",
        yLabel: "dx/dt",
      });
      eq.textContent = formatEquations(result.fit.coef, result.fit.names, ["x'"]).join("\n");
      truth.textContent = trueLine("x'", [[-result.V, "x/(K+x)"]]);
      const rational = lookup(result.fit.coef, result.fit.names, 0, "x/(K+x)");
      const shape = `The custom column is the proposed shape, including this K = ${result.K.toFixed(2)}, which is what PySINDy CustomLibrary means.`;
      const kept = `${result.fit.terms} term${result.fit.terms === 1 ? "" : "s"}`;
      reading.textContent = result.custom
        ? `Library: constant, line, and x/(K+x). The fit kept ${kept}. The coefficient on x/(K+x) is ${rational.toFixed(3)}, and −V is ${(-result.V).toFixed(3)}. ${shape}`
        : `Library: polynomials through degree ${result.degree}. The fit kept ${kept}. ${shape}`;
    },
  },
];

function fourierColumns(freq) {
  const vars = ["θ", "ω"];
  const columns = exponents(2, 1).map((exp) => ({
    name: termName(exp, vars),
    eval(x) {
      let value = 1;
      for (let k = 0; k < exp.length; k++) if (exp[k]) value *= x[k] ** exp[k];
      return value;
    },
  }));
  for (let k = 1; k <= freq; k++) {
    vars.forEach((name, i) => {
      const label = k === 1 ? name : `${k}${name}`;
      columns.push({
        name: `sin ${label}`,
        eval(x) {
          return Math.sin(k * x[i]);
        },
      });
      columns.push({
        name: `cos ${label}`,
        eval(x) {
          return Math.cos(k * x[i]);
        },
      });
    });
  }
  return columns;
}

function paintOscillator(root, prefix, run, result) {
  const truth = root.querySelector(`#${prefix}-true`);
  if (!run) {
    root.querySelector(`#${prefix}-eq`).textContent = "Integration left the finite range.";
    truth.textContent = "";
    return;
  }
  const step = 2;
  const t = timeAxis(run.n, run.dt, step);
  const series = [
    { name: "x, measured", x: t, y: every(column(run.clean, 0), step), color: CLAY },
    { name: "y, measured", x: t, y: every(column(run.clean, 1), step), color: TEAL },
  ];
  if (run.replay) {
    series.push(
      { name: "x, identified", x: t, y: every(column(run.replay, 0), step), color: INK, dash: [5, 4] },
      { name: "y, identified", x: t, y: every(column(run.replay, 1), step), color: INK, dash: [1, 3] },
    );
  }
  drawSeries(root.querySelector(`#${prefix}-time`), { series, xLabel: "t", yLabel: "x, y" });
  drawPaths(root.querySelector(`#${prefix}-phase`), {
    paths: [
      { name: "measured orbit", x: every(column(run.clean, 0), step), y: every(column(run.clean, 1), step), color: CLAY },
      run.replay && {
        name: "identified replay",
        x: every(column(run.replay, 0), step),
        y: every(column(run.replay, 1), step),
        color: INK,
        dash: [5, 4],
      },
    ].filter(Boolean),
    xLabel: "x",
    yLabel: "y",
  });
  root.querySelector(`#${prefix}-eq`).textContent = formatEquations(run.fit.coef, run.fit.names, ["x'", "y'"]).join("\n");
  const linear = prefix === "lin";
  truth.textContent = [
    trueLine("x'", linear
      ? [[-result.eps, "x"], [result.w, "y"]]
      : [[-result.eps, "x³"], [result.w, "y³"]]),
    trueLine("y'", linear
      ? [[-result.w, "x"], [-result.eps, "y"]]
      : [[-result.w, "x³"], [-result.eps, "y³"]]),
  ].join("\n");
}

function collectBifurcation(map, mu0, mu1, count) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const mu = mu0 + ((mu1 - mu0) * i) / (count - 1);
    let x = 0.5;
    let alive = true;
    for (let k = 0; k < 180; k++) {
      x = map(x, mu);
      if (!Number.isFinite(x) || x < -0.5 || x > 1.5) {
        alive = false;
        break;
      }
    }
    if (!alive) continue;
    for (let k = 0; k < 24; k++) {
      x = map(x, mu);
      if (!Number.isFinite(x) || x < -0.5 || x > 1.5) break;
      points.push([x, mu]);
    }
  }
  return points;
}

