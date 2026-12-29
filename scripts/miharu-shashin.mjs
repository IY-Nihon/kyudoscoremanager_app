/**
 * 画面の見張り（e2e/miharu.js）が残した写しを、写真に並べる：node scripts/miharu-shashin.mjs <名> <出す場所> [印…]
 * 1 枚に並べて、目で見る。写しは DOM と CSS なので、検査を流し直さずに何度でも撮れる
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [名, 出す先, ...印たち] = process.argv.slice(2);
const 場 = path.join('.miharu', 名);
const 束 = process.env.PW_DIST || 'dist-emu';
const 種 = {
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
};
const 写したち = fs
  .readdirSync(場)
  .filter((f) => /^\d+\.json$/.test(f) && (!印たち.length || 印たち.includes(f.slice(0, -5))))
  .map((f) => JSON.parse(fs.readFileSync(path.join(場, f), 'utf8')))
  .sort(
    (a, b) => a.道.localeCompare(b.道) || Number(a.窓か) - Number(b.窓か) || a.題.localeCompare(b.題, 'ja')
  );
const 表 = new Map(写したち.map((d) => [d.印, d]));
const 口 = http
  .createServer((求, 返) => {
    const 道 = decodeURIComponent(new URL(求.url, 'http://x').pathname);
    const d = 表.get(道.slice(4));
    if (道.startsWith('/__s') && d) {
      返.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return void 返.end(
        `<!DOCTYPE html><html lang="ja">${d.html.replace('</head>', `<style>${d.css}</style><style>*{animation:none!important;transition:none!important}</style></head>`)}</html>`
      );
    }
    const f = path.join(束, 道);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return void 返.writeHead(404).end();
    返.writeHead(200, { 'Content-Type': 種[path.extname(f)] || 'application/octet-stream' });
    返.end(fs.readFileSync(f));
  })
  .listen(0);
const 港 = 口.address().port;
fs.mkdirSync(出す先, { recursive: true });
const 器 = await chromium.launch();
const 残り = [...写したち];
await Promise.all(
  Array.from({ length: 5 }, async () => {
    const 頁 = await 器.newPage({ deviceScaleFactor: 1 });
    for (let d; (d = 残り.shift());) {
      await 頁.setViewportSize({ width: d.幅, height: d.高 });
      await 頁.goto(`http://127.0.0.1:${港}/__s${d.印}`);
      await 頁.evaluate(async () => {
        await document.fonts.ready;
        for (const e of document.querySelectorAll('[data-ue],[data-hidari]')) {
          e.scrollTop = Number(e.dataset.ue || 0);
          e.scrollLeft = Number(e.dataset.hidari || 0);
        }
      });
      await 頁.screenshot({ path: path.join(出す先, `${d.印}.png`) });
    }
  })
);
fs.writeFileSync(
  path.join(出す先, 'jun.json'),
  JSON.stringify(写したち.map(({ 印, 題, 道, 窓か }) => ({ 印, 題, 道, 窓か })))
);
await 器.close();
口.close();
console.log(`${写したち.length} 枚 → ${出す先}`);
