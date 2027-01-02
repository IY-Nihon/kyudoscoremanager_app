/**
 * 2 台の端末で同じ団体を使ったときの同期の検査（2026-12-31）。
 *
 * 台は test/helpers/futariKumo.js（端末ごとに電波・控え・送り待ちを持つ偽の Firestore）。前の検査は端末 1 台で見ていて、
 * 「ほかの端末が直した物が届かない・古い写しで消える」に気づけなかった。
 * 前半は、乱数の手順で見つかった不具合の場面。後半は、その乱数の手順を短く回す。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 二台, 進める } = require('./helpers/futariNoDai');
const { その日の出欠を直す } = require('../src/attendanceRules');

/** 台を用意して流し、終わったら時計を戻す */
const 二台で = (名, 手) =>
  test(名, async () => {
    const 台 = await 二台();
    try {
      await 手(台);
    } finally {
      台.片付ける();
    }
  });

二台で('30 日より前の記録：ほかの端末が直した題が、次の同期を待たずに届く', async ({ 店, 記録 }) => {
  店(0).updateSession('古い', { title: '直した題' });
  await 進める(3000);
  assert.strictEqual(記録(1, '古い').title, '直した題');
});

// 前は「未同期」が端末に残るだけで、決まりの誤りで全員の直しが断られていても、運営には 1 通も届かなかった（2027-01-02）
二台で(
  '直した・消した・名簿を変えた分が断られたら、1 つの誤りにつき 1 通だけ便りにする。電波の切れは便りにしない',
  async ({ 店, 口, 部品 }) => {
    const 便り = [];
    部品(0, 'storeShared.js').不具合を控える('読み込ませる', new Error('x')); // 便りの部品は、呼ばれたときに読まれる
    部品(0, 'errorReporter.js').不具合を送る = (出どころ, 誤り) => void 便り.push([出どころ, 誤り.code]);
    const 口0 = 口(0);
    const 断る = (code) => {
      const 投げる = async () => {
        throw Object.assign(new Error(code), { code });
      };
      for (const 名 of ['setDoc', 'updateDoc', 'deleteDoc', 'runTransaction']) 口0[名] = 投げる;
      口0.writeBatch = () => ({ set() {}, update() {}, delete() {}, commit: 投げる });
    };
    const 触る = async () => {
      店(0).updateSession('近い', { title: '題' + Math.random() });
      店(0).deleteSession('古い');
      店(0).updateMember('m1', { name: '新しい名' + Math.random() });
      await 進める(4000);
      店(0).restoreSession('古い');
      await 進める(4000);
    };
    断る('unavailable');
    await 触る();
    assert.deepStrictEqual(便り, [], '電波の切れは便りにしない');
    断る('permission-denied');
    await 触る();
    await 触る();
    店(0).syncSessions(); // 時計を進めないと終わらないので待たない
    await 進める(4000);
    const 名たち = 便り.map(([名]) => 名);
    for (const 名 of ['記録の直し', '記録を消す・戻す', '名簿の直し'])
      assert.equal(名たち.filter((一つ) => 一つ === 名).length, 1, `${名}：${JSON.stringify(便り)}`);
    assert.ok(便り.every(([, code]) => code === 'permission-denied'));
  }
);

二台で('30 日より前の記録：ほかの端末がゴミ箱から戻すと、履歴にも戻る', async ({ 店, 記録 }) => {
  店(0).deleteSession('古い');
  await 進める(3000);
  assert.ok(!記録(1, '古い'), '消したことは届く');
  店(0).restoreSession('古い');
  await 進める(3000);
  assert.ok(記録(1, '古い'), '戻したことも届く');
});

// 出欠は記録 1 件に全員ぶんがまとめて入っている。丸ごと送ると、2 人がほぼ同時に別の人の出欠を直したとき、あとから
// 届いたほうの写しで先の直しが消える。直した人の分だけを送る（2027-01-01。出欠の画面から直せるようにしたとき）
二台で('出欠：同じ記録で、別の人の出欠を 2 台で同時に直しても、両方が残る', async ({ 店, 雲, 記録 }) => {
  const 直す = (番, 分) =>
    店(番).updateSession('近い', { attendance: { ...記録(番, '近い').attendance, ...分 } });
  直す(0, { m1: 'late' });
  直す(1, { m2: 'present' });
  await 進める(300);
  直す(0, { m3: 'early' }); // 送る前にもう 1 人
  await 進める(4000);
  const 期待 = { m1: 'late', m2: 'present', m3: 'early' };
  assert.deepStrictEqual(雲('sessions').get('近い').attendance, 期待, '雲');
  for (const 番 of [0, 1]) {
    assert.deepStrictEqual(記録(番, '近い').attendance, 期待, `端末 ${番}`);
    assert.deepStrictEqual(店(番).直した項目の控え, {}, `端末 ${番} に送り残し`);
  }
  // 同じ人を続けて直したら、あとのほう
  直す(1, { m1: 'present' });
  直す(1, { m1: 'absent' });
  await 進める(4000);
  assert.strictEqual(雲('sessions').get('近い').attendance.m1, 'absent');
});
// ○× を同時に直していても（取引で重ねて送る道）同じ
二台で('出欠と ○× を 2 台で同時に直しても、どちらも残る', async ({ 店, 雲, 記録 }) => {
  店(0).updateSession('近い', { attendance: { m1: 'late' } });
  店(0).updateSession('近い', {
    archers: 記録(0, '近い').archers.map((射手) => ({ ...射手, marks: ['○', '×', '○', ''] })),
  });
  店(1).updateSession('近い', { attendance: { m2: 'early' } });
  await 進める(5000);
  const 雲の = 雲('sessions').get('近い');
  assert.deepStrictEqual(雲の.attendance, { m1: 'late', m2: 'early' });
  assert.deepStrictEqual(雲の.archers[0].marks, ['○', '×', '○', '']);
});

// まだ出欠の無い記録に印を付けると、引いた人は出席で埋まる。埋めた分が、ほぼ同時にほかの端末が付けた印を消さない
二台で(
  '出欠：まだ出欠の無い記録に 2 台で同時に付けても、埋めた出席が、相手の付けた印を消さない',
  async ({ 店, 雲, 記録 }) => {
    const 直す = (番, 人, 印) =>
      その日の出欠を直す(店(番).sessions, 人, '2026-12-18', 印).forEach(({ id, attendance }) =>
        店(番).updateSession(id, { attendance })
      );
    直す(0, 'm1', 'late'); // 引いた人
    await 進める(200); // まだ送っていない（0.8 秒待つ）
    直す(1, 'm3', 'early'); // 引いていない人。引いた m1 が出席で埋まる
    await 進める(5000);
    const 期待 = { m1: 'late', m3: 'early' };
    assert.deepStrictEqual(雲('sessions').get('近い').attendance, 期待, '雲');
    for (const 番 of [0, 1]) {
      assert.deepStrictEqual(記録(番, '近い').attendance, 期待, `端末 ${番}`);
      assert.deepStrictEqual(店(番).直した項目の控え, {}, `端末 ${番} に送り残し`);
    }
  }
);
// 送っている間に名前を直すと、控えは外れて未同期の印だけが残り、次から記録を丸ごと送って、ほかの端末の直しを消した
二台で(
  '○× を送っている間に、出ている人の名前を直しても、そのあとの直しが、ほかの端末の ○× を消さない',
  async ({ 店, 雲, 記録 }) => {
    const 押す = (番, どこ, 印) =>
      店(番).updateSession('近い', {
        archers: 記録(番, '近い').archers.map((射手) => ({
          ...射手,
          marks: 射手.marks.map((前, 何) => (何 === どこ ? 印 : 前)),
        })),
      });
    // 送り始めるのは 0.8 秒あと。読んで書くまでのどこで名前が変わっても
    for (const 待つ of [820, 840, 860, 880, 900]) {
      押す(0, 2, '○');
      await 進める(待つ);
      店(0).updateMember('m1', { name: '名前' + 待つ });
      await 進める(5000);
      assert.strictEqual(記録(0, '近い').syncStatus, '同期済み', `${待つ} ミリ秒`);
      押す(1, 3, '×');
      await 進める(100);
      押す(0, 2, '×');
      await 進める(5000);
      assert.deepStrictEqual(雲('sessions').get('近い').archers[0].marks, ['○', '×', '×', '×']);
      assert.strictEqual(雲('sessions').get('近い').archers[0].name, '名前' + 待つ);
      押す(1, 3, '');
      await 進める(5000);
    }
  }
);
// 1 回目の送りが 2 回目の分まで届けたのに、2 回目の送る予約が残り、その間に届いた相手の直しを捨てていた
二台で('続けて 2 回押した直後に、ほかの端末の ○× が届いても、画面に出る', async ({ 店, 雲, 記録 }) => {
  const 押す = (番, どこ, 印) =>
    店(番).updateSession('古い', {
      archers: 記録(番, '古い').archers.map((射手) => ({
        ...射手,
        marks: 射手.marks.map((前, 何) => (何 === どこ ? 印 : 前)),
      })),
    });
  for (const 待つ of [805, 815, 825, 835, 845, 860]) {
    for (const どこ of [0, 1, 2, 3]) 押す(0, どこ, '');
    await 進める(5000);
    押す(0, 0, '○');
    await 進める(150);
    押す(1, 3, '×');
    await 進める(待つ - 150);
    押す(0, 2, '○');
    await 進める(5000);
    const 並び = ['○', '', '○', '×'];
    assert.deepStrictEqual(雲('sessions').get('古い').archers[0].marks, 並び, `雲 ${待つ} ミリ秒`);
    for (const 番 of [0, 1])
      assert.deepStrictEqual(記録(番, '古い').archers[0].marks, 並び, `端末${番} ${待つ} ミリ秒`);
  }
});
// 圏外のあいだの書き込みは Firestore が溜めていて、取引はそれを追い越す。待たないと、つながったあとに古い題が重なった
二台で(
  '圏外で題を直し、続けて ○× と題を直してつながると、あとの題が残る（閉じて開き直しても）',
  async ({ 店, 雲, 記録, 閉じる, 開く, 電波を切る, 電波を戻す }) => {
    for (const 開き直すか of [false, true]) {
      const 題 = 開き直すか ? '二回目' : '一回目';
      電波を切る(0);
      // 1 秒より間を空けて何度も直すと、その数だけ溜まる
      for (let 回 = 1; 回 <= 25; 回++) {
        店(0).updateSession('近い', { title: `${題}の先の題${回}` });
        await 進める(1000);
      }
      店(0).updateSession('近い', {
        archers: 記録(0, '近い').archers.map((射手) => ({ ...射手, marks: ['○', '×', '○', '○'] })),
      });
      店(0).updateSession('近い', { title: 題 + 'のあとの題' });
      await 進める(2000);
      if (開き直すか) {
        閉じる(0);
        await 開く(0);
      }
      電波を戻す(0);
      await 進める(20000);
      assert.strictEqual(雲('sessions').get('近い').title, 題 + 'のあとの題');
      assert.deepStrictEqual(雲('sessions').get('近い').archers[0].marks, ['○', '×', '○', '○']);
      assert.strictEqual(記録(1, '近い').title, 題 + 'のあとの題');
      assert.strictEqual(店(0).countUnsynced(), 0);
    }
  }
);

// 前は一覧を丸ごと送っていて、片方が圏外だった・まだ届いていないあいだに 2 台で触ると、先に足した弓具が消え、
// 消した弓具が戻った（2027-01-01）
const 弓具 = (人たち, id = 'm1') =>
  (人たち.find((人) => 人.id === id).equipments || []).map((一つ) => 一つ.note).sort();
二台で('弓具：圏外の端末と、ほかの端末で同じ人に足しても、両方が残る', async ({ 店, 雲, ...台 }) => {
  台.電波を切る(1);
  店(0).addEquipment('m1', { note: '甲の弓', weight: '12' });
  店(1).addEquipment('m1', { note: '乙の弓', weight: '13' });
  店(1).updateMember('m1', { grade: 3 });
  await 進める(3000);
  台.電波を戻す(1);
  await 進める(6000);
  [0, 1].forEach((番) => 店(番).syncSessions());
  await 進める(6000);
  assert.deepStrictEqual(弓具([雲('members').get('m1')]), ['乙の弓', '甲の弓'].sort());
  assert.strictEqual(雲('members').get('m1').grade, 3, '一緒に直した学年も届く');
  for (const 番 of [0, 1]) {
    assert.deepStrictEqual(弓具(店(番).members), ['乙の弓', '甲の弓'].sort(), `端末 ${番}`);
    assert.deepStrictEqual(店(番).直したメンバーの項目, {}, `端末 ${番} に送り残しが残っている`);
  }
});
二台で(
  '弓具：圏外の端末が足して消し、閉じて開き直しても、ほかの端末が消した弓具は戻らない',
  async ({ 店, 雲, ...台 }) => {
    店(0).addEquipment('m1', { note: '古い弓', weight: '10' });
    店(0).addEquipment('m1', { note: '残す弓', weight: '11' });
    await 進める(6000);
    assert.deepStrictEqual(弓具(店(1).members), ['古い弓', '残す弓'].sort(), '前提：届いている');
    const 探す = (番, 名) =>
      店(番)
        .members.find((人) => 人.id === 'm1')
        .equipments.find((一つ) => 一つ.note === 名).id;
    台.電波を切る(1);
    店(1).addEquipment('m1', { note: '打ち間違い', weight: '99' });
    店(1).deleteEquipment('m1', 探す(1, '打ち間違い'));
    店(1).addEquipment('m1', { note: '新しい弓', weight: '14' });
    店(0).deleteEquipment('m1', 探す(0, '古い弓'));
    await 進める(3000);
    台.閉じる(1);
    await 台.開く(1);
    台.電波を戻す(1);
    await 進める(6000);
    [0, 1].forEach((番) => 店(番).syncSessions());
    await 進める(6000);
    assert.deepStrictEqual(弓具([雲('members').get('m1')]), ['新しい弓', '残す弓'].sort());
    for (const 番 of [0, 1])
      assert.deepStrictEqual(弓具(店(番).members), ['新しい弓', '残す弓'].sort(), `端末 ${番}`);
  }
);
二台で(
  'タグの候補：初めのままの端末が 1 つ消しても、ほかの端末が足した候補は消えない',
  async ({ 店, 雲, ...台 }) => {
    const 初め = 店(0).tagTemplates;
    台.電波を切る(1);
    await 店(0).addTagTemplate('記録会');
    await 進める(3000);
    await 店(1).removeTagTemplate(初め[0]);
    台.電波を戻す(1);
    await 進める(6000);
    const 今 = [...雲('config').get('app_settings').tagTemplates].sort();
    assert.deepStrictEqual(今, [...初め.slice(1), '#記録会'].sort());
  }
);

// 前は射手の一覧を丸ごと送っていて、続けて押しているあいだに相手が付けた ○× が消えた（2027-01-01）
二台で('同じ記録の別のマスを 2 台で同時に直しても、どちらの ○× も残る', async ({ 店, 雲, 記録 }) => {
  const 印 = (一つ) => 一つ.archers[0].marks.join('|');
  const 直す = (番, 射, 値) => {
    const 射手 = JSON.parse(JSON.stringify(記録(番, '近い').archers));
    射手[0].marks[射] = 値;
    店(番).updateSession('近い', { archers: 射手 });
  };
  直す(0, 2, '○');
  await 進める(300);
  直す(1, 3, '×');
  await 進める(300);
  直す(0, 0, '×');
  await 進める(900); // 送っているあいだにも、もう 1 つ直す
  直す(0, 1, '');
  await 進める(6000);
  assert.strictEqual(印(雲('sessions').get('近い')), '×||○|×');
  // ほかの端末が直した題も、射手を直した端末が戻さない
  店(1).updateSession('近い', { title: '乙の題' });
  直す(0, 3, '');
  await 進める(6000);
  [0, 1].forEach((番) => 店(番).syncSessions());
  await 進める(6000);
  assert.strictEqual(印(雲('sessions').get('近い')), '×||○|');
  for (const 番 of [0, 1]) {
    assert.strictEqual(印(記録(番, '近い')), '×||○|', `端末 ${番}`);
    assert.strictEqual(記録(番, '近い').title, '乙の題');
    assert.deepStrictEqual(店(番).直した項目の控え, {}, `端末 ${番} に送り残しが残っている`);
    assert.strictEqual(店(番).countUnsynced(), 0);
  }
});

/** 直してすぐ閉じて開き直し、そのあとほかの端末が題を直す。最後の雲の題を返す（通信の遅れ方は 種 で変わる） */
async function 開き直したあとの題(種, id, 閉じるまで) {
  const 台 = await 二台(種);
  try {
    const { 店, 雲 } = 台;
    const 射手 = JSON.parse(JSON.stringify(台.記録(1, id).archers));
    射手[0].marks[2] = '○';
    店(1).updateSession(id, { archers: 射手 });
    await 進める(閉じるまで); // 送る前（800 ミリ秒まとめて待つあいだ）に閉じる
    台.閉じる(1);
    await 台.開く(1);
    await 進める(6000);
    assert.strictEqual(雲('sessions').get(id).archers[0].marks[2], '○', '閉じる前の直しは届いている');
    店(0).updateSession(id, { title: 'あとから直した題' });
    await 進める(820);
    店(1).syncSessions();
    await 進める(6000);
    assert.strictEqual(店(1).countUnsynced(), 0);
    return 雲('sessions').get(id).title;
  } finally {
    台.片付ける();
  }
}

test('直してすぐ閉じて開き直した端末が、あとの同期で、ほかの端末の直しを古い写しで戻さない', async () => {
  for (let 種 = 1; 種 <= 40; 種++)
    assert.strictEqual(await 開き直したあとの題(種, '近い', 440), 'あとから直した題', `種 ${種}`);
});

二台で(
  '完全に消すのと、ほかの端末が戻すのが重なったら、戻した記録が残る（消した端末にも出て、あとの全件でも消さない）',
  async ({ 店, 記録, 雲 }) => {
    店(0).deleteSession('近い');
    await 進める(3000);
    店(1).restoreSession('近い');
    店(0).deleteTrashItems(['近い']);
    await 進める(6000);
    assert.ok(雲('sessions').get('近い'), '雲に在る');
    assert.ok(記録(0, '近い'), '完全に消した端末にも出る');
    店(0).fetchAndOverwriteFromCloud();
    await 進める(6000);
    assert.ok(雲('sessions').get('近い'), '7 日ごとの全件の取り直しで、雲から消さない');
    assert.ok(記録(0, '近い'));
  }
);

二台で('完全に消した記録は、ほかの端末が触っていなければ戻らない', async ({ 店, 記録, 雲 }) => {
  店(0).deleteSession('近い');
  await 進める(3000);
  店(0).deleteTrashItems(['近い']);
  await 進める(3000);
  店(0).fetchAndOverwriteFromCloud();
  await 進める(6000);
  for (const 番 of [0, 1]) assert.ok(!記録(番, '近い'), '端末' + 番);
  assert.ok(!雲('sessions').has('近い') && !雲('trash').has('近い'));
});

二台で(
  '閉じているあいだに、消されてゴミ箱も空になった記録は、開いたら履歴から外れる',
  async ({ 店, 記録, 開く, 閉じる }) => {
    閉じる(1);
    店(0).deleteSession('近い');
    await 進める(3000);
    店(0).deleteTrashItems(['近い']);
    await 進める(3000);
    await 開く(1);
    await 進める(8000);
    assert.ok(!記録(1, '近い'));
    assert.ok(記録(1, '古い'), '見張りの窓の外の記録は外さない');
  }
);

二台で(
  '圏外の端末で退部にした人を、そのあいだにほかの端末が消していたら、消えたまま（名前の無いメンバーを作らない）',
  async ({ 店, 雲, 電波を切る, 電波を戻す }) => {
    電波を切る(0);
    店(0).updateMember('m2', { enrollment: '退部', leftYear: 2026 });
    await 進める(1000);
    店(1).deleteMember('m2');
    await 進める(3000);
    電波を戻す(0);
    await 進める(8000);
    assert.deepStrictEqual([...雲('members').keys()], ['m1', 'm3']);
    for (const 番 of [0, 1])
      assert.deepStrictEqual(
        店(番).members.map((人) => 人.id),
        ['m1', 'm3'],
        '端末' + 番
      );
  }
);

二台で(
  '時計が 1 時間進んだ端末でメンバーを直しても、そのあとほかの端末が直した名前・学年が、その端末に出る',
  async ({ 店 }) => {
    const 本当の今 = Date.now;
    Date.now = () => 本当の今() + 60 * 60 * 1000;
    try {
      店(1).updateMember('m2', { grade: 3 });
      店(1).updateMember('m3', { grade: 3 });
    } finally {
      Date.now = 本当の今;
    }
    await 進める(3000);
    店(0).updateMember('m2', { name: 'あとから直した名前' });
    await 進める(3000);
    const 人 = (番, id) => 店(番).members.find((一人) => 一人.id === id);
    for (const 番 of [0, 1]) {
      assert.strictEqual(人(番, 'm2').name, 'あとから直した名前', '端末' + 番);
      assert.strictEqual(人(番, 'm2').grade, 3, '端末' + 番);
    }
    // 見張りを止めている間に直された分も、次の同期で出る
    店(1).stopListeningToMembers();
    店(0).updateMember('m3', { name: '見張りの外で直した名前' });
    await 進める(3000);
    店(1).syncSessions();
    await 進める(3000);
    assert.strictEqual(人(1, 'm3').name, '見張りの外で直した名前');
  }
);

/** 2 台とも、手元の一覧が雲と同じか。違えば文を返す */
function 食い違い(台) {
  const 出 = [];
  const 記録の形 = (記録) =>
    JSON.stringify([記録.title, 記録.archers.map((射手) => [射手.name, 射手.marks.join('')])]);
  const 人の形 = (人) => JSON.stringify([人.name, 人.grade, (人.equipments || []).map((弓具) => 弓具.note)]);
  for (const 番 of [0, 1].filter(台.開いているか)) {
    const 店 = 台.店(番);
    for (const [名, 手元, 雲の, 形] of [
      ['記録', 店.sessions, 台.雲('sessions'), 記録の形],
      ['ゴミ箱', 店.trash, 台.雲('trash'), 記録の形],
      ['名簿', 店.members, 台.雲('members'), 人の形],
    ]) {
      const 並べる = (一覧) => 一覧.map((一つ) => 一つ.id + 形(一つ)).sort();
      const [甲, 乙] = [並べる(手元), 並べる([...雲の.values()])];
      if (甲.join() !== 乙.join()) 出.push(`端末${番}の${名}：手元 ${甲} ／ 雲 ${乙}`);
    }
    if (店.countUnsynced()) 出.push(`端末${番}に未同期が残る`);
  }
  return 出;
}

test('2 台で交互に触り、1 手ごとに、手元の一覧が雲と同じになる（乱数の 30 通り）', async () => {
  for (let 種 = 1; 種 <= 30; 種++) {
    const 台 = await 二台(種);
    const 選ぶ = (並び) => 並び[Math.floor(台.乱() * 並び.length)];
    const 日記 = [];
    let 通し = 0;
    // 近い記録だけを完全に消す（30 日より前の記録を、ほかの端末が閉じているあいだに完全に消すと、
    // 7 日ごとの全件まで残る。syncRules の 起動のしかた）
    const 手たち = {
      記録する: (番, 店) => {
        const 人 = 選ぶ(店.members);
        const 射手 = { id: 'z' + 通し, memberId: 人.id, name: 人.name, gender: '男子', grade: 1 };
        台.store(番).setState({
          archers: [{ ...射手, marks: ['○', '×', '○', ''] }],
          shotsPerRound: 4,
        });
        店.saveSession(`題${++通し}`, '', true, [], { [人.id]: 'present' });
      },
      題を直す: (番, 店) => {
        const 記録 = 選ぶ(店.sessions);
        if (記録) 店.updateSession(記録.id, { title: `直${++通し}` });
      },
      消す: (番, 店) => {
        const 記録 = 選ぶ(店.sessions);
        if (記録) 店.deleteSession(記録.id);
      },
      戻す: (番, 店) => {
        const 記録 = 選ぶ(店.trash);
        if (記録) 店.restoreSession(記録.id);
      },
      完全に消す: (番, 店) => {
        const 記録 = 選ぶ(店.trash.filter((一つ) => 一つ.id !== '古い'));
        if (記録) 店.deleteTrashItems([記録.id]);
      },
      名前を直す: (番, 店) => 店.updateMember(選ぶ(店.members).id, { name: `名${++通し}` }),
      弓具を足す: (番, 店) => 店.addEquipment(選ぶ(店.members).id, { note: `弓${++通し}`, weight: '12' }),
      引いて更新: (番, 店) => 店.syncSessions(),
      閉じる: (番) => 台.開いているか(1 - 番) && 台.閉じる(番),
    };
    try {
      for (let 回 = 0; 回 < 15; 回++) {
        const 番 = 選ぶ([0, 1]);
        const 名 = 台.開いているか(番) ? 選ぶ(Object.keys(手たち)) : '開く';
        日記.push(`端末${番} ${名}`);
        if (名 === '開く') await 台.開く(番);
        else 手たち[名](番, 台.店(番));
        await 進める(6000);
        assert.deepStrictEqual(食い違い(台), [], `種 ${種}：${日記.join(' → ')}`);
      }
    } finally {
      台.片付ける();
    }
  }
});
