'use strict';

const 役の決まり = require('./yaku');
const 個人ID = require('./kojinId');

/**
 * 店の操作のうち、部員（名簿）を扱うもの：足す・直す・消す、逆引き表、名前のずれを直す、個人IDをそろえる、弓具。
 * （2026-10-05 に useScoreStore.js から分けた。店の名指しは 場.店 にした）
 * 店（useScoreStore.js）が ...部員の操作(書く, 状態, そのまま書く) で広げる。
 */
const {
  Alert,
  Firebaseの器,
  Firestore,
  generateUUID,
  waitForDb,
  ライブへ盤面を送る,
  名前の整合,
  雲にある記録か,
  場,
  送った版に印を付ける,
  送った版の表,
  雲から読んだか,
  名簿へ書く形,
  直した項目を控える,
  直した項目の控えを外す,
  直した項目が届いた,
  送れなかったと控える,
} = require('./storeShared');
const 学 = require('./gakunen');
const 区 = require('./kubun');

/**
 * 逆引き表（member_lookup）を合わせた跡。店ごとに持つ（状態 を鍵にする）。端末には残さない：
 * 起動して最初は必ず雲を読む（ほかの端末が表を変えていることがある）
 *   済み … 最後に雲と合わせ終えたときの名簿と削除の控えの印。同じなら読まない
 *   走っている・もう一度 … 同時に 2 本走らせない。走っている間に呼ばれたら、終わってから 1 回だけ見直す
 */
const 逆引きの跡 = new WeakMap();
const 逆引きの印 = (団体, 部員たち, 削除の控え) =>
  JSON.stringify([
    団体,
    (部員たち || [])
      .filter((部員) => 部員 && 部員.id)
      .map((部員) => 部員.id)
      .sort(),
    Object.keys(削除の控え || {}).sort(),
  ]);

/**
 * 記録の射手の並びに、メンバーの直した項目（名前・性別・学年）を写す。部員に結び付いた射手（memberId）だけ。
 * 途中交代で入った人は、名前だけ（交代の欄は名前しか持たない）。
 * 変更 には直した項目だけを入れる（名前だけ直したのに、昔の記録の学年を今の学年で上書きしない）
 */
function 部員の射手を直す(射手たち, 部員ID, 変更) {
  let 触った = false;
  const 直した射手 = (射手たち || [])
    .map((射手) => {
      if (!射手 || 射手.memberId !== 部員ID) return 射手;
      触った = true;
      // 直した項目だけを写す。直していない項目に射手の値をそのまま書き戻すと、射手に無い項目が undefined になり、
      // 雲（Firestore）に断られて名前も届かなかった（12/12 の見直し。前は送る前に undefined を落としていた）
      const 写す = {};
      for (const 鍵 of ['name', 'gender', 'grade']) if (変更[鍵] !== undefined) 写す[鍵] = 変更[鍵];
      return Object.assign({}, 射手, 写す, { lastModified: Date.now() });
    })
    .map((射手) => {
      if (射手 && 射手.substitutionIds) {
        let 交代を直した = false;
        const 交代 = Object.assign({}, 射手.substitutions || {});
        Object.entries(射手.substitutionIds).forEach(([番, id]) => {
          const 添字 = Number(番);
          if (id === 部員ID && 変更.name !== undefined) {
            交代[添字] = 変更.name;
            交代を直した = true;
          }
        });
        if (交代を直した) {
          触った = true;
          return Object.assign({}, 射手, { substitutions: 交代, lastModified: Date.now() });
        }
      }
      return 射手;
    });
  return { 直した射手, 触った };
}

/**
 * 名前の送り残し（店の 名前の送り残し。端末に残す）：メンバーを直したとき、雲の記録の射手を直しに行く先。
 * { 団体, 置き場（sessions・trash）, id（記録）, 部員ID, 項目（直した項目の名前） }。
 * 雲の記録は、雲のいまの中身を読んで射手だけを直す（取引）ので、電波が無いと書けない。送る前に控え、書けたら外し、
 * 電波が戻ったとき・同期が終わったとき（開き直したときも）に残りを送り直す（12/12 本人「直して」。
 * 前は書けなかった記録は雲に前の名前のまま残り、名前を直した端末では手元の記録がもう新しい名前なので、ずれも見つからなかった）
 */
const 送り残しの鍵 = (先) => `${先.団体}/${先.置き場}/${先.id}/${先.部員ID}`;
/** 足すたびに新しくする印。送っている間に同じ先へまた足されたら（続けて直した）、送り終えても外さない */
let 送り残しの回 = 0;
function 送り残しに足す(書く, 状態, 足すもの) {
  const 表 = new Map((状態().名前の送り残し || []).map((先) => [送り残しの鍵(先), 先]));
  for (const 先 of 足すもの) {
    const 前 = 表.get(送り残しの鍵(先));
    表.set(
      送り残しの鍵(先),
      Object.assign({}, 前 || 先, {
        項目: [...new Set([...((前 && 前.項目) || []), ...先.項目])],
        回: ++送り残しの回 + '-' + Date.now(),
      })
    );
  }
  書く({ 名前の送り残し: [...表.values()] });
}
/** 送り終えた先を外す。送っている間に同じ先へまた足されていたら（続けて直した。回が違う）、残して次に送る */
function 送り残しから外す(書く, 状態, 先) {
  書く({
    名前の送り残し: (状態().名前の送り残し || []).filter(
      (残り) => !(送り残しの鍵(残り) === 送り残しの鍵(先) && 残り.回 === 先.回)
    ),
  });
}

/**
 * 個人ID は逆引き表（groups/{団体}/member_lookup/{個人ID} → memberId）にだけ置く（2026-11-04。C）。
 * 前は名簿の文書（members・alumni）にも personalId を置いていて、部員はみな名簿を読めるので全員の個人ID が見えた。
 * 持ち主の端末は逆引き表を読んで 個人IDの表（memberId → 個人ID）を店に持つ（メンバーのタブ・設定はここから）。
 * 部員の端末には届かない（決まりで逆引き表は持ち主だけが読める。自分の個人ID は自分の所属の証から読む）
 */
async function 逆引き表を読む(団体) {
  const 返り = await Firestore.getDocs(Firestore.collection(Firebaseの器.db, `groups/${団体}/member_lookup`));
  const 行たち = [];
  // 消した印の行（個人ID.消した行）は無いものとして扱う。番号は使用済みとして残す（同じ番号を配り直さない）
  const 使った番号 = [];
  返り.forEach((文書) => {
    使った番号.push(文書.id);
    if (個人ID.生きている行か(文書.data()))
      行たち.push(Object.assign({}, 文書.data() || {}, { 個人ID: 文書.id, ref: 文書.ref }));
  });
  return { 行たち, 使った番号, 雲から: 雲から読んだか(返り) };
}

/**
 * いま、この団体の個人ID の表を持ってよい人か（団体アカウントか、管理者モードで個人ID を見られる役の人）。表を読み終えて店に
 * 置く直前に見る。団体だけを見ると、読んでいる間に同じ団体の部員で入り直したり管理者モードを切ったりしたとき、
 * ほかの人の個人ID が部員の端末に入った（2026-12-31）
 */
const 表を持てるか = (状態, 団体) =>
  状態().activeGroupId === 団体 &&
  (状態().activeRole === 'group' || 役の決まり.できるか(状態(), '個人IDを見る'));

/** 逆引き表の行から 個人IDの表（memberId → 個人ID）を作る。招待の合言葉は入れない。同じ人に 2 つあれば 6 字を選ぶ */
function 個人IDの表を作る(行たち) {
  const 表 = {};
  for (const 行 of 行たち || []) {
    if (!行 || 行.招待 === true || !行.memberId || !個人ID.個人IDの形か(行.個人ID)) continue;
    const 前 = 表[行.memberId];
    if (!前 || (!個人ID.新しい形.test(前) && 個人ID.新しい形.test(行.個人ID))) 表[行.memberId] = 行.個人ID;
  }
  return 表;
}

/** メンバー（卒業生も）を雲へ書く形にする。雲には「同期済み」として書く（記録と同じ） */
const 雲へ送る人 = (人) =>
  Object.assign({}, 名簿へ書く形(人), { lastModified: Firestore.serverTimestamp(), syncStatus: '同期済み' });

/**
 * 部員の端末（個人ログイン）から雲へ書く形。部員が触れるのは自分の弓具だけなので、弓具だけを送る。
 * 名簿を丸ごと送ると、団体が直した名前・学年を部員の端末の古い写しで戻してしまう
 */
const 弓具だけ送る形 = (人) => ({
  equipments: 人.equipments || [],
  lastModified: Firestore.serverTimestamp(),
});

/**
 * 弓具の「足した・消した」（控えの 弓具。[{ 足す: 記録 } | { 消す: 記録 }]）を、雲の今の一覧に当てる形。
 * 前は手元の一覧を丸ごと送っていて、2 台で同じ人の弓具を触ると（片方が圏外だった・まだ届いていなかった）、
 * 先に足したほうが消え、消したほうが戻った（2027-01-01）。並びは画面がいつも日付で並べ直すので、決めなくてよい
 * @returns {any[]} equipments に書く値。足す・消すの両方があれば 2 つ
 */
const 弓具の当て方 = (手たち) => {
  const 消す = 手たち.filter((手) => 手.消す).map((手) => 手.消す);
  const 足す = 手たち
    .filter((手) => 手.足す && !消す.some((記録) => 記録.id === 手.足す.id))
    .map((手) => 手.足す);
  return [
    ...(足す.length ? [Firestore.arrayUnion(...足す)] : []),
    ...(消す.length ? [Firestore.arrayRemove(...消す)] : []),
  ];
};

/** 雲へ届いたメンバーを、送った版のまま手元に残っていれば同期済みにする */
const 届いた人を同期済みに = (書く, 送った人たち) => {
  const 版 = 送った版の表(送った人たち);
  書く((前) => ({ members: 送った版に印を付ける(前.members, 版) }));
};

/** 個人ID の表を読めず、名簿に足すのと同じ一括でだけ個人ID の行を作れる役か（合言葉を入れていない運営など） */
const 行と一緒に足す役か = (状態) =>
  状態().activeRole === 'member' && !役の決まり.できるか(状態(), '個人IDを見る');
/**
 * 名簿の文書と、その人の個人ID の行を 1 つの一括で書く（決まりは「同じ一括で今作る人の行を作る」だけ許す。11/19 本人
 * 「運営が足した人には、いつもその場で個人IDを付ける」）。もう雲にいる人は決まりが断るので、名簿だけを書く
 */
async function 行と一緒に足す(状態, 部員) {
  const 団体 = 状態().activeGroupId;
  const 名簿の文書 = Firestore.doc(Firebaseの器.db, `groups/${団体}/members`, 部員.id);
  let 一括;
  try {
    const 新しいID = 個人ID.個人IDを作る(Object.values(状態().個人IDの表 || {}));
    一括 = Firestore.writeBatch(Firebaseの器.db);
    一括.set(名簿の文書, 雲へ送る人(部員));
    一括.set(Firestore.doc(Firebaseの器.db, `groups/${団体}/member_lookup`, 新しいID), {
      memberId: 部員.id,
      形: 個人ID.逆引きの形,
      updatedAt: new Date(),
    });
  } catch (誤り) {
    一括 = null;
    console.warn('[Store] 個人ID を作れませんでした（名簿だけ送る）', 誤り && 誤り.message);
  }
  try {
    if (一括) return await 一括.commit();
  } catch (誤り) {
    if (!String((誤り && 誤り.code) || '').includes('permission-denied')) throw 誤り;
  }
  await Firestore.setDoc(名簿の文書, 雲へ送る人(部員));
}

/** 足す人の形（addMember と まとめて足す で同じ） */
function 新しい人を作る(状態, 名前, 性別, 学年, 期, 足すもの) {
  const 整えた名前 = 名前 ? 名前.trim() : '';
  // 個人ID は名簿の文書に置かない。逆引き表に振る（送ったあとの ensurePersonalIds）
  const 新しい部員 = {
    id: generateUUID(),
    name: 整えた名前,
    gender: 性別,
    grade: 学年,
    // 期を使わない団体・その他の人には期を付けない（前は既定の 1 期から逆算して 0 期・−1 期が入っていた）
    termKi:
      期 ||
      (状態().useTerm && 学.期を付ける学年か(学年) ? 学.学年の期(状態().currentFreshmanTerm, 学年) : null),
    lastModified: Date.now(),
    syncStatus: '未同期',
  };
  const 足す = 足すもの || {};
  if (Array.isArray(足す.divisionIds) && 足す.divisionIds.length)
    新しい部員.divisionIds = 区.付けられる区分(足す.divisionIds, 状態().divisions);
  if (Number.isFinite(足す.joinedYear)) 新しい部員.joinedYear = 足す.joinedYear;
  return 新しい部員;
}

/**
 * 直したメンバーの項目（店の 直したメンバーの項目。端末に残す）：雲にいる人を直したとき、まだ雲へ届いていない項目の名前。
 * { [部員ID]: { 項目: [...], 回 } }。雲へは直した項目だけを送る（直してすぐ送るときも、同期で送り直すときも）。
 * 記録の 直した項目の控え と同じ形（storeShared）。前は手元の写しを丸ごと送っていて（同期の送り直しは上書き）、
 * 電波の無い所で直した人を、そのあいだにほかの端末が直した名前・学年や本人が足した弓具ごと古い写しで戻し、
 * ほかの端末で消した人を生き返らせた（12/12 の点検で再現）。雲にまだいない人（足して送れていない人）は控えず、丸ごと送る
 */
const 直した人の置き場 = '直したメンバーの項目';
/** 雲にいる人か（ほかの端末とぶつかりうるか）。同期済みか、直した項目の控えがあれば雲にいる */
const 雲にいる人か = (状態, 人) =>
  !!人 && (人.syncStatus !== '未同期' || !!(状態()[直した人の置き場] || {})[人.id]);
/** 直す中身のうち、値が前と変わった項目の名前（編集の窓は名前・性別・学年・期・区分を毎回まとめて渡す） */
const 変わった項目 = (前, 直す中身) => {
  const 形 = (値) => JSON.stringify(値 === undefined ? null : 値);
  return Object.keys(直す中身).filter((鍵) => 形(直す中身[鍵]) !== 形((前 || {})[鍵]));
};
/** 直した項目だけを雲へ書く形。個人ID は名簿の文書に置かない（名簿へ書く形 と同じ） */
const 直した項目だけの形 = (人, 項目たち) => {
  const 形 = { lastModified: Firestore.serverTimestamp(), syncStatus: '同期済み' };
  for (const 鍵 of 項目たち || []) {
    if (['personalId', 'id', 'syncStatus', 'lastModified'].includes(鍵) || 人[鍵] === undefined) continue;
    形[鍵] = 人[鍵];
  }
  return 形;
};
/**
 * 直した人を雲へ送る。直した項目の控えがあればその項目だけ、無ければ（雲にまだいない人）丸ごと。部員の端末
 * （メンバーを管理できない）は自分の弓具だけ。届いたら同期済みにして控えを外す。控えがあるのに雲にその人が
 * もういない（ほかの端末で消した）ときは、控えを外して手元からも外す（消したほうを勝たせる）。
 * 控えが無く同期済みの人は、送るものが無いので送らない（直して 0.3 秒のうちに弓具も直すと、弓具の送りが直した項目を
 * 届けて控えを外す。そのあと出る 0.3 秒の送りが丸ごと送り、そのあいだにほかの端末が直した名前などを戻していた。12/13 の点検）
 */
function 直した人を送る(書く, 状態, 部員ID, 名) {
  const 部員 = (状態().members || []).find((一人) => 一人 && 一人.id === 部員ID);
  const 団体 = 状態().activeGroupId;
  if (!部員 || !団体) return Promise.resolve();
  const 控え = (状態()[直した人の置き場] || {})[部員ID];
  const 管理できる = 役の決まり.できるか(状態(), 'メンバーを管理する');
  if (管理できる && !控え && 部員.syncStatus !== '未同期') return Promise.resolve();
  const 中身 = !管理できる
    ? 弓具だけ送る形(部員)
    : 控え
      ? 直した項目だけの形(部員, 控え.項目)
      : 雲へ送る人(部員);
  const 文書 = Firestore.doc(Firebaseの器.db, `groups/${団体}/members`, 部員ID);
  // 弓具は、足した・消した分だけを当てる（控えの 弓具 が無いのは、前の版で直して送れていない人。丸ごと送る）
  const [弓具, 残りの弓具] = 控え && 控え.弓具 ? 弓具の当て方(控え.弓具) : [];
  const 送る形 = 弓具 ? Object.assign({}, 中身, { equipments: 弓具 }) : 中身;
  let 送り;
  if (残りの弓具) {
    // 同じ欄に足すと外すは 1 度に書けないので、2 つに分けて一括で送る
    const 一括 = Firestore.writeBatch(Firebaseの器.db);
    一括.update(文書, 送る形);
    一括.update(文書, { equipments: 残りの弓具, lastModified: Firestore.serverTimestamp() });
    送り = 一括.commit();
  } else 送り = Firestore.updateDoc(文書, 送る形);
  return 送り
    .then(() => {
      if (控え) 直した項目が届いた(書く, 状態, 'members', 部員ID, 控え.回, 直した人の置き場);
      else 届いた人を同期済みに(書く, [部員]);
    })
    .catch((誤り) => {
      if (控え && String((誤り && 誤り.code) || '').includes('not-found') && 状態().activeGroupId === 団体) {
        console.warn(`[Store] ${名}: 雲にもういない人でした（ほかの端末で消した）。手元からも外します`);
        直した項目の控えを外す(書く, 状態, 部員ID, 控え.回, 直した人の置き場);
        書く((前) => ({ members: (前.members || []).filter((一人) => !一人 || 一人.id !== 部員ID) }));
        return;
      }
      console.error(`${名} Sync Error:`, 誤り);
      送れなかったと控える(状態, '名簿の直し', 誤り);
    });
}

const 部員の操作 = (書く, 状態, そのまま書く) => ({
  /**
   * 部員を足す。足すもの … 区分（divisionIds）・入会した年（joinedYear。学年の無い団体）。
   * 区分は今の一覧にある id だけを残す（src/kubun.js の 付けられる区分）
   */
  addMember: (名前, 性別, 学年, 期, 足すもの) => {
    if (!状態().activeGroupId || !役の決まり.できるか(状態(), 'メンバーを管理する')) {
      Alert.alert(
        '権限エラー',
        'メンバーの追加は、団体のアカウントか、メンバーを管理できる役の人だけができます。'
      );
      return;
    }
    const 新しい部員 = 新しい人を作る(状態, 名前, 性別, 学年, 期, 足すもの);
    書く({ members: [...状態().members, 新しい部員], lastLocalChange: Date.now() });
    if (状態().activeGroupId) {
      const 団体 = 状態().activeGroupId;
      // 運営など役に「メンバー」のある個人ログインで、合言葉を入れていない（逆引き表を読めない）ときは、名簿の文書と
      // その人の個人ID の行を 1 つの一括で書く（決まりは「同じ一括で今作る人の行を作る」だけ許す。11/19 本人
      // 「運営が足した人には、いつもその場で個人IDを付ける」）。団体の口座・合言葉を入れた運営は、前のとおり ensurePersonalIds
      const 行も書く = 行と一緒に足す役か(状態);
      (行も書く
        ? 行と一緒に足す(状態, 新しい部員)
        : Firestore.setDoc(
            Firestore.doc(Firebaseの器.db, `groups/${団体}/members`, 新しい部員.id),
            雲へ送る人(新しい部員)
          )
      )
        .then(() => {
          届いた人を同期済みに(書く, [新しい部員]);
          // 足した人に個人ID を振る（逆引き表に書く）。一括で書いたときは振ってある
          if (!行も書く) return 状態().ensurePersonalIds();
        })
        .catch((誤り) => {
          console.error('Add Member Sync Error:', 誤り);
          送れなかったと控える(状態, '名簿に足す', 誤り);
        });
    }
  },
  /**
   * 名簿の貼り付け（src/MeiboModal.js・2026-12-29 本人）から、何人もまとめて足す。addMember を人数ぶん呼ぶと、
   * 1 人ごとに個人ID の表を読んで振り直すので、名簿は 1 回の一括で書き、個人ID は最後に 1 回で振る。
   * @param {{名前: string, 性別: string, 学年: number}[]} 人たち 200 人まで（src/meiboYomitori.js の 人数の上限）
   * @returns {number} 足した人数（足せなければ 0）
   */
  メンバーをまとめて足す: (人たち) => {
    const 足す人 = (人たち || []).filter((人) => 人 && String(人.名前 || '').trim());
    if (!足す人.length) return 0;
    if (!状態().activeGroupId || !役の決まり.できるか(状態(), 'メンバーを管理する')) {
      Alert.alert(
        '権限エラー',
        'メンバーの追加は、団体のアカウントか、メンバーを管理できる役の人だけができます。'
      );
      return 0;
    }
    // 個人ID の表を読めない役（合言葉を入れていない運営など）は、名簿と個人ID を 1 人ずつ同じ一括で書く決まり（addMember）
    if (状態().activeRole === 'member' && !役の決まり.できるか(状態(), '個人IDを見る')) {
      for (const 人 of 足す人) 状態().addMember(人.名前, 人.性別, 人.学年);
      return 足す人.length;
    }
    const 新しい人たち = 足す人.map((人) => 新しい人を作る(状態, 人.名前, 人.性別, 人.学年));
    書く({ members: [...状態().members, ...新しい人たち], lastLocalChange: Date.now() });
    const 団体 = 状態().activeGroupId;
    const 一括 = Firestore.writeBatch(Firebaseの器.db);
    for (const 人 of 新しい人たち)
      一括.set(Firestore.doc(Firebaseの器.db, `groups/${団体}/members`, 人.id), 雲へ送る人(人));
    一括.commit()
      .then(() => {
        届いた人を同期済みに(書く, 新しい人たち);
        return 状態().ensurePersonalIds();
      })
      .catch((誤り) => {
        console.error('Add Members Sync Error:', 誤り);
        送れなかったと控える(状態, '名簿に足す', 誤り);
      });
    return 新しい人たち.length;
  },
  updateMember: (部員ID, 変更) => {
    if (!状態().activeGroupId || !役の決まり.できるか(状態(), 'メンバーを管理する')) {
      Alert.alert(
        '権限エラー',
        'メンバーの編集は、団体のアカウントか、メンバーを管理できる役の人だけができます。'
      );
      return;
    }
    let 直す中身 = Object.assign({}, 変更);
    const 前の人 = 状態().members.find((部員) => 部員 && 部員.id === 部員ID);
    let 在籍から抜けた = false;
    // 卒業・退部にしたら、現役だった最後の年度を書き留める（出欠の画面が年度ごとの現役を決めるのに使う）。
    // 在籍に戻したら消す。前の形の卒業の印（graduationYear）も消す（src/gakunen.js の 在籍の状態）
    if (変更.enrollment !== undefined) {
      const 抜けた = 学.在籍.卒業 === 変更.enrollment || 学.在籍.退部 === 変更.enrollment;
      if (変更.leftYear === undefined) 直す中身.leftYear = 抜けた ? 学.年度() : null;
      直す中身.graduationYear = null;
      在籍から抜けた = 抜けた && !!前の人 && 学.現役か(前の人);
    }
    if (変更.grade !== undefined && 変更.termKi === undefined) {
      // 学年を変えたら期も合わせる（期を使う団体の在籍の学年だけ。その他にしたら期を空にする）
      if (!学.期を付ける学年か(変更.grade)) 直す中身.termKi = null;
      else if (状態().useTerm) 直す中身.termKi = 学.学年の期(状態().currentFreshmanTerm, 変更.grade);
    }
    // 送らない項目（undefined）は前の値のまま。残すと雲へ送るときに断られる
    //（期を使わない団体では画面が termKi: undefined を付けて送り、直した人が雲へ届いていなかった。10/25）
    for (const 鍵 of Object.keys(直す中身)) if (直す中身[鍵] === undefined) delete 直す中身[鍵];
    // 雲にいる人なら、値が変わった項目を控える（送るのも送り直すのも、この項目だけ。直した人を送る）。
    // 変わった項目が無くても控えを作る（無いと丸ごと送る道へ行く）
    if (雲にいる人か(状態, 前の人))
      直した項目を控える(書く, 状態, 部員ID, 変わった項目(前の人, 直す中身), 直した人の置き場);
    const 直した部員 = 状態().members.map((部員) =>
      部員.id === 部員ID
        ? Object.assign({}, 部員, 直す中身, { lastModified: Date.now(), syncStatus: '未同期' })
        : 部員
    );
    書く({ members: 直した部員, lastLocalChange: Date.now() });
    // 在籍から卒業・退部にしたら、ライブの合言葉を作り直す（2026-11-26 本人）。雲の名簿に在籍の印を先に届けてから作り直す
    //（届く前に作り直すと、その人がまだ団体を読めて新しい合言葉を受け取れてしまう）。在籍の印はいつもの同期でも送るが、
    // ここでは届くのを待つために名指しで書く（電波が無ければ、つながってから届き、そのあと作り直す）
    if (在籍から抜けた && Firebaseの器.db) {
      const 団体 = 状態().activeGroupId;
      // 在る人だけを直す（updateDoc）。setDoc の merge だと、圏外のあいだにほかの端末で消された人が、名前の無い
      // メンバーとして雲にできた（2026-12-31）
      Firestore.updateDoc(Firestore.doc(Firebaseの器.db, `groups/${団体}/members`, 部員ID), {
        enrollment: 直す中身.enrollment,
        leftYear: 直す中身.leftYear === undefined ? null : 直す中身.leftYear,
        graduationYear: null,
      })
        // 雲に届いたこの人は、手元ではまだ未同期のことがあるので、外した人の一覧に名指しで足す
        .then(() => 状態().activeGroupId === 団体 && 状態().ライブの合言葉を作り直す({ 足す人: [部員ID] }))
        .catch((誤り) =>
          console.warn('[Store] 在籍の印を送れず、ライブの合言葉を作り直せませんでした:', 誤り)
        );
    }
    if (変更.name !== undefined || 変更.gender !== undefined || 変更.grade !== undefined) {
      // 射手の並びに、直した項目（名前・性別・学年）だけを写す（部員の射手を直す）
      const 直した項目 = {};
      for (const 鍵 of ['name', 'gender', 'grade']) if (変更[鍵] !== undefined) 直した項目[鍵] = 変更[鍵];
      const 射手たちを直す = (射手たち) => 部員の射手を直す(射手たち, 部員ID, 直した項目);
      const 記録に写す = (一覧) => {
        let 変わった = false;
        const 直した一覧 = 一覧.map((記録) => {
          if (!記録 || !記録.archers) return 記録;
          const { 直した射手, 触った } = 射手たちを直す(記録.archers);
          if (!触った) return 記録;
          変わった = true;
          return Object.assign({}, 記録, {
            archers: 直した射手,
            archerNames: 名前の整合.射手の名前たち(直した射手),
            lastModified: Date.now(),
          });
        });
        return { 直した一覧, 変わった };
      };
      // いま記録している盤面（記録の画面）と、取り消しの控えにも写す。盤面は記録に保存するまで
      // sessions に入らないので、写さないと、名前を直しても記録の画面は古い名前のまま残っていた。
      // ライブ中なら、参加している人の画面にも新しい名前を送る
      {
        const 盤面 = Array.isArray(状態().archers) ? 状態().archers : [];
        const 盤 = 射手たちを直す(盤面);
        if (盤.触った) {
          const 控えを直す = (控え) =>
            Array.isArray(控え)
              ? 控え.map((一枚) => (Array.isArray(一枚) ? 射手たちを直す(一枚).直した射手 : 一枚))
              : 控え;
          書く({
            archers: 盤.直した射手,
            historyStack: 控えを直す(状態().historyStack),
            redoStack: 控えを直す(状態().redoStack),
            lastLocalChange: Date.now(),
          });
          const { isLiveActive, liveSessionName, shotsPerRound } = 状態();
          if (isLiveActive && liveSessionName)
            ライブへ盤面を送る(liveSessionName, 盤.直した射手, shotsPerRound);
        }
      }
      const 元の記録 = 状態().sessions;
      const 元のごみ箱 = 状態().trash;
      const { 直した一覧: 記録の一覧, 変わった: 記録が変わった } = 記録に写す(元の記録);
      const { 直した一覧: ごみ箱の一覧, 変わった: ごみ箱が変わった } = 記録に写す(元のごみ箱);
      const 変わった = 記録が変わった || ごみ箱が変わった;
      if (変わった) 書く({ sessions: 記録の一覧, trash: ごみ箱の一覧, lastLocalChange: Date.now() });
      if (変わった && 状態().activeGroupId) {
        // 雲の記録は、雲のいまの中身を読んで、この人の射手だけを直す（取引。名前のずれを直す と同じ形）。
        // 前は手元の写しを丸ごと（日付・○×・題も）書き戻していたので、ほかの端末で直したばかりの項目が
        // 手元の古い写しで戻った（12/11：別の端末で 12/05 → 12/03 に直した日付が、メンバーを直した端末の
        // 書き直しで 12/05 に戻った。メンバーを直した秒に、その人の入った記録が約 100 件まとめて書き直されていた）。
        // 雲にまだ無い記録（オフラインで付けて送れていない）は、雲へ書かない。手元は直したので、いつもの同期が丸ごと送る。
        // 雲にある記録は、直して送れていない（未同期）ときも直しに行く：いつもの同期は直した
        // 項目しか送らない（storeShared の 直した項目の控え）ので、ここで送らないと名前の変更が雲に届かない（12/12 の見直し）
        // 直す先は先に名前の送り残しへ控え、書けたら外す（電波が無い・途中で閉じたときは、戻ったときに送り直す）
        const 団体ID = 状態().activeGroupId;
        const 項目 = Object.keys(直した項目);
        const 直す先 = [];
        const 集める = (一覧, 元の一覧, 置き場) => {
          一覧.forEach((記録, 番) => {
            if (記録 === 元の一覧[番]) return; // 射手を直した記録だけ（直していない記録は同じ物のまま）
            if (!雲にある記録か(状態, 記録)) return;
            直す先.push({ 団体: 団体ID, 置き場, id: 記録.id, 部員ID, 項目 });
          });
        };
        if (記録が変わった) 集める(記録の一覧, 元の記録, 'sessions');
        if (ごみ箱が変わった) 集める(ごみ箱の一覧, 元のごみ箱, 'trash');
        if (直す先.length) {
          送り残しに足す(書く, 状態, 直す先);
          状態().名前の送り残しを送る();
        }
      }
    }
    if (状態().activeGroupId) {
      // 続けて直したときは、最後の 1 回だけ送る
      if (場.部員を送る予約[部員ID]) clearTimeout(場.部員を送る予約[部員ID]);
      場.部員を送る予約[部員ID] = setTimeout(() => {
        直した人を送る(書く, 状態, 部員ID, 'Update Member').finally(() => {
          delete 場.部員を送る予約[部員ID];
        });
      }, 300);
    }
  },
  deleteMember: (部員ID) => {
    if (!状態().activeGroupId || !役の決まり.できるか(状態(), 'メンバーを管理する')) {
      Alert.alert(
        '権限エラー',
        'メンバーの削除は、団体のアカウントか、メンバーを管理できる役の人だけができます。'
      );
      return;
    }
    // 消したことを控えに残す。送信が失われても、次の受け取りで
    // 復活させないため。クラウドから消えたのを確かめてから控えを外す
    const 控え = Object.assign({}, 状態().deletedMembers);
    控え[部員ID] = Date.now();
    const 消す人 = 状態().members.find((部員) => 部員 && 部員.id === 部員ID);
    const 表の個人ID = (状態().個人IDの表 || {})[部員ID];
    const 消す個人ID = 個人ID.個人IDの形か(表の個人ID || '')
      ? 表の個人ID
      : 消す人 && 個人ID.個人IDの形か(消す人.personalId || '')
        ? 消す人.personalId
        : null;
    const 残す表 = Object.assign({}, 状態().個人IDの表 || {});
    delete 残す表[部員ID];
    書く({
      個人IDの表: 残す表,
      members: 状態().members.filter((部員) => 部員.id !== 部員ID),
      deletedMembers: 控え,
      lastLocalChange: Date.now(),
    });
    Firestore.deleteDoc(Firestore.doc(Firebaseの器.db, `groups/${状態().activeGroupId}/members`, 部員ID))
      .then(() =>
        Promise.all([
          状態().syncMemberLookup(),
          // その人の個人ID の行も名指しで消す。逆引き表の整理は、名簿が空に見えるときは行を消さないので、
          // 最後の 1 人を消したときに残ってしまう
          消す個人ID
            ? Firestore.setDoc(
                Firestore.doc(Firebaseの器.db, `groups/${状態().activeGroupId}/member_lookup`, 消す個人ID),
                個人ID.消した行()
              )
            : null,
          // 人を消したら、ライブの合言葉を作り直す（2026-11-26 本人。名簿から消えたので、もう団体を読めない）。
          // 卒業・退部の人でも作り直す（その人の分をまだ作り直せていなかったとき、消すと見直しで拾えなくなる。11/28）
          状態().ライブの合言葉を作り直す(),
          // その人の招待リンクを取り消す（名簿が空になっても残らないよう名指しで）。運営の役の人は管理者モードのときだけ
          状態().activeRole === 'group' || 役の決まり.できるか(状態(), '招待リンクを作る')
            ? require('./memberInvite').招待を取り消す(
                { Firestore, db: Firebaseの器.db },
                状態().activeGroupId,
                部員ID
              )
            : null,
        ])
      )
      .catch((誤り) => {
        console.error('Delete Member Sync Error:', 誤り);
        送れなかったと控える(状態, '名簿から消す', 誤り);
      });
  },
  /**
   * 逆引き表を整える（団体ログインの端末だけ）。消した人・卒業生に移った人の行を消し、同じ人に 2 つ以上ある
   * 個人ID の行は表で選んだもの（6 字）だけ残す。名簿に見えないだけの人の行は消さない（前は手元の名簿に
   * いない人の行を消していて、ほかの端末で足したばかりの人が入れなくなることがあった。消した人が残っても、
   * 中継が名簿にいるかを見るので入れない）。名簿と削除の控えが、前に整え終えたときと同じなら読まない
   */
  syncMemberLookup: async () => {
    const { activeGroupId: 団体, activeRole, members } = 状態();
    if (!団体 || activeRole !== 'group' || !Firebaseの器.db) return;
    if (!逆引きの跡.has(状態)) 逆引きの跡.set(状態, { 済み: null, 走っている: false, もう一度: false });
    const 跡 = 逆引きの跡.get(状態);
    if (跡.走っている) {
      跡.もう一度 = true;
      return;
    }
    const 印 = 逆引きの印(団体, members, 状態().deletedMembers);
    if (跡.済み === 印) return;
    跡.走っている = true;
    try {
      const { 行たち, 雲から } = await 逆引き表を読む(団体);
      const 今いる部員 = new Set((members || []).filter((部員) => 部員 && 部員.id).map((部員) => 部員.id));
      const 外れた人 = new Set([
        ...Object.keys(状態().deletedMembers || {}),
        ...(状態().alumni || []).filter((人) => 人 && 人.id).map((人) => 人.id),
      ]);
      const 表 = 個人IDの表を作る(行たち);
      const 一括 = Firestore.writeBatch(Firebaseの器.db);
      let 件数 = 0;
      const 残る行 = [];
      for (const 行 of 行たち) {
        const 消す =
          (外れた人.has(行.memberId) && !今いる部員.has(行.memberId)) ||
          // 同じ人のもう 1 つの個人ID（振り直す前の古い ID が残っていた）
          (行.招待 !== true &&
            今いる部員.has(行.memberId) &&
            表[行.memberId] &&
            表[行.memberId] !== 行.個人ID);
        if (消す) {
          一括.set(行.ref, 個人ID.消した行());
          件数++;
        } else 残る行.push(行);
      }
      if (件数 > 0) {
        await 一括.commit();
        console.log('[Store] member_lookup tidied:', 件数);
      }
      if (表を持てるか(状態, 団体)) 書く({ 個人IDの表: 個人IDの表を作る(残る行) });
      // 済みにするのは、雲から読めて、書き込みも届いてから（控えから答えた表で済みにしない）
      if (雲から) 跡.済み = 印;
    } catch (誤り) {
      console.error('[Store] syncMemberLookup error:', 誤り);
    } finally {
      跡.走っている = false;
    }
    if (跡.もう一度) {
      跡.もう一度 = false;
      await 状態().syncMemberLookup();
    }
  },
  /**
   * 名前の送り残し（上の 送り残しに足す）を雲へ送る。メンバーを直したとき・電波が戻ったとき・同期が終わったときに呼ぶ。
   * 送るのは、いま入っている団体の分だけ。項目の値は、送るときの手元のメンバー（卒業生）の値（続けて直しても最後の値になる）。
   * 書けたら・記録が雲に無いなら・メンバーが居なくなったなら外す。決まりに断られたら（役が変わったなど）何度送っても通らないので外す。
   * ほかの誤り（電波・混み合い）は残して、次の機会に送り直す。5 件ずつ、間を空けて送る（151 件を 1 回で渡すと
   * 約 4 秒画面が止まった。2026-10-03）。走っている間に呼ばれたら、終わってから 1 回だけ見直す
   */
  名前の送り残しを送る: async () => {
    if (場.名前の送り残しを送っている) {
      場.名前の送り残しをもう一度 = true;
      return;
    }
    const 団体 = 状態().activeGroupId;
    if (!団体 || !状態().isNetworkOnline) return;
    const 今回 = (状態().名前の送り残し || []).filter((先) => 先 && 先.団体 === 団体);
    if (!今回.length) return;
    場.名前の送り残しを送っている = true;
    try {
      if (!(await waitForDb())) return;
      const 一件送る = async (先) => {
        const 部員 =
          (状態().members || []).find((人) => 人 && 人.id === 先.部員ID) ||
          (状態().alumni || []).find((人) => 人 && 人.id === 先.部員ID);
        if (!部員) return 送り残しから外す(書く, 状態, 先);
        const 直した項目 = {};
        for (const 鍵 of 先.項目 || []) if (部員[鍵] !== undefined) 直した項目[鍵] = 部員[鍵];
        try {
          await Firestore.runTransaction(Firebaseの器.db, async (取引) => {
            const 場所 = (置き場) => Firestore.doc(Firebaseの器.db, `groups/${先.団体}/${置き場}`, 先.id);
            let 参照 = 場所(先.置き場);
            let 文書 = await 取引.get(参照);
            // 控えてから書くまでに、ゴミ箱へ移った・戻った（移しがまだ届いていないときも）。もう片方の置き場に在る
            if (!文書.exists()) {
              参照 = 場所(先.置き場 === 'trash' ? 'sessions' : 'trash');
              文書 = await 取引.get(参照);
            }
            if (!文書.exists()) return;
            const 雲の射手 = Array.isArray(文書.data().archers) ? 文書.data().archers : [];
            const { 直した射手, 触った } = 部員の射手を直す(雲の射手, 先.部員ID, 直した項目);
            if (!触った) return;
            取引.update(参照, {
              archers: 直した射手,
              archerNames: 名前の整合.射手の名前たち(直した射手),
              lastModified: Firestore.serverTimestamp(),
            });
          });
          送り残しから外す(書く, 状態, 先);
        } catch (誤り) {
          if (String((誤り && 誤り.code) || '').includes('permission-denied')) {
            console.warn('[名前の送り残し] 決まりに断られたので送るのをやめます:', 先.id);
            送り残しから外す(書く, 状態, 先);
          } else {
            console.warn(
              '[名前の送り残し] 送れませんでした（次の機会に送り直します）:',
              先.id,
              誤り && 誤り.message
            );
          }
        }
      };
      for (let 頭 = 0; 頭 < 今回.length; 頭 += 5) {
        // 途中で別の団体に入り直したり、電波が切れたら、続きは次の機会に送る
        if (状態().activeGroupId !== 団体 || !状態().isNetworkOnline) break;
        await Promise.all(今回.slice(頭, 頭 + 5).map(一件送る));
        await new Promise((済んだ) => setTimeout(済んだ, 30));
      }
    } finally {
      場.名前の送り残しを送っている = false;
      if (場.名前の送り残しをもう一度) {
        場.名前の送り残しをもう一度 = false;
        状態().名前の送り残しを送る();
      }
    }
  },
  /**
   * 記録の射手の名前が、メンバーのいまの名前とずれていたら直す（団体ログインの端末だけ）。
   *
   * 名前を直したときの書き換え（updateMember）が一部の記録に届かず、前の名前が残ることがあった
   * （本番の団体A で、94 件のうち 52 件。src/memberNameSync.js）。見つけて直す。
   *
   * ・クラウドの最新の記録を読み直して、射手の名前だけ変えて書く（トランザクション）。手元の古い写しで
   *   ほかの端末の最新の○×を上書きしない
   * ・手元に送信待ちの編集がある記録は触らない（こちらの書き込みで更新日時が進み、送信待ちの編集が
   *   古い扱いにならないように。次の機会に直す）
   * ・同期でメンバーも記録も雲から読んだあとだけ呼ぶ（古い名簿で名前を前の名前に戻さない）。
   *   1 回に 100 件まで、60 秒より短い間隔では走らない
   */
  名前のずれを直す: async () => {
    const 今 = 状態();
    const 団体 = 今.activeGroupId;
    if (!団体 || 今.activeRole !== 'group' || !今.isNetworkOnline || 今.isLiveActive) return;
    if (場.名前を合わせている || Date.now() - 場.最後に名前を合わせた時刻 < 60 * 1000) return;
    // 卒業生の一覧（古い）を先に、部員を後に渡す。同じ id が両方に居たら、いまの部員の名前が勝つ
    const 名前表を作る = () => 名前の整合.名前表を作る(状態().alumni, 状態().members);
    const 名前表 = 名前表を作る();
    const 対象 = [];
    for (const [置き場, 一覧] of [
      ['sessions', 今.sessions],
      ['trash', 今.trash],
    ]) {
      const 送信待ち = new Set(
        (一覧 || []).filter((記録) => 記録 && 記録.syncStatus === '未同期').map((記録) => 記録.id)
      );
      for (const ずれ of 名前の整合.ずれのある記録たち(一覧, 名前表)) {
        if (!送信待ち.has(ずれ.id)) 対象.push({ 置き場, id: ずれ.id });
      }
    }
    if (!対象.length) return;
    場.名前を合わせている = true;
    場.最後に名前を合わせた時刻 = Date.now();
    try {
      if (!(await waitForDb())) return;
      const 直した = new Map(); // 置き場/id → 雲に書いた archerNames
      for (const { 置き場, id } of 対象.slice(0, 100)) {
        // 途中で別の団体に入り直したり、ログアウトしたら、続きは直さない
        if (状態().activeGroupId !== 団体) break;
        try {
          const 名前たち = await Firestore.runTransaction(Firebaseの器.db, async (取引) => {
            const 参照 = Firestore.doc(Firebaseの器.db, `groups/${団体}/${置き場}`, id);
            const 文書 = await 取引.get(参照);
            if (!文書.exists()) return null;
            const 中身 = 文書.data();
            // 名前表は、書く直前のいまの名簿から作り直す。直している最中にメンバーの名前が
            // 直されても、前の名前に戻さない（100 件を順に直すと、数十秒かかることがある）
            const { 直した射手, 触った } = 名前の整合.射手たちを合わせる(中身.archers, 名前表を作る());
            if (!触った) return null;
            const 名前たち = 名前の整合.射手の名前たち(直した射手);
            取引.update(参照, {
              archers: 直した射手,
              archerNames: 名前たち,
              lastModified: Firestore.serverTimestamp(),
            });
            return 名前たち;
          });
          if (名前たち) 直した.set(置き場 + '/' + id, 名前たち);
        } catch (誤り) {
          console.warn('[名前のずれを直す] 1 件直せませんでした:', id, 誤り && 誤り.message);
        }
      }
      if (!直した.size) return;
      // 手元にも写す。射手の名前だけ（手元の○×などは、雲の写しで置き換えない）
      const 写す = (一覧, 置き場) =>
        (一覧 || []).map((記録) => {
          if (!記録 || !直した.has(置き場 + '/' + 記録.id) || 記録.syncStatus === '未同期') return 記録;
          const { 直した射手, 触った } = 名前の整合.射手たちを合わせる(記録.archers, 名前表を作る());
          return 触った
            ? Object.assign({}, 記録, {
                archers: 直した射手,
                archerNames: 名前の整合.射手の名前たち(直した射手),
                lastModified: Date.now(),
              })
            : 記録;
        });
      書く((前) => ({ sessions: 写す(前.sessions, 'sessions'), trash: 写す(前.trash, 'trash') }));
      console.log(`[名前のずれを直す] ${直した.size} 件の記録の名前を、メンバーのいまの名前に合わせました`);
    } catch (誤り) {
      console.warn('[名前のずれを直す] 失敗:', 誤り && 誤り.message);
    } finally {
      場.名前を合わせている = false;
    }
  },
  /**
   * 個人IDの表を読むだけ（運営の役の個人ログインが管理者モードのとき。2026-11-19）。逆引き表には書かない
   * （振るのは団体の口座の端末の ensurePersonalIds）。読めるのは決まりの memberAdmin（部品と管理者の印）だけ
   */
  個人IDの表を読む: async () => {
    const 団体 = 状態().activeGroupId;
    if (!団体 || !役の決まり.できるか(状態(), '個人IDを見る') || !Firebaseの器.db) return;
    try {
      const { 行たち } = await 逆引き表を読む(団体);
      if (!表を持てるか(状態, 団体)) return;
      書く({ 個人IDの表: 個人IDの表を作る(行たち) });
    } catch (誤り) {
      console.warn('[Store] 個人IDの表を読めませんでした', 誤り && 誤り.message);
    }
  },
  /**
   * 1 人の個人ID を新しくする（メンバーの編集の「新しくする」。2026-12-06 本人：漏れたときなど）。
   * 前の ID の行と、その人の招待リンクの行は「消した」印にする（番号は使用済みとして残る）。前の ID で入っている端末は、
   * 中継（POST /akashi）が所属の証を消して追い出す（本人の端末も新しい ID で入り直し。12/6 本人「追い出す」）。
   * ライブの合言葉も作り直す（追い出した端末に残った合言葉で、ライブに入れないように。卒業・退部と同じ）。
   * できるのは個人ID を見られる人（団体のアカウントと「メンバー」を持つ役。どちらも管理者モード）
   * @param {string} memberId
   * @returns {Promise<{個人ID: string, 追い出した: boolean}>} できなければ投げる（文は画面にそのまま出す）
   */
  一人の個人IDを新しくする: async (memberId) => {
    const 団体 = 状態().activeGroupId;
    if (!団体 || !memberId || !役の決まり.できるか(状態(), '個人IDを見る'))
      throw new Error('個人IDは、管理者モードのときだけ新しくできます');
    if (!(await waitForDb())) throw new Error('準備ができていません。少し待ってからもう一度お試しください');
    let 読んだ = null;
    try {
      読んだ = await 逆引き表を読む(団体);
    } catch (誤り) {
      console.warn('[Store] 一人の個人IDを新しくする: 逆引き表を読めませんでした', 誤り && 誤り.message);
    }
    if (!読んだ || !読んだ.雲から)
      throw new Error('いまの個人IDを読めませんでした。電波の良い場所でもう一度お試しください');
    if (状態().activeGroupId !== 団体) throw new Error('ログインしている団体が変わりました');
    const 使っている = new Set([...読んだ.行たち.map((行) => 行.個人ID), ...(読んだ.使った番号 || [])]);
    const 新しいID = 個人ID.個人IDを作る([...使っている]);
    const 一括 = Firestore.writeBatch(Firebaseの器.db);
    const 行の場所 = (鍵) => Firestore.doc(Firebaseの器.db, `groups/${団体}/member_lookup`, 鍵);
    一括.set(行の場所(新しいID), { memberId, 形: 個人ID.逆引きの形, updatedAt: new Date() });
    // その人の前の行（4 桁・6 字・招待リンク）はみな消した印に
    for (const 行 of 読んだ.行たち)
      if (行.memberId === memberId) 一括.set(行の場所(行.個人ID), 個人ID.消した行());
    try {
      await 一括.commit();
    } catch (誤り) {
      console.error('[Store] 個人IDを書けませんでした:', 誤り);
      throw new Error('新しい個人IDを書き込めませんでした。何も替わっていません。もう一度お試しください', {
        cause: 誤り,
      });
    }
    if (表を持てるか(状態, 団体))
      書く({
        個人IDの表: 個人IDの表を作る([
          ...読んだ.行たち.filter((行) => 行.memberId !== memberId),
          { memberId, 個人ID: 新しいID },
        ]),
      });
    // 前の ID で入っている端末を追い出す（今の ID に合わない証だけを中継が消す。src は kyudo-chukei の akashi.mjs）
    let 追い出した = false;
    try {
      const 中継 = require('./geminiChukei');
      if (中継.中継がある()) {
        const 返り = await 中継.中継へfetch('/akashi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 団体, memberId }),
        });
        追い出した = !!返り && 返り.ok;
      }
    } catch (誤り) {
      console.warn('[Store] 前の個人IDの端末を追い出せませんでした', 誤り && 誤り.message);
    }
    Promise.resolve(状態().ライブの合言葉を作り直す()).catch(() => {});
    return { 個人ID: 新しいID, 追い出した };
  },
  /**
   * 個人ID を確かめ、持っていない人・使えない ID（4 桁など）の人に振る（逆引き表に書く。団体ログインの端末だけ）。
   * 1 人の ID を替えるのは 一人の個人IDを新しくする（12/6。前の「全員の個人IDを新しくする」と、その引数は外した）。
   * 逆引き表を雲から読めたときだけ振る（前は開いた直後・雲を読まずに済ませた同期でも、端末の古い名簿で
   * 名簿の文書を merge なしで書き、ほかの端末の直しを戻したり、配った ID を別の乱数に替えたりした。A1）。
   * 前の版が名簿の文書に置いた personalId は、逆引き表に無ければ足す（名簿の文書から消すのは運営の台本。C）。
   * 替えた人の前の ID は逆引き表から消えるので、その場で使えなくなる（入っている端末はそのまま）
   * @returns {Promise<Array<{id: string, 名前: string, 個人ID: string}>>} 振った・替えた人。失敗したら空（裏で呼ぶので、黙って次に回す）
   */
  ensurePersonalIds: async () => {
    const 団体 = 状態().activeGroupId;
    // 文は読む人のための注（前は画面に出した）。いまは誰にも見せない
    const 失敗 = (_文) => [];
    // 逆引き表を読み書きできるのは、団体アカウントと、管理者モード（合言葉）の運営の役の人（決まりの memberAdmin。
    // 11/19 の見直し：運営が足した人に、団体の端末を開くまで個人ID が付かなかった）
    if (!団体 || (状態().activeRole !== 'group' && !役の決まり.できるか(状態(), '個人IDを見る')))
      return 失敗('団体でログインしているときだけ使えます');
    if (!(await waitForDb())) {
      console.warn('[Store] ensurePersonalIds: db still undefined after await, aborting');
      return 失敗('準備ができていません。少し待ってからもう一度お試しください');
    }
    let 行たち;
    let 読んだの番号;
    try {
      const 読んだ = await 逆引き表を読む(団体);
      if (!読んだ.雲から)
        return 失敗('いまの個人IDを読めませんでした。電波の良い場所でもう一度お試しください');
      行たち = 読んだ.行たち;
      読んだの番号 = 読んだ.使った番号;
    } catch (誤り) {
      console.warn('[Store] ensurePersonalIds: 逆引き表を読めませんでした', 誤り && 誤り.message);
      return 失敗('いまの個人IDを読めませんでした。電波の良い場所でもう一度お試しください');
    }
    if (!表を持てるか(状態, 団体)) return 失敗('ログインしている人が変わりました');
    const 表 = 個人IDの表を作る(行たち);
    const 使っている = new Set([...行たち.map((行) => 行.個人ID), ...(読んだの番号 || [])]);
    const 部員たち = (状態().members || []).filter((部員) => 部員 && 部員.id);
    const 一括 = Firestore.writeBatch(Firebaseの器.db);
    let 件数 = 0;
    const 振った = [];
    const 置く = (memberId, 新しいID) => {
      一括.set(Firestore.doc(Firebaseの器.db, `groups/${団体}/member_lookup`, 新しいID), {
        memberId,
        形: 個人ID.逆引きの形,
        // Date で置く（管理画面で日時として読める。読むのは人だけ）
        updatedAt: new Date(),
      });
      使っている.add(新しいID);
      表[memberId] = 新しいID;
      件数++;
    };
    for (const 部員 of 部員たち) {
      let 今のID = 表[部員.id] || '';
      // 移し替え：名簿の文書に残っている個人ID が逆引き表に無ければ足す（ほかの人が使っていなければ）
      if (!今のID && 個人ID.使える個人IDか(部員.personalId || '') && !使っている.has(部員.personalId)) {
        置く(部員.id, 部員.personalId);
        今のID = 部員.personalId;
      }
      if (今のID && 個人ID.使える個人IDか(今のID)) continue;
      const 新しいID = 個人ID.個人IDを作る([...使っている]);
      if (今のID && 使っている.has(今のID)) {
        一括.set(Firestore.doc(Firebaseの器.db, `groups/${団体}/member_lookup`, 今のID), 個人ID.消した行());
        件数++;
      }
      置く(部員.id, 新しいID);
      振った.push({ id: 部員.id, 名前: 部員.name || '', 個人ID: 新しいID });
    }
    if (件数 > 0) {
      try {
        await 一括.commit();
      } catch (誤り) {
        console.error('[Store] 個人IDを書けませんでした:', 誤り);
        return 失敗('新しい個人IDを書き込めませんでした。何も替わっていません。もう一度お試しください');
      }
      console.log(`Ensured personal IDs: ${振った.length} assigned`);
    }
    if (表を持てるか(状態, 団体)) 書く({ 個人IDの表: Object.assign({}, 表) });
    // 名簿・卒業生の文書に残っている personalId は、ここでは消さない（2026-11-07。レビューの指摘 1）。
    // 前の版の端末（開いたままのタブ）は名簿に個人ID が無いのを見ると、逆引き表を作り直して全員の ID を消した。
    // 消すのは、決まりを配って前の版が書けなくなってから、運営の台本（scripts/migrate-personal-ids.mjs）で
    await 状態().syncMemberLookup();
    return 振った;
  },
  /** 弓具の履歴を足す。新しいものが上に来るように、日付の降順で並べておく（画面もそう見せている） */
  addEquipment: (memberId, 中身) => {
    if (!状態().弓具を触れるか(memberId)) return;
    const 新しい記録 = {
      id: generateUUID(),
      date: Number(中身?.date) || Date.now(),
      note: (中身?.note || '').trim(),
      weight: (中身?.weight || '').trim(),
    };
    弓具を書き換える(書く, 状態, memberId, 'Add Equipment', { 足す: 新しい記録 }, (弓具) =>
      [...弓具, 新しい記録].sort((a, b) => b.date - a.date)
    );
  },
  deleteEquipment: (memberId, 記録ID) => {
    if (!状態().弓具を触れるか(memberId)) return;
    const 人 = 状態().members.find((部員) => 部員 && 部員.id === memberId);
    const 消す記録 = ((人 && 人.equipments) || []).find((記録) => 記録 && 記録.id === 記録ID);
    if (!消す記録) return;
    弓具を書き換える(書く, 状態, memberId, 'Delete Equipment', { 消す: 消す記録 }, (弓具) =>
      弓具.filter((記録) => 記録.id !== 記録ID)
    );
  },
});

/**
 * その人の弓具の履歴を書き換える。手元を先に直し（未同期）、雲へ送れたら同期済みにする。
 * 扱ってよいか（弓具を触れるか）は呼ぶ側の入口で確かめる
 */
function 弓具を書き換える(書く, 状態, memberId, 名, 手, 直し方) {
  const 今 = Date.now();
  const 前の人 = 状態().members.find((部員) => 部員 && 部員.id === memberId);
  const 直した = 状態().members.map((部員) =>
    部員.id === memberId
      ? Object.assign({}, 部員, {
          equipments: 直し方(部員.equipments || []),
          lastModified: 今,
          syncStatus: '未同期',
        })
      : 部員
  );
  書く({ members: 直した, lastLocalChange: 今 });
  if (!前の人 || !状態().activeGroupId) return;
  // 弓具を直した項目として、何をしたか（足す・消す）と一緒に控え、その分だけを送る（前は名簿の行を丸ごと送り、
  // そのあいだにほかの端末が直した名前・学年を古い写しで戻しえた）。雲にまだいない人は控えず、丸ごと送る
  if (雲にいる人か(状態, 前の人) || !役の決まり.できるか(状態(), 'メンバーを管理する')) {
    const 前の控え = (状態()[直した人の置き場] || {})[memberId];
    // 前の版で弓具を直して、まだ送れていない人は、何をしたかが分からないので丸ごと送る
    const 手が分かる = !前の控え || !!前の控え.弓具 || !前の控え.項目.includes('equipments');
    直した項目を控える(書く, 状態, memberId, ['equipments'], 直した人の置き場);
    const 表 = 状態()[直した人の置き場];
    if (手が分かる) {
      const 弓具 = [...((前の控え && 前の控え.弓具) || []), 手];
      書く({ [直した人の置き場]: { ...表, [memberId]: { ...表[memberId], 弓具 } } });
    }
  }
  直した人を送る(書く, 状態, memberId, 名);
}

module.exports = {
  部員の操作,
  弓具だけ送る形,
  届いた人を同期済みに,
  直した人を送る,
  行と一緒に足す役か,
  行と一緒に足す,
};
