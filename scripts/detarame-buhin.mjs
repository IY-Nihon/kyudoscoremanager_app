/**
 * でたらめに押す検査の部品（scripts/detarame.mjs と e2e/futariDetarame.spec.mjs）
 */
/** 種で決まる乱数（mulberry32） */
export const 乱数を作る = (種) => () => {
  種 = (種 + 0x6d2b79f5) | 0;
  let t = Math.imul(種 ^ (種 >>> 15), 1 | 種);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** 画面の中で動かす（page.evaluate に渡す）。押せる物と、見ておかしい所を返す */
export const 画面を見る = () => {
  const 見える = (節) => {
    const 箱 = 節.getBoundingClientRect();
    if (箱.width < 4 || 箱.height < 4) return null;
    const [x, y] = [箱.left + 箱.width / 2, 箱.top + 箱.height / 2];
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
    const 上 = document.elementFromPoint(x, y);
    return 上 && (節.contains(上) || 上.contains(節)) ? { x, y } : null;
  };
  const 出 = [];
  for (const 節 of document.querySelectorAll(
    'button,[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=slider],a[href],input,textarea,select,[tabindex="0"]'
  )) {
    if (節.getAttribute('aria-disabled') === 'true' || 節.disabled) continue;
    const 所 = 見える(節);
    if (!所) continue;
    出.push({
      ...所,
      欄: /^(INPUT|TEXTAREA)$/.test(節.tagName),
      名: (節.getAttribute('aria-label') || 節.innerText || 節.placeholder || 節.tagName).trim().slice(0, 40),
    });
  }
  const 字 = document.body.innerText;
  const 変な字 = 字.match(/.{0,20}(\bundefined\b|\bNaN\b|\[object |\bnull\b|Infinity).{0,20}/);
  return {
    出,
    変な字: 変な字 && 変な字[0],
    はみ出し: document.documentElement.scrollWidth - innerWidth,
    ずれ: [window.scrollX, window.scrollY],
    落ちた: /予期せぬエラー|表示できませんでした/.test(字) ? 字.slice(0, 120) : '',
  };
};
