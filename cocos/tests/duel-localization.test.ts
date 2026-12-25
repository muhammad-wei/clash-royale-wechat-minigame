import assert from 'node:assert/strict';
import test from 'node:test';
import {
  duelText,
  localizeDuelCardKind,
  localizeDuelCardName,
  resolveDuelLocale,
} from '../assets/scripts/duel/DuelLocalization';

test('device language resolves to Simplified Chinese or English fallback', () => {
  assert.equal(resolveDuelLocale('zh-CN'), 'zh-CN');
  assert.equal(resolveDuelLocale('zh-Hans'), 'zh-CN');
  assert.equal(resolveDuelLocale('en-US'), 'en');
  assert.equal(resolveDuelLocale(undefined), 'en');
});

test('core menu and battle labels are localized in both supported languages', () => {
  assert.equal(duelText('zh-CN', 'startBattle'), '开始战斗');
  assert.equal(duelText('en', 'startBattle'), 'START BATTLE');
  assert.equal(duelText('zh-CN', 'playAgain'), '再来一局');
  assert.equal(duelText('en', 'playAgain'), 'PLAY AGAIN');
});

test('card names and kinds use the same locale as the battle UI', () => {
  assert.equal(localizeDuelCardName('zh-CN', 'squire', 'Squire'), '新兵');
  assert.equal(localizeDuelCardName('en', 'squire', 'Squire'), 'Squire');
  assert.equal(localizeDuelCardName('zh-CN', 'unknown-card', 'Unknown'), 'Unknown');
  assert.equal(localizeDuelCardKind('zh-CN', 'spell'), '法术');
  assert.equal(localizeDuelCardKind('en', 'building'), 'BUILDING');
});
