// Minimal DOM/Window stubs so src/adapter.js (browser branch) can load in Node.
const ctx = {
  clearRect() {}, fillRect() {}, beginPath() {}, roundRect() {}, arc() {},
  lineTo() {}, moveTo() {}, closePath() {}, fill() {}, stroke() {},
  fillText() {}, strokeText() {}, measureText() { return { width: 0 }; },
  createLinearGradient() { return { addColorStop() {} }; },
  save() {}, restore() {},
  set fillStyle(v) { this._fillStyle = v; },
  get fillStyle() { return this._fillStyle; },
  set strokeStyle(v) { this._strokeStyle = v; },
  get strokeStyle() { return this._strokeStyle; },
  set font(v) { this._font = v; },
  get font() { return this._font; },
  set textAlign(v) { this._textAlign = v; },
  get textAlign() { return this._textAlign; },
  set textBaseline(v) { this._textBaseline = v; },
  get textBaseline() { return this._textBaseline; },
  set lineWidth(v) { this._lineWidth = v; },
  get lineWidth() { return this._lineWidth; },
  set shadowColor(v) { this._shadowColor = v; },
  set shadowBlur(v) { this._shadowBlur = v; },
  set shadowOffsetX(v) { this._shadowOffsetX = v; },
  set shadowOffsetY(v) { this._shadowOffsetY = v; },
  set globalAlpha(v) { this._globalAlpha = v; },
  save() {}, restore() {},
  translate() {}, scale() {},
};
const canvas = {
  width: 750, height: 1334,
  getBoundingClientRect() { return { left: 0, top: 0, width: 750, height: 1334 }; },
  getContext() { return ctx; },
  addEventListener() {},
  style: {},
};
const document = {
  createElement(tag) {
    if (tag === 'canvas') return canvas;
    return { style: {}, addEventListener() {} };
  },
  getElementById() { return canvas; },
  body: { style: {}, appendChild() {}, prepend() {} },
};
const window = {
  addEventListener() {},
  requestAnimationFrame(cb) { return setTimeout(cb, 16); },
  cancelAnimationFrame() {},
  setTimeout,
  clearTimeout,
  performance: { now: () => Date.now() },
};

globalThis.document = document;
globalThis.window = window;
globalThis.performance = window.performance;
globalThis.HTMLCanvasElement = class {};
