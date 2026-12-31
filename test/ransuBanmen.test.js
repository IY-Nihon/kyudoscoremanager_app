/**
 * 記録表の操作を乱数の手順で流す（2026-12-31）。手で書いた検査では並べない順番を試す。
 *
 * ひとり … 全部取り消すと一手ずつ前の盤面に戻り、やり直すと一手ずつ進む。
 * ライブ … 主催と参加の 2 台の盤面がいつも同じになり、共有の取り消し・やり直しも 1 手ぶん正しく動く。
 * 種が決まっているので、落ちたら同じ手順をもう一度流せる（知らせに種と回が出る）。
 * 12/31 にこれで、ライブの取り消しでチーム名と総計の範囲が残る・射数のやり直しが進まない不具合が見つかった。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 検査の合言葉, 待つ } = require('./helpers/storeHarness');

const 名簿 = [
  { id: 'm1', name: '一', gender: '男子', grade: 1, equipments: [{ id: 'e', date: 1, weight: '14' }] },
  { id: 'm2', name: '二', gender: '女子', grade: 2 },
  { id: 'm3', name: '三', gender: '男子', grade: 3 },
];

const 端末 = (既存のライブ) => {
  const 出 = ストアを用意する(undefined, 既存のライブ);
  出.store.setState({
    activeGroupId: '100001',
    ライブの合言葉: { 団体: '100001', 合言葉: 検査の合言葉 },
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    members: 名簿,
    alumni: [],
    sessions: [],
    trash: [],
    permanentlyDeleted: {},
    archers: [],
    shotsPerRound: 4,
    historyStack: [],
    redoStack: [],
  });
  return 出;
};

/** 見比べる形。日時と、形だけの違い（無い・空・後ろの空欄）は落とす */
const 整える = (状態) => {
  const 空か = (v) => !v || (typeof v === 'object' && !Object.keys(v).length);
  const 中身 = (鍵, v) => {
    if (鍵 === 'lockedBlocks') return Object.fromEntries(Object.entries(v || {}).filter(([, x]) => x));
    if (鍵 === 'marks') return v.join(',');
    if (鍵 !== 'arrowLocations') return v;
    const 出 = [...(v || [])];
    while (出.length && 出[出.length - 1] === null) 出.pop();
    return 出;
  };
  const 列たち = 状態.archers.map((列) =>
    Object.fromEntries(
      Object.keys(列)
        .sort()
        .filter((鍵) => 鍵 !== 'lastModified')
        .map((鍵) => [鍵, 中身(鍵, 列[鍵])])
        .filter(([, v]) => !空か(v))
    )
  );
  // 射手も計も無い表の射数は、取り消しで戻さない（控えに残らない）
  const 射数 = 状態.archers.some((列) => !列.isSeparator) ? 状態.shotsPerRound : 0;
  return JSON.stringify({ 射数, 列たち });
};

const 乱数 = (種) => {
  let s = 種 * 7919;
  const 次 = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const 整 = (n) => Math.floor(次() * n);
  return { 次, 整, 選ぶ: (並び) => 並び[整(並び.length)] };
};

/** 乱数で 1 手を打つ。打った手の名を返す */
const 一手 = (store, 乱) => {
  const 店 = store.getState();
  const { archers: 列たち, shotsPerRound: 射数 } = 店;
  const 射手 = 乱.選ぶ(列たち.filter((列) => !列.isSeparator && !列.isTotalCalculator)) || { id: '無い' };
  const 列 = 乱.選ぶ(列たち) || { id: '無い' };
  const 番 = 乱.整(射数);
  const 所 = 乱.整(列たち.length + 1);
  const 足せる = 列たち.length < 8;
  const 手 = {
    人を足す: () => 足せる && 店.addArcher(所),
    区切り: () => 足せる && 店.addSeparator(所),
    計: () => 足せる && 店.addTotalCalculator(所, 乱.次() < 0.3),
    印: () => 店.toggleMark(射手.id, 番),
    消す: () => 乱.次() < 0.4 && 店.deleteArcher(列.id),
    動かす: () => 店.列を動かす(列.id, 乱.選ぶ(['前', '後'])),
    並べ替え: () => 店.列を並べ替える(列.id, 所),
    鍵: () => 店.toggleLock(射手.id, 乱.整(2)),
    当てる: () => 店.setArcherMember(射手.id, 乱.選ぶ([...名簿, null])),
    客: () => 店.setArcherGuestName(射手.id, '客'),
    チーム名: () => 店.setSeparatorTeam(列.id, 乱.選ぶ(['甲大', '乙大', ''])),
    範囲: () => 店.toggleTotalScope(列.id),
    交代: () => 店.setSubstitution(射手.id, 番, 乱.選ぶ(['二', '']), 'm2'),
    射数: () => 乱.次() < 0.4 && 店.setShotsPerRound(乱.選ぶ([4, 8, 12])),
    拭く: () => 乱.次() < 0.4 && 店.clearArcherMarks(射手.id),
    矢所: () => 店.updateArrowLocation(射手.id, 番, 乱.選ぶ([{ x: 1, y: 2 }, { x: 3, y: 4 }, null])),
  };
  const 名 = 乱.選ぶ([...Object.keys(手), '人を足す', '印', '印', '印']);
  手[名]();
  return 名;
};

/** 盤面の決まり：○×の数は射数と同じ、無い射に矢所・交代が無い、id は重ならない */
const 形を確かめる = ({ archers, shotsPerRound }, 印) => {
  for (const 列 of archers) {
    if (列.isSeparator) continue;
    assert.equal(列.marks.length, shotsPerRound, `${印}：○×の数が射数と違う`);
    assert.ok(!(列.arrowLocations || []).slice(shotsPerRound).some(Boolean), `${印}：無い射に矢所`);
    assert.ok(!(列.arrowLocations || []).includes(''), `${印}：矢所の空欄が空文字`);
    assert.ok(
      Object.keys(列.substitutions || {}).every((番) => 番 < shotsPerRound),
      `${印}：無い射に交代`
    );
  }
  assert.equal(new Set(archers.map((列) => 列.id)).size, archers.length, `${印}：id の重なり`);
};

test('ひとり：乱数の手順でも、取り消しとやり直しが一手ずつ正しい', () => {
  for (let 種 = 1; 種 <= 25; 種++) {
    const { store } = 端末();
    const 乱 = 乱数(種);
    const 並び = [整える(store.getState())];
    const 名たち = [];
    for (let 回 = 0; 回 < 40; 回++) {
      const 前の数 = store.getState().historyStack.length;
      const 名 = 一手(store, 乱);
      形を確かめる(store.getState(), `種${種} ${名}`);
      const 今 = 整える(store.getState());
      if (store.getState().historyStack.length > 前の数) {
        並び.push(今);
        名たち.push(名);
      } else assert.equal(今, 並び[並び.length - 1], `種${種} ${名}：取り消しに積まれずに変わった`);
    }
    for (let i = 並び.length - 2; i >= 0; i--) {
      store.getState().undo();
      assert.equal(整える(store.getState()), 並び[i], `種${種} ${名たち[i]} の取り消し`);
    }
    for (let i = 1; i < 並び.length; i++) {
      store.getState().redo();
      assert.equal(整える(store.getState()), 並び[i], `種${種} ${名たち[i - 1]} のやり直し`);
    }
  }
});

test('ライブ：乱数の手順でも、2 台の盤面がそろい、共有の取り消し・やり直しが一手ぶん正しい', async () => {
  for (let 種 = 1; 種 <= 4; 種++) {
    const 主 = 端末();
    await 主.store.getState().startLiveSync('朝練');
    const 参 = 端末(主.ライブ);
    参.store.getState().joinLiveSync('朝練', false);
    await 待つ(8);
    const 台 = [主.store, 参.store];
    const 乱 = 乱数(種);
    const そろった = async (正, 印) => {
      const 見る = () => 台.map((store) => 整える(store.getState()));
      for (let 回 = 0; 回 < 60; 回++) {
        const [甲, 乙] = 見る();
        if (甲 === 乙 && 甲 === 正) return;
        await 待つ(5);
      }
      const [甲, 乙] = 見る();
      assert.equal(乙, 甲, `${印}：2 台がずれた`);
      assert.equal(甲, 正, 印);
    };
    let 前 = 整える(主.store.getState());
    await そろった(前, `種${種} 始め`);
    for (let 回 = 0; 回 < 30; 回++) {
      const 控えの数 = () => 主.store.getState().historySharedLen || 0;
      const 手数 = 控えの数();
      const store = 乱.選ぶ(台);
      const 名 = 一手(store, 乱);
      const 印 = `種${種} 回${回} ${名}`;
      const 後 = 整える(store.getState());
      形を確かめる(store.getState(), 印);
      if (後 === 前) continue;
      await そろった(後, 印);
      for (let 待 = 0; 待 < 60 && 控えの数() === 手数; 待++) await 待つ(5);
      assert.equal(控えの数(), 手数 + 1, `${印}：共有の控えに積まれない`);
      乱.選ぶ(台).getState().undo();
      await そろった(前, `${印} の取り消し`);
      乱.選ぶ(台).getState().redo();
      await そろった(後, `${印} のやり直し`);
      前 = 後;
    }
    主.store.getState().stopLiveSync(true);
    参.store.getState().stopLiveSync();
  }
});
