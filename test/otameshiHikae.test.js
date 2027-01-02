/**
 * お試しモードの控えの付け替え（src/otameshi.js）：本物の localStorage に触らず、終えたら跡を残さない。
 * 窓（window・Storage）は、ブラウザと同じ形（手は Storage.prototype にある）の偽物にする
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');

function 窓を作る({ 本物 = {}, 印 } = {}) {
  const 中身 = new WeakMap();
  class Storage {
    getItem(k) {
      return 中身.get(this).get(String(k)) ?? null;
    }
    setItem(k, v) {
      中身.get(this).set(String(k), String(v));
    }
    removeItem(k) {
      中身.get(this).delete(String(k));
    }
    key(i) {
      return [...中身.get(this).keys()][i] ?? null;
    }
    clear() {
      中身.get(this).clear();
    }
    get length() {
      return 中身.get(this).size;
    }
  }
  const 作る = (元) => {
    const s = new Storage();
    中身.set(s, new Map(Object.entries(元)));
    return s;
  };
  const localStorage = 作る(本物);
  const sessionStorage = 作る(印 ? { 'kyudo-otameshi': 印 } : {});
  let 読み直した = 0;
  Object.assign(globalThis, {
    Storage,
    sessionStorage,
    window: { localStorage, sessionStorage, location: { reload: () => 読み直した++ } },
  });
  delete require.cache[require.resolve('../src/otameshi')];
  const 中 = (s) => Object.fromEntries(中身.get(s));
  return {
    お試し: require('../src/otameshi'),
    localStorage,
    sessionStorage,
    本物の中: () => 中(localStorage),
    仮の中: () => 中(sessionStorage),
    読み直した: () => 読み直した,
  };
}

test('お試し中の localStorage は、本物の控えを読まず・書かず・消さない', () => {
  const 本物 = { 'archery-score-storage': '本物の記録' };
  const 窓 = 窓を作る({ 本物, 印: '大学' });
  assert.equal(窓.お試し.お試し中(), true);
  assert.equal(窓.お試し.お試しの種類(), '大学');
  const 控え = 窓.localStorage;
  assert.equal(控え.getItem('archery-score-storage'), null);
  assert.equal(控え.length, 0);
  控え.setItem('archery-score-storage', 'お試しの記録');
  控え.setItem('乙', '2');
  assert.equal(控え.getItem('archery-score-storage'), 'お試しの記録');
  assert.deepEqual(
    [控え.length, 控え.key(0), 控え.key(1), 控え.key(2)],
    [2, 'archery-score-storage', '乙', null]
  );
  控え.removeItem('乙');
  assert.equal(控え.length, 1);
  控え.clear();
  assert.equal(控え.length, 0);
  assert.equal(窓.sessionStorage.getItem('kyudo-otameshi'), '大学', 'お試しの印は clear で消えない');
  assert.deepEqual(窓.本物の中(), 本物);
});

test('お試しを終えると控えと印が消え、そのあと店が書き出しても残らない', () => {
  const 窓 = 窓を作る({ 本物: { 甲: '1' }, 印: '高校' });
  窓.localStorage.setItem('archery-score-storage', 'お試し');
  窓.sessionStorage.setItem('読み込み直しの控え:分析', 'x');
  窓.sessionStorage.setItem('ほか', '残す');
  窓.お試し.お試しを終える();
  窓.localStorage.setItem('archery-score-storage', '頁を離れるときの書き出し');
  assert.deepEqual(窓.仮の中(), { ほか: '残す' });
  assert.deepEqual(窓.本物の中(), { 甲: '1' });
  assert.equal(窓.読み直した(), 1);
});

test('お試しでないときは何も付け替えない。知らない印・知らない種類は無いものとして扱う', () => {
  for (const 印 of [undefined, '中学']) {
    const 窓 = 窓を作る({ 印 });
    assert.equal(窓.お試し.お試し中(), false);
    assert.equal(窓.お試し.お試しでは断る(), false);
    窓.localStorage.setItem('甲', '1');
    assert.deepEqual(窓.本物の中(), { 甲: '1' });
    窓.お試し.お試しを始める('中学');
    assert.equal(窓.読み直した(), 0);
    窓.お試し.お試しを始める('一般');
    assert.equal(窓.sessionStorage.getItem('kyudo-otameshi'), '一般');
    assert.equal(窓.読み直した(), 1);
  }
});
