'use strict';

/**
 * 画面の読み上げ（VoiceOver・TalkBack）とキーボードのための決まりと文（2026-12-31 本人「全部やる」）。
 * 画面にも Firebase にも触れない純粋な関数だけを置く（test/yomiage.test.js）。
 *
 *   押す所の足し物 … 押す部品（Pressable・TouchableOpacity）に足す役割と状態。src/rn.js が全部の押す部品に通す
 *   誤りの結び付け … 入力欄と、その下に出す誤りの文を結ぶ属性
 *   推移を言葉に・図を言葉に … グラフの中身を 1 つの文にする（絵の点は読めないので）
 *   矢所を言葉に … 的の中心から見た場所
 */

const Spaceで選ぶ役割 = ['checkbox', 'radio', 'switch', 'tab'];
const 状態の鍵 = ['expanded', 'checked', 'selected', 'busy'];

/**
 * 押す部品に足す属性。何も足さなくてよければ null。
 * ・中身も名前も無い押す所は、窓の後ろの「押すと閉じる幕」。キーボードと読み上げからは外す（窓には閉じるボタンがある）
 * ・役割が無ければ button。前は付いておらず、読み上げが「ボタン」と言わなかった
 * ・accessibilityState は React Native Web の DOM に届かないので、aria- に写す
 */
function 押す所の足し物(props) {
  if (!props) return null;
  const 名 = props['aria-label'] || props.accessibilityLabel;
  const 中身が無い = props.children == null || props.children === false;
  if (中身が無い && !名 && !props.testID) return { 'aria-hidden': true, tabIndex: -1 };
  if (props.accessible === false) return null;
  let 足す = null;
  if (!props.role && !props.accessibilityRole && props.onPress) 足す = { role: 'button' };
  // チェック・選択肢・切り替えは Space で選ぶのがふつう。React Native Web は、ボタンの役割のときしか Space で押さない
  const 渡された役割 = props.role || props.accessibilityRole;
  if (Spaceで選ぶ役割.includes(渡された役割) && props.onPress && !props.disabled)
    足す = Object.assign(足す || {}, {
      onKeyDown: (出来事) => {
        if (props.onKeyDown) props.onKeyDown(出来事);
        // 中のリンクなどで押した Space は受けない
        if (出来事.key !== ' ' || 出来事.target !== 出来事.currentTarget) return;
        出来事.preventDefault();
        出来事.stopPropagation();
        if (!出来事.repeat) props.onPress(出来事);
      },
    });
  const 状態 = props.accessibilityState;
  if (状態)
    for (const 鍵 of 状態の鍵) {
      if (状態[鍵] === undefined || props[`aria-${鍵}`] !== undefined) continue;
      // button に選んでいるか（aria-selected）は付けられない。押してあるか（aria-pressed）で伝える
      const 役割 = props.role || props.accessibilityRole || 'button';
      const 先 = 鍵 === 'selected' && 役割 === 'button' ? 'aria-pressed' : `aria-${鍵}`;
      if (props[先] !== undefined) continue;
      足す = Object.assign(足す || {}, { [先]: 状態[鍵] });
    }
  return 足す;
}

/**
 * 押せる字（onPress のある Text）に足す属性。React Native Web の Text は、押せても Tab で止まらず、
 * 役割を付けて止まるようにしても Enter では動かない。役割が無ければ、文の中のリンクとして扱う
 */
function 押せる字の足し物(props) {
  if (!props || !props.onPress) return null;
  const 役割 = props.role || props.accessibilityRole || 'link';
  return {
    role: 役割,
    tabIndex: props.tabIndex ?? 0,
    onKeyDown: (出来事) => {
      if (出来事.key !== 'Enter' && !(出来事.key === ' ' && 役割 === 'button')) return;
      if (出来事.repeat) return;
      // 外の押す所（同意の行など）まで一緒に押さない
      出来事.preventDefault();
      出来事.stopPropagation();
      props.onPress(出来事);
    },
  };
}

/** 入力欄と、下に出す誤りの文を結ぶ。文のほうには nativeID に同じ id を付ける */
const 誤りの結び付け = (id, 誤り) => (誤り ? { 'aria-invalid': true, 'aria-describedby': id } : null);

const 数の字 = (数, 単位) =>
  Number.isFinite(Number(数)) && 数 !== null
    ? `${Math.round(Number(数) * 10) / 10}${単位 || ''}`
    : '記録なし';

/** 並んだ点（{名, 値}）を文にする。多いときは最初・最後・最高・最低だけ */
function 並びを言葉に(点たち, 単位) {
  const 有る = (点たち || []).filter((点) => 点 && 点.値 != null && Number.isFinite(Number(点.値)));
  if (!有る.length) return '記録はありません';
  if (有る.length <= 12) return 有る.map((点) => `${点.名} ${数の字(点.値, 単位)}`).join('、');
  const 高い = 有る.reduce((甲, 乙) => (Number(乙.値) > Number(甲.値) ? 乙 : 甲));
  const 低い = 有る.reduce((甲, 乙) => (Number(乙.値) < Number(甲.値) ? 乙 : 甲));
  const 一つ = (頭, 点) => `${頭} ${点.名} ${数の字(点.値, 単位)}`;
  return [
    `${有る.length}件`,
    一つ('最初', 有る[0]),
    一つ('最後', 有る[有る.length - 1]),
    一つ('最高', 高い),
    一つ('最低', 低い),
  ].join('、');
}

/** 系列（{名, 点たち}）の折れ線を文にする。1 本なら名は言わない */
const 推移を言葉に = (題, 系列たち, 単位 = '%') =>
  `${題}。${(系列たち || [])
    .map((系) => (系列たち.length > 1 ? `${系.名}：` : '') + 並びを言葉に(系.点たち, 単位))
    .join('。')}`;

/** AI チャットの図（src/ChatFigure.js の 図）を文にする。知らない形は題だけ */
function 図を言葉に(図) {
  if (!図) return 'グラフ';
  const 題 = 図.題 || 'グラフ';
  const 単位 = 図.単位 || '';
  if (Array.isArray(図.並び))
    return `${題}。${並びを言葉に(
      図.並び.map((項) => ({ 名: 項.名, 値: 項.値 })),
      単位
    )}`;
  if (Array.isArray(図.系列) && 図.系列.some((系) => 系 && Array.isArray(系.点)))
    return 推移を言葉に(
      題,
      図.系列.map((系) => ({ 名: 系.名, 点たち: (系.点 || []).map((点) => ({ 名: 点.x, 値: 点.y })) })),
      単位
    );
  if (Array.isArray(図.区切り))
    return `${題}。${並びを言葉に(
      図.区切り.map((区, 番) => ({ 名: 区.名 || `${番 + 1}番目`, 値: 区.値 })),
      単位 || '%'
    )}`;
  return 題;
}

/** 矢所（的の中心が 0・的のふちが 1）を言葉にする。例：中心から右に 50%、上に 20%、的の内側 */
function 矢所を言葉に(所) {
  if (!所 || !Number.isFinite(所.x) || !Number.isFinite(所.y)) return '';
  const 割 = (数) => Math.round(Math.abs(数) * 100);
  const 横 = 割(所.x) ? `${所.x > 0 ? '右' : '左'}に${割(所.x)}%` : '';
  const 縦 = 割(所.y) ? `${所.y > 0 ? '下' : '上'}に${割(所.y)}%` : '';
  const 場 = [横, 縦].filter(Boolean).join('、');
  const 内 = Math.hypot(所.x, 所.y) <= 1;
  return `${場 ? `中心から${場}` : '中心'}、的の${内 ? '内側' : '外側'}`;
}

/** 指で触る画面か（スマホ・タブレット）。矢印キーが無い */
const 指の画面か = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

/**
 * 矢所の的の読み。指の画面では、読み上げ中に 2 回たたくと真ん中を押したことになる（×は的の内側に置けない）。
 * 前はスマホでも「矢印キーで」と案内していた（2026-12-31 本物の TalkBack で見つけた）
 */
function 的の読み(印, 所, 指 = 指の画面か()) {
  const 使い方 = !指
    ? '矢印キーで点を動かし、Enter で置きます。'
    : 印 === '×'
      ? '置かないときは、そのまま完了を押せます。'
      : '2回たたくと真ん中に置きます。';
  return `的。${使い方}${矢所を言葉に(所) || 'まだ置いていません'}`;
}

module.exports = {
  押す所の足し物,
  押せる字の足し物,
  誤りの結び付け,
  並びを言葉に,
  推移を言葉に,
  図を言葉に,
  矢所を言葉に,
  的の読み,
};
