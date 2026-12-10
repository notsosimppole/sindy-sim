import { examples } from "./examples.js?v=14";
import { sindycExamples } from "./sindyc.js?v=2";

const groups = {
  sindy: {
    label: "SINDy",
    hint: "2016 · no external input",
    examples,
  },
  sindyc: {
    label: "SINDYc",
    hint: "with control inputs",
    examples: sindycExamples,
  },
};

const tabs = document.querySelector("#tabs");
const nav = document.querySelector("#nav");
const main = document.querySelector("#main");
let groupKey = "sindy";
let index = 0;
let last = null;
let frame = 0;

tabs.innerHTML = Object.entries(groups)
  .map(
    ([key, group]) =>
      `<button type="button" data-group="${key}" aria-selected="${key === groupKey}">
        <span>${group.hint}</span>${group.label}
      </button>`,
  )
  .join("");

tabs.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const next = button.dataset.group;
  if (!groups[next] || next === groupKey) return;
  groupKey = next;
  tabs.querySelectorAll("button").forEach((item) => {
    item.setAttribute("aria-selected", String(item.dataset.group === groupKey));
  });
  renderNav();
  show(0);
});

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

function currentExamples() {
  return groups[groupKey].examples;
}

function renderNav() {
  const list = currentExamples();
  nav.innerHTML = list
    .map(
      (example, i) =>
        `<button type="button" data-index="${i}" aria-selected="${i === 0}">
          <span>${example.section}</span>${example.title}
        </button>`,
    )
    .join("");
}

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
  const list = currentExamples();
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
  currentExamples()[index].paint(main, last);
  armExports(main);
});

renderNav();
show(0);
