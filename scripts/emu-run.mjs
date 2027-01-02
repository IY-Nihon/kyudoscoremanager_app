/**
 * scripts/e2e-emu.mjs が firebase emulators:exec の中で呼ぶ。中継の代わり（scripts/emu-chukei.mjs）を立ててから
 * Playwright を流し、終わったら中継の代わりを止める
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

// 途中で落ちたら、わけを書いて立て直す（12/31：黙って消え、中継に聞く検査だけが 18 件続けて落ちた）
let 中継;
let 終わり = false;
const 中継を立てる = () => {
  中継 = spawn(process.execPath, ['scripts/emu-chukei.mjs'], { stdio: 'inherit' });
  中継.on('exit', (番号, 合図) => {
    if (終わり) return;
    console.log(`[emu-run] 中継の代わりが止まったので立て直します（終わりの番号 ${番号}・合図 ${合図}）`);
    setTimeout(() => 終わり || 中継を立てる(), 500);
  });
};
中継を立てる();
// 立ち上がるのを待つ（/kojin 以外は 503 を返す）
for (let 回 = 0; 回 < 50; 回++) {
  try {
    await fetch('http://127.0.0.1:8788/');
    break;
  } catch {
    await new Promise((解く) => setTimeout(解く, 200));
  }
}
// 立ち上がった直後の Firestore に 7 つの画面（下ごしらえ）が一斉に聞くと、どれにも返事が来ないまま 90 秒で落ちることが
// ある（12/29。続けて流すと 4 回続いた）。先に 1 件ずつ聞いて、中身と決まり（rules）を読み終えさせておく
const 倉 = `http://127.0.0.1:${process.env.EMU_FIRESTORE_PORT || 8080}/v1/projects/kyudoscoremanager-stg/databases/(default)/documents`;
for (const [道, 頭] of [
  ['groups?pageSize=1', { Authorization: 'Bearer owner' }],
  ['groups/100003', {}], // 決まりを通る読み（断られてよい）
  ['group_accounts/100003', {}],
])
  await fetch(`${倉}/${道}`, { headers: 頭, signal: AbortSignal.timeout(30000) })
    .then((r) => r.text())
    .catch((e) => console.log('[emu-run] 温めの問い合わせに返事が無い：', 道, e.name));
// 中身の控えなし（EMU_KARA=1）のとき：検査の団体を作るときに写す元（e2e/emu-dantai.mjs の 100005）だけを、作り物で置く
if (process.env.EMU_KARA === '1') {
  const { 同意の記録 } = createRequire(import.meta.url)('../src/legalDocs.js');
  const 字 = (stringValue) => ({ stringValue });
  const 今 = { timestampValue: new Date().toISOString() };
  const 年度 = new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0);
  const 同意 = Object.entries(同意の記録()).map(([鍵, 値]) => [鍵, typeof 値 === 'string' ? 字(値) : 今]);
  for (const [道, fields] of [
    [
      'group_accounts/100005',
      { id: 字('100005'), email: 字('hinagata@example.com'), verified: { booleanValue: true } },
    ],
    [
      'group_accounts/100005/private/consent',
      { name: 字('検査の部'), createdAt: 今, ...Object.fromEntries(同意) },
    ],
    ['groups/100005', { groupName: 字('検査の部') }],
    [
      'groups/100005/config/app_settings',
      {
        autoPromotionEnabled: { booleanValue: false },
        promotionCheck: { booleanValue: true },
        useTerm: { booleanValue: false },
        lastPromotionYear: { integerValue: String(年度) },
        lastModified: 今,
      },
    ],
  ]) {
    const 置いた = await fetch(`${倉}/${道}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
    if (!置いた.ok) throw new Error(`ひな形の ${道} を置けない（${置いた.status}）`);
  }
}
const 結果 = await new Promise((解く) =>
  spawn('npx', ['playwright', 'test', ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, FB_EMULATOR: '1', PW_DIST: process.env.PW_DIST || 'dist-emu' },
    shell: true,
  })
    .on('exit', 解く)
    .on('error', () => 解く(1))
);
終わり = true;
中継.kill();
process.exit(結果 ?? 1);
