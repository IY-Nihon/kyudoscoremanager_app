'use strict';
/**
 * 立ち順の写真で、2 回引く人（同じ名前が 2 か所にある人）の場所を、名前の枠（位置）で決める（2026-12-25 本人「やって」）。
 *
 * Decision の問い（左右どなり）だけだと、手書きで書き足した名前の場所を取り違え、2 枚×5 通りで 4/10 だった。
 * Gemini に名前と立の札の枠（box_2d）を答えてもらうと、2 か所の両どなりは 3.6・helium とも 10/10 正しい。
 * 並びそのものは枠では決めない（12/21 本人「微妙」。150 枚では Decision のほうが正しい）。使うのは 2 回引く人の 2 か所だけで、
 * 呼ぶのも「2 か所にある」と読めた写真だけ（src/ocr/tachijunDecision.js）。決め切れなければ null を返し、今までの決め方に任せる。
 */

/** 枠の答えを待つ長さ（ミリ秒）。過ぎたら今までの決め方で置く */
const 枠を待つ上限 = 45000;

const 札の数字 = { 壱: 1, 一: 1, 弐: 2, 二: 2, 参: 3, 三: 3, 四: 4, 五: 5, 伍: 5, 六: 6 };
const 形 = (t) =>
  String(t || '')
    .replace(/[\s\u3000]/g, '')
    .replace(/髙/g, '高')
    .replace(/﨑|嵜/g, '崎')
    .replace(/濵|濱/g, '浜')
    .replace(/邉|邊/g, '辺')
    .replace(/[齊齋斎]/g, '斉')
    .replace(/槇/g, '槙')
    .replace(/澤/g, '沢')
    .replace(/廣/g, '広')
    .replace(/國/g, '国');
const 名字 = (n) =>
  形(
    String(n || '')
      .replace(/^†/, '')
      .split(/[\s\u3000]+/)
      .filter(Boolean)[0]
  );

/** Gemini（generateContent）に送る体 */
function 枠の頼み(写真, 名簿) {
  const 指示 =
    'この写真は弓道の立ち順の板です。板に書かれている「人の名前」（名札でも、板に手で書いた名前でも）と、' +
    '「立の番号の札・見出し」（壱・弐・参・四、一・二・三など）を、すべて見つけてください。' +
    '同じ名前が 2 か所にあれば 2 つとも出してください。人の名前は、text に板に書いてある文字をそのまま入れ、' +
    'member に次の部員の一覧から当てはまる人をフルネームで入れてください（当てはまらなければ null）。' +
    `一覧：${名簿.map((人) => 人.name).join('、')}。` +
    'JSON の配列で、1 つずつ {"text": 書いてある文字, "member": 部員の名前か null, "kind": "name" か "card", ' +
    '"box_2d": [ymin, xmin, ymax, xmax]}（0〜1000 の座標）で答えてください。';
  return {
    contents: [
      { role: 'user', parts: [{ text: 指示 }, { inlineData: { mimeType: 'image/jpeg', data: 写真 } }] },
    ],
    generationConfig: { responseMimeType: 'application/json' },
  };
}

/** 返事から枠の配列を取り出す。読めなければ null */
function 枠を取り出す(返り) {
  try {
    const 部 = 返り.candidates[0].content.parts.filter((p) => p.text && !p.thought);
    const a = JSON.parse(部[部.length - 1].text);
    return Array.isArray(a) ? a : null;
  } catch {
    return null;
  }
}

/** 枠を {札, 人（名簿の番。決まらなければ -1）, x, y, w, h} にする。重なった同じ名前は 1 つにまとめる */
function 物にする(枠たち, 名簿) {
  const 物 = [];
  for (const b of 枠たち) {
    const 四 = b && b.box_2d;
    if (!Array.isArray(四) || 四.length !== 4 || !四.every((v) => Number.isFinite(v))) continue;
    const t = 形(b.text);
    const 札 = b.kind === 'card' ? 札の数字[t[0]] || 0 : 0;
    if (!札 && b.kind !== 'name') continue;
    let 人 = -1;
    if (!札) {
      const 候 = 名簿
        .map((_, i) => i)
        .filter((i) => {
          const 姓 = 名字(名簿[i].name);
          return 形(名簿[i].name) === t || 姓 === t || (姓.length >= 2 && t.startsWith(姓));
        });
      // 名字が同じ人がいるときは、一覧から選んだ名前（member）がその中の 1 人なら使う
      const 選 = 名簿.findIndex((m) => b.member && 形(m.name) === 形(b.member));
      if (候.length === 1) 人 = 候[0];
      else if (選 >= 0 && (!候.length || 候.includes(選))) 人 = 選;
    }
    const [y0, x0, y1, x1] = 四;
    const 新 = { 札, 人, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
    const 重なる = 物.some(
      (m) =>
        m.札 === 札 &&
        m.人 === 人 &&
        (札 || 人 >= 0) &&
        Math.abs(m.x - 新.x) < Math.max(m.w, 新.w) * 0.6 &&
        Math.abs(m.y - 新.y) < Math.max(m.h, 新.h) * 0.6
    );
    if (!重なる) 物.push(新);
  }
  return 物;
}

/** 物の左（右）へ、傾きに沿って 1 つずつたどる。返すのは近い順の物 */
function たどる(物, 元, 向き) {
  const 出 = [];
  let 今 = 元;
  for (;;) {
    let 次 = null;
    for (const m of 物) {
      const 離れ = (m.x - 今.x) * 向き;
      if (m === 今 || 離れ < 今.w * 0.3 || Math.abs(m.y - 今.y) >= Math.max(m.h, 今.h) * 0.6) continue;
      if (!次 || 離れ < (次.x - 今.x) * 向き) 次 = m;
    }
    if (!次) return 出;
    出.push(次);
    今 = 次;
  }
}

/**
 * 2 回引く人を、枠の 2 か所に置く。
 * @param {any[]} 枠たち 枠の答え
 * @param {{name:string}[]} 名簿
 * @param {number} 誰 2 回引く人の名簿の番
 * @param {number[][]} 鎖 今の並び（名簿の番。1 つの鎖の中は右から左）
 * @param {number[]} 頼らない となりの目印に使わない人（ほかの 2 回引く人。どちらの場所か分からない）
 * @returns {null|{鎖:number[][], 所:{札:number, 立:number}[]}} 鎖の中の 2 か所は -1・-2（所 の 0・1 番目）。
 *   札＝すぐ右の立の札（無ければ 0）・立＝その段で右にある最初の札（無ければ 0）
 */
function 枠で置く(枠たち, 名簿, 誰, 鎖, 頼らない = []) {
  const 物 = 物にする(枠たち, 名簿);
  const 中 = new Set(鎖.flat().filter((i) => i !== 誰 && !頼らない.includes(i)));
  // 並びにいる、いちばん近い人。間に読めない名前があれば、その数（ず）も数える
  const 隣の人 = (道) => {
    let ず = 0;
    for (const m of 道) {
      if (m.札 || m.人 === 誰) continue;
      if (中.has(m.人)) return { 人: m.人, ず };
      ず++;
    }
    return null;
  };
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
  const 探す = (i) => {
    for (const [n, t] of 片.entries()) if (t.includes(i)) return [n, t.indexOf(i)];
    return null;
  };
  /** 枠 1 つの置き場：[片, 位置] か、2 つの片の間（つなぐ）。左右が食い違えば null */
  const 置き場 = (s) => {
    const 左 = s.左 && 探す(s.左.人);
    const 右 = s.右 && 探す(s.右.人);
    const 左の位 = 左 && 左[1] - s.左.ず;
    const 右の位 = 右 && 右[1] + 1 + s.右.ず;
    if (左 && 右) {
      if (左[0] === 右[0]) return 左の位 === 右の位 ? { 片: 左[0], 位: 左の位 } : null;
      return 左の位 === 0 && 右の位 === 片[右[0]].length ? { 片: 右[0], 位: 右の位, つなぐ: 左[0] } : null;
    }
    if (左) return 左の位 >= 0 ? { 片: 左[0], 位: 左の位 } : null;
    if (右) return 右の位 <= 片[右[0]].length ? { 片: 右[0], 位: 右の位 } : null;
    return null;
  };
  const 所 = [];
  for (const m of 物.filter((x) => x.人 === 誰)) {
    const 右道 = たどる(物, m, 1);
    const s = { 右: 隣の人(右道), 左: 隣の人(たどる(物, m, -1)) };
    const 場 = 置き場(s);
    // ほかの人の名札を取り違えた枠は、左右が今の並びと食い違うので捨てる
    if (場) 所.push({ 場, 札: (右道[0] && 右道[0].札) || 0, 立: (右道.find((x) => x.札) || { 札: 0 }).札 });
  }
  if (所.length !== 2) return null;
  const 同じ = 所[0].場.片 === 所[1].場.片 && 所[0].場.位 === 所[1].場.位;
  if (同じ) return null;
  // つなぐ所があれば片をつないでから、並びの順（つなぐ前の片の順）で入れる。後ろから入れて番号のずれを避ける
  所.forEach((s, n) => {
    s.印 = -1 - n;
  });
  const 新 = 片.map((t) => [...t]);
  for (const s of [...所].sort((a, b) => b.場.位 - a.場.位)) 新[s.場.片].splice(s.場.位, 0, s.印);
  const 消えた = new Set();
  for (const s of 所) {
    if (s.場.つなぐ === undefined) continue;
    const 先 = 新.findIndex((t) => t.includes(s.印));
    const 後 = 新.findIndex((t, n) => !消えた.has(n) && t.includes(片[s.場.つなぐ][0]));
    if (先 === 後 || 新[先][新[先].length - 1] !== s.印) return null;
    新[先].push(...新[後]);
    新[後] = [];
    消えた.add(後);
  }
  return { 鎖: 新.filter((t) => t.length), 所: 所.map(({ 札, 立 }) => ({ 札, 立 })) };
}

module.exports = { 枠を待つ上限, 枠の頼み, 枠を取り出す, 物にする, たどる, 枠で置く };
