/**
 * ライブ記録を2台・3台で確かめる。本物の Firebase（検証環境）につなぐ。
 *
 * 見たいのは2点。同時に入れた○×が全員に届くこと。そして共有の取り消しが
 * 1手だけ戻し、相手の手を飲み込まないこと。
 *
 * 場所取りを手元の目印だけで決めていたころは、2台が同じ番号に書き合い、
 * 後から書いたほうが先の手を上書きしていた。上書きされた手は
 * 「相手の入力を含まない盤面」を前として持つため、取り消すと相手の○×まで
 * 消える。単体検査は偽のRTDBで通るが、本物で確かめたことが無かった。
 *
 * 検証環境の団体（撮影用）を使い、終わったらライブの枝を消す。
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  自動ロックを入れる,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  こうなるまで待つ,
  確かに打つ,
  残った端末を閉じる,
  低い画面でも収まるか,
  画面の知らせを足して投げる,
} from './helpers.mjs';
// 共有リンクから枝を割り出して、あとで片付けるために使う
import { URLから荷を取る, 共有の荷を解く, 枝を導く } from '../src/liveShare.js';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';

test.afterEach(({ browser, page }) => 残った端末を閉じる(browser, page));

const 団体 = '100006';

// ここを mode: 'parallel' にすると、1件が2〜3台の browser を開くため
// iPhone(WebKit) で機を占め、同じ機で走る他の検査を押しのける。
// 実測で全体 23.2分 → 29.0分に延び、案内の検査が時間切れになった。
// 束（ファイル）どうしの並列だけに留める

// ここは主催と参加で端末を2〜3台使い、台ごとに入り直す作りになっている。
// 控えを当てると、主催の台がライブを始められなくなって落ちた（「ライブ中」が出ない）。
// 台ごとの入り方をこの検査が自分で決めているので、控えは使わない
const 合言葉 = 検証のパスワード();
// ライブ名は検査ごとに作る。ここ（読み込み時）で決めると、画面の種類が
// 変わっても同じ名前になり、2つ目以降は「同名あり」で開始できない。
// 参加側は前の実行の古い盤面を掴み、原因の分かりにくい失敗になる
const ライブ名を作る = (印) => {
  const 名 = 印 + Date.now() + Math.floor(Math.random() * 1000);
  作ったライブ.push(名);
  return 名;
};

/**
 * この実行で作ったライブ。終わったら消す。
 *
 * 消さずに溜めていたら検証環境に30件たまり、参加一覧の読み込みが重くなって
 * 3台の検査が時間切れになった。「端末が多くて重い」と考えて持ち時間を
 * 延ばしたが、本当の原因は後始末をしていなかったこと。
 */
const 作ったライブ = [];

/**
 * 共有で作った枝。ライブ名と別に控える。
 *
 * 共有したライブは団体の枝ではなく、そのライブ専用の枝に載る（src/liveShare.js）。
 * ライブ名だけで消しにいっても当たらず、検証環境に溜まっていく
 */
const 作った共有の枝 = [];

/**
 * ライブを置く枝の名前。団体IDではなく団体ごとの合言葉（src/liveSecret.js）。
 * 画面が持っているものを借りる。ここが空だと片付けが当たらず、
 * 検証環境にライブが溜まって参加一覧が重くなる（上の説明を参照）
 */
let ライブの枝 = null;

/**
 * 検証環境の枝を、管理の資格（firebase CLI）で消す。
 * 検査の後片付けと、「主催者がライブを終えて節点が消えた」を作るのに使う。
 * 消せなければ、その理由を返す（消せたら null）
 */
async function 管理で消す(道, 値) {
  const { execFileSync } = await import('node:child_process');
  const fs = await import('node:fs');
  const path = await import('node:path');
  // firebase.cmd は Node 20 以降 execFile から直に起動できない（EINVAL）。
  // CLI の実体（JS）を node で呼ぶ。stamp-live-release-day.mjs と同じ手口。
  // 前はここで .cmd を呼んで毎回失敗しており、しかも例外を握りつぶして
  // いたので「消しました」とだけ出て、実際には消えていなかった
  const CLI = [
    // GitHub Actions では置き場が違うので、.github/workflows/e2e.yml が渡す
    process.env.FIREBASE_CLI,
    path.join(process.env.APPDATA || '', 'npm/node_modules/firebase-tools/lib/bin/firebase.js'),
    '/usr/local/lib/node_modules/firebase-tools/lib/bin/firebase.js',
    '/usr/lib/node_modules/firebase-tools/lib/bin/firebase.js',
  ].find((p) => p && fs.existsSync(p));
  if (!CLI) return 道 + '（firebase-tools が見つからない）';
  try {
    execFileSync(
      process.execPath,
      値 === undefined
        ? [CLI, 'database:remove', 道, '--project', 'kyudoscoremanager-stg', '--force']
        : [
            CLI,
            'database:set',
            道,
            '--data',
            JSON.stringify(値),
            '--project',
            'kyudoscoremanager-stg',
            '--force',
          ],
      { stdio: 'ignore' }
    );
    return null;
  } catch (e) {
    return 道 + '（' + String(e.message).slice(0, 60) + '）';
  }
}

/** 管理の資格で RTDB を読む（管理で消す と同じ CLI で database:get）。読めなければ null */
async function 管理で読む(道) {
  const { execFileSync } = await import('node:child_process');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const CLI = [
    process.env.FIREBASE_CLI,
    path.join(process.env.APPDATA || '', 'npm/node_modules/firebase-tools/lib/bin/firebase.js'),
    '/usr/local/lib/node_modules/firebase-tools/lib/bin/firebase.js',
    '/usr/lib/node_modules/firebase-tools/lib/bin/firebase.js',
  ].find((p) => p && fs.existsSync(p));
  if (!CLI) return null;
  try {
    return JSON.parse(
      execFileSync(process.execPath, [CLI, 'database:get', 道, '--project', 'kyudoscoremanager-stg'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      })
    );
  } catch {
    return null;
  }
}

/** 管理の権限で RTDB に置く（管理で消す と同じ CLI で database:set） */
const 管理で置く = (道, 値) => 管理で消す(道, 値);

// 検査ごとに片付ける。afterAll だと最後の検査より先に走ることがあり、
// そのぶんが消し残る（実際、3件中1件が残った）
test.afterEach(async () => {
  if (!作ったライブ.length) return;
  if (!ライブの枝) {
    console.log(`後片付け: 枝の名前が取れず、${作ったライブ.length} 件を消せませんでした`);
    作ったライブ.length = 0;
    return;
  }
  const 失敗 = [];
  const 消す = async (道) => {
    const 訳 = await 管理で消す(道);
    if (訳) 失敗.push(訳);
  };
  // 消したぶんは一覧から外す。残すと次の検査で消し直そうとする
  const 今回 = 作ったライブ.splice(0, 作ったライブ.length);
  for (const 名 of 今回) {
    await 消す(`/live_sessions/${ライブの枝}/${名}`);
    await 消す(`/live_history/${ライブの枝}/${名}`);
    // 在席も別の枝にある。消し忘れると検証環境に溜まる（上の説明と同じ轍）
    await 消す(`/live_presence/${ライブの枝}/${名}`);
  }
  for (const 枝 of 作った共有の枝.splice(0, 作った共有の枝.length)) {
    await 消す(`/live_sessions/${枝}`);
    await 消す(`/live_history/${枝}`);
    await 消す(`/live_presence/${枝}`);
    await 消す(`/live_view/${枝}`);
    // 有効期限も別の根にある。消し忘れると検証環境に溜まり続ける。
    // ここは firebase CLI（管理の資格）で消すので、決まりの「中身が
    // 残っているうちは消せない」には掛からない
    await 消す(`/live_limits/${枝}`);
  }
  if (失敗.length) {
    console.log(`後片付け: ${今回.length} 件のうち ${失敗.length} 件を消せませんでした`);
    失敗.forEach((x) => console.log('   ' + x));
  } else {
    console.log(`後片付け: ライブ ${今回.length} 件を消しました`);
  }
});

async function 入る(page) {
  // 案内とお知らせは開く前に止める（helpers.mjs の説明を参照）
  await 案内を止める(page);
  // 自動ロックは既定でオフになった（2026-09-13）。ここの検査は、届いた○×が閉じている
  // 前提（同じますを押し直しても変わらない）で書いてあるので、オンにして入る
  await 自動ロックを入れる(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  // 読み込み中の画面でも「出た」になるので、ログイン欄が出るか、
  // もう入っているかが決まるまで待つ（飛ばすとログイン画面のまま進む）
  await 入り口が決まるまで待つ(page);
  const 番号欄 = page.getByPlaceholder(/123456/);
  if (await 番号欄.isVisible().catch(() => false)) {
    await 番号欄.click();
    await 番号欄.pressSequentially(団体, { delay: 20 });
    const 合言葉欄 = page.locator('input[type="password"]').first();
    await 合言葉欄.click();
    await 合言葉欄.pressSequentially(合言葉, { delay: 20 });
    await page.getByText('ログイン', { exact: true }).click();
    // 決まった秒数で待たない。iPhone(WebKit) では9秒に収まらないことがあり、
    // 収まらないとログイン画面のまま先へ進んで、まったく別の顔で落ちる
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const s =
              JSON.parse(
                (globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}'
              )?.state || {};
            return s.activeGroupId || null;
          }),
        { timeout: 60_000, message: 'ログインが通らない（団体IDが入らない）' }
      )
      .not.toBeNull()
      .catch((誤り) => 画面の知らせを足して投げる(page, 誤り));
    // 認証の保存（IndexedDB）が書き終わるまでの余裕。
    // ここは外から見える合図が無いので、決まった秒数のまま残してある。
    // 状態で待てるものは、ぜんぶ状態待ちに変えてある
    await page.waitForTimeout(1500);
  }
  // ライブを置く枝の合言葉を借りる。Firestore から取ってくるので、
  // ログインの直後にはまだ入っていないことがある。
  //
  // 上限は長めに。起動を1回にしたぶん、ここへ来るのが早くなり、
  // 30秒では WebKit で間に合わなかった（届けば即座に抜けるので代償は無い）
  if (!ライブの枝) {
    ライブの枝 = await expect
      .poll(
        () =>
          page.evaluate(() => {
            const s =
              JSON.parse(
                (globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}'
              )?.state || {};
            return (s.ライブの合言葉 || {}).合言葉 || null;
          }),
        { timeout: 90_000, message: 'ライブの合言葉が取れない' }
      )
      .not.toBeNull()
      .then(() =>
        page.evaluate(() => {
          const s =
            JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
              ?.state || {};
          return (s.ライブの合言葉 || {}).合言葉 || null;
        })
      );
  }
  // ここで reload していたのをやめた（上の addInitScript が代わり）
}

/**
 * 射手ごとの1射目のますを返す。
 * testID は ます-<射手id>-<射番>。射手idにも「-」が入るので、
 * 後ろから読む（最後が射番、あいだが射手id）
 */
function 一射目たち(page) {
  return page.evaluate(() => {
    // その座標で本当に押せる ます だけを拾う。
    // iPhone のように縦が短い画面では、1射目の行が下端で切れていたり、
    // 下の操作バーに隠れていたりする。矩形だけ見ていると「在る」と誤解し、
    // 何も無いところを押してしまう（○×が入らない原因になっていた）
    const 押せる = new Map();
    document.querySelectorAll('[data-testid^="ます-"]').forEach((el) => {
      const 印 = el.getAttribute('data-testid');
      const 部 = 印.split('-');
      const 射番 = Number(部[部.length - 1]);
      const 射手 = 部.slice(1, -1).join('-');
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return;
      const x = Math.round(r.x + r.width / 2);
      const y = Math.round(r.y + r.height / 2);
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return;
      const 最前面 = document.elementFromPoint(x, y);
      if (!最前面 || !(el === 最前面 || el.contains(最前面))) return;
      if (!押せる.has(射番)) 押せる.set(射番, []);
      押せる.get(射番).push({ 印, 射手, x, y });
    });
    // 射手ごとに1つずつ揃う射番のうち、いちばん小さいものを使う
    const 射手の数 = new Set();
    押せる.forEach((一覧) => 一覧.forEach((c) => 射手の数.add(c.射手)));
    const 候補 = [...押せる.keys()].sort((a, b) => a - b);
    for (const 番 of 候補) {
      const 一覧 = 押せる.get(番);
      if (一覧.length === 射手の数.size) return 一覧;
    }
    return 候補.length ? 押せる.get(候補[0]) : [];
  });
}
/**
 * 台どうしの見え方が揃うまで待つ。固定の待ち時間だと、遅い画面で
 * 揃う前に読んでしまい、実際には合っているのに食い違いとして落ちる。
 * 揃わないまま上限に達したら、最後に読んだ値を返す（そこで落ちる）
 */
async function 揃うまで待つ(読む, 上限 = 20000) {
  const 始め = Date.now();
  let 最後 = null;
  while (Date.now() - 始め < 上限) {
    最後 = await 読む();
    const 並び = 最後.map((x) => JSON.stringify(x));
    if (並び.every((x) => x === 並び[0])) return 最後;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return 最後;
}

/** そのますが ○ になるまで待つ。入れた直後の確認に使う */
function 印がつくまで待つ(page, 鍵, 印 = '○', 上限 = 20000) {
  return こうなるまで待つ(
    () => 中身(page, 鍵),
    (x) => x === 印,
    上限
  );
}

/** 盤面（ます）が届くまで待つ。届いた一射目たちを返す */
async function 盤面を待つ(page, 上限 = 30000) {
  const 始め = Date.now();
  let 最後 = [];
  while (Date.now() - 始め < 上限) {
    最後 = await 一射目たち(page);
    if (最後.length) return 最後;
    // これは「待ち時間」ではなく、見に行く間隔。届いた時点で抜ける
    await page.waitForTimeout(1000);
  }
  return 最後;
}

/**
 * 射手を人数ぶん立てる。
 *
 * 押したあと「列が増えるまで」待つ。決まった秒数で待つと、遅い機種では
 * 増える前に次へ進み、まったく別の顔で落ちる（この repo で何度も踏んだ）
 */
async function 射手を立てる(page, 人数) {
  for (let i = 1; i <= 人数; i++) {
    await page.locator('[aria-label="人（射手を追加）"]').first().click();
    await expect
      .poll(async () => (await 一射目たち(page)).length, {
        timeout: 20_000,
        message: `射手が ${i} 人に増えない`,
      })
      .toBeGreaterThanOrEqual(i);
  }
}

/** ライブを始める。帯（ライブ中）が出るところまで */
async function ライブを始める(page, ライブ名) {
  await page.getByText('ライブ', { exact: true }).first().click();
  const 開始 = page.getByText('ライブ記録を開始', { exact: true });
  await expect(開始, 'ライブの窓が開かない').toBeVisible({ timeout: 20_000 });
  await 開始.click();
  const 名欄 = page.getByPlaceholder('session_name_123');
  await expect(名欄, '名前の欄が出ない').toBeVisible({ timeout: 20_000 });
  await 確かに打つ(名欄, ライブ名);
  await expect(名欄, '名前が入りきっていない').toHaveValue(ライブ名, { timeout: 10_000 });
  await page.getByText('決定', { exact: true }).click();
  await expect(page.getByText(new RegExp('ライブ中')), 'ライブに入っていない').toBeVisible({
    timeout: 20_000,
  });
  // 「ライブ中」の帯は始め終わる前に出る。開始の窓が閉じるまで待つ（窓が残ったまま記録表を押しにいくと、
  // 窓の下のマスが見つからない。エミュレーターの iPhone で毎回落ちた）
  await expect(page.getByText('ライブを開始', { exact: true }), '開始の窓が閉じない').toBeHidden({
    timeout: 60_000,
  });
}

/**
 * ライブに参加する。役は「記録用」か「閲覧用」。
 *
 * 参加一覧はクラウドから来るので、決まった秒数で待つと、遅いときに
 * 空のまま押しにいく。一覧に名前が出るまで待つ。
 * 名前を押したあとは、名前の欄に入るのを待つ（決定はその欄が空だと効かない）
 */
// 参加のしかたの窓が低い画面に収まるかは、はじめの 1 回だけ見る（毎回見ると遅い）
let 参加の窓を測った = false;
async function ライブに参加する(page, ライブ名, 役 = '記録用') {
  await page.getByText('ライブ', { exact: true }).first().click();
  const 参加 = page.getByText('ライブ記録に参加', { exact: true });
  await expect(参加, 'ライブの窓が開かない').toBeVisible({ timeout: 20_000 });
  await 参加.click();
  const 印 = page.getByText(ライブ名, { exact: true }).first();
  await expect(印, `参加一覧に ${ライブ名} が出ない`).toBeVisible({ timeout: 40_000 });
  await 印.click();
  // ここに名前の欄は無い（開始の窓にしかない）。選べたかどうかの合図が
  // 画面に出ないので、決定を押して、次の窓が出るかで確かめる
  await page.getByText('決定', { exact: true }).click();
  const 選ぶ = page.getByText(役, { exact: true });
  await expect(選ぶ, '参加のしかたを選ぶ窓が出ない').toBeVisible({ timeout: 20_000 });
  if (!参加の窓を測った) {
    参加の窓を測った = true;
    await 低い画面でも収まるか(page, page.getByTestId('参加のしかたの窓'), 'キャンセル');
  }
  await 選ぶ.click();
  await expect(page.getByText(new RegExp('ライブ中')), 'ライブに入れていない').toBeVisible({
    timeout: 20_000,
  });
}

const 中身 = (page, 鍵) =>
  page.evaluate((k) => {
    const el = document.querySelector(`[data-testid="${k}"]`);
    return el ? (el.innerText || '').trim() : null;
  }, 鍵);

test('ライブ：同時に入れた○×が両方に届き、取り消しは1手だけ戻す', async ({ browser }) => {
  test.setTimeout(300_000);
  const ライブ名 = ライブ名を作る('chk');
  const 主 = await browser.newContext();
  const 参 = await browser.newContext();
  const A = await 主.newPage();
  const B = await 参.newPage();

  // ── 主催者側を用意する ──
  await 入る(A);
  await 射手を立てる(A, 3);
  const A側 = await 一射目たち(A);
  expect(A側.length, '射手が3人立っていない').toBe(3);

  await ライブを始める(A, ライブ名);

  // ── 参加者側をつなぐ ──
  await 入る(B);
  // 参加のしかたを選ぶ窓が出る。検査は記録する側で入る
  await ライブに参加する(B, ライブ名);

  const B側 = await 一射目たち(B);
  expect(B側.length, '参加側に盤面が届いていない').toBe(3);

  // ── ここが本題。2台が同時に、別々の射手へ入れる ──
  // 座標は押す直前に測り直す。ライブが始まると上に「ライブ中」の帯が出て、
  // 盤面が下へずれる。並び順は2台で揃うとは限らないので、印で突き合わせる
  const 表にする = (一覧) => Object.fromEntries(一覧.map((x) => [x.印, x]));
  const A表 = 表にする(await 一射目たち(A));
  const B表 = 表にする(await 一射目たち(B));
  const 共通 = Object.keys(A表)
    .filter((k) => B表[k])
    .sort();
  expect(共通.length, '2台に共通の射手が2人いない').toBeGreaterThanOrEqual(2);
  const [A鍵, B鍵] = 共通;

  // まず片方だけ動かして、そもそも同期が生きているかを見る（切り分け）
  const 見本 = 共通[2] || null;
  if (見本) {
    await A.mouse.click(A表[見本].x, A表[見本].y);
    // 切り分けのための記録。届かなくてもここでは落とさない
    await こうなるまで待つ(
      async () => [await 中身(A, 見本), await 中身(B, 見本)],
      (x) => x.every((v) => v === '○'),
      15000
    );
    console.log('片方だけ入れたとき  A:', await 中身(A, 見本), '/ B:', await 中身(B, 見本));
  } else {
    console.log('（3人目がいないので片方だけの確認は省略）');
  }

  await Promise.all([A.mouse.click(A表[A鍵].x, A表[A鍵].y), B.mouse.click(B表[B鍵].x, B表[B鍵].y)]);
  const 入れた後 = await こうなるまで待つ(
    async () => [await 中身(A, A鍵), await 中身(A, B鍵), await 中身(B, A鍵), await 中身(B, B鍵)],
    (x) => x.every((v) => v === '○')
  );
  console.log('入れた直後 [A:A手, A:B手, B:A手, B:B手] =', JSON.stringify(入れた後));
  expect(入れた後[0], 'A の手が入っていない').toBe('○');
  expect(入れた後[3], 'B の手が入っていない').toBe('○');
  expect(入れた後[1], 'B の手が A に届いていない').toBe('○');
  expect(入れた後[2], 'A の手が B に届いていない').toBe('○');

  // ── 取り消しは1手だけ戻すこと。相手の手を巻き込まない ──
  await A.locator('[data-testid="取り消し"]').click();
  // 2台の見え方が揃い、○が1つだけ残るまで待つ。
  // 揃わないまま上限に達したら、そのあとの assert が落ちる
  const 残り = await こうなるまで待つ(
    async () => [await 中身(A, A鍵), await 中身(A, B鍵), await 中身(B, A鍵), await 中身(B, B鍵)],
    (x) => x[0] === x[2] && x[1] === x[3] && x.slice(0, 2).filter((v) => v === '○').length === 1
  );
  console.log('取り消し後 [A:A手, A:B手, B:A手, B:B手] =', JSON.stringify(残り));

  const 残った数 = 残り.slice(0, 2).filter((x) => x === '○').length;
  expect(残った数, '取り消し1回で両方消えた（相手の手を飲み込んでいる）').toBe(1);
  expect(残り[0], 'A と B で見え方が違う').toBe(残り[2]);
  expect(残り[1], 'A と B で見え方が違う').toBe(残り[3]);
});

/** 押せるますを全部 {印, x, y} で（一射目に限らない） */
const 押せるますたち = (page) =>
  page.evaluate(() => {
    const 出 = [];
    document.querySelectorAll('[data-testid^="ます-"]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return;
      const x = Math.round(r.x + r.width / 2);
      const y = Math.round(r.y + r.height / 2);
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return;
      const 前 = document.elementFromPoint(x, y);
      if (!前 || !(el === 前 || el.contains(前))) return;
      出.push({ 印: el.getAttribute('data-testid'), x, y });
    });
    return 出;
  });
/** 画面のますの中身を全部 */
const 盤の中身 = (page) =>
  page.evaluate(() => {
    const 出 = {};
    document.querySelectorAll('[data-testid^="ます-"]').forEach((el) => {
      出[el.getAttribute('data-testid')] = (el.innerText || '').trim();
    });
    return 出;
  });

test('ライブ：2 台が同じ射手のますを同時に連打しても、2 台の見え方がそろう', async ({ browser }) => {
  // 2026-09-26 に使う人から「ますを連打すると他の端末に反映されず、違う記録が出る」と報告。
  // 雲には 1 ますずつ書くので両方の手が載るのに、受け取る側が射手の行まるごとを端末の
  // 時計で新しいほうに決めていて、片方に相手のますが出なかった。いまは ○× は届いた盤面を
  // 正にし、盤面をまとめて送る操作も変わったますだけを書く（src/useScoreStore.js の
  // 印を盤面に合わせる・ライブへ盤面を送る）
  test.setTimeout(300_000);
  const 名 = ライブ名を作る('rapid');
  const A = await (await browser.newContext()).newPage();
  const B = await (await browser.newContext()).newPage();
  await 入る(A);
  await 射手を立てる(A, 3);
  await ライブを始める(A, 名);
  await 入る(B);
  await ライブに参加する(B, 名);
  await 盤面を待つ(B);

  const 比べる = async () => {
    const [a, b] = [await 盤の中身(A), await 盤の中身(B)];
    return Object.keys(a)
      .filter((k) => k in b && a[k] !== b[k])
      .map((k) => `${k}: A=${a[k] || '空'} B=${b[k] || '空'}`);
  };
  const そろうまで = async () => {
    let 違い = [];
    for (let 回 = 0; 回 < 15; 回++) {
      // 見に行く間隔（そろった時点で抜ける）
      await A.waitForTimeout(1000);
      違い = await 比べる();
      if (!違い.length) break;
    }
    return 違い;
  };

  // 別々のますを同時に（同じ射手の別のますを含む）
  const Aます = (await 押せるますたち(A)).slice(0, 8);
  const Bます = (await 押せるますたち(B)).slice(8, 16);
  await Promise.all([
    (async () => {
      for (const m of Aます) for (let k = 0; k < 2; k++) await A.mouse.click(m.x, m.y);
    })(),
    (async () => {
      for (const m of Bます) for (let k = 0; k < 2; k++) await B.mouse.click(m.x, m.y);
    })(),
  ]);
  const 違い1 = await そろうまで();
  expect(違い1, '別々のますの連打で 2 台の見え方が食い違った').toEqual([]);

  // 同じますを同時に（取り合い。雲の順番どおりに 2 台がそろう）
  const 同じ = (await 押せるますたち(A)).slice(16, 20);
  const B表 = Object.fromEntries((await 押せるますたち(B)).map((m) => [m.印, m]));
  await Promise.all([
    (async () => {
      for (const m of 同じ) for (let k = 0; k < 3; k++) await A.mouse.click(m.x, m.y);
    })(),
    (async () => {
      for (const m of 同じ)
        if (B表[m.印]) for (let k = 0; k < 2; k++) await B.mouse.click(B表[m.印].x, B表[m.印].y);
    })(),
  ]);
  const 違い2 = await そろうまで();
  expect(違い2, '同じますの連打で 2 台の見え方が食い違った').toEqual([]);
});

// ── 2 台でいろいろな操作を混ぜる検査の道具（2026-09-26）────────────────────
// 使う人から「複数のますの連打や人の選択など、いろいろな場面」「同時に同じ動作や、同時に高速で
// いろいろな動作」も確かめてと言われて足した。どれも落ち着いたら 2 台のストアの盤面を比べる

/** 端末のストアの盤面（射数・列の並び・名前・部員・区切りか計か・○×）。2 台を比べるのに使う */
const ストアの盤 = (page) =>
  page.evaluate(() => {
    const s =
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        ?.state || {};
    return {
      射数: s.shotsPerRound,
      列: (s.archers || []).map((a) =>
        a
          ? [
              a.id,
              a.name || '',
              a.memberId || '',
              a.isSeparator ? '区' : a.isTotalCalculator ? '計' : '',
              (a.marks || []).map((x) => x || '・').join(''),
            ]
          : null
      ),
    };
  });
/** 列の id（区切りと計を除く） */
const 列のid = async (page) => (await ストアの盤(page)).列.filter((x) => x && !x[3]).map((x) => x[0]);
/** その列のますを 番 から 数 だけ続けて押す（無いますは飛ばす） */
async function 連打(page, id, 番, 数) {
  for (let i = 0; i < 数; i++) {
    const ます = page.locator(`[data-testid="ます-${id}-${番 + i}"]`);
    if (!(await ます.count())) continue;
    await ます.scrollIntoViewIfNeeded().catch(() => {});
    await ます.click({ timeout: 10_000 }).catch(() => {});
  }
}
/** 名前のますを押して操作の一覧を開く（名前が無い列は「選択」。同じ名前の中での順番で選ぶ） */
async function 操作を開く(page, id) {
  const 盤 = await ストアの盤(page);
  const 列 = 盤.列.find((x) => x && x[0] === id);
  const 名前 = 列 && 列[1] ? 列[1] : '選択';
  const 同じ名前の列 = 盤.列.filter((x) => x && !x[3] && (x[1] || '選択') === 名前).map((x) => x[0]);
  await page
    .getByText(名前, { exact: true })
    .nth(Math.max(0, 同じ名前の列.indexOf(id)))
    .click({ timeout: 10_000 });
}
/** 開いた操作の一覧を閉じる（押したものが閉じなかったとき用） */
async function 一覧を閉じる(page) {
  await page.keyboard.press('Escape').catch(() => {});
}
async function 人を選ぶ(page, id, 部員名) {
  await 操作を開く(page, id);
  await page.getByText(部員名).last().click({ timeout: 10_000 });
}
async function 左に人を足す(page, id) {
  await 操作を開く(page, id);
  await page.getByText('左に射手を追加', { exact: true }).click({ timeout: 10_000 });
}
async function 列を消す(page, id) {
  await 操作を開く(page, id);
  await page.getByText('削除', { exact: true }).last().click({ timeout: 10_000 });
  const 確かめ = page.getByTestId('窓のボタン-削除');
  if (await 確かめ.isVisible({ timeout: 3000 }).catch(() => false)) await 確かめ.click();
}
async function 取り消す(page) {
  await page.locator('[data-testid="取り消し"]').click({ timeout: 10_000 });
}
async function やり直す(page) {
  const 釦 = page.locator('[data-testid="やり直し"]');
  if (await 釦.count()) await 釦.click({ timeout: 10_000 }).catch(() => {});
}
/** 2 台の盤面がそろうまで待つ。そろわなければ最後の 2 つを返す */
async function そろうまで(A, B, 上限秒 = 20) {
  let a;
  let b;
  for (let 回 = 0; 回 < 上限秒; 回++) {
    // 見に行く間隔（そろった時点で抜ける）
    await A.waitForTimeout(1000);
    [a, b] = [await ストアの盤(A), await ストアの盤(B)];
    if (JSON.stringify(a) === JSON.stringify(b)) return null;
  }
  return { A: a, B: b };
}
async function 段(A, B, 題, 動かす) {
  await 動かす();
  const 違い = await そろうまで(A, B);
  expect(違い, `${題} のあと、2 台の盤面が食い違った: ${JSON.stringify(違い)}`).toBeNull();
}
/** 主催と参加の 2 台を用意して、射手を 人数 だけ立てたライブに入る */
async function 二台でライブに入る(browser, 印, 人数 = 4) {
  const 名 = ライブ名を作る(印);
  const A = await (await browser.newContext()).newPage();
  const B = await (await browser.newContext()).newPage();
  await 入る(A);
  await 射手を立てる(A, 人数);
  await ライブを始める(A, 名);
  await 入る(B);
  await ライブに参加する(B, 名);
  await 盤面を待つ(B);
  return { A, B };
}

test('ライブ：人の選択・人の追加と削除・射数・取り消しと連打を 2 台で混ぜても、2 台の盤面がそろう', async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const { A, B } = await 二台でライブに入る(browser, 'mix');
  let 列 = await 列のid(A);
  await 段(A, B, 'A が人を選ぶ間に B が別の列を連打', () =>
    Promise.all([人を選ぶ(A, 列[0], '田中 一郎'), 連打(B, 列[1], 0, 4)])
  );
  await 段(A, B, 'B が人を選ぶ間に A が別の列を連打', () =>
    Promise.all([人を選ぶ(B, 列[2], '鈴木 花子'), 連打(A, 列[0], 0, 4)])
  );
  await 段(A, B, 'A が左に射手を足す間に B が連打', () =>
    Promise.all([左に人を足す(A, 列[1]), 連打(B, 列[3], 0, 4)])
  );
  列 = await 列のid(A);
  await 段(A, B, 'A が射数を増やす間に B が連打', () =>
    Promise.all([A.locator('[aria-label="射数を4本増やす"]').click(), 連打(B, 列[2], 4, 4)])
  );
  await 段(A, B, 'B が取り消しを 2 回押す間に A が連打', () =>
    Promise.all([
      (async () => {
        await 取り消す(B);
        await 取り消す(B);
      })(),
      連打(A, 列[0], 4, 4),
    ])
  );
  列 = await 列のid(A);
  await 段(A, B, 'A が列を削除する間に B が別の列を連打', () =>
    Promise.all([列を消す(A, 列[列.length - 1]), 連打(B, 列[0], 0, 3)])
  );
  列 = await 列のid(A);
  await 段(A, B, '2 台が同じ列の別々のますを連打', () =>
    Promise.all([連打(A, 列[1], 0, 4), 連打(B, 列[1], 4, 4)])
  );
});

test('ライブ：2 台が同時に同じ操作をしても、2 台の盤面がそろう', async ({ browser }) => {
  test.setTimeout(600_000);
  const { A, B } = await 二台でライブに入る(browser, 'same');
  let 列 = await 列のid(A);
  await 段(A, B, '同じ列に同時に人を選ぶ', () =>
    Promise.all([人を選ぶ(A, 列[0], '田中 一郎'), 人を選ぶ(B, 列[0], '鈴木 花子')])
  );
  await 段(A, B, '同じますを同時に連打', () =>
    Promise.all([連打(A, 列[1], 0, 1), 連打(B, 列[1], 0, 1)]).then(() =>
      Promise.all([連打(A, 列[1], 0, 1), 連打(B, 列[1], 0, 1)])
    )
  );
  await 段(A, B, '同時に人を足す（「人」の釦）', () =>
    Promise.all([
      A.locator('[aria-label="人（射手を追加）"]').first().click(),
      B.locator('[aria-label="人（射手を追加）"]').first().click(),
    ])
  );
  await 段(A, B, '同時に射数を増やす', () =>
    Promise.all([
      A.locator('[aria-label="射数を4本増やす"]').click(),
      B.locator('[aria-label="射数を4本増やす"]').click(),
    ])
  );
  await 段(A, B, '同時に取り消す', () => Promise.all([取り消す(A), 取り消す(B)]));
  列 = await 列のid(A);
  const 消す列 = 列[列.length - 1];
  // 遅れた側は、窓を開いているあいだに列が消えて、窓が閉じる（12/31）。そのときは「削除」を押せなくてよい
  const 同時に消す = (page) =>
    列を消す(page, 消す列).catch(async (誤り) => {
      if ((await 列のid(page)).includes(消す列)) throw 誤り;
      await expect(page.getByLabel('射手の操作', { exact: true })).toHaveCount(0);
    });
  await 段(A, B, '同時に同じ列を消す', () => Promise.all([同時に消す(A), 同時に消す(B)]));
  expect(await 列のid(A), '列が 1 つだけ消えていない').toEqual(列.slice(0, -1));
});

test('ライブ：2 台が同時に高速でいろいろな操作を続けても、2 台の盤面がそろう', async ({ browser }) => {
  test.setTimeout(900_000);
  const { A, B } = await 二台でライブに入る(browser, 'fuzz');
  // 決まった乱数（毎回同じ順を再現できる）
  const 乱数を作る = (種) => () => ((種 = (種 * 1103515245 + 12345) % 2147483648), 種 / 2147483648);
  const 動かす = async (page, 乱数, 手数) => {
    const 部員 = ['田中 一郎', '鈴木 花子'];
    const 記録 = [];
    for (let 手 = 0; 手 < 手数; 手++) {
      const 列 = await 列のid(page);
      if (!列.length) break;
      const 列1 = 列[Math.floor(乱数() * 列.length)];
      const 何 = 乱数();
      try {
        if (何 < 0.55) {
          記録.push('ます');
          await 連打(page, 列1, Math.floor(乱数() * 8), 1 + Math.floor(乱数() * 3));
        } else if (何 < 0.65) {
          記録.push('人を選ぶ');
          await 人を選ぶ(page, 列1, 部員[Math.floor(乱数() * 部員.length)]);
        } else if (何 < 0.72) {
          記録.push('人を足す');
          await page.locator('[aria-label="人（射手を追加）"]').first().click({ timeout: 10_000 });
        } else if (何 < 0.85) {
          記録.push('取り消す');
          await 取り消す(page);
        } else if (何 < 0.95) {
          記録.push('やり直す');
          await やり直す(page);
        } else if (列.length > 2) {
          記録.push('列を消す');
          await 列を消す(page, 列1);
        }
      } catch {
        // 画面の都合で押せなかった手は飛ばす（同期の食い違いは最後にまとめて見る）
        記録.push('（押せなかった）');
        await 一覧を閉じる(page);
      }
    }
    return 記録;
  };
  const [記録A, 記録B] = await Promise.all([
    動かす(A, 乱数を作る(20260926), 25),
    動かす(B, 乱数を作る(9262026), 25),
  ]);
  console.log('A の手:', 記録A.join(' '));
  console.log('B の手:', 記録B.join(' '));
  const 違い = await そろうまで(A, B, 30);
  expect(
    違い,
    `高速でいろいろな操作を続けたあと、2 台の盤面が食い違った: ${JSON.stringify(違い)}`
  ).toBeNull();
});

test('ライブ：3台が同時に入れても届き、取り消しは1手だけ戻す', async ({ browser }) => {
  // 3台を WebKit（iPhone）で動かすと重く、7分では足りずに時間切れになっていた。
  // 端末が1つ増えるぶん、参加の手順も突き合わせも増える
  test.setTimeout(900_000);
  const 名 = ライブ名を作る('chk3');
  const 文脈 = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()]);
  const [A, B, C] = await Promise.all(文脈.map((c) => c.newPage()));

  // ── 主催者：射手を3人立ててライブを始める ──
  await 入る(A);
  await 射手を立てる(A, 3);
  await ライブを始める(A, 名);

  // ── 参加者を2台つなぐ ──
  for (const P of [B, C]) {
    await 入る(P);
    // 参加のしかたを選ぶ窓が出る。検査は記録する側で入る
    await ライブに参加する(P, 名);
  }

  // ── 3台に共通の射手を3人ぶん見つける ──
  const 表にする = (一覧) => Object.fromEntries(一覧.map((x) => [x.印, x]));
  const 表 = {
    A: 表にする(await 一射目たち(A)),
    B: 表にする(await 一射目たち(B)),
    C: 表にする(await 一射目たち(C)),
  };
  const 共通 = Object.keys(表.A)
    .filter((k) => 表.B[k] && 表.C[k])
    .sort();
  expect(共通.length, '3台に共通の射手が3人いない').toBeGreaterThanOrEqual(3);
  const [鍵A, 鍵B, 鍵C] = 共通;

  // ── 3台が同時に、別々の射手へ入れる ──
  await Promise.all([
    A.mouse.click(表.A[鍵A].x, 表.A[鍵A].y),
    B.mouse.click(表.B[鍵B].x, 表.B[鍵B].y),
    C.mouse.click(表.C[鍵C].x, 表.C[鍵C].y),
  ]);
  // 3台ぶんをまとめて読む。順に読むと1周が長くなり、見に行く間隔が空く
  const 全部見る = async () => {
    const 組 = await Promise.all(
      [
        ['A', A],
        ['B', B],
        ['C', C],
      ].map(async ([名前, P]) => [名前, await Promise.all([中身(P, 鍵A), 中身(P, 鍵B), 中身(P, 鍵C)])])
    );
    return Object.fromEntries(組);
  };

  const 入れた後 = await こうなるまで待つ(全部見る, (x) =>
    ['A', 'B', 'C'].every((名) => x[名].every((v) => v === '○'))
  );
  console.log('入れた直後 =', JSON.stringify(入れた後));
  for (const 名前 of ['A', 'B', 'C']) {
    expect(入れた後[名前], `${名前} に3つとも届いていない`).toEqual(['○', '○', '○']);
  }

  // ── 1台が取り消す。他2台の手は残ること ──
  await A.locator('[data-testid="取り消し"]').click();
  // 「3台が一致するまで」では足りない。取り消しが届く前も一致しており、
  // その場で返ってしまう（実際それで「3手残っている」と落ちた）。
  // 一致したうえで○が2つになるまで待つ
  const 揃った = await こうなるまで待つ(
    async () => {
      const x = await 全部見る();
      return [x.A, x.B, x.C];
    },
    (v) => {
      const 同じ = v.every((y) => JSON.stringify(y) === JSON.stringify(v[0]));
      return 同じ && v[0].filter((y) => y === '○').length === 2;
    }
  );
  const 残り = { A: 揃った[0], B: 揃った[1], C: 揃った[2] };
  console.log('取り消し後 =', JSON.stringify(残り));

  const 残った数 = 残り.A.filter((x) => x === '○').length;
  expect(残った数, '取り消し1回で2手以上消えた').toBe(2);
  expect(残り.B, 'A と B で見え方が違う').toEqual(残り.A);
  expect(残り.C, 'A と C で見え方が違う').toEqual(残り.A);
});

test('ライブ：鍵の取り消しが、相手の○×を巻き込まない', async ({ browser }) => {
  test.setTimeout(420_000);
  const 名 = ライブ名を作る('chkL');
  console.log('ライブ名=', 名);
  const [主, 参] = await Promise.all([browser.newContext(), browser.newContext()]);
  const A = await 主.newPage();
  const B = await 参.newPage();

  await 入る(A);
  await 射手を立てる(A, 2);
  // 間隔の列を足す。鍵ボタンはこの列に付く。
  // 間隔の列は立ごとに 1 つの箱で、中のマス目（ます-…）は無い（2026-10-17）。箱の目印から列の id を取る
  await A.getByText('間隔', { exact: true }).first().click();
  const 間隔の箱 = A.locator('[data-testid^="間隔の箱-"]').first();
  await expect(間隔の箱, '間隔の列が増えていない').toBeAttached({ timeout: 20000 });
  const 間隔id = (await 間隔の箱.getAttribute('data-testid')).slice('間隔の箱-'.length).replace(/-\d+$/, '');

  await ライブを始める(A, 名);

  await 入る(B);
  // 参加のしかたを選ぶ窓が出る。検査は記録する側で入る
  await ライブに参加する(B, 名);

  // B が○を入れる射手（間隔ではない側）
  const B表 = Object.fromEntries((await 一射目たち(B)).map((x) => [x.印, x]));
  const B鍵 = Object.keys(B表)
    .filter((k) => !k.startsWith(`ます-${間隔id}-`))
    .sort()[0];
  expect(B鍵, '参加側に射手が届いていない').toBeTruthy();

  // A が押す鍵の位置（間隔の列の、2 立目＝5〜8 射目の箱。押すとその立の鍵が切り替わる）
  const 鍵の場所 = await A.evaluate((id) => {
    const el = document.querySelector(`[data-testid="間隔の箱-${id}-1"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  }, 間隔id);
  expect(鍵の場所, '鍵のますが見つからない').toBeTruthy();

  // ── B が○を入れ、そのあと A が鍵をかける ──
  // 同時に押すと、控えの最後がどちらの操作か決まらない。共有の取り消しは
  // 「最後の1手」を戻すので、B の○が最後なら戻るのが正しい。
  // ここで見たいのは「鍵を取り消したときに相手の○×を巻き込まないか」なので、
  // 鍵が最後になるよう順を決める
  await B.mouse.click(B表[B鍵].x, B表[B鍵].y);
  // B の○が A に届いてから鍵をかける。届く前にかけると、
  // どちらが「最後の1手」なのかが入れ替わる
  await こうなるまで待つ(
    async () => [await 中身(B, B鍵), await 中身(A, B鍵)],
    (x) => x.every((v) => v === '○')
  );
  await A.mouse.click(鍵の場所.x, 鍵の場所.y);
  await こうなるまで待つ(
    async () => [await 中身(B, B鍵), await 中身(A, B鍵)],
    (x) => x.every((v) => v === '○')
  );

  console.log('B鍵=', B鍵);
  expect(await 中身(B, B鍵), 'B の○が入っていない').toBe('○');
  expect(await 中身(A, B鍵), 'B の○が A に届いていない').toBe('○');

  // ── A が取り消す。鍵だけ外れ、B の○は残ること ──
  await A.locator('[data-testid="取り消し"]').click();
  // 2台の見え方が揃うまで待つ。揃わなければ、そのあとの assert が落ちる
  const 残り = await こうなるまで待つ(
    async () => [await 中身(A, B鍵), await 中身(B, B鍵)],
    (x) => x[0] === x[1]
  );
  console.log('鍵を取り消したあと [A, B] =', JSON.stringify(残り));
  expect(残り[0], '取り消しで B の○まで消えた').toBe('○');
  expect(残り[1], 'A と B で見え方が違う').toBe('○');
});

test('ライブ：主催者が横・参加者が縦でも、○×は同じますに届く', async ({ browser }) => {
  // 並べ方は端末ごとの好み。2台で違っていても、届く先は同じ射手・同じ射番の
  // はずだが、横は ○× を並べる向きも線の向きも入れ替えている。
  // 送るものは盤面そのものなので理屈では影響しないが、実物で確かめておく
  test.setTimeout(300_000);
  const ライブ名 = ライブ名を作る('yoko');
  const 主 = await browser.newContext();
  const 参 = await browser.newContext();
  const A = await 主.newPage();
  const B = await 参.newPage();

  await 入る(A);
  await 射手を立てる(A, 2);
  // 主催者だけ横に並べる
  await A.getByTestId('並べ方').click();
  // 縦は列が上下に、横は左右に並ぶ。並びが変わるまで待つ
  await こうなるまで待つ(
    async () => (await 一射目たち(A)).map((m) => [m.x, m.y]),
    (並び) => 並び.length >= 2 && 並び[0][1] === 並び[1][1] && 並び[0][0] !== 並び[1][0],
    20000
  );

  // 横に並べたまま始める。ここが崩れると、横の人だけライブに入れない
  await ライブを始める(A, ライブ名);

  await 入る(B);
  // 参加のしかたを選ぶ窓が出る。ここは記録する側で入る
  await ライブに参加する(B, ライブ名);

  const A側 = await 一射目たち(A);
  const B側 = await 一射目たち(B);
  expect(A側.length, '横の主催者に盤面が出ていない').toBeGreaterThan(0);
  expect(B側.length, '縦の参加者へ盤面が届いていない').toBeGreaterThan(0);

  // 横の主催者が入れたものが、縦の参加者の同じますに出ること
  const 的 = A側[0];
  await A.mouse.click(的.x, 的.y);
  expect(await 印がつくまで待つ(A, 的.印), '横のままだと○が入らない').toBe('○');

  const 届いた = await 揃うまで待つ(async () => [await 中身(A, 的.印), await 中身(B, 的.印)]);
  expect(届いた[1], `横→縦へ届いていない（A=${届いた[0]} B=${届いた[1]}）`).toBe('○');

  // 逆向きも見る。縦の参加者が入れたものが、横の主催者に出ること
  const B的 = (await 一射目たち(B)).find((x) => x.印 !== 的.印);
  expect(B的, '参加者側に別の射手が無い').toBeTruthy();
  await B.mouse.click(B的.x, B的.y);
  await 印がつくまで待つ(B, B的.印);
  const 戻り = await 揃うまで待つ(async () => [await 中身(A, B的.印), await 中身(B, B的.印)]);
  expect(戻り[0], `縦→横へ届いていない（A=${戻り[0]} B=${戻り[1]}）`).toBe('○');

  await 主.close();
  await 参.close();
});

/**
 * つないでいる台数（src/livePresence.js）。
 *
 * 電波の切れる弓道場で「相手に届いているか」をその場で見るための表示。
 * 少なく出るのがいちばん困るので、2台になることと、抜けたら減ることを見る。
 * 1台のときは出さない決まりなので、主催者だけの間は出ていないことも見る。
 */
test('ライブ：つないでいる台数が出て、抜けると減る', async ({ browser }) => {
  test.setTimeout(300_000);
  const ライブ名 = ライブ名を作る('num');
  const 主 = await browser.newContext();
  const 参 = await browser.newContext();
  const A = await 主.newPage();
  const B = await 参.newPage();

  await 入る(A);
  await 射手を立てる(A, 1);
  await ライブを始める(A, ライブ名);

  // 主催者だけの間は出さない。「1台接続中」は、相手が居るのか自分だけなのか読めない。
  //
  // ここは「出ないこと」を見るので、決まった秒数を置くしかない。
  // 状態待ちにすると、出ないものを待って上限まで座り続けることになる
  await A.waitForTimeout(2000);
  await expect(A.getByText('接続中'), '1台なのに台数が出ている').toHaveCount(0);

  await 入る(B);
  await ライブに参加する(B, ライブ名);

  await expect(A.getByText('2台接続中'), '主催者から2台に見えない').toBeVisible({ timeout: 20_000 });
  await expect(B.getByText('2台接続中'), '参加者から2台に見えない').toBeVisible({ timeout: 20_000 });

  // 参加者が抜けたら、主催者の側から減ること。
  // ライブ中は同じ場所が「退出」（参加者）／「停止」（主催者）に変わり、
  // 押すと窓を出さずにその場で抜ける
  await B.getByText('退出', { exact: true }).first().click();
  await expect(B.getByText(new RegExp('ライブ中')), 'B が抜けられていない').toHaveCount(0, {
    timeout: 15_000,
  });
  await expect(A.getByText('接続中'), '抜けたのに台数が残っている').toHaveCount(0, { timeout: 20_000 });

  await 主.close();
  await 参.close();
});

/**
 * URLで配る共有（src/liveShare.js）。
 *
 * 見たいのは3つ。
 *   ・主催者がリンクを2本作れること
 *   ・編集用のリンクで、団体に入っていない人が記録できること
 *   ・閲覧用のリンクでは、見えるが記録できないこと
 * 3つ目が崩れると「閲覧用」が飾りになる。
 */
test('ライブ：URLで配ると、編集用は記録でき、閲覧用は見るだけになる', async ({ browser }) => {
  // 台を3つ開き、それぞれアプリを起動し直すので長くかかる。
  // 合言葉から枝を導く計算そのものは速い（実測でChromium 82ms・WebKit 192ms）
  test.setTimeout(600_000);
  const ライブ名 = ライブ名を作る('shr');
  const 合言葉 = 'ひみつ123';
  const 主 = await browser.newContext();
  const A = await 主.newPage();

  await 入る(A);
  await 射手を立てる(A, 1);
  await ライブを始める(A, ライブ名);

  // 配る前に○×を入れておく。あとから来た人に「すでに入っている○×」が
  // 見えるかどうかは、入ってから入れるぶんとは別の道を通る
  const A側 = await 盤面を待つ(A);
  expect(A側.length, '主催者に盤面が出ていない').toBeGreaterThan(0);
  const 先の的 = A側[0];
  await A.locator(`[data-testid="${先の的.印}"]`).click();
  expect(await 印がつくまで待つ(A, 先の的.印), '主催者の側に○が入らない').toBe('○');

  // 主催者は帯を押すと、配る窓が開く
  await A.getByText(new RegExp('ライブ中')).click();
  await expect(A.getByText('ライブをリンクで共有')).toBeVisible({ timeout: 10_000 });

  // 有効期限が選べること。既定は24時間（期限なしを既定にすると、
  // ほとんどのリンクが永久に生き続ける）
  await expect(A.getByText('リンクの有効期限', { exact: true })).toBeVisible();
  for (const 名 of ['12時間', '24時間', '7日間', '期限なし'])
    await expect(A.getByText(名, { exact: true }), `期限の選び方に「${名}」が無い`).toBeVisible();
  const 選ばれている = () =>
    A.evaluate(() =>
      [...document.querySelectorAll('[aria-selected="true"]')]
        .map((e) => (e.textContent || '').trim())
        .filter((t) => /時間|日間|期限なし/.test(t))
    );
  expect(await 選ばれている(), '既定が24時間になっていない').toEqual(['24時間']);
  // 選び直せること
  await A.getByText('7日間', { exact: true }).click();
  await こうなるまで待つ(選ばれている, (x) => x.length === 1 && x[0] === '7日間', 10000);
  expect(await 選ばれている(), '選び直しても印が移らない').toEqual(['7日間']);
  // 合言葉の入切も、絵ではなく印として読めること。
  // ✓ は絵で描いてあるので、これが無いと読み上げでは入か切か分からない
  expect(
    await A.evaluate(() => document.querySelectorAll('[aria-checked]').length),
    '合言葉の入切が読み上げに伝わらない'
  ).toBeGreaterThan(0);

  const 合言葉欄 = A.getByPlaceholder(/文字以上/);
  await 確かに打つ(合言葉欄, 合言葉);
  await expect(合言葉欄, '合言葉が入りきっていない').toHaveValue(合言葉, { timeout: 10_000 });
  await A.getByText('リンクを作る', { exact: true }).click();

  // 2本できること。作るのに時間がかかる（合言葉から枝を導くため）
  await expect(A.getByText('編集用', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(A.getByText('閲覧用', { exact: true })).toBeVisible();
  const URLたち = await A.evaluate(() =>
    [...document.querySelectorAll('*')]
      .map((x) => (x.childElementCount === 0 ? x.textContent || '' : ''))
      .filter((x) => x.includes('#共有='))
  );
  expect(URLたち.length, 'リンクが2本出ていない').toBe(2);
  // 選んだ期限が、できたリンクの説明にも出ること
  await expect(A.getByText(/有効期限：/), 'リンクを作ったあとに有効期限が出ていない').toBeVisible();
  const [編集のURL, 閲覧のURL] = URLたち;
  // 共有の枝は名前では消せない。ここで割り出して控えておく
  for (const URL of URLたち) {
    const 中身 = 共有の荷を解く(URLから荷を取る(URL));
    if (中身) 作った共有の枝.push(枝を導く(中身.種, 合言葉));
  }
  expect(編集のURL).not.toBe(閲覧のURL);
  await A.getByText('閉じる', { exact: true }).click();
  await expect(A.getByText('ライブをリンクで共有'), '配る窓が閉じない').toHaveCount(0, {
    timeout: 10_000,
  });

  // ── 編集用のリンクで、団体に入っていない人が入る ──
  const 外 = await browser.newContext();
  const B = await 外.newPage();
  await 自動ロックを入れる(B);
  await B.goto(編集のURL.replace(/^https?:\/\/[^/]+/, ''));
  await 画面が出るまで待つ(B);
  const B合言葉 = B.getByPlaceholder('合言葉');
  await expect(B合言葉, '共有リンクの窓が出ない').toBeVisible({ timeout: 30_000 });
  await 確かに打つ(B合言葉, 合言葉);
  await expect(B合言葉, '合言葉が入りきっていない').toHaveValue(合言葉, { timeout: 10_000 });
  await B.getByText('参加する', { exact: true }).click();
  await expect(B.getByText(new RegExp('ライブ中')), '編集用リンクで入れていない').toBeVisible({
    timeout: 60_000,
  });
  const B側 = await 盤面を待つ(B);
  expect(B側.length, '編集用リンクに盤面が届いていない').toBeGreaterThan(0);
  expect(await 中身(B, 先の的.印), '先に入っていた○が編集用リンクに出ていない').toBe('○');
  // 来客に出すのは記録だけ。履歴・分析・設定は中身が無い
  await expect(B.getByText('分析', { exact: true }), '来客に分析が出ている').toHaveCount(0);
  await expect(B.getByText('履歴', { exact: true }), '来客に履歴が出ている').toHaveCount(0);

  // 入れた○×が主催者に届く
  // ますは座標で押す（一射目たち が返すのは {印, 射手, x, y}）
  // ますは testID で押す。座標だと、射手が1人だけの細い盤面では
  // 割り出した位置と実際の位置がずれて、押しても何も起きない
  const B的 = B側[0];
  await B.locator(`[data-testid="${B的.印}"]`).click();
  expect(await 印がつくまで待つ(B, B的.印), '編集用リンクの側に○が入らない').toBe('○');
  const 届いた = await 揃うまで待つ(async () => [await 中身(A, B的.印), await 中身(B, B的.印)]);
  expect(届いた[0], '編集用リンクの○×が主催者に届いていない').toBe('○');

  // ── 閲覧用のリンクは見るだけ ──
  const 見 = await browser.newContext();
  const C = await 見.newPage();
  await 自動ロックを入れる(C);
  await C.goto(閲覧のURL.replace(/^https?:\/\/[^/]+/, ''));
  await 画面が出るまで待つ(C);
  const C合言葉 = C.getByPlaceholder('合言葉');
  await expect(C合言葉, '共有リンクの窓が出ない').toBeVisible({ timeout: 30_000 });
  await 確かに打つ(C合言葉, 合言葉);
  await expect(C合言葉, '合言葉が入りきっていない').toHaveValue(合言葉, { timeout: 10_000 });
  await C.getByText('参加する', { exact: true }).click();
  await expect(C.getByText(new RegExp('ライブ中')), '閲覧用リンクで入れていない').toBeVisible({
    timeout: 60_000,
  });
  const C側 = await 盤面を待つ(C);
  expect(C側.length, '閲覧用リンクに写しが届いていない').toBeGreaterThan(0);
  expect(await 中身(C, 先の的.印), '先に入っていた○が閲覧用リンクに出ていない').toBe('○');

  // 見るだけの側が押しても、主催者の盤面は変わらない
  // まだ何も入っていないますを選んで押す
  const C的 = C側.find((x) => x.印 !== B的.印) || C側[0];
  const 押す前 = await 中身(A, C的.印);
  // 閲覧用のますは押せない作りなので、強いて押す。
  // それでも記録に届かないことが、ここで見たいこと
  await C.locator(`[data-testid="${C的.印}"]`).click({ force: true });
  // ここも「届かないこと」を見るので、決まった秒数を置くしかない。
  // 短くすると、届くのが遅いだけの場合と見分けがつかなくなる
  await C.waitForTimeout(4000);
  expect(await 中身(A, C的.印), '閲覧用の人の操作が主催者に届いている').toBe(押す前);
  expect(await 中身(C, C的.印), '閲覧用の人の手元にも入ってしまっている').toBe(押す前);

  // ── 荷はタブ限りの控えに移してある ──
  // router が起動のときにハッシュを落とすので、控えが無いと再読み込みで
  // 来客が締め出される。控えを止めて焼き直すと、下の2件が落ちることを確かめた。
  // タブを閉じれば消えるので、次に端末を使う人には残らない。
  const 控え = await B.evaluate(() => {
    try {
      return window.sessionStorage.getItem('kyudo.共有の荷');
    } catch {
      return null;
    }
  });
  expect(控え, '共有の荷がタブの控えに入っていない').toBeTruthy();

  await B.reload();
  await 画面が出るまで待つ(B);
  await expect(
    B.getByPlaceholder('合言葉'),
    '再読み込みで共有の荷が失われた（リンクをもらい直すことになる）'
  ).toBeVisible({ timeout: 30_000 });

  await 主.close();
  await 外.close();
  await 見.close();
});

test('ライブ：立ち順を入れ替えると、相手の画面にも並びが届く', async ({ browser }) => {
  // 突き合わせは「同じ id の射手どうし」を見比べて、違いが無ければ受け取った
  // 更新を捨てる。立ち順の入れ替えは射手の中身を何も変えず lastModified も
  // 動かさないので、順番だけが変わった更新がそのまま捨てられていた
  //（2026-09-09 に踏んだ。相手の画面が元の並びのままだった）
  // 2つの台を立てて突き合わせるので長い。iPhone では5分では足りず、参加する
  // ところで時間切れになっていた
  test.setTimeout(600_000);
  const ライブ名 = ライブ名を作る('jun');
  const 主 = await browser.newContext();
  const 参 = await browser.newContext();
  const A = await 主.newPage();
  const B = await 参.newPage();

  await 入る(A);
  await 射手を立てる(A, 3);
  // 誰がどれか分かるよう、1人目に1つ、2人目に2つ…と○を入れる
  const ますたち = await A.locator('[data-testid^="ます-"]').evaluateAll((els) =>
    els.map((e) => e.getAttribute('data-testid'))
  );
  const 射手ID = [...new Set(ますたち.map((t) => t.slice(3, t.lastIndexOf('-'))))].filter(
    (id) => !id.startsWith('sep-')
  );
  for (let i = 0; i < 射手ID.length; i++) {
    for (let j = 0; j <= i; j++) {
      await A.getByTestId(`ます-${射手ID[i]}-${j}`).click();
    }
  }
  await ライブを始める(A, ライブ名);
  await 入る(B);
  await ライブに参加する(B, ライブ名);

  /** 中り数の並びで、どの列がどこに居るかを見る */
  const 並び = (page) =>
    page.evaluate(() =>
      (
        (
          JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
            .state || {}
        ).archers || []
      )
        .map((a) => (a.marks || []).filter((m) => m === '○').length)
        .join(',')
    );

  await こうなるまで待つ(
    () => 並び(B),
    (x) => x === '1,2,3',
    40_000
  );

  // 主催者が、いちばん右の列をいちばん左まで運ぶ
  const 位置 = await A.locator('[data-testid^="名の欄-射手-"]').evaluateAll((els) =>
    els
      .map((e) => {
        const r = e.getBoundingClientRect();
        return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, x: r.x };
      })
      .sort((a, z) => z.x - a.x)
  );
  await A.mouse.move(位置[0].cx, 位置[0].cy);
  await A.mouse.down();
  // 長押しで掴む（名前の欄の delayLongPress は 400ms。src/RecordScreen.js）。それより長く押さえる
  await A.waitForTimeout(700);
  for (let i = 1; i <= 6; i++) {
    await A.mouse.move(位置[0].cx + ((位置[2].cx - 位置[0].cx) * i) / 6, 位置[0].cy, { steps: 2 });
  }
  await A.mouse.up();

  await こうなるまで待つ(
    () => 並び(A),
    (x) => x === '2,3,1',
    20_000
  );
  const 届いた = await こうなるまで待つ(
    () => 並び(B),
    (x) => x === '2,3,1',
    40_000
  ).catch(() => null);
  expect(await 並び(B), '相手の画面に並びが届いていない').toBe('2,3,1');
  expect(届いた === null, '待っている間に落ちた').toBe(false);
});

/**
 * ライブ中にアプリを閉じて開き直しても、ライブへ戻る（useScoreStore の ライブに戻る）。
 *
 * 前は、開き直すとライブから抜けた形になり、記録表にはライブを始めた時点の
 * ○×だけが残っていた。見たいのは3つ。
 *   ・主催者が開き直しても「ライブ中」のまま、そのあと入れた○が参加者に届く
 *   ・参加者が開き直しても「ライブ中」のまま、そのあと主催者が入れた○が届く
 *   ・閉じている間にライブが終わっていたら、開き直したとき記録表が空になり、ライブに居ない
 * 3つ目は、主催者が終了・保存したあと節点が消える形を、管理の資格で消して作る
 * （終了・保存を押すと検証環境に記録が増えるので押さない）。
 */
test('ライブ：閉じて開き直してもライブへ戻り、終わっていれば記録表が片付く', async ({ browser }) => {
  test.setTimeout(360_000);
  const ライブ名 = ライブ名を作る('back');
  const 主 = await browser.newContext();
  const 参 = await browser.newContext();
  const A = await 主.newPage();
  const B = await 参.newPage();

  await 入る(A);
  await 射手を立てる(A, 3);
  await ライブを始める(A, ライブ名);
  const 一人目 = (await 一射目たち(A)).sort((a, b) => a.x - b.x || a.y - b.y);
  expect(一人目.length, '射手が3人立っていない').toBe(3);
  await A.mouse.click(一人目[0].x, 一人目[0].y);
  expect(await 印がつくまで待つ(A, 一人目[0].印), '主催者の○が入らない').toBe('○');
  // ○ は画面に出てから数十 ms あとに雲へ届く。届く前に開き直すと、送りかけの○は捨てられ、開き直した画面は
  // 雲の盤面を正とするので○が無い（エミュレーターの iPhone で 3 回に 2 回落ちた。人が押してすぐ閉じる間合いではない）。
  // この検査は「届いた○が開き直しても残るか」を見るので、雲に届いてから開き直す
  await こうなるまで待つ(
    () => 管理で読む(`live_sessions/${ライブの枝}/${ライブ名}/state/marks_by_id`),
    (印の表) => !印の表 || JSON.stringify(印の表).includes('○'),
    20_000
  );

  // ── 主催者が開き直す ──
  await A.reload();
  await 画面が出るまで待つ(A);
  await expect(A.getByText(new RegExp('ライブ中')), '主催者が開き直したらライブから抜けた').toBeVisible({
    timeout: 60_000,
  });
  // 「ライブ中」の帯は、盤面の○が描き直されるより先に出ることがある。見に行って待つ
  // （2 並列の全体の流しで、帯の直後に読んで空だった回があった。単独では 3 回とも通る）
  expect(await 印がつくまで待つ(A, 一人目[0].印), '開き直す前の○が消えた').toBe('○');
  // 戻ったあとに入れた○が届くこと（帯が出ているだけでは、送れているか分からない）
  const 戻った後 = Object.fromEntries((await 一射目たち(A)).map((x) => [x.印, x]));
  await A.mouse.click(戻った後[一人目[1].印].x, 戻った後[一人目[1].印].y);
  expect(await 印がつくまで待つ(A, 一人目[1].印), '戻ったあとの○が入らない').toBe('○');

  // ── 参加者がつなぎ、開き直す ──
  await 入る(B);
  await ライブに参加する(B, ライブ名);
  expect((await 盤面を待つ(B)).length, '参加側に盤面が届いていない').toBe(3);
  expect(await 印がつくまで待つ(B, 一人目[1].印), '主催者が戻ったあとの○が参加者に届かない').toBe('○');

  // 参加の窓が履歴を戻し終わる前に読み込み直すと ERR_ABORTED でやめになる（12/13・12/29・12/30 に落ちた揺れ）
  // 窓が続けて切り替わると印が 1 つ残ることがある（src/backToClose.js の決まり）ので、消えるのではなく、動かなくなるのを待つ
  let 前の印;
  let 同じ回数 = 0;
  await expect
    .poll(
      async () => {
        const 印 = await B.evaluate(() => String((window.history.state && window.history.state.__窓) || ''));
        同じ回数 = 印 === 前の印 ? 同じ回数 + 1 : 0;
        前の印 = 印;
        return 同じ回数;
      },
      { intervals: [250], timeout: 20_000, message: '窓の履歴が落ち着かない' }
    )
    .toBeGreaterThanOrEqual(3);
  await B.reload();
  await 画面が出るまで待つ(B);
  await expect(B.getByText(new RegExp('ライブ中')), '参加者が開き直したらライブから抜けた').toBeVisible({
    timeout: 60_000,
  });
  // 戻った参加者に、そのあと主催者が入れた○が届くこと
  const いま = Object.fromEntries((await 一射目たち(A)).map((x) => [x.印, x]));
  await A.mouse.click(いま[一人目[2].印].x, いま[一人目[2].印].y);
  expect(await 印がつくまで待つ(A, 一人目[2].印), '3人目の○が入らない').toBe('○');
  expect(await 印がつくまで待つ(B, 一人目[2].印), '戻った参加者に○が届かない').toBe('○');
  // 開き直す前の席は切れた合図で消える。少し遅れることがあるので待つ
  await expect(B.getByText('2台接続中'), '台数が2に戻っていない').toBeVisible({ timeout: 20_000 });

  // ── 閉じている間に、ほかの端末で保存されてライブが終わる ──
  // 保存すると団体の枝には「終わった」印だけが残る（盤面は消す）。開き直した端末はそれを見て記録表を片付ける。
  // 節点が丸ごと無い（期限切れの片付け・手で消した）ときは、保存していない盤面を残す決まり（A33）なので、
  // ここでは保存したときと同じ形を置く
  await B.close();
  expect(ライブの枝, '枝の名前が取れていない').toBeTruthy();
  expect(
    await 管理で置く(`/live_sessions/${ライブの枝}/${ライブ名}`, {
      state: { status: 'finished', timestamp: Date.now() },
    }),
    '終わった印を置けない'
  ).toBeNull();
  for (const 道 of [`/live_history/${ライブの枝}/${ライブ名}`, `/live_presence/${ライブの枝}/${ライブ名}`]) {
    const 訳 = await 管理で消す(道);
    expect(訳, 'ライブの節点を消せない').toBeNull();
  }
  const B2 = await 参.newPage();
  await 案内を止める(B2);
  await 自動ロックを入れる(B2);
  await B2.goto('/');
  await 画面が出るまで待つ(B2);
  await 入り口が決まるまで待つ(B2);
  // 開いた直後は古い記録表（○×つき）が出ていてよい。確かめたら片付く
  await expect
    .poll(async () => (await 一射目たち(B2)).length, {
      timeout: 60_000,
      message: '終わったライブの記録表が残っている',
    })
    .toBe(0);
  await expect(B2.getByText(new RegExp('ライブ中')), '終わったのにライブ中のまま').toHaveCount(0);
  const 控え = await B2.evaluate(() => {
    const s =
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        ?.state || {};
    return s.ライブの続き || null;
  });
  expect(控え, 'ライブの控えが捨てられていない').toBeNull();

  await 主.close();
  await 参.close();
});

/**
 * 保存の窓を開いているあいだに、ほかの端末がそのライブを保存した（2026-12-31）。
 * 前は記録表だけが空になって窓が残り、そのまま「保存」を押すと 0 人の記録が履歴に入った
 */
test('ライブ：保存の窓を開いているあいだにほかの端末で保存されたら、窓を閉じて知らせる', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const ライブ名 = ライブ名を作る('hozonmado');
  const 器 = await browser.newContext({ viewport: { width: 1000, height: 800 }, locale: 'ja-JP' });
  const A = await 器.newPage();
  await 入る(A);
  await 射手を立てる(A, 2);
  await ライブを始める(A, ライブ名);
  await A.getByText('終了・保存', { exact: true }).click();
  const 出欠 = A.getByText('出欠を確定して次へ', { exact: true });
  const 保存の窓 = A.getByText('練習記録の保存', { exact: true });
  await expect(出欠.or(保存の窓).first()).toBeVisible({ timeout: 20_000 });
  if (await 出欠.isVisible()) await 出欠.click();
  await expect(保存の窓).toBeVisible({ timeout: 20_000 });

  // ほかの端末が保存したときと同じ印を置く
  expect(ライブの枝, '枝の名前が取れていない').toBeTruthy();
  expect(
    await 管理で置く(`/live_sessions/${ライブの枝}/${ライブ名}`, {
      state: { status: 'finished', timestamp: Date.now() },
    }),
    '終わった印を置けない'
  ).toBeNull();
  await expect(A.getByText('記録表が空になったので、保存をやめました', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(保存の窓).toHaveCount(0);
  await expect.poll(async () => (await 一射目たち(A)).length).toBe(0);
  await 器.close();
});

/**
 * 圏外のまま付けていた○×（2026-12-31）。
 * リンクを作ると、ライブは専用の枝へ移る。前は、そのとき前の枝に届いていなかった○×が写しに入らず、
 * つながったあとに全員の画面と保存した記録から消えた
 */
test('ライブ：圏外で付けていた○×は、そのあいだに相手がリンクを作っても消えない', async ({ browser }) => {
  test.setTimeout(360_000);
  const 名 = ライブ名を作る('kengai');
  const 鍵 = 'ひみつ123';
  const A = await (await browser.newContext()).newPage();
  const B = await (await browser.newContext()).newPage();
  // B とサーバーのあいだの線を、つないだまま止められるようにする（電波の弱い所と同じで、切れたとは気づかない）
  const 関 = { 止めた: false, 待ち: [] };
  await B.routeWebSocket(/.*/, (手前) => {
    const 先 = 手前.connectToServer();
    const 通す = (送る) => (文) => (関.止めた ? 関.待ち.push(() => 送る(文)) : 送る(文));
    手前.onMessage(通す((文) => 先.send(文)));
    先.onMessage(通す((文) => 手前.send(文)));
  });
  await 入る(A);
  await 射手を立てる(A, 2);
  await ライブを始める(A, 名);
  await 入る(B);
  await ライブに参加する(B, 名);
  await 盤面を待つ(B);
  const 列 = await 列のid(A);
  const 印 = async (page, id) => (await ストアの盤(page)).列.find((x) => x && x[0] === id)[4].slice(0, 3);

  関.止めた = true;
  await 連打(B, 列[1], 0, 3);
  await expect.poll(() => 印(B, 列[1])).toBe('○○○');

  await A.getByText(new RegExp('ライブ中')).click();
  await 確かに打つ(A.getByPlaceholder(/文字以上/), 鍵);
  await A.getByText('リンクを作る', { exact: true }).click();
  await expect(A.getByText('編集用', { exact: true })).toBeVisible({ timeout: 30_000 });
  const URLたち = await A.evaluate(() =>
    [...document.querySelectorAll('*')]
      .map((x) => (x.childElementCount === 0 ? x.textContent || '' : ''))
      .filter((x) => x.includes('#共有='))
  );
  for (const URL of URLたち) 作った共有の枝.push(枝を導く(共有の荷を解く(URLから荷を取る(URL)).種, 鍵));
  await A.getByText('閉じる', { exact: true }).click();
  await 連打(A, 列[0], 0, 1);
  expect(await 印(A, 列[1]), 'B の線が止まっていない').toBe('・・・');

  // 線を戻す。溜まっていた分を、溜まった順に通す
  関.止めた = false;
  while (関.待ち.length) 関.待ち.shift()();
  expect(await そろうまで(A, B), '2 台の盤面がそろわない').toBeNull();
  for (const page of [A, B]) {
    expect(await 印(page, 列[1]), '圏外で付けた○×が消えた').toBe('○○○');
    expect(await 印(page, 列[0])).toBe('○・・');
  }
  await A.context().close();
  await B.context().close();
});

/**
 * 盤面が空になったこと（最後の列を消した・リセットした）が、相手にも届くか（2026-12-31）。
 * 空の一覧は Realtime Database に残らないので、前は「最後の列を消した」が届かず、相手の端末に列が残った。
 * リセットは押した端末の時計で前後を比べていて、時計の進んだ端末がリセットしたあとの、相手のリセットも届かなかった
 */
test('ライブ：最後の列を消しても、時計のずれた端末どうしでリセットしても、相手の盤面も空になる', async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const { A, B } = await 二台でライブに入る(browser, 'kara', 1);
  const 列の数 = async (page) => (await ストアの盤(page)).列.length;
  const 両方が = async (数, 題) => {
    for (const page of [A, B])
      await expect.poll(() => 列の数(page), { timeout: 20_000, message: 題 }).toBe(数);
  };
  const リセットする = async (page) => {
    await page.locator('[aria-label="リセット"]:visible').first().click();
    await expect(page.getByText('すべての記録をリセット')).toBeVisible();
    await page.getByText('リセット', { exact: true }).last().click();
  };
  await 両方が(1, '前提：1 列ずつ出ていない');
  await 列を消す(A, (await 列のid(A))[0]);
  await 両方が(0, '最後の列を消したのが相手に届かない');
  await 取り消す(A);
  await 両方が(1, '取り消しで列が戻らない');

  // A の時計だけ 1 時間進める。A が先にリセットし、列を足し直したあとで、B がリセットする
  await A.evaluate(() => {
    const 本当の今 = Date.now;
    Date.now = () => 本当の今() + 60 * 60 * 1000;
  });
  await リセットする(A);
  await 両方が(0, 'A のリセットが届かない');
  await A.locator('[aria-label="人（射手を追加）"]').first().click();
  await 両方が(1, '足し直した列が届かない');
  await リセットする(B);
  await 両方が(0, 'B のリセットが、時計の進んだ A に届かない');
  await A.context().close();
  await B.context().close();
});

/**
 * 射手の窓を開いているあいだに、ほかの端末が列を消したとき（2026-12-31）。
 * 前は、開いたときの番号で足していたので「左に射手を追加」が 1 つずれた所に入り、窓の列そのものが消えても
 * 窓だけが残って、名前を選んでも何も起きなかった
 */
test('ライブ：射手の窓を開いているあいだに相手が列を消しても、足す場所はずれず、その列が消えたら窓が閉じる', async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const { A, B } = await 二台でライブに入る(browser, 'mado', 3);
  const [甲, 乙, 丙] = await 列のid(A);
  await 操作を開く(A, 乙);
  const 窓 = A.getByLabel('射手の操作', { exact: true });
  await expect(窓).toBeVisible();
  await 列を消す(B, 甲);
  await expect.poll(async () => (await 列のid(A)).join(), { timeout: 30_000 }).toBe([乙, 丙].join());
  await A.getByText('左に射手を追加', { exact: true }).click();
  await expect.poll(async () => (await 列のid(A)).length).toBe(3);
  const 並び = await 列のid(A);
  expect([並び[0], 並び[2]], '足した人が乙の隣に入っていない').toEqual([乙, 丙]);
  await expect(窓).toHaveCount(0);

  await expect.poll(async () => (await 列のid(B)).length, { timeout: 30_000 }).toBe(3);
  await 操作を開く(A, 丙);
  await expect(窓).toBeVisible();
  await 列を消す(B, 丙);
  await expect(A.getByText('この列は削除されました', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(窓).toHaveCount(0);
  // 自分で消したときは、その知らせは出ない
  await 列を消す(B, 並び[1]);
  await expect.poll(async () => (await 列のid(B)).length).toBe(1);
  await expect(B.getByText('この列は削除されました', { exact: true })).toHaveCount(0);
  await A.context().close();
  await B.context().close();
});

/**
 * よその団体のライブに、もらったリンクで入ったあと（2026-12-25）。
 * 前は、ライブが終わっても「よその団体」の印と相手の記録表が残り、自分の記録の「終了・保存」が断られ続けたり、
 * 相手の記録を自分の団体の記録として保存できたりした
 */
test('ライブ：よその団体のライブが終わったら、相手の記録表は残らず、自分の記録を保存できる', async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const ライブ名 = ライブ名を作る('yoso');
  const 鍵 = 'ひみつ123';
  const 主 = await browser.newContext();
  const A = await 主.newPage();
  await 入る(A);
  await 射手を立てる(A, 2);
  await ライブを始める(A, ライブ名);
  await A.getByText(new RegExp('ライブ中')).click();
  const 合言葉欄 = A.getByPlaceholder(/文字以上/);
  await 確かに打つ(合言葉欄, 鍵);
  await A.getByText('リンクを作る', { exact: true }).click();
  await expect(A.getByText('編集用', { exact: true })).toBeVisible({ timeout: 30_000 });
  const URLたち = await A.evaluate(() =>
    [...document.querySelectorAll('*')]
      .map((x) => (x.childElementCount === 0 ? x.textContent || '' : ''))
      .filter((x) => x.includes('#共有='))
  );
  expect(URLたち.length).toBe(2);
  const 枝たち = URLたち.map((URL) => 枝を導く(共有の荷を解く(URLから荷を取る(URL)).種, 鍵));
  作った共有の枝.push(...枝たち);

  // ほかの団体（100007）に入ったまま、記録するリンクと見るだけのリンクを 1 台ずつで開く
  const 台たち = [];
  for (const URL of URLたち) {
    const 箱 = await browser.newContext({ storageState: 'e2e/.auth/100007.json' });
    const 頁 = await 箱.newPage();
    await 案内を止める(頁);
    await 自動ロックを入れる(頁);
    // 通信が遅いと、団体のログインが戻る前に「参加する」を押せる。そのとき匿名の口座に入れ替わって、
    // 「メールアドレスの確認」の画面に閉じ込められていた（2026-12-28）
    await 頁.route(/accounts:lookup/, async (道) => {
      await new Promise((済み) => setTimeout(済み, 6000));
      await 道.continue().catch(() => {});
    });
    await 頁.goto(URL.replace(/^https?:\/\/[^/]+/, ''));
    await 画面が出るまで待つ(頁);
    const 欄 = 頁.getByPlaceholder('合言葉');
    await expect(欄, '共有リンクの窓が出ない').toBeVisible({ timeout: 60_000 });
    await 確かに打つ(欄, 鍵);
    await 頁.getByText('参加する', { exact: true }).click();
    await expect(頁.getByText(new RegExp('ライブ中'))).toBeVisible({ timeout: 60_000 });
    expect((await 盤面を待つ(頁)).length, '相手の記録表が届いていない').toBe(2);
    台たち.push({ 箱, 頁 });
  }

  // 主催の側で保存されて終わった
  for (const [道, 枝] of [
    ['live_sessions', 枝たち[0]],
    ['live_view', 枝たち[1]],
  ])
    expect(
      await 管理で置く(`/${道}/${枝}/${ライブ名}`, { state: { status: 'finished', timestamp: Date.now() } })
    ).toBeNull();

  for (const { 箱, 頁 } of 台たち) {
    await expect(頁.getByText(new RegExp('ライブ中'))).toHaveCount(0, { timeout: 30_000 });
    await expect
      .poll(async () => (await 一射目たち(頁)).length, { message: '相手の記録表が残っている' })
      .toBe(0);
    const 知らせ = 頁.getByText('OK', { exact: true });
    if (await 知らせ.isVisible()) await 知らせ.click();
    // 自分の団体の記録を付けて「終了・保存」を押すと、断られずに保存の窓へ進む（保存はしない）
    await 射手を立てる(頁, 1);
    await 頁.getByText('終了・保存', { exact: true }).click();
    await 頁.waitForTimeout(1200);
    await expect(頁.getByText('共有されたライブは、主催者の側で保存されます')).toHaveCount(0);
    await expect(頁.getByText(/出欠|記録を保存|タイトル/).first(), '保存の窓が出ない').toBeVisible();
    await 箱.close();
  }
  await 主.close();
});
