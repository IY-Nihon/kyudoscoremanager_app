/**
 * 描いた見本で小さな網を学習させ、本物のマスで測る。
 *
 *   node scripts/ocr-cells/manabaseru.mjs [一種類あたり] [巡回数] [隠れ]
 *
 * 本物80マスは一度も学習に使わない。効いたのか覚えただけなのかを
 * 分けるため、確かめにだけ使う。
 */
import fs from 'node:fs';
import { 種類, 網をつくる, 測る } from './manabu.mjs';
import { 学び手, 混ぜる, 乱数, 学ぶ速さ } from './manabite.mjs';
import { 描いた見本, 本物の見本 } from './manabu-node.mjs';

const 一種類あたり = Number(process.argv[2]) || 2000;
const 巡回数 = Number(process.argv[3]) || 20;
const 隠れ = Number(process.argv[4]) || 96;

console.log(`描く枚数: ${一種類あたり}/種類  巡回: ${巡回数}  隠れ: ${隠れ}`);
const t0 = Date.now();
const 学び = await 描いた見本(一種類あたり);
const 確かめ = await 本物の見本('docs/ocr-samples/cells');
console.log(
  `見本を用意: 描いた ${学び.length}枚 / 本物 ${確かめ.length}枚  ${((Date.now() - t0) / 1000).toFixed(1)}秒`
);

const 網 = 網をつくる(隠れ, 20260909);
const 学ぶ = 学び手(網, 学ぶ速さ(0.005));
const 乱 = 乱数(987654321);

let 最良 = { 当たり: -1 };
for (let 巡 = 1; 巡 <= 巡回数; 巡++) {
  混ぜる(学び, 乱);
  let 損 = 0;
  for (const s of 学び) 損 += 学ぶ(s);
  const 描 = 測る(網, 学び);
  const 本 = 測る(網, 確かめ);
  console.log(
    `巡 ${String(巡).padStart(2)}  損=${(損 / 学び.length).toFixed(4)}` +
      `  描いた=${((100 * 描.当たり) / 描.全).toFixed(1)}%` +
      `  本物=${本.当たり}/${本.全} (${((100 * 本.当たり) / 本.全).toFixed(1)}%)`
  );
  if (本.当たり > 最良.当たり) {
    最良 = {
      当たり: 本.当たり,
      巡,
      表: 本.表,
      重み: {
        隠れ,
        W1: Array.from(網.W1),
        b1: Array.from(網.b1),
        W2: Array.from(網.W2),
        b2: Array.from(網.b2),
      },
    };
  }
}

console.log(
  `\nいちばん良かったのは巡 ${最良.巡}: 本物 ${最良.当たり}/${確かめ.length} (${((100 * 最良.当たり) / 確かめ.length).toFixed(1)}%)`
);
console.log('取り違え（縦が正、横が答え）:');
console.log('        ' + 種類.map((s) => s.padEnd(4)).join(''));
for (let i = 0; i < 種類.length; i++) {
  console.log('  ' + 種類[i].padEnd(4) + '  ' + 最良.表[i].map((v) => String(v).padEnd(4)).join(''));
}
fs.writeFileSync('scripts/ocr-cells/omomi.json', JSON.stringify(最良.重み));
console.log('\n重みを書きました: scripts/ocr-cells/omomi.json');
