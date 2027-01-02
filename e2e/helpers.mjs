/**
 * e2e の検査で使い回す道具。
 *
 * ここに置くものは、どの検査からも同じように使えること。
 * 検査そのものではないので、Playwright には拾われない
 *（拾われるのは *.spec.mjs だけ）。
 *
 * ■ 決まった秒数で待たない
 * `waitForTimeout` は、その裏にある競合を覆い隠す。2026年8月30日に
 * live.spec.mjs の固定待ちを外したところ、覆われていた不具合が2つ出てきた
 *（打ち込みが落ちる／取り消しの確かめが早すぎる）。README の「e2e の待ち方」
 * を参照。ここの道具は、その置き換え先。
 */
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { ずらす長さ, 今をずらす } from './hizuke.mjs';

/** いまのお知らせの版。本体から読むので、版が上がっても検査を直さずに済む */
export const お知らせの版 = (fs
  .readFileSync('src/WhatsNewModal.js', 'utf8')
  .match(/NOTICE_VERSION = '([^']+)'/) || [])[1];

/** 案内を見た印の値（src/TutorialGuide.js の TUTORIAL_VERSION と同じ） */
const 案内を見た印 = '2026-08-13-01';

/**
 * 案内とお知らせを、**開く前**に止める。
 *
 * 開いてから localStorage に書いて reload する作りだと、アプリを2回
 * 起動することになる。遅い機種（WebKit）ではここが積み上がる。
 * addInitScript は画面の script より先に走るので、1回目の起動から効く。
 *
 * お知らせは『案内を終えた人』に出る作りなので、案内だけ止めると出てくる。
 * 両方まとめて止めること。
 *
 * page.goto の前に呼ぶ。
 */
export async function 案内を止める(page) {
  if (ずらす長さ) await page.addInitScript(今をずらす, ずらす長さ);
  await page.addInitScript(
    ({ 版, 印 }) => {
      // あえて案内を出す検査（案内をあえて出す）のときは、止め直さない。
      // addInitScript は移動のたびに走るので、断りを入れないと、
      // 検査が消した設定を毎回もとに戻してしまう（実際それで2件落ちた）
      if (localStorage.getItem('検査：案内をあえて出す')) return;
      localStorage.setItem('tutorialDoneVersion', 印);
      localStorage.setItem('whatsNewDismissedVersion', 版);
    },
    { 版: お知らせの版, 印: 案内を見た印 }
  );
  // 止めたのに、ログインのあとに案内が出て、案内の蓋でタブが押せずに落ちることがある（GitHub の iPhone＝Linux の WebKit だけ。
  // 25 回中 3 回：12/04 memberInvite:78・12/10 と 12/12 dialog:173。覆いが案内の蓋なのは手元で同じ断りの文を出して確かめた）。
  // アプリが案内を自動で始めるのは印（tutorialDoneVersion）が無いときだけで、手元の WebKit では上の台本が 600 回中 600 回
  // 印を書けていた。理由はまだ分からない（12/12）。印が無いのに出たら、そのときの印と localStorage の鍵をログに「[案内が出た]」で
  // 書いてから「スキップ」で閉じて先へ進む（次に出たときの手がかり）。閉じないもの：案内そのものを見る検査（案内をあえて出す）・
  // 入ると案内が出る決まりのお試し（お試しの帯がある）・印があるのに出た案内（使い方の「画面でやってみる」や AI が始めた案内。
  // 前は閉じていて usageVideos:20 が落ちた。アプリが自分で始めるのは印が無いときだけなので、印があれば検査が始めた案内）。
  // 印があるのに出たときも、手がかりとしてページごとに 1 回だけ「[案内が出た・印あり]」で書く
  // ■ 12/30 に分かったこと：印は「書けなかった」のではなく、書いたあとに消えている。同じときにログイン（IndexedDB）も消え、
  // お知らせの印も無い。同じ検査を続けて流すと page.goto が「WebKit encountered an internal error」で落ちる回もある。
  // どちらも GitHub の Linux の WebKit だけで、アプリが消しているのではなく、ブラウザの保存を受け持つ所が落ちて控えが戻るとみている
  let 印ありを書いた = false;
  await page.addLocatorHandler(
    page.getByText('記録表に触ったぶんは、終わると元に戻ります', { exact: true }),
    async () => {
      const 様子 = await page
        .evaluate(() => ({
          あえて: !!localStorage.getItem('検査：案内をあえて出す'),
          お試し: !!document.querySelector('[data-testid="お試しの帯"]'),
          印: localStorage.getItem('tutorialDoneVersion'),
          鍵: Object.keys(localStorage).sort(),
        }))
        .catch((誤り) => ({ 読めない: String(誤り) }));
      if (様子.あえて || 様子.お試し) return;
      if (様子.印 === 案内を見た印) {
        if (!印ありを書いた)
          console.log(`[案内が出た・印あり] 検査が始めた案内とみて閉じない ${JSON.stringify(様子)}`);
        印ありを書いた = true;
        return;
      }
      console.log(`[案内が出た] 止めたはずの案内が出たので閉じる ${JSON.stringify(様子)}`);
      // ブラウザが印と一緒にログインも失うと（下）、入り直しの窓が上に重なって押せない。待ち続けると、残りの操作が全部 10 秒ずつ落ちる
      await page.getByText('スキップ', { exact: true }).first().click({ timeout: 10_000 });
    },
    { noWaitAfter: true }
  );
}

/**
 * 入れたマスの自動ロックを入れる（既定はオフ。2026-09-13 に使う人が決めた）。
 * 自動ロックそのものを見る検査は、これを page.goto の前に呼ぶ。
 * 端末に残る設定（archery-score-storage）へ書くので、開いたときからオンになる
 */
export async function 自動ロックを入れる(page) {
  await page.addInitScript(() => {
    const 鍵 = 'archery-score-storage';
    let 中;
    try {
      中 = JSON.parse(localStorage.getItem(鍵) || '{}') || {};
    } catch {
      中 = {};
    }
    中.state = Object.assign({}, 中.state || {}, { 自動ロックする: true });
    if (中.version == null) 中.version = 0;
    localStorage.setItem(鍵, JSON.stringify(中));
  });
}

/**
 * 案内をあえて出す。案内そのものを見る検査で使う。
 *
 * 案内を止める が仕掛けた「移動のたびに止め直す」を、断りの印で外す。
 * 印を置いてから、案内の済み印を消す。順を逆にすると、次の移動で
 * また止められる。
 */
export async function 案内をあえて出す(page) {
  await page.evaluate(() => {
    localStorage.setItem('検査：案内をあえて出す', '1');
    localStorage.removeItem('tutorialDoneVersion');
    localStorage.removeItem('tutorialBoardSnapshot');
  });
}

/**
 * 画面が立ち上がるまで待つ。
 *
 * 決まった秒数だと、遅い機種では空のまま先へ進み、まったく別の顔で落ちる。
 */
export async function 画面が出るまで待つ(page, 上限 = 30000) {
  await page
    .waitForFunction(
      () => {
        const 根 = document.getElementById('root');
        return !!根 && 根.children.length > 0 && (document.body.innerText || '').trim().length > 0;
      },
      { timeout: 上限 }
    )
    .catch(() => {});
}

/**
 * 見え方がこうなるまで待つ。
 *
 * 上限は長めにしてよい。満たせばその場で抜けるので、速いときの代償は無い。
 * 短くすると、全体を流したとき（働き手が2つ、ほかの検査も動く）に
 * 間に合わず、届いているのに「届かない」として落ちる。
 *
 * 上限に達したら最後に読んだ値を返すので、そのあとの assert が落ちる。
 */
export async function こうなるまで待つ(読む, 良いか, 上限 = 60000) {
  const 始め = Date.now();
  let 最後 = null;
  while (Date.now() - 始め < 上限) {
    最後 = await 読む();
    try {
      if (良いか(最後)) return 最後;
    } catch {
      /* まだ読めない形。次で見る */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return 最後;
}

/**
 * 欄に確かに入れる。入りきらなければ打ち直す。
 *
 * この画面の入力欄は controlled で、窓が開ききる前に打つと、打ち込みの
 * 途中で再描画が入って何文字か落ちる。実際 chk1788094022464946 が
 * c88094022464946 になり、欠けた名前のライブが検証環境にできた。
 *
 * 効かなかった手：
 *   ・toBeFocused を待ってから打つ … 焦点は合っていても落ちる
 *   ・fill() … WebKit では値が入らない（Chromium では入る）
 */
export async function 確かに打つ(欄, 文字, 回数 = 5) {
  for (let i = 0; i < 回数; i++) {
    await 欄.click();
    // 前の打ち込みが半端に残っていることがある。選んでから上書きする
    await 欄.press('ControlOrMeta+a').catch(() => {});
    await 欄.pressSequentially(文字, { delay: 30 });
    const いま = await 欄.inputValue().catch(() => null);
    if (いま === 文字) return;
  }
  // ここまで来たら、呼び出し側の確かめで落とす
}

/**
 * ログインが通らなかったときの誤りに、画面に出ている知らせ（窓・帯）の文を足して投げ直す。
 * 「ログインが通らない」だけでは、回数の上限なのか、雲が返事をしないのか、あとから分からなかった（2026-12-31、GitHub の全件で）
 */
/** 出た知らせ（窓・帯）の文を貯める仕掛け。帯は数秒で消えるので、落ちてから見ても残っていない（2027-01-02） */
const 知らせを貯める = () => {
  if (globalThis.__出た知らせ) return;
  const 貯め = (globalThis.__出た知らせ = []);
  const 見る = () => {
    for (const e of document.querySelectorAll('[data-testid="アプリの窓"],[data-testid="アプリの帯"]')) {
      const 字 = (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (字 && 貯め.at(-1) !== 字) 貯め.push(字);
    }
  };
  new MutationObserver(見る).observe(document, { childList: true, subtree: true, characterData: true });
  見る();
};
/** ページを開く前に呼ぶと、開いたあとの知らせを全部貯める。開いたあとなら、そこから貯める */
export async function 知らせを見張る(page) {
  await page.addInitScript(知らせを貯める);
  await page.evaluate(知らせを貯める).catch(() => {});
}

export async function 画面の知らせを足して投げる(page, 誤り) {
  const 文 = [];
  for (const 印 of ['アプリの窓', 'アプリの帯'])
    文.push(
      ...(await page
        .getByTestId(印)
        .allInnerTexts()
        .catch(() => []))
    );
  const 様子 = await page
    .evaluate(() => ({
      前に出た: globalThis.__出た知らせ || [],
      // 打った字が欠けていないか（中身は出さない）・押したボタンが回ったままか
      欄の字数: [...document.querySelectorAll('input')].map((e) => e.value.length),
      回っている: document.querySelectorAll('[role=progressbar]').length,
    }))
    .catch(() => null);
  誤り.message += `\n画面の知らせ: ${文.join(' / ') || '無し'}\n画面の様子: ${JSON.stringify(様子)}`;
  throw 誤り;
}

/**
 * 団体でログインする。控え（storageState）があれば素通りする。
 *
 * 決まった秒数で待たない。iPhone(WebKit) では9秒に収まらないことがあり、
 * 収まらないとログイン画面のまま先へ進んで、まったく別の顔で落ちる。
 */
export async function 団体で入る(page, 団体, 合言葉) {
  const 番号欄 = page.getByPlaceholder(/123456/);
  if (!(await 番号欄.isVisible().catch(() => false))) return;
  await 知らせを見張る(page);
  await 確かに打つ(番号欄, 団体);
  const 合言葉欄 = page.locator('input[type="password"]').first();
  await 確かに打つ(合言葉欄, 合言葉);
  await page.getByText('ログイン', { exact: true }).click();
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const s =
            JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
              ?.state || {};
          return s.activeGroupId || null;
        }),
      { timeout: 60_000, message: 'ログインが通らない（団体IDが入らない）' }
    )
    .not.toBeNull()
    .catch((誤り) => 画面の知らせを足して投げる(page, 誤り));
  // 認証の保存（IndexedDB）が書き終わるまでの余裕。
  // ここは外から見える合図が無いので、決まった秒数のまま残してある
  await page.waitForTimeout(1500);
  await 同意の窓なら同意する(page);
}

/**
 * ログインの画面から、団体ID と個人ID で個人ログインする（2026-11-26。退部と役の検査が、検査の中で足した人で入る）。
 * 断られたら窓の文を、入れたら null を返す（入れたときは、控え（localStorage）に団体ID が書かれるまで待つ）
 */
export async function 個人で入る(page, 団体, 個人ID) {
  const 番号欄 = page.getByPlaceholder(/123456/);
  await 番号欄.waitFor({ state: 'visible', timeout: 60_000 });
  await page.getByText('個人', { exact: true }).click();
  await 番号欄.click();
  await 番号欄.pressSequentially(団体, { delay: 20 });
  const 個人欄 = page.getByPlaceholder('例: K7MP3X', { exact: true });
  await 個人欄.click();
  await 個人欄.pressSequentially(個人ID, { delay: 20 });
  await page.getByText('ログイン', { exact: true }).click();
  const 窓 = page.getByTestId('アプリの窓');
  const 入った = () =>
    page.evaluate(() => {
      const s =
        JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
          ?.state || {};
      return !!s.activeGroupId;
    });
  await expect
    .poll(async () => (await 窓.isVisible().catch(() => false)) || (await 入った()), { timeout: 60_000 })
    .toBe(true);
  if (await 窓.isVisible().catch(() => false)) return await 窓.innerText();
  // 控えは少し待ってから書かれる（useScoreStore の 控えの書き出し）。開き直す検査が、書かれる前の控えを読まないように
  // 先に書かせる（auth.setup.mjs と同じ）
  await page.evaluate(() => globalThis.__弓道の控えを書く?.());
  await expect
    .poll(
      () =>
        page.evaluate(
          () => !!JSON.parse(localStorage.getItem('archery-score-storage') || '{}')?.state?.activeGroupId
        ),
      { timeout: 15_000, message: '個人ログインの控えが書かれない' }
    )
    .toBe(true);
  return null;
}

/**
 * 規約の改定の窓が出ていれば「同意する」を押す。版を上げると、検証環境の団体にも出て画面をふさぐ
 * （下ごしらえで入らない団体・検査の中で入り直す団体の分）。1 度同意すれば雲に記録が残り、次からは出ない
 */
export async function 同意の窓なら同意する(page, 待つ = 8_000) {
  const 窓 = page.getByText('利用規約とプライバシーポリシーの改定', { exact: true });
  const 出た = await 窓
    .waitFor({ state: 'visible', timeout: 待つ })
    .then(() => true)
    .catch(() => false);
  if (!出た) return;
  await page.getByText('同意する', { exact: true }).click();
  await expect(窓).toBeHidden({ timeout: 10_000 });
}

/** 記録画面の上の「表示」の窓で、記録表を横（または縦）に並べる */
export async function 記録表を並べる(page, 向き = '横') {
  await page.getByText('表示', { exact: true }).locator('visible=true').first().click();
  await page.getByTestId(`並べ方-${向き}`).click();
  // 閉じる途中の幕が残るうちに長押しすると、表でなく幕を掴む
  await expect(page.getByTestId(`並べ方-${向き}`)).toHaveCount(0, { timeout: 10_000 });
}

/**
 * 並べ方が横（射数が右に伸びる）になるまで待つ。
 *
 * 押した合図（localStorage の 横に並べる）はすぐ立つが、描き直しはそのあと。
 * 位置を測る検査は描き直しを待つ必要があるので、ますが在るときは位置も見る。
 * ますが1つも無い画面（射手を立てる前）では、合図だけで足りる。
 */
export function 横並びになるまで待つ(page, 上限 = 20000) {
  return こうなるまで待つ(
    async () => {
      const 印 = await page
        .evaluate(
          () =>
            JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
              ?.state?.横に並べる
        )
        .catch(() => null);
      const 名 = await page
        .locator('[data-testid^="ます-"]')
        .first()
        .getAttribute('data-testid')
        .catch(() => null);
      if (!名) return { 印, ます無し: true };
      const 射手 = 名.slice('ます-'.length, 名.lastIndexOf('-'));
      const 一 = await page
        .getByTestId(`ます-${射手}-0`)
        .boundingBox()
        .catch(() => null);
      const 二 = await page
        .getByTestId(`ます-${射手}-1`)
        .boundingBox()
        .catch(() => null);
      return { 印, 一, 二 };
    },
    (v) => {
      if (!v || !v.印) return false;
      if (v.ます無し) return true;
      // 横は「同じ高さで、2射目が1射目の右」
      return !!v.一 && !!v.二 && Math.abs(v.一.y - v.二.y) < 2 && v.二.x - v.一.x > 10;
    },
    上限
  );
}

/**
 * ログイン画面か、入ったあとの画面か、**どちらかに決まるまで**待つ。
 *
 * `画面が出るまで待つ` だけでは足りない。読み込み中の画面でも「出た」に
 * なるので、その時点ではログイン欄がまだ無い。そこで isVisible を見て
 * 「無い＝もう入っている」と取り違え、ログインを飛ばしてしまう。
 *
 * 実際、起動を1回にしたあとの iPhone でこれが起き、ログイン画面のまま
 * 先へ進んで「ライブの合言葉が取れない」という別の顔で落ちた。
 * 上限を90秒まで伸ばしても直らず、時間の問題ではなかった。
 */
export function 入り口が決まるまで待つ(page, 上限 = 60000) {
  return こうなるまで待つ(
    async () => ({
      ログイン欄: await page
        .getByPlaceholder(/123456/)
        .isVisible()
        .catch(() => false),
      // 「入っている」は localStorage ではなく**画面**で見る。
      // 控え（storageState）を使う検査では activeGroupId が最初から
      // 入っているので、localStorage を見ると即座に通ってしまい、
      // 記録の画面が描かれる前に先へ進む。
      // 実際それで iPhone の検査が5件落ちた（ますが1つも無い状態で数えていた）
      入っている: await page
        .getByText('リセット', { exact: true })
        .first()
        .isVisible()
        .catch(() => false),
    }),
    (v) => v.ログイン欄 || v.入っている,
    上限
  );
}

/**
 * 窓が、自分の積んだ履歴を消し終わるまで待つ。窓を × や OK で閉じたすぐあとに読み込み直すときに使う。
 * 窓は一息おいて history.back する（src/backToClose.js）。戻り終わる前に page.reload を呼ぶと、
 * 読み込み直しのほうが ERR_ABORTED でやめになる（8 回に 1 回ほど。12/24）
 */
export async function 窓の履歴が消えるまで待つ(page) {
  await expect
    .poll(() => page.evaluate(() => !(window.history.state && window.history.state.__窓)))
    .toBe(true);
}

/** ますが指定の数だけ出るまで待つ。射手を立てたあとに使う */
export function ますが増えるまで待つ(page, 数 = 1, 上限 = 20000) {
  return こうなるまで待つ(
    () => page.locator('[data-testid^="ます-"]').count(),
    (n) => n >= 数,
    上限
  );
}

/**
 * 画面が切り替わるまで待つ。切り替わった先にしか無い字を目印にする。
 *
 * タブを押したあとに決まった秒数を置くと、遅い機種では前の画面のまま
 * 数えてしまう。目印が出れば、そこで進んでよい。
 */
export function 画面が変わるまで待つ(page, 目印, 上限 = 20000) {
  return こうなるまで待つ(
    () =>
      page
        .getByText(目印, { exact: true })
        .first()
        .isVisible()
        .catch(() => false),
    (x) => x === true,
    上限
  );
}

/**
 * 設定の中の画面を開く（2026-12-06 の作り直し。一覧の行を押す）。名は 団体の設定・タグ・ヘルプ・アカウント。
 * 設定のタブに居るときに呼ぶ（ほかのタブへ移ると一覧に戻る）
 */
export async function 設定の中を開く(page, 名) {
  const 行 = page.getByTestId(`設定の中へ-${名}`).locator('visible=true').first();
  await 行.scrollIntoViewIfNeeded();
  await 行.click();
  await expect(page.getByTestId('設定へ戻る').locator('visible=true').first()).toBeVisible({
    timeout: 10_000,
  });
}

/**
 * 管理者モードの窓が開いたあと、合言葉を入れて入る（2026-11-18）。
 * 管理者の合言葉の窓（初めてなら作る・あれば入る）。検査では合言葉をログインのパスワードと同じにする（同じでもよい：11/18 本人）。
 * 前の「管理者認証」（中継に /kanri が無かったころのパスワードの窓）は 12/11 に外した
 */
export async function 管理者の窓で入る(page, 合言葉) {
  const 窓 = page.getByTestId('管理者の合言葉の窓');
  await expect(窓).toBeVisible({ timeout: 15_000 });
  const 決める = 窓.getByTestId('管理者の合言葉を決める');
  // 窓が中継に聞き終わるまで待つ（どの段か決まるまで）
  await expect
    .poll(
      async () =>
        (await 窓.getByLabel('ログインのパスワード').count()) +
        (await 窓.getByLabel('管理者の合言葉').count()),
      { timeout: 20_000 }
    )
    .toBeGreaterThan(0);
  if (await 窓.getByLabel('ログインのパスワード').count()) {
    await 窓.getByLabel('ログインのパスワード').fill(合言葉);
    await 決める.click();
    await expect(窓.getByLabel('新しい合言葉')).toBeVisible({ timeout: 20_000 });
    await 窓.getByLabel('新しい合言葉').fill(合言葉);
    await 窓.getByLabel('もう一度').fill(合言葉);
    await 決める.click();
    // 並べて流すほかの検査（同じ団体）が先に合言葉を作っていると、窓は「入る」の形に替わる。そのときは入る
    // （smallScreenModals の縦と横が同じ団体で同時に作りに行き、あとの方が閉じない窓を待ち続けた。11/19）
    await expect
      .poll(async () => (await 窓.count()) === 0 || (await 窓.getByLabel('管理者の合言葉').count()) > 0, {
        timeout: 30_000,
      })
      .toBe(true);
    if ((await 窓.count()) && (await 窓.getByLabel('管理者の合言葉').count())) {
      await 窓.getByLabel('管理者の合言葉').fill(合言葉);
      await 決める.click();
    }
  } else {
    await 窓.getByLabel('管理者の合言葉').fill(合言葉);
    await 決める.click();
  }
  await expect(窓).toHaveCount(0, { timeout: 30_000 });
}

/**
 * 検査が自分で開いた端末（browser.newContext）を閉じる。閉じ忘れると、同じブラウザを使う次の検査まで通信をつないだまま残る。
 * iPhone の形（WebKit）は同じ宛先へ 6 本までなので、残った端末が接続を取り合い、あとの検査（60 人の登録・団体の登録など）が
 * 1 分を過ぎても進まなかった（2026-12-31 に全件で 2 回続けて起きた）。afterEach で呼ぶ
 */
export async function 残った端末を閉じる(browser, page) {
  const 元 = page ? page.context() : null;
  for (const 箱 of browser.contexts()) if (箱 !== 元) await 箱.close().catch(() => {});
}

/**
 * 開いている窓が、横向きの低い画面（667×280）でも画面からはみ出さず、いちばん下のボタンまで流して押せるか（2026-12-31）。
 * 見終わったら画面の大きさを元へ戻す
 * @param 窓 窓の箱（画面からはみ出さない・中が流れる）
 * @param {string} 下のボタン いちばん下のボタンの字
 */
export async function 低い画面でも収まるか(page, 窓, 下のボタン) {
  const 元 = page.viewportSize();
  await page.setViewportSize({ width: 667, height: 280 });
  await page.waitForTimeout(400);
  const 箱 = await 窓.boundingBox();
  expect(箱.y, '窓の上が画面の外').toBeGreaterThanOrEqual(0);
  expect(箱.y + 箱.height, '窓の下が画面の外').toBeLessThanOrEqual(280.5);
  const 押す所 = page.getByText(下のボタン, { exact: true }).last();
  await 押す所.scrollIntoViewIfNeeded();
  const 所 = await 押す所.boundingBox();
  expect(所.y, `「${下のボタン}」が上に隠れる`).toBeGreaterThanOrEqual(0);
  expect(所.y + 所.height, `「${下のボタン}」が下に隠れる`).toBeLessThanOrEqual(280.5);
  await page.setViewportSize(元);
  await page.waitForTimeout(300);
}

/**
 * お試しモードに入る（架空の部。雲へ通信しない）。npm run e2e:stg のとき（STG_KANRI=1）は、同じ中身の本物の団体を
 * 検証環境に作ってログインする（2027-01-01 本人「お試しモードではなくちゃんと検証環境で確認して」。e2e/honmono-no-bu.mjs）
 * @param {'高校'|'大学'} [種類]
 * @param {{ 時?: Date, 案内を見る?: (page) => Promise<void> }} [足す] 時：画面の時計を替えたときの時刻
 */
export async function お試しに入る(page, 種類 = '大学', { 時, 案内を見る } = {}) {
  await 案内を止める(page);
  if (process.env.STG_KANRI === '1') {
    const [{ 本物の部 }, { 検証のパスワード }] = await Promise.all([
      import('./honmono-no-bu.mjs'),
      import('../scripts/fb-rest.mjs'),
    ]);
    const 団体 = await 本物の部(種類, 時);
    // お試しだけ初めから入っている設定（src/useScoreStore.js。矢所の記録・的の種類）をそろえる
    await page.addInitScript(() => {
      const 鍵 = 'archery-score-storage';
      if (localStorage.getItem(鍵)) return;
      const state = { enableArrowLocation: true, arrowTargetType: 'hoshi36' };
      localStorage.setItem(鍵, JSON.stringify({ state, version: 0 }));
    });
    await page.goto('/');
    await 画面が出るまで待つ(page);
    await 入り口が決まるまで待つ(page);
    await 団体で入る(page, 団体, 検証のパスワード());
    // お試しは入ったときに中身がそろっている。本物は雲から届くのを待つ（控えは古い記録を省くので、数では決められない。
    // 1 秒おいて記録が増えなくなるまで）
    let 前の数 = -1;
    await こうなるまで待つ(
      async () => {
        const [人, 記録] = await page.evaluate(() => {
          const 字 = globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage');
          const s = JSON.parse(字 || '{}').state || {};
          return [(s.members || []).length, (s.sessions || []).length];
        });
        const そろった = 人 >= 40 && 記録 > 20 && 記録 === 前の数;
        前の数 = 記録;
        if (!そろった) await page.waitForTimeout(1_000);
        return そろった;
      },
      (そろった) => そろった,
      60_000
    );
    return;
  }
  await page.goto('/');
  await page.getByTestId('お試しの入口').click({ timeout: 60_000 });
  await page.getByText(種類, { exact: true }).click();
  await page.getByTestId('お試しを始める').click();
  if (案内を見る) await 案内を見る(page);
  await page.getByText('スキップ', { exact: true }).click({ timeout: 60_000 });
  await expect(page.getByText('ようこそ', { exact: true })).toHaveCount(0);
}

/** 設定で管理者モードにする。お試しは合言葉を聞かない。本物の団体（npm run e2e:stg）では窓で入る */
export async function お試しで管理者モードにする(page) {
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: '管理者モード' }).click();
  if (process.env.STG_KANRI !== '1') return;
  const { 検証のパスワード } = await import('../scripts/fb-rest.mjs');
  await 管理者の窓で入る(page, 検証のパスワード());
}

/** 保存のときの「出欠の最終確認」を出さない（開く前に呼ぶ） */
export async function 出欠の確認を切る(page) {
  await page.addInitScript(() => {
    const 鍵 = 'archery-score-storage';
    let 中;
    try {
      中 = JSON.parse(localStorage.getItem(鍵) || '{}') || {};
    } catch {
      中 = {};
    }
    中.state = Object.assign({}, 中.state || {}, { 保存時に出欠を確認する: false });
    if (中.version == null) 中.version = 0;
    localStorage.setItem(鍵, JSON.stringify(中));
  });
}

/** 履歴で「すべて」の月にする（年度の一覧が閉じていれば開く） */
export const 月すべてを押す = async (page) => {
  await expect(
    page
      .getByText(/^矢数: /)
      .locator('visible=true')
      .first()
  ).toBeVisible({ timeout: 20_000 });
  const 札 = page.getByTestId('月すべて');
  if (!(await 札.count())) {
    const 年度 = page.getByText(/^\d{4}年度 \(/);
    await 年度.first().click();
    await expect(page.getByText('年度を選択', { exact: true })).toBeVisible();
    await 年度.last().click();
  }
  await 札.click();
};

/** 新しい端末で個人ログインしてみる。断られたら窓の文、入れたら null */
export async function 個人で入ってみる(browser, 団体, 個人ID) {
  const 場 = await browser.newContext();
  try {
    const page = await 場.newPage();
    await 案内を止める(page);
    await page.goto('/');
    return await 個人で入る(page, 団体, 個人ID);
  } finally {
    await 場.close();
  }
}

/** 団体ログインの端末で、設定から管理者モードにする（もう入っていれば何もしない） */
export async function 団体で管理者モードにする(page, 合言葉) {
  await page.getByText('設定', { exact: true }).first().click();
  await expect(page.getByText('ログアウト', { exact: true })).toBeVisible({ timeout: 15_000 });
  const 切替 = page.getByRole('switch', { name: '管理者モード' });
  if (await 切替.isChecked()) return;
  await 切替.click();
  await 管理者の窓で入る(page, 合言葉);
}
