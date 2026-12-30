/**
 * 本物の iOS の Safari（シミュレーター）と Android の Chrome（エミュレーター）で、名簿からまとめて登録のボタンが指で押せて、流せるかを確かめる（2026-12-29）。
 *
 * Playwright の WebKit には、切り欠き・丸角・ホームバー・Safari の帯・画面のキーボードが無く、指の動きも作れない。
 * ここでは画面そのものを叩き（iOS は Appium、Android は adb）、ページのどの物が指を受けたかを見る。
 * GitHub の Actions で流す（.github/workflows/tanmatsu.yml）。iOS の写真には端末の形（切り欠き・丸角）が黒く写る。
 *
 *   IOS_NAME="iPhone 17 Pro" IOS_VER=26.5 node e2e/tanmatsu/tashikame.mjs
 */
import fs from 'node:fs';
import { 検証のパスワード } from '../../scripts/fb-rest.mjs';

const 住所 = 'http://127.0.0.1:8090/';
const 出し先 = 'ios-shashin';
fs.mkdirSync(出し先, { recursive: true });
const 待つ = (ms) => new Promise((解く) => setTimeout(解く, ms));
const だめ = [];
const 書く = (文) => console.log(文);
const だめと書く = (文) => {
  だめ.push(文);
  書く(`  x ${文}`);
};

const 機 = process.env.TANMATSU === 'android' ? await import('./android.mjs') : await import('./ios.mjs');
const { js, 手, 打つ, 名 } = 機;
let 枚 = 0;
const 撮る = (場) => {
  const 道 = `${出し先}/${process.env.KUMI ? `${process.env.KUMI}-` : ''}${String(++枚).padStart(2, '0')}-${場}.png`;
  try {
    機.写真(道);
  } catch {
    書く(`  写真が撮れない：${場}`);
  }
};
const まで = async (何, 見る, 秒 = 30) => {
  const 終わり = Date.now() + 秒 * 1000;
  for (;;) {
    const 値 = await 見る().catch(() => null);
    if (値) return 値;
    if (Date.now() > 終わり) {
      撮る(`とまった-${何}`);
      throw new Error(`待っても来ない：${何}`);
    }
    await 待つ(500);
  }
};
/** ページに置く道具。測る間は、指が当たった物を記すだけで、押したことにしない */
const 道具 = () => {
  if (window.__測) return;
  const 測 = (window.__測 = { 中: false, 当: null });
  const 受ける = (e) => {
    const 指 = (e.changedTouches && e.changedTouches[0]) || e;
    if (e.type === 'touchstart') {
      測.当 = { x: 指.clientX, y: 指.clientY };
      測.物 = document.elementFromPoint(指.clientX, 指.clientY) || e.target;
      測.的 = e.target;
    }
    if (!測.測る) return;
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
  };
  // 聞くのは測る間だけ。付けたままだと、遅い端末でページの流れが止まる
  const 種たち = ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'];
  Object.defineProperty(測, '測る', {
    set: (か) => {
      測.中 = か;
      for (const 種 of 種たち)
        window[か ? 'addEventListener' : 'removeEventListener'](種, 受ける, {
          capture: true,
          passive: false,
        });
    },
    get: () => 測.中,
  });
  const 元 = window.fetch;
  window.fetch = (道, 頭) => {
    if (!/\/v1beta\//.test(String(道?.url || 道))) return 元(道, 頭);
    const 人 = Array.from({ length: 24 }, (_, 番) => ({
      name: `部員 ${番 + 1}`,
      grade: 番 < 2 ? '' : `${(番 % 4) + 1}年`,
      gender: 番 % 2 ? '女' : '男',
    }));
    const 字 = JSON.stringify({ members: 人, excluded: [{ name: '林 蓮', reason: '退部' }], questions: [] });
    return Promise.resolve(
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 字 }] } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
  };
  window.__物たち = (根) => {
    const 元 = [...document.querySelectorAll(根)].filter((e) => e.getClientRects().length).pop();
    // 記録画面を見ているときは、裏に残っているほかのタブの画面（メンバー・設定）のボタンを数えない
    let 記 =
      根 === '#root' &&
      [...document.querySelectorAll('[aria-label="人（射手を追加）"]')]
        .filter((e) => e.getClientRects().length)
        .pop();
    while (記 && !/リセット/.test(記.textContent)) 記 = 記.parentElement;
    return 元
      ? [
          ...元.querySelectorAll('[role="button"],[role="radio"],[role="tab"],[tabindex="0"],input,textarea'),
        ].filter(
          // 裏に回ったタブの画面は、形は残っているが見えない
          (e) =>
            e.getClientRects().length &&
            (!記 || 記.contains(e) || e.getAttribute('role') === 'tab') &&
            (!e.checkVisibility || e.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
        )
      : [];
  };
  window.__名 = (e) =>
    e.getAttribute('aria-label') || (e.textContent || '').trim() || e.placeholder || e.tagName;
};
const 道具を置く = () => js(`(${道具.toString()})()`);

/** 叩く所（端末の座標）と、ページの座標のずれ（端末 = ページ × 比 + ずれ） */
let ずれ = { x: 0, y: 0 };
let 端 = { width: 0, height: 0 };
let 比 = 1;
const ずれを測る = async () => {
  端 = await 機.端の大きさ();
  比 = await 機.比();
  // キーボードが出ている間は、上のほうを叩く（下はキーボード）
  const 高たち = (await 機.キーボードが出ているか().catch(() => false))
    ? [0.3, 0.25, 0.35, 0.2]
    : [0.45, 0.35, 0.6];
  for (const 高 of 高たち) {
    await js('window.__測.測る = true; window.__測.当 = null;');
    const x = Math.round(端.width / 2);
    const y = Math.round(端.height * 高);
    await 手('tap', { x, y });
    await 待つ(250);
    const 当 = await js('return window.__測.当');
    if (!当) continue;
    ずれ = { x: x - 当.x * 比, y: y - 当.y * 比 };
    await 待つ(400); // 遅れて来る click まで受けてから外す
    await js('window.__測.測る = false;');
    return;
  }
  撮る('とまった-ずれ');
  throw new Error('指がページに届かない');
};
/** 端末の座標と、ページに届いた座標を並べて書く。叩いた所と違う所が反応する（本物のずれ）と、計算違いを見分ける */
const 九か所 = async (向き) => {
  端 = await 機.端の大きさ();
  const 出 = [];
  // Safari の下の帯を叩くと、ページメニューから印刷の画面が開いてアプリを覆う（12/30・16e）。帯の無いホーム画面からのときだけ下の端まで見る
  for (const fy of [0.12, 0.45, process.env.HOME_KARA ? 0.9 : 0.7])
    for (const fx of [0.15, 0.5, 0.85]) {
      await js('window.__測.測る = true; window.__測.当 = null;');
      const [x, y] = [Math.round(端.width * fx), Math.round(端.height * fy)];
      await 手('tap', { x, y });
      await 待つ(300);
      const 当 = await js('return window.__測.当');
      出.push(`${x},${y}→${当 ? `${Math.round(当.x)},${Math.round(当.y)}` : 'なし'}`);
      await 待つ(400);
    }
  await js('window.__測.測る = false;');
  書く(`  ${向き}・九か所（端末→ページ）端末 ${端.width}x${端.height}：${出.join('  ')}`);
};
/** 軽く見る回（KARUI=1）は、真ん中だけ叩く */
const 所たち = (並び) => (process.env.KARUI ? 並び.slice(0, 1) : 並び);
/** 根 の中の押す物を 1 つずつ見える所へ流し、真ん中と、左上・右下寄りを叩く */
const ボタンを確かめる = async (場, 根, 選ぶ = (数) => [...Array(数).keys()]) => {
  await ずれを測る();
  const 数 = await js('return window.__物たち(arguments[0]).length', 根);
  if (!数) return だめと書く(`${場}：押す物が無い`);
  const 番たち = 選ぶ(数);
  let 良い = 0;
  for (const 番 of 番たち) {
    const 箱 = await js(
      `const e = window.__物たち(arguments[0])[arguments[1]]; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
       const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, 名: window.__名(e).slice(0, 24) }`,
      根,
      番
    );
    if (!箱) continue;
    for (const [何, fx, fy] of 所たち([
      ['真ん中', 0.5, 0.5],
      ['左上', 0.12, 0.25],
      ['右下', 0.88, 0.75],
    ])) {
      const x = (箱.x + 箱.w * fx) * 比 + ずれ.x;
      const y = (箱.y + 箱.h * fy) * 比 + ずれ.y;
      if (x < 0 || y < 0 || x > 端.width || y > 端.height) {
        だめと書く(`${場}・${箱.名}：${何}が画面の外（${Math.round(x)},${Math.round(y)}）`);
        continue;
      }
      await js('window.__測.測る = true; window.__測.当 = null; window.__測.的 = null;');
      await 手('tap', { x: Math.round(x), y: Math.round(y) });
      await 待つ(120);
      const 答 = await js(
        `const e = window.__物たち(arguments[0])[arguments[1]]; const t = window.__測.的;
         return { 当: !!t && e.contains(t), 受: t ? window.__名(t).slice(0, 24) : null }`,
        根,
        番
      );
      if (答.当) 良い++;
      else だめと書く(`${場}・${箱.名}：${何}を叩いても届かない（受けた物：${答.受 || 'ページの外'}）`);
    }
  }
  await 待つ(400);
  await js('window.__測.測る = false;');
  書く(`  ${場}：${番たち.length} 個を 叩き、${良い} / ${番たち.length * 所たち([1, 2, 3]).length} が届いた`);
};
/** ページの物の真ん中を、本当に押す。ほかの物を押さないよう、いま見えていて重なりが無いことを確かめてから */
const 押す = async (css, 番 = 0) => {
  await ずれを測る();
  if (!(await 見えるか(css, 番))) {
    await js(
      `[...document.querySelectorAll(arguments[0])].filter((e) => e.getClientRects().length).at(arguments[1])?.scrollIntoView({ block: 'nearest' })`,
      css,
      番
    );
    await 待つ(500);
    if (!(await 見えるか(css, 番))) throw new Error(`押す物が見えない：${css}`);
    await ずれを測る();
  }
  const 箱 = await js(
    `const e = [...document.querySelectorAll(arguments[0])].filter((e) => e.getClientRects().length).at(arguments[1]);
     const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }`,
    css,
    番
  );
  await 手('tap', { x: Math.round(箱.x * 比 + ずれ.x), y: Math.round(箱.y * 比 + ずれ.y) });
  await 待つ(700);
};
let 調べた = false;
/** 窓の中の、見えている所（キーボードと帯を除く）で、字の欄でない所をなぞる */
const なぞる = async () => {
  await ずれを測る();
  const 所 = await js(`
    const v = window.visualViewport, 窓 = [...document.querySelectorAll('[data-testid="名簿の窓"]')].pop().getBoundingClientRect();
    const 上 = Math.max(v.offsetTop, 窓.top + 62) + 6, 下 = Math.min(v.offsetTop + v.height, 窓.bottom) - 6;
    for (let y = 下 - (下 - 上) * 0.35; y > 上 + 20; y -= 4)
      for (const f of [0.5, 0.1, 0.9]) {
        const x = 窓.left + 窓.width * f, e = document.elementFromPoint(x, y);
        // 流せる箱の中だけ（いちばん下に固定したボタンの上をなぞっても、流れないのが正しい）
        let 箱 = e; while (箱 && !/auto|scroll/.test(getComputedStyle(箱).overflowY)) 箱 = 箱.parentElement;
        if (e && 箱 && !e.closest('input,textarea') && e.closest('[data-testid="名簿の窓"]') && y - 上 > 30) return { x, y, 上 };
      }
    return null;`);
  if (!所) return false;
  // 流せる箱の位置。動かなかったら、どこをどうなぞったかを書き出す（窓が下に張り付いて止まったのか、指が届いていないのか）
  const 位置 = () =>
    js(
      `let e = document.elementFromPoint(arguments[0], arguments[1]); const 名 = (e?.textContent || '').slice(0, 14);
       while (e && !/auto|scroll/.test(getComputedStyle(e).overflowY)) e = e.parentElement;
       return { 名, 上: Math.round(e?.scrollTop ?? -1), 中: e?.scrollHeight, 箱: e?.clientHeight, 画面: Math.round(visualViewport.offsetTop) }`,
      所.x,
      所.y
    );
  const 前 = await 位置();
  const 引 = {
    duration: 0.5,
    fromX: 所.x * 比 + ずれ.x,
    toX: 所.x * 比 + ずれ.x,
    fromY: 所.y * 比 + ずれ.y,
    toY: 所.上 * 比 + ずれ.y,
  };
  await 手('dragFromToForDuration', 引);
  await 待つ(700);
  const 後 = await 位置();
  if (前.上 === 後.上 && 前.画面 === 後.画面) {
    書く(
      `    動かない：${JSON.stringify(前)} ${Object.values(引).map((n) => Math.round(n * 10) / 10)} ずれ ${ずれ.x},${ずれ.y} 端 ${端.width}x${端.height}`
    );
    if (機.試す && !調べた) {
      調べた = true;
      for (const [題, する] of 機.試す(引)) {
        const a = (await 位置()).上;
        await する();
        await 待つ(1500);
        書く(`      ${題}：${a} → ${(await 位置()).上}`);
      }
      書く(
        `      触れ方：${await js(`const 出 = []; for (let e = document.elementFromPoint(arguments[0], arguments[1]); e; e = e.parentElement) { const c = getComputedStyle(e); if (c.touchAction !== 'auto' || c.overflowY !== 'visible' || c.overscrollBehaviorY !== 'auto') 出.push([e.dataset.testid || e.tagName, c.touchAction, c.overflowY, c.overscrollBehaviorY, e.clientHeight, e.scrollHeight].join('/')); } return 出.join(' < ')`, 所.x, 所.y)}`
      );
    }
  }
  return true;
};
/** 物が、いま見えている所（キーボードと帯を除く）に入っているか */
const 見えるか = (css, 番 = 0) =>
  js(
    `const e = [...document.querySelectorAll(arguments[0])].filter((e) => e.getClientRects().length).at(arguments[1]); if (!e) return false;
     const b = e.getBoundingClientRect(), v = window.visualViewport; const x = b.left + b.width / 2, y = b.top + b.height / 2;
     const t = document.elementFromPoint(x, y);
     return b.top >= v.offsetTop - 1 && b.bottom <= v.offsetTop + v.height + 1 && !!t && (e.contains(t) || t.contains(e))`,
    css,
    番
  );
const 見えるまでなぞる = async (何, css, 番 = 0, 回 = 14) => {
  let 数 = 0;
  while (!(await 見えるか(css, 番)) && 数 < 回 && (await なぞる())) 数++;
  if (await 見えるか(css, 番)) 書く(`  ${何}：指で ${数} 回流して見えた`);
  else だめと書く(`${何}：指で流しても見えない（${数} 回）`);
};

const 入る = async () => {
  await まで(
    'ログインの画面',
    () => js(`return !!document.querySelector('input[placeholder*="123456"]')`),
    90
  );
  await js(
    `localStorage.setItem('tutorialDoneVersion', '2026-08-13-01'); localStorage.setItem('whatsNewDismissedVersion', arguments[0])`,
    fs.readFileSync('src/WhatsNewModal.js', 'utf8').match(/NOTICE_VERSION = '([^']+)'/)[1]
  );
  await 打つ('input[placeholder*="123456"]', '100005');
  // 「パスワードを保存」の窓（ブラウザの物）が出て指をさえぎるので、ただの字の欄にしてから打つ
  await js(
    `const e = document.querySelector('input[type="password"]'); e.type = 'text'; e.setAttribute('data-aikotoba', '1')`
  );
  await 打つ('[data-aikotoba]', 検証のパスワード());
  await js(
    `[...document.querySelectorAll('div,button')].filter((e) => e.textContent.trim() === 'ログイン' && e.getAttribute('tabindex') === '0').pop()?.click()`
  );
  await まで(
    'はじめの名簿',
    () => js(`return !!document.querySelector('[data-testid="はじめの名簿-貼り付ける"]')`),
    90
  );
  await 待つ(1500);
};

const 流れ = async (向き) => {
  書く(`\n■ ${名}（${機.版}）・${向き}`);
  await 道具を置く();
  書く(
    `  大きさ ${JSON.stringify(await js('return { 幅: innerWidth, 高: innerHeight, 帯の下: visualViewport.offsetTop }'))}`
  );
  書く(
    `  避ける幅 ${JSON.stringify(
      await js(`const e = document.createElement('div'); e.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
        document.body.append(e); const c = getComputedStyle(e).padding; e.remove(); return { 上右下左: c, standalone: navigator.standalone, 画面: screen.width + 'x' + screen.height }`)
    )}`
  );
  書く(
    `  指の見分け ${JSON.stringify(await js("return { coarse: matchMedia('(pointer: coarse)').matches, any: matchMedia('(any-pointer: coarse)').matches, 点: navigator.maxTouchPoints }"))}`
  );
  撮る(`${向き}-1はじめ`);
  // iOS 26：ホーム画面から開いて横にすると、頁が縦の時計ぶん下へずれたままになることがある（src/zureModoshi.js が戻す）
  if (process.env.HOME_KARA && 向き === '横') {
    await js(
      `window.__ずれた = 0; const 元 = window.scrollTo.bind(window); window.scrollTo = (...a) => { if (scrollY < 0) window.__ずれた++; return 元(...a); }; return 1`
    );
    const 残り = [];
    for (let 回 = 1; 回 <= 16; 回++) {
      await 機.回す('縦');
      await 待つ(2000);
      await 機.回す('横');
      await 待つ(2500);
      const y = await js('return Math.round(scrollY)');
      if (y) 残り.push(y);
    }
    書く(
      `  横向きのずれ：16 回まわして、残った ${残り.length} 回（${残り}）・アプリが戻した ${await js('return window.__ずれた')} 回`
    );
    撮る('横向きのずれ-あと');
  }
  // Android では、上のほうを叩くとアドレス欄が開いて、あとが乱れる
  if (process.env.TANMATSU !== 'android') await 九か所(向き);
  // ログインの直後は、Chrome の「パスワードを保存」の札が頁の上にしばらく載る。写真を撮り、消えるのを待つ
  撮る(`${向き}-0叩く前`);
  await 待つ(向き === '縦' ? 15000 : 1000);
  撮る(`${向き}-0叩く前-待ったあと`);
  await ボタンを確かめる(`${向き}・上のタブ`, '[role="tablist"]');
  await js(
    `[...document.querySelectorAll('[role="tab"]')].find((e) => e.getAttribute('aria-label') === '記録').click()`
  );
  await 待つ(800);
  await ボタンを確かめる(`${向き}・記録画面ぜんぶ`, '#root', (数) => [...Array(数).keys()].slice(0, 26));
  if (process.env.KARUI) {
    // 部員のいる画面の代わりに、ほかのタブも写真に撮る
    for (const 道 of ['メンバー', '設定']) {
      await js(
        `[...document.querySelectorAll('[role="tab"]')].find((e) => e.getAttribute('aria-label') === arguments[0]).click()`,
        道
      );
      await 待つ(1500);
      撮る(`${向き}-タブ-${道}`);
    }
    await js(
      `[...document.querySelectorAll('[role="tab"]')].find((e) => e.getAttribute('aria-label') === '記録').click()`
    );
    await 待つ(800);
    if (!process.env.MADO) return;
  }
  await ボタンを確かめる(`${向き}・はじめ`, '[data-testid="はじめの名簿"]');
  await 押す('[data-testid="はじめの名簿-貼り付ける"]');
  await まで('貼る窓', () => js(`return !!document.querySelector('[data-testid="名簿の欄"]')`), 10);
  await 待つ(700);
  撮る(`${向き}-2貼る`);
  await js(`document.querySelector('[data-testid="名簿の欄"]').scrollIntoView({ block: 'nearest' })`);
  await 押す('[data-testid="名簿の欄"]');
  await 待つ(1200);
  await 打つ(
    '[data-testid="名簿の欄"]',
    `1年 2年 3年 4年 男 女 林 蓮 退部\n${Array.from({ length: 24 }, (_, 番) => `部員 ${番 + 1}`).join('\n')}`
  );
  await 待つ(800);
  const 鍵盤 = async () =>
    `キーボード ${await 機.キーボードが出ているか().catch(() => '?')}・見える高さ ${await js('return Math.round(visualViewport.height) + " / " + innerHeight')}`;
  書く(`  打ったあと：${await 鍵盤()}`);
  撮る(`${向き}-2貼る-キーボード`);
  // 手で打った人が、キーボードを出したまま流して行けるか（横向きは、見える所が欄だけになるので数えない）
  if (向き === '縦')
    await 見えるまでなぞる(`${向き}・キーボードを出したまま 読み取る`, '[data-testid="名簿を読み取る"]');
  // 貼り付けた人：キーボードが閉じて、読み取る が見える
  await js(
    `document.querySelector('[data-testid="名簿の欄"]').dispatchEvent(new Event('paste', { bubbles: true }))`
  );
  await 待つ(1500);
  書く(`  貼り付けたあと：${await 鍵盤()}`);
  撮る(`${向き}-2貼る-貼り付けたあと`);
  if (!(await 見えるか('[data-testid="名簿を読み取る"]')))
    だめと書く(`${向き}：貼り付けたあと、読み取る が見えない`);
  await ボタンを確かめる(`${向き}・貼る`, '[data-testid="名簿の窓"]');
  await 押す('[data-testid="名簿を読み取る"]');
  await まで(
    '確かめる画面',
    () => js(`return !!document.querySelector('[data-testid="名簿を登録する"]')`),
    20
  );
  await 待つ(900);
  撮る(`${向き}-3確かめる`);
  await ボタンを確かめる(`${向き}・確かめる`, '[data-testid="名簿の窓"]', (数) =>
    [...new Set([0, 1, 2, 6, 7, 8, 数 - 4, 数 - 3, 数 - 2, 数 - 1])].filter((n) => n >= 0 && n < 数)
  );
  await js(`document.querySelector('[data-testid="名簿の行"]').scrollIntoView({ block: 'center' })`);
  await 見えるまでなぞる(
    `${向き}・いちばん下の「登録する」`,
    '[data-testid="登録しない人"] [role="button"]',
    -1,
    30
  );
  撮る(`${向き}-4いちばん下`);
  // いちばん下の人を開き、名前を直す
  await 押す('[aria-label="部員 24を直す"]');
  await 待つ(500);
  撮る(`${向き}-5直す`);
  await ボタンを確かめる(`${向き}・直す`, '[data-testid="名簿の窓"]', (数) =>
    [...Array(数).keys()].slice(-14)
  );
  const 欄 = '[data-testid="名簿の行"] input';
  await js(`document.querySelector('${欄}').scrollIntoView({ block: 'nearest' })`);
  await 押す(欄);
  await 待つ(1200);
  撮る(`${向き}-6名前を直す-キーボード`);
  // 字のある真ん中が見えていればよい（横向きは見える高さが 42 しか無い端末があり、枠の下だけ欠ける）
  // iOS は、欄を見せるためのずれが visualViewport に出ないので、写真（6名前を直す）で見る
  if (
    process.env.TANMATSU === 'android' &&
    !(await js(
      `const b = document.querySelector('${欄}').getBoundingClientRect(), v = visualViewport, y = b.top + b.height / 2;
       return y - 10 >= v.offsetTop && y + 8 <= v.offsetTop + v.height`
    ))
  )
    だめと書く(`${向き}：名前の欄が、キーボードに隠れる`);
  await 打つ(欄, 'あ');
  // キーボードの「完了」。打った途端に欄が消えるので、Appium は「物が無い」と言う
  await 打つ(欄, '\n').catch(() => {});
  await 待つ(1200);
  if (await js(`return !!document.querySelector('${欄}')`)) だめと書く(`${向き}：キーボードの完了で閉じない`);
  if (
    !(await js(
      `return [...document.querySelectorAll('[data-testid="名簿の行"]')].some((e) => e.textContent.includes('部員 24あ'))`
    ))
  )
    だめと書く(`${向き}：直した名前が入っていない`);
  撮る(`${向き}-7直したあと`);
  await 押す('[data-testid="名簿の窓"] [aria-label="閉じる"]');
  await まで('聞く窓', () => js(`return !!document.querySelector('[data-testid="アプリの窓"]')`), 10);
  await 待つ(500);
  撮る(`${向き}-8聞く窓`);
  await ボタンを確かめる(`${向き}・聞く窓`, '[data-testid="アプリの窓"]');
  await 押す('[data-testid="窓のボタン-閉じる"]');
  await まで('窓が閉じる', () => js(`return !document.querySelector('[data-testid="名簿の窓"]')`), 10);
};

let 止まった = null;
try {
  await 機.始める(住所, まで);
  書く(`始まった：${名}（${機.版}）${await js('return navigator.userAgent')}`);
  await 入る();
  for (const 向き of ['縦', '横']) {
    await 機.回す(向き);
    await 待つ(2500);
    await 機.札を片づける();
    try {
      await 流れ(向き);
    } catch (e) {
      だめと書く(`${向き} の途中で止まった：${e.message}`);
      撮る(`止まった-${向き}`);
      await 機.開き直す(住所).catch(() => {});
      await まで(
        'はじめの名簿',
        () => js(`return !!document.querySelector('[data-testid="はじめの名簿-貼り付ける"]')`),
        60
      ).catch(() => {});
    }
  }
} catch (e) {
  止まった = e;
  書く(`止まった：${e.message}`);
  撮る('止まった');
} finally {
  await 機.終える().catch(() => {});
}
書く(`\n${名}（${機.版}）：だめ ${だめ.length} 件\n${だめ.map((文) => `- ${文}`).join('\n')}`);
process.exit(止まった || だめ.length ? 1 : 0);
