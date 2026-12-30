'use strict';

const { 色 } = require('./iro.js');
const React = require('react');
const { View, Text, StyleSheet, TouchableOpacity } = require('./rn');
const { UIConfig } = require('./uiConfig');
const { ScoreCell } = require('./ScoreCell');
const { useScoreStore } = require('./useScoreStore');
const { useShallow } = require('zustand/react/shallow');
// 読み上げが読む言葉。射位の呼び方もここが持つ
const 読み = require('./a11yLabels');
const Icons = require('./ionicons-only');
const { formatMemberName } = require('./formatMemberName');
const {
  交代の内訳,
  出す行,
  計の枠,
  行の高さ,
  二行にする,
  字数,
  一行の字数,
  横の行数,
  横の一段の幅,
} = require('./kotaiNoUchiwake');
/**
 * 記録表の 1 列（射手・区切り・計）の、上の数と ○× のマス。名前の行は各画面が別に描く。
 *
 * React.memo で包んであり、渡されたものが変わらなければ描き直さない。そのため
 * 立ち全体を見ないと決まらないもの（チームの色・鍵が効くか・射位・計の数）は
 * 一覧をまるごと受け取らず、親が retsuNoMitate で数字と文字にした見立てを受ける。
 * 押したときの手（onToggleMark・onToggleLock）も、親は同じ関数を渡し続けること
 * （描き直すたびに作り直すと、memo が効かなくなる）。
 */
const ArcherColumnView = React.memo(
  ({
    archer,
    shots,
    // 列の見立て（src/retsuNoMitate.js）。一覧から親が数えて、数字と文字で渡す
    鍵が効く = false,
    射位の番 = -1,
    人数 = 0,
    合計の的中 = 0,
    立の的中 = '',
    立の射数 = '',
    // 途中交代の内訳のぶんの、計の欄の大きさ（全部の列で同じ）
    内訳の枠 = '',
    埋まった立: 受け持ちの埋まった立 = '',
    // 横に並べる（名前が左、○×が右へ伸びる）。鍵も交代も規則は同じで、置き方だけ変える
    横並び: 横 = false,
    isReadOnly = false,
    isAdminMode = false,
    // 履歴の詳細が渡す（見ている記録を書き換える）。記録画面は渡さず、店の手を使う
    onToggleMark,
    onToggleLock,
  }) => {
    // 店（zustand）の購読は 1 つにまとめる（ます と同じ理由。列は 30 本ほど並ぶ）。
    // 店の手（toggleLock・立を閉じる）は呼ぶときに getState() から取る
    const { viewScale, members, 交代の見せ方, 自動ロックする, 自動ロックまでの秒, 計の見せ方 } =
      useScoreStore(
        useShallow((状態) => ({
          viewScale: 状態.viewScale,
          計の見せ方: 状態.計の見せ方,
          交代の見せ方: 状態.交代の見せ方,
          members: 状態.members,
          自動ロックする: 状態.自動ロックする,
          自動ロックまでの秒: 状態.自動ロックまでの秒,
        }))
      );
    const 鍵を切り替える = (...引) => useScoreStore.getState().toggleLock(...引);
    const 立を閉じる = (...引) => useScoreStore.getState().立を閉じる(...引);
    const 倍率 = typeof viewScale === 'number' && !isNaN(viewScale) && viewScale > 0 ? viewScale : 1;
    const 部員たち = members || [];
    // 計の列の数は親が数えて渡す（どこまで数えるかの規則は teamGrouping に1つだけ）。
    // 射手の列は自分の○×を数えるだけ
    const 的中の数 = archer.isTotalCalculator
      ? 合計の的中
      : (archer.marks || []).filter((印) => 印 === '○').length;
    const 射番の並び = [];
    // 縦の表は下から上へ数える（1射目が下）。横の表は左から右へ数える。
    // 中の並びはどちらも 1射目からにし、縦は見た目だけ下から積む（column-reverse）。読み上げと Tab が射る順に進む（2026-12-31）
    if (!archer.isSeparator) {
      for (let 射番 = 0; 射番 < shots; 射番++) 射番の並び.push(射番);
    }
    // 立の切れ目に引く太線。縦は「その立の1本目の下」、横は「その立の4本目の右」
    const 切れ目 = (位置) => (横 ? 位置 % 4 === 3 && 位置 !== shots - 1 : 位置 % 4 === 0 && 位置 !== 0);
    // 1 マスの大きさ。横のとき、間隔は細い列ではなく細い行になる
    const ます幅 =
      (横 ? UIConfig.cellWidth : archer.isSeparator ? UIConfig.separatorWidth : UIConfig.cellWidth) * 倍率;
    const ます高 = (横 && archer.isSeparator ? UIConfig.separatorWidth : UIConfig.cellHeight) * 倍率;
    const 列の幅 = (archer.isSeparator ? UIConfig.separatorWidth : UIConfig.cellWidth) * 倍率;
    // 見るだけで開いていて（管理者でもない）、表に触れないか
    const 触れない = isReadOnly && !isAdminMode;
    const 見出し = 計の枠(内訳の枠, 交代の見せ方, 横);
    const 内訳を閉じる = 交代の見せ方 === 2;
    /** その立の鍵がかかっているか（触れないときは出さない） */
    const 立の鍵 = (立) => !触れない && (archer.lockedBlocks?.[立] || false);
    // 間隔と計の列は立ごとに 1 つの箱。縦の表は下から上へ並ぶので、立も逆に並べる
    const 立の数 = Math.ceil(shots / 4);
    const 立の並び = Array.from({ length: 立の数 }, (無し, 番) => (横 ? 番 : 立の数 - 1 - 番));
    /** 立の箱の本数と枠の線。立の切れ目の太線は、縦は箱の下（1 立目の下は細い）、横は箱の右（最後の立の右は細い） */
    const 立の箱 = (立) => {
      const 頭 = 4 * 立;
      const 本数 = Math.min(shots, 頭 + 4) - 頭;
      const 太線 = 横 ? 頭 + 本数 < shots : 立 !== 0;
      const 線 = 横
        ? {
            borderRightWidth: 太線 ? 2 : 1,
            borderRightColor: 色.黒,
            borderBottomWidth: 1,
            borderBottomColor: 色.黒,
            borderTopWidth: 1,
            borderTopColor: 色.黒,
          }
        : {
            borderBottomWidth: 太線 ? 2 : 1,
            borderBottomColor: 色.黒,
            borderRightWidth: 1,
            borderRightColor: 色.黒,
            borderLeftWidth: 1,
            borderLeftColor: 色.黒,
          };
      return { 本数, 線 };
    };
    const 背景の色 = archer.isSeparator
      ? 'rgba(142,142,147,0.15)'
      : archer.isTotalCalculator
        ? 'rgba(0,122,255,0.1)'
        : 色.地;
    // 立ごとの行に出す数。親が「計」の欄と同じ規則（合計が受け持つ射手）で数えて、
    // 「3,2,4」の形で渡してくる
    const 立ごとの的中 = 立の的中 ? 立の的中.split(',').map(Number) : [];
    const 立の的中数を出す = (立) => 立ごとの的中[立] || 0;
    // 計の見せ方（useScoreStore の 計の見せ方）。射数は ○ か × が入ったマスだけ数える。
    // 累計は 1 立目からその立までの足し上げ
    const 立ごとの射数 = 立の射数 ? 立の射数.split(',').map(Number) : [];
    const 見せ方 = Number(計の見せ方) || 0;
    const 率 = (中, 射) => (射 > 0 ? Math.round((中 / 射) * 100) + '%' : '-');
    const 足し上げ = (並び, 立) => 並び.slice(0, 立 + 1).reduce((和, 数) => 和 + (数 || 0), 0);
    const 立の計の字 = (立) => {
      const 中 = 立の的中数を出す(立);
      const 射 = 立ごとの射数[立] || 0;
      if (見せ方 === 1) return `${中}/${射}`;
      if (見せ方 === 2) return `${中}/${足し上げ(立ごとの的中, 立)}`;
      if (見せ方 === 3) return 率(中, 射);
      if (見せ方 === 4) return 率(足し上げ(立ごとの的中, 立), 足し上げ(立ごとの射数, 立));
      return String(中);
    };
    const 全部の射数 = 立ごとの射数.reduce((和, 数) => 和 + (数 || 0), 0);
    const 合計の字 =
      見せ方 === 1 ? `${的中の数}/${全部の射数}` : 3 <= 見せ方 ? 率(的中の数, 全部の射数) : String(的中の数);
    // 的中数のとき以外は、何を出しているかを合計の上に小さく書く
    const 見せ方の名 = ['', '中/射', '立/累計', '立の率', '累計の率'][見せ方] || '';
    const 計の見せ方を次へ = () => useScoreStore.getState().計の見せ方を次へ();
    // 読み上げ（VoiceOver / TalkBack）が読む言葉。
    // 画面の字は「○」「×」だけで、そのままだと「まる」「かける」と読まれる
    const 読み上げの言葉 = (射番) =>
      読み.ますの読み({
        射手名: archer.name,
        番: 射位の番,
        人数,
        射番,
        印: (archer.marks || [])[射番],
      });
    const 鍵を押した = (射手ID, 立) => {
      if (onToggleLock) onToggleLock(射手ID, 立);
      else 鍵を切り替える(射手ID, 立);
    };
    const 名前を整える = (名) => formatMemberName(名, 部員たち);
    const 間隔か合計 = archer.isSeparator || archer.isTotalCalculator;
    // 途中交代の内訳（引いた順）。計の欄に、合計と「名前 数」を出す
    const 内訳 = 交代の内訳(archer, 部員たち);
    const 見出しの数 = () => {
      const 合計 = (大きさ) => (
        <Text style={[styles.hitCount, { fontSize: 大きさ * 倍率, lineHeight: 24 * 倍率 }]}>{的中の数}</Text>
      );
      if (!内訳.length) return 合計(22);
      if (内訳を閉じる)
        return (
          <View style={{ alignItems: 'center' }} testID={'交代の内訳-' + archer.id}>
            {合計(20)}
            {/* 押すと内訳が出ることの目印 */}
            <Text style={{ fontSize: 10 * 倍率, lineHeight: 12 * 倍率, color: 色.青, fontWeight: 'bold' }}>
              交代
            </Text>
          </View>
        );
      return (
        <View
          style={{ width: '100%', alignItems: 'center', flexDirection: 横 ? 'row' : 'column' }}
          testID={'交代の内訳-' + archer.id}
        >
          <View style={横 ? { width: 32 * 倍率, alignItems: 'center' } : undefined}>
            {合計(横 ? 20 : 22)}
          </View>
          <View
            style={
              横
                ? { height: 12 * 横の行数 * 倍率, flexWrap: 'wrap', justifyContent: 'center' }
                : { width: '100%' }
            }
          >
            {(交代の見せ方 === 1 ? 内訳 : 出す行(内訳, 横)).map((一人) => {
              // 長い名前は、縦では 2 行に折り返す（同じ姓の「(名の頭)」は次の行へ）。数は必ず出す
              const 折り返す = !横 && 字数(一人.名) > 一行の字数;
              const 字 = 折り返す
                ? 9
                : Math.min(11, ((横 ? 72 : 46.5) - 7.5 * String(一人.的中).length) / 字数(一人.名));
              return (
                <View
                  key={一人.始め}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    height: (横 ? 12 : 行の高さ(一人.名)) * 倍率,
                    width: 横 ? 横の一段の幅 * 倍率 : '100%',
                    paddingHorizontal: 4 * 倍率,
                  }}
                >
                  <Text
                    style={{
                      flex: 1,
                      fontSize: Math.max(8, 字) * 倍率,
                      lineHeight: (折り返す ? 11 : 12) * 倍率,
                      // 「ほか5人」は、押すと全員分が出る目印に青くする
                      color: 一人.まとめ ? 色.青 : 色.文字_二,
                    }}
                    numberOfLines={折り返す ? 2 : 1}
                  >
                    {折り返す ? 二行にする(一人.名) : 一人.名}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12 * 倍率,
                      lineHeight: 12 * 倍率,
                      fontWeight: 'bold',
                      color: 色.黒,
                      marginLeft: 2 * 倍率,
                    }}
                  >
                    {一人.的中}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      );
    };
    const 枠の太さ = 間隔か合計 ? 1.5 : 1;
    const 枠の左 = 間隔か合計 ? 1.5 : 0;
    // 1立が全部埋まって少し経ったら、鍵を自動でかける。
    // 鍵ボタンは「間隔」「計」の列に付いていて、押すと自分より右の射手を
    // まとめて閉じる。だから受け持つのもその列だけでよい。
    // 履歴の編集画面（onToggleLock を渡してくる）と、そもそも押せない場では何もしない
    const 埋まった時刻 = React.useRef({});
    const 閉じた覚え = React.useRef({});
    // 埋まっている立の番号（「0,2」の形。親が受け持つ射手を見て数える）。
    // 中身が変わったときだけ数え直したいので文字のまま持つ
    const 埋まった立 = !間隔か合計 || !鍵が効く || onToggleLock || 触れない ? '' : 受け持ちの埋まった立;
    React.useEffect(() => {
      const 立たち = 埋まった立 ? 埋まった立.split(',').map(Number) : [];
      // 埋まらなくなった立は覚えを捨てる。入れ直せば、また閉じるように
      const いま = new Set(立たち);
      [埋まった時刻, 閉じた覚え].forEach((箱) => {
        Object.keys(箱.current).forEach((立) => {
          if (!いま.has(Number(立))) delete 箱.current[立];
        });
      });
      if (!自動ロックする || !立たち.length) return;
      const 今 = Date.now();
      立たち.forEach((立) => {
        if (!埋まった時刻.current[立]) 埋まった時刻.current[立] = 今;
        // すでに閉じている立は、自分で開け直した人の邪魔をしないよう放っておく
        if (archer.lockedBlocks?.[立]) 閉じた覚え.current[立] = true;
      });
      const 残り = 立たち.filter((立) => !閉じた覚え.current[立]);
      if (!残り.length) return;
      const 待つ = Math.max(
        0,
        Math.min(...残り.map((立) => 埋まった時刻.current[立])) + 自動ロックまでの秒 * 1000 - 今
      );
      const 札 = setTimeout(() => {
        const 頃 = Date.now();
        残り.forEach((立) => {
          if (埋まった時刻.current[立] + 自動ロックまでの秒 * 1000 <= 頃) {
            閉じた覚え.current[立] = true;
            立を閉じる(archer.id, 立);
          }
        });
      }, 待つ);
      return () => clearTimeout(札);
      // 立を閉じる は getState() から取る手なので、依存に入れない（入れると毎回新しい関数で効果が回り直す）
    }, [自動ロックする, 自動ロックまでの秒, 埋まった立, archer.id, archer.lockedBlocks]);
    return (
      <View
        style={
          横
            ? {
                flexDirection: 'row',
                flexShrink: 0,
                width: (UIConfig.cellWidth * shots + 見出し.幅) * 倍率,
                backgroundColor: 'transparent',
              }
            : { width: 列の幅, backgroundColor: 'transparent' }
        }
      >
        <View style={{ flexDirection: 横 ? 'row-reverse' : 'column' }}>
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.header,
              横
                ? {
                    width: 見出し.幅 * 倍率,
                    height: ます高,
                    backgroundColor: 背景の色,
                    marginBottom: 0,
                    borderBottomWidth: 枠の太さ,
                    borderBottomColor: 色.黒,
                    borderTopWidth: 枠の左,
                    borderTopColor: 色.黒,
                  }
                : {
                    width: 列の幅,
                    height: 見出し.高さ * 倍率,
                    backgroundColor: 背景の色,
                    marginBottom: 0,
                    borderRightWidth: 枠の太さ,
                    borderRightColor: 色.黒,
                    borderLeftWidth: 枠の左,
                    borderLeftColor: 色.黒,
                  },
            ]}
            // 押せるのは、計の列（見せ方が次へ進む）と、交代のある射手（表全体の内訳の見せ方が次へ進む）だけ
            disabled={!(archer.isTotalCalculator || 内訳.length > 0)}
            // 押せない見出し（合計の数）は読まない。名前の欄が「8射中5的中」と読む
            {...(archer.isTotalCalculator || 内訳.length > 0
              ? null
              : { role: 'presentation', tabIndex: -1, 'aria-hidden': true })}
            onPress={() =>
              archer.isTotalCalculator
                ? 計の見せ方を次へ()
                : useScoreStore.getState().交代の見せ方を次へ(見出し.まとめた列がある)
            }
            accessibilityLabel={
              内訳.length
                ? `計 ${的中の数}中。${内訳.map((一人) => `${一人.名} ${一人.的中}`).join('、')}。${内訳を閉じる ? '押すと内訳を出します' : 交代の見せ方 !== 1 && 見出し.まとめた列がある ? '押すと全員分を出します' : '押すと合計だけにします'}`
                : undefined
            }
          >
            {間隔か合計 ? null : 見出しの数()}
            {archer.isTotalCalculator ? (
              <View style={{ alignItems: 'center' }} testID="計の見せ方">
                {!!見せ方の名 && (
                  <Text style={{ fontSize: 9 * 倍率, color: 色.青, fontWeight: 'bold' }}>{見せ方の名}</Text>
                )}
                <Text
                  style={[
                    styles.hitCount,
                    { color: 色.青, fontSize: (合計の字.length > 4 ? 15 : 見せ方の名 ? 18 : 22) * 倍率 },
                  ]}
                >
                  {合計の字}
                </Text>
              </View>
            ) : null}
            <View
              style={
                横
                  ? { position: 'absolute', top: 0, bottom: 0, left: 0, width: 1.5, backgroundColor: 色.黒 }
                  : {
                      position: 'absolute',
                      bottom: 0,
                      left: 0,
                      right: 0,
                      height: 1.5,
                      backgroundColor: 色.黒,
                    }
              }
            />
          </TouchableOpacity>
          {archer.isSeparator ? (
            // 間隔の列も立ごとに 1 つの箱にして、中のマス目は引かない。
            // 鍵が効くときは箱の端に鍵のアイコンを出し、箱のどこを押しても鍵が切り替わる（今までは端のマスだけ）
            <View style={横 ? { flexDirection: 'row' } : undefined}>
              {立の並び.map((立) => {
                const { 本数, 線 } = 立の箱(立);
                const 鍵 = 立の鍵(立);
                return (
                  <TouchableOpacity
                    key={立}
                    testID={'間隔の箱-' + archer.id + '-' + 立}
                    disabled={!鍵が効く || 触れない}
                    onPress={() => 鍵を押した(archer.id, 立)}
                    activeOpacity={0.7}
                    accessible={鍵が効く}
                    accessibilityRole="button"
                    accessibilityLabel={`${立 + 1}立目のロックを${鍵 ? '解除' : 'かける'}`}
                    aria-label={鍵が効く ? `${立 + 1}立目のロックを${鍵 ? '解除' : 'かける'}` : undefined}
                    style={[
                      {
                        width: 横 ? ます幅 * 本数 : ます幅,
                        height: 横 ? ます高 : ます高 * 本数,
                        backgroundColor: 'rgba(142,142,147,0.1)',
                        alignItems: 横 ? 'flex-end' : 'center',
                        justifyContent: 横 ? 'center' : 'flex-start',
                        paddingTop: 横 ? 0 : 3 * 倍率,
                        paddingRight: 横 ? 8 * 倍率 : 0,
                      },
                      線,
                    ]}
                  >
                    {鍵が効く && (
                      <Icons.Ionicons
                        name={鍵 ? 'lock-closed' : 'lock-open'}
                        size={16 * 倍率}
                        color={鍵 ? 色.赤 : 色.灰}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : archer.isTotalCalculator ? (
            // 計の列は立ごとに 1 つの箱。中のマス目は引かず、数を立の真ん中に置く。
            // 鍵は箱の端（縦は上・横は右）のアイコンを押したときだけ。ほかを押すと見せ方が次へ進む
            <View style={横 ? { flexDirection: 'row' } : undefined}>
              {立の並び.map((立) => {
                const { 本数, 線 } = 立の箱(立);
                const 鍵 = 立の鍵(立);
                const 字 = 立の計の字(立);
                return (
                  <TouchableOpacity
                    key={立}
                    testID={'計の箱-' + archer.id + '-' + 立}
                    onPress={計の見せ方を次へ}
                    activeOpacity={0.7}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={`${立 + 1}立目の計 ${字}。押すと見せ方が変わります`}
                    aria-label={`${立 + 1}立目の計 ${字}。押すと見せ方が変わります`}
                    style={[
                      {
                        width: 横 ? ます幅 * 本数 : ます幅,
                        height: 横 ? ます高 : ます高 * 本数,
                        backgroundColor: 'rgba(0,122,255,0.08)',
                        justifyContent: 'center',
                        alignItems: 'center',
                      },
                      線,
                    ]}
                  >
                    {/* 数と、見せ方の名前（的中数のとき以外）。縦は数の下、横は数の右に小さく出す。
                        立が多いと一番上の名前が見えなくなるため、どの箱でも何を出しているか分かるようにする */}
                    <View style={{ flexDirection: 横 ? 'row' : 'column', alignItems: 'center' }}>
                      {!横 && 字.includes('/') ? (
                        // 縦の表の分数は、上に分子・横線・下に分母と積む（箱が縦に長いので読みやすい）
                        <View style={{ alignItems: 'center' }}>
                          <Text
                            style={[styles.blockTotalText, { fontSize: 22 * 倍率, lineHeight: 26 * 倍率 }]}
                          >
                            {字.split('/')[0]}
                          </Text>
                          <View
                            style={{
                              width: 30 * 倍率,
                              height: Math.max(1, 2 * 倍率),
                              backgroundColor: 色.青,
                              marginVertical: 2 * 倍率,
                            }}
                          />
                          <Text
                            style={[styles.blockTotalText, { fontSize: 22 * 倍率, lineHeight: 26 * 倍率 }]}
                          >
                            {字.split('/')[1]}
                          </Text>
                        </View>
                      ) : (
                        <Text
                          style={[
                            styles.blockTotalText,
                            { fontSize: (字.length > 4 ? 16 : 字.length > 2 ? 20 : 24) * 倍率 },
                          ]}
                        >
                          {字}
                        </Text>
                      )}
                      {!!見せ方の名 && (
                        <Text
                          style={{
                            fontSize: 9 * 倍率,
                            fontWeight: 'bold',
                            color: 色.青,
                            marginTop: 横 ? 0 : 3 * 倍率,
                            marginLeft: 横 ? 6 * 倍率 : 0,
                          }}
                          testID={'計の見せ方の名-' + 立}
                        >
                          {見せ方の名}
                        </Text>
                      )}
                    </View>
                    {鍵が効く && (
                      <TouchableOpacity
                        testID={'計の鍵-' + archer.id + '-' + 立}
                        disabled={触れない}
                        onPress={() => 鍵を押した(archer.id, 立)}
                        accessible
                        accessibilityRole="button"
                        accessibilityLabel={`${立 + 1}立目のロックを${鍵 ? '解除' : 'かける'}`}
                        aria-label={`${立 + 1}立目のロックを${鍵 ? '解除' : 'かける'}`}
                        style={{
                          position: 'absolute',
                          top: 0,
                          width: ます幅,
                          height: 26 * 倍率,
                          alignItems: 'center',
                          justifyContent: 'center',
                          zIndex: 10,
                          ...(横 ? { right: 0 } : { left: 0, right: 0 }),
                        }}
                      >
                        <Icons.Ionicons
                          name={鍵 ? 'lock-closed' : 'lock-open'}
                          size={16 * 倍率}
                          color={鍵 ? 色.赤 : 色.灰}
                        />
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View style={横 ? { flexDirection: 'row' } : { flexDirection: 'column-reverse' }}>
              {射番の並び.map((射番) => {
                const 交代の名 = archer.substitutions?.[射番];
                return (
                  <ScoreCell
                    key={射番}
                    archerId={archer.id}
                    index={射番}
                    横並び={横}
                    mark={archer.marks?.[射番] || ''}
                    subName={交代の名 ? 名前を整える(交代の名) : ''}
                    isLocked={立の鍵(Math.floor(射番 / 4))}
                    立の切れ目={切れ目(射番)}
                    読み={読み上げの言葉(射番)}
                    onToggle={onToggleMark}
                  />
                );
              })}
            </View>
          )}
        </View>
      </View>
    );
  }
);
const styles = StyleSheet.create({
  header: {
    height: UIConfig.headerHeight,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 色.黒,
  },
  hitCount: { fontSize: 22, fontWeight: 'bold' },
  blockTotalText: { fontSize: 24, fontWeight: '900', color: 色.青 },
});
Object.defineProperty(exports, '__esModule', { value: true });
exports.ArcherColumnView = ArcherColumnView;
