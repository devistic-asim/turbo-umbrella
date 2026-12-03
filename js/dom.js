export function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "on") {
      for (const [event, fn] of Object.entries(value)) node.addEventListener(event, fn);
    } else if (key === "dataset") {
      for (const [name, data] of Object.entries(value)) node.dataset[name] = data;
    } else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of [].concat(children)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  node.replaceChildren();
}

export function field(label, control) {
  return h("label", { class: "field" }, [h("span", { text: label }), control]);
}

export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  const paths = {
    lock: "M7 10V8a5 5 0 0 1 10 0v2M6 10h12v10H6z",
    key: "M15 8a4 4 0 1 0-3.5 4H8v2H6v2H4v-2l4.2-4.2",
    search: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-3.5-3.5",
    plus: "M12 5v14M5 12h14",
    star: "M12 3.5l2.4 5 5.6.6-4.2 3.8 1.2 5.5L12 15.8 7 18.4l1.2-5.5L4 9.1l5.6-.6z",
  };
  path.setAttribute("d", paths[name] || paths.lock);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("stroke-linecap", "round");
  svg.append(path);
  return svg;
}

export function download(filename, text, type = "application/json") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = h("a", { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toast(message) {
  let node = document.querySelector("[data-testid=toast]");
  if (!node) {
    node = h("div", { class: "toast", role: "status", "data-testid": "toast" });
    document.body.append(node);
  }
  node.textContent = message;
  node.dataset.show = "true";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    node.dataset.show = "false";
  }, 4200);
}
