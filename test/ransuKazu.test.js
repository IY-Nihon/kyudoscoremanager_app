/**
 * 乱数で作った記録（同姓同名・途中交代・ゲスト・計・区切り・集計に含めない・空のマス）を、分析・AI・書き出し・
 * ふりかえりで数え、1 射ずつ素朴に数えた答えと突き合わせる（2026-12-31）。数える所が別々にあるので、片方だけ
 * 直して食い違うのを防ぐ。これで、書き出しの同姓同名の行に別の人の学年・期が付く不具合が見つかった。
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 成績を数える, 集計に入れるか } = require('../src/statsRules');
const { 全員の成績, 二つの期間で比べる, 射の前後で比べる, 射位ごとの成績 } = require('../src/chatStats');
const { 弓具の移り変わり } = require('../src/equipmentTrend');
const { 集計する } = require('../src/chatAggregate');
const { 組を作る } = require('../src/chatTeams');
const { 書き出しのシートを作る } = require('../src/kakidashiNoHyou');
const { 部の年を数える } = require('../src/furikaeriBu');

const 部員 = ['山田 太郎', '山田 太郎', '佐藤', '渡辺', '渡邊', '鈴木 一', '鈴木 一郎'].map((name, 番) => ({
  id: 'm' + 番,
  name,
  grade: 1 + (番 % 4),
  gender: 番 % 2 ? '女子' : '男子',
  termKi: 10 + 番,
}));
const 卒業生 = [{ id: 'z1', name: '佐藤', grade: 4, enrollment: '卒業', termKi: 1 }];
const 全員 = [...部員, ...卒業生];

/** 種から、記録たちを作る */
function 記録を作る(種) {
  let s = 種 * 7919;
  const 次 = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const 整 = (n) => Math.floor(次() * n);
  const 選ぶ = (並び) => 並び[整(並び.length)];
  const 列を作る = (射数, 番) => {
    const 目 = 次();
    if (目 < 0.12) return { id: 's' + 番, isSeparator: true, name: '---', marks: [] };
    if (目 < 0.2) return { id: 't' + 番, isTotalCalculator: true, name: '計', marks: Array(射数).fill('○') };
    const 人 = 次() < 0.8 ? 選ぶ(全員) : null;
    const 列 = {
      id: 'a' + 番,
      name: 人 ? 人.name : 選ぶ(['ゲスト', '山田 太郎', '']),
      memberId: 人 ? 人.id : undefined,
      marks: Array.from({ length: 射数 }, () => 選ぶ(['○', '×', '○', '×', '', null])),
      substitutions: {},
      substitutionIds: {},
    };
    for (let 回 = 整(3); 回 > 0; 回--) {
      const 入る人 = 次() < 0.7 ? 選ぶ(全員) : null;
      const 所 = 整(射数);
      列.substitutions[所] = 入る人 ? 入る人.name : '助っ人';
      if (入る人) 列.substitutionIds[所] = 入る人.id;
      else delete 列.substitutionIds[所];
    }
    return 列;
  };
  return Array.from({ length: 1 + 整(8) }, (無, 番) => {
    const 射数 = 選ぶ([4, 6, 8, 12]);
    return {
      id: 'k' + 番,
      date: new Date(2026, 整(12), 1 + 整(28), 9).getTime(),
      archers: Array.from({ length: 1 + 整(9) }, (無2, 列の番) => 列を作る(射数, 列の番)),
      ...(次() < 0.2 ? { includeInStats: false } : {}),
    };
  });
}

/** 1 射ずつ、その射までのいちばん後ろの交代を見て、引いた人に付ける */
function 素朴に数える(記録たち) {
  const 人ごと = new Map(全員.map((人) => [人.id, { 的中: 0, 射数: 0, 皆中: 0 }]));
  let 射数 = 0;
  for (const 記録 of 記録たち) {
    if (記録.includeInStats === false) continue;
    for (const 列 of 記録.archers) {
      if (列.isSeparator || 列.isTotalCalculator) continue;
      const 引いた人 = 列.marks.map((無, 射番) => {
        const 所 = Object.keys(列.substitutions)
          .map(Number)
          .filter((n) => n <= 射番);
        return 所.length ? 列.substitutionIds[Math.max(...所)] : 列.memberId;
      });
      列.marks.forEach((印, 射番) => {
        if (印 !== '○' && 印 !== '×') return;
        射数++;
        const 人 = 人ごと.get(引いた人[射番]);
        if (!人) return;
        人.射数++;
        if (印 === '○') 人.的中++;
      });
      for (let 頭 = 0; 頭 + 4 <= 列.marks.length; 頭 += 4) {
        const 四 = [0, 1, 2, 3].map((k) => 頭 + k);
        const 人 = 人ごと.get(引いた人[頭]);
        if (人 && 四.every((n) => 列.marks[n] === '○' && 引いた人[n] === 引いた人[頭])) 人.皆中++;
      }
    }
  }
  return { 人ごと, 射数 };
}

test('分析・AI・組分け・書き出し・ふりかえりの数が、素朴に数えた答えと合う', () => {
  const 足す = (行たち, 読む) => 行たち.reduce((和, 行) => 和 + 読む(行), 0);
  for (let 種 = 1; 種 <= 60; 種++) {
    const 記録たち = 記録を作る(種);
    const 正 = 素朴に数える(記録たち);
    const 数える記録 = 記録たち.filter(集計に入れるか);
    for (const 人 of 全員) {
      const { 的中, 射数, 皆中 } = 正.人ごと.get(人.id);
      const 印 = `種${種} ${人.id}`;
      const 分析 = 成績を数える(数える記録, 人.id);
      assert.deepEqual([分析.hits, 分析.shots, 分析.patterns.kaichu], [的中, 射数, 皆中], `${印} 分析`);
      const [一人] = 全員の成績([人], 記録たち, { 最小射数: 0 }).一覧;
      assert.deepEqual([一人.的中, 一人.射数], [的中, 射数], `${印} AI の成績`);
      const { 全体 } = 集計する([人], 記録たち, { 切り口: ['人'] });
      assert.deepEqual([全体.的中, 全体.射数, 全体.皆中], [的中, 射数, 皆中], `${印} AI の集計`);
    }
    const 組の人 = 組を作る(全員, 記録たち, { 一組の人数: 3 }).組.flatMap((組) => 組.部員);
    assert.equal(組の人.length, 全員.length);
    const 並べる = (並び) => 並び.map(([甲, 乙]) => `${甲}/${乙}`).sort();
    assert.deepEqual(
      並べる(組の人.map((人) => [人.期間の的中, 人.期間の射数])),
      並べる([...正.人ごと.values()].map((人) => [人.的中, 人.射数])),
      `種${種} 組分け`
    );

    const 条件 = {
      範囲: 'all',
      現役たち: 部員,
      卒業生たち: 卒業生,
      卒業生を含める: true,
      部員以外を含める: true,
    };
    const [標準] = 書き出しのシートを作る(記録たち, { ...条件, 形: 'standard' }, 全員).シートたち;
    const [印刷] = 書き出しのシートを作る(記録たち, { ...条件, 形: 'matrix' }, 全員).シートたち;
    assert.equal(
      足す(標準.rows, (行) => 行[7]),
      正.射数,
      `種${種} 書き出し（標準）`
    );
    assert.equal(
      足す(印刷.rows, (行) => 行[4]),
      正.射数,
      `種${種} 書き出し（印刷向け）`
    );
    for (const 人 of 全員)
      assert.equal(
        足す(
          標準.rows.filter((行) => 行[5] === 人.termKi),
          (行) => 行[7]
        ) >= 正.人ごと.get(人.id).射数,
        true,
        `種${種} ${人.id} 書き出しの期が別の人のもの`
      );

    const 年 = 部の年を数える(記録たち, 全員, 2026);
    assert.equal(
      年 ? 年.射 : 0,
      足す([...正.人ごと.values()], (人) => 人.射数),
      `種${種} ふりかえり`
    );
  }
});

test('AI の「2 つの期間」「射の前後」「射位」と、弓具を変えた前後の数も、素朴に数えた答えと合う（2027-01-02）', () => {
  // 名前で行を引くので、同姓同名のいない名簿で
  const 人たち = 全員.map((人, 番) => ({ ...人, name: '名' + 'あいうえおかきく'[番], enrollment: '在籍' }));
  const 名 = new Map(人たち.map((人) => [人.id, 人.name]));
  const 日 = (月) => new Date(2026, 月, 1).getTime();
  let 比べた数 = 0;
  for (let 種 = 1; 種 <= 60; 種++) {
    const 記録たち = 記録を作る(種);
    for (const 記録 of 記録たち)
      for (const 列 of 記録.archers) if (列.memberId) 列.name = 名.get(列.memberId);
    const 数 = (人, 選ぶ) => {
      const { 的中, 射数 } = 素朴に数える(
        記録たち.map((記録) => ({
          ...記録,
          archers: 記録.archers.map((列) => ({
            ...列,
            marks: 列.marks.map((印, 射番) => (選ぶ(記録, 射番) ? 印 : null)),
          })),
        }))
      ).人ごと.get(人.id);
      return [的中, 射数];
    };
    const 見る = (行たち, 欄, 選ぶ) => {
      for (const 行 of 行たち) {
        const 人 = 人たち.find((一人) => 一人.name === 行.名前);
        assert.deepEqual([行[欄].的中, 行[欄].射数], 数(人, 選ぶ), `種${種} ${行.名前} ${欄}`);
        比べた数++;
      }
    };
    const 前 = { 始め: 日(0), 終わり: 日(6) - 1 };
    const 今 = { 始め: 日(6), 終わり: 日(12) - 1 };
    const 期間で = 二つの期間で比べる(人たち, 記録たち, { 今の期間: 今, 前の期間: 前, 最小射数: 1 }).一覧;
    見る(期間で, '前の期間', (記録) => 記録.date < 日(6));
    見る(期間で, '今の期間', (記録) => 記録.date >= 日(6));
    const 射で = 射の前後で比べる(人たち, 記録たち, {
      最小射数: 1,
      前: { から: 1, まで: 3 },
      後: { から: 4, まで: 9 },
    }).一覧;
    見る(射で, '前の射', (無, 射番) => 射番 < 3);
    見る(射で, '後の射', (無, 射番) => 射番 >= 3 && 射番 < 9);
    for (const 行 of 射位ごとの成績(人たち, 記録たち, { 最小射数: 0 }).一覧) {
      const 人 = 人たち.find((一人) => 一人.name === 行.名前);
      if (!人) continue;
      const 足す = (欄) => 行.射位ごと.reduce((和, 位) => 和 + 位[欄], 0);
      assert.deepEqual(
        [足す('的中'), 足す('射数')],
        数(人, () => true),
        `種${種} ${行.名前} 射位`
      );
    }
    for (const 人 of 人たち) {
      const 変えた = [2, 5, 9].map((月) => ({ id: 'e' + 月, weight: 12, date: 日(月) + 12 * 3600 * 1000 }));
      弓具の移り変わり({ ...人, equipments: 変えた }, 記録たち).forEach(({ 成績 }, 番) => {
        const [始め, 終わり] = [
          [日(9), Infinity],
          [日(5), 日(9)],
          [日(2), 日(5)],
        ][番];
        assert.deepEqual(
          [成績.的中, 成績.射数],
          数(人, (記録) => 記録.date >= 始め && 記録.date < 終わり),
          `種${種} ${人.name} 弓具`
        );
      });
    }
  }
  assert.ok(比べた数 > 500, `突き合わせた数が少なすぎる：${比べた数}`);
});
