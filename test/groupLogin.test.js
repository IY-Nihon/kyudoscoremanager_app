/**
 * 団体のログインと、ログインに使うメールアドレスの切り替えの検査（src/groupLogin.js）。
 *
 *   npm test
 *
 * 前は updateEmail で即座に替えていたが、本番は「メール列挙の保護」が有効で必ず断られていた。
 * いまは新しいアドレスへ確認のメールを送り（verifyBeforeUpdateEmail）、リンクが開かれたら
 * 次のログインで帳面を追いつかせる。その順番をここで押さえる。
 * 決まり（firestore.rules）が通すかどうかは、検証環境で scripts/verify-email-change.mjs が見る。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 団体で入る, 切り替えを頼む, 前のアドレスを残す日数 } = require('../src/groupLogin');

/**
 * 偽の Firestore と認証。口座は { メール: パスワード }。口座の番号（uid）はメールから作る
 * （口座.uid で上書きできる。「元に戻す」は同じ口座のまま、アドレスだけが前のものに戻る）
 */
function 用意({ 帳面, 口座, 非公開 = null, 番号 = {}, 書けない = false, 送れない = null, 確認済み = [] }) {
  const 表 = new Map([['group_accounts/100001', Object.assign({}, 帳面)]]);
  if (非公開) 表.set('group_accounts/100001/private/consent', Object.assign({}, 非公開));
  const した = [];
  const 認証 = { 今: null };
  const Firestore = {
    doc: (db, ...道) => ({ 道: 道.join('/') }),
    getDoc: (場所) => ({ exists: () => 表.has(場所.道), data: () => 表.get(場所.道) }),
    setDoc: async (場所, 値, 選び) => {
      した.push(['setDoc', 値, 選び || null]);
      if (書けない) throw Object.assign(new Error('denied'), { code: 'permission-denied' });
      表.set(場所.道, 選び && 選び.merge ? Object.assign({}, 表.get(場所.道), 値) : Object.assign({}, 値));
    },
    updateDoc: async (場所, 値) => {
      した.push(['updateDoc', 値]);
      const 次 = Object.assign({}, 表.get(場所.道));
      for (const [k, v] of Object.entries(値)) if (v === '__消す') delete 次[k];
      表.set(場所.道, 次);
    },
    deleteField: () => '__消す',
  };
  const FirebaseAuth = {
    signInWithEmailAndPassword: (auth, メール, 合言葉) => {
      した.push(['入る', メール]);
      if (口座[メール] !== 合言葉) throw Object.assign(new Error('no'), { code: 'auth/invalid-credential' });
      認証.今 = {
        email: メール,
        uid: 番号[メール] || 'uid-' + メール,
        emailVerified: 確認済み.includes(メール),
      };
      return { user: 認証.今 };
    },
    verifyBeforeUpdateEmail: (user, 宛先) => {
      した.push(['確認を送る', user.email, 宛先]);
      if (送れない) throw Object.assign(new Error('x'), { code: 送れない });
    },
    signOut: async () => {
      した.push(['出る']);
      認証.今 = null;
    },
  };
  return { 道具: { Firestore, FirebaseAuth, db: {}, auth: 認証 }, 表, した, 認証 };
}
const 帳面の中身 = (表) => 表.get('group_accounts/100001');

// ── 団体で入る ──────────────────────────────────────────

test('ふだんのログイン：帳面の email で入り、帳面は書かない', async () => {
  const { 道具, した } = 用意({
    帳面: { id: '100001', email: 'a@example.com' },
    口座: { 'a@example.com': 'pw' },
  });
  assert.deepStrictEqual(await 団体で入る(道具, '100001', 'pw'), { id: '100001', メール: 'a@example.com' });
  assert.ok(!した.some((x) => x[0] === 'setDoc'));
});

test('ふだんのログイン：雲の返事が乱れた（unavailable）ときは帳面を読み直して入る。決まりに断られたときは読み直さない', async () => {
  const { 道具 } = 用意({
    帳面: { id: '100001', email: 'a@example.com' },
    口座: { 'a@example.com': 'pw' },
  });
  const 元の読み = 道具.Firestore.getDoc;
  let 回 = 0;
  道具.Firestore.getDoc = (場所) => {
    回++;
    if (回 === 1) throw Object.assign(new Error('offline'), { code: 'unavailable' });
    return 元の読み(場所);
  };
  assert.deepStrictEqual(await 団体で入る(道具, '100001', 'pw'), { id: '100001', メール: 'a@example.com' });
  assert.strictEqual(回, 2);
  回 = 0;
  道具.Firestore.getDoc = () => {
    回++;
    throw Object.assign(new Error('denied'), { code: 'permission-denied' });
  };
  await assert.rejects(団体で入る(道具, '100001', 'pw'), /denied/);
  assert.strictEqual(回, 1, '断られたのに読み直している');
});

test('切り替えが済んでいれば、新しいアドレスで入り直し、帳面を追いつかせる', async () => {
  // 確認のリンクが開かれて、認証のアドレスは b に替わっている
  const { 道具, 表 } = 用意({
    帳面: { id: '100001', email: 'a@example.com', pendingEmail: 'b@example.com' },
    口座: { 'b@example.com': 'pw' },
  });
  assert.deepStrictEqual(await 団体で入る(道具, '100001', 'pw'), { id: '100001', メール: 'b@example.com' });
  assert.deepStrictEqual(
    帳面の中身(表),
    {
      id: '100001',
      email: 'b@example.com',
      previousEmail: 'a@example.com',
      ownerUid: 'uid-b@example.com',
      verified: true,
    },
    '切り替え待ちが消え、「元に戻す」に備えて前のアドレスと口座の番号が残る。確認済みの印も付く（新しいアドレスは確認して替わった）'
  );
  assert.ok(
    表.get('group_accounts/100001/private/consent').emailSwitchedAt instanceof Date,
    '切り替えた日時は非公開の側'
  );
});

test('「元に戻す」が押されていれば、前のアドレスで入り直し、帳面を戻す', async () => {
  // 切り替えのあと、古いアドレス宛のリンクで認証のアドレスが a に戻った（口座は同じ）
  const { 道具, 表 } = 用意({
    帳面: { id: '100001', email: 'b@example.com', previousEmail: 'a@example.com', ownerUid: 'u1' },
    口座: { 'a@example.com': 'pw' },
    番号: { 'a@example.com': 'u1' },
  });
  assert.deepStrictEqual(await 団体で入る(道具, '100001', 'pw'), { id: '100001', メール: 'a@example.com' });
  assert.deepStrictEqual(帳面の中身(表), { id: '100001', email: 'a@example.com' });
});

test('「元に戻す」で戻った前のアドレスが確認済みなら、確認済みの印も残す（落とすと部員が入れない）', async () => {
  const { 道具, 表 } = 用意({
    帳面: {
      id: '100001',
      email: 'b@example.com',
      previousEmail: 'a@example.com',
      ownerUid: 'u1',
      verified: true,
    },
    口座: { 'a@example.com': 'pw' },
    番号: { 'a@example.com': 'u1' },
    確認済み: ['a@example.com'],
  });
  assert.deepStrictEqual(await 団体で入る(道具, '100001', 'pw'), { id: '100001', メール: 'a@example.com' });
  assert.deepStrictEqual(帳面の中身(表), { id: '100001', email: 'a@example.com', verified: true });
});

test('切り替えて 30 日が過ぎたら、次のログインで前のアドレスを帳面から消す', async () => {
  const 昔 = new Date(Date.now() - (前のアドレスを残す日数 + 1) * 86400000);
  const { 道具, 表 } = 用意({
    帳面: { id: '100001', email: 'b@example.com', previousEmail: 'a@example.com', ownerUid: 'u1' },
    口座: { 'b@example.com': 'pw' },
    非公開: { emailSwitchedAt: 昔 },
  });
  await 団体で入る(道具, '100001', 'pw');
  await new Promise((r) => setTimeout(r, 10)); // 片付けは待たずに走る
  assert.deepStrictEqual(帳面の中身(表), { id: '100001', email: 'b@example.com' });
});

test('30 日たっていなければ前のアドレスを残す。切り替えた日時が無ければ、いまから数える', async () => {
  const 近い = new Date(Date.now() - 86400000);
  const 残る = 用意({
    帳面: { id: '100001', email: 'b@example.com', previousEmail: 'a@example.com', ownerUid: 'u1' },
    口座: { 'b@example.com': 'pw' },
    非公開: { emailSwitchedAt: 近い },
  });
  await 団体で入る(残る.道具, '100001', 'pw');
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(帳面の中身(残る.表).previousEmail, 'a@example.com');

  const 無い = 用意({
    帳面: { id: '100001', email: 'b@example.com', previousEmail: 'a@example.com', ownerUid: 'u1' },
    口座: { 'b@example.com': 'pw' },
  });
  await 団体で入る(無い.道具, '100001', 'pw');
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(帳面の中身(無い.表).previousEmail, 'a@example.com');
  assert.ok(無い.表.get('group_accounts/100001/private/consent').emailSwitchedAt instanceof Date);
});

test('切り替え待ちがあっても、まだリンクが開かれていなければ今のアドレスで入る', async () => {
  const { 道具, 表 } = 用意({
    帳面: { id: '100001', email: 'a@example.com', pendingEmail: 'b@example.com' },
    口座: { 'a@example.com': 'pw' },
  });
  assert.strictEqual((await 団体で入る(道具, '100001', 'pw')).メール, 'a@example.com');
  assert.strictEqual(帳面の中身(表).pendingEmail, 'b@example.com', '切り替え待ちは残す');
});

test('パスワード違いは、切り替え待ちがあってもパスワード違いのまま', async () => {
  const { 道具, した } = 用意({
    帳面: { id: '100001', email: 'a@example.com', pendingEmail: 'b@example.com' },
    口座: { 'b@example.com': 'pw' },
  });
  await assert.rejects(団体で入る(道具, '100001', 'ちがう'), { code: 'auth/invalid-credential' });
  assert.ok(!した.some((x) => x[0] === 'setDoc'), '帳面は書かない');
});

test('帳面を追いつかせられなければ、出てから知らせる（入ったままにしない）', async () => {
  const { 道具, 認証 } = 用意({
    帳面: { id: '100001', email: 'a@example.com', pendingEmail: 'b@example.com' },
    口座: { 'b@example.com': 'pw' },
    書けない: true,
  });
  await assert.rejects(団体で入る(道具, '100001', 'pw'), /切り替えを仕上げられませんでした/);
  assert.strictEqual(認証.今, null);
});

test('無い団体IDは入れない', async () => {
  const { 道具 } = 用意({ 帳面: { id: '100001', email: 'a@example.com' }, 口座: {} });
  await assert.rejects(団体で入る(道具, '999999', 'pw'), /団体ID・メールアドレスかパスワード/);
});

// ── 切り替えを頼む ──────────────────────────────────────

test('切り替えを頼む：今のアドレスで入り、切り替え待ちを書いてから確認を送り、出る', async () => {
  const { 道具, 表, した, 認証 } = 用意({
    帳面: { id: '100001', email: 'a@example.com' },
    口座: { 'a@example.com': 'pw' },
  });
  assert.deepStrictEqual(await 切り替えを頼む(道具, '100001', 'pw', ' b@example.com '), {
    宛先: 'b@example.com',
  });
  assert.deepStrictEqual(
    した.map((x) => x[0]),
    ['入る', 'setDoc', '確認を送る', '出る'],
    '書いてから送る（先に送ると、リンクを開いたあと入り直せない）'
  );
  assert.deepStrictEqual(した[1][2], { merge: true });
  assert.deepStrictEqual(帳面の中身(表), {
    id: '100001',
    email: 'a@example.com',
    pendingEmail: 'b@example.com',
    // 頼んだ口座の番号（切り替えの途中は、決まりがこの口座か確認の済んだ口座しか持ち主として通さない）
    pendingUid: 'uid-a@example.com',
  });
  assert.deepStrictEqual(した[2], ['確認を送る', 'a@example.com', 'b@example.com']);
  assert.strictEqual(認証.今, null);
});

test('切り替えを頼む：切り替えの途中で決まりに断られたら、分かる言葉で知らせる。使い捨てのアドレスへは頼めない', async () => {
  const { 道具, 認証 } = 用意({
    帳面: { id: '100001', email: 'a@example.com', pendingEmail: 'c@example.com' },
    口座: { 'a@example.com': 'pw' },
    書けない: true,
  });
  await assert.rejects(切り替えを頼む(道具, '100001', 'pw', 'b@example.com'), /切り替えの途中です/);
  assert.strictEqual(認証.今, null, '断られたあとも入ったまま');
  const 二 = 用意({ 帳面: { id: '100001', email: 'a@example.com' }, 口座: { 'a@example.com': 'pw' } });
  await assert.rejects(切り替えを頼む(二.道具, '100001', 'pw', 'x@mailinator.com'), /使い捨て/);
  assert.ok(!二.した.some((x) => x[0] === '入る'), '使い捨てなのに入った');
});

test('切り替えを頼む：新しいアドレスは全角・見えない空白を直して小文字で書く（決まりは認証の小文字のメールと比べる）', async () => {
  const { 道具, 表, した } = 用意({
    帳面: { id: '100001', email: 'a@example.com' },
    口座: { 'a@example.com': 'pw' },
  });
  assert.deepStrictEqual(await 切り替えを頼む(道具, '100001', 'pw', 'Ｂ@Example.COM\u200B'), {
    宛先: 'b@example.com',
  });
  assert.strictEqual(帳面の中身(表).pendingEmail, 'b@example.com');
  assert.deepStrictEqual(した[2], ['確認を送る', 'a@example.com', 'b@example.com']);
});

test('切り替えを頼む：送れなければ切り替え待ちを消して知らせる', async () => {
  const { 道具, 表, 認証 } = 用意({
    帳面: { id: '100001', email: 'a@example.com' },
    口座: { 'a@example.com': 'pw' },
    送れない: 'auth/email-already-in-use',
  });
  await assert.rejects(切り替えを頼む(道具, '100001', 'pw', 'b@example.com'), {
    code: 'auth/email-already-in-use',
  });
  assert.deepStrictEqual(帳面の中身(表), { id: '100001', email: 'a@example.com' });
  assert.strictEqual(認証.今, null);
});

test('切り替えを頼む：パスワード違いなら何も書かない', async () => {
  const { 道具, した } = 用意({
    帳面: { id: '100001', email: 'a@example.com' },
    口座: { 'a@example.com': 'pw' },
  });
  await assert.rejects(切り替えを頼む(道具, '100001', 'ちがう', 'b@example.com'), {
    code: 'auth/invalid-credential',
  });
  assert.ok(!した.some((x) => x[0] === 'setDoc' || x[0] === '確認を送る'));
});

test('切り替えを頼む：今と同じアドレスは断る', async () => {
  const { 道具 } = 用意({ 帳面: { id: '100001', email: 'a@example.com' }, 口座: { 'a@example.com': 'pw' } });
  await assert.rejects(切り替えを頼む(道具, '100001', 'pw', 'A@example.com'), /今のメールアドレスと同じ/);
});

test('認証から届くメールは日本語にする（言語を指定しないと英語の雛形で届く）', () => {
  const 本体 = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'src', 'db.js'),
    'utf8'
  );
  assert.match(本体, /auth.languageCode = 'ja'/);
});

test('ID の形：英数字と _ - だけ。「/」などが混じれば雲へ問い合わせる前に断る（匿名の利用者も作らない）', async () => {
  const { IDの形か, 部員として入る } = require('../src/groupLogin');
  assert.equal(IDの形か('100001'), true);
  assert.equal(IDの形か('0a1b2c3d4e5f60718293a4b5c6d7e8f9'), true);
  for (const 悪い of ['', '../x', '100001/private', 'a b', 'あ', '1'.repeat(65), null, 123])
    assert.equal(IDの形か(悪い), false, String(悪い));
  let 匿名で入った = 0;
  let 読んだ = 0;
  const 道具 = {
    FirebaseAuth: { signInAnonymously: async () => void 匿名で入った++ },
    auth: {},
    Firestore: { doc: () => ({}), getDoc: async () => void 読んだ++ },
    db: {},
  };
  await assert.rejects(部員として入る(道具, '100001/x', '1234'), /正しくありません/);
  await assert.rejects(部員として入る(道具, '100001', '../1234'), /正しくありません/);
  assert.equal(匿名で入った, 0);
  assert.equal(読んだ, 0);
  await assert.rejects(団体で入る(道具, 'group_accounts/../x', 'pw'), /正しくありません/);
  assert.equal(読んだ, 0);
});

test('メールで団体に入る：団体ID の欄にメールアドレスが入っていたら、そのメールで入って自分の団体を引く（A32）', async () => {
  const { メールで団体に入る } = require('../src/groupLogin');
  const 認証 = { currentUser: null };
  let 出た = 0;
  const 道具 = (団体あり) => ({
    Firestore: {
      doc: (_db, ...道) => ({ 道: 道.join('/') }),
      collection: (_db, 道) => ({ 道 }),
      where: (欄, 比べ, 値) => ({ 欄, 値 }),
      query: (集まり, 絞り) => ({ 集まり, 絞り }),
      // 端末の控えから答える getDocs は使わない（雲に届かないと空を返し、「団体が見つかりません」と出していた。12/13）
      getDocs: async () => assert.fail('雲に聞かず、端末の控えで答える getDocs を使った'),
      getDocsFromServer: async (問い) => {
        assert.deepStrictEqual(
          問い.絞り,
          { 欄: 'email', 値: 'club@example.jp' },
          '自分のメールで絞っていない'
        );
        return {
          docs: 団体あり ? [{ id: '123456', data: () => ({ id: '123456', email: 'club@example.jp' }) }] : [],
        };
      },
    },
    FirebaseAuth: {
      signInWithEmailAndPassword: async (auth, メール, 合言葉) => {
        if (合言葉 !== 'pw') throw Object.assign(new Error('no'), { code: 'auth/invalid-credential' });
        auth.currentUser = { email: メール };
      },
      signOut: async () => void 出た++,
    },
    db: {},
    auth: 認証,
  });
  assert.deepStrictEqual(await メールで団体に入る(道具(true), ' Club@Example.jp ', 'pw'), {
    id: '123456',
    公開の団体ID: '123456',
    メール: 'club@example.jp',
  });
  await assert.rejects(メールで団体に入る(道具(true), 'club@example.jp', 'x'), {
    code: 'auth/invalid-credential',
  });
  await assert.rejects(メールで団体に入る(道具(false), 'club@example.jp', 'pw'), /団体が見つかりません/);
  assert.strictEqual(出た, 1, '団体が無いのに入ったまま');
});

test('メールで団体に入る：団体を引けなかったら（電波など）、見つからないとは言わず、その誤りのまま投げて入ったまま残さない', async () => {
  const { メールで団体に入る } = require('../src/groupLogin');
  const 認証 = { currentUser: null };
  let 出た = 0;
  const 道具 = {
    Firestore: {
      collection: (_db, 道) => ({ 道 }),
      where: (欄, 比べ, 値) => ({ 欄, 値 }),
      query: (集まり, 絞り) => ({ 集まり, 絞り }),
      getDocs: async () => assert.fail('雲に聞かず、端末の控えで答える getDocs を使った'),
      getDocsFromServer: async () => {
        throw Object.assign(new Error('雲に届かない'), { code: 'internal' });
      },
    },
    FirebaseAuth: {
      signInWithEmailAndPassword: async (auth, メール) => {
        auth.currentUser = { email: メール };
      },
      signOut: async () => void 出た++,
    },
    db: {},
    auth: 認証,
  };
  await assert.rejects(メールで団体に入る(道具, 'club@example.jp', 'pw'), (誤り) => {
    assert.equal(誤り.code, 'internal');
    assert.doesNotMatch(String(誤り.message), /見つかりません/);
    return true;
  });
  assert.strictEqual(出た, 1, '引けないのに入ったまま');
});

// ── 団体ログインを登録メールアドレスでも（2026-12-28 本人「うん」） ──
/**
 * 用意 の偽の雲に、自分の団体を引く問い合わせを足す。帳面たち は 団体ID → 帳面。口座の今のアドレスは 認証のメール で決める。
 * 決まり（group_accounts の list）と同じに、自分のメール・自分の番号（pendingUid）で絞った問い合わせだけ通す
 */
function メールの用意({ 帳面たち, 口座, 番号 = {}, 途中を断る = null }) {
  const 元 = 用意({ 帳面: {}, 口座, 番号, 確認済み: Object.keys(口座) });
  元.表.delete('group_accounts/100001');
  for (const [id, 中] of Object.entries(帳面たち)) 元.表.set(`group_accounts/${id}`, { id, ...中 });
  const { Firestore, FirebaseAuth, auth } = 元.道具;
  const 入る = FirebaseAuth.signInWithEmailAndPassword;
  FirebaseAuth.signInWithEmailAndPassword = async (a, メール, 合言葉) => {
    const 返り = 入る(a, メール, 合言葉);
    auth.currentUser = 返り.user;
    return 返り;
  };
  Object.assign(Firestore, {
    collection: (_db, 道) => ({ 道 }),
    where: (欄, _比べ, 値) => ({ 欄, 値 }),
    query: (_集まり, 絞り) => 絞り,
    getDocsFromServer: async ({ 欄, 値 }) => {
      assert.strictEqual(
        値,
        欄 === 'email' ? auth.currentUser.email : auth.currentUser.uid,
        '自分の物で絞っていない'
      );
      if (欄 === 'pendingUid' && 途中を断る) throw Object.assign(new Error('x'), { code: 途中を断る });
      return {
        docs: [...元.表]
          .filter(([道, 中]) => /^group_accounts\/[^/]+$/.test(道) && 中[欄] === 値)
          .map(([道, 中]) => ({ id: 道.split('/')[1], data: () => 中 })),
      };
    },
  });
  return 元;
}

test('メールで団体に入る：アドレスを変えている途中は、新しいアドレスで入り、団体IDで入ったときと同じに帳面を仕上げる', async () => {
  const { メールで団体に入る } = require('../src/groupLogin');
  const 帳面 = { email: 'old@x.jp', pendingEmail: 'new@x.jp', pendingUid: 'u1', verified: true };
  const 作る = () =>
    メールの用意({ 帳面たち: { 100001: 帳面 }, 口座: { 'new@x.jp': 'pw' }, 番号: { 'new@x.jp': 'u1' } });
  const メールで = 作る();
  assert.deepStrictEqual(await メールで団体に入る(メールで.道具, ' Ｎew＠x.jp', 'pw'), {
    id: '100001',
    公開の団体ID: '100001',
    メール: 'new@x.jp',
  });
  const IDで = 作る();
  await 団体で入る(IDで.道具, '100001', 'pw');
  assert.deepStrictEqual(帳面の中身(メールで.表), {
    id: '100001',
    email: 'new@x.jp',
    previousEmail: 'old@x.jp',
    ownerUid: 'u1',
    verified: true,
  });
  assert.deepStrictEqual(帳面の中身(メールで.表), 帳面の中身(IDで.表));
  assert.ok(メールで.表.get('group_accounts/100001/private/consent').emailSwitchedAt instanceof Date);
});

test('メールで団体に入る：途中の団体が無い・決まりが古くて引けないときは「見つかりません」。電波の誤りはそのまま投げる', async () => {
  const { メールで団体に入る } = require('../src/groupLogin');
  for (const [途中を断る, 文] of [
    [null, /団体が見つかりません/],
    ['permission-denied', /団体が見つかりません/],
    ['internal', /^x$/],
  ]) {
    const 元 = メールの用意({ 帳面たち: {}, 口座: { 'a@x.jp': 'pw' }, 途中を断る });
    await assert.rejects(メールで団体に入る(元.道具, 'a@x.jp', 'pw'), { message: 文 });
    assert.deepStrictEqual(元.した.at(-1), ['出る'], '入ったまま残した');
  }
});

test('メールで団体に入る：同じアドレスの団体が 2 つあれば、勝手に選ばず、団体IDを知らせて出る', async () => {
  const { メールで団体に入る } = require('../src/groupLogin');
  const 元 = メールの用意({
    帳面たち: { 100001: { email: 'a@x.jp' }, 100002: { email: 'a@x.jp' } },
    口座: { 'a@x.jp': 'pw' },
  });
  await assert.rejects(メールで団体に入る(元.道具, 'a@x.jp', 'pw'), /2 つ.*100001・100002.*団体ID/);
  assert.deepStrictEqual(元.した.at(-1), ['出る']);
});

test('メールで団体に入る：切り替えて 30 日が過ぎていたら、団体IDで入ったときと同じに前のアドレスを片付ける', async () => {
  const { メールで団体に入る } = require('../src/groupLogin');
  const 元 = メールの用意({
    帳面たち: { 100001: { email: 'a@x.jp', previousEmail: 'old@x.jp', ownerUid: 'u1' } },
    口座: { 'a@x.jp': 'pw' },
  });
  元.表.set('group_accounts/100001/private/consent', {
    emailSwitchedAt: new Date(Date.now() - (前のアドレスを残す日数 + 1) * 86400000),
  });
  await メールで団体に入る(元.道具, 'a@x.jp', 'pw');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepStrictEqual(帳面の中身(元.表), { id: '100001', email: 'a@x.jp' });
});

test('ログインできないときの文は、団体IDが無い・パスワード違い・口座が無いで同じ（どちらが違うか分からない）', async () => {
  const { 入れない文, 入れない訳 } = require('../src/groupLogin');
  assert.strictEqual(入れない文, '団体ID・メールアドレスかパスワードが正しくありません');
  const 元 = 用意({ 帳面: { id: '100001', email: 'a@x.jp' }, 口座: { 'a@x.jp': 'pw' } });
  const 文 = async (約束) =>
    入れない訳(
      await 約束.then(
        () => assert.fail('入れた'),
        (誤り) => 誤り
      )
    );
  assert.strictEqual(await 文(団体で入る(元.道具, '999999', 'pw')), 入れない文);
  assert.strictEqual(await 文(団体で入る(元.道具, '1/2', 'pw')), 入れない文);
  assert.strictEqual(await 文(団体で入る(元.道具, '100001', 'ちがう')), 入れない文);
  for (const code of ['auth/user-not-found', 'auth/wrong-password', 'auth/invalid-credential'])
    assert.strictEqual(入れない訳({ code }), 入れない文);
  assert.strictEqual(入れない訳({ code: 'auth/network-request-failed' }), null, 'ほかの誤りまで同じ文にした');
});

test('パスワードの決め直し：メールアドレスでも送れる。団体や口座が無くても、有るときと同じ文を返す', async () => {
  const { 決め直しを送る } = require('../src/groupLogin');
  const 道具 = (ある) => {
    const 元 = 用意({ 帳面: { id: '100001', email: 'a@x.jp', pendingEmail: 'new@x.jp' }, 口座: {} });
    元.道具.FirebaseAuth.sendPasswordResetEmail = async (_auth, 宛先) => {
      元.した.push(['決め直し', 宛先]);
      if (!ある) throw Object.assign(new Error('no'), { code: 'auth/user-not-found' });
    };
    return 元;
  };
  const 有る = 道具(true);
  const 文 = await 決め直しを送る(有る.道具, ' Ａ@X.jp ');
  assert.match(文, /団体があれば/);
  assert.deepStrictEqual(有る.した, [['決め直し', 'a@x.jp']]);
  assert.strictEqual(await 決め直しを送る(道具(false).道具, 'a@x.jp'), 文);
  // 団体ID のときは今までどおり：切り替えを頼んだ新しいアドレスにも送る。無い団体ID は断る
  const 番号で = 道具(true);
  assert.match(await 決め直しを送る(番号で.道具, '１００００１'), /新しいアドレスにも/);
  assert.deepStrictEqual(番号で.した, [
    ['決め直し', 'a@x.jp'],
    ['決め直し', 'new@x.jp'],
  ]);
  await assert.rejects(決め直しを送る(道具(true).道具, '999999'), /入力内容を確認/);
});
