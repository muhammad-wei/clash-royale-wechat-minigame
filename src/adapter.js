/**
 * adapter.js
 * Cross-platform bridge: WeChat Mini-game <-> browser.
 */

const adapter = (() => {
  const isWeChat = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';
  let canvas;
  let ctx;
  let screenWidth = 750;
  let screenHeight = 1334;

  if (isWeChat) {
    canvas = wx.createCanvas();
    canvas.width = 750;
    canvas.height = 1334;
    ctx = canvas.getContext('2d');
    if (typeof wx.getSystemInfoSync === 'function') {
      const info = wx.getSystemInfoSync();
      screenWidth = info.screenWidth || screenWidth;
      screenHeight = info.screenHeight || screenHeight;
    }
  } else {
    canvas = document.getElementById('game');
    if (!canvas) {
      canvas = document.createElement('canvas');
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

  function loadImage(src) {
    const image = isWeChat ? wx.createImage() : new Image();
    return new Promise((resolve, reject) => {
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`failed to load ${src}`));
      image.src = src;
    });
  }

  const handlers = [];
  function onInput(handler) {
    if (typeof handler === 'function') handlers.push(handler);
  }

  function fire(type, points) {
    for (const handler of handlers) handler({ type, touches: points });
  }

  function normalizeWeChatTouches(touches = []) {
    const scaleX = canvas.width / screenWidth;
    const scaleY = canvas.height / screenHeight;
    return Array.from(touches).map((touch) => ({
      x: touch.clientX * scaleX,
      y: touch.clientY * scaleY,
    }));
  }

  if (isWeChat) {
    wx.onTouchStart((event) => fire('touchstart', normalizeWeChatTouches(event.touches)));
    wx.onTouchMove((event) => fire('touchmove', normalizeWeChatTouches(event.touches)));
    wx.onTouchEnd((event) => fire('touchend', normalizeWeChatTouches(event.changedTouches)));
    if (typeof wx.onTouchCancel === 'function') {
      wx.onTouchCancel((event) => fire('touchend', normalizeWeChatTouches(event.changedTouches)));
    }
  } else {
    const rect = () => canvas.getBoundingClientRect();
    const toPoints = (event) => {
      const bounds = rect();
      const scaleX = canvas.width / Math.max(1, bounds.width);
      const scaleY = canvas.height / Math.max(1, bounds.height);
      const points = event.touches?.length ? Array.from(event.touches) : [event];
      return points.map((touch) => ({
        x: (touch.clientX - bounds.left) * scaleX,
        y: (touch.clientY - bounds.top) * scaleY,
      }));
    };

    canvas.addEventListener('mousedown', (event) => {
      event.preventDefault();
      fire('touchstart', toPoints(event));
    });
    window.addEventListener('mousemove', (event) => {
      if (event.buttons & 1) {
        event.preventDefault();
        fire('touchmove', toPoints(event));
      }
    });
    window.addEventListener('mouseup', (event) => {
      event.preventDefault();
      fire('touchend', toPoints(event));
    });
    canvas.addEventListener('touchstart', (event) => {
      event.preventDefault();
      fire('touchstart', toPoints(event));
    }, { passive: false });
    canvas.addEventListener('touchmove', (event) => {
      event.preventDefault();
      fire('touchmove', toPoints(event));
    }, { passive: false });
    canvas.addEventListener('touchend', (event) => {
      event.preventDefault();
      fire('touchend', toPoints(event));
    }, { passive: false });
    canvas.addEventListener('touchcancel', (event) => {
      event.preventDefault();
      fire('touchend', []);
    }, { passive: false });
  }

  const now = () => (
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now()
  );

  let requestAnimationFrame;
  let cancelAnimationFrame;
  let setTimeoutFn;

  if (isWeChat) {
    if (typeof wx.requestAnimationFrame === 'function') {
      requestAnimationFrame = (callback) => wx.requestAnimationFrame(callback);
      cancelAnimationFrame = (id) => wx.cancelAnimationFrame?.(id);
    } else if (typeof globalThis.requestAnimationFrame === 'function') {
      requestAnimationFrame = (callback) => globalThis.requestAnimationFrame(callback);
      cancelAnimationFrame = (id) => globalThis.cancelAnimationFrame?.(id);
    } else {
      requestAnimationFrame = (callback) => globalThis.setTimeout(() => callback(now()), 16);
      cancelAnimationFrame = (id) => globalThis.clearTimeout(id);
    }
    setTimeoutFn = typeof wx.setTimeout === 'function'
      ? (callback, delay) => wx.setTimeout(callback, delay)
      : (callback, delay) => globalThis.setTimeout(callback, delay);
  } else {
    requestAnimationFrame = (callback) => window.requestAnimationFrame(callback);
    cancelAnimationFrame = (id) => window.cancelAnimationFrame(id);
    setTimeoutFn = (callback, delay) => window.setTimeout(callback, delay);
  }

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
    setTimeout: setTimeoutFn,
    now,
    clear() {
      ctx.clearRect(0, 0, 750, 1334);
    },
  };
})();

export default adapter;
