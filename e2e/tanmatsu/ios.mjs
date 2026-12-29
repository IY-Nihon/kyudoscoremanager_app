/** iOS のシミュレーターを Appium（XCUITest）で動かす手。tashikame.mjs が使う */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const 端末たち = JSON.parse(
  execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { encoding: 'utf8' })
).devices;
export const 版 = `iOS ${process.env.IOS_VER}`;
export const 名 = `${process.env.IOS_NAME}${process.env.HOME_KARA ? '・ホーム画面から' : ''}${process.env.KUMI ? `・${process.env.KUMI}` : ''}`;
const 番 = process.env.IOS_VER;
const 機種 = process.env.IOS_NAME;
const 鍵 = Object.keys(端末たち)
  .filter((k) => k.includes(`iOS-${番.replace('.', '-')}`))
  .find((k) => 端末たち[k].some((d) => d.name === 機種));
if (!鍵) {
  console.log(
    `端末がありません：${名} ${版}\n${Object.entries(端末たち)
      .map(([k, v]) => `${k}: ${v.map((d) => d.name).join(', ')}`)
      .join('\n')}`
  );
  process.exit(2);
}
const udid = 端末たち[鍵].find((d) => d.name === 機種).udid;

let 会 = '';
// fetch は返事を 5 分しか待たない。端末の起動はそれより長いことがあるので、待ちに限りの無い http を使う
const 頼む = (方, 道, 中身) =>
  new Promise((解く, 断る) => {
    const 文 = 中身 === undefined ? '' : JSON.stringify(中身);
    const 求め = http.request(
      `http://127.0.0.1:4723${会 ? `/session/${会}` : ''}${道}`,
      {
        method: 方,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(文) },
      },
      (返し) => {
        let 字 = '';
        返し.setEncoding('utf8');
        返し.on('data', (片) => (字 += 片));
        返し.on('end', () => {
          const 値 = JSON.parse(字 || '{}').value;
          if (返し.statusCode < 300) 解く(値);
          else 断る(new Error(`${道}: ${値?.error} ${String(値?.message).slice(0, 400)}`));
        });
      }
    );
    求め.on('error', 断る);
    求め.end(文);
  });
const 場を = (名) => 頼む('POST', '/context', { name: 名 });
const 場たち = () => 頼む('GET', '/contexts');
let ページの場 = '';
export const js = async (文, ...args) => 頼む('POST', '/execute/sync', { script: 文, args });
export const 手 = async (名, 引 = {}) => {
  await 場を('NATIVE_APP');
  try {
    return await 頼む('POST', '/execute/sync', { script: `mobile: ${名}`, args: [引] });
  } finally {
    if (ページの場) await 場を(ページの場);
  }
};
const 物を = (css) =>
  頼む('POST', '/element', { using: 'css selector', value: css }).then((v) => Object.values(v)[0]);
export const 打つ = async (css, 字) => 頼む('POST', `/element/${await 物を(css)}/value`, { text: 字 });
export const 写真 = (道) =>
  execFileSync('xcrun', ['simctl', 'io', udid, 'screenshot', '--mask=black', 道], { stdio: 'ignore' });
export const 比 = async () => 1;
export const 端の大きさ = async () => {
  await 場を('NATIVE_APP');
  const 端 = await 頼む('GET', '/window/rect');
  await 場を(ページの場);
  return 端;
};
export const キーボードが出ているか = () => 手('isKeyboardShown');
export const 回す = (向き) =>
  頼む('POST', '/orientation', { orientation: 向き === '縦' ? 'PORTRAIT' : 'LANDSCAPE' });
export const 札を片づける = async () => {};
export const 開き直す = (住所) => 頼む('POST', '/url', { url: 住所 });
export const 終える = async () => 会 && 頼む('DELETE', '');
const 探す = (文) =>
  頼む('POST', '/element', { using: '-ios predicate string', value: 文 }).then((v) => Object.values(v)[0]);
const 触る = async (何, 文, まで, 秒 = 15) => {
  const 物 = await まで(何, () => 探す(文), 秒);
  const 箱 = await 頼む('GET', `/element/${物}/rect`);
  await 頼む('POST', '/execute/sync', {
    script: 'mobile: tap',
    args: [{ x: 箱.x + 箱.width / 2, y: 箱.y + 箱.height / 2 }],
  });
  await new Promise((解く) => setTimeout(解く, 1500));
};
/** 共有 → ホーム画面に追加 → ホームの印を押して開く。Safari の帯が無く、時計とホームバーにいちばん近づく形 */
const ホーム画面から開く = async (まで) => {
  // ログイン画面の動く背景を止める。動いている間は、道具が札の部品を数え終わらず、後ろのページを流して札を閉じていた（12/29）
  await js(
    'window.requestAnimationFrame = () => 0; document.querySelectorAll("canvas").forEach((e) => e.remove()); return 1'
  ).catch(() => 0);
  // 遅い端末では、頁が開き切る前に「その他」を押して、共有の無い品書きが出ていた（12/30）。ログインの欄が出るまで待つ
  for (let 回 = 0; 回 < 60; 回++) {
    if (await js('return !!document.querySelector(\'input[type="password"]\')').catch(() => false)) break;
    await new Promise((解く) => setTimeout(解く, 1000));
  }
  await new Promise((解く) => setTimeout(解く, 3000));
  await 場を('NATIVE_APP');
  try {
    // iPad は、上の帯に共有のボタンがそのまま出ている
    if (Number(番) >= 26 && !/iPad/.test(機種)) {
      await 触る(
        'その他',
        "type == 'XCUIElementTypeButton' AND (name CONTAINS 'More' OR label CONTAINS 'More')",
        まで,
        8
      );
      await 触る('共有', "label BEGINSWITH 'Share' AND visible == 1", まで, 8);
    } else await 触る('共有', "name == 'ShareButton' OR label == 'Share'", まで);
    写真('ios-shashin/hadome-hajime.png');
    const 枠 = await 頼む('GET', '/window/rect');
    const 点 = async (x, y, 名) => {
      await 頼む('POST', '/execute/sync', { script: 'mobile: tap', args: [{ x, y }] });
      await new Promise((解く) => setTimeout(解く, 2500));
      写真(`ios-shashin/hadome-${名}.png`);
    };
    // iOS 26 は、札の部品を探すのに毎回数分かかり、その間にずれる。写真で測った位置をそのまま押す
    const 位置で押す = Number(番) >= 26 && 枠.width < 600;
    if (位置で押す) {
      await 点(枠.width * 0.83, 枠.height - 100, 'motto');
      await 点(枠.width * 0.35, 655, 'tsuika');
    }
    // iPad の札は、共有のボタンの下に小さく出る。外を触ると閉じるので、「View More」は位置で押し、札の中だけをなぞる
    const 札が小さい = /iPad/.test(機種);
    // 「ホーム画面に追加」も、部品を探して押すと札が閉じるだけだった（12/30）。開き切った札は動かないので、これも位置で押す
    if (札が小さい) {
      await 点(枠.width * 0.893, 373, 'motto');
      await 点(枠.width * 0.672, 647, 'tsuika');
    }
    const なぞるx = 枠.width / 2;
    for (let 回 = 0; !位置で押す && !札が小さい && 回 < 5; 回++) {
      if (await 探す("label == 'Add to Home Screen' AND visible == 1").catch(() => null)) break;
      const 続き = await 探す("label == 'View More'").catch(() => null);
      if (続き && 回 < 2) {
        const 箱 = await 頼む('GET', `/element/${続き}/rect`);
        await 頼む('POST', '/execute/sync', {
          script: 'mobile: tap',
          args: [{ x: 箱.x + 箱.width / 2, y: 箱.y + 箱.height / 3 }],
        });
      } else
        // 札の中（画面の下のほう）だけを指でなぞる
        await 頼む('POST', '/execute/sync', {
          script: 'mobile: dragFromToForDuration',
          args: [
            {
              duration: 0.2,
              fromX: なぞるx,
              fromY: 枠.height * 0.88,
              toX: なぞるx,
              toY: 枠.height * 0.6,
            },
          ],
        });
      await new Promise((解く) => setTimeout(解く, 1500));
      写真(`ios-shashin/hadome-nagasu-${回}.png`);
    }
    写真('ios-shashin/hadome-kyouyuu.png');
    if (!位置で押す && !札が小さい)
      await 触る('ホーム画面に追加', "label == 'Add to Home Screen' AND visible == 1", まで);
    // 押しても反応しないこと（Air）や、出てくる途中で部品が作り直されること（SE）がある。間をあけてやり直す
    for (let 回 = 1; ; 回++) {
      try {
        await 触る('追加', "type == 'XCUIElementTypeButton' AND label == 'Add'", まで);
        break;
      } catch (e) {
        if (回 === 3) throw e;
        if (位置で押す && /待っても来ない/.test(e.message)) await 点(枠.width * 0.35, 655, `tsuika-${回}`);
      }
    }
    await 頼む('POST', '/execute/sync', { script: 'mobile: pressButton', args: [{ name: 'home' }] });
    await new Promise((解く) => setTimeout(解く, 2500));
    // 足した印は 2 枚目のページに入る。名前は、開いていたタブの題になる
    const 印 =
      "type == 'XCUIElementTypeIcon' AND (label == '記録' OR label CONTAINS '的中ノート') AND visible == 1";
    for (let 回 = 0; 回 < 4 && !(await 探す(印).catch(() => null)); 回++) {
      await 頼む('POST', '/execute/sync', { script: 'mobile: swipe', args: [{ direction: 'left' }] });
      await new Promise((解く) => setTimeout(解く, 1500));
    }
    // 追加したあとで配り直した形（すでにホーム画面に置いている人）を見る回は、ここで中身を差し替える
    if (process.env.SASHIKAE) fs.copyFileSync(process.env.SASHIKAE, 'dist-stg-e2e/index.html');
    const 札たち = (await 頼む('POST', '/elements', { using: '-ios predicate string', value: 印 })).map(
      (v) => Object.values(v)[0]
    );
    const 箱 = await 頼む('GET', `/element/${札たち.at(-1)}/rect`);
    await 頼む('POST', '/execute/sync', {
      script: 'mobile: tap',
      args: [{ x: 箱.x + 箱.width / 2, y: 箱.y + 箱.width / 2 }],
    });
  } catch (e) {
    fs.writeFileSync('ios-shashin/hadome.xml', String(await 頼む('GET', '/source').catch(() => '')));
    throw e;
  }
  await new Promise((解く) => setTimeout(解く, 5000));
  // 道具は Safari を動かしているつもりなので、Safari が裏で終わると「落ちた」と言って止まる。見る先を、いま前にあるアプリに替える
  const 前 = await 頼む('POST', '/execute/sync', { script: 'mobile: activeAppInfo', args: [{}] }).catch(
    (e) => ({ 誤り: e.message })
  );
  console.log(`  前にあるアプリ：${前.bundleId || 前.誤り}`);
  if (前.bundleId)
    await 頼む('POST', '/appium/settings', { settings: { defaultActiveApplication: 前.bundleId } });
  // Safari のページと、ホーム画面から開いたページの 2 つが見える。standalone のほうを選ぶ
  ページの場 = await まで(
    'ホーム画面のページ',
    async () => {
      for (const c of (await 場たち())
        .map((c) => c.id || c)
        .filter((c) => /WEBVIEW/.test(c))
        .reverse()) {
        await 場を(c);
        if (await js('return navigator.standalone === true').catch(() => false)) return c;
      }
      return null;
    },
    60
  );
};
export const 始める = async (住所, まで) => {
  const 頼む中身 = {
    capabilities: {
      alwaysMatch: {
        platformName: 'iOS',
        browserName: 'Safari',
        'appium:automationName': 'XCUITest',
        'appium:udid': udid,
        'appium:platformVersion': 番,
        'appium:deviceName': 機種,
        'appium:safariInitialUrl': 住所,
        // 出来合いの WebDriverAgent（下ごしらえで取ってある）。手元で組み立てると 5 分以上かかる
        'appium:usePreinstalledWDA': true,
        'appium:prebuiltWDAPath': path.resolve('wda/WebDriverAgentRunner-Runner.app'),
        'appium:additionalWebviewBundleIds': ['*'],
        'appium:webviewConnectTimeout': 60000,
        'appium:wdaLaunchTimeout': 420000,
        'appium:simulatorStartupTimeout': 420000,
        'appium:newCommandTimeout': 600,
        'appium:forceSimulatorSoftwareKeyboardPresence': true,
      },
    },
  };
  // 起動したばかりの端末では、Safari につながる前に時間切れになることがある。3 回まで
  let 開き;
  for (let 回 = 1; !開き; 回++)
    try {
      開き = await 頼む('POST', '/session', 頼む中身);
    } catch (e) {
      console.log(`  つながらない（${回} 回目）：${e.message.slice(0, 160)}`);
      if (回 === 3) throw e;
    }
  会 = 開き.sessionId;
  ページの場 = await まで(
    'ページの場',
    async () =>
      (await 場たち())
        .map((c) => c.id || c)
        .filter((c) => /WEBVIEW/.test(c))
        .pop(),
    90
  );
  await 場を(ページの場);
  await 開き直す(住所);
  if (process.env.HOME_KARA) {
    await new Promise((解く) => setTimeout(解く, 4000));
    await ホーム画面から開く(まで);
  }
};
