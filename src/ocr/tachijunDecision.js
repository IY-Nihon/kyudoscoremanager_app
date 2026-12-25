'use strict';
/**
 * 立ち順の写真を Gemini Decision だけで読む（「任せる形」。2026-12-17・18 本人「端末の計算だとチューニング済みのものしかできなくない？」
 * 「やってみて」）。写真は切らず、線も描かない。名簿の人ごとに「写っているか」「すぐ左どなり・右どなりは誰か」などを聞き、
 * 端末は答えをつなぐだけ（形の決まりを持たない）。12/19 から本番も（OCRRecordModal）。
 *
 * 聞く順（中継の /v1beta/decisions。1 回の頼みに問いをまとめる）
 *   1. 名簿の全員：写っているか／欠席などの欄の中か／どこに書いてあるか ＋ 写真の形（記録用）
 *   2. 立ち順の中の人：すぐ左どなり・すぐ右どなりの名前／何番目の立か／すぐ右どなりにある物（立の札か）／同じ名前が 2 か所にあるか
 *   3. 並びの端：外にいる名簿の人から、すぐ左（右）どなりの名札を選ばせて拾う（最大 5 回）
 *   4. まとめて聞き直す：つながりが弱い所（はい・いいえ）／同じ札を 2 人が取り合った所（札の側から）／札が 1 つも無いときの空き
 * 色（fuzzy）：迷いの残る人。外れた写真 30 回すべてに色が付き、正しい写真の約 4 分の 1 にも付く
 *
 * 測ったこと（hakari/decision2-1217/nobasu.mjs・nijuu.mjs。12/18）
 *   名札の板：元の写真 30 枚で並びも立も 29・崩した 119 枚で 110（切る形は 114）。表 7 枚で 4。手書きのノート 2/2。中央 3〜6 秒
 *   決まり（境目）は同じ写真を見て決めた。ほかの部の写真では測っていない
 * 読めない（名簿の人が 2 人未満）・失敗したときは null を返し、呼ぶ側が今の読み方（3.6）で読む。
 */

const {
  おおよその位置,
  おおよその問い,
  人の位置の問い,
  欄の人を分ける,
  段を見つける,
  段の問い,
  所を見つける,
  段を決める問い,
  段を決める,
  逆向きを切る,
  細かい問い,
  位置で置く,
  となりの問い: 近い人の問い,
  段の並び,
} = require('./tachijunIchi');

const 模型 = 'gemini-decision-2';
const 前 = '弓道の立ち順の写真。';
/** 「一覧に無い名前がある」がこれ以上なら今の読み方へ（12/19。写真で測って決める） */
const 名簿にない名前の閾 = 0.5;
const 並びの説明 = '（間に空きや、立の番号の札があってもよい）';
const 札の選択肢 = {
  b1: '1 番目の立の札や見出し（壱・一・壱之立・前立）',
  b2: '2 番目の立の札や見出し（弐・二・弐之立・後立）',
  b3: '3 番目の立の札や見出し（参・三・参之立）',
  b4: '4 番目の立の札や見出し（四・四之立）',
  b5: '5 番目の立の札や見出し（五・五之立）',
  b6: '6 番目より後の立の札や見出し',
  hito: '別の人の名前',
  other: '何も無い（空き・写真や紙の端）、またはほかの見出し',
};
const 札の名 = {
  b1: '1 番目の立（壱・一・前立など）',
  b2: '2 番目の立（弐・二・後立など）',
  b3: '3 番目の立（参・三）',
  b4: '4 番目の立（四）',
  b5: '5 番目の立（五）',
  b6: '6 番目より後の立',
};

/** 名字（名前の最初の区切り） */
const 名字 = (名) =>
  (
    String(名 || '')
      .split(/[\s\u3000]+/)
      .filter(Boolean)[0] || ''
  ).replace(/^†/, '');
/** 字の形をそろえる（聞くときに「〜とも書く」を添えるため） */
const 形 = (t) =>
  t
    .replace(/髙/g, '高')
    .replace(/﨑|嵜/g, '崎')
    .replace(/濵|濱/g, '浜')
    .replace(/邉|邊/g, '辺')
    .replace(/[齊齋斎]/g, '斉')
    .replace(/槇/g, '槙')
    .replace(/澤/g, '沢')
    .replace(/廣/g, '広')
    .replace(/國/g, '国');

/** 名簿から、聞くときの呼び名を作る（名字が同じ人がいれば名前の 1 字を添える。字の形が違えば「〜とも書く」） */
function 呼び名を作る(名簿) {
  const 数 = {};
  for (const 人 of 名簿) 数[名字(人.name)] = (数[名字(人.name)] || 0) + 1;
  const 短0 = (人) => {
    const 字 = 名字(人.name);
    if (数[字] > 1)
      return `${字}（${(
        String(人.name)
          .split(/[\s\u3000]+/)
          .filter(Boolean)[1] || ''
      ).slice(0, 1)}）`;
    return 字;
  };
  const 根 = (t) => 形(t).replace(/（.*|コーチ|先生|監督/g, '');
  return 名簿.map((人) => {
    const a = 短0(人);
    const b = 形(a);
    if (a === b || 名簿.some((他) => 他 !== 人 && 根(短0(他)) === 根(a))) return a;
    return `${a}（${b} とも書く）`;
  });
}

/** 2 回引く人の 2 か所目の別名に足す数（名簿の番＋10 より大きい） */
const 二か所目 = 100000;
/** 別名を名簿の鍵に戻す */
const 本 = (k) => (k >= 二か所目 ? k - 二か所目 : k);
const 確 = (答え, 鍵, 選) => (答え && 答え[鍵] && 答え[鍵].probabilities && 答え[鍵].probabilities[選]) || 0;
const はい = (答え, 鍵) => (答え && 答え[鍵] && Number(答え[鍵].noul)) || 0;

/** 左右の答えから並び（鎖）をつなぐ。両方の答えの平均が高い順に、1 人に左は 1 人・右も 1 人・輪にしない */
function つなぐ(居, 答え) {
  const 辺 = [];
  for (const i of 居)
    for (const [c, v] of Object.entries((答え['n' + i] && 答え['n' + i].probabilities) || {})) {
      const j = c === 'zowari' ? -1 : Number(c.slice(1));
      const u = j < 0 ? v : 確(答え, 'm' + j, 'p' + i);
      辺.push([(v + u) / 2, i, j]);
    }
  辺.sort((a, b) => b[0] - a[0]);
  const 次 = {};
  const 前人 = {};
  const 頭 = (i) => {
    while (前人[i] !== undefined) i = 前人[i];
    return i;
  };
  for (const [v, i, j] of 辺) {
    if (次[i] !== undefined || v < 0.05) continue;
    if (j === -1) {
      次[i] = -1;
      continue;
    }
    if (前人[j] !== undefined || 頭(i) === j) continue;
    次[i] = j;
    前人[j] = i;
  }
  return 居
    .filter((i) => 前人[i] === undefined)
    .map((h) => {
      const t = [];
      for (let i = h; i !== undefined && i !== -1; i = 次[i]) t.push(i);
      return t;
    });
}

/** 並び（鎖）を、先頭の人の立の番号で並べる */
function 並べる(鎖, 答え) {
  const 番 = (i) =>
    Object.entries((答え['t' + i] && 答え['t' + i].probabilities) || {}).reduce(
      (s, [k, p]) => s + Number(k.slice(1)) * p,
      0
    );
  return 鎖
    .map((t) => [t, 番(t[0])])
    .sort((a, b) => a[1] - b[1])
    .map((x) => x[0]);
}

/** 並びの中で、立の番号が増えていく分け方のうち、いちばん確からしいもの（立の札の答え＋弱く立の番号） */
function 分ける(列, 答え, 重 = 0.05) {
  const n = 列.length;
  if (!n) return [];
  const L = Math.log;
  const eT = (i, k) => L(確(答え, 't' + i, 't' + k) + 0.02);
  const 札計 = (i) => 1 - 確(答え, 'f' + i, 'hito') - 確(答え, 'f' + i, 'other');
  let 前段 = [...Array(9)].map((_, k) => (k ? 重 * eT(列[0], k) : -1e9));
  const 跡 = [];
  for (let m = 1; m < n; m++) {
    const i = 列[m];
    const 札 = (k) => 確(答え, 'f' + i, 'b' + Math.min(k, 6));
    const nb = L(1 - 札計(i) + 0.05);
    const 今 = Array(9).fill(-1e9);
    const q = Array(9).fill(0);
    for (let k = 1; k <= 8; k++) {
      let best = 前段[k] + nb;
      let from = k;
      for (let j = 1; j < k; j++) {
        const v = 前段[j] + L(札(k) + 0.02);
        if (v > best) {
          best = v;
          from = j;
        }
      }
      今[k] = best + 重 * eT(i, k);
      q[k] = from;
    }
    跡.push(q);
    前段 = 今;
  }
  let k = 前段.indexOf(Math.max(...前段));
  const 出 = [k];
  for (let m = n - 2; m >= 0; m--) {
    k = 跡[m][k];
    出.unshift(k);
  }
  return 出;
}

/**
 * 立ち順の写真を読む。
 * @param {string} 写真 縮めた JPEG の base64（長い辺 2400 まで）
 * @param {{id?:string,name:string}[]} 名簿 聞く人（現役のメンバー）
 * @param {{送る:(道:string, init:any)=>Promise<any>, 今?:()=>number, 待つ長さ?:number}} 道具
 * @returns {Promise<null|{立たち:{名簿の番:number,色:boolean}[][], 形:string, 秒:number, 回数:number, 抜けの知らせ:number, 理由:Record<string,number>}>}
 */
async function 立ち順を読む(写真, 名簿, 道具) {
  const 今 = (道具 && 道具.今) || Date.now;
  const 始め = 今();
  let 回数 = 0;
  const 呼 = 呼び名を作る(名簿);
  const 聞く = async (questions) => {
    回数++;
    const 止め = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const 時計 = setTimeout(() => 止め && 止め.abort(), 道具.待つ長さ || 20000);
    try {
      const 返り = await 道具.送る('/v1beta/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 模型,
          input: [{ type: 'image', data: 写真, mime_type: 'image/jpeg', resolution: 'ultra_high' }],
          questions,
        }),
        ...(止め ? { signal: 止め.signal } : {}),
      });
      if (!返り || !返り.ok) throw new Error('Decision の状態 ' + (返り && 返り.status));
      const j = await 返り.json();
      if (!j || !j.answers) throw new Error('Decision の答えが無い');
      return j.answers;
    } finally {
      clearTimeout(時計);
    }
  };
  const 番たち = 名簿.map((_, i) => i);
  const 鍵 = (i) => String(i + 10);

  // 1. 名簿の全員
  const 問1 = {
    katachi: {
      type: 'choice',
      instructions: 前 + '写っている立ち順は、どの形で書かれていますか。',
      criteria: {
        fuda: '名前を書いた名札（札）を、板の上に横に並べている',
        hyou: '行と列に見出し（壱之立、一的・二的など）が付いた表のマスに名前が入っている',
        kami: '印刷された立順表の用紙に名前を書き込んでいる',
        tegaki: 'ノートや紙に手で名前を書き並べている',
        other: 'そのほか・立ち順が写っていない',
      },
    },
  };
  for (const i of 番たち) {
    問1['u' + 鍵(i)] = {
      type: 'noul',
      instructions: 前 + `「${呼[i]}」と書いた名前または名札が、写真に写っている。`,
    };
    問1['k' + 鍵(i)] = {
      type: 'noul',
      instructions:
        前 +
        `「${呼[i]}」の名前は、「欠席」「欠」「遅刻」「遅」「補欠」「控え」などの見出しの付いた欄の中にある。`,
    };
    問1['z' + 鍵(i)] = {
      type: 'choice',
      instructions: 前 + `「${呼[i]}」の名前が書いてある場所はどこですか。`,
      criteria: {
        hikite: '立ち順の並びや表の中（ほかの引く人と一緒に並んでいる）',
        ran: '「欠席」「遅刻」「補欠」「控え」などと書かれた欄の中',
        nai: '写っていない',
      },
    };
  }
  const a1 = await 聞く(問1);
  const 形の答え = (a1.katachi && a1.katachi.choice) || '';
  let 居 = 番たち.filter((i) => {
    const z = (a1['z' + 鍵(i)] && a1['z' + 鍵(i)].probabilities) || {};
    const 写る = (はい(a1, 'u' + 鍵(i)) + 1 - (z.nai || 0)) / 2;
    const 欄 = (はい(a1, 'k' + 鍵(i)) + (z.ran || 0) / Math.max(0.05, (z.ran || 0) + (z.hikite || 0))) / 2;
    return 写る >= 0.5 && 欄 < 0.5;
  });
  if (居.length < 2) return null;

  // 2. 立ち順の中の人（答えは 番＋10 を鍵にする。つなぐ・分けるは 鍵 の数で扱う）
  const 答え = {};
  const 二の問い = (対象, 全員) => {
    const 候 = Object.fromEntries(全員.map((i) => ['p' + 鍵(i), 呼[i]]));
    const Q = {};
    for (const i of 対象) {
      const c = { ...候 };
      delete c['p' + 鍵(i)];
      Q['n' + 鍵(i)] = {
        type: 'choice',
        instructions:
          前 +
          `「${呼[i]}」の名前の、すぐ左どなりに書いてある名前は誰ですか。同じ横の並びで、左側にある名前のうちいちばん近いものを答えてください${並びの説明}。`,
        criteria: { ...c, zowari: '左側に名前は無い（この横の並びの左端）' },
      };
      Q['m' + 鍵(i)] = {
        type: 'choice',
        instructions:
          前 +
          `「${呼[i]}」の名前の、すぐ右どなりに書いてある名前は誰ですか。同じ横の並びで、右側にある名前のうちいちばん近いものを答えてください${並びの説明}。`,
        criteria: { ...c, zhajime: '右側に名前は無い（この横の並びの右端）' },
      };
      Q['t' + 鍵(i)] = {
        type: 'choice',
        instructions:
          前 +
          `「${呼[i]}」の名前は、何番目の立にありますか。立の番号の札や見出し（壱・弐・参、一・二・三、前立・後立など）は、その立の右端にあります。`,
        criteria: Object.fromEntries([...Array(8).keys()].map((k) => ['t' + (k + 1), `${k + 1} 番目の立`])),
      };
      Q['f' + 鍵(i)] = {
        type: 'choice',
        instructions: 前 + `「${呼[i]}」の名前の、すぐ右どなりにあるものは何ですか。`,
        criteria: 札の選択肢,
      };
      Q['d' + 鍵(i)] = {
        type: 'noul',
        instructions:
          前 + `「${呼[i]}」という名前（名札・手書き・紙のどれでも）が、写真の中の 2 か所以上に書いてある。`,
      };
    }
    return Q;
  };
  Object.assign(答え, await 聞く(二の問い(居, 居)));
  const 鍵の数 = (xs) => xs.map((i) => i + 10);
  const 番へ = (k) => k - 10;
  let 鎖 = 並べる(つなぐ(鍵の数(居), 答え), 答え);

  // 3. 並びの端から、抜けた人を拾う
  for (let 回 = 0; 回 < 5; 回++) {
    const 外 = 番たち.filter((i) => !居.includes(i));
    if (!外.length) break;
    const 候 = Object.fromEntries([
      ...外.map((i) => ['p' + 鍵(i), 呼[i]]),
      ['zz', '名札は無い（または上の名前の中にいない）'],
    ]);
    const Q = {};
    for (const t of 鎖)
      for (const [d, k] of [
        ['L', t[t.length - 1]],
        ['R', t[0]],
      ])
        Q['e' + d + k] = {
          type: 'choice',
          instructions:
            前 +
            `「${呼[番へ(k)]}」の名札のすぐ${d === 'L' ? '左' : '右'}どなり（同じ横の並び。間に空きや立の番号の札があってもよい）にある名札は誰ですか。`,
          criteria: 候,
        };
    const r = await 聞く(Q);
    const 足し = [];
    for (const a of Object.values(r))
      if (a && a.choice && a.choice !== 'zz' && Number(a.confidence) >= 0.7) {
        const j = 番へ(Number(a.choice.slice(1)));
        if (!居.includes(j) && !足し.includes(j)) 足し.push(j);
      }
    if (!足し.length) break;
    居 = [...居, ...足し];
    const r2 = await 聞く(二の問い(居, 居));
    Object.assign(答え, r2);
    鎖 = 並べる(つなぐ(鍵の数(居), 答え), 答え);
  }

  // 4. まとめて聞き直す（つながりの弱い所・札の取り合い・札が無いときの空き）
  const P = (q, c) => 確(答え, q, c);
  const 弱 = 鎖
    .flatMap((t) => t.slice(1).map((j, k) => [t[k], j]))
    .filter(([x, y]) => Math.min(P('n' + x, 'p' + y), P('m' + y, 'p' + x)) < 0.5);
  const 札人 = {};
  for (const k of 鍵の数(居))
    for (const [b, v] of Object.entries((答え['f' + k] && 答え['f' + k].probabilities) || {}))
      if (/^b/.test(b) && v >= 0.5) (札人[b] = 札人[b] || []).push(k);
  const 争 = Object.entries(札人).filter(([, v]) => v.length > 1);
  const 札無 = 鍵の数(居).every(
    (k) =>
      Object.entries((答え['f' + k] && 答え['f' + k].probabilities) || {})
        .filter(([b]) => /^b/.test(b))
        .reduce((a, [, v]) => a + v, 0) < 0.5
  );
  const 組 = 鎖.flatMap((t) => t.slice(1).map((j, k) => [t[k], j]));
  const Q4 = {};
  for (const [x, y] of 弱)
    Q4[`y${x}_${y}`] = {
      type: 'noul',
      instructions:
        前 +
        `「${呼[番へ(x)]}」の名札のすぐ左どなりにある名札は、「${呼[番へ(y)]}」の名札である（間に立の番号の札や空きがあってもよいが、ほかの人の名札は無い）。`,
    };
  for (const [b, v] of 争)
    Q4['s' + b] = {
      type: 'choice',
      instructions:
        前 + `${札の名[b]}の番号の札（見出し）を見てください。その札のすぐ左どなりにある名札は誰ですか。`,
      criteria: Object.fromEntries([...v.map((k) => ['p' + k, 呼[番へ(k)]]), ['other', 'どれでもない']]),
    };
  if (札無)
    for (const [x, y] of 組)
      Q4[`g${x}_${y}`] = {
        type: 'noul',
        instructions:
          前 +
          `「${呼[番へ(x)]}」の名札と「${呼[番へ(y)]}」の名札の間は、名札 1 枚分くらい以上あいている（くっついていない）。`,
      };
  const a4 = Object.keys(Q4).length ? await 聞く(Q4) : {};
  for (const [b] of 争) {
    const a = a4['s' + b];
    if (a && Number(a.confidence) >= 0.8 && a.choice !== 'other')
      for (const k of 札人[b])
        if ('p' + k !== a.choice) {
          const p = 答え['f' + k].probabilities;
          p.hito = (p.hito || 0) + p[b];
          p[b] = 0;
        }
  }

  // 立に分ける
  const 列 = 鎖.flat();
  let 割 = 分ける(列, 答え);
  if (札無) {
    let k = 1;
    割 = 列.map((o, m) => {
      if (m && はい(a4, `g${列[m - 1]}_${o}`) >= 0.5) k++;
      return k;
    });
  }

  // 色
  const 色 = new Set();
  const 理由 = {};
  const 足す = (k, r) => {
    色.add(k);
    理由[r] = (理由[r] || 0) + 1;
  };
  for (const k of 鍵の数(居)) if (はい(答え, 'd' + k) >= 0.5) 足す(k, '2か所');
  for (const [b, v] of 争) {
    const a = a4['s' + b];
    if (!(a && Number(a.confidence) >= 0.8)) for (const k of v) 足す(k, '札の取り合い');
  }
  for (const t of 鎖) {
    if (t.length === 1) 足す(t[0], '1人');
    if (P('m' + t[0], 'zhajime') < 0.5) 足す(t[0], '先頭');
    const e = t[t.length - 1];
    if (P('n' + e, 'zowari') < 0.5) 足す(e, '末尾');
    for (let k = 1; k < t.length; k++)
      if (
        Math.min(P('n' + t[k - 1], 'p' + t[k]), P('m' + t[k], 'p' + t[k - 1])) < 0.3 &&
        !(はい(a4, `y${t[k - 1]}_${t[k]}`) >= 0.5)
      )
        足す(t[k], 'つなぎ');
  }
  let 抜けの知らせ = 0;
  for (const i of 番たち) {
    const u = はい(a1, 'u' + 鍵(i));
    const k = はい(a1, 'k' + 鍵(i));
    if (居.includes(i)) {
      if (u < 0.8) 足す(i + 10, '写る');
      if (k > 0.5) 足す(i + 10, '欠席欄');
    } else if (u >= 0.2 && k < 0.9) 抜けの知らせ++;
  }

  const 立たち = [];
  列.forEach((k, m) => {
    if (m === 0 || 割[m] !== 割[m - 1]) 立たち.push([]);
    立たち[立たち.length - 1].push({ 名簿の番: 番へ(k), 色: 色.has(k) });
  });
  return {
    立たち,
    形: 形の答え,
    秒: Math.round((今() - 始め) / 100) / 10,
    回数,
    抜けの知らせ,
    理由,
  };
}

/**
 * 3 回の頼みで読む形（12/18 本人「時間を短縮して」「完全に正しく読めたものにも色がつくのはどうにかできない？」）。
 * 1 回目：名簿の全員に、写っているか・どこか。2 回目：写っている人に、左右どなり・何番目の立か・右どなりの物・2 か所か
 * 3 回目：並びの端の拾い直し・弱いつながり・札の取り合い・札が無いときの空き・色の確かめ（読んだ並びを文で添えて左右どなりを聞く）を一度に聞く
 * 端で拾った人がいたら、その人を入れて左右を聞き直し、並びを作り直す（4 回目）。そのときは色の確かめを使わない
 */
async function 立ち順を読む2(写真, 名簿, 道具) {
  const 今 = (道具 && 道具.今) || Date.now;
  const 始め = 今();
  let 回数 = 0;
  const 各回 = [];
  const 呼 = 呼び名を作る(名簿);
  // 写真は 1 回目に中継へ預け、2 回目は目印だけ送る（12/18 本人「うん」。中継が 2 分だけ預かる。見つからなければ写真を付けて送り直す）
  let 預かりid = '';
  // 中継の順番待ちで待った合計（ミリ秒）
  let 順番を待った = 0;
  const 待つ = 道具.待つ || ((ms) => new Promise((ok) => setTimeout(ok, ms)));
  const 送り出す = async (questions, 預かりで) => {
    const 止め = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const 時計 = setTimeout(() => 止め && 止め.abort(), 道具.待つ長さ || 25000);
    try {
      const 体 = JSON.stringify({
        model: 模型,
        input: [
          {
            type: 'image',
            data: 預かりで ? '@azuke' : 写真,
            mime_type: 'image/jpeg',
            resolution: 'ultra_high',
          },
        ],
        questions,
      });
      const 返り = await 道具.送る('/v1beta/decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Kyudo-Azuke': 預かりで ? 'id:' + 預かりid : 'put' },
        body: 体,
        ...(止め ? { signal: 止め.signal } : {}),
      });
      return { 返り, KB: Math.round(体.length / 1024) };
    } finally {
      clearTimeout(時計);
    }
  };
  const 聞く = async (questions) => {
    回数++;
    const 送った = 今();
    let { 返り, KB } = await 送り出す(questions, !!預かりid);
    let 預かり = !!預かりid;
    if (返り && 返り.status === 409 && 預かりid) {
      預かりid = '';
      預かり = false;
      ({ 返り, KB } = await 送り出す(questions, false));
    }
    // 中継の順番待ち（chukei の src/junban-keisan.mjs。12/19 本人「順番待ちでルーティング」）：どの鍵も埋まっていると、
    // 待つ長さ（ミリ秒）を付けた 429 が返る。1 枚で待った合計が 順番を待つ上限 に収まるあいだは待って送り直し、
    // 超えるなら投げて今の読み方へ（今の読み方は混んだ日に 1〜3 分かかる）
    while (返り && 返り.status === 429) {
      const 中 = await 返り
        .clone()
        .json()
        .catch(() => null);
      const 待ち = Number(中 && 中.待ち);
      if (!(待ち > 0) || 順番を待った + 待ち > 順番を待つ上限) break;
      await 待つ(待ち + 200);
      順番を待った += 待ち + 200;
      ({ 返り, KB } = await 送り出す(questions, !!預かりid));
    }
    if (!返り || !返り.ok) throw new Error('Decision の状態 ' + (返り && 返り.status));
    const id = 返り.headers && 返り.headers.get && 返り.headers.get('X-Kyudo-Azuke-Id');
    if (id) 預かりid = id;
    const j = await 返り.json();
    if (!j || !j.answers) throw new Error('Decision の答えが無い');
    各回.push({
      問い: Object.keys(questions).length,
      KB,
      預かり,
      秒: Math.round((今() - 送った) / 100) / 10,
      ...(順番を待った ? { 順番を待った秒: Math.round(順番を待った / 100) / 10 } : {}),
    });
    return j.answers;
  };
  const 番たち = 名簿.map((_, i) => i);
  const K = (i) => i + 10;
  const 番へ = (k) => k - 10;
  const P = (答え, q, c) => 確(答え, q, c);

  // 1 回目
  const Q1 = {
    katachi: {
      type: 'choice',
      instructions: 前 + '写っている立ち順は、どの形で書かれていますか。',
      criteria: {
        fuda: '名前を書いた名札（札）を、板の上に横に並べている',
        hyou: '行と列に見出し（壱之立、一的・二的など）が付いた表のマスに名前が入っている',
        kami: '印刷された立順表の用紙に名前を書き込んでいる',
        tegaki: 'ノートや紙に手で名前を書き並べている',
        other: 'そのほか・立ち順が写っていない',
      },
    },
  };
  const 全候 = Object.fromEntries(番たち.map((i) => ['p' + K(i), 呼[i]]));
  // 名簿（現役）にいない名前（卒業生など）が並びにあると、この読み方では拾えず黙って落とす。
  // ありそうなら null にして今の読み方へ（12/19 本人「切り替えを作って」。お知らせ「名前がすべて現役の部員のときに速く」）
  Q1.soto = {
    type: 'noul',
    instructions:
      前 +
      `立ち順の並びの中（「欠席」「欠」「遅刻」「遅」「遲」「補欠」「控え」などの欄は除く）に、次の一覧に無い人の名前が書いてある。一覧：${番たち.map((i) => 呼[i]).join('、')}`,
  };
  // 左右などの問い（Q1b）は名簿の全員ぶん作っておき、写っている人のぶんだけ 2 回目に送る（候補も写っている人だけ）。
  // 1 回目にまとめると 1 枚 8 万トークンになり、鍵の上限に当たった（12/18）
  const Q1b = {};
  for (const i of 番たち) {
    const k = K(i);
    const c = { ...全候 };
    delete c['p' + k];
    Q1['u' + k] = {
      type: 'noul',
      instructions: 前 + `「${呼[i]}」と書いた名前または名札が、写真に写っている。`,
    };
    Q1['k' + k] = {
      type: 'noul',
      instructions:
        前 +
        `「${呼[i]}」の名前は、「欠席」「欠」「遅刻」「遅」「遲」「補欠」「控え」などの見出しの付いた欄の中にある。`,
    };
    Q1['z' + k] = {
      type: 'choice',
      instructions: 前 + `「${呼[i]}」の名前が書いてある場所はどこですか。`,
      criteria: {
        hikite: '立ち順の並びや表の中（ほかの引く人と一緒に並んでいる）',
        ran: '「欠席」「欠」「遅刻」「遅」「遲」「補欠」「控え」などと書かれた欄の中',
        nai: '写っていない',
      },
    };
    Q1b['n' + k] = {
      type: 'choice',
      instructions:
        前 +
        `「${呼[i]}」の名前の、すぐ左どなりに書いてある名前は誰ですか。同じ横の並びで、左側にある名前のうちいちばん近いものを答えてください${並びの説明}。`,
      criteria: { ...c, zowari: '左側に名前は無い（この横の並びの左端）' },
    };
    Q1b['m' + k] = {
      type: 'choice',
      instructions:
        前 +
        `「${呼[i]}」の名前の、すぐ右どなりに書いてある名前は誰ですか。同じ横の並びで、右側にある名前のうちいちばん近いものを答えてください${並びの説明}。`,
      criteria: { ...c, zhajime: '右側に名前は無い（この横の並びの右端）' },
    };
    Q1b['t' + k] = {
      type: 'choice',
      instructions:
        前 +
        `「${呼[i]}」の名前は、何番目の立にありますか。立の番号の札や見出し（壱・弐・参、一・二・三、前立・後立など）は、その立の右端にあります。`,
      criteria: Object.fromEntries([...Array(8).keys()].map((n) => ['t' + (n + 1), `${n + 1} 番目の立`])),
    };
    Q1b['f' + k] = {
      type: 'choice',
      instructions: 前 + `「${呼[i]}」の名前の、すぐ右どなりにあるものは何ですか。`,
      criteria: 札の選択肢,
    };
    Q1b['d' + k] = {
      type: 'noul',
      instructions:
        前 + `「${呼[i]}」という名前（名札・手書き・紙のどれでも）が、写真の中の 2 か所以上に書いてある。`,
    };
  }
  const 答え = await 聞く(Q1);
  let 名簿にない = はい(答え, 'soto');
  // 境目の答えは、同じ問いだけをもう一度聞く（12/25：f3509497 の暗い写真は全員が名簿にいるのに 0.59。ほかの問いと離して聞くと、
  // 全員いる 4 枚は 0.07〜0.32・名簿から 1 人抜いた 12 通りは 0.96 以上に分かれた）。聞けなければ今の読み方へ
  if (名簿にない >= 名簿にない名前の閾 && 名簿にない < 0.9) {
    try {
      名簿にない = はい(await 聞く({ soto: Q1.soto }), 'soto');
    } catch {
      // 今の読み方へ
    }
  }
  if (名簿にない >= 名簿にない名前の閾) {
    // 呼ぶ側が記録に残す訳（12/22 本人「現役部員もいたからじゃないの？」：前は何でも「名簿の人が 2 人未満」と記録していた）
    if (道具 && 道具.訳を受ける) 道具.訳を受ける('名簿にない名前がある');
    return null;
  }
  const 形の答え = (答え.katachi && 答え.katachi.choice) || '';
  // 欄の人かどうかを、写真の中の縦の位置で決めた人（名簿の番 → 欄なら 1・立ち順なら 0）
  const 位置で決めた欄 = new Map();
  const 欄の度 = (i) => {
    if (位置で決めた欄.has(i)) return 位置で決めた欄.get(i);
    const z = (答え['z' + K(i)] && 答え['z' + K(i)].probabilities) || {};
    return (はい(答え, 'k' + K(i)) + (z.ran || 0) / Math.max(0.05, (z.ran || 0) + (z.hikite || 0))) / 2;
  };
  const 写る人 = 番たち.filter((i) => {
    const z = (答え['z' + K(i)] && 答え['z' + K(i)].probabilities) || {};
    return (はい(答え, 'u' + K(i)) + 1 - (z.nai || 0)) / 2 >= 0.5;
  });
  // 「遅」「欠」の札だけが離れて残っていると、立ち順の端の人を欄の人と答えることがある（12/25：2c517c08 の 4 人・12cca898 の 1 人。
  // 逆に f7dbc243 では「欠」の横の 1 人が立ち順に入った）。欄か迷う人（149 回のうち 26 回にいる）だけ、縦の位置を聞いて、
  // 立ち順の人と同じ段なら立ち順・離れていれば欄の人にする。聞けなければ今までの答えのまま
  const 迷う人 = 写る人.filter((i) => 欄の度(i) >= 0.2);
  const 確かな人 = 写る人.filter((i) => 欄の度(i) < 0.2);
  //（「写っていない」と「立ち順の中」が食い違う人を、写真を 3％ 刻みに区切って見分ける形も 12/25 に試してやめた。
  // いない人も 0.84〜0.95 で「ある」と出て、本当にいる d8c1ffe4 の水井は 0.67 だった。画面の「写っているかもしれない部員」に出す）
  if (迷う人.length && 確かな人.length >= 2) {
    try {
      const 位置 = await 聞く(人の位置の問い(呼, [...確かな人, ...迷う人]));
      for (const [i, 欄] of 欄の人を分ける(位置, 確かな人, 迷う人)) 位置で決めた欄.set(i, 欄);
    } catch {
      // 今までの答えのまま
    }
  }
  let 居 = 写る人.filter((i) => 欄の度(i) < 0.5);
  if (居.length < 2) return null;
  const 二の問い = (対象, 全員) => {
    const 鍵たち = new Set(全員.map((i) => 'p' + K(i)));
    const Q = {};
    for (const i of 対象)
      for (const q of ['n', 'm', 't', 'f', 'd']) {
        const 元 = Q1b[q + K(i)];
        Q[q + K(i)] =
          q === 'n' || q === 'm'
            ? {
                ...元,
                criteria: Object.fromEntries(
                  Object.entries(元.criteria).filter(([c]) => 鍵たち.has(c) || !/^p/.test(c))
                ),
              }
            : 元;
      }
    return Q;
  };
  Object.assign(答え, await 聞く(二の問い(居, 居)));
  // 居 の外の人を候補から外して、左右の答えを読み直す（候補の確率を 居 の中だけで正規化する）
  const 内に寄せる = () => {
    const 居鍵 = new Set(居.map((i) => 'p' + K(i)));
    for (const i of 居)
      for (const q of ['n', 'm']) {
        const a = 答え[q + K(i)];
        if (!a || !a.元) a && (a.元 = a.probabilities);
        if (!a) continue;
        const 新 = {};
        let 和 = 0;
        for (const [c, v] of Object.entries(a.元 || {}))
          if (居鍵.has(c) || c === 'zowari' || c === 'zhajime') {
            新[c] = v;
            和 += v;
          }
        for (const c in 新) 新[c] = 和 > 0 ? 新[c] / 和 : 0;
        a.probabilities = 新;
      }
  };
  内に寄せる();
  let 鎖 = 並べる(つなぐ(居.map(K), 答え), 答え);
  // 2 か所とも場所の決まった 2 回引く人（1 か所目の鍵）。1 か所目には「2か所」の色を付けず、2 か所目に付ける
  const 置けた二か所 = new Set();

  const 札の様子 = () => {
    const 札人 = {};
    // 2 か所に置いた人の 2 か所目（別名）が見た札も数える
    const 見る人 = [...居.map(K), ...[...置けた二か所].map((k) => k + 二か所目)];
    for (const k of 見る人)
      for (const [b, v] of Object.entries((答え['f' + k] && 答え['f' + k].probabilities) || {}))
        if (/^b/.test(b) && v >= 0.5) (札人[b] = 札人[b] || []).push(k);
    const 札無 = 見る人.every(
      (k) =>
        Object.entries((答え['f' + k] && 答え['f' + k].probabilities) || {})
          .filter(([b]) => /^b/.test(b))
          .reduce((a, [, v]) => a + v, 0) < 0.5
    );
    return { 札人, 争: Object.entries(札人).filter(([, v]) => v.length > 1), 札無 };
  };
  const 色を見る = (a2) => {
    const 色 = new Set();
    const 理由 = {};
    const 足す = (k, r) => {
      色.add(k);
      理由[r] = (理由[r] || 0) + 1;
    };
    const { 争 } = 札の様子();
    for (const k of 居.map(K)) if (はい(答え, 'd' + k) >= 0.5 && !置けた二か所.has(k)) 足す(k, '2か所');
    for (const k of 置けた二か所) 足す(k + 二か所目, '2か所目');
    for (const [b, v] of 争) {
      const a = a2 && a2['s' + b];
      if (!(a && Number(a.confidence) >= 0.8)) for (const k of v) 足す(k, '札の取り合い');
    }
    for (const t of 鎖) {
      if (t.length === 1) 足す(t[0], '1人');
      if (P(答え, 'm' + t[0], 'zhajime') < 0.5) 足す(t[0], '先頭');
      const e = t[t.length - 1];
      if (P(答え, 'n' + e, 'zowari') < 0.5) 足す(e, '末尾');
      for (let n = 1; n < t.length; n++)
        if (
          Math.min(P(答え, 'n' + t[n - 1], 'p' + 本(t[n])), P(答え, 'm' + t[n], 'p' + 本(t[n - 1]))) < 0.3 &&
          !(a2 && はい(a2, `y${t[n - 1]}_${t[n]}`) >= 0.5)
        )
          足す(t[n], 'つなぎ');
    }
    const 知人 = [];
    const 食い違い = new Set();
    const 欄と食い違い = new Set();
    // 札の無い写真で、空きで分けた所の答えが迷っている人（12/19：札の無い板を崩した写真で、空きを多く見て立を分けすぎ、色なしで外れた）
    if (a2 && 札の様子().札無)
      for (const t of 鎖)
        for (let n = 1; n < t.length; n++) {
          const g = はい(a2, `g${t[n - 1]}_${t[n]}`);
          if (g >= 0.2 && g <= 0.8) 足す(t[n], '空き');
        }
    for (const i of 番たち) {
      const u = はい(答え, 'u' + K(i));
      const kk = はい(答え, 'k' + K(i));
      if (居.includes(i)) {
        if (u < 0.8) 足す(K(i), '写る');
        if (kk > 0.5) 足す(K(i), '欠席欄');
      } else if (u >= 0.2 && kk < 0.9) 知人.push(i);
      else if ((((答え['z' + K(i)] || {}).probabilities || {}).hikite || 0) >= 0.5 && kk < 0.9) {
        // 「写っている」と「どこに」の答えが食い違う人も知らせる（12/18：並びの真ん中の人が u 0.03・立ち順の中 0.58 で、色なしで抜けた）。
        // この人は確かめで「立ち順の中には無い」が 0.5 以上なら消す（12/19：0.95 だと正しい写真の色が 18→31 枚に増えた）
        知人.push(i);
        食い違い.add(i);
      } else if (u >= 0.2 && (((答え['z' + K(i)] || {}).probabilities || {}).hikite || 0) >= 0.5) {
        // 写っていて「欠席・遅刻の欄」と「立ち順の中」の答えが食い違う人（12/19：並びの最後の 2 人が 写る 0.99・欄 0.92・立ち順の中 0.87〜0.91 で、
        // 欄の人として知らせから外れ、名前も出ずに抜けた）。確かめの答えでは消さない
        知人.push(i);
        欄と食い違い.add(i);
      }
    }
    return { 色, 理由, 知人, 食い違い, 欄と食い違い };
  };
  const 立に分ける = (a2) => {
    const { 札人, 争, 札無 } = 札の様子();
    if (a2)
      for (const [b] of 争) {
        const a = a2['s' + b];
        if (a && Number(a.confidence) >= 0.8 && a.choice !== 'other')
          for (const k of 札人[b])
            if ('p' + k !== a.choice) {
              const p = 答え['f' + k].probabilities;
              p.hito = (p.hito || 0) + p[b];
              p[b] = 0;
            }
        // まだ決まらず、取り合う 2 人が並びで隣どうしなら、後ろ（札のすぐ左）の人のもの。前の人は札の右にいる
        //（12/25：a9e1df24 の「弐」の札の右の人と左の人が、2 人とも右どなりを札と答えた。
        // どちらの札かの問いは同じ写真でも 0.56 と 0.58 で入れ替わったので、0.8 に届かない答えは見ない）
        const 残 = 札人[b].filter((k) => 確(答え, 'f' + k, b) >= 0.5);
        const 並 = 鎖.flat();
        if (残.length === 2) {
          const [x, y] = 残.sort((k, l) => 並.indexOf(k) - 並.indexOf(l));
          if (並.indexOf(y) - 並.indexOf(x) === 1) {
            const p = 答え['f' + x].probabilities;
            p.hito = (p.hito || 0) + p[b];
            p[b] = 0;
          }
        }
      }
    const 列 = 鎖.flat();
    let 割 = 分ける(列, 答え);
    if (札無 && a2) {
      let n = 1;
      割 = 列.map((o, m) => {
        if (m && はい(a2, `g${列[m - 1]}_${o}`) >= 0.5) n++;
        return n;
      });
    }
    const 立たち = [];
    列.forEach((k, m) => {
      if (m === 0 || 割[m] !== 割[m - 1]) 立たち.push([]);
      立たち[立たち.length - 1].push(k);
    });
    return 立たち;
  };

  // 2 回目
  const 仮 = 色を見る(null);
  const 仮の立 = 立に分ける(null);
  const 読文 =
    '読み取った立ち順（右から左へ引く順。| は立の切れ目）：' +
    仮の立.map((t, n) => `${n + 1}立目 ${t.map((k) => 呼[番へ(k)]).join('、')}`).join(' | ');
  // 前後の人は、読んだ並びの順で書く（並びのつながりが切れていても、空きの向こうの人が右どなり。12/18：つながりで書くと「右は無し」と聞いてしまい、正しい写真の色が消えなかった）
  const 仮の列 = 仮の立.flat();
  const 隣 = (k) => {
    const m = 仮の列.indexOf(k);
    return [
      m > 0 ? 呼[番へ(仮の列[m - 1])] : 'なし',
      m >= 0 && m < 仮の列.length - 1 ? 呼[番へ(仮の列[m + 1])] : 'なし',
    ];
  };
  const Q2 = {};
  // 欄の中らしい人は端で拾わない（12/19：同じ高さの左端の「遅」の欄の 2 人を、並びの続きとして足した）
  const 外 = 番たち.filter((i) => !居.includes(i) && 欄の度(i) < 0.5);
  if (外.length) {
    const 候 = Object.fromEntries([
      ...外.map((i) => ['p' + K(i), 呼[i]]),
      ['zz', '名札は無い、または欠席・遅刻などの欄の名札（または上の名前の中にいない）'],
    ]);
    for (const t of 鎖)
      for (const [d, k] of [
        ['L', t[t.length - 1]],
        ['R', t[0]],
      ])
        Q2['e' + d + k] = {
          type: 'choice',
          instructions:
            前 +
            `「${呼[番へ(k)]}」の名札のすぐ${d === 'L' ? '左' : '右'}どなり（同じ横の並び。間に空きや立の番号の札があってもよい）にある名札は誰ですか。`,
          criteria: 候,
        };
  }
  for (const t of 鎖)
    for (let n = 1; n < t.length; n++) {
      const [x, y] = [t[n - 1], t[n]];
      if (Math.min(P(答え, 'n' + x, 'p' + y), P(答え, 'm' + y, 'p' + x)) < 0.5)
        Q2[`y${x}_${y}`] = {
          type: 'noul',
          instructions:
            前 +
            `「${呼[番へ(x)]}」の名札のすぐ左どなりにある名札は、「${呼[番へ(y)]}」の名札である（間に立の番号の札や空きがあってもよいが、ほかの人の名札は無い）。`,
        };
    }
  const 様 = 札の様子();
  for (const [b, v] of 様.争)
    Q2['s' + b] = {
      type: 'choice',
      instructions:
        前 + `${札の名[b]}の番号の札（見出し）を見てください。その札のすぐ左どなりにある名札は誰ですか。`,
      criteria: Object.fromEntries([...v.map((k) => ['p' + k, 呼[番へ(k)]]), ['other', 'どれでもない']]),
    };
  if (様.札無)
    for (const t of 鎖)
      for (let n = 1; n < t.length; n++)
        Q2[`g${t[n - 1]}_${t[n]}`] = {
          type: 'noul',
          instructions:
            前 +
            `「${呼[番へ(t[n - 1])]}」の名札と「${呼[番へ(t[n])]}」の名札の間は、名札 1 枚分くらい以上あいている（くっついていない）。`,
        };
  for (const k of 仮.色) {
    const [r, l] = 隣(k);
    Q2['c' + k] = {
      type: 'noul',
      instructions:
        前 +
        読文 +
        `。写真では「${呼[番へ(k)]}」の名札のすぐ右どなりの名札は「${r}」、すぐ左どなりの名札は「${l}」である（「なし」はその側にほかの人の名札が無い。間に立の札や空きがあってもよい）。`,
    };
  }
  // 同じ名前が 2 か所にある人（2 回引く人）は、引く順で先にあるほう（a）と後にあるほう（b）に分けて、
  // それぞれの左右どなり・何番目の立・右どなりの物を聞く（12/21 本人「2 回引く」「2 か所とも自動で入れる」。8e7a5773・d8c1ffe4）
  const 二か所の人 = 居.map(K).filter((k) => はい(答え, 'd' + k) >= 0.5);
  for (const k of 二か所の人) {
    const 候 = Object.fromEntries(
      居
        .map(K)
        .filter((j) => j !== k)
        .map((j) => ['p' + j, 呼[番へ(j)]])
    );
    for (const [o, どちら] of [
      ['a', '引く順で先にある（右側、または上の段の）'],
      ['b', '引く順で後にある（左側、または下の段の）'],
    ]) {
      const 頭 =
        前 + `「${呼[番へ(k)]}」の名前は写真の 2 か所に書いてある。${どちら}ほうの「${呼[番へ(k)]}」の、`;
      Q2[`o${o}R${k}`] = {
        type: 'choice',
        instructions: 頭 + `すぐ右どなりに書いてある名前は誰ですか${並びの説明}。`,
        criteria: { ...候, zhajime: '右側に名前は無い（この横の並びの右端）' },
      };
      Q2[`o${o}L${k}`] = {
        type: 'choice',
        instructions: 頭 + `すぐ左どなりに書いてある名前は誰ですか${並びの説明}。`,
        criteria: { ...候, zowari: '左側に名前は無い（この横の並びの左端）' },
      };
      Q2[`o${o}T${k}`] = {
        ...Q1b['t' + k],
        instructions:
          頭 +
          '何番目の立にありますか。立の番号の札や見出し（壱・弐・参、一・二・三、前立・後立など）は、その立の右端にあります。',
      };
      Q2[`o${o}F${k}`] = { ...Q1b['f' + k], instructions: 頭 + 'すぐ右どなりにあるものは何ですか。' };
    }
  }
  for (const i of 仮.知人)
    Q2['x' + K(i)] = {
      type: 'noul',
      instructions:
        前 +
        読文 +
        `。「${呼[i]}」の名札または名前は、この写真の立ち順の中には無い（写っていない、または欠席などの欄にある）。`,
    };
  const a2 = Object.keys(Q2).length ? await 聞く(Q2) : {};

  // 端で拾った人を足して並びを作り直す。拾えたら、新しい端でもう一度だけ拾う（最大 3 回。12/18：1 回だけだと最後の 3 人が抜けた）
  const 端の問い = () => {
    const 外2 = 番たち.filter((i) => !居.includes(i) && 欄の度(i) < 0.5);
    if (!外2.length) return {};
    const 候 = Object.fromEntries([
      ...外2.map((i) => ['p' + K(i), 呼[i]]),
      ['zz', '名札は無い、または欠席・遅刻などの欄の名札（または上の名前の中にいない）'],
    ]);
    const Q = {};
    for (const t of 鎖)
      for (const [d, k] of [
        ['L', t[t.length - 1]],
        ['R', t[0]],
      ])
        Q['e' + d + k] = {
          type: 'choice',
          instructions:
            前 +
            `「${呼[番へ(k)]}」の名札のすぐ${d === 'L' ? '左' : '右'}どなり（同じ横の並び。間に空きや立の番号の札があってもよい）にある名札は誰ですか。`,
          criteria: 候,
        };
    return Q;
  };
  let 弱い拾い = 0;
  // 弱く拾った人（名簿の番）。並びには入れないが、画面の「写っているかもしれない部員」に出す
  const 弱い人 = new Set();
  const 拾う = (答) => {
    const 足し = [];
    for (const [q, a] of Object.entries(答))
      if (/^e/.test(q) && a && a.choice && a.choice !== 'zz') {
        const j = 番へ(Number(a.choice.slice(1)));
        if (居.includes(j) || 足し.includes(j)) continue;
        if (Number(a.confidence) >= 0.7) 足し.push(j);
        else if (Number(a.confidence) >= 0.3) {
          弱い拾い++;
          弱い人.add(j);
        }
      }
    return 足し;
  };
  let 足し = 拾う(a2);
  let 足した = false;
  for (let 回 = 0; 足し.length && 回 < 3; 回++) {
    足した = true;
    居 = [...居, ...足し];
    // 足した人の左右を聞き、ほかの人の左右も足した人を候補に入れて聞き直す。新しい端の拾い直しも一緒に聞く
    for (const q of Object.keys(答え)) if (答え[q] && 答え[q].元) 答え[q].probabilities = 答え[q].元;
    const 新答 = await 聞く({ ...二の問い(居, 居), ...(回 < 2 ? 端の問い() : {}) });
    for (const [q, a] of Object.entries(新答)) if (!/^e/.test(q)) 答え[q] = a;
    for (const q of Object.keys(答え)) if (答え[q] && 答え[q].元) delete 答え[q].元;
    内に寄せる();
    鎖 = 並べる(つなぐ(居.map(K), 答え), 答え);
    足し = 回 < 2 ? 拾う(新答) : [];
  }
  // 並びのまんなかの抜けと、隣どうしの入れ替わりを、となりどうしかの問いで直す（12/25 本人「完璧にして」。d8c1ffe4・8e7a5773）。
  // 正しい写真の隣どうし 297 組で測ると、間違って入れ替える組・いない人を入れる組は 0（いない人の答えは全部 0.5 未満、
  // 本当の隣どうしが 0.1 未満になった組も 0）。聞けなければ今までの並びのまま
  const 直した人 = new Set();
  if (!足した) {
    const 二 = (x) => はい(答え, 'd' + x) >= 0.5;
    const となりの問い = (x, y) => ({
      type: 'noul',
      instructions:
        前 +
        `「${呼[番へ(x)]}」の名札のすぐ左どなりにある名札は、「${呼[番へ(y)]}」の名札である（間に立の番号の札や空きがあってもよいが、ほかの人の名札は無い）。`,
    });
    const Q3 = {};
    const 間たち = [];
    const 組たち = [];
    const 候補 = 番たち
      .filter((i) => !居.includes(i) && 欄の度(i) < 0.5 && P(答え, 'z' + K(i), 'hikite') >= 0.3)
      .map(K);
    const 違う = (k) => a2['c' + k] && はい(a2, 'c' + k) < 0.5;
    for (const t of 鎖)
      for (let n = 1; n < t.length; n++) {
        const [x, y] = [t[n - 1], t[n]];
        if (二(x) || 二(y)) continue;
        if (a2[`y${x}_${y}`] && はい(a2, `y${x}_${y}`) < 0.1) {
          if (!候補.length) continue;
          間たち.push([x, y]);
          for (const e of 候補) {
            Q3[`w${x}_${e}`] = となりの問い(x, e);
            Q3[`w${e}_${y}`] = となりの問い(e, y);
          }
        } else if (違う(x) || 違う(y)) {
          const [p, q] = [t[n - 2], t[n + 1]];
          組たち.push([p, x, y, q]);
          for (const [a, b] of [
            [p, x],
            [x, y],
            [y, q],
            [p, y],
            [y, x],
            [x, q],
          ])
            if (a !== undefined && b !== undefined) Q3[`w${a}_${b}`] = となりの問い(a, b);
          const [小, 大] = [x, y].sort((a, b) => a - b);
          Q3[`h${x}_${y}`] = {
            type: 'choice',
            instructions:
              前 +
              `「${呼[番へ(小)]}」の名札と「${呼[番へ(大)]}」の名札は、となりどうしに並んでいます。右側にあるのはどちらですか。`,
            criteria: { ['p' + 小]: 呼[番へ(小)], ['p' + 大]: 呼[番へ(大)] },
          };
        }
      }
    let a3 = null;
    if (Object.keys(Q3).length)
      try {
        a3 = await 聞く(Q3);
      } catch {
        // 今までの並びのまま
      }
    if (a3) {
      for (const [x, y] of 間たち) {
        const 点 = 候補
          .filter((e) => !居.includes(番へ(e)))
          .map((e) => [e, Math.max(はい(a3, `w${x}_${e}`), はい(a3, `w${e}_${y}`))])
          .sort((a, b) => b[1] - a[1]);
        if (!点.length || 点[0][1] < 0.8 || (点[1] && 点[1][1] >= 0.5)) continue;
        const [e] = 点[0];
        居 = [...居, 番へ(e)];
        鎖 = 鎖.map((t) => t.flatMap((k) => (k === y && t.includes(x) ? [e, y] : [k])));
        // 立は、左右の人と同じにする（右どなりは人・立は右の人の答え）
        答え['f' + e] = { probabilities: { hito: 1 } };
        答え['t' + e] = 答え['t' + x];
        直した人.add(e);
      }
      const 和 = (組) =>
        組
          .filter(([a, b]) => a !== undefined && b !== undefined)
          .reduce((v, [a, b]) => v + Math.log(はい(a3, `w${a}_${b}`) + 0.02), 0);
      for (const [p, x, y, q] of 組たち) {
        if (直した人.has(x) || 直した人.has(y)) continue;
        if (P(a3, `h${x}_${y}`, 'p' + y) < 0.8) continue;
        const 今の = 和([
          [p, x],
          [x, y],
          [y, q],
        ]);
        const 逆の = 和([
          [p, y],
          [y, x],
          [x, q],
        ]);
        if (逆の <= 今の) continue;
        鎖 = 鎖.map((t) => t.map((k) => (k === x ? y : k === y ? x : k)));
        直した人.add(x);
        直した人.add(y);
      }
    }
  }
  // 2 か所の人の場所を、候補ごとに「はい・いいえ」で確かめる（4 回目の頼み。2 か所の人がいる写真だけ）。
  // 手書きの名前の左右どなりは、選ぶ形の問いでは外れやすい（12/21 本人「精度を上げる」。8e7a5773・d8c1ffe4）。
  // 候補は、左右どなりの答えの上位 3 人・今の 1 か所のとなり・並びの両端の人。手書きは並びの端に書き足されやすい
  const 場所の点 = {};
  // 2 か所の人の位置（段ごとの 3％ 刻みと、そのまわりの 1％ 刻み。src/ocr/tachijunIchi.js）。
  // 聞けなかったときは null（下の場所の確かめの答えで置く）
  let 位置の答え = null;
  const 位置を聞く = async () => {
    try {
      const 誰たち = 二か所の人.map(番へ);
      const 粗 = await 聞く(おおよその問い(呼, 居, 誰たち));
      const 段たち = 段を見つける(粗, 居, 誰たち);
      if (!段たち.length) return null;
      const 段の答え = await 聞く({ ...段の問い(段たち, 呼, 誰たち), ...近い人の問い(粗, 段たち, 呼) });
      const 所 = Object.fromEntries(誰たち.map((i) => [i, 所を見つける(段の答え, 段たち, i)]));
      // 同じ横の位置で 2 つの段に「ある」と答えたときだけ、どちらの段かを聞く
      const Q段 = Object.assign({}, ...誰たち.map((i) => 段を決める問い(所[i], 段たち, 呼, i)));
      const 段の決め = Object.keys(Q段).length ? await 聞く(Q段) : {};
      const 二か所 = Object.fromEntries(
        誰たち.map((i) => [i, 所[i].length === 2 ? 所[i] : 段を決める(所[i], 段の決め, i)])
      );
      const Q5 = 細かい問い(粗, 段たち, 二か所, 呼, 誰たち);
      return Object.keys(Q5).length
        ? { 粗, 段たち, 二か所, 細: await 聞く(Q5), 並び: 段の並び(粗, 段たち, 段の答え, 二か所) }
        : null;
    } catch {
      return null;
    }
  };
  if (二か所の人.length) {
    const Q4 = {};
    for (const k of 二か所の人) {
      const 候 = new Set();
      for (const o of ['a', 'b'])
        for (const Q of ['R', 'L'])
          Object.entries((a2[`o${o}${Q}${k}`] && a2[`o${o}${Q}${k}`].probabilities) || {})
            .filter(([c]) => /^p/.test(c))
            .sort((x, y) => y[1] - x[1])
            .slice(0, 3)
            .forEach(([c]) => 候.add(Number(c.slice(1))));
      for (const t of 鎖) {
        const m = t.indexOf(k);
        if (m > 0) 候.add(t[m - 1]);
        if (m >= 0 && m < t.length - 1) 候.add(t[m + 1]);
        候.add(t[0]);
        候.add(t[t.length - 1]);
      }
      候.delete(k);
      for (const x of 候)
        for (const [d, 向] of [
          ['L', '左'],
          ['R', '右'],
        ])
          Q4[`v${d}${k}_${x}`] = {
            type: 'noul',
            instructions:
              前 +
              `「${呼[番へ(x)]}」の名前のすぐ${向}どなり（同じ横の並び。間に空きや立の番号の札があってもよいが、ほかの人の名前は無い）に、「${呼[番へ(k)]}」の名前（名札でも手書きでもよい）が書いてある。`,
          };
    }
    // 位置も同時に聞く。位置で 2 か所が決まればそれを使い、決まらなければ Q4 の答えで置く
    let a4;
    [a4, 位置の答え] = await Promise.all([聞く(Q4), 位置を聞く()]);
    for (const [q, a] of Object.entries(a4)) {
      const m = q.match(/^v([LR])(\d+)_(\d+)$/);
      if (m) (場所の点[m[2]] = 場所の点[m[2]] || []).push({ 向: m[1], 人: Number(m[3]), 点: はい(a4, q) });
    }
  }
  // 位置の答えがそろった写真は、ほかの人の並びも位置で決め直す（段の中は右から左。段の順は、立の番号がはっきり違えば番号の順、
  // 差が無ければ今の並びで先に出る順）。2 か所の人は、下で位置の所に置く
  if (位置の答え) {
    const { 粗, 段たち, 二か所, 細 } = 位置の答え;
    const ほか = 居.filter((i) => !二か所の人.includes(K(i)));
    const 前の列 = 鎖.flat().filter((k) => !二か所の人.includes(k));
    const 立の番 = (t) =>
      Object.entries((答え['t' + K(t[0])] && 答え['t' + K(t[0])].probabilities) || {}).reduce(
        (a, [c, p]) => a + Number(c.slice(1)) * p,
        0
      );
    const 先頭 = (t) => Math.min(...t.map((i) => 前の列.indexOf(K(i))));
    const 新 = 位置の答え.並び
      .map((t) => [...t])
      .sort((a, b) => {
        const 差 = 立の番(a) - 立の番(b);
        return Math.abs(差) >= 0.5 ? 差 : 先頭(a) - 先頭(b);
      });
    const 置ける = 二か所の人.every((k) =>
      位置で置く(二か所[番へ(k)], 細, 番へ(k), 逆向きを切る(新, 粗, 段たち))
    );
    if (置ける && ほか.every((i) => 新.some((t) => t.includes(i)))) {
      鎖 = 新.map((t) => t.map(K));
      const 後の列 = 鎖.flat();
      for (const k of 後の列) {
        const [m, n] = [前の列.indexOf(k), 後の列.indexOf(k)];
        if (前の列[m - 1] !== 後の列[n - 1] || 前の列[m + 1] !== 後の列[n + 1]) 直した人.add(k);
      }
    }
  }
  // 2 か所の人を、2 か所それぞれの場所に置く。足すほうは 別名（k + 二か所目）で並びに入れ、答え（左右・立・右どなりの物）も別名で持つ。
  // 手書きの名前の左右どなりは、左右とも同じ人と答えるなど食い違いやすい（12/21：8e7a5773・d8c1ffe4）。食い違う場所の答えは使わず、
  // 左どなりを先に使う。2 か所とも決まれば入れ直し、片方だけ決まれば、今の 1 か所を残して、決まったほうの場所に足す
  for (const k of 二か所の人) {
    const 別 = k + 二か所目;
    // 位置で 2 か所が決まれば、そこに置く（12/25）
    const 位置の = 位置の答え
      ? 位置で置く(
          位置の答え.二か所[番へ(k)],
          位置の答え.細,
          番へ(k),
          逆向きを切る(
            鎖.map((t) => t.map((x) => (x >= 二か所目 ? x : 番へ(x)))),
            位置の答え.粗,
            位置の答え.段たち
          )
        )
      : null;
    if (位置の) {
      const 選 = (c) => ({ choice: c, confidence: 1, probabilities: { [c]: 1 } });
      // 右どなりの物は、位置で見つけた立の札で決める。立の番号はとなりの人に合わせる
      const 仮 = [k, 別];
      鎖 = 位置の.鎖.map((t) => t.map((x) => (x < 0 ? 仮[-1 - x] : x >= 二か所目 ? x : K(x))));
      for (const t of 鎖)
        for (const [m, x] of t.entries()) {
          const n = 仮.indexOf(x);
          if (n < 0) continue;
          const { 札 } = 位置の.所[n];
          const [前人, 次人] = [t[m - 1], t[m + 1]];
          答え['f' + x] = 選(札 ? 'b' + Math.min(札, 6) : 'hito');
          // 札があれば次の人（同じ立の 2 人目）、無ければ前の人の立に合わせる。札の数字は使わない（四の札だけの写真もある）
          const 同じ立 = 札 ? [次人, 前人] : [前人, 次人];
          答え['t' + x] = 答え['t' + 同じ立.find((y) => y !== undefined)] || { probabilities: {} };
          答え['m' + x] = 選(前人 === undefined ? 'zhajime' : 'p' + 本(前人));
          答え['n' + x] = 選(次人 === undefined ? 'zowari' : 'p' + 本(次人));
          // 立の札はこの名前の右にあるので、次の人の「右どなりは札」という答えは使わない
          if (札 && 次人 !== undefined) 答え['f' + 次人] = 選('hito');
          // 同じ札を右どなりと答えたほかの人からは外す（札の取り合いの答えは、2 か所のどちらかを区別していない）
          if (札)
            for (const y of [...居.map(K), k, 別]) {
              const f = y !== x && 答え['f' + y] && 答え['f' + y].probabilities;
              if (!f || !f['b' + 札]) continue;
              答え['f' + y] = { probabilities: { ...f, hito: (f.hito || 0) + f['b' + 札], ['b' + 札]: 0 } };
            }
        }
      // 切れた並びの順：同じ段なら右から。段が違えば、立の番号がはっきり違うとき（0.5 以上）だけ番号の順、
      // 差が無ければ元の並びの順のまま（札の無い写真では「何番目の立か」の答えはあてにならない）
      const 番 = (t) =>
        Object.entries((答え['t' + t[0]] && 答え['t' + t[0]].probabilities) || {}).reduce(
          (a, [c, p]) => a + Number(c.slice(1)) * p,
          0
        );
      // 並びの頭（2 回引く人なら、その次の人）のおおよその位置
      const 頭の所 = (t) => {
        const x = t.find((y) => !仮.includes(y) && y < 二か所目);
        if (x === undefined) return null;
        const 所 = おおよその位置(位置の答え.粗, 番へ(x));
        return 所 && { ...所, 段: 位置の答え.段たち.findIndex((d) => d.人たち.includes(番へ(x))) };
      };
      const 先に来る = (t, u) => {
        const [a, b] = [頭の所(t), 頭の所(u)];
        if (a && b && a.段 === b.段) return a.x > b.x;
        return 番(u) - 番(t) >= 0.5;
      };
      const 順 = [];
      for (const t of 鎖) {
        const 先 = 順.findIndex((u) => 先に来る(t, u));
        順.splice(先 < 0 ? 順.length : 先, 0, t);
      }
      鎖 = 順;
      // 立の札が無い写真の切れ目：まだ聞いていないとなりどうし（置いた人のまわり）は、位置のあきで決める
      const 位置の番 = (x) => (仮.includes(x) ? -1 - 仮.indexOf(x) : x >= 二か所目 ? x : 番へ(x));
      const 入替 = {};
      const 新列 = 鎖.flat();
      for (let m = 1; m < 新列.length; m++) {
        const [右, 左] = [新列[m - 1], 新列[m]];
        if (a2[`g${右}_${左}`] && !仮.includes(右) && !仮.includes(左)) continue;
        const 空 = 位置の.空いている(位置の番(右), 位置の番(左));
        if (空 !== null) 入替[m] = 空;
      }
      // 1 か所目は引く順で先のほう。2 か所目（別名）に色を付ける
      const 列 = 鎖.flat();
      if (列.indexOf(k) > 列.indexOf(別)) {
        鎖 = 鎖.map((t) => t.map((x) => (x === k ? 別 : x === 別 ? k : x)));
        for (const q of ['f', 't', 'm', 'n']) [答え[q + k], 答え[q + 別]] = [答え[q + 別], 答え[q + k]];
      }
      const 決めた列 = 鎖.flat();
      for (const [m, 空] of Object.entries(入替))
        a2[`g${決めた列[m - 1]}_${決めた列[m]}`] = { noul: 空 ? 0.95 : 0.05 };
      置けた二か所.add(k);
      continue;
    }
    // 位置で並べ直したあとで置けなかった（ふつうは起きない）ときも、名前は落とさない
    if (!鎖.some((t) => t.includes(k))) 鎖 = [...鎖, [k]];
    // 確かめの答えで、点の高い 2 か所（0.5 以上）が見つかれば、そこに置く
    {
      const 新 = 鎖.map((t) => t.filter((x) => x !== k)).filter((t) => t.length);
      const 点 = new Map();
      for (const v of 場所の点[k] || []) {
        if (v.点 < 0.5) continue;
        for (const [ti, t] of 新.entries()) {
          const xi = t.indexOf(v.人);
          if (xi < 0) continue;
          const 鍵 = ti + ':' + (v.向 === 'L' ? xi + 1 : xi);
          点.set(鍵, Math.max(点.get(鍵) || 0, v.点));
        }
      }
      const 上 = [...点.entries()].sort((x, y) => y[1] - x[1]).slice(0, 2);
      if (上.length === 2) {
        const 所 = 上.map(([鍵]) => 鍵.split(':').map(Number)).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        // 後ろから入れる（前を入れると後ろの番号がずれる）。先のほうが 1 か所目（k）、後のほうが 2 か所目（別）
        新[所[1][0]].splice(所[1][1], 0, 別);
        新[所[0][0]].splice(所[0][1], 0, k);
        // 立と右どなりの物の答えは、その場所のとなりと合う問い（先・後）の答えを使う。合わなければ札は無いとみる
        const 列 = 新.flat();
        for (const x of [k, 別]) {
          const m = 列.indexOf(x);
          const 前人 = 列[m - 1],
            次人 = 列[m + 1];
          const 合う = ['a', 'b'].find((o) => {
            const R = a2[`o${o}R${k}`],
              L = a2[`o${o}L${k}`];
            return (R && R.choice === 'p' + 前人) || (L && L.choice === 'p' + 次人);
          });
          if (合う && a2[`o${合う}T${k}`]) 答え['t' + x] = a2[`o${合う}T${k}`];
          答え['f' + x] = 合う && a2[`o${合う}F${k}`] ? a2[`o${合う}F${k}`] : { probabilities: { hito: 1 } };
          for (const [q, n] of [
            ['m', 前人],
            ['n', 次人],
          ])
            答え[q + x] = {
              choice: n === undefined ? (q === 'm' ? 'zhajime' : 'zowari') : 'p' + 本(n),
              confidence: 1,
              probabilities: { [n === undefined ? (q === 'm' ? 'zhajime' : 'zowari') : 'p' + 本(n)]: 1 },
            };
        }
        鎖 = 新;
        const 列2 = 鎖.flat();
        for (const x of [k, 別]) {
          const m = 列2.indexOf(x);
          const 札 = Object.entries((答え['f' + x] && 答え['f' + x].probabilities) || {}).find(
            ([b, v]) => /^b/.test(b) && v >= 0.5
          );
          if (m >= 0 && 札 && m + 1 < 列2.length && 確(答え, 'f' + 列2[m + 1], 札[0]) >= 0.5)
            答え['f' + x] = { probabilities: { hito: 1 } };
        }
        置けた二か所.add(k);
        continue;
      }
    }
    const 場 = {};
    for (const o of ['a', 'b']) {
      const 人 = (a) =>
        a && Number(a.confidence) >= 0.5 && /^p/.test(a.choice) ? Number(a.choice.slice(1)) : null;
      const 右人 = 人(a2[`o${o}R${k}`]);
      const 左人 = 人(a2[`o${o}L${k}`]);
      場[o] = { o, 右人, 左人, 確か: (右人 !== null || 左人 !== null) && 右人 !== 左人 };
    }
    // 並びの中で、その場所（左どなりの前・右どなりの後）が何番目か。無ければ null
    const 位置 = (鎖, s) => {
      for (const [ti, t] of 鎖.entries()) {
        const 左の位 = s.左人 !== null ? t.indexOf(s.左人) : -1;
        if (左の位 >= 0) return [ti, 左の位];
        const 右の位 = s.右人 !== null ? t.indexOf(s.右人) : -1;
        if (右の位 >= 0) return [ti, 右の位 + 1];
      }
      return null;
    };
    const 答えを移す = (o, 鍵) => {
      for (const [q, Q] of [
        ['m', 'R'],
        ['n', 'L'],
        ['t', 'T'],
        ['f', 'F'],
      ])
        if (a2[`o${o}${Q}${k}`]) 答え[q + 鍵] = a2[`o${o}${Q}${k}`];
    };
    if (場.a.確か && 場.b.確か) {
      const 新 = 鎖.map((t) => t.filter((x) => x !== k)).filter((t) => t.length);
      const pa = 位置(新, 場.a);
      if (!pa) continue;
      新[pa[0]].splice(pa[1], 0, k);
      const pb = 位置(新, 場.b);
      if (!pb || (pb[0] === pa[0] && Math.abs(pb[1] - pa[1]) <= 1 && 新[pb[0]][pb[1]] === k)) continue;
      新[pb[0]].splice(pb[1], 0, 別);
      答えを移す('a', k);
      答えを移す('b', 別);
      鎖 = 新;
    } else if (場.a.確か || 場.b.確か) {
      const 決 = 場.a.確か ? 場.a : 場.b;
      const 新 = 鎖.map((t) => [...t]);
      const p = 位置(新, 決);
      if (!p) continue;
      // 決まった場所が今の 1 か所のとなりなら、今の 1 か所がその場所（もう 1 か所は分からない）
      if (新[p[0]][p[1]] === k || 新[p[0]][p[1] - 1] === k) continue;
      新[p[0]].splice(p[1], 0, 別);
      答えを移す(決.o, 別);
      // 残した 1 か所の、立と右どなりの物の答えは、もう片方の答えにする（1 か所目の問いはどちらの場所の答えか分からない）
      const 他 = 決.o === 'a' ? 'b' : 'a';
      for (const [q, Q] of [
        ['t', 'T'],
        ['f', 'F'],
      ])
        if (a2[`o${他}${Q}${k}`]) 答え[q + k] = a2[`o${他}${Q}${k}`];
      鎖 = 新;
    } else continue;
    // 手書きの名前が立の札の右にあると、札を「右どなりの物」と答えやすい。並びで次の人が同じ札を答えていたら、札の答えは次の人に任せる
    const 列 = 鎖.flat();
    for (const x of [k, 別]) {
      const m = 列.indexOf(x);
      const 札 = Object.entries((答え['f' + x] && 答え['f' + x].probabilities) || {}).find(
        ([b, v]) => /^b/.test(b) && v >= 0.5
      );
      if (m < 0 || !札 || m + 1 >= 列.length) continue;
      if (確(答え, 'f' + 列[m + 1], 札[0]) >= 0.5) 答え['f' + x] = { probabilities: { hito: 1 } };
    }
    置けた二か所.add(k);
  }
  // 並びの端の人で、写っているとほぼ答えておらず、確かめの問いでも強く否定された人は外す（写っているかもしれない部員には名前が出る）。
  // 12/22：b9dc17f2（写る 0.14・立ち順の中 0.92・確かめ 0.03）で、写真にいない人が先頭に入った。
  // 保存した 297 回・5,816 人で、この決まりで外れる写っている人は 0（写るの低い本物は確かめが 0.69 以上）
  if (!足した)
    for (;;) {
      const 列 = 鎖.flat();
      const 外す = [列[0], 列[列.length - 1]].find(
        (k) =>
          k !== undefined &&
          k < 二か所目 &&
          !二か所の人.includes(k) &&
          a2['c' + k] &&
          はい(a2, 'c' + k) <= 0.1 &&
          はい(答え, 'u' + k) < 0.3
      );
      if (外す === undefined || 列.length <= 2) break;
      鎖 = 鎖.map((t) => t.filter((k) => k !== 外す)).filter((t) => t.length);
      居 = 居.filter((i) => K(i) !== 外す);
      弱い人.add(番へ(外す));
    }
  const 立 = 立に分ける(a2);
  const 終 = 色を見る(a2);
  // 写っているかもしれないのに並びに入らなかった人（名簿の番）。画面に名前を出す
  //（12/19：知らせを画面に出しておらず、149 枚の外れ 5 枚が画面では何も出ない外れだった）
  const 抜けかも = new Set(終.知人);
  if (!足した) {
    // 2 か所に書いてあるのに 2 か所目を置けなかった人の色は、確かめの答えでも消さない（12/21：d8c1ffe4 の 2 回引く人が、色なしで 1 回だけになった）
    for (const k of [...終.色])
      if (はい(a2, 'c' + k) >= 0.95 && !(二か所の人.includes(k) && !置けた二か所.has(k))) 終.色.delete(k);
    // 欄の中だと言い切れていない人（欄の答え 0.8 未満）は、確かめの答えで知らせを消さない（12/19：石塚が「遅」の欄の下の離れた所にいて、
    // 欄 0.61 なのに確かめ 0.96 で知らせが消え、色なしの外れになった）
    for (const i of 終.知人)
      if (
        !終.欄と食い違い.has(i) &&
        はい(a2, 'k' + K(i)) >= 0.8 &&
        はい(a2, 'x' + K(i)) >= (終.食い違い.has(i) ? 0.5 : 0.95)
      )
        抜けかも.delete(i);
    // 並びを直した人は、確かめの答えが直す前の並びのものなので、色を残して見てもらう
    for (const k of 直した人) 終.色.add(k);
  }
  for (const i of 弱い人) if (!居.includes(i)) 抜けかも.add(i);
  // 知らせの数は、画面に名前を出す人の数（知らせがあるのに画面に何も出ない、を無くす）
  const 抜けの知らせ = 抜けかも.size;
  return {
    // 二か所 … 2 か所に書いてあると読めたのに、1 か所しか置けなかった人（確かめの画面で「もう 1 か所に入れる」を出す）
    立たち: 立.map((t) =>
      t.map((k) => ({
        名簿の番: 番へ(本(k)),
        色: 終.色.has(k),
        ...(二か所の人.includes(k) && !置けた二か所.has(k) ? { 二か所: true } : {}),
      }))
    ),
    形: 形の答え,
    秒: Math.round((今() - 始め) / 100) / 10,
    回数,
    各回,
    抜けの知らせ,
    抜けかもの番: [...抜けかも],
    理由: 終.理由,
    色の数: 終.色.size,
  };
}

/** 立ち順 1 枚で、中継の順番待ちを待ってよい合計（ミリ秒）。超えたら今の読み方へ */
const 順番を待つ上限 = 90000;

module.exports = { 順番を待つ上限, 立ち順を読む, 立ち順を読む2, 呼び名を作る, つなぐ, 並べる, 分ける, 名字 };
