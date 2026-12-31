// 登録メールアドレスの確認（src/mailKakunin.js・firestore.rules）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const 確 = require('../src/mailKakunin');

test('猶予は外した（今ある団体の猶予は 11/10 に終わり、12/4 に決まりとアプリから外した）', () => {
  const 決まり = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
  assert.doesNotMatch(決まり, /function inGracePeriod/, '期限の過ぎた inGracePeriod が残っている');
  assert.doesNotMatch(決まり, /inGracePeriod\(\)/, '外した inGracePeriod を呼んでいる');
  assert.equal(確.猶予中か, undefined);
  assert.equal(確.猶予の終わり, undefined);
});

test('確認が済んだか：済んでいなければ読み直してから見て、済んだら証を取り直す', async () => {
  let 読み直した = 0;
  let 取り直した = 0;
  const 人 = {
    emailVerified: false,
    reload: async () => {
      読み直した++;
      人.emailVerified = true;
    },
    getIdToken: async (強く) => {
      if (強く) 取り直した++;
    },
  };
  assert.equal(await 確.確認が済んだか({ currentUser: 人 }), true);
  assert.equal(読み直した, 1);
  assert.equal(取り直した, 1, '決まりが見る証を取り直していない');
  const まだの人 = { emailVerified: false, reload: async () => {}, getIdToken: async () => {} };
  assert.equal(await 確.確認が済んだか({ currentUser: まだの人 }), false);
  assert.equal(await 確.確認が済んだか({ currentUser: null }), false);
});

test('確認メールを送れないときは、見せてよい日本語にする', async () => {
  const 送る = (符号) =>
    確.確認メールを送る(
      { sendEmailVerification: async () => Promise.reject(Object.assign(new Error('x'), { code: 符号 })) },
      { currentUser: {} }
    );
  await assert.rejects(送る('auth/too-many-requests'), /続けて送りすぎました/);
  await assert.rejects(送る('auth/network-request-failed'), /電波の良い場所/);
  await assert.rejects(確.確認メールを送る({}, { currentUser: null }), /ログインし直して/);
});

test('団体の確認：帳面の verified を見る。読めないときは null（止めない）', async () => {
  const 道具 = (中身, 投げる) => ({
    db: {},
    Firestore: {
      doc: () => ({}),
      getDoc: async () => {
        if (投げる) throw new Error('offline');
        return { exists: () => !!中身, data: () => 中身 };
      },
    },
  });
  assert.equal(await 確.団体の確認は済んだか(道具({ verified: true }), 'g'), true);
  assert.equal(await 確.団体の確認は済んだか(道具({ email: 'a' }), 'g'), false);
  assert.equal(await 確.団体の確認は済んだか(道具(null), 'g'), false);
  assert.equal(await 確.団体の確認は済んだか(道具(null, true), 'g'), null);
});

test('決まり：持ち主は確認済み、部員は団体が確認済み、作るのは確認済みだけ', () => {
  const 決まり = fs
    .readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8')
    .replace(/\r\n/g, '\n');
  assert.match(決まり, /function isGroupOwner\(groupId\) \{\n\s+return verifiedEmail\(\)/);
  assert.match(決まり, /&& groupVerified\(groupId\);/);
  const 作る = 決まり.slice(決まり.indexOf('allow create: if verifiedEmail()'));
  assert.ok(決まり.includes('allow create: if verifiedEmail()'), '団体の帳面を確認済みでなくても作れる');
  assert.ok(作る.length > 0);
});

test('戻り先の頁が登録されていないときは、戻り先なしで送り直す', async () => {
  const 送った = [];
  const FirebaseAuth = {
    sendEmailVerification: async (人, 設定) => {
      if (設定) throw Object.assign(new Error('x'), { code: 'auth/unauthorized-continue-uri' });
      送った.push('戻り先なし');
    },
  };
  globalThis.window = { location: { origin: 'http://127.0.0.1:8091' } };
  try {
    await 確.確認メールを送る(FirebaseAuth, { currentUser: {} });
  } finally {
    delete globalThis.window;
  }
  assert.deepStrictEqual(送った, ['戻り先なし']);
});

test('団体の帳面を見張る：雲が「無い」「止めている」と返したときだけ知らせる。端末の控えの答え・読めないときは黙る', () => {
  let 受け取る;
  let 誤りを受ける;
  let 止めた = 0;
  const 見た = [];
  const 道具 = {
    db: {},
    Firestore: {
      doc: (_, 集まり, 番号) => `${集まり}/${番号}`,
      onSnapshot: (場所, 選び, 受, 誤) => {
        assert.equal(場所, 'group_accounts/100001');
        // 控えの「無い」のあと、雲も「無い」と返したとき、中身が同じでも知らせてもらう
        assert.deepStrictEqual(選び, { includeMetadataChanges: true });
        [受け取る, 誤りを受ける] = [受, 誤];
        return () => void 止めた++;
      },
    },
  };
  const 止める = 確.団体の帳面を見張る(道具, '100001', (わけ) => 見た.push(わけ));
  const 届く = (中身, 控えから = false) =>
    受け取る({
      exists: () => 中身 !== null,
      data: () => 中身 || undefined,
      metadata: { fromCache: 控えから },
    });
  届く({ id: '100001', email: 'a@example.jp' });
  届く(null, true);
  届く({ stopped: true }, true);
  届く({ stopped: false });
  誤りを受ける(new Error('offline'));
  assert.deepStrictEqual(見た, []);
  届く({ id: '100001', stopped: true });
  届く(null);
  assert.deepStrictEqual(見た, ['止めている', '無い']);
  止める();
  assert.equal(止めた, 1);
  // 団体IDが無い・見張れない道具（お試しなど）では、何もしない手を返す
  assert.doesNotThrow(() => 確.団体の帳面を見張る(道具, '', () => assert.fail())());
  assert.doesNotThrow(() => 確.団体の帳面を見張る({ db: {}, Firestore: {} }, '1', () => assert.fail())());
});

test('団体の帳面を見張る：お試しモードの作り物の雲でも、落ちずに、何も言わない', () => {
  const { お試しの雲を作る } = require('../src/otameshiNoKumo');
  const { Firestore, 部 } = お試しの雲を作る('高校');
  const 止める = 確.団体の帳面を見張る({ db: {}, Firestore }, 部.公開ID, () =>
    assert.fail('お試しで追い出した')
  );
  assert.equal(typeof 止める, 'function');
  止める();
});

test('持ち主の確認の様子：ログインが外れていたら（証が取り消された）確認の画面でなく入り直し', async () => {
  // ログインが無い
  assert.deepStrictEqual(await 確.持ち主の確認の様子({ currentUser: null }), {
    様子: '入り直し',
    確かめた: false,
  });
  // ほかの端末でパスワードを直した：読み直すと証が取り消されていて、Firebase は端末のログインも外す
  const 認証 = { currentUser: null };
  認証.currentUser = {
    emailVerified: false,
    reload: async () => {
      認証.currentUser = null;
      throw Object.assign(new Error('expired'), { code: 'auth/user-token-expired' });
    },
  };
  assert.deepStrictEqual(await 確.持ち主の確認の様子(認証), {
    様子: '入り直し',
    確かめた: false,
  });
  // 電波が無い：前の値（確認がまだ）のまま
  const 電波なし = () => ({
    currentUser: {
      emailVerified: false,
      reload: async () => {
        throw Object.assign(new Error('net'), { code: 'auth/network-request-failed' });
      },
    },
  });
  assert.deepStrictEqual(await 確.持ち主の確認の様子(電波なし()), {
    様子: '持ち主がまだ',
    確かめた: false,
  });
  // 確認が済んでいる
  const 済み = { currentUser: { emailVerified: true, getIdToken: async () => 'x' } };
  assert.deepStrictEqual(await 確.持ち主の確認の様子(済み), { 様子: '済み', 確かめた: true });
  assert.equal(確.ログインが外れた誤りか({ code: 'auth/network-request-failed' }), false);
  assert.equal(確.ログインが外れた誤りか({ code: 'auth/user-disabled' }), true);
});

test('App.js：入り直して口座が戻ったときに、メールの確認を見直す', () => {
  const 中身 = fs.readFileSync(path.join(__dirname, '..', 'App.js'), 'utf8');
  assert.match(中身, /口座を置く\(使う人 \? 使う人\.uid : null\)/, 'ログインの口座を見ていない');
  assert.match(
    中身,
    /\[isHydrated, authReady, activeGroupId, activeRole, 共有の来客, 口座\]/,
    '確認の見直しが、口座で動かない'
  );
  assert.match(中身, /確\.持ち主の確認の様子\(auth\)/);
  assert.match(中身, /様子 === '入り直し'/, 'ログインが外れたときに入り直しの窓を出していない');
});
