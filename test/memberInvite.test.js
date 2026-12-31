/**
 * メンバーの招待リンク（src/memberInvite.js・src/groupLogin.js の 部員として入る）の検査。
 *
 *   npm test
 *
 * 決まり（firestore.rules）が通すかどうかは、検証環境で scripts/verify-invite.mjs が見る。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');
const 招 = require('../src/memberInvite');

const 団体 = '100001';
const 逆引きの道 = `groups/${団体}/member_lookup`;

/** 決まった乱数（検査用） */
const 決まった乱数 = (n) => ({
  getRandomValues: (桶) => {
    for (let i = 0; i < 桶.length; i++) 桶[i] = (n + i) & 255;
    return 桶;
  },
});

test('合言葉は 16 進 32 字（128 ビット）。推測できない乱数が無ければ作らない', () => {
  assert.match(招.合言葉を作る(決まった乱数(1)), /^[0-9a-f]{32}$/);
  assert.notStrictEqual(招.合言葉を作る(決まった乱数(1)), 招.合言葉を作る(決まった乱数(2)));
  assert.throws(() => 招.合言葉を作る({}), /作れません/);
});

test('リンクを作って読み戻せる。形の違うものは読まない', () => {
  const 合言葉 = 'a'.repeat(32);
  const リンク = 招.招待リンクを作る('https://kyudoscoremanager.web.app/', 団体, 合言葉);
  assert.strictEqual(リンク, `https://kyudoscoremanager.web.app/#招待=${団体}.${合言葉}`);
  assert.deepStrictEqual(招.URLから招待を取る(リンク), { 団体, 合言葉 });
  // ブラウザが # の後ろを符号にしたもの
  assert.deepStrictEqual(招.URLから招待を取る(`https://x/#${encodeURIComponent('招待')}=${団体}.${合言葉}`), {
    団体,
    合言葉,
  });
  assert.strictEqual(
    招.URLから招待を取る('https://x/#招待=100001.1234'),
    null,
    '個人ID のような短いものは受けない'
  );
  assert.strictEqual(招.URLから招待を取る('https://x/#招待=../x.' + 合言葉), null, '団体に変な字');
  assert.strictEqual(招.URLから招待を取る('https://x/#共有=abc'), null);
  assert.strictEqual(招.URLから招待を取る('https://x/'), null);
});

test('貼り付けで見えない空白や全角が混じったリンクも読む（団体は大文字にしない）', () => {
  const 合言葉 = 'a'.repeat(32);
  // LINE から貼ると末尾に幅の無い空白が付く。ブラウザはそれを %E2%80%8B にする
  assert.deepStrictEqual(招.URLから招待を取る(`https://x/#招待=${団体}.${合言葉}%E2%80%8B`), {
    団体,
    合言葉,
  });
  assert.deepStrictEqual(招.URLから招待を取る(`https://x/#招待=${団体}.${合言葉}\u200B`), { 団体, 合言葉 });
  // 全角の番号と合言葉
  assert.deepStrictEqual(招.URLから招待を取る(`https://x/#招待=１００００１.${'Ａ'.repeat(32)}`), {
    団体,
    合言葉,
  });
  // 古い団体の鍵の小文字はそのまま
  assert.deepStrictEqual(招.URLから招待を取る(`https://x/#招待=abC1.${合言葉}`), { 団体: 'abC1', 合言葉 });
});

function 用意() {
  const { store, 雲 } = ストアを用意する();
  store.setState({ activeGroupId: 団体, activeRole: 'group', isHydrated: true, isNetworkOnline: true });
  return { store, 雲, 道具: { Firestore: 雲.api, db: {} } };
}

test('作り直すと、前の合言葉は消えて新しいものだけが残る（個人ID の文書には触らない）', async () => {
  const { store, 雲, 道具 } = 用意();
  // 名簿にもいる人にする（名簿が空に見えるときは、名簿の整理は行を消さない）
  store.setState({ members: [{ id: 'm1', name: 'いる人', personalId: '1234' }] });
  雲.置く(逆引きの道, '1234', { memberId: 'm1', updatedAt: 1 });
  const 一つ目 = (await 招.招待を作り直す(道具, 団体, 'm1', { 乱数源: 決まった乱数(1) })).合言葉;
  assert.strictEqual((await 招.招待を探す(道具, 団体, 'm1')).合言葉, 一つ目);
  // 画面が知っている前の合言葉を渡す。書く前に雲へ問い合わせない
  let 問い合わせた = 0;
  const 数える道具 = Object.assign({}, 道具, {
    Firestore: Object.assign({}, 道具.Firestore, {
      getDocs: (...引数) => (問い合わせた++, 道具.Firestore.getDocs(...引数)),
    }),
  });
  const 作り直しの約束 = 招.招待を作り直す(数える道具, 団体, 'm1', {
    前の合言葉: 一つ目,
    乱数源: 決まった乱数(9),
  });
  assert.strictEqual(問い合わせた, 0, '書く前に雲へ問い合わせた');
  const 二つ目 = (await 作り直しの約束).合言葉;
  assert.strictEqual(雲.値(逆引きの道, 一つ目), undefined, '前の合言葉が消えていない');
  await 待つ(10);
  assert.notStrictEqual(一つ目, 二つ目);
  assert.deepStrictEqual(雲.中身(逆引きの道), ['1234', 二つ目].sort());
  assert.strictEqual(雲.値(逆引きの道, 二つ目).memberId, 'm1');
  assert.strictEqual(雲.値(逆引きの道, 二つ目).招待, true);
  assert.strictEqual(await 招.招待を取り消す(道具, 団体, 'm1'), 1);
  assert.deepStrictEqual(雲.中身(逆引きの道), ['1234']);
  assert.strictEqual(await 招.招待を探す(道具, 団体, 'm1'), null);
});

test('期限は作ってから 7 日。雲にも期限を置き、探すと期限も返る（切れたかは中継の /kojin が見る）', async () => {
  const { 雲, 道具 } = 用意();
  const 今 = Date.UTC(2026, 8, 24, 12, 0, 0);
  const 作った = await 招.招待を作り直す(道具, 団体, 'm1', { 乱数源: 決まった乱数(3), 今 });
  assert.strictEqual(招.招待の期限の日数, 7);
  assert.strictEqual(作った.期限, 今 + 7 * 86400000);
  const 置いた = 雲.値(逆引きの道, 作った.合言葉);
  assert.strictEqual(招.招待の期限(置いた), 今 + 7 * 86400000, '雲に期限（expiresAt）を置いていない');
  assert.deepStrictEqual(await 招.招待を探す(道具, 団体, 'm1'), 作った);
});

test('前の合言葉を知らないまま作っても、ほかに残っていた招待はあとで片付く', async () => {
  const { 雲, 道具 } = 用意();
  雲.置く(逆引きの道, 'a'.repeat(32), {
    memberId: 'm1',
    招待: true,
    expiresAt: new Date(Date.now() + 86400000),
  });
  雲.置く(逆引きの道, 'b'.repeat(32), {
    memberId: 'm2',
    招待: true,
    expiresAt: new Date(Date.now() + 86400000),
  });
  const 作った = await 招.招待を作り直す(道具, 団体, 'm1', { 乱数源: 決まった乱数(5) });
  await 待つ(20);
  assert.deepStrictEqual(
    雲.中身(逆引きの道),
    [作った.合言葉, 'b'.repeat(32)].sort(),
    'm1 の古い招待だけ消える'
  );
});

test('返りの遅い片付けが、あとから作り直した新しい招待を消さない', async () => {
  const { 雲, 道具 } = 用意();
  // 片付けの問い合わせだけを止めておき、作り直しのあとで返す（WebKit で遅れて返った形）
  const 止めた = [];
  const 遅い道具 = Object.assign({}, 道具, {
    Firestore: Object.assign({}, 道具.Firestore, {
      getDocs: (...引数) => new Promise((解く) => 止めた.push(() => 解く(道具.Firestore.getDocs(...引数)))),
    }),
  });
  const 今 = Date.now();
  const 一つ目 = await 招.招待を作り直す(遅い道具, 団体, 'm1', { 乱数源: 決まった乱数(1), 今 });
  const 二つ目 = await 招.招待を作り直す(遅い道具, 団体, 'm1', {
    前の合言葉: 一つ目.合言葉,
    乱数源: 決まった乱数(2),
    今: 今 + 1000,
  });
  // ここで 1 つ目の片付けが返る（このとき雲には 二つ目 だけがある）
  for (const 返す of 止めた.splice(0)) 返す();
  await 待つ(20);
  assert.deepStrictEqual(雲.中身(逆引きの道), [二つ目.合言葉], '作り直した新しい招待が消えた');
});

test('名簿の整理（syncMemberLookup）は、招待の合言葉を消さない。メンバーから外れた（消した）人のものだけ消す', async () => {
  const { store, 雲 } = 用意();
  store.setState({
    members: [{ id: 'm1', name: 'いる人' }],
    deletedMembers: { 外れた人: Date.now() },
  });
  雲.置く(逆引きの道, '1234', { memberId: 'm1' });
  雲.置く(逆引きの道, 'a'.repeat(32), { memberId: 'm1', 招待: true });
  雲.置く(逆引きの道, 'b'.repeat(32), { memberId: '外れた人', 招待: true });
  await store.getState().syncMemberLookup();
  await 待つ(10);
  assert.deepStrictEqual(雲.中身(逆引きの道), ['1234', 'a'.repeat(32)].sort());
});

test('名簿が空のとき（まだ読めていない）は、招待の合言葉を消さない', async () => {
  const { store, 雲 } = 用意();
  store.setState({ members: [] });
  雲.置く(逆引きの道, 'a'.repeat(32), { memberId: 'm1', 招待: true });
  await store.getState().syncMemberLookup();
  await 待つ(10);
  assert.deepStrictEqual(雲.中身(逆引きの道), ['a'.repeat(32)]);
});

test('最後の 1 人を消すと、その人の招待の合言葉も消える', async () => {
  const { store, 雲 } = 用意();
  store.setState({ members: [{ id: 'm1', name: 'いる人', personalId: '1234' }] });
  雲.置く(`groups/${団体}/members`, 'm1', { id: 'm1', name: 'いる人', personalId: '1234' });
  雲.置く(逆引きの道, '1234', { memberId: 'm1' });
  雲.置く(逆引きの道, 'a'.repeat(32), { memberId: 'm1', 招待: true });
  store.getState().deleteMember('m1');
  await 待つ(50);
  assert.deepStrictEqual(雲.中身(逆引きの道), []);
});

/** 偽の中継（/kojin）。鍵が 入れる鍵 なら入れて m1 を返し、ほかは見つからない */
const 偽のkojin = (入れる鍵) => ({
  中継がある: () => true,
  中継へfetch: async (_道, init) => {
    const { 鍵 } = JSON.parse(init.body);
    const 中身 = 鍵 === 入れる鍵 ? { 結果: '入れた', memberId: 'm1', 名前: '山田 太郎' } : { 結果: '見つからない' };
    return { ok: true, status: 200, json: async () => 中身 };
  },
});

test('部員として入る：途中で失敗したら、そのとき作った匿名の利用者を消す。入れたら消さない', async () => {
  const { 雲 } = 用意();
  const 合言葉 = 'f'.repeat(32);
  // 登録メールアドレスの確認が済んだ団体（済んでいない団体には入れない。2026-11-03）
  雲.置く('group_accounts', 団体, { id: 団体, email: 'owner@example.com', verified: true });
  雲.置く(逆引きの道, 合言葉, { memberId: 'm1', 招待: true, expiresAt: new Date(Date.now() + 86400000) });
  雲.置く(`groups/${団体}/members`, 'm1', { id: 'm1', name: '山田 太郎' });
  const 認証 = { currentUser: null };
  const 消した = [];
  let 出た = 0;
  let 番 = 0;
  const FirebaseAuth = {
    signInAnonymously: (auth) => {
      auth.currentUser = { uid: `anon-${++番}`, isAnonymous: true };
    },
    deleteUser: async (人) => {
      消した.push(人.uid);
      認証.currentUser = null;
    },
    signOut: async () => {
      出た++;
      認証.currentUser = null;
    },
  };
  const { 部員として入る } = require('../src/groupLogin');
  const 道具 = { Firestore: 雲.api, FirebaseAuth, db: {}, auth: 認証, 中継: 偽のkojin(合言葉) };
  await assert.rejects(部員として入る(道具, 団体, 'g'.repeat(32), '使えません'), /使えません/);
  assert.deepStrictEqual(消した, ['anon-1']);
  assert.strictEqual(認証.currentUser, null);
  await 部員として入る(道具, 団体, 合言葉);
  assert.deepStrictEqual(消した, ['anon-1'], '入れた人を消した');
  assert.strictEqual(認証.currentUser.uid, 'anon-2');
  // 消せないとき（入ってから時間が経ったなど）は出るだけ。元の知らせはそのまま返す
  FirebaseAuth.deleteUser = async () => {
    throw new Error('requires-recent-login');
  };
  await assert.rejects(部員として入る(道具, 団体, 'h'.repeat(32), '使えません'), /使えません/);
  assert.strictEqual(出た, 1);
  // メールで入っている人（匿名でない）に変わっていたら触らない
  FirebaseAuth.signInAnonymously = (auth) => {
    auth.currentUser = { uid: 'mail-1', isAnonymous: false };
  };
  FirebaseAuth.deleteUser = async (人) => 消した.push(人.uid);
  await assert.rejects(部員として入る(道具, 団体, 'i'.repeat(32), '使えません'), /使えません/);
  assert.deepStrictEqual(消した, ['anon-1']);
});

test('部員として入る：前から使っていた匿名の口座（入り直しの窓）は、打ち間違えても消さない', async () => {
  const { 雲 } = 用意();
  雲.置く('group_accounts', 団体, { id: 団体, email: 'owner@example.com', verified: true });
  const 前から = { uid: 'anon-old', isAnonymous: true };
  const 認証 = { currentUser: 前から };
  const 消した = [];
  let 出た = 0;
  const FirebaseAuth = {
    // すでに匿名で入っている端末では、Firebase は今の口座をそのまま返す
    signInAnonymously: async () => ({ user: 認証.currentUser }),
    deleteUser: async (人) => void 消した.push(人.uid),
    signOut: async () => void 出た++,
  };
  const { 部員として入る } = require('../src/groupLogin');
  await assert.rejects(
    部員として入る(
      { Firestore: 雲.api, FirebaseAuth, db: {}, auth: 認証, 中継: 偽のkojin('') },
      団体,
      'z'.repeat(32),
      '使えません'
    ),
    /使えません/
  );
  assert.deepStrictEqual(消した, [], 'まだ使えていた部員の口座を消した');
  assert.strictEqual(出た, 0);
  assert.strictEqual(認証.currentUser, 前から);
});

test('入り直しの窓：別の人の個人IDは断り、その人に書き換わった証と匿名の口座を消して出る。同じ人なら入れる', async () => {
  const { 同じ部員で入り直す } = require('../src/groupLogin');
  const { 雲 } = 用意();
  雲.置く('group_accounts', 団体, { id: 団体, email: 'owner@example.com', verified: true });
  const 認証 = { currentUser: { uid: 'anon-old', isAnonymous: true } };
  const 消した = [];
  const 道具 = {
    Firestore: 雲.api,
    FirebaseAuth: {
      signInAnonymously: async () => ({ user: 認証.currentUser }),
      deleteUser: async (人) => {
        消した.push(人.uid);
        認証.currentUser = null;
      },
      signOut: async () => {
        認証.currentUser = null;
      },
    },
    db: {},
    auth: 認証,
    // 本物の中継と同じに、入れるときに、いまの口座の所属の証を書き換える
    中継: {
      中継がある: () => true,
      中継へfetch: async (...引数) => {
        雲.置く('member_claims', 認証.currentUser.uid, { groupId: 団体, memberId: 'm1' });
        return 偽のkojin('H7K3NX').中継へfetch(...引数);
      },
    },
  };
  assert.deepStrictEqual(await 同じ部員で入り直す(道具, 団体, 'H7K3NX', 'm1'), {
    memberId: 'm1',
    名前: '山田 太郎',
  });
  assert.deepStrictEqual([消した, 雲.中身('member_claims')], [[], ['anon-old']], '同じ人を出した');
  // m2 の人が使っていた端末に、m1 の人の個人IDを入れた
  await assert.rejects(同じ部員で入り直す(道具, 団体, 'H7K3NX', 'm2'), /別の人の個人ID/);
  assert.deepStrictEqual(雲.中身('member_claims'), [], '前の人の口座が、別の人のものとして残った');
  assert.deepStrictEqual([消した, 認証.currentUser], [['anon-old'], null]);
});

test('団体から出る：部員は証と匿名の口座を消して出る。電波が無くて返らなくても待ちきらずに出る', async () => {
  const { 団体から出る } = require('../src/groupLogin');
  const 起きた = [];
  const 認証 = { currentUser: { uid: 'anon-9', isAnonymous: true } };
  const 道具 = (返らない) => ({
    Firestore: {
      doc: (_db, 集まり, id) => `${集まり}/${id}`,
      // 電波が無いと Firestore の書き込みは届くまで返らない
      deleteDoc: (場所) => (
        起きた.push(`消す ${場所}`),
        返らない ? new Promise(() => {}) : Promise.resolve()
      ),
    },
    FirebaseAuth: {
      deleteUser: async (人) => {
        起きた.push(`口座 ${人.uid}`);
        認証.currentUser = null;
      },
      signOut: async () => {
        起きた.push('出る');
        認証.currentUser = null;
      },
    },
    db: {},
    auth: 認証,
  });
  const 始め = Date.now();
  await 団体から出る(道具(true), 'member', 30);
  assert.ok(Date.now() - 始め < 1000, '証の削除を待ちきった');
  assert.deepStrictEqual(起きた, ['消す member_claims/anon-9', '口座 anon-9']);
  // 団体はログインから出るだけ（証も口座も消さない）
  起きた.length = 0;
  認証.currentUser = { uid: 'owner-1', isAnonymous: false };
  await 団体から出る(道具(false), 'group', 30);
  assert.deepStrictEqual(起きた, ['出る']);
  // 口座を消せない（入ってから日が経った）ときは出るだけ
  起きた.length = 0;
  認証.currentUser = { uid: 'anon-10', isAnonymous: true };
  const 消せない = 道具(false);
  消せない.FirebaseAuth.deleteUser = async () => {
    throw Object.assign(new Error('x'), { code: 'auth/requires-recent-login' });
  };
  await 団体から出る(消せない, 'member', 30);
  assert.deepStrictEqual(起きた, ['消す member_claims/anon-10', '出る']);
});

// ── 何度か送る（2026-10-24：雲の返事が戻らない回への予防）──
const { 何度か送る } = require('../src/memberInvite');

test('何度か送る：返事が戻らないときは上限で切って送り直し、通れば答えを返す', async () => {
  let 回 = 0;
  const 答え = await 何度か送る(
    () => {
      回++;
      return 回 < 3 ? new Promise(() => {}) : Promise.resolve('通った');
    },
    { 上限: 30, 間: 0 }
  );
  assert.equal(答え, '通った');
  assert.equal(回, 3);
});

test('何度か送る：通信の誤りは送り直し、決まりに断られたときは送り直さない', async () => {
  let 回 = 0;
  const 答え = await 何度か送る(
    () => {
      回++;
      return 回 === 1
        ? Promise.reject(Object.assign(new Error('x'), { code: 'unavailable' }))
        : Promise.resolve(1);
    },
    { 上限: 1000, 間: 0 }
  );
  assert.equal(答え, 1);
  assert.equal(回, 2);

  let 断られた回 = 0;
  await assert.rejects(
    何度か送る(
      () => {
        断られた回++;
        return Promise.reject(
          Object.assign(new Error('この招待リンクは使えません'), { code: 'permission-denied' })
        );
      },
      { 上限: 1000, 間: 0 }
    ),
    /使えません/
  );
  assert.equal(断られた回, 1);
});

test('何度か送る：入った直後は決まりの断りも送り直す。最後まで断られたら断りのまま投げる（12/12）', async () => {
  const 断り = () =>
    Promise.reject(
      Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })
    );
  let 回 = 0;
  const 答え = await 何度か送る(
    () => {
      回++;
      return 回 < 3 ? 断り() : Promise.resolve('引けた');
    },
    { 上限: 1000, 間: 0, 入った直後: true }
  );
  assert.equal(答え, '引けた');
  assert.equal(回, 3);

  let 断られた回 = 0;
  await assert.rejects(
    何度か送る(
      () => {
        断られた回++;
        return 断り();
      },
      { 回数: 4, 上限: 1000, 間: 0, 入った直後: true }
    ),
    (誤り) => 誤り.code === 'permission-denied'
  );
  assert.equal(断られた回, 4);
});

test('何度か送る：何度送っても戻らなければ「つながらない」として投げる', async () => {
  let 回 = 0;
  await assert.rejects(
    何度か送る(
      () => {
        回++;
        return new Promise(() => {});
      },
      { 回数: 3, 上限: 20, 間: 0 }
    ),
    (誤り) => 誤り.code === 'unavailable'
  );
  assert.equal(回, 3);
});

// ── 逆引き表を読む回数（11/2：同期のたびに表を全部読んでいた）──
/** 逆引き表を読んだ回数を数える */
function 読みを数える(雲) {
  const 元 = 雲.api.getDocs;
  const 数 = { 逆引き: 0 };
  雲.api.getDocs = async (集まり) => {
    if (集まり && String(集まり.道).endsWith('/member_lookup')) 数.逆引き++;
    return 元(集まり);
  };
  return 数;
}

test('逆引き表：名簿と削除の控えが前に合わせたときと同じなら読まない。変わったら読む', async () => {
  const { store, 雲 } = 用意();
  const 数 = 読みを数える(雲);
  雲.置く(逆引きの道, 'K7MP3X', { memberId: 'm1' });
  store.setState({ members: [{ id: 'm1', name: 'いる人' }] });
  await store.getState().syncMemberLookup();
  await store.getState().syncMemberLookup();
  assert.strictEqual(数.逆引き, 1, '変わっていないのに読んだ');
  assert.deepStrictEqual(store.getState().個人IDの表, { m1: 'K7MP3X' }, '読んだ表を店に持っていない');
  // 名前だけ変えても読まない（表に関わらない）
  store.setState({ members: [{ id: 'm1', name: '直した名前' }] });
  await store.getState().syncMemberLookup();
  assert.strictEqual(数.逆引き, 1);
  // 人が増えた・削除の控えが変わった → 読む
  store.setState({
    members: [
      { id: 'm1', name: '直した名前' },
      { id: 'm2', name: '増えた人' },
    ],
  });
  await store.getState().syncMemberLookup();
  assert.strictEqual(数.逆引き, 2);
  store.setState({ deletedMembers: { m9: Date.now() } });
  await store.getState().syncMemberLookup();
  assert.strictEqual(数.逆引き, 3);
});

test('逆引き表：起動したら（店を作り直したら）最初は必ず読む。控えから答えた表では済みにせず、個人ID も振らない', async () => {
  const 一台目 = 用意();
  一台目.store.setState({ members: [{ id: 'm1', name: 'いる人' }] });
  await 一台目.store.getState().ensurePersonalIds();
  const [振った] = 一台目.雲.中身(逆引きの道);
  assert.match(振った, /^[A-HJKMNP-Z2-9]{6}$/);
  // ほかの端末が表を壊した（行が消えた）
  一台目.雲.消す(逆引きの道, 振った);
  // 同じ雲・同じ名簿で起動し直す
  const { store } = ストアを用意する(一台目.雲);
  const 雲 = 一台目.雲;
  store.setState({ activeGroupId: 団体, activeRole: 'group', isHydrated: true, isNetworkOnline: true });
  const 数 = 読みを数える(雲);
  store.setState({ members: [{ id: 'm1', name: 'いる人' }] });
  雲.状態.控えから答える = true;
  assert.deepStrictEqual(
    await store.getState().ensurePersonalIds(),
    [],
    '控えから答えた表で個人ID を振った（A1）'
  );
  await store.getState().syncMemberLookup();
  assert.deepStrictEqual(雲.中身(逆引きの道), [], '控えから答えた表で書いた');
  雲.状態.控えから答える = false;
  const 振り直した = await store.getState().ensurePersonalIds();
  assert.strictEqual(振り直した.length, 1, '雲から読めたのに振らない');
  assert.ok(数.逆引き >= 3, '控えから答えた表で済みにした');
  assert.deepStrictEqual(雲.中身(逆引きの道), [振り直した[0].個人ID]);
});

test('逆引き表：名簿が空に見えるときは、個人ID の行も消さない', async () => {
  const { store, 雲 } = 用意();
  雲.置く(逆引きの道, '1234', { memberId: 'm1' });
  store.setState({ members: [] });
  await store.getState().syncMemberLookup();
  await 待つ(10);
  assert.deepStrictEqual(雲.中身(逆引きの道), ['1234']);
});

test('逆引き表：手元の名簿に見えないだけの人（ほかの端末で足したばかり）の行は消さない。同じ人の古い ID は消す', async () => {
  const { store, 雲 } = 用意();
  雲.置く(逆引きの道, 'K7MP3X', { memberId: 'm1' });
  雲.置く(逆引きの道, '1234', { memberId: 'm1' });
  雲.置く(逆引きの道, 'AB2CDE', { memberId: 'ほかの端末で足した人' });
  store.setState({ members: [{ id: 'm1', name: 'いる人' }] });
  await store.getState().syncMemberLookup();
  await 待つ(10);
  assert.deepStrictEqual(雲.中身(逆引きの道), ['AB2CDE', 'K7MP3X'].sort());
});

test('逆引き表：同時に 2 本走らせない。走っている間に変わったら、終わってから 1 回だけ見直す', async () => {
  const { store, 雲 } = 用意();
  const 数 = 読みを数える(雲);
  雲.置く(逆引きの道, 'K7MP3X', { memberId: 'm1' });
  雲.置く(逆引きの道, 'AB2CDE', { memberId: 'm2' });
  store.setState({ members: [{ id: 'm1', name: 'いる人' }] });
  const 一本目 = store.getState().syncMemberLookup();
  // 一本目が読んでいる間に、人が増えた
  store.setState({
    members: [
      { id: 'm1', name: 'いる人' },
      { id: 'm2', name: '増えた人' },
    ],
  });
  await Promise.all([一本目, store.getState().syncMemberLookup(), store.getState().syncMemberLookup()]);
  await 待つ(10);
  assert.strictEqual(数.逆引き, 2, '同時に読んだか、見直していない');
  assert.deepStrictEqual(store.getState().個人IDの表, { m1: 'K7MP3X', m2: 'AB2CDE' });
});

test('部員として入る：登録メールアドレスの確認が済んでいない団体には、匿名の利用者を作らずに断る', async () => {
  const { 雲 } = 用意();
  const 合言葉 = 'd'.repeat(32);
  雲.置く('group_accounts', 団体, { id: 団体, email: 'owner@example.com' });
  雲.置く(逆引きの道, 合言葉, { memberId: 'm1', 招待: true, expiresAt: new Date(Date.now() + 86400000) });
  雲.置く(`groups/${団体}/members`, 'm1', { id: 'm1', name: '山田 太郎' });
  const 認証 = { currentUser: null };
  let 匿名 = 0;
  const FirebaseAuth = { signInAnonymously: () => void 匿名++ };
  const { 部員として入る } = require('../src/groupLogin');
  await assert.rejects(
    部員として入る({ Firestore: 雲.api, FirebaseAuth, db: {}, auth: 認証 }, 団体, 合言葉),
    /確認が済んでいない/
  );
  assert.equal(匿名, 0, '匿名の利用者を作った');
});

test('部員として入る：中継（/kojin）が確かめて証を書く。端末は逆引き表を読まない。中継が無い・/kojin が無いときは入れない', async () => {
  const { 雲 } = 用意();
  雲.置く('group_accounts', 団体, { id: 団体, email: 'owner@example.com', verified: true });
  雲.置く(逆引きの道, 'K7MP3X', { memberId: 'm1' });
  雲.置く(`groups/${団体}/members`, 'm1', { id: 'm1', name: '山田 太郎' });
  const 認証 = { currentUser: null };
  let 番 = 0;
  const 消した = [];
  const FirebaseAuth = {
    signInAnonymously: async (auth) => void (auth.currentUser = { uid: `anon-${++番}`, isAnonymous: true }),
    deleteUser: async (人) => void (消した.push(人.uid), (認証.currentUser = null)),
    signOut: async () => void (認証.currentUser = null),
  };
  const 頼んだ = [];
  const 返事 = (状態, 中身) => ({ ok: 状態 >= 200 && 状態 < 300, status: 状態, json: async () => 中身 });
  let 中継の答え = 返事(200, { 結果: '入れた', memberId: 'm1', 名前: '山田 太郎' });
  const 中継 = {
    中継がある: () => true,
    中継へfetch: async (道, init) => (頼んだ.push([道, JSON.parse(init.body)]), 中継の答え),
  };
  const { 部員として入る } = require('../src/groupLogin');
  const 道具 = { Firestore: 雲.api, FirebaseAuth, db: {}, auth: 認証, 中継 };
  const 読んだ前 = 雲.読んだ ? 雲.読んだ.length : 0;
  assert.deepStrictEqual(await 部員として入る(道具, 団体, 'K7MP3X'), { memberId: 'm1', 名前: '山田 太郎' });
  assert.deepStrictEqual(頼んだ[0], ['/kojin', { 団体, 鍵: 'K7MP3X' }]);
  if (雲.読んだ)
    assert.ok(
      !雲.読んだ.slice(読んだ前).some((道) => String(道).includes('member_lookup')),
      '端末が逆引き表を読んだ'
    );
  // 見つからない：知らせて、今作った匿名の口座を消す
  認証.currentUser = null;
  中継の答え = 返事(200, { 結果: '見つからない' });
  await assert.rejects(部員として入る(道具, 団体, 'ZZZZZZ', '使えません'), /使えません/);
  assert.deepStrictEqual(消した, ['anon-2']);
  // 招待の期限切れ：期限切れの文で知らせる
  認証.currentUser = null;
  中継の答え = 返事(200, { 結果: '期限切れ' });
  await assert.rejects(部員として入る(道具, 団体, 'K7MP3X', '使えません', '期限切れ'), /期限切れ/);
  assert.deepStrictEqual(消した, ['anon-2', 'anon-3']);
  // 卒業・退部にした人（11/26 本人）：「卒業した」「退部した」、学年の無い団体などは「退会した」と知らせて、匿名の口座を消す
  const 断られる = async (中身, 文) => {
    認証.currentUser = null;
    中継の答え = 返事(200, { 結果: '在籍していない', ...中身 });
    await assert.rejects(部員として入る(道具, 団体, 'K7MP3X'), (誤り) => {
      assert.strictEqual(誤り.message, 文);
      return true;
    });
  };
  const 後ろ =
    'したメンバーはログインできません。続けて使うときは、団体の管理者に「在籍」に戻してもらってください。';
  await 断られる({ 在籍: '卒業', 種類: 'univ4', 呼び方: '' }, '卒業' + 後ろ);
  await 断られる({ 在籍: '退部', 種類: 'school3', 呼び方: '' }, '退部' + 後ろ);
  await 断られる({ 在籍: '退部', 種類: 'club', 呼び方: '' }, '退会' + 後ろ);
  await 断られる({ 在籍: '退部', 種類: 'custom', 呼び方: 'club' }, '退会' + 後ろ);
  await 断られる({ 在籍: '退部' }, '退部' + 後ろ);
  assert.deepStrictEqual(消した, ['anon-2', 'anon-3', 'anon-4', 'anon-5', 'anon-6', 'anon-7', 'anon-8']);
  // 運営者が、その団体か人のログインを止めている（12/24）：わけと連絡先を言って、匿名の口座を消す
  認証.currentUser = null;
  中継の答え = 返事(200, { 結果: '止めている' });
  await assert.rejects(部員として入る(道具, 団体, 'K7MP3X'), (誤り) => {
    assert.strictEqual(誤り.message, require('../src/groupLogin').止められている文);
    assert.match(誤り.message, /^このログインは止められています。.*@.*団体ID/);
    return true;
  });
  assert.strictEqual(消した.at(-1), 'anon-9');
  // 試しすぎ・届かない・App Check
  中継の答え = 返事(429, { error: 'x' });
  await assert.rejects(部員として入る(道具, 団体, 'K7MP3X'), /試した回数が多すぎます/);
  中継の答え = 返事(401, { error: 'x', 印: 'appcheck' });
  await assert.rejects(部員として入る(道具, 団体, 'K7MP3X'), /この端末の確認に失敗しました/);
  中継の答え = 返事(503, { error: 'x' });
  await assert.rejects(部員として入る(道具, 団体, 'K7MP3X'), /いまは確認できません/);
  // /kojin が無い（404）・403：前の道（逆引き表を直接引く）は今の決まりでは通らないので外した。分かる言葉で断る（12/11）
  for (const [状態, 中身] of [
    [404, { error: 'この道は中継しません' }],
    [403, { error: '部員のログインは匿名の口座で呼んでください' }],
  ]) {
    認証.currentUser = null;
    中継の答え = 返事(状態, 中身);
    await assert.rejects(部員として入る(道具, 団体, 'K7MP3X'), /いまは確認できません/);
  }
  // 中継の宛先が無い束：雲に問い合わせずに断る
  認証.currentUser = null;
  await assert.rejects(
    部員として入る(Object.assign({}, 道具, { 中継: { 中継がある: () => false } }), 団体, 'K7MP3X'),
    /いまは確認できません/
  );
});

test('部員として入る：12/3 を過ぎた 4 桁は、匿名の口座を作る前に分かる言葉で断る', async () => {
  let 作った = 0;
  const { 部員として入る } = require('../src/groupLogin');
  const 道具 = {
    Firestore: {},
    FirebaseAuth: { signInAnonymously: async () => void 作った++ },
    db: {},
    auth: { currentUser: null },
    今: Date.parse('2026-12-03T00:00:00Z'),
  };
  await assert.rejects(部員として入る(道具, 団体, '1234'), /4桁の個人IDは使えなくなりました/);
  assert.strictEqual(作った, 0);
});
