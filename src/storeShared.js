'use strict';

/**
 * 店（useScoreStore.js）の外側の部品（2026-10-05 に useScoreStore.js から移した）。
 * 書き換える値の入れ物（場）、ライブ・同期・不具合の便り・端末への控えの手助け、使う読み込み。
 * 店を幾つかのファイルに分けたので、分けた先（storeBoard.js など）からも読めるように、一番外の名前をすべて書き出す。
 * 店そのものは、できたあとに useScoreStore.js が 場.店 に入れる（ここから useScoreStore.js を読み込むと輪になるため）
 */
/**
 * 店の外側で、場所をまたいで書き換える値の入れ物（2026-10-05）。
 * 前はファイルの一番外の let だった。店を幾つかのファイルに分けるとき、let は読み込んだ先から
 * 書き換えられないので、1 つの入れ物の項目に寄せた。項目と初めの値は、それぞれ使うところで置いている
 * （書けないと知らせた・合言葉の取り寄せ・部員を送る予約・名前を合わせている・最後に名前を合わせた時刻・載っている印・載っている射手たち・載っている射数・自分の送信中・在席の片付け・写しの片付け・サーバーとの時差・時差が取れた・時差の見張り・期限を知らせた・同期している・履歴を積まない）
 */
const 場 = {};
// 比較のひな型（よく見る組み合わせ）の決まり
const ひ = require('./comparePresets');
// ライブを置く枝の名前。団体IDそのままだと総当たりで覗かれる
const 秘 = require('./liveSecret');
const { 要約 } = require('./sha256');
// ライブに何台つないでいるか。電波の切れる弓道場で、相手に届いているかを見る
const 在 = require('./livePresence');
// ライブをURLで配る。編集用と閲覧用を分け、合言葉を掛けられる
const 共 = require('./liveShare');
// 端末に残す記録を選ぶ。放っておくと localStorage の上限に当たる
const 端 = require('./localTrim');
// 団体アカウントの削除（写してから消す）
const 消去 = require('./accountDeletion');
/**
 * 端末に書けなくなったことを、利用者にも一度だけ伝える。
 *
 * 便りは運営者にしか届かない。書けないまま記録を続けると、次に開いたときに
 * その練習ぶんが消えている。まだ雲へ送れていない記録は、端末に書けなければ
 * どこにも残らない（localTrim は送れていない記録を落とさないので、間引きでも空きは作れない）。
 *
 * 保存は○×を入れるたびに走るので、出すのは起動につき1回だけ。
 * 毎回出すと記録の邪魔になり、かえって読まれなくなる。
 */
場.書けないと知らせた = false;
function 書けないことを一度だけ知らせる() {
  if (場.書けないと知らせた) return;
  場.書けないと知らせた = true;
  try {
    require('./alertBridge').default.alert(
      '端末に保存できませんでした',
      '端末の空きが足りないようです。このまま続けると、入力した記録が次に開いたときに消えていることがあります。ほかのアプリやブラウザの保存領域を空けてから、もう一度お試しください。'
    );
  } catch {
    /* 知らせが出せなくても、本来の動きは続ける */
  }
}
/**
 * 端末の置き場。書けなかったことを拾うために、素の AsyncStorage を包む。
 *
 * 記録は1件およそ20KB で、本番の最大の団体はすでに2.35MB。
 * localStorage の目安は5MB、Android の AsyncStorage は既定6MB なので、
 * いつか必ず上限に当たる。素で渡していたころは、当たっても黙って通り過ぎ、
 * 端末の控えが古いまま残っていた（次に開くと古い状態が戻る）。
 *
 * ここで拾って、不具合の便りに載せる。控えが古いままになっていることは
 * 利用者には見えないので、こちらが気づけるようにしておく
 */
const 壊れた控えの印 = '.壊れた控え';
const 端末の置き場 = {
  getItem: (鍵) => AsyncStorage.getItem(鍵),
  setItem: async (鍵, 値) => {
    try {
      return await AsyncStorage.setItem(鍵, 値);
    } catch (誤り) {
      // 前に壊れていた控えの写し（下の 控えの置き場 の getItem。1〜2MB になる）が残っていれば、それを捨ててもう一度書く。
      // 古い写しのために、今の記録が端末に残らないほうが困る（2027-01-01）
      if (!鍵.endsWith(壊れた控えの印)) {
        try {
          if ((await AsyncStorage.getItem(鍵 + 壊れた控えの印)) !== null) {
            await AsyncStorage.removeItem(鍵 + 壊れた控えの印);
            return await AsyncStorage.setItem(鍵, 値);
          }
        } catch {
          /* 空けても書けない。下で知らせる */
        }
      }
      const 大きさ = 値 && 値.length ? Math.round(値.length / 1024) : 0;
      console.error('[Store] 端末に控えを書けませんでした（' + 大きさ + 'KB）', 誤り);
      不具合を控える('端末の控えが書けない', 大きさ + 'KB');
      書けないことを一度だけ知らせる();
      // 投げ返さない。書けなくても、雲への同期と画面の操作は続けられる
      return undefined;
    }
  },
  removeItem: (鍵) => AsyncStorage.removeItem(鍵),
};
/**
 * 同じブラウザでタブを 2 つ開いているとき、控えの記録表は最後に直したタブのものにする（src/hikaeNoTab.js）。web だけ。
 * localStorage に触れない設定のブラウザ・置き場の無い検査では投げるので、呼ぶ側はどれも囲む
 */
const タブの見張り = require('./hikaeNoTab').タブの見張りを作る({
  置き場: {
    getItem: (鍵) => window.localStorage.getItem(鍵),
    setItem: (鍵, 値) => window.localStorage.setItem(鍵, 値),
  },
});
/** 端末の控えの名（店の persist と、上の見張りで同じものを使う） */
const 控えの名 = 'archery-score-storage';
/** 同じブラウザのほかのタブとの合わせ（src/hikaeNoTab.js）。見張れない場では、何もしない・何も起きていないことにする */
const 見張れなければ = (手, 代わり) => {
  try {
    return 手();
  } catch {
    return 代わり;
  }
};
const ほかのタブ = {
  出入りの鍵: タブの見張り.出入りの鍵(控えの名),
  /** 手元の未送信の控えに、ほかのタブが端末に残した分を合わせる */
  未送信を取り込む: (手元) => 見張れなければ(() => タブの見張り.未送信を取り込む(控えの名, 手元), 手元),
  出たと知らせる: (状) => 見張れなければ(() => タブの見張り.出たと知らせる(控えの名, 状)),
  入ったと知らせる: () => 見張れなければ(() => タブの見張り.入ったと知らせる(控えの名)),
  出たままか: () => 見張れなければ(() => タブの見張り.出たままか(控えの名), false),
  /** このタブに入っている人が、ほかのタブでログアウトしたか（1 度だけ真を返す） */
  出たか: (状) => 見張れなければ(() => タブの見張り.ほかのタブで出たか(控えの名, 状, true), false),
};
/**
 * 端末への控えは、少しまとめてから書く。
 *
 * persist は状態が変わるたびに、控え全体を JSON にして書き直す。控えは
 * 大きい団体で 1.4MB あり、古い端末（CPU が 6 倍遅い見当）だと JSON にするのに
 * 35ms、書くのに 32ms かかった。○×を 1 つ押すたびにこれが走ると、描き直しの
 * 50ms と合わせて 100ms を超え、押した手応えが遅れる。
 *
 * そこで、状態の写しだけ受け取っておき、少し待ってから 1 回だけ JSON にして書く。
 * 続けて押したぶんは 1 回にまとまる。画面が隠れる・閉じるときは待たずに書く
 * （そこで書かないと、閉じた直後のぶんが端末に残らない）。雲への同期とライブは
 * ここを通らないので、遅らせても相手に届く速さは変わらない。
 */
const 控えの書き出し = {
  待ち: null, // { 名, 値 } … まだ書いていない最新の写し
  札: null,
  遅らせ: 600, // ms。検査では 0 にして待たずに書く
  予約(名, 値) {
    this.待ち = { 名, 値 };
    if (this.札 !== null) return;
    this.札 = setTimeout(() => this.今すぐ(), this.遅らせ);
  },
  async 今すぐ() {
    if (this.札 !== null) clearTimeout(this.札);
    this.札 = null;
    const 待ち = this.待ち;
    this.待ち = null;
    if (!待ち) return;
    let 値 = 待ち.値;
    try {
      // ほかのタブでログアウトしていたら、前の人の控えで上書きせずに、このタブも出る。知らせ（storage の出来事）を
      // 受け取れなかったタブ（裏で止まっていた）のため。出たあとの控えは、出るところで書いている
      if (
        タブの見張り.ほかのタブで出たか(待ち.名, 値.state) &&
        場.店.getState().ほかのタブのログアウトに合わせる()
      )
        return;
      値 = タブの見張り.書く前に(待ち.名, 値);
    } catch {
      /* 見張れない場では、今までどおり自分の持っている全部を書く */
    }
    if (!値) return;
    await 端末の置き場.setItem(待ち.名, JSON.stringify(値));
  },
  捨てる() {
    if (this.札 !== null) clearTimeout(this.札);
    this.札 = null;
    this.待ち = null;
  },
};
// 画面が隠れる・閉じるときは待たずに書く（web）。端末では裏に回ったとき
try {
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) 控えの書き出し.今すぐ();
    });
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', () => 控えの書き出し.今すぐ());
    window.addEventListener('beforeunload', () => 控えの書き出し.今すぐ());
  }
  const AppState = require('react-native').AppState;
  if (AppState && AppState.addEventListener) {
    AppState.addEventListener('change', (様子) => {
      if (様子 !== 'active') 控えの書き出し.今すぐ();
    });
  }
} catch {
  /* 聞き手が付けられない場でも、時間で書くほうは動く */
}
// 検査（e2e）は「端末に書かれる中身」を localStorage から読む。書くのを遅らせたので、
// まだ書いていない写しがあればそれを返す口と、待たずに書かせる口を置く。
// 後者は auth.setup が storageState を取る前に呼ぶ（Playwright は本物の
// localStorage を写すので、遅らせたぶんが入っていないと入り直しになる）。
// 本番では、読み込み直す前に書き切るのに後者を使う（止まりの知らせ・更新の帯・不具合の画面。
// 店を読み込まずに呼べる。web の端末の置き場はその場で書くので、待たなくてよい）
if (typeof globalThis !== 'undefined') {
  globalThis.__弓道の控え = () => (控えの書き出し.待ち ? JSON.stringify(控えの書き出し.待ち.値) : null);
  globalThis.__弓道の控えを書く = () => 控えの書き出し.今すぐ();
}
/**
 * 端末の控えを別の名前で残す。戻せなかった控えは、このあとの書き出しで上書きされて消えるので、その前に呼ぶ
 * （まだ雲に送れていない記録が入っていることがある）。置き場が足りず残せなくても、起動は続ける
 */
async function 控えの写しを残す(名) {
  try {
    const 文 = await 端末の置き場.getItem(名);
    if (文) await 端末の置き場.setItem(名 + 壊れた控えの印, 文);
  } catch (誤り) {
    console.error('[Store] 戻せなかった控えの写しを残せませんでした', 誤り);
  }
}
/** persist に渡す置き場。JSON にするのは書くときだけ（控えの書き出し） */
const 控えの置き場 = {
  getItem: async (名) => {
    let 文;
    try {
      文 = await 端末の置き場.getItem(名);
    } catch (誤り) {
      // 端末の置き場そのものが読めない（使えない設定のブラウザなど）。控えなしで起動する
      console.error('[Store] 端末の控えを読めませんでした', 誤り);
      不具合を控える('端末の控えが読めない', String((誤り && 誤り.message) || 誤り));
      return null;
    }
    if (文 === null || 文 === undefined) return null;
    try {
      const 控え = JSON.parse(文);
      // 前の版から使っている端末：表示の大きさを自分で変えた（100% でない）ならもう決めたものとし、変えない。
      // 100% のままなら、初めて開いた端末と同じく 10 射が縦に収まる大きさにする（12/7 本人「100% のままの人だけ当てる」。
      // src/hajimeNoHyouji.js）
      if (控え && 控え.state && 控え.state.表示の大きさを決めた === undefined) {
        const 倍 = 控え.state.viewScale;
        控え.state.表示の大きさを決めた = typeof 倍 === 'number' && 倍 !== 1;
      }
      try {
        タブの見張り.読んだ(名, 控え);
      } catch {
        /* 見張れない場。書くときも同じ */
      }
      return 控え;
    } catch (誤り) {
      // 控えが壊れている（書いている途中で落ちた・上限で切れた）。投げ返すと起動が止まるので、控えなしで起動する。
      // 壊れた中身は別の名前で残しておく（このあと新しい控えで上書きされる。送れていない記録を取り出せるように）
      const 大きさ = Math.round(文.length / 1024);
      console.error('[Store] 端末の控えが壊れていました（' + 大きさ + 'KB）。控えなしで起動します', 誤り);
      不具合を控える('端末の控えが壊れていた', 大きさ + 'KB');
      await 控えの写しを残す(名);
      return null;
    }
  },
  setItem: (名, 値) => {
    控えの書き出し.予約(名, 値);
  },
  removeItem: async (名) => {
    控えの書き出し.捨てる();
    await 端末の置き場.removeItem(名);
  },
};
// 行動を1つ控える。不具合の便りに「直前に何をしていたか」として載る。
// 氏名・的中・記録の中身は渡さない（渡すと便りに名簿が出る）
function 行動を控える(名, 中身) {
  try {
    require('./errorReporter').行動を残す(名, 中身);
  } catch {
    /* 控えられなくても、本来の動きは続ける */
  }
}
/**
 * 合言葉の取り寄せ。同時に何度呼ばれても1本にまとめる。
 *
 * ライブを始めるとき・一覧を出すとき・起動したときの3か所から呼ぶので、
 * まとめないと同じ団体に別々の合言葉を書き合い、端末ごとに枝が分かれる
 */
場.合言葉の取り寄せ = null;
// ライブを置く枝。合言葉が無ければ null を返す。
// 団体IDへ落とすと、合言葉を持つ端末と持たない端末で枝が分かれ、
// 同じ練習に入っているつもりで相手の○×が見えない形になる
//
// 合言葉は端末に残る。どの団体のものかを一緒に見ないと、団体を移った直後に
// 前の団体の枝へ書き込み、向こうの部員に今の練習が見えてしまう
function ライブの枝() {
  const 状 = 場.店.getState();
  // 閲覧用のリンクで見ているあいだは、書く先を持たない。
  // ここで団体の枝へ落とすと、部員が閲覧リンクを開いたときに、
  // その人の操作が団体の枝（参加一覧の道しるべ）を壊す
  if (状.写しを見ているか) return null;
  // 共有のライブに入っているあいだは、そのライブ専用の枝を使う。
  // 団体の合言葉を配ると、その1本で団体の全部のライブに入られてしまうので、
  // 共有するライブだけを別の枝に置いてある（src/liveShare.js）
  if (秘.枝として使えるか(状.いまのライブの枝)) return String(状.いまのライブの枝);
  const { activeGroupId: 団体, ライブの合言葉: 控え } = 状;
  if (!団体 || !控え || 控え.団体 !== 団体) return null;
  return 秘.ライブの枝(控え.合言葉);
}
/** 団体の枝。共有のライブに入っていても、こちらは団体のものを返す */
function 団体の枝() {
  const { activeGroupId: 団体, ライブの合言葉: 控え } = 場.店.getState();
  if (!団体 || !控え || 控え.団体 !== 団体) return null;
  return 秘.ライブの枝(控え.合言葉);
}
/** 共有のライブの、参加一覧に出すための道しるべ。団体の枝の下に置く */
const 道しるべの場所 = (枝, 名前) => `live_sessions/${枝}/${名前}/state`;
/**
 * この端末で変えて送った○×。{ '射手id:番': { 届いた: 時刻（まだなら null）, 前: [自分が見ていた印] } }
 * ライブが別の枝へ移ったとき、前の枝の写しに間に合わなかった分を見分ける（12/31）
 */
場.送った印 = {};
/**
 * @param {{ 鍵: string, 前: string, 印: string }[]} 送った 鍵は '射手id:番'、前は雲に載っていると分かっていた印
 * @param {Promise<any>} 送り
 */
function 送った印を控える(送った, 送り) {
  const 表 = 場.送った印;
  const 回 = (場.印の送りの回 = (場.印の送りの回 || 0) + 1);
  // 変えていないマスは控えない。ライブを始めた端末は全員の全マスを送るので、控えると、そのあとすぐリンクを作ったときに、
  // ほかの人が付けた新しい印まで自分の古い印で戻した（2027-01-02）
  for (const { 鍵, 前, 印 } of 送った) {
    const 元 = 表[鍵];
    if (!元 && 前 === 印) continue;
    const 続けて = 元 && !(元.届いた !== null && Date.now() - 元.届いた > 60 * 1000);
    表[鍵] = { 届いた: null, 前: 続けて ? [...new Set([...元.前, 前])] : [前] };
  }
  // 移った先・戻った先の最初の盤面を待つあいだに押し直したマスは、入れ直さない（押し直した印が正。2027-01-02）
  if (場.持ち越す印 && 場.持ち越す印.枝 === ライブの枝()) {
    const 押した = new Set(送った.map(({ 鍵 }) => 鍵));
    場.持ち越す印.印たち = 場.持ち越す印.印たち.filter(({ 射手ID, 番 }) => !押した.has(`${射手ID}:${番}`));
  }
  未達を直す((未達) => {
    for (const { 鍵, 前, 印 } of 送った) {
      // 途中の手だけ届いて閉じることもあるので、届いていない手の印も「自分が見ていた印」に足していく
      const 元 = 未達[鍵] ? [...new Set([...未達[鍵].前, 未達[鍵].印])] : [前];
      if (!未達[鍵] && 前 === 印) continue;
      未達[鍵] = { 前: 元, 印, 回 };
    }
  });
  const 決着した = (届いた) => {
    送った.forEach(({ 鍵 }) => {
      if (!表[鍵]) return;
      if (届いた) 表[鍵].届いた = Date.now();
      else delete 表[鍵]; // 断られた分（期限切れなど）は、もう送らない
    });
    if (場.送った印 !== 表) return; // もう別のライブ（枝）に居る
    未達を直す((未達) => {
      for (const { 鍵 } of 送った) {
        if (!未達[鍵]) continue;
        if (未達[鍵].回 === 回) delete 未達[鍵];
      }
    });
  };
  送り.then(
    () => 決着した(true),
    () => 決着した(false)
  );
}
/**
 * まだ雲に届いていない○× の控え（ライブの続き の 未達。{ '射手id:番': { 前（雲にあってよい印の列）, 印, 回 } }）を直す。端末に残す。
 * 電波が弱い・圏外のときに付けた○× は、届く前にアプリが閉じる（スマホは裏に回したアプリをよく落とす）と、開き直して
 * ライブへ戻ったときに雲の盤面で上書きされて消えた（2027-01-02）。戻ったときに 持ち越した印を入れ直す が使う
 */
function 未達を直す(直す) {
  const { ライブの続き: 続き } = 場.店.getState();
  if (!続き) return;
  const 未達 = Object.assign({}, 続き.未達);
  直す(未達);
  const 在る = Object.keys(未達).length > 0;
  if (!在る && !続き.未達) return;
  const 次 = Object.assign({}, 続き, { 未達 });
  if (!在る) delete 次.未達;
  場.店.getState().updateState({ ライブの続き: 次 });
}
/**
 * まだ届いていないか、届いてから 1 分たっていないマスと、いまの印。圏外で付けていた分は、つながった直後に
 * 「移った」の知らせと前後して届くので、押した時刻では決めない
 */
function 間に合わなかったかもしれない印(射手たち, 今) {
  const 出 = [];
  for (const [鍵, { 届いた, 前 }] of Object.entries(場.送った印)) {
    if (届いた !== null && 今 - 届いた > 60 * 1000) continue;
    const 境 = 鍵.lastIndexOf(':');
    const [射手ID, 番] = [鍵.slice(0, 境), Number(鍵.slice(境 + 1))];
    const 射手 = (射手たち || []).find((一人) => 一人 && 一人.id === 射手ID);
    if (射手 && Array.isArray(射手.marks) && 番 < 射手.marks.length)
      出.push({ 射手ID, 番, 前, 印: 射手.marks[番] || '' });
  }
  return 出;
}
/**
 * ライブが別の枝へ移っていたら、付いていく。
 *
 * 誰かが「配る」を押すと、そのライブは専用の枝へ移る（ライブを共有する）。
 * 押した本人だけが移ると、残りの台は元の枝に取り残されてライブが分裂する。
 * 元の枝に置かれた「移った先」を見て、みんなで付いていく。
 *
 * 主催者かどうかは変えない。移したのが参加者でも、主催者は主催者のまま
 */
function 移ったら付いていく(届いた状態, 書く, 状態) {
  if (!届いた状態) return false;
  // 目印は2通りある。
  //   ・移った先 … 共有の枝から別の共有の枝へ移したとき
  //   ・共有の枝 … 団体の枝から移したとき。元の節点はそのまま道しるべになる
  const 先 = 秘.枝として使えるか(届いた状態.移った先)
    ? String(届いた状態.移った先)
    : 秘.枝として使えるか(届いた状態.共有の枝)
      ? String(届いた状態.共有の枝)
      : null;
  if (!先 || 先 === ライブの枝()) return false;
  const 名前 = 状態().liveSessionName;
  if (!名前) return false;
  const 主催だった = 状態().isHost;
  const よそだった = !!状態().よその団体のライブ;
  console.log('[Store] ライブが配られたので、新しい枝へ移ります');
  // 移る直前や圏外で入れた ○× は、配った人の写しに間に合っていないことがある。覚えておき、移った先の盤面に無ければ
  // 入れ直す（storeLive の 持ち越した印を入れ直す。12/31）
  const 今 = Date.now();
  // 開き直した直後で、閉じる前の分（持ち越す印）をまだ入れ直していなければ、それも持っていく
  const 残り = 場.持ち越す印 && 場.持ち越す印.枝 === ライブの枝() ? 場.持ち越す印.印たち : [];
  場.持ち越す印 = {
    枝: 先,
    印たち: [...残り, ...間に合わなかったかもしれない印(状態().archers, 今)],
    未達: (状態().ライブの続き || {}).未達,
  };
  状態().joinLiveSync(名前, 状態().ライブは見るだけ, {
    枝: 先,
    閲覧枝: 届いた状態.移った先の閲覧枝 || 届いた状態.閲覧の枝 || null,
  });
  // joinLiveSync は「自分の団体のライブ」として入る。よその団体のライブなら印を付け直す（控えにも）
  書く((前) => ({
    isHost: 主催だった,
    よその団体のライブ: よそだった,
    ライブの続き:
      よそだった && 前.ライブの続き ? Object.assign({}, 前.ライブの続き, { よそ: true }) : 前.ライブの続き,
  }));
  return true;
}
/** 閲覧用の写しの置き場所。書き込まれても本物の記録には届かない */
const 写しの場所 = (枝, 名前) => `live_view/${枝}/${名前}/state`;
/**
 * 盤面の書き込みを、閲覧用の写しへも流す。
 *
 * 閲覧の人には写しの枝しか渡していない。本物の枝を知らないので、
 * 写しに何を書かれても記録には届かない。これが「閲覧用」の中身。
 * 写しを汚されても、次の書き込みで上から直る。
 *
 * 共有していないライブでは何もしない（閲覧枝が無いため）。
 * 自分が写しを見ている側のときも書かない（見るだけの人が書いてしまう）
 */
function 写しへも流す(名前, 中身) {
  const { いまのライブの枝: 編集枝, いまのライブの閲覧枝: 閲覧枝, 写しを見ているか } = 場.店.getState();
  if (!Firebaseの器.rtdb || 写しを見ているか || !名前) return;
  if (!秘.枝として使えるか(閲覧枝)) return;
  // 書き手の印を置いてから書く（配った人は印が無くても書けるが、参加者は印が要る。下の 写しの書き手に登録する）
  const 書く = () => RTDB.update(RTDB.ref(Firebaseの器.rtdb, 写しの場所(閲覧枝, 名前)), 中身);
  写しの書き手に登録する(編集枝, 閲覧枝, 名前)
    .then(書く)
    .catch((誤り) => {
      // 断られたら、覚えている印は消されたとみて（配った人がライブを片付けると印の枝ごと消える。同じ名前で
      // 配り直すと、覚えたままでは印を置き直さない。12/4 の点検）、1 回だけ置き直して書き直す
      if (!/permission/i.test(String((誤り && (誤り.code || 誤り.message)) || ''))) return;
      const 口座 = Firebaseの器.auth && Firebaseの器.auth.currentUser && Firebaseの器.auth.currentUser.uid;
      書き手の印.delete(`${閲覧枝}/${名前}/${口座}`);
      return 写しの書き手に登録する(編集枝, 閲覧枝, 名前).then((置けた) => (置けた ? 書く() : null));
    })
    .catch(() => {
      /* 写しが遅れても、記録そのものには関わらせない */
    });
}
/** 印を置いた（置いている途中の）写し。鍵は「閲覧の枝/名前/口座」、値は置けたか */
const 書き手の印 = new Map();
/**
 * 閲覧用の写しの書き手の印（live_view_editors/{閲覧の枝}/{名前}/{口座} = 編集の枝）を置く。
 * 決まり（database.rules.json）は、印のある人と配った人にだけ写しを書き換え・消させる。印は、その写しを指す編集の枝の
 * 名前を値に置けたときだけ通る。見るだけの人は編集の枝を知らないので置けず、写しを汚せない（2026-12-03 本人）。
 * 同じ写しには 1 回だけ置く（置いている途中なら同じ約束を返す）。置けなくても投げない（前の決まりのまま・配った人など）
 * @returns {Promise<boolean>} 置けたか
 */
function 写しの書き手に登録する(編集枝, 閲覧枝, 名前) {
  const 口座 = Firebaseの器.auth && Firebaseの器.auth.currentUser && Firebaseの器.auth.currentUser.uid;
  if (!Firebaseの器.rtdb || !口座 || !名前) return Promise.resolve(false);
  if (!秘.枝として使えるか(編集枝) || !秘.枝として使えるか(閲覧枝) || 編集枝 === 閲覧枝)
    return Promise.resolve(false);
  const 鍵 = `${閲覧枝}/${名前}/${口座}`;
  if (!書き手の印.has(鍵))
    書き手の印.set(
      鍵,
      RTDB.set(RTDB.ref(Firebaseの器.rtdb, `live_view_editors/${鍵}`), String(編集枝)).then(
        () => true,
        () => {
          書き手の印.delete(鍵);
          return false;
        }
      )
    );
  return 書き手の印.get(鍵);
}
/**
 * そのライブの閲覧用の写しを消す（ライブを消す・保存して終える）。主催者以外でも消せるよう、印を置いてから消す。
 * 印の決まりは本体（live_sessions）の 閲覧の枝 を見るので、**本体より先に**呼ぶ（12/3 本人「自分を登録 → 写しを消す → 本体を消す」）。
 * 消せたら自分の印も片付ける
 */
async function 写しを消す(編集枝, 閲覧枝, 名前) {
  if (!Firebaseの器.rtdb || !秘.枝として使えるか(閲覧枝) || !名前) return;
  await 写しの書き手に登録する(編集枝, 閲覧枝, 名前);
  const 口座 = Firebaseの器.auth && Firebaseの器.auth.currentUser && Firebaseの器.auth.currentUser.uid;
  try {
    await RTDB.remove(RTDB.ref(Firebaseの器.rtdb, `live_view/${閲覧枝}/${名前}`));
  } catch {
    /* 消せなくても、本体の片付けは続ける（期限が来れば決まりが読ませない） */
  }
  if (口座)
    await RTDB.remove(RTDB.ref(Firebaseの器.rtdb, `live_view_editors/${閲覧枝}/${名前}/${口座}`)).catch(
      () => {}
    );
  書き手の印.delete(`${閲覧枝}/${名前}/${口座}`);
}
/**
 * 参加一覧の節点から、共有のライブの道しるべだけを拾う。
 *
 * 共有のライブは団体の枝に盤面を置かず、道しるべ（共有の枝の名前）だけを置く。
 * 参加するときにこれを辿らないと、中身の無い節点を見に行って何も出ない
 */
function 道しるべたちを拾う(節点) {
  const 出 = {};
  if (!節点 || typeof 節点 !== 'object') return 出;
  for (const 名 of Object.keys(節点)) {
    const 状 = (節点[名] || {}).state;
    if (状 && 秘.枝として使えるか(状.共有の枝))
      出[名] = Object.assign(
        { 共有の枝: String(状.共有の枝), 閲覧の枝: 状.閲覧の枝 || null },
        // 期限は後から足した。古い道しるべには無いので、null で埋めないこと。
        // 埋めると「期限なし」と区別がつかなくなる
        '期限' in 状 ? { 期限: 状.期限 } : null
      );
  }
  return 出;
}
// 行動の控えを捨てる。ログアウトのときに呼ぶ
function 行動の控えを捨てる() {
  try {
    require('./errorReporter').行動を捨てる();
  } catch {
    /* 捨てられなくても、ログアウトそのものは進める */
  }
}
// 貯まっている便りを出し直す。errorReporter は呼ぶときに読む
function 溜まりを流し直す() {
  try {
    require('./errorReporter').溜まりを流す();
  } catch {
    /* 便りを出せなくても、同期は続ける */
  }
}
/**
 * その失敗が「入り直せば直るもの」か。
 *
 * 端末のサインインが外れると、雲への読み書きがすべて permission-denied で
 * 断られる。画面は端末の控えから出るので一見データはあり、利用者からは
 * 「同期エラー」としか見えない。何をすればよいか分からないまま、記録だけが
 * 届かなくなる（2026-09-09、本番の団体A で便り20通ぶん溜まった）。
 * 見分けて、入り直すよう伝える。
 */
function 入り直せば直るか(誤り) {
  if (!誤り) return false;
  const 符 = 誤り.code || 誤り.name || '';
  if (符 === 'permission-denied' || 符 === 'unauthenticated') return true;
  return /Missing or insufficient permissions|permission-denied|unauthenticated/i.test(
    String(誤り.message || '')
  );
}
/** 入り直しの案内。画面の帯に出す */
const 入り直しの案内 = 'ログインし直してください（ここを押す）。送れていない記録は、そのあと送られます。';

/** App Check の印が戻るのを待つ長さ（過ぎたら前のとおり入り直しの窓を出す） */
const 印の戻りを待つ長さ = 30 * 1000;
/** 黙って取り直したあと、また断られたら窓を出すまでの間（印のせいではなかった） */
const 黙って取り直したあとの間 = 60 * 1000;
/** 入ってから、断られても一度は黙って取り直す間。前の証のまま雲に届いた見張りが断られることがある（2027-01-02） */
const 入った直後の間 = 15 * 1000;
/** 入った・入り直した（setAuth）。読みを始めたときの 入った回 と比べると、入り直す前に始めた読みかが分かる */
function 入ったと控える() {
  場.入った回 = 入った回() + 1;
  場.入った時刻 = Date.now();
}
const 入った回 = () => 場.入った回 || 0;
/** 検査で、待っている様子を空にする */
function 入り直しの待ちを忘れる() {
  clearTimeout(場.直後の時計);
  場.直後の時計 = null;
  場.入った時刻 = 0;
  if (場.印の戻りを待つのをやめる) 場.印の戻りを待つのをやめる();
  場.印の戻りを待つのをやめる = null;
  場.黙って取り直した時刻 = 0;
}
/**
 * 断られた（入り直せば直るか）ときに、入り直しの窓を出すか決める（11/20 本人「黙って取り直す」）。
 * App Check の印が一時的に取れないと、強制している Firestore は permission-denied で断り、前はすぐ窓が出た（11/19 1:34 に
 * 古い iPad で、電波が戻った直後の印の取り直しが失敗して 1 回。窓は印が戻っても閉じず、パスワードか個人IDを入れ直すしかない）。
 *   ・印が取れていない間の断り … 窓は出さず、印が戻ったら見張りを付け直して同期する。30 秒たっても戻らないときだけ窓
 *   ・印はもう戻っているが、少し前（1 分以内）まで取れていなかった … 入れ違い。一度だけ黙って取り直す
 *   ・黙って取り直したあと 1 分以内にまた断られた … 印のせいではない（ログインが外れたなど）。窓
 *   ・入り直した直後・入り直す前に始めた読み … 前の証での断り。一度だけ黙って取り直す（2027-01-02。パスワードは通ったのに、
 *     もう一度「ログインし直してください」が出ていた）。取り直してもまた断られたら窓
 * 窓は前のとおり（決めたこと 11/7。印が取れないままなら「読み込み直す」も添える。src/ReloginModal.js）
 * @param {Function} 書く 店の set
 * @param {Function} 状態 店の get
 * @param {{始めた回?: number, 印?: object, 待つ長さ?: number, 直後に待つ長さ?: number, 同期を待つ長さ?: number, 今?: () => number}} [道具]
 *   始めた回：断られた読みを始めたときの 入った回。ほかは検査用
 */
function 入り直しを頼む(書く, 状態, 道具 = {}) {
  if (状態().出ている途中) return;
  const 今 = 道具.今 || Date.now;
  const 窓を出す = () => {
    if (状態().出ている途中) return;
    書く({ 再ログインの案内: 入り直しの案内, 入り直しが要る: !状態().入り直しをあとに });
  };
  const 団体 = 状態().activeGroupId;
  const 取り直す = (訳 = 'App Check の印が戻った') => {
    if (!団体 || 状態().activeGroupId !== 団体 || 状態().出ている途中) return;
    場.黙って取り直した時刻 = 今();
    console.log(`[Store] ${訳}ので、見張りを付け直して同期します（入り直しの窓は出さない）`);
    for (const 名 of [
      'listenToConfig',
      'listenToSessions',
      'listenToTrash',
      'listenToMembers',
      'listenToAlumni',
    ])
      if (typeof 状態()[名] === 'function') Promise.resolve(状態()[名]()).catch(() => {});
    // 同期は少しあとに回す。断られた同期の catch から呼ばれたとき（入れ違い）は、その同期がまだ終わっておらず
    //（場.同期している）、すぐ呼ぶと飛ばされうる（11/20 の 2 回目の見直し）
    setTimeout(() => {
      if (状態().activeGroupId !== 団体 || typeof 状態().syncSessions !== 'function') return;
      Promise.resolve(状態().syncSessions()).catch(() => {});
    }, 道具.同期を待つ長さ ?? 1000);
  };
  const 前の証で始めた = 道具.始めた回 !== undefined && 道具.始めた回 !== 入った回();
  if (前の証で始めた || 今() - (場.入った時刻 || 0) < 入った直後の間) {
    if (場.直後に取り直した回 !== 入った回()) {
      場.直後に取り直した回 = 入った回();
      場.直後の時計 = setTimeout(() => {
        場.直後の時計 = null;
        取り直す('入り直した直後に断られた');
      }, 道具.直後に待つ長さ ?? 1500);
      return;
    }
    if (前の証で始めた || 場.直後の時計) return; // もう取り直した・これから取り直す
  }
  let 印 = 道具.印;
  if (!印) {
    try {
      印 = require('./setupAppCheck');
    } catch {
      印 = null;
    }
  }
  if (!印 || typeof 印.印が取れていないか !== 'function') return 窓を出す();
  if (今() - (場.黙って取り直した時刻 || 0) < 黙って取り直したあとの間) return 窓を出す();
  if (印.印が取れていないか()) {
    // もう待っている（同じ断りが見張りと同期から続けて届く）
    if (場.印の戻りを待つのをやめる) return;
    const 時計 = setTimeout(() => {
      if (場.印の戻りを待つのをやめる) 場.印の戻りを待つのをやめる();
      場.印の戻りを待つのをやめる = null;
      // 待っている間に別の団体へ入り直した・ログアウトしたなら出さない（前の団体の断り）
      if (状態().activeGroupId === 団体) 窓を出す();
    }, 道具.待つ長さ ?? 印の戻りを待つ長さ);
    const 待つのをやめる =
      typeof 印.印が戻ったら === 'function'
        ? 印.印が戻ったら(() => {
            clearTimeout(時計);
            場.印の戻りを待つのをやめる = null;
            取り直す();
          })
        : () => {};
    場.印の戻りを待つのをやめる = () => {
      clearTimeout(時計);
      待つのをやめる();
    };
    return;
  }
  const 最後 = typeof 印.最後に印が取れなかった時刻 === 'function' ? 印.最後に印が取れなかった時刻() : 0;
  if (最後 && 今() - 最後 < 黙って取り直したあとの間) return 取り直す();
  窓を出す();
}
// 不具合をこちらに控える。送れなければ端末に貯まり、つながったときに出し直す。
// errorReporter → useScoreStore の向きに参照があるので、ここでは呼ぶときに読む
function 不具合を控える(出どころ, 誤り) {
  // 通信が切れていただけ（unavailable）は不具合として送らない。Firestore はつながると自分で続きを取る。
  // 10/7 に記録の見張りが電波の弱い所で 4 回送っていた（差分の同期の問い合わせが unavailable）
  if (誤り && (誤り.code === 'unavailable' || 誤り.code === 'firestore/unavailable')) return;
  try {
    require('./errorReporter').不具合を送る(出どころ, 誤り);
  } catch {
    /* 控えられなくても、同期そのものは続ける */
  }
}
/** 送り直せば済む・もう別に扱っている誤り（電波・混み合い・証の切れ・ほかの端末が消した） */
const 送り直せば済むか = (誤り) =>
  /unavailable|aborted|cancelled|deadline-exceeded|network|unauthenticated|not-found/.test(
    String((誤り && (誤り.code || 誤り.message)) || '')
  );
const 控えた送りの失敗 = new Set();
/**
 * 直した・消した・名簿を変えた分を雲へ送れなかったとき、送り直しても直らない誤り（決まりに断られた・中身がおかしい）だけを
 * 便りにする。前は端末に「未同期」が残るだけで、決まりの誤りで全員の直しが断られていても運営には分からなかった（2027-01-02）。
 * 5 分ごとの送り直しで同じ誤りが続くので、アプリを開いているあいだに 1 つの誤りにつき 1 通
 */
function 送れなかったと控える(状態, 出どころ, 誤り) {
  // ログアウトしたあとに断られただけ
  if (!状態().activeGroupId || 送り直せば済むか(誤り)) return;
  const 札 = `${状態().activeGroupId}|${出どころ}|${(誤り && (誤り.code || 誤り.message)) || 誤り}`;
  if (控えた送りの失敗.has(札)) return;
  控えた送りの失敗.add(札);
  不具合を控える(出どころ, 誤り);
}
const zustand = require('zustand');
// Firebase を用意する（読み込むだけで初期化される。中身は下の Firebaseの器 が読むたびに取る）
require('./db');
const FirebaseAuth = require('./kumo').FirebaseAuth;
const 素のFirestore = require('./kumo').Firestore;
/**
 * 記録が変わった印（3 段目・2026-11-19 本人「すぐ届く」）。記録（sessions）かゴミ箱（trash）を書けたら、
 * groups/{団体}/changes/sessions にサーバーの時刻（at）を置く。記録を直接読めない役の端末（部員（自分））は
 * これを見張り、変わったら中継から自分の行を取り直す（storeSync の 記録の印を見張る）。
 * 店（storeSessions・storeSync・storeMembers など）はみな下の Firestore を使うので、ここで書き込みを包めば、
 * 記録を書く道を足しても印を書き忘れない。印は一括に混ぜず、書けたあとに別に書く（印の決まりを配る前の雲や、
 * 書けなかったときに、記録の保存まで巻き添えで断られないように）。印が書けなくても黙って捨てる
 */
const 記録の置き場の団体 = (参照) => {
  const 道 = 参照 && typeof 参照.path === 'string' ? 参照.path : '';
  const 合う = /^groups\/([^/]+)\/(sessions|trash)\/[^/]+$/.exec(道);
  return 合う ? 合う[1] : null;
};
function 記録が変わった印を書く(団体) {
  const db = Firebaseの器.db;
  if (!db || !団体) return;
  try {
    素のFirestore
      .setDoc(素のFirestore.doc(db, `groups/${団体}/changes`, 'sessions'), {
        at: 素のFirestore.serverTimestamp(),
      })
      .catch(() => {});
  } catch {
    /* 印は無くてもよい（開いた・戻った・引いたときには取る） */
  }
}
const 書けたら印 = (団体たち) => (返り) => {
  for (const 団体 of 団体たち) 記録が変わった印を書く(団体);
  return 返り;
};
/**
 * 溜まっている自分の書き込みが雲に届くのを待つ（取引の前）。setDoc・updateDoc は圏外なら Firestore が端末に溜め、つながると
 * 順に送る。取引はその列に並ばず直に書くので、待たないと、先に書いた新しい値に、溜まっていた古い値があとから重なった
 *（圏外で題を直し、続けて ○× と題を直してつながると、先の題に戻った。2027-01-01）。溜めたまま開き直しても効く。
 * 15 秒で届かなければ、圏外の取引と同じく unavailable で終わる（呼ぶ側は次の機会に送り直す）
 */
const 溜まった書き込みを待つ = (db) => {
  let 時計 = null;
  const 時間切れ = new Promise((_, だめ) => {
    時計 = setTimeout(
      () => だめ(Object.assign(new Error('先の書き込みがまだ届いていません'), { code: 'unavailable' })),
      15 * 1000
    );
  });
  return Promise.race([素のFirestore.waitForPendingWrites(db), 時間切れ]).finally(() => clearTimeout(時計));
};
const 包んだ書き込み = {
  writeBatch: (...引数) => {
    const 束 = 素のFirestore.writeBatch(...引数);
    const 団体たち = new Set();
    for (const 名 of ['set', 'update', 'delete']) {
      const 元 = 束[名].bind(束);
      束[名] = (参照, ...残り) => {
        const 団体 = 記録の置き場の団体(参照);
        if (団体) 団体たち.add(団体);
        元(参照, ...残り);
        return 束;
      };
    }
    const 元の送り = 束.commit.bind(束);
    束.commit = () => 元の送り().then(書けたら印(団体たち));
    return 束;
  },
  setDoc: (参照, ...残り) =>
    素のFirestore.setDoc(参照, ...残り).then(書けたら印([記録の置き場の団体(参照)].filter(Boolean))),
  updateDoc: (参照, ...残り) =>
    素のFirestore.updateDoc(参照, ...残り).then(書けたら印([記録の置き場の団体(参照)].filter(Boolean))),
  deleteDoc: (参照, ...残り) =>
    素のFirestore.deleteDoc(参照, ...残り).then(書けたら印([記録の置き場の団体(参照)].filter(Boolean))),
  // トランザクション（団体の端末の「名前のずれを直す」が記録の名前を直す）も、書けたら印を置く。やり直しで手が
  // 何度呼ばれても、団体は 1 回だけ数える（11/20 の見直し）
  runTransaction: async (db, 手, ...残り) => {
    await 溜まった書き込みを待つ(db);
    const 団体たち = new Set();
    return 素のFirestore
      .runTransaction(
        db,
        (取引) => {
          for (const 名 of ['set', 'update', 'delete']) {
            if (typeof 取引[名] !== 'function') continue;
            const 元 = 取引[名].bind(取引);
            取引[名] = (参照, ...引数) => {
              const 団体 = 記録の置き場の団体(参照);
              if (団体) 団体たち.add(団体);
              元(参照, ...引数);
              return 取引;
            };
          }
          return 手(取引);
        },
        ...残り
      )
      .then(書けたら印(団体たち));
  },
};
// 包む 4 つのほかは、その都度もとの Firestore から引く（写し取ると、あとから差し替えた関数が店に効かない）
const Firestore = new Proxy(素のFirestore, {
  get: (元, 名) => (Object.prototype.hasOwnProperty.call(包んだ書き込み, 名) ? 包んだ書き込み[名] : 元[名]),
});
const RTDB = require('./kumo').RTDB;
const Alert = require('./alertBridge').default;
const { IS_WEB } = require('./IS_WEB');
const { generateUUID } = require('./uuid');
const middleware = require('zustand/middleware');
const AsyncStorage =
  require('@react-native-async-storage/async-storage').default ??
  require('@react-native-async-storage/async-storage');
const netinfo =
  require('@react-native-community/netinfo').default ?? require('@react-native-community/netinfo');
const Firebaseの器 = {
  dbInstance: null,
  authInstance: null,
  get db() {
    if (Firebaseの器.dbInstance) return Firebaseの器.dbInstance;
    const res = require('./db');
    if (res && res.db) {
      Firebaseの器.dbInstance = res.db;
      return res.db;
    }
    try {
      const fbApp = require('./kumo').FirebaseApp.getApp();
      const firestore = require('./kumo').Firestore.getFirestore(fbApp);
      if (firestore) {
        Firebaseの器.dbInstance = firestore;
        return firestore;
      }
    } catch {
      /* まだ用意できていないだけ。undefined を返すと waitForDb が待つ */
    }
    return undefined;
  },
  get auth() {
    if (Firebaseの器.authInstance) return Firebaseの器.authInstance;
    const res = require('./db');
    if (res && res.auth) {
      Firebaseの器.authInstance = res.auth;
      return res.auth;
    }
    try {
      const fbApp = require('./kumo').FirebaseApp.getApp();
      const auth = require('./kumo').FirebaseAuth.getAuth(fbApp);
      if (auth) {
        Firebaseの器.authInstance = auth;
        return auth;
      }
    } catch {
      /* まだ用意できていないだけ。undefined を返すと waitForDb が待つ */
    }
    return undefined;
  },
  get rtdb() {
    return require('./db').rtdb;
  },
};
const waitForDb = async () => {
  const mod = require('./db');
  if (mod.dbReady) {
    const dbInst = await mod.dbReady;
    Firebaseの器.dbInstance = dbInst;
    return dbInst;
  }
  if (mod.db) {
    Firebaseの器.dbInstance = mod.db;
    return mod.db;
  }
  return undefined;
};
場.部員を送る予約 = {};
// 記録の射手の名前を、メンバーのいまの名前に合わせている最中か。と、最後に合わせた時刻（名前のずれを直す）
場.名前を合わせている = false;
場.最後に名前を合わせた時刻 = 0;
// 同期の判断に使う純粋な関数は syncRules.js にある。店の各ファイルが使うものを、ここから名前で配る
const 同期規則 = require('./syncRules');
const 名前の整合 = require('./memberNameSync');
const { 送る出欠 } = require('./kawattaKoumoku');
const generateUniquePersonalId = 同期規則.generateUniquePersonalId;
const mergeById = 同期規則.mergeById;
const 一覧の配列 = 同期規則.一覧の配列;
const 射手の一覧を重ねる = 同期規則.射手の一覧を重ねる;
const ライブへ送る形の射手 = 同期規則.ライブへ送る形の射手;
const 射手の見比べ形 = 同期規則.射手の見比べ形;
const 届いた射手に合わせる = 同期規則.届いた射手に合わせる;
const 印だけの差分 = 同期規則.印だけの差分;
const 差分を当てる = 同期規則.差分を当てる;
const 射数の差分 = 同期規則.射数の差分;
const 射数差を当てる = 同期規則.射数差を当てる;
const 盤面を射数にそろえる = 同期規則.盤面を射数にそろえる;
const 項目の差分 = 同期規則.項目の差分;
const 項目差分を当てる = 同期規則.項目差分を当てる;
const restampChangedArchers = 同期規則.restampChangedArchers;
const normalizeArrowLocations = 同期規則.normalizeArrowLocations;
const dropUndefinedDeep = 同期規則.dropUndefinedDeep;
const trashedAtMillis = 同期規則.trashedAtMillis;
const normalizeTag = 同期規則.normalizeTag;
const cleanUpTagsArray = 同期規則.cleanUpTagsArray;
const 参加できるライブ = 同期規則.参加できるライブ;
const 終わったライブか = 同期規則.終わったライブか;
const cleanUpSessions = 同期規則.cleanUpSessions;
const 記録の射手を整える = 同期規則.記録の射手を整える;
// 雲の記録の日時（日時型）を、手元の形（ミリ秒）にする。雲から受け取る口ではすべて通す
const 記録の日時を数に = 同期規則.記録の日時を数に;
// 記録とゴミ箱の記録を雲へ書く形に（日付と射手の更新日時を日時型に。syncRules の 記録を雲の形に）。
// 記録とゴミ箱を書くところは全部これを通す
const 雲へ書く記録 = (記録) =>
  同期規則.記録を雲の形に(記録, (ミリ秒) => Firestore.Timestamp.fromMillis(ミリ秒));
/**
 * 控えに残す「外した記録の id」。いま外すもの（予算に入りきらないもの）に、前に外して
 * まだ雲から取り直せていないもの（手元に無いもの）を足す。後者を落とすと、取り直す前に
 * 控えが書かれたとき（電波の無い所で開いた・取り直しの前に閉じた・同期が重なって飛ばされた）
 * に一覧が空で上書きされ、外した記録が 7 日ごとの全件まで戻らなかった（2026-09-25 に気づいた）
 */
const 外した記録のid = (記録たち, 残す記録, まだ戻していない) => {
  const 全部 = Array.isArray(記録たち) ? 記録たち : [];
  const 手元にある = new Set(全部.map((記録) => 記録 && 記録.id));
  const 出 = (Array.isArray(まだ戻していない) ? まだ戻していない : []).filter(
    (id) => typeof id === 'string' && id && !手元にある.has(id)
  );
  if (残す記録.length < 全部.length) {
    const 残す = new Set(残す記録.map((記録) => 記録 && 記録.id));
    for (const 記録 of 全部) if (記録 && 記録.id && !残す.has(記録.id)) 出.push(記録.id);
  }
  return [...new Set(出)];
};
/**
 * 雲から直接読んだ答えか。端末の控え（Firestore の IndexedDB）から答えたものは偽。
 * 電波が無いと getDocs はエラーにせず控えから返す。控えには見張りで届いた新しい文書も
 * 入っているので、それで境目を進めると、その間にほかの端末が直した記録を取りこぼす
 */
const 雲から読んだか = (返り) => !(返り && 返り.metadata && 返り.metadata.fromCache);
/**
 * 記録を id で取る。in は 30 件までなので分けて問い合わせる。雲に無い id（ゴミ箱へ移った・
 * 完全に消した）は返らない
 */
const idで記録を取る = async (置き場, ids) => {
  const 一意 = [...new Set((ids || []).filter((id) => typeof id === 'string' && id))];
  if (!一意.length) return { 文書たち: [], 雲から: true };
  const 切れ端 = [];
  for (let 頭 = 0; 頭 < 一意.length; 頭 += 30) 切れ端.push(一意.slice(頭, 頭 + 30));
  // まとめて投げる（読み取りの数は同じ。順に待つと、外した記録が多い団体ほど起動が遅れる）
  const 返りたち = await Promise.all(
    切れ端.map((ids30) =>
      Firestore.getDocs(Firestore.query(置き場, Firestore.where(Firestore.documentId(), 'in', ids30)))
    )
  );
  const 出 = [];
  for (const 返り of 返りたち) 返り.forEach((文書) => 出.push(文書));
  return { 文書たち: 出, 雲から: 返りたち.every(雲から読んだか) };
};
// 雲から読んだままの中身。差分の同期の境目は、数に直す前の形で決める（日時型だけを数える。
// syncRules の 境目を進める）
const 読んだままの中身 = (返り) => {
  const 出 = [];
  返り.forEach((文書) => 出.push(文書.data()));
  return 出;
};
const 印の列にそろえる = (値, 本数) => {
  if (!値) return 本数 ? Array(本数).fill('') : [];
  if (Array.isArray(値)) {
    const 列 = 値.map((印) => (印 == null ? '' : 印));
    return 本数 && 列.length < 本数 ? [...列, ...Array(本数 - 列.length).fill('')] : 列;
  }
  if (typeof 値 === 'object') {
    const 鍵たち = Object.keys(値);
    if (鍵たち.length > 0 && 鍵たち.every((鍵) => !isNaN(Number(鍵)))) {
      const 最大の添字 = Math.max(...鍵たち.map(Number));
      const 長さ = 本数 ? Math.max(本数, 最大の添字 + 1) : 最大の添字 + 1;
      const 列 = Array(長さ).fill('');
      鍵たち.forEach((鍵) => {
        const 添字 = Number(鍵);
        列[添字] = 値[鍵] === null || 値[鍵] === undefined ? '' : 値[鍵];
      });
      return 列;
    }
    return Object.values(値);
  }
  return [];
};
const 射手の形にそろえる = (射手, 本数) =>
  射手 && typeof 射手 === 'object'
    ? {
        id: 射手.id || '',
        name: 射手.name || '',
        gender: 射手.gender || '未設定',
        grade: typeof 射手.grade === 'number' ? 射手.grade : 1,
        marks: 印の列にそろえる(射手.marks, 射手.isSeparator ? 0 : 本数),
        isSeparator: 射手.isSeparator === true,
        isTotalCalculator: 射手.isTotalCalculator === true,
        // 手前の計もまとめて数える合計かどうか。写し忘れると、読み直した
        // ときにふつうの「計」に戻り、複数立ちの合計が消える
        またぐ合計: 射手.またぐ合計 === true,
        isGuest: 射手.isGuest === true,
        // 区切りに付けたチーム名（リーグの大学名）。ここに書かないと
        // 読み直しや同期のたびに落ちて、色分けが消える
        teamName: 射手.teamName || undefined,
        memberId: 射手.memberId || undefined,
        lockedBlocks: 同期規則.番号の入れ物にそろえる(射手.lockedBlocks),
        substitutions: 同期規則.番号の入れ物にそろえる(射手.substitutions),
        substitutionIds: 同期規則.番号の入れ物にそろえる(射手.substitutionIds),
        bowWeight: 射手.bowWeight || undefined,
        lastModified: 射手.lastModified || 0,
        // 入っていなければ undefined のままにする。突き合わせ側が
        // 「情報が無い」と見て手元の矢所を残せるようにするため
        arrowLocations: normalizeArrowLocations(射手.arrowLocations, 射手.isSeparator ? 0 : 本数 || 8),
      }
    : null;
/**
 * サーバーに載っていると分かっている○×。射手id ごとに文字列で持つ。
 *
 * 盤面まるごとの送信は marks_by_id を丸ごと書き換えていた。自分の盤面から
 * 作るので、まだ受け取っていない相手の1射ぶんの送信を消してしまう。
 * 鍵をかけただけでも相手の○×が消えるのはこれが理由。
 * 変わった射手のぶんだけを書けば、触っていない射手には手が届かない。
 */
場.載っている印 = {};
/** ○× の列を、空きを '' にした配列で返す（配列でなければ空） */
const 印の配列 = (印) => (Array.isArray(印) ? 印 : []).map((一つ) => (一つ == null ? '' : 一つ));
/** ○× の列を 1 本の文字列にする（同じ並びかを比べるため） */
const 印を並べる = (印) => 印の配列(印).join('\u0001');
/**
 * ライブに入って最初の盤面が届くまでは、いまの手元の盤面を「載っているもの」とみなす（2027-01-02）。
 * 分からないままだと、届く前に人を足すなど盤面をまとめて送る操作をしたときに、手元の盤面でみんなの一覧と ○× を
 * 丸ごと置き換え、ほかの人の手が消えた。手元との差だけを送ればよい
 */
const 手元の盤面から始める = () => {
  const { archers, shotsPerRound } = 場.店.getState();
  const 一覧 = Array.isArray(archers) ? archers : [];
  場.載っている射手たち = ライブへ送る形の射手(一覧);
  場.載っている射数 = shotsPerRound;
  一覧.forEach((射手) => {
    if (射手 && 射手.id && !射手.isSeparator) 場.載っている印[射手.id] = 印を並べる(射手.marks);
  });
};
/** 受け取った内容で、載っていると分かっている○×を控え直す */
const 載っている印を控える = (印の表, 本数) => {
  if (!印の表) return;
  Object.keys(印の表).forEach((id) => {
    // 手元の盤面と同じ形（射数ぶんの配列）にそろえてから控える。RTDB は空きの多い配列を
    // { "4": "○" } の形で返し、短い配列のこともある。生のまま控えると手元の並びと食い違い、
    // 次に盤面をまとめて送るとき、触っていない射手のますまで '' で書いて相手の○×を消した
    場.載っている印[id] = 印を並べる(印の列にそろえる(印の表[id], 本数));
  });
};
/**
 * サーバーに載っていると分かっている射手の一覧（送る形）と射数。null は分からない。
 *
 * 盤面をまとめて送る操作（人の選択・人の追加・射数・鍵など）は、前は archers と
 * shotsPerRound を毎回まるごと書いていた。2 台がほぼ同時に送ると、あとから着いたほうが、
 * まだ受け取っていない相手の変更を古い内容で消す（2026-09-26 に 2 台の e2e で再現。
 * 片方が射数を増やす間にもう片方が連打すると、射数が片方だけ戻った）。
 * 一覧はこの控えとの差だけを runTransaction で雲の一覧に重ね（射手の一覧を重ねる）、
 * 射数は変えたときだけ書く。控えは届いた盤面で取り直し、出入りと片付けで捨てる
 */
場.載っている射手たち = null;
場.載っている射数 = null;
/** ライブに出入りしたら控えは捨てる */
const 載っている印を捨てる = () => {
  場.載っている印 = {};
  場.送った印 = {};
  場.載っている射手たち = null;
  場.載っている射数 = null;
};
/** 届いた盤面で、載っている射手と射数の控えを取り直す */
const 載っている盤面を控える = (届いた状態) => {
  if (!届いた状態) return;
  場.載っている射手たち = ライブへ送る形の射手(
    一覧の配列(届いた状態.archers).map((射手) => 射手の形にそろえる(射手, 0))
  );
  if (typeof 届いた状態.shotsPerRound === 'number') 場.載っている射数 = 届いた状態.shotsPerRound;
};
/**
 * 自分の送信を組み立てているあいだは、届いた通知を見ない。
 *
 * 本物の Realtime Database は、書いた端末の見張りへ、その場で（書き込みの呼び出しの
 * 中で）通知を配る。盤面をまとめて送るときは ○× と射数（update）と射手の一覧
 * （runTransaction）を分けて書くので、1 つ目を書いた直後の通知は「半分だけ新しい」
 * 盤面になる。届いた盤面を正にする作りでは、それで手元の変更を一度巻き戻してしまう。
 * この間に届くのは自分の書き込みだけなので、見なくても相手の手は落ちない
 */
場.自分の送信中 = 0;
/** @param {boolean} [始める] ライブを始めるときの 1 回目か（「続いている」の印を書く） */
const ライブへ盤面を送る = (名前, 一覧, 本数, 始める = false) => {
  const 今 = Date.now();
  const 枝 = ライブの枝();
  if (!Firebaseの器.rtdb || !枝) return;
  const 場所 = RTDB.ref(Firebaseの器.rtdb, `live_sessions/${枝}/${名前}/state`);
  const 送る射手 = ライブへ送る形の射手(一覧);
  const 日時の表 = {};
  一覧.forEach((射手) => {
    if (射手 && 射手.id) {
      日時の表[射手.id] = 射手.lastModified || 0;
    }
  });
  // ○×は、雲に載っていると分かっている内容（載っている印）から変わったますだけ書く。
  // marks_by_id を丸ごと差し替えると、まだ受け取っていない相手の1射ぶんの送信を
  // 消してしまう。射手の行まるごとでも同じで、同じ射手の別のますに相手が入れた手を、
  // それを受け取る前の古い行で消していた（2026-09-26。鍵・矢所・取り消しなど、盤面を
  // まとめて送る操作で起きる）。雲に載っているか分からない射手だけは行まるごと書く。
  // ますの数が変わったときも、増えたますを '' で足し、減ったますを null で消すだけにする
  // （行まるごとだと、射数を変えた瞬間に相手が押したますを消す。2026-09-26 に再現）
  const 変わった印 = {}; // 射手id → 行まるごと
  const 変わったます = []; // [射手id, 番, 印, 前の印]
  const 日時を書く射手 = new Set();
  一覧.forEach((射手) => {
    if (!射手 || !射手.id || 射手.isSeparator) return;
    const 並び = 印を並べる(射手.marks);
    const 前の並び = 場.載っている印[射手.id];
    if (前の並び === 並び) return;
    const 今の印 = 印の配列(射手.marks);
    const 前の印 = typeof 前の並び === 'string' ? 前の並び.split('\u0001') : null;
    if (!前の印 || !今の印.length) {
      変わった印[射手.id] = 今の印;
    } else {
      for (let 番 = 0; 番 < Math.max(今の印.length, 前の印.length); 番++) {
        const 印 = 番 < 今の印.length ? 今の印[番] : null; // null は消す
        if (印 !== (番 < 前の印.length ? 前の印[番] : undefined))
          変わったます.push([射手.id, 番, 印, 前の印[番]]);
      }
    }
    日時を書く射手.add(射手.id);
    場.載っている印[射手.id] = 並び;
  });
  const 中身 = {
    timestamp: 今,
    // 参加一覧の「最終更新」はこちらを見る。timestamp は書いた端末の時計で、
    // 自分の送信の返りを見分けるのに使うため端末の値のままにしてある。
    // 端末の時計が狂っていると、使用中のライブが古いと見なされて消えかねない
    updated_at: RTDB.serverTimestamp(),
    // 「続いている」の印は、始めるときだけ。前は毎回書いていて、圏外だった端末の送りが、ほかの端末が保存して終えたあとに
    // 着くと、終わったライブが続いていることに戻り、参加一覧に残った（2027-01-02）
    ...(始める ? { status: 'active' } : {}),
    // 列が 1 つも無い盤面の印。空の一覧は雲に残らないので、これが無いと受け取る側が「空になった」と分からない
    //（src/storeLive.js の 届いた盤面を取り込む）
    空の盤面: 一覧.length ? null : true,
  };
  // 丸ごとではなく射手ごとの道に書く。書かなかった射手の○×は残る。
  // 日時も同じ射手のぶんだけ。日時は○×の鮮度を表す値なので、○×を
  // 書かない射手の日時に触ると、相手の新しい入力を古いと誤判定させる。
  // 射手そのものの新しさは archers[].lastModified が運び、受け取り側は
  // 両者の max を取るので、書かなくても取りこぼさない
  // 同じ射手の行とますを同じ書き込みに入れない（親と子の道が重なると断られる）
  Object.keys(変わった印).forEach((id) => {
    中身[`marks_by_id/${id}`] = 変わった印[id];
  });
  変わったます.forEach(([id, 番, 印]) => {
    中身[`marks_by_id/${id}/${番}`] = 印;
  });
  日時を書く射手.forEach((id) => {
    中身[`archer_timestamps/${id}`] = 日時の表[id] || 0;
  });
  // 射数は変えたときだけ書く。毎回書くと、相手が変えたばかりの射数を、それを受け取る前の値で戻す
  if (場.載っている射数 !== 本数) 中身.shotsPerRound = 本数;
  場.載っている射数 = 本数;
  console.log('[Store] pushLiveAll state updated, lastPushedTimestamp:', 今);
  場.店.getState().updateState({ lastPushedTimestamp: 今 });
  場.自分の送信中++;
  try {
    // 射手の一覧を先に書く。○× だけ先に載ると、受け取った側で、まだ一覧に居ない射手の ○× になる
    射手の一覧を送る(名前, `live_sessions/${枝}/${名前}/state/archers`, 送る射手);
    const 送り = RTDB.update(場所, 中身);
    送った印を控える(
      [
        ...Object.keys(変わった印).flatMap((id) =>
          変わった印[id].map((印, 番) => ({ 鍵: `${id}:${番}`, 前: '', 印 }))
        ),
        ...変わったます
          .filter(([, , 印]) => 印 !== null)
          .map(([id, 番, 印, 前]) => ({ 鍵: `${id}:${番}`, 前: 前 || '', 印 })),
      ],
      送り
    );
    送り.catch((誤り) => console.error('[Store] pushLiveAll Error:', 誤り));
  } finally {
    場.自分の送信中--;
  }
  写しへも流す(名前, 中身);
};
/**
 * 射手の一覧を、雲のいまの一覧に重ねて書く（syncRules.js の 射手の一覧を重ねる）。
 * 載っている控えと、中身も並びも同じなら書かない
 */
/**
 * 読んでから書く送り（runTransaction）を、回線が切れて捨てられたら送り直す（2027-01-02）。
 * 本物の Realtime Database は、ふつうの書き込みはつながったら送り直すが、返事を待っている runTransaction は回線が
 * 切れると disconnect で断り、手元の分も戻す。足した人・選んだ名前が消え、その手は取り消せなくなっていた。
 * 抜けた・別の枝へ移ったあとは送り直さない（終わったライブの枝を作り直してしまう）
 */
const 切れても送り直す = (道, 決める, { 選び = undefined, 送り直す訳 = ['disconnect'], 残り = 20 } = {}) => {
  const 枝 = ライブの枝();
  const 名前 = 場.店.getState().liveSessionName;
  return RTDB.runTransaction(RTDB.ref(Firebaseの器.rtdb, 道), 決める, 選び).catch((誤り) => {
    const まだ居る = ライブの枝() === 枝 && 場.店.getState().liveSessionName === 名前;
    if (残り > 0 && まだ居る && 送り直す訳.includes(String((誤り && 誤り.message) || 誤り)))
      return 切れても送り直す(道, 決める, { 選び, 送り直す訳, 残り: 残り - 1 });
    throw 誤り;
  });
};
const 射手の一覧を送る = (名前, 道, 送る射手) => {
  const 基 = 場.載っている射手たち;
  const 変わった =
    !基 ||
    基.length !== 送る射手.length ||
    基.some(
      (形, 番) =>
        !形 ||
        !送る射手[番] ||
        形.id !== 送る射手[番].id ||
        射手の見比べ形(形) !== 射手の見比べ形(送る射手[番])
    );
  if (!変わった) return;
  場.載っている射手たち = 送る射手;
  切れても送り直す(道, (いま) => 射手の一覧を重ねる(基, 送る射手, いま, (形) => 射手の見比べ形(形)))
    .then((結果) => {
      if (結果 && 結果.committed) 写しへも流す(名前, { archers: 結果.snapshot.val() || [] });
    })
    .catch((誤り) => console.error('[Store] 射手の一覧を送れませんでした:', 誤り));
};
/**
 * ライブの ○× は、届いた盤面（marks_by_id）をそのまま正とする。
 *
 * 前は射手の行まるごとを、端末の時計で付けた lastModified の新しいほうに決めていた
 * （mergeLiveArchers）。雲には 1 ますずつ書くので、雲の上では 2 台の入力が混ざって
 * いるのに、手元の行のほうが新しい端末は相手のますを捨てていた。2 台が同じ射手の
 * 別のますを続けて押すと、片方にだけ相手の○×が出ないまま残った（2026-09-26 に
 * 2 台の e2e で再現。端末の時計がずれていても同じ形になる）。
 *
 * 本物の Realtime Database が届ける値は、雲の最新に「まだ雲へ届いていない自分の
 * 書き込み」を重ねたもの。○× は押すたびにすぐ書くので、届いた値を正にすれば、
 * 自分の手も相手の手も入り、同じますの取り合いは雲の順番どおりに全員がそろう。
 * ○× 以外（名前・鍵・矢所など）も届いた盤面を正にする（届いた射手に合わせる）。
 *
 * @returns {{archers: Array, changed: boolean}}
 */
const 印を盤面に合わせる = (一覧, 印の表, 日時の表, 本数) => {
  let 変わった = false;
  const 出 = (Array.isArray(一覧) ? 一覧 : []).map((射手) => {
    if (!射手 || !射手.id || 射手.isSeparator || 射手.isTotalCalculator) return 射手;
    const 盤面の印 = 印の表 && 印の表[射手.id];
    if (!盤面の印) return 射手; // 盤面にまだ無い射手（入れる前・立てた直後）は手元のまま
    const 揃えた = 印の列にそろえる(盤面の印, 本数);
    if (印を並べる(揃えた) === 印を並べる(射手.marks)) return 射手;
    変わった = true;
    return Object.assign({}, 射手, {
      marks: 揃えた,
      lastModified: Math.max(射手.lastModified || 0, (日時の表 && 日時の表[射手.id]) || 0),
    });
  });
  return { archers: 出, changed: 変わった };
};
/** 届いた射手に合わせた結果の ○× を、届いた盤面に合わせる */
const 印は盤面を正に = (結果, 届いた, 本数) => {
  const 合わせた = 印を盤面に合わせる(
    結果.archers,
    届いた && 届いた.marks_by_id,
    届いた && 届いた.archer_timestamps,
    本数
  );
  return { archers: 合わせた.archers, changed: 結果.changed || 合わせた.changed };
};
const ライブへ1射を送る = (名前, 射手ID, 添字, 印, 日時) => {
  const 今 = Date.now();
  const 枝 = ライブの枝();
  if (!Firebaseの器.rtdb || !枝) return;
  const 場所 = RTDB.ref(Firebaseの器.rtdb, `live_sessions/${枝}/${名前}/state`);
  const 中身 = {
    [`marks_by_id/${射手ID}/${添字}`]: 印,
    [`archer_timestamps/${射手ID}`]: 日時,
    timestamp: 今,
    updated_at: RTDB.serverTimestamp(),
  };
  // 1射ぶんの送信でも控えを更新する。ここを飛ばすと、次に盤面まるごとを
  // 送るときに「前と同じ」と見なして送らず、取り消しが相手に届かない
  const その射手 = (場.店.getState().archers || []).find((射手) => 射手 && 射手.id === 射手ID);
  const 前の印 = String(場.載っている印[射手ID] || '').split('\u0001')[添字] || '';
  if (その射手) 場.載っている印[射手ID] = 印を並べる(その射手.marks);
  場.店.getState().updateState({ lastPushedTimestamp: 今 });
  const 送り = RTDB.update(場所, 中身);
  送った印を控える([{ 鍵: `${射手ID}:${添字}`, 前: 前の印, 印 }], 送り);
  送り.catch((誤り) => console.error('pushLiveMark Error:', 誤り));
  写しへも流す(名前, 中身);
};
const ライブの盤面を読み取る = (盤面) => {
  const 本数 = typeof 盤面.shotsPerRound === 'number' ? 盤面.shotsPerRound : 8;
  const 射手の元 = 印の列にそろえる(盤面.archers);
  const 印の表 = 盤面.marks_by_id || {};
  const 日時の表 = 盤面.archer_timestamps || {};
  // 受け取った内容でも控え直す。自分が送った値しか覚えていないと、
  // 相手が入れた○×を「前と同じ」と見なして送らず、取り消しが相手に届かない
  載っている印を控える(印の表, 本数);
  return {
    archers: 射手の元
      .map((元) => {
        if (!元) return null;
        const 射手 = 射手の形にそろえる(元, 本数);
        if (!射手) return null;
        if (!元.isSeparator && 印の表[元.id]) {
          射手.marks = 印の列にそろえる(印の表[元.id], 本数);
          射手.lastModified = Math.max(射手.lastModified || 0, 日時の表[元.id] || 0);
        }
        return 射手;
      })
      .filter(Boolean),
    shotsPerRound: 本数,
  };
};
// ── ライブにつないでいる台数 ──────────────────────────────
// 在席はライブの枝の外に置く（共有履歴と同じ理由）。中に置くと、
// 参加一覧が節点を丸ごと読むときに付いてきて、同名の判定にも紛れ込む
const 在席の場所 = (枝, 名前) => `live_presence/${枝}/${名前}`;
/** この端末の名前。台ごとに違えばよく、秘密ではない */
const この端末 = 在.端末の名前を作る();
/** 在席の後始末。始めるたびに入れ替える */
場.在席の片付け = null;
/**
 * 閲覧用の写しを見張るのをやめる係。
 *
 * 写しは live_view にあり、ふつうのライブの道とは別。stopLiveSync の off は
 * live_sessions しか外さないので、ここで別に持たないと、抜けたあとも
 * 写しが届き続けて盤面が勝手に書き換わる
 */
場.写しの片付け = null;
/** 写しを見るのをやめる */
function 写しを見るのをやめる() {
  if (場.写しの片付け) 場.写しの片付け();
  場.写しの片付け = null;
}
/** 在席をやめる。ライブから抜けたときに必ず呼ぶこと */
function 在席を終える(書く) {
  if (場.在席の片付け) 場.在席の片付け();
  場.在席の片付け = null;
  if (書く) 書く({ ライブの接続台数: 0 });
}
/** 運営者が止めていないかの見張りをやめる係（src/storeLive.js の 止めを見張る） */
場.止めの見張り = null;
/**
 * 自分の団体に入ったまま、よその団体のライブにいるか。団体に入っていない来客は含まない
 *（来客の盤面と印は、来客をやめるときに片付ける。src/storeLive.js の 共有の来客をやめる）
 */
const よそのライブにいるか = (店) => !!(店.isLiveActive && 店.よその団体のライブ && 店.activeGroupId);
/**
 * ライブから離れる（終わった・節点が消えた・期限が切れた・入れなくなった・自分で止めた・運営者が止めた）。
 * 盤面と止めの見張りを外し、在席と写しを片付け、「ライブ中」の印を倒す。手元の盤面は消さない。
 * ただし、自分の団体に入ったままよその団体のライブにいたとき（よそのライブにいるか）は、相手の盤面と「よそ」の印も片付ける
 *（2026-12-25。印が残ると自分の記録の「終了・保存」が断られ続け、盤面が残ると相手の記録を自分の団体の記録として保存できた）。
 * @param {{ 枝?: string|null, 足す?: object }} [選び] 枝は見張っていた枝（省くと今の枝）。足すは一緒に書く項目
 */
function ライブから離れる(書く, 状態, { 枝 = ライブの枝(), 足す = {} } = {}) {
  const 名前 = 状態().liveSessionName;
  const よそにいた = よそのライブにいるか(状態());
  if (名前 && 枝 && Firebaseの器.rtdb)
    RTDB.off(RTDB.ref(Firebaseの器.rtdb, `live_sessions/${枝}/${名前}/state`));
  在席を終える(書く);
  写しを見るのをやめる();
  if (場.止めの見張り) 場.止めの見張り();
  場.止めの見張り = null;
  書く({
    isLiveActive: false,
    ライブの続き: null,
    isHost: false,
    liveSessionName: null,
    いまのライブの期限: null,
    ...(よそにいた
      ? {
          よその団体のライブ: false,
          写しを見ているか: false,
          いまのライブの枝: null,
          いまのライブの閲覧枝: null,
          archers: [],
          historyStack: [],
          redoStack: [],
        }
      : {}),
    ...足す,
  });
}
/**
 * 在席を置き、台数を数え始める。
 *
 * onDisconnect は一度きりで、つなぎ直すと外れる。`.info/connected` を
 * 見張って掛け直さないと、二度目に切れた端末が在席に残り続ける。
 * 数えるのは台数だけで、誰が居るかは持たない
 */
function 在席を始める(名前, 書く) {
  在席を終える();
  const 枝 = ライブの枝();
  if (!Firebaseの器.rtdb || !枝 || !名前) return;
  try {
    const 根 = 在席の場所(枝, 名前);
    const 自分 = RTDB.ref(Firebaseの器.rtdb, `${根}/${この端末}`);
    const 置き直す = () => {
      try {
        RTDB.onDisconnect(自分)
          .remove()
          .catch(() => {});
        RTDB.set(自分, { at: RTDB.serverTimestamp() }).catch(() => {});
      } catch {
        /* 台数が出ないだけ。ライブそのものは続ける */
      }
    };
    // 切れて戻ったときだけ掛け直す。知らせが来るたびに書くと、書いたことが
    // また知らせになって堂々巡りになる（偽のRTDBで実際に止まらなくなった）
    let 前は繋がっていた = false;
    const 繋がりの見張り = RTDB.onValue(RTDB.ref(Firebaseの器.rtdb, '.info/connected'), (返り) => {
      const いま = !!返り.val();
      if (いま && !前は繋がっていた) 置き直す();
      前は繋がっていた = いま;
    });
    // サーバーの時計に合わせられるまでは、古さで落とさない（null を渡す）。
    // 端末の時計が進んでいると全員が「古い」に見え、居るのに0台と出る
    時差を見張る();
    const 数の見張り = RTDB.onValue(RTDB.ref(Firebaseの器.rtdb, 根), (返り) => {
      書く({
        ライブの接続台数: 在.在席を数える(
          返り.val(),
          場.時差が取れた ? Date.now() + 場.サーバーとの時差 : null
        ),
      });
    });
    // 電波が一瞬切れても在席が古びないように、ときどき打ち直す
    const 打ち直し = setInterval(置き直す, 在.打ち直す間隔);
    // node（検査）では、走り続ける時計があるとまとめて終われない。
    // ブラウザや端末の setInterval に unref は無いので、あるときだけ呼ぶ
    if (打ち直し && typeof 打ち直し.unref === 'function') 打ち直し.unref();
    場.在席の片付け = () => {
      clearInterval(打ち直し);
      if (繋がりの見張り) 繋がりの見張り();
      if (数の見張り) 数の見張り();
      try {
        RTDB.onDisconnect(自分)
          .cancel()
          .catch(() => {});
        RTDB.remove(自分).catch(() => {});
      } catch {
        /* 消せなくても、古いとみなす時間で数から落ちる */
      }
    };
  } catch (誤り) {
    console.warn('[Store] ライブの在席を置けませんでした', 誤り);
  }
}
// ── ライブの共有履歴 ──────────────────────────────
/*
 * 取り消し・やり直しを、ライブの全員で 1 本の履歴として持つ。
 *
 * 置き場所はライブの枝の外（live_history/{枝}/{名前}/{番号}）。
 * 「どこまで戻したか」の目印だけは state に置き、全員へ配る。
 * 目印を使うので問い合わせ（query）が要らず、添字で直接読める。
 *
 * 元は live_sessions/{団体}/{名前}/history に置いていた。Realtime Database は
 * 枝の途中だけを選んで読めないため、参加一覧が live_sessions/{団体} を丸ごと
 * 読むときに履歴まで降りてきていた。実測で 47KB のうち 43KB が履歴で、
 * 20人・30手だと 1ライブあたり 376KB になる。一覧には要らないので外へ出した。
 */
/**
 * 共有履歴に残す形に整える。
 * 送る形（ライブへ送る形の射手）は ○× を含まない（○× は marks_by_id で別に送るため）ので、
 * そのまま使うと的中が落ちる。履歴は盤面まるごとを残す必要があるため足す。
 */
const 履歴用に整える = (一覧) =>
  (Array.isArray(一覧) ? ライブへ送る形の射手(一覧) : []).map((射手, 番) =>
    Object.assign({}, 射手, { marks: 印の配列(一覧[番] && 一覧[番].marks) })
  );
/** 共有履歴の置き場所。ライブの枝の外に置く（上の説明を参照） */
const 共有履歴の場所 = (枝, 名前) => `live_history/${枝}/${名前}`;
/**
 * 端末の時計とサーバーの時計の差（ミリ秒）。
 *
 * 古いライブを消すかどうかは日時の引き算で決めるので、端末の時計が大きく
 * 狂っていると、使用中のライブを「古い」と見なして消しかねない。
 *
 * .info/serverTimeOffset は規則の対象外で、つないだ時点で手元に配られる。
 * 通信は増えない（実測で onValue が1ミリ秒、ふつうの枝の取得は230ミリ秒）。
 * ただし get() は「Invalid token in path」で弾かれるので onValue を使うこと。
 */
場.サーバーとの時差 = 0;
// サーバーの時計に本当に合わせられたか。
// 合わせられていないまま古いライブを消すと、端末の時計が狂っているだけで
// 全部が「14日超」に見えて、保存前の盤面ごと消えてしまう
場.時差が取れた = false;
場.時差の見張り = null;
const 時差を見張る = () => {
  if (場.時差の見張り || !Firebaseの器.rtdb) return 場.時差の見張り;
  場.時差の見張り = new Promise((解決) => {
    let 済み = false;
    const 終わる = () => {
      if (!済み) {
        済み = true;
        解決();
      }
    };
    try {
      RTDB.onValue(
        RTDB.ref(Firebaseの器.rtdb, '.info/serverTimeOffset'),
        (返り) => {
          const 差 = 返り.val();
          if (typeof 差 === 'number') {
            場.サーバーとの時差 = 差;
            場.時差が取れた = true;
            console.log('[Store] サーバーとの時差:', 差, 'ミリ秒');
          }
          終わる();
        },
        () => 終わる()
      );
      // つながっていなければ来ない。待ち続けない
      setTimeout(終わる, 2e3);
    } catch {
      終わる();
    }
  });
  return 場.時差の見張り;
};
/**
 * 見張りが決まりに弾かれたときの受け。
 *
 * 期限の切れた枝は、決まりが読ませない（database.rules.json）。
 * onValue に受けを渡していないと、知らせが来ないまま「ライブ中」の
 * 表示だけが残り、盤面が空のまま何も起きない画面になる。
 *
 * 一覧の側でも期限切れは外しているが（syncRules.js の 参加できるライブ）、
 * 一覧を取り直す前に押した人はここへ来る。両方要る。
 */
function つなげなくなった(誤り, 書く, 状態) {
  if (!弾かれたか(誤り)) {
    console.error('[Store] ライブの見張りが止まりました', 誤り);
    return;
  }
  // すでに離れているなら、片付けるだけで黙っている。
  // 期限で閉じたあとにつなぎ直して弾かれると、ここも呼ばれる。
  // 断らないと、同じ出来事で知らせが二度出る
  const もう離れている = !状態().isLiveActive;
  const 主催だった = !!状態().isHost;
  ライブから離れる(書く, 状態);
  if (もう離れている) return;
  try {
    Alert.alert(
      主催だった ? 'ライブがつながらなくなりました' : 'このライブには入れません',
      主催だった
        ? '共有の期限が切れたか、すでに終わっているようです。お手元の記録は残っています。保存するか、ライブを始め直してください。'
        : '共有の期限が切れたか、すでに終わっているようです。共有した方にご確認ください。'
    );
  } catch {
    /* 知らせが出せなくても、離れることはできている */
  }
}
/**
 * 決まりに弾かれた誤りか。
 *
 * Firebase は読みで「Permission denied」、書きで「permission_denied」と、
 * 大文字と区切りが揃っていない。片方だけを見ていて、期限切れを
 * 「読めませんでした」と出したことがある
 */
function 弾かれたか(誤り) {
  return /permission[ _]denied/i.test(String((誤り && (誤り.message || 誤り.code)) || 誤り));
}
/** 期限切れを知らせた期限。何度も出さない（見張りが複数あると同じ通知で二度三度呼ばれる） */
場.期限を知らせた = 0;
/**
 * 盤面に載っている期限を控える。帯のカウントダウンはこれを見る。
 *
 * **受け口の枝分かれより前で呼ぶこと。** 主催者は自分の書き込みの返りしか
 * 受けないので、「他人の書き込み」の枝に置くと一度も拾えない。
 * 配った本人がカウントダウンを見られない、という形になっていた。
 *
 * 盤面が届くたびに合わせるので、期限を縮めたとき・延ばしたとき（中継の /enchou。B3 2026-11-26）も追いつく。
 */
function 期限を控える(届いた状態, 書く, 状態) {
  const 期限 = 届いた状態 && typeof 届いた状態.期限 === 'number' ? 届いた状態.期限 : 0;
  if (状態().いまのライブの期限 !== (期限 || null)) 書く({ いまのライブの期限: 期限 || null });
  return 期限;
}
/**
 * 期限が過ぎていたら、ライブから離れる。
 *
 * 決まり（database.rules.json）は切れた枝の読み書きを止めるが、効くのは
 * **つなぎ直したとき**で、すでに開いている見張りには更新が届き続ける。
 * そこで盤面に載せた期限を見て、こちらからも閉じる。
 *
 * 手元の盤面は消さない。期限が切れたのは「配ったリンク」であって、
 * その人が取った記録ではない。消すと、練習ぶんがどこにも無くなる。
 *
 * @returns {boolean} 閉じたなら true（呼び出し側はそこで打ち切る）
 */
function 期限で閉じるか(届いた状態, 書く, 状態) {
  const 期限 = 期限を控える(届いた状態, 書く, 状態);
  if (!期限 || いまの見当() < 期限) return false;
  const よそにいた = よそのライブにいるか(状態());
  ライブから離れる(書く, 状態);
  if (期限 !== 場.期限を知らせた) {
    場.期限を知らせた = 期限;
    try {
      Alert.alert(
        '共有の期限が切れました',
        よそにいた
          ? 'このライブは、共有した方も含めて全員がつながらなくなりました。記録は、共有した団体の側に残っています。'
          : 'このライブは、共有した方も含めて全員がつながらなくなりました。お手元の記録は残っています。保存するか、ライブを始め直してください。'
      );
    } catch {
      /* 知らせが出せなくても、離れることはできている */
    }
  }
  return true;
}
/**
 * 共有リンクの期限の置き場所。枝ごとに数（ミリ秒）を1つ置く。
 *
 * ライブの中ではなく別の根に置く。中に置くと、参加一覧が枝を丸ごと読むときに
 * 「期限」という名のライブとして混ざる。決まり（database.rules.json）は
 * ここを見て、切れた枝の読み書きを丸ごと止める。
 *
 * 決まりで止めるので、改造した端末でも読めない。ただし決まりが効くのは
 * **つなぎ直したとき**で、すでに開いている見張りは切れた後も更新を受け取る。
 * そこで画面の側でも期限を見て閉じる（期限を過ぎていないか）。
 * 両方あって初めて「もう見えない」が成り立つ。
 */
const 期限の場所 = (枝) => `live_limits/${枝}`;
/**
 * 名簿・卒業生を雲へ書く形。個人ID（personalId）は名簿の文書に置かない（逆引き表にだけ置く。src/storeMembers.js）。
 * 決まりも名簿の文書に足す・変えるを断るので、手元の古い写しに残っていても持ち込まない（持ち込むと書き込みごと断られる）
 */
const 名簿へ書く形 = (人) => {
  if (!人 || typeof 人 !== 'object' || !('personalId' in 人)) return 人;
  const 写し = Object.assign({}, 人);
  delete 写し.personalId;
  return 写し;
};
/** 期限を置いた口座（database.rules.json：期限を縮める・外すのは、置いた口座だけ。B6・2026-11-04） */
const 期限の持ち主の場所 = (枝) => `live_limit_owners/${枝}`;
/**
 * 配った団体の印（団体の枝の SHA-256）。中継の /enchou が、道しるべに書かれた枝を本当にその団体が配ったかをこれで
 * 見分ける（道しるべは団体の人なら書けるので、よその団体のリンクの枝を書いて期限を延ばせた。12/31）。端末からは読めない
 */
const 配った団体の場所 = (枝) => `live_limit_groups/${枝}`;
const 配った団体の印 = (団の枝) => 要約(String(団の枝));
/**
 * 団体のライブの枝の印（live_groups/{枝}）。印のある枝には期限を置けない（database.rules.json）。
 * 前は合言葉を知る人（部員・前の部員）が団体の枝に期限を置けて、置かれると期限のあと団体がライブを始められなくなった。
 * 合言葉を用意したときに置く（一度置いたら消せない）。置けなくてもライブは使える
 */
const 印を置いた枝 = new Set();
function 団体の枝に印を置く(枝) {
  if (!Firebaseの器.rtdb || !秘.枝として使えるか(枝) || 印を置いた枝.has(枝)) return;
  印を置いた枝.add(枝);
  const 場所 = RTDB.ref(Firebaseの器.rtdb, `live_groups/${枝}`);
  Promise.resolve()
    .then(() => RTDB.get(場所))
    .then((返り) => (返り && 返り.exists() ? null : RTDB.set(場所, true)))
    .catch(() => 印を置いた枝.delete(枝));
}
/** サーバーに合わせた「いま」。合わせられていなければ手元の時計 */
const いまの見当 = () => Date.now() + (場.時差が取れた ? 場.サーバーとの時差 : 0);
/** サーバーの時計に合わせた「いま」。時差が届くのを待つ（最大 2 秒）。取れなければ手元の時計のまま */
const サーバー時刻 = async () => {
  if (!Firebaseの器.rtdb) return Date.now();
  await 時差を見張る();
  return いまの見当();
};
/**
 * 手元の履歴が伸びたぶんを、共有履歴にも積む。
 *
 * 置き場所（番号）は runTransaction で取る。手元の historySharedLen を
 * 読んで書くだけだと、2台が同時に操作したとき同じ番号を握り合い、
 * 後に書いたほうが先の手を上書きする。上書きされた手は控えから消える
 * だけでなく、誰かが取り消したときに「相手の入力を含まない盤面」が
 * 復元され、入れたはずの○×が消える。
 */
const 共有履歴へ積む = (前の盤面, 後の盤面, 状態, 後の本数) => {
  const 枝 = ライブの枝();
  const 名前 = 状態().liveSessionName;
  if (!Firebaseの器.rtdb || !枝 || !名前) return;
  const 履歴の根 = 共有履歴の場所(枝, 名前);
  const 状態の道 = `live_sessions/${枝}/${名前}/state`;
  const 本数 = 状態().shotsPerRound;
  // 盤面は今のうちに写しておく。場所が取れるまでに手元が変わりうる
  const 前 = 履歴用に整える(履歴の一手(前の盤面));
  const 後 = 履歴用に整える(後の盤面);
  const 積む = () =>
    切れても送り直す(`${状態の道}/history_len`, (今の値) => (typeof 今の値 === 'number' ? 今の値 : 0) + 1);
  // 取り消しは history_len を書く。本物の Realtime Database は、場所取り（runTransaction）の返事を待つあいだに同じ所を
  // 書くと場所取りを捨てるので、取り消しと重なった手が控えに残らず、取り消せなくなった（2027-01-02）。取り消しの
  // 途中なら終わるまで待ち、取り消しの側（storeLive の sharedUndo）は積み終わるのを待つ
  const 途中 = 場.取り消しの途中;
  const 約束 = (途中 ? 途中.then(積む) : 積む())
    .then((結果) => {
      if (!結果 || !結果.committed) return;
      const 次 = 結果.snapshot.val();
      const 位置 = 次 - 1;
      // 盤面まるごとに加えて、変わったところだけも持たせる。取り消しでそこだけ戻せば、
      // 2 台が同時に入れても相手の手を消さずに済む。○× だけの違いなら「変えたます」、
      // 形が変わる操作なら「変わった項目」。射数の変更は ○× の数が変わるのでどちらにもできず、
      // 長さの伸び縮みだけを控える（頭のますに触らずに戻せる）。どれも作れないとき
      // （射手の増減・並び替え）は、まるごとの側だけで戻す。
      // まるごとの側は消さない。古い版のアプリはそちらしか読まないため
      const 差分 = 印だけの差分(前, 後);
      const 項目 = 差分 ? null : 項目の差分(前, 後);
      // 射手も計も無い表は ○× の数から読めないので、変える前と後の射数をそのまま控える
      const 数だけ =
        typeof 後の本数 === 'number' && 後の本数 !== 本数 && 控えの射数(前) === null
          ? { 前: 本数, 後: 後の本数 }
          : null;
      const 射数 = 差分 || 項目 ? null : 射数の差分(前, 後) || 数だけ;
      RTDB.set(
        RTDB.ref(Firebaseの器.rtdb, `${履歴の根}/${位置}`),
        Object.assign(
          { 前, 後, 本数, at: Date.now() },
          差分 ? { 差分 } : null,
          項目 ? { 項目 } : null,
          射数 ? { 射数 } : null
        )
      ).catch((誤り) => console.error('[Store] 共有履歴の書き込みに失敗:', 誤り));
      // 新しい操作をしたので、やり直せる分はここで打ち切る
      RTDB.update(RTDB.ref(Firebaseの器.rtdb, 状態の道), { history_max: 次 }).catch(() => {});
      場.店.getState().updateState({ historySharedLen: 次, historySharedMax: 次 });
      // 古い手を捨てる（上限を超えた分）
      if (次 > 共有履歴の上限)
        RTDB.remove(RTDB.ref(Firebaseの器.rtdb, `${履歴の根}/${次 - 共有履歴の上限 - 1}`)).catch(() => {});
    })
    .catch((誤り) => console.error('[Store] 共有履歴の場所取りに失敗:', 誤り));
  場.積んでいる手.add(約束);
  約束.then(() => 場.積んでいる手.delete(約束));
};
/** 共有履歴へ積んでいる途中の手（約束）と、動かしている途中の取り消し（無ければ null） */
場.積んでいる手 = new Set();
場.取り消しの途中 = null;
/**
 * 共有の取り消し・やり直しを、積みかけの手と前の取り消しが済んでから 1 つずつ動かす。
 * 電波が止まっていて 10 秒たっても順が来なければ、動かさずにやめる（忘れたころにまとめて戻ると困る）
 */
const 取り消しを順に = (動かす) => {
  let 諦めた = false; // 端末の時計は変わることがあるので、時刻の差では見ない
  let 諦める;
  const 待てるだけ = new Promise((解く) => {
    諦める = setTimeout(() => 解く((諦めた = true)), 10000);
  });
  const 前まで = Promise.all([場.取り消しの途中, ...場.積んでいる手]);
  const 約束 = Promise.race([前まで, 待てるだけ])
    .then(() => {
      clearTimeout(諦める);
      return 諦めた ? undefined : 動かす();
    })
    .catch((誤り) => console.error('[Store] 共有の取り消しに失敗:', 誤り))
    .then(() => {
      if (場.取り消しの途中 === 約束) 場.取り消しの途中 = null;
    });
  場.取り消しの途中 = 約束;
  return 約束;
};
/**
 * ライブから届いた state から、共有履歴の目印と知らせを取り込む。
 * 主催者側と参加者側の両方で同じことをするので、ここへ出してある。
 */
const 共有履歴の目印を受け取る = (届いた状態, 書く, 状態) => {
  if (!届いた状態) return;
  const 変更 = {};
  if (typeof 届いた状態.history_len === 'number') 変更.historySharedLen = 届いた状態.history_len;
  if (typeof 届いた状態.history_max === 'number') 変更.historySharedMax = 届いた状態.history_max;
  // 参加して最初の1通は、その場で起きたことではなく「これまでの結果」。
  // 知らせを出すと、過去に一度でも取り消しがあったライブに入るたび
  // 「取り消しされました。」が出てしまうので、目印だけ引き取る
  if (状態().historyIsFirstSnapshot) {
    変更.historyIsFirstSnapshot = false;
    変更.historyHandledAt = 届いた状態.history_at || 0;
  } else if (届いた状態.history_at && 届いた状態.history_at !== 状態().historyHandledAt) {
    // 自分が起こしたものでなければ、画面に知らせる材料を渡す
    変更.historyHandledAt = 届いた状態.history_at;
    変更.historyNoticeAt = 届いた状態.history_at;
    変更.historyNoticeKind = 届いた状態.history_kind || '取り消し';
  }
  if (Object.keys(変更).length > 0) 書く(変更);
};
/**
 * 履歴の1手を、射手の一覧として取り出す。
 *
 * 積むときは射手の一覧そのままにする決まりで、店の中の14か所はそうしている。
 * 画像の取り込みだけが { archers, activeSessionID } という形で積んでいた。
 * 取り消しは配列として扱うので、そのままだと空の盤面で戻ってしまう。
 * 積むほうは直したが、また形が崩れても盤面を消さないよう、ここで受け止める。
 */
const 履歴の一手 = (項目) =>
  Array.isArray(項目) ? 項目 : 項目 && Array.isArray(項目.archers) ? 項目.archers : [];
/**
 * 控えの盤面から、そのときの射数を読む。
 *
 * ○×は射数のぶんだけ並ぶ。射手を足すときも、射数を変えるときも、画像から
 * 取り込むときも、その長さにそろえてある。だから控えを見れば射数が分かり、
 * 控えの形（射手の一覧そのまま）を変えずに射数ごと戻せる。
 * 区切りの列は○×を持たないので飛ばす。
 */
const 控えの射数 = (一覧) => {
  const 並び = Array.isArray(一覧) ? 一覧 : [];
  const 使える = (一人) => 一人 && !一人.isSeparator && Array.isArray(一人.marks);
  // 「計」の列は数えない。本番には、射数12なのに「計」だけ○×が20個ある
  // 記録が実在する。そこから読むと、取り消しで射数が20に化ける
  const 射手 = 並び.find((一人) => 使える(一人) && !一人.isTotalCalculator) || 並び.find(使える);
  return 射手 ? 射手.marks.length : null;
};
/**
 * 射数を変えた一手（と、その取り消し・やり直し）の控え。射手も計も無い表は、○×から射数を読めないので、射数も
 * 一緒に控える（2026-12-31。前は、間隔だけの表で変えた射数が取り消しで戻らなかった）。読むのは 一手の射数
 */
const 一手の控え = (一覧, 本数) =>
  控えの射数(一覧) === null ? { archers: Array.isArray(一覧) ? 一覧 : [], 射数: 本数 } : 一覧;
/** 控えの一手の、そのときの射数。分からなければ null（射数を変えていない一手なので、今のままでよい） */
const 一手の射数 = (項目) =>
  控えの射数(履歴の一手(項目)) ?? (項目 && typeof 項目.射数 === 'number' ? 項目.射数 : null);
// 同期（syncSessions）が走っているあいだ立てる。同じ時に 2 本走らせない
場.同期している = false;
// 共有履歴の取り消しを当てているあいだ立てる。その書き換え自体を履歴に積まないため
場.履歴を積まない = false;
/** 共有履歴に残す手数の上限。射手20人でも 1手あたり15KB程度 */
const 共有履歴の上限 = 30;

/**
 * 送った版のまま手元に残っているものだけに印を付けた一覧を返す（ふつうは syncStatus: '同期済み'）。
 * 送信中に直されたものは更新日時が変わるので触らない。触ると、まだ届いていない新しい内容が同期済みに見え、
 * 送り直しの対象から外れたうえ、次の突き合わせで雲の古い写しに負けて消える。
 * 「同じ物を指しているか」で見ては駄目。見張りが中身はそのままに作り直すことがある。
 * 一覧が配列でなければそのまま返す（空の一覧で上書きしない）
 * @param {Map<string, number>} 送った版 id → 送ったときの lastModified（送った版の表）
 */
const 送った版に印を付ける = (一覧, 送った版, 印 = { syncStatus: '同期済み' }) =>
  Array.isArray(一覧)
    ? 一覧.map((一つ) =>
        一つ && 送った版.has(一つ.id) && 一つ.lastModified === 送った版.get(一つ.id)
          ? Object.assign({}, 一つ, 印)
          : 一つ
      )
    : 一覧;
/** 送ったものたちから、送った版の表（id → lastModified）を作る */
const 送った版の表 = (送ったものたち) =>
  new Map(送ったものたち.filter((一つ) => 一つ && 一つ.id).map((一つ) => [一つ.id, 一つ.lastModified]));

/**
 * 書き込みの束。Firestore の一括は 1 回 500 件までなので、400 件ごとに束を分ける。
 * set・delete・commit は writeBatch と同じ形で使える（commit は全部の束を待つ）。
 * 束をまたぐと全部か無しかにはならないが、どれも同じ記録を何度書いても同じになる処理に使う
 */
function 分けた一括(db, 上限 = 400) {
  const 束たち = [];
  let 数 = 上限;
  const 今の束 = () => {
    if (数 >= 上限) {
      束たち.push(Firestore.writeBatch(db));
      数 = 0;
    }
    数 += 1;
    return 束たち[束たち.length - 1];
  };
  return {
    set: (...引数) => {
      今の束().set(...引数);
    },
    delete: (...引数) => {
      今の束().delete(...引数);
    },
    commit: () => Promise.all(束たち.map((束) => 束.commit())).then(() => undefined),
  };
}

/**
 * 直した項目の控え（店の 直した項目の控え。端末に残す）：雲にある記録を直したとき、まだ雲へ届いていない項目の名前。
 * { [記録ID]: { 項目: [...], 回 } }。雲へは直した項目だけを送る（直してすぐ送るときも、同期で送り直すときも）。
 * 手元の写しを丸ごと送ると、ほかの端末で直したばかりの項目（日付・題・○× など）を古い写しで戻す（12/11・12/12 本人）。
 * 雲にまだ無い記録（電波の無い所で付けて、まだ一度も送れていない記録）は控えない（丸ごと送ってよい。ほかの人とぶつからない）
 * メンバーも同じ形の控えを 直したメンバーの項目 に持つ（置き場。src/storeMembers.js の 直した人を送る。12/12）
 */
let 直した項目の回 = 0;
function 直した項目を控える(書く, 状態, 記録ID, 項目たち, 置き場 = '直した項目の控え', 添え = null) {
  const 表 = 状態()[置き場] || {};
  const 前 = 表[記録ID];
  書く({
    [置き場]: Object.assign({}, 表, {
      [記録ID]: Object.assign({}, 前, 添え, {
        項目: [...new Set([...((前 && 前.項目) || []), ...項目たち])],
        回: ++直した項目の回 + '-' + Date.now(),
      }),
    }),
  });
  return 状態()[置き場][記録ID];
}
/** 送り終えた控えを外す。送っている間にまた直していたら（回が違う）、残して次に送る */
function 直した項目の控えを外す(書く, 状態, 記録ID, 回, 置き場 = '直した項目の控え') {
  const 表 = 状態()[置き場] || {};
  if (!表[記録ID] || 表[記録ID].回 !== 回) return;
  const 次 = Object.assign({}, 表);
  delete 次[記録ID];
  書く({ [置き場]: 次 });
}
/**
 * 控えの項目を送り終えた。送っている間にまた直していなければ（回が同じ）、手元の写しを同期済みにして、控えを外す。
 * 更新日時では見比べない。○× を送っている間に、出ている人の名前を直すと、記録の更新日時だけが進み（名前は別に送る。
 * storeMembers の 名前の送り残し）、控えは外れて未同期の印だけが残った。次から「雲にまだ無い記録」として丸ごと送り、
 * ほかの端末の直しを消した（2027-01-01）。
 * 記録を送る予約（0.8 秒）が残っていれば、それも外す。続けて 2 回押すと、1 回目の送りが 2 回目の分まで届ける。予約を残すと、
 * その間に届いたほかの端末の直しを「送っていない直しがある」と見て捨て、次の同期まで画面に出なかった
 * @param {'sessions'|'members'} 一覧の鍵
 */
function 直した項目が届いた(書く, 状態, 一覧の鍵, id, 回, 置き場, 印 = { syncStatus: '同期済み' }) {
  if (((状態()[置き場] || {})[id] || {}).回 !== 回) return;
  書く((前) => ({
    [一覧の鍵]: (前[一覧の鍵] || []).map((一つ) =>
      一つ && 一つ.id === id ? Object.assign({}, 一つ, 印) : 一つ
    ),
  }));
  直した項目の控えを外す(書く, 状態, id, 回, 置き場);
  const { [id]: 予約, ...残りの予約 } = (一覧の鍵 === 'sessions' && 状態()._pendingUpdateTimers) || {};
  if (!予約) return;
  clearTimeout(予約);
  書く({ _pendingUpdateTimers: 残りの予約 });
}
/** 送っている最中の、記録ごとの送り（直した項目を送る・src/storeUtsushi.js の 移しを送る） */
const 送っている記録 = new Map();
/** 同じ記録の送りを 1 つずつ順にする。前の送りが終わったら（失敗でも）手を走らせる */
function 順番に送る(ids, 手) {
  const 前の送り = ids.map((id) => 送っている記録.get(id)).filter(Boolean);
  const 送り = 前の送り.length ? Promise.allSettled(前の送り).then(手) : 手();
  ids.forEach((id) => 送っている記録.set(id, 送り));
  const 終わり = () =>
    ids.forEach((id) => {
      if (送っている記録.get(id) === 送り) 送っている記録.delete(id);
    });
  送り.then(終わり, 終わり);
  return 送り;
}
/** 記録の、控えにある項目だけを、雲へ送る形にする */
function 直した分(記録, 控え) {
  const 全部 = 雲へ書く記録(JSON.parse(JSON.stringify(記録)));
  const 中身 = { syncStatus: '同期済み', lastModified: Firestore.serverTimestamp() };
  for (const 鍵 of 控え.項目) if (鍵 in 全部 && !(鍵 in 中身)) 中身[鍵] = 全部[鍵];
  const 重ねるか = !!控え.元の射手 && !!中身.archers;
  // 出欠は直した人の分だけ（src/kawattaKoumoku.js の 出欠の控え）
  const 出欠の分 = !!中身.attendance && !!控え.出欠;
  if (出欠の分) delete 中身.attendance;
  const 読むか = 重ねるか || (出欠の分 && (控え.埋めた出席 || []).length > 0);
  return { 記録, 控え, 中身, 重ねるか, 出欠の分, 読むか };
}
/** 送る中身に、直した人の出欠を足す */
const 出欠を足す = ({ 控え, 中身, 出欠の分 }, 雲の出欠) => {
  if (出欠の分)
    for (const [id, 印] of Object.entries(送る出欠(控え, 雲の出欠))) 中身[`attendance.${id}`] = 印;
  return 中身;
};
/** 直した分を、雲の今の記録に重ねる。中身 は updateDoc の形、重ねた は重ねた射手（射手を直していなければ null） */
function 雲に重ねる(物, 雲の) {
  const { 記録, 控え } = 物;
  const 中身 = 出欠を足す(物, 雲の.attendance || {});
  if (!物.重ねるか) return { 中身, 重ねた: null };
  const 重ねた = 同期規則.直しを今の記録に重ねる(
    控え.元の射手,
    記録.archers,
    記録の射手を整える(記録の日時を数に(雲の))
  );
  // 重ねられないとき（射数が違うなど）は手元のまま。射数も手元にそろえる
  const 射手の分 =
    重ねた === 記録.archers
      ? 記録.shotCount
        ? { shotCount: 記録.shotCount }
        : null
      : {
          archers: 雲へ書く記録(JSON.parse(JSON.stringify({ archers: 重ねた }))).archers,
          archerNames: 名前の整合.射手の名前たち(重ねた),
        };
  return { 中身: Object.assign({}, 中身, 射手の分), 重ねた };
}
/** 雲の記録に、直した分を重ねた文書（丸ごと書く形。記録をゴミ箱へ移すときに使う） */
function 直しを重ねた中身(記録, 控え, 雲の) {
  const 出 = Object.assign({}, 雲の);
  for (const [鍵, 値] of Object.entries(雲に重ねる(直した分(記録, 控え), 雲の).中身)) {
    if (鍵.startsWith('attendance.'))
      出.attendance = Object.assign({}, 出.attendance, { [鍵.slice('attendance.'.length)]: 値 });
    else 出[鍵] = 値;
  }
  return 出;
}
/**
 * 雲にある記録の、直した項目を送る（直してすぐの送りと、同期の送り直し）。送るのは、送る瞬間の手元の版。
 * 射手（○×・名前・矢所・ロック）は 1 つの項目にまとめて入っているので、手元の一覧を送ると、同じ記録を同時に直している
 * ほかの端末の ○× を消した（履歴の詳細で続けて押しているあいだ、相手の直しは手元に入らない。2027-01-01）。
 * 直す前の射手（控えの 元の射手）があれば、雲の今の射手を読み、直した分だけを重ねて書く（取引）。
 * 同じ記録の送りは 1 つずつ。重なると、○ を送っているあいだに押して空へ戻したことが「直していない」に見えて、○ に戻る
 *（取引の通信は 1 回 15 秒で切れるので、前の送りは必ず終わる）。電波が無くて送れなければ、控えと未同期の印が残り、
 * つながったとき・次に開いたときの同期で送る。
 * ほかの端末がゴミ箱へ移していたら、消すほうが勝つ。直した分はゴミ箱の記録に重ね、手元の記録もゴミ箱へ移す
 *（前は、直した端末が次の同期で記録を丸ごと書き、消した記録が履歴に戻った。2027-01-01）
 * ほかの端末が完全に消していたら、手元からも外す（下の 手元からも外す）。
 * @returns {Promise<{記録: any, 控え: any}|null>} 送った版。送るものが無ければ null。失敗はそのまま投げる
 */
function 直した項目を送る(書く, 状態, 団体, 記録ID) {
  const 送るもの = () => {
    if (状態().activeGroupId !== 団体) return null;
    const 記録 = (状態().sessions || []).find((一つ) => 一つ && 一つ.id === 記録ID);
    const 控え = (状態().直した項目の控え || {})[記録ID];
    // ゴミ箱から戻したことがまだ雲に届いていない記録は、届いてから送る（移しを送る が続けて送る）
    return 記録 && 控え && !記録.pendingRestore ? 直した分(記録, 控え) : null;
  };
  const 文書 = Firestore.doc(Firebaseの器.db, `groups/${団体}/sessions`, 記録ID);
  const ゴミ箱の文書 = Firestore.doc(Firebaseの器.db, `groups/${団体}/trash`, 記録ID);
  const 手元のまま = async () => {
    const 物 = 送るもの();
    if (物) await Firestore.updateDoc(文書, 出欠を足す(物));
    return 物;
  };
  const 重ねて送る = async () => {
    let 物 = null;
    let 重ねた = null;
    let 雲の出欠 = null;
    let 捨てた記録 = null;
    if (!送るもの()) return null; // 前の送りが、まとめて届けた
    try {
      await Firestore.runTransaction(Firebaseの器.db, async (取引) => {
        捨てた記録 = null;
        const 返り = await 取引.get(文書);
        const ゴミ箱の = 返り.exists() ? null : await 取引.get(ゴミ箱の文書);
        物 = 送るもの();
        if (!物) return;
        if (ゴミ箱の && !ゴミ箱の.exists())
          throw Object.assign(new Error('雲に記録がありません'), { code: 'not-found' });
        const 雲の = (ゴミ箱の || 返り).data();
        雲の出欠 = 雲の.attendance || {};
        const 重ねたもの = 雲に重ねる(物, 雲の);
        重ねた = 重ねたもの.重ねた;
        if (!ゴミ箱の) return void 取引.update(文書, 重ねたもの.中身);
        捨てた記録 = 雲の;
        取引.update(ゴミ箱の文書, Object.assign(重ねたもの.中身, { syncStatus: 'trashed' }));
      });
    } catch (誤り) {
      if (!String((誤り && 誤り.code) || '').includes('permission-denied')) throw 誤り;
      // 雲の記録を読めない役なら、前と同じく手元のまま送る。ゴミ箱の記録を直せない役なら、直した分はあきらめる
      if (!捨てた記録) return 手元のまま();
    }
    // 送っているあいだにまた直していたら、手元の記録は残す（次の送りがゴミ箱の記録に重ねる）
    const また直した = !!物 && ((状態().直した項目の控え || {})[記録ID] || {}).回 !== 物.控え.回;
    if (物 && 捨てた記録 && !また直した) 手元でもゴミ箱へ移す(捨てた記録);
    else if (物) 重ねたものを手元に入れる(物.記録, 重ねた, 雲の出欠);
    return 物;
  };
  /** ゴミ箱の一覧にまだ無ければ、読んだ写しを入れておく（直した分の入った写しは、続くゴミ箱の便りで届く） */
  const 手元でもゴミ箱へ移す = (捨てた記録) => {
    if (状態().activeGroupId !== 団体) return;
    書く((前) => ({
      sessions: (前.sessions || []).filter((一つ) => !一つ || 一つ.id !== 記録ID),
      trash: (前.trash || []).some((一つ) => 一つ && 一つ.id === 記録ID)
        ? 前.trash
        : [
            Object.assign(記録の日時を数に(捨てた記録), { id: 記録ID, syncStatus: '同期済み' }),
            ...(前.trash || []),
          ],
    }));
  };
  /** 送っているあいだにまた直していたら、その分を重ね直し、次に比べる元も今送ったものにする */
  const 重ねたものを手元に入れる = (送った, 重ねた, 雲の出欠) => {
    if (状態().activeGroupId !== 団体) return;
    書く((前) => {
      const 今の控え = (前.直した項目の控え || {})[記録ID];
      return {
        sessions: (前.sessions || []).map((一つ) => {
          if (!一つ || 一つ.id !== 記録ID) return 一つ;
          const archers = !重ねた
            ? 一つ.archers
            : 一つ.lastModified === 送った.lastModified
              ? 重ねた
              : 同期規則.直しを今の記録に重ねる(送った.archers, 一つ.archers, 重ねた);
          return Object.assign(
            {},
            一つ,
            archers === 一つ.archers ? null : { archers, archerNames: 名前の整合.射手の名前たち(archers) },
            今の控え && 今の控え.出欠
              ? { attendance: Object.assign({}, 雲の出欠, 送る出欠(今の控え, 雲の出欠)) }
              : null
          );
        }),
        ...(重ねた && 今の控え && 今の控え.元の射手
          ? {
              直した項目の控え: Object.assign({}, 前.直した項目の控え, {
                [記録ID]: Object.assign({}, 今の控え, { 元の射手: 重ねた }),
              }),
            }
          : {}),
      };
    });
  };
  const 雲に無いか = (誤り) => String((誤り && 誤り.code) || '').includes('not-found');
  /**
   * 記録の置き場にもゴミ箱にも無い。ほかの端末が完全に消したので、消すほうが勝つ（2027-01-01 本人）。前は、直した端末に
   * 「未同期」で残り、次の同期で丸ごと送って、消した記録が雲にも戻っていた。まだ一度も送れていない記録には、直した項目の
   * 控えが付かないので、ここには来ない（雲にある記録か）
   */
  const 手元からも外す = (誤り) => {
    if (!雲に無いか(誤り)) throw 誤り;
    if (!送るもの()) return null;
    console.log('[Store] ほかの端末が完全に消した記録を、手元からも外します:', 記録ID);
    書く((前) => {
      const { [記録ID]: _外す, ...残る控え } = 前.直した項目の控え || {};
      return {
        sessions: (前.sessions || []).filter((一つ) => !一つ || 一つ.id !== 記録ID),
        直した項目の控え: 残る控え,
      };
    });
    return null;
  };
  const 初めの物 = 送るもの();
  if (!初めの物) return Promise.resolve(null);
  const 重ねる = () => 順番に送る([記録ID], 重ねて送る);
  if (初めの物.読むか) return 重ねる().catch(手元からも外す);
  return 手元のまま()
    .catch((誤り) => {
      // 雲の記録の置き場に無い。ほかの端末がゴミ箱へ移していないかを見る
      if (!雲に無いか(誤り)) throw 誤り;
      return 重ねる();
    })
    .catch(手元からも外す);
}
/**
 * 雲にある記録か（ほかの端末とぶつかりうるか）。同期済みか、直した項目の控えがあれば雲にある。捨てた・戻したことを
 * まだ送れていない記録も、雲のどちらかの置き場に在る。
 * 未同期でどれも無いのは、電波の無い所で付けてまだ一度も送れていない記録
 */
function 雲にある記録か(状態, 記録) {
  if (!記録) return false;
  if (記録.pendingDelete || 記録.pendingRestore) return true;
  return 記録.syncStatus !== '未同期' || !!(状態().直した項目の控え || {})[記録.id];
}

module.exports = {
  直した項目を控える,
  直した項目の控えを外す,
  直した項目が届いた,
  直した項目を送る,
  雲にある記録か,
  直しを重ねた中身,
  順番に送る,
  溜まった書き込みを待つ,
  記録が変わった印を書く,
  分けた一括,
  送った版に印を付ける,
  送った版の表,
  場,
  ひ,
  秘,
  在,
  共,
  端,
  消去,
  端末の置き場,
  控えの書き出し,
  控えの名,
  ほかのタブ,
  控えの置き場,
  控えの写しを残す,
  行動を控える,
  ライブの枝,
  団体の枝,
  道しるべの場所,
  移ったら付いていく,
  写しの場所,
  写しへも流す,
  写しの書き手に登録する,
  写しを消す,
  道しるべたちを拾う,
  行動の控えを捨てる,
  溜まりを流し直す,
  入り直せば直るか,
  入り直しの案内,
  入り直しを頼む,
  入ったと控える,
  入った回,
  入り直しの待ちを忘れる,
  不具合を控える,
  送れなかったと控える,
  zustand,
  FirebaseAuth,
  Firestore,
  素のFirestore,
  RTDB,
  Alert,
  IS_WEB,
  generateUUID,
  middleware,
  AsyncStorage,
  netinfo,
  Firebaseの器,
  waitForDb,
  同期規則,
  名前の整合,
  generateUniquePersonalId,
  mergeById,
  一覧の配列,
  射手の一覧を重ねる,
  ライブへ送る形の射手,
  射手の見比べ形,
  届いた射手に合わせる,
  印だけの差分,
  差分を当てる,
  射数の差分,
  射数差を当てる,
  盤面を射数にそろえる,
  項目の差分,
  項目差分を当てる,
  restampChangedArchers,
  normalizeArrowLocations,
  dropUndefinedDeep,
  trashedAtMillis,
  normalizeTag,
  cleanUpTagsArray,
  終わったライブか,
  参加できるライブ,
  cleanUpSessions,
  記録の射手を整える,
  記録の日時を数に,
  雲へ書く記録,
  外した記録のid,
  雲から読んだか,
  idで記録を取る,
  読んだままの中身,
  載っている印を捨てる,
  手元の盤面から始める,
  載っている盤面を控える,
  ライブへ盤面を送る,
  印を盤面に合わせる,
  印は盤面を正に,
  ライブへ1射を送る,
  ライブの盤面を読み取る,
  在席の場所,
  写しを見るのをやめる,
  在席を終える,
  ライブから離れる,
  よそのライブにいるか,
  在席を始める,
  共有履歴の場所,
  つなげなくなった,
  弾かれたか,
  期限を控える,
  期限で閉じるか,
  期限の場所,
  期限の持ち主の場所,
  配った団体の場所,
  配った団体の印,
  名簿へ書く形,
  団体の枝に印を置く,
  いまの見当,
  サーバー時刻,
  共有履歴へ積む,
  切れても送り直す,
  取り消しを順に,
  共有履歴の目印を受け取る,
  履歴の一手,
  控えの射数,
  一手の控え,
  一手の射数,
  共有履歴の上限,
};
