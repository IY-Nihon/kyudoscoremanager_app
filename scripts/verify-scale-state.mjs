/**
 * 部員の所属の切り替えと、決まりの中の読み（get()）が速さにどう響くかを、検証環境で確かめる。
 *
 *   node scripts/verify-scale-state.mjs
 *
 * 確かめること:
 *  1. 団体1の部員 → 同じ端末（同じ匿名の口座）で団体2の部員 と入り直したとき、所属が入れ替わり、前の団体を読めなくなるか
 *  2. ログアウト（所属の証を消す）のあと、どの団体も読めなくなるか
 *  3. 決まりの中の get() が、団体アカウントと部員の読みの応答時間にどれだけ響くか
 *
 * 部員は中継の /kojin で入る（決まりは端末に所属の証を書かせない。fb-rest.mjs の 部員として入る）。
 * 読めるかは団体の文書（groups/{団体}）で見る（役の無い部員は記録を直接読めない。記録は中継の /jibun から受け取る）。
 * 前は 1 つ目に「本番と同じ 168 人で逆引き表への移し替えが通るか」を測っていたが、移し替えは 2026-08 に済み、
 * 4 桁の個人ID を書き込む形だったので 12/11 に外した。
 */
import {
  configFor,
  signIn,
  req,
  listAll,
  部員として入る,
  検証のパスワード,
  運営のアドレス,
} from './fb-rest.mjs';

const { apiKey, projectId } = configFor('stg');
if (projectId !== 'kyudoscoremanager-stg') {
  console.error('停止：検証環境を指していません');
  process.exit(1);
}
const PW = 検証のパスワード();
const G1 = '100001',
  G2 = '100002';
const rows = [];
// 期待値は数値でも文字列でも渡せるようにする（型違いで誤判定しないため）
const check = (name, expect, actual, note = '') => {
  const list = (Array.isArray(expect) ? expect : [expect]).map(String);
  const ok = list.includes(String(actual));
  rows.push({ 項目: name, 期待: list.join('/'), 実際: String(actual), 判定: ok ? 'OK' : 'NG', 備考: note });
};
/** 逆引き表から、招待でない個人ID（6 字）を 1 つ選ぶ */
const 個人IDを選ぶ = async (団体, 持ち主) =>
  (await listAll(projectId, `/groups/${団体}/member_lookup`, 持ち主)).find(
    (d) => /^[A-HJKMNP-Z2-9]{6}$/.test(d.id) && d.data.memberId && !d.data.招待
  ).id;
const 団体を読む = async (団体, 証) => (await req(projectId, `/groups/${団体}`, { token: 証 })).status;

const tokG1 = await signIn(apiKey, 運営のアドレス(), PW);
const tokG2 = await signIn(apiKey, 'stg-b@example.com', PW);
const ID1 = await 個人IDを選ぶ(G1, tokG1);
const ID2 = await 個人IDを選ぶ(G2, tokG2);

// ══ 1・2. 所属の切り替えとログアウト ══════════════════════════════
console.log('\n■ 1・2. 団体1の部員 → 同じ端末で団体2の部員 → ログアウト');
const 部員 = await 部員として入る('stg', G1, ID1);
check('団体1の部員として入れる', '入れた', 部員.結果);
check('団体1が読める', 200, await 団体を読む(G1, 部員.idToken));
check('団体2は読めない', 403, await 団体を読む(G2, 部員.idToken));

const 入り直し = await 部員として入る('stg', G2, ID2, 部員);
check('同じ端末で団体2の部員として入り直せる', '入れた', 入り直し.結果);
check('切替後：団体2が読める', 200, await 団体を読む(G2, 部員.idToken));
check('切替後：団体1は読めなくなる', 403, await 団体を読む(G1, 部員.idToken), '前の所属が残らない');

check(
  'ログアウト：所属の証を消せる',
  200,
  (await req(projectId, `/member_claims/${部員.uid}`, { token: 部員.idToken, method: 'DELETE' })).status
);
check('ログアウト後：どの団体も読めない', 403, await 団体を読む(G2, 部員.idToken));

// ══ 3. 応答時間（決まりの中の get() の影響）══════════════════════
console.log('\n■ 3. 応答時間');
const measure = async (label, fn, n = 10) => {
  const ts = [];
  for (let i = 0; i < n; i++) {
    const s = Date.now();
    await fn();
    ts.push(Date.now() - s);
  }
  ts.sort((a, b) => a - b);
  return { label, 中央値: ts[Math.floor(n / 2)] + 'ms', 最小: ts[0] + 'ms', 最大: ts[n - 1] + 'ms' };
};
const 部員2 = await 部員として入る('stg', G1, ID1);
const timings = [
  await measure('団体アカウント', () => 団体を読む(G1, tokG1)),
  await measure('所属の証のある部員', () => 団体を読む(G1, 部員2.idToken)),
];
console.table(timings);
await req(projectId, `/member_claims/${部員2.uid}`, { token: 部員2.idToken, method: 'DELETE' });

console.table(rows);
const fail = rows.filter((r) => r.判定 === 'NG').length;
console.log(`\n合格 ${rows.length - fail} / 不合格 ${fail}`);
process.exit(fail === 0 ? 0 : 1);
