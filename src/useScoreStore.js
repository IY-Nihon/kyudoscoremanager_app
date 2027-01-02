'use strict';

// 店の外側の部品（書き換える値の入れ物 場・ライブ・同期・不具合の便り・端末への控えの手助け）は
// storeShared.js にある（2026-10-05 に分けた）
const {
  場,
  入ったと控える,
  ひ,
  秘,
  端,
  消去,
  控えの書き出し,
  控えの名,
  ほかのタブ,
  控えの置き場,
  控えの写しを残す,
  よそのライブにいるか,
  ライブの枝,
  行動の控えを捨てる,
  不具合を控える,
  zustand,
  FirebaseAuth,
  Firestore,
  RTDB,
  generateUUID,
  middleware,
  Firebaseの器,
  waitForDb,
  同期規則,
  normalizeTag,
  cleanUpTagsArray,
  cleanUpSessions,
  外した記録のid,
  載っている印を捨てる,
  写しへも流す,
  共有履歴へ積む,
  一手の控え,
} = require('./storeShared');
const 役の決まり = require('./yaku');
// 操作の固まりは別のファイル（2026-10-05 に分けた）
const { 盤面の操作 } = require('./storeBoard');
const { 部員の操作 } = require('./storeMembers');
const { 役の操作 } = require('./storeYaku');
const 学 = require('./gakunen');
const 並 = require('./narabiNoOkuri');
const { 送り直しを頼む } = require('./storeOkurinaoshi');
const 未送信 = require('./unsentStash');
// 目印（タグ）の候補の初めの値。# 付きで持つ（normalizeTag の形）。出たときもここへ戻す
const 既定のタグ = Object.freeze(['#立', '#練習試合', '#大会', '#自主練習', '#合宿']);
/** 順位の基準（期間ごと）の初めの値。鍵は分析の期間タブの名前に合わせる（'今年度' だと読まれず、既定に落ちていた） */
const 順位の基準の初めの値 = Object.fromEntries(
  ['月ごと', '期間指定', '直近30日', '年度', 'すべて'].map((期間) => [期間, { type: 'ratio', value: 0 }])
);
// 学年まわりの団体の設定の初めの値。出たとき・別の団体へ入るときもここへ戻す
const 学年まわりの初めの値 = Object.freeze({
  // 団体の種類（src/gakunen.js の 種類たち）。null は大学（4 年）
  groupType: null,
  // 年度の始まり（yearStartMonth の 1 日）に進級の窓を出すか（前の「4月1日の自動進級」に代わるもの）
  promotionCheck: true,
  // 期を使うか。使わない団体では期をどこにも出さない
  useTerm: false,
  // 区分（団体が作る分け方。[{ id, name }] の並び。src/kubun.js）
  divisions: [],
  // 自分で決める団体の学年（[{ value, name }] の並び）・最後の学年の次に卒業するか・呼び方（'school' か 'club'）
  customGrades: [],
  customGraduate: true,
  customWording: 'school',
  // 年度の始まりの月（進級の窓を出す日・分析・出欠・書き出しの年度の区切り）
  yearStartMonth: 4,
  // 進級を待っている年（団体ログインで進級の窓を出す）。押されるまで全員の学年は前の年度のまま
  進級待ちの年: null,
  // 進級の窓を「あとで」で閉じたか（その起動のあいだ。記録画面の帯は出し続ける）
  進級の窓を閉じた: false,
  // 今の 1 年生の期・進級した年・順位の基準。団体を離れるときに戻さないと、まだ決めていない団体に入り直したとき、
  // 前の団体の値が残り、新しく入れた人の期や、進級で雲に書く期がずれた（2026-12-30）
  currentFreshmanTerm: 1,
  lastPromotionYear: null,
  analysisRankingSettings: 順位の基準の初めの値,
});
const { 記録の操作 } = require('./storeSessions');
const { 同期の操作 } = require('./storeSync');
const { ライブの操作 } = require('./storeLive');
// 紹介に載せてよいかの許可（2026-10-09。src/listingConsent.js）
const { 掲載の操作 } = require('./storeListing');
Object.defineProperty(exports, '__esModule', { value: true });
// 端末への控えを待たずに書く／待ちを変える（検査と、閉じる前に確実に書きたいとき用）
exports.控えを今すぐ書く = () => 控えの書き出し.今すぐ();
exports.控えの待ちを変える = (ms) => {
  控えの書き出し.遅らせ = ms;
};
Object.defineProperty(exports, 'useScoreStore', {
  enumerable: true,
  get: function () {
    return useScoreStore;
  },
});
// ライブ名の検査。画面から使う
Object.defineProperty(exports, 'ライブ名に使えない字', {
  enumerable: true,
  get: function () {
    return 同期規則.ライブ名に使えない字;
  },
});
/** 管理者モードを印の期限で切る時計（setAdminMode） */
let 管理者の時計 = null;

/*
 * 団体を離れる（ログアウト）ときと、別の団体・別の人に替わるときに捨てるもの。2 か所に書き写していて、替わる側だけ
 * タグの選びが抜けていた（2027-01-02）。**団体ごとの値を足したら、ここに足す**。
 * 替わるときだけ残すもの（記録中の盤面・AI の会話）は setAuth の中に書く
 */
/** 雲から届いた団体の中身と、その送り残し */
const 団体の中身の初めの値 = () => ({
  sessions: [],
  members: [],
  alumni: [],
  trash: [],
  雲の境目: null,
  全部そろえた時刻: 0,
  端末から外した記録: [],
  名前の送り残し: [],
  直した項目の控え: {},
  直したメンバーの項目: {},
  練習日の控え: null,
  メールの確認: null,
  個人IDの表: {},
  役の設定: null,
  // 雲に候補が無い団体へ移ると、前の団体のタグが残った（12/30）
  tagTemplates: 既定のタグ,
  ...学年まわりの初めの値,
});
/** ライブの合言葉と、運営からの止め・お知らせ。出た人の端末に団体の秘密を残す理由が無い */
const 団体のライブの初めの値 = () => ({
  ライブの合言葉: null,
  ライブの作り直し待ち: false,
  ライブの合言葉の様子: null,
  団体のライブ停止: false,
  団体のライブを切る: false,
  団体のお知らせ: null,
});
/** 画面で選んでいるタグ（前の団体のタグの名前が入っている） */
const タグの選びの初めの値 = () => ({
  analysisSelectedTags: [],
  historySelectedTags: [],
  historyTagLogic: 'AND',
  currentSessionTags: [],
  いつも付けるタグ: [],
  いつものタグを入れた: false,
});

const useScoreStore = zustand.create()(
  middleware.persist(
    (そのまま書く, 状態) => {
      const 書く = (変更) => {
        let 中身 = typeof 変更 === 'function' ? 変更(状態()) : 変更;
        // 同期できたなら、入り直しの案内は下ろす。書き換えは幾つもあるので、
        // 1つずつ消して回らずにここで拾う
        if (中身) {
          if (中身.syncStatus === '同期済み') 中身.再ログインの案内 = null;
          if (中身.sessions) {
            中身.sessions = cleanUpSessions(中身.sessions);
          }
          if (中身.trash) {
            中身.trash = cleanUpSessions(中身.trash);
          }
        }
        if (
          中身 &&
          Array.isArray(中身.historyStack) &&
          !場.履歴を積まない &&
          中身.historyStack.length > (状態().historyStack || []).length &&
          状態().isLiveActive &&
          状態().liveSessionName
        )
          共有履歴へ積む(
            中身.historyStack[中身.historyStack.length - 1],
            中身.archers || 状態().archers,
            状態,
            中身.shotsPerRound
          );
        そのまま書く(中身);
      };
      // 目印（タグ）の選びを 1 つ入れる・外す
      const 入れ替える = (今の = [], タグ) =>
        今の.includes(タグ) ? 今の.filter((タグ1つ) => タグ1つ !== タグ) : [...今の, タグ];
      // 目印の候補を置き、団体の設定（config/app_settings）へも送る。送れなくても手元は変える
      // 雲へ … 送る形（順に当てる）。足す・消すは 1 つずつ（arrayUnion・arrayRemove）。一覧を丸ごと送ると、ほかの端末が足した
      // 候補を、それを受け取る前の古い一覧で消した。電波が無くても送り待ちに積む（Firestore が端末に残し、つながったら
      // 送る）。前は送らずに手元だけ変え、次の同期で雲の一覧に戻されて消えた（12/13 の点検）。完了は待たない
      //（電波が無いと届くまで終わらない）
      const 目印の候補を置く = (一覧, 雲へ, 出どころ) => {
        書く({ tagTemplates: 一覧, lastLocalChange: Date.now() });
        const { activeGroupId } = 状態();
        if (!activeGroupId) return;
        // タグの候補だけ送る（部員の決まりもタグの候補しか書かせない）。前は端末に残っている「1 年生の期」も
        // 一緒に送っていて、ほかの端末が直した期や進級で進んだ期を、古い写しで戻しうった（部員の端末は 11/04 に、
        // 団体の端末は 12/12 に外した）
        const 誤りを控える = (誤り) => console.error(`[Store] ${出どころ} sync error:`, 誤り);
        try {
          const 一括 = Firestore.writeBatch(Firebaseの器.db);
          for (const 値 of 雲へ)
            一括.set(
              Firestore.doc(Firebaseの器.db, `groups/${activeGroupId}/config`, 'app_settings'),
              { tagTemplates: 値, lastModified: Firestore.serverTimestamp() },
              { merge: true }
            );
          一括.commit().catch(誤りを控える);
        } catch (誤り) {
          誤りを控える(誤り);
        }
      };
      // 登録したばかりの団体の設定には、タグの候補がまだ無い（端末は 既定のタグ を出している）。そこへ 1 つだけ足す・消すを
      // 送ると、雲の候補が足した 1 つだけ（消したときは空）になり、初めからあるタグが全部の端末から消えた（2026-12-31）。
      // 既定のタグ のままのときは、残りも一緒に送る
      const 既定のタグのまま = (一覧) =>
        一覧.length === 既定のタグ.length && 既定のタグ.every((タグ) => 一覧.includes(タグ));
      return {
        // 矢所の記録は既定でオフ。要る団体だけが設定で入れる。お試しは架空の記録に矢所があるので入れておく（12/7 本人）
        enableArrowLocation: require('./otameshi').お試し中(),
        // 誤タップ防止。入れたますを少し経ってから閉じる。
        // 同期する中身ではなく、画面の上の守りなので archers には持たせない。
        // 既定はオフ（2026-09-13、使う人の指示。以前はオンだった。端末に残っている
        // 設定はそのまま。入れ直したい人は設定で切り替える）
        自動ロックする: false,
        // 「終了・保存」を押したときに出欠確認を出すか。
        // 切ると、出欠の窓を飛ばして保存の窓へ進む。記録に出ている人は
        // 出欠画面でそのまま出席として数えられるので、毎回聞かれたくない
        // 団体はここで切れる（遅刻・早退の区別だけ付かなくなる）
        保存時に出欠を確認する: true,
        // 記録表の並べ方。切り替えると、名前が左・○×が右へ伸びる横の表になる。
        // 端末ごとの好みなので残す（同じ団体でも人によって持ち方が違う）
        横に並べる: false,
        // 記録画面の上下の帯を畳んでいるか。並べ方と同じく端末ごとの好みなので残す
        帯を畳む: false,
        // 記録表の計の列の見せ方。0 的中数・1 的中数/射数・2 的中数/累計・3 立の的中率・4 累計の的中率。
        // 計の列を押すたびに次へ進む。並べ方と同じく端末ごとの好みなので残す
        計の見せ方: 0,
        // 途中交代の計の見せ方。0 名前と数（多いときは「ほかN人」にまとめる）・1 全員分・2 合計だけ。
        // 計を押すたびに次へ進む。端末ごとの好みなので残す
        交代の見せ方: 0,
        // 帯を畳む取っ手を左上に置いているか（既定は右上）。指で引いて動かせる。
        // 右利きは右、左利きは左が押しやすいので、端末ごとの好みとして残す
        帯の取っ手は左: false,
        // ライブに「見るだけ」で入っているか。入れているときは盤面を書き換えない。
        // 端末には残さない（次に参加するときは、そのつど選ぶ）
        ライブは見るだけ: false,
        自動ロックまでの秒: 3,
        // { 'archerId:射番': 入れた時刻 }。時間が経ったものを閉じたとみなす
        入れた時刻: {},
        // 長押しでますを開けた時刻。記録画面がこれを見て短く知らせる。
        // 端末に残す値ではないので、保存の対象には入れない
        鍵を開けた時刻: 0,
        // 閉じたますを押した時刻。開け方が分からないまま何度も押す人が
        // いるので、押されたら記録画面が「長押しで開きます」と知らせる
        閉じたますを押した時刻: 0,
        閉じたのは立の鍵: false,
        // 閲覧用のときにますを押した時刻。こちらは「閲覧用で参加しています」
        閲覧でますを押した時刻: 0,
        // 規約とプライバシーポリシーの同意を取り直す必要があるか。
        // 起動のたびにクラウドの記録から数え直すので、端末には残さない
        同意の確認が要る: false,
        // お試しの架空の記録の矢所は星的 36cm（src/otameshiNoBu.js）
        arrowTargetType: require('./otameshi').お試し中() ? 'hoshi36' : 'kasumi36',
        activeArrowLocationEdit: null,
        activeGroupId: null,
        activeGroupName: null,
        publicGroupId: null,
        activeRole: null,
        myMemberId: null,
        myMemberName: null,
        activeUserEmail: null,
        memberAuthVersion: 0,
        archers: [],
        members: [],
        alumni: [],
        sessions: [],
        trash: [],
        shotsPerRound: 8,
        historyStack: [],
        redoStack: [],
        // 区分・自分で決める学年の並びを変えた操作のうち、まだ雲に届いていないもの（src/narabiNoOkuri.js）。団体の id 付きなので、
        // ログアウトしても残し、その団体に入り直したら送る
        並びの送り待ち: [],
        // 履歴の記録を記録画面で直しているあいだの目印。{ id, 控え }。
        // 控え は直す前の盤面（archers など）で、終えるときに据え直す
        履歴の編集: null,
        viewScale: 1,
        // 記録表の最初の表示の大きさを決めたか（初めて記録画面を開いたとき 10 射が縦に収まる大きさにする。src/hajimeNoHyouji.js）
        表示の大きさを決めた: false,
        syncStatus: '未同期',
        lastSyncTime: null,
        // 差分の同期の境目（サーバーの時刻）。{ 団体, 記録, 部員, ごみ箱, 卒業生 }。
        // 決め方は syncRules の 境目を進める。lastSyncTime（端末の時刻・画面の表示用）とは別
        雲の境目: null,
        // 最後に全件をそろえた時刻（端末の時刻）。7 日たったら起動のときに全件を取り直す
        全部そろえた時刻: 0,
        // 端末の控えに入りきらず、控えから外した記録の id（src/localTrim.js）。
        // 控えを書くときに決める（partialize）。起動したら、差分の同期と一緒に id で取り直し、
        // 雲から取り直せたら空にする（取り直せるまでは控えにも残る）
        端末から外した記録: [],
        // メンバーを直したとき、雲の記録の射手を直しに行く先（storeMembers の 名前の送り残しを送る）。端末に残す
        名前の送り残し: [],
        // 雲にある記録を直したとき、まだ雲へ届いていない項目の名前（storeShared の 直した項目を控える）。端末に残す
        直した項目の控え: {},
        // メンバーも同じ（雲にいる人を直したとき。storeMembers の 直した人を送る）。端末に残す
        直したメンバーの項目: {},
        // オフラインのために止めた操作の知らせ（{ 文, 時刻 }。端末に残さない）
        オフラインの知らせ: null,
        offlineSaveWarning: null,
        // 入り直しが要るときの案内。permission-denied を拾ったときだけ立てる
        再ログインの案内: null,
        // ログインし直しの窓を出すか（src/ReloginModal.js）。開いたときにログインが無い・雲に断られたときに立てる
        入り直しが要る: false,
        // ほかのタブでログアウトしたので、入り直しの窓を出している（入り直すか出るまで。端末には残さない）
        ほかのタブで出た: false,
        // ログアウトの途中か。所属の証を消してから店を空にするまでのあいだ、見張りが雲に断られて
        // 「ログインし直してください」が一瞬出ていた（2026-11-13 本人）。この間は入り直しを立てない
        出ている途中: false,
        // 「あとで」を押したら、この起動のあいだは窓を自動では出さない（帯から開ける）。端末には残さない
        入り直しをあとに: false,
        // ログアウトしても残す、送れていない記録の控え（団体ごと。src/unsentStash.js）
        未送信の控え: {},
        // 完全に消した記録の控え（id → 消した時刻）。ゴミ箱から完全に削除した
        // けれど、その削除がまだクラウドへ届いていないものを覚えておく。
        // これが無いと、通信できないときに「削除 → ゴミ箱を空にする」と操作し、
        // 送信待ちが失われた場合に、消したはずの記録が次の取得で戻ってくる。
        // クラウドから消えたことを確認できたら控えも消す。
        permanentlyDeleted: {},
        // 完全に消した記録を、ゴミ箱へ捨てた時刻（id → ミリ秒）。これより後に雲で書かれていれば、ほかの端末が戻した記録
        //（syncRules の 消したあと雲で書かれた記録）
        完全に消した物を捨てた時刻: {},
        // 消したメンバーのうち、まだクラウドへ届いていないものの控え。
        // 名簿の受け取りは「クラウドに在って手元に無いものは足す」ので、
        // これが無いと、送信が失われたときに消したメンバーが復活する。
        // 記録側の permanentlyDeleted と同じ考え方。
        deletedMembers: {},
        // 個人ID（memberId → 個人ID）。逆引き表から読む（持ち主の端末だけ。名簿の文書には置かない。src/storeMembers.js）
        個人IDの表: {},
        // 部員の端末の、ログインに使った個人ID（自分の所属の証から読む。ほかの人の ID は届かない）
        自分の個人ID: null,
        // 出欠の画面が受け取った正規練習日（{ 団体, 練習日 }）。開いたときにすぐ出す。ログアウトで捨てる
        練習日の控え: null,
        // 登録メールアドレスの確認（src/mailKakunin.js）。null＝まだ見ていない・'持ち主がまだ'・'団体がまだ'・'済み'。
        // 済むまで App.js がアプリの画面の代わりに確認の画面を出し、雲から読まない。端末には残さない（毎回見る）
        メールの確認: null,
        isNetworkOnline: true,
        isAdminMode: false,
        // 管理者モードの終わり（中継の「管理者」の印の期限。ミリ秒）。控えに残し、開き直したときに過ぎていれば切る（11/19）
        管理者の期限: null,
        // 部員の役（config/roles の中身。null＝まだ読んでいない・無い → 全員 部員（自分）。src/yaku.js）
        役の設定: null,
        ...学年まわりの初めの値,
        _pendingUpdateTimers: {},
        includeInStats: true,
        lastLocalChange: 0,
        lastResetHandled: 0,
        // 入って最初の1通かどうか。最初の1通に載っている片付けは
        // 「入る前に起きたこと」なので知らせない（共有履歴の知らせと同じ考え方）
        resetIsFirstSnapshot: false,
        lastPushedTimestamp: 0,
        // ライブ中の共有履歴の目印。len は「いま何手ぶん適用しているか」、
        // max は「やり直せる上限」。どちらも state 経由で全員に配られる
        historySharedLen: 0,
        historySharedMax: 0,
        historyIsFirstSnapshot: false,
        // 取り消し・やり直しの通知を出したかどうかの控え
        historyHandledAt: 0,
        // 画面へ知らせるための材料（誰かが取り消した／やり直した）
        historyNoticeAt: 0,
        historyNoticeKind: null,
        sessionUnsubscribe: null,
        trashUnsubscribe: null,
        memberUnsubscribe: null,
        alumniUnsubscribe: null,
        configUnsubscribe: null,
        showAlumniInAnalysis: false,
        historyViewMode: 'list',
        selectedHistorySessionId: null,
        isAdminModePending: false,
        isLiveActive: false,
        ライブの続き: null,
        // ログアウトせずに別の団体・別の人で入ったときに抜けたライブの続き（控えの鍵ごと。戻ったら入り直す。2026-12-03 本人）
        ライブの続きたち: {},
        isHost: false,
        liveSessionName: null,
        // 帯にカウントダウンを出すために持つ。盤面に載ってくる期限の控え。
        // 期限が無いライブでは null（「期限なし」と「まだ来ていない」は
        // どちらも null でよい。帯は期限があるときしか出さないため）
        いまのライブの期限: null,
        isIncomingLiveSync: false,
        liveSessionsList: [],
        analysisSelectedTags: [],
        analysisTagLogic: 'AND',
        historySelectedTags: [],
        historyTagLogic: 'AND',
        currentSessionTags: [],
        // 保存のとき最初から入れておくタグ（この端末だけ。2026-11-13 本人）。保存の窓を開いたときに 1 度だけ入れ、
        // 外せば外れる（いつものタグを入れた が、その盤面でもう入れたかの印）
        いつも付けるタグ: [],
        いつものタグを入れた: false,
        tagTemplates: 既定のタグ,
        syncIntervalId: null,
        // 比較のひな型。端末に持つだけで、クラウドへは送らない。
        // 誰と誰を並べて見るかは、見る人の手元の都合で、団体で揃えるものではない
        比較のひな型: [],
        // ライブを置く枝の合言葉。{ 団体, 合言葉 } の形で持つ。
        // 団体まで一緒に持たないと、移った先で前の団体の枝を使ってしまう
        ライブの合言葉: null,
        // ライブの合言葉の作り直し待ち（団体の文書の liveSecretRenew。卒業・退部・削除にしたときにライブの途中だった。
        // 2026-11-26）。端末には残さない（団体の文書の見張りが入れる）
        ライブの作り直し待ち: false,
        // 作り直すかの見直しに使う団体の文書の様子（{団体, liveSecret, liveSecretOut, 待ち}。端末には残さない。2026-11-28）
        ライブの合言葉の様子: null,
        // 運営者がこの団体のライブ記録を止めているか（団体の文書に liveStopped があるか。2026-12-24）。端末には残さない
        団体のライブ停止: false,
        // いま続いているライブも終わらせる止めか（liveCut。2026-12-25）
        団体のライブを切る: false,
        // 運営者からこの団体だけへのお知らせ（団体の文書の notice。無ければ null。2026-12-25）。端末には残さない
        団体のお知らせ: null,
        // ライブにつないでいる台数。端末には残さない（開き直せば数え直す）
        ライブの接続台数: 0,
        // 共有のライブに入っているときの、そのライブ専用の枝。
        // 入っていなければ null で、そのときは団体の枝を使う
        いまのライブの枝: null,
        // 共有のライブの閲覧用の写しを置く枝。編集する側だけが持つ
        いまのライブの閲覧枝: null,
        // 閲覧用のリンクで入っているか。写しを読むだけで、何も書かない
        写しを見ているか: false,
        // 共有リンクだけで来ている人か（団体に入っていない）。
        // 端末には残さない。閉じたら終わり、リンクを開き直せばまた入れる
        共有の来客: false,
        // いま入っているのが、よその団体のライブか。
        // 共有リンクで入ったときに決める。自分の団体のライブなら偽
        よその団体のライブ: false,
        // 共有のライブの道しるべ。{ ライブ名: { 共有の枝, 閲覧の枝 } }。
        // 参加一覧を読むたびに作り直すので、端末には残さない
        共有のライブたち: {},
        isHydrated: false,
        focusedMemberId: null,
        currentRouteName: null,
        setCurrentRouteName: (名前) => 書く({ currentRouteName: 名前 }),
        // 写真の読み取りの窓を閉じたあとに届いた読み取り（{ 成功, モード }）。どの画面にいても帯で知らせる
        //（src/MainNavigator.js の 読み取りの届いた帯の置き場。2026-11-28 本人「どの画面にいても出して」）。控えには残さない
        読み取りの帯: null,
        // 帯の［見る］で記録画面の読み取りの窓を開く合図・× か時間切れで預けた結果を捨てる合図（数えるだけ）
        読み取りの窓を開く合図: 0,
        読み取りを捨てる合図: 0,
        // 出欠の画面の予定表の読み取りが、ほかのタブにいる間に終わった（{ 成功, モード: '予定表' }）。同じ帯で知らせる（2026-12-05 本人）。
        // ［見る］で出欠の画面へ。× か時間切れで、読めた日の一覧を捨てる合図。控えには残さない
        予定表の帯: null,
        予定表を捨てる合図: 0,
        // 名簿の貼り付けの窓（src/MeiboModal.js。どのタブからも開く）と、「1人ずつ登録」でメンバーの新規登録を開く合図。
        // 控えには残さない（2026-12-29）
        名簿の窓: false,
        一人ずつ登録を開く: false,
        // 雲の名簿を確かめた団体の id。部員が 0 人なのか、まだ届いていないだけなのかを見分ける（src/MeiboHajime.js）
        名簿を確かめた団体: null,
        setMemberAuthVersion: (版) => 書く({ memberAuthVersion: 版 }),
        setFocusedMemberId: (id) => 書く({ focusedMemberId: id }),
        /** 部員の端末：ログインに使った個人ID を、自分の所属の証（member_claims/{uid}）から読む（1 回だけ） */
        自分の個人IDを読む: async () => {
          if (状態().activeRole !== 'member' || 状態().自分の個人ID) return 状態().自分の個人ID;
          const { activeGroupId: 団体, myMemberId: 部員ID } = 状態();
          const 人 = Firebaseの器.auth && Firebaseの器.auth.currentUser;
          if (!人 || !(await waitForDb())) return null;
          try {
            const 証 = await Firestore.getDoc(Firestore.doc(Firebaseの器.db, 'member_claims', 人.uid));
            // 招待リンクで入った人は、証の personalId が招待の鍵。中継が添えた本当の個人ID（kojinId）を先に見る
            const 中身 = (証.exists() && 証.data()) || {};
            const 個 = require('./kojinId');
            const 番号 = 個.個人IDの形か(中身.kojinId) ? 中身.kojinId : 中身.personalId || '';
            // 待つあいだに別の人で入り直したら、前の人の個人ID を出さない（2027-01-02）
            const 同じ人 =
              状態().activeRole === 'member' &&
              状態().activeGroupId === 団体 &&
              状態().myMemberId === 部員ID;
            if (require('./kojinId').個人IDの形か(番号) && 同じ人) {
              書く({ 自分の個人ID: 番号 });
              return 番号;
            }
          } catch {
            /* 読めなければ出さないだけ */
          }
          return null;
        },
        /**
         * ログアウトの支度。証や口座を消す前に呼ぶ（src/groupLogin.js の 団体から出る の前・団体の削除でパスワードが通った直後）。
         * 雲の見張り（設定・役・団体名も）と定時の同期を止め、消したあとに断られても入り直しの窓を出さないようにする。
         * 続けて setAuth(null) を呼ぶ（そこで旗は下りる）
         * @param {boolean} [ログアウト] ログアウトなら、同じブラウザのほかのタブも一緒に出す。証が消えて断られる前に知らせる
         * （団体の削除は途中で失敗して戻ることがあるので、消し終えて setAuth(null) したときに知らせる）
         */
        出る支度をする: (ログアウト = false) => {
          if (ログアウト) ほかのタブ.出たと知らせる(状態());
          書く({ 出ている途中: true, 入り直しが要る: false, 再ログインの案内: null });
          状態().雲の見張りを止める();
        },
        /** 雲の見張りと定時の同期を全部止める（ログアウトの支度と、ログアウトそのものの両方から。1 つ止め損ねても残りは止める） */
        雲の見張りを止める: () => {
          for (const 止める of [
            'stopPeriodicSync',
            'stopListeningToSessions',
            'stopListeningToMembers',
            'stopListeningToAlumni',
            'stopListeningToTrash',
          ]) {
            try {
              状態()[止める]();
            } catch (誤り) {
              console.warn('[Store] ログアウトの支度で止められませんでした', 止める, 誤り);
            }
          }
          // 設定・役・団体名の見張り。残すと、消したあとに断られて不具合の便りを送る（検証環境の 12/10 の便り）
          const 設定の見張り = 状態().configUnsubscribe;
          if (typeof 設定の見張り === 'function') {
            try {
              設定の見張り();
            } catch (誤り) {
              console.warn('[Store] ログアウトの支度で設定の見張りを止められませんでした', 誤り);
            }
            書く({ configUnsubscribe: null });
          }
        },
        /**
         * 同じブラウザのほかのタブで、この人がログアウトした（2026-12-31 本人）。このタブも、送れていない記録を控えへ移して
         * ログイン画面に戻る。前は前の団体のまま動き、端末の控えを書き戻して、ログアウトで残した記録まで上書きしていた。
         * 保存していない○×があるタブは出さない（黙って消える）。ログインが切れた端末と同じに、入り直しの窓を出す。
         * 出たら真を返す。呼ぶのは、知らせが届いたとき・タブに戻ったとき（この部品の下）と、控えを書く前（storeShared）
         */
        ほかのタブのログアウトに合わせる: () => {
          const 今 = 状態();
          if (今.出ている途中 || !ほかのタブ.出たか(今)) return false;
          if (require('./logoutPrompt').保存していない記録があるか(今)) {
            書く({ 入り直しが要る: true, 入り直しをあとに: false, ほかのタブで出た: true });
            return false;
          }
          // 管理者モードのまま出るときは、中継の「管理者」の印も消す（設定のログアウトと同じ。届かなければ期限で切れる）
          if (今.isAdminMode)
            require('./kanriAikotoba')
              .管理者から出る(今.activeGroupId)
              .catch(() => {});
          今.出る支度をする();
          今.setAuth(null, null, null, null);
          return true;
        },
        /**
         * このタブで証を取り直しているあいだに、ほかのタブでログアウトした。Firebase は取り直した証を端末に書くので、
         * ログアウトで消した証が戻る（画面はログイン画面なのに、端末には証が残る）。その証を外す（2027-01-01）。
         * 取り直す前の人 … 取り直しを始めたときの auth.currentUser。入り直していれば別の人になるので、触らない
         */
        遅れて戻った証を外す: async (取り直す前の人) => {
          const { auth } = Firebaseの器;
          const 出たあとか = !状態().activeGroupId || 状態().ほかのタブで出た;
          if (!取り直す前の人 || !auth || auth.currentUser !== 取り直す前の人) return;
          if (!出たあとか || !ほかのタブ.出たままか()) return;
          await FirebaseAuth.signOut(auth).catch(() => {});
        },
        setAuth: (団体ID, 役割, 部員ID, メール = null, 公開の団体ID = null, 団体名 = null, 部員名 = null) => {
          if (状態().出ている途中) 書く({ 出ている途中: false });
          if (状態().ほかのタブで出た) 書く({ ほかのタブで出た: false });
          // 送れていない記録の控えは、ほかのタブが残した分も合わせてから足す・戻す（src/hikaeNoTab.js）
          書く({ 未送信の控え: ほかのタブ.未送信を取り込む(状態().未送信の控え) });
          if (団体ID === null) ほかのタブ.出たと知らせる(状態());
          else {
            入ったと控える();
            ほかのタブ.入ったと知らせる();
          }
          // 読み込み直しの控え（分析の絞り込み・履歴の検索の字と月・位置。src/yominaoshiHikae.js）は、出るとき・
          // 別の人で入るときに捨てる（共用の端末で次の人に見せない）。入り直しの窓で同じ人に戻るときは残す
          if (
            団体ID === null ||
            状態().activeGroupId !== 団体ID ||
            状態().activeRole !== 役割 ||
            (状態().myMemberId || null) !== (部員ID || null)
          ) {
            require('./yominaoshiHikae').控えを全部消す();
          }
          if (団体ID === null) {
            // ライブから抜けてから出る（合言葉を捨てる前に。抜けないと、見張りと在席が残り、
            // 次に入った団体に前の団体のライブが続いて見えた）。盤面は下でまとめて片付ける
            if (状態().isLiveActive || 状態().liveSessionName) {
              try {
                状態().stopLiveSync(true);
              } catch (誤り) {
                console.warn('[Store] ログアウトのときにライブから抜けられませんでした', 誤り);
              }
            }
            // AI アシスタントの会話も端末から消す（共用の端末で、次に入った人に見せない。src/chatHistory.js）
            require('./chatHistory').会話を全部消す();
            // 出たら行動の控えも捨てる。次に入った人の不具合の便りに、
            // 前の人が何をしていたかが付いていくのは筋が悪い
            書く({
              // 送れていない記録は捨てずに、団体ごとの控えへ移す（次に同じ団体で入ったら戻して送る）
              未送信の控え: 未送信.控えに入れる(
                状態().未送信の控え,
                未送信.控えの鍵(
                  状態().publicGroupId,
                  状態().activeGroupId,
                  状態().activeRole,
                  状態().myMemberId
                ),
                状態()
              ),
              入り直しが要る: false,
              再ログインの案内: null,
            });
            行動の控えを捨てる();
            場.合言葉の取り寄せ = null;
            書く({
              ...団体のライブの初めの値(),
              // 抜けたライブの続きも捨てる（共有の枝の名前は団体の秘密と同じ）
              ライブの続きたち: {},
              activeGroupId: null,
              activeGroupName: null,
              publicGroupId: null,
              activeRole: null,
              myMemberId: null,
              myMemberName: null,
              activeUserEmail: null,
              ...団体の中身の初めの値(),
              archers: [],
              // 取り消し・やり直しの控えも。残すと、次に入った人が「取り消し」を押したときに前の団体の記録表が出た（2027-01-02）
              historyStack: [],
              redoStack: [],
              // 開いていた記録・移る先の人・矢所の窓。残すと、次の人の履歴が「記録が見つかりません」で始まる
              historyViewMode: 'list',
              selectedHistorySessionId: null,
              focusedMemberId: null,
              activeArrowLocationEdit: null,
              自分の個人ID: null,
              // 履歴の記録を直している途中の控えも、団体を離れるときに捨てる
              履歴の編集: null,
              // 盤面を片付けるので、保存の窓で選んだ目印も（残すと、次の団体の記録に付く。2026-12-30）
              ...タグの選びの初めの値(),
              isAdminMode: false,
              isAdminModePending: false,
              管理者の期限: null,
            });
            状態().雲の見張りを止める();
            // 出たことは待たずに書く（ほかのタブが同じ控えを続けて書くため）
            控えの書き出し.今すぐ();
          } else {
            // 共有リンクの来客のまま団体に入った：来客のライブから抜け、よその盤面を片付ける（A37）
            if (状態().共有の来客) 状態().共有の来客をやめる();
            const 前 = 状態();
            const 人が変わる =
              団体ID !== 前.activeGroupId ||
              役割 !== 前.activeRole ||
              (前.myMemberId || null) !== (部員ID || null);
            if (人が変わる && 前.activeGroupId) {
              // 前の団体の記録を直している途中なら、取りやめて元の盤面に戻す（書き戻す先がもう無い）
              if (前.履歴の編集) 状態().履歴の編集を終える(false);
              // ログアウトせずに別の団体・別の人で入る（2026-12-03 本人）。今の画面には無い道だが（招待リンクは
              // ログアウトを促し、入り直しの窓は同じ人だけ）、入れ替わっても記録を失わず混ぜない：
              // 送れていない記録は前の人の控えへ（ログアウトと同じ）、ライブからは抜けて控えの鍵ごとに覚え
              //（同じ人で戻ったら入り直す）、ライブの合言葉は捨てる。記録中の盤面と AI の会話は残す
              const 前の鍵 = 未送信.控えの鍵(
                前.publicGroupId,
                前.activeGroupId,
                前.activeRole,
                前.myMemberId
              );
              書く({
                未送信の控え: 未送信.控えに入れる(前.未送信の控え, 前の鍵, 前),
                ライブの続きたち:
                  前.ライブの続き && 前の鍵
                    ? Object.assign({}, 前.ライブの続きたち, { [前の鍵]: 前.ライブの続き })
                    : 前.ライブの続きたち || {},
              });
              if (前.isLiveActive || 前.liveSessionName) {
                try {
                  状態().stopLiveSync(true);
                } catch (誤り) {
                  console.warn('[Store] 入れ替わるときにライブから抜けられませんでした', 誤り);
                }
              }
              場.合言葉の取り寄せ = null;
              書く({
                ...団体のライブの初めの値(),
                ライブの続き: null,
                // 残すと、次の団体の記録に前の団体のタグが付く
                ...タグの選びの初めの値(),
              });
            }
            if (人が変わる) {
              // 別の団体・別の人で入るときは、前の控えと境目を持ち越さない（同じ団体でも、役が変わると
              // 見てよい記録が変わる。全員を見る役の無い人に、団体のアカウントで読んだ記録を残さない）
              書く({
                ...団体の中身の初めの値(),
              });
            }
            書く({
              activeGroupId: 団体ID,
              activeGroupName: 団体名 || 状態().activeGroupName,
              activeRole: 役割,
              myMemberId: 部員ID,
              myMemberName: 部員名 || 状態().myMemberName,
              activeUserEmail: メール,
              publicGroupId: 公開の団体ID || (役割 === 'group' ? 団体ID : 状態().publicGroupId),
              isAdminMode: false,
              isAdminModePending: false,
              管理者の期限: null,
              入り直しが要る: false,
              再ログインの案内: null,
              // 入り直すたびに、自分の所属の証から読み直す（ほかの ID で入り直したかもしれない）
              自分の個人ID: null,
            });
            状態().未送信の控えを戻す();
            // この人で前に抜けたライブがあれば、続きを戻して入り直す（合言葉が届くのを少し待つ）
            const 続きの鍵 = 未送信.控えの鍵(
              状態().publicGroupId,
              状態().activeGroupId,
              状態().activeRole,
              状態().myMemberId
            );
            const 覚えた続き = 続きの鍵 ? (状態().ライブの続きたち || {})[続きの鍵] : null;
            if (覚えた続き && !状態().isLiveActive) {
              const 残り = Object.assign({}, 状態().ライブの続きたち);
              delete 残り[続きの鍵];
              書く({ ライブの続き: 覚えた続き, ライブの続きたち: 残り });
              setTimeout(() => {
                const 店 = 状態();
                if (店.activeGroupId === 団体ID && 店.ライブの続き && !店.isLiveActive)
                  Promise.resolve(店.ライブに戻る()).catch(() => {});
              }, 1500);
            }
            状態().listenToConfig();
            状態().listenToSessions();
            状態().listenToMembers();
            状態().listenToAlumni();
            状態().listenToTrash();
          }
        },
        /** 控えを捨てる（団体アカウントを消したとき。送り先がもう無い） */
        未送信の控えを捨てる: (鍵) => {
          if (!鍵 || !(状態().未送信の控え || {})[鍵]) return;
          const 残り = Object.assign({}, 状態().未送信の控え);
          delete 残り[鍵];
          書く({ 未送信の控え: 残り });
        },
        /** 入った団体の控え（ログアウトのときに残した、送れていない記録）を手元へ戻す */
        未送信の控えを戻す: () => {
          const 様子 = 状態();
          const 本人の鍵 = 未送信.控えの鍵(
            様子.publicGroupId,
            様子.activeGroupId,
            様子.activeRole,
            様子.myMemberId
          );
          // 前の版は個人ログインを本人で分けていなかった（鍵「団体:member」）。その形の控えは、個人ログインなら
          // 本人の分だけ、団体アカウントなら残りぜんぶを戻す（ほかの人の記録をその人の名で送らない。12/4 の点検）
          const 前の形の鍵 = 未送信.控えの鍵(様子.publicGroupId, 様子.activeGroupId, 'member');
          const 戻す先 = [[本人の鍵, null]];
          if (様子.activeRole === 'member')
            戻す先.push([前の形の鍵, 未送信.前の形の控えから本人の分(様子.myMemberId)]);
          else if (様子.activeRole === 'group' || !様子.activeRole) 戻す先.push([前の形の鍵, null]);
          let 合計 = 0;
          for (const [鍵, 選ぶ] of 戻す先) {
            if (!鍵 || (鍵 === 本人の鍵 && 選ぶ)) continue;
            const 今 = 状態();
            const { 控え, 手元, 戻した数 } = 未送信.控えを戻す(今.未送信の控え, 鍵, 今, 選ぶ);
            if (!手元) continue;
            書く(Object.assign({ 未送信の控え: 控え }, 手元));
            合計 += 戻した数;
          }
          if (合計) console.log(`[Store] ログアウトのときに残した ${合計} 件を戻します`);
          return 合計;
        },
        setAnalysisSelectedTags: (タグたち) => 書く({ analysisSelectedTags: タグたち }),
        toggleAnalysisTag: (タグ) => {
          書く({ analysisSelectedTags: 入れ替える(状態().analysisSelectedTags, タグ) });
        },
        setAnalysisTagLogic: (論理) => 書く({ analysisTagLogic: 論理 }),
        比較のひな型を足す: (名前, 部員idたち) =>
          書く({
            比較のひな型: ひ.ひな型を足す(状態().比較のひな型, {
              名前,
              部員idたち,
              団体id: 状態().activeGroupId || '',
            }),
          }),
        比較のひな型を消す: (id) => 書く({ 比較のひな型: ひ.ひな型を消す(状態().比較のひな型, id) }),
        // 電波が無くても送り待ちに積む（Firestore が端末に残し、つながったら送る。目印の候補を置く と同じ）。前は送らずに
        // 手元だけ変え、つながると雲の値に戻されて消えた（2026-12-30）。完了は待たない（電波が無いと終わらない）。
        // 送るのは変えた 1 つだけ（merge は入れ子の中も重ねる）。全部を送ると、遅れて届いたときに、ほかの端末が変えた
        // 別の期間の基準を古い値で戻す
        setAnalysisRankingSetting: (鍵, 値) => {
          const 今 = Date.now();
          const 今の設定 = 状態().analysisRankingSettings || {};
          const 新しい設定 = Object.assign({}, 今の設定, { [鍵]: 値 });
          書く({ analysisRankingSettings: 新しい設定, lastLocalChange: 今 });
          const { activeGroupId } = 状態();
          const 誤りを控える = (誤り) => console.error('[Store] setAnalysisRankingSetting sync error:', 誤り);
          // 順位の基準は団体の設定。団体の設定を変えられない人の端末では手元だけ変える（決まりも書かせない）
          if (activeGroupId && 役の決まり.できるか(状態(), '団体の設定'))
            try {
              Promise.resolve(
                Firestore.setDoc(
                  Firestore.doc(Firebaseの器.db, `groups/${activeGroupId}/config`, 'app_settings'),
                  { analysisRankingSettings: { [鍵]: 値 }, lastModified: Firestore.serverTimestamp() },
                  { merge: true }
                )
              ).catch(誤りを控える);
            } catch (誤り) {
              誤りを控える(誤り);
            }
        },
        setHistorySelectedTags: (タグたち) => 書く({ historySelectedTags: タグたち }),
        toggleHistoryTag: (タグ) => {
          書く({ historySelectedTags: 入れ替える(状態().historySelectedTags, タグ) });
        },
        setHistoryTagLogic: (論理) => 書く({ historyTagLogic: 論理 }),
        // タグはほかと同じ決まり（# を付け、同じものは 1 つ。syncRules の cleanUpTagsArray）でそろえる
        setCurrentSessionTags: (タグたち) => 書く({ currentSessionTags: cleanUpTagsArray(タグたち || []) }),
        toggleCurrentSessionTag: (タグ) => {
          書く({
            currentSessionTags: 入れ替える(
              cleanUpTagsArray(状態().currentSessionTags || []),
              normalizeTag(タグ)
            ),
          });
        },
        setTagTemplates: (タグたち) => {
          const 一覧 = Array.from(new Set((タグたち || []).map(normalizeTag).filter(Boolean)));
          目印の候補を置く(一覧, [一覧], 'setTagTemplates');
        },
        addTagTemplate: async (タグ) => {
          const 今の = 状態().tagTemplates || [];
          const 整えた = normalizeTag(タグ);
          if (整えた && !今の.includes(整えた))
            目印の候補を置く(
              [...今の, 整えた],
              [Firestore.arrayUnion(...(既定のタグのまま(今の) ? 今の : []), 整えた)],
              'addTagTemplate'
            );
        },
        removeTagTemplate: async (タグ) => {
          // 定型から消したタグは、いつも付けるタグからも外す
          書く({ いつも付けるタグ: (状態().いつも付けるタグ || []).filter((タグ1つ) => タグ1つ !== タグ) });
          const 今の = 状態().tagTemplates || [];
          const 残り = 今の.filter((タグ1つ) => タグ1つ !== タグ);
          目印の候補を置く(
            残り,
            // 既定のままのときも、残りで丸ごと置き換えない（ほかの端末が足したばかりの候補が消えた。2027-01-01）
            [
              Firestore.arrayRemove(タグ),
              ...(既定のタグのまま(今の) && 残り.length ? [Firestore.arrayUnion(...残り)] : []),
            ],
            'removeTagTemplate'
          );
        },
        /** いつも付けるタグに入れる／外す（この端末だけ。雲へは送らない） */
        いつも付けるタグを入れ替える: (タグ) =>
          書く({
            いつも付けるタグ: 入れ替える(cleanUpTagsArray(状態().いつも付けるタグ || []), normalizeTag(タグ)),
          }),
        /**
         * 保存の窓を開いたときに呼ぶ。この盤面でまだなら、いつも付けるタグを記録のタグの頭に入れる。
         * 1 度入れたら、外しても入れ直さない（盤面を片付ける・保存するまで）。
         * 入れるのは、今もタグの定型文にあるものだけ（11/19：部員の端末でも選ぶようにしたので、団体が定型から
         * 消したタグがその端末に残っても、画面の「保存のしかた」に出ないまま付き続けないように）
         */
        いつものタグを入れる: () => {
          if (状態().いつものタグを入れた) return;
          const 定型 = new Set(cleanUpTagsArray(状態().tagTemplates || []));
          const いつもの = cleanUpTagsArray(状態().いつも付けるタグ || []).filter((タグ) => 定型.has(タグ));
          書く({
            いつものタグを入れた: true,
            ...(いつもの.length
              ? { currentSessionTags: cleanUpTagsArray([...いつもの, ...(状態().currentSessionTags || [])]) }
              : {}),
          });
        },
        setShowAlumniInAnalysis: (値) => 書く({ showAlumniInAnalysis: 値 }),
        setIncludeInStats: (値) => 書く({ includeInStats: 値 }),
        ...盤面の操作(書く, 状態, そのまま書く),
        ...ライブの操作(書く, 状態, そのまま書く),
        ...部員の操作(書く, 状態, そのまま書く),
        ...役の操作(書く, 状態),
        ...記録の操作(書く, 状態, そのまま書く),
        ...掲載の操作(書く, 状態, そのまま書く),
        /**
         * ライブを置く枝の合言葉を用意する。
         *
         * groups/{団体} に置く。そこは所属を確かめてからでないと読めないので
         * （firestore.rules の canAccess）、正しい部員だけが知る。
         * 無ければ作って書くが、2台が同時に作ると後勝ちで食い違う。
         * 書いたあとに必ず読み直して、実際に載っているほうを採る。
         */
        ライブの合言葉を用意する: async () => {
          const { activeGroupId: 団体 } = 状態();
          if (!Firebaseの器.db || !団体) return null;
          const 控え = 状態().ライブの合言葉;
          if (控え && 控え.団体 === 団体 && 秘.枝として使えるか(控え.合言葉)) return 控え.合言葉;
          // 取り寄せは1本にまとめる。3か所から呼ぶので、
          // まとめないと同じ団体に別々の合言葉を書き合ってしまう。
          // まとめてよいのは同じ団体のときだけ。団体を移った直後に前の団体ぶんを
          // 使い回すと、移った先の練習を前の団体の枝へ流してしまう
          if (場.合言葉の取り寄せ && 場.合言葉の取り寄せ.団体 === 団体) return 場.合言葉の取り寄せ.約束;
          const 場所 = Firestore.doc(Firebaseの器.db, `groups/${団体}`);
          const 一度 = async () => {
            const 今 = await Firestore.getDoc(場所);
            const 有 = (今.data() || {}).liveSecret;
            if (秘.枝として使えるか(有)) return 有;
            // 「無い」と決めて作るのは、雲から読んだときだけ。Firestore がまだつながっていないと getDoc は端末の控えで答え、
            // その控えがライブを使う前の古い団体の文書だと、新しく作って merge で書き、つながったあとに雲の合言葉を上書きして
            // ライブが割れた（12/13 の点検。団体の口座の端末。部員の端末は決まりが断る）。控えなら、つながるまで待って試し直す
            if (今.metadata && 今.metadata.fromCache)
              throw Object.assign(new Error('雲からまだ読めません'), { code: 'unavailable' });
            // 今の卒業・退部の人の一覧も一緒に書く（無いと、直後の見直しが作り直しが要ると見て、作ったばかりの合言葉を
            // 作り直し、ちょうど始めたライブが割れることがあった。2026-11-28 src/aikotobaMinaoshi.js）
            const 見 = require('./aikotobaMinaoshi');
            await Firestore.setDoc(
              場所,
              {
                liveSecret: 秘.合言葉を作る(),
                liveSecretOut: 見.書く一覧(見.抜けた人たち(状態().members, 状態().alumni)),
              },
              { merge: true }
            );
            // 読み直す。同時に作られていたら、相手のほうが載っている
            const 後 = await Firestore.getDoc(場所);
            const 決 = (後.data() || {}).liveSecret;
            return 秘.枝として使えるか(決) ? 決 : null;
          };
          const 約束 = (async () => {
            // 起動の直後は Firestore がまだ繋がっておらず、読みが
            // 「client is offline」で失敗する。一度で諦めると、その画面を
            // 開いているあいだライブがまったく使えなくなるので、待って試し直す
            let 待ち = 500;
            for (let 回 = 0; 回 < 6; 回++) {
              try {
                const 決 = await 一度();
                if (決) {
                  // 待っているあいだに団体を移っていたら、この合言葉は返さない。
                  // 返すと、移った先の練習を前の団体の枝へ流してしまう
                  if (状態().activeGroupId !== 団体) return null;
                  書く({ ライブの合言葉: { 団体, 合言葉: 決 } });
                  // 団体の枝に印を置く（期限を置かせない。src/storeShared.js の 団体の枝に印を置く）
                  require('./storeShared').団体の枝に印を置く(決);
                  return 決;
                }
              } catch (誤り) {
                console.warn('[Store] ライブの合言葉を用意できませんでした', 誤り);
              }
              if (状態().activeGroupId !== 団体) return null; // 団体が変わったら追わない
              await new Promise((解く) => setTimeout(解く, 待ち));
              待ち = Math.min(待ち * 2, 8000);
            }
            return null;
          })();
          場.合言葉の取り寄せ = { 団体, 約束 };
          // 片付けるのは自分が置いたものだけ。団体を移って別の取り寄せが
          // 始まっていたら、そちらを消してしまわない
          約束.finally(() => {
            if (場.合言葉の取り寄せ && 場.合言葉の取り寄せ.約束 === 約束) 場.合言葉の取り寄せ = null;
          });
          return 約束;
        },
        // 同意の記録を確かめる。起動のたびに1回だけ呼ぶ。
        // ・記録が無い団体（同意の画面を入れる前から使っている）
        //     運営者が口頭で同意を得ているので、記録だけを静かに補う
        // ・記録はあるが版が古い（文書を改定した）
        //     取り直しが要るので、画面に出すための印を立てる
        // 部員の端末からは団体の帳面を書き換えられないので、何もしない
        同意を確かめる: async () => {
          const { activeGroupId: 団体, activeRole: 役, publicGroupId: 公開ID } = 状態();
          if (役 !== 'group') return;
          const id = (公開ID || 団体 || '').toUpperCase();
          if (!id) return;
          try {
            // 帳面と同意の記録は雲に聞く（getDocFromServer）。getDoc は雲に届かないと端末の控えで答え、控えの古い形を見て、
            // ほかの端末が画面で取った同意を「口頭」の記録で上書きしうった（12/13 の点検）。届かなければ次の起動でまた試す
            // 帳面そのものが無い団体には、何も作らない。
            // 作ると、存在しない団体の同意記録が生まれる
            const 帳面 = await Firestore.getDocFromServer(
              Firestore.doc(Firebaseの器.db, 'group_accounts', id)
            );
            if (!帳面.exists()) return;
            // 同意の記録は private に置く。誰でも読める場所に置くと、
            // 団体IDを知る者に「いつ・どうやって同意を得たか」まで見える
            const 場所 = Firestore.doc(Firebaseの器.db, 'group_accounts', id, 'private', 'consent');
            const 中身 = await Firestore.getDocFromServer(場所);
            const 法 = require('./legalDocs');
            // 記録が無いのが、画面を入れる前からの団体。静かに補う
            const 版 = 中身.exists() ? (中身.data() || {}).同意の版 : undefined;
            if (!版) {
              await Firestore.setDoc(場所, 法.口頭での同意の記録(), { merge: true });
              return;
            }
            // 口頭で同意を得ている移りは、画面で求め直さず記録だけ進める。
            // どの移りが済んでいるかは legalDocs.js の 口頭で済んでいる移り に書く
            if (法.口頭で済んでいるか(版)) {
              await Firestore.setDoc(
                場所,
                法.口頭での同意の記録(`口頭（${法.同意の版} 版の内容を説明のうえ同意。前の記録は ${版}）`),
                { merge: true }
              );
              return;
            }
            if (法.同意を取り直すか(版) && 状態().activeGroupId === 団体) 書く({ 同意の確認が要る: true });
          } catch (誤り) {
            // 確かめられなくても、使えなくする話ではない。次に入ったときにまた試す
            console.warn('[Store] 同意の確認に失敗:', 誤り);
          }
        },
        // 同意してもらえた。記録して印を下ろす
        同意を記録する: async () => {
          const { activeGroupId: 団体, activeRole: 役, publicGroupId: 公開ID } = 状態();
          書く({ 同意の確認が要る: false });
          if (役 !== 'group') return;
          const id = (公開ID || 団体 || '').toUpperCase();
          if (!id) return;
          try {
            const 場所 = Firestore.doc(Firebaseの器.db, 'group_accounts', id, 'private', 'consent');
            await Firestore.setDoc(場所, require('./legalDocs').同意の記録(), { merge: true });
          } catch (誤り) {
            // 書けなかったときは印を立て直す。次の起動でまた聞く
            console.warn('[Store] 同意の記録に失敗:', 誤り);
            if (状態().activeGroupId === 団体) 書く({ 同意の確認が要る: true });
          }
        },
        // あとにする。記録は残さないので、次の起動でまた出る
        同意をあとにする: () => 書く({ 同意の確認が要る: false }),
        verifyGroupPassword: async (合言葉) => {
          const { activeUserEmail, activeGroupId, publicGroupId } = 状態();
          let 宛先 = activeUserEmail || Firebaseの器.auth.currentUser?.email;
          if (!宛先 && (activeGroupId || publicGroupId)) {
            console.log('[Store] Fetching group email for password verification...');
            const 団体ID = publicGroupId || activeGroupId;
            try {
              const 帳面の場所 = Firestore.doc(Firebaseの器.db, 'group_accounts', 団体ID.toUpperCase());
              const 帳面 = await Firestore.getDoc(帳面の場所);
              if (帳面.exists()) {
                宛先 = 帳面.data().email;
              }
            } catch (誤り) {
              console.error('[Store] Failed to fetch group email:', 誤り);
            }
          }
          if (!宛先) {
            console.warn('[Store] verifyGroupPassword: No email found to verify.');
            return false;
          }
          try {
            // 同じ口座で入っているときは、入り直さずに確かめる（reauthenticate）。入り直すと Firestore が流しっぱなしの
            // 道を張り直し、Playwright の WebKit ではそのあと返事が届かなくなった（団体のパスワードを確かめる窓が止まる。
            // 2026-11-08）。違う口座・口座が無いときだけ、前のとおり入る
            // 入り直すとログインの時刻（auth_time）が変わり、中継の「管理者」の印（端末ごと。11/19 本人）は
            // この端末でも効かなくなる。画面の管理者モードも切る（合言葉を入れ直してもらう）
            const 管理者モードを切る = () => {
              if (状態().isAdminMode) 状態().setAdminMode(false);
            };
            const 今の人 = Firebaseの器.auth.currentUser;
            if (今の人 && String(今の人.email || '').toLowerCase() === String(宛先).toLowerCase()) {
              await FirebaseAuth.reauthenticateWithCredential(
                今の人,
                FirebaseAuth.EmailAuthProvider.credential(宛先, 合言葉)
              );
              管理者モードを切る();
              return true;
            }
            await FirebaseAuth.signInWithEmailAndPassword(Firebaseの器.auth, 宛先, 合言葉);
            管理者モードを切る();
            return true;
          } catch (誤り) {
            console.error('[Store] verifyGroupPassword error:', 誤り);
            // パスワード違いのほか（電波・続けて間違えた）は、違うと言わずにわけを出す
            const 符号 = String((誤り && 誤り.code) || '');
            if (符号.includes('network-request-failed'))
              throw new Error('確認できませんでした。電波の良い場所でもう一度お試しください', {
                cause: 誤り,
              });
            if (符号.includes('too-many-requests'))
              throw new Error('続けて間違えたため、少しのあいだ確認できません。時間を置いてお試しください', {
                cause: 誤り,
              });
            // 違うと言い切れるのは、この符号だけ。枠切れ（quota-exceeded）などを「違う」と言っていた（2027-01-02）
            if (/wrong-password|invalid-credential|invalid-login/.test(符号)) return false;
            throw new Error('いまは確認できませんでした。時間を置いてお試しください', { cause: 誤り });
          }
        },
        /**
         * 団体のパスワードを変える（設定。2026-11-26 U1。窓は src/GroupPasswordModal.js）。今のパスワードで確かめてから
         * 変える。誤りは Firebase の code のまま投げる（窓が src/groupPassword.js の 誤りの訳 で欄に振り分ける）。
         * 変えると Firebase がほかの端末のログインを切る。入り直すとログインの時刻が変わるので、管理者モードも切る
         *（verifyGroupPassword と同じ。中継の「管理者」の印はこの端末でも効かなくなる）
         */
        changeGroupPassword: async (今の, 新しい) => {
          const 今の人 = Firebaseの器.auth && Firebaseの器.auth.currentUser;
          if (!今の人 || 今の人.isAnonymous || !今の人.email || 状態().activeRole !== 'group') {
            throw new Error('団体アカウントでログインしてから変えてください');
          }
          await FirebaseAuth.reauthenticateWithCredential(
            今の人,
            FirebaseAuth.EmailAuthProvider.credential(今の人.email, 今の)
          );
          await FirebaseAuth.updatePassword(今の人, 新しい);
          // 管理者モードは変えられたあとに切る（入り直しでログインの時刻が変わり、中継の「管理者」の印はもう効かない）。
          // 先に切ると、電波が悪くて変えられなかったときも管理者モードだけ切れた（11/27 の点検）
          if (状態().isAdminMode) 状態().setAdminMode(false);
        },
        /**
         * 管理者モードを入れる・切る。期限（中継の「管理者」の印の終わり。src/kanriAikotoba.js）があれば、
         * その時刻に画面の管理者モードも切る（印が切れたあとに消そうとして、決まりに断られないように）
         */
        setAdminMode: (値, 期限) => {
          clearTimeout(管理者の時計);
          管理者の時計 = null;
          if (値 && Number.isFinite(期限)) {
            管理者の時計 = setTimeout(() => 状態().setAdminMode(false), Math.max(0, 期限 - Date.now()));
          }
          書く({
            isAdminMode: 値,
            isAdminModePending: false,
            管理者の期限: 値 && Number.isFinite(期限) ? 期限 : null,
          });
          // 運営の役の個人ログイン（2026-11-19）：管理者モードのあいだだけ個人IDの表を持つ（切ったら捨てる。控えにも残さない）
          if (状態().activeRole === 'member') {
            if (値) 状態().個人IDの表を読む();
            else 書く({ 個人IDの表: {} });
          }
        },
        /**
         * 団体アカウントを消す（設定 → アカウント → アカウントを削除する）。
         * 団体アカウントで入っていて、管理者モードで、ライブ中でないときだけ。
         * 中身は src/accountDeletion.js。返り値は { ok, 訳 }。ok なら呼ぶ側で
         * setAuth(null) して入口へ戻す
         */
        deleteGroupAccount: async (合言葉, 進み) => {
          const {
            activeGroupId: 団体ID,
            activeRole: 役,
            isAdminMode: 管理者,
            isLiveActive: ライブ中,
            activeUserEmail: 控えの宛先,
          } = 状態();
          if (役 !== 'group' || !団体ID)
            return { ok: false, 訳: '団体アカウントで入っているときだけ削除できます' };
          if (!管理者) return { ok: false, 訳: '管理者モードをオンにしてください' };
          if (ライブ中) return { ok: false, 訳: 'ライブ記録中は削除できません。先にライブを止めてください' };
          if (!合言葉) return { ok: false, 訳: 'パスワードを入力してください' };
          let 宛先 = 控えの宛先 || Firebaseの器.auth.currentUser?.email;
          if (!宛先) {
            try {
              const 帳面 = await Firestore.getDoc(Firestore.doc(Firebaseの器.db, 'group_accounts', 団体ID));
              if (帳面.exists()) {
                宛先 = 帳面.data().email;
              }
            } catch (誤り) {
              console.error('[Store] deleteGroupAccount: email lookup failed', 誤り);
            }
          }
          if (!宛先) return { ok: false, 訳: 'メールアドレスが分かりません' };
          // 雲の見張りと定時の同期は、パスワードが通ってから止める（ログアウトの支度と同じ止め方）。前は確かめる前に止めていて、
          // 打ち間違えて断られると止まったまま戻らず、開き直すまで同期もほかの端末の変更の受け取りも止まっていた（2026-12-11）
          let 止めた = null;
          const 見張りを止める = () => {
            止めた = { 定時: !!状態().syncIntervalId };
            状態().出る支度をする();
          };
          // 止めたあとで削除が途中で失敗したら、付け直す（団体はまだ残っている）
          const 見張りを戻す = () => {
            if (!止めた || 状態().activeGroupId !== 団体ID) return;
            書く({ 出ている途中: false });
            const 付ける = [
              'listenToConfig',
              'listenToSessions',
              'listenToMembers',
              'listenToAlumni',
              'listenToTrash',
            ];
            if (止めた.定時) 付ける.push('startPeriodicSync');
            for (const 名 of 付ける)
              Promise.resolve()
                .then(() => 状態()[名]())
                .catch((誤り) => console.warn('[Store] 削除の失敗のあと付け直せませんでした', 名, 誤り));
          };
          try {
            const 結果 = await 消去.団体を消す(
              { db: Firebaseの器.db, a: Firestore, auth: Firebaseの器.auth, o: FirebaseAuth },
              { 団体ID, email: 宛先, 合言葉, 進み, 本人確認のあと: 見張りを止める }
            );
            require('./kaisu').届いたと伝える('団体の削除');
            return { ok: true, 件数: 結果.件数 };
          } catch (誤り) {
            見張りを戻す();
            console.error('[Store] deleteGroupAccount failed:', 誤り);
            // 本人確認が済んだあとの失敗は、途中まで消えていることがある。便りで気づけるようにする（12/31）
            if (止めた) require('./errorReporter').不具合を送る('団体の削除', 誤り);
            const 符号 = String((誤り && 誤り.code) || '');
            const 訳 = /wrong-password|invalid-credential|invalid-login/.test(符号)
              ? 'パスワードが正しくありません'
              : /permission-denied/.test(符号)
                ? // 前は「（決まりが古いままかもしれません）」と開発者向けの言葉だった（11/20 の別の AI の点検）。
                  // 断られるのは、古い版のアプリが新しい決まりに当たったときが多い。読み込み直すと最新の版になる
                  '削除できませんでした（権限がありません）。アプリを読み込み直してから、もう一度お試しください'
                : /network|unavailable/.test(符号)
                  ? '通信エラーが発生しました。電波の良い場所でもう一度お試しください'
                  : '削除に失敗しました: ' + String((誤り && 誤り.message) || 誤り);
            return { ok: false, 訳 };
          }
        },
        updateGroupName: async (名前) => {
          const { activeGroupId } = 状態();
          if (activeGroupId) {
            書く({ activeGroupName: 名前 });
            try {
              await Firestore.setDoc(
                Firestore.doc(Firebaseの器.db, 'groups', activeGroupId),
                { groupName: 名前 },
                { merge: true }
              );
            } catch (誤り) {
              console.error('[Store] updateGroupName error:', 誤り);
            }
          }
        },
        // 学年まわりの団体の設定を書く（進級の確認・期を使う・団体の種類）。
        // 古い版のアプリの自動進級（autoPromotionEnabled）はいつも切って書く（src/gakunen.js の 設定を書き足すか）
        学年の設定を書く: async (変更) => {
          const { activeGroupId } = 状態();
          if (!activeGroupId) return;
          書く(変更);
          try {
            await Firestore.setDoc(
              Firestore.doc(Firebaseの器.db, `groups/${activeGroupId}/config`, 'app_settings'),
              Object.assign({}, 変更, {
                autoPromotionEnabled: false,
                lastModified: Firestore.serverTimestamp(),
              }),
              { merge: true }
            );
          } catch (誤り) {
            console.error('[Store] 学年の設定を書けませんでした:', 誤り);
            不具合を控える('学年の設定', 誤り);
          }
        },
        setPromotionCheck: (入れる) => 状態().学年の設定を書く({ promotionCheck: !!入れる }),
        /**
         * 区分（divisions）・自分で決める学年（customGrades）の並びを 1 つ変える。手元はすぐ変え、雲へは「何をしたか」を
         * 送り待ちに積んで送る（丸ごと送ると、2 台で同時に変えたときに先の分が消える。src/narabiNoOkuri.js）。
         * 断るとき（空・同じ名前）は画面へ出す文を、変えたら null を返す
         */
        並びを変える: (欄, 操作) => {
          const 今 = 状態();
          const 結果 = 並.当てる(欄, 今[欄], 操作);
          if (結果.誤り) return 結果.誤り;
          if (!今.activeGroupId || !結果.変わった) return null;
          const 鍵 = 結果.鍵 === undefined ? 操作.鍵 : 結果.鍵;
          const 積む = Object.assign({}, 操作, { 鍵, 欄, 団体: 今.activeGroupId, 印: generateUUID() });
          書く({ [欄]: 結果.一覧, 並びの送り待ち: [...(今.並びの送り待ち || []), 積む] });
          状態().並びの操作を送る();
          return null;
        },
        /**
         * 送り待ちの並びの操作を、雲の今の並びに当てて送る。取引（runTransaction）で読んで書くので、ほかの端末の変更は消えない。
         * 届かなければ送り待ちに残し、次のきっかけ（変えたとき・同期のとき・開いたとき・つながったとき）でまた送る
         */
        並びの操作を送る: async () => {
          if (場.並びを送っている) return;
          場.並びを送っている = true;
          try {
            for (;;) {
              const 団体 = 状態().activeGroupId;
              const 待ち = 並.この団体の(状態().並びの送り待ち, 団体);
              if (!待ち.length || 状態().isNetworkOnline === false) return;
              if (!役の決まり.できるか(状態(), '団体の設定') || !(await waitForDb())) return;
              const 設定の場所 = Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'app_settings');
              const 送った = new Set(待ち.map((操作) => 操作.印));
              let 出;
              try {
                出 = await Firestore.runTransaction(Firebaseの器.db, async (取引) => {
                  const 帳面 = await 取引.get(設定の場所);
                  const 当てた = 並.まとめて当てる(帳面.exists() ? 帳面.data() : {}, 待ち);
                  if (Object.keys(当てた.変わった).length)
                    取引.set(
                      設定の場所,
                      Object.assign({}, 当てた.変わった, {
                        autoPromotionEnabled: false,
                        lastModified: Firestore.serverTimestamp(),
                      }),
                      { merge: true }
                    );
                  return 当てた;
                });
              } catch (誤り) {
                console.error('[Store] 区分・学年の並びを送れませんでした:', 誤り);
                const 断られた = /permission-denied|invalid-argument/.test(String((誤り && 誤り.code) || ''));
                // ログインが外れているだけなら残し、入り直したら送る
                const 外れている = Firebaseの器.auth && !Firebaseの器.auth.currentUser;
                if (!断られた || 外れている || 状態().activeGroupId !== 団体)
                  return void 送り直しを頼む(状態, 誤り);
                不具合を控える('学年の設定', 誤り);
                出 = null;
              }
              let 雲の並び = 出 && 出.並び;
              if (!雲の並び)
                try {
                  // 断られたので、手元だけ変わったままにせず、雲の並びに戻す
                  const 帳面 = await Firestore.getDoc(設定の場所);
                  雲の並び = 並.まとめて当てる(帳面.exists() ? 帳面.data() : {}, []).並び;
                } catch {
                  /* 読めなければ、次に雲から届いたときに戻る */
                }
              書く((今) => {
                const 残り = 並.鍵を付け替える(
                  (今.並びの送り待ち || []).filter((操作) => !送った.has(操作.印)),
                  団体,
                  出 ? 出.付け替え : {}
                );
                return Object.assign(
                  { 並びの送り待ち: 残り },
                  雲の並び && 今.activeGroupId === 団体 ? 並.重ねる(雲の並び, 残り, 団体) : null
                );
              });
            }
          } finally {
            場.並びを送っている = false;
          }
        },
        /** 雲から届いた団体の設定を読む。まだ送れていない並びの操作は重ねる（押した結果が一瞬戻って見えない） */
        設定を読む: (設定) => 並.重ねる(学.設定から読む(設定), 状態().並びの送り待ち, 状態().activeGroupId),
        // 区分（src/kubun.js）。消しても部員の divisionIds は書き換えない（今の一覧に無い id は無いものとして読む）
        区分を足す: (名前) => 状態().並びを変える('divisions', { 種: '足す', 鍵: generateUUID(), 名前 }),
        区分の名前を直す: (id, 名前) => 状態().並びを変える('divisions', { 種: '直す', 鍵: id, 名前 }),
        区分を消す: (id) => 状態().並びを変える('divisions', { 種: '消す', 鍵: id }),
        区分を動かす: (id, 向き) => 状態().並びを変える('divisions', { 種: '動かす', 鍵: id, 向き }),
        // 自分で決める学年（値は学年ごとに持ち、名前を直しても並べ替えても変えない。足すときの値は当てるときに決まる）
        学年を足す: (名前) => 状態().並びを変える('customGrades', { 種: '足す', 名前 }),
        学年の名前を直す: (値, 名前) => 状態().並びを変える('customGrades', { 種: '直す', 鍵: 値, 名前 }),
        学年を動かす: (値, 向き) => 状態().並びを変える('customGrades', { 種: '動かす', 鍵: 値, 向き }),
        // 消した学年の人は「その他」にする（画面で確かめてから呼ぶ）
        学年を消す: (値) => {
          状態().並びを変える('customGrades', { 種: '消す', 鍵: 値 });
          (状態().members || [])
            .filter((部員) => 学.現役か(部員) && 値 === 学.学年の値(部員))
            .forEach((部員) => 状態().updateMember(部員.id, { grade: 0 }));
        },
        setCustomGraduate: (卒業する) => 状態().学年の設定を書く({ customGraduate: !!卒業する }),
        setCustomWording: (呼び方) =>
          状態().学年の設定を書く({ customWording: 呼び方 === 'club' ? 'club' : 'school' }),
        setYearStartMonth: (月) => 状態().学年の設定を書く({ yearStartMonth: Number(月) || 4 }),
        setUseTerm: (使う) => 状態().学年の設定を書く({ useTerm: !!使う }),
        /**
         * 団体の種類を変える。新しい種類に無い学年の人（6 年制から高校へ変えたときの 4〜6 年など）は「その他」にする
         * （画面で確かめてから呼ぶ）。返すのは「その他」にした人数。
         * 学年の無い団体（社会人の会・道場）にするときは学年を書き換えない（出さないだけ。学校に戻せば元の学年が出る）
         */
        setGroupType: async (種類) => {
          const 決まり = 学.決まりを作る(種類);
          const はみ出す人 = 学.学年がはみ出す人(状態().members, 決まり);
          // 雲の返事は待たない。電波が無いと返事が来ず、下の「その他」にするところまで進まない（12/31）
          状態().学年の設定を書く({ groupType: 決まり.種類 });
          はみ出す人.forEach((部員) => 状態().updateMember(部員.id, { grade: 0 }));
          return はみ出す人.length;
        },
        進級の窓を後にする: () => 書く({ 進級の窓を閉じた: true }),
        setHistoryViewMode: (値) => 書く({ historyViewMode: 値 }),
        setSelectedHistorySessionId: (値) => 書く({ selectedHistorySessionId: 値 }),
        setViewScale: (値) =>
          書く({ viewScale: Math.max(0.25, Math.min(2, 値)), 表示の大きさを決めた: true }),
        setIsLiveActive: (入れる) => {
          書く({ isLiveActive: 入れる });
          if (入れる) {
            const 名前 = 状態().liveSessionName || 'live-current';
            const 射手たち = 状態().archers || [];
            const 枝 = ライブの枝();
            if (Firebaseの器.rtdb && 枝)
              RTDB.set(
                RTDB.ref(Firebaseの器.rtdb, `live_sessions/${枝}/${名前}/state`),
                JSON.parse(
                  JSON.stringify({
                    archers: Array.isArray(射手たち) ? 射手たち : [],
                    shotsPerRound: 状態().shotsPerRound,
                    timestamp: Date.now(),
                  })
                )
              ).catch((誤り) => console.error('Live Sync Error:', 誤り));
          }
        },
        /**
         * 学年まわりの団体の設定を読み、進級を待っているかを決める（同期の初めに 1 度）。
         * 4 月 1 日を過ぎ、その年の進級がまだなら 進級待ちの年 を置く。団体ログインの画面が進級の窓を出す。
         * 前の版のように全員を自動で進級させることはしない（docs/plans/group-types-and-grades.md）
         * 雲に届かず端末の控えから答えたときは、読めなかったときと同じく何も決めない（12/13 の点検）
         */
        checkAndAutoIncrementGrades: async () => {
          const { activeGroupId: 団体 } = 状態();
          if (!団体) return;
          const 今日 = new Date();
          let 設定 = null;
          try {
            const 設定の帳面 = await Firestore.getDoc(
              Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'app_settings')
            );
            // getDoc は雲に届かないと端末の控えで答える。控えが古い（進級した年や段 1 の項目が無い）と、下で
            // 「進級した年が無い」と決めて今年を書き（その年の進級の窓が出なくなる）、項目の書き足しで
            // ほかの端末が切った進級の確認を入れ直した。手元の値は前に雲から読んだものなので、そのまま使う
            if (設定の帳面.metadata && 設定の帳面.metadata.fromCache) return;
            // 読んでいる間に別の団体へ入り直した。前の団体の設定を書かない（2026-12-31）
            if (状態().activeGroupId !== 団体) return;
            if (設定の帳面.exists()) {
              設定 = 設定の帳面.data();
              const 取り込む = 状態().設定を読む(設定);
              if (typeof 設定.currentFreshmanTerm === 'number') {
                取り込む.currentFreshmanTerm = 設定.currentFreshmanTerm;
              }
              if (Array.isArray(設定.tagTemplates)) {
                取り込む.tagTemplates = 設定.tagTemplates;
              }
              if (typeof 設定.lastPromotionYear === 'number') {
                取り込む.lastPromotionYear = 設定.lastPromotionYear;
              }
              書く(取り込む);
            }
          } catch (誤り) {
            console.error('[進級] 団体の設定を読めませんでした:', 誤り);
            return;
          }
          // 段 1 より前の団体には 進級の確認・期を使う を書き足し、古い版のアプリの自動進級を止める。
          // 部員の端末からは書かない（団体ログインのときだけ）。送信の完了は待たない（下の理由と同じ）
          if (役の決まり.できるか(状態(), '団体の設定') && 学.設定を書き足すか(設定)) {
            const 読んだ = 学.設定から読む(設定);
            Firestore.setDoc(
              Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'app_settings'),
              { promotionCheck: 読んだ.promotionCheck, useTerm: 読んだ.useTerm, autoPromotionEnabled: false },
              { merge: true }
            ).catch((誤り) => console.error('[進級] 設定を書き足せませんでした:', 誤り));
          }
          if (!設定 || typeof 設定.lastPromotionYear !== 'number') {
            // 進級した年が無い団体（作ったばかり）は、今年の分を済んだことにして書き留めるだけ
            const 基準 = 学.年度(今日);
            console.log(`[進級] 進級した年が無いので ${基準} 年を書き留めます（進級はしない）`);
            書く({ lastPromotionYear: 基準, 進級待ちの年: null });
            // 送信の完了は待たない。この関数は syncSessions の先頭で待たれて
            // いるため、通信できないときにここで止まると同期そのものが動かなく
            // なる。手元の値は先に入れてあり、送信は待ち行列に任せる。
            // 団体の設定を変えられない人の端末からは書かない（決まりも書かせない）
            if (役の決まり.できるか(状態(), '団体の設定')) {
              Firestore.setDoc(
                Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'app_settings'),
                { lastPromotionYear: 基準, lastModified: Firestore.serverTimestamp() },
                { merge: true }
              ).catch((誤り) => {
                console.error('[進級] 進級した年を書き留められませんでした:', 誤り);
              });
            }
            return;
          }
          書く({
            進級待ちの年:
              // 検査の口で開いた年（下の __進級の窓を開く）は、同期のたびの確かめで消さない
              場.検査の進級待ちの年 || 学.進級待ちの年(今日, 状態().lastPromotionYear, 状態().promotionCheck),
          });
        },
        ...同期の操作(書く, 状態, そのまま書く),

        /**
         * 進級の窓の「進級する」。全員を 1 つ上げ、最後の学年は卒業にする（src/gakunen.js の 進級の変更）。
         * 選んだ人 … 部員の id → '残す'（上げない・卒業しない）か '院へ'（院生もいる部の 4 年 → M1）。
         * id の並び（配列）を渡したときは、みな '残す'（段 1 の形）。
         * 書く前に雲で今年の進級が済んでいないかを確かめる（ほかの端末で先に押されていたら何もしない）。
         * 書くときは 1 つの取引（runTransaction）で設定をもう一度確かめ、全員の学年と「済んだ」の印をまとめて書く。
         * 前は 400 件ずつ分けて書き、途中で失敗してやり直すと先に書けた人が 2 学年上がった。設定を読んでから名簿を読むまでに
         * ほかの端末が進級を済ませたときも 2 学年上がった（2026-12-30）。1 回に書ける数の上限（500 件）は 2023 年に無くなった
         * 設定も名簿も雲に聞く（getDocFromServer・getDocsFromServer）。getDoc・getDocs は雲に届かないと端末の控えで答え、
         * ほかの端末で済んだばかりの進級を見落として、もう一度上げうった（12/13 の点検。電波の札がつながっていても、
         * Firestore がまだつながり直していないことがある）
         * 返すのは { 済んだ: true, 人数 }・{ 済んでいた: true }・{ 誤り: 画面に出す文 } のどれか
         */
        進級する: async (残す人) => {
          const { activeGroupId: 団体, isNetworkOnline } = 状態();
          if (!団体) return { 誤り: '団体に入っていません。' };
          if (!isNetworkOnline) return { 誤り: '電波のある場所で、もう一度押してください。' };
          const 今 = Date.now();
          // 進級した年は年度で書く（進級待ちの年と同じ数え方）。暦の年で書くと、1〜3 月に前の年度の進級を
          // 済ませたとき「次の年に済んだ」となり、その年度の始まりの進級の窓が出なかった
          const 今年 = 学.年度();
          // 進級する前の年度（2027 年 4 月の進級なら 2026）。卒業した人の leftYear に書く
          const 前の年度 = 今年 - 1;
          const 設定の道 = Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'app_settings');
          let 設定;
          let 雲の部員 = [];
          try {
            const 設定の帳面 = await Firestore.getDocFromServer(設定の道);
            設定 = 設定の帳面.exists() ? 設定の帳面.data() : {};
            if (設定.lastPromotionYear && 設定.lastPromotionYear >= 今年) {
              console.log(`[進級] ${今年} 年の進級はほかの端末で済んでいました`);
              if (状態().activeGroupId === 団体)
                書く({ lastPromotionYear: 設定.lastPromotionYear, 進級待ちの年: null });
              return { 済んでいた: true };
            }
            const 返り = await Firestore.getDocsFromServer(
              Firestore.collection(Firebaseの器.db, `groups/${団体}/members`)
            );
            返り.forEach((文書) => 雲の部員.push(Object.assign({}, 文書.data(), { id: 文書.id })));
          } catch (誤り) {
            console.error('[進級] 雲から読めませんでした:', 誤り);
            不具合を控える('進級の読み込み', 誤り);
            return { 誤り: 'クラウドから名簿を読めませんでした。時間をおいて、もう一度押してください。' };
          }
          const 選び = Array.isArray(残す人)
            ? new Map(残す人.map((id) => [id, '残す']))
            : new Map(Object.entries(残す人 || {}));
          const 変更たち = [];
          雲の部員.forEach((部員) => {
            const 変更 = 学.進級の変更(部員, 選び.get(部員.id) || null, 前の年度);
            if (変更) 変更たち.push({ id: 部員.id, 変更 });
          });
          // 運営の役の人を卒業にできるのは、団体アカウントと運営の役の人だけ（2026-12-03 本人。決まりも断る）。
          // 書く前に見て、分かる言葉で止める
          if (
            変更たち.some(
              ({ id, 変更 }) =>
                変更.enrollment &&
                変更.enrollment !== 学.在籍.在籍 &&
                !役の決まり.名簿から外せるか(状態(), id)
            )
          )
            return {
              誤り: '運営の役の人が卒業します。進級は、団体アカウントか運営の役の人が行ってください。',
            };
          let 期を使う = false;
          let 次の期 = 0;
          try {
            const 先に済んだ年 = await Firestore.runTransaction(Firebaseの器.db, async (取引) => {
              // 名簿を読んだあとの設定。ほかの端末が先に済ませていたら書かない（書く直前に済んだら、取引が読み直す）
              const 帳面 = await 取引.get(設定の道);
              const 今の設定 = 帳面.exists() ? 帳面.data() : {};
              if (今の設定.lastPromotionYear && 今の設定.lastPromotionYear >= 今年)
                return 今の設定.lastPromotionYear;
              // 期は使う団体だけ進める（使わない団体の値を動かすと、使っているように見える）
              期を使う = 学.設定から読む(今の設定).useTerm;
              次の期 = (Number(今の設定.currentFreshmanTerm) || 状態().currentFreshmanTerm || 0) + 1;
              変更たち.forEach(({ id, 変更 }) =>
                取引.set(
                  Firestore.doc(Firebaseの器.db, `groups/${団体}/members`, id),
                  Object.assign({}, 変更, { lastModified: Firestore.serverTimestamp() }),
                  { merge: true }
                )
              );
              取引.set(
                設定の道,
                Object.assign(
                  {
                    lastPromotionYear: 今年,
                    autoPromotionEnabled: false,
                    lastModified: Firestore.serverTimestamp(),
                  },
                  期を使う ? { currentFreshmanTerm: 次の期 } : {}
                ),
                { merge: true }
              );
              return null;
            });
            if (先に済んだ年) {
              console.log(`[進級] ${今年} 年の進級はほかの端末で済んでいました`);
              if (状態().activeGroupId === 団体)
                書く({ lastPromotionYear: 先に済んだ年, 進級待ちの年: null });
              return { 済んでいた: true };
            }
          } catch (誤り) {
            console.error('[進級] 雲へ書けませんでした:', 誤り);
            不具合を控える('進級の書き込み', 誤り);
            return { 誤り: 'クラウドに保存できませんでした。時間をおいて、もう一度押してください。' };
          }
          // 書いている間に別の団体へ入り直した。雲には書けているので、手元には書かない
          if (状態().activeGroupId !== 団体) return { 済んだ: true, 人数: 変更たち.length };
          const 変更の表 = new Map(変更たち.map(({ id, 変更 }) => [id, 変更]));
          書く({
            members: (状態().members || []).map((部員) =>
              変更の表.has(部員.id)
                ? Object.assign({}, 部員, 変更の表.get(部員.id), { lastModified: 今, syncStatus: '同期済み' })
                : 部員
            ),
            ...(期を使う ? { currentFreshmanTerm: 次の期 } : {}),
            lastPromotionYear: 今年,
            進級待ちの年: null,
            lastLocalChange: 今,
          });
          console.log(`[進級] ${今年} 年の進級を済ませました（${変更たち.length} 人）`);
          // 卒業にした人がいれば、ライブの合言葉を作り直す（2026-11-26 本人。名簿は上で雲へ書き終えている）
          if (変更たち.some(({ 変更 }) => 変更.enrollment === 学.在籍.卒業))
            状態().ライブの合言葉を作り直す();
          return { 済んだ: true, 人数: 変更たち.length };
        },
        // 電波が無くても送り待ちに積む（上の setAnalysisRankingSetting と同じ。2026-12-30）。届くまで待つので、
        // 呼ぶ側はこの約束を待たない
        updateCurrentFreshmanTerm: async (期) => {
          const { activeGroupId } = 状態();
          書く({ currentFreshmanTerm: 期, lastLocalChange: Date.now() });
          if (activeGroupId)
            try {
              // 期だけ送る。前は端末に残っているタグの候補と「進級した年」も一緒に送っていて、写しの古い端末
              //（ほかの端末で進級した直後・電波が無く送るのが遅れた）が期を直すと、雲の進級した年が去年に戻り、
              // 進級の窓がまた出て、押すともう一度進級できた（12/12 の点検で再現）
              await Firestore.setDoc(
                Firestore.doc(Firebaseの器.db, `groups/${activeGroupId}/config`, 'app_settings'),
                { currentFreshmanTerm: 期, lastModified: Firestore.serverTimestamp() },
                { merge: true }
              );
              書く({ syncStatus: '同期済み', lastSyncTime: Date.now() });
            } catch (誤り) {
              console.error('Update Term Sync Error:', 誤り);
              不具合を控える('期の更新', 誤り);
              書く({ syncStatus: '同期エラー' });
            }
        },
        resetCurrentSession: (相手にも知らせる = true) => {
          if (状態().書き換えを止めるか()) return;
          // 履歴の記録を直しているあいだは、盤面だけを空にする（取り消しで戻せる）。いつもの片付けをすると取り消せなくなり、
          // よけてある今の記録のタグまで消えた（2027-01-02）
          if (状態().履歴の編集) {
            const { archers, shotsPerRound, historyStack } = 状態();
            if (archers.length)
              書く({
                archers: [],
                historyStack: [...historyStack, 一手の控え(archers, shotsPerRound)],
                redoStack: [],
                lastLocalChange: Date.now(),
              });
            return;
          }
          const 今 = Date.now();
          // 片付けるとサーバーの marks_by_id も空になるので、控えも捨てる。
          // 残すと「前と同じだから送らなくてよい」と誤って判断する。片付けた
          // あと同じ記録を読み込み直すと、○×が片付ける前と一字一句同じに
          // なり、その送信が丸ごと飛ばされて相手の画面に出ない。
          // 知らせを受け取った側（相手にも知らせる が偽）も、サーバーは同じく空なので捨てる
          載っている印を捨てる();
          書く({
            archers: [],
            historyStack: [],
            redoStack: [],
            currentSessionTags: [],
            いつものタグを入れた: false,
            lastLocalChange: 今,
            lastResetHandled: 相手にも知らせる ? 今 : 状態().lastResetHandled,
            // 盤面を捨てたので、遡れる手も捨てる。ライブ中でないときに
            // historyStack を空にするのと同じ扱い。残すと、リセットしたあとの
            // 取り消しで、消したはずの盤面が戻ってくる
            historySharedLen: 0,
            historySharedMax: 0,
          });
          const { isLiveActive, liveSessionName } = 状態();
          const 枝 = ライブの枝();
          if (相手にも知らせる && isLiveActive && liveSessionName && Firebaseの器.rtdb && 枝) {
            const 盤面の場所 = RTDB.ref(Firebaseの器.rtdb, `live_sessions/${枝}/${liveSessionName}/state`);
            const 空の中身 = {
              archers: [],
              空の盤面: true,
              marks_by_id: {},
              archer_timestamps: {},
              reset_at: 今,
              timestamp: 今,
              updated_at: RTDB.serverTimestamp(),
              // 共有履歴の目印も全員ぶん戻す
              history_len: 0,
              history_max: 0,
            };
            RTDB.update(盤面の場所, 空の中身).catch((誤り) => console.error('Reset Live Sync Error:', 誤り));
            // 見るだけのリンクの人の画面も空にする（前は、誰かが次に列を足すまで片付ける前の盤面が残った。2026-12-31）
            写しへも流す(liveSessionName, 空の中身);
            書く({ lastPushedTimestamp: 今 });
          }
        },
        recoverPassword: async (メール) => {
          if (!状態().isNetworkOnline) return { success: false, error: 'オフラインのため実行できません' };
          try {
            await FirebaseAuth.sendPasswordResetEmail(Firebaseの器.auth, メール);
            // 住所そのものは出さない。部活の共用端末では、次に使う人が
            // 開発者ツールで読める（復旧用の住所なので、知られたくない）
            console.log('[Store] パスワード再設定のメールを送りました');
            return { success: true };
          } catch (誤り) {
            console.error('Password Recovery Error:', 誤り);
            return { success: false, error: 誤り.message || 'パスワードリセットメールの送信に失敗しました' };
          }
        },
        listenToConfig: async () => {
          const { activeGroupId: 団体 } = 状態();
          if (!団体) return;
          /**
           * 団体の文書のライブの合言葉と、運営者の印（ライブの停止・この団体だけへのお知らせ）を受ける
           * （2026-11-26。卒業・退部・削除にしたら作り直す）。
           * 作り直されていたら、端末の控えを新しい合言葉に替える（このあと始めるライブは新しい枝。今入っているライブは
           * いまのライブの枝 で続く）。作り直し待ち（ライブの途中だった）なら、メンバーを管理できる端末が作り直す
           */
          const 団体の文書を受ける = (この団体, 団体の中身) => {
            if (状態().activeGroupId !== この団体) return;
            const 新しい = 秘.ライブの枝(団体の中身.liveSecret);
            const 控え = 状態().ライブの合言葉;
            if (新しい && 控え && 控え.団体 === この団体 && 控え.合言葉 !== 新しい) {
              書く({ ライブの合言葉: { 団体: この団体, 合言葉: 新しい } });
              require('./storeShared').団体の枝に印を置く(新しい);
            }
            const 待ち = 団体の中身.liveSecretRenew === true;
            if (待ち !== !!状態().ライブの作り直し待ち) 書く({ ライブの作り直し待ち: 待ち });
            const 停止 = !!団体の中身.liveStopped;
            const 切る = 停止 && 団体の中身.liveCut === true;
            if (停止 !== 状態().団体のライブ停止 || 切る !== 状態().団体のライブを切る)
              書く({ 団体のライブ停止: 停止, 団体のライブを切る: 切る });
            if (切る) 状態().この団体の止めを見る();
            書く({
              団体のお知らせ: 団体の中身.notice || null,
              // 作り直すかの見直しに使う様子を控える（名簿が届いたあとの見直しでも使う。src/aikotobaMinaoshi.js）
              ライブの合言葉の様子: {
                団体: この団体,
                liveSecret: 新しい || null,
                liveSecretOut: Array.isArray(団体の中身.liveSecretOut) ? 団体の中身.liveSecretOut : null,
                待ち,
              },
            });
            状態().ライブの合言葉を見直す();
          };
          const _cfgDb = await waitForDb();
          if (!_cfgDb) {
            console.warn('[Store] listenToConfig: db still undefined after await, aborting');
            return;
          }
          try {
            const 設定の帳面 = await Firestore.getDoc(
              Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'app_settings')
            );
            // 読んでいるあいだに別の団体へ入り直していたら、前の団体の設定を書かない（A6）
            if (状態().activeGroupId !== 団体) return;
            if (設定の帳面.exists()) {
              const 設定 = 設定の帳面.data();
              console.log('[Store] Config initial fetch from cloud:', 設定);
              書く({
                ...状態().設定を読む(設定),
                currentFreshmanTerm: 設定.currentFreshmanTerm || 状態().currentFreshmanTerm,
                tagTemplates: 設定.tagTemplates || 状態().tagTemplates,
                lastPromotionYear: 設定.lastPromotionYear || 状態().lastPromotionYear,
              });
            }
            const 団体の帳面 = await Firestore.getDoc(Firestore.doc(Firebaseの器.db, 'groups', 団体));
            if (状態().activeGroupId !== 団体) return;
            if (団体の帳面.exists()) {
              const 団体の中身 = 団体の帳面.data();
              if (団体の中身.groupName) 書く({ activeGroupName: 団体の中身.groupName });
              団体の文書を受ける(団体, 団体の中身);
            }
          } catch (誤り) {
            console.warn('[Store] Initial config fetch failed (offline?), falling back to local.', 誤り);
          }
          // 入り直しの途中（読んでいるあいだに団体が替わった）なら、前の団体に見張りを付けない（A6）。
          // 付けると、新しい団体の見張りを止めて前の団体の設定を受け取り続けた
          if (状態().activeGroupId !== 団体) return;
          const _existing = 状態().configUnsubscribe;
          if (_existing) {
            _existing();
            書く({ configUnsubscribe: null });
            console.log('[Store] listenToConfig: stopped existing listener');
          }
          const 設定を止める = Firestore.onSnapshot(
            Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'app_settings'),
            (返り) => {
              if (返り.exists()) {
                const 設定 = 返り.data();
                console.log('[Store] Config updated from cloud (snapshot):', 設定);
                書く({
                  ...状態().設定を読む(設定),
                  currentFreshmanTerm: 設定.currentFreshmanTerm || 状態().currentFreshmanTerm,
                  tagTemplates: 設定.tagTemplates || 状態().tagTemplates,
                  lastPromotionYear: 設定.lastPromotionYear || 状態().lastPromotionYear,
                  // 雲には変えたことのある期間の分だけがありうるので、初めの値に重ねる（手元の値に重ねると、同じ端末で
                  // 前に入っていた団体の基準が混ざる）
                  analysisRankingSettings: 設定.analysisRankingSettings
                    ? Object.assign({}, 順位の基準の初めの値, 設定.analysisRankingSettings)
                    : 状態().analysisRankingSettings,
                });
              }
            },
            // 受け口を付けないと、断られたとき（出たあと・権限が変わったとき）に
            // SDK が「Uncaught Error in snapshot listener」を吐くだけで、何が起きたか残らない
            (誤り) => {
              console.error('[Store] Config listener error:', 誤り);
              不具合を控える('設定の受信', 誤り);
            }
          );
          // 部員の役（2026-11-19）。無い団体は全員 部員（自分）。役が変わると、その場で画面の「できるか」も変わる
          const 役を止める = Firestore.onSnapshot(
            Firestore.doc(Firebaseの器.db, `groups/${団体}/config`, 'roles'),
            (返り) => {
              if (状態().activeGroupId !== 団体) return;
              // 日時（lastModified）は控えに残さない。役の中身と割り当てだけ
              const 中身 = 返り.exists() ? 返り.data() : null;
              const 前は自分の分だけ = 役の決まり.自分の分だけか(状態());
              書く({ 役の設定: 中身 ? { 役: 中身.役 || {}, 割り当て: 中身.割り当て || {} } : null });
              // 記録の取り方（直接読む／中継から自分の行だけ）が変わったら、見張りを付け直して取り直す（3 段目）。
              // 同期が動いているとき（見張りと 5 分ごとの同期を始めたあと）だけ
              if (!状態().syncIntervalId) return;
              const 替わった = 前は自分の分だけ !== 役の決まり.自分の分だけか(状態());
              Promise.resolve(替わった ? 状態().記録の取り方を役に合わせる() : null)
                .catch((誤り) => console.warn('[Store] 役が替わったあとの取り直しに失敗:', 誤り))
                // 「消す」が外れたなら、送れない消す・戻すを取りやめる（取り直しのあとで。前だと上書きされる）
                .then(() => 状態().送れない移しを取りやめる())
                .catch((誤り) =>
                  console.warn('[Store] 送れない消す・戻すを取りやめられませんでした:', 誤り && 誤り.message)
                );
            },
            (誤り) => {
              console.error('[Store] Roles listener error:', 誤り);
              不具合を控える('役の受信', 誤り);
            }
          );
          const 団体名を止める = Firestore.onSnapshot(
            Firestore.doc(Firebaseの器.db, 'groups', 団体),
            (返り) => {
              if (返り.exists()) {
                const 団体の中身 = 返り.data();
                if (団体の中身.groupName) 書く({ activeGroupName: 団体の中身.groupName });
                団体の文書を受ける(団体, 団体の中身);
              }
            },
            (誤り) => {
              console.error('[Store] Group name listener error:', 誤り);
              不具合を控える('団体名の受信', 誤り);
            }
          );
          書く({
            configUnsubscribe: () => {
              設定を止める();
              役を止める();
              団体名を止める();
            },
          });
        },
      };
    },
    {
      name: 控えの名,
      // JSON にする前の写しを受け取り、少しまとめてから書く（控えの書き出し）
      storage: 控えの置き場,
      partialize: (状態の中身) => {
        // 端末には、予算に収まるぶんだけ残す。雲には全部あるので、
        // 次に開いたときに取り直せる。まだ送れていない記録は必ず残す
        //（落とすとその練習ぶんがどこにも無くなる。src/localTrim.js）
        const 残す記録 = 端.端末に残す記録(状態の中身.sessions, {
          最後に送った時刻: 状態の中身.lastSyncTime || 0,
        });
        return {
          // よその団体のライブの記録表は端末に残さない。閉じて開き直すとライブから抜けた形になり、相手の記録を
          // 自分の団体の記録として保存できた（2026-12-25）。記録するリンクの人は、ライブに戻る で受け取り直す
          archers: よそのライブにいるか(状態の中身) ? [] : 状態の中身.archers,
          members: 状態の中身.members,
          sessions: 残す記録,
          // 外した記録は差分の同期では戻ってこない（変わっていないので）。id だけ残し、
          // 次の起動で id で取り直す（起動時に取り込む）。数百件でも数 KB
          端末から外した記録: 外した記録のid(状態の中身.sessions, 残す記録, 状態の中身.端末から外した記録),
          alumni: 状態の中身.alumni,
          trash: 状態の中身.trash,
          名前の送り残し: 状態の中身.名前の送り残し,
          直した項目の控え: 状態の中身.直した項目の控え,
          直したメンバーの項目: 状態の中身.直したメンバーの項目,
          permanentlyDeleted: 状態の中身.permanentlyDeleted,
          完全に消した物を捨てた時刻: 状態の中身.完全に消した物を捨てた時刻,
          deletedMembers: 状態の中身.deletedMembers,
          // 個人ID の表は持ち主の端末だけ残す（部員の端末には元から届かない）
          個人IDの表: 状態の中身.activeRole === 'group' ? 状態の中身.個人IDの表 : {},
          練習日の控え: 状態の中身.練習日の控え,
          shotsPerRound: 状態の中身.shotsPerRound,
          viewScale: 状態の中身.viewScale,
          表示の大きさを決めた: 状態の中身.表示の大きさを決めた,
          includeInStats: 状態の中身.includeInStats,
          currentSessionTags: 状態の中身.currentSessionTags,
          いつも付けるタグ: 状態の中身.いつも付けるタグ,
          いつものタグを入れた: 状態の中身.いつものタグを入れた,
          activeGroupId: 状態の中身.activeGroupId,
          activeGroupName: 状態の中身.activeGroupName,
          publicGroupId: 状態の中身.publicGroupId,
          activeRole: 状態の中身.activeRole,
          activeUserEmail: 状態の中身.activeUserEmail,
          myMemberId: 状態の中身.myMemberId,
          myMemberName: 状態の中身.myMemberName,
          memberAuthVersion: 状態の中身.memberAuthVersion,
          未送信の控え: 状態の中身.未送信の控え,
          analysisSelectedTags: 状態の中身.analysisSelectedTags,
          analysisTagLogic: 状態の中身.analysisTagLogic,
          historySelectedTags: 状態の中身.historySelectedTags,
          historyTagLogic: 状態の中身.historyTagLogic,
          tagTemplates: 状態の中身.tagTemplates,
          currentFreshmanTerm: 状態の中身.currentFreshmanTerm,
          lastPromotionYear: 状態の中身.lastPromotionYear,
          lastSyncTime: 状態の中身.lastSyncTime,
          雲の境目: 状態の中身.雲の境目,
          全部そろえた時刻: 状態の中身.全部そろえた時刻,
          isAdminMode: 状態の中身.isAdminMode,
          管理者の期限: 状態の中身.管理者の期限,
          役の設定: 状態の中身.役の設定,
          groupType: 状態の中身.groupType,
          promotionCheck: 状態の中身.promotionCheck,
          useTerm: 状態の中身.useTerm,
          customGrades: 状態の中身.customGrades,
          customGraduate: 状態の中身.customGraduate,
          customWording: 状態の中身.customWording,
          yearStartMonth: 状態の中身.yearStartMonth,
          divisions: 状態の中身.divisions,
          並びの送り待ち: 状態の中身.並びの送り待ち,
          analysisRankingSettings: 状態の中身.analysisRankingSettings,
          enableArrowLocation: 状態の中身.enableArrowLocation,
          自動ロックする: 状態の中身.自動ロックする,
          保存時に出欠を確認する: 状態の中身.保存時に出欠を確認する,
          横に並べる: 状態の中身.横に並べる,
          帯を畳む: 状態の中身.帯を畳む,
          計の見せ方: 状態の中身.計の見せ方,
          交代の見せ方: 状態の中身.交代の見せ方,
          帯の取っ手は左: 状態の中身.帯の取っ手は左,
          arrowTargetType: 状態の中身.arrowTargetType,
          比較のひな型: 状態の中身.比較のひな型,
          ライブの合言葉: 状態の中身.ライブの合言葉,
          ライブの続き: 状態の中身.ライブの続き,
          ライブの続きたち: 状態の中身.ライブの続きたち,
          履歴の編集: 状態の中身.履歴の編集,
          掲載の許可: 状態の中身.掲載の許可,
        };
      },
      onRehydrateStorage: () => {
        console.log('[Store] Hydration starting...');
        const 始めた時刻 = Date.now();
        return (戻した状態, 誤り) => {
          const かかった時間 = Date.now() - 始めた時刻;
          if (誤り) {
            console.error(`[Store] Hydration error (after ${かかった時間}ms):`, 誤り);
            // 控えを戻す途中で投げると、起動の画面のまま止まり、便りも届かなかった。知らせて先へ進む（2027-01-02）
            不具合を控える('端末の控えを戻せない', String((誤り && 誤り.message) || 誤り));
            // 進むと次の書き出しで控えが上書きされるので、先に写しを残す。期限の時計を付けられていない管理者モードは切る
            控えの写しを残す('archery-score-storage').then(() => {
              if (useScoreStore.getState().isHydrated === false)
                useScoreStore.setState({ isHydrated: true, isAdminMode: false, 管理者の期限: null });
            });
          } else if (戻した状態) {
            console.log(`[Store] Hydration finished successfully (Duration: ${かかった時間}ms)`);
            const updates = { isHydrated: true };
            if (戻した状態.sessions) {
              updates.sessions = cleanUpSessions(戻した状態.sessions);
            }
            if (戻した状態.trash) {
              updates.trash = cleanUpSessions(戻した状態.trash);
            }
            if (戻した状態.historySelectedTags) {
              updates.historySelectedTags = cleanUpTagsArray(戻した状態.historySelectedTags);
            }
            if (戻した状態.analysisSelectedTags) {
              updates.analysisSelectedTags = cleanUpTagsArray(戻した状態.analysisSelectedTags);
            }
            if (戻した状態.currentSessionTags) {
              updates.currentSessionTags = cleanUpTagsArray(戻した状態.currentSessionTags);
            }
            if (戻した状態.tagTemplates) {
              updates.tagTemplates = cleanUpTagsArray(戻した状態.tagTemplates);
            }
            if (!Array.isArray(戻した状態.archers)) {
              console.warn('[Store] archers was not an array, recovering...');
              updates.archers = [];
            }
            if (
              typeof 戻した状態.viewScale !== 'number' ||
              isNaN(戻した状態.viewScale) ||
              戻した状態.viewScale <= 0
            ) {
              console.warn('[Store] Invalid viewScale detected during hydration, resetting to 1.0');
              updates.viewScale = 1;
            }
            // 管理者モード：印の期限がまだなら、期限に切れる時計を付け直す（開き直すと時計が消えていて、印が切れたあとも
            // 画面は管理者モードのままだった。11/19 の見直し）。期限が過ぎた・期限の無い管理者モード（前の版の控え・
            // 中継が古いときの前の窓）は切る（src/kanriAikotoba.js の 控えの管理者モード。11/20 の更新の検査）
            const 期限 = 戻した状態.管理者の期限;
            const 管理者モード = require('./kanriAikotoba').控えの管理者モード(戻した状態.isAdminMode, 期限);
            if (管理者モード === '切る') {
              updates.isAdminMode = false;
              updates.管理者の期限 = null;
            }
            if (typeof 戻した状態.updateState === 'function') {
              戻した状態.updateState(updates);
            }
            if (管理者モード === '戻す' && typeof 戻した状態.setAdminMode === 'function')
              戻した状態.setAdminMode(true, 期限);
            // 個人ID を振るのは、逆引き表を雲から読めたときだけ（ensurePersonalIds が自分で読む）。
            // 前はここ（雲を読む前）でも振っていて、12/3 からは端末の古い名簿で雲の名簿を上書きした（A1）
          } else {
            console.warn(`[Store] Hydration yielded empty state (after ${かかった時間}ms)`);
            const いまの状態 = useScoreStore.getState();
            if (
              いまの状態 &&
              いまの状態.isHydrated === false &&
              typeof いまの状態.updateState === 'function'
            ) {
              console.log('[Store] Forcing isHydrated: true even for empty state');
              いまの状態.updateState({ isHydrated: true });
            }
          }
        };
      },
    }
  )
);
// 外側の部品（storeShared.js）が店を読むところ。読み込みを輪にしないため、できたあとに入れる
場.店 = useScoreStore;
// 同じブラウザのほかのタブでログアウトしたら、このタブも出る。知らせは storage の出来事で届く。裏で止まっていたタブには
// 届かないことがあるので、戻ってきたときにも見る
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  const 合わせる = () => useScoreStore.getState().ほかのタブのログアウトに合わせる();
  window.addEventListener('storage', (出来事) => {
    if (出来事.key === ほかのタブ.出入りの鍵) 合わせる();
  });
  window.addEventListener('pageshow', 合わせる);
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) 合わせる();
    });
}
// 学年の決まり（src/gakunen.js）を今の団体の種類にそろえる。決まりを省いた判定（卒業生か・学年の名前など）はこれを使う。
// 控えから戻したとき・設定を受け取ったとき・種類を変えたとき、どれもここで拾える。
// 自分で決める学年・卒業するか・呼び方・年度の始まりの月も決まりに効く
const 決まりの元 = (状態の中身) => ({
  customGrades: 状態の中身.customGrades,
  customGraduate: 状態の中身.customGraduate,
  customWording: 状態の中身.customWording,
  yearStartMonth: 状態の中身.yearStartMonth,
});
学.決まりを置く(useScoreStore.getState().groupType, 決まりの元(useScoreStore.getState()));
useScoreStore.subscribe((今, 前) => {
  if (
    今.groupType !== 前.groupType ||
    今.customGrades !== 前.customGrades ||
    今.customGraduate !== 前.customGraduate ||
    今.customWording !== 前.customWording ||
    今.yearStartMonth !== 前.yearStartMonth
  )
    学.決まりを置く(今.groupType, 決まりの元(今));
});
// 進級の確認・年度の始まりの月を変えたら、その場で進級の窓の出る・出ないを数え直す。
// 前は次の同期の初め（checkAndAutoIncrementGrades）まで、切った窓が出続け、月を変えても窓が出なかった
useScoreStore.subscribe((今, 前) => {
  if (今.promotionCheck === 前.promotionCheck && 今.yearStartMonth === 前.yearStartMonth) return;
  // 端末の控えから戻すときは数えない（控えの進級した年が古いと、雲を読む前に窓が出る。同期の初めに数える）
  if (!useScoreStore.persist.hasHydrated() || typeof 今.lastPromotionYear !== 'number') return;
  const 待ち =
    場.検査の進級待ちの年 ||
    学.進級待ちの年(new Date(), 今.lastPromotionYear, 今.promotionCheck, 今.yearStartMonth ?? undefined);
  if (待ち !== 今.進級待ちの年) useScoreStore.setState({ 進級待ちの年: 待ち });
});
// 名簿・卒業生が変わったら、ライブの合言葉を作り直すかを見直す（2026-11-28。雲から届いた・送り直して同期済みになった・
// 名簿がまだ届いていなかった端末に届いた、のどれでも拾う。手元で変えただけの未同期の人は数えない。src/aikotobaMinaoshi.js）。
// 見直しは、団体の文書の様子（ライブの合言葉の様子）と手元の名簿だけで要るかを見て、要るときだけ雲に聞く
useScoreStore.subscribe((今, 前) => {
  if (今.members === 前.members && 今.alumni === 前.alumni) return;
  if (!今.ライブの合言葉の様子 || typeof 今.ライブの合言葉を見直す !== 'function') return;
  今.ライブの合言葉を見直す();
});
// 検査（e2e/promotion.spec.mjs）から進級の窓を出す口。4 月 1 日を待たずに窓と帯を確かめるため。
// 「進級する」は検査では押さない（検証環境の名簿が上がってしまう。進級そのものは test/storeSync.test.js で見る）
if (typeof globalThis !== 'undefined') {
  globalThis.__進級の窓を開く = (年) => {
    場.検査の進級待ちの年 = 年 || new Date().getFullYear();
    useScoreStore.setState({ 進級待ちの年: 場.検査の進級待ちの年, 進級の窓を閉じた: false });
  };
  // 部の設定が雲から届いたときと同じ形（中身は同じで、学年の並びだけ新しい配列）にする口。雲には何も書かない
  globalThis.__同じ設定が届く = () =>
    useScoreStore.setState((前) => ({ customGrades: [...(前.customGrades || [])] }));
  // 検査（e2e/updateBar.spec.mjs）から入り直しの窓を出す口。本物の権限の誤り（古い版が新しい決まりに断られる）を作らずに、
  // 入り直しの窓だけが開いているときに新しい版へすぐ入れ替わるかを見る（2026-12-11）。窓を出すだけで、雲には何も書かない
  globalThis.__入り直しの窓を出す = () =>
    useScoreStore.setState({ 入り直しが要る: true, 入り直しをあとに: false });
}

// 【一時の調べ・2026-10-24】名簿が空になった瞬間の呼び出し元を残す（検査が __名簿の見張り を立てたときだけ）
useScoreStore.subscribe((今, 前) => {
  if (!globalThis.__名簿の見張り) return;
  if ((前.members || []).length > 0 && (今.members || []).length === 0)
    (globalThis.__名簿が空になった = globalThis.__名簿が空になった || []).push(new Error('名簿が空に').stack);
});
