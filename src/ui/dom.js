// Small helpers for the panels.

// Builds one element, with what belongs inside it.
export function element(tag, className, text, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  node.append(...children);
  return node;
}

// The panels are asked for news ten times a second. These leave a panel alone when it
// says the same as before, because every write makes the browser lay out the page
// again, and a screen reader say it again.
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

const lastHtml = new WeakMap();
// For a node that nothing else writes to.
export function setHtml(node, html) {
  if (lastHtml.get(node) === html) return;
  lastHtml.set(node, html);
  node.innerHTML = html;
}

export function setLabel(node, label) {
  if (node.getAttribute('aria-label') !== label) node.setAttribute('aria-label', label);
}

export function setVariable(node, name, value) {
  if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
}

// How full a bar is, from 0 to 1.
export function setShare(bar, share) {
  const transform = `scaleX(${Math.min(1, Math.max(0, share)).toFixed(3)})`;
  if (bar.style.transform !== transform) bar.style.transform = transform;
}
