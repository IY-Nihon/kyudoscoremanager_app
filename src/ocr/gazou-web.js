import iroの組 from '../iro.js';
const { 色: 基本色 } = iroの組;
/**
 * ブラウザ（canvas）で画を読む・回す。
 * scripts/ocr-cells/gazou-node.mjs と同じ形を返す。読み取りの中身はどちらも知らない。
 *
 *   生 … { 画素: Uint8Array（明るさ）, 幅, 高, 色: { data: Uint8ClampedArray(RGBA), ch: 4 } }
 */

import { 息継ぎ } from '../../scripts/ocr-cells/ikitsugi.mjs';

/** base64（JPEG/PNG）を HTMLImageElement に */
function 画像にする(base64, mime) {
  return new Promise((resolve, reject) => {
    // 空の写真は開く前に分かる言葉で断る（data: の URL が壊れて、何の誤りか分からない形で落ちていた）
    if (!base64 || typeof base64 !== 'string') {
      reject(new Error('写真の中身が空です'));
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('画像を開けませんでした'));
    img.src = `data:${mime || 'image/jpeg'};base64,${base64}`;
  });
}

/**
 * 大きすぎる写真は縮める。長辺 4800 まで（ふつうのスマホの写真はそのまま）。
 * 2600 に縮めていたころは、本物の板で Node（元の大きさ）より 2〜3射 落ちた
 *（Chromium 315・WebKit 314 → 縮めないと 317〜318、読む時間は 1〜1.5秒）。
 * 印は 30px あれば読めるが、格子を立てるときのかたまりの拾い方が縮小で変わる
 */
const 長辺の上限 = 4800;

/**
 * 写真（base64）を読む。明るさと色を持つ。
 *
 * 縮小は canvas に任せず自前で平均する。canvas の drawImage の縮め方は
 * ブラウザで違い、同じ写真が Chromium で 317/320、WebKit で 308/320 になった。
 * 元の大きさで描いて画素を取り、こちらで平均して縮める。
 * iOS の canvas は 1600万画素あたりが上限なので、それを超える写真だけ
 * canvas に縮めてもらう（そこは仕方がない）
 */
export async function 画を読む(base64, mime) {
  // 同じ写真を、先読み・板・紙・ノート・読み直しのたびに読み直していた（Gemini の答えのあとだけで 1 枚 0.7 秒・PC）。
  // 直近の 1 枚を取っておき、同じものを返す。受け取った側は画素を書き換えない（どこも写しを作ってから書く。
  // 2026-10-23 に確かめた）。Gemini を待つあいだに先に読んでおく（OCRRecordModal の 下ごしらえを先に）
  const 鍵 = (mime || '') + ':' + base64;
  let 控え = 画の控え.find((x) => x.鍵 === 鍵);
  if (!控え) {
    控え = { 鍵, 約束: 写真を読む(base64, mime) };
    画の控え.unshift(控え);
    画の控え.length = 1;
    控え.約束.catch(() => {
      const 番 = 画の控え.indexOf(控え);
      if (番 >= 0) 画の控え.splice(番, 1);
    });
  }
  return 控え.約束;
}
const 画の控え = [];

async function 写真を読む(base64, mime) {
  const img = await 画像にする(base64, mime);
  const 元幅 = img.naturalWidth || img.width;
  const 元高 = img.naturalHeight || img.height;
  // 大きさ 0 の画像（壊れた写真）は、0 で割って NaN の大きさの canvas を作る前に断る
  if (!(元幅 > 0 && 元高 > 0)) throw new Error('写真の大きさを読めませんでした');
  const canvasの上限 = 16_000_000;
  const 描く倍 = Math.min(1, Math.sqrt(canvasの上限 / (元幅 * 元高)));
  const 描幅 = Math.max(1, Math.floor(元幅 * 描く倍));
  const 描高 = Math.max(1, Math.floor(元高 * 描く倍));
  const canvas = document.createElement('canvas');
  canvas.width = 描幅;
  canvas.height = 描高;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // 端末の画面の資源が足りないと canvas が取れない（null）。「null の drawImage」ではなく分かる言葉で断る
  if (!ctx) throw new Error('写真を読む画面の準備ができませんでした（Canvas を取れません）');
  ctx.drawImage(img, 0, 0, 描幅, 描高);
  const { data } = ctx.getImageData(0, 0, 描幅, 描高);
  // 画素を取ったら canvas の裏の板（1600 万画素で 64MB）はすぐ手放す。放っておくと
  // 掃除（GC）まで残り、2 枚目・3 枚目の写真で掃除の止まりが長くなる
  canvas.width = 0;
  canvas.height = 0;

  // 明るさ（人の目の重み）。sharp の greyscale と同じ式
  const 明るさ = (j) => 0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2];

  const 倍 = Math.min(1, 長辺の上限 / Math.max(描幅, 描高));
  if (倍 >= 1) {
    // そのまま 1 バイトの明るさに。以前は Float32 の板（1600 万画素で 64MB）を間に挟んでいて、
    // 2 枚目の写真を読むときの掃除（GC）で 3 秒止まった。
    // 1600 万画素を一息にやると古い端末で 1 秒以上塞ぐので、200 万画素ごとに息をつく
    const 数 = 描幅 * 描高;
    const 画素 = new Uint8Array(数);
    const 一息の画素 = 2_000_000;
    for (let 頭 = 0; 頭 < 数; 頭 += 一息の画素) {
      const 尻 = Math.min(数, 頭 + 一息の画素);
      for (let i = 頭, j = 頭 * 4; i < 尻; i++, j += 4) 画素[i] = Math.round(明るさ(j));
      if (尻 < 数) await 息継ぎ();
    }
    return { 画素, 幅: 描幅, 高: 描高, 色: { data, ch: 4 } };
  }
  // 平均で縮める（明るさも色も）
  const 幅 = Math.max(1, Math.round(描幅 * 倍));
  const 高 = Math.max(1, Math.round(描高 * 倍));
  const 画素 = new Uint8Array(幅 * 高);
  const 色 = new Uint8ClampedArray(幅 * 高 * 4);
  for (let y = 0; y < 高; y++) {
    if (y > 0 && y % 200 === 0) await 息継ぎ();
    const y0 = Math.floor((y * 描高) / 高);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * 描高) / 高));
    for (let x = 0; x < 幅; x++) {
      const x0 = Math.floor((x * 描幅) / 幅);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * 描幅) / 幅));
      let 明和 = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = yy * 描幅 + xx;
          明和 += 明るさ(i * 4);
          r += data[i * 4];
          g += data[i * 4 + 1];
          b += data[i * 4 + 2];
          n++;
        }
      }
      const o = y * 幅 + x;
      画素[o] = Math.round(明和 / n);
      色[o * 4] = r / n;
      色[o * 4 + 1] = g / n;
      色[o * 4 + 2] = b / n;
      色[o * 4 + 3] = 255;
    }
  }
  return { 画素, 幅, 高, 色: { data: 色, ch: 4 } };
}

/** 明るさの画を回す（度）。白で埋める。回した分だけ画は大きくなる */
export async function 回す(生, 度) {
  const rad = (-度 * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const 幅 = Math.ceil(生.幅 * c + 生.高 * s);
  const 高 = Math.ceil(生.幅 * s + 生.高 * c);
  // 明るさを RGBA に戻して描く
  const 元 = document.createElement('canvas');
  元.width = 生.幅;
  元.height = 生.高;
  const 元ctx = 元.getContext('2d');
  const 画 = 元ctx.createImageData(生.幅, 生.高);
  for (let i = 0, j = 0; i < 生.画素.length; i++, j += 4) {
    画.data[j] = 画.data[j + 1] = 画.data[j + 2] = 生.画素[i];
    画.data[j + 3] = 255;
  }
  元ctx.putImageData(画, 0, 0);
  const canvas = document.createElement('canvas');
  canvas.width = 幅;
  canvas.height = 高;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = 基本色.白;
  ctx.fillRect(0, 0, 幅, 高);
  ctx.translate(幅 / 2, 高 / 2);
  ctx.rotate(rad);
  ctx.drawImage(元, -生.幅 / 2, -生.高 / 2);
  const { data } = ctx.getImageData(0, 0, 幅, 高);
  元.width = 元.height = 0;
  canvas.width = canvas.height = 0;
  const 画素 = new Uint8Array(幅 * 高);
  for (let i = 0, j = 0; i < 画素.length; i++, j += 4) 画素[i] = data[j];
  return { 画素, 幅, 高 };
}

/**
 * 写真（base64 の JPEG）を 180 度回した JPEG（base64）にする。逆さに撮った手書きのノートを、AI に読ませる前に起こす。
 * iOS の canvas の上限（1600 万画素）を超える写真は縮める
 */
export async function 写真を逆さにする(base64, mime) {
  const img = await 画像にする(base64, mime);
  const 倍 = Math.min(1, Math.sqrt(16_000_000 / (img.width * img.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(img.width * 倍));
  canvas.height = Math.max(1, Math.floor(img.height * 倍));
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width, canvas.height);
  ctx.rotate(Math.PI);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.92);
  canvas.width = canvas.height = 0;
  return url.slice(url.indexOf(',') + 1);
}

/**
 * 写真のまん中（上下左右 1 割を除く）を 分け×分け に切り、長辺 768 までの JPEG（base64）の並びにする（左上から右へ、上から下へ）。
 * 記録表の書き方を Gemini Decision 1 に聞く切り抜き（src/ocr/kakikata.js。2026-12-15）。hakari/keishiki/keishiki-f.mjs と同じ切り方
 */
export async function まん中を切り分ける(base64, mime, 分け = 3) {
  const img = await 画像にする(base64, mime);
  const 幅 = img.naturalWidth || img.width;
  const 高 = img.naturalHeight || img.height;
  if (!(幅 > 0 && 高 > 0)) throw new Error('写真の大きさを読めませんでした');
  const w = (幅 * 0.8) / 分け;
  const h = (高 * 0.8) / 分け;
  const 倍 = Math.min(1, 768 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * 倍));
  canvas.height = Math.max(1, Math.round(h * 倍));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('写真を切る画面の準備ができませんでした（Canvas を取れません）');
  const 出 = [];
  for (let 段 = 0; 段 < 分け; 段++)
    for (let 列 = 0; 列 < 分け; 列++) {
      ctx.drawImage(img, 幅 * 0.1 + 列 * w, 高 * 0.1 + 段 * h, w, h, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', 0.88);
      出.push(url.slice(url.indexOf(',') + 1));
    }
  canvas.width = canvas.height = 0;
  return 出;
}

export const 道具 = { 画を読む, 回す };

/** 写真の画素の控えを手放す（読み取りの窓を閉じたとき。1 枚で数十 MB ある） */
export function 控えを手放す() {
  画の控え.length = 0;
}
