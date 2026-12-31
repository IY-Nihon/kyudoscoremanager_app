/**
 * Firebase の REST クライアント（検証・移行スクリプト共通）。
 *
 * ブラウザや Admin SDK を使わず、公開APIキーと Identity Toolkit だけで
 * 実際のクライアントと同じ経路を再現する。ルールはクライアント経由でしか
 * 効かないため、検証は必ずこの経路で行う必要がある。
 */
import fs from 'node:fs';

/** .env 形式のファイルを読む */
export function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

export function configFor(target) {
  const env = target === 'stg' ? readEnv('.env.development.local') : readEnv('.env');
  return {
    apiKey: env.EXPO_PUBLIC_FIREBASE_API_KEY,
    projectId: env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    databaseURL: env.EXPO_PUBLIC_FIREBASE_DATABASE_URL,
    // AI の中継（部員のログイン /kojin も受ける）
    chukeiURL: String(env.EXPO_PUBLIC_GEMINI_CHUKEI_URL || '').replace(/\/+$/, ''),
  };
}

/**
 * 検証環境の試しの口座のパスワード（scripts/stg-fixtures.mjs の台帳の団体と、e2e が入る口座はすべてこれ）。
 * 公開の倉庫なので書かない。手元は .env.development.local の STG_TEST_PASSWORD の行、
 * GitHub の E2E は Secrets の STG_ENV（.env.development.local の中身）に同じ行を入れる。
 * 呼ばれたときに読む（読み込んだだけでは要らない。単体の検査は .env.development.local が無くても通る）
 */
export function 検証のパスワード() {
  const 値 = process.env.STG_TEST_PASSWORD || readEnv('.env.development.local').STG_TEST_PASSWORD;
  if (!値)
    throw new Error(
      '検証環境のパスワードがありません。.env.development.local に STG_TEST_PASSWORD=… の行を足してください（scripts/fb-rest.mjs）'
    );
  return 値;
}

/**
 * 運営のアドレス（決まりの管理者 isAdmin()・検証環境の 100001 の登録メール・検証の台本が入る口座）。
 * 公開の倉庫には書かない（2026-11-24 本人「例だけにする」。全部を動かせる口座がどれか外から分かると、
 * その口座を狙ったなりすましの的になる）。決まりには例のアドレスだけを書き、配るときに
 * scripts/kimari-sashikomi.mjs が本物に差し替える。
 * 手元は .env の ADMIN_EMAIL の行（.env.development.local か環境変数でもよい）。
 * EXPO_PUBLIC_ を付けない（付けるとアプリの束に入って公開される）。呼ばれたときに読む
 */
export const 例の運営のアドレス = 'kanri@example.com';

export function 運営のアドレス() {
  const 値 =
    process.env.ADMIN_EMAIL || readEnv('.env.development.local').ADMIN_EMAIL || readEnv('.env').ADMIN_EMAIL;
  if (!値 || !/^[^@\s'"]+@[^@\s'"]+\.[A-Za-z]{2,}$/.test(値) || 値 === 例の運営のアドレス)
    throw new Error(
      '運営のアドレスがありません。.env に ADMIN_EMAIL=… の行を足してください（scripts/fb-rest.mjs）'
    );
  return 値;
}

const IDT = 'https://identitytoolkit.googleapis.com/v1/accounts';

/** メール/パスワードでサインイン。無ければ作る */
export async function signIn(apiKey, email, password, { create = false } = {}) {
  const call = async (op, body) => {
    const r = await fetch(`${IDT}:${op}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, returnSecureToken: true }),
    });
    return { ok: r.ok, status: r.status, json: await r.json() };
  };
  let res = await call('signInWithPassword', { email, password });
  if (!res.ok && create) {
    const made = await call('signUp', { email, password });
    if (!made.ok) throw new Error(`${email} の作成に失敗: ${JSON.stringify(made.json)}`);
    return made.json.idToken;
  }
  if (!res.ok) throw new Error(`${email} のサインインに失敗: ${JSON.stringify(res.json)}`);
  return res.json.idToken;
}

/** 匿名サインイン。部員セッションの再現に使う */
export async function signInAnonymously(apiKey) {
  const r = await fetch(`${IDT}:signUp?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`匿名サインインに失敗: ${JSON.stringify(j)}`);
  return { idToken: j.idToken, uid: j.localId };
}

/**
 * 部員として入る（アプリの src/groupLogin.js の 部員として入る と同じ道）。匿名で入り、中継の /kojin に個人ID か
 * 招待の合言葉を確かめてもらい、所属の証（member_claims/{uid}）を書いてもらう。決まりは端末に証を書かせない（2026-11-04）。
 * 検証環境の中継は App Check を見ない（中継の APPCHECK_SKIP_PROJECTS）。本番の中継は印が要るので、ここからは入れない。
 * @param {'stg'|'prod'} target
 * @param {{idToken: string, uid: string}} [今の匿名] 同じ端末で入り直すときの匿名の口座（無ければ新しく作る）
 * @returns {Promise<{idToken: string, uid: string, 結果: string, memberId?: string}>} 結果 が '入れた' 以外なら入れていない
 */
export async function 部員として入る(target, 団体, 鍵, 今の匿名) {
  const { apiKey, chukeiURL, projectId } = configFor(target);
  if (!chukeiURL) throw new Error('中継の宛先（EXPO_PUBLIC_GEMINI_CHUKEI_URL）がありません');
  const 匿名 = 今の匿名 || (await signInAnonymously(apiKey));
  const r = await fetch(`${chukeiURL}/kojin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${匿名.idToken}`,
      // 中継は出どころを見る（ALLOWED_ORIGINS）。アプリと同じ住所から来た形にする
      Origin: `https://${projectId}.web.app`,
    },
    body: JSON.stringify({ 団体, 鍵 }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`中継の /kojin が ${r.status} を返しました: ${JSON.stringify(j)}`);
  return { ...匿名, 結果: j.結果, memberId: j.memberId };
}

const base = (projectId) =>
  `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

/** JS の値を Firestore REST の型付き値へ */
export function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  // 日時は日時型で（そのままだと中身の無い入れ物になる）
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  return { stringValue: String(v) };
}
export const toFields = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, toValue(v)]));

/** Firestore REST の型付き値を JS の値へ */
export function fromValue(v) {
  if (!v) return undefined;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return undefined;
}
export const fromFields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fromValue(v)]));

/** 生のリクエスト。ステータスだけ見たい検証用に body も返す */
export async function req(projectId, path, { token, method = 'GET', body, query = '' } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${base(projectId)}${path}${query}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await r.json();
  } catch {
    /* 本文なしは無視 */
  }
  return { status: r.status, json };
}

/** ドキュメントを作る/上書きする */
export const setDoc = (projectId, path, data, token) =>
  req(projectId, path, { token, method: 'PATCH', body: { fields: toFields(data) } });

/** コレクションを全件取得（ページング対応） */
export async function listAll(projectId, path, token, mask) {
  const docs = [];
  let pageToken = '';
  do {
    const q = new URLSearchParams({ pageSize: '300' });
    if (pageToken) q.set('pageToken', pageToken);
    if (mask) for (const f of mask) q.append('mask.fieldPaths', f);
    const { status, json } = await req(projectId, path, { token, query: '?' + q });
    if (status !== 200) throw new Error(`${path} の取得に失敗 (HTTP ${status}): ${JSON.stringify(json)}`);
    (json.documents || []).forEach((d) =>
      docs.push({ id: d.name.split('/').pop(), data: fromFields(d.fields || {}) })
    );
    pageToken = json.nextPageToken || '';
  } while (pageToken);
  return docs;
}

/**
 * その団体のライブを置く枝の名前を引く。
 *
 * ライブは団体IDではなく、団体ごとの推測できない合言葉の枝に置く
 * （src/liveSecret.js）。合言葉は Firestore の groups/{団体}.liveSecret にあり、
 * 所属を確かめてからでないと読めない。道具から読むときは、団体アカウントの
 * トークンか所有者の権限が要る。
 *
 * アプリが一度でも起動していれば入っている。まだ無ければ null を返す。
 */
export async function ライブの枝を引く(projectId, groupId, token) {
  const r = await req(projectId, `/groups/${groupId}`, { token });
  const 値 = r.json?.fields?.liveSecret?.stringValue;
  return 値 && 値.length >= 20 ? 値 : null;
}

/**
 * 検証環境の口座のメールを「確認済み」にする（確認メールのリンクを押した代わり。2026-11-03）。
 * 検証の団体と、E2E が作る団体に使う。Firebase CLI の権限（firebase login）で、検証環境にしか書かない
 * @param {string[]} メールたち
 * @param {boolean} [済み] false なら確認の済んでいない形に戻す（決まりの確かめに使う）
 * @returns {Promise<number>} 変えた口座の数
 */
export async function 検証環境でメールを確認済みにする(メールたち, 済み = true) {
  const 企画 = 'kyudoscoremanager-stg';
  const os = await import('node:os');
  const path = await import('node:path');
  const 設定 = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
  const refresh = JSON.parse(fs.readFileSync(設定, 'utf8')).tokens?.refresh_token;
  if (!refresh) throw new Error('firebase login が済んでいません');
  const { access_token } = await (
    await fetch('https://www.googleapis.com/oauth2/v4/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
        client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
        refresh_token: refresh,
        grant_type: 'refresh_token',
      }),
    })
  ).json();
  const 頭 = {
    Authorization: `Bearer ${access_token}`,
    'Content-Type': 'application/json',
    'x-goog-user-project': 企画,
  };
  const 根 = `https://identitytoolkit.googleapis.com/v1/projects/${企画}`;
  const j = await (
    await fetch(`${根}/accounts:lookup`, {
      method: 'POST',
      headers: 頭,
      body: JSON.stringify({ email: メールたち }),
    })
  ).json();
  let 数 = 0;
  for (const u of j.users || []) {
    if (!!u.emailVerified === 済み) continue;
    const r = await fetch(`${根}/accounts:update`, {
      method: 'POST',
      headers: 頭,
      body: JSON.stringify({ localId: u.localId, emailVerified: 済み }),
    });
    if (r.ok) 数++;
  }
  return 数;
}

/**
 * 検証環境で、メールのリンクの登録（src/touroku.js）のリンクを作る。メールは送らない（returnOobLink）。
 * E2E がメールを読まずに「リンクを押した」形を作るのに使う。Firebase CLI の権限（firebase login）で、検証環境だけ
 * @param {string} メール
 * @param {string} 戻り先 アプリが送ったときの continueUrl（団体名・種類が入っている）
 * @returns {Promise<string>} アプリの住所（戻り先に mode=signIn・oobCode などを足したもの。Firebase の頁を通らずに開ける）
 */
export async function 検証環境で登録のリンクを作る(メール, 戻り先) {
  const 企画 = 'kyudoscoremanager-stg';
  const os = await import('node:os');
  const path = await import('node:path');
  const 設定 = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
  const refresh = JSON.parse(fs.readFileSync(設定, 'utf8')).tokens?.refresh_token;
  if (!refresh) throw new Error('firebase login が済んでいません');
  const { access_token } = await (
    await fetch('https://www.googleapis.com/oauth2/v4/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
        client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
        refresh_token: refresh,
        grant_type: 'refresh_token',
      }),
    })
  ).json();
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${企画}/accounts:sendOobCode`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${access_token}`,
      'Content-Type': 'application/json',
      'x-goog-user-project': 企画,
    },
    // E2E の頁（127.0.0.1）は検証環境の許可された住所に無い。頼むときだけ localhost にする（oobCode は住所に関係しない）
    body: JSON.stringify({
      requestType: 'EMAIL_SIGNIN',
      email: メール,
      continueUrl: 戻り先.replace('//127.0.0.1', '//localhost'),
      canHandleCodeInApp: true,
      returnOobLink: true,
    }),
  });
  const j = await r.json();
  if (!j.oobLink) throw new Error('リンクを作れません: ' + JSON.stringify(j).slice(0, 200));
  const 元 = new URL(j.oobLink).searchParams;
  const 先 = new URL(戻り先);
  for (const 名 of ['apiKey', 'oobCode', 'mode', 'lang']) if (元.get(名)) 先.searchParams.set(名, 元.get(名));
  if (!先.searchParams.get('mode')) 先.searchParams.set('mode', 'signIn');
  return 先.toString();
}

/** 検証環境だけ。Firebase CLI の権限で取る通行証（決まりを通らない。台帳の外の片付けに使う） */
export async function 検証環境の通行証() {
  const os = await import('node:os');
  const path = await import('node:path');
  const 設定 = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
  const refresh = JSON.parse(fs.readFileSync(設定, 'utf8')).tokens?.refresh_token;
  if (!refresh) throw new Error('firebase login が済んでいません');
  const { access_token } = await (
    await fetch('https://www.googleapis.com/oauth2/v4/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
        client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
        refresh_token: refresh,
        grant_type: 'refresh_token',
      }),
    })
  ).json();
  return access_token;
}

/**
 * 検証環境だけ。E2E が作った団体（メールで探す）と認証の口座を消す。団体が無くても口座は消す。
 * @returns {Promise<{ 団体: string[], 口座: number }>}
 */
export async function 検証環境の作った団体を片付ける(メール) {
  const 企画 = 'kyudoscoremanager-stg';
  const 証 = await 検証環境の通行証();
  const 頭 = {
    Authorization: `Bearer ${証}`,
    'Content-Type': 'application/json',
    'x-goog-user-project': 企画,
  };
  const 根 = `https://firestore.googleapis.com/v1/projects/${企画}/databases/(default)/documents`;
  const 探す = await (
    await fetch(`${根}:runQuery`, {
      method: 'POST',
      headers: 頭,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'group_accounts' }],
          where: {
            fieldFilter: { field: { fieldPath: 'email' }, op: 'EQUAL', value: { stringValue: メール } },
          },
        },
      }),
    })
  ).json();
  const 団体 = (探す || []).map((r) => r.document && r.document.name.split('/').pop()).filter(Boolean);
  for (const id of 団体) {
    for (const 道 of [
      `groups/${id}/config/app_settings`,
      `groups/${id}`,
      `group_accounts/${id}/private/consent`,
      `group_accounts/${id}`,
    ])
      await fetch(`${根}/${道}`, { method: 'DELETE', headers: 頭 });
  }
  const 認 = `https://identitytoolkit.googleapis.com/v1/projects/${企画}`;
  const j = await (
    await fetch(`${認}/accounts:lookup`, {
      method: 'POST',
      headers: 頭,
      body: JSON.stringify({ email: [メール] }),
    })
  ).json();
  let 口座 = 0;
  for (const u of j.users || []) {
    const r = await fetch(`${認}/accounts:delete`, {
      method: 'POST',
      headers: 頭,
      body: JSON.stringify({ localId: u.localId }),
    });
    if (r.ok) 口座++;
  }
  return { 団体, 口座 };
}

/**
 * 検証環境だけ。メールのリンク（確認・再設定・アドレスの変更）を、メールを送らずに作って oobCode を返す（E2E 用）
 * @param {'VERIFY_EMAIL'|'PASSWORD_RESET'|'VERIFY_AND_CHANGE_EMAIL'} 種類
 */
export async function 検証環境でメールのリンクの符号を作る(種類, メール, 新しいメール) {
  const 企画 = 'kyudoscoremanager-stg';
  const 証 = await 検証環境の通行証();
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${企画}/accounts:sendOobCode`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${証}`,
      'Content-Type': 'application/json',
      'x-goog-user-project': 企画,
    },
    body: JSON.stringify({ requestType: 種類, email: メール, newEmail: 新しいメール, returnOobLink: true }),
  });
  const j = await r.json();
  if (!j.oobLink) throw new Error('リンクを作れません: ' + JSON.stringify(j).slice(0, 200));
  return new URL(j.oobLink).searchParams.get('oobCode');
}
