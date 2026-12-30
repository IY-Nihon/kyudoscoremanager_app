'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { useState, useEffect, useRef, useCallback } = React;
const { Text, StyleSheet, View, TouchableOpacity, ScrollView, Dimensions } = require('./rn');
const { create } = require('zustand');
const AsyncStorage = require('@react-native-async-storage/async-storage').default;
const { Ionicons } = require('./ionicons-only');
const { useScoreStore } = require('./useScoreStore');
const { IS_WEB } = require('./IS_WEB');
const { 手順を作る, 手が出せない: 手が出せないか, 見本の中身を作る } = require('./tutorialSteps');
const { 見える記録数 } = require('./syncRules');
const 役の決まり = require('./yaku');
// 案内の版。手順を作り直したら上げる。上げると、一度見た人にもまた出る
const TUTORIAL_VERSION = '2026-08-13-01';
const 保存キー = 'tutorialDoneVersion';
// 案内の途中で読み込み直されても片付けられるよう、控えは端末にも書いておく。
// 手元に持つだけだと、再読み込みで控えが消え、案内で足した列が残り続ける
const 控えキー = 'tutorialBoardSnapshot';
// ─────────────────────────────────────────
// 目印の登録先。画面側が ref を置き、案内側が位置を測る
// ─────────────────────────────────────────
const 目印帳 = new Map();
/**
 * 触られると困るところに置く蓋（暗幕の帯・説明だけの手順で指した先）。指を受け止めるだけで、押せる部品ではない。
 * 前は空の onPress の TouchableOpacity で、Web ではキーボードの焦点が当たり、読み上げでは名前の無いボタンとして
 * 読まれていた（2026-10-05・U-3）。蓋の下の本物の部品には、前と同じく指が届かない
 */
function 蓋({ style }) {
  return <View style={style} onStartShouldSetResponder={() => true} aria-hidden />;
}

/** 画面側で使う。返ってきた ref を、指してほしい要素に付ける */
function useTutorialTarget(名前) {
  const ref = useRef(null);
  useEffect(() => {
    目印帳.set(名前, ref);
    return () => {
      // 付け替えの途中で他の画面の ref を消さないよう、自分のときだけ外す
      if (目印帳.get(名前) === ref) 目印帳.delete(名前);
    };
  }, [名前]);
  return ref;
}
/**
 * 繰り返しの中で使う登録。タブバーのように数が変わる場所ではフックが使えない
 * （役割でタブ数が変わり、フックの数が変わってしまう）ので、こちらを使う。
 *   ref={(node) => setTutorialTargetNode('タブ.履歴', node)}
 */
function setTutorialTargetNode(名前, node) {
  if (node) 目印帳.set(名前, { current: node });
  else 目印帳.delete(名前);
}
/**
 * 目印が画面の外にあれば、見えるところまで運ぶ。運んだら true。
 *
 * 設定の「矢所」のように、一覧をずっと下へたどらないと出てこない目印がある。
 * 案内の幕が出ているあいだは指でめくれないので、こちらから運んでおかないと、
 * 位置に合わせて置いた吹き出しごと画面の外へ出てしまい、進みようがなくなる。
 */
function 見えるところへ(名前) {
  const ref = 目印帳.get(名前);
  const 節 = ref && ref.current;
  if (!節 || typeof 節.scrollIntoView !== 'function') return false;
  if (typeof 節.getBoundingClientRect !== 'function') return false;
  const 枠 = 節.getBoundingClientRect();
  const 画面高 = (typeof window !== 'undefined' && window.innerHeight) || 0;
  if (!画面高) return false;
  // 吹き出しを上か下に置ける程度に見えていれば、動かさない。
  // 少し見えているだけで済ませると、また画面の端に張り付く
  const ゆとり = 画面高 * 0.35;
  if (枠.top >= ゆとり && 枠.bottom <= 画面高 - ゆとり) return false;
  try {
    節.scrollIntoView({ block: 'center' });
  } catch {
    return false;
  }
  return true;
}
/**
 * 見本の中身が見えるところまで、画面を送る。
 *
 * 分析は絞り込みの札が長く、そのままだと肝心の順位が画面の外に出てしまう。
 * 「的中率の高い順に並びます」と言いながら順位が見えないのでは意味がない。
 * いちばん手前の画面の、縦に流れるところを下まで送る。前は「一番大きいところ」を選んでいて、
 * 設定から案内を始めると、裏に残っている設定の画面のほうを送っていた（2026-12-30）。
 */
function 見本を送る() {
  if (typeof document === 'undefined' || !document.elementsFromPoint) return;
  // 重なりの手前から順に返る。案内の幕や吹き出しは流れないので飛ばされる
  const 手前から = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight * 0.6);
  const 流れる = 手前から.find(
    (節点) =>
      節点.scrollHeight - 節点.clientHeight >= 80 && /(auto|scroll)/.test(getComputedStyle(節点).overflowY)
  );
  if (流れる) 流れる.scrollTop = 流れる.scrollHeight;
}
/** 節をウィンドウ基準で測る。測れなければ null（measureInWindow は画面に無いと呼ばれ返らないことがあるので、400ms で見切る） */
function 節を測る(節) {
  return new Promise((解決) => {
    if (!節 || typeof 節.measureInWindow !== 'function') return 解決(null);
    let 済み = false;
    let 時計 = null;
    const 終わる = (値) => {
      if (!済み) {
        済み = true;
        // 測れたら見切りの時計は要らない（測るたびに 400ms の時計が残っていた）
        if (時計) clearTimeout(時計);
        解決(値);
      }
    };
    時計 = setTimeout(() => 終わる(null), 400);
    try {
      節.measureInWindow((左, 上, 幅, 高さ) => {
        if (typeof 左 !== 'number' || !幅 || !高さ) return 終わる(null);
        終わる({ x: 左, y: 上, 幅, 高さ });
      });
    } catch {
      終わる(null);
    }
  });
}
/** 目印の画面上の位置を測る。測れなければ null */
function 位置を測る(名前) {
  const ref = 目印帳.get(名前);
  return 節を測る(ref && ref.current);
}
// ─────────────────────────────────────────
// 案内の進み具合。設定画面からも始められるよう、外に出してある
// ─────────────────────────────────────────
const use案内 = create((set) => ({
  進行中: false,
  番号: 0,
  // 続きも見ると答えたか。基本の流れだけで終える人が大半なので、
  // 最初は基本だけを出して、最後に尋ねる
  続きも見る: false,
  // 案内を始めたときの盤面。終わったら必ずここへ戻す
  控え: null,
  // これまでに進んだ一番先の手順。「戻る」で読み返しているのかどうかを、
  // これで見分ける。読み返しでは、もう一度操作させない（下の 見返し を参照）
  最高到達: 0,
  // 履歴・分析の手順のあいだだけ入る見本。本物の画面がこれを読んで描く。
  // 差し替えるのは中身だけで、記録ストアにも通信にも触れない
  見本データ: null,
  見本を置く: (値) => set({ 見本データ: 値 }),
  AI開いている: false,
  AI開く: (値) => set({ AI開いている: !!値 }),
  // 「使い方を見る」で選んだ手順の題。null なら最初から全部（基本 → 続きを見るか尋ねる）
  選んだ題: null,
  始める: (控え, 選んだ題 = null) =>
    set({
      進行中: true,
      番号: 0,
      続きも見る: false,
      選んだ題: Array.isArray(選んだ題) && 選んだ題.length ? 選んだ題 : null,
      控え,
      最高到達: 0,
      見本データ: null,
      AI開いている: false,
    }),
  進める: (番) => set((状態) => ({ 番号: 番, 最高到達: Math.max(状態.最高到達, 番) })),
  続きへ: (番) => set((状態) => ({ 続きも見る: true, 番号: 番, 最高到達: Math.max(状態.最高到達, 番) })),
  終える: () =>
    set({
      進行中: false,
      番号: 0,
      続きも見る: false,
      選んだ題: null,
      控え: null,
      最高到達: 0,
      見本データ: null,
      AI開いている: false,
    }),
}));
/**
 * 案内を始める。
 *
 * 案内は本人に実際に押してもらう作りなので、そのままだと本物の記録表に
 * 射手や間隔が足され、射数まで変わってしまう。始める前に盤面を控えておき、
 * 終わったら（スキップでも）必ず元に戻す。
 *
 * ライブ中は始めない。案内中の書き換えが全員の画面に流れてしまうため。
 * 戻り値は 'はじめた' か 'ライブ中'。
 */
function startTutorial(選んだ題) {
  if (useScoreStore.getState().isLiveActive) return 'ライブ中';
  // 案内の途中でもう一度始めたときは、先に最初の控えへ戻してから控え直す。戻さないと、案内で足した列や
  // 変えた射数を「元の盤面」として控え、案内を閉じても本物の盤面に戻らない
  const 前の案内 = use案内.getState();
  if (前の案内.進行中 && 前の案内.控え) 盤面を戻す(前の案内.控え);
  const 店 = useScoreStore.getState();
  const 控え = {
    archers: JSON.parse(JSON.stringify(店.archers || [])),
    shotsPerRound: 店.shotsPerRound,
    viewScale: 店.viewScale,
  };
  use案内.getState().始める(控え, 選んだ題);
  AsyncStorage.setItem(控えキー, JSON.stringify(控え)).catch((誤り) =>
    console.error('[TutorialGuide] 控えを書けませんでした:', 誤り)
  );
  return 'はじめた';
}
/**
 * 画面が読む値に、案内の見本を重ねる（フック。中で案内の店を購読する）。
 *
 * 履歴・分析の画面から、ストアを読んだ直後に一度だけ呼ぶ。
 *   const 値 = 案内.use見本を重ねる(useストアの一部([...]));
 *
 * 見本が出ていないときは、渡されたものをそのまま返す。出ているあいだだけ
 * 記録・部員・卒業生・ごみ箱を見本に差し替える。操作の関数は本物のまま
 * 残るので、画面の作りには手を入れずに済む。
 * 記録ストアには書かないため、見本が本物として保存される経路は無い。
 */
function use見本を重ねる(値) {
  const 見本 = use案内((状態) => 状態.見本データ);
  if (!見本) return 値;
  return Object.assign({}, 値, 見本);
}
/**
 * 記録表の最初の表示の大きさ（src/hajimeNoHyouji.js）を案内の途中で決めたとき、控えの大きさも置き換える。
 * 初めて開くと案内が先に始まり、案内を閉じると控えの 100% に戻されて、決めた大きさが消えていた（12/7）
 */
function 控えの表示の大きさを置き換える(倍) {
  const 案内の今 = use案内.getState();
  if (!案内の今.進行中 || !案内の今.控え) return;
  案内の今.控え.viewScale = 倍;
  AsyncStorage.setItem(控えキー, JSON.stringify(案内の今.控え)).catch((誤り) =>
    console.error('[TutorialGuide] 控えを書けませんでした:', 誤り)
  );
}
/** 案内で触ったぶんを元に戻す */
function 盤面を戻す(控え) {
  if (!控え) return;
  const 店 = useScoreStore.getState();
  const 変わった =
    JSON.stringify(店.archers || []) !== JSON.stringify(控え.archers) ||
    店.shotsPerRound !== 控え.shotsPerRound ||
    店.viewScale !== 控え.viewScale;
  if (!変わった) return;
  店.updateState({
    archers: 控え.archers,
    shotsPerRound: 控え.shotsPerRound,
    viewScale: 控え.viewScale,
    // 案内で積んだぶんを、あとから取り消しで掘り返せないようにする
    historyStack: [],
    redoStack: [],
  });
}
/**
 * 「操作」の達成を測るための、いまの値。
 * 数が増える種類（射手を足すなど）と、値が変わる種類（射数を変えるなど）がある。
 */
function いまの値(状態, 種類) {
  const 射手 = 状態.archers || [];
  if (種類 === '射手を増やす')
    return 射手.filter((一人) => 一人 && !一人.isSeparator && !一人.isTotalCalculator).length;
  if (種類 === '間隔を足す') return 射手.filter((一人) => 一人 && 一人.isSeparator).length;
  if (種類 === '計を足す') return 射手.filter((一人) => 一人 && 一人.isTotalCalculator).length;
  // ○×は「増えた」で見ると行き止まりになる。既に○のますを押すと×に
  // 変わるだけで数が増えないため。中身そのものの変化で見る
  if (種類 === '○×を入れる') return 射手.map((一人) => ((一人 && 一人.marks) || []).join('')).join('|');
  if (種類 === '射数を変える') return 状態.shotsPerRound;
  if (種類 === '表示を変える') return 状態.viewScale;
  // 名前が入った射手の数。「選択」から誰かを割り当てると増える
  if (種類 === '名前を決める') return 射手.filter((一人) => 一人 && 一人.name).length;
  // 登録した部員の数。作りたての団体は0人で、ここを越えないと
  // 「選択」に誰も出てこず、記録の取りようがない
  if (種類 === '部員を増やす') return (状態.members || []).length;
  // 鍵をかけた場所の数。まとまり単位でかかるので、増減どちらもありうる
  if (種類 === '鍵をかける')
    return 射手.reduce((合計, 一人) => 合計 + Object.keys((一人 && 一人.lockedBlocks) || {}).length, 0);
  return null;
}
/**
 * 手順に入る前に、その手順が成り立つ形を整える。
 *
 * 「とばす」があるので、前の手順を踏んでいる保証がない。射手を1人も
 * 置かないまま「選択」へ来たり、鍵の出ない盤面で「鍵を押してみましょう」
 * へ来たりすると、押すものが無くて先へ進めなくなる。
 * 足りないぶんだけ、こちらで静かに用意する。整えたら true。
 */
function 下ごしらえする(種類) {
  if (!種類) return false;
  const 店 = useScoreStore.getState();
  const 一覧 = 店.archers || [];
  const 射手か = (一人) => !!一人 && !一人.isSeparator && !一人.isTotalCalculator;
  if (種類 === '射手が1人') {
    if (一覧.some(射手か)) return false;
    店.addArcher();
    return true;
  }
  if (種類 === '鍵が出る形') {
    // 鍵は、間隔・計の右どなり（並びで1つ手前）が射手のときだけ出る
    const 出ている = 一覧.some(
      (一人, 番) => (一人.isSeparator || 一人.isTotalCalculator) && 射手か(一覧[番 - 1])
    );
    if (出ている) return false;
    // 鍵を出す相手は、1立ぶんが埋まっていない射手にする。
    // 埋まっている射手の隣に間隔を足すと、3秒後に誤タップ防止の鍵が
    // 自動でかかり、「押してみましょう」が押さずに進んでしまう
    const 本数 = 店.shotsPerRound || 8;
    const 埋まった立がある = (一人) => {
      const 印 = (一人 && 一人.marks) || [];
      for (let 立 = 0; 4 * 立 < 本数; 立++) {
        const 端 = Math.min(4 * 立 + 4, 本数);
        let 全部 = true;
        for (let 射番 = 4 * 立; 射番 < 端; 射番++)
          if (!(印[射番] ?? '')) {
            全部 = false;
            break;
          }
        if (全部) return true;
      }
      return false;
    };
    const 最後 = 一覧[一覧.length - 1];
    if (!射手か(最後) || 埋まった立がある(最後)) 店.addArcher();
    店.addSeparator();
    return true;
  }
  return false;
}
/** その種類は「増えたら達成」か、「変わったら達成」か */
function 達成した(種類, 基準, 現在) {
  if (基準 === null || 現在 === null || 現在 === undefined) return false;
  if (種類 === '射数を変える' || 種類 === '表示を変える' || 種類 === '○×を入れる' || 種類 === '鍵をかける')
    return 現在 !== 基準;
  return 現在 > 基準;
}
// ─────────────────────────────────────────
// 本体
// ─────────────────────────────────────────
const 既定の吹き出しの幅 = 340;
const 余白 = 12;
/** 「戻る・次へ」の行の高さ（余白つき）。行を中身の外へ出したときも、吹き出しの自然な高さを同じに測るため */
const 足の高さ = 58;
const TutorialOverlay = ({ navRef }) => {
  const 進行中 = use案内((状態) => 状態.進行中);
  const 番号 = use案内((状態) => 状態.番号);
  const 進める = use案内((状態) => 状態.進める);
  const 続きへ = use案内((状態) => 状態.続きへ);
  const 続きも見る = use案内((状態) => 状態.続きも見る);
  const 終える = use案内((状態) => 状態.終える);
  const 控え = use案内((状態) => 状態.控え);
  const 最高到達 = use案内((状態) => 状態.最高到達);
  const 役割 = useScoreStore((状態) => 状態.activeRole);
  // 個人ログインの人の役の部品（運営など役のある人には、その役に関係のある団体向けの手順も出す。11/19 本人）。
  // 並びは読むたびに新しく作られるので、字にして見張る
  const 部品の字 = useScoreStore((状態) => 役の決まり.自分の部品(状態).join(','));
  // 役の id（運営の役は部品に関わらず管理者モードの手順を出す。2026-12-03 本人）
  const 役id = useScoreStore((状態) => 役の決まり.自分の役id(状態));
  const いまの画面 = useScoreStore((状態) => 状態.currentRouteName);
  const [測った枠, 枠を置く] = useState(null);
  // 指す先を測っているあいだ。測り終わるまで案内は出さない
  const [測り中, 測り中を置く] = useState(false);
  // その手順の操作が、いまの中身では成り立たないか（手順に入るときに決める）
  const [手が出せない, 手が出せないを置く] = useState(false);
  // 吹き出しが本来必要とする高さ。中身の折り返しまでは見積もれないので、
  // 上限を付けずに一度描いて測る。測るまでは透明にしておく（一瞬のちらつき防止）
  const [自然高さ, 自然高さを置く] = useState(0);
  const [画面の大きさ, 大きさを置く] = useState(() => Dimensions.get('window'));
  // 同じ値で置き直すと描き直しが起き、測り直しと堂々巡りになる
  const 大きさが変わったら置く = useCallback(
    (幅, 高さ) =>
      大きさを置く((前) => (前.width === 幅 && 前.height === 高さ ? 前 : { width: 幅, height: 高さ })),
    []
  );
  // 幕そのものの位置と大きさ。指す先はウィンドウ基準で測るが、吹き出しは
  // 幕の中に置く。広い画面ではアプリが中央寄せになり、この2つがずれる
  const 根ref = useRef(null);
  const 済み確認 = useRef(false);
  const [まだ見ていない, まだ見ていないを置く] = useState(false);
  const 基準 = useRef(null);
  // 「まだ1人も登録されていません」のような案内は、実際に空のときだけ出す。
  // あとから設定の「使い方を見る」で開いた人には、事実と違って見えてしまう
  const 部員数 = useScoreStore((状態) => (Array.isArray(状態.members) ? 状態.members.length : 0));
  // 素の件数ではなく「その人に見える件数」で数える。端末には団体ぜんぶの
  // 記録が入っているので、素の件数だと個人ログインのときに
  // 「記録はあるが自分のは1件も無い」場合でも見本を出さず、空の画面が残る
  const 記録数 = useScoreStore((状態) => 見える記録数(状態));
  const { 基本, 続き, 分かれ道の文 } = React.useMemo(
    () => 手順を作る(役割, { 部員数, 記録数, 部品: 部品の字 ? 部品の字.split(',') : [], 役id }),
    [役割, 部員数, 記録数, 部品の字, 役id]
  );
  // 基本の最後に「続きを見ますか」を挟む。見ると答えたら、そのまま続きへ。文は役で変わる
  //（記録を付けられない役は、基本の流れが「見返す」になる。tutorialSteps の 手順を作る）
  const 分かれ道 = React.useMemo(
    () => ({ 題: 'ここまでが基本の流れです', 文: 分かれ道の文, 分かれ道: true }),
    [分かれ道の文]
  );
  // 「使い方を見る」で選んだときは、選んだ手順だけを見せる順に並べ、最後の手順で終わる
  const 選んだ題 = use案内((状態) => 状態.選んだ題);
  const 手順 = React.useMemo(() => {
    if (選んだ題) {
      const 選び = new Set(選んだ題);
      const 並び = [...基本, ...続き].filter((一つ) => 選び.has(一つ.題));
      if (並び.length) return 並び;
    }
    return 続きも見る ? [...基本, ...続き] : [...基本, 分かれ道];
  }, [基本, 続き, 続きも見る, 分かれ道, 選んだ題]);
  const いまの手順 = 進行中 ? 手順[番号] : null;
  // 「戻る」で前の手順を読み返しているところ。
  // ここでもう一度操作を求めると、行き止まりになることがある。たとえば部員が
  // 1人しかいない団体では、その人はもう割り当て済みで「選択済」と灰色になり、
  // 誰も選べない。読み返しでは操作を求めず、「次へ」で先に戻れるようにする
  const 見返し = 番号 < 最高到達;
  // 画面の回転や窓の大きさ変更に追随する
  useEffect(() => {
    const 購読 = Dimensions.addEventListener('change', ({ window: 窓 }) => 大きさを置く(窓));
    return () => 購読 && 購読.remove && 購読.remove();
  }, []);
  // 案内の途中で端末を回すと、指す先の位置も変わる。測り直さないと、青い枠が前の位置に残り、「次へ」が画面の下に切れていた（12/30）。
  // 手順を始め直すと「押してみましょう」の基準まで取り直してしまうので、位置だけ測る。回したあと画面が落ち着くまでに間があるので 2 度
  useEffect(() => {
    if (!いまの手順) return;
    let 札たち = [];
    const 測り直す = async () => {
      const 目印 = いまの手順.目印;
      if (目印) 見えるところへ(目印);
      const いまの札たち = 札たち;
      const 位置 = 目印 ? await 位置を測る(目印) : null;
      const 幕 = await 節を測る(根ref.current);
      if (いまの札たち !== 札たち || !幕) return;
      大きさが変わったら置く(幕.幅, 幕.高さ);
      if (位置) 枠を置く({ x: 位置.x - 幕.x, y: 位置.y - 幕.y, 幅: 位置.幅, 高さ: 位置.高さ });
    };
    const 購読 = Dimensions.addEventListener('change', () => {
      札たち.forEach(clearTimeout);
      札たち = [setTimeout(測り直す, 300), setTimeout(測り直す, 1000)];
    });
    return () => {
      札たち.forEach(clearTimeout);
      札たち = [];
      if (購読 && 購読.remove) 購読.remove();
    };
  }, [いまの手順, 大きさが変わったら置く]);
  // 初めての人には自動で出す
  useEffect(() => {
    if (済み確認.current || !役割) return;
    済み確認.current = true;
    (async () => {
      try {
        // 案内の途中で読み込み直されていたら、まず片付ける。
        // これが無いと、案内で足した列や変えた射数が残り続ける
        const 残り = await AsyncStorage.getItem(控えキー);
        if (残り) {
          try {
            盤面を戻す(JSON.parse(残り));
          } catch (誤り) {
            console.error('[TutorialGuide] 控えを読めませんでした:', 誤り);
          }
          await AsyncStorage.removeItem(控えキー);
        }
        const 済み = await AsyncStorage.getItem(保存キー);
        if (済み !== TUTORIAL_VERSION) まだ見ていないを置く(true);
      } catch (誤り) {
        // 読めなくても勝手に出すほどではない。設定からいつでも見られる
        console.error('[TutorialGuide] 保存領域を読めませんでした:', 誤り);
      }
    })();
  }, [役割]);
  // 部員が 0 人の団体には、まず記録画面でメンバーの登録をすすめる（src/MeiboHajime.js）。案内は、登録して記録画面に
  // いるときに始める（2026-12-29 本人。前は 0 人でも始まり、9 つの手順の途中で AI に話しかけて登録させていた）
  const 始めてよい = 役割 === 'member' || (部員数 > 0 && いまの画面 === '記録');
  useEffect(() => {
    if (!まだ見ていない || !(始めてよい || 進行中)) return;
    まだ見ていないを置く(false);
    // 自分で「使い方を見る」から始めていたら、重ねて始めない。0 人のうちに見終えた人にも、登録のあとにもう一度出さない。
    // ライブ中も始めない（startTutorial の中で見る）
    if (!進行中) startTutorial();
  }, [まだ見ていない, 始めてよい, 進行中]);
  // 手順が変わるたび、必要なら画面を移動してから位置を測る
  useEffect(() => {
    if (!いまの手順) return;
    let 捨てた = false;
    枠を置く(null);
    // 指す先が決まるまでは何も出さない。先に出すと、枠がまだ無いので
    // いったん画面の中央に描かれ、位置が決まった瞬間に飛ぶ。
    // 出たり消えたり動いたりして、目で追えなくなる
    測り中を置く(!!いまの手順.目印);
    // 足りない形を先に整える。基準を取るのはそのあと。
    // 先に取ると、整えたぶんを「本人が操作した」と見なして素通りしてしまう。
    // 読み返し中は操作を求めないので、盤面もいじらない
    if (!見返し) 下ごしらえする(いまの手順.下ごしらえ);
    手が出せないを置く(手が出せないか(いまの手順, useScoreStore.getState()));
    // 履歴・分析の手順のあいだだけ、画面が読む中身を見本に差し替える。
    // 個人ログインのときは自分を渡す。渡さないと、履歴も分析も「自分が
    // 参加した記録」だけに絞るため、架空の見本が全部落ちて何も出ない
    use案内.getState().見本を置く(
      いまの手順.見本
        ? (() => {
            const 状態 = useScoreStore.getState();
            return 見本の中身を作る(
              new Date(),
              状態.activeRole === 'member' && 状態.myMemberId
                ? { memberId: 状態.myMemberId, name: 状態.myMemberName }
                : null
            );
          })()
        : null
    );
    基準.current =
      いまの手順.操作 && いまの手順.操作.種類 !== 'タブへ移動'
        ? いまの値(useScoreStore.getState(), いまの手順.操作.種類)
        : null;
    (async () => {
      if (いまの手順.画面 && navRef && navRef.current) {
        try {
          const 現在 = navRef.current.getCurrentRoute();
          if (!現在 || 現在.name !== いまの手順.画面) {
            navRef.current.navigate(いまの手順.画面);
            // 画面が描かれるのを待つ。待たずに測ると必ず失敗する
            await new Promise((解く) => setTimeout(解く, 400));
          }
        } catch (誤り) {
          console.error('[TutorialGuide] 画面を移動できませんでした:', 誤り);
        }
      }
      if (捨てた) return;
      // 分析の見本は、絞り込みの札が長くて順位が画面の外に出る。
      // 「的中率の高い順に並びます」と言う手順なので、順位まで送っておく
      if (いまの手順.見本 === '分析') {
        await new Promise((解く) => setTimeout(解く, 250));
        見本を送る();
        await new Promise((解く) => setTimeout(解く, 250));
        if (捨てた) return;
      }
      if (!いまの手順.目印) {
        測り中を置く(false);
        return;
      }
      // 一覧の下のほうにある目印は、先に見えるところまで運んでおく
      if (見えるところへ(いまの手順.目印)) await new Promise((解く) => setTimeout(解く, 350));
      if (捨てた) return;
      let 位置 = await 位置を測る(いまの手順.目印);
      if (!位置 && !捨てた) {
        // 一度で測れないことがある（描画の途中など）ので、少し待って再挑戦
        await new Promise((解く) => setTimeout(解く, 300));
        位置 = await 位置を測る(いまの手順.目印);
      }
      // 幕そのものを測って、ウィンドウ基準の位置を幕の中の座標へ直す
      const 幕 = await 節を測る(根ref.current);
      if (捨てた) return;
      if (幕) 大きさが変わったら置く(幕.幅, 幕.高さ);
      const 直した = 位置 && 幕 ? { x: 位置.x - 幕.x, y: 位置.y - 幕.y, 幅: 位置.幅, 高さ: 位置.高さ } : 位置;
      枠を置く(直した);
      測り中を置く(false);
    })();
    return () => {
      捨てた = true;
    };
  }, [いまの手順, navRef, 見返し]);
  // 「押してみましょう」の手順は、実際に操作されたら次へ進む
  useEffect(() => {
    // 読み返し中は操作を待たない。「次へ」で先に戻ってもらう
    const 操作 = 見返し || 手が出せない ? null : いまの手順 && いまの手順.操作;
    if (!操作) return;
    if (操作.種類 === 'タブへ移動') {
      if (いまの画面 === 操作.先) {
        const 札 = setTimeout(() => 進める(番号 + 1), 500);
        return () => clearTimeout(札);
      }
      return;
    }
    // 進む前に案内を閉じた・手順が替わったら、進める時計も止める（閉じた案内を勝手に次へ進めない）
    let 進める札 = null;
    const 解除 = useScoreStore.subscribe((状態) => {
      if (達成した(操作.種類, 基準.current, いまの値(状態, 操作.種類))) {
        基準.current = null;
        // 押した手応えが見えるよう、少し置いてから進む
        if (進める札) clearTimeout(進める札);
        進める札 = setTimeout(() => 進める(番号 + 1), 500);
      }
    });
    return () => {
      if (進める札) clearTimeout(進める札);
      解除();
    };
  }, [いまの手順, いまの画面, 番号, 進める, 見返し, 手が出せない]);
  const 閉じる = useCallback(async () => {
    // 案内で触ったぶんを戻してから閉じる。スキップでも必ず戻す
    盤面を戻す(控え);
    終える();
    try {
      await AsyncStorage.setItem(保存キー, TUTORIAL_VERSION);
      await AsyncStorage.removeItem(控えキー);
    } catch (誤り) {
      console.error('[TutorialGuide] 保存領域に書けませんでした:', 誤り);
    }
  }, [終える, 控え]);
  const AI開いている = use案内((状態) => 状態.AI開いている);
  // 案内が開いた・手順が替わったら、吹き出しに焦点を移す。読み上げが「使い方の案内 1 / 14 ○○」と読む（2026-12-31。
  // 前は開いたことも、押したあと次へ進んだことも伝わらず、後ろの画面を読み続けた）
  const 吹き出しref = useRef(null);
  const 出ている = !!進行中 && !!いまの手順 && !AI開いている && !測り中;
  useEffect(() => {
    if (出ている && 吹き出しref.current && typeof document !== 'undefined')
      吹き出しref.current.focus({ preventScroll: true });
  }, [出ている, 番号]);
  if (!進行中 || !いまの手順 || AI開いている) return null;
  // 指す先を測り終わるまでは、中身を出さない。
  // 途中で出すと、枠がまだ無いぶん中央に描かれ、位置が決まった瞬間に飛ぶ。
  //
  // ただし幕そのものは残す。消してしまうと幕を測れず、幕の左上が分からない。
  // 広い画面ではアプリが中央寄せになるため、そこが分からないと吹き出しが
  // 右へはみ出す。透明なまま置いておけば、指も通るし測れる
  if (測り中) return <View ref={根ref} style={styles.根} pointerEvents="none" />;
  const 最後 = 番号 >= 手順.length - 1;
  const 触ってもらう = !!いまの手順.操作 && !見返し && !手が出せない;
  const { width: 画面幅, height: 画面高 } = 画面の大きさ;
  // 運んでもなお画面の外にある目印は、無かったことにする。そのまま位置に
  // 合わせて置くと、吹き出しごと画面の外へ追いやられて何も読めなくなる。
  // 指す先は出ないが、説明は真ん中に出るので先へ進める
  const 枠 = 測った枠 && 測った枠.y + 測った枠.高さ > 0 && 測った枠.y < 画面高 ? 測った枠 : null;
  // 吹き出しの位置。
  //
  // 押してもらう手順では、指す先を絶対に覆わない。覆うと押せなくなり、
  // 「とばす」以外に進みようがなくなる。収まらなければ広いほうへ寄せ、
  // 中で送れるようにする。
  // 説明だけの手順では読みやすさを優先し、上下に入らなければ真ん中へ大きく
  // 出す。指す先に重なるが、押す必要は無いので困らない。
  let 吹き出しの幅 = Math.min(既定の吹き出しの幅, 画面幅 - 余白 * 2);
  // 高さの上限は掛けない。掛けると、その上限を測り直して判断に使ってしまい、
  // 「上限あり／なし」を行き来して落ち着かなくなる。中身が収まる置き場所を
  // 選ぶだけにして、説明は常に丸ごと出す
  const 読める高さ = 自然高さ || Math.round(画面高 * 0.3);
  let 置き場 = { top: Math.max(余白, (画面高 - 読める高さ) / 2) };
  let 吹き出しの左 = (画面幅 - 吹き出しの幅) / 2;
  // 押してもらう手順で、どこにも丸ごとは入らないときの高さの上限。0 なら上限なし
  let 詰めた高さ = 0;
  // スマホの横向きで、読んでもらう手順の吹き出しの置き場が無いとき。右の端に縦長の札で出し、記録表を隠さない（12/30 本人・案B）
  let 縦長の札 = false;
  if (いまの手順.見本) {
    // 見本の手順では上端へ寄せる。真ん中に置くと見本の上に乗ってしまう。
    // 履歴も分析も、見せたいもの（一覧・順位）は下のほうにあり、
    // 上は見出しや絞り込みなので、そこに重ねるのが一番害が少ない
    置き場 = { top: 余白 };
  } else if (枠) {
    const 下の空き = 画面高 - (枠.y + 枠.高さ) - 余白 * 2;
    const 上の空き = 枠.y - 余白 * 2;
    const 下へ = { top: 枠.y + 枠.高さ + 余白 };
    const 上へ = { bottom: 画面高 - 枠.y + 余白 };
    if (下の空き >= 読める高さ && 下の空き >= 上の空き) 置き場 = 下へ;
    else if (上の空き >= 読める高さ) 置き場 = 上へ;
    else if (下の空き >= 読める高さ) 置き場 = 下へ;
    else if (触ってもらう || いまの手順.覆わない)
      // どちらにも収まらない。押してもらう手順（覆うと押せなくなる）と、
      // 指す先を見てもらう手順（覆うと何の話か分からない）は覆えないので、
      // 広いほうへ寄せる。画面の端からはみ出さないよう、端に貼り付ける
      置き場 = 下の空き >= 上の空き ? { bottom: 余白 } : { top: 余白 };
    吹き出しの左 = Math.min(
      Math.max(余白, 枠.x + 枠.幅 / 2 - 吹き出しの幅 / 2),
      Math.max(余白, 画面幅 - 吹き出しの幅 - 余白)
    );
    // 横向きのスマホでは上にも下にも入らず、端に寄せても指す先を全部隠していた（12/29）。横が空いていれば、横に並べる
    if (下の空き < 読める高さ && 上の空き < 読める高さ && (触ってもらう || いまの手順.覆わない)) {
      const 右の空き = 画面幅 - (枠.x + 枠.幅) - 余白 * 2;
      const 左の空き = 枠.x - 余白 * 2;
      if (Math.max(右の空き, 左の空き) >= 吹き出しの幅) {
        置き場 = { top: Math.max(余白, (画面高 - 読める高さ) / 2) };
        吹き出しの左 = 右の空き >= 左の空き ? 枠.x + 枠.幅 + 余白 : 枠.x - 余白 - 吹き出しの幅;
      } else if (触ってもらう && Math.max(下の空き, 上の空き) >= 170) {
        // 横にも入らない。縦向きの iPhone で「どこかのマスを押してみましょう」の吹き出しがマスを隠していた（12/29）。
        // 広いほうの空きに収め、入りきらない説明は中で流す。何を押すかは題のすぐ下に出す（高さは変わらない）
        詰めた高さ = Math.max(下の空き, 上の空き);
        置き場 = 下の空き >= 上の空き ? 下へ : 上へ;
      } else if (!触ってもらう && 画面幅 > 画面高 && 画面高 < 500) {
        縦長の札 = true;
        吹き出しの幅 = 250;
        詰めた高さ = 画面高 - 余白 * 2;
        置き場 = { top: 余白 };
        吹き出しの左 =
          右の空き < 吹き出しの幅 && 左の空き >= 吹き出しの幅 ? 余白 : 画面幅 - 吹き出しの幅 - 余白;
      } else {
        // 小さい iPhone では表が縦いっぱいにあり、上にも下にも空きが無い。端に寄せた吹き出しがマスの 7 割を隠していた（12/29）。
        // 題と「押してみましょう」が見える高さまで低くして、重なりを減らす。続きは中で流す。
        // 読んでもらう手順（ロックの説明）は「次へ」を下に留めるので、そのぶん高い
        詰めた高さ = 触ってもらう ? Math.min(185, Math.round(画面高 * 0.52)) : 215;
      }
    }
  }
  // 低くした吹き出しで「次へ」が流さないと見えないと、進み方が分からない。押せば進む手順（触ってもらう）は中に置いたままでよい
  const 足を下に留める = !!詰めた高さ && !触ってもらう;
  const 操作行 = (
    <View style={[styles.操作行, 縦長の札 && styles.札の操作行]}>
      {番号 > 0 ? (
        <TouchableOpacity onPress={() => 進める(番号 - 1)} style={styles.戻るボタン}>
          <Ionicons name="chevron-back" size={16} color={色.青} />
          <Text style={styles.戻る文字}>戻る</Text>
        </TouchableOpacity>
      ) : (
        <View />
      )}
      {いまの手順.分かれ道 ? (
        <View style={styles.分かれ道行}>
          <TouchableOpacity onPress={閉じる} style={styles.とばすボタン}>
            <Text style={styles.とばす文字}>あとで</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => 続きへ(基本.length)} style={styles.次へボタン}>
            <Text style={styles.次へ文字}>続きを見る</Text>
          </TouchableOpacity>
        </View>
      ) : 触ってもらう ? (
        // 押せない事情があっても行き止まりにならないよう、控えめな逃げ道を置く
        <TouchableOpacity onPress={() => 進める(番号 + 1)} style={styles.とばすボタン}>
          <Text style={styles.とばす文字}>とばす</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity onPress={() => (最後 ? 閉じる() : 進める(番号 + 1))} style={styles.次へボタン}>
          <Text style={styles.次へ文字}>{最後 ? (選んだ題 ? '終わる' : '始める') : '次へ'}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
  // 穴あきの暗幕は、指す先の周り4枚の帯で作る。
  // SVG の切り抜きを使わないので、Web でもアプリでも同じに出る。
  // 穴の部分には何も置かないため、本物のボタンをそのまま押せる
  const 暗幕 = [];
  if (いまの手順.見本) {
    // 見本の手順では暗くしない。見てもらうために出しているものを覆っては
    // 本末転倒。触られると困るので、透明な蓋だけしておく
    暗幕.push({ key: '見本の蓋', top: 0, left: 0, right: 0, bottom: 0, 透明: true });
  } else if (枠) {
    暗幕.push(
      { key: '上', top: 0, left: 0, right: 0, height: Math.max(0, 枠.y - 4) },
      { key: '下', top: 枠.y + 枠.高さ + 4, left: 0, right: 0, bottom: 0 },
      { key: '左', top: Math.max(0, 枠.y - 4), left: 0, width: Math.max(0, 枠.x - 4), height: 枠.高さ + 8 },
      { key: '右', top: Math.max(0, 枠.y - 4), left: 枠.x + 枠.幅 + 4, right: 0, height: 枠.高さ + 8 }
    );
  } else {
    暗幕.push({ key: '全面', top: 0, left: 0, right: 0, bottom: 0 });
  }
  const やってみる札 = 触ってもらう && (
    <View style={styles.やってみる}>
      <Ionicons name="hand-left-outline" size={16} color={色.橙} />
      <Text style={styles.やってみる文字}>{いまの手順.操作.案内}</Text>
    </View>
  );
  return (
    <View ref={根ref} style={styles.根} pointerEvents="box-none">
      {暗幕.map(({ key, 透明, ...位置 }) => (
        <蓋 key={key} style={[styles.暗幕, 位置, 透明 && { backgroundColor: 'transparent' }]} />
      ))}

      {/* 初めての人には、履歴も分析もまだ空。空の画面を指しても何も伝わらず、
          壊れているようにも見える。その手順のあいだは、本物の画面にそのまま
          見本の中身を読ませて描かせる（見た目を写し取っていないので、画面を
          直してもズレない）。本物と間違えないよう、上に帯を出しておく */}
      {いまの手順.見本 && (
        <View style={styles.見本の帯} pointerEvents="none">
          <Ionicons name="eye-outline" size={13} color={色.白} />
          <Text style={styles.見本の帯文字}>見本です（実際の中身ではありません）</Text>
        </View>
      )}

      {/* 説明だけの手順では、指した先を「見せるが押させない」。
          穴を開けたままだと「押さずに進みます」と書いてあっても触れてしまい、
          終了・保存なら本物の記録が残り、ライブなら立ち上がってしまう。
          どちらも案内の片付けでは取り消せない */}
      {枠 && !触ってもらう && (
        <蓋
          style={{
            position: 'absolute',
            top: 枠.y - 4,
            left: 枠.x - 4,
            width: 枠.幅 + 8,
            height: 枠.高さ + 8,
          }}
        />
      )}

      {枠 && (
        <View
          pointerEvents="none"
          style={[styles.強調, { top: 枠.y - 4, left: 枠.x - 4, width: 枠.幅 + 8, height: 枠.高さ + 8 }]}
        />
      )}

      <View
        ref={吹き出しref}
        role="dialog"
        aria-label={`使い方の案内 ${番号 + 1} / ${手順.length} ${いまの手順.題}`}
        tabIndex={-1}
        style={[
          styles.吹き出し,
          { outlineStyle: 'none' },
          置き場,
          // 画面より高くなる手順（狭い画面での鍵の説明など）でも、下へはみ出さない
          {
            left: 吹き出しの左,
            width: 吹き出しの幅,
            maxHeight: 詰めた高さ || Math.max(140, 画面高 - 余白 * 2),
          },
        ]}
      >
        {/* 高さを測るのは中身側。外枠を測ると、上限で切られた高さを測り直して
            置き場所が振動する。中身は上限の影響を受けないので落ち着く。
            手順ごとに 0 に戻さないのは、同じ高さだと onLayout が呼ばれず
            0 のままになって吹き出しが出なくなるため */}
        <ScrollView
          key={番号}
          style={{ flexGrow: 0 }}
          contentContainerStyle={縦長の札 ? { paddingHorizontal: 14, paddingVertical: 4 } : { padding: 16 }}
        >
          <View
            onLayout={(出来事) => {
              const 高さ = Math.ceil(出来事.nativeEvent.layout.height) + 32 + (足を下に留める ? 足の高さ : 0); // 上下の余白ぶん
              if (高さ > 0 && Math.abs(高さ - 自然高さ) > 1) 自然高さを置く(高さ);
            }}
          >
            <View style={[styles.見出し行, 縦長の札 && styles.札の見出し行]}>
              <Text style={styles.番号}>{`${番号 + 1} / ${手順.length}`}</Text>
              <TouchableOpacity onPress={閉じる} style={styles.閉じるボタン}>
                <Text style={styles.閉じる文字}>スキップ</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.題, 縦長の札 && styles.札の題]}>{いまの手順.題}</Text>
            {詰めた高さ ? やってみる札 : null}
            <View>
              {いまの手順.文.map((一文, 番) => (
                <Text key={番} style={[styles.文, 縦長の札 && styles.札の文]}>
                  {一文}
                </Text>
              ))}
            </View>

            {詰めた高さ ? null : やってみる札}

            {/* 案内で記録表を触っても、終わると（スキップでも）元に戻る（盤面を戻す）。そのことをどの手順にも書いておく */}
            <Text style={styles.補足} numberOfLines={1}>
              記録表に触ったぶんは、終わると元に戻ります
            </Text>

            {足を下に留める ? null : 操作行}
          </View>
        </ScrollView>
        {足を下に留める ? <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>{操作行}</View> : null}
      </View>
    </View>
  );
};
const styles = StyleSheet.create({
  根: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99999 },
  暗幕: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.55)' },
  強調: { position: 'absolute', borderWidth: 2, borderColor: 色.青, borderRadius: 10 },
  吹き出し: {
    position: 'absolute',
    backgroundColor: 色.白,
    borderRadius: 14,
    // 余白は中身側（ScrollView の contentContainerStyle）で持つ
    overflow: 'hidden',
    ...(IS_WEB ? { boxShadow: '0 6px 24px rgba(0,0,0,0.25)' } : { elevation: 8 }),
  },
  見出し行: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  札の見出し行: { marginBottom: 0 },
  番号: { fontSize: 12, color: 色.灰, fontWeight: '600' },
  // 指で押す目安は44。文字を大きくせずに、押せる範囲だけ広げる
  閉じるボタン: {
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  閉じる文字: { fontSize: 13, color: 色.灰 },
  題: { fontSize: 17, fontWeight: 'bold', color: 色.文字, marginBottom: 8 },
  文: { fontSize: 14, color: 色.文字_三, lineHeight: 21, marginBottom: 3 },
  札の題: { fontSize: 15, marginBottom: 4 },
  札の文: { fontSize: 13, lineHeight: 19 },
  やってみる: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 色.橙の地,
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 10,
    marginTop: 10,
  },
  やってみる文字: { fontSize: 14, color: 色.黄土, fontWeight: 'bold', marginLeft: 6, flexShrink: 1 },
  補足: { fontSize: 11, color: 色.灰, lineHeight: 16, marginTop: 10 },
  // 上に置くとタブ列に被る。下端に寄せる
  見本の帯: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    backgroundColor: 色.橙_文字,
  },
  見本の帯文字: { fontSize: 12, color: 色.白, fontWeight: 'bold' },
  操作行: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  札の操作行: { marginTop: 6 },
  戻るボタン: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 8 },
  戻る文字: { fontSize: 15, color: 色.青 },
  分かれ道行: { flexDirection: 'row', alignItems: 'center' },
  とばすボタン: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  とばす文字: { fontSize: 15, color: 色.灰 },
  次へボタン: {
    backgroundColor: 色.青,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  次へ文字: { fontSize: 15, color: 色.白, fontWeight: 'bold' },
});
exports.TutorialOverlay = TutorialOverlay;
exports.useTutorialTarget = useTutorialTarget;
exports.setTutorialTargetNode = setTutorialTargetNode;
exports.startTutorial = startTutorial;
exports.控えの表示の大きさを置き換える = 控えの表示の大きさを置き換える;
/** 案内が動いているか。画面側が「案内中は畳まない」などの判断に使う */
function use案内中() {
  return use案内((状態) => 状態.進行中);
}
exports.use案内中 = use案内中;
/** AIチャットの窓が開いているかを伝える */
function AI開く(開く) {
  use案内.getState().AI開く(開く);
}
exports.AI開く = AI開く;
/** いまチュートリアルで部員登録を案内中か */
function useチュートリアル部員登録中() {
  const 進行中 = use案内((状態) => 状態.進行中);
  const 番号 = use案内((状態) => 状態.番号);
  const 役割 = useScoreStore((状態) => 状態.activeRole);
  const 部員数 = useScoreStore((状態) => (Array.isArray(状態.members) ? 状態.members.length : 0));
  return React.useMemo(() => {
    if (!進行中 || 役割 !== 'group' || 部員数 > 0) return false;
    const { 基本 } = 手順を作る('group', { 部員数: 0 });
    const いまの手順 = 基本[番号];
    return !!(いまの手順 && いまの手順.操作 && いまの手順.操作.種類 === '部員を増やす');
  }, [進行中, 番号, 役割, 部員数]);
}
exports.useチュートリアル部員登録中 = useチュートリアル部員登録中;
exports.use見本を重ねる = use見本を重ねる;
exports.TUTORIAL_VERSION = TUTORIAL_VERSION;
