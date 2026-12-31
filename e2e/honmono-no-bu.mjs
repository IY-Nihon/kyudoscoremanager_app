/**
 * お試しモードと同じ中身（src/otameshiNoBu.js の架空の部。1 年分）の団体を、検証環境に作る（STG_KANRI=1 のときだけ。
 * e2e/stg-kanri.mjs）。流す列（worker）ごとに 1 つ作る。検査が落ちると Playwright は列を作り直すので、団体も新しくなる
 */
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { toFields } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る, 文書の根, 管理 } from './emu-dantai.mjs';

const { 架空の部を作る } = createRequire(import.meta.url)('../src/otameshiNoBu.js');
const 作った = new Map();

async function まとめて書く(団体, 物たち) {
  const 頭 = 文書の根.replace('https://firestore.googleapis.com/v1/', '');
  for (let 番 = 0; 番 < 物たち.length; 番 += 100) {
    const 返り = await fetch(`${文書の根}:commit`, {
      method: 'POST',
      headers: { ...管理, 'Content-Encoding': 'gzip' }, // 1 年分で 5MB ほど。縮めないと送るだけで 50 秒かかる
      body: zlib.gzipSync(
        JSON.stringify({
          writes: 物たち.slice(番, 番 + 100).map(([道, 中身]) => ({
            update: { name: `${頭}/groups/${団体}/${道}`, fields: toFields(中身) },
          })),
        })
      ),
    });
    if (!返り.ok) throw new Error(`架空の部を書けない（${返り.status}）`);
  }
}

/** @param {'高校'|'大学'} 種類  @param {Date} [時] 画面の時計を替えた検査は、その時刻までの記録を入れる */
export function 本物の部(種類, 時) {
  const 鍵 = 種類 + (時 ? 時.getTime() : '');
  if (!作った.has(鍵))
    作った.set(
      鍵,
      (async () => {
        const 今 = 時 ? 時.getTime() : Date.now();
        const 部 = 架空の部を作る(種類, 今);
        const 団体 = await 検査の団体を作る('otameshi');
        const 日時を = (物) => ({ ...物, lastModified: new Date(Math.min(物.lastModified, Date.now())) });
        await まとめて書く(団体, [
          ['config/app_settings', 部.設定],
          ...部.部員.map((人) => [`members/${人.id}`, 日時を(人)]),
          ...部.記録.map((記録) => [`sessions/${記録.id}`, { ...日時を(記録), date: new Date(記録.date) }]),
          ...部.練習日.map((日) => [`officialPracticeDays/${日}`, { date: 日, created: new Date() }]),
        ]);
        return 団体;
      })()
    );
  return 作った.get(鍵);
}
