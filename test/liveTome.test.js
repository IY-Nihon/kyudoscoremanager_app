/**
 * 運営者がライブ記録を止めているとき（2026-12-24）。
 *
 *   npm test
 *
 * 全部の団体を止めるのは中継の印（src/shirase.js）、この団体だけを止めるのは団体の文書の liveStopped。
 * 見たいこと：
 *   ・始める・一覧から加わる・リンクで入るが、わけを言って止まること。記録表には触らないこと
 *   ・いま続いているライブは切れないこと（端末ごとに切れる時刻がずれると、記録が 2 つに割れる）
 *   ・戻したら、読み込み直さなくても使えること
 */
'use strict';

process.env.EXPO_PUBLIC_GEMINI_CHUKEI_URL = 'https://chukei.example';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 検査の合言葉, 待つ } = require('./helpers/storeHarness');
const 印 = require('../src/shirase');

const 団体 = '100001';
const ライブ名 = '朝練';
const 道 = `live_sessions/${検査の合言葉}/${ライブ名}/state`;
const 全部の文 = 'ライブ記録は、いま止めています。記録表はふつうに使えます。';
const 団体だけの文 =
  'この団体のライブ記録は、いま止められています。記録表はふつうに使えます。心当たりがないときは、設定のお問い合わせからお知らせください。';

// 中継の答え。決める … 中継の答えだけを変える（端末はまだ知らない）。届ける … 端末が読むところまで
let 止め = {};
global.fetch = async () =>
  Response.json({ 今: Date.now(), 帯: null, 止め: { チャット: null, 写真: null, ...止め }, お知らせ: [] });
const 決める = (新しい = {}) => void (止め = 新しい);
const 届ける = async (新しい) => {
  決める(新しい);
  assert.equal(await 印.読む(), true);
};
test.beforeEach(() => 届ける());

const 射手 = () => ({
  id: 'a1',
  name: '一人目',
  gender: '男性',
  grade: 1,
  marks: ['○', '', '', ''],
  lockedBlocks: {},
  substitutions: {},
  substitutionIds: {},
  arrowLocations: [null, null, null, null],
  lastModified: 1000,
});
function 端末({ ライブ: 既存のライブ, 足す = {} } = {}) {
  const 場 = ストアを用意する(undefined, 既存のライブ);
  場.store.setState({
    activeGroupId: 団体,
    ライブの合言葉: { 団体, 合言葉: 検査の合言葉 },
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    members: [],
    alumni: [],
    sessions: [],
    trash: [],
    permanentlyDeleted: {},
    archers: [射手()],
    shotsPerRound: 4,
    ...足す,
  });
  return { ...場, 店: () => 場.store.getState() };
}
/** ライブに入っておらず、記録表も手つかず */
const 手つかず = (端) => {
  assert.equal(!!端.店().isLiveActive, false);
  assert.equal(端.店().ライブの続き || null, null);
  assert.deepEqual(
    端.店().archers.map((a) => a.marks),
    [['○', '', '', '']]
  );
};

test('全部の団体を止めているあいだは、始められない。戻したら、印が古い端末でもすぐ始められる', async () => {
  const 端 = 端末();
  await 届ける({ ライブ: { まで: null } });
  assert.equal(await 端.店().ライブの止めを確かめる(), 全部の文);
  assert.equal(await 端.店().startLiveSync(ライブ名), '止めている');
  手つかず(端);
  assert.equal(端.ライブ.値(道), null, '何も置いていない');

  決める({});
  assert.equal(印.止めているか('ライブ').まで, null, '前提：端末はまだ、止めていると思っている');
  assert.equal(await 端.店().startLiveSync(ライブ名), '開始した');
});

test('全部の団体を止めているあいだは、一覧からも、もらったリンクでも加われない', async () => {
  const 主 = 端末();
  assert.equal(await 主.店().startLiveSync(ライブ名), '開始した');
  const 荷 = await 主.店().ライブを共有する('');
  await 届ける({ ライブ: { まで: null } });

  const 部員 = 端末({ ライブ: 主.ライブ });
  await 部員.店().fetchActiveLiveSessions();
  assert.ok(部員.店().liveSessionsList.includes(ライブ名), '前提：一覧には出ている');
  assert.equal(await 部員.店().ライブに加わる(ライブ名, false), '止めている');
  手つかず(部員);

  for (const 一つ of [荷.編集の荷, 荷.閲覧の荷]) {
    const 客 = 端末({ ライブ: 主.ライブ, 足す: { activeGroupId: null, ライブの合言葉: null } });
    assert.equal(await 客.店().共有リンクで入る(一つ, ''), '止めている');
    手つかず(客);
    assert.equal(!!客.店().共有の来客, false);
  }

  決める({});
  assert.equal(await 部員.店().ライブに加わる(ライブ名, true), '加わった');
  assert.equal(部員.店().ライブは見るだけ, true);
  assert.equal(部員.店().liveSessionName, ライブ名);
});

test('止めても、いま続いているライブは切れない。○×は届き、リンクも配れて、開き直した端末も続きに戻れる', async () => {
  const 主 = 端末();
  assert.equal(await 主.店().startLiveSync(ライブ名), '開始した');
  const 部員 = 端末({ ライブ: 主.ライブ });
  assert.equal(await 部員.店().ライブに加わる(ライブ名, false), '加わった');
  await 待つ(10);
  await 届ける({ ライブ: { まで: null } });
  主.store.setState({ 団体のライブ停止: true });

  主.店().updateMark('a1', 1, '○');
  await 待つ(10);
  assert.deepEqual(部員.店().archers[0].marks, ['○', '○', '', '']);
  // 配ると専用の枝へ移る。ほかの端末も付いていく
  assert.ok(await 主.店().ライブを共有する(''));
  await 待つ(10);
  部員.店().updateMark('a1', 2, '×');
  await 待つ(10);
  assert.deepEqual(主.店().archers[0].marks, ['○', '○', '×', '']);

  const 開き直した = 端末({
    ライブ: 主.ライブ,
    足す: { ライブの続き: 部員.店().ライブの続き, 団体のライブ停止: true },
  });
  assert.equal(await 開き直した.店().ライブに戻る(), '戻った');
  await 待つ(10);
  assert.deepEqual(開き直した.店().archers[0].marks, ['○', '○', '×', '']);
});

test('この団体だけ止められたら、始める・一覧から加わるは止まる。ほかの団体のライブには、もらったリンクで入れる', async () => {
  const よそ = 端末();
  assert.equal(await よそ.店().startLiveSync(ライブ名), '開始した');
  const 荷 = await よそ.店().ライブを共有する('');

  const 端 = 端末({ ライブ: よそ.ライブ, 足す: { 団体のライブ停止: true } });
  assert.equal(await 端.店().ライブの止めを確かめる(), 団体だけの文);
  assert.equal(await 端.店().startLiveSync('昼練'), '止めている');
  assert.equal(await 端.店().ライブに加わる(ライブ名, true), '止めている');
  手つかず(端);
  assert.equal(await 端.店().共有リンクで入る(荷.閲覧の荷, ''), '入った');
});

test('見るだけの役の人には、止めているかより先に、役のことを言う', async () => {
  await 届ける({ ライブ: { まで: null } });
  const 端 = 端末({
    足す: {
      activeRole: 'member',
      myMemberId: 'm1',
      役の設定: { 役: {}, 割り当て: { m1: 'miru' } },
    },
  });
  assert.equal(await 端.店().startLiveSync(ライブ名), '付けられない');
});

test('団体の文書の印（liveStopped）を、見張りが受ける。外れたら戻る。ログアウトしたら持ち越さない', async () => {
  const 端 = 端末();
  端.雲.置く('groups', 団体, { groupName: '見本高校', liveSecret: 検査の合言葉 });
  await 端.店().listenToConfig();
  assert.equal(端.店().団体のライブ停止, false);

  const { api } = 端.雲;
  const 文書 = api.doc({}, 'groups', 団体);
  await api.setDoc(文書, { liveStopped: new Date() }, { merge: true });
  assert.equal(端.店().団体のライブ停止, true);
  await api.setDoc(文書, { liveStopped: api.deleteField() }, { merge: true });
  assert.equal(端.店().団体のライブ停止, false);

  await api.setDoc(文書, { liveStopped: new Date() }, { merge: true });
  端.店().setAuth(null, null, null, null);
  assert.equal(端.店().団体のライブ停止, false, '次に入る団体に持ち越した');
});

test('別の団体に入ったら、前の団体の停止を持ち越さない', () => {
  const 端 = 端末({ 足す: { 団体のライブ停止: true } });
  端.店().setAuth('100002', 'group', null, 'b@example.jp', '100002');
  assert.equal(端.店().activeGroupId, '100002');
  assert.equal(端.店().団体のライブ停止, false);
});
