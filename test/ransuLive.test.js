/**
 * ライブの 2 台を乱数の順で触り、1 手ごとに (1) 2 台の盤面がそろうか (2) 同じ手を 1 台だけ（ライブでない記録表）で
 * 打った盤面と同じか を見る（2026-12-31。○× を空に戻したときの矢所が、ライブでだけ残っていたのをこの形で見つけた）。
 * 偽の Realtime Database（src/nisenoKumo.js）を相手にする。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する, 検査の合言葉 } = require('./helpers/storeHarness');

const 団体 = '100001';
const 種乱 = (種) => {
  let s = (種 * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const 息 = async () => {
  for (let 回 = 0; 回 < 6; 回++) await new Promise((済んだ) => setImmediate(済んだ));
};
const 初めの射手 = () =>
  ['甲', '乙', ''].map((name, 番) => ({
    id: 'a' + 番,
    name,
    gender: '男子',
    grade: 1,
    marks: ['', '', '', ''],
    arrowLocations: [null, null, null, null],
    lockedBlocks: {},
    substitutions: {},
    substitutionIds: {},
    lastModified: 1000,
  }));
function 端末(ライブ, archers) {
  const 出 = ストアを用意する(undefined, ライブ);
  出.store.setState({
    activeGroupId: 団体,
    ライブの合言葉: { 団体, 合言葉: 検査の合言葉 },
    activeRole: 'group',
    isHydrated: true,
    isNetworkOnline: true,
    members: [],
    sessions: [],
    archers,
    shotsPerRound: 4,
  });
  return 出;
}
/** 盤面を見比べる形にする（空きの表し方の違い・日時・id は見ない） */
function 盤面の形(store) {
  const { archers, shotsPerRound: 本数 } = store.getState();
  const 並べる = (列, 形) => Array.from({ length: 本数 }, (_, 番) => 形((列 || [])[番])).join(' ');
  const 表 = (物) =>
    Object.entries(物 || {})
      .filter(([, 値]) => 値)
      .sort()
      .join(' ');
  return archers.map((列) =>
    [
      本数,
      列.name || '',
      列.memberId || '',
      列.gender,
      列.grade,
      列.teamName || '',
      列.またぐ合計 ? '総計' : '',
      列.isSeparator ? '' : 並べる(列.marks, (印) => 印 || '・'),
      列.isSeparator ? '' : 並べる(列.arrowLocations, (点) => (点 ? 点.x : '-')),
      表(列.lockedBlocks),
      表(列.substitutions),
    ].join('｜')
  );
}

/** 時計を ずれ（ミリ秒）だけ進めて手を打つ。盤面のそろい方は端末の時計によらない */
const 時計をずらして = (ずれ, 手) => {
  const 本当の今 = Date.now;
  Date.now = () => 本当の今() + ずれ;
  try {
    return 手();
  } finally {
    Date.now = 本当の今;
  }
};

test('ライブの 2 台で交互に触っても、1 台で触ったのと同じ盤面になる（乱数の 40 通り。空の盤面・リセット・時計のずれも）', async () => {
  const 射手か = (列) => 列 && !列.isSeparator && !列.isTotalCalculator;
  // [名前, 出やすさ, できるか（その列, 列の数, 全部の列）, 手（店, 列の id, 射, 通し番号, 列の番号）]
  const 手たち = [
    ['○×', 9, 射手か, (店, id, 射) => 店.toggleMark(id, 射)],
    ['矢所', 4, 射手か, (店, id, 射, 数) => 店.updateArrowLocation(id, 射, { x: 数, y: 1 })],
    [
      '交代',
      2,
      (列) => 射手か(列) && 列.name,
      (店, id, 射, 数) => 店.setSubstitution(id, 射 || 1, '替' + 数, 's'),
    ],
    [
      '人を選ぶ',
      2,
      射手か,
      (店, id, 射, 数) => 店.setArcherMember(id, { id: 'm' + 数, name: '員' + 数, gender: '女子', grade: 2 }),
    ],
    ['客', 1, 射手か, (店, id, 射, 数) => 店.setArcherGuestName(id, '客' + 数)],
    ['○×を消す', 1, 射手か, (店, id) => 店.clearArcherMarks(id)],
    ['鍵', 2, (列) => 列 && !列.isSeparator, (店, id) => 店.toggleLock(id, 0)],
    ['計の範囲', 1, (列) => 列 && 列.isTotalCalculator, (店, id) => 店.toggleTotalScope(id)],
    ['チーム名', 1, (列) => 列 && 列.isSeparator, (店, id, 射, 数) => 店.setSeparatorTeam(id, '組' + 数)],
    ['人を足す', 3, () => true, (店, id, 射, 数, 番) => 店.addArcher(番, '女子')],
    ['間隔', 1, () => true, (店, id, 射, 数, 番) => 店.addSeparator(番)],
    ['計', 1, () => true, (店, id, 射, 数, 番) => 店.addTotalCalculator(番, 数 % 2 === 0)],
    ['列を消す', 2, (列) => 列, (店, id) => 店.deleteArcher(id)],
    ['リセット', 1, (列) => 列, (店) => 店.resetCurrentSession()],
    ['動かす', 2, (列) => 列, (店, id, 射, 数) => 店.列を動かす(id, 数 % 2 ? '前' : '後')],
    ['並べ替え', 1, (列) => 列, (店, id, 射, 数) => 店.列を並べ替える(id, 数 % 4)],
    // 射手のいない盤面の射数の変更は、1 台のときだけ取り消せない（控えの ○× の数から射数を読むため）
    [
      '射数',
      1,
      (列, 数, 全部) => 全部.some(射手か),
      (店, id, 射, 数) => 店.setShotsPerRound([4, 8, 2][数 % 3]),
    ],
    ['取り消し', 3, () => true, (店) => 店.undo()],
    ['やり直し', 2, () => true, (店) => 店.redo()],
  ];
  for (let 種 = 1; 種 <= 40; 種++) {
    const 乱 = 種乱(種);
    const 整 = (数) => Math.floor(乱() * 数);
    const 主 = 端末(null, 初めの射手());
    const ずれ = 種 % 2 ? { 主: 0, 参: 0 } : { 主: 60 * 60 * 1000, 参: -5 * 60 * 1000 };
    await 主.store.getState().startLiveSync('朝');
    const 参 = 端末(主.ライブ, []);
    参.store.getState().joinLiveSync('朝');
    await 息();
    const 一台 = 端末(null, 初めの射手());
    const 日記 = [];
    for (let 数 = 1; 数 <= 25; 数++) {
      const 台 = [主, 参][整(2)];
      const { archers, shotsPerRound } = 台.store.getState();
      const 番 = 整(archers.length);
      const 射 = 整(shotsPerRound);
      const 候補 = 手たち
        .filter(([, , できる]) => できる(archers[番], archers.length, archers))
        .flatMap((一手) => Array(一手[1]).fill(一手));
      const [名, , , 手] = 候補[整(候補.length)];
      日記.push(`${台 === 主 ? '主' : '参'}${名}(${番},${射})`);
      for (const store of [台.store, 一台.store])
        時計をずらして(台 === 主 ? ずれ.主 : ずれ.参, () =>
          手(store.getState(), (store.getState().archers[番] || {}).id, 射, 数, 番)
        );
      await 息();
      const 文 = `種 ${種}：${日記.join(' → ')}`;
      assert.deepStrictEqual(盤面の形(主.store), 盤面の形(参.store), `2 台が食い違う ${文}`);
      assert.deepStrictEqual(盤面の形(主.store), 盤面の形(一台.store), `1 台のときと違う ${文}`);
    }
    for (const 台 of [主, 参]) 台.store.getState().stopLiveSync(true);
  }
});
