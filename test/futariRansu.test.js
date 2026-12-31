/**
 * 2 台で同時に触る乱数（2027-01-01）。端末ごとに受け持ちの欄（出欠の人・○× のマス・題・メモ・人の名前）を分け、送り終わる前に
 * 続けて触ったり、圏外にしたり、閉じて開き直したりして、落ち着いたあと、どの欄も受け持ちの端末の最後の値かを見る。
 * test/futariDoki.test.js の乱数は 1 手ごとに落ち着くのを待つので、送りの途中で重なる不具合は出なかった。
 * 多く回すとき：RANSU=1-500 node --test test/futariRansu.test.js
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 二台, 進める } = require('./helpers/futariNoDai');
const { その日の出欠を直す } = require('../src/attendanceRules');

const 日 = { 古い: '2026-06-01', 近い: '2026-12-18' };
const 射手 = (id, 人, marks) => ({
  id,
  memberId: 'm' + 人,
  name: '人' + 人,
  gender: '男子',
  grade: 人,
  marks,
});

async function 一種(種) {
  const 台 = await 二台(種);
  const 選ぶ = (並び) => 並び[Math.floor(台.乱() * 並び.length)];
  const 日記 = [];
  const 最後 = {}; // 欄 → 受け持ちの端末が最後に入れた値
  const 圏外 = [false, false];
  let 通し = 0;
  try {
    for (const id of ['古い', '近い'])
      台.店(0).updateSession(id, {
        archers: [射手('a-' + id, 1, ['○', '×', '', '']), 射手('b-' + id, 2, ['', '', '', ''])],
      });
    await 進める(5000);
    const 直す = (番, 店, 種類) => {
      const id = 選ぶ(['古い', '近い']);
      if (種類 === '出欠') {
        const 人 = 番 ? 'm3' : 選ぶ(['m1', 'm2']);
        const 印 = 選ぶ(['present', 'late', 'early', ...(人 === 'm3' ? ['absent'] : [])]);
        for (const 分 of その日の出欠を直す(店.sessions, 人, 日[id], 印) || []) {
          店.updateSession(分.id, { attendance: 分.attendance });
          最後[`${id}/出欠/${人}`] = 印;
        }
      } else if (種類 === '印') {
        const 誰 = 選ぶ(['a-', 'b-']) + id;
        const マス = 番 * 2 + 選ぶ([0, 1]);
        const 印 = 選ぶ(['○', '×', '']);
        const 記録 = 店.sessions.find((一つ) => 一つ.id === id);
        店.updateSession(id, {
          archers: 記録.archers.map((一人) =>
            一人.id === 誰
              ? {
                  ...一人,
                  marks: 一人.marks.map((前, 何) => (何 === マス ? 印 : 前)),
                  lastModified: Date.now(),
                }
              : 一人
          ),
        });
        最後[`${id}/${誰}/${マス}`] = 印;
      } else if (種類 === '名前') {
        const 人 = 番 ? 'm2' : 'm1';
        店.updateMember(人, { name: '名' + ++通し });
        最後[`${人}/名前`] = '名' + 通し;
      } else {
        const 欄 = 番 ? 'note' : 'title';
        店.updateSession(id, { [欄]: 欄 + ++通し });
        最後[`${id}/${欄}`] = 欄 + 通し;
      }
    };
    const 重み = [
      '出欠',
      '出欠',
      '出欠',
      '印',
      '印',
      '印',
      '字',
      '名前',
      '取り直す',
      '同期',
      '閉じる',
      '電波',
      '電波',
    ];
    for (let 回 = 0; 回 < 40; 回++) {
      const 番 = 選ぶ([0, 1]);
      const 名 = 台.開いているか(番) ? 選ぶ(重み) : '開く';
      日記.push(番 + 名);
      if (名 === '開く') {
        await 台.開く(番);
        if (圏外[番]) 台.store(番).setState({ isNetworkOnline: false });
      } else if (名 === '閉じる') {
        if (台.開いているか(1 - 番)) 台.閉じる(番);
      } else if (名 === '電波') {
        圏外[番] = !圏外[番];
        if (圏外[番]) 台.電波を切る(番);
        else 台.電波を戻す(番);
      } else if (名 === '取り直す') 台.店(番).fetchAndOverwriteFromCloud();
      else if (名 === '同期') 台.店(番).syncSessions();
      else 直す(番, 台.店(番), 名);
      await 進める(選ぶ([0, 1, 20, 100, 400, 900, 2500]));
    }
    for (const 番 of [0, 1]) {
      if (!台.開いているか(番)) await 台.開く(番);
      if (圏外[番]) 台.電波を戻す(番);
    }
    await 進める(20000);
    for (const 番 of [0, 1]) 台.店(番).syncSessions();
    await 進める(10000);
    const 今の = (一覧, 名簿) =>
      Object.fromEntries(
        Object.keys(最後).map((鍵) => {
          const [id, 欄, 先] = 鍵.split('/');
          if (欄 === '名前') {
            // 名簿の名前と、記録に写した名前
            const 写し = 一覧.flatMap((記録) => 記録.archers.filter((一人) => 一人.memberId === id));
            const 名たち = [名簿.find((人) => 人.id === id), ...写し].map((人) => 人.name);
            return [鍵, [...new Set(名たち)].join()];
          }
          const 記録 = 一覧.find((一つ) => 一つ.id === id);
          if (欄 === '出欠') return [鍵, (記録.attendance || {})[先]];
          return [鍵, 先 ? 記録.archers.find((一人) => 一人.id === 欄).marks[Number(先)] : 記録[欄]];
        })
      );
    const 文 = `種 ${種}：${日記.join(' ')}`;
    assert.deepStrictEqual(
      今の([...台.雲('sessions').values()], [...台.雲('members').values()]),
      最後,
      '雲 ' + 文
    );
    for (const 番 of [0, 1]) {
      assert.deepStrictEqual(今の(台.店(番).sessions, 台.店(番).members), 最後, `端末${番} ` + 文);
      assert.strictEqual(台.店(番).countUnsynced(), 0, `端末${番} に未同期が残る ` + 文);
    }
  } finally {
    台.片付ける();
  }
}

const [始, 終] = (process.env.RANSU || '1-40').split('-').map(Number);
test(`2 台で続けて触っても、どちらの直しも最後の値で残る（乱数の ${終 - 始 + 1} 通り）`, async () => {
  for (let 種 = 始; 種 <= 終; 種++) await 一種(種);
});
