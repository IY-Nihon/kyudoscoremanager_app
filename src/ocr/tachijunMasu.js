'use strict';
/**
 * 立ち順の写真で、2 回引く人（同じ名前が 2 か所にある人）の場所を、Gemini Decision 2 に位置で聞いて決める
 * （2026-12-25 本人「ディスカッション２でやるんじゃなく？」）。
 *
 * 左右どなりを聞くだけだと、手書きで書き足した名前の場所を取り違える（2 枚×5 通りで 4/10）。
 * 1 回目：写真を縦横のマスに区切り、2 回引く人の名前のあるマスを はい・いいえ で、ほかの人と立の札のおおよその位置を選ぶ形で聞く。
 * 2 回目：見つけた 2 か所のまわりだけ、1％ 刻みで横の位置を聞く。
 * 端末は、今の並びのどのすき間に入れると位置のずれがいちばん小さいかで置く。決め切れなければ null（今までの決め方で置く）。
 * 呼ぶのは「2 か所にある」と読めた写真だけ（src/ocr/tachijunDecision.js）。
 */

const 横のマス = 12;
const 縦のマス = 6;
const 前 = '弓道の立ち順の写真。';
const 札の字 = ['壱', '弐', '参', '四', '五', '六'];
const 漢数字 = ['一', '二', '三', '四', '五', '六'];
const 横の選択 = Object.fromEntries(
  [...Array(20).keys()].map((c) => ['x' + (c + 10), `左から ${c * 5}〜${c * 5 + 5}％ の所`])
);
const 縦の選択 = Object.fromEntries(
  [...Array(10).keys()].map((r) => ['y' + (r + 10), `上から ${r * 10}〜${r * 10 + 10}％ の所`])
);
const 横を聞く = '写真の横幅のどこにありますか（写真の左端が 0％、右端が 100％）。';
const 縦を聞く = '写真の高さのどこにありますか（写真の上端が 0％、下端が 100％）。';
const 札の呼び名 = (n) =>
  札の字[n - 1] === 漢数字[n - 1]
    ? `「${札の字[n - 1]}」`
    : `「${札の字[n - 1]}」（または「${漢数字[n - 1]}」）`;

/** 選ぶ形の答えの、確からしさで重みを付けた平均（％）。答えが無ければ null */
function 平均(答え, 幅, 始め = 10) {
  let 和 = 0;
  let 計 = 0;
  for (const [c, p] of Object.entries((答え && 答え.probabilities) || {})) {
    if (!/^[xy]\d+$/.test(c)) continue;
    和 += p;
    計 += (Number(c.slice(1)) - 始め + 0.5) * 幅 * p;
  }
  return 和 >= 0.5 ? 計 / 和 : null;
}

/** 1 回目の答えから、その人（名簿の番）のおおよその位置（％）。分からなければ null */
function おおよその位置(答え, i) {
  const x = 平均(答え[`X${i}`], 5);
  const y = 平均(答え[`Y${i}`], 10);
  return x === null || y === null ? null : { x, y };
}

/** 1 回目の問い。誰たち＝2 回引く人の名簿の番、居＝立ち順の中の人の名簿の番 */
function マスの問い(呼, 居, 誰たち) {
  const Q = {};
  for (const i of 居) {
    if (誰たち.includes(i)) continue;
    const 頭 = 前 + `「${呼[i]}」の名前の中心は、`;
    Q[`X${i}`] = { type: 'choice', instructions: 頭 + 横を聞く, criteria: 横の選択 };
    Q[`Y${i}`] = { type: 'choice', instructions: 頭 + 縦を聞く, criteria: 縦の選択 };
  }
  for (let n = 1; n <= 6; n++) {
    const 名 = `${n} 番目の立の番号の札や見出し${札の呼び名(n)}`;
    Q[`U_${n}`] = { type: 'noul', instructions: 前 + `${名}が、写真に写っている。` };
    Q[`X_${n}`] = { type: 'choice', instructions: 前 + `${名}の中心は、` + 横を聞く, criteria: 横の選択 };
    Q[`Y_${n}`] = { type: 'choice', instructions: 前 + `${名}の中心は、` + 縦を聞く, criteria: 縦の選択 };
  }
  const 分 = (n, 全) => Math.round((n / 全) * 100);
  for (const i of 誰たち)
    for (let c = 0; c < 横のマス; c++)
      for (let r = 0; r < 縦のマス; r++)
        Q[`M${i}_${c}_${r}`] = {
          type: 'noul',
          instructions:
            前 +
            `写真を横に ${横のマス} 等分・縦に ${縦のマス} 等分したマスのうち、左から ${c + 1} 番目・上から ${r + 1} 番目のマス` +
            `（左から ${分(c, 横のマス)}〜${分(c + 1, 横のマス)}％・上から ${分(r, 縦のマス)}〜${分(r + 1, 縦のマス)}％）の中に、` +
            `「${呼[i]}」の名前（名札でも手書きでも）の中心がある。`,
        };
  return Q;
}

/** 名前のあるマスを、となりあうものどうしまとめる（1 つのまとまりが 1 か所） */
function かたまり(答え, 誰) {
  const 残 = new Map();
  for (let c = 0; c < 横のマス; c++)
    for (let r = 0; r < 縦のマス; r++) {
      const a = 答え[`M${誰}_${c}_${r}`];
      const p = Number(a && a.noul) || 0;
      if (p >= 0.5) 残.set(c + ',' + r, { c, r, p });
    }
  const 出 = [];
  while (残.size) {
    const 始 = 残.values().next().value;
    残.delete(始.c + ',' + 始.r);
    const 山 = [始];
    const 組 = [];
    while (山.length) {
      const z = 山.pop();
      組.push(z);
      for (let dc = -1; dc <= 1; dc++)
        for (let dr = -1; dr <= 1; dr++) {
          const k = z.c + dc + ',' + (z.r + dr);
          if (!残.has(k)) continue;
          山.push(残.get(k));
          残.delete(k);
        }
    }
    const 和 = 組.reduce((a, z) => a + z.p, 0);
    const 端 = (f) => 組.map(f);
    出.push({
      x: (組.reduce((a, z) => a + (z.c + 0.5) * z.p, 0) / 和 / 横のマス) * 100,
      y: (組.reduce((a, z) => a + (z.r + 0.5) * z.p, 0) / 和 / 縦のマス) * 100,
      x0: (Math.min(...端((z) => z.c)) / 横のマス) * 100,
      x1: ((Math.max(...端((z) => z.c)) + 1) / 横のマス) * 100,
      y0: (Math.min(...端((z) => z.r)) / 縦のマス) * 100,
      y1: ((Math.max(...端((z) => z.r)) + 1) / 縦のマス) * 100,
    });
  }
  return 出;
}

/** 2 回目の問い：2 か所のまわりの人・札の横の位置を 1％ 刻みで。2 か所に分かれていない人のぶんは聞かない */
function 細かい問い(答え, 呼, 居, 誰たち) {
  const Q = {};
  for (const 誰 of 誰たち) {
    const 塊 = かたまり(答え, 誰);
    if (塊.length !== 2) continue;
    塊.forEach((z, n) => {
      const 下 = Math.max(0, Math.round(z.x) - 10);
      const 上 = Math.min(100, 下 + 20);
      const criteria = Object.fromEntries(
        [...Array(上 - 下).keys()].map((i) => ['x' + (100 + 下 + i), `${下 + i}〜${下 + i + 1}％`])
      );
      criteria.zsoto = 'この範囲の外';
      const 聞く = (鍵, 何) => {
        Q[`${鍵}_${誰}_${n}`] = {
          type: 'choice',
          instructions:
            前 + `${何}の中心は、写真の横幅の左から何％ の所にありますか（写真の左端が 0％、右端が 100％）。`,
          criteria,
        };
      };
      聞く(
        'k',
        `「${呼[誰]}」の名前は写真の 2 か所に書いてある。そのうち、左から ${Math.round(z.x0)}〜${Math.round(z.x1)}％・` +
          `上から ${Math.round(z.y0)}〜${Math.round(z.y1)}％ のあたりにあるほうの「${呼[誰]}」`
      );
      const 近い = (x, y, 縦) => x !== null && y !== null && Math.abs(x - z.x) < 13 && Math.abs(y - z.y) < 縦;
      for (const i of 居)
        if (!誰たち.includes(i) && 近い(平均(答え[`X${i}`], 5), 平均(答え[`Y${i}`], 10), 14))
          聞く('p' + i, `「${呼[i]}」の名前`);
      for (let m = 1; m <= 6; m++) {
        const u = 答え[`U_${m}`];
        if (Number(u && u.noul) >= 0.5 && 近い(平均(答え[`X_${m}`], 5), 平均(答え[`Y_${m}`], 10), 16))
          聞く('c' + m, `${m} 番目の立の番号の札や見出し${札の呼び名(m)}`);
      }
    });
  }
  return Q;
}

/**
 * 2 回引く人を、今の並びの 2 つのすき間に置く。
 * @param {Record<string, any>} 答え 1 回目の答え
 * @param {Record<string, any>} 細 2 回目の答え
 * @param {number} 誰 2 回引く人の名簿の番
 * @param {number[][]} 鎖 今の並び（名簿の番。1 つの鎖の中は右から左）
 * @returns {null|{鎖:number[][], 所:{札:number}[], 空いている:(右の人:number, 左の人:number)=>boolean|null}}
 *   鎖の中の 2 か所は -1・-2（所 の 0・1 番目）。札＝すぐ右の立の札（無ければ 0）
 */
function マスで置く(答え, 細, 誰, 鎖) {
  const 塊 = かたまり(答え, 誰);
  if (塊.length !== 2) return null;
  const 細かい = (鍵, n) => 平均(細[`${鍵}_${誰}_${n}`], 1, 100);
  const 所 = 塊.map((z, n) => ({ x: 細かい('k', n), y: z.y }));
  if (所.some((s) => s.x === null)) return null;

  // 今の並びを、その人の所で切る。手書きの名前が、別の立の 2 人を誤ってつなぐことがある
  const 片 = [];
  for (const t of 鎖) {
    let c = [];
    for (const i of t)
      if (i === 誰) {
        if (c.length) 片.push(c);
        c = [];
      } else c.push(i);
    if (c.length) 片.push(c);
  }
  /** その場所のまわりの人の位置。細かく聞いた人だけ（遠い人は null） */
  const 人の位置 = (i, n) => 細かい('p' + i, n);

  // 名札 1 枚分の幅（％）：細かく聞いた位置の、となりとの間の真ん中
  const 間 = [];
  所.forEach((s, n) => {
    const l = [s.x];
    for (const i of 片.flat()) {
      const x = 人の位置(i, n);
      if (x !== null) l.push(x);
    }
    l.sort((a, b) => a - b);
    for (let m = 1; m < l.length; m++) if (l[m] - l[m - 1] > 1.2) 間.push(l[m] - l[m - 1]);
  });
  if (!間.length) return null;
  間.sort((a, b) => a - b);
  const 幅 = 間[間.length >> 1];

  /** となりの人との合い方。向きが逆なら大きく、1 枚分より離れるほど少し大きく */
  const ずれ = (離れ) => (離れ < 0 ? (-2 * 離れ) / 幅 : Math.max(0, 離れ / 幅 - 1.2) * 0.4);
  const 右との = (i, n) => {
    const x = i === undefined ? null : 人の位置(i, n);
    return x === null ? null : ずれ(x - 所[n].x);
  };
  const 左との = (i, n) => {
    const x = i === undefined ? null : 人の位置(i, n);
    return x === null ? null : ずれ(所[n].x - x);
  };
  const 決めた = 所.map((_, n) => {
    const 候 = [];
    片.forEach((t, a) => {
      for (let p = 0; p <= t.length; p++) {
        const r = 右との(t[p - 1], n);
        const l = 左との(t[p], n);
        if (r === null && l === null) continue;
        // 片方が遠い（細かく聞いていない）すき間は、並びの途中なら少し不利にする
        const 欠け = p > 0 && p < t.length && (r === null || l === null) ? 0.5 : 0;
        候.push({ 片: a, 位: p, 点: (r || 0) + (l || 0) + 欠け });
      }
      // 切れた 2 つの片の間（前の片の最後と、後の片の先頭の両方が近い）
      片.forEach((u, b) => {
        if (a === b) return;
        const r = 右との(t[t.length - 1], n);
        const l = 左との(u[0], n);
        if (r !== null && l !== null) 候.push({ 片: a, 位: t.length, つなぐ: b, 点: r + l - 0.3 });
      });
    });
    候.sort((x, y) => x.点 - y.点);
    return 候.length && 候[0].点 < 1.5 ? 候[0] : null;
  });
  if (決めた.some((d) => !d)) return null;
  if (決めた[0].片 === 決めた[1].片 && 決めた[0].位 === 決めた[1].位) return null;

  const 入れる = 決めた.map((d, n) => ({ ...d, 印: -1 - n }));
  const 新 = 片.map((t) => [...t]);
  for (const d of [...入れる].sort((a, b) => b.位 - a.位)) 新[d.片].splice(d.位, 0, d.印);
  for (const d of 入れる) {
    if (d.つなぐ === undefined) continue;
    const 先 = 新.findIndex((t) => t.includes(d.印));
    const 後 = 新.findIndex((t) => t.includes(片[d.つなぐ][0]));
    if (先 === 後 || 新[先][新[先].length - 1] !== d.印 || 新[後][0] !== 片[d.つなぐ][0]) return null;
    新[先].push(...新[後]);
    新[後] = [];
  }
  const 出す鎖 = 新.filter((t) => t.length);

  // すぐ右の立の札：右へ 2 枚分以内にあり、間にほかの人がいない
  const 札たち = 所.map((s, n) => {
    for (let m = 1; m <= 6; m++) {
      const x = 細かい('c' + m, n);
      if (x === null || x - s.x < 幅 * 0.3 || x - s.x > 幅 * 2.2) continue;
      const 間の人 = 片.flat().some((i) => {
        const px = 人の位置(i, n);
        return px !== null && px > s.x + 幅 * 0.3 && px < x;
      });
      if (!間の人) return m;
    }
    return 0;
  });
  // 2 回引く人とそのとなりの間が、名札 1 枚分くらいあいているか（立の札が 1 つも無い写真で、立の切れ目に使う）
  const 空いている = (右の人, 左の人) => {
    const n = 右の人 < 0 ? -1 - 右の人 : 左の人 < 0 ? -1 - 左の人 : -1;
    if (n < 0) return null;
    const 位置 = (i) => (i < 0 ? (i === -1 - n ? 所[n].x : null) : 人の位置(i, n));
    const [a, b] = [位置(右の人), 位置(左の人)];
    if (a === null || b === null) return true;
    return a - b >= 幅 * 1.7 || a <= b;
  };
  return { 鎖: 出す鎖, 所: 札たち.map((札) => ({ 札 })), 空いている };
}

module.exports = { 平均, おおよその位置, マスの問い, かたまり, 細かい問い, マスで置く };
