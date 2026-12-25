'use strict';
/**
 * 立ち順の写真で、2 回引く人（同じ名前が 2 か所にある人）の場所を、Gemini Decision 2 に位置で聞いて決める
 * （2026-12-25 本人「ディスカッション２でやるんじゃなく？」）。
 *
 * 左右どなりを聞くだけだと、手書きで書き足した名前の場所を取り違える（2 枚×5 通りで 4/10）。
 * 1 回目：ほかの人と立の札の、おおよその位置を選ぶ形で聞く。
 * 2 回目：ほかの人の縦の位置から段を見つけ、段ごとに左から 3％ 刻みで「ここに名前があるか」を はい・いいえ で聞く。
 * 3 回目：見つけた 2 か所のまわりだけ、1％ 刻みで横の位置を聞く。
 * （縦横のマスで聞くと、名前が実際より 10〜18％ 下に出やすく、近い 2 か所がくっついた。段ごとなら写し替えの 18 枚とも見つかった）
 * 端末は、今の並びのどのすき間に入れると位置のずれがいちばん小さいかで置く。決め切れなければ null（今までの決め方で置く）。
 * 呼ぶのは「2 か所にある」と読めた写真だけ（src/ocr/tachijunDecision.js）。
 */

/** 2 回目の問いの刻み（％）と数 */
const 刻み = 3;
const 刻みの数 = 33;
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

/** 人（名簿の番）ごとの、おおよその横と縦の位置の問い */
function 人の位置の問い(呼, 人たち) {
  const Q = {};
  for (const i of 人たち) {
    const 頭 = 前 + `「${呼[i]}」の名前の中心は、`;
    Q[`X${i}`] = { type: 'choice', instructions: 頭 + 横を聞く, criteria: 横の選択 };
    Q[`Y${i}`] = { type: 'choice', instructions: 頭 + 縦を聞く, criteria: 縦の選択 };
  }
  return Q;
}

/**
 * 「欠席・遅刻などの欄の人」か迷う人を、縦の位置で分ける。立ち順の人（確かな人）の段と 8％ より近ければ立ち順（0）、
 * 14％ より離れていれば欄（1）。その間（傾いた写真の段の端など）と、位置の分からない人は決めない（今までの答えのまま）
 * @returns {[number, 0|1][]} [名簿の番, 欄か]
 */
function 欄の人を分ける(答え, 確かな人, 迷う人) {
  const 段たち = 段を見つける(答え, 確かな人, []);
  if (!段たち.length) return [];
  return 迷う人.flatMap((i) => {
    const p = おおよその位置(答え, i);
    if (!p) return [];
    const 差 = Math.min(...段たち.map((d) => Math.abs(d.y - p.y)));
    return 差 < 8 ? [[i, 0]] : 差 > 14 ? [[i, 1]] : [];
  });
}

/** 1 回目の問い。誰たち＝2 回引く人の名簿の番（聞かない）、居＝立ち順の中の人の名簿の番 */
function おおよその問い(呼, 居, 誰たち) {
  const Q = 人の位置の問い(
    呼,
    居.filter((i) => !誰たち.includes(i))
  );
  for (let n = 1; n <= 6; n++) {
    const 名 = `${n} 番目の立の番号の札や見出し${札の呼び名(n)}`;
    Q[`U_${n}`] = { type: 'noul', instructions: 前 + `${名}が、写真に写っている。` };
    Q[`X_${n}`] = { type: 'choice', instructions: 前 + `${名}の中心は、` + 横を聞く, criteria: 横の選択 };
    Q[`Y_${n}`] = { type: 'choice', instructions: 前 + `${名}の中心は、` + 縦を聞く, criteria: 縦の選択 };
  }
  return Q;
}

/** ほかの人の縦の位置から段を見つける。1 つの段は {y, 人たち（右から）}。傾いた写真で 1 つの段が割れないよう、12％ まではつなぐ */
function 段を見つける(答え, 居, 誰たち) {
  const 点 = 居
    .filter((i) => !誰たち.includes(i))
    .map((i) => ({ i, ...おおよその位置(答え, i) }))
    .filter((p) => p.x !== undefined)
    .sort((a, b) => a.y - b.y);
  const 段 = [];
  for (const p of 点) {
    const 前の = 段[段.length - 1];
    if (前の && p.y - 前の[前の.length - 1].y < 12) 前の.push(p);
    else 段.push([p]);
  }
  return 段.map((l) => ({
    y: l.reduce((a, p) => a + p.y, 0) / l.length,
    人たち: [...l].sort((a, b) => b.x - a.x).map((p) => p.i),
  }));
}
/** 並び（右から左）の中で、同じ段なのに次の人がはっきり右（5％ より）にいる所を切る（段の左端から右端へ誤ってつながる） */
function 逆向きを切る(鎖, 答え, 段たち) {
  const 段の番 = (i) => 段たち.findIndex((d) => d.人たち.includes(i));
  const 出 = [];
  for (const t of 鎖) {
    let 今 = [];
    let 前の = null;
    for (const i of t) {
      const 所 = おおよその位置(答え, i);
      const 段 = 段の番(i);
      if (前の && 所 && 段 >= 0 && 段 === 前の.段 && 所.x > 前の.x + 5) {
        出.push(今);
        今 = [];
      }
      今.push(i);
      if (所 && 段 >= 0) 前の = { 段, x: 所.x };
    }
    if (今.length) 出.push(今);
  }
  return 出;
}
/** 段の言い方：その段の右・真ん中・左の人の名前を挙げる。段が 1 つなら要らない */
const 段の言い方 = (段たち, d, 呼) => {
  if (段たち.length < 2) return '';
  const 人 = 段たち[d].人たち;
  const 見る = [...new Set([人[0], 人[人.length >> 1], 人[人.length - 1]])];
  return 見る.map((i) => `「${呼[i]}」`).join('') + 'と同じ段（横の並び）の、';
};

/** 位置だけでは順を決めない近さ（％）。おおよその位置は 5％ 刻みで聞いている */
const 近い = 6;
/** 近い人どうしの順を決める問い：段ごとに、並びで 3 人先までの組が、すぐ左どなりかどうか（はっきり右にいる人は聞かない） */
function となりの問い(答え, 段たち, 呼) {
  const Q = {};
  for (const { 人たち } of 段たち)
    人たち.forEach((a, m) =>
      人たち.forEach((b, n) => {
        if (a === b || Math.abs(m - n) > 3) return;
        if (おおよその位置(答え, b).x > おおよその位置(答え, a).x + 近い) return;
        Q[`r_${a}_${b}`] = {
          type: 'noul',
          instructions:
            前 +
            `「${呼[a]}」の名札のすぐ左どなりにある名札は、「${呼[b]}」の名札である（間に立の番号の札や空きがあってもよいが、ほかの人の名札は無い）。`,
        };
      })
    );
  return Q;
}

/**
 * 段ごとの並び（右から左）を、おおよその位置で決める。位置の近い人どうしは、となりどうしかの答えがいちばん合う順にする
 * （12/25：傾いた 8e7a5773 は、左右どなりの答えをつなぐ形だと写真のわずかな画素の差で並びが崩れ、位置の答えは崩れなかった）
 * 間に 2 回引く人（二か所を見つける の答え）がはさまる組は、となりどうしでないので低い答えを数えない
 * @returns {number[][]} 段ごとの名簿の番
 */
function 段の並び(答え, 段たち, となり, 二か所) {
  const x = (i) => おおよその位置(答え, i).x;
  const 点 = (a, b, 段) => {
    if (a === undefined || b === undefined) return 0;
    const r = となり[`r_${a}_${b}`];
    const 間に = Object.values(二か所 || {}).some((l) =>
      (l || []).some((z) => z.段 === 段 && z.x < x(a) + 3 && z.x > x(b) - 3)
    );
    return Math.log(Math.max(r ? Number(r.noul) || 0 : 0, 間に ? 0.3 : 0) + 0.02);
  };
  // 位置と逆の順は、離れているほど不利にし、近い より離れた 2 人は入れ替えない
  const 逆の重さ = (l) => {
    let 和 = 0;
    for (let m = 0; m < l.length; m++)
      for (let n = m + 1; n < l.length; n++) {
        const 差 = x(l[n]) - x(l[m]);
        if (差 > 0) 和 += 差 > 近い ? 100 : 差 * 0.3;
      }
    return 和;
  };
  const 並べ方 = (l) =>
    l.length < 2
      ? [l]
      : l.flatMap((v, i) => 並べ方([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [v, ...r]));
  return 段たち.map(({ 人たち }, 段) => {
    let 列 = [...人たち];
    // 4 人ずつの窓をずらし、いちばん合う順に入れ替える。変わらなくなるまで
    for (let 回 = 0; 回 < 10; 回++) {
      let 変 = false;
      for (let m = 0; m < Math.max(1, 列.length - 3); m++) {
        const 窓 = 列.slice(m, m + 4);
        const 合い = (w) =>
          [列[m - 1], ...w, 列[m + 4]].reduce((v, b, n, l) => (n ? v + 点(l[n - 1], b, 段) : 0), 0) -
          逆の重さ(w);
        let 最 = 窓;
        let 最の点 = 合い(窓);
        for (const w of 並べ方(窓)) {
          const v = 合い(w);
          if (v > 最の点 + 1e-9) [最, 最の点] = [w, v];
        }
        if (最 !== 窓) {
          列 = [...列.slice(0, m), ...最, ...列.slice(m + 4)];
          変 = true;
        }
      }
      if (!変) break;
    }
    return 列;
  });
}

/** 2 回目の問い：段ごとに、左から 3％ 刻みの所に名前があるか */
function 段の問い(段たち, 呼, 誰たち) {
  const Q = {};
  for (const i of 誰たち)
    段たち.forEach((_, d) => {
      for (let c = 0; c < 刻みの数; c++)
        Q[`o_${i}_${d}_${c}`] = {
          type: 'noul',
          instructions:
            前 +
            `${段の言い方(段たち, d, 呼)}写真の左から ${c * 刻み}〜${(c + 1) * 刻み}％ の所に、` +
            `「${呼[i]}」の名前（名札でも手書きでも）の中心がある。`,
        };
    });
  return Q;
}

/** 2 回目の答えから、名前のある所（{段, x, x0, x1, 和}）を全部見つける */
function 所を見つける(答え, 段たち, 誰) {
  const 出 = [];
  段たち.forEach((_, d) => {
    let 今 = null;
    for (let c = 0; c < 刻みの数; c++) {
      const a = 答え[`o_${誰}_${d}_${c}`];
      const p = Number(a && a.noul) || 0;
      if (p < 0.5) {
        今 = null;
        continue;
      }
      if (!今) 出.push((今 = { 段: d, 和: 0, 計: 0, 始: c }));
      今.和 += p;
      今.計 += (c + 0.5) * 刻み * p;
      今.終 = c;
    }
  });
  return 出.map((z) => ({ 段: z.段, x: z.計 / z.和, x0: z.始 * 刻み, x1: (z.終 + 1) * 刻み, 和: z.和 }));
}
/** 名前のある所が、ちょうど 2 か所ならそれ。違えば null */
function 二か所を見つける(答え, 段たち, 誰) {
  const 出 = 所を見つける(答え, 段たち, 誰);
  return 出.length === 2 ? 出 : null;
}
/** 3 か所以上に見えたとき、同じ横の位置で段だけ違う所の組（同じ名前を 2 つの段で「ある」と答えた。12/25 8e7a5773） */
function 段の迷い(所たち) {
  if (所たち.length < 3) return [];
  const 出 = [];
  所たち.forEach((a, m) =>
    所たち.forEach((b, n) => {
      if (m < n && a.段 !== b.段 && Math.abs(a.x - b.x) < 5) 出.push([a, b]);
    })
  );
  return 出;
}
/** その組の名前が、どちらの段にあるかの問い */
function 段を決める問い(所たち, 段たち, 呼, 誰) {
  return Object.fromEntries(
    段の迷い(所たち).map(([a, b], n) => [
      `q_${誰}_${n}`,
      {
        type: 'choice',
        instructions:
          前 +
          `写真の左から ${Math.min(a.x0, b.x0)}〜${Math.max(a.x1, b.x1)}％ のあたりに「${呼[誰]}」の名前（名札でも手書きでも）が書いてある。` +
          'その名前は、次のどの名前と同じ横の並び（段）にありますか。',
        criteria: Object.fromEntries(
          [a, b].map((z) => [
            'd' + z.段,
            段の言い方(段たち, z.段, 呼).replace(/と同じ段（横の並び）の、$/, ''),
          ])
        ),
      },
    ])
  );
}
/** 答えのほうの段だけを残す。ちょうど 2 か所にならなければ null */
function 段を決める(所たち, 答え, 誰) {
  const 消す = new Set();
  段の迷い(所たち).forEach(([a, b], n) => {
    const p = (答え[`q_${誰}_${n}`] || {}).probabilities || {};
    if ((Number(p['d' + a.段]) || 0) >= 0.7) 消す.add(b);
    else if ((Number(p['d' + b.段]) || 0) >= 0.7) 消す.add(a);
  });
  const 残 = 所たち.filter((z) => !消す.has(z));
  return 残.length === 2 ? 残 : null;
}

/** 3 回目の問い：2 か所のまわりの人・札の横の位置を 1％ 刻みで。二か所＝誰ごとの 二か所を見つける の答え（null なら聞かない） */
function 細かい問い(答え, 段たち, 二か所, 呼, 誰たち) {
  const Q = {};
  for (const 誰 of 誰たち) {
    if (!二か所[誰]) continue;
    二か所[誰].forEach((z, n) => {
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
        `「${呼[誰]}」の名前は写真の 2 か所に書いてある。そのうち、${段の言い方(段たち, z.段, 呼)}` +
          `左から ${z.x0}〜${z.x1}％ のあたりにあるほうの「${呼[誰]}」`
      );
      for (const i of 段たち[z.段].人たち) {
        const x = 平均(答え[`X${i}`], 5);
        if (Math.abs(x - z.x) < 13) 聞く('p' + i, `${段の言い方(段たち, z.段, 呼)}「${呼[i]}」の名前`);
      }
      for (let m = 1; m <= 6; m++) {
        const u = 答え[`U_${m}`];
        const x = 平均(答え[`X_${m}`], 5);
        const y = 平均(答え[`Y_${m}`], 10);
        if (!(Number(u && u.noul) >= 0.5) || x === null || y === null || Math.abs(x - z.x) >= 13) continue;
        // 札は、縦のいちばん近い段のもの（札は名札より上に付くことが多い）
        const 近さ = 段たち.map((d) => Math.abs(d.y - y));
        if (近さ[z.段] === Math.min(...近さ) && 近さ[z.段] < 25)
          聞く('c' + m, `${m} 番目の立の番号の札や見出し${札の呼び名(m)}`);
      }
    });
  }
  return Q;
}

/**
 * 2 回引く人を、今の並びの 2 つのすき間に置く。
 * @param {null|{x:number}[]} 二か所 二か所を見つける の答え
 * @param {Record<string, any>} 細 3 回目の答え
 * @param {number} 誰 2 回引く人の名簿の番
 * @param {number[][]} 鎖 今の並び（名簿の番。1 つの鎖の中は右から左）
 * @returns {null|{鎖:number[][], 所:{札:number}[], 空いている:(右の人:number, 左の人:number)=>boolean|null}}
 *   鎖の中の 2 か所は -1・-2（所 の 0・1 番目）。札＝すぐ右の立の札（無ければ 0）
 */
function 位置で置く(二か所, 細, 誰, 鎖) {
  if (!二か所) return null;
  const 細かい = (鍵, n) => 平均(細[`${鍵}_${誰}_${n}`], 1, 100);
  const 所 = 二か所.map((_, n) => ({ x: 細かい('k', n) }));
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

module.exports = {
  所を見つける,
  段を決める問い,
  段を決める,
  となりの問い,
  段の並び,
  平均,
  おおよその位置,
  おおよその問い,
  人の位置の問い,
  欄の人を分ける,
  段を見つける,
  段の問い,
  二か所を見つける,
  逆向きを切る,
  細かい問い,
  位置で置く,
};
