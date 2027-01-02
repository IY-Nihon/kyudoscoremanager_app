/**
 * 同期の判断を決める純粋な関数の検査。
 *
 *   npm test
 *
 * Firebase にも画面にも触れないので、通信なしで一瞬で終わる。
 * scripts/verify-*.mjs は実際の Firestore を相手にする「外側」の検査で、
 * こちらは手元だけで回せる「内側」の検査。役割が違うので両方ある。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  学年でまとめる,
  一立の射数,
  立の数,
  立の頭の射,
  射の立番号,
  toMillis,
  trashedAtMillis,
  mergeById,
  dropUndefinedDeep,
  normalizeTag,
  cleanUpTagsArray,
  cleanUpSessions,
  generateUniquePersonalId,
  届いた射手に合わせる,
  射手の一覧を重ねる,
  射手の見比べ形,
  見比べる文字,
  normalizeArrowLocations,
  ライブ名に使えない字,
  参加できるライブ,
} = require('../src/syncRules');

/** Firestore の Timestamp のふり */
const 日時 = (ms) => ({ toMillis: () => ms });

// ──────────────────────────────────────────────────────────────
test('toMillis: 4つの形をミリ秒に直す', () => {
  assert.equal(toMillis(1500), 1500);
  assert.equal(toMillis(日時(9000)), 9000);
  assert.equal(toMillis({ seconds: 5, nanoseconds: 0 }), 5000);
  assert.equal(toMillis('2026-08-01T00:00:00Z'), Date.parse('2026-08-01T00:00:00Z'));
  assert.equal(toMillis(null), 0);
  assert.equal(toMillis(undefined), 0);
  assert.equal(toMillis('ごみ'), 0);
});

test('trashedAtMillis: 捨てた日時 → 更新日時 → 練習日 の順に見る', () => {
  assert.equal(trashedAtMillis({ deletedAt: 300, lastModified: 200, date: 100 }), 300);
  assert.equal(trashedAtMillis({ lastModified: 200, date: 100 }), 200);
  assert.equal(trashedAtMillis({ date: 100 }), 100);
  assert.equal(trashedAtMillis({}), 0);
  assert.equal(trashedAtMillis(null), 0);
  // 本番で実際に化けていた {seconds, nanoseconds} の形
  assert.equal(trashedAtMillis({ deletedAt: { seconds: 7, nanoseconds: 0 } }), 7000);
});

// ──────────────────────────────────────────────────────────────
// mergeById は同期の勝ち負けを決める中心。ここが緩むと編集が消える。
// ──────────────────────────────────────────────────────────────
const 手元 = (o) => [Object.assign({ id: 'x', name: '手元' }, o)];
const 雲 = (o) => [Object.assign({ id: 'x', name: 'クラウド' }, o)];
const 勝者 = (r) => r[0].name;

test('mergeById: 送信が済んでいれば、クラウドが1秒以上新しいとクラウドが勝つ', () => {
  const r = mergeById(手元({ lastModified: 1000, syncStatus: '同期済み' }), 雲({ lastModified: 5000 }));
  assert.equal(勝者(r), 'クラウド');
});

test('mergeById: まだ送っていなければ、クラウドが新しくても手元が残る', () => {
  // ここが崩れると、端末の時計が数秒遅れているだけで、直したばかりの
  // ○×が黙って元に戻る。記録アプリでは入力が消えるほうが致命的なので、
  // 送信が済むまでは手元を優先する。届けば普通の突き合わせに戻るため、
  // 端末どうしで食い違ったままにはならない。
  const r = mergeById(手元({ lastModified: 1000, syncStatus: '未同期' }), 雲({ lastModified: 5000 }));
  assert.equal(勝者(r), '手元');
});

test('mergeById: 未同期なら、クラウドが1時間新しくても手元が残る', () => {
  const r = mergeById(手元({ lastModified: 1000, syncStatus: '未同期' }), 雲({ lastModified: 3601000 }));
  assert.equal(勝者(r), '手元');
});

test('mergeById: 差が1秒以内なら、それだけではクラウドは勝てない', () => {
  const r = mergeById(手元({ lastModified: 1000, syncStatus: '未同期' }), 雲({ lastModified: 1500 }));
  assert.equal(勝者(r), '手元');
});

test('mergeById: 手元が「同期済み」で日時が近ければ、古いクラウドでも勝つ', () => {
  // サーバーが打った正式な日時に置き換えるための条件。意図した挙動。
  const r = mergeById(手元({ lastModified: 5000, syncStatus: '同期済み' }), 雲({ lastModified: 1000 }));
  assert.equal(勝者(r), 'クラウド');
});

test('mergeById: 手元が「未同期」なら、古いクラウドに上書きされない', () => {
  // これが守られないと、電波の無い場所でした編集が消える
  const r = mergeById(手元({ lastModified: 5000, syncStatus: '未同期' }), 雲({ lastModified: 1000 }));
  assert.equal(勝者(r), '手元');
});

test('mergeById: syncStatus が無いものは「同期済み」とみなす', () => {
  const r = mergeById(手元({ lastModified: 5000 }), 雲({ lastModified: 1000 }));
  assert.equal(勝者(r), 'クラウド');
});

test('mergeById: 日時の差が5分以上あれば、古いクラウドは勝てない', () => {
  const r = mergeById(手元({ lastModified: 400000, syncStatus: '同期済み' }), 雲({ lastModified: 1000 }));
  assert.equal(勝者(r), '手元');
});

test('mergeById: 雲から読んだ答えなら、手元の時計が進んでいても、送信済みの手元は雲に合わせる', () => {
  const 進んだ手元 = (印) => 手元({ lastModified: 9999999, syncStatus: 印 });
  const 合わせる = (印, 始め) =>
    mergeById(進んだ手元(印), 雲({ lastModified: 1000 }), false, false, 始め, true)[0];
  assert.equal(合わせる('同期済み').lastModified, 1000);
  assert.equal(合わせる('未同期').lastModified, 9999999, '送れていない直しは残す');
  assert.equal(合わせる('同期済み', []).lastModified, 9999999, '読んでいる間に手元が替わったら残す');
});

test('mergeById: force ならいつでもクラウドが勝つ', () => {
  const r = mergeById(手元({ lastModified: 999999, syncStatus: '未同期' }), 雲({ lastModified: 1 }), true);
  assert.equal(勝者(r), 'クラウド');
});

test('mergeById: 手元に無いものはクラウドから足す', () => {
  const r = mergeById([], 雲({ lastModified: 1 }));
  assert.equal(r.length, 1);
  assert.equal(勝者(r), 'クラウド');
});

test('mergeById: purge はクラウドから消えたものを手元からも消す', () => {
  const r = mergeById(手元({ lastModified: 1, syncStatus: '同期済み' }), [], false, true);
  assert.equal(r.length, 0);
});

test('mergeById: purge でも「未同期」は消さない', () => {
  // 送信前のものを消すと、まだクラウドに届いていない記録が失われる
  const r = mergeById(手元({ lastModified: 1, syncStatus: '未同期' }), [], false, true);
  assert.equal(r.length, 1);
});

test('mergeById: purge を指定しなければ消さない', () => {
  const r = mergeById(手元({ lastModified: 1, syncStatus: '同期済み' }), [], false, false);
  assert.equal(r.length, 1);
});

test('mergeById: 日時が {seconds} の入れ物でも読めて、新しければクラウドが勝つ', () => {
  // 元の実装は入れ物を読めず、比較が NaN になってクラウドが永久に勝てなかった。
  // その記録だけ他の端末の編集が反映されなくなるため、読めるようにした。
  const r = mergeById(
    手元({ lastModified: 0, syncStatus: '同期済み' }),
    雲({ lastModified: { seconds: 5 } })
  );
  assert.equal(勝者(r), 'クラウド');
});

test('mergeById: 日時が文字列でも読める', () => {
  const 雲の日時 = '2026-08-01T00:00:00Z';
  const r = mergeById(
    手元({ lastModified: Date.parse(雲の日時) - 60000, syncStatus: '同期済み' }),
    雲({ lastModified: 雲の日時 })
  );
  assert.equal(勝者(r), 'クラウド');
});

test('mergeById: 入れ物の形でも、手元が未同期で新しければ手元が残る', () => {
  // 読めるようにしても、送信前の編集を守る条件は変わらない
  const r = mergeById(
    手元({ lastModified: 999000, syncStatus: '未同期' }),
    雲({ lastModified: { seconds: 5 } })
  );
  assert.equal(勝者(r), '手元');
});

test('mergeById: 読めない日時は 0 として扱い、手元が残る', () => {
  const r = mergeById(手元({ lastModified: 999000, syncStatus: '未同期' }), 雲({ lastModified: 'ごみ' }));
  assert.equal(勝者(r), '手元');
});

test('mergeById: Timestamp は数値に直して返す', () => {
  const r = mergeById([], 雲({ lastModified: 日時(4242) }));
  assert.equal(r[0].lastModified, 4242);
  assert.equal(typeof r[0].lastModified, 'number');
});

test('mergeById: null や id 無しは黙って読み飛ばす', () => {
  const r = mergeById([null, { name: 'id無し' }, { id: 'a' }], [null, { id: 'b' }, { name: 'id無し' }]);
  assert.deepEqual(r.map((x) => x.id).sort(), ['a', 'b']);
});

test('mergeById: 両方 null でも落ちない', () => {
  assert.deepEqual(mergeById(null, null), []);
});

// ──────────────────────────────────────────────────────────────
test('dropUndefinedDeep: undefined だけを取り除く', () => {
  assert.deepEqual(dropUndefinedDeep({ a: 1, b: undefined, c: { d: undefined, e: 2 } }), {
    a: 1,
    c: { e: 2 },
  });
  assert.deepEqual(dropUndefinedDeep([1, undefined, 2]), [1, undefined, 2].map(dropUndefinedDeep));
});

test('dropUndefinedDeep: null は残す（Firestore は null を受け付ける）', () => {
  assert.deepEqual(dropUndefinedDeep({ a: null }), { a: null });
});

test('dropUndefinedDeep: Date など素のオブジェクトでないものはそのまま', () => {
  const d = new Date(0);
  assert.equal(dropUndefinedDeep(d), d);
});

// ──────────────────────────────────────────────────────────────
test('normalizeTag: 先頭に # をひとつ付ける', () => {
  assert.equal(normalizeTag('練習'), '#練習');
  assert.equal(normalizeTag('#練習'), '#練習');
  assert.equal(normalizeTag('＃練習'), '#練習');
  assert.equal(normalizeTag('##練習'), '#練習');
  assert.equal(normalizeTag('  #  練習 '), '#練習');
});

test('normalizeTag: 中身が無くなるもの・文字列でないものは空', () => {
  assert.equal(normalizeTag(''), '');
  assert.equal(normalizeTag('#'), '');
  assert.equal(normalizeTag('   '), '');
  assert.equal(normalizeTag(null), '');
  assert.equal(normalizeTag(123), '');
});

test('normalizeTag: 途中の全角 ＃ も半角に直す', () => {
  assert.equal(normalizeTag('的前＃前半'), '#的前#前半');
});

test('cleanUpTagsArray: 揃えたうえで重複を除く', () => {
  assert.deepEqual(cleanUpTagsArray(['練習', '#練習', '＃練習', '的前']), ['#練習', '#的前']);
  assert.deepEqual(cleanUpTagsArray([null, '', ' x ']), ['#x']);
});

test('cleanUpTagsArray: 配列でなければそのまま返す', () => {
  assert.equal(cleanUpTagsArray('練習'), '練習');
  assert.equal(cleanUpTagsArray(null), null);
});

test('cleanUpSessions: 整ったタグの付いた記録は、同じ物のまま返す（控えの大きさの覚えがはずれない）', () => {
  const 元 = [
    { id: 'a', date: 1, tags: ['#合宿', '#雨天'], archers: [] },
    { id: 'b', date: 1, tags: ['合宿', '#合宿'], archers: [] },
  ];
  const 後 = cleanUpSessions(元);
  assert.equal(後[0], 元[0]);
  assert.deepEqual(後[1].tags, ['#合宿']);
});

test('cleanUpSessions: 直すところの在る記録だけ入れ替える', () => {
  // 射手の入っていない記録には、空の並びを持たせる。読む側は archers を
  // 配列と思って回すので、無いまま渡すと画面ごと落ちる（2026-09-08 に踏んだ）
  const 元 = [{ id: 1, tags: ['a', '#a'] }, { id: 2 }, null];
  const 後 = cleanUpSessions(元);
  assert.deepEqual(後[0].tags, ['#a']);
  assert.deepEqual(後[0].archers, []);
  assert.deepEqual(後[1].archers, []);
  assert.equal(後[2], null);

  // 直すところが無ければ、同じものを返す（むだな作り直しをしない）
  // タグは在るだけで揃え直すので、ここは射手だけの記録で見る
  const 揃い = { id: 3, archers: [{ id: 'x', marks: ['○'] }] };
  assert.equal(cleanUpSessions([揃い])[0], 揃い);
});

// ──────────────────────────────────────────────────────────────
test('generateUniquePersonalId: 大文字と数字の 6 字（I・L・O・0・1 なし）で、使用中と重ならない', () => {
  let 回 = 0;
  // 1 回目は使用中と同じ字の並びを出し、2 回目に別の並びを出す乱数
  const 乱数源 = {
    getRandomValues: (桶) => {
      桶.fill(回++ === 0 ? 0 : 1);
      return 桶;
    },
  };
  const id = generateUniquePersonalId([{ personalId: 'AAAAAA' }], [], 乱数源);
  assert.match(id, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(id, 'BBBBBB');
});

// ──────────────────────────────────────────────────────────────
// ライブ記録（RTDB）の突き合わせ。ここが緩むと入力中の○×や矢所が消える。
// ──────────────────────────────────────────────────────────────
const 射手 = (o) => Object.assign({ id: 'a1', name: '一人目', marks: ['', '', '', ''], lastModified: 0 }, o);

test('normalizeArrowLocations: 配列はそのまま、空文字は null に戻す', () => {
  // 送るときは空欄を '' にする（○× と同じ）。RTDB が null だらけの配列を
  // 落として添字のオブジェクトに変えてしまうのを避けるため。
  assert.deepEqual(normalizeArrowLocations(['', { x: 1, y: 2 }, ''], 3), [null, { x: 1, y: 2 }, null]);
});

test('normalizeArrowLocations: 添字のオブジェクトを配列に戻す', () => {
  assert.deepEqual(normalizeArrowLocations({ 1: { x: 5, y: 6 } }, 3), [null, { x: 5, y: 6 }, null]);
});

test('normalizeArrowLocations: 長さを揃える', () => {
  assert.deepEqual(normalizeArrowLocations([{ x: 1, y: 1 }], 3), [{ x: 1, y: 1 }, null, null]);
});

test('normalizeArrowLocations: 無いときは undefined（「情報が無い」と「空」を区別する）', () => {
  assert.equal(normalizeArrowLocations(undefined, 4), undefined);
  assert.equal(normalizeArrowLocations(null, 4), undefined);
});

// ── ライブ：届いた射手に合わせる（○× 以外も届いた盤面を正にする。2026-09-26）──
test('届いた射手に合わせる: 中身が違えば、日時が古くても届いたほうになる', () => {
  // 前は lastModified の新しいほうを選んでいたため、雲と違う内容を持ち続ける端末が出た
  const r = 届いた射手に合わせる(
    [射手({ name: '手元', lastModified: 9000 })],
    [射手({ name: '雲', lastModified: 1000 })],
    4,
    4
  );
  assert.equal(r.archers[0].name, '雲');
  assert.equal(r.archers[0].lastModified, 9000, '日時は戻さない');
  assert.equal(r.changed, true);
});

test('届いた射手に合わせる: 中身が同じなら手元の射手をそのまま返し、描き直さない', () => {
  const 手元 = 射手({ lastModified: 5000, lockedBlocks: {} });
  // 雲は空の {} や null を落として返す
  const 雲 = 射手({ lastModified: 7000 });
  delete 雲.lockedBlocks;
  const r = 届いた射手に合わせる([手元], [雲], 4, 4);
  assert.strictEqual(r.archers[0], 手元);
  assert.equal(r.changed, false);
});

test('届いた射手に合わせる: 届いた射手に矢所が無ければ手元の矢所を残し、あれば届いたほうにする', () => {
  const 矢所 = [{ x: 1, y: 2 }, null, null, null];
  const 無い = 届いた射手に合わせる([射手({ arrowLocations: 矢所 })], [射手({ name: '雲' })], 4, 4);
  assert.deepEqual(無い.archers[0].arrowLocations, 矢所);
  assert.equal(無い.archers[0].name, '雲');
  const ある = 届いた射手に合わせる(
    [射手({ arrowLocations: 矢所 })],
    [射手({ arrowLocations: [null, { x: 3, y: 4 }, null, null] })],
    4,
    4
  );
  assert.deepEqual(ある.archers[0].arrowLocations, [null, { x: 3, y: 4 }, null, null]);
});

test('届いた射手に合わせる: 送らない項目（手元にしかないもの）と ○× は手元のまま', () => {
  const r = 届いた射手に合わせる(
    [射手({ marks: ['○', '', '', ''], 手元だけ: 'x' })],
    [射手({ name: '雲', marks: ['', '', '', ''] })],
    4,
    4
  );
  assert.equal(r.archers[0].手元だけ, 'x');
  assert.deepEqual(r.archers[0].marks, ['○', '', '', ''], '○× は 印を盤面に合わせる に任せる');
});

test('届いた射手に合わせる: 相手が外した部員は手元でも外れる（雲は null を落とす）', () => {
  const r = 届いた射手に合わせる(
    [射手({ memberId: 'm1', teamName: 'A大' })],
    [射手({ memberId: undefined, teamName: undefined })],
    4,
    4
  );
  assert.equal(r.archers[0].memberId, undefined);
  assert.equal(r.archers[0].teamName, undefined);
});

test('届いた射手に合わせる: 並びと顔ぶれは届いたほう。射数が違っても changed', () => {
  const 甲 = 射手({ id: 'a1' });
  const 乙 = 射手({ id: 'a2' });
  const 入れ替え = 届いた射手に合わせる([甲, 乙], [射手({ id: 'a2' }), 射手({ id: 'a1' })], 4, 4);
  assert.deepEqual(
    入れ替え.archers.map((a) => a.id),
    ['a2', 'a1']
  );
  assert.equal(入れ替え.changed, true);
  const 顔ぶれ = 届いた射手に合わせる([甲], [射手({ id: 'a3' })], 4, 4);
  assert.deepEqual(
    顔ぶれ.archers.map((a) => a.id),
    ['a3']
  );
  assert.equal(届いた射手に合わせる([甲], [射手({ id: 'a1' })], 4, 8).changed, true);
});

test('届いた射手に合わせる: 空でも落ちない', () => {
  assert.deepEqual(届いた射手に合わせる(null, null, 4, 4).archers, []);
});

test('見比べる文字: 鍵の順・空の値・添字の配列とオブジェクトの違いを無くす', () => {
  assert.equal(
    見比べる文字({ b: 1, a: { 1: true } }),
    見比べる文字({ a: [null, true], b: 1, c: null, d: {} })
  );
  assert.notEqual(見比べる文字({ a: 1 }), 見比べる文字({ a: 2 }));
});

// ── ライブ：射手の一覧を重ねる（runTransaction の中で、雲のいまの一覧に自分の変更だけを重ねる）──
const 形 = (id, o) => Object.assign({ id, name: '', memberId: null, lastModified: 0 }, o);
const 印 = (x) => 射手の見比べ形(x);
const 並び = (一覧) => 一覧.map((x) => x.id + (x.name ? ':' + x.name : '')).join(' ');

test('射手の一覧を重ねる: 基が分からなければ手元で置き換える（前と同じ）', () => {
  assert.equal(並び(射手の一覧を重ねる(null, [形('a')], [形('b')], 印)), 'a');
});

test('射手の一覧を重ねる: 相手が別の射手を変えていても消さず、自分の変更だけを重ねる', () => {
  const 基 = [形('a'), 形('b'), 形('c')];
  const 手元 = [形('a', { name: '自分' }), 形('b'), 形('c')];
  const いま = [形('a'), 形('b'), 形('c', { name: '相手' })];
  assert.equal(並び(射手の一覧を重ねる(基, 手元, いま, 印)), 'a:自分 b c:相手');
});

test('射手の一覧を重ねる: 日時だけの違いは変更に数えない（相手の中身を古い内容で戻さない）', () => {
  const 基 = [形('a')];
  const 手元 = [形('a', { lastModified: 999 })]; // ○× を押しただけ
  const いま = [形('a', { name: '相手' })];
  assert.equal(並び(射手の一覧を重ねる(基, 手元, いま, 印)), 'a:相手');
});

test('射手の一覧を重ねる: 自分が消した射手は除き、相手が足した射手は残す', () => {
  const 基 = [形('a'), 形('b'), 形('c')];
  const 手元 = [形('a'), 形('c')];
  const いま = [形('a'), 形('x'), 形('b'), 形('c')];
  assert.equal(並び(射手の一覧を重ねる(基, 手元, いま, 印)), 'a x c');
});

test('射手の一覧を重ねる: 2 台が同時に人を足しても両方残る。自分の人は手元での左隣の後ろ', () => {
  const 基 = [形('a'), 形('b')];
  const 手元 = [形('a'), 形('自'), 形('b')];
  const いま = [形('a'), 形('b'), 形('相')];
  assert.equal(並び(射手の一覧を重ねる(基, 手元, いま, 印)), 'a 自 b 相');
  // 左端に足したとき
  assert.equal(並び(射手の一覧を重ねる(基, [形('自'), 形('a'), 形('b')], いま, 印)), '自 a b 相');
});

test('射手の一覧を重ねる: 並べ替えは自分の順にし、相手が足した射手の席は動かさない', () => {
  const 基 = [形('a'), 形('b'), 形('c')];
  const 手元 = [形('c'), 形('b'), 形('a')];
  const いま = [形('a'), 形('x'), 形('b'), 形('c')];
  assert.equal(並び(射手の一覧を重ねる(基, 手元, いま, 印)), 'c x b a');
});

test('射手の一覧を重ねる: 雲が添字のオブジェクトで返しても配列にする。空の雲には自分の分を足す', () => {
  const 基 = [形('a')];
  const 手元 = [形('a', { name: '自分' })];
  assert.equal(並び(射手の一覧を重ねる(基, 手元, { 0: 形('a') }, 印)), 'a:自分');
  // 相手が片付けた（雲が空）なら、基にあった射手は戻さない。足した射手だけ残る
  assert.equal(並び(射手の一覧を重ねる(基, [形('a'), 形('新')], null, 印)), '新');
});

// ──────────────────────────────────────────────────────────────
test('generateUniquePersonalId: 卒業生の分も避ける', () => {
  const 名簿 = [{ personalId: '1111' }];
  const 卒業生 = [{ personalId: '2222' }];
  for (let i = 0; i < 200; i++) {
    const id = generateUniquePersonalId(名簿, 卒業生);
    assert.ok(id !== '1111' && id !== '2222', '重複した: ' + id);
  }
});

// ──────────────────────────────────────────────────────────────
test('ライブ名：Realtime Database で使えない字を弾く', () => {
  // 「/」は例外にならず階層の区切りとして通ってしまう。本番には
  // 「5/8」という日付を名前にしたせいで、参加も削除もできないライブが
  // 1件残っていた
  assert.equal(ライブ名に使えない字('5/8'), '/', 'スラッシュを弾く');
  assert.equal(ライブ名に使えない字('2026.5.8'), '.', 'ピリオドを弾く');
  assert.equal(ライブ名に使えない字('a#b'), '#');
  assert.equal(ライブ名に使えない字('x$y'), '$');
  assert.equal(ライブ名に使えない字('[]'), '[ ]', '複数あれば並べる');
  assert.equal(ライブ名に使えない字('改行\nあり'), '改行などの制御文字');
});

test('ライブ名：ふつうの名前は通す', () => {
  for (const 名 of ['朝練', '5月8日', '2026-05-08', 'morning practice', '一年生 交替あり']) {
    assert.equal(ライブ名に使えない字(名), null, `弾かれた: ${名}`);
  }
  assert.equal(ライブ名に使えない字(''), null, '空は別の検査で弾く');
  assert.equal(ライブ名に使えない字(undefined), null, '文字列でなければ何も言わない');
});

// ── 立の数え方（途中交代を立の単位でも入れられるようにしたときに出した） ──

test('1立は4射', () => {
  assert.strictEqual(一立の射数, 4);
});

test('立の数：半端が出たら、その端数で1立と数える', () => {
  assert.strictEqual(立の数(4), 1);
  assert.strictEqual(立の数(8), 2);
  assert.strictEqual(立の数(12), 3);
  assert.strictEqual(立の数(6), 2, '5〜6射目は2立目として数えたい');
  assert.strictEqual(立の数(1), 1);
  // 読めないものが来ても、画面が壊れないように1を返す
  assert.strictEqual(立の数(0), 1);
  assert.strictEqual(立の数(-3), 1);
  assert.strictEqual(立の数(null), 1);
  assert.strictEqual(立の数('やま'), 1);
});

test('立の頭の射：その立の1本目が何射目か（0始まり）', () => {
  assert.strictEqual(立の頭の射(1, 8), 0, '1立目は1射目から');
  assert.strictEqual(立の頭の射(2, 8), 4, '2立目は5射目から');
  assert.strictEqual(立の頭の射(3, 12), 8, '3立目は9射目から');
});

test('立の頭の射：射数からはみ出す番号は、端に寄せる', () => {
  // 画面側でも 1〜上限 に絞っているが、ここが素通しだと
  // 印の付いていない位置に交代が入り、表示が崩れる
  assert.strictEqual(立の頭の射(9, 8), 4, '2立しか無いのに9立目');
  assert.strictEqual(立の頭の射(0, 8), 0);
  assert.strictEqual(立の頭の射(-1, 8), 0);
  assert.strictEqual(立の頭の射('やま', 8), 0);
});

test('射の立番号：何射目が何立目か', () => {
  assert.strictEqual(射の立番号(0), 1, '1射目は1立目');
  assert.strictEqual(射の立番号(3), 1, '4射目は1立目');
  assert.strictEqual(射の立番号(4), 2, '5射目は2立目');
  assert.strictEqual(射の立番号(7), 2);
  assert.strictEqual(射の立番号(8), 3);
  assert.strictEqual(射の立番号(-1), 1);
});

test('立と射目は行き来できる（立の頭 → 立番号 で元に戻る）', () => {
  for (let 立 = 1; 立 <= 立の数(12); 立++) {
    assert.strictEqual(射の立番号(立の頭の射(立, 12)), 立, `${立}立目で行き来が合わない`);
  }
});

// ── 学年でまとめる（交代相手・分析の比較・人の選択で同じ分け方にする） ──

test('学年でまとめる：進級で5年になった人は「卒業生」', () => {
  // 進級すると4年生は grade:5 になる（ストアの進級処理）。
  // ここで拾えないと「5年生」という枠ができ、しかも開く学年を
  // 決め打ちしていた画面ではその枠が閉じたまま出て、中の人に辿り着けない
  const 組 = 学年でまとめる([
    { name: '一年', grade: 1 },
    { name: '五年', grade: 5 },
    { name: '七年', grade: 7 },
    { name: '卒A', isAlumni: true },
    { name: '卒B', graduationYear: 2025 },
  ]);
  const 卒 = 組.find((x) => x.題 === '卒業生');
  assert.ok(卒, '卒業生のまとまりが無い');
  assert.deepStrictEqual(
    卒.人たち.map((p) => p.name),
    ['五年', '七年', '卒A', '卒B']
  );
  assert.ok(!組.some((x) => /^[5-9]年生$/.test(x.題)), '5年生などの枠ができている');
});

test('学年でまとめる：学年が無い人は「その他/ゲスト」', () => {
  const 組 = 学年でまとめる([{ name: 'あ' }, { name: 'い', grade: null }, { name: 'う', grade: 0 }]);
  assert.strictEqual(組.length, 1);
  assert.strictEqual(組[0].題, 'その他/ゲスト');
  assert.strictEqual(組[0].人たち.length, 3);
});

test('学年でまとめる：並びは 1年生→…→その他→卒業生', () => {
  const 組 = 学年でまとめる([
    { name: '卒', grade: 5 },
    { name: '他', grade: 0 },
    { name: '三', grade: 3 },
    { name: '一', grade: 1 },
  ]);
  assert.deepStrictEqual(
    組.map((x) => x.題),
    ['1年生', '3年生', 'その他/ゲスト', '卒業生']
  );
});

test('学年でまとめる：開け閉めの覚えに使う印は文字', () => {
  // 数と文字が混ざると Set の照合が外れ、閉じたはずの枠が開く（逆も）
  const 組 = 学年でまとめる([{ grade: 2 }, { grade: 5 }, {}]);
  組.forEach((x) => assert.strictEqual(typeof x.学年, 'string', `印が文字でない: ${x.題}`));
  assert.deepStrictEqual(
    組.map((x) => x.学年),
    ['2', '0', '卒']
  );
});

test('学年でまとめる：空でも落ちない', () => {
  assert.deepStrictEqual(学年でまとめる([]), []);
  assert.deepStrictEqual(学年でまとめる(null), []);
  assert.deepStrictEqual(学年でまとめる([null, undefined]), []);
});

// ── 共有リンクの期限 ──────────────────────────────────
//
// 期限が切れると、そのライブの中身は決まりの側で読めなくなる。
// 一覧に出したままだと、押しても何も出ない「空のライブ」に入る。

test('参加できるライブ：期限の切れたものは一覧から外し、片付けへ回す', () => {
  const 今 = 1000000;
  const { 出す, 古い } = 参加できるライブ(
    {
      切れた: { state: { timestamp: 今 - 1000, 期限: 今 - 1 } },
      生きている: { state: { timestamp: 今 - 1000, 期限: 今 + 100000 } },
    },
    今
  );
  assert.deepStrictEqual(出す, ['生きている']);
  assert.deepStrictEqual(古い, ['切れた']);
});

test('参加できるライブ：保存されて終わったもの（finished）と、止められて終わったもの（stopped）は出さない。14 日たったら片付ける', () => {
  const 今 = Date.now();
  const 日 = 24 * 60 * 60 * 1000;
  for (const status of ['finished', 'stopped']) {
    const 節点 = {
      きのう: { state: { status, updated_at: 今 - 日 } },
      先月: { state: { status, updated_at: 今 - 15 * 日 } },
      続き: { state: { status: 'active', updated_at: 今 } },
    };
    assert.deepStrictEqual(参加できるライブ(節点, 今), { 出す: ['続き'], 古い: ['先月'] }, status);
  }
});

test('参加できるライブ：期限が無いものはこれまでどおり', () => {
  // 期限なしで配ったもの、期限を足す前に配ったもの、共有していないもの
  const 今 = 1000000;
  for (const 期限 of [undefined, null, 0]) {
    const { 出す, 古い } = 参加できるライブ({ 朝練: { state: { timestamp: 今 - 1000, 期限 } } }, 今);
    assert.deepStrictEqual(出す, ['朝練'], String(期限));
    assert.deepStrictEqual(古い, [], String(期限));
  }
});

test('参加できるライブ：期限ちょうどは切れている側', () => {
  const 今 = 1000000;
  assert.deepStrictEqual(参加できるライブ({ a: { state: { timestamp: 今, 期限: 今 } } }, 今).古い, ['a']);
  assert.deepStrictEqual(参加できるライブ({ a: { state: { timestamp: 今, 期限: 今 + 1 } } }, 今).出す, ['a']);
});

// ── ライブ：見た目だけが変わる操作も、相手に届くこと ──────────────
//
// チーム名を付ける・計と総計を切り替える、は○×を変えない。それでも相手の
// 画面に出ないと困る。受信側は届いた盤面を正にする（届いた射手に合わせる）。
// ここでは、拾ったうえで**中身が落ちない**ことを見る。
test('ライブ：チーム名を付けた更新が、相手にそのまま届く', () => {
  const 手元 = [{ id: 's1', isSeparator: true, name: '---', marks: [], lastModified: 100 }];
  const 受信 = [
    { id: 's1', isSeparator: true, name: '---', marks: [], teamName: 'A大学', lastModified: 200 },
  ];
  const r = 届いた射手に合わせる(手元, 受信, 8, 8);
  assert.equal(r.changed, true, '新しい更新が捨てられている');
  assert.equal(r.archers[0].teamName, 'A大学', 'チーム名が落ちている');
});

test('ライブ：計から総計への切り替えが、相手にそのまま届く', () => {
  const 手元 = [{ id: 't1', isTotalCalculator: true, marks: [], またぐ合計: !1, lastModified: 100 }];
  const 受信 = [{ id: 't1', isTotalCalculator: true, marks: [], またぐ合計: !0, lastModified: 200 }];
  const r = 届いた射手に合わせる(手元, 受信, 8, 8);
  assert.equal(r.changed, true, '新しい更新が捨てられている');
  assert.equal(r.archers[0].またぐ合計, !0, '総計の印が落ちている');
});

test('ライブ：雲のチーム名が消えていれば、日時が古くても手元も消える（雲と食い違ったまま残さない）', () => {
  // 前は「古い更新では上書きしない」決まりだった。2026-09-26 から届いた盤面を正にする
  const 手元 = [
    { id: 's1', isSeparator: true, name: '---', marks: [], teamName: 'A大学', lastModified: 300 },
  ];
  const 受信 = [{ id: 's1', isSeparator: true, name: '---', marks: [], lastModified: 100 }];
  const r = 届いた射手に合わせる(手元, 受信, 8, 8);
  assert.equal(r.archers[0].teamName, undefined, '雲と食い違ったまま');
});

test('ライブ：本当に同じなら、変わったとは見なさない', () => {
  const 同じ = () => [{ id: 'a', name: '山田', marks: ['○', ''], teamName: 'A大学', lastModified: 1 }];
  const r = 届いた射手に合わせる(同じ(), 同じ(), 8, 8);
  assert.equal(r.changed, false, '同じ中身で描き直してはいけない');
});

test('ライブ：並べ替えだけの更新（中身も日時も同じ）も、変わったと見なす', () => {
  // 立ち順の入れ替えは射手の中身を何も変えない。lastModified も動かさない。
  // 同じ id どうしの見比べだけでは「変わっていない」と取り違え、
  // 相手の画面に並びが届かなかった（2026-09-09 に踏んだ）
  const 甲 = { id: 'a', name: '甲', marks: ['○'], lastModified: 100 };
  const 乙 = { id: 'b', name: '乙', marks: ['×'], lastModified: 100 };
  const r = 届いた射手に合わせる([甲, 乙], [乙, 甲], 8, 8);
  assert.equal(r.changed, true, '並べ替えが捨てられている');
  assert.deepEqual(
    r.archers.map((x) => x.id),
    ['b', 'a'],
    '受け取った並びのとおりにならない'
  );
});

test('ライブ：並びも中身も同じなら、変わったとは見なさない', () => {
  const 作る = () => [
    { id: 'a', name: '甲', marks: ['○'], lastModified: 100 },
    { id: 'b', name: '乙', marks: ['×'], lastModified: 100 },
  ];
  const r = 届いた射手に合わせる(作る(), 作る(), 8, 8);
  assert.equal(r.changed, false, '同じ中身で描き直してはいけない');
});

test('タグの見た目: 画面に出すときは先頭の # を外す（しまう形は #付きのまま）', () => {
  const { タグの見た目 } = require('../src/syncRules');
  assert.equal(タグの見た目('#合宿'), '合宿');
  assert.equal(タグの見た目('＃合宿'), '合宿');
  assert.equal(タグの見た目('合宿'), '合宿');
  assert.equal(タグの見た目(''), '');
  assert.equal(タグの見た目(null), '');
});

// ──────────────────────────────────────────────────────────────
// 見張りが届けた一覧が、手元と同じか
// ──────────────────────────────────────────────────────────────
test('一覧が同じか: id・lastModified・syncStatus・tags が並びごと同じなら同じ（別の物でも）', () => {
  const { 一覧が同じか } = require('../src/syncRules');
  const 旧 = [
    { id: 'a', lastModified: 100, syncStatus: '同期済み', tags: ['#的前'], title: '朝' },
    { id: 'b', lastModified: 200, syncStatus: '同期済み', tags: [] },
  ];
  const 新 = 旧.map((x) => Object.assign({}, x, { archers: [] })); // 見張りは作り直す
  assert.equal(一覧が同じか(旧, 新), true);
  // Firestore の Timestamp（toMillis）でも同じ値なら同じ
  assert.equal(
    一覧が同じか(旧, [Object.assign({}, 新[0], { lastModified: { toMillis: () => 100 } }), 新[1]]),
    true
  );
});

test('一覧が同じか: 数・並び・更新日時・同期の印・タグのどれかが違えば違う', () => {
  const { 一覧が同じか } = require('../src/syncRules');
  const 旧 = [
    { id: 'a', lastModified: 100, syncStatus: '同期済み', tags: ['#的前'] },
    { id: 'b', lastModified: 200, syncStatus: '同期済み', tags: [] },
  ];
  const 変える = (i, 差) => 旧.map((x, k) => (k === i ? Object.assign({}, x, 差) : x));
  assert.equal(一覧が同じか(旧, 旧.slice(0, 1)), false, '数');
  assert.equal(一覧が同じか(旧, [旧[1], 旧[0]]), false, '並び');
  assert.equal(一覧が同じか(旧, 変える(0, { lastModified: 101 })), false, '更新日時');
  assert.equal(一覧が同じか(旧, 変える(1, { syncStatus: '未同期' })), false, '同期の印');
  assert.equal(一覧が同じか(旧, 変える(0, { tags: ['#的前', '#雨'] })), false, 'タグ');
  assert.equal(一覧が同じか(undefined, []), false);
});

test('学年でまとめる：退部した人は現役の学年に混ぜず、卒業生の後ろ（いちばん最後）にまとめる', () => {
  const 組 = 学年でまとめる([
    { name: '退', grade: 2, enrollment: '退部' },
    { name: '卒', grade: 5 },
    { name: '二', grade: 2 },
    { name: '他', grade: 0 },
  ]);
  assert.deepStrictEqual(
    組.map((x) => x.学年),
    ['2', '0', '卒', '退']
  );
  assert.deepStrictEqual(
    組[0].人たち.map((p) => p.name),
    ['二'],
    '退部した人が現役の学年に混ざっている'
  );
  assert.match(組[3].題, /^退/);
});

test('送れていないものがあるか：記録・メンバー・卒業生・ゴミ箱のどれかに未同期があれば真。一覧が同じなら数え直さない', () => {
  const { 送れていないものがあるか } = require('../src/syncRules');
  const 届いた = [{ id: 's1', syncStatus: '同期済み' }];
  const 状態 = { sessions: 届いた, members: [], alumni: [], trash: [] };
  assert.strictEqual(送れていないものがあるか(状態), false);
  assert.strictEqual(
    送れていないものがあるか(Object.assign({}, 状態, { trash: [{ id: 't', syncStatus: '未同期' }] })),
    true
  );
  assert.strictEqual(
    送れていないものがあるか(Object.assign({}, 状態, { members: [{ id: 'm', syncStatus: '未同期' }] })),
    true
  );
  assert.strictEqual(送れていないものがあるか(状態), false);
  // 同じ一覧のまま中身だけ書き換えても数え直さない（店は一覧ごと入れ替えるので、入れ替わったときだけ見る）
  let 読んだ = 0;
  const 見張る = new Proxy(届いた, {
    get: (元, 鍵) => {
      if (鍵 === 'some') 読んだ++;
      return Reflect.get(元, 鍵);
    },
  });
  const 二回目 = { sessions: 見張る, members: 状態.members, alumni: 状態.alumni, trash: 状態.trash };
  送れていないものがあるか(二回目);
  送れていないものがあるか(二回目);
  送れていないものがあるか(Object.assign({}, 二回目, { historyStack: [1] }));
  assert.strictEqual(読んだ, 1);
});

test('自分の射手か：部員 ID の付いた列・交代は ID で決める。名前で拾うのは ID の無いものだけ（2026-11-12 本人）', () => {
  const { 自分の射手か } = require('../src/syncRules');
  assert.equal(自分の射手か({ memberId: 'm1', name: '山田' }, 'm1', '山田'), true);
  assert.equal(
    自分の射手か({ memberId: 'm2', name: '山田' }, 'm1', '山田'),
    false,
    '同姓同名の別人を自分に数えた'
  );
  assert.equal(自分の射手か({ name: '山田' }, 'm1', '山田'), true, '名前だけで入れた射手を拾えない');
  assert.equal(
    自分の射手か({ memberId: 'm2', name: '山田' }, undefined, '山田'),
    true,
    '自分の ID が分からないときは名前で見る'
  );
  const 交代 = { memberId: 'm9', name: '佐藤', substitutions: { 2: '山田' }, substitutionIds: { 2: 'm2' } };
  assert.equal(自分の射手か(交代, 'm1', '山田'), false, '交代で入った同姓同名の別人を自分に数えた');
  assert.equal(自分の射手か({ ...交代, substitutionIds: { 2: 'm1' } }, 'm1', '山田'), true);
  assert.equal(
    自分の射手か({ ...交代, substitutionIds: {} }, 'm1', '山田'),
    true,
    'ID の無い交代を名前で拾えない'
  );
});
