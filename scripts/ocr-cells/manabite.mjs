/**
 * 全結合の小さな網（manabu.mjs の 網をつくる）の学ばせ方。板（manabaseru・ban-kara-manabu・muregaku）と紙（kami-manabu）で使う。
 * 前は 4 つの台本が同じ式の写しを持ち、学ぶ速さを OCR_LR で変えられるのが 3 つだけだった（2027-01-02 にまとめた）。
 * 同じ種と見本なら、前の写しと 1 ビットも違わない重みになる
 */
import { 前へ, 入 } from './manabu.mjs';

/** 種から決まる 0〜1 の乱れ */
export function 乱数(種) {
  let s = 種 >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 並びを、その場で混ぜる */
export function 混ぜる(並び, 乱) {
  for (let i = 並び.length - 1; i > 0; i--) {
    const j = Math.floor(乱() * (i + 1));
    [並び[i], 並び[j]] = [並び[j], 並び[i]];
  }
}

/** 学ぶ速さ。環境変数 OCR_LR で変えられる */
export const 学ぶ速さ = (既定) => Number(process.env.OCR_LR) || 既定;

/**
 * 網に 1 枚ずつ学ばせる手（慣性のある勾配降下。網をその場で書き換える）。返すのは、学ぶ前の損
 * @returns {(見本: { 形: ArrayLike<number>, 札: number }) => number}
 */
export function 学び手(網, 速さ, 慣性 = 0.9) {
  const 隠れ = 網.隠れ;
  const 出 = 網.b2.length;
  const vW1 = new Float32Array(網.W1.length);
  const vb1 = new Float32Array(網.b1.length);
  const vW2 = new Float32Array(網.W2.length);
  const vb2 = new Float32Array(網.b2.length);
  const 途中 = { h: new Float32Array(隠れ), o: new Float32Array(出) };
  const dh = new Float32Array(隠れ);
  const 差 = new Float32Array(出);
  return ({ 形, 札 }) => {
    const { h, o } = 前へ(網, 形, 途中);
    const 損 = -Math.log(Math.max(1e-9, o[札]));
    for (let k = 0; k < 出; k++) 差[k] = o[k] - (k === 札 ? 1 : 0);
    dh.fill(0);
    for (let k = 0; k < 出; k++) {
      const 基 = k * 隠れ;
      const g = 差[k];
      for (let j = 0; j < 隠れ; j++) {
        dh[j] += 網.W2[基 + j] * g;
        vW2[基 + j] = 慣性 * vW2[基 + j] - 速さ * g * h[j];
        網.W2[基 + j] += vW2[基 + j];
      }
      vb2[k] = 慣性 * vb2[k] - 速さ * g;
      網.b2[k] += vb2[k];
    }
    for (let j = 0; j < 隠れ; j++) {
      if (h[j] <= 0) continue;
      const g = dh[j];
      if (0 === g) continue;
      const 基 = j * 入;
      for (let i = 0; i < 入; i++) {
        const v = 形[i];
        if (0 === v) continue;
        vW1[基 + i] = 慣性 * vW1[基 + i] - 速さ * g * v;
        網.W1[基 + i] += vW1[基 + i];
      }
      vb1[j] = 慣性 * vb1[j] - 速さ * g;
      網.b1[j] += vb1[j];
    }
    return 損;
  };
}

/** 見本を 巡回 の数だけ混ぜながら学ばせる */
export function 学ばせる(網, 見本, { 種, 巡回, 速さ }) {
  const 乱 = 乱数(種 * 2654435761);
  const 学ぶ = 学び手(網, 速さ);
  const 並び = 見本.slice();
  for (let 巡 = 0; 巡 < 巡回; 巡++) {
    混ぜる(並び, 乱);
    for (const 一つ of 並び) 学ぶ(一つ);
  }
  return 網;
}
