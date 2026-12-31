'use strict';

/**
 * 店の操作のうち、記録表（盤面）を動かすもの：射手・区切り・計の列を足す／消す／並べ替える、○×と矢所を入れる、
 * 鍵（誤タップ防止）、射手に部員・ゲスト・弓力・性別を当てる、取り消しとやり直し。
 * （2026-10-05 に useScoreStore.js から分けた。店の名指しは 場.店 にした）
 * 店（useScoreStore.js）が ...盤面の操作(書く, 状態, そのまま書く) で広げる。
 */
const {
  Alert,
  generateUUID,
  restampChangedArchers,
  ライブへ1射を送る,
  ライブへ盤面を送る,
  履歴の一手,
  控えの射数,
  盤面を射数にそろえる,
} = require('./storeShared');
const 役の決まり = require('./yaku');

/** 位置に差し込んだ新しい一覧を返す。位置が数でなければ末尾に足す（範囲の外は端に寄せる） */
function 差し込む(一覧, 位置, 列) {
  const 出 = [...一覧];
  if (typeof 位置 === 'number' && !isNaN(位置)) 出.splice(Math.max(0, Math.min(位置, 出.length)), 0, 列);
  else 出.push(列);
  return 出;
}

/**
 * 押した射手の立の、塊番目の鍵を 掛ける にした一覧を返す。
 * 掛け替えるのは、押した射手から左へ、区切りか計の列の手前まで
 */
function 立の鍵を掛け替える(一覧, 押した列, 塊, 掛ける) {
  let 頭 = 押した列;
  while (頭 > 0 && 一覧[頭 - 1] && !一覧[頭 - 1].isSeparator && !一覧[頭 - 1].isTotalCalculator) 頭--;
  const 今 = Date.now();
  return 一覧.map((射手, 番) =>
    射手 && 番 >= 頭 && 番 <= 押した列
      ? Object.assign({}, 射手, {
          lockedBlocks: Object.assign({}, 射手.lockedBlocks || {}, { [塊]: 掛ける }),
          lastModified: 今,
        })
      : 射手
  );
}

/** 射手の列か（区切り・計ではない） */
const 射手の列か = (列) => !!列 && !列.isSeparator && !列.isTotalCalculator;

/**
 * 位置に人を差し込むとき、同じ立の隣の人が閉じている塊（鍵）。差し込む先の手前の列が射手ならその人、
 * そうでなければ後ろの列が射手ならその人から写す。どちらも区切りか計（立の端）なら、新しい立なので空
 */
function 隣の鍵(一覧, 位置) {
  const 先 =
    typeof 位置 === 'number' && !isNaN(位置) ? Math.max(0, Math.min(位置, 一覧.length)) : 一覧.length;
  const 隣 = 射手の列か(一覧[先 - 1]) ? 一覧[先 - 1] : 射手の列か(一覧[先]) ? 一覧[先] : null;
  const 出 = {};
  for (const [塊, 閉じた] of Object.entries((隣 && 隣.lockedBlocks) || {})) if (閉じた) 出[塊] = true;
  return 出;
}

/** その列の右にある、立の端（区切りか計）の番号。無ければ -1（最後の立は鍵の押し場所が無い） */
function 右の端(一覧, 番) {
  for (let 次 = 番 + 1; 次 < 一覧.length; 次++) if (一覧[次] && !射手の列か(一覧[次])) return 次;
  return -1;
}

/**
 * 並べ替えのあと、別の立へ移った射手の鍵を、移った先の立の鍵にそろえる（12/8 本人）。
 * 立の鍵は、立の端の列（計・区切り。鍵を押す所）も同じものを持っているので、それを写す。
 * 立が変わったかは、右の端の列が並べ替えの前と同じかで見る。同じ立の中の並べ替えでは触らない
 */
function 移った人の鍵をそろえる(元, 直した) {
  const 前の端 = new Map();
  元.forEach((列, 番) => {
    if (射手の列か(列)) {
      const 端 = 右の端(元, 番);
      前の端.set(列.id, 端 < 0 ? null : 元[端].id);
    }
  });
  const 今 = Date.now();
  return 直した.map((列, 番) => {
    if (!射手の列か(列) || !前の端.has(列.id)) return 列;
    const 端 = 右の端(直した, 番);
    if ((端 < 0 ? null : 直した[端].id) === 前の端.get(列.id)) return 列;
    const 鍵 = {};
    if (端 >= 0)
      for (const [塊, 閉じた] of Object.entries(直した[端].lockedBlocks || {})) if (閉じた) 鍵[塊] = true;
    return Object.assign({}, 列, { lockedBlocks: 鍵, lastModified: 今 });
  });
}

const 盤面の操作 = (書く, 状態, そのまま書く) => {
  /** いまの盤面（配列でなければ空） */
  const 今の盤面 = () => (Array.isArray(状態().archers) ? 状態().archers : []);
  /** ライブ中なら、盤面をまとめて送る */
  const ライブ中なら送る = (一覧, 本数 = 状態().shotsPerRound) => {
    const { isLiveActive, liveSessionName } = 状態();
    if (isLiveActive && liveSessionName) ライブへ盤面を送る(liveSessionName, 一覧, 本数);
  };
  /** 盤面を書き換える。元の盤面を一手として積み（取り消しで戻る）、ライブ中なら送る */
  const 一手として書く = (元, 直した) => {
    書く({
      archers: 直した,
      historyStack: [...状態().historyStack, 元],
      redoStack: [],
      lastLocalChange: Date.now(),
    });
    ライブ中なら送る(直した);
  };
  /** 一手として積まずに盤面を書き換え、ライブ中なら送る（取り消しで戻すほどではない直し） */
  const 積まずに書く = (直した) => {
    書く({ archers: 直した, lastLocalChange: Date.now() });
    ライブ中なら送る(直した);
  };
  /** その射手だけ 直し方 で直した一覧 */
  const その射手を直す = (一覧, 射手ID, 直し方) =>
    一覧.map((射手) => (射手 && 射手.id === 射手ID ? 直し方(射手) : 射手));

  return {
    addArcher: (位置, 性別) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 新しい射手 = {
        id: generateUUID(),
        name: '',
        marks: Array(状態().shotsPerRound || 8).fill(''),
        arrowLocations: Array(状態().shotsPerRound || 8).fill(null),
        gender: 性別 || '未設定',
        grade: 1,
        isGuest: false,
        isSeparator: false,
        isTotalCalculator: false,
        // 鍵をかけた立に足したら、その人も同じ塊を閉じておく（12/8 本人「ロックをかけてる立ちに人を足すと、
        // その人だけロックが掛からず、ロックし直さないといけない」）
        lockedBlocks: 隣の鍵(元, 位置),
        lastModified: Date.now(),
      };
      一手として書く(元, 差し込む(元, 位置, 新しい射手));
    },
    addSeparator: (位置) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 区切り = {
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
      };
      一手として書く(元, 差し込む(元, 位置, 区切り));
    },
    /**
     * 区切りにチーム名を付ける（リーグで大学名を出すため）。
     *
     * 区切りから右が、そのチームになる。次の区切りまで続く。
     * 区切りを1つ置いて名前を入れるだけで複数人にまとめて付くので、
     * 射手を一人ずつ設定しなくてよい。
     * 空文字にすると名前が外れ、ただの間隔に戻る。
     */
    setSeparatorTeam: (区切りのid, 名前) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 整えた = String(名前 == null ? '' : 名前)
        .trim()
        .slice(0, 20);
      let 触った = false;
      const 直した = 元.map((列) => {
        if (!列 || 列.id !== 区切りのid || !列.isSeparator) return 列;
        触った = true;
        return Object.assign({}, 列, {
          teamName: 整えた,
          // 名前が付いた区切りは、ただの隙間ではなく見出しになる。
          // 画面はこの name を出すので、外したら元の '---' に戻す
          name: 整えた || '---',
          lastModified: Date.now(),
        });
      });
      if (触った) 一手として書く(元, 直した);
    },
    /**
     * 合計の列が数える範囲を切り替える。
     *
     * 「計」（この立ちだけ・区切りで止まる）と
     * 「総計」（区切りをまたいで端まで）を行き来する。
     *
     * ボタンを増やしたり長押しを覚えてもらう代わりに、入れた列を押して
     * 切り替える。交代の内訳と合算を押して切り替えるのと同じ流儀
     */
    toggleTotalScope: (列のid) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      let 触った = false;
      const 直した = 元.map((列) => {
        if (!列 || 列.id !== 列のid || !列.isTotalCalculator) return 列;
        触った = true;
        const 次 = !列.またぐ合計;
        return Object.assign({}, 列, {
          またぐ合計: 次,
          name: 次 ? '総計' : '計',
          lastModified: Date.now(),
        });
      });
      if (触った) 一手として書く(元, 直した);
    },
    /**
     * 立ち順を入れ替える。押した列を、並びで1つ前か後ろへ動かす。
     *
     * 画面の言葉（左・右）では受け取らない。縦の表は右から左へ並び
     * （row-reverse）、横の表は上から下へ積むので、同じ「並びの後ろへ」が
     * 縦では左、横では下になる。画面の言葉で受け取ると、並べ方を変えた
     * とたんにボタンの字と動く向きが食い違う（実際そうなった）。
     * 字をどう出すかは、並べ方を知っている画面側が決める。
     *
     * 隣が区切りでも合計でも、そのまま入れ替える。またいで射手だけを
     * 選ぶ作りにすると、押しても何も動かないことがあって分かりにくい。
     *
     * ○×・矢所・鍵は列そのものが持っているので、列ごと動かせば付いていく。
     *
     * @param {string} 列のid 動かす列
     * @param {'前'|'後'} 向き 並びの向き（前＝大前寄り／後＝落寄り）
     */
    列を動かす: (列のid, 向き) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const いま = 元.findIndex((列) => 列 && 列.id === 列のid);
      if (いま < 0) return;
      const 先 = 向き === '後' ? いま + 1 : いま - 1;
      if (先 < 0 || 先 >= 元.length) return;
      const 直した = [...元];
      直した[いま] = 元[先];
      直した[先] = 元[いま];
      一手として書く(元, 移った人の鍵をそろえる(元, 直した));
    },
    /**
     * 立ち順を入れ替える。掴んだ列を、指した場所へ移す。
     *
     * 指で滑らせて動かすとき（ドラッグ）に、離した所で1回だけ呼ぶ。
     * 途中経過は書かないので、1回動かす＝取り消し1回で戻る。
     *
     * 場所は「いまの並び」での番号。抜いてから差し込むので、離した先に
     * 居た列の場所へそのまま入る。
     *
     * @param {string} 列のid     動かす列
     * @param {number} 新しい位置 いまの並びでの番号
     */
    列を並べ替える: (列のid, 新しい位置) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const いま = 元.findIndex((列) => 列 && 列.id === 列のid);
      if (いま < 0) return;
      const 数 = Number(新しい位置);
      if (!Number.isFinite(数)) return;
      const 先 = Math.max(0, Math.min(Math.trunc(数), 元.length - 1));
      if (先 === いま) return;
      const 直した = [...元];
      const 取り出した = 直した.splice(いま, 1)[0];
      直した.splice(先, 0, 取り出した);
      一手として書く(元, 移った人の鍵をそろえる(元, 直した));
    },
    /**
     * 合計の列を足す。
     *
     * @param {number} [位置] 差し込む場所。省くと末尾
     * @param {boolean} [またぐ] 手前の計もまとめて数えるか（間隔では止まる）
     *
     * ふつうの「計」は隣から左へ数え、区切りに当たると止まる（1立ぶん）。
     * またぐ合計は区切りで止まらず、端まで数える（複数立ちの合計）。
     * 前の立ちと後ろの立ちを区切りで分けているとき、両方を足せる
     */
    addTotalCalculator: (位置, またぐ) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 合計の列 = {
        id: 'total-' + generateUUID(),
        name: またぐ ? '総計' : '計',
        marks: Array(状態().shotsPerRound || 8).fill(''),
        arrowLocations: Array(状態().shotsPerRound || 8).fill(null),
        isTotalCalculator: true,
        // 手前の計もまとめて数える印。ふつうの「計」と混ぜないよう別に持つ
        またぐ合計: !!またぐ,
        gender: '未設定',
        grade: 0,
        isGuest: false,
        isSeparator: false,
        lockedBlocks: {},
        lastModified: Date.now(),
      };
      一手として書く(元, 差し込む(元, 位置, 合計の列));
    },
    deleteArcher: (射手ID) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      一手として書く(
        元,
        元.filter((射手) => 射手 && 射手.id !== 射手ID)
      );
    },
    applyOCRResult: (読み取った射手) => {
      // 閲覧用では画像から読み取った結果の取り込みも止める
      if (状態().書き換えを止めるか()) return;
      一手として書く(今の盤面(), 読み取った射手);
    },
    set自動ロックする: (値) => 書く({ 自動ロックする: 値, 入れた時刻: {} }),
    set保存時に出欠を確認する: (値) => 書く({ 保存時に出欠を確認する: 値 }),
    set横に並べる: (値) => 書く({ 横に並べる: !!値 }),
    set帯を畳む: (値) => 書く({ 帯を畳む: !!値 }),
    // 計の列の見せ方を次へ（0〜4 をめぐる。useScoreStore の 計の見せ方）
    計の見せ方を次へ: () => 書く({ 計の見せ方: ((Number(状態().計の見せ方) || 0) + 1) % 5 }),
    // 途中交代の内訳を出す・閉じる（表全体。計の欄の大きさがそろうように）
    // まとめた列が無い表では「全員分」を飛ばす（押しても何も変わらないため）
    交代の見せ方を次へ: (まとめた列がある) => {
      const 今 = Number(状態().交代の見せ方) || 0;
      書く({ 交代の見せ方: 今 === 2 ? 0 : 今 === 0 && まとめた列がある ? 1 : 2 });
    },
    set帯の取っ手は左: (値) => 書く({ 帯の取っ手は左: !!値 }),
    setライブは見るだけ: (値) => 書く({ ライブは見るだけ: !!値 }),
    // 見るだけで入っているあいだは盤面を触らせない。
    // 画面側の isReadOnly は鍵ボタンしか止めないので、根元で止める
    // 役で記録を付けられない人（見るだけの役。src/yaku.js・2026-11-19）も、ここで止める
    書き換えを止めるか: () =>
      !!(状態().isLiveActive && 状態().ライブは見るだけ) || 役の決まり.役で付けられないか(状態()),
    /**
     * 保存を止めるか。
     *
     * よその団体のライブに共有リンクで入っているときは保存しない。
     * 保存すると、その練習が自分の団体の記録として残り、分析にも混ざる。
     * 記録そのものは主催者の側で保存されるので、失われはしない
     */
    保存を止めるか: () => !!(状態().isLiveActive && 状態().よその団体のライブ),
    /**
     * その人の弓具を扱ってよいか。見るのも直すのも、この一つで判定する。
     *
     * 団体アカウント … 全員ぶん
     * 個人ログイン   … 自分のぶんだけ（他人の弓具は見せない）
     *
     * 画面側でも隠すが、隠すだけでは道が増えたときに漏れる。根元で止める
     */
    弓具を触れるか: (memberId, 黙って) => {
      const { activeGroupId: 団体, activeRole: 役, myMemberId: 自分 } = 状態();
      if (!団体) return false;
      if (役 === 'group') return true;
      if (役 === 'member' && 自分 && String(自分) === String(memberId)) return true;
      // メンバーを管理できる役（運営など。src/yaku.js・2026-11-19）は、団体の口座と同じく全員ぶん
      if (役の決まり.できるか(状態(), 'メンバーを管理する')) return true;
      if (!黙って)
        Alert.alert(
          '権限エラー',
          '弓具を扱えるのは、団体のアカウントか、本人か、メンバーを管理できる役の人だけです。'
        );
      return false;
    },
    // まとめて入った○×に「いま入れた」印を付ける。
    // 画像からの反映は toggleMark を通らないので印が付かず、
    // そのままだと「読み込み直したもの」と見なして初めから閉じてしまう。
    // 読み取りの直しが全部長押しになるのを防ぐ
    入れた印をまとめて付ける: (一覧) => {
      if (状態().書き換えを止めるか()) return;
      書く((前) => {
        const 印 = Object.assign({}, 前.入れた時刻);
        const いま = Date.now();
        (Array.isArray(一覧) ? 一覧 : []).forEach((射手) => {
          if (!射手 || !射手.id || !Array.isArray(射手.marks)) return;
          射手.marks.forEach((一つ, 番) => {
            if (一つ) 印[射手.id + ':' + 番] = いま;
          });
        });
        return { 入れた時刻: 印 };
      });
    },
    // 閉じたますが押されたことを画面に伝える（記録画面が拾って「長押しで開きます」と短く出す）。
    // 閲覧用（見るだけ）は ますを開ける も止めてあるので、そうは言えない。閲覧用だと伝える側へ回す
    // 立の鍵 … 立ごとの鍵で閉じたマス（長押しでは開かない）
    閉じたますが押された: (立の鍵 = false) => {
      if (状態().書き換えを止めるか()) {
        書く({ 閲覧でますを押した時刻: Date.now() });
        return;
      }
      書く({ 閉じたますを押した時刻: Date.now(), 閉じたのは立の鍵: !!立の鍵 });
    },
    // 長押しで、そのますだけ開ける。入れた時刻を今にする（数え直し）ので、また少し経てば閉じる。
    // 開けたことは画面に知らせる（鍵を開けた時刻）。灰色が戻るだけでは、押さえが届いたのか
    // 分かりにくい。知らせは記録画面が拾って短く出す（リセットと同じ作り）
    ますを開ける: (射手, 番) => {
      if (状態().書き換えを止めるか()) return;
      書く((前) => ({
        入れた時刻: Object.assign({}, 前.入れた時刻, { [射手 + ':' + 番]: Date.now() }),
        鍵を開けた時刻: Date.now(),
      }));
    },
    setEnableArrowLocation: (値) => 書く({ enableArrowLocation: 値 }),
    setArrowTargetType: (値) => 書く({ arrowTargetType: 値 }),
    // 見るだけ・記録を付けられない役では矢所の画面を開かない（閉じるのはいつでも。2026-12-03 本人。
    // 前は開けて、選んでも書けない画面が出た）
    setActiveArrowLocationEdit: (値) => {
      if (値 && 状態().書き換えを止めるか()) return;
      書く({ activeArrowLocationEdit: 値 });
    },
    updateArrowLocation: (射手ID, 番, 矢所) => {
      // 閲覧用では矢所（ライブにも送られる）も止める
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 今 = Date.now();
      const 直した = その射手を直す(元, 射手ID, (射手) => {
        const 列 = [...(射手.arrowLocations || [])];
        列[番] = 矢所;
        return Object.assign({}, 射手, { arrowLocations: 列, lastModified: 今 });
      });
      // ライブ中は矢所も送る。送らないと相手の画面に出ないうえ、
      // 相手からの更新で手元の矢所が消えていた
      一手として書く(元, 直した);
    },
    updateMark: (射手ID, 番, 印) => {
      // 閲覧用では○×の直接の書き換えも止める
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 今 = Date.now();
      const 直した = その射手を直す(元, 射手ID, (射手) => {
        const 列 = [...(射手.marks || [])];
        列[番] = 印;
        return Object.assign({}, 射手, { marks: 列, lastModified: 今 });
      });
      書く({
        archers: 直した,
        historyStack: [...状態().historyStack, 元],
        redoStack: [],
        lastLocalChange: 今,
      });
      // ○× は 1 ますだけ送る（盤面まるごとだと、相手が同じ時に入れた別のますを消しうる）
      const { isLiveActive, liveSessionName } = 状態();
      if (isLiveActive && liveSessionName) ライブへ1射を送る(liveSessionName, 射手ID, 番, 印, 今);
    },
    toggleMark: (射手ID, 番) => {
      // 閲覧用は黙って何も起きないと、壊れたと思わせる
      if (状態().書き換えを止めるか()) {
        書く({ 閲覧でますを押した時刻: Date.now() });
        return;
      }
      const 元 = 今の盤面();
      const 今 = Date.now();
      let 新しい印 = '';
      let 矢所も消した = false;
      const 直した = その射手を直す(元, 射手ID, (射手) => {
        const 列 = [...(射手.marks || [])];
        const 前の印 = 列[番];
        // 空 → ○ → × → 空 とめぐる
        新しい印 = 前の印 === '' ? '○' : 前の印 === '○' ? '×' : '';
        列[番] = 新しい印;
        // 空に戻したら、その射の矢所も同じ一手の中で消す（矢所を使っていない設定でも残さない。取り消し 1 回で
        // ○× と矢所が一緒に戻る）。前は記録表のマスが別の一手で消していて、取り消しが 2 回要った
        const 矢所を消す =
          新しい印 === '' && Array.isArray(射手.arrowLocations) && 射手.arrowLocations[番] != null;
        const 矢所 = 矢所を消す ? Object.assign([...射手.arrowLocations], { [番]: null }) : null;
        矢所も消した = 矢所を消す;
        return Object.assign(
          {},
          射手,
          { marks: 列, lastModified: 今 },
          矢所 ? { arrowLocations: 矢所 } : null
        );
      });
      書く({
        archers: 直した,
        historyStack: [...状態().historyStack, 元],
        redoStack: [],
        lastLocalChange: 今,
        // 入れ直したますは、また少し経ってから閉じる
        入れた時刻: Object.assign({}, 状態().入れた時刻, { [射手ID + ':' + 番]: 今 }),
      });
      // 矢所も消したときは、盤面の送り（変わったますと、射手の一覧）で一緒に届ける。○× だけ送ると、雲に残った矢所が
      // すぐ返ってきて、消したはずの矢所が全員の画面と保存した記録に残った（2026-12-31）
      if (矢所も消した) {
        ライブ中なら送る(直した);
        return;
      }
      // ライブは ○× の 1 ますだけ送る（盤面まるごとだと、相手が同じ時に入れた別のますを消しうる）
      const { isLiveActive, liveSessionName } = 状態();
      if (isLiveActive && liveSessionName) ライブへ1射を送る(liveSessionName, 射手ID, 番, 新しい印, 今);
    },
    clearArcherMarks: (射手ID) => {
      // 閲覧用ではその人の○×の消去も止める
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 本数 = 状態().shotsPerRound;
      // 矢所も一緒に消す。○×だけ消すと、消した射の矢所が分析に残る
      const 直した = その射手を直す(元, 射手ID, (射手) =>
        Object.assign({}, 射手, {
          marks: Array(本数).fill(''),
          arrowLocations: Array(本数).fill(null),
          lastModified: Date.now(),
        })
      );
      一手として書く(元, 直した);
    },
    // 1立が全部埋まって少し経つと、画面側からここが呼ばれる。
    // toggleLock と違って必ず「閉じる」側に倒す。
    // 取り消しの控えには積まない（押した覚えのない操作が戻ると分かりにくい）
    立を閉じる: (射手ID, 塊) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 押した列 = 元.findIndex((射手) => 射手 && 射手.id === 射手ID);
      if (押した列 === -1) return;
      if (元[押した列].lockedBlocks?.[塊]) return;
      積まずに書く(立の鍵を掛け替える(元, 押した列, 塊, true));
    },
    // 鍵を押して掛ける／外す（押した射手の今の鍵の逆にする）。取り消しで戻せる
    toggleLock: (射手ID, 塊) => {
      // 見るだけ・記録を付けられない役では列のロックも動かさない（画面は鍵を出さないが、根元でも止める。2026-12-03 本人）
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 押した列 = 元.findIndex((射手) => 射手 && 射手.id === 射手ID);
      if (押した列 === -1) return;
      const 掛ける = !元[押した列].lockedBlocks?.[塊];
      一手として書く(元, 立の鍵を掛け替える(元, 押した列, 塊, 掛ける));
    },
    setArcherMember: (射手ID, 部員) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      // 弓力は、その人の弓具の履歴で、弓力の入ったいちばん新しいもの。無ければ付けない
      //（前は、列に前からいた人の弓力がそのまま残った。12/31）
      const 弓力 = [...(部員?.equipments || [])]
        .sort((甲, 乙) => 乙.date - 甲.date)
        .find((弓具) => 弓具 && 弓具.weight)?.weight;
      const 直した = その射手を直す(元, 射手ID, (射手) =>
        Object.assign({}, 射手, {
          name: 部員 ? 部員.name : '',
          gender: 部員 ? 部員.gender : '未設定',
          grade: 部員 ? 部員.grade : 1,
          memberId: 部員 ? 部員.id : undefined,
          isGuest: false,
          bowWeight: 弓力,
          lastModified: Date.now(),
        })
      );
      一手として書く(元, 直した);
    },
    setArcherBowWeight: (射手ID, 弓力) => {
      // 閲覧用では弓力も止める
      if (状態().書き換えを止めるか()) return;
      積まずに書く(
        その射手を直す(今の盤面(), 射手ID, (射手) =>
          Object.assign({}, 射手, { bowWeight: 弓力, lastModified: Date.now() })
        )
      );
    },
    setArcherGuestName: (射手ID, 名前) => {
      if (状態().書き換えを止めるか()) return;
      const 元 = 今の盤面();
      const 直した = その射手を直す(元, 射手ID, (射手) =>
        Object.assign({}, 射手, {
          name: 名前,
          isGuest: true,
          gender: '未設定',
          memberId: undefined,
          bowWeight: undefined,
          lastModified: Date.now(),
        })
      );
      一手として書く(元, 直した);
    },
    setArcherGender: (射手ID, 性別) => {
      // 閲覧用では性別も止める
      if (状態().書き換えを止めるか()) return;
      積まずに書く(
        その射手を直す(今の盤面(), 射手ID, (射手) =>
          Object.assign({}, 射手, { gender: 性別, lastModified: Date.now() })
        )
      );
    },
    // ライブ中は全員で1本の履歴を使う。誰が押しても「最後の1手」が戻る
    undo: () => {
      if (状態().書き換えを止めるか()) return;
      if (状態().isLiveActive && 状態().liveSessionName) {
        状態().sharedUndo(-1);
        return;
      }
      const { historyStack, archers: 今の射手 } = 状態();
      if (historyStack.length === 0) return;
      // 中身が変わった射手には新しい日時を打ち直す。打たないと、ライブ中の
      // 取り消しが相手に届かず、主催者の画面だけ戻る食い違いになる
      const 戻す元 = 履歴の一手(historyStack[historyStack.length - 1]);
      // 射数の変更も一手なので、控えが持っていた射数へ戻す
      const 射数 = 控えの射数(戻す元) ?? 状態().shotsPerRound;
      const 戻した = restampChangedArchers(盤面を射数にそろえる(戻す元, 射数), 今の射手, Date.now());
      書く({
        historyStack: historyStack.slice(0, -1),
        redoStack: [...状態().redoStack, 今の射手],
        archers: 戻した,
        shotsPerRound: 射数,
        lastLocalChange: Date.now(),
      });
      ライブ中なら送る(戻した, 射数);
    },
    redo: () => {
      if (状態().書き換えを止めるか()) return;
      if (状態().isLiveActive && 状態().liveSessionName) {
        状態().sharedUndo(1);
        return;
      }
      const { redoStack, archers: 今の射手 } = 状態();
      if (redoStack.length === 0) return;
      // 取り消しと同じ理由で日時を打ち直す。射数を戻すのも同じ
      const 戻す元 = 履歴の一手(redoStack[redoStack.length - 1]);
      const 射数 = 控えの射数(戻す元) ?? 状態().shotsPerRound;
      const 進めた = restampChangedArchers(盤面を射数にそろえる(戻す元, 射数), 今の射手, Date.now());
      書く({
        redoStack: redoStack.slice(0, -1),
        historyStack: [...状態().historyStack, 今の射手],
        archers: 進めた,
        shotsPerRound: 射数,
        lastLocalChange: Date.now(),
      });
      ライブ中なら送る(進めた, 射数);
    },
  };
};

module.exports = { 盤面の操作 };
