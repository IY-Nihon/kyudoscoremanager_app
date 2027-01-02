/**
 * ブラウザで写真を読む所（src/ocr/gazou-web.js）。canvas と Image は、画素の並びだけを持つ偽物にする。
 * 本物のブラウザの描き方の違い（Chromium・WebKit）は E2E と hakari/ で見る
 */
const test = require('node:test');
const assert = require('node:assert/strict');

/** 中身 → 画（幅・高・画素(x, y) → [r, g, b]）。ここに無い base64 は開けない写真 */
const 写真たち = {};
let 開いた回 = 0;
let 描いた = [];
let canvasが取れる = true;
globalThis.Image = class {
  set src(s) {
    const 画 = 写真たち[s.slice(s.indexOf(',') + 1)];
    開いた回++;
    queueMicrotask(() => {
      if (!画) return this.onerror();
      Object.assign(this, { 画, width: 画.幅, height: 画.高, naturalWidth: 画.幅, naturalHeight: 画.高 });
      this.onload();
    });
  }
};
globalThis.document = {
  createElement: () => {
    const 板 = { width: 0, height: 0 };
    let 画 = null;
    板.getContext = () =>
      canvasが取れる && {
        drawImage: (img, x, y, w, h) => {
          画 = img.画;
          描いた.push([w, h]);
        },
        getImageData: (x, y, w, h) => {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let yy = 0, i = 0; yy < h; yy++)
            for (let xx = 0; xx < w; xx++, i += 4) data.set([...画.画素(xx, yy), 255], i);
          return { data };
        },
      };
    板.toDataURL = (形, 質) => `data:${形};base64,${板.width}x${板.height}@${質}`;
    return 板;
  },
};
const 読む = () => import('../src/ocr/gazou-web.js');
test.beforeEach(async () => {
  開いた回 = 0;
  描いた = [];
  canvasが取れる = true;
  (await 読む()).控えを手放す();
});

test('写真を読む：明るさは人の目の重み（sharp の greyscale と同じ式）、色はそのまま', async () => {
  const { 画を読む } = await 読む();
  写真たち.色 = {
    幅: 4,
    高: 1,
    画素: (x) =>
      [
        [255, 0, 0],
        [0, 255, 0],
        [0, 0, 255],
        [255, 255, 255],
      ][x],
  };
  const 生 = await 画を読む('色');
  assert.deepEqual([生.幅, 生.高, 生.色.ch], [4, 1, 4]);
  assert.deepEqual([...生.画素], [54, 182, 18, 255]);
  assert.deepEqual([...生.色.data.slice(0, 4)], [255, 0, 0, 255]);
});

test('写真を読む：長い辺が 4800 を超えたら、まわりの平均で縮める', async () => {
  const { 画を読む } = await 読む();
  写真たち.長い = { 幅: 9600, 高: 2, 画素: (x) => (x % 2 ? [200, 200, 200] : [100, 100, 100]) };
  const 生 = await 画を読む('長い');
  assert.deepEqual([生.幅, 生.高], [4800, 1]);
  assert.ok(
    生.画素.every((v) => v === 150),
    '2 画素の平均'
  );
  assert.deepEqual([...生.色.data.slice(0, 4)], [150, 150, 150, 255]);
});

test('写真を読む：同じ写真は 1 回だけ開き、違う写真・手放したあとは開き直す', async () => {
  const { 画を読む, 控えを手放す } = await 読む();
  写真たち.甲 = 写真たち.乙 = { 幅: 1, 高: 1, 画素: () => [0, 0, 0] };
  const [一, 二] = await Promise.all([画を読む('甲'), 画を読む('甲')]);
  assert.equal(一, 二);
  assert.equal(開いた回, 1);
  await 画を読む('乙');
  await 画を読む('甲');
  assert.equal(開いた回, 3, '取っておくのは直近の 1 枚だけ');
  控えを手放す();
  await 画を読む('甲');
  assert.equal(開いた回, 4);
});

test('写真を読む：空・開けない・大きさ 0・canvas が取れないを、分かる言葉で断り、次はやり直せる', async () => {
  const { 画を読む } = await 読む();
  await assert.rejects(画を読む(''), /写真の中身が空です/);
  await assert.rejects(画を読む('壊れ'), /画像を開けませんでした/);
  写真たち.零 = { 幅: 0, 高: 0 };
  await assert.rejects(画を読む('零'), /写真の大きさを読めませんでした/);
  写真たち.壊れ = { 幅: 1, 高: 1, 画素: () => [9, 9, 9] };
  canvasが取れる = false;
  await assert.rejects(画を読む('壊れ'), /Canvas を取れません/);
  canvasが取れる = true;
  assert.equal((await 画を読む('壊れ')).画素[0], 9, '失敗した写真を控えに残さない');
});

test('全体を縮める：長い辺を 1536 に。小さい写真は、伸ばすと言ったときだけ大きくする', async () => {
  const { 全体を縮める } = await 読む();
  写真たち.大 = { 幅: 3072, 高: 1000 };
  写真たち.小 = { 幅: 1200, 高: 600 };
  assert.equal(await 全体を縮める('大'), '1536x500@0.88');
  assert.equal(await 全体を縮める('小'), '1200x600@0.88');
  assert.equal(await 全体を縮める('小', undefined, 2400, 0.9, true), '2400x1200@0.9');
});
