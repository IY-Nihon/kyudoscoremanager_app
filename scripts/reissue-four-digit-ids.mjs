/**
 * 4 桁の個人ID のままの人を、全団体まとめて 6 字の個人ID に替える（2026-12-06 本人「一度に替える」）。
 *
 *   node scripts/reissue-four-digit-ids.mjs prod                 … 本番・数えるだけ（何も書かない）
 *   node scripts/reissue-four-digit-ids.mjs prod 替える <控えの置き場> … 本番・替える（先に逆引き表を全部控える）
 *   node scripts/reissue-four-digit-ids.mjs stg [替える <控えの置き場>] … 検証環境（ONLY_GROUP=団体ID でその団体だけ）
 *
 * 4 桁は 2026-12-03 からログインに使えない（src/kojinId.js）。団体の持ち主が設定の「全員の個人IDを新しくする」で
 * 替えるまで逆引き表に残り、設定の行と画面の下の帯が出続けていた。持ち主の端末の「4 桁の人だけ替える」
 *（前の src/storeMembers.js の ensurePersonalIds(true)。12/6 に引数ごと外した）と同じことを、開かない団体の分も一度にする。
 *  - 名簿（members）の人のうち、逆引き表で見た今の個人ID が 4 桁の人だけ替える（6 字を持つ人・ID の無い人は触らない）
 *  - 新しい行は {memberId, 形: 2, updatedAt}。前の 4 桁の行は消さずに「消した」印へ書き換える（決まりと同じ形）
 *  - 番号は、消した印の行も含めて逆引き表にある番号と重ねない
 * 新しい ID は、持ち主が管理者モードでメンバーのタブから見る（ここでは出さない）。
 * 控えの置き場は倉庫の外に（個人ID が入る）。団体の ID・名前は画面にも出さない（公開の倉庫の決まり）。
 * 認証は Firebase CLI の権限（`firebase login` が済んでいること）。所有者の権限で書くので、決まりは通らない。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const 個人ID = require('../src/kojinId.js');

const 対象 = process.argv[2] || 'stg';
const 替える = process.argv[3] === '替える';
const 控えの置き場 = process.argv[4];
if (!['stg', 'prod'].includes(対象) || (替える && !控えの置き場)) {
  console.error('使い方: node scripts/reissue-four-digit-ids.mjs <stg|prod> [替える <控えの置き場>]');
  process.exit(1);
}
if (替える && path.resolve(控えの置き場).startsWith(path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..'))) {
  console.error('控えは倉庫の外に置いてください（個人ID が入ります）');
  process.exit(1);
}
const 企画 = 対象 === 'stg' ? 'kyudoscoremanager-stg' : 'kyudoscoremanager';
const 設定 = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
const refresh = fs.existsSync(設定) ? JSON.parse(fs.readFileSync(設定, 'utf8')).tokens?.refresh_token : null;
if (!refresh) {
  console.error('firebase login が済んでいません');
  process.exit(1);
}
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
if (!access_token) {
  console.error('access token を取れませんでした');
  process.exit(1);
}
const 頭 = { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' };
const 文書の根 = `projects/${企画}/databases/(default)/documents`;
const 根 = `https://firestore.googleapis.com/v1/${文書の根}`;

async function 取る(道) {
  const 出 = [];
  let token = '';
  for (;;) {
    const j = await (
      await fetch(`${根}/${道}?pageSize=300${token ? `&pageToken=${token}` : ''}`, { headers: 頭 })
    ).json();
    if (j.error) throw new Error(`${道} を読めません: ${j.error.message || ''}`);
    (j.documents || []).forEach((d) => 出.push(d));
    if (!j.nextPageToken) break;
    token = j.nextPageToken;
  }
  return 出;
}
const 番号 = (文書) => 文書.name.split('/').pop();
const 字 = (d, 名) => d.fields?.[名]?.stringValue || '';
const 真 = (d, 名) => d.fields?.[名]?.booleanValue === true;

async function 書く(書き込み) {
  for (let 番 = 0; 番 < 書き込み.length; 番 += 400) {
    const r = await fetch(`https://firestore.googleapis.com/v1/${文書の根}:commit`, {
      method: 'POST',
      headers: 頭,
      body: JSON.stringify({ writes: 書き込み.slice(番, 番 + 400) }),
    });
    if (!r.ok) throw new Error(`書けませんでした（${r.status}）: ${(await r.text()).slice(0, 300)}`);
  }
}

console.log(`接続先: ${企画}（${替える ? '替える' : '数えるだけ'}）`);
// ONLY_GROUP＝団体 ID … その団体だけ（検証環境で試すとき）
const 団体たち = (await 取る('groups')).map(番号).filter((団体) => !process.env.ONLY_GROUP || 団体 === process.env.ONLY_GROUP);
const 控え = {};
const 段取り = [];
for (const 団体 of 団体たち) {
  const [部員, 逆引き] = await Promise.all([取る(`groups/${団体}/members`), 取る(`groups/${団体}/member_lookup`)]);
  控え[団体] = 逆引き.map((d) => ({ name: d.name, fields: d.fields || {} }));
  // 持ち主の端末と同じ見方（src/storeMembers.js の 逆引き表を読む・個人IDの表を作る）
  const 使っている = new Set(逆引き.map(番号));
  const 表 = {};
  for (const d of 逆引き) {
    const id = 番号(d);
    const memberId = 字(d, 'memberId');
    if (真(d, '消した') || !memberId || 真(d, '招待') || !個人ID.個人IDの形か(id)) continue;
    const 前 = 表[memberId];
    if (!前 || (!個人ID.新しい形.test(前) && 個人ID.新しい形.test(id))) 表[memberId] = id;
  }
  const 書き込み = [];
  let 人数 = 0;
  const 今 = new Date().toISOString();
  for (const d of 部員) {
    const memberId = 番号(d);
    const 今のID = 表[memberId] || '';
    if (!個人ID.古い形.test(今のID)) continue;
    const 新しいID = 個人ID.個人IDを作る([...使っている], webcrypto);
    使っている.add(新しいID);
    人数++;
    書き込み.push({
      update: {
        name: `${文書の根}/groups/${団体}/member_lookup/${新しいID}`,
        fields: {
          memberId: { stringValue: memberId },
          形: { integerValue: String(個人ID.逆引きの形) },
          updatedAt: { timestampValue: 今 },
        },
      },
      currentDocument: { exists: false },
    });
    書き込み.push({
      update: {
        name: `${文書の根}/groups/${団体}/member_lookup/${今のID}`,
        fields: {
          memberId: { stringValue: '' },
          消した: { booleanValue: true },
          形: { integerValue: String(個人ID.逆引きの形) },
          updatedAt: { timestampValue: 今 },
        },
      },
      currentDocument: { exists: true },
    });
  }
  if (人数) 段取り.push({ 団体, 人数, 名簿: 部員.length, 書き込み });
}
段取り.forEach((段, 番) => console.log(`団体 ${番 + 1}: 4 桁の人 ${段.人数}（名簿 ${段.名簿} 人）`));
console.log(`合計: ${段取り.length} 団体・${段取り.reduce((和, 段) => 和 + 段.人数, 0)} 人`);
if (!替える) process.exit(0);

fs.mkdirSync(控えの置き場, { recursive: true });
const 控えの名 = path.join(控えの置き場, `member_lookup-${対象}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(控えの名, JSON.stringify(控え));
console.log(`控え: ${控えの名}（${Object.keys(控え).length} 団体）`);
for (const [番, 段] of 段取り.entries()) {
  await 書く(段.書き込み);
  console.log(`団体 ${番 + 1}: ${段.人数} 人を替えた`);
}
console.log('済み');
