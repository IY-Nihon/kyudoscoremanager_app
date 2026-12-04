/**
 * 写真の読み取りを待つ間の段階（src/ocrDankai.js）の検査。
 *
 *   npm test
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const 段 = require('../src/ocrDankai');

test('記録表の予定は 形 → 端末。端末で読まないときと立ち順表は 1 段', () => {
  assert.deepEqual(段.予定の段('record', true), ['形', '端末']);
  assert.deepEqual(段.予定の段('record', false), ['形']);
  assert.deepEqual(段.予定の段('lineup', true), ['立ち順']);
});

test('始めると前の段が閉じ、済んだ段にかかった秒が付く。まだの段は後ろに薄く出る', () => {
  let 段たち = 段.段を始める([], '形', 1000);
  let 並び = 段.見せる並び(段たち, 段.予定の段('record', true));
  assert.deepEqual(
    並び.map((x) => [x.鍵, x.様子]),
    [
      ['形', '今'],
      ['端末', 'まだ'],
    ]
  );
  段たち = 段.段を始める(段たち, '端末', 35000);
  並び = 段.見せる並び(段たち, 段.予定の段('record', true));
  assert.deepEqual(
    並び.map((x) => [x.鍵, x.様子, x.秒]),
    [
      ['形', '済み', 34],
      ['端末', '今', null],
    ]
  );
  assert.equal(並び[0].名, 'AIが名前と表の形を読み取る');
});

test('読み直しの段は入ったときだけ足し、端末の読み直しは別の名前で出る', () => {
  let 段たち = 段.段を始める([], '形', 0);
  段たち = 段.段を始める(段たち, '端末', 30000);
  段たち = 段.段を始める(段たち, '人数', 36000);
  段たち = 段.段を始める(段たち, '端末2', 60000);
  const 並び = 段.見せる並び(段たち, 段.予定の段('record', true));
  assert.deepEqual(
    並び.map((x) => [x.鍵, x.様子, x.秒]),
    [
      ['形', '済み', 30],
      ['端末', '済み', 6],
      ['人数', '済み', 24],
      ['端末2', '今', null],
    ]
  );
  assert.equal(並び[2].名, '人数が合わないので、AIがもう一度読み取る');
  assert.equal(並び[3].名, 'この端末で○×を読み直す');
});

test('同じ段を続けて始めても重ねない', () => {
  const 段たち = 段.段を始める(段.段を始める([], '形', 0), '形', 5000);
  assert.equal(段たち.length, 1);
  assert.equal(段たち[0].終わり, null);
});
