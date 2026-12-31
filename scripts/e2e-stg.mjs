/**
 * エミュレーター向けの検査とお試しモードの検査を、検証環境に本物の団体を作って流す（2027-01-01。e2e/stg-kanri.mjs）。
 *
 *   npm run e2e:stg -- [playwright の引数]      例：npm run e2e:stg -- e2e/kesuMae.spec.mjs --project=iPhone
 *
 * 前に要るもの：検証環境向けの束（BUILD_OUT=dist-stg-e2e npm run build:stg）・firebase login。
 * 流し終えたら、作った団体を消す（途中で止めたときは node scripts/stg-kensa-katazuke.mjs）
 */
import { spawnSync } from 'node:child_process';

const 環境 = {
  ...process.env,
  STG_KANRI: '1',
  PW_DIST: process.env.PW_DIST || 'dist-stg-e2e',
  // 控えは回ごとに分ける（港を分けて 2 つ流しているとき、先に終わったほうが、もう一方の団体を消さない）
  STG_DANTAI: `e2e/.auth/stg-dantai-${process.pid}.txt`,
};
if (環境.FB_EMULATOR === '1') throw new Error('FB_EMULATOR=1 とは一緒に使えません');
const 引数 = process.argv
  .slice(2)
  .map((a) => JSON.stringify(a))
  .join(' ');
const 結果 = spawnSync(`npx playwright test ${引数}`, { shell: true, stdio: 'inherit', env: 環境 });
spawnSync('node scripts/stg-kensa-katazuke.mjs', { shell: true, stdio: 'inherit', env: 環境 });
process.exit(結果.status ?? 1);
