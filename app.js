// WeChat Mini-game entry point.
// Adapts the shared engine (which uses `src/adapter.js`) to the WeChat runtime.
import Engine from './src/engine.js';

// The engine's adapter auto-detects `wx` and uses wx.createCanvas / wx.onTouch*.
// Just boot the engine; WeChat drives the render loop via requestAnimationFrame
// which the adapter routes to wx.requestAnimationFrame.
new Engine();
