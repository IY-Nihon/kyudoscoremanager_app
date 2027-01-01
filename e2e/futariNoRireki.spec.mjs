/**
 * 同じ記録を 2 台で同時に直す（2027-01-01）。
 *
 *   npm run e2e:emu -- e2e/futariNoRireki.spec.mjs --project=スマホ      （手元のエミュレーター）
 *   npm run e2e:stg -- e2e/futariNoRireki.spec.mjs --project=iPhone      （検証環境の本物の雲）
 *
 * 前は射手の一覧を丸ごと送っていて、履歴の詳細で 2 台が続けて押すと、あとから届いたほうの ○× だけが残った。
 * いまは雲の射手を読み、直した分だけを重ねて書く（src/storeShared.js の 直した項目を送る）。取引と決まりは、
 * 単体の検査の偽の雲では確かめきれないので、本物の Firestore（エミュレーター）で見る。
 *
 * 記録を書くので、その回だけの団体を作る（e2e/emu-dantai.mjs。ほかの検査と取り合わない）
 */
import { test, expect } from '@playwright/test';
import {
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  団体で入る,
  個人で入る,
  管理者の窓で入る,
} from './helpers.mjs';
import kojinId from '../src/kojinId.js';
import { 検証のパスワード, toFields, fromFields } from '../scripts/fb-rest.mjs';
import { 検査の団体を作る, 文書の根, 管理, 管理で書ける, 管理が要る訳 } from './emu-dantai.mjs';

const { 個人IDを作る } = kojinId;

test.skip(!管理で書ける, 管理が要る訳);
test.use({ storageState: { cookies: [], origins: [] } });

const 合言葉 = 検証のパスワード();
const 題 = '二台で直す記録';
const 記録の場所 = (団体, 置き場 = 'sessions', id = 'futari-no-rireki') =>
  `${文書の根}/groups/${団体}/${置き場}/${id}`;
const 雲の記録 = async (団体, 置き場) => {
  const 返り = await fetch(記録の場所(団体, 置き場), { headers: 管理 });
  return 返り.ok ? fromFields((await 返り.json()).fields || {}) : null;
};
const 雲の印 = async (団体) => ((await 雲の記録(団体))?.archers || []).map((射手) => 射手.marks.join('|'));

async function 記録を置く(団体, { 日 = new Date(), 置き場 = 'sessions', id = 'futari-no-rireki' } = {}) {
  const 射手 = (番) => ({
    id: `futari-${番}`,
    name: `二台${番}`,
    gender: '男子',
    grade: 1,
    isGuest: true,
    marks: ['', '', '', ''],
    lastModified: new Date(),
  });
  const 中身 = {
    id,
    title: 題,
    note: '',
    date: 日,
    shotCount: 4,
    archers: [射手(1), 射手(2)],
    archerNames: ['二台1', '二台2'],
    tags: [],
    includeInStats: false,
    syncStatus: '同期済み',
    lastModified: new Date(),
    ...(置き場 === 'trash' ? { deletedAt: new Date() } : {}),
  };
  const 返り = await fetch(記録の場所(団体, 置き場, id), {
    method: 'PATCH',
    headers: 管理,
    body: JSON.stringify({ fields: toFields(中身) }),
  });
  expect(返り.ok, '記録を置けない').toBe(true);
}

/** 団体に入り、管理者モードにして、履歴を開く */
async function 履歴を開く(page, 団体) {
  await 案内を止める(page);
  await page.goto('/');
  await 画面が出るまで待つ(page);
  await 入り口が決まるまで待つ(page);
  await 団体で入る(page, 団体, 合言葉);
  await page.getByRole('tab', { name: '設定' }).click();
  await page.getByRole('switch', { name: '管理者モード' }).click();
  await 管理者の窓で入る(page, 合言葉);
  await page.getByRole('tab', { name: '履歴' }).click();
}
/** 履歴の一覧から、置いた記録の詳細を開く */
async function 記録へ(page) {
  await page.getByText(`[${題}]`, { exact: false }).first().click({ timeout: 30_000 });
  await expect(page.getByText('記録詳細', { exact: true })).toBeVisible();
}
async function 詳細を開く(page, 団体) {
  await 履歴を開く(page, 団体);
  await 記録へ(page);
}
/** ○× のマス。読み上げの名前は「1立目 大前 二台1 3射目 未記入」の形 */
const マス = (page, 人, 射) =>
  page.getByRole('button', { name: new RegExp(`二台${人} ${射}射目`) }).filter({ visible: true });

test('履歴の詳細で、同じ記録の別のマスを 2 台で続けて押しても、どちらの ○× も残る', async ({
  page: 甲,
  browser,
}, 情報) => {
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('futari');
  await 記録を置く(団体);
  const 別の端末 = await browser.newContext({
    ...情報.project.use,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const 乙 = await 別の端末.newPage();
    await Promise.all([詳細を開く(甲, 団体), 詳細を開く(乙, 団体)]);
    // 甲は 1 人目、乙は 2 人目と 1 人目の 4 射目。どちらも続けて押す
    await Promise.all([
      (async () => {
        for (const 射 of [1, 2, 3]) {
          await マス(甲, 1, 射).click();
          await 甲.waitForTimeout(350);
        }
      })(),
      (async () => {
        for (const [人, 射] of [
          [2, 1],
          [1, 4],
          [2, 2],
        ]) {
          await マス(乙, 人, 射).click();
          await 乙.waitForTimeout(450);
        }
      })(),
    ]);
    await expect
      .poll(() => 雲の印(団体), { timeout: 30_000, message: '雲：片方の ○× が消えた' })
      .toEqual(['○|○|○|○', '○|○||']);
    // どちらの画面にも、相手の分が出る
    for (const [page, 人, 射] of [
      [甲, 2, 2],
      [甲, 1, 4],
      [乙, 1, 3],
    ])
      await expect(マス(page, 人, 射)).toHaveAccessibleName(/的中$/, { timeout: 20_000 });
    // 相手の付けた印も、続けて直せる（○ → ×）。空へ戻したのも届く
    await マス(乙, 1, 1).click();
    await マス(甲, 2, 1).click();
    await マス(甲, 2, 1).click();
    await expect.poll(() => 雲の印(団体), { timeout: 30_000 }).toEqual(['×|○|○|○', '|○||']);
    expect((await 雲の記録(団体)).syncStatus).toBe('同期済み');
  } finally {
    await 別の端末.close();
  }
});

// 消すほうが勝つのは前のまま。前は、消した端末の手元の写しをゴミ箱に置いていて、圏外のあいだにほかの端末が直した
// ○× が、ゴミ箱から戻しても無かった（src/storeUtsushi.js）
test('圏外で消した記録を、もう 1 台が直していたら、直した ○× のままゴミ箱に入り、戻せる', async ({
  page: 甲,
  context,
  browser,
  browserName,
}, 情報) => {
  test.skip(browserName !== 'webkit', 'オフラインは WebKit でだけ作れる（e2e/offlineEdit.spec.mjs）');
  test.setTimeout(180_000);
  const 団体 = await 検査の団体を作る('futari');
  await 記録を置く(団体);
  const 別の端末 = await browser.newContext({
    ...情報.project.use,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const 乙 = await 別の端末.newPage();
    await Promise.all([詳細を開く(甲, 団体), 詳細を開く(乙, 団体)]);
    await context.setOffline(true);
    await expect(甲.getByText('オフラインモード', { exact: true })).toBeVisible({ timeout: 15_000 });
    await 甲.getByRole('button', { name: 'この記録を削除' }).click();
    await 甲.getByText('移動する', { exact: true }).click();
    await マス(乙, 1, 1).click();
    await マス(乙, 2, 3).click();
    await expect.poll(() => 雲の印(団体), { timeout: 20_000 }).toEqual(['○|||', '||○|']);

    await context.setOffline(false);
    await expect
      .poll(async () => (await 雲の記録(団体, 'trash'))?.archers.map((射手) => 射手.marks.join('|')), {
        timeout: 40_000,
        message: 'ゴミ箱に、もう 1 台の直した ○× が無い',
      })
      .toEqual(['○|||', '||○|']);
    expect(await 雲の記録(団体), '記録の置き場に残っている').toBeNull();

    await 甲.getByRole('button', { name: 'ゴミ箱を開く' }).click();
    await 甲.getByTestId('ゴミ箱の記録-futari-no-rireki').click();
    await 甲.getByRole('button', { name: 'この記録を復元する' }).click();
    await expect.poll(() => 雲の印(団体), { timeout: 20_000 }).toEqual(['○|||', '||○|']);
    expect(await 雲の記録(団体, 'trash'), 'ゴミ箱に残っている').toBeNull();
  } finally {
    await 別の端末.close();
  }
});

// ここから下は、消す・戻すが 2 台で重なる場面（2027-01-01。src/storeUtsushi.js）。npm run e2e:stg なら検証環境の本物の雲で通す

/** 端末の控えにある、その記録の置き場（無ければ「無い」）と、まだ送れていないか */
const 手元 = (page, id = 'futari-no-rireki') =>
  page.evaluate((探す) => {
    const s =
      JSON.parse((globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}')
        .state || {};
    const 在る = (置き場) => (s[置き場] || []).find((x) => x && x.id === 探す);
    const 記録 = 在る('sessions') || 在る('trash');
    if (!記録) return '無い';
    return (在る('sessions') ? '履歴' : 'ゴミ箱') + (記録.syncStatus === '未同期' ? '・未同期' : '');
  }, id);
async function 一覧へ(page) {
  for (let 回 = 0; 回 < 3; 回++) {
    if (await page.getByText('過去の記録表', { exact: true }).isVisible()) return;
    const 戻る = page.getByText('戻る', { exact: true }).first();
    if (await 戻る.isVisible()) await 戻る.click();
    await page.waitForTimeout(700);
  }
}
/** 40 日前の記録が出るよう、履歴の月を選ぶ */
async function 履歴の月を選ぶ(page) {
  const 日 = new Date(Date.now() - 40 * 24 * 3600 * 1000);
  await page
    .getByText(`${String(日.getMonth() + 1).padStart(2, '0')}月`, { exact: true })
    .first()
    .click({ timeout: 20_000 });
}
async function 消す(page) {
  await page.getByRole('button', { name: 'この記録を削除' }).click();
  await page.getByText('移動する', { exact: true }).click();
  await expect.poll(() => 手元(page), { timeout: 10_000 }).toMatch(/^ゴミ箱/);
}
async function ゴミ箱の記録へ(page, id = 'futari-no-rireki') {
  await 一覧へ(page);
  await page.getByRole('button', { name: 'ゴミ箱を開く' }).click();
  await page.getByTestId(`ゴミ箱の記録-${id}`).click({ timeout: 20_000 });
}
async function 戻す(page, id) {
  await ゴミ箱の記録へ(page, id);
  await page.getByRole('button', { name: 'この記録を復元する' }).click();
  await expect.poll(() => 手元(page, id), { timeout: 10_000 }).toMatch(/^履歴/);
  await 一覧へ(page);
}
async function 完全に消す(page) {
  await ゴミ箱の記録へ(page);
  await page.getByRole('button', { name: 'この記録を完全に削除する' }).click();
  await expect(page.getByText('完全に削除', { exact: true }).first()).toBeVisible();
  await page.getByText('削除', { exact: true }).last().click();
  await expect.poll(() => 手元(page), { timeout: 10_000 }).toBe('無い');
}
async function 圏外にする(場, page) {
  await 場.setOffline(true);
  await expect(page.getByText('オフラインモード', { exact: true })).toBeVisible({ timeout: 15_000 });
}
/** 雲と 2 台がその姿に落ち着き、少し待っても変わらないこと */
async function 落ち着く(団体, 端末たち, 置き場, 印) {
  const 今 = async () => ({
    履歴: (await 雲の記録(団体, 'sessions'))?.archers.map((射手) => 射手.marks.join('|')) || null,
    ゴミ箱: (await 雲の記録(団体, 'trash'))?.archers.map((射手) => 射手.marks.join('|')) || null,
    手元: await Promise.all(端末たち.map((page) => 手元(page))),
  });
  const 望み = {
    履歴: 置き場 === '履歴' ? 印 : null,
    ゴミ箱: 置き場 === 'ゴミ箱' ? 印 : null,
    手元: 端末たち.map(() => 置き場),
  };
  await expect.poll(今, { timeout: 45_000 }).toEqual(望み);
  await 端末たち[0].waitForTimeout(6_000);
  expect(await 今(), 'いったん落ち着いたあとに変わった').toEqual(望み);
}

/** 3 台目が完全に消した形で、雲の記録を消す */
const 雲から消す = async (団体) =>
  expect((await fetch(記録の場所(団体), { method: 'DELETE', headers: 管理 })).ok, '雲から消せない').toBe(
    true
  );
/** まだ送れていない、直した項目の控えがある記録の id */
const 直しの控え = (page) =>
  page.evaluate(() => {
    const 控え = JSON.parse(
      (globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage')) || '{}'
    );
    return Object.keys(控え.state?.直した項目の控え || {});
  });
const 書く = async (道, 中身) =>
  expect(
    (
      await fetch(`${文書の根}/${道}`, {
        method: 'PATCH',
        headers: 管理,
        body: JSON.stringify({ fields: toFields(中身) }),
      })
    ).ok,
    `${道.split('/')[2]} を書けない`
  ).toBe(true);
/** 名簿に部員を 1 人足して、個人ログインの個人ID を返す */
async function 係の部員を足す(団体) {
  const 個人ID = 個人IDを作る();
  await 書く(`groups/${団体}/members/kakari-1`, {
    id: 'kakari-1',
    name: '検査 係',
    gender: '男子',
    grade: 1,
    equipments: [],
    syncStatus: '同期済み',
    lastModified: new Date(),
  });
  await 書く(`groups/${団体}/member_lookup/${個人ID}`, {
    memberId: 'kakari-1',
    形: 2,
    updatedAt: new Date(),
  });
  return 個人ID;
}
const 役を置く = (団体, 部品) =>
  書く(`groups/${団体}/config/roles`, {
    役: { kakari: { 名: '係', 部品, 作った: 1 } },
    割り当て: { 'kakari-1': 'kakari' },
  });

/** 2 台を開いて流す検査。甲だけ圏外にできる */
const 二台で = (名, 手, { 圏外も = true, ...置き方 } = {}) =>
  test(名, async ({ page: 甲, context: 甲の場, browser, browserName }, 情報) => {
    test.skip(
      圏外も && browserName !== 'webkit',
      'オフラインは WebKit でだけ作れる（e2e/offlineEdit.spec.mjs）'
    );
    test.setTimeout(240_000);
    const 団体 = await 検査の団体を作る('futari');
    await 記録を置く(団体, 置き方);
    const 乙の場 = await browser.newContext({
      ...情報.project.use,
      storageState: { cookies: [], origins: [] },
    });
    try {
      const 乙 = await 乙の場.newPage();
      await Promise.all([履歴を開く(甲, 団体), 履歴を開く(乙, 団体)]);
      await 手({ 団体, 甲, 乙, 甲の場 });
    } finally {
      await 乙の場.close();
    }
  });

二台で(
  'ほかの端末が完全に消した記録を、圏外だった端末があとから消しても、ゴミ箱に戻らない',
  async ({ 団体, 甲, 乙, 甲の場 }) => {
    await Promise.all([記録へ(甲), 記録へ(乙)]);
    await 圏外にする(甲の場, 甲);
    await 消す(乙);
    await 完全に消す(乙);
    await expect.poll(() => 雲の記録(団体, 'trash'), { timeout: 20_000 }).toBeNull();
    await 消す(甲);
    expect(await 手元(甲)).toBe('ゴミ箱・未同期');
    await 甲の場.setOffline(false);
    await 落ち着く(団体, [甲, 乙], '無い');
  }
);

二台で(
  '閉じているあいだに完全に消された古い記録は、開き直すと履歴から消えている',
  async ({ 団体, 甲, 乙, 甲の場 }) => {
    await expect.poll(() => 手元(甲), { timeout: 30_000 }).toBe('履歴');
    await 甲.waitForTimeout(3_000); // 端末の控えに書き終わるまで
    await 甲.close();
    await 履歴の月を選ぶ(乙);
    await 記録へ(乙);
    await 消す(乙);
    await 完全に消す(乙);
    await expect.poll(() => 雲の記録(団体, 'trash'), { timeout: 20_000 }).toBeNull();
    const 開き直し = await 甲の場.newPage();
    await 案内を止める(開き直し);
    await 開き直し.goto('/');
    await 画面が出るまで待つ(開き直し);
    await 入り口が決まるまで待つ(開き直し);
    // 30 日より前の記録は見張りの窓に入らない。完全に消した知らせ（src/storeKieta.js）で外れる
    await expect.poll(() => 手元(開き直し), { timeout: 30_000 }).toBe('無い');
    await 落ち着く(団体, [開き直し, 乙], '無い');
  },
  { 圏外も: false, 日: new Date(Date.now() - 40 * 24 * 3600 * 1000) }
);

二台で('圏外で続けて消す・戻すを繰り返しても、つながったあと記録が残る', async ({ 団体, 甲, 乙, 甲の場 }) => {
  await Promise.all([記録へ(甲), 記録へ(乙)]);
  await 圏外にする(甲の場, 甲);
  await 甲.getByRole('button', { name: 'この記録を削除' }).click();
  await 甲.getByText('移動する', { exact: true }).dblclick(); // 続けて 2 度押す
  await 戻す(甲);
  await 記録へ(甲);
  await 消す(甲);
  await 戻す(甲);
  await マス(乙, 2, 4).click(); // そのあいだに、もう 1 台が直す
  await expect.poll(() => 雲の印(団体), { timeout: 20_000 }).toEqual(['|||', '|||○']);
  await 甲の場.setOffline(false);
  await 落ち着く(団体, [甲, 乙], '履歴', ['|||', '|||○']);
});

二台で(
  '消すのと直すのがほぼ同時でも、記録は履歴に戻らず、直した ○× はゴミ箱の記録に入る',
  async ({ 団体, 甲, 乙 }) => {
    await Promise.all([記録へ(甲), 記録へ(乙)]);
    await 甲.getByRole('button', { name: 'この記録を削除' }).click();
    await Promise.all([甲.getByText('移動する', { exact: true }).click(), マス(乙, 1, 2).click()]);
    await 落ち着く(団体, [甲, 乙], 'ゴミ箱', ['|○||', '|||']);
  },
  { 圏外も: false }
);

二台で(
  '圏外で戻した記録を、ほかの端末が先に戻して直していたら、直したほうが残る',
  async ({ 団体, 甲, 乙, 甲の場 }) => {
    await expect.poll(() => 手元(甲), { timeout: 30_000 }).toBe('ゴミ箱');
    await 圏外にする(甲の場, 甲);
    await 戻す(乙);
    await 記録へ(乙);
    await マス(乙, 1, 1).click();
    await マス(乙, 2, 2).click();
    await expect.poll(() => 雲の印(団体), { timeout: 20_000 }).toEqual(['○|||', '|○||']);
    await 戻す(甲);
    expect(await 手元(甲)).toBe('履歴・未同期');
    await 甲の場.setOffline(false);
    await 落ち着く(団体, [甲, 乙], '履歴', ['○|||', '|○||']);
  },
  { 置き場: 'trash' }
);

二台で(
  '圏外で消して、ゴミ箱からも完全に消すと、つながったあと、どこからも消える',
  async ({ 団体, 甲, 乙, 甲の場 }) => {
    await 記録へ(甲);
    await 圏外にする(甲の場, 甲);
    await 消す(甲);
    await 完全に消す(甲);
    expect(await 雲の記録(団体), '圏外なので、雲にはまだある').not.toBeNull();
    await 甲の場.setOffline(false);
    await 落ち着く(団体, [甲, 乙], '無い');
  }
);

二台で(
  '「完全に削除」の窓を開いているあいだに、ほかの端末が戻した記録は消えない',
  async ({ 団体, 甲, 乙 }) => {
    await 記録へ(乙);
    await 消す(乙);
    await expect.poll(() => 手元(甲), { timeout: 40_000 }).toBe('ゴミ箱');
    await ゴミ箱の記録へ(甲);
    await 甲.getByRole('button', { name: 'この記録を完全に削除する' }).click();
    await expect(甲.getByText('完全に削除', { exact: true }).first()).toBeVisible();
    await 戻す(乙);
    await expect.poll(() => 手元(甲), { timeout: 40_000 }).toBe('履歴');
    await 甲.getByText('削除', { exact: true }).last().click();
    await expect
      .soft(甲.getByText('この記録は、ほかの端末で先に戻されたか、削除されています', { exact: true }))
      .toBeVisible();
    await 落ち着く(団体, [甲, 乙], '履歴', ['|||', '|||']);
  },
  { 圏外も: false }
);

/** 3 台目がゴミ箱から戻した形で、雲の記録を履歴へ移す（アプリと同じく 1 回でまとめて書く） */
async function 雲で戻す(団体, id) {
  const 名 = (置き場) => 記録の場所(団体, 置き場, id).replace(/^.*?\/v1\//, '');
  const 元 = await (await fetch(記録の場所(団体, 'trash', id), { headers: 管理 })).json();
  const { deletedAt: _捨てた, ...残り } = 元.fields;
  return () =>
    fetch(`${文書の根}:commit`, {
      method: 'POST',
      headers: 管理,
      body: JSON.stringify({
        writes: [
          {
            update: { name: 名('sessions'), fields: 残り },
            updateTransforms: [{ fieldPath: 'lastModified', setToServerValue: 'REQUEST_TIME' }],
          },
          { delete: 名('trash') },
        ],
      }),
    }).then((返り) => expect(返り.ok, '雲で戻せない').toBe(true));
}

// 「履歴」と「ゴミ箱」の便りは離れて届く。その間に次の記録を戻すと、あとの記録がどちらにも出なくなっていた
二台で(
  '続けて戻した記録は、開いているほかの端末の履歴に全部出る',
  async ({ 団体, 甲, 乙 }) => {
    const idたち = ['tsuzukete-1', 'tsuzukete-2', 'tsuzukete-3', 'tsuzukete-4'];
    const 日 = new Date(Date.now() - 40 * 24 * 3600 * 1000);
    for (const id of idたち) await 記録を置く(団体, { 日, 置き場: 'trash', id });
    for (const page of [甲, 乙])
      for (const id of idたち) await expect.poll(() => 手元(page, id), { timeout: 30_000 }).toBe('ゴミ箱');
    const 戻す手 = await Promise.all(idたち.map((id) => 雲で戻す(団体, id)));
    await Promise.all(
      戻す手.map(async (手, 番) => {
        await 甲.waitForTimeout(番 * 120);
        await 手();
      })
    );
    // 出なくなった記録は、次の同期（5 分ごと）まで戻らない。Windows の WebKit は便りが 30 秒ほど遅れることがある
    const 全部 = () => Promise.all([甲, 乙].map((page) => Promise.all(idたち.map((id) => 手元(page, id)))));
    const 望み = [甲, 乙].map(() => idたち.map(() => '履歴'));
    await expect.poll(全部, { timeout: 60_000 }).toEqual(望み);
    await 甲.waitForTimeout(6_000);
    expect(await 全部(), 'いったん出たあとに消えた').toEqual(望み);
  },
  { 圏外も: false }
);

// 端末が圏外と気づかないほどの弱い電波。つながり直したときの同期は走らないので、前は次の同期（5 分ごと）まで
// 送られなかった（src/storeOkurinaoshi.js）
二台で(
  '電波が弱くて送れなかった ○× も、電波が戻れば 5 分待たずに雲に届く',
  async ({ 団体, 甲 }) => {
    await 記録へ(甲);
    const 送れなかった = 甲.waitForEvent('console', {
      predicate: (文) => 文.text().includes('Update Session Sync Error'),
      timeout: 90_000,
    });
    const 止める = (道) => 道.abort('connectionfailed');
    await 甲.route(/firestore\.googleapis\.com|127\.0\.0\.1:8080/, 止める);
    await マス(甲, 1, 1).click();
    await 送れなかった;
    expect(await 雲の印(団体), '前提：まだ届いていない').toEqual(['|||', '|||']);
    await 甲.unroute(/firestore\.googleapis\.com|127\.0\.0\.1:8080/, 止める);
    await expect.poll(() => 雲の印(団体), { timeout: 75_000 }).toEqual(['○|||', '|||']);
    await expect.poll(() => 手元(甲), { timeout: 10_000 }).toBe('履歴');
  },
  { 圏外も: false }
);

// 直した ○× は 0.8 秒あとに送る。その前に、ほかの端末が完全に消していた（消すほうが勝つ）。前は、直した端末が
// 次の同期で丸ごと送り、消した記録が雲にも戻っていた
二台で(
  '直した直後に、ほかの端末が完全に消した記録は、雲にも端末にも残らない',
  async ({ 団体, 甲, 乙 }) => {
    await 記録へ(甲);
    await expect.poll(() => 手元(乙), { timeout: 40_000 }).toBe('履歴');
    await マス(甲, 1, 1).click();
    await 雲から消す(団体);
    await 落ち着く(団体, [甲, 乙], '無い');
    expect(await 直しの控え(甲), '直した項目の控えが残っている').toEqual([]);
  },
  { 圏外も: false }
);

// 圏外で消した・戻したあと、送る前に役から「消す」が外れた（src/storeTorikeshi.js）。前は、その端末だけ「未同期」で残った
for (const [名, 置き場, 手, 途中] of [
  ['消した', 'sessions', async (page) => (await 記録へ(page), 消す(page)), 'ゴミ箱・未同期'],
  ['戻した', 'trash', 戻す, '履歴・未同期'],
])
  test(`圏外で${名}記録は、そのあいだに役から「消す」が外れたら、雲に在る所へ戻る`, async ({
    page: 甲,
    context: 甲の場,
    browserName,
  }) => {
    test.skip(browserName !== 'webkit', 'オフラインは WebKit でだけ作れる（e2e/offlineEdit.spec.mjs）');
    test.setTimeout(240_000);
    const 団体 = await 検査の団体を作る('futari');
    await 記録を置く(団体, { 置き場 });
    const 個人ID = await 係の部員を足す(団体);
    await 役を置く(団体, ['全員を見る', '付ける', '消す']);
    await 案内を止める(甲);
    await 甲.goto('/');
    await 画面が出るまで待つ(甲);
    await 入り口が決まるまで待つ(甲);
    expect(await 個人で入る(甲, 団体, 個人ID), '個人で入れない').toBeNull();
    const 元の所 = 置き場 === 'trash' ? 'ゴミ箱' : '履歴';
    await expect.poll(() => 手元(甲), { timeout: 60_000 }).toBe(元の所);
    await 甲.getByRole('tab', { name: '履歴' }).click();
    if (置き場 === 'sessions') await 甲.getByText(`[${題}]`, { exact: false }).first().waitFor();
    await 圏外にする(甲の場, 甲);
    await 手(甲);
    expect(await 手元(甲)).toBe(途中);
    await 役を置く(団体, ['全員を見る', '付ける']);
    await 甲の場.setOffline(false);
    await 落ち着く(団体, [甲], 元の所, ['|||', '|||']);
    await 一覧へ(甲);
    const 一覧の行 = 甲.getByText(`[${題}]`, { exact: false }).filter({ visible: true });
    if (元の所 === '履歴') await expect(一覧の行.first()).toBeVisible();
    else await expect(一覧の行).toHaveCount(0);
  });
