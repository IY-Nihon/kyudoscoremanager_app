'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { 横向きのずれを戻す } = require('../src/zureModoshi');

const 窓を作る = (scrollY) => {
  const 窓 = {
    scrollY,
    呼んだ: 0,
    addEventListener: (名, 手) => (窓[名] = 手),
    setTimeout: (手) => 手(),
    scrollTo: (_x, y) => {
      窓.呼んだ++;
      窓.scrollY = y;
    },
  };
  return 窓;
};

test('横にしてページが下へずれたままなら、0 に戻す', () => {
  const 窓 = 窓を作る(-62);
  横向きのずれを戻す(窓);
  assert.equal(窓.scrollY, -62);
  窓.resize();
  assert.equal(窓.scrollY, 0);
  assert.equal(窓.呼んだ, 1);
});

test('ずれていないとき・流してあるときは触らない', () => {
  for (const y of [0, 120]) {
    const 窓 = 窓を作る(y);
    横向きのずれを戻す(窓);
    窓.resize();
    assert.equal(窓.scrollY, y);
    assert.equal(窓.呼んだ, 0);
  }
});

test('窓が無い所（アプリ版）では何もしない', () => {
  横向きのずれを戻す(null);
  横向きのずれを戻す({});
});
