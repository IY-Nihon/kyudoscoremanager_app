'use strict';
/**
 * 部員（自分）の店の検査で使う、空の答えを返す偽の中継（/jibun）。
 *
 * 記録を直接読めない役の端末は、記録を中継の /jibun から受け取る（src/jibunKiroku.js）。中継の無い検査の土台では、
 * 前は直接読む道（古い中継のための逃げ道）に戻って動いていたが、12/11 にその道を外した。送る側を確かめる検査は、
 * 受け取る記録が無くてよいので、空の答えを返す中継を置く。
 *
 *   const 戻す = require('./helpers/jibunNoNiseChukei').置く();   …   戻す();
 */
const path = require('node:path');
const Module = require('node:module');

function 置く() {
  const 場所 = path.join(__dirname, '..', '..', 'src', 'geminiChukei.js');
  const 本物 = require(場所);
  const 前 = require.cache[場所];
  const m = new Module(場所, null);
  m.filename = 場所;
  m.loaded = true;
  m.exports = Object.assign({}, 本物, {
    中継がある: () => true,
    中継へfetch: async (道) => {
      if (道 !== '/jibun') return new Response('{}', { status: 404 });
      const 空 = { 記録: [], 外す: [], 消えた: [], 続き: null, 境目: { 記録: 0, ごみ箱: 0 } };
      return new Response(JSON.stringify(空), { status: 200 });
    },
  });
  require.cache[場所] = m;
  return () => {
    if (前) require.cache[場所] = 前;
    else delete require.cache[場所];
  };
}

module.exports = { 置く };
