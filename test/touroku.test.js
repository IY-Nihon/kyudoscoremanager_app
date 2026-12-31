'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const 登 = require('../src/touroku');

test('リンクの設定：団体名・種類・メールを住所に入れて運ぶ', () => {
  const 設定 = 登.リンクの設定('https://example.web.app/', {
    団体名: '○○弓道部 A&B',
    種類: '大学',
    メール: 'a+b@x.jp',
  });
  assert.equal(設定.handleCodeInApp, true);
  const 読んだ = 登.リンクを読む(設定.url + '&apiKey=k&oobCode=c&mode=signIn&lang=ja');
  assert.deepEqual(読んだ, {
    団体名: '○○弓道部 A&B',
    種類: '大学',
    メール: 'a+b@x.jp',
    リンクのログインか: true,
  });
});

test('リンクを読む：登録の印が無い住所・壊れた住所は null', () => {
  assert.equal(登.リンクを読む('https://example.web.app/record'), null);
  assert.equal(登.リンクを読む('こわれた'), null);
  assert.equal(登.リンクを読む('https://example.web.app/?touroku=1&d=x').リンクのログインか, false);
});

test('印を外した住所：登録とリンクの印だけを外す', () => {
  assert.equal(
    登.印を外した住所('https://x.app/?touroku=1&d=a&s=b&e=c&mode=signIn&oobCode=z&apiKey=k&lang=ja'),
    '/'
  );
  assert.equal(登.印を外した住所('https://x.app/?otameshi=1&touroku=1&e=c'), '/?otameshi=1');
});

test('送り直しまで：60 秒あける', () => {
  assert.equal(登.送り直しまで(11_000, 1_000), 50);
  assert.equal(登.送り直しまで(61_000, 1_000), 0);
  assert.equal(登.送り直しまで(5_000, null), 0);
  assert.equal(登.送り直しまで(0, 5_000), 0, '時計が戻っても待たせない');
});

test('リンクの誤りの文：期限切れ・使用済みは送り直しへ', () => {
  assert.equal(登.リンクの誤りの文({ code: 'auth/invalid-action-code' }).期限切れ, true);
  assert.equal(登.リンクの誤りの文({ code: 'auth/expired-action-code' }).期限切れ, true);
  assert.equal(登.リンクの誤りの文({ code: 'auth/network-request-failed' }).期限切れ, false);
});

test('リンクの誤りの文：1 日に送れるメールを使い切ったら「Google で作る」へ案内する（12/23 本人が選んだ文）', () => {
  const 理由 = 登.リンクの誤りの文({ code: 'auth/quota-exceeded' });
  assert.equal(
    理由.文,
    '今日はもうメールを送れません。「Google で作る」なら、いますぐ作れます。メールで作るときは、明日もう一度お試しください。'
  );
  assert.equal(理由.期限切れ, false);
  assert.equal(理由.使い切り, true, 'Google で作るボタンのある画面へ戻す印が無い');
});

test('リンクの誤りの文：運営者へ知らせるのは、使い切りと、知らない断りだけ（電波・宛先・送りすぎ・期限切れは、使う人の側で直る）', () => {
  const 知らせるか = (code) => !!登.リンクの誤りの文({ code }).知らせる;
  assert.equal(知らせるか('auth/quota-exceeded'), true);
  assert.equal(知らせるか('auth/internal-error'), true);
  assert.equal(知らせるか(''), true);
  for (const 符号 of [
    'auth/network-request-failed',
    'auth/invalid-email',
    'auth/too-many-requests',
    'auth/expired-action-code',
    'auth/invalid-action-code',
  ])
    assert.equal(知らせるか(符号), false, 符号);
});

/** 匿名の口座の偽物。起きたことを順に控える */
function 偽の認証(直し = {}) {
  const 起きた = [];
  const auth = { currentUser: null };
  const FirebaseAuth = {
    signInAnonymously: async () => {
      起きた.push('匿名で入る');
      auth.currentUser = { uid: 'anon-1', isAnonymous: true };
      return { user: auth.currentUser };
    },
    deleteUser: async (人) => {
      起きた.push(`口座を消す ${人.uid}`);
      auth.currentUser = null;
    },
    signOut: async () => {
      起きた.push('出る');
      auth.currentUser = null;
    },
    ...直し,
  };
  const 送る = async (出どころ, 誤り) => {
    起きた.push(
      `送る ${出どころ} ${誤り.code}（${auth.currentUser ? auth.currentUser.uid : 'ログインなし'}）`
    );
    return true;
  };
  return { 起きた, auth, FirebaseAuth, 送る };
}
const 使い切った = {
  code: 'auth/quota-exceeded',
  message: 'Firebase: Exceeded daily quota for email sign-in.',
};

test('登録の不具合を知らせる：ログインの前なので、匿名で入って送り、その口座をすぐ消す', async () => {
  const 偽 = 偽の認証();
  await 登.登録の不具合を知らせる(偽, 使い切った);
  assert.deepEqual(偽.起きた, [
    '匿名で入る',
    '送る 登録のメール auth/quota-exceeded（anon-1）',
    '口座を消す anon-1',
  ]);
});

test('登録の不具合を知らせる：もう誰かで入っているなら、そのまま送る（口座を作らず、消さない）', async () => {
  const 偽 = 偽の認証();
  偽.auth.currentUser = { uid: 'google-1', isAnonymous: false };
  await 登.登録の不具合を知らせる(偽, 使い切った);
  assert.deepEqual(偽.起きた, ['送る 登録のメール auth/quota-exceeded（google-1）']);
});

test('登録の不具合を知らせる：匿名で入れなくても送る手は呼ぶ（端末に貯まり、入れたときに出し直す）。投げない', async () => {
  const 偽 = 偽の認証({
    signInAnonymously: async () => {
      throw Object.assign(new Error('admin-restricted-operation'), {
        code: 'auth/admin-restricted-operation',
      });
    },
  });
  await 登.登録の不具合を知らせる(偽, 使い切った);
  assert.deepEqual(偽.起きた, ['送る 登録のメール auth/quota-exceeded（ログインなし）']);
});

test('登録の不具合を知らせる：送っているあいだに Google で入った人がいたら、その人を消さず、出しもしない', async () => {
  const 偽 = 偽の認証();
  const もとの送る = 偽.送る;
  偽.送る = async (...引数) => {
    await もとの送る(...引数);
    偽.auth.currentUser = { uid: 'google-1', isAnonymous: false };
  };
  await 登.登録の不具合を知らせる(偽, 使い切った);
  assert.deepEqual(偽.起きた, ['匿名で入る', '送る 登録のメール auth/quota-exceeded（anon-1）']);
  assert.equal(偽.auth.currentUser.uid, 'google-1');
});

test('登録の不具合を知らせる：口座を消せなければ出るだけ。送る手が転んでも口座は片付け、投げない', async () => {
  const 消せない = 偽の認証({
    deleteUser: async () => {
      throw new Error('network-request-failed');
    },
  });
  await 登.登録の不具合を知らせる(消せない, 使い切った);
  assert.equal(消せない.起きた.at(-1), '出る');
  const 転ぶ = 偽の認証();
  転ぶ.送る = async () => {
    throw new Error('送る仕組みが落ちた');
  };
  await 登.登録の不具合を知らせる(転ぶ, 使い切った);
  assert.deepEqual(転ぶ.起きた, ['匿名で入る', '口座を消す anon-1']);
});

// 画面のほうは走らせずに読み比べる（googleRegister.test.js と同じ。通しの動きは e2e/touroku.spec.mjs）
const 画面の字 = require('node:fs').readFileSync(
  require('node:path').resolve(__dirname, '..', 'src/LoginScreen.js'),
  'utf8'
);
/** 名 の本体（次の「\n  const 」か「\n  /**」の手前まで） */
function 本体(名) {
  const 頭 = 画面の字.indexOf(`const ${名} = `);
  assert.ok(頭 >= 0, `LoginScreen.js に ${名} が無い`);
  const 尻 = ['\n  const ', '\n  /**', '\n  // ']
    .map((字) => 画面の字.indexOf(字, 頭 + 1))
    .filter((n) => n > 0);
  return 画面の字.slice(頭, Math.min(...尻));
}

test('登録のメールを送れなかったとき：はじめの送りも送り直しも、同じ手で案内と知らせをする', () => {
  assert.match(本体('メールで作る'), /catch \(誤り\) \{\s*await メールを送れなかった\(誤り/);
  assert.match(本体('リンクを送り直す'), /catch \(誤り\) \{\s*await メールを送れなかった\(誤り/);
  const 手 = 本体('メールを送れなかった');
  assert.ok(
    手.indexOf('理由.文') < 手.indexOf('登録の不具合を知らせる('),
    '案内より先に便りを送っている（待たせる）'
  );
  assert.match(手, /if \(理由\.知らせる\)/);
});

test('送り直せなかったら「メールを送りました」の窓に替えない（期限切れのリンクの窓から）', () => {
  assert.match(本体('リンクを送り直す'), /return true;/);
  assert.match(
    画面の字,
    /if \(!\(await リンクを送り直す\(登録のリンク\.メール, 団体名の入力, 種類の入力\)\)\) return;/
  );
});

test('運営者が登録を止めているとき：メールを送る・リンクで入る・パスワードを決める前に確かめる（12/24）', () => {
  // リンクは 1 回しか使えないので、入る前に。止めているだけでリンクを無駄にさせない
  for (const [名, 先のもの] of [
    ['メールで作る', 'await リンクを送る('],
    ['リンクを送り直す', 'await リンクを送る('],
    ['リンクで作る', 'signInWithEmailLink('],
    ['Googleで作る', 'updatePassword('],
  ]) {
    const 中 = 本体(名);
    const 確かめる = 中.search(/if \(await 登録を断る\(.*\)\) return/);
    assert.ok(確かめる >= 0, `${名} が、止めているかを見ていない`);
    assert.ok(確かめる < 中.indexOf(先のもの), `${名}：${先のもの} より先に見る`);
  }
});

test('運営者が登録を止めているとき：Google では、もう団体がある人はそのまま入れる。新しい人は断るが、口座は消さない（12/24）', () => {
  const 中 = 本体('Googleを選ぶ');
  const 確かめる = 中.indexOf('await 登録を断る(');
  assert.ok(確かめる > 中.indexOf('パスワードを決め直すを置く(入る)'), 'もう団体がある人まで断っている');
  assert.ok(確かめる < 中.indexOf('Googleのメールを置く(メール)'));
  // 登録メールアドレスを切り替えたばかりの団体の持ち主も、ここへ来うる（帳面のアドレスは、次のログインまで前のまま）。
  // 口座を消すと、その団体に入れなくなる
  const 断る = 中.slice(確かめる, 中.indexOf('Googleのメールを置く(メール)'));
  assert.match(断る, /signOut/);
  assert.doesNotMatch(断る, /deleteUser|Googleをやめる/);
});

test('団体を作る：帳面を断られたら、口座は消さず、英語の誤りも出さない（12/24）', () => {
  // 運営者が登録を止めてから端末の印が新しくなるまでは、決まりが先に断る。まだ何も作っていないので、口座は残す：
  // メールのリンクは 1 回しか使えず、消すと、再開したあとに同じ窓の続きから作れない
  const 中 = 本体('団体を作る');
  const [帳面へ, 同意へ] = ['Firestore.setDoc(帳面,', "'private', 'consent'"].map((字) => 中.indexOf(字));
  assert.ok(帳面へ >= 0 && 帳面へ < 同意へ);
  const 断られたとき = 中.slice(帳面へ, 同意へ);
  assert.match(
    断られたとき,
    /\r?\n {4}\}\r?\n {4}try \{/,
    '口座を消す始末（書けなかった）の中で、帳面を書いている'
  );
  assert.doesNotMatch(断られたとき, /deleteUser/);
  // わけ（止めている）は、印を読み直せば札に出る。同じ文を 2 つ並べない
  assert.match(断られたとき, /await 運営の印\.読む\(\);\s*throw new Error\('いまは団体を作れませんでした。/);
  // 短い知らせは、数秒で消える帯になる。窓の下の縁に重なって気づけないので、窓の中に出す
  assert.match(
    本体('リンクで作る'),
    /\} catch \(誤り\) \{[\s\S]*\} else リンクの知らせを置く\(誤りの文\(誤り\)\);/
  );
  // 証が切れたら（リンクは使い切っている）、送り直せる窓に替える（12/30）
  assert.match(
    本体('リンクで作る'),
    /user-token-expired'\) \{\s*リンクの知らせを置く\(登\.リンクの誤りの文\(誤り\)\.文\);\s*リンクが切れたを置く\(true\);/
  );
  assert.equal(登.リンクの誤りの文({ code: 'auth/user-token-expired' }).期限切れ, true);
});

test('送れなかった文：受け付けないアドレスは、送り直しではなく別のアドレスへ。ほかはリンクの誤りの文と同じ', () => {
  const 文 = 登.送れなかった文({ code: 'auth/invalid-email' });
  assert.match(文, /別のメールアドレス/);
  assert.doesNotMatch(文, /リンク|もう一度/);
  for (const 誤り of [
    { code: 'auth/too-many-requests' },
    { code: 'auth/network-request-failed' },
    { 見せる文: '断り' },
    null,
  ])
    assert.equal(登.送れなかった文(誤り), 登.リンクの誤りの文(誤り).文);
});

test('Google で作ろうとしたらもう団体があった：団体ID と団体名を添えて、作らずに入ったと知らせる（12/13 本人「出す」）', () => {
  const { Googleでもう団体がある文 } = require('../src/touroku');
  assert.equal(
    Googleでもう団体がある文({ 団体ID: '123456', 団体名: '○○弓道部' }),
    'このメールアドレスの団体（団体ID 123456「○○弓道部」）がもうあるので、新しくは作らずにその団体に入りました。1 つのメールアドレスで作れる団体は 1 つです。'
  );
  // 団体名が読めなかったときは名前を外す
  assert.equal(
    Googleでもう団体がある文({ 団体ID: '123456', 団体名: '' }),
    'このメールアドレスの団体（団体ID 123456）がもうあるので、新しくは作らずにその団体に入りました。1 つのメールアドレスで作れる団体は 1 つです。'
  );
});
test('メールのリンクの頁：種類を読み、登録のリンクは同じ住所の戻り先へだけ移す', () => {
  const { メールのリンクを読む, 登録の続きの住所 } = require('../src/touroku');
  assert.equal(メールのリンクを読む('https://a.app/?mode=verifyEmail&oobCode=x').種類, 'verifyEmail');
  assert.equal(メールのリンクを読む('https://a.app/?mode=verifyEmail'), null);
  assert.equal(メールのリンクを読む('https://a.app/?mode=nanika&oobCode=x'), null);
  const 戻り先 = 'https://a.app/?touroku=1&d=%E9%83%A8&e=a%40b.jp';
  const 読んだ = メールのリンクを読む(
    `https://a.app/?mode=signIn&oobCode=c&apiKey=k&lang=ja&continueUrl=${encodeURIComponent(戻り先)}`
  );
  const 先 = 登録の続きの住所(読んだ, 'https://a.app');
  const 登 = require('../src/touroku').リンクを読む(先);
  assert.deepEqual(登, { 団体名: '部', 種類: '', メール: 'a@b.jp', リンクのログインか: true });
  assert.equal(登録の続きの住所(読んだ, 'https://other.app'), null, '別の住所へは飛ばさない');
});

test('同意の記録を書けなかったときの片付け：帳面 → 口座の順に消し、帳面を消せなければ口座を残す（2027-01-01）', async () => {
  const { 作りかけを片付ける } = require('../src/touroku');
  const した = [];
  const 手 = (名, 転ぶ) => async () => {
    した.push(名);
    if (転ぶ) throw new Error('転んだ');
  };
  await 作りかけを片付ける({ 帳面を消す: 手('帳面'), 口座を消す: 手('口座') });
  assert.deepEqual(した.splice(0), ['帳面', '口座']);
  await 作りかけを片付ける({ 帳面を消す: 手('帳面', true), 口座を消す: 手('口座') });
  assert.deepEqual(した, ['帳面'], '口座だけを消すと、もう団体があると出るのに入れない');
});
