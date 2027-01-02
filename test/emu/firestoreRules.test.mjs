// firestore.rules を模擬環境で確かめる（npm run test:rules）。断るべき手順が断られ、ふだんの手順が通ること。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  書く,
  作る,
  直す,
  欄を消す,
  読む,
  消す,
  絞って引く,
  片付ける,
  一括で書く,
  時刻を書く,
  決まりを置く,
  決まりの字,
} from './emu.mjs';

const 団体 = '100001';
// ログインした時刻（証の auth_time）。管理者の印はこの時刻で端末ごとに照らし合わせる（11/19）。印を置くときに同じ値を書く
const ログインの時刻 = Math.floor(Date.now() / 1000) - 30;
const 持ち主 = { uid: 'owner-1', email: 'owner@example.jp', verified: true, auth_time: ログインの時刻 };
const 確認前の持ち主 = { uid: 'owner-1', email: 'owner@example.jp', verified: false };
const 部員 = { uid: 'anon-1', auth_time: ログインの時刻 };
const よその人 = { uid: 'anon-9' };

/** アカウントの削除で、アプリ（src/accountDeletion.js）が書く写しの親の形 */
const 控えの形 = () => ({
  id: 団体,
  email: 持ち主.email,
  団体名: '弓道部',
  group: { groupName: '弓道部', liveSecret: 'a'.repeat(32) },
  account: { id: 団体, email: 持ち主.email },
  private: { consent: { name: '弓道部' } },
  件数: { sessions: 1 },
});

/** 確認の済んだ団体と、部員 1 人（証つき）を用意する */
async function 団体を用意する({ 帳面 = {}, 証の個人ID = 'K7MP3X' } = {}) {
  await 片付ける();
  await 書く('owner', `group_accounts/${団体}`, { id: 団体, email: 持ち主.email, verified: true, ...帳面 });
  await 書く('owner', `group_accounts/${団体}/private/consent`, { name: '弓道部' });
  await 書く('owner', `groups/${団体}`, { groupName: '弓道部', liveSecret: 'a'.repeat(32) });
  await 書く('owner', `groups/${団体}/members/m1`, { id: 'm1', name: '山田 太郎' });
  await 書く('owner', `groups/${団体}/member_lookup/K7MP3X`, { memberId: 'm1', 形: 2 });
  await 書く('owner', `groups/${団体}/config/app_settings`, { groupType: 'daigaku', tagTemplates: ['試合'] });
  await 書く('owner', `groups/${団体}/sessions/s1`, { id: 's1', archers: [{ name: 'a' }, { name: 'b' }] });
  await 書く('owner', `member_claims/${部員.uid}`, { groupId: 団体, memberId: 'm1', personalId: 証の個人ID });
}

test.before(async () => {
  await 決まりを置く();
});

test('ふだんの手順は通る：持ち主の読み書き・部員の読み・記録を作る', async () => {
  await 団体を用意する();
  assert.ok((await 読む(持ち主, `groups/${団体}`)).通った);
  assert.ok((await 書く(持ち主, `groups/${団体}`, { groupName: '弓道部2' }, { merge: true })).通った);
  assert.ok((await 読む(持ち主, `group_accounts/${団体}/private/consent`)).通った);
  assert.ok((await 読む(部員, `groups/${団体}`)).通った, '部員が団体を読めない');
  assert.ok((await 読む(部員, `groups/${団体}/members/m1`)).通った);
  assert.ok((await 作る(部員, `groups/${団体}/sessions/s2`, { id: 's2', archers: [{ name: 'a' }] })).通った);
  assert.ok((await 読む(部員, `member_claims/${部員.uid}`)).通った, '部員が自分の証を読めない');
  assert.equal((await 読む(よその人, `groups/${団体}`)).通った, false);
});

test('運営者が止めた団体（stopped。12/24 本人）：開いたままの団体の端末も部員の端末も、その場で読み書きできない。印は自分では外せず、外れたら元どおり', async () => {
  await 団体を用意する();
  const 帳面 = `group_accounts/${団体}`;
  let 番 = 10;
  const 通るもの = {
    '団体の文書を読む': () => 読む(持ち主, `groups/${団体}`),
    '記録を読む': () => 読む(持ち主, `groups/${団体}/sessions/s1`),
    '名簿を読む': () => 読む(持ち主, `groups/${団体}/members/m1`),
    '記録を書く': () => 書く(持ち主, `groups/${団体}/sessions/s1`, { note: 'x' }, { merge: true }),
    '内緒（団体名・同意）を読む': () => 読む(持ち主, `${帳面}/private/consent`),
    '切り替えを頼む': () =>
      書く(持ち主, 帳面, { pendingEmail: 'new@example.jp', pendingUid: 'owner-1' }, { merge: true }),
    '部員が名簿を読む': () => 読む(部員, `groups/${団体}/members/m1`),
    '部員が記録を作る': () => 作る(部員, `groups/${団体}/sessions/s${++番}`, { archers: [{ name: 'a' }] }),
  };
  for (const [名, する] of Object.entries(通るもの)) assert.ok((await する()).通った, `止める前：${名}`);

  await 書く('owner', 帳面, { stopped: true }, { merge: true });
  for (const [名, する] of Object.entries(通るもの))
    assert.equal((await する()).通った, false, `止めたあとも通った：${名}`);
  // 印を自分で外す・帳面ごと消す・団体を消すのも、止めているあいだはできない
  assert.equal((await 欄を消す(持ち主, 帳面, ['stopped'])).通った, false, '印を自分で外せた');
  assert.equal(
    (await 書く(持ち主, 帳面, { id: 団体, email: 持ち主.email, verified: true })).通った,
    false,
    '印の無い形で書き直せた'
  );
  assert.equal((await 消す(持ち主, 帳面)).通った, false, '帳面を消せた');
  assert.equal(
    (await 時刻を書く(持ち主, `deleted_accounts/${団体}`, 'deletedAt', 控えの形())).通った,
    false,
    '消す前の写しを書けた'
  );

  await 欄を消す('owner', 帳面, ['stopped']);
  for (const [名, する] of Object.entries(通るもの)) assert.ok((await する()).通った, `戻したあと：${名}`);
});

test('運営者が止めた団体（stopped）：メールアドレスの切り替えの仕上げ・元に戻すでも、印は外せない', async () => {
  // 切り替えの途中で止めた。新しいアドレスの確認を済ませても、仕上げられない
  await 団体を用意する({ 帳面: { pendingEmail: 'new@example.jp', pendingUid: 'owner-1', stopped: true } });
  const 仕上げ = () =>
    書く({ uid: 'owner-1', email: 'new@example.jp', verified: true }, `group_accounts/${団体}`, {
      id: 団体,
      email: 'new@example.jp',
      previousEmail: 持ち主.email,
      ownerUid: 'owner-1',
      verified: true,
    });
  assert.equal((await 仕上げ()).通った, false, '仕上げで印を外せた');
  await 欄を消す('owner', `group_accounts/${団体}`, ['stopped']);
  assert.ok((await 仕上げ()).通った, '戻したあとは仕上げられる');

  // 切り替えたあとに止めた。「元に戻す」のリンクで前のアドレスに戻っても、帳面は戻せない
  await 書く('owner', `group_accounts/${団体}`, { stopped: true }, { merge: true });
  const 元に戻す = () =>
    書く(持ち主, `group_accounts/${団体}`, { id: 団体, email: 持ち主.email, verified: true });
  assert.equal((await 元に戻す()).通った, false, '元に戻すで印を外せた');
  await 欄を消す('owner', `group_accounts/${団体}`, ['stopped']);
  assert.ok((await 元に戻す()).通った, '戻したあとは元に戻せる');
});

test('B1 乗っ取り：切り替えの途中に、空いたアドレスで作った口座は持ち主になれない', async () => {
  // 確認のリンクを押して、認証のアドレスが新しいほうへ移った（帳面の email の口座が空いた）
  await 団体を用意する({ 帳面: { pendingEmail: 'new@example.jp', pendingUid: 'owner-1' } });
  const 乗っ取り = { uid: 'evil-1', email: 'owner@example.jp', verified: false };
  assert.equal(
    (await 書く(乗っ取り, `group_accounts/${団体}`, { pendingEmail: 'evil@example.jp' }, { merge: true }))
      .通った,
    false,
    '切り替え待ちを書き換えられた'
  );
  assert.equal((await 消す(乗っ取り, `group_accounts/${団体}`)).通った, false, '帳面を消せた');
  assert.equal((await 読む(乗っ取り, `groups/${団体}`)).通った, false, '中身を読めた');
  assert.equal((await 読む(乗っ取り, `group_accounts/${団体}/private/consent`)).通った, false);
  // 切り替えを頼んだ本人（確認の済んでいない口座）は、中身は読めないが、切り替えは頼み直せる（確認の画面の案内）
  assert.equal((await 読む(確認前の持ち主, `groups/${団体}`)).通った, false, '確認前の持ち主が中身を読めた');
  assert.ok(
    (
      await 書く(
        確認前の持ち主,
        `group_accounts/${団体}`,
        { pendingEmail: 'new2@example.jp' },
        { merge: true }
      )
    ).通った
  );
  // 確認の済んだ口座は通る
  assert.ok((await 読む(持ち主, `groups/${団体}`)).通った);
});

test('B1 乗っ取り：切り替えたあと（前のアドレスが残る 30 日）も、空いたアドレスの口座は通らない', async () => {
  await 団体を用意する({
    帳面: { email: 'new@example.jp', previousEmail: 'owner@example.jp', ownerUid: 'owner-1' },
  });
  const 乗っ取り = { uid: 'evil-2', email: 'new@example.jp', verified: false };
  assert.equal(
    (await 書く(乗っ取り, `group_accounts/${団体}`, { pendingEmail: 'evil@example.jp' }, { merge: true }))
      .通った,
    false
  );
  assert.equal((await 読む(乗っ取り, `groups/${団体}`)).通った, false);
  // 本人（確認済み）は通る
  assert.ok(
    (await 読む({ uid: 'owner-1', email: 'new@example.jp', verified: true }, `groups/${団体}`)).通った
  );
});

test('B1 切り替え：頼む・仕上げ・ほかの口座の番号は書けない・使い捨てのアドレスへは仕上げられない', async () => {
  await 団体を用意する();
  // 頼む（自分の口座の番号を添える）
  assert.ok(
    (
      await 書く(
        持ち主,
        `group_accounts/${団体}`,
        { pendingEmail: 'new@example.jp', pendingUid: 'owner-1' },
        { merge: true }
      )
    ).通った
  );
  assert.equal(
    (await 書く(持ち主, `group_accounts/${団体}`, { pendingUid: 'someone-else' }, { merge: true })).通った,
    false,
    'ほかの口座の番号を書けた'
  );
  // 仕上げ（確認のリンクを押して新しいアドレスになった本人）
  const 新しい本人 = { uid: 'owner-1', email: 'new@example.jp', verified: true };
  assert.ok(
    (
      await 書く(新しい本人, `group_accounts/${団体}`, {
        id: 団体,
        email: 'new@example.jp',
        previousEmail: 'owner@example.jp',
        ownerUid: 'owner-1',
        verified: true,
      })
    ).通った,
    '切り替えを仕上げられない'
  );
  // 使い捨てのドメインへの切り替えは仕上げられない
  await 団体を用意する({ 帳面: { pendingEmail: 'x@sub.trash-example.com', pendingUid: 'owner-1' } });
  await 書く('owner', 'disposable_domains/trash-example.com', { at: new Date() });
  assert.equal(
    (
      await 書く(
        { uid: 'owner-1', email: 'x@sub.trash-example.com', verified: true },
        `group_accounts/${団体}`,
        {
          id: 団体,
          email: 'x@sub.trash-example.com',
          previousEmail: 'owner@example.jp',
          ownerUid: 'owner-1',
          verified: true,
        }
      )
    ).通った,
    false
  );
});

test('B2・B3 作る：消した団体の控えや中身が残る番号・使い捨てのドメインでは作れない', async () => {
  await 片付ける();
  const 新しい人 = { uid: 'new-1', email: 'club@example.jp', verified: true };
  const 帳面 = (id) => ({ id, email: 'club@example.jp', verified: true });
  await 書く('owner', 'deleted_accounts/200001', { at: new Date() });
  assert.equal(
    (await 作る(新しい人, 'group_accounts/200001', 帳面('200001'))).通った,
    false,
    '消した団体の番号で作れた'
  );
  await 書く('owner', 'groups/200002/sessions/x', { id: 'x' });
  await 書く('owner', 'groups/200002', { groupName: '前の団体' });
  assert.equal(
    (await 作る(新しい人, 'group_accounts/200002', 帳面('200002'))).通った,
    false,
    '中身が残る番号で作れた'
  );
  assert.ok((await 作る(新しい人, 'group_accounts/200003', 帳面('200003'))).通った, 'ふつうに作れない');
  // 確認が済んでいない・使い捨てのドメイン（一覧の 2 段上まで見る）
  assert.equal(
    (
      await 作る({ uid: 'new-2', email: 'a@example.jp', verified: false }, 'group_accounts/200004', {
        id: '200004',
        email: 'a@example.jp',
        verified: true,
      })
    ).通った,
    false
  );
  await 書く('owner', 'disposable_domains/trash-example.com', { at: new Date() });
  const 捨て = { uid: 'new-3', email: 'a@b.trash-example.com', verified: true };
  assert.equal(
    (
      await 作る(捨て, 'group_accounts/200005', {
        id: '200005',
        email: 'a@b.trash-example.com',
        verified: true,
      })
    ).通った,
    false,
    '使い捨てのドメインで作れた'
  );
  // 一覧は誰でも 1 件ずつ引ける（アプリが口座を作る前に引く）。並べて引く・書くはできない
  assert.ok((await 読む(null, 'disposable_domains/trash-example.com')).通った);
  assert.equal((await 書く(捨て, 'disposable_domains/x.com', { at: new Date() })).通った, false);
  // 自分のメールの団体を引く（Google で作るとき）
  assert.ok((await 絞って引く(新しい人, null, 'group_accounts', 'email', 'club@example.jp')).通った);
});

test('H1 所属の証：端末は作れない・書き換えられない。自分の証を読む・消すはできる', async () => {
  await 団体を用意する();
  const 新しい部員 = { uid: 'anon-2' };
  assert.equal(
    (
      await 作る(新しい部員, `member_claims/${新しい部員.uid}`, {
        groupId: 団体,
        memberId: 'm1',
        personalId: 'K7MP3X',
        claimedAt: new Date(),
      })
    ).通った,
    false,
    '正しい個人ID を知っていれば端末から証を作れた（中継だけが書く）'
  );
  assert.equal(
    (await 書く(部員, `member_claims/${部員.uid}`, { groupId: '999999' }, { merge: true })).通った,
    false,
    '証を書き換えられた'
  );
  assert.equal((await 読む(新しい部員, `member_claims/${部員.uid}`)).通った, false, 'ほかの人の証を読めた');
  assert.ok((await 消す(部員, `member_claims/${部員.uid}`)).通った, 'ログアウトで証を消せない');
});

test('H1 逆引き表：部員・匿名の口座は 1 件も引けない。持ち主は引ける', async () => {
  await 団体を用意する();
  assert.equal(
    (await 読む({ uid: 'anon-3' }, `groups/${団体}/member_lookup/K7MP3X`)).通った,
    false,
    '匿名で個人ID を試せた'
  );
  assert.equal((await 読む(部員, `groups/${団体}/member_lookup/K7MP3X`)).通った, false);
  assert.ok((await 読む(持ち主, `groups/${団体}/member_lookup/K7MP3X`)).通った);
  assert.ok((await 書く(持ち主, `groups/${団体}/member_lookup/ABCDEF`, { memberId: 'm1', 形: 2 })).通った);
});

test('逆引き表：前の版の書き込み（形の無いもの）と端末からの削除は断る。消した印への書き換えは通す', async () => {
  await 団体を用意する();
  // 前の版の端末（開いたままのタブ）は、名簿に個人ID が無いと行を全部消して作り直した（2026-11-07 のレビュー）
  assert.equal(
    (await 書く(持ち主, `groups/${団体}/member_lookup/ZZZZZZ`, { memberId: 'm1' })).通った,
    false,
    '形の無い書き込みが通った（前の版が作り直せる）'
  );
  assert.equal(
    (await 消す(持ち主, `groups/${団体}/member_lookup/K7MP3X`)).通った,
    false,
    '端末から行を消せた'
  );
  assert.ok(
    (await 書く(持ち主, `groups/${団体}/member_lookup/K7MP3X`, { memberId: '', 消した: true, 形: 2 })).通った,
    '消した印に書き換えられない'
  );
  // 団体を消す途中（写しを先に書く）だけは消せる
  await 書く('owner', `deleted_accounts/${団体}`, { id: 団体 });
  assert.ok(
    (await 消す(持ち主, `groups/${団体}/member_lookup/K7MP3X`)).通った,
    '団体を消す途中なのに消せない'
  );
});

test('B5 部員の書き込み：団体名・合言葉・設定は書けない。合言葉が無いときに足す・タグの候補・記録を直すはできる', async () => {
  await 団体を用意する();
  assert.equal(
    (await 書く(部員, `groups/${団体}`, { groupName: '乗っ取り' }, { merge: true })).通った,
    false,
    '団体名を書き換えられた'
  );
  assert.equal(
    (await 書く(部員, `groups/${団体}`, { liveSecret: 'b'.repeat(32) }, { merge: true })).通った,
    false,
    '合言葉を書き換えられた（ライブが割れる）'
  );
  // 合言葉がまだ無い団体では足せる（アプリの ライブの合言葉を用意する）
  await 欄を消す('owner', `groups/${団体}`, ['liveSecret']);
  assert.ok(
    (
      await 書く(
        部員,
        `groups/${団体}`,
        // 卒業・退部の人の一覧も一緒に書く（11/28。アプリの ライブの合言葉を用意する）
        { liveSecret: 'c'.repeat(32), liveSecretOut: ['m7'] },
        { merge: true }
      )
    ).通った,
    '合言葉を足せない'
  );
  // 設定：タグの候補だけ
  assert.ok(
    (
      await 書く(
        部員,
        `groups/${団体}/config/app_settings`,
        { tagTemplates: ['試合', '練習'], lastModified: new Date() },
        { merge: true }
      )
    ).通った,
    'タグの候補を足せない'
  );
  assert.equal(
    (
      await 書く(
        部員,
        `groups/${団体}/config/app_settings`,
        { tagTemplates: ['x'], currentFreshmanTerm: 1 },
        { merge: true }
      )
    ).通った,
    false,
    '1 年生の期を書けた'
  );
  assert.equal(
    (await 書く(部員, `groups/${団体}/config/app_settings`, { groupType: 'koukou' }, { merge: true })).通った,
    false
  );
  assert.equal((await 書く(部員, `groups/${団体}/config/listing`, { ok: true })).通った, false);
  // 記録：作った人の印の無い前の記録は、射手を減らさない直しでも断る（4 段目・11/20 本人）。減らす・消すも断る
  assert.equal(
    (
      await 書く(部員, `groups/${団体}/sessions/s1`, {
        id: 's1',
        archers: [{ name: 'a' }, { name: 'b' }, { name: 'c' }],
      })
    ).通った,
    false,
    '作った人の印の無い前の記録を部員が書き換えた'
  );
  assert.equal(
    (await 書く(部員, `groups/${団体}/sessions/s1`, { id: 's1', archers: [] })).通った,
    false,
    '射手を消せた'
  );
  assert.equal((await 消す(部員, `groups/${団体}/sessions/s1`)).通った, false);
  // 持ち主はどれもできる
  assert.ok((await 書く(持ち主, `groups/${団体}/sessions/s1`, { id: 's1', archers: [] })).通った);
  assert.ok(
    (await 書く(持ち主, `groups/${団体}/config/app_settings`, { currentFreshmanTerm: 3 }, { merge: true }))
      .通った
  );
});

test('弓具とタグの候補（2027-01-01）：足す・外すを 1 つの一括で同じ文書に 2 回当てても通り、ほかの端末の分は残る', async () => {
  await 団体を用意する();
  const 弓 = (id) => ({ id, date: 1, note: id, weight: '12' });
  const 自分 = `groups/${団体}/members/m1`;
  await 書く('owner', 自分, { equipments: [弓('古い'), 弓('残す')] }, { merge: true });
  const 当てる = (人, 道, 欄, 足す, 外す, 中身 = {}) =>
    一括で書く(人, [
      { 道, 中身, 時刻の欄: 'lastModified', 配列の欄: 欄, 足す },
      { 道, 中身: {}, 時刻の欄: 'lastModified', 配列の欄: 欄, 外す },
    ]);
  for (const [人, 名] of [
    [部員, '自分'],
    [持ち主, '団体'],
  ])
    assert.ok(
      (await 当てる(人, 自分, 'equipments', [弓(名)], [弓('古い')])).通った,
      `${名}の端末で弓具を直せない`
    );
  const 並び = (await 読む(持ち主, 自分)).中身.fields.equipments.arrayValue.values;
  assert.deepEqual(
    並び.map((一つ) => 一つ.mapValue.fields.id.stringValue),
    ['残す', '自分', '団体']
  );
  assert.equal(
    (await 当てる(部員, 自分, 'equipments', [弓('x')], [弓('y')], { name: '乗っ取り' })).通った,
    false,
    '部員が名前を書けた'
  );
  await 書く('owner', `groups/${団体}/members/m2`, { id: 'm2', name: '佐藤', equipments: [] });
  assert.equal(
    (await 当てる(部員, `groups/${団体}/members/m2`, 'equipments', [弓('x')], [弓('y')])).通った,
    false,
    'ほかの人の弓具を書けた'
  );
  assert.ok(
    (await 当てる(部員, `groups/${団体}/config/app_settings`, 'tagTemplates', ['#合宿'], ['試合'])).通った,
    '部員がタグの候補を直せない'
  );
});

test('登録の途中で同意の記録を書けなかった人は、作ったばかりの帳面を消せる（2027-01-01）', async () => {
  await 片付ける();
  const 新しい人 = { uid: 'new-1', email: 'new@example.jp', verified: true };
  const 帳面 = { id: '200009', email: 新しい人.email, verified: true };
  assert.ok((await 作る(新しい人, 'group_accounts/200009', 帳面)).通った);
  assert.equal(
    (await 消す({ ...新しい人, uid: 'x', email: 'x@example.jp' }, 'group_accounts/200009')).通った,
    false
  );
  assert.ok((await 消す(新しい人, 'group_accounts/200009')).通った, '作りかけの帳面を消せない');
  assert.ok((await 作る(新しい人, 'group_accounts/200009', 帳面)).通った, '作り直せない');
});

test('C 個人ID：名簿・卒業生の文書に足す・変えるは断る。消す・そのまま残すは通す', async () => {
  await 団体を用意する();
  assert.equal(
    (await 書く(持ち主, `groups/${団体}/members/m2`, { id: 'm2', name: '鈴木', personalId: 'K7MP3Y' }))
      .通った,
    false,
    '名簿に個人ID を足せた'
  );
  assert.ok((await 書く(持ち主, `groups/${団体}/members/m2`, { id: 'm2', name: '鈴木' })).通った);
  // 前から残っている個人ID：そのままなら直せる。変えるのは断る。消すのは通す
  await 書く('owner', `groups/${団体}/members/m3`, { id: 'm3', name: '佐藤', personalId: '1234' });
  assert.ok(
    (await 書く(持ち主, `groups/${団体}/members/m3`, { id: 'm3', name: '佐藤 花子', personalId: '1234' }))
      .通った
  );
  assert.equal(
    (await 書く(持ち主, `groups/${団体}/members/m3`, { id: 'm3', name: '佐藤', personalId: '9999' })).通った,
    false
  );
  assert.ok(
    (await 書く(持ち主, `groups/${団体}/members/m3`, { id: 'm3', name: '佐藤' })).通った,
    '残っている個人ID を消せない'
  );
  assert.equal(
    (await 書く(持ち主, `groups/${団体}/alumni/a1`, { id: 'a1', name: '卒業', personalId: 'K7MP3Z' })).通った,
    false
  );
  // 部員は自分の弓具だけ
  assert.ok(
    (await 書く(部員, `groups/${団体}/members/m1`, { equipments: [{ x: 1 }] }, { merge: true })).通った
  );
  assert.equal(
    (await 書く(部員, `groups/${団体}/members/m1`, { name: '別名' }, { merge: true })).通った,
    false
  );
});

test('B4：4 桁の証は止まる（12/3 から）。確認の済んでいない持ち主は使えない（猶予は 11/10 まで）', async () => {
  await 団体を用意する({ 証の個人ID: '1234' });
  assert.equal((await 読む(部員, `groups/${団体}`)).通った, false, '4 桁の証で読めた');
  await 書く('owner', `member_claims/anon-5`, { groupId: 団体, memberId: 'm1', personalId: 'K7MP3X' });
  assert.ok((await 読む({ uid: 'anon-5' }, `groups/${団体}`)).通った, '6 字の証で読めない');
  await 書く('owner', `member_claims/anon-6`, {
    groupId: 団体,
    memberId: 'm1',
    personalId: 'z'.repeat(32),
  });
  assert.ok((await 読む({ uid: 'anon-6' }, `groups/${団体}`)).通った, '招待の証で読めない');
  assert.equal((await 読む(確認前の持ち主, `groups/${団体}`)).通った, false, '確認前の持ち主が読めた');
  // 確認前の持ち主でも、切り替え（メールアドレスを直す）は頼める（確認の画面の案内）
  assert.ok(
    (
      await 書く(
        確認前の持ち主,
        `group_accounts/${団体}`,
        { pendingEmail: 'new@example.jp', pendingUid: 'owner-1' },
        { merge: true }
      )
    ).通った
  );
  assert.ok((await 読む(持ち主, `groups/${団体}`)).通った);
});

test('消すときの順：持ち主は控えを書いてから中身・帳面を消せる。控えは持ち主も読めない', async () => {
  await 団体を用意する();
  assert.ok((await 時刻を書く(持ち主, `deleted_accounts/${団体}`, 'deletedAt', 控えの形())).通った);
  assert.ok((await 書く(持ち主, `deleted_accounts/${団体}/sessions/s1`, { id: 's1' })).通った);
  assert.equal((await 読む(持ち主, `deleted_accounts/${団体}`)).通った, false);
  assert.ok((await 消す(持ち主, `groups/${団体}/sessions/s1`)).通った);
  assert.ok((await 消す(持ち主, `groups/${団体}`)).通った, '入り直して間もない持ち主が団体の文書を消せない');
  assert.ok((await 消す(持ち主, `group_accounts/${団体}/private/consent`)).通った);
  assert.ok((await 消す(持ち主, `group_accounts/${団体}`)).通った);
  // 消えた団体の番号では、控えが残るあいだ作れない（B2）
  assert.equal(
    (
      await 作る({ uid: 'x', email: 'other@example.jp', verified: true }, `group_accounts/${団体}`, {
        id: 団体,
        email: 'other@example.jp',
        verified: true,
      })
    ).通った,
    false
  );
  // 直す（updateDoc）の形も確かめる
  assert.equal((await 直す(部員, `groups/${団体}/config/app_settings`, { groupType: 'x' })).通った, false);
});

test('管理者の印（11/18）：招待リンクは印のある持ち主だけ。記録を消す・ゴミ箱・メンバー・設定は今までどおり。印は端末から書けない', async () => {
  await 団体を用意する();
  const 印の道 = `admin_sessions/${団体}_${持ち主.uid}_${ログインの時刻}`;
  const 招待の道 = `groups/${団体}/member_lookup/INV${'x'.repeat(29)}`;
  // 印が無い持ち主：招待は断る。記録を作る・消す・ゴミ箱・メンバー・設定・個人IDの行は通る（前から管理者モードなしでできる）
  assert.equal(
    (await 書く(持ち主, 招待の道, { memberId: 'm1', 形: 2, 招待: true })).通った,
    false,
    '印なしで招待の行を作れた'
  );
  assert.ok((await 書く(持ち主, `groups/${団体}/member_lookup/ABCDEF`, { memberId: 'm1', 形: 2 })).通った);
  assert.ok((await 書く(持ち主, `groups/${団体}/members/m2`, { id: 'm2', name: '佐藤 花' })).通った);
  assert.ok(
    (await 書く(持ち主, `groups/${団体}/config/app_settings`, { groupType: 'koukou' }, { merge: true }))
      .通った
  );
  assert.ok((await 書く(持ち主, `groups/${団体}/trash/s1`, { id: 's1' })).通った);
  assert.ok((await 消す(持ち主, `groups/${団体}/sessions/s1`)).通った);
  // 端末は印を書けない・読めない
  assert.equal(
    (await 書く(持ち主, 印の道, { expiresAt: new Date(Date.now() + 3600000) })).通った,
    false,
    '端末が印を書けた'
  );
  assert.equal((await 読む(持ち主, 印の道)).通った, false);
  // 期限の切れた印は効かない。期限内なら通る
  await 書く('owner', 印の道, {
    groupId: 団体,
    uid: 持ち主.uid,
    expiresAt: new Date(Date.now() - 1000),
    authTime: ログインの時刻,
  });
  assert.equal(
    (await 書く(持ち主, 招待の道, { memberId: 'm1', 形: 2, 招待: true })).通った,
    false,
    '切れた印で招待を作れた'
  );
  await 書く('owner', 印の道, {
    groupId: 団体,
    uid: 持ち主.uid,
    expiresAt: new Date(Date.now() + 3600000),
    authTime: ログインの時刻,
  });
  assert.ok(
    (await 書く(持ち主, 招待の道, { memberId: 'm1', 形: 2, 招待: true })).通った,
    '印で招待を作れない'
  );
});

test('卒業・退部にした部員は、団体も記録も読めない。在籍に戻すとまた読める（11/26 本人）', async () => {
  await 団体を用意する();
  const 名簿 = `groups/${団体}/members/m1`;
  const 読めるか = async () => (await 読む(部員, `groups/${団体}`)).通った;
  for (const [名, 中身] of [
    ['退部', { id: 'm1', name: '山田 太郎', enrollment: '退部' }],
    ['卒業', { id: 'm1', name: '山田 太郎', enrollment: '卒業' }],
    ['前の形の卒業生の印', { id: 'm1', name: '山田 太郎', isAlumni: true }],
    ['前の形の卒業年度', { id: 'm1', name: '山田 太郎', graduationYear: 2025 }],
  ]) {
    await 書く('owner', 名簿, 中身);
    assert.equal(await 読めるか(), false, `${名}の部員が団体を読めた`);
    assert.equal((await 読む(部員, `groups/${団体}/sessions/s1`)).通った, false, `${名}の部員が記録を読めた`);
    assert.equal(
      (await 作る(部員, `groups/${団体}/sessions/s9`, { id: 's9', archers: [{ name: 'a' }] })).通った,
      false,
      `${名}の部員が記録を作れた`
    );
  }
  // 在籍の項目があればそれが正（前の形の印が残っていても在籍に戻した人は読める）
  await 書く('owner', 名簿, { id: 'm1', name: '山田 太郎', enrollment: '在籍', graduationYear: 2025 });
  assert.ok(await 読めるか(), '在籍に戻した部員が読めない');
  // 項目の無い前の形の在籍・学年 0 の印・空の卒業年度は在籍
  await 書く('owner', 名簿, { id: 'm1', name: '山田 太郎', grade: 2, graduationYear: '', isAlumni: false });
  assert.ok(await 読めるか(), '前の形の在籍が読めない');
  // 自分の証は、退部しても読める・消せる（ログアウトの片付け）
  await 書く('owner', 名簿, { id: 'm1', name: '山田 太郎', enrollment: '退部' });
  assert.ok((await 読む(部員, `member_claims/${部員.uid}`)).通った, '退部した人が自分の証を読めない');
  assert.ok((await 消す(部員, `member_claims/${部員.uid}`)).通った, '退部した人が自分の証を消せない');
});

test('運営者が新しい団体の登録を止めているあいだ（unei/tome。12/24 本人）は、だれも団体を作れない。終わりを過ぎたら作れる', async (t) => {
  await 片付ける();
  const 新しい人 = { uid: 'new-1', email: 'club@example.jp', verified: true };
  let 番号 = 300000;
  const 作ってみる = async () => {
    const id = String(++番号);
    return (await 作る(新しい人, `group_accounts/${id}`, { id, email: 新しい人.email, verified: true }))
      .通った;
  };
  assert.ok(await 作ってみる(), '印が無ければ作れる');
  const 決める = (touroku) => 書く('owner', 'unei/tome', { touroku });
  await 決める(new Date(Date.now() + 60 * 1000));
  assert.equal(await 作ってみる(), false, '止めているのに作れた');
  // 終わりを決めない停止は、いちばん先の日時で書く
  await 決める(new Date('9999-12-31T23:59:59Z'));
  assert.equal(await 作ってみる(), false, '消すまで止めているのに作れた');
  // 終わりを過ぎた・外した・形が違う（運営者が書き間違えた）ときは、作れる
  for (const 値 of [new Date(Date.now() - 1000), null, 'きょう', 5]) {
    await 決める(値);
    assert.ok(await 作ってみる(), String(値));
  }
  await 欄を消す('owner', 'unei/tome', ['touroku']);
  assert.ok(await 作ってみる(), '欄が無い');
});

test('運営者の印（unei/tome）は、端末からは読めも書けもしない', async () => {
  await 団体を用意する();
  await 書く('owner', 'unei/tome', { touroku: new Date('9999-12-31T23:59:59Z') });
  for (const 人 of [null, 部員, 持ち主]) {
    assert.equal((await 読む(人, 'unei/tome')).通った, false);
    assert.equal((await 書く(人, 'unei/tome', { touroku: null })).通った, false);
    assert.equal((await 消す(人, 'unei/tome')).通った, false);
  }
});

test('運営者だけが書く欄（groups の liveStopped・liveCut・notice。12/24・12/25 本人）：ふだんの手順は通り、団体の持ち主も部員も、付けられない・外せない', async () => {
  await 団体を用意する();
  const 道 = `groups/${団体}`;
  await 書く('owner', `${道}/config/roles`, { 割り当て: { m1: 'unei' } });
  // 自分で付けることもできない（付けても困るのは自分だけだが、運営者の印と見分けが付かなくなる）
  const 印 = {
    liveStopped: new Date(),
    liveCut: true,
    notice: { id: 'a', text: 'お知らせ', to: 'all', at: 1, until: null },
  };
  for (const 名 of Object.keys(印))
    assert.equal((await 書く(持ち主, 道, { [名]: 印[名] }, { merge: true })).通った, false, 名);
  await 書く('owner', 道, 印, { merge: true });

  for (const 人 of [持ち主, 部員]) {
    const { fields } = (await 読む(人, 道)).中身;
    for (const 名 of Object.keys(印)) assert.ok(名 in fields, `団体の端末から、${名} を読めない`);
    assert.ok(
      (await 書く(人, 道, { groupName: '新しい名前' }, { merge: true })).通った,
      '団体名を変えられる'
    );
    assert.ok(
      (await 書く(人, 道, { liveSecret: 'h'.repeat(32), liveSecretRenew: false }, { merge: true })).通った,
      '合言葉を作り直せる'
    );
    for (const 名 of Object.keys(印)) {
      assert.equal((await 欄を消す(人, 道, [名])).通った, false, `${名} を外せた`);
      assert.equal((await 書く(人, 道, { [名]: false }, { merge: true })).通った, false, `${名} を倒せた`);
    }
    assert.equal((await 書く(人, 道, { groupName: '弓道部' })).通った, false, '印の無い形で書き直せた');
  }
});

test('止められている団体の文書を消して作り直しても、運営者の印は外れない（12/31）', async () => {
  await 団体を用意する();
  const 道 = `groups/${団体}`;
  const 中身 = { groupName: '弓道部', liveSecret: 'a'.repeat(32) };
  assert.equal((await 消す(持ち主, 道)).通った, false, '写しを書かずに消せた');
  await 書く('owner', 道, { liveStopped: 5 }, { merge: true });
  const 写す = (group) =>
    時刻を書く(持ち主, `deleted_accounts/${団体}`, 'deletedAt', { ...控えの形(), group });
  assert.equal((await 写す(中身)).通った, false, '印を抜いた写しを書けた');
  assert.ok((await 写す({ ...中身, liveStopped: 5 })).通った);
  assert.ok((await 消す(持ち主, 道)).通った);
  assert.equal((await 写す(中身)).通った, false, '消したあとに、印を抜いた写しへ書き換えられた');
  assert.ok((await 写す({ ...中身, liveStopped: 5 })).通った, 'やり直しで前の写しのまま書けない');
  assert.equal((await 書く(持ち主, 道, 中身)).通った, false, '印を外して作り直せた');
  // 印の無い団体は、前と同じに作れる。印を付けては作れない
  await 団体を用意する();
  await 消す('owner', 道);
  assert.equal((await 書く(持ち主, 道, { ...中身, notice: { id: 'a' } })).通った, false);
  assert.ok((await 書く(持ち主, 道, 中身)).通った);
});

test('「消す」の役の人は、記録を中身のままゴミ箱へ移し、中身のまま戻せる。書き換えては移せない（12/31）', async () => {
  await 団体を用意する();
  const 記録 = `groups/${団体}/sessions`;
  const ゴミ箱 = `groups/${団体}/trash`;
  const 元 = { id: 's1', createdBy: 'group', title: '練習', archers: [{ name: 'a', marks: ['○'] }] };
  await 書く('owner', `${記録}/s1`, 元);
  await 書く('owner', `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } });
  const 移す = (から, へ, 中身) =>
    一括で書く(部員, [
      { 道: `${へ}/s1`, 中身 },
      { 道: `${から}/s1`, 消す: true },
    ]);
  const 改 = { ...元, archers: [{ name: 'a', marks: ['×'] }] };
  const 印 = { syncStatus: 'trashed', lastModified: new Date(), deletedAt: new Date() };
  assert.equal((await 移す(記録, ゴミ箱, { ...改, ...印 })).通った, false, '書き換えてゴミ箱へ移せた');
  assert.equal((await 書く(部員, `${ゴミ箱}/s1`, 元)).通った, false, '記録を消さずにゴミ箱へ置けた');
  assert.ok((await 移す(記録, ゴミ箱, { ...元, ...印 })).通った, 'そのままゴミ箱へ移せない');
  assert.equal((await 書く(部員, `${ゴミ箱}/s1`, 改)).通った, false, 'ゴミ箱の中身を書き換えられた');
  assert.equal((await 移す(ゴミ箱, 記録, 改)).通った, false, '書き換えて戻せた');
  assert.ok((await 移す(ゴミ箱, 記録, { ...元, syncStatus: '同期済み' })).通った, 'そのまま戻せない');
  // 直す＋合言葉のある人（運営の役で合言葉を入れた）と持ち主は、中身が違っても移せる
  await 書く('owner', `admin_sessions/${団体}_${部員.uid}_${ログインの時刻}`, {
    expiresAt: new Date(Date.now() + 3600000),
    authTime: ログインの時刻,
  });
  assert.ok((await 移す(記録, ゴミ箱, { ...改, ...印 })).通った);
  assert.ok((await 書く(持ち主, `${ゴミ箱}/s1`, 元)).通った);
  // まだ雲に無い自分の記録（電波の無い所で付けて、送る前に消した）は、そのまま置ける。ほかの人の名では置けない
  await 消す('owner', `admin_sessions/${団体}_${部員.uid}_${ログインの時刻}`);
  const まだ = (createdBy) => 書く(部員, `${ゴミ箱}/s7`, { id: 's7', createdBy, archers: [] });
  assert.equal((await まだ('group')).通った, false);
  assert.ok((await まだ('m1')).通った);
});

test('ライブの合言葉の作り直し（11/26 本人）：メンバーを管理できる部員と持ち主だけ。合言葉と待ちの印のほかは変えられない', async () => {
  await 団体を用意する();
  const 道 = `groups/${団体}`;
  const 新しい = 'b'.repeat(32);
  // 役の無い部員（部員（自分））は作り直せない
  assert.equal(
    (await 書く(部員, 道, { liveSecret: 新しい }, { merge: true })).通った,
    false,
    '部員（自分）が合言葉を作り直せた'
  );
  // 運営（メンバーを管理できる）は作り直せる・待ちの印を立てて消せる
  await 書く('owner', `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } });
  assert.ok(
    (await 書く(部員, 道, { liveSecretRenew: true }, { merge: true })).通った,
    '運営が作り直し待ちの印を立てられない'
  );
  assert.ok(
    (await 書く(部員, 道, { liveSecret: 新しい, liveSecretRenew: false }, { merge: true })).通った,
    '運営が合言葉を作り直せない'
  );
  // 作り直したときの卒業・退部の人の一覧（liveSecretOut。11/28）も一緒に書ける。合言葉を変えずに一覧だけは書けない
  assert.ok(
    (
      await 書く(
        部員,
        道,
        { liveSecret: 'f'.repeat(32), liveSecretRenew: false, liveSecretOut: ['m9'] },
        { merge: true }
      )
    ).通った,
    '運営が一覧と一緒に作り直せない'
  );
  assert.equal(
    (await 書く(部員, 道, { liveSecretOut: ['m9', 'm8'] }, { merge: true })).通った,
    false,
    '合言葉を変えずに一覧だけ書けた（作り直しを止められる）'
  );
  assert.equal(
    (await 書く(部員, 道, { liveSecret: 'g'.repeat(32), liveSecretOut: 'm9' }, { merge: true })).通った,
    false,
    '一覧でないものを書けた'
  );
  // 短い合言葉・ほかの項目を一緒に変えるのは断る
  assert.equal((await 書く(部員, 道, { liveSecret: 'short' }, { merge: true })).通った, false);
  assert.equal(
    (await 書く(部員, 道, { liveSecret: 'c'.repeat(32), groupName: 'よそ' }, { merge: true })).通った,
    false,
    '合言葉と一緒に団体名を変えられた'
  );
  // 作った役でもメンバーを管理できれば作り直せる。メンバーを管理できない役は作り直せない
  await 書く('owner', `groups/${団体}/config/roles`, {
    役: { r_kakari: { 名: '出欠の係', 部品: ['付ける', '出欠'] } },
    割り当て: { m1: 'r_kakari' },
  });
  assert.equal(
    (await 書く(部員, 道, { liveSecret: 'd'.repeat(32) }, { merge: true })).通った,
    false,
    'メンバーを管理できない役が作り直せた'
  );
  // 持ち主はいつでも書ける
  assert.ok((await 書く(持ち主, 道, { liveSecret: 'e'.repeat(32) }, { merge: true })).通った);
});

test('部員の役（11/19）：役の無い部員は付けるだけ。見るだけは作れない。運営は消す・名簿・練習日・設定。直す・個人IDは合言葉も要る', async () => {
  await 団体を用意する();
  const 役の道 = `groups/${団体}/config/roles`;
  const 部員の印 = `admin_sessions/${団体}_${部員.uid}_${ログインの時刻}`;
  // 役の無い部員（部員（自分））：作る・射手を減らさない送り直しは通る。消す・ゴミ箱・名簿・練習日・設定は断る
  assert.ok((await 作る(部員, `groups/${団体}/sessions/s2`, { id: 's2', archers: [{ name: 'a' }] })).通った);
  assert.equal((await 消す(部員, `groups/${団体}/sessions/s1`)).通った, false, '部員（自分）が記録を消せた');
  assert.equal((await 書く(部員, `groups/${団体}/trash/s1`, { id: 's1' })).通った, false);
  assert.equal((await 書く(部員, `groups/${団体}/members/m2`, { id: 'm2', name: '佐藤 花' })).通った, false);
  assert.equal(
    (await 書く(部員, `groups/${団体}/officialPracticeDays/2026-11-19`, { date: '2026-11-19' })).通った,
    false
  );
  assert.equal(
    (await 書く(部員, `groups/${団体}/config/app_settings`, { groupType: 'koukou' }, { merge: true })).通った,
    false
  );
  // 部員は役の文書を読めるが書けない。持ち主も合言葉の印が無ければ書けない（読むのは文書があるときに確かめる。無いと 404）
  await 書く('owner', 役の道, { 役: {}, 割り当て: {} });
  assert.ok((await 読む(部員, 役の道)).通った, '部員が役を読めない');
  assert.equal(
    (await 書く(部員, 役の道, { 割り当て: { m1: 'unei' } })).通った,
    false,
    '部員が自分を運営にできた'
  );
  assert.equal(
    (await 書く(持ち主, 役の道, { 割り当て: { m1: 'unei' } })).通った,
    false,
    '印なしで役を割り当てられた'
  );
  await 書く('owner', `admin_sessions/${団体}_${持ち主.uid}_${ログインの時刻}`, {
    expiresAt: new Date(Date.now() + 3600000),
    authTime: ログインの時刻,
  });
  assert.ok(
    (await 書く(持ち主, 役の道, { 割り当て: { m1: 'miru' } })).通った,
    '管理者が役を割り当てられない'
  );

  // 見るだけ：読めるが、記録を作れない
  assert.ok((await 読む(部員, `groups/${団体}/sessions/s1`)).通った);
  assert.equal(
    (await 作る(部員, `groups/${団体}/sessions/s3`, { id: 's3', archers: [] })).通った,
    false,
    '見るだけが作れた'
  );

  // 運営：消す・ゴミ箱・名簿・練習日・設定・団体名は通る。射手を減らす直し・個人IDの表は合言葉の印が要る
  await 書く('owner', 役の道, { 割り当て: { m1: 'unei' } });
  assert.ok(
    (await 書く(部員, `groups/${団体}/members/m2`, { id: 'm2', name: '佐藤 花' })).通った,
    '運営が名簿を足せない'
  );
  assert.ok(
    (await 書く(部員, `groups/${団体}/officialPracticeDays/2026-11-19`, { date: '2026-11-19' })).通った
  );
  assert.ok(
    (await 書く(部員, `groups/${団体}/config/app_settings`, { groupType: 'koukou' }, { merge: true })).通った
  );
  assert.ok(
    (await 書く(部員, `groups/${団体}`, { groupName: '弓道部3' }, { merge: true })).通った,
    '運営が団体名を変えられない'
  );
  // 運営（メンバーを管理できる）はライブの合言葉を作り直せる（11/26 本人。卒業・退部・削除にしたとき。前は書き換えを断っていた）
  assert.ok(
    (await 書く(部員, `groups/${団体}`, { liveSecret: 'b'.repeat(32) }, { merge: true })).通った,
    '運営が合言葉を作り直せない'
  );
  assert.equal(
    (await 書く(部員, `groups/${団体}/sessions/s1`, { archers: [] }, { merge: true })).通った,
    false,
    '印なしで射手を消せた'
  );
  assert.equal(
    (await 読む(部員, `groups/${団体}/member_lookup/K7MP3X`)).通った,
    false,
    '印なしで個人IDを読めた'
  );
  assert.equal(
    (await 書く(部員, 役の道, { 割り当て: { m1: 'unei' } })).通った,
    false,
    '印なしで運営が役を書けた'
  );
  await 書く('owner', 部員の印, { expiresAt: new Date(Date.now() + 3600000), authTime: ログインの時刻 });
  assert.ok(
    (await 書く(部員, `groups/${団体}/sessions/s1`, { archers: [] }, { merge: true })).通った,
    '運営＋印で直せない'
  );
  assert.ok((await 読む(部員, `groups/${団体}/member_lookup/K7MP3X`)).通った, '運営＋印で個人IDを読めない');
  // 運営＋印は役を決められる（11/25 本人「運営の役の人もできる」。前は団体の口座だけ）
  assert.ok(
    (
      await 書く(部員, 役の道, {
        役: { r_x: { 名: '係', 部品: ['付ける'] } },
        割り当て: { m1: 'unei', m9: 'r_x' },
      })
    ).通った,
    '運営＋印で役を書けない'
  );
  assert.ok((await 消す(部員, `groups/${団体}/sessions/s1`)).通った, '運営が記録を消せない');
  // 作った役は、部品を全部持っていても役を決められない（最初からある運営の役だけ。11/25 本人「運営の役の人だけ」）
  await 書く('owner', 役の道, {
    役: {
      r_zenbu: { 名: '全部', 部品: ['全員を見る', '付ける', '直す', '消す', 'メンバー', '出欠', '設定'] },
    },
    割り当て: { m1: 'r_zenbu' },
  });
  assert.equal(
    (await 書く(部員, 役の道, { 割り当て: { m1: 'unei' } })).通った,
    false,
    '作った役（部品は全部）＋印で自分を運営にできた'
  );

  // 作った役：部品を団体が決める。消した役の人は部員（自分）
  await 書く('owner', 役の道, {
    役: { r_kakari: { 名: '出欠の係', 部品: ['付ける', '出欠'] } },
    割り当て: { m1: 'r_kakari' },
  });
  assert.ok(
    (await 書く(部員, `groups/${団体}/officialPracticeDays/2026-11-20`, { date: '2026-11-20' })).通った
  );
  assert.equal((await 書く(部員, `groups/${団体}/members/m3`, { id: 'm3', name: '鈴木 一' })).通った, false);
  await 書く('owner', 役の道, { 役: {}, 割り当て: { m1: 'r_kakari' } });
  assert.equal(
    (await 書く(部員, `groups/${団体}/officialPracticeDays/2026-11-21`, { date: '2026-11-21' })).通った,
    false
  );
  assert.ok(
    (await 作る(部員, `groups/${団体}/sessions/s4`, { id: 's4', archers: [] })).通った,
    '消した役の人が付けられない'
  );
});

test('一括（11/19）：部員が送れていない記録を 20 件まとめて送っても、決まりの中で読む回数の上限に当たらない', async () => {
  await 団体を用意する();
  const 記録 = (番) => ({
    道: `groups/${団体}/sessions/b${番}`,
    中身: { id: `b${番}`, archers: [{ name: 'a' }] },
  });
  // 役の無い部員（部員（自分））：記録を作るだけの一括
  const 部員の一括 = await 一括で書く(
    部員,
    Array.from({ length: 20 }, (_, 番) => 記録(番))
  );
  assert.ok(部員の一括.通った, '部員の一括が断られた：' + JSON.stringify(部員の一括.中身).slice(0, 300));
  // 運営＋管理者の印：射手を減らす直し・ゴミ箱・消すをまとめた一括（印の文書も読む）
  await 書く('owner', `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } });
  await 書く('owner', `admin_sessions/${団体}_${部員.uid}_${ログインの時刻}`, {
    expiresAt: new Date(Date.now() + 3600000),
    authTime: ログインの時刻,
  });
  const 運営の一括 = await 一括で書く(部員, [
    ...Array.from({ length: 10 }, (_, 番) => ({
      道: `groups/${団体}/sessions/b${番}`,
      中身: { id: `b${番}`, archers: [] },
    })),
    ...Array.from({ length: 5 }, (_, 番) => ({
      道: `groups/${団体}/trash/b${10 + 番}`,
      中身: { id: `b${10 + 番}` },
    })),
    ...Array.from({ length: 5 }, (_, 番) => ({ 道: `groups/${団体}/sessions/b${10 + 番}`, 消す: true })),
  ]);
  assert.ok(運営の一括.通った, '運営の一括が断られた：' + JSON.stringify(運営の一括.中身).slice(0, 300));
});

test('管理者の印は端末ごと（11/19 本人）：同じ団体のアカウントでも、ログインした時刻の違う端末には効かない', async () => {
  await 団体を用意する();
  const 招待の道 = `groups/${団体}/member_lookup/INV${'y'.repeat(29)}`;
  await 書く('owner', `admin_sessions/${団体}_${持ち主.uid}_${ログインの時刻}`, {
    expiresAt: new Date(Date.now() + 3600000),
    authTime: ログインの時刻,
  });
  // 合言葉を入れた端末（ログインの時刻が印と同じ）は通る
  assert.ok(
    (await 書く(持ち主, 招待の道, { memberId: 'm1', 形: 2, 招待: true })).通った,
    '入れた端末で招待を作れない'
  );
  // 同じアカウントで別に入った端末（ログインの時刻が違う）は断る。役を決めるのも同じ
  const 別の端末 = { ...持ち主, auth_time: ログインの時刻 - 600 };
  assert.equal(
    (await 書く(別の端末, 招待の道, { memberId: 'm1', 形: 2, 招待: true })).通った,
    false,
    '別の端末で招待を作れた'
  );
  assert.equal(
    (await 書く(別の端末, `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } })).通った,
    false,
    '別の端末で役を決められた'
  );
  // ログインの時刻の無い（前の形の）印は効かない
  await 書く('owner', `admin_sessions/${団体}_${持ち主.uid}_${ログインの時刻}`, {
    expiresAt: new Date(Date.now() + 3600000),
  });
  assert.equal(
    (await 書く(持ち主, `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } })).通った,
    false,
    '時刻の無い印で役を決められた'
  );
});

test('管理者の印を 2 台で（2026-12-11 本人「何台でも」）：置き場が端末（ログインの時刻）ごとなら、同じアカウントの 2 台とも通る。合言葉を入れていない端末は通らない', async () => {
  await 団体を用意する();
  const 招待の道 = `groups/${団体}/member_lookup/INV${'y'.repeat(29)}`;
  const 二台目 = { ...持ち主, auth_time: ログインの時刻 - 600 };
  const 入れていない端末 = { ...持ち主, auth_time: ログインの時刻 - 1200 };
  for (const 端末 of [持ち主, 二台目]) {
    await 書く('owner', `admin_sessions/${団体}_${持ち主.uid}_${端末.auth_time}`, {
      groupId: 団体,
      uid: 持ち主.uid,
      expiresAt: new Date(Date.now() + 3600000),
      authTime: 端末.auth_time,
    });
  }
  for (const 端末 of [持ち主, 二台目]) {
    assert.ok(
      (await 書く(端末, `groups/${団体}/config/roles`, { 割り当て: { m1: 'miru' } })).通った,
      `ログインの時刻 ${端末.auth_time} の端末で役を決められない`
    );
  }
  assert.ok(
    (await 書く(二台目, 招待の道, { memberId: 'm1', 形: 2, 招待: true })).通った,
    '二台目で招待を作れない'
  );
  assert.equal(
    (await 書く(入れていない端末, `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } })).通った,
    false,
    '合言葉を入れていない端末で役を決められた'
  );
  // 切れた印は効かない
  await 書く('owner', `admin_sessions/${団体}_${持ち主.uid}_${二台目.auth_time}`, {
    groupId: 団体,
    uid: 持ち主.uid,
    expiresAt: new Date(Date.now() - 1000),
    authTime: 二台目.auth_time,
  });
  assert.equal(
    (await 書く(二台目, `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } })).通った,
    false,
    '切れた印で役を決められた'
  );
});

test('前の置き場（{団体}_{uid}）の印はもう効かない（12/14 に外した。中継が新しい置き場に書くようになって 12 時間たった）', async () => {
  await 団体を用意する();
  await 書く('owner', `admin_sessions/${団体}_${持ち主.uid}`, {
    groupId: 団体,
    uid: 持ち主.uid,
    expiresAt: new Date(Date.now() + 3600000),
    authTime: ログインの時刻,
  });
  assert.equal(
    (await 書く(持ち主, `groups/${団体}/config/roles`, { 割り当て: { m1: 'miru' } })).通った,
    false,
    '前の置き場の印で役を決められた'
  );
  const 招待の道 = `groups/${団体}/member_lookup/INV${'z'.repeat(29)}`;
  assert.equal(
    (await 書く(持ち主, 招待の道, { memberId: 'm1', 形: 2, 招待: true })).通った,
    false,
    '前の置き場の印で招待を作れた'
  );
});

test('運営が足した人の個人ID（11/19 本人）：合言葉が無くても、同じ一括で名簿に今作る人の行だけ作れる', async () => {
  await 団体を用意する();
  await 書く('owner', `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } });
  const 名簿 = (id) => ({ 道: `groups/${団体}/members/${id}`, 中身: { id, name: '佐藤 花' } });
  const 行 = (個人ID, memberId, 足す = {}) => ({
    道: `groups/${団体}/member_lookup/${個人ID}`,
    中身: { memberId, 形: 2, updatedAt: new Date(), ...足す },
  });
  // アプリと同じ形（名簿と個人ID の行を 1 つの一括で）は通る。行を読む（ほかの人の個人ID を見る）のは合言葉が要る
  const 足した = await 一括で書く(部員, [名簿('m2'), 行('Q8RT2W', 'm2')]);
  assert.ok(
    足した.通った,
    '運営が足した人に個人ID を付けられない：' + JSON.stringify(足した.中身).slice(0, 300)
  );
  assert.equal(
    (await 読む(部員, `groups/${団体}/member_lookup/Q8RT2W`)).通った,
    false,
    '合言葉なしで行を読めた'
  );
  // 名簿に今いる人の行は作れない：行だけ・名簿を書き直しながら・行を足しただけの人（m2）にもう 1 つ
  assert.equal(
    (await 作る(部員, `groups/${団体}/member_lookup/Z3NB7K`, { memberId: 'm1', 形: 2 })).通った,
    false,
    '今いる人の個人ID を作れた'
  );
  assert.equal(
    (await 一括で書く(部員, [名簿('m1'), 行('Z3NB7K', 'm1')])).通った,
    false,
    '名簿を書き直しながら今いる人の個人ID を作れた'
  );
  assert.equal((await 一括で書く(部員, [行('Z3NB7K', 'm2')])).通った, false, '足した人にもう 1 つ作れた');
  // 名簿を作らずに、名簿に無い人の行だけ：断る
  assert.equal((await 一括で書く(部員, [行('Z3NB7K', 'm9')])).通った, false, '名簿に無い人の行を作れた');
  // 今ある行（m1 の K7MP3X）を、今作る人の行に書き換える：断る
  assert.equal(
    (await 一括で書く(部員, [名簿('m3'), 行('K7MP3X', 'm3')])).通った,
    false,
    '今ある個人ID の行を書き換えた'
  );
  // 招待の行・ほかの欄・前の形：断る
  assert.equal(
    (await 一括で書く(部員, [名簿('m3'), 行(`INV${'z'.repeat(29)}`, 'm3', { 招待: true })])).通った,
    false,
    '合言葉なしで招待の行を作れた'
  );
  assert.equal(
    (
      await 一括で書く(部員, [
        名簿('m3'),
        { 道: `groups/${団体}/member_lookup/Z3NB7K`, 中身: { memberId: 'm3' } },
      ])
    ).通った,
    false,
    '前の形の行を作れた'
  );
  // 役の無い部員（部員（自分））・見るだけは、名簿も行も作れない
  for (const 役 of [null, 'miru']) {
    await 書く('owner', `groups/${団体}/config/roles`, { 割り当て: 役 ? { m1: 役 } : {} });
    assert.equal(
      (await 一括で書く(部員, [名簿('m4'), 行('W5HC9P', 'm4')])).通った,
      false,
      `${役 || '部員（自分）'}が名簿と個人ID を作れた`
    );
  }
});

test('3 段目（11/19 本人）：全員を見るの無い役は記録とゴミ箱を直接読めない。見る役・直す等を持つ役・持ち主は読める。変わった印は時刻だけ', async () => {
  await 団体を用意する();
  await 書く('owner', `groups/${団体}/trash/t1`, { id: 't1', archers: [] });
  // 役の無い部員（部員（自分））：記録 1 件も一覧もゴミ箱も読めない。付ける（作る）はできる
  assert.equal((await 読む(部員, `groups/${団体}/sessions/s1`)).通った, false, '部員（自分）が記録を読めた');
  assert.equal(
    (await 絞って引く(部員, `groups/${団体}`, 'sessions', 'id', 's1')).通った,
    false,
    '部員（自分）が記録を引けた'
  );
  assert.equal((await 読む(部員, `groups/${団体}/trash/t1`)).通った, false, '部員（自分）がゴミ箱を読めた');
  assert.ok((await 作る(部員, `groups/${団体}/sessions/s5`, { id: 's5', archers: [{ name: 'a' }] })).通った);
  // 部員（全員）・見るだけ・出欠だけを持つ古い形の役（全員を見るが無くても、見るのが要る部品で読める）・運営は読める
  for (const 役 of [
    { 割り当て: { m1: 'zenin' } },
    { 割り当て: { m1: 'miru' } },
    { 割り当て: { m1: 'unei' } },
    { 役: { r1: { 名: '出欠の係', 部品: ['付ける', '出欠'] } }, 割り当て: { m1: 'r1' } },
  ]) {
    await 書く('owner', `groups/${団体}/config/roles`, 役);
    assert.ok((await 読む(部員, `groups/${団体}/sessions/s1`)).通った, '読めない：' + JSON.stringify(役));
    assert.ok(
      (await 読む(部員, `groups/${団体}/trash/t1`)).通った,
      'ゴミ箱を読めない：' + JSON.stringify(役)
    );
  }
  // 付けるだけ・設定だけを足した役（見るのが要る部品が無い）は読めない
  await 書く('owner', `groups/${団体}/config/roles`, {
    役: { r2: { 名: '設定の係', 部品: ['付ける', '設定'] } },
    割り当て: { m1: 'r2' },
  });
  assert.equal((await 読む(部員, `groups/${団体}/sessions/s1`)).通った, false);
  assert.ok((await 読む(持ち主, `groups/${団体}/sessions/s1`)).通った, '持ち主が読めない');
  assert.ok((await 読む(持ち主, `groups/${団体}/trash/t1`)).通った);

  // 変わった印：団体の中の人は、サーバーの時刻だけを書ける。ほかの欄・好きな時刻・ほかの名前の文書は断る
  const 印 = `groups/${団体}/changes/sessions`;
  assert.ok((await 時刻を書く(部員, 印, 'at')).通った, '部員が印を書けない');
  assert.ok((await 時刻を書く(持ち主, 印, 'at')).通った, '持ち主が印を書けない');
  assert.ok((await 読む(部員, 印)).通った, '部員が印を読めない');
  assert.equal((await 時刻を書く(部員, 印, 'at', { x: 1 })).通った, false, 'ほかの欄を書けた');
  assert.equal(
    (await 書く(部員, 印, { at: new Date(Date.now() + 3600000) })).通った,
    false,
    '好きな時刻を書けた'
  );
  assert.equal((await 時刻を書く(部員, `groups/${団体}/changes/other`, 'at')).通った, false);
  assert.equal((await 時刻を書く(よその人, 印, 'at')).通った, false, 'よその人が印を書けた');
  assert.equal((await 読む(よその人, 印)).通った, false, 'よその人が印を読めた');
});

test('4 段目（11/20 本人）：「直す」の無い部員は、自分が作った記録の送り直しだけ書き換えられる。作った人は変えられない', async () => {
  await 団体を用意する();
  const 道 = (id) => `groups/${団体}/sessions/${id}`;
  // 作る：作った人が自分か空（前の版で作ってまだ送れていない記録）は通る。ほかの人・団体は断る
  assert.ok((await 作る(部員, 道('s10'), { id: 's10', createdBy: 'm1', archers: [{ name: 'a' }] })).通った);
  assert.ok(
    (await 作る(部員, 道('s11'), { id: 's11', archers: [{ name: 'a' }] })).通った,
    '前の版の記録を作れない'
  );
  assert.equal(
    (await 作る(部員, 道('s12'), { id: 's12', createdBy: 'm2', archers: [] })).通った,
    false,
    'ほかの人が作ったことにして作れた'
  );
  assert.equal((await 作る(部員, 道('s13'), { id: 's13', createdBy: 'group', archers: [] })).通った, false);
  // 自分が作った記録の送り直し（丸ごと書く）は通る。射手を減らす・作った人を変えるは断る
  assert.ok(
    (await 書く(部員, 道('s10'), { id: 's10', createdBy: 'm1', archers: [{ name: 'a' }, { name: 'b' }] }))
      .通った,
    '自分が作った記録を送り直せない'
  );
  assert.equal(
    (await 書く(部員, 道('s10'), { id: 's10', createdBy: 'm1', archers: [] })).通った,
    false,
    '自分の記録でも射手を減らせた'
  );
  assert.equal(
    (await 書く(部員, 道('s10'), { id: 's10', createdBy: 'm2', archers: [{ name: 'a' }, { name: 'b' }] }))
      .通った,
    false,
    '作った人を書き換えた'
  );
  // 作った人の印の無い記録（自分が作った前の版の記録でも）・団体やほかの人が作った記録は書き換えられない
  await 書く('owner', 道('s14'), { id: 's14', createdBy: 'group', archers: [{ name: 'a' }] });
  await 書く('owner', 道('s15'), { id: 's15', createdBy: 'm2', archers: [{ name: 'a' }] });
  for (const id of ['s11', 's14', 's15'])
    assert.equal(
      (await 書く(部員, 道(id), { id, createdBy: 'm1', archers: [{ name: 'a' }, { name: 'b' }] })).通った,
      false,
      `${id} を部員が書き換えた`
    );
  // 直す＋管理者の合言葉の運営は、どの記録も直せる。持ち主もどれでも
  await 書く('owner', `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } });
  await 書く('owner', `admin_sessions/${団体}_${部員.uid}_${ログインの時刻}`, {
    expiresAt: new Date(Date.now() + 3600000),
    authTime: ログインの時刻,
  });
  assert.ok(
    (await 書く(部員, 道('s14'), { id: 's14', createdBy: 'group', archers: [] })).通った,
    '運営＋印で直せない'
  );
  assert.ok((await 書く(持ち主, 道('s15'), { id: 's15', archers: [] })).通った);
});

test('不具合の便り（11/21・S9）：アプリのいちばん長い便りは通る。型・長さの外れ・前の形の控え・遠い先の消す日時・10 秒以内の 2 通目は断る', async () => {
  await 片付ける();
  // アプリと同じ組み方（src/errorReport.js・src/errorReporter.js）で、切られる長さいっぱいの便りを作る
  const 便りの道具 = createRequire(import.meta.url)('../../src/errorReport.js');
  便りの道具.行動を捨てる();
  for (let i = 0; i < 40; i++) 便りの道具.行動を残す('名'.repeat(80), '中'.repeat(200));
  const 長い = (n, 字 = 'あ') => 字.repeat(n);
  const アプリの便り = Object.assign(
    便りの道具.送る形(
      便りの道具.不具合の便を組む(
        { message: 長い(2000), code: 長い(200), stack: 長い(5000, 'a') },
        {
          出どころ: 長い(200),
          団体id: 長い(100),
          役割: 長い(100),
          版: 長い(100),
          端末: 長い(500, 'x'),
          時刻: Date.now(),
        }
      )
    ),
    { createdAt: new Date(), expireAt: new Date(Date.now() + 90 * 86400000) }
  );
  便りの道具.行動を捨てる();
  assert.equal(アプリの便り.trail.length, 30);

  let 番 = 0;
  const 送る = (中身, uid = `anon-r${++番}`, 余分 = 0) => {
    const id = `r${++番}`;
    return 一括で書く({ uid }, [
      { 道: `errorReports/${id}`, 中身 },
      ...Array.from({ length: 余分 }, (_, i) => ({ 道: `errorReports/${id}x${i}`, 中身 })),
      { 道: `rate_limits/${uid}`, 中身: { reportId: id }, 時刻の欄: 'reportAt' },
    ]);
  };
  const 返り = await 送る(アプリの便り);
  assert.ok(返り.通った, `アプリの便りが断られた：${JSON.stringify(返り.中身).slice(0, 300)}`);

  const 今 = Date.now();
  for (const [名, 上書き] of [
    ['控えが前の形（地図）', { trail: [{ at: new Date(今), name: '保存', detail: '' }] }],
    ['控えが 31 件', { trail: Array.from({ length: 31 }, () => '00:00:00 保存') }],
    ['控えをつなぐと長すぎる', { trail: [長い(20001, 'a')] }],
    ['where が長すぎる', { where: 長い(401, 'a') }],
    ['code が文字列でない', { code: 403 }],
    ['stack が並び', { stack: ['a'] }],
    ['online が文字列', { online: 'yes' }],
    ['count が文字列', { count: '1' }],
    ['at が文字列', { at: '2026-11-21' }],
    ['消す日時が無い', { expireAt: null }],
    ['消す日時が 200 日先', { expireAt: new Date(今 + 200 * 86400000) }],
  ]) {
    assert.equal((await 送る({ ...アプリの便り, ...上書き })).通った, false, `${名} の便りが通った`);
  }

  // 同じ人が 10 秒以内に 2 通目
  assert.ok((await 送る(アプリの便り, 'anon-twice')).通った);
  assert.equal((await 送る(アプリの便り, 'anon-twice')).通った, false, '10 秒以内の 2 通目が通った');
  // まとめて書いても 1 通だけ（前は 1 回に 499 通まで通った。2027-01-02）
  assert.equal((await 送る(アプリの便り, 'anon-matome', 1)).通った, false, 'まとめ書きの 2 通目が通った');
  assert.equal((await 送る(アプリの便り, 'anon-matome', 50)).通った, false, 'まとめ書きの 51 通が通った');
  assert.ok((await 送る(アプリの便り, 'anon-matome')).通った);
});

test('お問い合わせ（11/28 本人）：版と端末を付けても付けなくても送れる。長すぎる・文字でないものは断る', async () => {
  await 団体を用意する();
  let 番 = 0;
  const 送る = (足す = {}, 人 = 持ち主) =>
    一括で書く(人, [
      {
        道: `inquiries/q${++番}`,
        中身: {
          email: '',
          content: '使い方を教えてください',
          imagesBase64: [],
          createdAt: new Date(),
          groupId: 団体,
          groupName: '',
          role: 'owner',
          memberId: '',
          memberName: '',
          ...足す,
        },
      },
      { 道: `rate_limits/${人.uid}`, 中身: {}, 時刻の欄: 'inquiryAt' },
    ]);
  assert.ok((await 送る()).通った, '版と端末なし（前の版のアプリ）が断られた');
  await 団体を用意する();
  assert.ok(
    (
      await 送る({
        appVersion: '2026-12-01-01',
        device: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      })
    ).通った,
    '版と端末つきが断られた'
  );
  for (const [名, 足す] of [
    ['版が長すぎる', { appVersion: 'a'.repeat(101) }],
    ['端末が長すぎる', { device: 'x'.repeat(601) }],
    ['版が数', { appVersion: 20261201 }],
    ['知らない欄', { other: 'x' }],
  ]) {
    await 団体を用意する();
    assert.equal((await 送る(足す)).通った, false, `${名} のお問い合わせが通った`);
  }
});

test('運営の管理者（11/22・S10）：メールの確認が済んでいないと、管理者として団体の一覧を引けない', async () => {
  await 団体を用意する();
  // 管理者のアドレスは決まりから読む（検査に写さない）
  const 管理者のアドレス = (決まりの字().match(/function isAdmin\(\)[\s\S]*?'([^']+@[^']+)'/) || [])[1];
  assert.ok(管理者のアドレス, '決まりから管理者のアドレスを読めない');
  const 確認済み = { uid: 'admin-1', email: 管理者のアドレス, verified: true };
  const 確認前 = { uid: 'admin-1', email: 管理者のアドレス, verified: false };
  // よその団体のメールで絞って引くのは、管理者だけができる
  assert.ok(
    (await 絞って引く(確認済み, '', 'group_accounts', 'email', 持ち主.email)).通った,
    '確認済みの管理者が引けない'
  );
  assert.equal(
    (await 絞って引く(確認前, '', 'group_accounts', 'email', 持ち主.email)).通った,
    false,
    '確認前の管理者が引けた'
  );
  assert.equal((await 絞って引く(よその人, '', 'group_accounts', 'email', 持ち主.email)).通った, false);
});

test('アカウントの削除（11/22・S6）：入り直してから 30 分を過ぎた端末は、団体の文書と帳面を消せない。記録を消すのは今までどおり', async () => {
  await 団体を用意する();
  const 前に入った持ち主 = { ...持ち主, auth_time: Math.floor(Date.now() / 1000) - 2 * 60 * 60 };
  assert.equal(
    (await 消す(前に入った持ち主, `group_accounts/${団体}`)).通った,
    false,
    '2 時間前に入った端末が帳面を消せた'
  );
  assert.equal(
    (await 消す(前に入った持ち主, `groups/${団体}`)).通った,
    false,
    '2 時間前に入った端末が団体の文書を消せた'
  );
  // 11/18 の決め：記録を消すのは合言葉なしで今までどおり
  assert.ok((await 消す(前に入った持ち主, `groups/${団体}/sessions/s1`)).通った, '記録を消せない');
  // 部員は入り直しても消せない
  assert.equal((await 消す(部員, `groups/${団体}`)).通った, false);
});

test('アカウントの削除の守りの残り（12/4・別の AI の案）：写しの形・入り直して間もないときだけ・親の写しが先', async () => {
  await 団体を用意する();
  const 前に入った持ち主 = { ...持ち主, auth_time: Math.floor(Date.now() / 1000) - 2 * 60 * 60 };
  // 入り直して 30 分を過ぎた端末は、個人用の文書を消せず、写しも書けない
  assert.equal(
    (await 消す(前に入った持ち主, `group_accounts/${団体}/private/consent`)).通った,
    false,
    '前に入った端末が private を消せた'
  );
  assert.equal(
    (await 時刻を書く(前に入った持ち主, `deleted_accounts/${団体}`, 'deletedAt', 控えの形())).通った,
    false,
    '前に入った端末が写しを書けた'
  );
  // 写しの形：アプリ（src/accountDeletion.js）が書く項目だけ・自分の団体ID・自分のアドレス・期限は 35 日先まで
  const 違う形 = [
    ['知らない項目', { ...控えの形(), at: 1 }],
    ['団体IDが違う', { ...控えの形(), id: '999999' }],
    ['アドレスが違う', { ...控えの形(), email: 'other@example.jp' }],
  ];
  for (const [名, 形] of 違う形) {
    assert.equal(
      (await 時刻を書く(持ち主, `deleted_accounts/${団体}`, 'deletedAt', 形)).通った,
      false,
      `${名}の写しを書けた`
    );
  }
  // 消した日時は雲の時刻だけ（端末の時計の数・日時は通さない）。期限（expireAt）は書かせない（12/4 の点検）
  const 端末の時計 = [
    ['消した日時が無い', 控えの形()],
    ['消した日時が端末の数', { ...控えの形(), deletedAt: Date.now() }],
    ['消した日時が端末の日時', { ...控えの形(), deletedAt: new Date() }],
  ];
  for (const [名, 形] of 端末の時計) {
    assert.equal((await 書く(持ち主, `deleted_accounts/${団体}`, 形)).通った, false, `${名}の写しを書けた`);
  }
  assert.equal(
    (
      await 時刻を書く(持ち主, `deleted_accounts/${団体}`, 'deletedAt', {
        ...控えの形(),
        expireAt: Date.now() + 30 * 86400000,
      })
    ).通った,
    false,
    '期限を書いた写しを書けた'
  );
  // 親の写しが無いうちは、下位を写せない
  assert.equal(
    (await 書く(持ち主, `deleted_accounts/${団体}/sessions/s1`, { id: 's1' })).通った,
    false,
    '親より先に下位を写せた'
  );
  // 雲の時刻で書けば通る（やり直しの上書きも）。親を書いたあとは下位を写せる（決まった名前の下位だけ）
  assert.ok(
    (await 時刻を書く(持ち主, `deleted_accounts/${団体}`, 'deletedAt', 控えの形())).通った,
    '雲の時刻の写しを書けない'
  );
  assert.ok(
    (await 時刻を書く(持ち主, `deleted_accounts/${団体}`, 'deletedAt', 控えの形())).通った,
    'やり直しで上書きできない'
  );
  assert.ok((await 書く(持ち主, `deleted_accounts/${団体}/sessions/s1`, { id: 's1' })).通った);
  assert.equal(
    (await 書く(持ち主, `deleted_accounts/${団体}/changes/sessions`, { at: 1 })).通った,
    false,
    '決まっていない下位を写せた'
  );
  assert.equal(
    (await 書く(前に入った持ち主, `deleted_accounts/${団体}/members/m1`, { id: 'm1' })).通った,
    false,
    '前に入った端末が下位を写せた'
  );
  // 個人IDの表を消すのも、入り直して間もないときだけ
  assert.equal(
    (await 消す(前に入った持ち主, `groups/${団体}/member_lookup/K7MP3X`)).通った,
    false,
    '前に入った端末が個人IDの表を消せた'
  );
  assert.ok((await 消す(持ち主, `groups/${団体}/member_lookup/K7MP3X`)).通った);
  assert.ok(
    (await 消す(持ち主, `group_accounts/${団体}/private/consent`)).通った,
    '入り直して間もない持ち主が private を消せない'
  );
});

test('運営の役の人を外せるのは団体と運営の役の人だけ（12/3 本人）：ほかの「メンバー」の役は名前などの直しまで', async () => {
  await 団体を用意する();
  await 書く('owner', `groups/${団体}/members/m2`, { id: 'm2', name: '主将', enrollment: '在籍' });
  await 書く('owner', `groups/${団体}/members/m3`, { id: 'm3', name: '新人', enrollment: '在籍' });
  await 書く('owner', `groups/${団体}/members/m4`, { id: 'm4', name: '先輩', enrollment: '卒業' });
  await 書く('owner', `groups/${団体}/config/roles`, {
    役: { r1: { 名: '名簿係', 部品: ['全員を見る', 'メンバー'] } },
    割り当て: { m1: 'r1', m2: 'unei', m4: 'unei' },
  });
  const 名簿 = (id, 中身) => 書く(部員, `groups/${団体}/members/${id}`, { id, ...中身 });
  assert.equal(
    (await 名簿('m2', { name: '主将', enrollment: '卒業' })).通った,
    false,
    '名簿係が運営の人を卒業にできた'
  );
  assert.equal(
    (await 名簿('m2', { name: '主将', enrollment: '退部' })).通った,
    false,
    '名簿係が運営の人を退部にできた'
  );
  assert.equal((await 消す(部員, `groups/${団体}/members/m2`)).通った, false, '名簿係が運営の人を削除できた');
  assert.ok(
    (await 名簿('m2', { name: '主将（直した）', enrollment: '在籍' })).通った,
    '名簿係が運営の人の名前を直せない'
  );
  assert.ok(
    (await 名簿('m4', { name: '先輩（直した）', enrollment: '卒業' })).通った,
    'もう卒業した人の直しが断られた'
  );
  assert.ok((await 名簿('m3', { name: '新人', enrollment: '退部' })).通った, '運営でない人を退部にできない');
  assert.ok((await 消す(部員, `groups/${団体}/members/m3`)).通った, '運営でない人を削除できない');
  // 運営の役の人と団体の持ち主は、運営の役の人も外せる
  await 書く('owner', `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei', m2: 'unei' } });
  assert.ok(
    (await 名簿('m2', { name: '主将', enrollment: '卒業' })).通った,
    '運営が運営の人を卒業にできない'
  );
  assert.ok((await 消す(持ち主, `groups/${団体}/members/m2`)).通った, '持ち主が運営の人を削除できない');
});

test('「消す」の役はゴミ箱から戻せる（ほかの人が作った記録も。12/3 本人）。ゴミ箱を残したままでは作れない', async () => {
  await 団体を用意する();
  await 書く('owner', `groups/${団体}/config/roles`, {
    役: { r2: { 名: '片付け係', 部品: ['全員を見る', '消す'] } },
    割り当て: { m1: 'r2' },
  });
  await 書く('owner', `groups/${団体}/trash/s9`, { id: 's9', createdBy: 'm7', archers: [] });
  const 記録 = (id) => ({ id, createdBy: 'm7', archers: [] });
  assert.equal(
    (await 作る(部員, `groups/${団体}/sessions/s8`, 記録('s8'))).通った,
    false,
    'ゴミ箱に無い記録を作れた'
  );
  assert.equal(
    (await 作る(部員, `groups/${団体}/sessions/s9`, 記録('s9'))).通った,
    false,
    'ゴミ箱を残したまま戻せた'
  );
  const 戻した = await 一括で書く(部員, [
    { 道: `groups/${団体}/trash/s9`, 消す: true },
    { 道: `groups/${団体}/sessions/s9`, 中身: 記録('s9') },
  ]);
  assert.ok(戻した.通った, '片付け係がゴミ箱から戻せない：' + JSON.stringify(戻した.中身).slice(0, 300));
});

test('消した人の役の割り当てが残る id で名簿を作り直しても、合言葉なしでは個人IDを付けられない', async () => {
  await 団体を用意する();
  await 書く('owner', `groups/${団体}/config/roles`, {
    役: { r1: { 名: '名簿係', 部品: ['全員を見る', 'メンバー'] } },
    割り当て: { m1: 'r1', m5: 'unei' },
  });
  const 足す = (id, 個人ID) =>
    一括で書く(部員, [
      { 道: `groups/${団体}/members/${id}`, 中身: { id, name: '新しい人' } },
      { 道: `groups/${団体}/member_lookup/${個人ID}`, 中身: { memberId: id, 形: 2, updatedAt: new Date() } },
    ]);
  assert.equal((await 足す('m5', 'Z9XW2Q')).通った, false, '運営の割り当ての残る id に個人IDを付けられた');
  const 新しい人 = await 足す('m6', 'Z8XW3Q');
  assert.ok(
    新しい人.通った,
    '新しい人に個人IDを付けられない：' + JSON.stringify(新しい人.中身).slice(0, 300)
  );
});

test('メールの切り替えの仕上げは、頼んだのと同じ口座だけ（pendingUid）。前の版の頼み（pendingUid なし）は前のまま', async () => {
  const 新 = 'new@example.jp';
  const 仕上げ = (人) =>
    書く(人, `group_accounts/${団体}`, {
      id: 団体,
      email: 新,
      previousEmail: 持ち主.email,
      ownerUid: 人.uid,
      verified: true,
    });
  await 団体を用意する({ 帳面: { pendingEmail: 新, pendingUid: 'owner-1' } });
  assert.equal(
    (await 仕上げ({ uid: 'other-9', email: 新, verified: true })).通った,
    false,
    '別の口座で仕上げられた'
  );
  assert.ok(
    (await 仕上げ({ uid: 'owner-1', email: 新, verified: true })).通った,
    '頼んだ口座で仕上げられない'
  );
  await 団体を用意する({ 帳面: { pendingEmail: 新 } });
  assert.ok(
    (await 仕上げ({ uid: 'owner-1', email: 新, verified: true })).通った,
    '前の版の頼みが仕上げられない'
  );
});

test('お問い合わせ：ほかの欄も型と長さを絞る（写真 6 枚・長い名前・数の個人IDは断る）', async () => {
  let 番 = 0;
  const 送る = (足す = {}) =>
    一括で書く(持ち主, [
      {
        道: `inquiries/r${++番}`,
        中身: {
          email: '',
          content: '使い方を教えてください',
          imagesBase64: ['a', 'b', 'c'],
          createdAt: new Date(),
          groupId: 団体,
          groupName: '弓道部',
          role: 'group',
          memberId: '',
          memberName: '',
          ...足す,
        },
      },
      { 道: `rate_limits/${持ち主.uid}`, 中身: {}, 時刻の欄: 'inquiryAt' },
    ]);
  await 団体を用意する();
  assert.ok((await 送る()).通った, 'アプリと同じ形（写真 3 枚）が断られた');
  for (const [名, 足す] of [
    ['写真 6 枚', { imagesBase64: ['a', 'b', 'c', 'd', 'e', 'f'] }],
    ['長い名前', { memberName: '名'.repeat(129) }],
    ['長い団体名', { groupName: '団'.repeat(201) }],
    ['数の個人ID', { memberId: 12345 }],
    ['長いメール', { email: 'a'.repeat(321) }],
  ]) {
    await 団体を用意する();
    assert.equal((await 送る(足す)).通った, false, `${名} のお問い合わせが通った`);
  }
});

test('切り替え途中の団体は、頼んだ口座だけが番号（pendingUid）で引ける（12/25。src/LoginScreen.js の 切り替え途中の団体を引く）', async () => {
  await 団体を用意する({ 帳面: { pendingEmail: 'new@example.jp', pendingUid: 'owner-1' } });
  // 確認のリンクを押したあとの口座：認証は新しいアドレス、帳面は前のアドレス
  const 切り替えた人 = { uid: 'owner-1', email: 'new@example.jp', verified: true };
  assert.ok(
    (await 絞って引く(切り替えた人, '', 'group_accounts', 'pendingUid', 'owner-1')).通った,
    '頼んだ口座が自分の団体を引けない'
  );
  const ほか = { uid: 'other-9', email: 'other@example.jp', verified: true };
  assert.equal(
    (await 絞って引く(ほか, '', 'group_accounts', 'pendingUid', 'owner-1')).通った,
    false,
    'ほかの人の切り替え途中の団体を引けた'
  );
  assert.equal((await 絞って引く(null, '', 'group_accounts', 'pendingUid', 'owner-1')).通った, false);
});

test('進級：600 人の学年と「済んだ」の印を 1 回で書ける（団体の口座・運営の役の人。500 件の上限は 2023 年に無くなった。12/30）', async () => {
  await 団体を用意する();
  await 書く('owner', `groups/${団体}/config/roles`, { 割り当て: { m1: 'unei' } });
  const 名簿 = Array.from({ length: 600 }, (_, 番) => ({
    道: `groups/${団体}/members/p${番}`,
    中身: { id: 'p' + 番, name: '部員' + 番, grade: 1 },
  }));
  assert.ok((await 一括で書く(持ち主, 名簿)).通った, '600 人の名簿を置けない');
  const 進級 = (学年) => [
    ...名簿.map(({ 道, 中身 }) => ({ 道, 中身: { ...中身, grade: 学年 } })),
    { 道: `groups/${団体}/config/app_settings`, 中身: { lastPromotionYear: 2020 + 学年 } },
  ];
  assert.ok((await 一括で書く(持ち主, 進級(2))).通った, '団体の口座で書けない');
  const 運営の = await 一括で書く(部員, 進級(3));
  assert.ok(運営の.通った, '運営の役の人で書けない：' + JSON.stringify(運営の).slice(0, 300));
});

test('お問い合わせは 2 分に 1 件まで。送った時刻の控えは、ずらす・消す・ほかの人のを触ることができない（2027-01-01）', async () => {
  await 団体を用意する();
  const 控え = `rate_limits/${持ち主.uid}`;
  let 番 = 0;
  const 問い合わせ = () => ({
    道: `inquiries/k${++番}`,
    中身: { email: '', content: '質問です', createdAt: new Date(), groupId: 団体 },
  });
  const 送る = () => 一括で書く(持ち主, [問い合わせ(), { 道: 控え, 中身: {}, 時刻の欄: 'inquiryAt' }]);
  assert.ok((await 送る()).通った, '1 件目が断られた');
  assert.equal((await 送る()).通った, false, '続けて 2 件目が通った');
  // 控えを今にせずに送る・昔の時刻にずらす・消す
  assert.equal((await 一括で書く(持ち主, [問い合わせ()])).通った, false, '控えなしで送れた');
  const 前 = (秒) => new Date(Date.now() - 秒 * 1000);
  assert.equal((await 書く(持ち主, 控え, { inquiryAt: 前(600) })).通った, false, '昔の時刻にずらせた');
  assert.equal((await 書く(持ち主, 控え, {})).通った, false, '控えの時刻を消せた');
  assert.equal((await 消す(持ち主, 控え)).通った, false, '控えを消せた');
  assert.equal((await 読む(部員, 控え)).通った, false, 'ほかの人の控えを読めた');
  assert.equal((await 時刻を書く(部員, 控え, 'inquiryAt', {})).通った, false, 'ほかの人の控えを書けた');
  // 100 秒前なら断り、130 秒前なら通る
  await 書く('owner', 控え, { inquiryAt: 前(100) });
  assert.equal((await 送る()).通った, false, '100 秒で 2 件目が通った');
  await 書く('owner', 控え, { inquiryAt: 前(130) });
  assert.ok((await 送る()).通った, '130 秒たっても送れない');
  // お問い合わせの番号（次の版のアプリが送る）も受け取る。長すぎるものは断る
  await 書く('owner', 控え, { inquiryAt: 前(130) });
  const 番号つき = (inquiryId) =>
    一括で書く(持ち主, [問い合わせ(), { 道: 控え, 中身: { inquiryId }, 時刻の欄: 'inquiryAt' }]);
  assert.equal((await 番号つき('k'.repeat(129))).通った, false, '長すぎる番号が通った');
  assert.ok((await 番号つき('k1')).通った, '番号つきで送れない');
});

test('ホームページへの掲載の答えは、設定を変えられる役の部員でも書けない（2027-01-01）', async () => {
  await 団体を用意する();
  await 書く('owner', `groups/${団体}/config/roles`, {
    役: { r_settei: { 名: '設定の係', 部品: ['見る', '付ける', '設定'] } },
    割り当て: { m1: 'r_settei' },
  });
  assert.ok(
    (await 書く(部員, `groups/${団体}/config/app_settings`, { groupType: 'koukou' }, { merge: true })).通った,
    '設定のある役の人が設定を変えられない'
  );
  assert.equal((await 書く(部員, `groups/${団体}/config/listing`, { ok: true })).通った, false);
  assert.ok((await 読む(部員, `groups/${団体}/config/listing`)).状態 !== 403, '部員が読めない');
  assert.ok((await 書く(持ち主, `groups/${団体}/config/listing`, { ok: true })).通った, '団体が書けない');
});

test('完全に消した記録の知らせ（2027-01-01 本人）：ゴミ箱から消せる人だけが、id とサーバーの時刻だけを置ける', async () => {
  await 団体を用意する();
  const 道 = (番) => `groups/${団体}/changes/kieta-abc12${番}`;
  const 中身 = { ids: ['s1', 's2'] };
  assert.ok((await 時刻を書く(持ち主, 道('a'), 'at', 中身)).通った, '持ち主が置けない');
  assert.ok((await 読む(部員, 道('a'))).通った, '部員が読めない');
  // 書き換え・取り消しはできない
  assert.equal((await 時刻を書く(持ち主, 道('a'), 'at', { ids: ['s3'] })).通った, false, '書き換えられた');
  assert.equal((await 消す(持ち主, 道('a'))).通った, false, '消せた');
  // 形の違うもの
  for (const [番, ほか] of [
    ['b', {}],
    ['c', { ids: [] }],
    ['d', { ids: 's1' }],
    ['e', { ids: Array.from({ length: 301 }, (_, i) => 's' + i) }],
    ['f', { ids: ['s1'], x: 1 }],
  ])
    assert.equal((await 時刻を書く(持ち主, 道(番), 'at', ほか)).通った, false, '形の違うものを置けた：' + 番);
  assert.ok(
    (await 時刻を書く(持ち主, 道('g'), 'at', { ids: Array.from({ length: 300 }, (_, i) => 's' + i) })).通った,
    '300 件を置けない'
  );
  assert.equal(
    (await 書く(持ち主, 道('h'), { ...中身, at: new Date(Date.now() + 3600000) })).通った,
    false,
    '好きな時刻を置けた'
  );
  assert.equal(
    (await 時刻を書く(持ち主, `groups/${団体}/changes/hoka-abc123`, 'at', 中身)).通った,
    false,
    'ほかの名前で置けた'
  );
  // 「消す」の無い部員・よその人は置けない。「消す」の役の部員は置ける
  assert.equal((await 時刻を書く(部員, 道('i'), 'at', 中身)).通った, false, '役の無い部員が置けた');
  assert.equal((await 時刻を書く(よその人, 道('j'), 'at', 中身)).通った, false, 'よその人が置けた');
  assert.equal((await 読む(よその人, 道('a'))).通った, false, 'よその人が読めた');
  await 書く('owner', `groups/${団体}/config/roles`, {
    役: { r2: { 名: '片付け係', 部品: ['全員を見る', '消す'] } },
    割り当て: { m1: 'r2' },
  });
  assert.ok((await 時刻を書く(部員, 道('k'), 'at', 中身)).通った, '「消す」の役の部員が置けない');
});
