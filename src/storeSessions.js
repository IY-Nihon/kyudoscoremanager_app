'use strict';

/**
 * 店の操作のうち、記録（練習・試合）を扱うもの：保存する・開く・履歴の記録を記録画面で直す・消す・ゴミ箱・戻す、
 * 交代、射数、端末の記録を読む／片付ける。
 * （2026-10-05 に useScoreStore.js から分けた。店の名指しは 場.店 にした）
 * 店（useScoreStore.js）が ...記録の操作(書く, 状態, そのまま書く) で広げる。
 */
const {
  Firebaseの器,
  Firestore,
  RTDB,
  generateUUID,
  waitForDb,
  Alert,
  ライブの枝,
  ライブへ盤面を送る,
  不具合を控える,
  共有履歴の場所,
  写しの場所,
  写しの書き手に登録する,
  写しを消す,
  団体の枝,
  在席の場所,
  期限の場所,
  期限の持ち主の場所,
  配った団体の場所,
  秘,
  行動を控える,
  記録の射手を整える,
  雲へ書く記録,
  分けた一括,
  記録を移す,
  名前の整合,
  送った版に印を付ける,
  送った版の表,
  直した項目を控える,
  直した項目の控えを外す,
  直した項目を送る,
  雲にある記録か,
  一手の控え,
} = require('./storeShared');
const 役の決まり = require('./yaku');
const { 直しを今の記録に重ねる, toMillis } = require('./syncRules');
const { 出欠の変わった分 } = require('./kawattaKoumoku');

// 中身だけを写す（undefined の項目は落ちる。Firestore は undefined を受け付けない）
const 深く写す = (値) => JSON.parse(JSON.stringify(値));

/** 雲へ届いた記録を、送った版のまま手元に残っていれば同期済みにする（送った版に印を付ける） */
const 届いた記録を同期済みに = (書く, 送った記録たち, 足す = {}) => {
  const 版 = 送った版の表(送った記録たち);
  書く((前) => ({ sessions: 送った版に印を付ける(前.sessions, 版), ...足す }));
};

/**
 * 記録を雲へ書く形にする。雲には「同期済み」として書く。未同期のまま書くと、ほかの端末が全件で
 * 取り込んだ写しまで未同期になり、その端末が送り直して、捨てた記録が戻ってきた
 */
const 雲へ送る記録 = (記録) =>
  Object.assign(雲へ書く記録(深く写す(記録)), {
    syncStatus: '同期済み',
    lastModified: Firestore.serverTimestamp(),
  });

/** 捨てた記録を雲のゴミ箱へ書く形にする */
const ゴミ箱へ送る記録 = (記録) =>
  Object.assign(雲へ書く記録(深く写す(Object.assign({}, 記録, { syncStatus: 'trashed' }))), {
    lastModified: Firestore.serverTimestamp(),
    deletedAt: Firestore.serverTimestamp(),
  });

/** 完全に消す記録の、捨てた時刻の表（前の表に足す。店の 完全に消した物を捨てた時刻） */
const 捨てた時刻に足す = (前の表, 消すもの) => {
  const 表 = Object.assign({}, 前の表);
  for (const 記録 of 消すもの)
    if (記録 && 記録.id) 表[記録.id] = Math.max(toMillis(記録.lastModified), toMillis(記録.deletedAt));
  return 表;
};

/** 記録に載せる射手の名前の一覧（archerNames。検索に使う）。空と重なりは除く */
const 名前の一覧 = 名前の整合.射手の名前たち;

const 記録の操作 = (書く, 状態, そのまま書く) => ({
  saveSession: async (題, 覚え書き, 統計に入れる, タグ, attendanceData) => {
    行動を控える('記録を保存', (状態().archers || []).length + '人');
    // 閲覧用は記録として残さない。画面側でも保存の帯を薄くしてあるが、
    // 道が増えたときに漏れないよう、ここでも止める
    if (状態().書き換えを止めるか()) return;
    // よその団体のライブも、自分の記録には残さない（保存を止めるか を参照）
    if (状態().保存を止めるか()) return;
    // 誰もいない記録表は保存しない（保存の窓を開いているあいだに、ほかの端末がライブを保存して空になった。12/31）
    if (!(状態().archers || []).length) return;
    // いつも新しい記録として保存する。保存済みの記録を記録画面に載せて上書きする道（loadSession と記録中の id）は、
    // 8 月より前から画面のどこからも使われておらず、前の版の端末に残った id で保存した記録を日付ごと書き直しうったので
    // 消した（12/13 本人「うん、消して」）。保存済みの記録を直すのは、履歴の記録を記録画面で開く（直した項目だけ送る）
    const 記録ID = generateUUID();
    const { archers, shotsPerRound, activeGroupId, activeRole } = 状態();
    const 射手たち = Array.isArray(archers) ? archers : [];
    // 作った人（4 段目・11/20 本人）。部員の端末はメンバーの id、団体の端末は group
    // （決まりは、「直す」の無い部員に自分が作った記録の送り直しだけを通す）
    const 作った人 = activeRole === 'member' ? String(状態().myMemberId || '') : 'group';
    const 記録 = {
      id: 記録ID,
      date: Date.now(),
      title: 題,
      note: 覚え書き,
      archers: 深く写す(射手たち),
      archerNames: 名前の一覧(射手たち),
      shotCount: shotsPerRound || 8,
      includeInStats: 統計に入れる,
      tags: タグ,
      attendance: attendanceData,
      ...(作った人 ? { createdBy: 作った人 } : {}),
      syncStatus: '未同期',
      lastModified: Date.now(),
    };
    // まず手元に確定する。クラウドの応答は待たない。
    // 待つと、通信できないときに射手が消えず履歴にも出ないうえ、
    // 画面には何も知らされないままになる。
    const 元のライブ名 = 状態().liveSessionName;
    // 枝はライブを止める前に控える。stopLiveSync が共有と閲覧の枝を片付けるので、
    // あとで読むと団体の枝になり、共有の枝と写しが消えずに残る
    const 枝 = ライブの枝();
    const 閲覧枝 = 状態().いまのライブの閲覧枝;
    状態().stopLiveSync(true);
    書く((前) => ({
      sessions: [記録, ...前.sessions],
      archers: [],
      // 次の記録の保存の窓で、いつも付けるタグをまた入れる
      いつものタグを入れた: false,
      lastLocalChange: Date.now(),
      syncStatus: '未同期',
      // 盤面を片付けたので、遡れる手も捨てる。リセットと同じ扱い。
      // 残すと、保存したあとに取り消しを押すと保存済みの盤面が戻り、
      // そのままもう一度保存すると同じ記録が二重に入る
      historyStack: [],
      redoStack: [],
      historySharedLen: 0,
      historySharedMax: 0,
    }));
    // ライブ記録の後始末。届かなくても保存には影響させない。
    // 共有していたライブは、団体の枝の道しるべと閲覧用の写しも残る。
    // 消さないと、参加一覧に入れないライブが並び、写しも読めたままになる
    const 団 = 団体の枝();
    if (元のライブ名 && Firebaseの器.rtdb && 枝) {
      RTDB.update(RTDB.ref(Firebaseの器.rtdb, `live_sessions/${枝}/${元のライブ名}/state`), {
        status: 'finished',
        timestamp: RTDB.serverTimestamp(),
      }).catch(() => {});
      // 主催者以外が保存したときも写しに書けるよう、書き手の印を置いてから（見ている人は「終わりました」で閉じる）
      if (秘.枝として使えるか(閲覧枝))
        写しの書き手に登録する(枝, 閲覧枝, 元のライブ名).then(() =>
          RTDB.update(RTDB.ref(Firebaseの器.rtdb, 写しの場所(閲覧枝, 元のライブ名)), {
            status: 'finished',
            timestamp: RTDB.serverTimestamp(),
          }).catch(() => {})
        );
      setTimeout(async () => {
        const 落とす = (道) => RTDB.remove(RTDB.ref(Firebaseの器.rtdb, 道)).catch(() => {});
        // 写しは本体より先に消す（書き手の印の決まりが本体の 閲覧の枝 を見る。2026-12-03 本人）
        if (秘.枝として使えるか(閲覧枝)) await 写しを消す(枝, 閲覧枝, 元のライブ名);
        await Promise.all([
          // 団体の枝のライブは、盤面を消して「保存されて終わった」印だけ残す（名前・○× は残さない）。
          // 閉じていた端末が開き直したとき、保存されたのか（片付ける）、片付けられただけか（保存していない
          // 記録表を残す）を見分けるため（ライブに戻る。A33）。印は参加一覧に出さず、同じ名前でまた始められ、
          // 14 日で片付く（syncRules の 参加できるライブ）。配ったライブの枝は期限があるので今までどおり消す
          枝 === 団
            ? RTDB.set(RTDB.ref(Firebaseの器.rtdb, `live_sessions/${枝}/${元のライブ名}`), {
                state: {
                  status: 'finished',
                  timestamp: RTDB.serverTimestamp(),
                  updated_at: RTDB.serverTimestamp(),
                },
              }).catch(() => {})
            : 落とす(`live_sessions/${枝}/${元のライブ名}`),
          // 共有履歴と在席は別の枝にあるので、明示的に消す
          落とす(共有履歴の場所(枝, 元のライブ名)),
          落とす(在席の場所(枝, 元のライブ名)),
          // 共有していたときの道しるべと写しも消す
          団 && 団 !== 枝 ? 落とす(`live_sessions/${団}/${元のライブ名}`) : null,
        ]);
        // 期限は最後。中身が残っているうちは決まりが消させない
        // （消せると、期限を外してリンクをよみがえらせられてしまう）。
        // 団体の枝には期限が無いので、共有していたときだけ
        if (団 && 団 !== 枝) {
          await 落とす(期限の場所(枝));
          if (秘.枝として使えるか(閲覧枝)) await 落とす(期限の場所(閲覧枝));
          await 落とす(配った団体の場所(枝));
          if (秘.枝として使えるか(閲覧枝)) await 落とす(配った団体の場所(閲覧枝));
          // 期限を置いた口座の印も（置いた口座でなければ、期限が切れるまで残る。database.rules.json）
          await 落とす(期限の持ち主の場所(枝));
          if (秘.枝として使えるか(閲覧枝)) await 落とす(期限の持ち主の場所(閲覧枝));
        }
      }, 2e3);
    }
    // クラウドへ送る。ここも待たない。
    // 届くまでは「未同期」のままにしておく。そうすれば syncSessions の
    // 再送で拾われ、通信が戻ったときに自動で送られる。
    if (activeGroupId) {
      // 日付と射手の更新日時は日時型で送る（雲へ書く記録）
      Firestore.setDoc(
        Firestore.doc(Firebaseの器.db, `groups/${activeGroupId}/sessions`, 記録ID),
        雲へ送る記録(記録),
        { merge: true }
      )
        .then(() => 届いた記録を同期済みに(書く, [記録], { syncStatus: '同期済み' }))
        .catch((誤り) => {
          console.error('Save Session Cloud Error:', 誤り);
          不具合を控える('記録の保存（クラウド）', 誤り);
          書く({ syncStatus: '同期エラー' });
        });
    }
  },
  /**
   * 履歴の記録を、記録画面に載せて直す（管理者モードの履歴から）。
   *
   * 履歴の詳細で直せるのは ○×・鍵・名前・削除だけで、人や間隔や計を足す、
   * 並べ替える、矢所、射数を変える、はできなかった（使う人：「普通の記録表で
   * できることをすべて」2026-09-17）。記録画面そのものに載せ替えれば道具は
   * 全部そのまま使える。いま記録中の盤面は 控え に取り、終えるときに据え直す。
   * 端末に残す（partialize）ので、途中で閉じても元の盤面は失われない。
   *
   * ライブ中は載せ替えない（盤面がライブと結びついている）。
   * 開いたときの記録の射手も控える（開いた射手）。保存するとき、開いているあいだにほかの端末が直した分を
   * 残すのに使う（履歴の編集を終える。12/13 の点検）
   * @returns {boolean} 載せ替えたか
   */
  履歴の記録を記録画面で開く: (id) => {
    const 店 = 状態();
    if (店.履歴の編集 || 店.isLiveActive) return false;
    const 記録 = (Array.isArray(店.sessions) ? 店.sessions : []).find(
      (記録1件) => 記録1件 && 記録1件.id === id
    );
    if (!記録) return false;
    行動を控える('履歴の記録を記録画面で開く', id);
    const 開いた射手 = JSON.parse(JSON.stringify(記録の射手を整える(記録)));
    書く({
      履歴の編集: {
        id,
        開いた射手,
        控え: {
          archers: 店.archers,
          shotsPerRound: 店.shotsPerRound,
          historyStack: 店.historyStack,
          redoStack: 店.redoStack,
        },
      },
      archers: JSON.parse(JSON.stringify(開いた射手)),
      shotsPerRound: 記録.shotCount || 8,
      historyStack: [],
      redoStack: [],
    });
    return true;
  },
  /**
   * 記録画面での履歴の直しを終える。保存するなら記録を書き戻し（題・メモ・タグ・日付は
   * そのまま）、どちらでも直す前の盤面を据え直す。
   * オフラインで雲にある記録なら保存せず、直している途中のまま残して札で知らせ、false を返す（12/12 本人「通信中だけ」）。
   * 直しているあいだに記録が削除されていたときも同じ。前は「保存しました」と出て、直した中身が消えていた（12/31）
   */
  履歴の編集を終える: (保存する) => {
    const 店 = 状態();
    const 編集 = 店.履歴の編集;
    if (!編集) return;
    if (保存する && !店.記録を今直せるか(編集.id)) {
      店.オフラインで止めたと知らせる('オフラインのため保存できません');
      return false;
    }
    const 残っているか = (一覧) => (一覧 || []).some((記録1件) => 記録1件 && 記録1件.id === 編集.id);
    if (保存する && !残っているか(店.sessions)) {
      Alert.alert(
        '保存できません',
        残っているか(店.trash)
          ? 'この記録は、編集しているあいだに削除されました。履歴のゴミ箱から戻すと、保存できます。'
          : 'この記録は、編集しているあいだに削除されたため、保存できません'
      );
      return false;
    }
    if (保存する) {
      const 盤面 = 深く写す(Array.isArray(店.archers) ? 店.archers : []);
      const 今の記録 = (Array.isArray(店.sessions) ? 店.sessions : []).find(
        (記録1件) => 記録1件 && 記録1件.id === 編集.id
      );
      // 開いているあいだにほかの端末が直した分（見張りで手元の記録に届いている）は残し、盤面で直した分だけを重ねる。
      // 開いた射手の無い控え（前の版で開いたまま）は、前と同じく盤面のまま書き戻す
      const 射手たち =
        Array.isArray(編集.開いた射手) && 今の記録
          ? 直しを今の記録に重ねる(編集.開いた射手, 盤面, 記録の射手を整える(今の記録))
          : 盤面;
      const 重ねた = 射手たち !== 盤面;
      店.updateSession(編集.id, {
        archers: 重ねた ? 深く写す(射手たち) : 盤面,
        shotCount: 重ねた ? 今の記録.shotCount || 店.shotsPerRound : 店.shotsPerRound,
        archerNames: 名前の一覧(射手たち),
      });
    }
    行動を控える('履歴の編集を終える', 保存する ? '保存' : '取りやめ');
    書く(Object.assign({ 履歴の編集: null }, 編集.控え));
  },
  deleteSession: async (記録ID) => {
    const 元 = Array.isArray(状態().sessions) ? 状態().sessions : [];
    const 消す記録 = 元.find((記録) => 記録 && 記録.id === 記録ID);
    const 残り = 元.filter((記録) => 記録 && 記録.id !== 記録ID);
    // 送信が済むまでは「未同期」にしておく。こうしないと、通信できない
    // ときに削除がクラウドへ届かないまま消し込まれ、次の全件取得で
    // 記録が復活しゴミ箱からも消えてしまう。
    //
    // pendingDelete は「この端末で捨てて、まだ送れていない」という印。
    // クラウドの写しを読み込んだだけの項目と区別するために要る。これが
    // ないと、ゴミ箱を空にした直後に写しを読み込んだ項目まで送り直しの
    // 対象になり、空にしたはずのものが戻ってしまう。
    書く(
      消す記録
        ? {
            sessions: 残り,
            trash: [
              // 同じ記録がもうゴミ箱にあれば外してから足す（2026-11-26）。戻したばかりの記録は、戻したことが雲に届く前に
              // 雲のゴミ箱の便りでゴミ箱にも戻ることがあり、そのまま消すとゴミ箱に同じ記録が 2 つ並んだ（E2E のゴミ箱の巡りが
              // 重いときに iPhone で落ちた。次の雲の便りまで 2 行のまま）
              ...状態().trash.filter((記録) => 記録 && 記録.id !== 記録ID),
              // 捨てた時刻も手元に置く。無いと、ゴミ箱へ移したことが雲に届かないまま同期が走ったとき、雲に残る記録
              // （サーバーの時刻で少し新しい）を「ほかの端末でゴミ箱から戻した」と取り違え、履歴に戻していた（A3）
              Object.assign({}, 消す記録, {
                syncStatus: '未同期',
                pendingDelete: true,
                deletedAt: Date.now(),
              }),
            ],
          }
        : { sessions: 残り }
    );
    try {
      // 完了は待たない。通信できないと終わらないため、呼び出し側が
      // 待つと画面が反応しなくなる。送信は待ち行列に任せる。
      const 団体 = 状態().activeGroupId;
      const 送り = 消す記録
        ? 記録を移す(状態, 団体, 'ゴミ箱へ', [{ id: 記録ID, 中身: ゴミ箱へ送る記録(消す記録) }])
        : Firestore.deleteDoc(Firestore.doc(Firebaseの器.db, `groups/${団体}/sessions`, 記録ID));
      送り.catch((誤り) => console.error('Delete Session Error:', 誤り));
    } catch (誤り) {
      console.error('Delete Session Error:', 誤り);
    }
  },
  emptyTrash: async () => {
    const { trash, activeGroupId: 団体 } = 状態();
    if (!trash || trash.length === 0) return;
    const 消すID = trash.map((記録) => 記録.id);
    // 通信できるかで送信を止めない。止めると手元からだけ消えて、クラウドの
    // ゴミ箱は残り、次の全件取得で消したはずのものが戻ってきてしまう。
    // 通信できないときは Firestore の待ち行列に入り、つながった時点で送られる。
    // 完全に消したことを控えておく。送信が失われても、次の取得で
    // 戻ってこないようにするため。
    const 控え = Object.assign({}, 状態().permanentlyDeleted);
    消すID.forEach((id) => {
      控え[id] = Date.now();
    });
    console.log('[Store] Emptying trash:', 消すID.length, 'items');
    書く((前) => ({
      trash: [],
      permanentlyDeleted: 控え,
      完全に消した物を捨てた時刻: 捨てた時刻に足す(前.完全に消した物を捨てた時刻, trash),
    }));
    if (!団体) return;
    try {
      const 一括 = 分けた一括(Firebaseの器.db);
      消すID.forEach((id) => {
        一括.delete(Firestore.doc(Firebaseの器.db, `groups/${団体}/trash`, id));
      });
      // 完了は待たない（deleteSession と同じ理由）
      一括.commit()
        .then(() => console.log('[Store] Cloud trash emptied'))
        .catch((誤り) => console.error('[Store] Error emptying cloud trash:', 誤り));
    } catch (誤り) {
      console.error('[Store] Error emptying cloud trash:', 誤り);
    }
  },
  deleteTrashItems: async (消すID) => {
    if (!消すID || 消すID.length === 0) {
      console.warn('[Store] deleteTrashItems called with no IDs');
      return;
    }
    try {
      const { trash: ごみ箱, activeGroupId: 団体 } = 状態();
      console.log('[Store] Deleting trash items:', 消すID);
      const 残り = (ごみ箱 || []).filter((記録) => 記録 && !消すID.includes(記録.id));
      // emptyTrash と同じく、完全に消したことを控えておく
      const 消すもの = 消すID.filter(Boolean);
      const 控え = Object.assign({}, 状態().permanentlyDeleted);
      消すもの.forEach((id) => {
        控え[id] = Date.now();
      });
      // emptyTrash と同じ理由で、通信できるかでは止めない
      書く((前) => ({
        trash: 残り,
        permanentlyDeleted: 控え,
        完全に消した物を捨てた時刻: 捨てた時刻に足す(
          前.完全に消した物を捨てた時刻,
          (ごみ箱 || []).filter((記録) => 記録 && 消すもの.includes(記録.id))
        ),
      }));
      if (!団体) {
        console.warn('[Store] Skipping cloud deletion: activeGroupId が無い');
        return;
      }
      if (消すもの.length === 0) return;
      const 一括 = Firestore.writeBatch(Firebaseの器.db);
      消すもの.forEach((id) => 一括.delete(Firestore.doc(Firebaseの器.db, `groups/${団体}/trash`, id)));
      一括.commit()
        .then(() => console.log('[Store] Successfully deleted trash items from cloud'))
        .catch((誤り) => console.error('[Store] Delete trash items error:', 誤り));
    } catch (誤り) {
      console.error('[Store] Delete trash items error:', 誤り);
    }
  },
  deleteMultipleSessions: async (消すID) => {
    const 消す記録 = 状態().sessions.filter((記録) => 消すID.includes(記録.id));
    const 残り = 状態().sessions.filter((記録) => !消すID.includes(記録.id));
    書く({
      sessions: 残り,
      trash: [
        // 同じ記録がもうゴミ箱にあれば外してから足す（deleteSession と同じ。2026-11-26）
        ...状態().trash.filter((記録) => 記録 && !消す記録.some((消す) => 消す.id === 記録.id)),
        ...消す記録.map((記録) =>
          Object.assign({}, 記録, { syncStatus: '未同期', pendingDelete: true, deletedAt: Date.now() })
        ),
      ],
    });
    try {
      const 団体 = 状態().activeGroupId;
      const 手元にある = new Set(消す記録.map((記録) => 記録.id));
      const 消すだけ = 分けた一括(Firebaseの器.db);
      消すID
        .filter((id) => !手元にある.has(id))
        .forEach((id) => 消すだけ.delete(Firestore.doc(Firebaseの器.db, `groups/${団体}/sessions`, id)));
      const 移すもの = 消す記録.map((記録) => ({ id: 記録.id, 中身: ゴミ箱へ送る記録(記録) }));
      Promise.all([記録を移す(状態, 団体, 'ゴミ箱へ', 移すもの), 消すだけ.commit()]).catch((誤り) =>
        console.error('Batch Delete Error:', 誤り)
      );
    } catch (誤り) {
      console.error('Batch Delete Error:', 誤り);
    }
  },
  restoreSession: async (記録ID) => {
    const ごみ箱 = Array.isArray(状態().trash) ? 状態().trash : [];
    const 戻す記録 = ごみ箱.find((記録) => 記録 && 記録.id === 記録ID);
    if (!戻す記録) return;
    const 戻した形 = Object.assign({}, 戻す記録, {
      // 送信が済むまでは「未同期」にしておく。こうしないと、通信できない
      // ときに復元がクラウドへ届かないまま同期済み扱いになり、次の全件取得
      // でゴミ箱へ戻ってしまう。
      syncStatus: '未同期',
      // ゴミ箱側の印は記録に持ち込まない
      pendingDelete: undefined,
    });
    const 今の記録 = Array.isArray(状態().sessions) ? 状態().sessions : [];
    // 戻したなら、完全に消した控えからも外す。残っていると画面に出なくなる
    const 控え = Object.assign({}, 状態().permanentlyDeleted);
    delete 控え[記録ID];
    書く({
      trash: ごみ箱.filter((記録) => 記録 && 記録.id !== 記録ID),
      // 同じ id が手元にも残っていれば（未同期のまま別の端末で捨てられた）入れ替える。足すと二重になる
      sessions: [戻した形, ...今の記録.filter((記録) => !記録 || 記録.id !== 記録ID)],
      permanentlyDeleted: 控え,
    });
    try {
      // 雲には同期済みとして書き、届いたら手元も同期済みにする（雲へ送る記録）
      記録を移す(状態, 状態().activeGroupId, '記録へ', [{ id: 記録ID, 中身: 雲へ送る記録(戻した形) }])
        .then(() => 届いた記録を同期済みに(書く, [戻した形]))
        .catch((誤り) => console.error('Restore Session Error:', 誤り));
    } catch (誤り) {
      console.error('Restore Session Error:', 誤り);
    }
  },
  restoreTrashItems: async (戻すID) => {
    if (!戻すID || 戻すID.length === 0) return;
    const ごみ箱 = 状態().trash || [];
    const 戻す記録 = ごみ箱.filter((記録) => 戻すID.includes(記録.id));
    const 残り = ごみ箱.filter((記録) => !戻すID.includes(記録.id));
    const 戻した形 = 戻す記録.map((記録) =>
      Object.assign({}, 記録, {
        syncStatus: '未同期',
        // ゴミ箱側の印は記録に持ち込まない
        pendingDelete: undefined,
      })
    );
    // restoreSession と同じく、完全に消した控えから外す
    const 控え = Object.assign({}, 状態().permanentlyDeleted);
    戻すID.forEach((id) => delete 控え[id]);
    書く({
      trash: 残り,
      // 同じ id が手元にも残っていれば入れ替える（restoreSession と同じ）
      sessions: [
        ...戻した形,
        ...(状態().sessions || []).filter((記録) => !記録 || !戻すID.includes(記録.id)),
      ],
      permanentlyDeleted: 控え,
    });
    try {
      const 移すもの = 戻した形.map((記録) => ({ id: 記録.id, 中身: 雲へ送る記録(記録) }));
      記録を移す(状態, 状態().activeGroupId, '記録へ', 移すもの)
        .then(() => 届いた記録を同期済みに(書く, 戻した形))
        .catch((誤り) => console.error('Restore Trash Items Error:', 誤り));
    } catch (誤り) {
      console.error('Restore Trash Items Error:', 誤り);
    }
  },
  updateState: (変更) => {
    書く(変更);
  },
  /**
   * 保存済みの記録をいま直せるか（12/12 本人「通信中だけ」）。雲にある記録は、オフラインの間は直さない
   * （オフラインで直して、あとで送ると、その間にほかの端末が直した項目とぶつかる）。雲にまだ無い記録
   * （オフラインで付けて、まだ一度も送れていない記録）は、ぶつからないのでいつでも直せる
   */
  記録を今直せるか: (記録ID) => {
    const 記録 = (状態().sessions || []).find((記録1件) => 記録1件 && 記録1件.id === 記録ID);
    return !!状態().isNetworkOnline || !雲にある記録か(状態, 記録);
  },
  /** オフラインのために止めた操作を、下の札（OfflineIndicator）で知らせる。押すたびに出し直す */
  オフラインで止めたと知らせる: (文) => 書く({ オフラインの知らせ: { 文, 時刻: Date.now() } }),
  updateSession: async (記録ID, 変更) => {
    const 今の記録 = 状態().sessions || [];
    const 位置 = 今の記録.findIndex((記録) => 記録 && 記録.id === 記録ID);
    if (位置 === -1) return;
    const 元の記録 = 今の記録[位置];
    if (
      状態().activeRole === 'member' &&
      !役の決まり.できるか(状態(), '記録を直す') &&
      変更.archers &&
      変更.archers.length < 元の記録.archers.length
    ) {
      console.warn('[updateSession] Prevented accidental data stripping in member mode');
      return;
    }
    // 送信が済むまでは「未同期」にしておく。こうしないと、通信できない
    // ときに編集がクラウドへ届かないまま同期済み扱いになり、他の記録が
    // 更新された拍子にクラウドの古い写しで上書きされて編集が消える。
    const 直した記録 = Object.assign(
      {},
      元の記録,
      変更,
      // 射手を直したら、名前の一覧も作り直す（保存と同じ作り方）。作り直さないと、
      // 履歴で人を差し替えたり消したりしても、前の人の名前で検索に引っかかり続けた
      変更.archers && !変更.archerNames ? { archerNames: 名前の一覧(変更.archers) } : null,
      {
        lastModified: Date.now(),
        syncStatus: '未同期',
      }
    );
    const 直した一覧 = [...今の記録];
    直した一覧[位置] = 直した記録;
    書く({ sessions: 直した一覧 });
    const 団体 = 状態().activeGroupId;
    if (!団体) return;
    // 雲にある記録なら、直した項目を控える（端末に残す）。雲へは直した項目だけを送る（手元を丸ごと送ると、ほかの端末で
    // 直したばかりの項目を古い写しで戻す。12/11）。雲にまだ無い記録は控えず、丸ごと送る（同期の送り直しも丸ごと）
    const 直す項目 = Object.keys(変更).concat(変更.archers ? ['archerNames'] : []);
    if (雲にある記録か(状態, 元の記録)) {
      // 射手を初めて直したときは、直す前の射手も控える（送るときに、雲の今の射手へ直した分だけを重ねる）
      const 前の控え = (状態().直した項目の控え || {})[記録ID];
      const 初めて = !!変更.archers && !(前の控え && 前の控え.項目.includes('archers'));
      const 添え = 初めて ? { 元の射手: 元の記録.archers } : {};
      // 出欠は、直した人の分だけを控えて送る（ほかの端末が同時に直した人の分を戻さない）。前から控えていれば足す。
      // 前の控えが丸ごとの分（null・前の版の控え）なら、丸ごとのまま
      if (変更.attendance) {
        const 控えていた = 前の控え && 前の控え.項目.includes('attendance');
        const 分 = 出欠の変わった分(元の記録.attendance, 変更.attendance);
        添え.出欠 = 分 && (!控えていた || 前の控え.出欠) ? { ...(控えていた && 前の控え.出欠), ...分 } : null;
      }
      直した項目を控える(書く, 状態, 記録ID, 直す項目, undefined, 添え);
    }
    if (状態()._pendingUpdateTimers[記録ID]) clearTimeout(状態()._pendingUpdateTimers[記録ID]);
    const 予約 = setTimeout(() => {
      // タイマーの控えは先に片付ける。通信できないと送信は終わらないので、
      // 送信の完了を待って片付けると残り続けてしまう。
      書く((前) => {
        const 予約の表 = Object.assign({}, 前._pendingUpdateTimers);
        delete 予約の表[記録ID];
        return { _pendingUpdateTimers: 予約の表 };
      });
      const 記録 = 状態().sessions.find((記録1件) => 記録1件 && 記録1件.id === 記録ID);
      if (!記録) return;
      const 控え = (状態().直した項目の控え || {})[記録ID];
      // 控えが無く同期済みなら、送るものは無い（0.8 秒のうちに同期の送り直し（5 分ごと・引いて更新など）が直した項目を
      // 届けて控えを外した）。全部の項目を送ると、そのあいだにほかの端末が直した日付などを手元の古い写しで戻した（12/13 の点検）
      if (!控え && 記録.syncStatus !== '未同期') return;
      // 送信の完了は待たない。届いたら、送った版のままなら同期済みにし、控えを外す。届かなければ、控えと未同期の印が
      // 残り、つながったときの同期で送り直す
      const 送り = 控え
        ? 直した項目を送る(書く, 状態, 団体, 記録ID)
        : Firestore.updateDoc(
            Firestore.doc(Firebaseの器.db, `groups/${団体}/sessions`, 記録ID),
            雲へ送る記録(記録)
          ).then(() => ({ 記録, 控え: null }));
      送り.then((送った) => {
        if (!送った) return;
        console.log(`[Store] Debounced sync finished for ${記録ID}`);
        届いた記録を同期済みに(書く, [送った.記録]);
        if (送った.控え) 直した項目の控えを外す(書く, 状態, 記録ID, 送った.控え.回);
      }).catch((誤り) => {
        console.error('Update Session Sync Error:', 誤り);
      });
    }, 800);
    書く((前) => ({
      _pendingUpdateTimers: Object.assign({}, 前._pendingUpdateTimers, { [記録ID]: 予約 }),
    }));
  },
  setSubstitution: (射手ID, 番, 名前, 部員ID) => {
    if (状態().書き換えを止めるか()) return;
    // 交代も一手として積む。積まないと、○×の取り消しを続けたときに
    // 交代を入れる前の控えまで戻り、交代ごと巻き添えで消えていた。
    // 射数の変更（setShotsPerRound）と同じ考え方
    const 変える前 = Array.isArray(状態().archers) ? 状態().archers : [];
    const 交代の中身 = (一覧) => {
      const 射手 = (一覧 || []).find((射手1人) => 射手1人 && 射手1人.id === 射手ID);
      if (!射手) return '';
      return JSON.stringify([射手.substitutions || {}, 射手.substitutionIds || {}]);
    };
    const 前の交代 = 交代の中身(変える前);
    // 名前が空なら、その射の交代を外す
    const 入れる = 名前 !== '';
    const 直した = 変える前.map((射手) => {
      if (!射手 || 射手.id !== 射手ID) return 射手;
      const 交代 = Object.assign({}, 射手.substitutions || {});
      const 交代の部員 = Object.assign({}, 射手.substitutionIds || {});
      if (入れる) 交代[番] = 名前;
      else delete 交代[番];
      if (入れる && 部員ID) 交代の部員[番] = 部員ID;
      else delete 交代の部員[番];
      return Object.assign(
        {},
        射手,
        { substitutions: 交代, lastModified: Date.now() },
        // 外すときに部員の控えがもともと無ければ、空の控えを足さない
        入れる || 射手.substitutionIds ? { substitutionIds: 交代の部員 } : null
      );
    });
    // 同じ内容を選び直したときは積まない。押しても何も起きない
    // 一手が挟まり、取り消しが空振りして見える
    const 交代が変わる = 交代の中身(直した) !== 前の交代;
    書く(
      Object.assign(
        { archers: 直した, lastLocalChange: Date.now() },
        交代が変わる ? { historyStack: [...状態().historyStack, 変える前], redoStack: [] } : null
      )
    );
    const { isLiveActive, liveSessionName, shotsPerRound } = 状態();
    if (isLiveActive && liveSessionName) ライブへ盤面を送る(liveSessionName, 直した, shotsPerRound);
  },
  setShotsPerRound: (頼んだ本数) => {
    if (状態().書き換えを止めるか()) return;
    // 射数は 1〜500 の整数（記録画面の手入力と同じ上限）。数でないもの・0 以下は受けない
    const 数 = Number(頼んだ本数);
    if (!Number.isFinite(数) || 数 < 1) return;
    const 本数 = Math.min(500, Math.trunc(数));
    // 射数を減らすと○×を切り捨てる。取り消しで戻せるよう、変える前の
    // 盤面を一手として積む。控えの○×の長さがそのときの射数になるので、
    // 取り消し側はそれを見て射数ごと戻す（射手も計も無い表は読めないので、射数も控える。一手の控え）
    const 変える前 = Array.isArray(状態().archers) ? 状態().archers : [];
    const 前の本数 = 状態().shotsPerRound;
    const 射数が変わる = 本数 !== 前の本数;
    const 直した = 変える前.map((射手) => {
      if (!射手 || 射手.isSeparator) return 射手;
      const 今の印 = Array.isArray(射手.marks) ? 射手.marks : [];
      const 新しい印 = [...今の印];
      if (本数 > 今の印.length) {
        新しい印.push(...Array(本数 - 今の印.length).fill(''));
      } else {
        新しい印.splice(本数);
      }
      // 減らしたときは、切り捨てた射の途中交代（射番 → 氏名・id）も落とす。残すと、無い射の交代が
      // 出欠や分析に数えられ、射数を戻したときに覚えのない交代が出てくる
      const 範囲の交代 = (表) => {
        if (!表 || typeof 表 !== 'object') return null;
        const 残す = {};
        let 落とした = false;
        for (const 番 of Object.keys(表)) {
          if (Number(番) < 本数) 残す[番] = 表[番];
          else 落とした = true;
        }
        return 落とした ? 残す : null;
      };
      const 交代 = 範囲の交代(射手.substitutions);
      const 交代のid = 範囲の交代(射手.substitutionIds);
      return Object.assign(
        {},
        射手,
        { marks: 新しい印, lastModified: Date.now() },
        // 減らしたときは、切り捨てた射の矢所も落とす（残すと分析に混ざる）
        Array.isArray(射手.arrowLocations) && 射手.arrowLocations.length > 本数
          ? { arrowLocations: 射手.arrowLocations.slice(0, 本数) }
          : null,
        交代 ? { substitutions: 交代 } : null,
        交代のid ? { substitutionIds: 交代のid } : null
      );
    });
    書く(
      Object.assign(
        { shotsPerRound: 本数, archers: 直した, lastLocalChange: Date.now() },
        // 同じ射数を選び直したときは積まない。押しても何も起きない
        // 一手が挟まり、取り消しが空振りして見える
        射数が変わる
          ? { historyStack: [...状態().historyStack, 一手の控え(変える前, 前の本数)], redoStack: [] }
          : null
      )
    );
    const { isLiveActive, liveSessionName } = 状態();
    if (isLiveActive && liveSessionName) ライブへ盤面を送る(liveSessionName, 直した, 本数);
  },
  // 記録画面を開いたとき。雲との同期はしない（起動時の取り込み・見張り・5 分ごとの同期が受け持つ。
  // 開くたびに同期すると、起動の直後に同じものを読み直していた）
  loadData: () => {
    状態().checkOfflineSave();
  },
  // オフライン保存が効いているかを確かめ、効いていなければ画面に出す文言を持たせる。
  // 効いていない状態で電波の無い場所で保存すると、画面を閉じた時点で
  // 送信待ちごと記録が失われるため、黙って進ませない。
  checkOfflineSave: async () => {
    try {
      await waitForDb();
      const 控えの様子 = require('./db').persistence || {};
      if (控えの様子.state === 'ok' || 控えの様子.state === 'pending') {
        if (状態().offlineSaveWarning) {
          書く({ offlineSaveWarning: null });
        }
        return;
      }
      const 文 =
        控えの様子.state === 'multipleTabs'
          ? 'この記録画面が複数のタブで開かれているため、電波のない場所での保存が保護されません。他のタブを閉じて開き直してください。'
          : 'このブラウザでは電波のない場所での保存が保護されません。通信できる場所で保存してください。';
      console.warn('[Store] オフライン保存が無効です:', 控えの様子);
      書く({ offlineSaveWarning: 文 });
    } catch (誤り) {
      console.warn('[Store] オフライン保存の確認に失敗:', 誤り);
    }
  },
  clearAllData: () =>
    書く({
      sessions: [],
      members: [],
      alumni: [],
      trash: [],
      archers: [],
    }),
});

module.exports = { 記録の操作 };
