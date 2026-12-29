/** 画面の見張り（e2e/miharu.js）の結果をまとめる：node scripts/miharu-matome.mjs [名…]（既定は .miharu の全部） */
import fs from 'node:fs';
import path from 'node:path';
const 名たち = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync('.miharu');
const 表 = new Map();
let 画面 = 0;
for (const 名 of 名たち) {
  const 場 = path.join('.miharu', 名);
  画面 += fs.readdirSync(場).filter((f) => f.endsWith('.json')).length;
  const 道 = path.join(場, 'mitsuketa.jsonl');
  if (!fs.existsSync(道)) continue;
  for (const 行 of fs.readFileSync(道, 'utf8').split('\n').filter(Boolean)) {
    const d = JSON.parse(行);
    if (d.種 !== '見つけた') {
      console.log('見張りの誤り', 名, d.文);
      continue;
    }
    for (const o of d.出) {
      const 鍵 = `${o.何}|${o.名}`;
      const v = 表.get(鍵) || { ...o, 機種: new Map() };
      if (!v.機種.has(名)) v.機種.set(名, { 印: d.印, 詳: o.詳, 箱: o.箱 });
      表.set(鍵, v);
    }
  }
}
console.log(`画面の種類 ${画面}・見つけた ${表.size} 種`);
let 前 = '';
for (const v of [...表.values()].sort(
  (a, b) => a.何.localeCompare(b.何, 'ja') || b.機種.size - a.機種.size
)) {
  if (v.何 !== 前) console.log(`\n■ ${(前 = v.何)}`);
  const [[名, 例]] = v.機種;
  console.log(`  ${v.名}｜${例.詳}｜${v.機種.size} 機種（${名} ${例.印}）`);
}
