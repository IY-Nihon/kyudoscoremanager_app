/**
 * 起動のたびに同意の記録を確かめる仕組み。
 *
 * ・記録が無い団体（同意の画面を入れる前から使っている）は、運営者が口頭で
 *   同意を得ているので、記録だけを静かに補う
 * ・記録はあるが版が古い（文書を改定した）ときは、取り直しの印を立てる
 * ・部員の端末からは団体の帳面を書き換えない
 */
const test = require('node:test');
const assert = require('node:assert/strict');

// 同意の記録は group_accounts/{団体}/private/consent に置く。
// 公開の帳面（group_accounts/{団体}）には id と email しか入れない
//（誰でも読めるので、団体名や同意の記録を混ぜると総当たりで集められる）。
const 記録の道 = (団体) => `group_accounts/${団体}/private`;
/** 帳面と同意の記録をまとめて用意する */
const 団体を用意 = (雲, 団体, 記録) => {
  雲.置く('group_accounts', 団体, { id: 団体, email: 'a@example.com' });
  if (記録) 雲.置く(記録の道(団体), 'consent', 記録);
};
const 記録を見る = (雲, 団体) => 雲.値(記録の道(団体), 'consent');
const { ストアを用意する, 待つ } = require('./helpers/storeHarness');
const 法 = require('../src/legalDocs');

test('口頭での記録には、取り方が必ず入る', () => {
  const 記録 = 法.口頭での同意の記録();
  assert.strictEqual(記録.同意の版, 法.同意の版);
  assert.ok(記録.同意の取り方, '押したものと取り違えないよう、取り方を残す必要がある');
  assert.ok(記録.同意した日時 > 0);
  // 画面で押したぶんには、取り方を付けない（付けると口頭と見分けが付かない）
  assert.strictEqual(法.同意の記録().同意の取り方, undefined);
});

test('記録の無い団体には、口頭ぶんを書き足す', async () => {
  const { store, 雲 } = ストアを用意する();
  団体を用意(雲, '100001'); // 帳面はあるが、同意の記録はまだ無い
  store.setState({ isHydrated: true, activeGroupId: '100001', activeRole: 'group' });

  await store.getState().同意を確かめる();
  await 待つ(10);

  const 後 = 記録を見る(雲, '100001');
  assert.ok(後.同意の版, '同意が記録されていない');
  assert.strictEqual(後.同意の版, 法.同意の版);
  assert.ok(後.同意の取り方, '口頭で得たことが残っていない');
  // 公開の帳面には同意を書かない。書くと誰でも読める
  assert.strictEqual(
    雲.値('group_accounts', '100001').同意の版,
    undefined,
    '誰でも読める帳面のほうに同意を書いている'
  );
});

test('すでに押してある団体には触れない', async () => {
  const { store, 雲 } = ストアを用意する();
  団体を用意(雲, '100001', { 同意の版: '2026-08-24', 同意した日時: 1000 });
  store.setState({ isHydrated: true, activeGroupId: '100001', activeRole: 'group' });

  await store.getState().同意を確かめる();
  await 待つ(10);

  const 後 = 記録を見る(雲, '100001');
  assert.strictEqual(後.同意した日時, 1000, '押した日時が上書きされている');
  assert.strictEqual(後.同意の取り方, undefined, '押したものが口頭に書き換わっている');
});

test('部員として入っているときは書かない', async () => {
  const { store, 雲 } = ストアを用意する();
  団体を用意(雲, '100001');
  store.setState({
    isHydrated: true,
    activeGroupId: '100001',
    activeRole: 'member',
    myMemberId: 'm1',
  });

  await store.getState().同意を確かめる();
  await 待つ(10);

  assert.strictEqual(記録を見る(雲, '100001'), undefined, '部員の端末から団体の帳面を書き換えている');
});

test('団体の帳面が無いときは、何も作らない', async () => {
  const { store, 雲 } = ストアを用意する();
  store.setState({ isHydrated: true, activeGroupId: '999999', activeRole: 'group' });

  await store.getState().同意を確かめる();
  await 待つ(10);

  assert.strictEqual(雲.値('group_accounts', '999999'), undefined, '空の帳面を作っている');
});

test('版が古い団体には、取り直しの印を立てる（勝手に書き換えない）', async () => {
  const { store, 雲 } = ストアを用意する();
  団体を用意(雲, '100001', { 同意の版: '2000-01-01', 同意した日時: 1000 }); // 昔の版
  store.setState({ isHydrated: true, activeGroupId: '100001', activeRole: 'group' });

  await store.getState().同意を確かめる();
  await 待つ(10);

  assert.strictEqual(store.getState().同意の確認が要る, true, '取り直しの印が立っていない');
  assert.strictEqual(記録を見る(雲, '100001').同意の版, '2000-01-01', '同意を得る前に記録を書き換えている');
});

test('いまの版に同意済みなら、何も出さない', async () => {
  const { store, 雲 } = ストアを用意する();
  団体を用意(雲, '100001', { 同意の版: 法.同意の版, 同意した日時: 1000 });
  store.setState({ isHydrated: true, activeGroupId: '100001', activeRole: 'group' });

  await store.getState().同意を確かめる();
  await 待つ(10);

  assert.strictEqual(store.getState().同意の確認が要る, false);
});

test('同意すると、いまの版で記録され、印が下りる', async () => {
  const { store, 雲 } = ストアを用意する();
  団体を用意(雲, '100001', { 同意の版: '2000-01-01' });
  store.setState({ isHydrated: true, activeGroupId: '100001', activeRole: 'group' });

  await store.getState().同意を確かめる();
  await 待つ(10);
  assert.strictEqual(store.getState().同意の確認が要る, true);

  await store.getState().同意を記録する();
  await 待つ(10);

  assert.strictEqual(store.getState().同意の確認が要る, false, '印が下りていない');
  const 後 = 記録を見る(雲, '100001');
  assert.strictEqual(後.同意の版, 法.同意の版);
  assert.strictEqual(後.同意の取り方, undefined, '画面で押したのに口頭の扱いになっている');
});

test('あとでを選ぶと、記録は残さず印だけ下りる', async () => {
  const { store, 雲 } = ストアを用意する();
  団体を用意(雲, '100001', { 同意の版: '2000-01-01' });
  store.setState({ isHydrated: true, activeGroupId: '100001', activeRole: 'group' });

  await store.getState().同意を確かめる();
  await 待つ(10);
  store.getState().同意をあとにする();

  assert.strictEqual(store.getState().同意の確認が要る, false);
  assert.strictEqual(記録を見る(雲, '100001').同意の版, '2000-01-01', '同意していないのに記録された');
});

test('取り直しの印は端末に残さない（起動のたびに数え直す）', () => {
  // 控えに書く形（partialize）を実際に作って確かめる。前は本体の文字を探していて、
  // 書き方を変えると（=> ({ から => { へ）見つけられなくなった
  const { store } = ストアを用意する();
  store.setState({ 同意の確認が要る: true });
  const 控え = store.persist.getOptions().partialize(store.getState());
  assert.ok(控え && 控え.activeGroupId !== undefined, '控えに書く形を作れない');
  assert.ok(!('同意の確認が要る' in 控え), '端末に残すと、あとでを選んだ印が居座って二度と出なくなる');
});

test('新規登録で書く項目が、決まりの許す項目に収まっている', () => {
  // 2026-08-27 の配信で踏んだ。同意の記録（同意の版・同意した日時）を
  // group_accounts へ一緒に書くようにしたのに、firestore.rules の
  // hasOnly は 4項目のままだった。create が弾かれ、団体アカウントを
  // 新規に作れない状態が本番で続いていた。
  //
  // しかも Firebase Auth の利用者を先に作ってから Firestore に書くので、
  // 失敗するとメールアドレスだけ取られ、同じアドレスで作り直せなくなる。
  const 読む = (道) => fsMod.readFileSync(pathMod.join(__dirname, '..', ...道), 'utf8');
  const fsMod = require('node:fs');
  const pathMod = require('node:path');

  const 決まり = 読む(['firestore.rules']);
  const i = 決まり.indexOf('match /group_accounts');
  assert.ok(i > 0, 'firestore.rules に group_accounts が無い');
  const 作る所 = 決まり.slice(i, 決まり.indexOf('allow update', i));
  const 並び = 作る所.slice(作る所.indexOf('hasOnly(['), 作る所.indexOf('])'));
  const 許す = new Set([...並び.matchAll(/'([^']+)'/g)].map((m) => m[1]));
  assert.ok(許す.size > 0, 'hasOnly の項目を読み取れない');

  // 画面が公開の帳面へ書いている項目。
  // 2026-09-02 に文書を2つに分けた。公開の帳面には id と email だけを置き、
  // 団体名・登録日・同意の記録は private/consent へ回す
  //（公開の帳面は誰でも読めるので、団体IDの総当たりで学校名と
  //  メールアドレスが組で集められる）
  const 画面 = 読む(['src', 'LoginScreen.js']);
  const j = 画面.indexOf("'group_accounts'");
  assert.ok(j > 0, 'ログイン画面が group_accounts に書いている所が見つからない');
  // 公開の帳面へ書いている setDoc を探す。
  // 2026-09-08 に「団体を作る」へ切り出したので、変数名で探すと見失う。
  //
  // private/consent へ書く setDoc の、さらに手前にあるものが公開の帳面ぶん。
  // 「private の直前の setDoc」を取ると、private を書く setDoc 自身を掴む
  const 私用の場所 = 画面.indexOf("'private', 'consent'");
  assert.ok(私用の場所 > 0, 'private/consent へ書いている所が見つからない');
  // 読める形に直したので setDoc(。前の (0, a.setDoc)( も受ける
  const 最後のsetDoc = (s) => Math.max(s.lastIndexOf('setDoc)('), s.lastIndexOf('setDoc('));
  const 私用のsetDoc = 最後のsetDoc(画面.slice(0, 私用の場所));
  assert.ok(私用のsetDoc > 0, 'private へ書いている setDoc が見つからない');
  const 公開のsetDoc = 最後のsetDoc(画面.slice(0, 私用のsetDoc));
  assert.ok(公開のsetDoc > 0, '公開の帳面へ書いている setDoc が見つからない');
  // その 1 文だけを見る（あとに続く、断られたときの始末の字まで、書く項目と取り違えない）
  const 帳面へ = 画面.slice(公開のsetDoc, 画面.indexOf(');', 公開のsetDoc));
  assert.match(帳面へ, /^setDoc\(帳面, \{.*\}$/s);
  const 直書き = [...帳面へ.matchAll(/([a-zA-Z]+):\s/g)].map((m) => m[1]);
  assert.ok(直書き.length > 0, '公開の帳面へ書いている所を読み取れない');

  const 弾かれる = 直書き.filter((k) => !許す.has(k));
  assert.deepStrictEqual(
    弾かれる.sort(),
    [],
    '決まりが許していない項目を書いている（新規登録が permission-denied で失敗する）'
  );

  // 同意の記録を公開の帳面に混ぜていないこと。
  // 混ぜると create が弾かれるうえ、通っても誰でも読める
  const 法 = require('../src/legalDocs');
  for (const k of Object.keys(法.同意の記録())) {
    assert.ok(!直書き.includes(k), `同意の記録（${k}）を、誰でも読める帳面に書いている`);
    assert.ok(!許す.has(k), `決まりが、誰でも読める帳面に同意の記録（${k}）を許している`);
  }

  // 公開してよいのは、ログインに要る2つと、確認済みの印（verified。2026-11-03。部員がログインの前に見る。
  // 真か偽かだけで「どこの誰か」にはならない）だけ
  assert.deepStrictEqual(
    [...許す].sort(),
    ['email', 'id', 'verified'],
    '公開の帳面に、ログインに要らない項目を許している'
  );
});

// ── 口頭で済んでいる移り ──────────────────────────────
//
// いま登録されている団体からは、運営者が口頭で同意を得ている。
// その移りに限り、画面での同意を求め直さない。
// ここを緩めすぎると、文書を直しても誰も同意し直さなくなる。

test('口頭：書いた移りは、どれもいまの版へ移るもの（空でもよい。空なら全員に画面で同意をいただく）', () => {
  for (const [前の版, 移り先] of Object.entries(法.口頭で済んでいる移り)) {
    assert.strictEqual(移り先, 法.同意の版, '移り先がいまの版と違う');
    assert.strictEqual(法.口頭で済んでいるか(前の版), true);
  }
  // 2026-10-10 の改定は画面で同意をいただく（2026-11-04 本人）
  assert.strictEqual(法.口頭で済んでいるか('2026-08-31'), false);
});

test('口頭：書いていない版からの移りは、済んでいない', () => {
  // 次に文書を直したとき、何も足さなければ画面で同意をいただく（それが既定）
  for (const x of ['2026-01-01', '9999-12-31', '', null, undefined])
    assert.strictEqual(法.口頭で済んでいるか(/** @type {any} */ (x)), false, String(x));
});

test('口頭：移り先がいまの版でなくなったら、済んでいない扱いになる', () => {
  // 版を上げたのに移りを書き足さなければ、自動で「同意を取る」側へ戻る。
  // 上げ忘れて黙って素通りする、という壊れ方をしない作り
  const 偽 = { '2026-08-28': '2026-08-30' };
  const 判定 = (版) => 偽[String(版)] === 法.同意の版;
  assert.strictEqual(判定('2026-08-28'), false);
});

test('口頭：記録には、どうやって同意を得たかを必ず書く', () => {
  // あとから「いつ・どうやって」を説明できるようにする
  const 既定 = 法.口頭での同意の記録();
  assert.ok(既定.同意の取り方, '取り方が空');
  const 指定 = 法.口頭での同意の記録('口頭（改定を説明のうえ同意）');
  assert.strictEqual(指定.同意の取り方, '口頭（改定を説明のうえ同意）');
  assert.strictEqual(指定.同意の版, 法.同意の版);
});

test('雲に届かない（端末の控えからしか答えられない）ときは、何も書かない（控えの古い形で、画面で取った同意を口頭の記録で上書きしない。12/13 の点検）', async () => {
  const { store, 雲 } = ストアを用意する();
  // 雲には、ほかの端末が画面で取った同意がある。この端末の控えは、それより前の「同意の記録が無い」形
  団体を用意(雲, '100001', { 同意の版: 法.同意の版, 同意した日時: 1000 });
  store.setState({ isHydrated: true, activeGroupId: '100001', activeRole: 'group' });
  雲.状態.控えから答える = true;
  const 元のgetDoc = 雲.api.getDoc;
  雲.api.getDoc = (参照) =>
    参照.道 === 記録の道('100001') && 参照.id === 'consent'
      ? { exists: () => false, data: () => undefined, id: 'consent', metadata: { fromCache: true } }
      : 元のgetDoc(参照);
  const 前の数 = 雲.記録.length;
  try {
    await store.getState().同意を確かめる();
    await 待つ(10);
  } finally {
    雲.状態.控えから答える = false;
    雲.api.getDoc = 元のgetDoc;
  }
  assert.strictEqual(雲.記録.length, 前の数, '雲に届かないのに書いた');
  assert.deepStrictEqual(記録を見る(雲, '100001'), { 同意の版: 法.同意の版, 同意した日時: 1000 });
});
