import {
  column,
  controlPolynomialField,
  differentiate,
  fitControlLibrary,
  formatEquations,
  lookup,
  mulberry32,
  noiseOn,
  polynomialField,
  rk4,
  rk4u,
  stlsq,
  libraryMatrix,
  exponents,
  termName,
  countTerms,
  alignTargets,
  stridePairs,
} from "./math.js?v=3";

const LV_TOL = 5e-4;
import { drawPaths, drawSeries } from "./plot.js";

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

function timeAxis(n, dt, step) {
  const out = [];
  for (let i = 0; i < n; i += step) out.push(i * dt);
  return out;
}

function slider(name, label, min, max, step, value) {
  return `<label>${label}<output></output>
    <input name="${name}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
  </label>`;
}

function choice(name, label, options, selected) {
  const radios = options
    .map(
      ([value, text]) => `
      <label class="choice"><input type="radio" name="${name}" value="${value}" ${
        value === selected ? "checked" : ""
      }> ${text}</label>`,
    )
    .join("");
  return `<fieldset><legend>${label}</legend>${radios}</fieldset>`;
}

function fitStateOnly(samples, targets, degree, vars, threshold) {
  const [xs, ys] = alignTargets(samples, targets);
  const [xUse, yUse] = stridePairs(xs, ys, 2200);
  const exps = exponents(vars.length, degree);
  const names = exps.map((exp) => termName(exp, vars));
  const theta = libraryMatrix(xUse, exps);
  const coef = stlsq(theta, yUse, threshold);
  return { coef, names, exps, terms: countTerms(coef) };
}

function sampleInput(kind, t, amp, freq, phase, bias) {
  if (kind === "sine2") {
    return amp * (Math.sin(freq * t + phase) + Math.sin((freq * t) / 10 + phase));
  }
  if (kind === "fast") {
    return bias + amp * Math.sin(freq * t + phase);
  }
  if (kind === "validate") {
    return amp * Math.sin(freq * t + phase);
  }
  return amp * Math.sin(freq * t + phase);
}

function buildSeries(n, dt, fn) {
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i * dt, i);
  return out;
}

export const sindycExamples = [
  {
    id: "lotka-force",
    section: "SINDYc 4.1",
    title: "Predator–prey with forcing",
    subtitle: "u² on the prey; SINDy without u fails",
    markup() {
      return `
      <section>
        <p class="section-label">SINDYc · Eq. (22) · Lotka–Volterra</p>
        <h2>Predator–prey model with forcing</h2>
        <p class="summary">The prey equation carries an input through u². Training uses a two-tone sinusoid; the first half of the record fits the model and the second half checks it. Sparse regression that never sees u invents an unstable surrogate. SINDYc keeps a, −b x₁x₂, and the u² column.</p>
        <form>
          ${slider("a", "Growth a", 0.1, 1.5, 0.05, 0.5)}
          ${slider("b", "Predation b", 0.005, 0.08, 0.005, 0.025)}
          ${slider("c", "Death c", 0.1, 1.5, 0.05, 0.5)}
          ${slider("d", "Conversion d", 0.001, 0.02, 0.001, 0.005)}
          ${slider("amp", "Input amplitude A", 0.5, 3, 0.1, 2)}
          ${slider("freq", "Input frequency ω", 0.5, 2, 0.1, 1)}
          ${choice("wave", "Training input u(t)", [
            ["sine2", "A (sin(ωt) + sin(ωt/10)) — paper"],
            ["fast", "A sin(ωt)"],
          ], "sine2")}
          ${slider("degree", "Polynomial degree", 2, 4, 1, 3)}
          ${slider("threshold", "Threshold λ", 0.0005, 0.05, 0.0005, 0.001)}
          ${slider("noise", "State noise", 0, 2, 0.1, 0)}
        </form>
        <div class="split">
          <figure><figcaption>Populations · training then validation</figcaption><canvas id="lv-time"></canvas></figure>
          <figure><figcaption>Input u(t)</figcaption><canvas id="lv-u"></canvas></figure>
          <figure><figcaption>Phase portrait · prey vs predator</figcaption><canvas id="lv-phase"></canvas></figure>
          <figure><figcaption>SINDY without u · replay (often diverges)</figcaption><canvas id="lv-naive"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>SINDYc, identified</h3><pre class="eq" id="lv-eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="lv-true"></pre></div>
          <div><h3>SINDy without u</h3><pre class="eq" id="lv-naive-eq"></pre></div>
          <div><h3>Reading</h3><p class="reading" id="lv-reading"></p></div>
        </div>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>prey x₁</li>
          <li><i style="background:${TEAL}"></i>predator x₂</li>
          <li><i class="dash"></i>SINDYc replay</li>
          <li><i style="background:${BLUE}"></i>input u</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const a = num(values, "a");
      const b = num(values, "b");
      const c = num(values, "c");
      const d = num(values, "d");
      const amp = num(values, "amp");
      const freq = num(values, "freq");
      const degree = num(values, "degree");
      const threshold = num(values, "threshold");
      const noise = num(values, "noise");
      const wave = values.wave || "sine2";
      const rng = mulberry32(seedFrom(values));
      const dt = 0.05;
      const n = 4001; // t = 0 … 200, matching Fig. 2
      const trainEnd = 2000; // first 100 time units train, next 100 validate
      const x0 = [60, 50];
      const u = buildSeries(n, dt, (t) => sampleInput(wave, t, amp, freq, 0, 0));
      const field = (x, uu) => [a * x[0] - b * x[0] * x[1] + uu * uu, -c * x[1] + d * x[0] * x[1]];
      const clean = rk4u(field, x0, u, dt, n);
      if (!clean) {
        return { failed: true, a, b, c, d, amp, freq, wave, degree, threshold, noise, dt, n, trainEnd };
      }
      const measured = noiseOn(clean, noise, rng);
      const deriv = differentiate(measured, dt).slice(2, -2);
      const states = measured.slice(2, -2);
      const controls = u.slice(2, -2);
      const trainStates = states.slice(0, trainEnd);
      const trainDeriv = deriv.slice(0, trainEnd);
      const trainU = controls.slice(0, trainEnd);

      const fitC = fitControlLibrary(trainStates, trainU, trainDeriv, degree, ["x₁", "x₂"], ["u"], threshold);
      fitC.terms = countTerms(fitC.coef, LV_TOL);
      const fitN = fitStateOnly(trainStates, trainDeriv, degree, ["x₁", "x₂"], threshold);
      fitN.terms = countTerms(fitN.coef, LV_TOL);

      const replayC = rk4u(controlPolynomialField(fitC.coef, fitC.exps, 2), x0, u, dt, n);
      const naiveField = polynomialField(fitN.coef, fitN.exps);
      const replayN = rk4(naiveField, x0, dt, Math.min(n, 1200));

      return {
        clean,
        measured,
        u,
        replayC,
        replayN,
        fitC,
        fitN,
        a,
        b,
        c,
        d,
        amp,
        freq,
        wave,
        degree,
        threshold,
        noise,
        dt,
        n,
        trainEnd,
      };
    },
    paint(root, result) {
      if (result.failed) {
        root.querySelector("#lv-eq").textContent = "Integration diverged for these sliders.";
        root.querySelector("#lv-true").textContent = "";
        root.querySelector("#lv-naive-eq").textContent = "";
        root.querySelector("#lv-reading").textContent = "Lower the input amplitude or soften the rates.";
        return;
      }
      const step = 4;
      const t = timeAxis(result.n, result.dt, step);
      const trainMark = result.trainEnd * result.dt;
      drawSeries(root.querySelector("#lv-time"), {
        series: [
          { name: "prey", x: t, y: every(column(result.measured, 0), step), color: CLAY },
          { name: "predator", x: t, y: every(column(result.measured, 1), step), color: TEAL },
          result.replayC && {
            name: "SINDYc prey",
            x: t,
            y: every(column(result.replayC, 0), step),
            color: INK,
            dash: [4, 3],
          },
          result.replayC && {
            name: "SINDYc predator",
            x: t,
            y: every(column(result.replayC, 1), step),
            color: INK,
            dash: [1, 3],
          },
        ].filter(Boolean),
        xLabel: "t",
        yLabel: "population",
        vlines: [{ x: trainMark, label: "validate →" }],
      });
      drawSeries(root.querySelector("#lv-u"), {
        series: [{ name: "u", x: t, y: every(result.u, step), color: BLUE }],
        xLabel: "t",
        yLabel: "u",
        vlines: [{ x: trainMark, label: "validate →" }],
      });
      drawPaths(root.querySelector("#lv-phase"), {
        paths: [
          {
            name: "data",
            x: every(column(result.measured, 0), step),
            y: every(column(result.measured, 1), step),
            color: CLAY,
          },
          result.replayC && {
            name: "SINDYc",
            x: every(column(result.replayC, 0), step),
            y: every(column(result.replayC, 1), step),
            color: INK,
            dash: [4, 3],
          },
        ].filter(Boolean),
        xLabel: "prey x₁",
        yLabel: "predator x₂",
      });
      const naiveN = result.replayN ? result.replayN.length : 0;
      const tn = timeAxis(naiveN || 1, result.dt, step);
      drawSeries(root.querySelector("#lv-naive"), {
        series: [
          {
            name: "prey, data",
            x: timeAxis(Math.min(result.n, 1200), result.dt, step),
            y: every(column(result.measured, 0).slice(0, 1200), step),
            color: CLAY,
          },
          result.replayN && {
            name: "SINDy prey",
            x: tn,
            y: every(column(result.replayN, 0), step),
            color: INK,
            dash: [4, 3],
          },
        ].filter(Boolean),
        xLabel: "t",
        yLabel: "prey",
      });

      root.querySelector("#lv-eq").textContent = formatEquations(
        result.fitC.coef,
        result.fitC.names,
        ["x₁'", "x₂'"],
        LV_TOL,
      ).join("\n");
      root.querySelector("#lv-true").textContent = [
        trueLine("x₁'", [[result.a, "x₁"], [-result.b, "x₁x₂"], [1, "u²"]]),
        trueLine("x₂'", [[-result.c, "x₂"], [result.d, "x₁x₂"]]),
      ].join("\n");
      root.querySelector("#lv-naive-eq").textContent = formatEquations(
        result.fitN.coef,
        result.fitN.names,
        ["x₁'", "x₂'"],
        LV_TOL,
      ).join("\n");

      const u2 = lookup(result.fitC.coef, result.fitC.names, 0, "u²");
      const gotA = lookup(result.fitC.coef, result.fitC.names, 0, "x₁");
      root.querySelector("#lv-reading").textContent =
        `SINDYc kept ${result.fitC.terms} terms; the u² coefficient is ${u2.toFixed(4)} (truth 1). ` +
        `Growth a came back as ${gotA.toFixed(4)} (truth ${result.a.toFixed(2)}). ` +
        `SINDy without the input kept ${result.fitN.terms} state-only terms and typically cannot continue the forced orbit — that is Fig. 2 of the SINDYc paper. ` +
        `Paper input: u(t) = 2 sin(t) + 2 sin(t/10); train 100 time units, validate the next 100. ` +
        `Rates a,b,c,d are not printed in the PDF; defaults follow the Kaiser SINDY-MPC Lotka scales so Fig. 2’s population range is in reach.`;
    },
  },

  {
    id: "lorenz-force",
    section: "SINDYc 4.2a",
    title: "Lorenz with cubic forcing",
    subtitle: "g(u) = u³ on the x equation",
    markup() {
      return `
      <section>
        <p class="section-label">SINDYc · Eq. (23) · external forcing</p>
        <h2>Lorenz system with cubic forcing</h2>
        <p class="summary">The paper’s Fig. 3(b): ẋ carries g(u) = u³ with a fast sinusoid u(t) = B + A sin(ωt). The joint library must reach degree 3 so the u³ column exists. Without u in the library, that forcing is absorbed into spurious state terms.</p>
        <form>
          ${slider("sigma", "σ", 5, 15, 0.5, 10)}
          ${slider("rho", "ρ", 10, 40, 0.5, 28)}
          ${slider("beta", "β", 1, 4, 0.001, 2.667)}
          ${slider("amp", "Input amplitude A", 0.2, 2, 0.05, 1)}
          ${slider("bias", "Input bias B", 0, 1, 0.05, 0.5)}
          ${slider("freq", "Input frequency ω", 10, 60, 1, 40)}
          ${slider("degree", "Polynomial degree", 2, 4, 1, 3)}
          ${slider("threshold", "Threshold λ", 0.05, 1, 0.05, 0.2)}
          ${slider("noise", "State noise", 0, 0.5, 0.05, 0)}
        </form>
        <div class="split">
          <figure><figcaption>Attractor, x–z</figcaption><canvas id="lzf-attr"></canvas></figure>
          <figure><figcaption>x(t) · measured vs SINDYc</figcaption><canvas id="lzf-time"></canvas></figure>
          <figure><figcaption>Input u(t)</figcaption><canvas id="lzf-u"></canvas></figure>
          <figure><figcaption>Forcing g(u) = u³</figcaption><canvas id="lzf-g"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>SINDYc, identified</h3><pre class="eq" id="lzf-eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="lzf-true"></pre></div>
        </div>
        <p class="reading" id="lzf-reading"></p>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>measured</li>
          <li><i class="dash"></i>SINDYc replay</li>
          <li><i style="background:${BLUE}"></i>input</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const sigma = num(values, "sigma");
      const rho = num(values, "rho");
      const beta = num(values, "beta");
      const amp = num(values, "amp");
      const bias = num(values, "bias");
      const freq = num(values, "freq");
      const degree = num(values, "degree");
      const threshold = num(values, "threshold");
      const noise = num(values, "noise");
      const rng = mulberry32(seedFrom(values));
      const dt = 0.002;
      const n = 5001;
      const x0 = [-8, 8, 27];
      const u = buildSeries(n, dt, (t) => bias + amp * Math.sin(freq * t));
      const field = (x, uu) => [
        sigma * (x[1] - x[0]) + uu ** 3,
        x[0] * (rho - x[2]) - x[1],
        x[0] * x[1] - beta * x[2],
      ];
      const clean = rk4u(field, x0, u, dt, n);
      if (!clean) {
        return { failed: true, sigma, rho, beta, amp, bias, freq, degree, threshold, noise, dt, n };
      }
      const measured = noiseOn(clean, noise, rng);
      const deriv = differentiate(measured, dt).slice(4, -4);
      const states = measured.slice(4, -4);
      const controls = u.slice(4, -4);
      const fit = fitControlLibrary(states, controls, deriv, degree, ["x", "y", "z"], ["u"], threshold);
      const replay = rk4u(controlPolynomialField(fit.coef, fit.exps, 3), x0, u, dt, n);
      const g = u.map((uu) => uu ** 3);
      return { clean, measured, u, g, replay, fit, sigma, rho, beta, amp, bias, freq, degree, threshold, noise, dt, n };
    },
    paint(root, result) {
      if (result.failed) {
        root.querySelector("#lzf-eq").textContent = "Integration diverged.";
        root.querySelector("#lzf-true").textContent = "";
        root.querySelector("#lzf-reading").textContent = "";
        return;
      }
      const step = 5;
      const t = timeAxis(result.n, result.dt, step);
      drawPaths(root.querySelector("#lzf-attr"), {
        paths: [
          {
            name: "measured",
            x: every(column(result.measured, 0), step),
            y: every(column(result.measured, 2), step),
            color: CLAY,
          },
          result.replay && {
            name: "SINDYc",
            x: every(column(result.replay, 0), step),
            y: every(column(result.replay, 2), step),
            color: INK,
            dash: [4, 3],
          },
        ].filter(Boolean),
        xLabel: "x",
        yLabel: "z",
      });
      drawSeries(root.querySelector("#lzf-time"), {
        series: [
          { name: "x measured", x: t, y: every(column(result.measured, 0), step), color: CLAY },
          result.replay && {
            name: "x SINDYc",
            x: t,
            y: every(column(result.replay, 0), step),
            color: INK,
            dash: [4, 3],
          },
        ].filter(Boolean),
        xLabel: "t",
        yLabel: "x",
      });
      drawSeries(root.querySelector("#lzf-u"), {
        series: [{ name: "u", x: t, y: every(result.u, step), color: BLUE }],
        xLabel: "t",
        yLabel: "u",
      });
      drawSeries(root.querySelector("#lzf-g"), {
        series: [{ name: "u³", x: t, y: every(result.g, step), color: TEAL }],
        xLabel: "t",
        yLabel: "g(u)",
      });
      root.querySelector("#lzf-eq").textContent = formatEquations(
        result.fit.coef,
        result.fit.names,
        ["x'", "y'", "z'"],
      ).join("\n");
      root.querySelector("#lzf-true").textContent = [
        trueLine("x'", [[-result.sigma, "x"], [result.sigma, "y"], [1, "u³"]]),
        trueLine("y'", [[result.rho, "x"], [-1, "y"], [-1, "xz"]]),
        trueLine("z'", [[1, "xy"], [-result.beta, "z"]]),
      ].join("\n");
      const u3 = lookup(result.fit.coef, result.fit.names, 0, "u³");
      root.querySelector("#lzf-reading").textContent =
        `${result.fit.terms} terms survived λ = ${result.threshold.toFixed(2)}. ` +
        `The u³ coefficient is ${u3.toFixed(4)} (truth 1). ` +
        `Paper Fig. 3(b) uses u(t) = 0.5 + sin(40 t) and g(u) = u³. ` +
        `Degree must be at least 3 or that column never appears in Θ(X, Υ).`;
    },
  },

  {
    id: "lorenz-feedback",
    section: "SINDYc 4.2b",
    title: "Lorenz with feedback control",
    subtitle: "Train on 26 − x + d(t), validate on a sinusoid",
    markup() {
      return `
      <section>
        <p class="section-label">SINDYc · Eq. (23) · feedback control</p>
        <h2>Lorenz system with state feedback</h2>
        <p class="summary">Fig. 3(c) and Fig. 4: during training, u = K − x + d(t) with a white-noise kick so the feedback is not confused with internal −σ x. After the vertical cut, the input switches to a pure sinusoid the model never trained on. SINDYc should still track; SINDy without u cannot.</p>
        <form>
          ${slider("sigma", "σ", 5, 15, 0.5, 10)}
          ${slider("rho", "ρ", 10, 40, 0.5, 28)}
          ${slider("beta", "β", 1, 4, 0.001, 2.667)}
          ${slider("gain", "Feedback offset K", 10, 40, 1, 26)}
          ${slider("kick", "Perturbation amp d(t)", 1, 40, 1, 12)}
          ${slider("vamp", "Validation amplitude", 20, 80, 5, 50)}
          ${slider("vfreq", "Validation frequency", 2, 20, 1, 10)}
          ${slider("degree", "Polynomial degree", 1, 3, 1, 2)}
          ${slider("threshold", "Threshold λ", 0.05, 1, 0.05, 0.1)}
          ${slider("noise", "State noise", 0, 0.5, 0.05, 0)}
        </form>
        <div class="split">
          <figure><figcaption>States · train then new input</figcaption><canvas id="lzb-time"></canvas></figure>
          <figure><figcaption>Input u(t)</figcaption><canvas id="lzb-u"></canvas></figure>
          <figure><figcaption>Attractor, x–z</figcaption><canvas id="lzb-attr"></canvas></figure>
          <figure><figcaption>Distance, data vs SINDYc</figcaption><canvas id="lzb-err"></canvas></figure>
        </div>
        <div class="eq-grid">
          <div><h3>SINDYc, identified</h3><pre class="eq" id="lzb-eq"></pre></div>
          <div><h3>True system</h3><pre class="eq" id="lzb-true"></pre></div>
        </div>
        <p class="reading" id="lzb-reading"></p>
        <ul class="legend">
          <li><i style="background:${CLAY}"></i>x measured</li>
          <li><i style="background:${TEAL}"></i>y measured</li>
          <li><i class="dash"></i>SINDYc replay</li>
          <li><i style="background:${BLUE}"></i>input u</li>
        </ul>
      </section>`;
    },
    compute(values) {
      const sigma = num(values, "sigma");
      const rho = num(values, "rho");
      const beta = num(values, "beta");
      const gain = num(values, "gain");
      const kick = num(values, "kick");
      const vamp = num(values, "vamp");
      const vfreq = num(values, "vfreq");
      const degree = num(values, "degree");
      const threshold = num(values, "threshold");
      const noise = num(values, "noise");
      const rng = mulberry32(seedFrom(values));
      const dt = 0.002;
      const nTrain = 10001; // 20 time units of feedback training (Fig. 4)
      const nValid = 10001; // then 20 time units on the validation sinusoid
      const n = nTrain + nValid - 1;
      const x0 = [-8, 8, 27];
      // Smooth broadband stand-in for the paper’s white-noise kick d(t).
      // White samples make finite-difference derivatives unusable in-browser;
      // a sum of incommensurate sines keeps u from collapsing into K − x.
      const phases = [0.0, 1.7, 3.1, 4.4, 0.9, 2.3].map((base) => base + 0.2 * (rng() - 0.5));
      const freqs = [1.3, 2.7, 4.1, 6.9, 11.0, 17.3];
      const kickAt = (t) => {
        let s = 0;
        for (let i = 0; i < freqs.length; i++) s += Math.sin(freqs[i] * t + phases[i]);
        return (kick * s) / freqs.length;
      };

      // Integrate training with state-feedback + smooth kick (needs online u)
      const trainX = new Array(nTrain);
      const trainU = new Array(nTrain);
      let x = x0.slice();
      trainX[0] = x.slice();
      trainU[0] = gain - x[0] + kickAt(0);
      const field = (state, uu) => [
        sigma * (state[1] - state[0]) + uu,
        state[0] * (rho - state[2]) - state[1],
        state[0] * state[1] - beta * state[2],
      ];
      for (let k = 0; k < nTrain - 1; k++) {
        const t0 = k * dt;
        const u0 = trainU[k];
        const k1 = field(x, u0);
        const a2 = [x[0] + 0.5 * dt * k1[0], x[1] + 0.5 * dt * k1[1], x[2] + 0.5 * dt * k1[2]];
        const um = gain - a2[0] + kickAt(t0 + 0.5 * dt);
        const k2 = field(a2, um);
        const a3 = [x[0] + 0.5 * dt * k2[0], x[1] + 0.5 * dt * k2[1], x[2] + 0.5 * dt * k2[2]];
        const k3 = field(a3, um);
        const a4 = [x[0] + dt * k3[0], x[1] + dt * k3[1], x[2] + dt * k3[2]];
        const u1 = gain - a4[0] + kickAt(t0 + dt);
        const k4 = field(a4, u1);
        x = [
          x[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
          x[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
          x[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
        ];
        if (!x.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6)) {
          return { failed: true, sigma, rho, beta, gain, kick, vamp, vfreq, degree, threshold, noise, dt, n, nTrain };
        }
        trainX[k + 1] = x.slice();
        trainU[k + 1] = u1;
      }

      const validU = buildSeries(nValid, dt, (t) => vamp * Math.sin(vfreq * t));
      const openField = (state, uu) => [
        sigma * (state[1] - state[0]) + uu,
        state[0] * (rho - state[2]) - state[1],
        state[0] * state[1] - beta * state[2],
      ];
      const validX = rk4u(openField, trainX[nTrain - 1], validU, dt, nValid);
      if (!validX) {
        return { failed: true, sigma, rho, beta, gain, kick, vamp, vfreq, degree, threshold, noise, dt, n, nTrain };
      }

      const clean = trainX.slice(0, -1).concat(validX);
      const u = trainU.slice(0, -1).concat(validU);
      const measured = noiseOn(clean, noise, rng);

      const trainDeriv = differentiate(trainX, dt).slice(4, -4);
      const trainStates = trainX.slice(4, -4);
      const trainControls = trainU.slice(4, -4);
      const fit = fitControlLibrary(
        trainStates,
        trainControls,
        trainDeriv,
        degree,
        ["x", "y", "z"],
        ["u"],
        threshold,
      );
      const replay = rk4u(controlPolynomialField(fit.coef, fit.exps, 3), x0, u, dt, clean.length);

      return {
        clean,
        measured,
        u,
        replay,
        fit,
        sigma,
        rho,
        beta,
        gain,
        kick,
        vamp,
        vfreq,
        degree,
        threshold,
        noise,
        dt,
        n: clean.length,
        nTrain,
      };
    },
    paint(root, result) {
      if (result.failed) {
        root.querySelector("#lzb-eq").textContent = "Integration diverged.";
        root.querySelector("#lzb-true").textContent = "";
        root.querySelector("#lzb-reading").textContent = "Increase the kick or lower the validation amplitude.";
        return;
      }
      const step = 5;
      const t = timeAxis(result.n, result.dt, step);
      const cut = (result.nTrain - 1) * result.dt;
      drawSeries(root.querySelector("#lzb-time"), {
        series: [
          { name: "x", x: t, y: every(column(result.measured, 0), step), color: CLAY },
          { name: "y", x: t, y: every(column(result.measured, 1), step), color: TEAL },
          result.replay && {
            name: "x SINDYc",
            x: t,
            y: every(column(result.replay, 0), step),
            color: INK,
            dash: [4, 3],
          },
        ].filter(Boolean),
        xLabel: "t",
        yLabel: "state",
        vlines: [{ x: cut, label: "new u →" }],
      });
      drawSeries(root.querySelector("#lzb-u"), {
        series: [{ name: "u", x: t, y: every(result.u, step), color: BLUE }],
        xLabel: "t",
        yLabel: "u",
        vlines: [{ x: cut, label: "new u →" }],
      });
      drawPaths(root.querySelector("#lzb-attr"), {
        paths: [
          {
            name: "measured",
            x: every(column(result.measured, 0), step),
            y: every(column(result.measured, 2), step),
            color: CLAY,
          },
          result.replay && {
            name: "SINDYc",
            x: every(column(result.replay, 0), step),
            y: every(column(result.replay, 2), step),
            color: INK,
            dash: [4, 3],
          },
        ].filter(Boolean),
        xLabel: "x",
        yLabel: "z",
      });
      const errX = [];
      const errY = [];
      const limit = Math.min(result.measured.length, result.replay ? result.replay.length : 0);
      for (let i = 0; i < limit; i += step) {
        const dx = result.measured[i][0] - result.replay[i][0];
        const dy = result.measured[i][1] - result.replay[i][1];
        const dz = result.measured[i][2] - result.replay[i][2];
        errX.push(i * result.dt);
        errY.push(Math.max(1e-12, Math.sqrt(dx * dx + dy * dy + dz * dz)));
      }
      drawSeries(root.querySelector("#lzb-err"), {
        series: errX.length ? [{ name: "distance", x: errX, y: errY, color: CLAY }] : [],
        xLabel: "t",
        yLabel: "distance",
        logY: true,
        vlines: [{ x: cut, label: "new u →" }],
      });

      root.querySelector("#lzb-eq").textContent = formatEquations(
        result.fit.coef,
        result.fit.names,
        ["x'", "y'", "z'"],
      ).join("\n");
      root.querySelector("#lzb-true").textContent = [
        trueLine("x'", [[-result.sigma, "x"], [result.sigma, "y"], [1, "u"]]),
        trueLine("y'", [[result.rho, "x"], [-1, "y"], [-1, "xz"]]),
        trueLine("z'", [[1, "xy"], [-result.beta, "z"]]),
      ].join("\n");
      const uu = lookup(result.fit.coef, result.fit.names, 0, "u");
      root.querySelector("#lzb-reading").textContent =
        `${result.fit.terms} terms survived. The linear input coefficient is ${uu.toFixed(4)} (truth 1). ` +
        `Training used u = ${result.gain} − x + d(t) as in Fig. 3(c); d(t) here is a smooth multi-sine stand-in for the paper’s white noise so finite differences stay usable. ` +
        `After t = ${cut.toFixed(1)} the input switches to ${result.vamp} sin(${result.vfreq} t), as in Fig. 4. ` +
        `If the perturbation amp is too small, u collapses into K − x and the fit drops the control column.`;
    },
  },
];
