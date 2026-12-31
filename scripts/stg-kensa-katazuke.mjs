/**
 * npm run e2e:stg が検証環境に作った団体と口座を消す。
 *
 *   node scripts/stg-kensa-katazuke.mjs
 *
 * 控え（e2e/.auth/stg-dantai-….txt）が残っている回の分を全部消す。流している最中の回があるときは流さない
 * （STG_DANTAI=控え を付ければ、その回の分だけ）。消すのは、控えがあり、登録メールアドレスも検査の形（stg-呼び名-団体ID@example.com・
 * 団体ID は 700000 番台。dantaiLogin は 呼び名-時刻-番-乱数@example.com）のものだけ。台帳の団体（scripts/stg-fixtures.mjs）には触らない
 */
import fs from 'node:fs';
import { 検証環境の通行証, 検証環境の作った団体を片付ける } from './fb-rest.mjs';

const 控えたち = process.env.STG_DANTAI
  ? [process.env.STG_DANTAI]
  : fs
      .readdirSync('e2e/.auth')
      .filter((名) => /^stg-dantai-\d+\.txt$/.test(名))
      .map((名) => 'e2e/.auth/' + 名);
const 在る控え = 控えたち.filter((道) => fs.existsSync(道));
if (!在る控え.length) process.exit(0);
const 行 = [...new Set(在る控え.flatMap((道) => fs.readFileSync(道, 'utf8').split(/\r?\n/)).filter(Boolean))];
const 証 = await 検証環境の通行証();
const 頭 = {
  Authorization: `Bearer ${証}`,
  'Content-Type': 'application/json',
  'x-goog-user-project': 'kyudoscoremanager-stg',
};
const 根 = 'https://firestore.googleapis.com/v1/projects/kyudoscoremanager-stg/databases/(default)/documents';
const 呼ぶ = async (道, 頼み = {}) => {
  const 返り = await fetch(道, { headers: 頭, ...頼み });
  if (!返り.ok && 返り.status !== 404) throw new Error(`${返り.status}`);
  return 返り.json();
};

async function 下を消す(道) {
  const { collectionIds = [] } = await 呼ぶ(`${根}/${道}:listCollectionIds`, { method: 'POST', body: '{}' });
  for (const 名 of collectionIds) {
    const 名たち = [];
    let 続き = '';
    do {
      const j = await 呼ぶ(
        `${根}/${道}/${名}?pageSize=300&showMissing=true&mask.fieldPaths=__name__${続き && `&pageToken=${encodeURIComponent(続き)}`}`
      );
      名たち.push(...(j.documents || []).map((文書) => 文書.name));
      続き = j.nextPageToken || '';
    } while (続き);
    // 下に集まりを持つのは、人の弓具（members/{id}/…）など。文書を先に消すと、下が見えなくなる
    if (名 === 'members')
      for (const 一つ of 名たち)
        await 下を消す(一つ.split('/documents/')[1].split('/').map(encodeURIComponent).join('/'));
    for (let 番 = 0; 番 < 名たち.length; 番 += 300)
      await 呼ぶ(`${根}:commit`, {
        method: 'POST',
        body: JSON.stringify({ writes: 名たち.slice(番, 番 + 300).map((name) => ({ delete: name })) }),
      });
  }
}

const 残り = [];
let 数 = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let メール = 行.shift(); メール; メール = 行.shift()) {
      const 形 = メール.match(/^stg-[a-zA-Z0-9]+-(7\d{5})@example\.com$/);
      if (!形 && !/^[a-z]+-\d{13}-\d+-\d+@example\.com$/.test(メール)) continue;
      try {
        if (形) {
          await 下を消す(`groups/${形[1]}`);
          await 下を消す(`group_accounts/${形[1]}`);
        }
        await 検証環境の作った団体を片付ける(メール);
        数++;
      } catch (誤り) {
        残り.push(メール);
        console.error(`消せない ${メール}：${誤り.message}`);
      }
    }
  })
);
for (const 道 of 在る控え) fs.rmSync(道);
if (残り.length) fs.writeFileSync(在る控え[0], 残り.map((メール) => メール + '\n').join(''));
console.log(`検査の団体を ${数} 個消しました（残り ${残り.length}）`);
