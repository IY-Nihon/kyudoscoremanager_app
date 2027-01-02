'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Image,
} = require('./rn');
const { 誤りの結び付け } = require('./yomiage');
const { IS_IOS, IS_WEB } = require('./IS_WEB');
// 見た目の決まりは設定画面と同じ
const { styles } = require('./settingsStyles');
// 画面が使う項目だけを購読する（ストア全体だと、ますを押すたびに裏のタブまで描き直す）
const { useストアの一部 } = require('./storeSlice');
const Icons = require('./ionicons-only');
const { use横流し } = require('./yokoNagashi');
const { db, auth } = require('./db');
const { メールを整える } = require('./totonoeru');
const { 版と端末 } = require('./errorReporter');
const { 届くまで待つ } = require('./denpaMachi');
const { useScoreStore } = require('./useScoreStore');
const Firestore = require('./kumo').Firestore;
const ExpoImagePicker = require('expo-image-picker');
const _IM = require('expo-image-manipulator');

/** 内容の長さ（決まりの content.size() < 5000） */
const 内容の上限 = 5000;
// 付けられる写真は 3 枚まで。1 枚は文字に直して 30 万字まで（3 枚でも Firestore の 1 件 1MiB に収まる）
const 写真の枚数の上限 = 3;
const 写真の字数の上限 = 300000;
// 窓の見た目（設定の modalContent）から、中身の並べ方（alignItems）を外したもの。この窓は ScrollView で、
// 中身の並べ方は contentContainerStyle でしか受け取らない（style に入れると開発のときに落ちる。本番は通る）
const { alignItems: _中身の並べ方, ...流す窓の形 } = StyleSheet.flatten(styles.modalContent);

/**
 * 設定画面の「お問い合わせ」の窓（2026-10-05 に SettingsScreen.js から切り出した）。
 * メールアドレス（任意）・内容・写真（縮めて文字に直す）を Firestore の inquiries に書く。
 * 書きかけの文と写真は窓の中で持つ。キャンセルでも外を押しても残り、送ったあとだけ空にする（2027-01-02 本人「消さずに残す」）
 */
const 問い合わせの窓 = ({ 見える, 閉じる }) => {
  const { activeGroupId, activeGroupName, activeRole, myMemberId, myMemberName } = useストアの一部([
    'activeGroupId',
    'activeGroupName',
    'activeRole',
    'myMemberId',
    'myMemberName',
  ]);
  const [inquiryEmail, setInquiryEmail] = React.useState('');
  const [inquiryContent, setInquiryContent] = React.useState('');
  const [inquirySending, setInquirySending] = React.useState(false);
  // 入力漏れ・形の誤りは欄の下に出す（2026-11-26 U5。前は「エラー」の帯）。字を入れ始めたら消す
  const [欄の誤り, 欄の誤りを置く] = React.useState({});
  const 誤りを消す = (鍵) => 欄の誤りを置く((前) => (前[鍵] ? { ...前, [鍵]: null } : 前));
  const 送っている = React.useRef(false);
  const [inquiryImages, setInquiryImages] = React.useState([]);
  // 選んだ写真を縮めているあいだ。続けて押すと、上限の 3 枚を超えて付いた（2027-01-02）
  const 縮めている = React.useRef(false);
  // 付ける写真の並びは横に流す。パソコンの車の動きは横に読み替える（src/yokoNagashi.js）
  const 写真の横流し = use横流し();
  // 書きかけは残して閉じる。欄の下の注意だけ消す
  const 残して閉じる = () => {
    閉じる();
    欄の誤りを置く({});
  };
  const 空にして閉じる = () => {
    閉じる();
    setInquiryEmail('');
    setInquiryContent('');
    setInquiryImages([]);
    欄の誤りを置く({});
  };
  const pickInquiryImage = async () => {
    if (縮めている.current) return;
    // この回が縮め始めたか。受け取らなかった回が、縮めている途中の回の印を下ろさないように
    let 始めた = false;
    try {
      if (inquiryImages.length >= 写真の枚数の上限) {
        Alert.alert('エラー', '画像は最大3枚まで添付できます。');
        return;
      }
      const perm = await ExpoImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('エラー', '画像ライブラリへのアクセスが許可されていません。');
        return;
      }
      const res = await ExpoImagePicker.launchImageLibraryAsync({
        mediaTypes: ExpoImagePicker.MediaTypeOptions ? ExpoImagePicker.MediaTypeOptions.Images : ['images'],
        quality: 0.8,
      });
      if (res.canceled || !res.assets || !res.assets.length) return;
      // 写真を選ぶ窓を 2 つ開いていたとき、後のほうは受け取らない
      if (縮めている.current) return;
      縮めている.current = true;
      始めた = true;
      const asset = res.assets[0];
      // 上限の字数に収まるまで、幅と画質を下げて縮め直す（5 回まで）
      let quality = 0.5;
      let width = 1000;
      let base64 = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const manipulated = await _IM.manipulateAsync(asset.uri, [{ resize: { width } }], {
          compress: quality,
          format: _IM.SaveFormat.JPEG,
          base64: true,
        });
        base64 = manipulated.base64;
        if (!base64 || base64.length <= 写真の字数の上限) break;
        width = Math.round(width * 0.75);
        quality = Math.max(0.3, quality - 0.1);
      }
      if (!base64) {
        Alert.alert('エラー', '画像の読み込みに失敗しました。');
        return;
      }
      if (base64.length > 写真の字数の上限) {
        Alert.alert(
          'エラー',
          '画像サイズが大きすぎます。別の画像（より小さいサイズ・低解像度）を選んでください。'
        );
        return;
      }
      setInquiryImages((prev) => [...prev, `data:image/jpeg;base64,${base64}`].slice(0, 写真の枚数の上限));
    } catch (誤り) {
      console.error('[Settings] Inquiry image pick error:', 誤り);
      // 前は何も出ず、選んだのに付いていないことに気づけなかった
      Alert.alert('画像を付けられませんでした', '画像を付けられませんでした。別の画像を選んでください。');
    } finally {
      if (始めた) 縮めている.current = false;
    }
  };
  const 送る = async () => {
    // 続けて押されても 1 通だけ（inquirySending はボタンに効くまで 1 回描き直しが要る）
    if (送っている.current) return;
    // 選んだ写真を縮めている途中で送ると、その写真が付かず、次の下書きに紛れ込む（2027-01-02）
    if (縮めている.current) {
      Alert.alert('写真を付けている途中です', '写真を付けている途中です。写真が出てから「送信」を押してください。');
      return;
    }
    // 返事を届けるアドレス。全角の＠や見えない空白は直し、小文字にそろえる（src/totonoeru.js）
    const メール = メールを整える(inquiryEmail);
    // メールアドレスは任意。書いていないことより、
    // 困っていることが伝わらないままになるほうが困る
    const 誤り = {};
    if (メール && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(メール))
      誤り.メール = 'メールアドレスの形が正しくありません。空のままでも送れます';
    if (!inquiryContent.trim()) 誤り.内容 = 'お問い合わせ内容を入力してください';
    // 決まり（firestore.rules）が断る長さ。前は断られると「2 分ほど待って」と違う理由を出し、待っても送れなかった
    else if (inquiryContent.length >= 内容の上限)
      誤り.内容 = `内容は${内容の上限.toLocaleString()}文字より短くしてください（いま${inquiryContent.length.toLocaleString()}文字）`;
    欄の誤りを置く(誤り);
    if (Object.keys(誤り).length) return;
    送っている.current = true;
    setInquirySending(true);
    try {
      // 送った時刻の控えを「今」にするのと一緒に送る（決まりが 1 人 2 分に 1 件までに絞る。2026-11-03）
      const 一括 = Firestore.writeBatch(db);
      if (auth && auth.currentUser)
        一括.set(
          Firestore.doc(db, 'rate_limits', auth.currentUser.uid),
          { inquiryAt: Firestore.serverTimestamp() },
          { merge: true }
        );
      const 使っている = 版と端末();
      一括.set(Firestore.doc(Firestore.collection(db, 'inquiries')), {
        email: メール,
        content: inquiryContent,
        imagesBase64: inquiryImages,
        createdAt: new Date(),
        groupId: activeGroupId || '',
        groupName: String(activeGroupName || '').slice(0, 200),
        role: activeRole || '',
        memberId: activeRole === 'member' ? myMemberId || '' : '',
        memberName: activeRole === 'member' ? String(myMemberName || '').slice(0, 128) : '',
        // 使っている版と端末（不具合を確かめるため。2026-11-28 本人。プライバシーポリシー第 4 条の 4 (5)）
        appVersion: String(使っている.版 || '').slice(0, 40),
        device: String(使っている.端末 || '').slice(0, 300),
      });
      // 電波が戻って遅れて届いたときも、届いたと伝える
      const 書き込み = 一括.commit().then(() => {
        require('./kaisu').届いたと伝える('お問い合わせ');
      });
      if (await 届くまで待つ(書き込み, !!useScoreStore.getState().isNetworkOnline))
        Alert.alert('完了', 'お問い合わせを送信しました');
      else {
        Alert.alert(
          'まだ送れていません',
          '電波が届いていないようです。アプリを開いているときに電波が戻ると、自動で送られます。もう一度書く必要はありません。'
        );
        // あとで断られたら（2 分以内に 2 通目など）、黙って消えないように知らせる
        書き込み.catch(() =>
          Alert.alert(
            'お問い合わせを送れませんでした',
            'お手数ですが、もう一度お送りください。続けて送るときは、2 分ほど空けてください。'
          )
        );
      }
      空にして閉じる();
    } catch (err) {
      console.error('Inquiry send error:', err);
      // 続けて送ると決まりが断る（1 人 2 分に 1 件まで）
      const 断られた = /permission/i.test(String((err && (err.code || err.message)) || ''));
      Alert.alert(
        'エラー',
        断られた
          ? '続けて送れません。2 分ほど待ってから、もう一度お試しください。'
          : '送信に失敗しました。再度お試しください。'
      );
    } finally {
      送っている.current = false;
      setInquirySending(false);
    }
  };
  return (
    <Modal
      aria-label="お問い合わせ"
      visible={見える}
      transparent
      animationType="fade"
      onRequestClose={() => !inquirySending && 閉じる()}
    >
      {/* スマホで本文の欄を押すとキーボードが出て、下の「送信」 */
      /* 「キャンセル」が隠れる。窓ごと持ち上げ、中身は流せるようにする。 */
      /* keyboardShouldPersistTaps を handled にしないと、キーボードが */
      /* 出ているあいだ、ボタンを押しても1回目は閉じるだけで終わる */}
      <KeyboardAvoidingView behavior={IS_IOS ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => !inquirySending && 閉じる()}
          />
          <ScrollView // 流すので高さの上限が要る。無いと中身のぶんだけ
            // 伸びて、キーボードに押し上げてもボタンが画面の外へ出る
            style={[流す窓の形, { maxHeight: '80%', flexGrow: 0 }]}
            contentContainerStyle={{ alignItems: 'center' }}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.modalTitle}>お問い合わせ</Text>
            <Text style={{ fontSize: 13, color: 色.灰, marginBottom: 12, textAlign: 'center' }}>
              開発者へお問い合わせを送信します
            </Text>
            <Text style={{ fontSize: 12, color: 色.灰, marginBottom: 10, lineHeight: 17 }}>
              メールアドレスは書かなくても送れます。書いていただくと、こちらから返事ができます。
            </Text>
            <TextInput
              aria-label="メールアドレス（任意）"
              {...誤りの結び付け('ayamari-meru', 欄の誤り.メール)}
              autoComplete="email"
              style={[
                styles.filterInput,
                { width: '100%', marginBottom: 欄の誤り.メール ? 4 : 10 },
                欄の誤り.メール ? 誤りの枠 : null,
              ]}
              placeholder="メールアドレス（任意）"
              value={inquiryEmail}
              onChangeText={(字) => {
                setInquiryEmail(字);
                誤りを消す('メール');
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              editable={!inquirySending}
            />
            {欄の誤り.メール ? (
              <Text
                style={誤りの字}
                nativeID="ayamari-meru"
                testID="入力の誤り-メールアドレス"
                accessibilityLiveRegion="polite"
              >
                {欄の誤り.メール}
              </Text>
            ) : null}
            <TextInput
              aria-label="お問い合わせ内容"
              aria-required
              {...誤りの結び付け('ayamari-naiyou', 欄の誤り.内容)}
              style={[
                styles.filterInput,
                {
                  width: '100%',
                  marginBottom: 欄の誤り.内容 ? 4 : 15,
                  height: 120,
                  textAlignVertical: 'top',
                },
                欄の誤り.内容 ? 誤りの枠 : null,
              ]}
              placeholder="お問い合わせ内容"
              value={inquiryContent}
              onChangeText={(字) => {
                setInquiryContent(字);
                誤りを消す('内容');
              }}
              multiline
              editable={!inquirySending}
            />
            {欄の誤り.内容 ? (
              <Text
                style={[誤りの字, { marginBottom: 12 }]}
                nativeID="ayamari-naiyou"
                testID="入力の誤り-お問い合わせ内容"
                accessibilityLiveRegion="polite"
              >
                {欄の誤り.内容}
              </Text>
            ) : null}
            {inquiryImages.length > 0 ? (
              <ScrollView
                ref={写真の横流し}
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ width: '100%', marginBottom: 10 }}
                contentContainerStyle={{ gap: 8 }}
              >
                {inquiryImages.map((uri, idx) => (
                  <View key={`inquiry-img-${idx}`} style={{ width: 100, height: 100, position: 'relative' }}>
                    <Image
                      source={{ uri }}
                      style={{ width: 100, height: 100, borderRadius: 8, backgroundColor: 色.地 }}
                      resizeMode="cover"
                    />
                    <Pressable
                      aria-label={`${idx + 1}枚目の画像を外す`}
                      onPress={() => setInquiryImages((prev) => prev.filter((_, 番) => 番 !== idx))}
                      disabled={inquirySending}
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        backgroundColor: 'rgba(0,0,0,0.5)',
                        borderRadius: 10,
                        padding: 3,
                      }}
                    >
                      <Icons.Ionicons name="close" size={14} color={色.白} />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            ) : null}
            {inquiryImages.length < 写真の枚数の上限 ? (
              <Pressable
                onPress={pickInquiryImage}
                disabled={inquirySending}
                style={({ hovered }) => [
                  {
                    width: '100%',
                    marginBottom: 15,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    borderWidth: 1,
                    borderColor: 色.区切り,
                    borderStyle: 'dashed',
                    borderRadius: 8,
                    paddingVertical: 12,
                  },
                  hovered && { backgroundColor: 色.地 },
                  IS_WEB && { cursor: 'pointer' },
                ]}
              >
                <Icons.Ionicons name="image-outline" size={18} color={色.灰} />
                <Text style={{ fontSize: 13, color: 色.灰 }}>
                  {inquiryImages.length > 0 ? '画像を追加（任意・最大3枚）' : '画像を添付（任意・最大3枚）'}
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.modalButtonsRow}>
              <Pressable
                style={({ hovered }) => [
                  styles.modalBtn,
                  { backgroundColor: 色.地, flex: 1, marginRight: 5 },
                  hovered && { backgroundColor: 色.地_濃い },
                  IS_WEB && { cursor: 'pointer' },
                ]}
                onPress={残して閉じる}
                disabled={inquirySending}
              >
                <Text style={[styles.modalBtnText, { color: 色.青 }]}>キャンセル</Text>
              </Pressable>
              <Pressable
                style={({ hovered }) => [
                  styles.modalBtn,
                  { backgroundColor: 色.橙, flex: 1, marginLeft: 5 },
                  hovered && { backgroundColor: 色.橙_押した },
                  IS_WEB && { cursor: 'pointer' },
                ]}
                onPress={送る}
                disabled={inquirySending}
              >
                <Text style={[styles.modalBtnText, { color: 色.白 }]}>
                  {inquirySending ? '送信中...' : '送信'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

/** 欄の誤り（入力漏れ・形の誤り）の字と枠。管理者の合言葉の窓の 誤り と同じ大きさ */
const 誤りの字 = { fontSize: 13, color: 色.赤, lineHeight: 19, alignSelf: 'stretch', marginBottom: 10 };
const 誤りの枠 = { borderColor: 色.赤 };

module.exports = { 問い合わせの窓 };
