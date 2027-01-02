/**
 * 履歴の記録を記録画面に載せて直す（useScoreStore の 履歴の記録を記録画面で開く／履歴の編集を終える）。
 *
 * 管理者モードの履歴の詳細で直せるのは ○×・名前・鍵・削除だけで、人や間隔や計を足す・
 * 並べ替える・矢所・射数を変える、はできなかった（使う人：「普通の記録表でできることを
 * すべて」2026-09-17）。記録画面そのものに載せ替えれば道具は全部そのまま使える。
 *
 * 見たいのは 4 つ。
 *   ・載せ替えると、いま記録中の盤面が控えに残り、記録の射手が盤面に乗る
 *   ・保存して終えると、記録に書き戻り（題・メモ・タグ・日付はそのまま）、盤面は控えに戻る
 *   ・やめて終えると、記録は変わらず、盤面は控えに戻る
 *   ・ライブ中と、別の記録を直している途中は載せ替えない
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する } = require('./helpers/storeHarness');
const { 直しを今の記録に重ねる } = require('../src/syncRules');

const 射手 = (id, name, marks) => ({
  id,
  name,
  gender: '男性',
  grade: 1,
  marks: marks || ['', '', '', ''],
  lockedBlocks: {},
  substitutions: {},
  substitutionIds: {},
  arrowLocations: [null, null, null, null],
  lastModified: 1000,
});

const 記録 = () => ({
  id: 'kiroku-1',
  date: 1700000000000,
  title: '春の大会',
  note: 'メモ',
  tags: ['#大会'],
  archers: [射手('k1', '甲', ['○', '×', '○', '○']), 射手('k2', '乙', ['×', '×', '○', '○'])],
  archerNames: ['甲', '乙'],
  shotCount: 4,
  includeInStats: true,
  syncStatus: '同期済み',
  lastModified: 1700000000000,
});

function 端末と知らせ() {
  const { store, 知らせ } = ストアを用意する();
  store.setState({
    activeGroupId: null, // 雲へは送らない（updateSession は手元だけ直す）
    activeRole: 'group',
    isHydrated: true,
    members: [],
    sessions: [記録()],
    trash: [],
    archers: [射手('now-1', '記録中の人')],
    shotsPerRound: 8,
    historyStack: [{ 何か: 1 }],
    redoStack: [],
    isLiveActive: false,
    履歴の編集: null,
  });
  return { store, 知らせ };
}
const 端末 = () => 端末と知らせ().store;

test('載せ替えると、記録中の盤面が控えに残り、記録の射手が盤面に乗る', () => {
  const store = 端末();
  assert.equal(store.getState().履歴の記録を記録画面で開く('kiroku-1'), true);
  const s = store.getState();
  assert.equal(s.履歴の編集.id, 'kiroku-1');
  assert.deepEqual(
    s.履歴の編集.控え.archers.map((a) => a.name),
    ['記録中の人']
  );
  assert.equal(s.履歴の編集.控え.shotsPerRound, 8);
  assert.deepEqual(
    s.archers.map((a) => a.name),
    ['甲', '乙']
  );
  assert.equal(s.shotsPerRound, 4);
  assert.deepEqual(s.historyStack, []);
  // 盤面は写し。盤面をいじっても記録そのものは変わらない
  s.archers[0].marks[0] = '×';
  assert.equal(store.getState().sessions[0].archers[0].marks[0], '○');
});

test('保存して終えると、記録に書き戻り、題やメモは残り、盤面は控えに戻る', () => {
  const store = 端末();
  store.getState().履歴の記録を記録画面で開く('kiroku-1');
  // 記録画面での直し：人を足し、射数を変える
  store.setState({
    archers: [...store.getState().archers, 射手('k3', '丙', ['○', '○', '○', '○', '○', '○', '○', '○'])],
    shotsPerRound: 8,
  });
  store.getState().履歴の編集を終える(true);
  const s = store.getState();
  assert.equal(s.履歴の編集, null);
  const 直した = s.sessions.find((x) => x.id === 'kiroku-1');
  assert.deepEqual(
    直した.archers.map((a) => a.name),
    ['甲', '乙', '丙']
  );
  assert.deepEqual(直した.archerNames, ['甲', '乙', '丙']);
  assert.equal(直した.shotCount, 8);
  assert.equal(直した.title, '春の大会');
  assert.equal(直した.note, 'メモ');
  assert.deepEqual(直した.tags, ['#大会']);
  assert.equal(直した.date, 1700000000000);
  assert.equal(直した.syncStatus, '未同期', '雲へ送り直す印が付く');
  // 盤面は直す前のものに戻る
  assert.deepEqual(
    s.archers.map((a) => a.name),
    ['記録中の人']
  );
  assert.equal(s.shotsPerRound, 8);
  assert.deepEqual(s.historyStack, [{ 何か: 1 }]);
});

test('保存して終えるとき、開いているあいだにほかの端末が直した ○× は残す（盤面で直したマスだけ重ねる。12/13 の点検）', () => {
  const store = 端末();
  store.getState().履歴の記録を記録画面で開く('kiroku-1');
  // ほかの端末が乙の 1 射目を ○ に直し、見張りで手元の記録に届いた
  store.setState({
    sessions: store.getState().sessions.map((s) =>
      s.id === 'kiroku-1'
        ? Object.assign({}, s, {
            archers: [s.archers[0], Object.assign({}, s.archers[1], { marks: ['○', '×', '○', '○'] })],
            lastModified: s.lastModified + 1000,
          })
        : s
    ),
  });
  // この端末は盤面で甲の 2 射目を ○ に直す
  store.setState({
    archers: store
      .getState()
      .archers.map((a) => (a.id === 'k1' ? Object.assign({}, a, { marks: ['○', '○', '○', '○'] }) : a)),
  });
  store.getState().履歴の編集を終える(true);
  const 直した = store.getState().sessions.find((x) => x.id === 'kiroku-1');
  assert.deepEqual(
    直した.archers.map((a) => a.marks),
    [
      ['○', '○', '○', '○'],
      ['○', '×', '○', '○'],
    ],
    'ほかの端末の直しを消した'
  );
  assert.equal(直した.shotCount, 4);
  assert.deepEqual(直した.archerNames, ['甲', '乙']);
});

test('重ね方：同じ射手の別の射の直しは両方残り、同じ射を両方が直したら盤面（後から保存したほう）が勝つ', () => {
  const 開いた = [射手('k1', '甲', ['○', '×', '○', '○'])];
  const 盤面 = [射手('k1', '甲', ['○', '○', '×', '○'])]; // 2 射目と 3 射目を直した
  const 今 = [射手('k1', '甲', ['×', '×', '', '○'])]; // ほかの端末が 1 射目と 3 射目を直した
  assert.deepEqual(直しを今の記録に重ねる(開いた, 盤面, 今)[0].marks, ['×', '○', '×', '○']);
});

test('重ね方：盤面で何も直していなければ今の記録のまま、今の記録が開いたときのままなら盤面のまま（前と同じ）', () => {
  const 開いた = [射手('k1', '甲', ['○', '×', '○', '○'])];
  const 今 = [射手('k1', '甲', ['×', '×', '○', '○'])];
  assert.strictEqual(直しを今の記録に重ねる(開いた, JSON.parse(JSON.stringify(開いた)), 今), 今);
  const 盤面 = [射手('k1', '甲', ['○', '○', '○', '○'])];
  assert.strictEqual(直しを今の記録に重ねる(開いた, 盤面, JSON.parse(JSON.stringify(開いた))), 盤面);
  // 日時だけ違うのは同じとみなす
  const 日時だけ = [Object.assign({}, 開いた[0], { lastModified: 5000 })];
  assert.strictEqual(直しを今の記録に重ねる(開いた, 盤面, 日時だけ), 盤面);
});

test('重ね方：盤面で人を足しても、ほかの端末の直しは残る。射数を変えたときは重ねない（盤面のまま）', () => {
  const 開いた = [射手('k1', '甲', ['○', '×', '○', '○'])];
  const 今 = [射手('k1', '甲', ['×', '×', '○', '○'])];
  const 足した = [射手('k1', '甲', ['○', '○', '○', '○']), 射手('k2', '乙')];
  assert.deepEqual(
    直しを今の記録に重ねる(開いた, 足した, 今).map((a) => a.id + a.marks.join('')),
    ['k1×○○○', 'k2']
  );
  const 射数 = [射手('k1', '甲', ['○', '×', '○', '○', '', '', '', ''])];
  assert.strictEqual(直しを今の記録に重ねる(開いた, 射数, 今), 射数);
});

test('重ね方：ほかの端末が足した人は残し、直した射手がほかの端末で消されていたら、直したほうを残す', () => {
  const 開いた = [射手('k1', '甲', ['○', '×', '○', '○']), 射手('k2', '乙', ['×', '×', '×', '×'])];
  const 盤面 = [射手('k1', '甲', ['○', '○', '○', '○']), 射手('k2', '乙', ['×', '×', '×', '×'])];
  const 足された = [...JSON.parse(JSON.stringify(開いた)), 射手('k3', '丙', ['○', '', '', ''])];
  const 結果 = 直しを今の記録に重ねる(開いた, 盤面, 足された);
  assert.deepEqual(
    結果.map((a) => [a.id, a.marks.join('')]),
    [
      ['k1', '○○○○'],
      ['k2', '××××'],
      ['k3', '○'],
    ]
  );
  const 消された = [射手('k2', '乙', ['×', '×', '×', '×'])];
  assert.deepEqual(直しを今の記録に重ねる(開いた, 盤面, 消された), 盤面);
});

test('重ね方：どちらが何を直しても、片方だけが直した所は残る（乱数の 3000 通り。2026-12-31）', () => {
  // 前は、盤面で人を足す・消す・並べ替えると盤面のまま書き戻し、ほかの端末の ○× が消えた
  let 種 = 7;
  const 整 = (数) => {
    種 = (Math.imul(種, 1103515245) + 12345) & 0x7fffffff;
    return (種 >> 8) % 数;
  };
  const 触る = (元, 誰) => {
    const 出 = JSON.parse(JSON.stringify(元));
    const 日記 = [];
    for (let 回 = 整(5); 回 > 0; 回--) {
      const 番 = 整(出.length);
      const 手 = ['印', '印', '印', '矢所', '名', '足す', '消す', '動かす'][整(8)];
      if (手 === '足す') 出.splice(番, 0, 射手(誰 + 回, 誰 + 回));
      else if (手 === '消す' && 出.length > 1) 出.splice(番, 1);
      else if (手 === '動かす') 出.splice(整(出.length), 0, ...出.splice(番, 1));
      else if (手 === '名') 出[番].name = 誰 + 'の名' + 回;
      else if (手 === '矢所') 出[番].arrowLocations[整(4)] = { x: 整(9), y: 整(9), 誰 };
      else 出[番].marks[整(4)] = ['○', '×', ''][整(3)];
      日記.push(手 + 番);
    }
    return { 出, 日記: 誰 + '：' + 日記.join(' ') };
  };
  const 引く = (一覧, id) => 一覧.find((a) => a.id === id);
  const 同じ = (甲, 乙) => JSON.stringify(甲) === JSON.stringify(乙);
  for (let 回 = 0; 回 < 3000; 回++) {
    const 開いた = ['k1', 'k2', 'k3'].map((id) =>
      射手(
        id,
        id,
        [0, 1, 2, 3].map(() => ['○', '×', ''][整(3)])
      )
    );
    const 自 = 触る(開いた, '自');
    const 相 = 触る(開いた, '相');
    const 結果 = 直しを今の記録に重ねる(開いた, 自.出, 相.出);
    const 文 = `${回}｜${自.日記}｜${相.日記}`;
    const 自分が直した = (id) => !同じ(引く(開いた, id), 引く(自.出, id));
    const 居るはず = [
      ...自.出.filter((a) => !引く(開いた, a.id) || 引く(相.出, a.id) || 自分が直した(a.id)),
      ...相.出.filter((a) => !引く(開いた, a.id)),
    ].map((a) => a.id);
    assert.deepEqual(結果.map((a) => a.id).sort(), 居るはず.sort(), `居る人 ${文}`);
    for (const 射手1人 of 結果) {
      const [元, 甲, 乙] = [開いた, 自.出, 相.出].map((一覧) => 引く(一覧, 射手1人.id));
      if (!元 || !乙) assert.deepEqual(射手1人, 甲 || 乙, 文);
      else {
        // 自分が変えた所は自分、変えていない所は相手
        const 合わせる = (前, 後, 今) => (同じ(前, 後) ? 今 : 後);
        assert.equal(射手1人.name, 合わせる(元.name, 甲.name, 乙.name), 文);
        for (const 鍵 of ['marks', 'arrowLocations'])
          assert.deepEqual(
            射手1人[鍵],
            元[鍵].map((前, 射) => 合わせる(前, 甲[鍵][射], 乙[鍵][射])),
            文
          );
      }
    }
    // 自分が並べ替えていれば、自分の並びになる（2 台とも消していない人どうしで比べる）
    const 並び = (一覧) =>
      一覧.map((a) => a.id).filter((id) => [開いた, 自.出, 相.出].every((x) => 引く(x, id)));
    if (!同じ(並び(開いた), 並び(自.出))) assert.deepEqual(並び(結果), 並び(自.出), `並び ${文}`);
  }
});

test('重ね方：名前の直しと ○× の直しを、別々の端末でしても両方残る', () => {
  const 開いた = [射手('k1', '甲', ['○', '×', '○', '○'])];
  const 盤面 = [射手('k1', '甲野', ['○', '×', '○', '○'])];
  const 今 = [射手('k1', '甲', ['○', '×', '×', '○'])];
  const 結果 = 直しを今の記録に重ねる(開いた, 盤面, 今);
  assert.equal(結果[0].name, '甲野');
  assert.deepEqual(結果[0].marks, ['○', '×', '×', '○']);
});

test('やめて終えると、記録は変わらず、盤面は控えに戻る', () => {
  const store = 端末();
  store.getState().履歴の記録を記録画面で開く('kiroku-1');
  store.setState({ archers: [] });
  store.getState().履歴の編集を終える(false);
  const s = store.getState();
  assert.equal(s.履歴の編集, null);
  assert.deepEqual(
    s.sessions[0].archers.map((a) => a.name),
    ['甲', '乙']
  );
  assert.equal(s.sessions[0].syncStatus, '同期済み');
  assert.deepEqual(
    s.archers.map((a) => a.name),
    ['記録中の人']
  );
});

test('直しているあいだに記録が削除されていたら、保存せずに知らせ、直した中身を残す（2026-12-31）', () => {
  // 前は「履歴の記録に保存しました」と出て、直した中身が消えた
  const { store, 知らせ } = 端末と知らせ();
  store.getState().履歴の記録を記録画面で開く('kiroku-1');
  store.setState({ archers: [射手('k1', '直した名', ['○', '○', '○', '○'])] });
  const 消えた記録 = store.getState().sessions[0];
  store.setState({ sessions: [], trash: [消えた記録] });
  assert.equal(store.getState().履歴の編集を終える(true), false);
  assert.ok(store.getState().履歴の編集, '編集を続けられる');
  assert.equal(store.getState().archers[0].name, '直した名');
  assert.match(知らせ.at(-1), /ゴミ箱から戻すと、保存できます/);
  // ゴミ箱から戻したら、保存できる
  store.setState({ sessions: [消えた記録], trash: [] });
  store.getState().履歴の編集を終える(true);
  assert.equal(store.getState().履歴の編集, null);
  assert.equal(store.getState().sessions[0].archers[0].name, '直した名');
});

test('ライブ中と、別の記録を直している途中は載せ替えない', () => {
  const store = 端末();
  store.setState({ isLiveActive: true });
  assert.equal(store.getState().履歴の記録を記録画面で開く('kiroku-1'), false);
  assert.equal(store.getState().履歴の編集, null);
  store.setState({ isLiveActive: false });
  assert.equal(store.getState().履歴の記録を記録画面で開く('kiroku-1'), true);
  assert.equal(store.getState().履歴の記録を記録画面で開く('kiroku-1'), false, '二重に開かない');
  assert.equal(store.getState().履歴の記録を記録画面で開く('nai'), false, '無い記録は開かない');
  // 何も無いときに終えても落ちない
  store.getState().履歴の編集を終える(false);
  store.getState().履歴の編集を終える(false);
  assert.equal(store.getState().履歴の編集, null);
});

test('直している途中のリセットは取り消せて、よけてある今の記録のタグも消えない', () => {
  const store = 端末();
  store.setState({ currentSessionTags: ['#今の記録'] });
  store.getState().履歴の記録を記録画面で開く('kiroku-1');
  store.getState().resetCurrentSession();
  assert.deepEqual(store.getState().archers, []);
  assert.deepEqual(store.getState().currentSessionTags, ['#今の記録']);
  store.getState().undo();
  assert.deepEqual(
    store.getState().archers.map((一人) => 一人.name),
    ['甲', '乙'],
    '取り消しで戻らない'
  );
});

test('空の記録表では書き戻さない（履歴の記録から全員が消える）', () => {
  const { store, 知らせ } = 端末と知らせ();
  store.getState().履歴の記録を記録画面で開く('kiroku-1');
  store.getState().resetCurrentSession();
  assert.equal(store.getState().履歴の編集を終える(true), false);
  assert.equal(store.getState().sessions[0].archers.length, 2);
  assert.ok(store.getState().履歴の編集, '直している途中のまま');
  assert.match(JSON.stringify(知らせ), /記録表が空です/);
  store.getState().履歴の編集を終える(false);
  assert.equal(store.getState().archers[0].name, '記録中の人');
});
