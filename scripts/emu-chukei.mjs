/**
 * 手元のエミュレーターで E2E を流すときの、中継（kyudo-chukei）の代わり（2026-11-08）。
 *
 *   node scripts/emu-chukei.mjs        （npm run e2e:emu が立てる。港 8788）
 *
 * 部員のログイン（POST /kojin）は、中継の本物の手（../chukei/src/kojin.mjs の 部員を確かめる）をそのまま使う。
 * 管理者の合言葉（/kanri）と部員（自分）の記録（/jibun。3 段目）・ライブの期限を延ばす（/enchou。B3）・
 * 個人ID を替えた人の前の証を消す（/akashi。12/6）も本物の手（kanri.mjs・jibun.mjs・enchou.mjs・akashi.mjs）を使う。Realtime Database もエミュレーターへ向ける（Bearer owner で決まりを通らずに書く）。
 * 違うのは宛先だけ：Firestore はエミュレーター（Bearer owner で決まりを通らずに読み書きする）、
 * サービスアカウントの証は取りに行かない（その場で作った鍵で署名し、取りに行く先を横取りして owner を返す）。
 * ログインの証（ID トークン）は、エミュレーターのものは署名が無いので中身だけ読む。
 *
 * 運営からの印（GET /shirase）は「何も出していない・止めていない」を返す。変えて試す検査は、自分の頁だけ答えを
 * すり替える（この中継はほかの検査と共用）。画面ごとの回数（POST /kaisu）は届いた体をためるだけで、GET /__kaisu で見る。
 *
 * AI（Gemini）は流さない（503 を返す。AI の E2E は検証環境で流す）。回数の上限も掛けない。
 * 中継の倉庫は ../chukei に置く（CHUKEI_DIR で替えられる）。
 */
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const 港 = Number(process.env.EMU_CHUKEI_PORT || 8788);
const Firestoreの宛先 = `http://127.0.0.1:${process.env.EMU_FIRESTORE_PORT || 8080}`;
const RTDBの宛先 = `http://127.0.0.1:${process.env.EMU_DATABASE_PORT || 9010}`;
const 中継の場所 = path.resolve(process.env.CHUKEI_DIR || '../chukei');
const { 部員を確かめる } = await import(pathToFileURL(path.join(中継の場所, 'src', 'kojin.mjs')).href);
const { 管理者を確かめる } = await import(pathToFileURL(path.join(中継の場所, 'src', 'kanri.mjs')).href);
const { 自分の記録を返す } = await import(pathToFileURL(path.join(中継の場所, 'src', 'jibun.mjs')).href);
const { 期限を延ばす } = await import(pathToFileURL(path.join(中継の場所, 'src', 'enchou.mjs')).href);
const { 古い証を消す } = await import(pathToFileURL(path.join(中継の場所, 'src', 'akashi.mjs')).href);
/** 管理者の合言葉の置き場（本物は D1。ここは中継の代わりが生きている間だけ） */
const 合言葉の表 = new Map();
const 合言葉の置き場 = {
  読む: (鍵) => Promise.resolve(合言葉の表.has(鍵) ? structuredClone(合言葉の表.get(鍵)) : null),
  書く: (鍵, 値) => Promise.resolve(void 合言葉の表.set(鍵, 値)),
};

// サービスアカウントの代わり（署名ができればよい。鍵は毎回作り捨てる）
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const 偽の鍵 = {
  type: 'service_account',
  client_email: 'emu@emulator.invalid',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
};

/** 本物の宛先をエミュレーターへ向け直す fetch */
const 送る = (宛先, 頼み = {}) => {
  const 道 = String(宛先);
  if (道.startsWith('https://oauth2.googleapis.com/') || 道.startsWith('https://www.googleapis.com/oauth2/'))
    return Promise.resolve(
      new Response(JSON.stringify({ access_token: 'owner', expires_in: 3600 }), { status: 200 })
    );
  // Realtime Database（https://{企画}-default-rtdb.firebaseio.com）は、エミュレーターの ns に向け直して管理者で読み書きする
  const RTDB = 道.match(/^https:\/\/([a-z0-9-]+)\.firebaseio\.com(\/[^?]*)(\?.*)?$/);
  if (RTDB) {
    const 頭 = Object.assign({}, 頼み.headers || {}, { Authorization: 'Bearer owner' });
    const 問い = RTDB[3] ? RTDB[3] + '&' : '?';
    return fetch(`${RTDBの宛先}${RTDB[2]}${問い}ns=${RTDB[1]}`, Object.assign({}, 頼み, { headers: 頭 }));
  }
  const 向け直し = 道.replace('https://firestore.googleapis.com', Firestoreの宛先);
  // 管理者の合言葉（/kanri）が持ち主か・運営の役の人かを確かめる読み（団体の private・自分の所属の証・名簿・役）は、
  // 呼んだ人の証のまま送る（決まりで確かめる）。サービスアカウントの証（偽の 'owner'）で送るものだけ持ち主にする
  const 今の証 = (頼み.headers || {}).Authorization;
  const 本人の証のまま = 道.includes('/private/') || (!!今の証 && 今の証 !== 'Bearer owner');
  const 頭 = 本人の証のまま
    ? Object.assign({}, 頼み.headers || {})
    : Object.assign({}, 頼み.headers || {}, { Authorization: 'Bearer owner' });
  return fetch(向け直し, Object.assign({}, 頼み, { headers: 頭 }));
};

/** エミュレーターの ID トークン（署名なし）の中身を読む */
function 証を読む(見出し) {
  const 証 = String(見出し || '').replace(/^Bearer\s+/i, '');
  const 部 = 証.split('.');
  if (部.length < 2) return null;
  try {
    const 中身 = JSON.parse(
      Buffer.from(部[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
    );
    return 中身 && 中身.aud && (中身.sub || 中身.user_id) ? Object.assign({ sub: 中身.user_id }, 中身) : null;
  } catch {
    return null;
  }
}

const 頭 = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, x-goog-api-key, x-goog-api-client, X-Kyudo-No-Chain, X-Kyudo-Group, X-Firebase-AppCheck',
  'Content-Type': 'application/json; charset=utf-8',
};

/** 届いた画面ごとの回数（POST /kaisu の体そのまま） */
const 届いた回数 = [];
const 全部読む = async (受) => {
  let 体 = '';
  try {
    for await (const かけら of 受) 体 += かけら;
  } catch {
    // 画面が閉じて途中で切れた。投げると受け口ごと落ちる
  }
  return 体;
};

http
  .createServer(async (受, 返) => {
    const 答える = (状態, 中身) => {
      返.writeHead(状態, 頭);
      返.end(JSON.stringify(中身));
    };
    if (受.method === 'OPTIONS') return 答える(204, {});
    const 道 = (受.url || '').split('?')[0];
    if (道 === '/shirase')
      return 答える(200, { 今: Date.now(), 帯: null, 止め: { チャット: null, 写真: null }, お知らせ: [] });
    if (道 === '/kaisu') {
      届いた回数.push(await 全部読む(受));
      return 答える(204, {});
    }
    if (道 === '/__kaisu') return 答える(200, 届いた回数);
    if (道 !== '/kojin' && 道 !== '/kanri' && 道 !== '/jibun' && 道 !== '/enchou' && 道 !== '/akashi')
      return 答える(503, { error: 'エミュレーターでは AI を使えません（検証環境で試してください）' });
    const 本人 = 証を読む(受.headers.authorization);
    if (!本人) return 答える(401, { error: 'ログインの証がありません' });
    const 頼み = new Request('http://emu' + 道, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: await 全部読む(受),
    });
    try {
      if (道 === '/jibun') {
        const { 状態, 中身 } = await 自分の記録を返す(
          頼み,
          { FIREBASE_SA_KEYS: JSON.stringify({ [本人.aud]: 偽の鍵 }) },
          本人,
          { 送る }
        );
        return 答える(状態, 中身);
      }
      if (道 === '/akashi') {
        const { 状態, 中身 } = await 古い証を消す(
          頼み,
          { FIREBASE_SA_KEYS: JSON.stringify({ [本人.aud]: 偽の鍵 }) },
          本人,
          { 送る }
        );
        return 答える(状態, 中身);
      }
      if (道 === '/enchou') {
        const { 状態, 中身 } = await 期限を延ばす(
          頼み,
          { FIREBASE_SA_KEYS: JSON.stringify({ [本人.aud]: 偽の鍵 }) },
          本人,
          { 送る }
        );
        return 答える(状態, 中身);
      }
      if (道 === '/kanri') {
        const 証 = String(受.headers.authorization || '').replace(/^Bearer\s+/i, '');
        const { 状態, 中身 } = await 管理者を確かめる(
          頼み,
          { FIREBASE_SA_KEYS: JSON.stringify({ [本人.aud]: 偽の鍵 }) },
          本人,
          証,
          { 送る, 置き場: 合言葉の置き場 }
        );
        return 答える(状態, 中身);
      }
      const { 状態, 中身 } = await 部員を確かめる(
        頼み,
        { FIREBASE_SA_KEYS: JSON.stringify({ [本人.aud]: 偽の鍵 }) },
        本人,
        { 送る, 回数に収まるか: () => Promise.resolve(true) }
      );
      答える(状態, 中身);
    } catch (誤り) {
      console.error('[emu-chukei]', 誤り);
      答える(503, { error: 'いまは確かめられません。少し待ってからお試しください' });
    }
  })
  .listen(港, '127.0.0.1', () =>
    console.log(
      `[emu-chukei] http://127.0.0.1:${港} で待っています（/kojin・/kanri・/jibun・/enchou・/akashi）`
    )
  );
