/**
 * adapter.js
 * Cross-platform bridge: WeChat Mini-game <-> Browser.
 *
 * WeChat mini-games provide `wx` with `wx.createCanvas()`, `wx.onTouchStart`,
 * `wx.onTouchMove`, `wx.onTouchEnd`, `wx.createImage()`, and a CanvasRenderingContext2D
 * that is a subset of HTML5 Canvas 2D. This module exposes a single uniform API
 * so the rest of the engine never branches on platform.
 */

const adapter = (() => {
  const isWeChat = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';

  // ---------- Canvas / context ----------
  let canvas;
  let ctx;

  if (isWeChat) {
    canvas = wx.createCanvas();
    // Use logical 750x1334 so drawing coords match the engine. WeChat scales
    // the canvas to the device automatically.
    canvas.width = 750;
    canvas.height = 1334;
    ctx = canvas.getContext('2d');
  } else {
    const existing = document.getElementById('game');
    if (existing) {
      canvas = existing;
    } else {
      canvas = document.createElement('canvas');
      canvas.width = 750;
      canvas.height = 1334;
      document.body.style.margin = '0';
      document.body.style.background = '#0b0f19';
      document.body.style.display = 'flex';
      document.body.style.justifyContent = 'center';
      document.body.style.alignItems = 'center';
      document.body.style.minHeight = '100vh';
      document.body.appendChild(canvas);
    }
    canvas.width = 750;
    canvas.height = 1334;
    ctx = canvas.getContext('2d');
  }

  // ---------- Image loading ----------
  function loadImage(src) {
    let img;
    if (isWeChat) {
      img = wx.createImage();
    } else {
      img = new Image();
    }
    return new Promise((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('failed to load ' + src));
      img.src = src;
    });
  }

  // ---------- Input normalization ----------
  // We emit {type:'touchstart'|'touchmove'|'touchend', touches:[{x,y}]} on canvas.
  const handlers = [];
  function onInput(handler) { handlers.push(handler); }

  function fire(type, points) {
    for (const h of handlers) h({ type, touches: points });
  }

  if (isWeChat) {
    wx.onTouchStart((e) => fire('touchstart', normalizeWeChatTouches(e.touches)));
    wx.onTouchMove((e) => fire('touchmove', normalizeWeChatTouches(e.touches)));
    wx.onTouchEnd((e) => fire('touchend', normalizeWeChatTouches(e.changedTouches)));
    wx.onTouchCancel((e) => fire('touchend', normalizeWeChatTouches(e.changedTouches)));
  } else {
    const rect = () => canvas.getBoundingClientRect();
    const toPoints = (e) => {
      const r = rect();
      const sx = canvas.width / r.width;
      const sy = canvas.height / r.height;
      return Array.from(e.touches || [e]).map((t) => ({
        x: (t.clientX - r.left) * sx,
        y: (t.clientY - r.top) * sy,
      }));
    };
    canvas.addEventListener('mousedown', (e) => {
      e.preventDefault(); fire('touchstart', toPoints(e));
    });
    window.addEventListener('mousemove', (e) => {
      if (e.buttons & 1) { e.preventDefault(); fire('touchmove', toPoints(e)); }
    });
    window.addEventListener('mouseup', (e) => { e.preventDefault(); fire('touchend', toPoints(e)); });
    canvas.addEventListener('touchstart', (e) => { e.preventDefault(); fire('touchstart', toPoints(e)); }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { e.preventDefault(); fire('touchmove', toPoints(e)); }, { passive: false });
    canvas.addEventListener('touchend', (e) => { e.preventDefault(); fire('touchend', toPoints(e)); });
  }

  function normalizeWeChatTouches(touches) {
    const out = [];
    for (let i = 0; i < touches.length; i++) {
      const t = touches[i];
      // WeChat touch coords are already in physical px; map to logical 750 wide.
      const sx = canvas.width / (wx.getSystemInfoSync ? wx.getSystemInfoSync().screenWidth : 750);
      const sy = canvas.height / (wx.getSystemInfoSync ? wx.getSystemInfoSync().screenHeight : 1334);
      out.push({ x: t.clientX * sx, y: t.clientY * sy });
    }
    return out;
  }

  // ---------- Timing ----------
  // Defensive: WeChat simulators may not expose wx.requestAnimationFrame.
  // Try wx API first, then global, then setTimeout fallback.
  const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function')
    ? performance.now()
    : Date.now();

  let raf, caf, st;

  if (isWeChat) {
    if (typeof wx.requestAnimationFrame === 'function') {
      raf = (cb) => wx.requestAnimationFrame(cb);
      caf = (id) => wx.cancelAnimationFrame(id);
    } else if (typeof globalThis.requestAnimationFrame === 'function') {
      // global rAF (some WeChat environments expose it globally)
      raf = (cb) => globalThis.requestAnimationFrame(cb);
      caf = (id) => globalThis.cancelAnimationFrame(id);
    } else {
      // setTimeout polyfill
      raf = (cb) => globalThis.setTimeout(cb, 16);
      caf = (id) => globalThis.clearTimeout(id);
    }
    if (typeof wx.setTimeout === 'function') {
      st = (fn, ms) => wx.setTimeout(fn, ms);
    } else {
      st = (fn, ms) => globalThis.setTimeout(fn, ms);
    }
  } else {
    raf = (cb) => window.requestAnimationFrame(cb);
    caf = (id) => window.cancelAnimationFrame(id);
    st = (fn, ms) => window.setTimeout(fn, ms);
  }

  const requestAnimationFrame = raf;
  const cancelAnimationFrame = caf;
  const setTimeout = st;

  return {
    isWeChat,
    canvas,
    ctx,
    width: 750,
    height: 1334,
    loadImage,
    onInput,
    requestAnimationFrame,
    cancelAnimationFrame,
    setTimeout,
    now,
    clear() { ctx.clearRect(0, 0, 750, 1334); },
  };
})();

export default adapter;
