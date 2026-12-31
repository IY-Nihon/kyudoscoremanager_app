'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { 立ち順を読む, 立ち順を読む2, 呼び名を作る, 分ける } = require('../src/ocr/tachijunDecision');

test('呼び名：名字が同じ人は名前の 1 字を添え、字の形が違えば「とも書く」を添える', () => {
  const 呼 = 呼び名を作る([
    { name: '青木 斗真' },
    { name: '青木 香' },
    { name: '髙木 太郎' },
    { name: '田中 一' },
  ]);
  assert.deepStrictEqual(呼, ['青木（斗）', '青木（香）', '髙木（高木 とも書く）', '田中']);
});

test('分ける：右どなりに 2 番目の立の札がある人の左から次の立になる', () => {
  const 答え = {};
  const 列 = [10, 11, 12, 13];
  for (const k of 列) 答え['f' + k] = { probabilities: { hito: 0.9, other: 0.1 } };
  答え.f12 = { probabilities: { b2: 0.95, hito: 0.05 } };
  assert.deepStrictEqual(分ける(列, 答え), [1, 1, 2, 2]);
});

// 偽の Decision：板に右から A B | C D（D の右に弐の札）と並んでいる
function 偽の板() {
  const 並び = [0, 1, 2, 3];
  let 回数 = 0;
  const 送る = async (_道, init) => {
    回数++;
    const Q = JSON.parse(init.body).questions;
    const answers = {};
    for (const [鍵, 問] of Object.entries(Q)) {
      const k = Number(鍵.replace(/^[a-zA-Z]+/, ''));
      const 番 = k - 10;
      const 位 = 並び.indexOf(番);
      if (鍵 === 'soto') answers[鍵] = { noul: 偽.外 };
      else if (鍵 === 'katachi')
        answers[鍵] = { choice: 'fuda', confidence: 0.99, probabilities: { fuda: 0.99 } };
      else if (/^u/.test(鍵)) answers[鍵] = { noul: 番 < 4 ? 0.99 : 0.01 };
      else if (/^[kd]/.test(鍵)) answers[鍵] = { noul: 0.01 };
      else if (/^z/.test(鍵)) answers[鍵] = { probabilities: 番 < 4 ? { hikite: 0.99 } : { nai: 0.99 } };
      else if (/^[nm]/.test(鍵)) {
        const 先 = 鍵[0] === 'n' ? 並び[位 + 1] : 並び[位 - 1];
        const c = 先 === undefined ? (鍵[0] === 'n' ? 'zowari' : 'zhajime') : 'p' + (先 + 10);
        answers[鍵] = { choice: c, confidence: 0.98, probabilities: { [c]: 0.98 } };
        void 問;
      } else if (/^t/.test(鍵)) answers[鍵] = { probabilities: { [位 < 2 ? 't1' : 't2']: 0.9 } };
      else if (/^f/.test(鍵))
        answers[鍵] = { probabilities: 位 === 2 ? { b2: 0.95 } : { hito: 0.9, other: 0.1 } };
      else if (/^e/.test(鍵)) answers[鍵] = { choice: 'zz', confidence: 0.99 };
      else answers[鍵] = { noul: 0.9, choice: 'other', confidence: 0.5 };
    }
    return { ok: true, json: async () => ({ answers }) };
  };
  const 偽 = { 送る, 回数: () => 回数, 外: 0.02 };
  return 偽;
}

test('立ち順を読む：左右の答えをつなぎ、札で 2 つの立に分ける。名簿にいない人は入れない', async () => {
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四', '戊 五'].map((name) => ({ name }));
  const 偽 = 偽の板();
  const r = await 立ち順を読む('x', 名簿, { 送る: 偽.送る });
  assert.deepStrictEqual(
    r.立たち.map((立) => 立.map((席) => 席.名簿の番)),
    [
      [0, 1],
      [2, 3],
    ]
  );
  assert.strictEqual(r.形, 'fuda');
  assert.ok(r.回数 >= 2);
});

test('立ち順を読む：名簿の人が 2 人未満なら null（呼ぶ側が今の読み方で読む）', async () => {
  const 送る = async (_道, init) => {
    const Q = JSON.parse(init.body).questions;
    const answers = {};
    for (const 鍵 of Object.keys(Q))
      answers[鍵] = /^z/.test(鍵)
        ? { probabilities: { nai: 0.99 } }
        : { noul: 0.01, choice: 'other', probabilities: {} };
    return { ok: true, json: async () => ({ answers }) };
  };
  assert.strictEqual(await 立ち順を読む('x', [{ name: '甲 一' }, { name: '乙 二' }], { 送る }), null);
});

test('立ち順を読む2：3 回の頼みで同じ並びに読み、2 回目からは預けた写真の目印で送る', async () => {
  const { 立ち順を読む2 } = require('../src/ocr/tachijunDecision');
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四', '戊 五'].map((name) => ({ name }));
  const 偽 = 偽の板();
  const 体たち = [];
  let 回 = 0;
  const 送る = async (道, init) => {
    体たち.push({ 頭: init.headers['X-Kyudo-Azuke'], data: JSON.parse(init.body).input[0].data });
    const r = await 偽.送る(道, init);
    回++;
    return {
      ...r,
      status: 200,
      headers: {
        get: (k) => (k === 'X-Kyudo-Azuke-Id' && 回 === 1 ? '00000000-0000-0000-0000-000000000000' : null),
      },
    };
  };
  const r = await 立ち順を読む2('写真', 名簿, { 送る });
  assert.deepStrictEqual(
    r.立たち.map((立) => 立.map((席) => 席.名簿の番)),
    [
      [0, 1],
      [2, 3],
    ]
  );
  assert.strictEqual(r.回数, 3);
  assert.deepStrictEqual(
    体たち.map((x) => [x.頭, x.data]),
    [
      ['put', '写真'],
      ['id:00000000-0000-0000-0000-000000000000', '@azuke'],
      ['id:00000000-0000-0000-0000-000000000000', '@azuke'],
    ]
  );
});

test('立ち順を読む2：同じ名前が 2 か所にある人は、2 か所とも入れ、2 か所目に色を付ける（12/21 本人「2 回引く」「2 か所とも自動で入れる」）', async () => {
  const { 立ち順を読む2 } = require('../src/ocr/tachijunDecision');
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四', '戊 五'].map((name) => ({ name }));
  // 板に右から 甲 乙 | 丙 丁 甲（丙の右に弐の札）。甲は 2 回引く
  const 並び = [0, 1, 2, 3];
  // 位置を聞く頼み（おおよそ・段・細かく）。はじめは失敗させ、場所の確かめの答えで置くことを見る
  let 位置が返る = false;
  // 位置で聞かれたときの板（％）：右から 壱の札 甲 乙 弐の札 甲 丙 丁
  const 板 = [
    { 札: 1, x: 92 },
    { 人: 0, x: 87 },
    { 人: 1, x: 82 },
    { 札: 2, x: 62 },
    { 人: 0, x: 57 },
    { 人: 2, x: 52 },
    { 人: 3, x: 47 },
  ];
  const 位置の答え = (q) => {
    const 一 = (c) => ({ choice: c, confidence: 0.97, probabilities: { [c]: 0.97 } });
    let m;
    if ((m = q.match(/^o_0_0_(\d+)$/)))
      return { noul: 板.some((b) => b.人 === 0 && Math.floor(b.x / 3) === Number(m[1])) ? 0.95 : 0.02 };
    if ((m = q.match(/^U_(\d)$/))) return { noul: Number(m[1]) <= 2 ? 0.99 : 0.01 };
    if ((m = q.match(/^Y_?\d+$/))) return 一('y15');
    if ((m = q.match(/^X(_?)(\d+)$/))) {
      const b = 板.find((z) => (m[1] ? z.札 : z.人) === Number(m[2]));
      return b ? 一('x' + (10 + Math.floor(b.x / 5))) : { probabilities: {} };
    }
    if ((m = q.match(/^([kpc])(\d*)_0_(\d)$/))) {
      const 物 = 板.filter((z) => (m[1] === 'c' ? z.札 : z.人) === Number(m[2] || 0));
      // 2 か所は左から見つかる
      return 一('x' + (100 + (m[1] === 'k' ? [57, 87][m[3]] : 物[0].x)));
    }
    return null;
  };
  const 送る = async (_道, init) => {
    const Q = JSON.parse(init.body).questions;
    if (Q.U_1 && !位置が返る) return { ok: false, status: 503 };
    const answers = {};
    if (Q.U_1 || Object.keys(Q).some((q) => /^[ko]_/.test(q))) {
      for (const q of Object.keys(Q)) answers[q] = 位置の答え(q);
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ answers }) };
    }
    const 選 = (c) => ({ choice: c, confidence: 0.97, probabilities: { [c]: 0.97 } });
    for (const 鍵 of Object.keys(Q)) {
      const k = Number(鍵.replace(/^[a-zA-Z]+/, ''));
      const 番 = k - 10;
      const 位 = 並び.indexOf(番);
      if (鍵 === 'soto') answers[鍵] = { noul: 0.02 };
      else if (鍵 === 'katachi') answers[鍵] = 選('fuda');
      // 場所の確かめ：右から 甲 乙 丙 丁 甲 なので、甲は「乙のすぐ右」と「丁のすぐ左」にある
      else if (/^v/.test(鍵)) answers[鍵] = { noul: 鍵 === 'vR10_11' || 鍵 === 'vL10_13' ? 0.95 : 0.03 };
      else if (/^oa/.test(鍵))
        answers[鍵] = {
          R: 選('zhajime'),
          L: 選('p11'),
          T: { probabilities: { t1: 0.9 } },
          F: { probabilities: { hito: 0.9 } },
        }[鍵[2]];
      else if (/^ob/.test(鍵))
        answers[鍵] = {
          R: 選('p13'),
          L: 選('zowari'),
          T: { probabilities: { t2: 0.9 } },
          F: { probabilities: { hito: 0.9 } },
        }[鍵[2]];
      else if (/^u/.test(鍵)) answers[鍵] = { noul: 番 < 4 ? 0.99 : 0.01 };
      else if (/^d/.test(鍵)) answers[鍵] = { noul: 番 === 0 ? 0.99 : 0.01 };
      else if (/^k/.test(鍵)) answers[鍵] = { noul: 0.01 };
      else if (/^z/.test(鍵)) answers[鍵] = { probabilities: 番 < 4 ? { hikite: 0.99 } : { nai: 0.99 } };
      else if (/^[nm]/.test(鍵)) {
        // 丁の左どなりは 2 か所目の甲
        const 先 = 鍵[0] === 'n' ? (番 === 3 ? 0 : 並び[位 + 1]) : 並び[位 - 1];
        answers[鍵] = 選(先 === undefined ? (鍵[0] === 'n' ? 'zowari' : 'zhajime') : 'p' + (先 + 10));
      } else if (/^t/.test(鍵)) answers[鍵] = { probabilities: { [位 < 2 ? 't1' : 't2']: 0.9 } };
      else if (/^f/.test(鍵))
        answers[鍵] = { probabilities: 位 === 2 ? { b2: 0.95 } : { hito: 0.9, other: 0.1 } };
      else if (/^e/.test(鍵)) answers[鍵] = { choice: 'zz', confidence: 0.99 };
      else answers[鍵] = { noul: 0.9, choice: 'other', confidence: 0.5 };
    }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ answers }) };
  };
  const r = await 立ち順を読む2('写真', 名簿, { 送る });
  assert.deepStrictEqual(
    r.立たち.map((立) => 立.map((席) => 席.名簿の番)),
    [
      [0, 1],
      [2, 3, 0],
    ]
  );
  assert.strictEqual(r.立たち[1][2].色, true, '2 か所目に色が無い');
  assert.strictEqual(r.立たち[0][0].色, false, '1 か所目にも色が付いた');
  assert.strictEqual(r.理由['2か所目'], 1);
  // 2 か所の人がいる写真だけ、場所を確かめる頼みと位置の頼みが増える
  assert.strictEqual(r.回数, 5);
  // 位置が返れば、その場所に置く（12/25）：右から 甲 乙 | 甲 丙 丁
  位置が返る = true;
  const w = await 立ち順を読む2('写真', 名簿, { 送る });
  assert.deepStrictEqual(
    w.立たち.map((立) => 立.map((席) => 席.名簿の番)),
    [
      [0, 1],
      [0, 2, 3],
    ]
  );
  assert.strictEqual(w.回数, 7);
  assert.strictEqual(w.立たち[1][0].色, true, '位置で置いた 2 か所目に色が無い');
  assert.strictEqual(w.立たち[0][0].色, false);
});

test('立ち順を読む2：預かりが無い（409）なら写真を付けて送り直す', async () => {
  const { 立ち順を読む2 } = require('../src/ocr/tachijunDecision');
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四', '戊 五'].map((name) => ({ name }));
  const 偽 = 偽の板();
  const 見た = [];
  let 回 = 0;
  const 送る = async (道, init) => {
    const data = JSON.parse(init.body).input[0].data;
    見た.push(data);
    回++;
    if (data === '@azuke') return { ok: false, status: 409, headers: { get: () => null } };
    const r = await 偽.送る(道, init);
    return {
      ...r,
      status: 200,
      headers: {
        get: (k) => (k === 'X-Kyudo-Azuke-Id' && 回 === 1 ? '00000000-0000-0000-0000-000000000000' : null),
      },
    };
  };
  const r = await 立ち順を読む2('写真', 名簿, { 送る });
  assert.deepStrictEqual(見た, ['写真', '@azuke', '写真', '写真']);
  assert.strictEqual(r.立たち.flat().length, 4);
});

// 12/19 本人「順番待ちでルーティング」：中継が待つ長さ付きの 429 を返したら、合計が上限に収まるあいだは待って送り直す
test('立ち順を読む2：中継の順番待ち（429 と待ち）は待って送り直し、上限を超えたら投げる（今の読み方へ）', async () => {
  const { 立ち順を読む2, 順番を待つ上限 } = require('../src/ocr/tachijunDecision');
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四', '戊 五'].map((name) => ({ name }));
  const 待ちの返事 = (待ち) => {
    const r = { ok: false, status: 429, headers: { get: () => null }, json: async () => ({ 待ち }) };
    r.clone = () => r;
    return r;
  };
  // 1 回目だけ 2 回待たされる
  const 偽 = 偽の板();
  let 回 = 0;
  const 待った = [];
  const 送る = async (道, init) => {
    回++;
    if (回 <= 2) return 待ちの返事(5000);
    const r = await 偽.送る(道, init);
    return { ...r, status: 200, headers: { get: () => null } };
  };
  const r = await 立ち順を読む2('写真', 名簿, { 送る, 待つ: async (ms) => 待った.push(ms) });
  assert.deepStrictEqual(待った, [5200, 5200]);
  assert.strictEqual(r.立たち.flat().length, 4);
  assert.strictEqual(r.各回[0].順番を待った秒, 10.4);

  // 待ちが上限を超えるなら待たずに投げる
  const 長い = async () => 待ちの返事(順番を待つ上限 + 1);
  await assert.rejects(立ち順を読む2('写真', 名簿, { 送る: 長い, 待つ: async () => {} }), /429/);
});

// 12/19 本人「切り替えを作って」：名簿にいない名前（卒業生など）が並びにありそうなら、落としたまま返さず今の読み方へ
test('立ち順を読む2：並びに名簿にない名前がありそうなら null（今の読み方へ）。無ければそのまま読む', async () => {
  const { 立ち順を読む2 } = require('../src/ocr/tachijunDecision');
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四', '戊 五'].map((name) => ({ name }));
  const 偽 = 偽の板();
  let 問い = null;
  const 送る = async (道, init) => {
    if (!問い) 問い = JSON.parse(init.body).questions;
    const r = await 偽.送る(道, init);
    return { ...r, status: 200, headers: { get: () => null } };
  };
  偽.外 = 0.9;
  assert.strictEqual(await 立ち順を読む2('写真', 名簿, { 送る }), null);
  assert.match(問い.soto.instructions, /甲/);
  偽.外 = 0.02;
  const r = await 立ち順を読む2('写真', 名簿, { 送る });
  assert.strictEqual(r.立たち.flat().length, 4);
});

test('立ち順を読む2：写るがほぼ無く、確かめでも強く否定された端の人は外し、写っているかもしれない人に出す（12/22 b9dc17f2）', async () => {
  const { 立ち順を読む2 } = require('../src/ocr/tachijunDecision');
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四', '戊 五'].map((name) => ({ name }));
  const 読む = async (確かめ) => {
    const 偽 = 偽の板();
    const 送る = async (道, init) => {
      const r = await 偽.送る(道, init);
      const { answers } = await r.json();
      if (answers.u10) answers.u10 = { noul: 0.14 };
      if (answers.c10) answers.c10 = { noul: 確かめ };
      return { ...r, json: async () => ({ answers }) };
    };
    return 立ち順を読む2('写真', 名簿, { 送る });
  };
  const 番 = (r) => r.立たち.map((立) => 立.map((席) => 席.名簿の番));
  const 否定 = await 読む(0.03);
  assert.deepStrictEqual(番(否定), [[1], [2, 3]]);
  assert.ok(否定.抜けかもの番.includes(0));
  // 確かめで否定されなければ、写るが低くても残す（色は付く）
  assert.deepStrictEqual(番(await 読む(0.7)), [
    [0, 1],
    [2, 3],
  ]);
});

test('立ち順を読む2：「名簿にない名前」が境目なら、その問いだけ聞き直して決める（12/25 f3509497）', async () => {
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四'].map((name) => ({ name }));
  for (const [二度目, 読む] of [
    [0.07, true],
    [0.96, false],
  ]) {
    const 偽 = 偽の板();
    偽.外 = 0.59;
    let 聞き直し = 0;
    const 送る = async (道, init) => {
      if (Object.keys(JSON.parse(init.body).questions).join() === 'soto') {
        聞き直し++;
        偽.外 = 二度目;
      }
      return 偽.送る(道, init);
    };
    const r = await 立ち順を読む2('x', 名簿, { 送る });
    assert.strictEqual(!!r, 読む);
    assert.strictEqual(聞き直し, 1);
  }
});

test('立ち順を読む2：隣どうしの 2 人が同じ立の札を右どなりと答えたら、札のすぐ左（後ろ）の人から次の立にする（12/25 a9e1df24）', async () => {
  const 名簿 = ['甲 一', '乙 二', '丙 三', '丁 四'].map((name) => ({ name }));
  for (const 選 of ['p12', 'p11']) {
    const 偽 = 偽の板();
    const 送る = async (道, init) => {
      const j = await (await 偽.送る(道, init)).json();
      // 札の右にいる乙も、札を右どなりと答える。どちらの札かの確かめは決め切れない
      if (j.answers.f11) j.answers.f11 = { probabilities: { b2: 0.98, hito: 0.02 } };
      if (j.answers.f12) j.answers.f12 = { probabilities: { b2: 0.96, hito: 0.04 } };
      if (j.answers.t11) j.answers.t11 = { probabilities: { t1: 0.3, t2: 0.7 } };
      if (j.answers.sb2) j.answers.sb2 = { choice: 選, confidence: 0.56, probabilities: { [選]: 0.56 } };
      return { ok: true, json: async () => j };
    };
    const r = await 立ち順を読む2('x', 名簿, { 送る });
    assert.deepStrictEqual(
      r.立たち.map((立) => 立.map((席) => 席.名簿の番)),
      [
        [0, 1],
        [2, 3],
      ]
    );
  }
});

/** 正しい並び（番の配列）を知っている板。となりどうしかの問い（w）と、どちらが右か（h）には正しく答える */
const 並びを知る板 = (正, 上書き, 追加の答え = {}) => {
  const 偽 = 偽の板();
  const 記 = { 追加: 0 };
  const 送る = async (道, init) => {
    const Q = JSON.parse(init.body).questions;
    const j = await (await 偽.送る(道, init)).json();
    for (const q of Object.keys(Q)) {
      const w = q.match(/^w(\d+)_(\d+)$/);
      const h = q.match(/^h(\d+)_(\d+)$/);
      const 位 = (k) => 正.indexOf(Number(k) - 10);
      if (w) {
        記.追加++;
        j.answers[q] = { noul: 位(w[1]) >= 0 && 位(w[2]) === 位(w[1]) + 1 ? 0.95 : 0.05 };
      } else if (h) {
        const 右 = 位(h[1]) < 位(h[2]) ? h[1] : h[2];
        j.answers[q] = { choice: 'p' + 右, confidence: 0.93, probabilities: { ['p' + 右]: 0.93 } };
      }
      if (上書き[q]) j.answers[q] = 上書き[q];
      if (追加の答え[q]) j.answers[q] = 追加の答え[q];
    }
    return { ok: true, json: async () => j };
  };
  return { 送る, 記 };
};
const 選 = (c, p) => ({ choice: c, confidence: p, probabilities: { [c]: p } });
const 五人 = ['甲 一', '乙 二', '丙 三', '丁 四', '戊 五'].map((name) => ({ name }));
const 並び = (r) => r.立たち.flat().map((席) => 席.名簿の番);

// 写っているのに「写っていない」と答えた乙（甲と丙の間）。甲と丙の間に人はいないかの問いは 0.01
const 抜け = {
  u11: { noul: 0.03 },
  z11: { probabilities: { hikite: 0.71, nai: 0.26, ran: 0.03 } },
  n10: { choice: 'p12', confidence: 0.4, probabilities: { p12: 0.4, p13: 0.3, zowari: 0.3 } },
  m12: { choice: 'p10', confidence: 0.4, probabilities: { p10: 0.4, p13: 0.3, zhajime: 0.3 } },
  y10_12: { noul: 0.01 },
};
test('立ち順を読む2：並びのまんなかで抜けた人を、間に入れる。色を付けて見てもらう（12/25 d8c1ffe4）', async () => {
  const 板 = 並びを知る板([0, 1, 2, 3], 抜け);
  const r = await 立ち順を読む2('x', 五人, { 送る: 板.送る });
  assert.deepStrictEqual(並び(r), [0, 1, 2, 3]);
  assert.strictEqual(r.立たち.flat()[1].色, true);
  assert.ok(!r.抜けかもの番.includes(1));
});

test('立ち順を読む2：間の人がはっきりしなければ入れない（写っているかもしれない部員に出す）', async () => {
  const 板 = 並びを知る板([0, 1, 2, 3], 抜け, { w10_11: { noul: 0.4 }, w11_12: { noul: 0.4 } });
  const r = await 立ち順を読む2('x', 五人, { 送る: 板.送る });
  assert.deepStrictEqual(並び(r), [0, 2, 3]);
  assert.ok(r.抜けかもの番.includes(1));
});

// 正しくは 甲・丙・乙・丁 なのに、甲・乙・丙・丁 とつないだ（乙の確かめは 0.05）
const 逆 = {
  n11: { choice: 'p12', confidence: 0.25, probabilities: { p12: 0.27, p13: 0.25, p10: 0.24, zowari: 0.24 } },
  c12: { noul: 0.05 },
  f12: 選('hito', 0.95),
};
test('立ち順を読む2：隣どうしで入れ替わった 2 人を、正しい順に直す（12/25 8e7a5773）', async () => {
  const 板 = 並びを知る板([0, 2, 1, 3], 逆);
  const r = await 立ち順を読む2('x', 五人, { 送る: 板.送る });
  assert.ok(板.記.追加 > 0, '追加の問いが出ていない');
  assert.deepStrictEqual(並び(r), [0, 2, 1, 3]);
});

test('立ち順を読む2：確かめが低くても、並びが正しければ入れ替えない', async () => {
  const 板 = 並びを知る板([0, 1, 2, 3], 逆);
  const r = await 立ち順を読む2('x', 五人, { 送る: 板.送る });
  assert.ok(板.記.追加 > 0, '追加の問いが出ていない');
  assert.deepStrictEqual(並び(r), [0, 1, 2, 3]);
});
