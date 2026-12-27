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
 *   ・「いま続いているライブも終わらせる」を付けて止めたとき（切る・liveCut。12/25 本人「選択できるようにする」）は、
 *     同じライブの全員が、同じ記録表のまま一度に抜けること。だれの記録も消えないこと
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
/** 同じ … 同じ雲とライブを使う、ほかの端末 */
function 端末({ 同じ, 足す = {} } = {}) {
  const 場 = ストアを用意する(同じ && 同じ.雲, 同じ && 同じ.ライブ);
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

  const 部員 = 端末({ 同じ: 主 });
  await 部員.店().fetchActiveLiveSessions();
  assert.ok(部員.店().liveSessionsList.includes(ライブ名), '前提：一覧には出ている');
  assert.equal(await 部員.店().ライブに加わる(ライブ名, false), '止めている');
  手つかず(部員);

  for (const 一つ of [荷.編集の荷, 荷.閲覧の荷]) {
    const 客 = 端末({ 同じ: 主, 足す: { activeGroupId: null, ライブの合言葉: null } });
    assert.equal(await 客.店().共有リンクで入る(一つ, ''), '止めている');
    手つかず(客);
    assert.equal(!!客.店().共有の来客, false);
  }

  決める({});
  assert.equal(await 部員.店().ライブに加わる(ライブ名, true), '加わった');
  assert.equal(部員.店().ライブは見るだけ, true);
  assert.equal(部員.店().liveSessionName, ライブ名);
});

// 1 拍でも待つと、参加一覧の窓が先に閉じて見張りが外れ、手元に届いていた盤面を取り直す。
// 電波が遅いと、「ライブ中」と出たのに記録表が空のまましばらく待たされた（2026-12-28）
test('止めていなければ、一覧で選んだその場で加わる（待たない）', async () => {
  const 主 = 端末();
  assert.equal(await 主.店().startLiveSync(ライブ名), '開始した');
  const 部員 = 端末({ 同じ: 主 });
  const 加わる = 部員.店().ライブに加わる(ライブ名, false);
  assert.equal(部員.店().isLiveActive, true);
  assert.equal(await 加わる, '加わった');
});

test('止めても、いま続いているライブは切れない。○×は届き、リンクも配れて、開き直した端末も続きに戻れる', async () => {
  const 主 = 端末();
  assert.equal(await 主.店().startLiveSync(ライブ名), '開始した');
  const 部員 = 端末({ 同じ: 主 });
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
    同じ: 主,
    足す: { ライブの続き: 部員.店().ライブの続き, 団体のライブ停止: true },
  });
  assert.equal(await 開き直した.店().ライブに戻る(), '戻った');
  await 待つ(10);
  assert.deepEqual(開き直した.店().archers[0].marks, ['○', '○', '×', '']);
});

// ── いま続いているライブも終わらせる ──

const 切って = { ライブ: { まで: null, 切る: true } };
const 終わりの文 = 'ライブ記録が止められたため、このライブは終わりました。';
const 残した文 =
  終わりの文 +
  'ここまでの記録は、記録していたどの端末にも残っています。保存は1台だけでしてください。2台で保存すると、同じ記録が2つできます。';
/** ライブから抜けていて、記録表は残っている */
const 残して抜けた = (端, 印たち) => {
  assert.equal(端.店().isLiveActive, false);
  assert.equal(端.店().liveSessionName, null);
  assert.equal(端.店().ライブの続き, null);
  assert.deepEqual(
    端.店().archers.map((a) => a.marks),
    印たち
  );
  assert.deepEqual(端.知らせ, [残した文]);
};
/** 主催と、一覧から加わった部員。○ を 2 つ入れたところ */
async function 二台で続ける() {
  const 主 = 端末();
  assert.equal(await 主.店().startLiveSync(ライブ名), '開始した');
  const 部員 = 端末({ 同じ: 主 });
  assert.equal(await 部員.店().ライブに加わる(ライブ名, false), '加わった');
  await 待つ(10);
  主.店().updateMark('a1', 1, '○');
  await 待つ(10);
  return { 主, 部員 };
}
/** 団体の文書に、この団体だけの止めを書く（運営者が書く形） */
const 団体に書く = (端, 欄) => 端.雲.api.setDoc(端.雲.api.doc({}, 'groups', 団体), 欄, { merge: true });

test('続いているライブも終わらせる：印を読むと、記録表を残して抜ける。終わったライブは一覧に出ず、同じ名前で始め直せる', async () => {
  const { 主, 部員 } = await 二台で続ける();
  await 届ける(切って);
  await 待つ(10);
  残して抜けた(主, [['○', '○', '', '']]);
  残して抜けた(部員, [['○', '○', '', '']]);
  assert.equal(主.ライブ.値(道).status, 'stopped');

  await 主.店().fetchActiveLiveSessions();
  assert.deepEqual(主.店().liveSessionsList, []);
  assert.equal(await 主.店().startLiveSync(ライブ名), '止めている');
  await 届ける({});
  主.store.setState({ archers: [{ ...射手(), id: 'b1', marks: ['×', '', '', ''] }] });
  assert.equal(await 主.店().startLiveSync(ライブ名), '開始した');
  const 節点 = 主.ライブ.値(道);
  assert.equal(節点.status, 'active');
  assert.deepEqual(Object.keys(節点.marks_by_id), ['b1'], '終わったライブの○×が残っている');
});

test('続いているライブも終わらせる：気づいた 1 台が終えると、まだ知らない端末も同じときに抜ける', async () => {
  const { 主, 部員 } = await 二台で続ける();
  await 団体に書く(部員, { liveStopped: new Date(), liveCut: true });
  部員.store.setState({ 団体のライブ停止: true, 団体のライブを切る: true });
  await 部員.店().この団体の止めを見る();
  await 待つ(10);
  assert.equal(主.店().団体のライブ停止, false, '前提：主催の端末は、止められたことをまだ知らない');
  残して抜けた(主, [['○', '○', '', '']]);
  残して抜けた(部員, [['○', '○', '', '']]);
});

test('続いているライブも終わらせる：配ったライブは、リンクで来た人も抜ける。よその人の端末には、記録を残さない', async () => {
  const { 主, 部員 } = await 二台で続ける();
  const 荷 = await 主.店().ライブを共有する('');
  await 待つ(10);
  const 客 = () => 端末({ 同じ: 主, 足す: { activeGroupId: null, ライブの合言葉: null, archers: [] } });
  const [記録する客, 見る客] = [客(), 客()];
  assert.equal(await 記録する客.店().共有リンクで入る(荷.編集の荷, ''), '入った');
  assert.equal(await 見る客.店().共有リンクで入る(荷.閲覧の荷, ''), '入った');
  await 待つ(10);
  assert.equal(見る客.店().archers.length, 1, '前提：見えている');

  // 中継の印はどの端末にも届くので、1 台だけが気づく形（この団体だけの止め）で確かめる
  await 団体に書く(主, { liveStopped: new Date(), liveCut: true });
  主.store.setState({ 団体のライブ停止: true, 団体のライブを切る: true });
  await 主.店().この団体の止めを見る();
  await 待つ(10);
  残して抜けた(主, [['○', '○', '', '']]);
  残して抜けた(部員, [['○', '○', '', '']]);
  assert.equal(記録する客.店().isLiveActive, false);
  assert.deepEqual(記録する客.店().archers, []);
  assert.deepEqual(記録する客.知らせ, [終わりの文]);
  assert.equal(見る客.店().isLiveActive, false);
  assert.deepEqual(見る客.知らせ, [終わりの文]);

  await 主.店().fetchActiveLiveSessions();
  assert.deepEqual(主.店().liveSessionsList, [], '道しるべだけが一覧に残った');
});

test('続いているライブも終わらせる：もう戻していたら、終わらせない。確かめられないときも、終わらせない', async () => {
  const { 主, 部員 } = await 二台で続ける();
  // この団体だけの止め：端末の控えは止めているまま、雲ではもう戻っている
  await 団体に書く(主, { groupName: '見本高校' });
  主.store.setState({ 団体のライブを切る: true });
  await 主.店().この団体の止めを見る();
  assert.equal(主.店().isLiveActive, true, '戻したのに終わらせた');
  await 団体に書く(主, { liveStopped: new Date(), liveCut: true });
  主.雲.状態.オフライン = true;
  await 主.店().この団体の止めを見る();
  assert.equal(主.店().isLiveActive, true, '確かめずに終わらせた');
  主.雲.状態.オフライン = false;
  主.店().stopLiveSync(true);

  // 全部の止め：端末の印は止めているまま、中継ではもう戻っている
  const 続き = 部員.店().ライブの続き;
  await 部員.店().stopLiveSync(true);
  await 届ける(切って);
  決める({});
  部員.store.setState({ ライブの続き: 続き });
  assert.equal(await 部員.店().ライブに戻る(), '戻った');
  await 待つ(10);
  assert.equal(部員.店().isLiveActive, true, '戻したのに終わらせた');
});

test('続いているライブも終わらせる：この団体だけの止めなら、リンクで入ったよその団体のライブは続く', async () => {
  const よそ = 端末();
  assert.equal(await よそ.店().startLiveSync(ライブ名), '開始した');
  const 荷 = await よそ.店().ライブを共有する('');
  const 端 = 端末({ 同じ: よそ, 足す: { activeGroupId: '100002', ライブの合言葉: null } });
  assert.equal(await 端.店().共有リンクで入る(荷.編集の荷, ''), '入った');
  await 端.雲.api.setDoc(端.雲.api.doc({}, 'groups', '100002'), { liveStopped: new Date(), liveCut: true });
  端.store.setState({ 団体のライブ停止: true, 団体のライブを切る: true });
  await 端.店().この団体の止めを見る();
  await 待つ(10);
  assert.equal(端.店().isLiveActive, true);
  assert.equal(よそ.店().isLiveActive, true);

  await 届ける(切って); // 全部の団体の止めなら、終わる
  await 待つ(10);
  assert.equal(端.店().isLiveActive, false);
  assert.equal(よそ.店().isLiveActive, false);
  assert.deepEqual(端.店().archers, []);
  assert.equal(端.店().よその団体のライブ, false, '自分の団体の記録を付けても、保存を断られ続ける');
});

test('続いているライブも終わらせる：閉じていた端末は、開き直したときに最後の記録表を受け取って抜ける', async () => {
  const { 主, 部員 } = await 二台で続ける();
  const 続き = 部員.店().ライブの続き;
  部員.店().stopLiveSync(true);
  主.店().updateMark('a1', 2, '×');
  await 待つ(10);
  await 届ける(切って);
  await 待つ(10);

  const 開き直した = 端末({ 同じ: 主, 足す: { ライブの続き: 続き } });
  assert.equal(await 開き直した.店().ライブに戻る(), '止められていた');
  残して抜けた(開き直した, [['○', '○', '×', '']]);
  // よその団体のライブだったなら、記録は残さない
  const よそだった = 端末({ 同じ: 主, 足す: { ライブの続き: { ...続き, よそ: true } } });
  assert.equal(await よそだった.店().ライブに戻る(), '止められていた');
  assert.deepEqual(よそだった.店().archers, []);
  assert.deepEqual(よそだった.知らせ, [終わりの文]);
});

test('続いているライブも終わらせる：止めたときにだれも開いていなかったライブは、開き直した端末が終える', async () => {
  const { 主, 部員 } = await 二台で続ける();
  const 続き = 部員.店().ライブの続き;
  部員.店().stopLiveSync(true);
  主.店().stopLiveSync(true);
  await 届ける(切って);
  assert.equal(主.ライブ.値(道).status, 'active', '前提：だれも終えていない');
  const 開き直した = 端末({ 同じ: 主, 足す: { ライブの続き: 続き } });
  assert.equal(await 開き直した.店().ライブに戻る(), '戻った');
  await 待つ(20);
  残して抜けた(開き直した, [['○', '○', '', '']]);
  assert.equal(主.ライブ.値(道).status, 'stopped');
});

test('続いているライブも終わらせる：見るだけの人には、保存のことを言わない', async () => {
  const { 主 } = await 二台で続ける();
  const 見る人 = 端末({ 同じ: 主 });
  assert.equal(await 見る人.店().ライブに加わる(ライブ名, true), '加わった');
  await 待つ(10);
  await 届ける(切って);
  await 待つ(10);
  assert.equal(見る人.店().isLiveActive, false);
  assert.deepEqual(見る人.知らせ, [終わりの文]);
});

test('この団体だけ止められたら、始める・一覧から加わるは止まる。ほかの団体のライブには、もらったリンクで入れる', async () => {
  const よそ = 端末();
  assert.equal(await よそ.店().startLiveSync(ライブ名), '開始した');
  const 荷 = await よそ.店().ライブを共有する('');

  const 端 = 端末({ 同じ: よそ, 足す: { 団体のライブ停止: true } });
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

test('団体の文書の「続いているライブも終わらせる」（liveCut）を、見張りが受けて終える。止めていなければ、印だけでは終えない', async () => {
  const 端 = 端末();
  端.雲.置く('groups', 団体, { groupName: '見本高校', liveSecret: 検査の合言葉, liveCut: true });
  await 端.店().listenToConfig();
  assert.equal(await 端.店().startLiveSync(ライブ名), '開始した');
  await 団体に書く(端, { groupName: '見本高校弓道部' });
  await 待つ(10);
  assert.equal(端.店().isLiveActive, true, '止めていないのに終えた');
  await 団体に書く(端, { liveStopped: new Date() });
  await 待つ(10);
  残して抜けた(端, [['○', '', '', '']]);
  assert.equal(端.店().団体のライブを切る, true);
  端.店().setAuth(null, null, null, null);
  assert.equal(端.店().団体のライブを切る, false, '次に入る団体に持ち越した');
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
  const 端 = 端末({ 足す: { 団体のライブ停止: true, 団体のライブを切る: true } });
  端.店().setAuth('100002', 'group', null, 'b@example.jp', '100002');
  assert.equal(端.店().activeGroupId, '100002');
  assert.equal(端.店().団体のライブ停止, false);
  assert.equal(端.店().団体のライブを切る, false);
});
