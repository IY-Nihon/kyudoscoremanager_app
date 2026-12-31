/**
 * 同じブラウザで 2 つのタブを開いたときの、端末の控えの記録表（src/hikaeNoTab.js。2026-12-31）。
 * 前は、開いたままの古いタブが同期のたびに自分の記録表ごと控えを書き、新しいタブで付けている途中の記録表を消した
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { タブの見張りを作る } = require('../src/hikaeNoTab');

const 名 = '控え';
const 人 = { activeGroupId: 'g1', activeRole: 'group', myMemberId: null };
function ブラウザ() {
  const 箱 = new Map();
  const 置き場 = { getItem: (鍵) => 箱.get(鍵) ?? null, setItem: (鍵, 値) => void 箱.set(鍵, 値) };
  let 時 = 1000;
  return {
    読む: () => JSON.parse(箱.get(名)).state,
    /** タブを開く。返すのは、項目を直して書く関数 */
    開く: (はじめ = {}) => {
      const 見張り = タブの見張りを作る({ 置き場, 今: () => ++時 });
      const 控え = JSON.parse(箱.get(名) ?? 'null');
      if (控え) 見張り.読んだ(名, 控え);
      let state = { ...人, archers: [], shotsPerRound: 8, ...(控え && 控え.state), ...はじめ };
      return (直し = {}) => {
        state = { ...state, ...直し };
        箱.set(名, JSON.stringify(見張り.書く前に(名, { state, version: 0 })));
      };
    },
  };
}

test('古いタブが同期で書いても、新しいタブで付けている記録表は残る。ほかの項目は書いたタブのもの', () => {
  const b = ブラウザ();
  const 古い = b.開く();
  古い({ lastSyncTime: 1 });
  const 新しい = b.開く();
  新しい({ archers: [{ id: 'a', marks: ['○'] }] });
  古い({ lastSyncTime: 2 });
  assert.deepEqual(b.読む().archers, [{ id: 'a', marks: ['○'] }]);
  assert.equal(b.読む().lastSyncTime, 2);
  // 続けて付けた分も、そのたびに残る
  新しい({ archers: [{ id: 'a', marks: ['○', '×'] }], shotsPerRound: 4 });
  古い({ lastSyncTime: 3 });
  assert.deepEqual(b.読む().archers, [{ id: 'a', marks: ['○', '×'] }]);
  assert.equal(b.読む().shotsPerRound, 4);
});

test('昨日その古いタブで記録していても同じ。最後に直したタブの記録表が残る', () => {
  const b = ブラウザ();
  const 古い = b.開く();
  古い({ archers: [{ id: '昨日' }] });
  古い({ archers: [] }); // 保存して空になった
  const 新しい = b.開く();
  新しい({ archers: [{ id: '今日' }] });
  古い({ lastSyncTime: 5 });
  assert.deepEqual(b.読む().archers, [{ id: '今日' }]);
  // 古いタブで記録を始めたら、そちらが最後
  古い({ archers: [{ id: '古いタブで' }] });
  新しい({ lastSyncTime: 6 });
  assert.deepEqual(b.読む().archers, [{ id: '古いタブで' }]);
  // 新しいタブで保存して空になったら、空が残る（保存した記録表が戻らない）
  新しい({ archers: [] });
  古い({ lastSyncTime: 7 });
  assert.deepEqual(b.読む().archers, []);
});

test('タブが 1 つなら、いつも自分のものを書く。別の人が入っているときは混ぜない', () => {
  const b = ブラウザ();
  const 一つ = b.開く();
  一つ({ archers: [{ id: 'a' }] });
  一つ({ lastSyncTime: 1 });
  assert.deepEqual(b.読む().archers, [{ id: 'a' }]);
  const 開き直し = b.開く();
  開き直し({ lastSyncTime: 2 });
  assert.deepEqual(b.読む().archers, [{ id: 'a' }]);

  const 別の団体 = b.開く({ activeGroupId: 'g2' });
  別の団体({ archers: [{ id: 'g2の人' }] });
  開き直し({ lastSyncTime: 3 });
  assert.deepEqual(b.読む().archers, [{ id: 'a' }], 'g2 の記録表を g1 の控えに混ぜた');
});
