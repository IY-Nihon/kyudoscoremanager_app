/**
 * でたらめに押し続けて、壊れないかを見る（2027-01-02）。
 * 決まった手順の検査では当たらない順番（窓を開いたまま戻る・続けて別の画面へ など）を、お試しモードの画面で試す。
 * 乱数は種で決まるので、見つかったら同じ種で何度でも同じ順に流せる（待ち時間の揺れで変わることはある）。
 *
 *   node scripts/detarame.mjs <束> [種の始め=1] [種の数=8] [手数=150] [同時=4]
 *     GAMEN=375x667   画面の大きさ（既定は 390x844・320x568・1280x800・844x390 を順に）
 *     KEIKA=1         押した物を全部出す（見つかった種を追うとき）
 *     E=webkit        WebKit で流す
 *
 * 見張る物：画面の例外・console.error・落ちた画面（ErrorBoundary）・見える字の undefined/NaN/[object・横のはみ出し・
 * 何も押せない画面
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import * as 道具 from '@playwright/test';

const [束, 始め = '1', 数 = '8', 手数 = '150', 同時 = '4'] = process.argv.slice(2);
if (!束 || !fs.existsSync(path.join(束, 'index.html'))) {
  console.error('束の場所を渡してください（例：node scripts/detarame.mjs dist-emu-stitch）');
  process.exit(2);
}
const 型 = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};
const 配る = http
  .createServer((頼み, 返り) => {
    const 道 = decodeURIComponent(頼み.url.split('?')[0]);
    let 場所 = path.join(束, 道);
    if (!fs.existsSync(場所) || fs.statSync(場所).isDirectory()) 場所 = path.join(束, 'index.html');
    返り.writeHead(200, { 'content-type': 型[path.extname(場所)] || 'application/octet-stream' });
    fs.createReadStream(場所).pipe(返り);
  })
  .listen(0, '127.0.0.1');
await new Promise((解く) => 配る.once('listening', 解く));
const 元 = `http://127.0.0.1:${配る.address().port}`;

/** 種で決まる乱数（mulberry32） */
const 乱数を作る = (種) => () => {
  種 = (種 + 0x6d2b79f5) | 0;
  let t = Math.imul(種 ^ (種 >>> 15), 1 | 種);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const 大きさたち = process.env.GAMEN
  ? [process.env.GAMEN.split('x').map(Number)]
  : [
      [390, 844],
      [320, 568],
      [1280, 800],
      [844, 390],
    ];
// 外へ出る・お試しを終える物は押さない（終えるとログイン画面で、あとの手が無駄になる）
const 押さない =
  /お試しを終える|ログアウト|ログイン|登録する団体|Instagram|利用規約|プライバシー|アカウントを削除|ホームページ|PDF|ダウンロード/;
// お試しの束で前から出る、害の無い console.error
// access control checks … WebKit が、読み込み直しで切れた通信をこう言う
const 数えない = /access control checks|net::ERR_|Failed to load resource|AppCheck|favicon|downloadable font/;

const 画面を見る = () => {
  const 見える = (節) => {
    const 箱 = 節.getBoundingClientRect();
    if (箱.width < 4 || 箱.height < 4) return null;
    const [x, y] = [箱.left + 箱.width / 2, 箱.top + 箱.height / 2];
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
    const 上 = document.elementFromPoint(x, y);
    return 上 && (節.contains(上) || 上.contains(節)) ? { x, y } : null;
  };
  const 出 = [];
  for (const 節 of document.querySelectorAll(
    'button,[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=slider],a[href],input,textarea,select,[tabindex="0"]'
  )) {
    if (節.getAttribute('aria-disabled') === 'true' || 節.disabled) continue;
    const 所 = 見える(節);
    if (!所) continue;
    出.push({
      ...所,
      欄: /^(INPUT|TEXTAREA)$/.test(節.tagName),
      名: (節.getAttribute('aria-label') || 節.innerText || 節.placeholder || 節.tagName).trim().slice(0, 40),
    });
  }
  const 字 = document.body.innerText;
  const 変な字 = 字.match(/.{0,20}(\bundefined\b|\bNaN\b|\[object |\bnull\b|Infinity).{0,20}/);
  return {
    出,
    変な字: 変な字 && 変な字[0],
    はみ出し: document.documentElement.scrollWidth - innerWidth,
    ずれ: [window.scrollX, window.scrollY],
    落ちた: /予期せぬエラー|表示できませんでした/.test(字) ? 字.slice(0, 120) : '',
  };
};

const 器 = await 道具[process.env.E || 'chromium'].launch();
const 見つけた = [];
async function 一つ流す(種) {
  const 乱 = 乱数を作る(種);
  const 選ぶ = (並び) => 並び[Math.floor(乱() * 並び.length)];
  const [width, height] = 大きさたち[種 % 大きさたち.length];
  const 場 = await 器.newContext({ viewport: { width, height }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const 頁 = await 場.newPage();
  const 手たち = [];
  const 前に出た = new Set();
  const 知らせる = (種類, 訳) => {
    const 鍵 = 種類 + String(訳).slice(0, 80);
    if (前に出た.has(鍵)) return;
    前に出た.add(鍵);
    見つけた.push({
      種,
      画面: `${width}x${height}`,
      手: 手たち.length,
      種類,
      訳: String(訳).slice(0, 400),
      前: 手たち.slice(-8),
    });
  };
  頁.on('pageerror', (誤り) => !数えない.test(誤り.message) && 知らせる('例外', 誤り.stack || 誤り.message));
  頁.on(
    'console',
    (文) => 文.type() === 'error' && !数えない.test(文.text()) && 知らせる('console.error', 文.text())
  );
  頁.on('popup', (窓) => 窓.close().catch(() => {}));
  頁.on('dialog', (窓) => 窓.dismiss().catch(() => {}));
  await 場.route('**/*', (道) => (道.request().url().startsWith(元) ? 道.continue() : 道.abort()));
  await 頁.goto(元);
  await 頁.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await 頁.getByText(種 % 3 ? '大学' : '高校', { exact: true }).click();
  await 頁.getByTestId('お試しを始める').click();
  // 4 回に 1 回は、初めの案内を出したまま押し続ける
  const 飛ばす = 頁.getByText('スキップ', { exact: true });
  await 飛ばす.waitFor({ timeout: 60_000 });
  if (乱() < 0.75) await 飛ばす.click();
  // 半分は管理者モードで（直す・消すのボタンが増える）
  if (種 % 2) {
    await 飛ばす.click({ timeout: 1000 }).catch(() => {});
    await 頁.getByRole('tab', { name: '設定' }).click();
    await 頁.getByRole('switch', { name: '管理者モード' }).click();
  }
  let 空の回 = 0;
  for (let 手 = 0; 手 < Number(手数); 手++) {
    const 様 = await 頁.evaluate(画面を見る).catch(() => null);
    if (!様) {
      await 頁.waitForTimeout(300);
      continue;
    }
    if (様.変な字) 知らせる('変な字', 様.変な字);
    if (様.はみ出し > 1) 知らせる('横のはみ出し', 様.はみ出し);
    if (様.ずれ[0] || 様.ずれ[1]) 知らせる('ページがずれた', 様.ずれ);
    if (様.落ちた) 知らせる('落ちた画面', 様.落ちた);
    const 候補 = 様.出.filter((一つ) => !押さない.test(一つ.名));
    if (!候補.length) {
      if (++空の回 >= 12) {
        知らせる('何も押せない', `${頁.url()} ${手たち.slice(-3).join(' → ')}`);
        if (process.env.SHOT) await 頁.screenshot({ path: `${process.env.SHOT}/detarame-${種}-osenai.png` });
        await 頁.reload();
        空の回 = 0;
      }
      await 頁.waitForTimeout(300);
      continue;
    }
    空の回 = 0;
    const くじ = 乱();
    try {
      if (くじ < 0.06) {
        手たち.push('戻る');
        // 閉じた窓の履歴は、消える動きのあとで片付く。その前に見ると「窓が開いている」と取り違えるので、少し待ってから戻る
        await 頁.waitForTimeout(700);
        const [タブ, 窓] = await 頁.evaluate(() => [
          (document.querySelector('[role=tab][aria-selected=true]') || {}).innerText || '',
          !!(history.state && history.state.__窓),
        ]);
        await 頁.evaluate(() => history.back());
        await 頁.waitForTimeout(400);
        if (!頁.url().startsWith(元)) {
          // 記録の画面（いちばん初め）で窓も無ければ、外へ出るのが正しい
          if (窓 || !タブ.includes('記録'))
            知らせる('アプリの外へ出た', `${タブ.replace(/\s/g, '')}${窓 ? '・窓' : ''}`);
          await 頁.goForward();
          if (process.env.KEIKA)
            console.log(
              種,
              await 頁.evaluate(() => JSON.parse(sessionStorage.getItem('履歴の動き') || '[]').join('\n'))
            );
          await 頁.getByRole('tab', { name: '記録' }).waitFor({ timeout: 30_000 });
        }
      } else if (くじ < 0.09) {
        手たち.push('Escape');
        await 頁.keyboard.press('Escape');
      } else if (くじ < 0.16) {
        const 先 = 選ぶ(候補);
        const 量 = (乱() - 0.4) * 900;
        手たち.push(`流す ${Math.round(量)}`);
        await 頁.mouse.move(先.x, 先.y);
        await 頁.mouse.wheel(乱() < 0.3 ? 量 : 0, 量);
      } else {
        const 先 = 選ぶ(候補);
        const 二度 = 乱() < 0.08;
        手たち.push((先.名.replace(/\s+/g, ' ') || '（名なし）') + (二度 ? '×2' : ''));
        await 頁.mouse.click(先.x, 先.y, { clickCount: 二度 ? 2 : 1 });
        if (先.欄) {
          const 文 = 選ぶ(['あ', '12', '0', '-5', '山田 太郎', '😀', '9999999', '   ', '<b>x</b>', '１２']);
          手たち.push(`打つ「${文}」`);
          await 頁.keyboard.insertText(文);
          if (乱() < 0.4) await 頁.keyboard.press('Enter');
        }
      }
    } catch (誤り) {
      if (/closed|crash/i.test(String(誤り))) {
        知らせる('頁が閉じた', 誤り.message);
        break;
      }
    }
    await 頁.waitForTimeout(選ぶ([0, 30, 120, 400]));
    if (process.env.KEIKA)
      console.log(
        種,
        手,
        手たち[手たち.length - 1],
        '｜',
        ...(await 頁
          .evaluate(() => [
            location.pathname,
            (document.querySelector('[role=tab][aria-selected=true]') || {}).innerText?.replace(/\s/g, ''),
            history.length,
            JSON.stringify(history.state),
          ])
          .catch(() => ['読めない']))
      );
  }
  if (process.env.SHOT) await 頁.screenshot({ path: `${process.env.SHOT}/detarame-${種}.png` });
  await 場.close();
}
const 種たち = Array.from({ length: Number(数) }, (_, 番) => Number(始め) + 番);
await Promise.all(
  Array.from({ length: Number(同時) }, async () => {
    for (let 種 = 種たち.shift(); 種 !== undefined; 種 = 種たち.shift())
      await 一つ流す(種).catch((誤り) =>
        見つけた.push({ 種, 種類: '流せなかった', 訳: 誤り.message.slice(0, 300), 前: [] })
      );
  })
);
await 器.close();
配る.close();
for (const 一つ of 見つけた) {
  console.log(`\n■ 種 ${一つ.種}（${一つ.画面 || '-'}）${一つ.手 ?? '-'} 手目 ${一つ.種類}：${一つ.訳}`);
  if (一つ.前.length) console.log('   ' + 一つ.前.join(' → '));
}
console.log(`\n${数} 通り × ${手数} 手。見つけた物 ${見つけた.length}`);
