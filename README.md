# SINDy Playground

Equation simulations. The playground is two top-level pages — evolutions of SINDy — switched from a shared selector (not one mixed example list):

1. **[`index.html`](index.html) · SINDy** — six equations from S. L. Brunton, J. L. Proctor, and J. N. Kutz, “Discovering governing equations from data by sparse identification of nonlinear dynamical systems,” *Proc. Natl. Acad. Sci. U.S.A.* **113**, 3932–3937 (2016), [doi:10.1073/pnas.1517384113](https://doi.org/10.1073/pnas.1517384113) / [arXiv:1509.03580](https://arxiv.org/abs/1509.03580), plus a pendulum and a saturating decay that change the candidate library.
2. **[`sindyc.html`](sindyc.html) · SINDYc** — the next evolution: SINDy with control from Brunton, Proctor, and Kutz, [arXiv:1605.06682](https://arxiv.org/abs/1605.06682). This page’s example list is SINDYc-only, with interactive **input controls** and a joint library Θ(X, Υ).

The sparse step is sequential thresholded least squares: least squares, delete coefficients smaller than λ, least squares again on what remains. It is the same algorithm as `STLSQ` in PySINDy. The uncontrolled vector fields match `pysindy/utils/odes.py` where that file and the 2016 paper agree. SINDYc follows the same STLSQ path with control columns, as in PySINDy’s `model.fit(..., u=...)`.

Open it from this directory:

```bash
python3 -m http.server 8765
```

Then go to [http://127.0.0.1:8765](http://127.0.0.1:8765) for SINDy, or [http://127.0.0.1:8765/sindyc.html](http://127.0.0.1:8765/sindyc.html) for SINDYc. Live site: [https://notsosimppole.github.io/sindy-sim/](https://notsosimppole.github.io/sindy-sim/).

## SINDYc 1. Predator–prey with forcing

Eq. (22) of Brunton, Proctor, and Kutz (SINDYc). Prey is actuated through \(u^2\):

- \(\dot x_1 = a x_1 - b x_1 x_2 + u^2\)
- \(\dot x_2 = -c x_2 + d x_1 x_2\)

Paper input: \(u(t) = 2\sin(t) + 2\sin(t/10)\). Train on the first 100 time units, validate on the next 100 (Fig. 2). SINDy without \(u\) is typically unstable; SINDYc recovers the structure. Rates \(a,b,c,d\) are not printed in the paper; defaults use the Kaiser SINDY-MPC Lotka scales so the Fig. 2 population range is reachable.

## SINDYc 2. Lorenz with cubic forcing

Eq. (23) with Fig. 3(b): \(\dot x = \sigma(y-x) + u^3\), \(u(t) = 0.5 + \sin(40t)\), \(\sigma=10\), \(\beta=8/3\), \(\rho=28\). The joint library must reach degree 3 so the \(u^3\) column exists.

## SINDYc 3. Lorenz with feedback control

Eq. (23) with Fig. 3(c) / Fig. 4: during training, \(u = 26 - x + d(t)\). After the cut, the input switches to \(u(t) = 50\sin(10t)\). The paper uses white-noise \(d(t)\); this page uses a smooth multi-sine stand-in so finite-difference derivatives stay usable in the browser. Too little perturbation makes \(u\) collapse into \(K-x\) and drops the control column.

## 1. Damped oscillator

Eq. (20) of Brunton, Proctor, and Kutz (2016). In the journal the linear system is (20a) and the cubic system is (20b). The preprint numbers the pair as (20). Two systems share the numbers ε = 0.1 and ω = 2:

- linear: `linear_damped_SHO`, ẋ = −ε x + ω y, ẏ = −ω x − ε y
- cubic: `cubic_damped_SHO`, the same matrix multiplying (x³, y³)

The library is polynomials through degree 5, which is what Tables 1 and 2 use. A correct fit keeps four terms and nothing else.

**Time series.** Clay is x, teal is y, dashed black is the identified equation integrated from the same initial condition. Overlap means the coefficients are right.

**Phase portrait.** The same comparison in the plane. The linear system is a spiral into the origin. The cubic system is a stiffer version of that spiral. If λ climbs past the damping term, the portrait stops decaying and the dashed curve peels away.

This is the paper's baseline: before chaos or fluids, sparsity can tell a linear law from a cubic one inside a library that contains both.

## 2. Three-dimensional linear system

Eq. (21) of Brunton, Proctor, and Kutz (2016), and Table 3 of the preprint, matching `linear_3D`. A damped rotation in x and y, and z decaying on its own: ż = −0.3 z.

**States.** Three measured traces and, in dashed black, the replay. Five terms is the right model: two for x, two for y, one for z.

**x–y plane.** The spiral. z is not in this picture; it is the independent decay in the time series.

**Degree.** Through degree 4 the first regression is already the five-term model, and Table 3 is that model. At degree 5 the same regression, before any threshold, fills on the order of a hundred enormous coefficients. Powers of a decaying exponential can imitate other decay rates. The paper calls this a degeneracy and reports that the algorithm diverges at orders 4 and 5. Sequential thresholding on a column-normalized library still collapses the degree-5 fit back to five terms, so the replay can look right while that first regression does not. Their practical rule is hierarchical: raise the polynomial degree only until the unthresholded model stops being sparse.

## 3. Lorenz system

Eqs. (22a)–(22c) of Brunton, Proctor, and Kutz (2016). The system itself is E. N. Lorenz, *J. Atmos. Sci.* **20**, 130–141 (1963). Parameters in Brunton, Proctor, and Kutz: σ = 10, β = 8/3, ρ = 28, initial state (−8, 7, 27). Their library goes through degree 5. Seven terms are real; the rest of the library is bait.

**x–z attractor.** Clay is the measured trajectory. Dashed black is a fresh integration of whatever equation was just identified. On a chaotic attractor those two curves leave each other. Matching wings matter. Matching the point at time t = 15 does not.

**x(t) and y(t).** The short window in Figure 5. Agreement at the start, then separation, is a positive Lyapunov exponent, not a failed fit.

**Distance.** Log-scale gap between the two trajectories. Figure 6 is this curve for η in {0.0001, 0.001, 0.01, 0.1, 1, 10}. The gap grows even when the equation is right, because a positive Lyapunov exponent amplifies a fraction of a percent of coefficient error. Table 4, computed at η = 1, is still the seven-term system to about four digits. Figure 4 keeps the attractor at η = 10.

This page adds η to finite-difference derivatives on t from 0 to 20 with Δt = 0.005. The paper uses t from 0 to 100, Δt = 0.001. On this shorter record the seven terms still survive well past η = 1. The structure breaks when λ deletes a real term. The distance plot is the chaos, not that failure.

Changing ρ rewrites the y equation the algorithm has to find. Below the classical threshold near 24.74 the attractor is not the butterfly.

## 4. Cylinder wake

Eqs. (24a)–(24c) of Brunton, Proctor, and Kutz (2016), the Noack mean-field model, which is `meanfield` with ω = 1, A = −1, λ = 1 and a growth rate μ. The slider defaults are a bit faster (μ = 0.15, λ = 8) so the transient fits on the screen. The DNS itself, at Re = 100 on a 292,500-dimensional grid, is not rerun here. What is rerun is the three-coordinate model the paper identifies after POD and a shift mode.

**x–y.** The shedding cycle. Point A in the paper's Figure 7.

**z against x² + y².** The dashed teal line is the slow manifold z = x² + y². Off-manifold initial data fall onto that line. That fall is the shift mode, from the unstable steady wake (C) toward the mean flow (B).

**Include the transient.** The fit should stay quadratic: x z, y z, and a z equation that relaxes to the parabola. Those quadratic terms are what a Navier–Stokes truncation is allowed to have. With μ > 0 and A < 0 the cycle radius is √(−μ / A).

**Limit cycle only.** z is dropped, because a record that never leaves the manifold cannot see the shift mode move. The same motion is then a cubic Hopf model in x and y. That is the mistake the paper reports, and it is why the cubic normal form and the quadratic fluid equations were argued about for thirty years.

## 5. Logistic map

Eq. (26) of Brunton, Proctor, and Kutz (2016). The parameter is held fixed by their Eq. (25b), μ̇ = 0. Training μ values are exactly the ten in their Figure 11: 2.5, 2.75, 3, 3.25, 3.5, 3.75, 3.8, 3.85, 3.9, 3.95. Forcing magnitude defaults to 0.025.

μ is suspended as a state with μ₊ = μ. The library is polynomials in (x, μ). The sparse answer is x₊ = μ x − μ x². Table 6 reports 0.9993 and −0.9989. The default threshold is 0.2 rather than a tiny λ: with only the ten training values, x and μ x are nearly collinear, and λ = 0.05 leaves that leftover in the equation. The refit at 0.2 matches the table.

**Left diagram.** Attracting states of the forced training data. μ is vertical and x is horizontal, as in Figure 11. Red lines mark the ten training values. They already show fixed points, then period doubling, then a thick chaotic band.

**Middle diagram.** The identified map, iterated with the forcing removed. A correct fit rebuilds the cascade at μ values that were never a separate model, including between the red lines.

**Zoom.** μ from 3.45 to 3.95, the inset in Figure 11. Black is the true map, clay is the identified one. If λ deletes the μ x² term, this inset goes blank or becomes a single curve. The cascade is that one term.

## 6. Hopf normal form

Table 7 of the preprint, and `hopf` in the PySINDy ODE list. The page integrates ẋ = μ x − ω y − A x (x² + y²), ẏ = ω x + μ y − A y (x² + y²). With A > 0 and μ > 0 the radius is √(μ / A). μ is a fixed parameter, their Eq. (25b).

Training μ are the ones labeled on Figure 12: −0.2, 0, 0.2, 0.4, 0.6. Clay starts outside the cycle. Teal starts inside, and only exists once μ > 0. Dashed black is the single parameterized model, replayed at that μ.

**Radius plot.** Teal is the formula √(μ / A). Clay is the radius the outer trajectory actually reached. They meet when the cubic saturation was identified.

Eqs. (27a) and (27b) of Brunton, Proctor, and Kutz (2016) print the rotation as +ω y in ẋ and −ω x in ẏ. Table 7 of the preprint has the opposite signs, and those are the ones this page integrates. Sensor noise is smoothed with a short moving average before the finite difference. That stands in for the total-variation derivative the paper uses, which is what lets Table 7 keep the right terms. In that table the cubic coefficients are still off by almost 8%. The readout under the equation is the miss on x³. More state noise, or a threshold above the cubic coefficients, leaves a linear center with no cycle.

## 7. Pendulum

Not an equation in Brunton, Proctor, and Kutz (2016). First-order pendulum: θ̇ = ω, ω̇ = −(g/L) sin θ.

Two libraries. **Polynomials only** runs the same polynomial fit as the other simulations, through the degree slider. **Linear terms plus sines and cosines** keeps the degree-1 columns (1, θ, ω) and adds sin(kθ), cos(kθ), sin(kω), and cos(kω) for k = 1…frequency.

**Time series.** Clay is θ, teal is ω, dashed cream is the identified equation integrated from the same initial angle.

**Phase portrait.** The measured orbit against that replay.

Fourier defaults are initial angle 2.4, g/L = 1, λ = 0.2, one frequency, and no noise. That fit keeps 2 terms: the coefficient of ω in θ′ is 0.999968, and the coefficient of sin θ in ω′ is −0.999937. A polynomial library at those same sliders also keeps 2 terms. It can only imitate sin θ.

## 8. Saturating decay

Not an equation in Brunton, Proctor, and Kutz (2016). One positive state: ẋ = −V x / (K + x).

Two libraries. **Polynomials only** uses powers of x. **Constant, line, and x/(K+x)** uses three columns, and the rational column is evaluated at the slider K. That column is the proposed shape, which is what a PySINDy `CustomLibrary` means.

**x(t).** Clay is the measured state. Dashed cream is the replay from x(0) = 4.

**dx/dt against x.** Clay is the measured derivative. Dashed cream is the identified right-hand side on those same x values.

Defaults are V = 1, K = 1, degree 5, λ = 0.08, and no noise, from x(0) = 4 with Δt = 0.05 over 800 steps. The custom library keeps 1 term: the coefficient on x/(K+x) is −0.999990. The polynomial library keeps 2 terms.

## What the controls are doing

Every fit is redone in the browser from the current slider values. λ is the only sparsity knob in the paper's algorithm. Too small and the library leaks into the equation. Too large and a true term, often the small damping or the cubic saturation, is deleted. The pictures are there to show which of those happened.
