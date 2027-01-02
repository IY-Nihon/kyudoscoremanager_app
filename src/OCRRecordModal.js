'use strict';

const { 色 } = require('./iro.js');
/**
 * 写真から記録表を作る窓。2 通りある:
 *   立ち順表 … ホワイトボードの立ち順の写真から、名前の並びだけを読む
 *   紙の記録 … 板・紙・手書きのノートの写真から、名前と 1 射ごとの ○× を読む
 * 名前と表の形は Gemini（中継を通す）、○× は端末の網が読む（読めなければ Gemini の ○×）。
 * 読んだ結果は確かめの画面で直してから、いまの記録表の後ろに足す
 */

Object.defineProperty(exports, '__esModule', { value: true });

const React = require('react');
const { useState, useMemo } = React;
// Alert は ./rn のもの（アプリの中の窓へ流す橋渡し）。React Native の Alert はブラウザでは何も出ず、
// 「候補が複数ある名前が残っています」を出したつもりで黙っていて、反映を押しても何も起きないように見えた
const { Text, Alert, View, TouchableOpacity, Modal, ScrollView, ActivityIndicator, Image } = require('./rn');

const { use入れ替える組 } = require('./useIrekae');

const DocumentPicker = require('expo-document-picker');
const ImagePicker = require('expo-image-picker');
const { Ionicons } = require('./ionicons-only');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { IS_WEB } = require('./IS_WEB');
// 見た目の決まりは別のファイル（2026-10-05）
const { styles } = require('./ocrStyles');
// 読み取った行に部員を割り当てる窓は別のファイル（2026-10-05）
const { 名前を割り当てる窓 } = require('./OCRNamePicker');
// 鍵はアプリに無い。中継（Cloudflare Workers）へログインの証を付けて呼ぶ
const 中継 = require('./geminiChukei');
// 運営が写真の読み取りを止めているときの案内
const 運営の印 = require('./shirase');
const { 止めの札 } = require('./ShiraseObi');
// 確認の画面から、元の写真を大きく見る窓（2027-01-02 本人）
const { 写真の窓 } = require('./ShashinNoMado');
const { generateUUID } = require('./uuid');
const { formatMemberName } = require('./formatMemberName');
const { getShadowStyle } = require('./shadowStyle');
const 学 = require('./gakunen');
// お試しモード（読み込んだときに決まる。src/otameshi.js）。写真は読まず見本の答えを出す（src/otameshiYomitori.js）
const お試し中 = require('./otameshi').お試し中();
const {
  記録の指示文,
  記録の形の指示文,
  立ち順の指示文,
  名簿の手がかり,
  板の箱の指示文,
} = require('./ocrPrompts');
// 空きごとの組を、立の番号の札で立にまとめる
const { 札で立にまとめる } = require('./ocrTachiFuda');
// 待つ間の説明・失敗の文・閉じたあとに届いた帯の決まり（閉じても読み続ける。2026-11-20）
const 待ち = require('./ocrMatsu');
// 待つ間に出す段階（2026-12-04 本人「今」）
const 段階 = require('./ocrDankai');

/**
 * 立の区切り（記録表の灰色の細い列・間隔）を 1 つ作る。記録画面の「間隔」と同じ形（storeBoard の addSeparator）。
 * 立ち順の読み取りでは、立ごとに後ろへ置く（最後の立のあとにも）。記録画面で前の並びの後ろに足すときも使う
 */
const 区切りを作る = () => ({
  id: 'sep-' + generateUUID(),
  name: '---',
  marks: [],
  isSeparator: true,
  gender: '未設定',
  grade: 0,
  isGuest: false,
  isTotalCalculator: false,
  lockedBlocks: {},
  lastModified: Date.now(),
});
const { マスを開く, 一射目からの順にする, 迷いを開く } = require('./ocrCells');
// 板と紙の○×は端末で読む（Gemini は線の向きを読めない）。名前と並びは Gemini のまま
const { マスを端末で差し替える, ノートの先読みを作る } = require('./ocr/sashikae');
const { 明暗を伸ばす, 平らにする } = require('../scripts/ocr-cells/koushi.mjs');
const {
  締め切りを置く,
  締め切りを外す,
  時間切れか,
  時間切れの訳,
} = require('../scripts/ocr-cells/ikitsugi.mjs');

/**
 * 端末の読み取り 1 回にかけてよい長さ（ms）。端末の速さで伸ばす。
 * 読めない写真（アプリの画面を逆さに撮ったもの）では、PC でも 1 回 5 分かかって読めず、1 枚に 11 分かかった（2026-10-23）。
 * 一方で普通の写真も、CPU を 6 倍遅くすると 1 回 66〜94 秒かかる（9/13 A・10/11 の板）。上限を決め打ちにすると、
 * 遅い端末で読めるはずの写真まで端末をあきらめて AI の ○× になり、精度が落ちる。
 * そこで、決まった計算にかかる時間を測って PC の何倍遅いかを見積もり、PC で 40 秒（普通の写真の約 4 倍）に掛ける。
 * 過ぎたら端末をあきらめ、その読み取りの残りでは端末を使わずに AI の ○× を出す
 */
const 端末の時間の上限 = () => {
  const 今 = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const 測る = () => {
    const t = 今();
    let 和 = 0;
    const 並び = new Float32Array(4096);
    for (let 回 = 0; 回 < 300; 回++)
      for (let i = 0; i < 4096; i++) {
        並び[i] = 並び[i] * 0.5 + Math.sqrt(i + 回);
        和 += 並び[i];
      }
    // 和を返して、計算が消されないようにする
    return 和 >= 0 ? 今() - t : 0;
  };
  // 1 回目は慣らし（JIT）。残りの速いほうを使う
  測る();
  const 時間 = Math.min(測る(), 測る());
  // PC（Chromium・2026-10-23）で 1.4ms。CPU を 6 倍遅くすると 9.3ms
  const 何倍 = Math.max(1, 時間 / 1.4);
  return Math.min(10 * 60 * 1000, Math.max(60 * 1000, 40 * 1000 * 何倍));
};
const 画像の道具 = require('./ocr/gazou-web');
const { 立ち順を読む2: Decisionで立ち順を読む } = require('./ocr/tachijunDecision');
/** 立ち順を Decision で読む（2026-12-18 本人「やってみて」で検証環境から。12/19 本人「入れる」で本番も。読めないときは今の読み方） */
const 立ち順をDecisionで読む = true;
const { 書き方を見分ける } = require('./ocr/kakikata');
// 板のマスは畳み込みの網（2026-10-09。板ごとに外して測って全結合 98.2% → 99.6〜99.9%。scripts/ocr-cells/tatami.mjs）
const 板の重み = require('../scripts/ocr-cells/omomi-tatami.json');
// 紙のマスも畳み込みの網（2026-10-10。本物の用紙 2 枚を混ぜて学んだ。scripts/ocr-cells/cnn/README.md）
const 紙の重み = require('../scripts/ocr-cells/kami-tatami.json');
// 手書きのノート（1 人 1 列・4 射ずつ）のマスは 3 種類（× ○ 他）の網（2026-10-11。ノートの写真 103 枚で学んだ。scripts/ocr-cells/noto.mjs）
const ノートの重み = require('../scripts/ocr-cells/noto-tatami.json');
// ノートの写真の向き（逆さに撮った写真がある）。下の名前・上の数字の字が正しい向きか（scripts/ocr-cells/noto.mjs）
const ノートの向きの重み = require('../scripts/ocr-cells/noto-muki.json');
// AI の JSON が少し壊れていたら（閉じ括弧の不足など）直してから読む
const { AIのJSONを読む } = require('./ocr/jsonNaoshi');
// 畳み込みの網が迷ったマスだけ、写真で学習済みの網（0.79MB）と混ぜる。重みは読み取りを使うときだけ取りに行く
const { 写真の網の重みを待つ } = require('./ocr/shashinNoMou');
// 検査（e2e/ocrTanmatsu.spec.mjs）から、ブラウザの canvas の道で読めるかを確かめるための入口。
// アプリの動きには関わらない
if (IS_WEB && typeof window !== 'undefined') {
  window.端末の読み取り = {
    画像の道具,
    板の印を読む: async (base64, 板の人数たち, 行数) => {
      const { 板の印を読む } = require('./ocr/yomu');
      const 元 = await 画像の道具.画を読む(base64);
      const 薄い重み = await 写真の網の重みを待つ();
      return 板の印を読む(元, { 板の人数たち, 行数, 回す: 画像の道具.回す, 重み: 板の重み, 薄い重み });
    },
    // 1マスの切り抜きと、網に届く形（20×20）を返す。読み違えたマスを Node と比べるため
    マスを見る: async (base64, 板の人数たち, 行数, 板, 列, 行, 箱たち) => {
      const {
        板ごとの格子,
        箱の大きさ,
        マスの中心y,
        マスの中心x,
      } = require('../scripts/ocr-cells/kiridasu.mjs');
      const { 形にする, 切り取る, 辺 } = require('../scripts/ocr-cells/manabu.mjs');
      const 元 = await 画像の道具.画を読む(base64);
      const 板たち = await 板ごとの格子(元, { 板の人数たち, 行数, 回す: 画像の道具.回す, 箱たち });
      const 格子 = 板たち[板].格子;
      const { 半幅, 半高 } = 箱の大きさ(格子);
      const 左 = Math.max(0, Math.round(マスの中心x(格子, 列, 行)) - 半幅);
      const 上 = Math.max(0, Math.round(マスの中心y(格子, 列, 行)) - 半高);
      const 切 = 切り取る(格子.生.画素, 格子.生.幅, 格子.生.高, 左, 上, 半幅 * 2, 半高 * 2);
      // 板の印を読む と同じ注文で（印の幅が無いと、薄い輪の拾い直しが掛からず本番と違う形になる）
      const 形 = await 形にする(切.画, 切.幅, 切.高, 格子.立て方 ? 'ぎっしり' : undefined, {
        印の幅: 格子.箱の幅 || 格子.印の幅,
      });
      return {
        左,
        上,
        幅: 切.幅,
        高: 切.高,
        切: Array.from(切.画),
        形: Array.from(形.slice(0, 辺 * 辺)),
        画の幅: 元.幅,
        画の高: 元.高,
        印の幅: 格子.印の幅,
        箱の幅: 格子.箱の幅,
      };
    },
    // 格子そのもの（印の位置・行の当てはめ）を Node と見比べるため
    板ごとの格子: (元, 注文) => require('../scripts/ocr-cells/kiridasu.mjs').板ごとの格子(元, 注文),
    紙の印を読む: async (base64, 人数, 立数, 立のマス) => {
      const { 紙の印を読む } = require('./ocr/yomu');
      const 元 = await 画像の道具.画を読む(base64);
      return 紙の印を読む(元, { 人数, 立数, 立のマス, 重み: 紙の重み });
    },
    // 手書きのノート（逆さ … 写真を 180 度回して読む）
    ノートの印を読む: async (base64, 逆さ) => {
      const { ノートの印を読む } = require('./ocr/yomu');
      const 元 = await 画像の道具.画を読む(base64);
      return ノートの印を読む(元, { 重み: ノートの重み, 逆さ });
    },
    // 1 枚の用紙に表が並ぶ紙（男子の記録用紙）
    紙の表たちの印を読む: async (base64, 人数たち, 立数, 立のマス) => {
      const { 紙の表たちの印を読む } = require('./ocr/yomu');
      const 元 = await 画像の道具.画を読む(base64);
      return 紙の表たちの印を読む(元, { 人数たち, 立数, 立のマス, 重み: 紙の重み });
    },
  };
}

/** AI が返した組の日付を「月/日」にそろえる（"4月6日"・"4/6(土)"・"04/06" など）。読めなければ '' */
function 日付をそろえる(日付) {
  const m = String(日付 == null ? '' : 日付).match(/(\d{1,2})\s*[月/／.]\s*(\d{1,2})/);
  return m ? `${Number(m[1])}/${Number(m[2])}` : '';
}

// ─────────────────────────────────────────
// 画像 URI → base64 変換（Web / ネイティブ両対応）
// ─────────────────────────────────────────
async function uriToBase64(uri) {
  const response = await fetch(uri);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result || '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// 氏名の正規化と名寄せは ./ocrNamae に移した（Gemini の名簿照合と合わせて検査するため）
const { normalize, matchArcherName, 名簿で名寄せ, 重なりを外す, 当たった名前 } = require('./ocrNamae');
// 記録表に並べる順（反映と確認画面の目印の両方で使う）と、立の中の位置の呼び名（大前・二的…落）
const { 記録の並びを組む } = require('./ocrNarabi');
const { 立の中の呼び名 } = require('./tachiNoYobina');

const SHOT_LABELS = [
  '壱之立',
  '弐之立',
  '参之立',
  '四之立',
  '伍之立',
  '六之立',
  '七之立',
  '八之立',
  '九之立',
  '拾之立',
];

// ─────────────────────────────────────────
// 的中マークの正規化
//
// アプリ内部の marks は '○'（的中）/ '×'（外れ）/ ''（未記録）の3値。
// 紙の記録は書き手によって表記が揺れるため（丸なら ○◯〇●、
// バツなら ×✕✖x、罰点として / や ＼ を使う流儀もある）、
// AI が読み取った文字を内部表現へ寄せる。
// ─────────────────────────────────────────
const HIT_CHARS = new Set(['○', '◯', '〇', '●', '◎', 'o', 'O', '0', '丸', '当', '中']);
const MISS_CHARS = new Set([
  '×',
  '✕',
  '✖',
  'x',
  'X',
  '・',
  '･',
  '/',
  '／',
  '\\',
  '＼',
  '-',
  'ー',
  'バツ',
  '外',
]);

function normalizeMark(raw) {
  if (raw == null) return '';
  const 文 = String(raw).trim();
  if (文 === '') return '';
  if (HIT_CHARS.has(文)) return '○';
  if (MISS_CHARS.has(文)) return '×';
  // 「○」「×」が他の文字と混ざって返ってきた場合の保険
  const firstHit = [...文].find((一字) => HIT_CHARS.has(一字));
  const firstMiss = [...文].find((一字) => MISS_CHARS.has(一字));
  if (firstHit && !firstMiss) return '○';
  if (firstMiss && !firstHit) return '×';
  return '';
}

/** AI が返した marks 配列を shotsPerRound の長さに正規化する */
function normalizeMarks(rawMarks, shotsPerRound) {
  const src = Array.isArray(rawMarks) ? rawMarks : [];
  const out = Array(shotsPerRound).fill('');
  for (let 番 = 0; 番 < shotsPerRound; 番++) out[番] = normalizeMark(src[番]);
  return out;
}

// 写真から読んだ行のうち、記録表に載せる行。名前が読めなかった行でも、○×が入っていれば載せる（名札の無い人。
// 前は名前の無い行を落としていて、確認画面には居たのに記録表に写らなかった）
const 記録表に載せる行か = (row) =>
  row.status === 'matched' ||
  Boolean(row.rawText && row.rawText.trim() !== '') ||
  (Array.isArray(row.marks) && row.marks.some((印) => normalizeMark(印) !== ''));

// 確認画面で ○× を分ける射数（記録表の太線と同じ 4 射ずつ）と、マスの読み上げ（記録表と同じ言葉）
const { 一立ちの射数, 印の読み } = require('./a11yLabels');

// 立ち順の読み取りで記録表に載せる席（buildArchersArray と同じ。空欄・名前の無い席は載せない）。
// 確認画面の大前〜落は、載せる席だけで数える
const 立ち順に載る席か = (seat) =>
  Boolean(seat) &&
  seat.status !== 'empty' &&
  Boolean(seat.rawText && seat.rawText.trim() !== '') &&
  ((seat.status === 'matched' && Boolean(seat.match)) ||
    seat.status === 'guest' ||
    seat.status === 'ambiguous');

/**
 * 確認画面で、記録表に「合計」「総計」「間隔」の列が入る所に引く線（2026-12-06 本人の案 1・2）。
 * 色と印は記録画面の下のボタン（間隔＝橙の一時停止・計＝緑の Σ）と同じ
 */
function 入る所の線({ 種, 字 }) {
  const 間隔か = 種 === '間隔';
  const 字の色 = 間隔か ? 色.橙_文字 : 色.緑_濃い;
  return (
    <View style={styles.入る所の線} testID={間隔か ? 'ocr-hairu-kankaku' : 'ocr-hairu-kei'}>
      <View style={[styles.入る所の点線, { borderColor: 間隔か ? 色.橙 : 色.緑 }]} />
      {間隔か ? (
        <Ionicons name="pause" size={12} color={字の色} />
      ) : (
        <Text style={[styles.入る所の字, { color: 字の色 }]}>Σ</Text>
      )}
      <Text style={[styles.入る所の字, { color: 字の色 }]}>{字}</Text>
      <View style={[styles.入る所の点線, { borderColor: 間隔か ? 色.橙 : 色.緑 }]} />
    </View>
  );
}

// かかった時間を、保存に添える秒の形にする（全部・Gemini・端末など残り）
const 秒にする = (時間) => {
  const 全部 = 時間 && 時間.始め ? (時間.終わり || Date.now()) - 時間.始め : 0;
  const 丸める = (ms) => Math.round(ms / 100) / 10;
  return {
    全部: 丸める(全部),
    Gemini: 丸める(時間.Gemini),
    Geminiの回数: 時間.Geminiの回数,
    端末など: 丸める(Math.max(0, 全部 - 時間.Gemini)),
  };
};

/**
 * 確かめの画面の名前は長押しで掴むので、iPhone の長押しのメニュー（コピーなど）と文字の選択を出さない。web のときだけ
 *（12/21。iPhone の実機では確かめていない。手元の WebKit では指の動きを作れない）
 */
function 長押しのメニューを出さない() {
  if (typeof document === 'undefined' || !document.head || document.getElementById('osae-kakunin-seki'))
    return;
  const 型 = document.createElement('style');
  型.id = 'osae-kakunin-seki';
  型.textContent =
    '[id^="kakunin-seki-"],[id^="kakunin-seki-"] *{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}';
  document.head.appendChild(型);
}
長押しのメニューを出さない();

/** 確かめの画面の、名前の色の見方（一致・要確認・ゲスト。紙の記録なら、迷ったマスも） */
function 名前の色の凡例({ 迷いあり = false, 迷った名前あり = false }) {
  return (
    <View style={styles.legendRow}>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, { backgroundColor: 色.青の地_2 }]} />
        <Text style={styles.legendText}>一致</Text>
      </View>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, { backgroundColor: 色.赤の地 }]} />
        <Text style={styles.legendText}>要確認</Text>
      </View>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, { backgroundColor: 色.地_F0F0F0 }]} />
        <Text style={styles.legendText}>ゲスト</Text>
      </View>
      {迷った名前あり && (
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.legendDotMayoiName]} />
          <Text style={styles.legendText}>迷った名前</Text>
        </View>
      )}
      {迷いあり && (
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.legendDotMayoi]} />
          <Text style={styles.legendText}>読み取りが迷ったマス</Text>
        </View>
      )}
    </View>
  );
}

/**
 * 立ち順の確かめで、写っているかもしれない部員を入れる所（席の間の ＋）。名前を押して選んでいるあいだだけ出す
 */
function ここに入れる({ onPress }) {
  return (
    <TouchableOpacity style={styles.入れる所} onPress={onPress} accessibilityLabel="ここに入れる">
      <Ionicons name="add" size={18} color={色.黄} />
    </TouchableOpacity>
  );
}

/**
 * 写っているかもしれないのに並びに入らなかった部員（Decision の読み）。黄色で並べ、押すと入れる場所を選ぶ。
 * 12/19 本人「部員かもしれない人みたいな感じで、色付ける」「外れなのに画面に何も出ない…これは絶対になくしたい」
 */
function 写っているかもしれない部員({ 人たち, 置く人, set置く人 }) {
  if (!人たち.length) return null;
  return (
    <View style={styles.かもの段}>
      <Text style={styles.かもの見出し}>写っているかもしれない部員</Text>
      <Text style={styles.かもの説明}>
        {置く人
          ? `${置く人.name}を入れる所の ＋ を押してください`
          : '写真にいれば、名前を押して入れる所を選んでください'}
      </Text>
      <View style={styles.seatRow}>
        {人たち.map((人) => {
          const 選んだ = 置く人 === 人;
          return (
            <TouchableOpacity
              aria-pressed={!!選んだ}
              key={String(人.id)}
              style={[styles.seatChip, styles.かもの名前, 選んだ && styles.かもの名前_選んだ]}
              onPress={() => set置く人(選んだ ? null : 人)}
            >
              <Text style={styles.seatChipText} numberOfLines={2}>
                {選んだ ? 'やめる' : `＋ ${人.name}`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/** 確かめの画面の下の段（撮り直す・記録表に反映する） */
function 確かめの下の段({ 撮り直す, 反映する }) {
  return (
    <View style={styles.previewFooter}>
      <TouchableOpacity style={styles.footerBtnSecondary} onPress={撮り直す}>
        <Text style={styles.footerBtnSecondaryText}>撮り直す</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.footerBtnPrimary} onPress={反映する}>
        <Text style={styles.footerBtnPrimaryText}>記録表に反映する</Text>
      </TouchableOpacity>
    </View>
  );
}

const OCRRecordModal = ({
  visible,
  onClose,
  members = [],
  alumni = [],
  // 区分（学年の無い団体では、人の選択を区分ごとの組にする。src/gakunen.js の 選ぶ組）
  区分たち = [],
  shotsPerRound = 8,
  onApply,
  // いまの記録表で埋まっている射数（いちばん後ろの○×の位置）。射数を合わせるのに使う
  記入済みの射数 = 0,
  // 読んでいる途中で閉じた読み取りが、閉じたあとに届いた（{ 成功, モード }）。記録画面が帯で知らせる
  on裏で届いた,
  // 増えたら、閉じたあとに届いた読み取り（まだ届いていなければ、届いたとき）を捨てる。記録画面の帯の ×
  裏の読みを捨てる合図 = 0,
}) => {
  const [step, setStep] = useState('pick'); // pick | analyzing | dates | preview
  // 写真に日付の違う組が並んでいたとき（ノートの見開き）、どの日を読むか選ぶまで行を取っておく
  const [日付ごとの行, set日付ごとの行] = useState(null);
  // 最初に読んだ結果（利用者が直す前）と、それを取っておいた記録の id。
  // アプリの改善のため、読み取りが終わったら（成功・失敗とも）送った写真と最初の結果を、
  // 反映したら直したあとを、それぞれ取っておく（src/improvementLog.js）
  const 最初の読み取り = React.useRef(null);
  const 読み取りの記録id = React.useRef(null);
  // 読み取りの回。閉じる・読み直すたびに進め、前の回の結果は画面に出さない（ログは送る）。
  // 前は閉じても読み取りが続き、あとで開いた窓に前の写真の結果が出た
  const 読みの回 = React.useRef(0);
  // 読んでいる途中で閉じた読み取り（{ 回, モード, 向き, 写真たち, 届いた }）。閉じても読み続け、届いたら預かって
  // 記録画面に知らせ、次に開いたときに続きから見せる（まだ読んでいれば読み取り中の画面に戻る）。
  // 2026-11-20 本人「閉じても読み続ける」：答えが届く前に閉じた 2 回（51 秒・214 秒）は、どちらも答えが合っていた
  const 裏の読み = React.useRef(null);
  // 読み取り中に「やめる」を押した回（2026-11-25 本人「足す」）。その回の答えは画面に出さず、ログにやめた印を付ける
  const やめた回 = React.useRef(0);
  // 今の段階（確かめの窓を開いているあいだに読み取りが届いたかを、押したときに見る）。描くたびに合わせる
  const 今の段階 = React.useRef(step);
  今の段階.current = step;
  // 閉じたあと、窓の中身をまだ最初の形に戻していない（閉じる動きが終わるのを待っている。閉じる・閉じ終わった）
  const 戻し待ち = React.useRef(false);
  // 読み取り中に待った秒（待つ間の画面に出す）
  const [待った秒, set待った秒] = useState(0);
  // 読みの回ごとの段階（src/ocrDankai.js）。閉じても読み続ける回があるので回ごとに持ち、今の回の分だけ出す
  const [段たち, set段たち] = useState({});
  // 写真を選ぶ画面の流し（読めなかったとき、下にある訳の文まで送る）
  const 選ぶ画面の流し = React.useRef(null);
  // 「撮り直す」を押したあと。次に足した写真で、前の写真を差し替える（前は足していた）
  const 撮り直し中 = React.useRef(false);
  const [差し替える, 差し替えるを置く] = React.useState(false); // 撮り直し中 と同じ（ボタンの字のため）
  // かかった時間（ミリ秒）。遅いときに、Gemini を待ったのか端末で読むのに掛かったのかを後から分けて見る
  const かかった時間 = React.useRef({ 始め: 0, Gemini: 0, Geminiの回数: 0 });
  // Gemini の答え（生の文）。本番で読み違えた写真を、同じ答えで手元に再現して直すために保存に添える（10/13 のノートで要った）
  const Geminiの答えたち = React.useRef([]);
  // 記録表の書き方を Gemini Decision に聞いた結果（src/ocr/kakikata.js。改善のための記録に残す。2026-12-15）
  const 書き方の見分け = React.useRef(null);
  // lineup: ホワイトボードの立ち順表（名前のみ）
  // record: 紙に取った的中記録（名前＋各射の○×）
  const [mode, setMode] = useState('lineup');
  const [images, setImages] = useState([]); // [{uri, base64}]
  const [tachiList, setTachiList] = useState([]); // [{seats:[{rawText,status,match,options}]}]
  // 写っているかもしれないのに並びに入らなかった部員（Decision の読み。src/ocr/tachijunDecision.js の 抜けかもの番）。
  // 確かめの画面の下に黄色で出し、押すと入れる場所を選べる（12/19 本人「部員かもしれない人みたいな感じで、色付ける」）
  const [抜けかも, set抜けかも] = useState([]);
  // 入れる場所を選んでいる人（null なら選んでいない）
  const [置く人, set置く人] = useState(null);
  // 確かめの画面で動かす名前（押して「この名前を動かす」・「もう 1 か所に入れる」）。{ tachiIdx, seatIdx, 足す }
  const [動かす元, set動かす元] = useState(null);
  // 長押しして掴んだ名前と、離すと入る所（{ tachiIdx, seatIdx }。seatIdx の席の前、席の数なら最後）
  const [掴んだ, set掴んだ] = useState(null);
  const [落とす先, set落とす先] = useState(null);
  // record モード用: [{rawText, status, match, options, marks:['○','×','',...]}]
  const [recordRows, setRecordRows] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  // AI が混んでいて（503）、待ってからもう一度読んでいる間だけ true（読み取り中の文を変える）
  const [混み待ち, set混み待ち] = useState(false);
  const [pickerTarget, setPickerTarget] = useState(null); // {tachiIdx, seatIdx}
  const [pickerSearch, setPickerSearch] = useState('');
  // 閉じた組（学年・区分の鍵）。初めはどの組も開いている（高専・6 年制の 5・6 年や区分の組も）
  const [閉じた組, toggleActiveGrade, 閉じた組を置く] = use入れ替える組();
  const [expandedTerms, toggleTerm, setExpandedTerms] = use入れ替える組();

  // 大前がどちらの端かは、道場や大会で違う。1枚の写真に板が2つ写り、
  // それぞれ外側が大前ということもある（リーグの対戦）。読む前に選んでもらう。
  //   '右から' … 右端が大前。右から左へ読む
  //   '左から' … 左端が大前。左から右へ読む
  //   '左右から' … 板が2つ。それぞれ外側が大前（左の板は左から、右の板は右から）
  const [向き, set向き] = useState('右から');
  // 前は選ばせていたが、今は決めてあるもの:
  // ・入れ方 … 読み取った人は、いまの記録表の後ろに足す（置き換えは無くした）
  // ・1射目の側 … 縦の表は「下から」で固定（ヒアリング 2026-09-11：板も紙も黒板も下から。
  //   本番の団体A の板は下から書き足し、合計欄も下から 22→44→65→88→107 と増える）。
  //   取り違えると、その人の○×が丸ごと逆順になる。横書きの紙（1行1人・左から1射目）だけは、
  //   Gemini が返す layout で見分ける
  // ○×をどこで読んだか。'端末' なら板の印を端末で読み替えた。'AI' は Gemini のまま
  const [読み取り元, set読み取り元] = useState('AI');
  // お試しの確かめの画面に出し続ける断り（帯は数秒で消えるので、自分の写真が読み違えられたと思わせない）
  const お試しの見本の断り = お試し中 ? (
    <Text style={[styles.hint, { color: 色.橙_文字 }]} testID="ocr-otameshi-mihon">
      {require('./otameshiYomitori').知らせの文}
    </Text>
  ) : null;
  // 端末が数えた列の数と、AI の人数が合わなかったときの断り（名札の無い列を AI が落とすことがある）
  const [列の断り, set列の断り] = useState('');
  // 端末で○×を読めなかったときの訳。AI の○×は丸に線の向きを取り違えやすいので、確認画面で断る
  const [端末の断り, set端末の断り] = useState('');

  // ゲスト入力用ステート
  const [isEnteringGuest, setIsEnteringGuest] = useState(false);
  const [guestNameInput, setGuestNameInput] = useState('');

  const resetAll = () => {
    setStep('pick');
    setMode('lineup');
    set向き('右から');
    setImages([]);
    setTachiList([]);
    set抜けかも([]);
    set置く人(null);
    set動かす元(null);
    setRecordRows([]);
    setErrorMsg('');
    setPickerTarget(null);
    setPickerSearch('');
    閉じた組を置く(new Set());
    setExpandedTerms(new Set());
    setIsEnteringGuest(false);
    setGuestNameInput('');
  };

  // 読み終えたのに反映しなかった読み取りを、改善のためのログに残す（使われなかった読み取りほど改善に要る）。
  // 元の読み取りの番号を添える。読み取りのログが無い（読む前・読んでいる途中）ときは送らない
  const 使わなかった読み取りを残す = (段階) => {
    const 元 = 読み取りの記録id.current;
    if (!元) return;
    読み取りの記録id.current = null;
    require('./improvementLog').改善のために取っておく('写真読み取り', {
      段階,
      元の読み取り: 元,
      モード: mode,
      そのときの画面: step,
    });
  };

  const 閉じる = (反映した) => {
    // 読み取りの途中なら、閉じても読み続ける。その回を預け、届いたら記録画面に知らせ、次に開いたときに続きから見せる
    //（前は捨てていた。読み終えた分のログは前から送っている。analyzeImages）
    const 読み続ける = !反映した && step === 'analyzing';
    if (読み続ける) {
      裏の読み.current = { 回: 読みの回.current, モード: mode, 向き, 写真たち: images, 届いた: null };
      // 預けている間は、自動更新で読み込み直さない（UpdateBar）
      待ち.預けた読み取りを置く(true);
    }
    読みの回.current++;
    撮り直し中.current = false;
    差し替えるを置く(false);
    if (!反映した) 使わなかった読み取りを残す('閉じた');
    読み取りの記録id.current = null;
    // 写真の画素の控え（1 枚で数十 MB）も手放す。読み続けるときは、端末の読み取りがまだ使うので残す
    if (!読み続ける && typeof 画像の道具.控えを手放す === 'function') 画像の道具.控えを手放す();
    // 窓の中身を最初の形に戻すのは、閉じる動き（下へ滑る）が終わってから（閉じ終わった）。前はここで戻していて、
    // 反映を押すたびに、滑っていく窓に「画像から立ち順を登録」の最初の画面が一瞬映った（12/6 ホームページの動画で気づいた）。
    // 滑っている間は RN-web が窓に pointer-events: none を付けるので、残った「記録表に反映する」は押せない
    戻し待ち.current = true;
    if (onClose) {
      onClose();
    }
  };
  const handleClose = () => 閉じる(false);
  const 閉じ終わった = () => {
    if (!戻し待ち.current) return;
    戻し待ち.current = false;
    resetAll();
  };

  // 確かめの画面の「撮り直す」と、日付を選ぶ画面の「写真を選び直す」。今の写真は残し（向きを替えて読み直せる）、次に足した写真で差し替える
  const 撮り直す = () => {
    使わなかった読み取りを残す('撮り直した');
    撮り直し中.current = true;
    差し替えるを置く(true);
    set日付ごとの行(null);
    setStep('pick');
  };
  // 読み取り中の「やめる」（2026-11-25 本人「足す」）。閉じても読み続ける（11/20）ようにしたので、撮り間違いに気づいても
  // 今の読み取りが終わるまで別の写真で読み直せなかった（前は × でやめられた）。確かめてから今の回を捨て、写真を選ぶ画面に戻る。
  // 写真は残す（同じ写真で向きを替えて読み直せる。撮り間違えた写真は × で外す）。撮り直すと違って、次に足した写真で
  // 差し替えはしない（ボタンは「写真を追加する」なので、足したつもりが差し替わると戸惑う）。
  // 届いた答えは画面に出さず、ログだけ送る（やめた印。中継へ送った呼び出しは止められないので、枠は使ったまま）
  const 読み取りをやめる = () => {
    Alert.alert('読み取りを中止しますか？', 'この読み取りを中止して、写真を選び直します。', [
      { text: '続ける', style: 'cancel' },
      {
        text: '読み取りを中止',
        style: 'destructive',
        onPress: () => {
          // 確かめているあいだに届いて確かめの画面になっていたら、何もしない（届いた結果を黙って捨てない）
          if (今の段階.current !== 'analyzing') return;
          やめた回.current = 読みの回.current;
          読みの回.current++;
          set混み待ち(false);
          setErrorMsg('');
          setStep('pick');
        },
      },
    ]);
  };
  const 写真を足す = (一枚) => {
    if (撮り直し中.current) {
      撮り直し中.current = false;
      差し替えるを置く(false);
      setImages([一枚]);
      return;
    }
    setImages((prev) => [...prev, 一枚]);
  };
  // × と戻るボタン（と web の Esc）で閉じるとき。読んだあとは、捨ててよいかを聞く。読み直しには時間がかかる
  //（2026-09-26 は戻るだけだった。× も聞くのは 12/31 本人）。
  // 読んでいる途中は、閉じても読み続ける（捨てない）ので聞かない（2026-11-20）
  const 閉じようとしたとき = () => {
    if (step === 'pick' || step === 'analyzing') {
      handleClose();
      return;
    }
    Alert.alert('読み取った内容を捨てますか？', '閉じると、読み取った結果と編集した内容は残りません。', [
      { text: '続ける', style: 'cancel' },
      { text: '捨てて閉じる', style: 'destructive', onPress: handleClose },
    ]);
  };

  // 開いたとき、閉じたあとも読み続けた読み取りがあれば、続きから見せる（届いていれば結果、まだなら読み取り中の画面）
  React.useEffect(() => {
    if (!visible) return;
    // 閉じる動きが終わる前に開き直した（閉じ終わったが呼ばれていない）ときは、ここで最初の形に戻す
    閉じ終わった();
    const 裏 = 裏の読み.current;
    if (!裏) return;
    裏の読み.current = null;
    // 窓に出したので預かりは終わり（読み取り中に戻したときは、窓が開いているので自動更新は待つ）
    待ち.預けた読み取りを置く(false);
    setMode(裏.モード);
    set向き(裏.向き);
    setImages(裏.写真たち);
    const 届いた = 裏.届いた;
    if (!届いた) {
      // まだ読んでいる。その回を画面につなぎ直す（届いたら、いつもどおり確かめの画面に出る）
      読みの回.current = 裏.回;
      setStep('analyzing');
      return;
    }
    if (届いた.記録id) 読み取りの記録id.current = 届いた.記録id;
    if (届いた.読み取り元) set読み取り元(届いた.読み取り元);
    set端末の断り(届いた.端末の断り || '');
    set列の断り(届いた.列の断り || '');
    if (届いた.種類 === 'preview') {
      if (裏.モード === 'record') setRecordRows(届いた.recordRows || []);
      else {
        setTachiList(届いた.tachiList || []);
        set抜けかも(届いた.抜けかも || []);
        set置く人(null);
        set動かす元(null);
      }
      setStep('preview');
    } else if (届いた.種類 === 'dates') {
      set日付ごとの行(届いた.日付ごとの行);
      setStep('dates');
    } else {
      // 読めなかった・失敗した。写真はそのまま残し、文を出す（同じ写真ですぐ読み直せる）
      setErrorMsg(届いた.誤り文 || '');
      setStep('pick');
    }
  }, [visible]);

  // 帯を出しておく長さが過ぎた：閉じたあとも読み続けた読み取りを捨てる
  //（まだ届いていなければ、届いても知らせない。ログは前のとおり送る）
  React.useEffect(() => {
    if (!裏の読みを捨てる合図 || visible || !裏の読み.current) return;
    裏の読み.current = null;
    待ち.預けた読み取りを置く(false);
    if (typeof 画像の道具.控えを手放す === 'function') 画像の道具.控えを手放す();
  }, [裏の読みを捨てる合図]);

  // 読めなかったときは、訳の文と「この画像で解析する」が見えるところまで送る。訳は写真の下にあり、
  // 窓は上から出るので、スマホでは開いたままだと見えなかった（閉じたあとの帯の［見る］で開いたときも同じ）
  React.useEffect(() => {
    if (!visible || step !== 'pick' || !errorMsg) return undefined;
    // 1 回だけだと、iPhone の横向きでは中身の高さが決まる前に送り終わり、文が画面の外のままだった（12/24）
    const 時計たち = [50, 300, 800].map((ms) =>
      setTimeout(() => 選ぶ画面の流し.current?.scrollToEnd?.({ animated: false }), ms)
    );
    return () => 時計たち.forEach(clearTimeout);
  }, [visible, step, errorMsg]);

  // 読み取り中に待った秒を数える（待つ間の画面に出す）
  React.useEffect(() => {
    if (!visible || step !== 'analyzing') {
      set待った秒(0);
      return undefined;
    }
    const 数える = () =>
      set待った秒(Math.max(0, Math.floor((Date.now() - (かかった時間.current.始め || Date.now())) / 1000)));
    数える();
    const 時計 = setInterval(数える, 1000);
    return () => clearInterval(時計);
  }, [visible, step]);

  // Realtime同期の反映タイミング等で同一IDのメンバーが重複して配列に含まれるケースがあるため、
  // ID単位で重複除去してから名寄せ候補として使う（重複していると完全一致でも「要確認」に落ちてしまうため）
  const allCandidates = useMemo(() => {
    const raw = [
      // 名簿の中の卒業・退部した人にも卒業生の印を付ける（名前が同じなら現役を先に当てる。src/ocrNamae.js）
      ...members.map((部員) => ({ ...部員, isAlumni: !学.現役か(部員) })),
      ...alumni.map((卒業生) => ({ ...卒業生, isAlumni: true })),
    ];
    const dedupMap = new Map();
    raw.forEach((人) => {
      const key = 人.id != null ? `${人.isAlumni ? 'a' : 'm'}:${人.id}` : null;
      if (key) {
        dedupMap.set(key, 人);
      } else {
        // idが無い異常データは念のため残す（除外すると登録漏れになるため）
        dedupMap.set(`no-id:${dedupMap.size}`, 人);
      }
    });
    return Array.from(dedupMap.values());
  }, [members, alumni]);

  // すでに選ばれているメンバーの ID（人の選択の窓で、選んだ人に印を付ける）
  const selectedMemberIds = useMemo(() => {
    const ids = new Set();
    tachiList.forEach((tachi) => {
      tachi.seats.forEach((seat) => {
        if (seat.status === 'matched' && seat.match?.id) {
          ids.add(seat.match.id);
        }
      });
    });
    // 紙の記録は行ごとに名前を合わせる。立ち順だけ見ていると、選んだ人に印が付かない
    recordRows.forEach((row) => {
      if (row && row.status === 'matched' && row.match?.id) ids.add(row.match.id);
    });
    return ids;
  }, [tachiList, recordRows]);

  // ─────────────────────────────────────────
  // 画像選択（追加撮影で複数枚対応）
  // ─────────────────────────────────────────
  const pickImage = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'image/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const asset = result.assets[0];
      const base64 = await uriToBase64(asset.uri);
      写真を足す({ uri: asset.uri, base64 });
    } catch (誤り) {
      console.error('[OCRRecordModal] Image pick error:', 誤り);
      setErrorMsg('画像の選択に失敗しました。');
    }
  };

  // ─────────────────────────────────────────
  // カメラ撮影（その場でホワイトボードを撮影して直接追加）
  // ─────────────────────────────────────────
  const captureImage = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setErrorMsg('カメラの利用が許可されていません。端末の設定からカメラへのアクセスを許可してください。');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions ? ImagePicker.MediaTypeOptions.Images : ['images'],
        quality: 0.8,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const asset = result.assets[0];
      const base64 = asset.base64 ? asset.base64 : await uriToBase64(asset.uri);
      写真を足す({ uri: asset.uri, base64 });
    } catch (誤り) {
      console.error('[OCRRecordModal] Camera capture error:', 誤り);
      setErrorMsg('カメラの起動に失敗しました。');
    }
  };

  // 読み取りが終わったら、送った写真と結果を取っておく。反映せずにやり直した・閉じた読み取りや、
  // 読めなかった読み取りも残す（使えなかった読み取りほど改善に要る。2026-09-26 に運用者から）。待たない
  // 立ち順を Decision で読んだ様子（読み取りの記録に添える。読み方・秒・回数・色の理由・失敗の訳）
  const 立ち順のDecision = React.useRef(null);
  const 読み取りを取っておく = (中身) => {
    const 記録 = require('./improvementLog');
    const id = 記録.新しいid();
    // 読んでいる途中で閉じた回（閉じた の印がある）は、次に開いた窓の読み取りとして扱わない
    if (!中身 || !中身.閉じた) 読み取りの記録id.current = id;
    const 写真たち = (images || []).map((一枚) => 一枚 && 一枚.base64).filter(Boolean);
    // 縮められなければ（読めない形式など）元の写真をそのまま送る（5MB まで）
    Promise.all(
      写真たち.map((b) => 記録.写真を縮める(b).then((小) => 小 || 記録.base64をBlobに(b, 'image/jpeg')))
    )
      .then((縮めた) =>
        記録.改善のために取っておく(
          '写真読み取り',
          Object.assign(
            {
              段階: '読み取り',
              モード: mode,
              写真の枚数: 写真たち.length,
              秒: 秒にする(かかった時間.current),
              Geminiの答え: Geminiの答えたち.current,
              ...(書き方の見分け.current ? { 書き方: 書き方の見分け.current } : {}),
              ...(立ち順のDecision.current ? { Decisionの立ち順: 立ち順のDecision.current } : {}),
            },
            中身
          ),
          縮めた,
          id
        )
      )
      .catch(() => {});
    // 閉じたあとに届いた読み取りは 読み取りの記録id に入れないので、預ける側がこの id を持つ（反映の記録が指す先）
    return id;
  };

  const removeImage = (idx) => {
    setImages((prev) => prev.filter((_, 番) => 番 !== idx));
  };

  // ─────────────────────────────────────────
  // Gemini による画像解析
  // ─────────────────────────────────────────
  const analyzeImages = async () => {
    if (images.length === 0) return;
    // 運営が止めているあいだは送らない（訳は、上の 止めの札）
    if (await 運営の印.止めを確かめる('写真')) return;
    撮り直し中.current = false;
    差し替えるを置く(false);
    // この回の印。閉じたら（読みの回が進んだら）結果は画面に出さず、ログだけ送る
    const この回 = ++読みの回.current;
    const 捨てた = () => 読みの回.current !== この回;
    // 読んでいる途中で閉じた（やめた）回のログには、その印を付ける（読み終えた分は送る）。
    // 印の名前は 閉じた のまま（あとで開いた窓の読み取りとして扱わない目印。読み取りを取っておく）、中身でやめたと分ける
    const 捨てた訳 = () =>
      やめた回.current === この回 ? '読んでいる途中でやめた' : '読んでいる途中で閉じた';
    const 閉じた印 = () => (捨てた() ? { 閉じた: 捨てた訳() } : {});
    // 閉じたあとも読み続けている回か（閉じたときに預けた回）。届いた結果を預け、記録画面に知らせる
    const 裏の回か = () => !!裏の読み.current && 裏の読み.current.回 === この回;
    const 裏で受ける = (届いた) => {
      const 裏 = 裏の読み.current;
      if (!裏 || 裏.回 !== この回 || 裏.届いた) return;
      裏.届いた = 届いた;
      if (on裏で届いた) on裏で届いた({ 成功: 届いた.種類 !== 'pick', モード: 裏.モード });
    };
    かかった時間.current = { 始め: Date.now(), Gemini: 0, Geminiの回数: 0 };
    Geminiの答えたち.current = [];
    書き方の見分け.current = null;
    立ち順のDecision.current = null;
    /** この回の段を始める（前の段は閉じる）。ほかの回の段はこの回と裏で読み続けている回だけ残す */
    const 段へ = (鍵) =>
      set段たち((前) => {
        const 残す = {};
        if (裏の読み.current && 前[裏の読み.current.回]) 残す[裏の読み.current.回] = 前[裏の読み.current.回];
        return { ...残す, [この回]: 段階.段を始める(前[この回] || [], 鍵, Date.now()) };
      });
    // 段階は記録表だけ（立ち順表は AI が 1 回読むだけなので段の行を出さない。src/ocrDankai.js）
    if (mode === 'record') 段へ('形');
    setStep('analyzing');
    setErrorMsg('');

    // お試しモードは写真を読まず、見本の答えで確かめの画面へ（AI・中継へは送らない。src/otameshiYomitori.js）
    if (require('./otameshi').お試し中()) {
      const 見本 = require('./otameshiYomitori');
      const 現役 = members.filter((部員) => 学.現役か(部員));
      setTimeout(() => {
        if (捨てた()) return;
        if (mode === 'record') applyRecordMatching(見本.見本の記録の行(現役, 8));
        else applyMatching(見本.見本の立ち順(現役));
      }, 1200);
      return;
    }

    if (!中継.中継がある()) {
      setErrorMsg(
        'AI機能の設定が見つかりません。運営者（kyudoteamscorenote.dev@gmail.com）にお知らせください。'
      );
      setStep('pick');
      return;
    }

    // 立ち順を Decision だけで読む（検証環境だけ。src/ocr/tachijunDecision.js）。読めない・失敗したときは今の読み方（3.6）へ
    if (IS_WEB && mode === 'lineup' && 立ち順をDecisionで読む && images.length === 1) {
      const 名簿 = allCandidates.filter((人) => !人.isAlumni && 人.name);
      const 送った = Date.now();
      try {
        const 写真 = await 画像の道具.全体を縮める(images[0].base64, undefined, 2400, 0.9, true);
        let 読まない訳 = '名簿の人が 2 人未満';
        const 結果 = await Decisionで立ち順を読む(写真, 名簿, {
          送る: (道, init) => 中継.中継へfetch(道, init),
          訳を受ける: (訳) => {
            読まない訳 = 訳;
          },
        });
        かかった時間.current.Gemini += Date.now() - 送った;
        if (結果) {
          かかった時間.current.Geminiの回数 += 結果.回数;
          立ち順のDecision.current = {
            読み方: 'Decision',
            形: 結果.形,
            秒: 結果.秒,
            回数: 結果.回数,
            各回: 結果.各回,
            抜けの知らせ: 結果.抜けの知らせ,
            理由: 結果.理由,
            色の数: 結果.色の数,
          };
          if (捨てた() && !裏の回か()) return;
          const rawTachi = 結果.立たち.map((立) => ({
            seats: 立.map((席) => 名簿[席.名簿の番].name),
            色: 立.map((席) => 席.色),
            二か所: 立.map((席) => !!席.二か所),
          }));
          const 抜けた人 = (結果.抜けかもの番 || []).map((番) => 名簿[番]).filter(Boolean);
          applyMatching(rawTachi, !捨てた(), 裏の回か() ? 裏で受ける : null, 捨てた訳(), 抜けた人);
          return;
        }
        立ち順のDecision.current = { 読み方: '今の読み方', 訳: 読まない訳 };
      } catch (誤り) {
        かかった時間.current.Gemini += Date.now() - 送った;
        立ち順のDecision.current = {
          読み方: '今の読み方',
          訳: String((誤り && 誤り.message) || 誤り).slice(0, 200),
        };
        console.log(
          '[OCRRecordModal] Decision の立ち順が失敗、今の読み方で読む:',
          立ち順のDecision.current.訳
        );
      }
    }

    let prompt = buildPrompt();
    // 記録表の書き方（1 マスに 2 射を重ねるか 1 射ずつか）を Gemini Decision に聞く（約 1 秒・待つのは 6 秒まで。既定は 2・予備は 1。
    // 2026-12-15・17 本人）。決まれば書き方ごとの指示文で読む（cellStyle の取り違えが消え、板・黒板など 19 枚の ○× が
    // 82.3%→94.9%）。割れた・返らないときは今までの指示文。写真が 2 枚なら 1 枚目で見る
    const 書き方の約束 =
      IS_WEB && mode === 'record'
        ? 書き方を見分ける(images[0].base64, {
            縮める: (b, m) => 画像の道具.全体を縮める(b, m),
            送る: (道, init) => 中継.中継へfetch(道, init),
          })
        : Promise.resolve(null);
    // 写真で学習済みの網の重みは、Gemini を待つあいだに取り寄せる（待つのは 8 秒まで。取れなければ畳み込みの網だけ）
    const 写真の網の重み = IS_WEB ? 写真の網の重みを待つ() : Promise.resolve(null);
    // Gemini に見せる写真。逆さに撮った手書きのノートなら、起こしたものに替えて読み直す。
    // ノートかどうかは端末で見る（Gemini はノートを板（2射）と答えることがある）。Gemini を待つあいだに見ておく
    let 読む写真 = images;
    const 逆さのノート =
      IS_WEB && mode === 'record' && images.length === 1
        ? (async () => {
            const { 逆さのノートか } = require('./ocr/yomu');
            const 元 = await 画像の道具.画を読む(images[0].base64);
            return 逆さのノートか(元, { 重み: ノートの重み, 向きの重み: ノートの向きの重み });
          })().catch((誤り) => {
            console.log(
              '[OCRRecordModal] ノートの向きを見られなかった:',
              String((誤り && 誤り.message) || 誤り)
            );
            return false;
          })
        : Promise.resolve(false);
    // ノートの先読み。逆さでなければ、Gemini を待つあいだにノートの印まで読んでおく（答えが来てからの端末の時間を省く）。
    // ノートでない写真でも読むが、待つあいだのことで、答えが来たあとの時間は延びない
    const ノートの先読み =
      IS_WEB && mode === 'record' && images.length === 1
        ? ノートの先読みを作る(images[0].base64, { 道具: 画像の道具, ノートの重み, ノートの向きの重み })
        : null;
    if (ノートの先読み) 逆さのノート.then((逆さ) => !逆さ && ノートの先読み.始める());
    // 板の下ごしらえも、Gemini を待つあいだに済ませておく（写真を読む・明暗を伸ばす・平らにする。どれも Gemini の答えを使わない）。
    // 答えが来てから同じ写真・同じ形でかけると控えが返る（koushi.mjs・gazou-web.js）。答えは変わらない
    // 写真の控えは 1 枚ぶんなので、1 枚のときだけ（2 枚だと先に読んだ 1 枚目を 2 枚目が追い出す）
    if (IS_WEB && mode === 'record' && images.length === 1)
      images.forEach((img) => {
        画像の道具
          .画を読む(img.base64)
          .then((元) => {
            const 生 = { 画素: 明暗を伸ばす(元.画素), 幅: 元.幅, 高: 元.高 };
            平らにする(生, Math.round(生.幅 / 12));
          })
          .catch(() => {});
      });

    try {
      // 鍵の引数は飾り。中継が本物の鍵に付け替える（baseUrl と Authorization は SDKの設定 が足す）
      const genAI = new GoogleGenerativeAI('chukei');
      const 模型を作る = async (取り直す) =>
        genAI.getGenerativeModel(
          {
            // 2.5-flash は相手校の板で行の数が 14〜17 に揺れ、1 字の姓を別の姓と読んだ。
            // 3.6-flash は同じ写真・同じ指示文で 8+8 行・名寄せ 16/16 が4回とも（2026-09-12）
            model: 'gemini-3.6-flash',
            generationConfig: { responseMimeType: 'application/json' },
          },
          await 中継.SDKの設定(取り直す)
        );
      let model = await 模型を作る(false);
      // 401 で断られたら、証と端末の確かめの印を取り直して 1 回だけ送り直す。同時に読んでいるものは、1 つの取り直しを待つ
      let 取り直し = null;
      const 読む = async (頼み, 頼み方) => {
        try {
          return await model.generateContent(頼み, 頼み方);
        } catch (誤り) {
          if ((頼み方 && 頼み方.signal && 頼み方.signal.aborted) || !中継.証で断られたか(誤り)) throw 誤り;
          取り直し = 取り直し || 模型を作る(true);
          model = await 取り直し;
          return model.generateContent(頼み, 頼み方);
        }
      };

      // 写真の本当の型（D3。前は PNG なども image/jpeg と名乗って送っていた）。中身は原寸のまま
      const 写真の型 = (base64) => {
        const 頭 = String(base64 || '').slice(0, 16);
        if (頭.startsWith('iVBORw0KGgo')) return 'image/png';
        if (頭.startsWith('UklGR')) return 'image/webp';
        if (頭.startsWith('R0lGOD')) return 'image/gif';
        return 'image/jpeg';
      };
      // 考えない：考える量を 0 にして読む（記録表の書き方が 2 射＝板と決まったときの形の読み取りだけ。2026-12-15 に本番の鍵で
      // 書き方ごとの指示文を比べ、板 20 枚で 考える量 0 が 91.6%・既定 82.4%、秒の中央 8 秒・18 秒。ノートは既定が 95.8%・0 が 94.0%
      // なので既定のまま。本人「精度が変わらなければ 0」）
      const 読ませる = async (指示文, 止める, 考えない = false) => {
        const parts = [{ text: 指示文 }];
        読む写真.forEach((img) => {
          parts.push({ inlineData: { mimeType: 写真の型(img.base64), data: img.base64 } });
        });
        const 頼み = 考えない
          ? {
              contents: [{ role: 'user', parts }],
              generationConfig: {
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingBudget: 0 },
              },
            }
          : parts;
        const 頼み方 = 止める ? { signal: 止める } : undefined;
        let result;
        const 送った時刻 = Date.now();
        try {
          result = await 読む(頼み, 頼み方);
        } catch (誤り) {
          // 503（模型が混んでいる）。中継が 2・4・8 秒待って模型を替えながら送り直したうえでの 503。
          // 少しだけ待って、もう一度だけ読む（2026-09-20）。待ちは 3 秒（D2。前は 8 秒で、全体が iPhone の Safari が
          // 切る長さ（約 70 秒の無言）に近づいた）
          if (止める && 止める.aborted) throw 誤り;
          if (!/503/.test(String(誤り?.message || 誤り))) throw 誤り;
          // 中継が締め切り（95 秒）まで待ちきった 503 は読み直さない（重ねると 3 分を超える。11/20 本人「95 秒で打ち切る」）
          if (中継.待ちきったか(誤り, 送った時刻)) throw 誤り;
          set混み待ち(true);
          try {
            await new Promise((r) => setTimeout(r, 3000));
            result = await 読む(頼み, 頼み方);
          } finally {
            set混み待ち(false);
          }
        }
        かかった時間.current.Gemini += Date.now() - 送った時刻;
        かかった時間.current.Geminiの回数++;
        const 答えの文 = result.response.text();
        // 保存は 1 件 256KB まで（中継の決まり）。日本語は 1 字 3 バイトなので 1 答え 1 万 5 千字・3 つまで
        if (Geminiの答えたち.current.length < 3)
          Geminiの答えたち.current.push(String(答えの文 || '').slice(0, 15000));
        return AIのJSONを読む(答えの文);
      };
      // 逆さのノートと分かったら、最初の読み（20〜35 秒）を待たずにやめて、起こした写真ですぐ読み直す（D1）。
      // 前は最初の読みが終わってから送り直していた
      const 最初の止め =
        mode === 'record' && typeof AbortController !== 'undefined' ? new AbortController() : null;
      const 見分け = await 書き方の約束;
      if (見分け) {
        書き方の見分け.current = 見分け;
        console.log('[OCRRecordModal] 書き方:', JSON.stringify(見分け));
        if (見分け.書き方) prompt = buildRecordPrompt(見分け.書き方);
      }
      const 板と決まった = !!(書き方の見分け.current && 書き方の見分け.current.書き方 === '2射');
      const 最初の読み = 読ませる(prompt, 最初の止め ? 最初の止め.signal : undefined, 板と決まった);
      最初の読み.catch(() => {});
      let 起こして読んだ = false;
      let parsed;
      if (最初の止め) {
        const 先 = await Promise.race([
          逆さのノート.then((逆さ) => ({ 逆さ })),
          最初の読み.then(
            () => null,
            () => null
          ),
        ]);
        if (先 && 先.逆さ) {
          try {
            const 起こした = await 画像の道具.写真を逆さにする(images[0].base64);
            最初の止め.abort();
            段へ('向き');
            読む写真 = [{ ...images[0], base64: 起こした }];
            parsed = await 読ませる(prompt, undefined, 板と決まった);
            起こして読んだ = true;
            console.log('[OCRRecordModal] 逆さのノートと分かったので、最初の読みを待たずに起こして読んだ');
          } catch (誤り) {
            // 起こせなかった（最初の読みはやめていない）か、起こした写真の読みが失敗した
            if (!最初の止め.signal.aborted) parsed = await 最初の読み;
            else throw 誤り;
          }
        } else parsed = await 最初の読み;
      } else parsed = await 最初の読み;

      if (mode === 'record') {
        // 新しい形は teams（板ごと）。古い形（rows だけ）も受ける。
        // 板が2つ写っているときは、間に区切りを入れるために team の番号を持たせる
        // teams の配列だけを返してくることがある（起こしたノートの読み直しで出た。10/11）
        const teamsにする = (読み取り) =>
          Array.isArray(読み取り) && 読み取り.length && 読み取り.every((t) => t && Array.isArray(t.rows))
            ? 読み取り
            : Array.isArray(読み取り.teams) && 読み取り.teams.length
              ? 読み取り.teams
              : [
                  {
                    name: '',
                    cellStyle: '1射',
                    tachiPeople: 0,
                    rows: Array.isArray(読み取り.rows) ? 読み取り.rows : [],
                  },
                ];
        // 形の指示文の答えは cells の代わりに ncells（マスの数）。端末の読み取りはマスの数を cells の長さで見るので、
        // 空のマスを並べて渡す（印は端末が読む）
        const マスを並べる = (チームたち) =>
          チームたち.map((チーム) =>
            チーム && Array.isArray(チーム.rows)
              ? {
                  ...チーム,
                  rows: チーム.rows.map((行) =>
                    行 &&
                    !Array.isArray(行.cells) &&
                    Number.isInteger(Number(行.ncells)) &&
                    Number(行.ncells) > 0
                      ? { ...行, cells: Array(Math.min(60, Number(行.ncells))).fill('') }
                      : 行
                  ),
                }
              : チーム
          );
        const 形で読んだ = (読み取り) => マスを並べる(teamsにする(読み取り));
        let 生のteams = 形で読んだ(parsed);
        // 端末が逆さのノートと見たら、起こして読み直す。逆さのままだと Gemini は名前を読み違え、
        // 列の位置（x）も組ごとに左右がばらばらになった（10/11）
        if (!起こして読んだ && (await 逆さのノート)) {
          try {
            段へ('向き');
            const 起こした = await 画像の道具.写真を逆さにする(images[0].base64);
            読む写真 = [{ ...images[0], base64: 起こした }];
            parsed = await 読ませる(prompt, undefined, 板と決まった);
            生のteams = 形で読んだ(parsed);
            console.log('[OCRRecordModal] 逆さのノートを起こして読み直した');
          } catch (誤り) {
            読む写真 = images;
            console.log(
              '[OCRRecordModal] 逆さのノートを起こせなかった:',
              String((誤り && 誤り.message) || 誤り)
            );
          }
        }
        const 板の様子 = (チームたち) =>
          チームたち
            .map(
              (チーム) =>
                `[${チーム.name || ''} 立${チーム.tachiPeople} 大前${チーム.omae || '?'} ${(チーム.rows || []).map((行) => 行.name || '(無名)').join('・')}]`
            )
            .join(' ');
        console.log('[OCRRecordModal] 読んだ板:', 板の様子(生のteams));
        // ○×のマスは端末で読み替える（板でも紙でも）。合わなければ Gemini のまま
        let 端末をあきらめた = false;
        /** @type {number|null} */
        let 端末の上限 = null;
        let 端末で読んだ回数 = 0;
        const 端末で = async (チーム, 箱たち, 行数, 帯の数) => {
          if (!IS_WEB || 端末をあきらめた) return 端末で読む(チーム, 箱たち, 行数, 帯の数);
          段へ(端末で読んだ回数++ === 0 ? '端末' : '端末2');
          if (端末の上限 == null) {
            端末の上限 = 端末の時間の上限();
            console.log('[OCRRecordModal] 端末の読み取りの上限:', Math.round(端末の上限 / 1000), '秒');
          }
          締め切りを置く(端末の上限);
          try {
            const 結果 = await 端末で読む(チーム, 箱たち, 行数, 帯の数);
            // 段ごとに受け止めて「訳」に入れて返す所もある。そのときもあきらめる
            if (結果 && 結果.読み取り元 !== '端末' && 時間切れか(結果.訳)) 端末をあきらめた = true;
            return 結果;
          } catch (誤り) {
            if (!時間切れか(誤り)) throw 誤り;
            端末をあきらめた = true;
            console.log('[OCRRecordModal] 端末の読み取りが時間切れ。AI の答えを使う');
            return { teams: チーム, 読み取り元: 'AI', 訳: 時間切れの訳 };
          } finally {
            締め切りを外す();
          }
        };
        const 端末で読む = async (チーム, 箱たち, 行数, 帯の数) =>
          IS_WEB && !端末をあきらめた
            ? マスを端末で差し替える(チーム, 読む写真, {
                向き,
                道具: 画像の道具,
                重み: 板の重み,
                紙の重み,
                ノートの重み,
                ノートの向きの重み,
                ノートの先読み,
                薄い重み: await 写真の網の重み,
                箱たち,
                行数,
                帯の数,
              })
            : Promise.resolve({
                teams: チーム,
                読み取り元: 'AI',
                訳: 端末をあきらめた ? 時間切れの訳 : 'Web でないので端末の読み取りは使わない',
              });
        let 差し替え = await 端末で(生のteams);
        // 端末が数えた列の数（板ごと）。あとで AI の人数と食い違ったままなら、確認画面で断る
        let 端末の見当 = Array.isArray(差し替え.列の見当たち) ? 差し替え.列の見当たち : null;
        // 人数が板と合わないとき（名札の読めない列を落とした、2枚の板を1つにした）は、
        // もう一度だけ Gemini に読ませる。端末の○×（本物の板で 98〜100%）を、人数の
        // 食い違いだけで捨てないため。添えるのは
        //   ・「板が2つ」を選んだのに teams が1つ → 板の数（2枚）
        //   ・teams の数は合っていて、端末の見当が1人だけ違う → 板ごとの人数
        // 2人以上違うときは端末の見当も怪しい（板をまとめて9人と数えた実例）ので読み直さない
        //「板が2つ」を選んだのに teams が1つのときは、端末で読めていても読み直す
        //（1つの板として並べると、右の板の大前と落が逆になる）
        const 読み直しの注文 = () => {
          if (向き === '左右から' && 生のteams.length === 1) return { 板の数: 2 };
          if (差し替え.読み取り元 !== 'AI') return null;
          const 見当 = 差し替え.列の見当たち;
          if (!Array.isArray(見当) || 見当.length !== 生のteams.length) return null;
          const 違い = 見当.map((数, 番) => Math.abs(数 - 生のteams[番].rows.length));
          return 違い.every((差) => 差 <= 1) && 違い.some((差) => 差 === 1) ? { 列の数たち: 見当 } : null;
        };
        // 板の数を直したあと人数が1人違う、という2段はあるので、2回まで
        for (let 回 = 0; 回 < 2; 回++) {
          const 注文 = 読み直しの注文();
          if (!注文) break;
          console.log('[OCRRecordModal] 読み直す:', 差し替え.訳 || '板の数が違う', 注文);
          段へ('人数');
          try {
            const 二度目 = await 読ませる(
              記録の形の指示文({
                手がかり: buildNameHint(),
                枚数: images.length,
                向き,
                書き方: (書き方の見分け.current && 書き方の見分け.current.書き方) || '',
                ...注文,
              }),
              undefined,
              板と決まった
            );
            const 二度目のteams = 形で読んだ(二度目);
            console.log('[OCRRecordModal] 読み直した板:', 板の様子(二度目のteams));
            const 二度目の差し替え = await 端末で(二度目のteams);
            // 端末で読めたら採る。板の数だけ直ったときも、次の読み直しの土台として採る
            const 採る =
              二度目の差し替え.読み取り元 === '端末' ||
              (注文.板の数 && 二度目のteams.length === 注文.板の数 && 生のteams.length !== 注文.板の数);
            if (!採る) break;
            parsed = 二度目;
            生のteams = 二度目のteams;
            差し替え = 二度目の差し替え;
          } catch (誤り) {
            console.log('[OCRRecordModal] 読み直しに失敗:', String((誤り && 誤り.message) || 誤り));
            break;
          }
        }
        // それでも端末で読めなかった板（印がマスいっぱいで隣と触れ合う相手校の板）は、
        // Gemini に板ごとの○×の範囲（箱）だけを出させ、中を等分して端末で読む。
        // 写真1枚の板のときだけ。箱の数が板の数と合わなければ Gemini のまま
        if (
          差し替え.読み取り元 !== '端末' &&
          IS_WEB &&
          images.length === 1 &&
          生のteams.every((チーム) => !チーム || チーム.cellStyle !== '1射')
        ) {
          console.log('[OCRRecordModal] 端末で読めないので箱を聞く:', 差し替え.訳 || '');
          段へ('箱');
          try {
            const 箱の返事 = await 読ませる(板の箱の指示文({ 板の数: 生のteams.length }));
            console.log('[OCRRecordModal] 箱の返事:', JSON.stringify(箱の返事).slice(0, 400));
            // {"boards":[…]} と頼んでも、配列だけを返してくることがある
            // [{"boards":[…]}] と配列に包んでくることもある（10/12）
            const boards = Array.isArray(箱の返事)
              ? 箱の返事.length === 1 && Array.isArray(箱の返事[0] && 箱の返事[0].boards)
                ? 箱の返事[0].boards
                : 箱の返事
              : Array.isArray(箱の返事 && 箱の返事.boards)
                ? 箱の返事.boards
                : [];
            const 箱たち = boards
              .map((板) => 板 && 板.box_2d)
              .filter((箱) => Array.isArray(箱) && 箱.length === 4);
            // 段の数は 帯の数×帯の中の印の数。Gemini は印が 10 段並ぶ板の cells を 4 や 5 と数えた
            //（帯を 1 マスと見る）ので、cells の数は当てにしない。数えられなければ cells の数のまま
            const 段たち = boards
              .map((板) => Number(板 && 板.bands) * Number(板 && 板.marks_per_band))
              .filter((数) => Number.isInteger(数) && 数 >= 2 && 数 <= 40);
            const 行数 = 段たち.length === boards.length && 段たち.length ? Math.max(...段たち) : undefined;
            // 帯の数（板ごとに同じはず。違えば多いほう）。箱の中の行は帯の線で決めるので渡す
            const 帯たち = boards
              .map((板) => Number(板 && 板.bands))
              .filter((数) => Number.isInteger(数) && 数 >= 1);
            const 帯の数 = 行数 && 帯たち.length === boards.length ? Math.max(...帯たち) : undefined;
            if (箱たち.length === 生のteams.length) {
              // 箱の中の射手の列の数（people）が、最初の読みの行の数と違うなら（題の字を1人に
              // 数えた・名札の無い列を落とした）、人数を添えてもう一度だけ名前と並びを読ませる。
              // 箱は人数で等分するので、人数が違うと列が丸ごとずれる
              const 人数たち = boards.map((板) => Number(板 && 板.people));
              const 違う =
                人数たち.every((数) => Number.isInteger(数) && 数 >= 1) &&
                人数たち.some((人数, 番) => 人数 !== 生のteams[番].rows.length) &&
                人数たち.every((人数, 番) => Math.abs(人数 - 生のteams[番].rows.length) <= 2);
              if (違う) {
                console.log(
                  '[OCRRecordModal] 箱の中の人数が違うので読み直す:',
                  人数たち,
                  '最初',
                  生のteams.map((チーム) => チーム.rows.length)
                );
                段へ('人数');
                try {
                  const 三度目 = 形で読んだ(
                    await 読ませる(
                      記録の形の指示文({
                        手がかり: buildNameHint(),
                        枚数: images.length,
                        向き,
                        書き方: (書き方の見分け.current && 書き方の見分け.current.書き方) || '',
                        列の数たち: 人数たち,
                      }),
                      undefined,
                      板と決まった
                    )
                  );
                  if (
                    三度目.length === 生のteams.length &&
                    三度目.every((チーム, 番) => チーム.rows.length === 人数たち[番])
                  ) {
                    生のteams = 三度目;
                  }
                } catch (誤り) {
                  console.log(
                    '[OCRRecordModal] 人数を添えた読み直しに失敗:',
                    String((誤り && 誤り.message) || 誤り)
                  );
                }
              }
              const 箱で = await 端末で(生のteams, 箱たち, 行数, 帯の数);
              if (箱で.読み取り元 === '端末') {
                差し替え = 箱で;
                console.log(
                  '[OCRRecordModal] 箱で読んだ:',
                  JSON.stringify(箱たち),
                  '段',
                  行数 || '(cells の数)'
                );
              } else {
                console.log('[OCRRecordModal] 箱でも読めなかった:', 箱で.訳 || '');
              }
            } else {
              console.log('[OCRRecordModal] 箱の数が板と合わない:', 箱たち.length, '/', 生のteams.length);
            }
          } catch (誤り) {
            console.log('[OCRRecordModal] 箱を聞けなかった:', String((誤り && 誤り.message) || 誤り));
            差し替え = {
              ...差し替え,
              訳:
                (差し替え.訳 ? 差し替え.訳 + '。' : '') +
                '範囲を聞き直せませんでした（' +
                (/429/.test(String((誤り && 誤り.message) || 誤り)) ? 'AIの利用制限' : '通信エラー') +
                '）',
            };
          }
        }
        // 印つきで読み直す：端末が最後まで ○× を読めなかったら、○× つきの指示文でもう一度だけ読む。
        // 端末がその答え（cells の印・段の数）を手がかりに読めればそれを、読めなければ Gemini の ○× を
        // 黄色の断りつきで出す（形の指示文に替える前と同じ）
        if (差し替え.読み取り元 !== '端末') {
          console.log('[OCRRecordModal] 端末で読めないので、○× つきで読み直す:', 差し替え.訳 || '');
          段へ('印');
          try {
            const 印つき = teamsにする(
              await 読ませる(
                記録の指示文({ 手がかり: buildNameHint(), 射数: shotsPerRound, 枚数: images.length, 向き })
              )
            );
            const 印つきの差し替え = await 端末で(印つき);
            parsed = { teams: 印つき };
            生のteams = 印つき;
            差し替え =
              印つきの差し替え.読み取り元 === '端末'
                ? 印つきの差し替え
                : { ...印つきの差し替え, 訳: 差し替え.訳 || 印つきの差し替え.訳 };
          } catch (誤り) {
            console.log('[OCRRecordModal] ○× つきの読み直しに失敗:', String((誤り && 誤り.message) || 誤り));
          }
        }
        if (差し替え.訳) console.log('[OCRRecordModal] 端末の読み取りを使わなかった:', 差し替え.訳);
        if (差し替え.組み直した)
          console.log('[OCRRecordModal] 板の数を端末に合わせて組み直した:', 差し替え.組み直した);
        if (Array.isArray(差し替え.列の見当たち)) 端末の見当 = 差し替え.列の見当たち;
        // 確かめの画面に出す断り。閉じたあとも読み続けている回は、預けて次に開いたときに出す
        const 記録の様子 = {
          読み取り元: 差し替え.読み取り元,
          端末の断り: 差し替え.読み取り元 === '端末' ? '' : String(差し替え.訳 || '端末で読めませんでした'),
          列の断り: '',
        };
        {
          const 人数 = 差し替え.teams.reduce((計, チーム) => 計 + ((チーム && チーム.rows) || []).length, 0);
          const 見当 = 端末の見当 ? 端末の見当.reduce((甲, 乙) => 甲 + 乙, 0) : 0;
          // 端末のほうが多い（AI が名札の無い列を落とした）ときだけ断る。少ないのは小計の列を
          // 数え落としただけのことが多い
          記録の様子.列の断り =
            見当 > 人数
              ? `写真には射手の列が${見当}本あるように見えますが、AI は${人数}人しか読めませんでした。名札の無い列や読めない列があれば、その人を記録表で足してください。`
              : '';
        }
        if (!捨てた()) {
          set読み取り元(記録の様子.読み取り元);
          set端末の断り(記録の様子.端末の断り);
          set列の断り(記録の様子.列の断り);
        }
        const teams = 差し替え.teams;
        const rawRows = [];
        teams.forEach((チーム, チームの番) => {
          const 一マス = チーム && チーム.cellStyle === '1射' ? '1射' : '2射';
          // 縦の表（板・縦書きの紙）は下が1射目なので見た目の順を逆にする。
          // 横書きの紙（1行1人）は左が1射目なので、見た目の順のまま
          const 起点 = チーム && チーム.layout === '横' ? '上から' : '下から';
          const 立の人数 = Number(チーム && チーム.tachiPeople) > 0 ? Number(チーム.tachiPeople) : 0;
          (Array.isArray(チーム && チーム.rows) ? チーム.rows : []).forEach((行) => {
            // マスの見た目で返ってきたら、こちらで1射ずつに開く。
            // 開くところまで模型に任せると、射数が倍になったり全部○になった
            const marks =
              Array.isArray(行 && 行.cells) && 行.cells.length
                ? マスを開く(一射目からの順にする(行.cells, 起点), 一マス)
                : Array.isArray(行 && 行.marks)
                  ? 行.marks
                  : [];
            // 端末で読んだときは確からしさが付く。低いマスは確認画面で色を付ける
            const 迷い = Array.isArray(行 && 行.確からしさ)
              ? 迷いを開く(一射目からの順にする(行.確からしさ, 起点), 一マス)
              : [];
            // roster … Gemini が名簿と照合した表記（無ければ null、古い返事なら undefined）
            const roster =
              行 && 'roster' in 行
                ? typeof 行.roster === 'string' && 行.roster.trim()
                  ? 行.roster.trim()
                  : null
                : undefined;
            // 名前の前後の記号（†・* など。名札の汚れや印を字として拾う）は落とす
            const 名 = String((行 && 行.name) || '')
              .replace(/^[^\p{L}\p{N}（(]+/u, '')
              .replace(/[^\p{L}\p{N}）)]+$/u, '');
            rawRows.push({
              name: 名,
              roster,
              marks,
              迷い,
              チーム番号: チームの番,
              立の人数,
              チーム名: (チーム && チーム.name) || '',
              日付: 日付をそろえる(チーム && チーム.date),
            });
          });
        });
        // 氏名も的中も空の行は表の余白なので落とす
        const rows = rawRows.filter(
          (行) =>
            (行 && String(行.name || '').trim() !== '') ||
            (Array.isArray(行?.marks) && 行.marks.some((印) => normalizeMark(印) !== ''))
        );
        if (rows.length === 0) {
          読み取りを取っておく({
            結果: '読めなかった',
            知らせ: '記録表を検出できませんでした',
            ...閉じた印(),
          });
          const 文 = '記録表を検出できませんでした。表全体が入るように撮り直してください。';
          if (捨てた()) return 裏で受ける({ 種類: 'pick', 誤り文: 文 });
          setErrorMsg(文);
          setStep('pick');
          return;
        }
        // 日付の違う組が並んでいたら（ノートの見開き）、どの日を読むか選んでもらう
        const 日付たち = [...new Set(rows.map((行) => 行.日付).filter(Boolean))];
        if (日付たち.length >= 2 && (!捨てた() || 裏の回か())) {
          // 日を選ぶあいだ待った時間は、読み取りの時間に入れない
          かかった時間.current.終わり = Date.now();
          // 閉じたあとも読み続けている回は、日を選ぶ画面を預けて次に開いたときに出す（ログは日を選んだときに送る）
          if (捨てた()) return 裏で受ける({ 種類: 'dates', 日付ごとの行: { 日付たち, rows }, ...記録の様子 });
          set日付ごとの行({ 日付たち, rows });
          setStep('dates');
          return;
        }
        applyRecordMatching(
          rows,
          !捨てた(),
          裏の回か() ? (届いた) => 裏で受ける({ ...届いた, ...記録の様子 }) : null,
          捨てた訳()
        );
        return;
      }

      // 空きごとの組を、立の番号の札で立にまとめる（src/ocrTachiFuda.js）
      const rawTachi = 札で立にまとめる(Array.isArray(parsed.tachi) ? parsed.tachi : []);
      if (rawTachi.length === 0) {
        読み取りを取っておく({
          結果: '読めなかった',
          知らせ: '立ち順表を検出できませんでした',
          ...閉じた印(),
        });
        const 文 = '立ち順表を検出できませんでした。写真を撮り直してください。';
        if (捨てた()) return 裏で受ける({ 種類: 'pick', 誤り文: 文 });
        setErrorMsg(文);
        setStep('pick');
        return;
      }

      applyMatching(rawTachi, !捨てた(), 裏の回か() ? 裏で受ける : null, 捨てた訳());
    } catch (誤り) {
      console.error('[OCRRecordModal] Gemini analyze error:', 誤り);
      const msg = String(誤り?.message || 誤り);
      // 運営が止めていて中継に断られたのは、読み損ねではないので残さない
      const 止めの案内 = await 運営の印.断りの案内('写真', 誤り);
      if (!止めの案内) 読み取りを取っておく({ 結果: '失敗', 誤り: msg.slice(0, 300), ...閉じた印() });
      // 長く待ったあとの通信の切れは、電波ではなく AI の遅さの文にする（src/ocrMatsu.js）
      const 文 =
        止めの案内 || 待ち.読み取りの誤りの文(msg, Date.now() - (かかった時間.current.始め || Date.now()));
      // 閉じたあとに届いた失敗は、閉じたあとも読み続けている回なら預けて知らせる（ほかは前のとおり出さない）
      if (捨てた()) return 裏で受ける({ 種類: 'pick', 誤り文: 文 });
      setErrorMsg(文);
      setStep('pick');
    }
  };

  // ─────────────────────────────────────────
  // プロンプト構築
  // ─────────────────────────────────────────
  /**
   * 読み取りの候補になる名前を、指示文に渡せる形で作る。
   *
   * 渡さないと、模型は写真の字だけを頼りに書き起こす。手書きの氏名は
   * 誤読の主因で、「三宅→大宅」「笹田→箕田」のように崩れる。
   * 候補を先に見せると、迷ったときに名簿の側へ寄る。
   * 読み取ったあとの名寄せ（matchArcherName）は残す。両方効く。
   */
  // 名簿の中の卒業・退部した人は、卒業生の表の人と一緒に後ろの組へ（現役を先に寄せる）
  const buildNameHint = () =>
    名簿の手がかり(
      members
        .filter((部員) => 学.現役か(部員))
        .map((部員) => formatMemberName(部員.name, members))
        .filter(Boolean),
      members
        .filter((部員) => !学.現役か(部員))
        .map((部員) => formatMemberName(部員.name, members))
        .concat(alumni.map((卒業生) => formatMemberName(卒業生.name, alumni)))
        .filter(Boolean)
    );

  // 指示文そのものは src/ocrPrompts.js に置いてある。画面から切り離してあるので、
  // 実物の写真で試して正解と突き合わせられる（scripts/try-ocr.mjs）
  // 記録表は「形」だけを読ませる（○× は端末の網で読む。2026-10-15）。○× を書かせないと答えが短く速くなり、
  // 人数・組の分け方・列の位置（x）もよく合った（3.8・3.7 で確かめた。3.6 は混雑で測れていない）。
  // 端末が ○× を読めなかったときだけ、○× つきの 記録の指示文 で読み直す（下の 印つきで読み直す）
  const buildRecordPrompt = (書き方) =>
    記録の形の指示文({ 手がかり: buildNameHint(), 枚数: images.length, 向き, 書き方 });

  const buildLineupPrompt = () => 立ち順の指示文({ 手がかり: buildNameHint(), 枚数: images.length, 向き });

  const buildPrompt = () => (mode === 'record' ? buildRecordPrompt() : buildLineupPrompt());

  // ─────────────────────────────────────────
  // 認識結果へのメンバー名寄せ適用
  // ─────────────────────────────────────────
  // 画面に出す … 読んでいる途中で閉じた・やめた回は false（ログだけ送り、窓には出さない）。
  // 裏へ … 閉じたあとも読み続けている回なら、結果を預ける先（次に開いたときに確かめの画面に出す）。
  // 捨てた訳 … 画面に出さない回のログの印の中身（閉じた・やめた）
  const applyMatching = (
    rawTachi,
    画面に出す = true,
    裏へ = null,
    捨てた訳 = '読んでいる途中で閉じた',
    抜けた人 = []
  ) => {
    const matched = rawTachi.map((立) => {
      const seats = (Array.isArray(立.seats) ? 立.seats : []).map((rawText, 番) => {
        const 当たり = matchArcherName(rawText, allCandidates);
        // Decision の読みで迷いの残る人は黄色（あいまいな一致と同じ色）にする（src/ocr/tachijunDecision.js）
        const 迷う = Array.isArray(立.色) && 立.色[番] && 当たり.status === 'matched';
        // 2 か所に書いてあるのに 1 か所しか置けなかった人。名前を押すと「もう 1 か所に入れる」が出る
        const 二か所 = Array.isArray(立.二か所) && 立.二か所[番] && 当たり.status === 'matched';
        return {
          rawText: rawText || '',
          ...当たり,
          ...(迷う ? { fuzzy: true } : {}),
          ...(二か所 ? { 二か所: true } : {}),
        };
      });
      return { seats };
    });
    最初の読み取り.current = matched.map((立) =>
      立.seats.map((席) => ({ 読んだ字: 席.rawText, 名前: 当たった名前(席), 状態: 席.status || '' }))
    );
    const 記録id = 読み取りを取っておく({
      結果: '読んだ',
      最初: 最初の読み取り.current,
      ...(画面に出す ? {} : { 閉じた: 捨てた訳 }),
    });
    if (!画面に出す) {
      if (裏へ) 裏へ({ 種類: 'preview', tachiList: matched, 抜けかも: 抜けた人, 記録id });
      return;
    }
    setTachiList(matched);
    set抜けかも(抜けた人);
    set置く人(null);
    set動かす元(null);
    setStep('preview');
  };

  /** 写っているかもしれない部員を、選んだ立の sIdx の席の前（sIdx が席の数なら最後）に入れる */
  const 抜けた人を入れる = (tachiIdx, seatIdx) => {
    if (!置く人) return;
    const 人 = 置く人;
    setTachiList((prev) =>
      prev.map((立, 番) => {
        if (番 !== tachiIdx) return 立;
        const seats = [...立.seats];
        seats.splice(seatIdx, 0, { status: 'matched', match: 人, rawText: 人.name });
        return { ...立, seats };
      })
    );
    set抜けかも((前) => 前.filter((p) => p !== 人));
    set置く人(null);
    set動かす元(null);
  };

  /**
   * 確かめの画面で、名前を別の所へ移す（元.足す なら写して、もう 1 か所に入れる）。
   * 行き先は 先立 の 先番 の席の前（先番が席の数なら最後）。移した名前は見た上なので、迷いの色は消す
   */
  const 名前を移す = (元, 先立, 先番) => {
    setTachiList((prev) => {
      const 席 = prev[元.tachiIdx] && prev[元.tachiIdx].seats[元.seatIdx];
      if (!席 || !prev[先立]) return prev;
      const next = prev.map((立) => ({ ...立, seats: [...立.seats] }));
      const 移す席 = { ...席, fuzzy: false, 二か所: false };
      let 番 = 先番;
      if (元.足す) next[元.tachiIdx].seats[元.seatIdx] = { ...席, fuzzy: false, 二か所: false };
      else {
        next[元.tachiIdx].seats.splice(元.seatIdx, 1);
        if (元.tachiIdx === 先立 && 元.seatIdx < 先番) 番--;
      }
      next[先立].seats.splice(番, 0, 移す席);
      return next;
    });
    set動かす元(null);
  };
  /** 写っているかもしれない部員を選んだ。動かしかけの名前はやめる（残すと、＋ を押したとき別の名前が動く。12/24） */
  const 置く人を選ぶ = (人) => {
    set動かす元(null);
    set置く人(人);
  };
  /** 入れる所の ＋ を押した。動かしている名前があればそれを、無ければ写っているかもしれない部員を入れる */
  const 入れる所を押した = (tachiIdx, seatIdx) =>
    動かす元 ? 名前を移す(動かす元, tachiIdx, seatIdx) : 抜けた人を入れる(tachiIdx, seatIdx);

  // 長押しして掴んだ名前を、指（マウス）に合わせて動かし、離した所へ入れる（画面は web だけ。id で席の位置を測る）。
  // 窓ごと受け止めるので、どこで離しても必ず終わる（記録表の並べ替えで 2026-09-09 に踏んだ「離しても付いてくる」を避ける）
  React.useEffect(() => {
    if (!掴んだ || typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    let 先 = null;
    const 測る = (x, y) => {
      let 近い = null;
      let 距離 = Infinity;
      document.querySelectorAll('[id^="kakunin-seki-"]').forEach((el) => {
        const m = el.id.match(/^kakunin-seki-(\d+)-(\d+)$/);
        if (!m) return;
        const 枠 = el.getBoundingClientRect();
        const 横 = (枠.left + 枠.right) / 2;
        // 段（縦）の違いを重く見る。同じ段のいちばん近い名前の、左右どちらか
        const d = Math.hypot(x - 横, (y - (枠.top + 枠.bottom) / 2) * 2);
        if (d < 距離) {
          距離 = d;
          近い = { tachiIdx: Number(m[1]), seatIdx: Number(m[2]), 横 };
        }
      });
      return 近い
        ? { tachiIdx: 近い.tachiIdx, seatIdx: x < 近い.横 ? 近い.seatIdx : 近い.seatIdx + 1 }
        : null;
    };
    const 動く = (x, y) => {
      先 = 測る(x, y);
      set落とす先(先);
    };
    const 指 = (e) => {
      if (!e.touches || !e.touches[0]) return;
      // 掴んでいる間は、画面を流さない
      if (e.cancelable) e.preventDefault();
      動く(e.touches[0].clientX, e.touches[0].clientY);
    };
    const 鼠 = (e) => 動く(e.clientX, e.clientY);
    const 終える = () => {
      set掴んだ(null);
      set落とす先(null);
    };
    const 離す = () => {
      if (先) 名前を移す(掴んだ, 先.tachiIdx, 先.seatIdx);
      終える();
    };
    window.addEventListener('touchmove', 指, { passive: false });
    window.addEventListener('mousemove', 鼠);
    window.addEventListener('touchend', 離す);
    window.addEventListener('mouseup', 離す);
    window.addEventListener('touchcancel', 終える);
    return () => {
      window.removeEventListener('touchmove', 指);
      window.removeEventListener('mousemove', 鼠);
      window.removeEventListener('touchend', 離す);
      window.removeEventListener('mouseup', 離す);
      window.removeEventListener('touchcancel', 終える);
    };
  }, [掴んだ]);

  // ─────────────────────────────────────────
  // 紙の記録：認識結果へのメンバー名寄せ適用
  // ─────────────────────────────────────────
  // 裏へ … 閉じたあとも読み続けている回なら、結果を預ける先（applyMatching と同じ）
  const applyRecordMatching = (
    rawRows,
    画面に出す = true,
    裏へ = null,
    捨てた訳 = '読んでいる途中で閉じた'
  ) => {
    // 名寄せは Gemini の照合（roster）を主にし、同じ人に寄った2行目からは「もしかして」に落とす
    const 名寄せ = 重なりを外す(
      rawRows.map((行) => ({
        rawText: String(行?.name || ''),
        ...名簿で名寄せ(String(行?.name || ''), 行?.roster, allCandidates),
      }))
    );
    const rows = rawRows.map((行, 番) => {
      const rawText = String(行?.name || '');
      const 名寄せの結果 = 名寄せ[番];
      // 確認画面では写真で読めた射数のぶんを見せる（設定の射数で切らない）
      const 見せる射数 = Math.max(
        1,
        Array.isArray(行?.marks) ? 行.marks.length : 0,
        Number(記入済みの射数) || 0
      );
      return {
        rawText,
        ...名寄せの結果,
        marks: normalizeMarks(行?.marks, 見せる射数),
        // 端末の読み取りが迷ったマス（射ごと）。押して直したら消える
        迷い: Array.from({ length: 見せる射数 }, (_, 番) => Boolean(行?.迷い?.[番])),
        // AI が読み取った実際の列数。設定と食い違う場合に警告を出すため保持する
        detectedShots: Array.isArray(行?.marks) ? 行.marks.length : 0,
        // 板が2つ写っていたときの、どちらの板か。立の切れ目に「計」を入れるための人数
        チーム番号: Number(行?.チーム番号) || 0,
        立の人数: Number(行?.立の人数) || 0,
        // 板に書いてあったチーム名（大学名）。記録表の区切りに付ける
        チーム名: String(行?.チーム名 || '').trim(),
      };
    });
    最初の読み取り.current = rows.map((行) => ({
      読んだ字: 行.rawText,
      名前: 当たった名前(行),
      状態: 行.status || '',
      印: 行.marks,
      迷い: 行.迷い,
      チーム番号: 行.チーム番号,
      チーム名: 行.チーム名,
    }));
    const 記録id = 読み取りを取っておく({
      結果: '読んだ',
      最初: 最初の読み取り.current,
      ...(画面に出す ? {} : { 閉じた: 捨てた訳 }),
    });
    if (!画面に出す) {
      if (裏へ) 裏へ({ 種類: 'preview', recordRows: rows, 記録id });
      return;
    }
    setRecordRows(rows);
    setStep('preview');
  };

  // 射数は設定に縛らず、「写真で読めた射数」と「いまの記録表で埋まっている射数」の
  // 多いほうに合わせる（設定より多ければ記録表を広げ、少なければ縮める。埋まった
  // マスは消えない）。以前は設定の射数で切り捨てていて、20射の板を8射の設定で
  // 読むと後ろが落ちていた
  const 合わせる射数 = useMemo(() => {
    if (mode !== 'record' || recordRows.length === 0) return shotsPerRound;
    const 写真 = Math.max(0, ...recordRows.map((行) => Number(行.detectedShots) || 0));
    return Math.max(1, 写真, Number(記入済みの射数) || 0);
  }, [mode, recordRows, shotsPerRound, 記入済みの射数]);

  // 確認画面の目印（2026-12-06 本人「どれが何射目か分かりづらい・間隔などを入れる所が分からない」）。
  // 反映と同じ組み方で、記録表の右端からの順に並べる（立・大前〜落・合計／総計／間隔が入る所）
  const 記録の目印 = useMemo(() => 記録の並びを組む(recordRows, 記録表に載せる行か), [recordRows]);
  // 名前も○×も無くなった行（○×を全部消したなど）は記録表に入らない。確認画面の最後に残して戻せるようにする
  const 載らない行 = useMemo(
    () => recordRows.map((_, 番) => 番).filter((番) => !記録表に載せる行か(recordRows[番])),
    [recordRows]
  );

  /** プレビュー上で ○ → × → 未記録 を切り替える */
  const toggleRecordMark = (rowIdx, markIdx) => {
    setRecordRows((prev) =>
      prev.map((row, 番) => {
        if (番 !== rowIdx) return row;
        const marks = [...row.marks];
        marks[markIdx] = marks[markIdx] === '' ? '○' : marks[markIdx] === '○' ? '×' : '';
        // 見た上で触ったので、迷いの色は消す
        const 迷い = Array.isArray(row.迷い)
          ? row.迷い.map((値, 番) => (番 === markIdx ? false : 値))
          : row.迷い;
        return { ...row, marks, 迷い };
      })
    );
  };

  // 消した行（新しいものが後ろ）。「元に戻す」で 1 行ずつ元の場所へ戻す（2027-01-02 本人）
  const [消した行, 消した行を置く] = useState([]);
  const [写真の窓を見せる, 写真の窓を出す] = useState(false);
  React.useEffect(() => {
    if (step === 'preview') return;
    消した行を置く([]);
    写真の窓を出す(false);
  }, [step]);
  const removeRecordRow = (rowIdx) => {
    消した行を置く((前) => [...前, { 行: recordRows[rowIdx], 番: rowIdx }]);
    setRecordRows((prev) => prev.filter((_, 番) => 番 !== rowIdx));
  };
  const 行を戻す = () => {
    const 戻す = 消した行[消した行.length - 1];
    if (!戻す) return;
    消した行を置く((前) => 前.slice(0, -1));
    setRecordRows((prev) => [...prev.slice(0, 戻す.番), 戻す.行, ...prev.slice(戻す.番)]);
  };
  const 写真を見るボタン = images.length ? (
    <TouchableOpacity
      testID="ocr-shashin"
      accessibilityRole="button"
      onPress={() => 写真の窓を出す(true)}
      style={styles.写真を見る}
    >
      <Ionicons name="image-outline" size={16} color={色.青} />
      <Text style={styles.写真を見るの字}>写真を見る</Text>
    </TouchableOpacity>
  ) : null;

  /** 記録モードで氏名セルにメンバー／ゲストを割り当てる */
  const assignRecordRow = (rowIdx, candidateOrNull) => {
    setRecordRows((prev) =>
      prev.map((row, 番) => {
        if (番 !== rowIdx) return row;
        if (candidateOrNull) {
          return {
            ...row,
            status: 'matched',
            match: candidateOrNull,
            rawText: candidateOrNull.name,
            fuzzy: false,
          };
        }
        return { ...row, status: 'guest', match: null };
      })
    );
  };

  // ─────────────────────────────────────────
  // プレビュー画面でのセル手動修正
  // ─────────────────────────────────────────
  const assignSeat = (tachiIdx, seatIdx, candidateOrNull) => {
    setTachiList((prev) => {
      const next = prev.map((立) => ({ seats: [...立.seats] }));
      if (candidateOrNull) {
        next[tachiIdx].seats[seatIdx] = {
          status: 'matched',
          match: candidateOrNull,
          rawText: candidateOrNull.name,
        };
      } else {
        next[tachiIdx].seats[seatIdx] = { status: 'empty', rawText: '' };
      }
      return next;
    });
    setPickerTarget(null);
    setPickerSearch('');
    setIsEnteringGuest(false);
    setGuestNameInput('');
  };

  const setSeatAsGuest = (tachiIdx, seatIdx, name) => {
    setTachiList((prev) => {
      const next = prev.map((立) => ({ seats: [...立.seats] }));
      next[tachiIdx].seats[seatIdx] = { status: 'guest', rawText: name };
      return next;
    });
    setPickerTarget(null);
    setPickerSearch('');
    setIsEnteringGuest(false);
    setGuestNameInput('');
  };

  // ─────────────────────────────────────────
  // 記録表への反映（空セルのスキップと、無駄な空セパレータ防止）
  // ─────────────────────────────────────────
  /**
   * 区切り・計の列を1つ作る。
   * 種 … "区切り"（チーム名を付けられる）、"計"（その立の合計）、"総計"（手前の計もまとめる。間隔で止まる）
   */
  const 仕切りを作る = (種, チーム名) => ({
    id: generateUUID(),
    name: 種 === '区切り' ? '---' : 種,
    marks: Array(合わせる射数).fill(''),
    arrowLocations: Array(合わせる射数).fill(null),
    gender: '未設定',
    grade: 0,
    isGuest: false,
    isSeparator: 種 === '区切り',
    isTotalCalculator: 種 === '計' || 種 === '総計',
    またぐ合計: 種 === '総計',
    ...(種 === '区切り' && チーム名 ? { teamName: チーム名 } : null),
    lockedBlocks: {},
    lastModified: Date.now(),
  });

  /** 記録表の 1 列（射手）を作る。名簿の人を渡せば、その人の名前・性別・学年を当てる */
  const 射手を作る = (本数, 人 = null) => ({
    id: generateUUID(),
    name: 人 ? 人.name : '',
    marks: Array(本数).fill(''),
    arrowLocations: Array(本数).fill(null),
    gender: (人 && 人.gender) || '未設定',
    grade: 人 && typeof 人.grade === 'number' ? 人.grade : 1,
    ...(人 ? { memberId: 人.id } : null),
    isGuest: false,
    isSeparator: false,
    isTotalCalculator: false,
    lockedBlocks: {},
    lastModified: Date.now(),
  });

  /**
   * 紙の記録から射手配列を作る。並べ方（板の順・立ごとの計・総計・チーム名の区切り）は
   * ocrNarabi の 記録の並びを組む に任せる（確認画面の目印と同じ組み方にするため）。
   */
  const buildRecordArchersArray = () =>
    記録の並びを組む(recordRows, 記録表に載せる行か).map((項) => {
      if (項.種 === '区切り') return 仕切りを作る('区切り', 項.チーム名);
      if (項.種 === '計' || 項.種 === '総計') return 仕切りを作る(項.種);
      const row = recordRows[項.行の番];
      const 名簿の人 = row.status === 'matched' && row.match ? row.match : null;
      return {
        ...射手を作る(合わせる射数, 名簿の人),
        marks: normalizeMarks(row.marks, 合わせる射数),
        // 名簿に当たらなかった人はゲスト（名前が読めなければ「（名前なし）」）
        ...(名簿の人
          ? null
          : {
              name: row.rawText && row.rawText.trim() !== '' ? row.rawText : '（名前なし）',
              isGuest: true,
            }),
      };
    });

  const buildArchersArray = () => {
    const activeTachiLists = [];

    tachiList.forEach((tachi) => {
      const listForThisTachi = [];
      tachi.seats.forEach((seat) => {
        // 空欄（statusがempty、または名前がない）は追加せず無視（何も入れない）。確認画面の大前〜落も同じ席で数える
        if (!立ち順に載る席か(seat)) return;
        if (seat.status === 'matched') listForThisTachi.push(射手を作る(shotsPerRound, seat.match));
        else listForThisTachi.push({ ...射手を作る(shotsPerRound), name: seat.rawText, isGuest: true });
      });
      activeTachiLists.push(listForThisTachi);
    });

    const result = [];
    // 人の入っている立だけを、立ごとに区切りを後ろに置いて並べる。最後の立のあとにも置く（2026-11-20 本人「②と③を入れる」。
    // 前は立の間だけで、最後の立のあとの区切りは毎回手で足していた。最後の立も区切りの鍵で閉じられ、次に読んだ立とつながらない）
    const nonTransientTachi = activeTachiLists.filter((list) => list.length > 0);
    nonTransientTachi.forEach((list) => result.push(...list, 区切りを作る()));

    return result;
  };

  // 読み取った人は、いまの記録表の後ろに足す。何も消えないので確かめは要らない
  const 反映のしかた = '後ろに足す';

  // 反映したとき、直したあとを取っておく。写真と最初の結果は読み取りの記録（元の読み取り）にある。待たない
  const 改善のために取っておく = (反映した射手たち) => {
    require('./improvementLog').改善のために取っておく('写真読み取り', {
      段階: '反映',
      元の読み取り: 読み取りの記録id.current,
      モード: mode,
      読み取り元,
      端末の断り: 端末の断り || '',
      // 間隔・計の列も残す（12/22 本人「記録が不十分」：名前だけだと、立の区切りが写真どおりか控えから確かめられなかった）
      直したあと: (反映した射手たち || [])
        .filter(Boolean)
        .map((射手) =>
          射手.isSeparator
            ? { 間隔: true, ...(射手.teamName ? { チーム名: 射手.teamName } : {}) }
            : 射手.isTotalCalculator
              ? { 計: 射手.name || '計' }
              : { 名前: 射手.name || '', 印: 射手.marks || [] }
        ),
    });
  };

  const handleApply = () => {
    if (mode === 'record') {
      if (recordRows.some((行) => 行.status === 'ambiguous')) {
        Alert.alert(
          '確認が必要です',
          '候補が複数ある名前が残っています。該当の氏名を押して選択してください。'
        );
        return;
      }
      const archers = buildRecordArchersArray();
      if (archers.length === 0) {
        Alert.alert('反映できません', '読み取れた射手がいません。写真を撮り直してください。');
        return;
      }
      // どちらの読み取りかを渡す。呼び出し側の知らせの文言が変わる。
      // 射数は、写真で読めた数といまの記録表で埋まっている数の多いほうに合わせる
      if (onApply) onApply(archers, 'record', 反映のしかた, 合わせる射数);
      改善のために取っておく(archers);
      閉じる(true);
      return;
    }

    const hasAmbiguous = tachiList.some((立) => 立.seats.some((席) => 席.status === 'ambiguous'));
    if (hasAmbiguous) {
      Alert.alert('確認が必要です', '候補が複数ある名前が残っています。該当のマスを押して選択してください。');
      return;
    }
    const archers = buildArchersArray();
    // 全部の席を空にしたとき。前は何も入らないのに「登録しました」と出て、間隔だけ足された（紙の記録の側と同じに。12/31）
    if (archers.length === 0) {
      Alert.alert('反映できません', '記録表に入れる人がいません。名前を選ぶか、写真を撮り直してください。');
      return;
    }
    if (onApply) onApply(archers, 'tachi', 反映のしかた);
    改善のために取っておく(archers);
    閉じる(true);
  };

  // ─────────────────────────────────────────
  // セルの色分け（ステータス別）
  // ─────────────────────────────────────────
  // 名前の一覧を開いている立ち順の席（紙の記録の行なら null）
  const 選んだ席 =
    pickerTarget && pickerTarget.rowIdx == null && tachiList[pickerTarget.tachiIdx]
      ? tachiList[pickerTarget.tachiIdx].seats[pickerTarget.seatIdx]
      : null;
  /** 一覧の「この名前を動かす」「もう 1 か所に入れる」。一覧を閉じて、入れる所の ＋ を出す */
  const 動かすを選んだ = (足す) => {
    set置く人(null);
    set動かす元({ tachiIdx: pickerTarget.tachiIdx, seatIdx: pickerTarget.seatIdx, 足す });
    setPickerTarget(null);
    setPickerSearch('');
  };
  const seatColor = (seat) => {
    if (!seat) return 色.地;
    if (seat.status === 'matched') return seat.fuzzy ? 色.黄の地_2 : 色.青の地_2;
    if (seat.status === 'ambiguous') return 色.赤の地;
    if (seat.status === 'guest') return 色.地_F0F0F0;
    return 色.地_F9F9F9; // empty
  };
  const seatLabel = (seat) => {
    if (!seat) return '選択';
    if (seat.status === 'matched') return seat.match.name;
    if (seat.status === 'ambiguous') return `${seat.rawText}(要選択)`;
    if (seat.status === 'guest') return seat.rawText ? `${seat.rawText}(ゲスト)` : '選択';
    return '選択';
  };

  // 記録の確認画面の 1 人ぶん。位置（大前〜落）の札・名前・的中の数・○×を 4 射ずつ（「1〜4射目」）
  const 記録の行を描く = (rIdx, 位置) => {
    const row = recordRows[rIdx];
    const hits = row.marks.filter((印) => 印 === '○').length;
    const shots = row.marks.filter((印) => 印 !== '').length;
    const 塊の数 = Math.ceil(row.marks.length / 一立ちの射数);
    return (
      <View key={'行' + rIdx} style={styles.recordRow}>
        <View style={styles.recordRowHeader}>
          {!!位置 && (
            <View style={styles.位置の札}>
              <Text style={styles.位置の札の字}>{位置}</Text>
            </View>
          )}
          <TouchableOpacity
            style={[styles.recordNameChip, { backgroundColor: seatColor(row) }]}
            onPress={() => {
              setPickerTarget({ rowIdx: rIdx });
              setPickerSearch(row.status === 'ambiguous' || row.status === 'guest' ? row.rawText || '' : '');
            }}
          >
            <Text style={styles.recordNameText} numberOfLines={1}>
              {seatLabel(row)}
            </Text>
          </TouchableOpacity>
          <Text style={styles.recordScoreText}>
            {hits}/{shots || 合わせる射数}
          </Text>
          <TouchableOpacity
            aria-label={`${rIdx + 1}行目を消す`}
            onPress={() => removeRecordRow(rIdx)}
            style={styles.recordRemoveBtn}
          >
            <Ionicons name="trash-outline" size={18} color={色.赤} />
          </TouchableOpacity>
        </View>
        <View style={styles.markRow}>
          {Array.from({ length: 塊の数 }, (_, 塊) => {
            const 始め = 塊 * 一立ちの射数;
            const 終わり = Math.min(始め + 一立ちの射数, row.marks.length);
            return (
              <View key={塊} style={styles.射の塊}>
                <Text style={styles.射の塊の札}>
                  {終わり - 始め > 1 ? `${始め + 1}〜${終わり}射目` : `${終わり}射目`}
                </Text>
                <View style={styles.射の塊のマス}>
                  {row.marks.slice(始め, 終わり).map((印, 中) => {
                    const mIdx = 始め + 中;
                    return (
                      <TouchableOpacity
                        key={mIdx}
                        style={[
                          styles.markCell,
                          印 === '○' && styles.markCellHit,
                          印 === '×' && styles.markCellMiss,
                          Boolean(row.迷い?.[mIdx]) && styles.markCellMayoi,
                        ]}
                        testID={row.迷い?.[mIdx] ? 'ocr-mayoi-cell' : undefined}
                        accessibilityLabel={`${mIdx + 1}射目 ${印の読み(印)}${row.迷い?.[mIdx] ? ' 要確認' : ''}`}
                        onPress={() => toggleRecordMark(rIdx, mIdx)}
                      >
                        <Text
                          style={[
                            styles.markCellText,
                            印 === '○' && styles.markCellTextHit,
                            印 === '×' && styles.markCellTextMiss,
                          ]}
                        >
                          {印 || '－'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  // メンバーピッカー（アコーディオン表示用）
  const activeMembersSorted = useMemo(() => {
    return members
      .filter((部員) => 学.現役か(部員))
      .filter((部員) => !pickerSearch.trim() || normalize(部員.name).includes(normalize(pickerSearch)))
      .sort(学.名簿の順に比べる);
  }, [members, pickerSearch]);

  // 学年ごと（学年の無い団体は区分ごと）の組
  const activeGroups = useMemo(
    () =>
      学.選ぶ組(activeMembersSorted, null, 区分たち).map((組) => ({
        grade: 組.鍵,
        title: 組.題,
        members: 組.人たち,
      })),
    [activeMembersSorted, 区分たち]
  );

  const alumniByTerm = useMemo(() => {
    // 卒業生は名簿（在籍が卒業の人）と、前の形の卒業生の表の両方から（射手の選択と同じ。src/ArcherActionModal.js）
    const list = members
      .filter((部員) => 学.卒業生か(部員))
      .concat(alumni)
      .filter((卒業生) => !pickerSearch.trim() || normalize(卒業生.name).includes(normalize(pickerSearch)));
    const termMap = {};
    list.forEach((卒業生) => {
      const term = 卒業生.termKi || 999;
      if (!termMap[term]) {
        termMap[term] = [];
      }
      termMap[term].push(卒業生);
    });
    return Object.keys(termMap)
      .sort((甲, 乙) => Number(乙) - Number(甲))
      .map((term) => ({
        term,
        members: termMap[term].sort((甲, 乙) => (甲.name || '').localeCompare(乙.name || '', 'ja')),
      }));
  }, [members, alumni, pickerSearch]);

  // ピッカーは立ち順モード（{tachiIdx, seatIdx}）と記録モード（{rowIdx}）で
  // 対象の指し方が違うため、ここで振り分ける
  const pickAssign = (candidateOrNull) => {
    if (!pickerTarget) return;
    if (pickerTarget.rowIdx != null) {
      assignRecordRow(pickerTarget.rowIdx, candidateOrNull);
      setPickerTarget(null);
      setPickerSearch('');
      return;
    }
    assignSeat(pickerTarget.tachiIdx, pickerTarget.seatIdx, candidateOrNull);
  };

  const pickAssignGuest = (name) => {
    if (!pickerTarget || !name) return;
    if (pickerTarget.rowIdx != null) {
      setRecordRows((prev) =>
        prev.map((row, 番) =>
          番 === pickerTarget.rowIdx ? { ...row, status: 'guest', match: null, rawText: name } : row
        )
      );
      setPickerTarget(null);
      setPickerSearch('');
      setIsEnteringGuest(false);
      setGuestNameInput('');
      return;
    }
    setSeatAsGuest(pickerTarget.tachiIdx, pickerTarget.seatIdx, name);
  };

  const submitGuest = () => {
    const name = guestNameInput.trim();
    if (name && pickerTarget) pickAssignGuest(name);
  };

  return (
    <Modal
      aria-label={mode === 'record' ? '画像から記録を読み取る' : '画像から立ち順を登録'}
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={閉じようとしたとき}
      onDismiss={閉じ終わった}
    >
      <View style={styles.overlay}>
        <View
          style={[styles.container, getShadowStyle({ shadowOpacity: 0.15, shadowRadius: 12, elevation: 12 })]}
        >
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <Ionicons name="camera" size={20} color={色.青} />
              <Text style={styles.headerTitle}>
                {mode === 'record' ? '画像から記録を読み取る' : '画像から立ち順を登録'}
              </Text>
            </View>
            <TouchableOpacity
              testID="ocr-tojiru"
              onPress={閉じようとしたとき}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="閉じる"
            >
              <Ionicons name="close" size={24} color={色.灰} />
            </TouchableOpacity>
          </View>

          {step === 'pick' && (
            <ScrollView ref={選ぶ画面の流し} style={styles.body} contentContainerStyle={{ padding: 16 }}>
              <止めの札 何="写真" style={{ marginBottom: 12 }} />
              <View style={styles.modeRow}>
                <TouchableOpacity
                  aria-pressed={mode === 'lineup'}
                  style={[styles.modeBtn, mode === 'lineup' && styles.modeBtnActive]}
                  onPress={() => {
                    setMode('lineup');
                    setErrorMsg('');
                  }}
                >
                  <Text style={[styles.modeBtnText, mode === 'lineup' && styles.modeBtnTextActive]}>
                    立ち順表
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  aria-pressed={mode === 'record'}
                  style={[styles.modeBtn, mode === 'record' && styles.modeBtnActive]}
                  onPress={() => {
                    setMode('record');
                    setErrorMsg('');
                  }}
                >
                  <Text style={[styles.modeBtnText, mode === 'record' && styles.modeBtnTextActive]}>
                    紙の記録
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.hint}>
                {mode === 'record'
                  ? `的中記録を撮影・選択してください。氏名と1射ごとの○×を読み取り、いまの記録表の後ろに足します。射数は、写真といまの記録表で多いほうに合わせます。1枚に収まらない場合は続けて追加できます。

※ 1射目はいちばん下のマス（横書きの紙は左端）として読みます。読み取った結果は次の画面で必ず確かめてください。`
                  : '立ち順表を撮影・選択してください。1枚に収まらない場合は続けて追加できます。'}
              </Text>

              {/* 大前がどちらの端かは道場や大会で違う。読み違えると並びが丸ごと逆になるので、
                  当てずっぽうにせず選んでもらう */}
              <Text style={styles.settingLabel}>大前はどちら側ですか</Text>
              <View style={styles.modeRow}>
                {[
                  { 値: '右から', 札: '右端が大前' },
                  { 値: '左から', 札: '左端が大前' },
                  { 値: '左右から', 札: '板が2つ（外側が大前）' },
                ].map((選択肢) => (
                  <TouchableOpacity
                    aria-pressed={向き === 選択肢.値}
                    key={選択肢.値}
                    style={[styles.modeBtn, 向き === 選択肢.値 && styles.modeBtnActive]}
                    onPress={() => {
                      set向き(選択肢.値);
                      setErrorMsg('');
                    }}
                  >
                    <Text style={[styles.modeBtnText, 向き === 選択肢.値 && styles.modeBtnTextActive]}>
                      {選択肢.札}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.settingNote}>
                {向き === '左右から'
                  ? 'リーグの対戦などで、板が向かい合って2つ並んでいるときに選んでください。左の板は左から、右の板は右から読み、間に区切りを入れます。'
                  : '写真の中で、大前（一的）の人がどちら側に書かれているかを選んでください。'}
              </Text>

              {images.length > 0 && (
                <View style={styles.thumbRow}>
                  {images.map((img, idx) => (
                    <View key={idx} style={styles.thumbWrap}>
                      <Image source={{ uri: img.uri }} style={styles.thumb} />
                      <TouchableOpacity
                        aria-label={`${idx + 1}枚目の画像を外す`}
                        style={styles.thumbRemove}
                        onPress={() => removeImage(idx)}
                      >
                        <Ionicons name="close-circle" size={20} color={色.赤} />
                      </TouchableOpacity>
                      <Text style={styles.thumbLabel}>{idx + 1}枚目</Text>
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.pickBtnRow}>
                <TouchableOpacity style={[styles.pickBtn, { flex: 1 }]} onPress={captureImage}>
                  <Ionicons name="camera-outline" size={22} color={色.青} />
                  <Text style={styles.pickBtnText}>撮影する</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.pickBtn, { flex: 1 }]} onPress={pickImage}>
                  <Ionicons name="images-outline" size={22} color={色.青} />
                  <Text style={styles.pickBtnText}>
                    {images.length === 0 ? '画像を選択' : 差し替える ? '写真を選び直す' : '写真を追加する'}
                  </Text>
                </TouchableOpacity>
              </View>

              {!!errorMsg && (
                <View style={styles.errorBox}>
                  <Ionicons name="warning" size={16} color={色.赤} />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              )}

              <TouchableOpacity
                style={[styles.analyzeBtn, images.length === 0 && styles.analyzeBtnDisabled]}
                onPress={analyzeImages}
                disabled={images.length === 0}
              >
                <Ionicons name="sparkles" size={18} color={色.白} />
                <Text style={styles.analyzeBtnText}>この画像で解析する</Text>
              </TouchableOpacity>
            </ScrollView>
          )}

          {step === 'analyzing' && (
            <ScrollView style={styles.centerWaku} contentContainerStyle={styles.centerBox}>
              <Text style={styles.段の見出し}>
                {mode === 'record' ? '記録表を読み取っています' : '立ち順表を読み取っています'}
              </Text>
              {/* 段階（2026-12-04 本人。src/ocrDankai.js）。済んだ段に印とかかった秒、今の段に回る印、まだの段は薄く。
                  立ち順表は AI が 1 回読むだけなので段の行は出さず、回る印だけ（12/4 本人） */}
              {mode !== 'record' ? (
                <View style={styles.段の無い印}>
                  <ActivityIndicator size="large" color={色.青} />
                  {混み待ち ? (
                    <Text style={styles.段の添え}>
                      AIが混み合っているので、少し待ってからもう一度送ります
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View style={styles.段の並び} testID="ocr-dankai">
                  {段階.見せる並び(段たち[読みの回.current] || [], 段階.予定の段(IS_WEB)).map((段) => (
                    <View
                      key={段.鍵}
                      style={styles.段の行}
                      testID={`ocr-dankai-${段.鍵}`}
                      accessibilityLabel={段.名}
                    >
                      <View style={styles.段の印}>
                        {段.様子 === '今' ? (
                          <ActivityIndicator size="small" color={色.青} />
                        ) : (
                          <Ionicons
                            name={段.様子 === '済み' ? 'checkmark-circle' : 'ellipse-outline'}
                            size={20}
                            color={段.様子 === '済み' ? 色.緑 : 色.灰_明るい}
                          />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.段の名,
                            段.様子 === '今' && styles.段の名_今,
                            段.様子 === 'まだ' && styles.段の名_まだ,
                          ]}
                        >
                          {段.名}
                        </Text>
                        {段.様子 === '済み' && 段.秒 != null ? (
                          <Text style={styles.段の添え}>{段.秒} 秒</Text>
                        ) : null}
                        {段.様子 === '今' && 混み待ち ? (
                          <Text style={styles.段の添え}>
                            AIが混み合っているので、少し待ってからもう一度送ります
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              )}
              {/* 待った秒と、閉じても読み続けること（2026-11-20 本人「閉じても読み続ける」。src/ocrMatsu.js） */}
              {待った秒 > 0 ? (
                <Text testID="ocr-matta-byou" style={styles.待った秒の字}>
                  {待った秒} 秒
                </Text>
              ) : null}
              {待った秒 >= 待ち.説明を出す秒 ? (
                <Text testID="ocr-matsu-setsumei" style={styles.待つ間の説明}>
                  {待ち.待つ間の説明}
                </Text>
              ) : null}
              {/* 読み取りをやめて写真を選び直す（2026-11-25 本人「足す」。押すと確かめる） */}
              <TouchableOpacity
                testID="ocr-yameru"
                accessibilityRole="button"
                aria-label="読み取りをキャンセル"
                style={styles.やめるボタン}
                onPress={読み取りをやめる}
              >
                <Text style={styles.やめるボタンの字}>キャンセル</Text>
              </TouchableOpacity>
            </ScrollView>
          )}

          {step === 'dates' && 日付ごとの行 && (
            <ScrollView style={styles.body} contentContainerStyle={{ padding: 16 }} testID="ocr-hidzuke">
              <Text style={styles.hint}>写真に日付の違う記録が写っています。どの日の記録を読みますか？</Text>
              {[...日付ごとの行.日付たち, ''].map((日) => {
                const 選んだ行 = 日 ? 日付ごとの行.rows.filter((行) => 行.日付 === 日) : 日付ごとの行.rows;
                return (
                  <TouchableOpacity
                    key={日 || '全部'}
                    style={styles.日付のボタン}
                    onPress={() => {
                      // 選んだ日の組だけ。組の番号は詰め直す（区切りと計は、残った組のあいだにだけ入る）
                      const 番たち = [...new Set(選んだ行.map((行) => 行.チーム番号))];
                      set日付ごとの行(null);
                      applyRecordMatching(
                        選んだ行.map((行) => ({ ...行, チーム番号: 番たち.indexOf(行.チーム番号) }))
                      );
                    }}
                  >
                    <Text style={styles.footerBtnPrimaryText}>
                      {日 ? `${日}（${選んだ行.length}人）` : `全部（${選んだ行.length}人）`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {/* 写真を間違えたとき（2027-01-02 本人。前は × で閉じて最初からだった） */}
              <TouchableOpacity accessibilityRole="button" style={styles.やめるボタン} onPress={撮り直す}>
                <Text style={styles.やめるボタンの字}>写真を選び直す</Text>
              </TouchableOpacity>
            </ScrollView>
          )}

          {step === 'preview' && mode === 'record' && (
            <>
              <ScrollView style={styles.body} contentContainerStyle={{ padding: 16 }}>
                <Text style={styles.hint}>
                  内容を確認してください。氏名を押すと変更、○×のマスを押すと「○ → × →
                  未記録」の順で切り替わります。
                </Text>
                {写真を見るボタン}
                {/* 検査が「端末で読めたか」を見るための印。画面には出ない */}
                <View
                  testID={読み取り元 === '端末' ? 'ocr-yomitori-tanmatsu' : 'ocr-yomitori-ai'}
                  style={{ height: 0 }}
                />
                {お試しの見本の断り}
                {!お試し中 && 読み取り元 !== '端末' && mode === 'record' && (
                  // 端末で読めなかった訳（端末の断り）は「1列のマスの数が少なすぎる」など開発者向けの診断なので画面には出さない。
                  // 訳は改善のための記録（反映・閉じた）とコンソールに残す（11/20 の別の AI の点検）
                  <Text style={[styles.hint, { color: 色.橙_文字 }]} testID="ocr-ai-kotowari">
                    ○×はAIが読みました（端末では読めませんでした）。AIは丸に線の向きを取り違えやすいので、○×をよく確認してください。しばらくして撮り直すと端末で読めることがあります。
                  </Text>
                )}
                {!!列の断り && (
                  <Text style={[styles.hint, { color: 色.橙_文字 }]} testID="ocr-retsu-kotowari">
                    {列の断り}
                  </Text>
                )}

                {合わせる射数 !== shotsPerRound && (
                  <Text style={styles.hint}>
                    射数を{shotsPerRound}射から{合わせる射数}射に合わせます（写真といまの記録表の多いほう）。
                  </Text>
                )}

                <名前の色の凡例
                  迷いあり={recordRows.some((行) => Array.isArray(行.迷い) && 行.迷い.some(Boolean))}
                />

                {記録の目印.map((項, 項の番) => {
                  if (項.種 === '区切り')
                    return (
                      <入る所の線
                        key={'目印' + 項の番}
                        種="間隔"
                        字={`ここに「間隔」の列が入ります${項.チーム名 ? `（${項.チーム名}）` : ''}`}
                      />
                    );
                  if (項.種 === '計' || 項.種 === '総計')
                    return (
                      <入る所の線
                        key={'目印' + 項の番}
                        種="計"
                        字={`ここに「${項.種 === '計' ? '合計' : '総計'}」の列が入ります`}
                      />
                    );
                  return (
                    <React.Fragment key={'目印' + 項の番}>
                      {項.立の番 > 0 && 項.立の中の番 === 0 && (
                        <Text style={styles.立の見出し}>
                          {項.立の番} つ目の立
                          <Text style={styles.立の見出しの人数}>{`  ${項.立の人数} 人`}</Text>
                        </Text>
                      )}
                      {記録の行を描く(項.行の番, 項.位置)}
                    </React.Fragment>
                  );
                })}
                {載らない行.length > 0 && (
                  <Text style={[styles.hint, { marginTop: 4 }]}>
                    次の行は名前も○×も無いので、記録表には入りません。
                  </Text>
                )}
                {載らない行.map((rIdx) => 記録の行を描く(rIdx, ''))}
              </ScrollView>

              {消した行.length ? (
                <View style={styles.戻す帯} testID="ocr-modosu" role="status">
                  <Text style={styles.戻す帯の字} numberOfLines={1}>
                    {`${seatLabel(消した行[消した行.length - 1].行)} の行を削除しました`}
                  </Text>
                  <TouchableOpacity accessibilityRole="button" onPress={行を戻す} hitSlop={8}>
                    <Text style={styles.戻す帯のボタン}>元に戻す</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
              <確かめの下の段 撮り直す={撮り直す} 反映する={handleApply} />
            </>
          )}

          {step === 'preview' && mode !== 'record' && (
            <>
              <ScrollView style={styles.body} contentContainerStyle={{ padding: 16 }} scrollEnabled={!掴んだ}>
                <Text style={styles.hint}>内容を確認してください。色の付いた名前を押して編集できます。</Text>
                {写真を見るボタン}
                {お試しの見本の断り}
                <名前の色の凡例
                  迷った名前あり={tachiList.some((立) =>
                    立.seats.some((席) => 席.status === 'matched' && 席.fuzzy)
                  )}
                />
                {(!!動かす元 || !!掴んだ) && (
                  <View style={styles.動かす知らせ}>
                    <Text style={styles.動かす知らせの字}>
                      {掴んだ
                        ? '入れたい所まで動かして離してください'
                        : `${seatLabel(tachiList[動かす元.tachiIdx]?.seats[動かす元.seatIdx])}を入れる所の ＋ を押してください`}
                    </Text>
                    {!!動かす元 && (
                      <TouchableOpacity onPress={() => set動かす元(null)}>
                        <Text style={styles.動かす知らせのやめる}>やめる</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {tachiList.map((tachi, tIdx) => {
                  // 空欄（status === "empty"）のセルを除外した有効な的のみをカウント
                  const activeSeats = tachi.seats.filter((seat) => seat.status !== 'empty');
                  if (activeSeats.length === 0) return null; // 有効な的が1つもなければこの立ち自体を描画しない
                  // 記録表に載る席だけで大前〜落を数える（名前の無い席は載らない。buildArchersArray と同じ）
                  const 載る席 = tachi.seats.filter(立ち順に載る席か);
                  // 名前を動かして空になった立は出ないので、出ている立だけで番号を数える（「壱之立」の次が「参之立」になっていた。12/24）
                  const 立の番 = tachiList
                    .slice(0, tIdx)
                    .filter((立) => 立.seats.some((席) => 席.status !== 'empty')).length;

                  return (
                    <View key={tIdx} style={styles.tachiBlock}>
                      <Text style={styles.tachiLabel}>{SHOT_LABELS[立の番] || `${立の番 + 1}立目`}</Text>
                      <View style={styles.seatRow}>
                        {tachi.seats.map((seat, sIdx) => {
                          if (seat.status === 'empty') return null; // 空欄の的はプレビュー画面にも何も入れない（表示しない）
                          const 中の番 = 載る席.indexOf(seat);
                          return (
                            <React.Fragment key={sIdx}>
                              {(!!置く人 || !!動かす元) && (
                                <ここに入れる onPress={() => 入れる所を押した(tIdx, sIdx)} />
                              )}
                              {!!落とす先 && 落とす先.tachiIdx === tIdx && 落とす先.seatIdx === sIdx && (
                                <View style={styles.落とす線} />
                              )}
                              <View style={styles.席と位置} nativeID={`kakunin-seki-${tIdx}-${sIdx}`}>
                                <TouchableOpacity
                                  style={[
                                    styles.seatChip,
                                    { backgroundColor: seatColor(seat), userSelect: 'none' },
                                    !!掴んだ &&
                                      掴んだ.tachiIdx === tIdx &&
                                      掴んだ.seatIdx === sIdx &&
                                      styles.掴んだ名前,
                                  ]}
                                  delayLongPress={350}
                                  onLongPress={() => {
                                    set動かす元(null);
                                    set掴んだ({ tachiIdx: tIdx, seatIdx: sIdx });
                                  }}
                                  onPress={() => {
                                    setPickerTarget({ tachiIdx: tIdx, seatIdx: sIdx });
                                    // 要確認・ゲストのセルは、OCRが読み取った文字列をそのまま検索欄に入れて
                                    // 候補（例：渡辺姓の複数人）をすぐ絞り込んだ状態で開く
                                    setPickerSearch(
                                      seat.status === 'ambiguous' || seat.status === 'guest'
                                        ? seat.rawText || ''
                                        : ''
                                    );
                                  }}
                                >
                                  <Text style={styles.seatChipText} numberOfLines={2}>
                                    {seatLabel(seat)}
                                  </Text>
                                </TouchableOpacity>
                                <Text style={styles.席の位置}>
                                  {中の番 >= 0 ? 立の中の呼び名(中の番, 載る席.length) : ''}
                                </Text>
                              </View>
                            </React.Fragment>
                          );
                        })}
                        {(!!置く人 || !!動かす元) && (
                          <ここに入れる onPress={() => 入れる所を押した(tIdx, tachi.seats.length)} />
                        )}
                        {!!落とす先 &&
                          落とす先.tachiIdx === tIdx &&
                          落とす先.seatIdx >= tachi.seats.length && <View style={styles.落とす線} />}
                      </View>
                      {/* 反映すると、立のあとに間隔が入る（最後の立のあとにも。buildArchersArray） */}
                      {載る席.length > 0 && <入る所の線 種="間隔" 字="ここに「間隔」の列が入ります" />}
                    </View>
                  );
                })}
                <写っているかもしれない部員
                  人たち={抜けかも.filter((人) => !selectedMemberIds.has(人.id))}
                  置く人={置く人}
                  set置く人={置く人を選ぶ}
                />
              </ScrollView>

              <確かめの下の段 撮り直す={撮り直す} 反映する={handleApply} />
            </>
          )}
        </View>
      </View>

      {!!pickerTarget && (
        <名前を割り当てる窓
          setPickerTarget={setPickerTarget}
          pickerSearch={pickerSearch}
          setPickerSearch={setPickerSearch}
          閉じた組={閉じた組}
          expandedTerms={expandedTerms}
          isEnteringGuest={isEnteringGuest}
          setIsEnteringGuest={setIsEnteringGuest}
          guestNameInput={guestNameInput}
          setGuestNameInput={setGuestNameInput}
          selectedMemberIds={selectedMemberIds}
          activeGroups={activeGroups}
          alumniByTerm={alumniByTerm}
          toggleActiveGrade={toggleActiveGrade}
          toggleTerm={toggleTerm}
          pickAssign={pickAssign}
          pickAssignGuest={pickAssignGuest}
          submitGuest={submitGuest}
          動かす={選んだ席 && 選んだ席.status !== 'empty' ? () => 動かすを選んだ(false) : null}
          足す={選んだ席 && 選んだ席.二か所 ? () => 動かすを選んだ(true) : null}
        />
      )}
      <写真の窓 見える={写真の窓を見せる} 写真たち={images} 閉じる={() => 写真の窓を出す(false)} />
    </Modal>
  );
};

exports.OCRRecordModal = OCRRecordModal;
exports.区切りを作る = 区切りを作る;
