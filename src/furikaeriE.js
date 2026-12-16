'use strict';

/**
 * 年のふりかえりの「まとめの 1 枚」を canvas に描く（web だけ）。画面に出すのも保存するのも同じ絵。
 * 一年の矢を 1 射ずつ点にし、月ごとに並べる（金が的中）。部の名前は入れない（2026-12-04 本人）。
 */
const { 色 } = require('./iro.js');

const 大きさ = Object.freeze({ 縦長: { 幅: 1080, 高: 1920 }, 正方形: { 幅: 1080, 高: 1080 } });
const 字体 = '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Yu Gothic UI", "Noto Sans JP", sans-serif';

/** 一番多い月が枠に入る中で、点がいちばん大きくなる行の数と間隔 */
function 点の並び(最多, 幅, 高) {
  let 良 = { 行: 1, 間: 0 };
  for (let 行 = 1; 行 <= 40; 行++) {
    const 間 = Math.min(高 / 行, 幅 / Math.ceil(最多 / 行));
    if (間 > 良.間) 良 = { 行, 間 };
  }
  return 良;
}

/**
 * @param {any} 絵 canvas の 2d の文脈
 * @param {{数:any, 名前:string, 仲間の名前?:string, 形:'縦長'|'正方形'}} 中身
 */
function まとめを描く(絵, { 数, 名前, 仲間の名前, 形 }) {
  const { 幅, 高 } = 大きさ[形];
  const 縦 = 形 === '縦長';
  const 端 = 84;
  const 字 = (文, x, y, 級, 色名, { 太 = false, 幅: 上限 = 幅 - 端 * 2, 寄せ = 'left' } = {}) => {
    let 今 = 級;
    do {
      絵.font = `${太 ? 700 : 400} ${今}px ${字体}`;
      今 -= 2;
    } while (今 > 18 && 絵.measureText(文).width > 上限);
    絵.fillStyle = 色名;
    絵.textAlign = 寄せ;
    絵.fillText(文, x, y);
  };
  絵.fillStyle = 色.振返_紺;
  絵.fillRect(0, 0, 幅, 高);
  絵.textBaseline = 'alphabetic';

  // 頭：年と名前・題
  let y = 縦 ? 170 : 92;
  字(`${数.年}年のまとめ`, 端, y, 縦 ? 38 : 30, 色.振返_薄い);
  y += 縦 ? 96 : 66;
  字(`${名前}さんは`, 端, y, 縦 ? 60 : 44, 色.振返_字, { 太: true });
  y += 縦 ? 108 : 72;
  字(`「${数.題.題}」`, 端 - (縦 ? 40 : 28), y, 縦 ? 88 : 60, 色.振返_金, { 太: true, 幅: 幅 - 端 * 2 + 40 });
  y += 縦 ? 66 : 46;
  字(数.題.訳, 端, y, 縦 ? 34 : 27, 色.振返_薄い);

  // 一年の矢。射の無い月は月の字だけ残す
  y += 縦 ? 56 : 34;
  const 数字の高 = 縦 ? 460 : 262;
  const 段の高 = (高 - 数字の高 - y) / 12;
  const 左 = 端 + 84;
  const 右 = 幅 - 端 - 92;
  const 最多 = Math.max(...数.月たち.map((月) => 月.射), 1);
  const { 行, 間 } = 点の並び(最多, 右 - 左, 段の高 * 0.8);
  数.月たち.forEach((月, 番) => {
    const 上 = y + 番 * 段の高;
    const 中 = 上 + 段の高 * 0.4;
    const 一番 = 数.一番の月 && 数.一番の月.月 === 月.月;
    const 級 = Math.min(30, 段の高 * 0.5);
    字(`${月.月}月`, 端, 中 + 級 * 0.36, 級, 月.射 ? 色.振返_薄い : 色.振返_線);
    月.印.forEach((中った, 射目) => {
      絵.fillStyle = 中った ? 色.振返_金 : 色.振返_外れ;
      絵.beginPath();
      絵.arc(左 + (Math.floor(射目 / 行) + 0.5) * 間, 上 + ((射目 % 行) + 0.5) * 間, 間 * (中った ? 0.42 : 0.3), 0, Math.PI * 2);
      絵.fill();
    });
    if (月.射)
      字(`${Math.round((月.的中 / 月.射) * 100)}%`, 幅 - 端, 中 + 級 * 0.36, 級, 一番 ? 色.振返_金 : 色.振返_薄い, {
        寄せ: 'right',
        太: 一番,
      });
  });

  // 数。3 つずつ
  const 箱 = [
    [数.射.toLocaleString('ja-JP'), '射'],
    [`${数.率.toFixed(1)}%`, '的中率'],
    [`${数.皆中}回`, '皆中'],
    [String(数.通しの連中), '最高の連中'],
    [`${数.日数}日`, '弓を引いた日'],
    仲間の名前 ? [仲間の名前, '一番同じ立で引いた'] : [`${数.距離.km.toFixed(0)}km`, '矢が飛んだ距離'],
  ];
  const 数の上 = 高 - 数字の高 + (縦 ? 24 : 6);
  絵.strokeStyle = 色.振返_線;
  絵.lineWidth = 2;
  絵.beginPath();
  絵.moveTo(端, 数の上);
  絵.lineTo(幅 - 端, 数の上);
  絵.stroke();
  const 列幅 = (幅 - 端 * 2) / 3;
  箱.forEach(([値, 名], 番) => {
    const x = 端 + (番 % 3) * 列幅;
    const 下 = 数の上 + (番 < 3 ? 1 : 2) * (縦 ? 150 : 96) - (縦 ? 56 : 34);
    字(値, x, 下, 縦 ? 58 : 42, 色.振返_字, { 太: true, 幅: 列幅 - 20 });
    字(名, x, 下 + (縦 ? 42 : 30), 縦 ? 28 : 22, 色.振返_薄い, { 幅: 列幅 - 20 });
  });
  const 足 = 高 - (縦 ? 56 : 22);
  字('弓道部的中ノート', 端, 足, 縦 ? 28 : 20, 色.振返_薄い);
  字('点 1 つが 1 射。金が的中', 幅 - 端, 足, 縦 ? 28 : 20, 色.振返_薄い, { 寄せ: 'right' });
}

/** 絵を data URL で返す（web でなければ null） */
function まとめの絵(中身) {
  if (typeof document === 'undefined') return null;
  const 板 = document.createElement('canvas');
  板.width = 大きさ[中身.形].幅;
  板.height = 大きさ[中身.形].高;
  const 絵 = 板.getContext('2d');
  if (!絵) return null;
  まとめを描く(絵, 中身);
  return 板.toDataURL('image/png');
}

module.exports = { まとめの絵, まとめを描く, 点の並び, 大きさ };
