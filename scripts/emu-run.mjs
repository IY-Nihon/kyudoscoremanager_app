/**
 * scripts/e2e-emu.mjs が firebase emulators:exec の中で呼ぶ。中継の代わり（scripts/emu-chukei.mjs）を立ててから
 * Playwright を流し、終わったら中継の代わりを止める
 */
import { spawn, spawnSync } from 'node:child_process';

const 中継 = spawn(process.execPath, ['scripts/emu-chukei.mjs'], { stdio: 'inherit' });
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
const 結果 = spawnSync('npx', ['playwright', 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, FB_EMULATOR: '1', PW_DIST: 'dist-emu' },
  shell: true,
});
中継.kill();
process.exit(結果.status ?? 1);
