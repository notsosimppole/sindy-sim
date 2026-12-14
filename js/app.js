import { examples as sindyExamples } from "./examples.js?v=15";
import { sindycExamples } from "./sindyc.js?v=3";

const pages = {
  sindy: {
    key: "sindy",
    label: "SINDy",
    href: "index.html",
    order: "1",
    blurb: "Discover sparse ODEs from trajectories",
    examples: sindyExamples,
    navLabel: "SINDy examples",
  },
  sindyc: {
    key: "sindyc",
    label: "SINDYc",
    href: "sindyc.html",
    order: "2",
    blurb: "Same sparse ID with measured control inputs",
    examples: sindycExamples,
    navLabel: "SINDYc examples",
  },
};

const pageKey = document.body.dataset.playground;
const page = pages[pageKey];
if (!page) {
  throw new Error(`Unknown playground page: ${pageKey}`);
}

const switcher = document.querySelector("#evolution");
const nav = document.querySelector("#nav");
const main = document.querySelector("#main");
let index = 0;
let last = null;
let frame = 0;

switcher.innerHTML = `
  <p class="evolution-label">SINDy evolutions</p>
  <div class="evolution-choices" role="navigation" aria-label="SINDy evolutions">
    ${Object.values(pages)
      .map(
        (item) => `
      <a class="evolution-choice" href="${item.href}" aria-current="${item.key === pageKey ? "page" : "false"}">
        <span class="evolution-order">${item.order}</span>
        <span class="evolution-copy">
          <strong>${item.label}</strong>
          <span>${item.blurb}</span>
        </span>
      </a>`,
      )
      .join("")}
  </div>
`;

function paperGroups(examples) {
  const groups = [];
  examples.forEach((example, index) => {
    const key = example.group || example.id;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push({ example, index });
    else groups.push({ key, items: [{ example, index }] });
  });
  return groups;
}

/** Paper pairs stay together; consecutive singles pack into rows of ≤3; a lone leftover is full-width. */
function layoutNav(examples) {
  const papers = paperGroups(examples);
  const rows = [];
  let i = 0;
  while (i < papers.length) {
    const paper = papers[i];
    if (paper.items.length >= 2) {
      for (let j = 0; j < paper.items.length; j += 3) {
        rows.push(paper.items.slice(j, j + 3));
      }
      i += 1;
      continue;
    }
    const pack = [];
    while (i < papers.length && papers[i].items.length === 1) {
      pack.push(papers[i].items[0]);
      i += 1;
    }
    for (let j = 0; j < pack.length; j += 3) {
      rows.push(pack.slice(j, j + 3));
    }
  }
  return rows;
}

nav.setAttribute("aria-label", page.navLabel);
nav.innerHTML = layoutNav(page.examples)
  .map((group) => {
    const count = Math.min(group.length, 3);
    return `<div class="nav-group" data-count="${count}">${group
      .map(
        ({ example, index }) =>
          `<button type="button" data-index="${index}" aria-selected="${index === 0}">
        <span>${example.kind}</span>${example.title}
      </button>`,
      )
      .join("")}</div>`;
  })
  .join("");

nav.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  show(Number(button.dataset.index));
});

main.addEventListener("click", (event) => {
  const button = event.target.closest("button.export");
  if (!button || !main.contains(button)) return;
  const canvas = button.closest("figure")?.querySelector("canvas");
  if (!canvas) return;
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${canvas.id || "chart"}.png`;
    link.click();
    URL.revokeObjectURL(url);
  });
});

function armExports(root) {
  root.querySelectorAll("figure").forEach((figure) => {
    if (!figure.querySelector("canvas")) return;
    let caption = figure.querySelector("figcaption");
    if (!caption) {
      caption = document.createElement("figcaption");
      figure.insertBefore(caption, figure.firstChild);
    }
    if (caption.querySelector("button.export")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "export";
    button.textContent = "Export PNG";
    (caption.querySelector(".fig-actions") || caption).append(button);
  });
}

function armBaseline(form) {
  const opening = [...form.querySelectorAll("input")].map((input) => ({
    input,
    value: input.value,
    checked: input.checked,
  }));
  const button = document.createElement("button");
  button.type = "button";
  button.className = "baseline";
  button.textContent = "Reset to baseline";
  form.append(button);
  button.addEventListener("click", () => {
    opening.forEach(({ input, value, checked }) => {
      if (input.type === "radio" || input.type === "checkbox") input.checked = checked;
      else input.value = value;
    });
    form.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function show(next) {
  const list = page.examples;
  index = Math.max(0, Math.min(next, list.length - 1));
  last = null;
  cancelAnimationFrame(frame);
  nav.querySelectorAll("button").forEach((button, i) => {
    button.setAttribute("aria-selected", String(i === index));
  });
  main.innerHTML = list[index].markup();
  const form = main.querySelector("form");
  form.addEventListener("submit", (event) => event.preventDefault());
  armBaseline(form);
  const run = () => {
    form.querySelectorAll("input[type=range]").forEach((input) => {
      const output = input.parentElement.querySelector("output");
      if (output) output.textContent = input.value;
    });
    const values = Object.fromEntries(new FormData(form).entries());
    last = list[index].compute(values);
    list[index].paint(main, last);
    armExports(main);
  };
  form.addEventListener("input", () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(run);
  });
  run();
}

window.addEventListener("resize", () => {
  if (!last) return;
  page.examples[index].paint(main, last);
  armExports(main);
});

show(0);
