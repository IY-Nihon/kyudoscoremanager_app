/**
 * セキュリティルールの許可/拒否を実トークンで総当たりする（検証環境だけ）。
 *
 *   node scripts/verify-rules.mjs
 *
 * 期待した HTTP コードと実際が全て一致したときだけ合格。
 * ルールはクライアント経由でしか効かないため、Admin SDK ではなく
 * Identity Toolkit で取得した実トークンで検証する。
 * 部員は中継の /kojin で入る（fb-rest.mjs の 部員として入る）。端末は逆引き表を読めず、所属の証も書けない（2026-11-04）。
 * 検証環境だけで流す：退部した部員の証が効かなくなるか（SEC-7）を、部員を一度消して戻して確かめるため。
 * 前は「段階 1・2」（2026-08〜09 に決まりを 2 回に分けて入れたころ）と 4 桁の個人ID を前提にしていたので、12/11 に今の決まりに直した。
 * 決まりの細かい確かめは、手元の模擬環境の検査（npm run test:rules。GitHub でも毎回流れる）にもある。
 */
import {
  configFor,
  signIn,
  signInAnonymously,
  req,
  setDoc,
  listAll,
  toFields,
  部員として入る,
  検証のパスワード,
  運営のアドレス,
} from './fb-rest.mjs';

const { apiKey, projectId } = configFor('stg');
if (projectId !== 'kyudoscoremanager-stg') {
  console.error('停止：検証環境を指していません（部員を一度消して戻すので、本番では流さない）');
  process.exit(1);
}
const PW = 検証のパスワード();
const G1 = '100001',
  G2 = '100002';
const EMAIL1 = 運営のアドレス();

console.log(`対象: ${projectId}\n`);

const tokG1 = await signIn(apiKey, EMAIL1, PW);
const anon = await signInAnonymously(apiKey);

// 団体1の役の無い部員の個人ID（逆引き表。形 2）を、団体1のトークンで取っておく
const 役 = await req(projectId, `/groups/${G1}/config/roles`, { token: tokG1 });
const 割り当て =
  (役.json && 役.json.fields && 役.json.fields.割り当て && 役.json.fields.割り当て.mapValue.fields) || {};
const 逆引き = await listAll(projectId, `/groups/${G1}/member_lookup`, tokG1);
const 行 = 逆引き.find(
  (d) =>
    /^[A-HJKMNP-Z2-9]{6}$/.test(d.id) && d.data.memberId && !d.data.招待 && !(d.data.memberId in 割り当て)
);
if (!行) throw new Error('役の無い部員の個人ID が見つかりません');
const PID = 行.id;
const MID = 行.data.memberId;

const cases = [
  // ── 未認証 ────────────────────────────────────────────
  { name: '未認証：団体データを読む', token: null, path: `/groups/${G1}/sessions`, expect: [403] },
  { name: '未認証：group_accounts を list', token: null, path: '/group_accounts', expect: [403] },
  { name: '未認証：group_accounts を get', token: null, path: `/group_accounts/${G1}`, expect: [200] },
  { name: '未認証：inquiries を読む', token: null, path: '/inquiries', expect: [403] },
  // ── 団体アカウント ────────────────────────────────────
  { name: '団体：自団体を読む', token: tokG1, path: `/groups/${G1}/sessions`, expect: [200] },
  { name: '団体：自団体のメンバーを読む', token: tokG1, path: `/groups/${G1}/members`, expect: [200] },
  { name: '団体：自団体の設定を読む', token: tokG1, path: `/groups/${G1}/config`, expect: [200] },
  {
    name: '団体：自団体の出欠を読む',
    token: tokG1,
    path: `/groups/${G1}/officialPracticeDays`,
    expect: [200],
  },
  { name: '団体：他団体を読む', token: tokG1, path: `/groups/${G2}/sessions`, expect: [403] },
  { name: '団体：他団体のメンバーを読む', token: tokG1, path: `/groups/${G2}/members`, expect: [403] },
  { name: '団体：groups を list', token: tokG1, path: '/groups', expect: [403] },
  // ── 匿名（所属の証の無い部員） ─────────────────────────
  { name: '匿名：inquiries を読む', token: anon.idToken, path: '/inquiries', expect: [403] },
  {
    name: '匿名(証無)：団体データを読む',
    token: anon.idToken,
    path: `/groups/${G1}/sessions`,
    expect: [403],
  },
  { name: '匿名(証無)：名簿を list', token: anon.idToken, path: `/groups/${G1}/members`, expect: [403] },
  {
    name: '匿名：member_lookup を list',
    token: anon.idToken,
    path: `/groups/${G1}/member_lookup`,
    expect: [403],
  },
  {
    name: '匿名：誤った個人IDで get',
    token: anon.idToken,
    path: `/groups/${G1}/member_lookup/AAAAAA`,
    expect: [403, 404],
  },
  // 前は正しい個人ID なら引けた（総当たりで試せた）。今は持ち主だけ。部員は中継の /kojin で入る（2026-11-04）
  {
    name: '匿名：正しい個人IDでも get できない',
    token: anon.idToken,
    path: `/groups/${G1}/member_lookup/${PID}`,
    expect: [403],
  },
];

let pass = 0,
  fail = 0;
const rows = [];
for (const c of cases) {
  const q = c.path.split('/').length % 2 === 1 ? '?pageSize=1' : '';
  const { status } = await req(projectId, c.path, { token: c.token, query: q });
  const ok = c.expect.includes(status);
  rows.push({ 項目: c.name, 期待: c.expect.join('/'), 実際: status, 判定: ok ? 'OK' : 'NG' });
  ok ? pass++ : fail++;
}

// ── 書き込み系 ────────────────────────────────────────
{
  const 記す = (項目, 期待, 実際) => {
    const ok = String(実際) === String(期待);
    rows.push({ 項目, 期待: String(期待), 実際, 判定: ok ? 'OK' : 'NG' });
    ok ? pass++ : fail++;
  };
  const claimPath = `/member_claims/${anon.uid}`;

  // 端末は所属の証を書けない。memberId を偽っても、正しい値でも断る（書くのは中継だけ。2026-11-04）
  記す(
    '匿名：memberId を偽って証を作る',
    403,
    (
      await setDoc(
        projectId,
        claimPath,
        { groupId: G1, memberId: 'にせもの', personalId: PID, claimedAt: Date.now() },
        anon.idToken
      )
    ).status
  );
  記す(
    '匿名：正しい値でも証を自分では作れない',
    403,
    (
      await setDoc(
        projectId,
        claimPath,
        { groupId: G1, memberId: MID, personalId: PID, claimedAt: Date.now() },
        anon.idToken
      )
    ).status
  );

  // 中継の /kojin で入る（中継が確かめて証を書く）
  const 入 = await 部員として入る('stg', G1, PID, anon);
  記す('部員：中継の /kojin で入る', '入れた', 入.結果);

  // 役の無い部員（部員（自分））は、自団体の文書と名簿は読めるが、記録は直接読めない（中継の /jibun から受け取る。3 段目）
  const 読む = async (path) =>
    (
      await req(projectId, path, {
        token: anon.idToken,
        query: path.split('/').length % 2 === 1 ? '?pageSize=1' : '',
      })
    ).status;
  記す('証あり：自団体の文書を読む', 200, await 読む(`/groups/${G1}`));
  記す('証あり：名簿を読む', 200, await 読む(`/groups/${G1}/members`));
  記す('証あり（役無し）：記録を直接読めない', 403, await 読む(`/groups/${G1}/sessions`));
  記す('証あり：他団体を読む', 403, await 読む(`/groups/${G2}`));

  // 記録を作る（部員の端末は作った人に自分のメンバーの id を付ける。4 段目）
  記す(
    '証あり：記録を作る',
    200,
    (
      await setDoc(
        projectId,
        `/groups/${G1}/sessions/verify-by-member`,
        { id: 'verify-by-member', title: '検証', date: Date.now(), archers: [], createdBy: MID },
        anon.idToken
      )
    ).status
  );
  await req(projectId, `/groups/${G1}/sessions/verify-by-member`, { token: tokG1, method: 'DELETE' });

  // SEC-7：退部した部員は証が残っていても読めないこと。
  // members から消して、同じ証で読めなくなることを確認する。
  // 控えは REST の生の形（型付き）で取り、そのまま書き戻す。listAll の data（JS の値）で書き戻すと、
  // 日時（timestampValue）が文字（stringValue）に化ける（2026-09-24 に気づいた）
  const 生の控え = await req(projectId, `/groups/${G1}/members/${MID}`, { token: tokG1 });
  if (生の控え.status !== 200 || !生の控え.json?.fields)
    throw new Error(`控えを取れませんでした (HTTP ${生の控え.status})`);
  await req(projectId, `/groups/${G1}/members/${MID}`, { token: tokG1, method: 'DELETE' });
  記す('SEC-7 名簿から消した部員の証', 403, await 読む(`/groups/${G1}`));
  const 戻した = await req(projectId, `/groups/${G1}/members/${MID}`, {
    token: tokG1,
    method: 'PATCH',
    body: { fields: 生の控え.json.fields },
  }); // 復元
  if (戻した.status !== 200)
    console.error(
      `★ メンバー ${MID} を戻せませんでした (HTTP ${戻した.status})。検証環境の団体 ${G1} を確かめてください`
    );

  await req(projectId, claimPath, { token: anon.idToken, method: 'DELETE' });
}

// ── 異常系：断られるべき書き込み（通ってしまえば NG）──────────
// 診断（2026-10-02 の別 AI のレビュー）が「異常系の自動検査が無い」と指摘したぶん。
// どれも 403 が正しい。ルールが緩んでいると検証環境に紛れ込みが残るので、NG が出たら団体の
// 外の入れ物（inquiries / errorReports）を見て消す。
// Storage の検査は外した（2026-10-05）。本番・検証環境とも Storage の入れ物が無く（一覧を引くと 404）、
// アプリも使っていない（問い合わせの写真は、文字に直して Firestore の inquiries に入れている）
{
  const 断られる = (項目, 結果) => {
    const ok = 結果.status === 403;
    rows.push({ 項目, 期待: '403', 実際: 結果.status, 判定: ok ? 'OK' : 'NG' });
    ok ? pass++ : fail++;
  };
  const 作る = (入れ物, 値, token) =>
    req(projectId, `/${入れ物}`, { token, method: 'POST', body: { fields: toFields(値) } });
  const 長い = 'あ'.repeat(5000);

  await 断られる(
    '匿名：inquiries へ 5000 字以上の本文',
    await 作る('inquiries', { content: 長い, createdAt: Date.now() }, anon.idToken)
  );
  await 断られる(
    '匿名：inquiries へ空の本文',
    await 作る('inquiries', { content: '', createdAt: Date.now() }, anon.idToken)
  );
  await 断られる(
    '匿名：inquiries へ決まりに無い項目',
    await 作る('inquiries', { content: 'テスト', isAdmin: true }, anon.idToken)
  );
  await 断られる(
    '未認証：inquiries へ書く',
    await 作る('inquiries', { content: 'テスト', createdAt: Date.now() }, null)
  );
  await 断られる(
    '匿名：errorReports へ決まりに無い項目',
    await 作る('errorReports', { message: 'x', stack: '', trail: [], device: '', extra: 'y' }, anon.idToken)
  );
  await 断られる(
    '未認証：errorReports へ書く',
    await 作る('errorReports', { message: 'x', stack: '', trail: [], device: '' }, null)
  );
  await 断られる(
    '匿名：member_lookup へ書く（逆引き表を偽る）',
    await setDoc(projectId, `/groups/${G1}/member_lookup/ZZZZZZ`, { memberId: MID, 形: 2 }, anon.idToken)
  );
  await 断られる(
    '匿名：他団体の group_accounts を書き換える',
    await setDoc(projectId, `/group_accounts/${G1}`, { id: G1, email: 'evil@example.com' }, anon.idToken)
  );
}

console.table(rows);
console.log(`\n合格 ${pass} / 不合格 ${fail}`);
process.exit(fail === 0 ? 0 : 1);
