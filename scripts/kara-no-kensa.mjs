/**
 * 中身の空の模擬環境（EMU_KARA=1）で流せる E2E を並べて出す（.github/workflows/test.yml の 画面）。
 * 控えの団体（100001 など。e2e/.emu-data）に入る検査は除く。新しい検査は、団体を自分で作る形なら勝手に入る
 *   手元で：EMU_KARA=1 STG_TEST_PASSWORD=kara-no-kensa-1 npm run e2e:emu -- $(node scripts/kara-no-kensa.mjs) --project=スマホ --no-deps
 */
import fs from 'node:fs';

/** 控えの団体は使わないが、空の模擬環境では流せないもの（検証環境の雲や firebase CLI の権限が要る） */
const 流せない = new Set(['accountDeletionFull.spec.mjs', 'mailLink.spec.mjs']);
console.log(
  fs
    .readdirSync('e2e')
    .filter((名) => 名.endsWith('.spec.mjs') && !流せない.has(名))
    .filter((名) => !/\.auth\/|'10000\d'/.test(fs.readFileSync('e2e/' + 名, 'utf8')))
    .map((名) => 'e2e/' + 名)
    .join(' ')
);
