'use strict';

const { 色 } = require('./iro.js');
const { 画面に出せる文 } = require('./ayamariNoBun');
/**
 * メンバーの招待リンクの画面。
 *
 *   招待の窓       … 招待リンクを開いた人を迎える。押すとそのメンバーとして入る
 *   招待リンクの欄 … 団体の持ち主がメンバーの編集で、リンクを作る・コピーする・送る・作り直す
 *
 * 仕組みは src/memberInvite.js、入る道は src/groupLogin.js の 部員として入る。
 */

const React = require('react');
const { Alert, Modal, Pressable, Text, View, StyleSheet } = require('./rn');
const { 流せる窓 } = require('./NagaseruMado');
const { useScoreStore } = require('./useScoreStore');
const 招 = require('./memberInvite');
const 写 = require('./clipboard_bridge');

const { 部員のログインの版 } = require('./groupLogin');
const { 配り元 } = require('./IS_WEB');

const 道具を取る = () => require('./db').雲の道具();

/** 期限の見せ方（例: 9月30日 18:05） */
const 期限の字 = (ミリ秒) => {
  const 日 = new Date(ミリ秒);
  const 分 = String(日.getMinutes()).padStart(2, '0');
  return `${日.getMonth() + 1}月${日.getDate()}日 ${日.getHours()}:${分}`;
};

/** 入れなかったときの知らせ */
const 使えないとき =
  'この招待リンクは使えません。作り直されたか、メンバーから外れた可能性があります。団体の管理者に確認してください。';
const 期限切れのとき =
  'この招待リンクは期限が切れています。団体の管理者に新しいリンクを作ってもらってください。';

/**
 * 招待リンクを開いた人を迎える窓。
 * すでに誰かで入っている端末では入れ替えない（まだ送れていない記録を守るため、ログアウトの
 * 確かめを通してもらう）。ログアウトしたあと、同じタブならこの窓がまた出る（App.js がタブの控えに持つ）
 */
const 招待の窓 = ({ 招待, onClose }) => {
  const 入っている = useScoreStore((状態) => 状態.activeGroupId);
  const [作業中, 作業中を置く] = React.useState(false);
  // 続けて押されても 1 回だけ（作業中 はボタンに効くまで 1 回描き直しが要る）
  const 走っている = React.useRef(false);
  const [難点, 難点を置く] = React.useState(null);
  if (!招待) return null;
  const 入る = async () => {
    if (走っている.current) return;
    走っている.current = true;
    難点を置く(null);
    作業中を置く(true);
    try {
      const 道具 = 道具を取る();
      // リンクの団体は人が打つ団体ID（6 桁）。団体の鍵（groups/{鍵}）は、個人ID や団体ID で
      // 入るときと同じく公開の帳面の id を正とする（src/groupLogin.js の 団体で入る）。
      // 帳面が無ければ、団体の鍵がそのまま載っているリンクとみなす
      // 団体の帳面の読みは、雲の返事が戻らない回があるので上限つきで何度か送り直す（招.何度か送る）。
      // 部員として入る（中でサインインする）は送り直さない。WebKit では 12 秒を超えることがあり、切って
      // もう一度サインインさせると端末の利用者が入れ替わって、ログアウトされた（2026-10-24 の E2E で 4 回に 3 回）
      const 帳面 = await 招.何度か送る(() =>
        道具.Firestore.getDoc(道具.Firestore.doc(道具.db, 'group_accounts', 招待.団体))
      );
      const 団体の鍵 = (帳面.exists() && 帳面.data().id) || 招待.団体;
      const { memberId, 名前 } = await require('./groupLogin').部員として入る(
        道具,
        団体の鍵,
        招待.合言葉,
        使えないとき,
        期限切れのとき
      );
      const 店 = useScoreStore.getState();
      店.setAuth(団体の鍵, 'member', memberId, null, 招待.団体, null, 名前);
      店.setMemberAuthVersion(部員のログインの版);
      onClose(true);
      Alert.alert('入りました', `${名前 || 'メンバー'} さんとして入りました。`);
    } catch (誤り) {
      const 符号 = String((誤り && 誤り.code) || '');
      難点を置く(
        /network|unavailable/.test(符号)
          ? '接続できませんでした。電波の良い場所でもう一度お試しください。'
          : /permission-denied/.test(符号)
            ? // 決まりが断った（期限が過ぎた・作り直された・端末の時計がずれている など）
              使えないとき
            : 画面に出せる文(誤り, '入れませんでした。時間を置いて、もう一度お試しください。')
      );
    } finally {
      走っている.current = false;
      作業中を置く(false);
    }
  };
  return (
    <Modal
      aria-label="招待リンク"
      visible
      transparent
      animationType="fade"
      // 入っている途中で閉じると、裏でログインが進んで「入りました」と出た（2027-01-02）
      onRequestClose={() => !作業中 && onClose(false)}
    >
      <View style={styles.外}>
        <流せる窓 style={styles.箱} testID="招待の窓">
          <Text style={styles.見出し}>招待リンク</Text>
          {入っている ? (
            <Text style={styles.説明}>
              いまは別のログインで入っています。招待されたメンバーとして入るには、設定からログアウトしてから、このリンクをもう一度開いてください。
            </Text>
          ) : (
            <Text style={styles.説明}>このリンクで、団体のメンバーとして入ります。</Text>
          )}
          {難点 ? <Text style={styles.難点}>{難点}</Text> : null}
          {入っている ? null : (
            <Pressable style={[styles.ボタン, 作業中 && styles.作業中]} disabled={作業中} onPress={入る}>
              <Text style={styles.ボタンの字}>{作業中 ? '入っています…' : '入る'}</Text>
            </Pressable>
          )}
          <Pressable
            style={[styles.閉じる, 作業中 && styles.押せない]}
            disabled={作業中}
            onPress={() => onClose(false)}
          >
            <Text style={styles.閉じるの字}>{入っている ? '閉じる' : 'キャンセル'}</Text>
          </Pressable>
        </流せる窓>
      </View>
    </Modal>
  );
};

/**
 * メンバーの編集に出す、招待リンクの欄（団体の持ち主だけ）。
 * 開いたときに今の招待を探し、無ければ「作る」、あればリンクと期限、「コピー」「送る」「作り直す」を出す。
 * 期限（7 日）が切れていれば、そう出して「新しいリンクを作る」を出す
 */
const 招待リンクの欄 = ({ 団体, 部員 }) => {
  // { 合言葉, 期限 } か null。undefined は探している途中
  const [招待, 招待を置く] = React.useState(undefined);
  const [作業中, 作業中を置く] = React.useState(false);
  // 続けて押されても 1 回だけ。2 つ作ると、画面に出したほうが片付けで消されることがある
  const 走っている = React.useRef(false);
  const [知らせ, 知らせを置く] = React.useState(null);
  // 知らせが作れなかった知らせか（赤い字にする）
  const [難ありか, 難ありかを置く] = React.useState(false);
  // 今の招待を読めなかったか。「まだ無い」と取り違えて新しく作ると、配ってあるリンクが使えなくなる（2027-01-02）
  const [読めない, 読めないを置く] = React.useState(false);
  const [回, 回を置く] = React.useState(0);
  const memberId = 部員 && 部員.id;
  // リンクには人が打つ団体ID（公開の帳面の番号）を載せる
  const 団体ID = useScoreStore((状態) => 状態.publicGroupId) || 団体;
  React.useEffect(() => {
    let 生きている = true;
    招待を置く(undefined);
    読めないを置く(false);
    知らせを置く(null);
    if (!団体 || !memberId) return undefined;
    招.何度か送る(() => 招.招待を探す(道具を取る(), 団体, memberId))
      .then((x) => 生きている && 招待を置く(x))
      .catch(() => 生きている && 読めないを置く(true));
    return () => {
      生きている = false;
    };
  }, [団体, memberId, 回]);
  if (!団体 || !memberId) return null;
  const 切れている = !!招待 && !(招待.期限 > Date.now());
  const リンク = 招待 && !切れている ? 招.招待リンクを作る(配り元(), 団体ID, 招待.合言葉) : null;

  const 作る = (作り直しか) => {
    if (require('./otameshi').お試しでは断る()) return undefined;
    const 進める = async () => {
      if (走っている.current) return;
      走っている.current = true;
      作業中を置く(true);
      知らせを置く(null);
      難ありかを置く(false);
      try {
        // 前の合言葉（期限切れのものも）は名指しで消す（雲へ問い合わせずに済む）
        const 書き込み = 招.招待を作り直す(道具を取る(), 団体, memberId, {
          前の合言葉: 招待 ? 招待.合言葉 : null,
        });
        // 電波が無いと返事が来ない。待ち続けず、下の「電波のよい所で」を出す
        const 届いた = await require('./denpaMachi').届くまで待つ(
          書き込み,
          !!useScoreStore.getState().isNetworkOnline
        );
        if (!届いた) throw new Error('招待の書き込みに返事がありません');
        招待を置く(await 書き込み);
        知らせを置く(作り直しか ? '作り直しました。前のリンクはもう使えません。' : '作りました。');
      } catch (誤り) {
        const 管 = require('./kanriAikotoba');
        if (管.管理者で断られたか(誤り)) {
          // 管理者の印が切れている。画面の管理者モードも切る（この欄も閉じるので、知らせは窓で出す。役の保存と同じ。12/11 本人）
          Alert.alert('招待リンクを作れませんでした', 管.管理者モードが切れた文);
          useScoreStore.getState().setAdminMode(false);
        } else {
          知らせを置く('作れませんでした。電波のよい所で、もう一度お試しください。');
          難ありかを置く(true);
        }
      } finally {
        走っている.current = false;
        作業中を置く(false);
      }
    };
    if (!作り直しか) return 進める();
    Alert.alert(
      '作り直しますか？',
      '前の招待リンクは使えなくなります（すでに入っている端末はそのままです）。',
      [
        { text: 'キャンセル', style: 'cancel' },
        { text: '作り直す', style: 'destructive', onPress: 進める },
      ]
    );
  };
  const 写す = async () => {
    const 出来た = await 写.写す(リンク);
    難ありかを置く(!出来た);
    知らせを置く(
      出来た ? 'コピーしました。' : 'コピーできませんでした。リンクを長押ししてコピーしてください。'
    );
  };
  const 送れるか = typeof navigator !== 'undefined' && navigator && typeof navigator.share === 'function';
  const 送る = async () => {
    try {
      await navigator.share({
        title: '弓道部的中ノートの招待',
        text: `${部員.name || ''} さんの招待リンク`,
        url: リンク,
      });
    } catch {
      // 閉じただけのときも投げる。何もしない
    }
  };

  return (
    <View style={styles.欄} testID="招待リンクの欄">
      <Text style={styles.欄の題}>招待リンク</Text>
      <Text style={styles.欄の説明}>
        このリンクを本人に送ると、団体IDと個人IDを打たずに、このメンバーとして入れます。作ってから
        {招.招待の期限の日数}日間使えます。本人以外に送らないでください。
      </Text>
      {読めない ? (
        <>
          <Text style={[styles.知らせ, styles.難の知らせ]}>
            今の招待リンクを確認できませんでした。電波のよい所で、もう一度お試しください。
          </Text>
          <Pressable style={styles.ボタン} onPress={() => 回を置く((前) => 前 + 1)}>
            <Text style={styles.ボタンの字}>もう一度確認する</Text>
          </Pressable>
        </>
      ) : 招待 === undefined ? (
        <Text style={styles.欄の説明}>確認しています…</Text>
      ) : リンク ? (
        <>
          <Text selectable style={styles.リンク} testID="招待リンク">
            {リンク}
          </Text>
          <Text style={styles.欄の説明} testID="招待リンクの期限">
            {期限の字(招待.期限)} まで使えます
          </Text>
          <View style={styles.並び}>
            <Pressable
              style={[styles.小ボタン, 作業中 && styles.押せない]}
              disabled={作業中} // 作り直しているあいだは、じきに使えなくなるリンクを配らない
              onPress={写す}
            >
              <Text style={styles.小ボタンの字}>コピー</Text>
            </Pressable>
            {送れるか ? (
              <Pressable
                style={[styles.小ボタン, 作業中 && styles.押せない]}
                disabled={作業中}
                onPress={送る}
              >
                <Text style={styles.小ボタンの字}>送る</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={[styles.小ボタン, 作業中 && styles.押せない]}
              disabled={作業中}
              onPress={() => 作る(true)}
            >
              <Text style={[styles.小ボタンの字, styles.危ない字]}>
                {作業中 ? '作り直しています…' : '作り直す'}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          {切れている ? (
            <Text style={styles.欄の説明} testID="招待リンクの期限">
              前のリンクは {期限の字(招待.期限)} に期限が切れました。
            </Text>
          ) : null}
          {/* 切れたリンクはもう使えないので、作り直しの確かめは出さない */}
          <Pressable
            style={[styles.ボタン, 作業中 && styles.作業中]}
            disabled={作業中}
            onPress={() => 作る(false)}
          >
            <Text style={styles.ボタンの字}>
              {作業中 ? '作っています…' : 切れている ? '新しいリンクを作る' : '招待リンクを作る'}
            </Text>
          </Pressable>
        </>
      )}
      {知らせ ? <Text style={[styles.知らせ, 難ありか && styles.難の知らせ]}>{知らせ}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  外: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  箱: { width: '100%', maxWidth: 420, backgroundColor: 色.白, borderRadius: 14, padding: 18 },
  見出し: { fontSize: 18, fontWeight: 'bold', color: 色.文字, marginBottom: 10 },
  説明: { fontSize: 14, color: 色.文字_二, lineHeight: 20, marginBottom: 6 },
  難点: { fontSize: 13, color: 色.赤, marginTop: 8 },
  ボタン: {
    backgroundColor: 色.青,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  作業中: { backgroundColor: 色.灰 },
  押せない: { opacity: 0.4 },
  ボタンの字: { color: 色.白, fontSize: 16, fontWeight: 'bold' },
  閉じる: { paddingVertical: 13, alignItems: 'center', marginTop: 6 },
  閉じるの字: { color: 色.青, fontSize: 15 },
  欄: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: 色.地_濃い },
  欄の題: { fontSize: 14, fontWeight: 'bold', color: 色.文字, marginBottom: 4 },
  欄の説明: { fontSize: 12, color: 色.文字_二, lineHeight: 18, marginBottom: 6 },
  リンク: { fontSize: 12, color: 色.青, marginVertical: 6 },
  並び: { flexDirection: 'row', flexWrap: 'wrap' },
  小ボタン: {
    backgroundColor: 色.地,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginRight: 8,
    marginTop: 6,
  },
  小ボタンの字: { color: 色.青, fontSize: 14, fontWeight: 'bold' },
  危ない字: { color: 色.赤 },
  知らせ: { fontSize: 13, color: 色.緑_濃い, marginTop: 8 },
  難の知らせ: { color: 色.赤 },
});

Object.defineProperty(exports, '__esModule', { value: true });
exports.招待の窓 = 招待の窓;
exports.招待リンクの欄 = 招待リンクの欄;
