// 電波が弱くて送れなかったものを送り直す決まり（src/storeOkurinaoshi.js。2027-01-01）。雲まで届くことは
// test/futariGomibako.test.js、本物のブラウザでは e2e/futariNoRireki.spec.mjs
const test = require('node:test');
const assert = require('node:assert');
const { mock } = require('node:test');
const { ストアを用意する } = require('./helpers/storeHarness');

/** 決まりだけを新しく読み込む（予約と回数は部品の中に持つので、検査ごとに分ける） */
function 用意(中身 = {}) {
  ストアを用意する();
  const 道 = require.resolve('../src/storeOkurinaoshi');
  delete require.cache[道];
  const { 送り直しを頼む } = require(道);
  const { 場 } = require('../src/storeShared');
  const 呼ばれた = [];
  const 今 = {
    activeGroupId: '100001',
    activeRole: 'group',
    isNetworkOnline: true,
    syncStatus: '同期済み',
    sessions: [{ id: 'a', syncStatus: '未同期' }],
    members: [],
    alumni: [],
    trash: [],
    syncSessions: async (選び) => {
      呼ばれた.push([Date.now(), 選び]);
    },
    ...中身,
  };
  return { 今, 場, 呼ばれた, 頼む: (code = 'unavailable') => 送り直しを頼む(() => 今, { code }) };
}
const 時計つきで = (名, 手) =>
  test(名, async () => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
    try {
      await 手();
    } finally {
      mock.timers.reset();
    }
  });
const 秒 = (n) => mock.timers.tick(n * 1000);

時計つきで('10 秒後に、雲を読まない送り直しだけの同期を 1 回走らせる（何件失敗しても 1 回）', () => {
  const { 呼ばれた, 頼む } = 用意();
  頼む();
  頼む();
  秒(9);
  assert.strictEqual(呼ばれた.length, 0);
  秒(60);
  assert.deepStrictEqual(
    呼ばれた.map(([, 選び]) => 選び),
    [{ 取りに行かない: true }]
  );
});

時計つきで('送れないあいだは間を延ばし、5 回でやめる。10 分あけば、また短い間から', () => {
  const { 今, 呼ばれた, 頼む } = 用意();
  const 始め = Date.now();
  今.syncSessions = async () => {
    呼ばれた.push((Date.now() - 始め) / 1000);
    頼む();
  };
  頼む();
  for (let i = 0; i < 590; i++) 秒(1);
  assert.deepStrictEqual(呼ばれた, [10, 30, 70, 150, 310]);
  秒(600);
  頼む();
  秒(10);
  assert.strictEqual(呼ばれた.length, 6);
});

時計つきで('送り直しても同じ誤り・圏外・もう送れている・団体が替わったときは走らせない', () => {
  for (const code of ['permission-denied', 'not-found', 'unauthenticated']) {
    const 一つ = 用意();
    一つ.頼む(code);
    秒(300);
    assert.strictEqual(一つ.呼ばれた.length, 0, code);
  }
  const 圏外 = 用意({ isNetworkOnline: false });
  圏外.頼む();
  圏外.今.isNetworkOnline = true;
  秒(300);
  assert.strictEqual(圏外.呼ばれた.length, 0, '圏外（つながったときの同期が送る）');
  for (const 変わり of [{ sessions: [] }, { activeGroupId: '100002' }, { isNetworkOnline: false }]) {
    const 一つ = 用意();
    一つ.頼む();
    Object.assign(一つ.今, 変わり);
    秒(300);
    assert.strictEqual(一つ.呼ばれた.length, 0, JSON.stringify(変わり));
  }
});

時計つきで('ほかの同期の途中なら、終わるのを待って走らせる', () => {
  const { 場, 呼ばれた, 頼む } = 用意();
  場.同期している = true;
  頼む();
  秒(15);
  assert.strictEqual(呼ばれた.length, 0);
  場.同期している = false;
  秒(2);
  assert.strictEqual(呼ばれた.length, 1);
});

時計つきで('同期エラーが出ているときは、読まずに「同期済み」へ変えないよう、定時と同じ同期を走らせる', () => {
  const 団体 = 用意({ syncStatus: '同期エラー' });
  団体.頼む();
  秒(10);
  assert.deepStrictEqual(団体.呼ばれた[0][1], { 時計から: true });
});

時計つきで('区分・学年の並びだけが残っているときも送り直す', () => {
  const 一つ = 用意({ sessions: [], 並びの送り待ち: [{ 印: 'x', 団体: '100001' }] });
  一つ.頼む();
  秒(10);
  assert.strictEqual(一つ.呼ばれた.length, 1);
});
