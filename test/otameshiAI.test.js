'use strict';
// お試しモードの AI（src/otameshiAI.js）。質問例は全部見分け、自由な質問は断る。本物の模型・中継には送らない
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 質問を見分ける, 次の部品, 断りの文, お試しの模型 } = require('../src/otameshiAI');
const { 質問例 } = require('../src/chatSuggestions');
const { 架空の部を作る } = require('../src/otameshiNoBu');

const 今 = new Date(2026, 11, 7, 10);
const 問う = (文) => [{ role: 'user', parts: [{ text: 文 }] }];

for (const 種類 of ['高校', '大学', '一般']) {
  test(`${種類}：質問例は全部見分け、道具を呼ぶか答えの文を返す`, () => {
    const 部 = 架空の部を作る(種類, 今.getTime());
    const 例たち = 質問例({ 人たち: 部.部員, 記録たち: 部.記録, いま: 今 });
    assert.ok(例たち.length >= 20, `質問例が少ない：${例たち.length}`);
    for (const { 文 } of 例たち) {
      assert.ok(質問を見分ける(文), `見分けられない質問例：${文}`);
      const 部品 = 次の部品(問う(文), 今);
      assert.ok(部品.length >= 1, 文);
      for (const 一つ of 部品) {
        if (一つ.functionCall) assert.ok(一つ.functionCall.name, 文);
        else assert.ok(一つ.text && 一つ.text !== 断りの文 && 一つ.text.length > 20, `答えが空：${文}`);
      }
    }
  });
}

test('自由な質問・形の違う質問は「お試しでは質問例だけ答えます」', () => {
  for (const 文 of ['こんにちは', '明日の天気は？', '山田さんの調子', '全員の的中率を教えて']) {
    assert.deepStrictEqual(次の部品(問う(文), 今), [{ text: 断りの文 }], 文);
  }
  assert.strictEqual(断りの文, 'お試しでは質問例だけ答えます');
});

test('質問例を編集した文（名前・月・人数を変えた・全角の空白）も見分ける', () => {
  const 調子 = 質問を見分ける('鈴木　大和さんの最近の調子は？');
  assert.strictEqual(調子.合[1], '鈴木 大和');
  const 月 = 次の部品(問う('2026年11月の的中率が高い順に5人教えて'), 今);
  assert.deepStrictEqual(月[0].functionCall.args, {
    dateFrom: '2026-11-01',
    dateTo: '2026-11-30',
    sortBy: '的中率',
    limit: 5,
  });
  const 組 = 次の部品(問う('チーム戦をしたいので、5人ずつ的中率がそろうように組を分けて'), 今);
  assert.deepStrictEqual(組[0].functionCall, { name: 'makeBalancedTeams', args: { teamSize: 5 } });
});

test('道具の結果を受け取ると、その数字で文を組む（図を頼む質問は showFigure を 1 回はさむ）', () => {
  const 会話 = [
    ...問う('2026年12月の的中率が高い順に3人教えて'),
    { role: 'model', parts: [{ functionCall: { name: 'getAllMembersStats', args: {} } }] },
    {
      role: 'user',
      parts: [
        {
          functionResponse: {
            name: 'getAllMembersStats',
            response: {
              数えた記録の件数: 3,
              団体全体: { 的中: 458, 射数: 840, 的中率: 54.5 },
              順位: [{ 順位: 1, 名前: '阿部 葵', 的中: 21, 射数: 24, 的中率: 87.5 }],
              図にするとき: { source: 'R1', 使える形: ['棒'] },
            },
          },
        },
      ],
    },
  ];
  assert.deepStrictEqual(次の部品(会話, 今), [
    { functionCall: { name: 'showFigure', args: { source: 'R1' } } },
  ]);
  会話.push(
    { role: 'model', parts: [{ functionCall: { name: 'showFigure', args: { source: 'R1' } } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'showFigure', response: { success: true } } }] }
  );
  const [答え] = 次の部品(会話, 今);
  assert.match(答え.text, /1位 阿部 葵 87\.5%（21\/24）/);
  assert.match(答え.text, /部全体は 54\.5%（458\/840）/);
});

test('流し読みの形（stream と response）で返す', async () => {
  const 模型 = お試しの模型({ 待ち: 0 });
  const 返り = await 模型.generateContentStream({ contents: 問う('画面をダークモードに変えるには？') });
  const かけらたち = [];
  for await (const 一つ of 返り.stream) かけらたち.push(一つ);
  assert.strictEqual(かけらたち.length, 1);
  assert.match(かけらたち[0].text(), /外観/);
  const 全体 = await 返り.response;
  assert.match(全体.candidates[0].content.parts[0].text, /外観/);
});
