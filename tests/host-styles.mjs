// SPDX-License-Identifier: MPL-2.0
// These callbacks also run in Firefox via WebDriver BiDi.
export function addHostStyles() {
  const style = document.createElement('style');
  style.textContent = `
    html { font-size: 20px }
    body {
      font: italic bold 23px/2 serif;
      text-transform: uppercase;
      white-space: nowrap;
      text-indent: 1em;
      word-spacing: 4px;
      text-align: right;
    }
    body > * { --spacing: 14px; --text-sm: 27px; --font-sans: monospace }
    button, input { font-size: 30px !important; padding: 20px !important }
  `;
  document.head.append(style);
}

export function panelMetrics() {
  const root = document.querySelector('marukyu-marble-ui').shadowRoot;
  const panel = root.querySelector('#bm-overlay');
  const metrics = {};
  for (const el of [
    panel,
    root.querySelector('#bm-button-flyto'),
    root.querySelector('#bm-dest-input-py'),
  ]) {
    const style = getComputedStyle(el);
    metrics[el.id] = [
      el.offsetWidth,
      el.offsetHeight,
      style.fontSize,
      style.fontStyle,
      style.fontWeight,
      style.textTransform,
      style.textIndent,
      style.whiteSpace,
      style.wordSpacing,
    ];
  }
  // Use a string because the BiDi helper transfers primitive results.
  return JSON.stringify(metrics);
}

export function hostButtonStyle() {
  const parent = document.createElement('div');
  parent.style.cssText = '--tw-border-style: dashed; --tw-ring-color: rgb(200 5 80)';
  const button = document.createElement('button');
  button.style.border = '2px var(--tw-border-style, solid) var(--tw-ring-color, green)';
  parent.append(button);
  document.body.append(parent);
  const style = getComputedStyle(button);
  const value = [style.borderTopStyle, style.borderTopColor].join(' ');
  parent.remove();
  return value;
}
