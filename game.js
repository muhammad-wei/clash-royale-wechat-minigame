// WeChat Mini-game entry point (WeChat requires game.js as the main entry).
// Boots the shared engine; src/adapter.js auto-detects `wx` and uses
// wx.createCanvas / wx.onTouch* / wx.requestAnimationFrame.
import Engine from './src/engine.js';

new Engine();
