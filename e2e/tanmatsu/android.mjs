/** Android のエミュレーターの Chrome を動かす手。指は adb で画面そのものを叩き、ページの中は Playwright で見る。tashikame.mjs が使う */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { _android } from 'playwright';

const adb = (...引) => execFileSync('adb', 引, { encoding: 'utf8' }).trim();
const 待つ = (ms) => new Promise((解く) => setTimeout(解く, ms));
export const 名 = process.env.ANDROID_NAME || 'Android';
export let 版 = '';
let 端末;
let 枠;
let 頁;

export const js = (文, ...引) => 頁.evaluate(([文, 引]) => new Function(文).apply(null, 引), [文, 引]);
export const 手 = async (何, 引 = {}) => {
  if (何 === 'tap') adb('shell', 'input', 'tap', String(引.x), String(引.y));
  else if (何 === 'dragFromToForDuration')
    adb(
      'shell',
      'input',
      'swipe',
      ...[引.fromX, 引.fromY, 引.toX, 引.toY, 引.duration * 1000].map((n) => String(Math.round(n)))
    );
  else throw new Error(`できない手：${何}`);
};
export const 打つ = (css, 字) =>
  頁
    .locator(css)
    .filter({ visible: true })
    .first()
    .pressSequentially(字.length > 60 ? '' : 字)
    .then(() => 字.length > 60 && 頁.locator(css).filter({ visible: true }).first().fill(字));
export const 写真 = (道) =>
  fs.writeFileSync(道, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
export const 比 = () => js('return devicePixelRatio');
export const 端の大きさ = async () => {
  const 組 = adb('shell', 'dumpsys', 'window', 'displays').match(/cur=(\d+)x(\d+)/);
  return { width: Number(組[1]), height: Number(組[2]) };
};
export const キーボードが出ているか = async () =>
  /mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method'));
export const 回す = async (向き) => {
  adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
  adb('shell', 'settings', 'put', 'system', 'user_rotation', 向き === '縦' ? '0' : '1');
};
/** Chrome 自身の窓（通知・パスワードを保存・翻訳）を閉じる。ページの物ではないので、残っていると指が届かない */
export const 札を片づける = async () => {
  for (let 回 = 0; 回 < 5; 回++) {
    adb('shell', 'uiautomator', 'dump', '/sdcard/w.xml');
    const 札 = adb('shell', 'cat', '/sdcard/w.xml').match(
      /(?:text|content-desc)="(?:No thanks|Never|Not now|Got it|Close)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/
    );
    if (!札) return;
    const [x1, y1, x2, y2] = 札.slice(1).map(Number);
    await 手('tap', { x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) });
    await 待つ(1200);
  }
};
export const 開き直す = (住所) => 頁.goto(住所);
export const 終える = async () => {
  await 枠?.close();
  await 端末?.close();
};
export const 始める = async (住所) => {
  adb('reverse', 'tcp:8090', 'tcp:8090');
  [端末] = await _android.devices();
  版 = `Android ${adb('shell', 'getprop', 'ro.build.version.release')}`;
  await 回す('縦');
  // 通知の許可を先に出しておくと、「通知」の窓が出ない
  try {
    adb('shell', 'pm', 'grant', 'com.android.chrome', 'android.permission.POST_NOTIFICATIONS');
  } catch {
    /* 古い Chrome には無い */
  }
  枠 = await 端末.launchBrowser();
  頁 = 枠.pages()[0] || (await 枠.newPage());
  頁.setDefaultTimeout(30_000);
  await 頁.goto(住所, { timeout: 120_000 });
  await 待つ(1000);
};

/** 流れないときに、なぞり方を変えて試す（どれなら動くかで、端末のせいか画面のせいかを分ける） */
export const 試す = ({ fromX, fromY, toY }) => {
  const n = (v) => String(Math.round(v));
  const なぞる =
    (...引) =>
    async () =>
      adb('shell', 'input', ...引.map(String));
  return [
    ['ゆっくり 1.5 秒', なぞる('swipe', n(fromX), n(fromY), n(fromX), n(toY), 1500)],
    ['速く 0.15 秒', なぞる('swipe', n(fromX), n(fromY), n(fromX), n(toY), 150)],
    ['左寄り', なぞる('swipe', n(fromX - 400), n(fromY), n(fromX - 400), n(toY), 500)],
    ['少し上から', なぞる('swipe', n(fromX), n(fromY - 120), n(fromX), n(toY - 60), 500)],
    ['下へ', なぞる('swipe', n(fromX), n(toY + 40), n(fromX), n(fromY), 500)],
    [
      '1 歩ずつ',
      async () => {
        adb('shell', 'input', 'motionevent', 'DOWN', n(fromX), n(fromY));
        for (let 歩 = 1; 歩 <= 6; 歩++)
          adb('shell', 'input', 'motionevent', 'MOVE', n(fromX), n(fromY + ((toY - fromY) * 歩) / 6));
        adb('shell', 'input', 'motionevent', 'UP', n(fromX), n(toY));
      },
    ],
  ];
};
