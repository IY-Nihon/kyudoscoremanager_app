'use strict';
/**
 * 同じブラウザでアプリのタブを 2 つ開いているとき、端末の控えの記録表を、最後に直したタブのものにする（2026-12-31）。
 *
 * 端末の控え（localStorage の archery-score-storage）は 1 つで、タブどうしで分け合う。どのタブも、何か変わるたびに
 * 自分の持っている全部を書く。開いたままの古いタブが 5 分ごとの同期で書くと、新しいタブで付けている途中の記録表
 * （まだ保存していない○×）を、古いタブの空の記録表で上書きし、新しいタブを読み込み直すと消えた。
 *
 * そこで、記録表を直したタブが札（いつ・どのタブか）を別の鍵に置く。書くときに、自分が知らない札があれば（自分より後に
 * ほかのタブが直した）、記録表だけは置いてあるものを残し、ほかの項目は今までどおり自分のものを書く。
 * 画面に出ている記録表は変えない（2 つのタブで別々の記録表を付けている人がいるため）。
 *
 * 画面にも Firebase にも触れない（置き場は外から渡す）。検査は test/hikaeNoTab.test.js
 */

/** 記録表と、その続きに要る項目 */
const 盤面の項目 = [
  'archers',
  'shotsPerRound',
  'currentSessionTags',
  'いつものタグを入れた',
  '履歴の編集',
  'ライブの続き',
];
/** 控えの中身が、同じ人が入っているものか（別の団体・別の人の記録表は混ぜない） */
const 入っている人の項目 = ['activeGroupId', 'activeRole', 'myMemberId'];

const 盤面だけ = (中身) => Object.fromEntries(盤面の項目.map((鍵) => [鍵, (中身 || {})[鍵]]));

/**
 * @param {{ 置き場: { getItem: (鍵: string) => string|null, setItem: (鍵: string, 値: string) => void },
 *   タブ?: string, 今?: () => number }} 手立て 置き場はその場で読み書きできるもの（web の localStorage）
 */
function タブの見張りを作る({ 置き場, タブ = Math.random().toString(36).slice(2, 10), 今 = Date.now }) {
  // 自分の記録表の、前に見たときの字。違っていれば、このタブで直した
  let 前の字 = null;
  // 自分の記録表に当たる札（読んだとき・直したとき）
  let 知っている札 = null;
  const 札の鍵 = (名) => 名 + '.盤面の札';
  const 札を読む = (名) => 置き場.getItem(札の鍵(名));
  return {
    /** 控えを読んだとき（起動）に呼ぶ */
    読んだ(名, 控え) {
      前の字 = JSON.stringify(盤面だけ(控え && 控え.state));
      知っている札 = 札を読む(名);
    },
    /**
     * 控えを書く直前に呼ぶ。書く中身を返す
     * @param {string} 名
     * @param {{ state: any }} 値
     */
    書く前に(名, 値) {
      const 字 = JSON.stringify(盤面だけ(値.state));
      if (字 !== 前の字) {
        前の字 = 字;
        知っている札 = `${今()}:${タブ}`;
        置き場.setItem(札の鍵(名), 知っている札);
        return 値;
      }
      if (札を読む(名) === 知っている札) return 値;
      // 自分より後に、ほかのタブが記録表を直した。置いてある記録表を残す
      const 置いてある = (JSON.parse(置き場.getItem(名) || 'null') || {}).state;
      if (!置いてある || 入っている人の項目.some((鍵) => 置いてある[鍵] !== 値.state[鍵])) return 値;
      return Object.assign({}, 値, { state: Object.assign({}, 値.state, 盤面だけ(置いてある)) });
    },
  };
}

module.exports = { タブの見張りを作る, 盤面の項目 };
