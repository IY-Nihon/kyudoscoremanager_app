# 弓道部的中ノート

弓道部や弓道の団体（中学・高校・大学・一般の会）の**的中（○×）の記録・分析・出欠**を、部員みんなの端末で共有するアプリです。
的場に置いた 1 台で記録しながら、ライブで全員のスマホに同じ盤面が映ります。紙の記録簿や
ホワイトボードをそのまま写真に撮って、○×を読み取ることもできます。

- 使う： https://kyudoscoremanager.web.app （PWA。iPhone / Android のホーム画面に追加して使う）
- 紹介ページ： https://kyudo-note.pages.dev/ （Cloudflare Pages。別リポジトリ `IY-Nihon/kyudoscoremanager-homepage`。2026-12-07 に移した。前の netlify.app は転送）

<p>
<img src="docs/images/record_ui.webp" width="180" alt="記録画面">
<img src="docs/images/analysis_ui.webp" width="180" alt="分析画面">
<img src="docs/images/history_ui.webp" width="180" alt="履歴画面">
<img src="docs/images/ai_chat_ui.webp" width="180" alt="AI の相談役">
</p>

## できること

| | |
|---|---|
| **記録** | 立ち順に並べた盤面で ○× を押すだけ。間隔・計・総計、途中交代、矢所（的のどこに当たったか）、鍵（押し間違い防止）、取り消し・やり直し |
| **ライブ** | 1 台で記録すると、同じ団体の全員の端末に即時に映る。リンクや QR で部外の人にも見せられる（見るだけ） |
| **写真から読む** | 板・紙・手書きのノートの記録を撮ると、名前と表の形を Gemini が、○× を端末の網（自前で学習）が読む。迷ったマスは黄色で知らせる。板の名前は名簿と照合して部員に寄せる。ホワイトボードの立ち順表と、練習の予定表（写真・PDF）も読む |
| **履歴・分析** | 日ごとの記録、タグで絞り込み、個人と団体の的中率の推移、順位、期間の比較。12 月 1 日〜1 月 15 日は、その年（1 月は前の年）の部の記録（一番中てた人・一番長い連中など）を 1 画面で見られる |
| **出欠** | 正規練習日を決めると、記録に出ていたかで出席率を数える。練習日は予定表の写真から入れられる（団体ログインだけ）。人を押し、日を押すとその場で直せる（管理者モード） |
| **AI の相談役** | 記録を読んだうえで「今月の調子は？」に答えるチャット |
| **団体と個人** | 団体 ID とパスワードで入る記録係と、個人 ID（大文字と数字の 6 字）か招待リンクで入る部員の 2 つの入り方。部員は自分の記録だけを見る |

## 作りの要点

- **Expo / React Native Web** の 1 つのコードで Web（PWA）として配信している（iOS・Android のアプリとしては出していない）。状態は zustand、同期は Firebase（Firestore・Realtime Database）
- **オフライン優先**：手元に確定してから雲へ送る。通信が切れても記録は止まらず、つながったときに突き合わせる
- **○× の読み取りは端末の中で**：マスを畳み込みの網（`scripts/ocr-cells/omomi-tatami.json`、描いた見本と本物の写真で学習・int8）で読み、迷ったマスだけ写真で学習した MobileNet 2 枚（`omomi-mobilenet.bin`、読み取りのときだけ取る）と混ぜる（詳しくは `scripts/ocr-cells/cnn/README.md`）。Gemini には ○× を書かせず、名前・表の形・日付だけ答えさせる（`src/ocrPrompts.js` の 記録の形の指示文。端末が読めなかったときだけ ○× つきで読み直す）。鍵は Cloudflare Workers の中継が持ち、アプリには置かない
- **検査**：単体 1500 件あまり（`node --test`。push のたびに GitHub Actions の「検査」で流れる）・決まりの模擬環境の検査（`npm run test:rules`）と、3 機種の Playwright e2e（検証用の Firebase 企画に対して本物の流れを通す。手元か、GitHub Actions の「E2E」で 20 台に分けて流す）
- **お知らせ・法務文書・バックアップ**：更新はアプリ内のお知らせで届け、利用規約とプライバシーポリシーはアプリと紹介ページの両方に、データは毎日暗号化して控える（非公開の別リポジトリで動かし、仕組みの公開の写しが `kyudoscoremanager_backup`）

---

以下は開発の手引き。Firebase の企画は本番が `kyudoscoremanager`、検証が `kyudoscoremanager-stg`。

- [設計の考え方](#設計の考え方) … なぜこの作りにしたか（同期・ライブ・写真の読み取り・AI・守り）
- [技術スタック](#技術スタック) と [コードの地図](#コードの地図) … どこに何があるか
- [セットアップ](#セットアップ)・[検査](#検査)・[配信](#配信) … 手を動かすとき
- [仕組みの詳しい話](#仕組みの詳しい話) … ライブのリンク・古い端末での速さ・ダークモード・多言語化
- [既知の課題](#既知の課題) と [src/ の成り立ち](#src-の成り立ち) … 経緯

## 設計の考え方

<details>
<summary>開く：なぜこの作りにしたか（同期・ライブ・写真の読み取り・AI・守り）（107 行）</summary>

ここに書くのは「なぜこの作りにしたか」。細かい決まりはそれぞれの場所に書いてある。

### 記録は手元が先、雲はあと（同期）

的場は電波が弱い。押した○×を雲の返事を待ってから出すと、その間押せなくなる。そこで
**手元に確定してから雲へ送る**。送れていない記録は「未同期」の印を付けて持ち、つながったときに送り直す。

- 手元と雲の突き合わせの決まりは [src/syncRules.js](src/syncRules.js) にまとめ、画面にも Firebase にも触れない関数だけにした（`node --test` で確かめられる）。雲のほうが新しければ雲、送れていない手元は手元を守る。ほかの端末が完全に削除した記録だけは、送れていない直しがあっても消すほうを優先する
- 起動のたびに全件を読まない。前回読んだ境目（雲の時刻 `lastModified`）より新しいものだけ取り、7 日ごとに全件でそろえ直す（[src/storeSync.js](src/storeSync.js)）
- 電波が無いとき Firestore は端末の控えから答える。そのときは「雲に無い＝消えた」とみなさない
- 消したものは控え（`permanentlyDeleted`）に残し、雲から消えたのを確かめてから手放す。消したはずの記録がよみがえらないように
- 保存済みの記録（雲にある記録）を直すのは通信中だけ。オフラインで直してあとで送ると、その間にほかの端末が直した項目とぶつかる（どちらを残すかを端末の時計で決めると、時計のずれで誤る）。雲へは直した項目だけを送り、送れなかったら端末に控えて（`直した項目の控え`）、同期でも直した項目だけを送り直す。メンバーの名前を直したときは、雲の記録を読んでその人の射手だけを直す（取引。送れなければ `名前の送り残し` に控える）。オフラインで付けた、まだ雲に無い記録はいつでも直せる

### ライブは「届いた盤面が正」

複数の端末が同じ記録表に同時に打つ。Realtime Database に、射手ごと・1 射ごとの道（`marks_by_id/{射手}/{番}`）で
書くので、2 台が別のますを押しても互いを消さない。盤面をまとめて送る操作でも、雲に載っていると分かっている内容
（控え）から変わったますだけ書く。受け取った側は届いた盤面をそのまま正にし、食い違ったまま残さない
（[src/storeShared.js](src/storeShared.js)・[src/storeLive.js](src/storeLive.js)）。団体のライブは推測できない合言葉の枝に置き（[src/liveSecret.js](src/liveSecret.js)）、
部外へはリンクで期限付きに配る（下の「ライブをリンクで配る」）。

### 写真の読み取りは、○×を端末、名前と表の形を AI

○×を生成 AI に読ませると遅く（答えが長い）、読み違いも混ざる。マス目の○×は形が決まっているので、
**端末の小さな網で読む**（畳み込みの網、迷ったマスだけ MobileNet。[scripts/ocr-cells/cnn/README.md](scripts/ocr-cells/cnn/README.md)）。
AI（Gemini）には名前・何人の何射か・板の左右の端・日付だけを答えさせる（[src/ocrPrompts.js](src/ocrPrompts.js) の 記録の形の指示文）。
その前に、縮めた写真を 1 枚、Gemini Decision 2（文を作らず、選択肢に確率で答える模型。約 1 秒。だめなら中継が Decision 1 に聞き直す）に送って「1 マスに 2 射を重ねて書くか、
1 射ずつか」を聞き（[src/ocr/kakikata.js](src/ocr/kakikata.js)）、決まればその書き方だけの指示文で読ませる（板なら考える量 0）。決まらなければ今までの指示文。
二つを突き合わせるのが [src/ocr/sashikae.js](src/ocr/sashikae.js)。AI が板の段の数を少なく答えることがあるので、板の帯の数の 2 倍の段でも読み、
印がよく乗るほうを採る（2026-12-17）。端末が迷ったマスは黄色で出し、
確認画面で人が見てから取り込む。読み違えるくらいなら空のまま黄色にする。

立ち順の写真は Gemini Decision 2 に名簿の 1 人ずつ「写っているか・左右どなりは誰か・何番目の立か」を聞いて並べる（[src/ocr/tachijunDecision.js](src/ocr/tachijunDecision.js)。3 回の頼みで 1 回目だけ写真を送る。写真は長い辺 2400 に縮める／引き伸ばす。怪しい人は黄色、写っているかもしれないのに並びに入らなかった部員は確かめの画面の下に黄色で出し、押すと入れる所を選べる。中継が混んでいると待つ長さ付きの 429 を返すので、1 枚で合計 90 秒まで待つ。だめなら今までの指示文で読む。2026-12-19 から本番も）。

### AI の相談役は、数えるのを道具に任せる

チャット（[src/AIChatBot.js](src/AIChatBot.js)）は、模型（Gemini）に記録を丸ごと読ませて数えさせない。足し算・並べ替え・
期間の切り方を間違えるからだ。数えるのは端末の関数（[src/chatStats.js](src/chatStats.js)）で、模型は道具（Function Calling。
[src/chatTools.js](src/chatTools.js)）を呼んで、返った数字と順番をそのまま使って答える。

- 道具は、全員の成績と順位・出欠・組分け・射位ごとの成績・記録の検索と取り出し・一人の詳しい成績（何本目の矢か・一射や一手）・矢所・
  2 つの期間の比べ・前の射と後の射の比べ・弓具を変えた前後・画面の移動・使い方の案内・部員の追加。部員の追加は、1 枚の登録のカードを押してから書く。利用者が書いていない名前（連番など）は断り、カードは 50 人ずつ（[src/chatMemberGuard.js](src/chatMemberGuard.js)）
- 形の決まった道具に合わない問いは、万能の集計（`aggregateStats`。[src/chatAggregate.js](src/chatAggregate.js)）で答える。
  絞り込み（期間・人・性別・学年・何射目・射位・曜日・タグ）と切り口（人・月・週・日・曜日・記録・射目・立目・射位・タグ・学年・性別・区分から
  2 つまで）を模型が組み、数えて並べるのは端末。名簿の人数は `listMembers`、計算は `calculate`（[src/chatCalc.js](src/chatCalc.js)。eval は使わない）
- 個人ログインでは、模型に渡す前に記録を本人の分へ絞り（ほかの人の列は空で残す。射位がずれないように）、全員の成績・出欠・
  部員の追加・名簿の道具も出さない（[src/chatPersonal.js](src/chatPersonal.js)・[src/chatScope.js](src/chatScope.js)）
- 会話の履歴と道具の結果は、SDK のチャットに任せず自前で積む。SDK の履歴では、道具の返事や模型の考えの印が落ちて会話が壊れた
- 答えは流し読みで出す。途中で切れたら 1 回だけ流し読みで送り直す
- 質問と答えは改善のため 1 年保存する（中継の `/hozon`。[src/improvementLog.js](src/improvementLog.js)、プライバシーポリシー第12条）

### AI の鍵はアプリに置かない（中継）

Gemini の鍵はアプリの束に入れると誰でも取り出せる。Cloudflare Workers の中継（別フォルダー `kyudo-chukei`）だけが
鍵を持ち、アプリの Firebase のログインの証を確かめてから Gemini へ流す。模型が混んでいれば次の模型へ切り替え、
答えの頭が来なければ打ち切る（中継の README）。

### 入り方は 2 つ、見える範囲は決まりで縛る（守り）

- **団体ログイン**（団体 ID とパスワード。中ではその団体の登録メールアドレスで Firebase に入る）… 記録係。団体の記録・名簿を読み書きする
- **個人ログイン**（団体 ID と 6 字の個人 ID、または招待リンク）… 部員。中継（kyudo-chukei の `POST /kojin`）が回数を絞ってから逆引き表を引き、
  所属の証を書く（端末は逆引き表を読めず、証も書けない。個人ID の総当たりを止める。2026-11-04）。個人ID は逆引き表にだけ置き、名簿の文書には置かない
- 団体の外からは読み書きできないよう、Firestore と Realtime Database の決まり（[firestore.rules](firestore.rules)・[database.rules.json](database.rules.json)）で
  団体の本人か所属を証明した部員に限っている。App Check（[src/setupAppCheck.js](src/setupAppCheck.js)）も入れてある（下の「App Check の強制」）
- 団体の中の「部員は自分の記録だけ」は、中継（kyudo-chukei の `POST /jibun`）が本人の分だけに絞って返す
  （記録 1 件に団体全員の射手が並ぶ形なので、決まりだけでは分けられない）。端末は記録の置き場を直接は読まない。
  「全員を見る」の役のある部員だけが、決まり（[firestore.rules](firestore.rules)）で直接読める

### ログインが外れても記録は消さない

2026-10-17、端末の Firebase のログインが外れ、案内どおりにログアウトしたら、送れていない記録（部内戦 27 人分）が
ログアウトで手元ごと消えた。いまは次のようにしてある（2026-10-24 に配信）。

- 開いたときに団体で入っているのに Firebase のログインが無い、または雲に `permission-denied` で断られたら、
  その場でログインし直す窓を出す（[src/ReloginModal.js](src/ReloginModal.js)）。入れるのは今の団体だけで、手元の記録には触らない
- 「あとで」を押してもよい。記録の画面の赤い帯から、また窓を開ける
- ログアウトしても、送れていない記録（`syncStatus` が `未同期`）は団体と入り方（団体・個人）ごとの控えに残し、
  次に同じ団体・同じ入り方で入ったら手元へ戻して送る（[src/unsentStash.js](src/unsentStash.js)）。団体アカウントを消したときだけ捨てる

### 配信に気づかせる（web）

配信しても、**開いたままのタブは読み込み直すまで古い束のまま**動きます。
ふだんは害が小さいのですが、ライブの置き場所（枝）が変わる回では、古いままの
端末が別の枝を見て「相手の○×が出ない」という直しにくい形になります。

そこで、新しい版に気づいたら、気づかれないときに自動で入れ替えます（`src/UpdateBar.js`・`src/updateNotice.js`。2026-11-08 から）。
画面が裏にあるとき・3 分以上離れて戻ってきたときはすぐ、画面を見ているときは 20 秒触れていなければ入れ替えます。
ライブ中・案内中・入力中・窓が開いている・写真の読み取りを預けている・分析か履歴を見ているときは待ち、その間は
画面の上に細い帯を出します（押せばすぐ入れ替わる）。開いている窓が「ログインし直してください」の窓だけなら、
待たずにすぐ入れ替えます（欄に字を打ちかけているときは待つ。2026-12-11）。手元の記録は端末に残るので消えません。

#### 何を見て気づくか

版の番号は持ちません。`index.html` を取り直して、そこに書かれた束の名前が
いま動いている束と違えば新しい版、と判断します（`src/updateNotice.js`）。
束の名前には中身のハッシュが入るので、配信のたびに必ず変わります。
版の番号を別に置くと、置き忘れたときに黙って知らせが出なくなります。

見に行くのは、画面が裏に回ったとき・戻ってきたときと 5 分ごと。取りに行くのは `index.html`
1枚だけです。

#### キャッシュそのものは、もともと問題になっていない

「ブラウザの強いキャッシュで古い JS が残る」ことは、この構成では起きません。

| 仕組み | 何をしているか |
|---|---|
| `pwa/sw.js` | `index.html` などはネットワーク優先で、キャッシュは通信できないときの後ろ盾だけ。名前にハッシュの入った束・字体・画像（`/_expo/static/`・`/assets/`）だけはキャッシュ優先（中身が変わらないため）。`skipWaiting` と `clients.claim` で自身も即入れ替わる |
| `firebase.json` | `index.html` と `sw.js` は `no-cache`。束は名前にハッシュが入るので `immutable` |

読み込み直せば必ず新しくなります。残っていた穴は「開いたままのタブ」だけで、
そこを上の自動の入れ替えと帯で埋めました。

</details>

## 技術スタック

| 領域 | 採用技術 |
|---|---|
| フレームワーク | Expo SDK 55 / React Native 0.83 / React 19.2 |
| Web対応 | react-native-web 0.21 (Metro bundler, `output: single`) |
| 状態管理 | zustand 5 (`src/useScoreStore.js`) |
| ナビゲーション | React Navigation 7 (bottom-tabs) |
| バックエンド | Firebase 13 — Auth / Firestore / Realtime Database / App Check（写真などのファイルは Firebase に置かない） |
| AI | Google Gemini API (AIチャットボット・写真の読み取りの名前と表の形)。鍵はアプリに置かず、Cloudflare Workers の中継（別フォルダー `kyudo-chukei`、`src/geminiChukei.js` から呼ぶ）が付ける |

## コードの地図

**変える前に**：権限・ログイン・同期・お試し・ライブ・AI・数え方の「崩してはいけない決まり」は [docs/kaeru-mae-ni.md](docs/kaeru-mae-ni.md) に 1 枚でまとめてある。

<details>
<summary>開く：どこに何があるか（83 行）</summary>

### ディレクトリ

```
App.js, index.js       エントリポイント
src/                   アプリ本体（失った元のソースを自分の配信物から取り戻し、読める形に直したもの）
assets/                アプリ内で使うアイコン・画像
pwa/                   PWA用の静的ファイル（デプロイ時にdist/へコピー）
scripts/               デプロイ・検証・修復・復元のスクリプト（ocr-cells/ は○×を読む網の学習、archive/ は使い終わったもの）
test/                  単体検査（node --test。npm test で走る）
e2e/                   本物のブラウザでの検査（Playwright。npm run e2e）
docs/                  法務文書（legal/）、画面写真（images/）、OCR の見本（ocr-samples/）、仕様書（plans/。今の形）。archive/ は昔の計画書と、終わった移行の手順（今とは違う）
.github/workflows/     検査（push のたび）・E2E（押したときだけ、20 台に分ける）・端末の画面と読み上げの調べ（押したときだけ）
*.rules, firebase.json Firebase の設定・セキュリティルール
```

### 画面

`src/MainNavigator.js` が定義する6タブ + オーバーレイのAIチャットボット。
「出欠」タブは `activeRole === 'group'`（団体ログイン）のときのみ表示されます。個人ログインの「メンバー」は、一覧ではなく自分の情報と弓具の画面です（名前は変えられず、招待リンクも出さない）。
ライブのリンクで来た人（来客）には「記録」だけを出します。

| タブ | 実装ファイル |
|---|---|
| 記録 | `src/RecordScreen.js` |
| 履歴 | `src/HistoryScreen.js` |
| 分析 | `src/AnalysisScreen.js` |
| メンバー | `src/MemberScreen.js` |
| 出欠 | `src/AttendanceScreen.js` |
| 設定 | `src/SettingsScreen.js` |
| （常駐） | `src/AIChatBot.js` |

### src/ の主なファイル

```
src/useScoreStore.js     店（状態）の中核。初めの値・ログインの切り替え（setAuth）・端末への控え
src/store*.js            店の操作を分野ごとに分けたもの（2026-10-05）：storeSync（雲との同期と見張り）・
                         storeSessions（記録）・storeMembers（名簿）・storeBoard（記録表の盤面）・
                         storeLive（ライブ）・storeListing（紹介への掲載）・storeShared（共通の部品）・
                         storeSlice（画面が使う項目だけを購読）
src/MainNavigator.js     タブ定義・ディープリンク設定
src/LoginScreen.js      団体/メンバーログイン・メールアドレス復旧
src/RecordScreen.js      記録画面
src/HistoryScreen.js     履歴画面
src/AnalysisScreen.js   分析画面
src/FurikaeriBuModal.js  部の年のふりかえりの窓（分析の上の「○○年のふりかえり」。数え方は furikaeriBu.js）
src/MemberScreen.js     メンバー管理
src/SettingsScreen.js   設定・お問い合わせ
src/AIChatBot.js        AIチャットボット（指示文と Q&A は chatKnowledge.js、道具の宣言は chatTools.js、見た目は chatStyles.js）
src/OCRRecordModal.js        写真から記録・立ち順を読み取る窓（○× は src/ocr/ の端末の読み取り）
src/AttendanceScreen.js         出欠管理
src/AttendanceCheckModal.js     出欠入力モーダル
src/ArrowLocationView.js        矢所記録ビュー
src/ArrowLocationPopover.js     矢所入力ポップオーバー
src/KyudoBackgroundAnimation.js ログイン画面の背景アニメーション
src/db.js                   Firebase 初期化
```

その他のモーダル・コンポーネントも `src/` 直下にあります。

画面にも Firebase にも触れない純粋な部品は別に切ってあります。こちらは
そのまま検査でき（`test/` に対の検査があります）、`npm test` で型も見ます
（`tsconfig.check.json`）。

```
src/liveSecret.js      ライブを置く枝の名前（団体ごとの合言葉）
src/liveShare.js       URL共有。編集用と閲覧用、合言葉、有効期限
src/livePresence.js    ライブにつないでいる台数
src/sha256.js          枝を導くためのハッシュ（自前。依存を増やさない）
src/localTrim.js       端末に残す記録を選ぶ（localStorage の上限対策）
src/backgroundSaver.js 画面が裏に回ったら RTDB を切る（同時接続の節約）
src/a11yLabels.js      読み上げ（VoiceOver / TalkBack）の言葉
src/equipmentTrend.js  弓具を変えた前後の的中の移り変わり
src/i18n.js            言葉の差し替え（既定は日本語）
src/updateNotice.js    新しい版が出たかの見分け
src/messages/          言語ごとの言葉（画面ごとに分ける）
src/statsRules.js      集計の決まり
src/chatStats.js       AIの答えのための集計（記録の要約も）
src/chatTools.js       AIの道具（Function Calling）の宣言
src/syncRules.js       同期の突き合わせ
src/retsuNoMitate.js  記録表の列ごとの見立て（チームの色・鍵・射位・計の数）。列の描き直しを減らす
```

</details>

## セットアップ

要るもの：Node 24（検査も同じ版）。決まりの検査とエミュレーターは Java 21。配信（`npm run deploy:web`）は
Windows PowerShell を使う。本番へ配る・本番を見る道具は `firebase login` も。

```bash
npm install
cp .env.example .env   # 各値を実際のFirebase設定に置き換える
npm start
```

開発（`npm start`・`npm run web`）と検証環境向けの束・E2E・検証の道具は、`.env.development.local`（倉庫に入れない）の
検証環境（`kyudoscoremanager-stg`）の接続先を使う。E2E と道具が入る試しの口座のパスワードも、同じファイルの
`STG_TEST_PASSWORD` の行に置く（公開の倉庫なので書かない。`scripts/fb-rest.mjs` の `検証のパスワード`）。
替えるときは `node scripts/stg-change-password.mjs 替える`（新しいパスワードを作り、検証環境の口座・このファイル・GitHub の Secrets の
`STG_ENV`・エミュレーターの控えをまとめて替える。画面には出さない。何も付けずに流すと見るだけ）。

## 検査

<details>
<summary>開く：単体・決まり・E2E の流し方と待ち方（118 行）</summary>

```bash
npm test        # 型（tsconfig.check.json）・未定義の名前・単体（node --test。1500 件あまり）
npm run lint    # src・App.js・e2e・scripts・test の全部
npm run test:rules  # 決まり（firestore.rules・database.rules.json）を模擬環境で（firebase emulators:exec。Java が要る）
npm run build:emu   # 手元のエミュレーターにつなぐ束（dist-emu）
npm run e2e:stg -- e2e/kesuMae.spec.mjs --project=スマホ   # お試しモードとエミュレーター専用の検査を、検証環境に本物の団体を作って流す（終わると消す。firebase login が要る。先に BUILD_OUT=dist-stg-e2e npm run build:stg）
npm run e2e:emu -- --project=スマホ   # それで E2E。検証環境の枠を使わない。遅れが無いので、時間の兼ね合いの不具合も出やすい
```

push すると、GitHub Actions の「検査」が型・単体・lint・決まり・束の書き出しを流す（`.github/workflows/test.yml`。master と PR だけ）。

決まりの模擬環境の検査（`test/emu`）は、断るべき手順（乗っ取り・番号の作り直し・使い捨てメール・4 桁の証・部員の書き換え・
端末からの証の書き込み・ライブの期限の操作）が断られ、ふつうの手順が通ることを見る。GitHub Actions の「検査」の `rules` でも流れる。

### App Check の強制（2026-11-13 に本番の Firestore・Realtime Database・中継で強制した）

強制は、印の無い・正しくない呼び出しが十分に減ってから入れた。下はそのときの手順（戻すときと、検証環境で試すときの控え）。順は Realtime Database → Firestore（Authentication の強制は
Identity Platform が要るので無料版では使えない）。

1. 中継の記録で印の様子を見る（kyudo-chukei の README の「App Check」）。`none`・`bad` が残っているうちは強制しない
2. **無料枠の注意**：印は reCAPTCHA の判定で作られ、無料で使えるのは月 1 万件まで。越えると印が取れず、強制していると全員が
   使えなくなる。強制の前に Google Cloud の reCAPTCHA の画面で月の件数を確かめ、Firebase コンソールの App Check →
   アプリ → 「トークンの有効期間」を延ばして（例 1 日）判定の数を減らす
3. Firebase コンソールの App Check → API で、Realtime Database を「適用」。数日見て困りごとが無ければ Firestore も
4. 中継の `wrangler.toml` の `APPCHECK_MODE` を `enforce` にして配る
5. 戻すときは、コンソールで「適用」を外す（すぐ効く）。印が取れない端末には、入り直しの窓の下に
   「入り直しても直らないときは、ブラウザを新しくして読み込み直してください」と「読み込み直す」が出る（src/ReloginModal.js）

単体は push のたびに GitHub Actions の「検査」でも流れる。画面と雲を通す E2E（Playwright。3 機種）は時間がかかるので、配信の前に流す。

### 配信の前に E2E を全部流す

E2E は検証用の Firebase 企画で流すので、検証向けの束を作ってから、それを配らせる。

```bash
BUILD_OUT=dist-stg-e2e node scripts/build-stg.mjs
PW_DIST=dist-stg-e2e npx playwright test --reporter=line
```

- `PW_DIST` を付けないと `dist` を配る。`dist` は `deploy:web` で作った**本番向け**の束なので、
  ログインの下ごしらえ（`e2e/auth.setup.mjs`）が全部落ちる
- 8091 番を別のもの（写真の読み取りの試しなど）が使っていると始まらない
- 3 機種を一度に流すと、iPhone（WebKit）の検査が取り合いで落ちることがある。落ちたものだけ
  `--workers=1` で単独に流し直し、通れば取り合い。単独でも落ちるものが本物
- 下ごしらえのログインが 1 回通らず全体が止まることもある（検証環境の混み）。流し直す
- 全件を 1 日に何度も流すと、検証環境の雲の 1 日の枠を使い切って 429 で落ちる（日本時間 16 時ごろに戻る）。全件は配信の前に 1 回

#### GitHub Actions で流す（手元の PC を空ける）

Actions → **E2E** → Run workflow。書き出しのあと 20 台に分け、1 台 2 並列で流す（全体で 8〜10 分）。
`grep` の欄に検査名の一部を入れると、その検査だけを流せる。

- iPhone のライブ（`e2e/live.spec.mjs`）は GitHub では流さない（`PW_IPHONE_NO_LIVE=1`）。4 コアの台では WebKit を何台も同時に動かすライブが詰まって落ちるため。配信の前は手元で流す：
  `PW_DIST=dist-stg-e2e npx playwright test e2e/live.spec.mjs --project=iPhone`
- GitHub では、落ちた検査を 1 回だけ流し直す（`playwright.config.mjs` の `retries`。手元は流し直さない）。2 回目で通ったものは結果に「flaky」と出る。落ちが続くもの・flaky が増えたものは見る
- 要る Secrets は `.github/workflows/e2e.yml` の頭に書いてある
- 公開リポジトリなので、ログは誰でも読める。失敗の写真や trace は上げない

### E2E の待ち方

`waitForTimeout`（決まった秒数だけ待つ）は使わない。状態か、要素の出現を待つ。

理由は速さだけではありません。**決まった秒数の待ちは、その裏にある競合を
覆い隠します。** 2026年8月30日に `e2e/live.spec.mjs` の固定待ちを外したところ、
覆われていた不具合が2つ出てきました。

| 出てきたもの | 何が起きていたか |
|---|---|
| 打ち込みが落ちる | 入力欄は controlled で、窓が開ききる前に打つと再描画で何文字か落ちる。`chk1788094022464946` が `c88094022464946` になり、**欠けた名前のライブが検証環境にでき**、参加一覧にも並んだ |
| 取り消しの確かめが早すぎる | 「3台の見え方が一致するまで」では、取り消しが届く前も一致しているので即座に返る。届いたことを確かめずに数えていた |

どちらも1500〜3000ミリ秒の待ちが覆っていて、**検査は通っていました**。

#### 使う道具（`e2e/helpers.mjs`）

| 道具 | いつ使うか |
|---|---|
| `こうなるまで待つ(読む, 良いか)` | 台をまたぐ同期。速いときは1秒足らずで届く |
| `確かに打つ(欄, 文字)` | 入力欄。打って、入ったか確かめ、違えば打ち直す |
| `画面が出るまで待つ(page)` | `goto` / `reload` のあと |
| `案内を止める` / `案内をあえて出す` | 開く前に案内を止める／あえて出す |
| `入り口が決まるまで待つ` | ログイン欄が出るか、もう入っているかが決まるまで |
| `ますが増えるまで待つ` / `画面が変わるまで待つ` / `横並びになるまで待つ` | 画面の変化 |

道具は `e2e/helpers.mjs` にまとめてある。各検査が同じものを別々に持っていた
ころは、今回見つけた罠（打ち込みが落ちる）の直しを1ファイルずつ入れる必要があった。

`live.spec.mjs` だけが持つもの（`射手を立てる` / `ライブを始める` /
`ライブに参加する` / `揃うまで待つ` / `印がつくまで待つ`）は、ライブ専用。

`fill()` は使わないこと。Chromium では入りますが、**WebKit では値が入りません**。

#### 決まった秒数を残してよい場合

`e2e/live.spec.mjs` には、書いた当時（2026-08-30）は 4 か所だけ残し、それぞれ理由を書いていました。
2026-12-11 に数えると 12 か所ありました。理由の分からなかった 5 か所（操作の一覧を開いた・閉じたあと、取り消しの間、○ を入れる間、
列を運ぶ指の動きの間）は、1 つずつ外して iPhone で 2 回ずつ流し、通ったので外しました。残る 7 か所には、どれも理由を書き添えてあります。

- **「出ないこと」を見るとき** … 状態待ちにすると、出ないものを待って上限まで座る
- **外から見える合図が無いとき** … 認証の保存（IndexedDB）の書き終わりなど
- **見に行く間隔** … これは待ち時間ではない

#### アプリの起動は1回にする

案内とお知らせは **開く前**に止める（`案内を止める`）。開いてから
localStorage に書いて `reload` して効かせる作りだと、1つの検査につき
アプリを2回起動することになる。

これがいちばん効いた。iPhone の `live.spec.mjs` で **17.9分 → 12.3分**。
固定待ちを減らすより大きい。ブラウザの立ち上げが重いのは WebKit ほど顕著。

案内そのものを見る検査は `案内をあえて出す` で断りを入れる。
`addInitScript` は移動のたびに走るので、断らないと検査が消した設定を
毎回もとに戻してしまう。

#### 効き目

固定待ちは **182か所・363.1秒 → 77か所・123.1秒**（1機種あたり、66%減）。
起動の1回化と合わせて、全体は 34.8分 → 29.5分。

残る77か所には、消してはいけないものが含まれる（上の「決まった秒数を
残してよい場合」を参照）。数え直すには `waitForTimeout` を grep すればよい。

</details>

## 配信

<details>
<summary>開く：配信の手順と保守の道具（197 行）</summary>

配信の前に、上の「検査」の E2E を全件流す。

### 配信前に見るもの

```bash
npm run ops:check
```
```bash
npm run ops:audit
```
```bash
npm run ops:lookup
```
```bash
node scripts/check-marks-length.mjs prod
```

いずれも読むだけです。出ている決まりと手元の食い違い・個人IDの重複・
日時の型の壊れ・逆引き表の迷子・記録の形・○×の数と射数の食い違いを見ます。

### 順序（守ること）

**アプリを先、決まりを後**に出します。

```bash
npm run deploy:web
```
```bash
npm run deploy:rules
```

順序に理由があります。ライブは団体IDの枝から、団体ごとの推測できない
合言葉の枝へ移りました（`src/liveSecret.js`）。新しい決まりは短い枝を
拒みます。

- 決まりを先に出すと、まだ古い画面を開いたままの人は `live_sessions/{団体ID}`
  へ書こうとして拒まれ、画面を開き直すまでライブが使えません。
- アプリを先に出すと、新しい画面は合言葉の枝へ書きます。古い決まりは枝の
  名前を選ばないので、そのまま通ります。あとから決まりを出せば、穴だけが
  閉じます。

アプリを先に出すと、決まりを出すまでのあいだ、新しい根（`live_limits`・
`live_presence`・`live_view`）への書き込みが拒まれます。**共有リンクを作る
操作が失敗し、接続台数も出ません**。ライブ記録そのものは動きます
（`live_sessions` と `live_history` は古い決まりにもあり、枝の名前を選ばない
ため）。2つのコマンドを続けて叩けば、この窓は1分ほどです。

どちらの順でも、**出した瞬間に行われているライブは切れます**。枝が変わり、
主催者と参加者が別の場所を見るためです。お知らせにもその旨を入れてあります。
練習時間帯は避けてください。

決まりを出したあと、古い形の枝を片付けます。決まりが拒むようになるため、
アプリからは読むことも消すこともできなくなり、放っておくと的中・氏名・
立ち順が残り続けます。

```bash
npm run ops:prune-live
```
```bash
npm run ops:prune-live:run
```

1つ目は下見（何も消しません）。2つ目で実際に消します。

`deploy:rules` は RTDB と Firestore のルールの両方を出します。

Firestore のルールの管理者（`isAdmin()`）のアドレスは、公開の倉庫には例（`kanri@example.com`）だけを書いてあります。
`deploy:rules`（`deploy:rules:stg` も）は、手元の `.env` の `ADMIN_EMAIL` を差し込んだ写し（`.kimari/firestore.rules` と
`firebase.kimari.json`。倉庫に入れない）を作ってから配ります（`scripts/kimari-sashikomi.mjs`）。
素の `firebase deploy` では配らないでください。例のアドレスのまま出て、管理の操作が止まります
（例のアドレスはメールの確認ができないので、誰も管理者にはなりません）。

### npm run deploy:web の中身

1. `scripts/build-prod.mjs` → `expo export --platform web --clear` で `dist/` を生成し、
   焼き込まれた接続先が本番かを確かめる。そのあと `scripts/patch-index-html.mjs` が
   `lang="en"` → `"ja"` と `<title>` を直す
2. `scripts/deploy-web.ps1` → `dist/index.html` に OGP/PWA タグを注入し、`pwa/` 配下の
   manifest・Service Worker・アイコンを `dist/` へコピー
   （`dist/` は毎回再生成されるため、このコピーは毎回必要）
3. `firebase deploy --only hosting`
   直前に `firebase.json` の predeploy が `scripts/verify-hosting-bundle.mjs` を走らせ、
   `dist/` の接続先と配り先が食い違えば止める

`--clear` は必須です。付けないと、検証環境向けに書き出したときの設定が
キャッシュから使い回され、検証環境を向いた束が本番へ出ます（再現済み）。

配っているのは Web だけです。iOS の組み立ての台本（`.github/workflows/build*.yml`）は、使っていないので 2027-01-01 に外しました
（要るときは git の前の版から戻す）。

### 戻し方（配信で問題が出たとき）

慌てて手で直すと、アプリと決まりの組み合わせが増えて何が動いているのか
分からなくなります。**アプリと決まりは、出した順の逆に戻します。**

**1. まず何が起きているかを読む。** 決まりが原因か、アプリが原因かで戻す先が違います。

```bash
npm run ops:check
```

**2. 決まりを戻す。** 前の版は git にあります。出し直すだけで戻ります。

```bash
git show <戻したい commit>:firestore.rules > .kimari/mae.rules
```
```bash
node scripts/kimari-sashikomi.mjs .kimari/mae.rules
```
```bash
npx firebase deploy --config firebase.kimari.json --only firestore:rules --project kyudoscoremanager
```

（`.kimari/` は倉庫に入りません。RTDB の決まりは `database.rules.json` を同じように取り出して戻してから
`npx firebase deploy --only database --project kyudoscoremanager`。どちらの決まりも、Firebase のコンソールの
「ルール」の履歴から前の版を見て戻すこともできます）

決まりだけを戻すと、**新しいアプリは新しい根（`live_limits`・`live_presence`・
`live_view`）へ書けなくなります**。共有リンクを作る操作が失敗し、接続台数も
出なくなりますが、ライブ記録そのものは動きます。

**3. アプリを戻す。** Firebase Hosting は前の版を持っています。コンソールの
Hosting → リリース履歴から「ロールバック」を押すのが確実で、こちらの手元の
状態に左右されません。手元から出し直すなら、戻したい commit を取り出してから
`npm run deploy:web` です。

**戻す順は「決まり → アプリ」。** 出すときの逆です。先にアプリだけ古くすると、
古いアプリが6文字の枝を使うのに新しい決まりが20文字を要求するので、
ライブが完全に止まります（上の「順序（守ること）」と同じ理由）。

**戻せないもの。** `ops:prune-live:run` で消した枝は戻りません。片付けの前に
中身を控えてください（スクリプトが残す JSON は件数だけです）。Firestore の
データは `npm run ops:backup` の控えから戻せます。

`scripts/stamp-live-release-day.mjs` は「最終更新から14日」を入れた回の
ためのものです。枝が変わったあとは古いライブがそもそも見えないので、
この回では要りません。

配信後、案内（チュートリアル）を一度も見ていない人には自動で案内が始まり、
その間だけ記録表が書き換わります（終了時に必ず元へ戻り、ライブ中は
始まりません）。

### 保守の道具（npm run ops:*）

本番向けの道具は `ops:` で揃えてあります。接続先は本番に決め打ちなので、
`--` で引数を渡す必要はありません。検証環境に向けたいときは
`node scripts/<名前>.mjs stg` と直に呼びます。

| 叩くもの | すること |
|---|---|
| `ops:check` | 出ている決まり・お知らせの版が手元と揃っているか |
| `ops:audit` | 本番データの粗探し（読むだけ） |
| `ops:lookup` | 逆引き表の迷子 |
| `ops:backup` | Firestore と RTDB の控えを取る |
| `ops:accept` | 配信後の受け入れ検査（先に `ops:backup` が要る） |
| `ops:orphans` | 記録の無い取り残された利用者を探す |
| `ops:reports` | 届いた不具合の便りを読む |
| `ops:prune-live` / `:run` | 古い形のライブの枝を片付ける |
| `ops:prune-reports` / `:run` | 不具合の便りを選んで消す（期限の過ぎた便りは、2026-12-04 から毎晩のバックアップの仕事が自動で消す。これは手で片付けるとき） |
| `ops:prune-inquiries` / `:run` | 受け取りから日が経ったお問い合わせを消す（既定は 180 日。プライバシーポリシー第18条第4項） |
| `ops:migrate-personal-ids` / `:run` | 名簿の文書から個人ID を外して逆引き表にだけ置く（2026-11-08 に本番で流し終えた。18 団体・325 人） |
| `ops:disposable` / `:run` | 使い捨てメールのドメインの一覧を入れる（週 1 回の増分は、バックアップの倉庫の仕事が足す） |
| `ops:expiry-rules` | 共有リンクの期限が決まりの側で効いているか（検証環境に当てる） |
| `ops:scan-japanese` | 画面に直に書かれた日本語の数（多言語化の残り） |

`ops:expiry-rules` だけは検証環境に当たります。使い捨ての枝を作り、
期限を過ぎさせて、本当に読めなくなるかを確かめて片付けます。本番のデータには
触れません。決まり（`database.rules.json`）を直したら必ず走らせてください。
画面の側の検査では、決まりが効いているかは分かりません。

`:run` の付かないほうは下見で、何も消しません。消す側だけ `:run` にして
あるので、打ち間違いで消えることはありません。

### 直に呼ぶ道具（node scripts/…）

npm の名前を付けていない、いざというときの道具です。使い方と注意は、それぞれの頭のコメントにあります。
接続先を引数で選ぶもの（`stg` / `prod`）は、既定が検証環境です。

| 道具 | すること |
|---|---|
| `restore-from-backup.mjs` | `ops:backup` の控えを Firestore へ書き戻す（既定は下見。`--run` で書く） |
| `restore-rtdb.mjs` | 控えを Realtime Database へ書き戻す（木ぜんぶを置き換える。本番は `--本番を上書きする` が要る） |
| `verify-restore.mjs` | 書き戻した先の件数を控えと突き合わせる（読むだけ） |
| `verify-backup-detail.mjs` | 雲の中身と控えの中身を細かく突き合わせる |
| `check-firestore-usage.mjs` | Firestore の読み書きの内訳と時間ごとの山（どこが回数を食っているか） |
| `check-member-visibility.mjs` | 個人ログインの人が自分の記録を見られない状態になっていないか（読むだけ） |
| `check-taibu-login.mjs` | 卒業・退部の人が、いま個人ログインしているか（読むだけ） |
| `check-listing-rules.mjs` | 紹介への掲載の許可を、団体の持ち主だけが書けるか（検証環境。e2e の listingConsent と同時に流さない） |
| `verify-rules.mjs` | 決まりの許可・拒否を本物の証で総当たりする（検証環境。部員は中継の /kojin で入る。部員を一度消して戻す） |
| `verify-app-flows.mjs` | アプリの操作（記録・ゴミ箱・名簿・設定・ライブ・部員の保存）が決まりで通るか（検証環境） |
| `verify-scale-state.mjs` | 部員が団体を切り替えたとき・ログアウトしたときに所属が入れ替わるかと、決まりの中の読みの速さ（検証環境） |
| `verify-account-flows.mjs` | group_accounts への書き込みの道（登録など）を確かめる |
| `verify-adversarial.mjs` | 正しくない使い方が決まりで弾かれるか |
| `verify-identity-edge.mjs` | 認証の同一性まわり（メールで団体を見分ける前提が崩れる場面など） |
| `verify-trash.mjs` | ゴミ箱の操作を本物の SDK で行い、見張りが受け取るものを見る |
| `verify-shared-undo.mjs` | ライブの取り消し・やり直しを本物の SDK で確かめる |
| `verify-warm-start.mjs` | 差分の同期の境目が本物の Firestore でも成り立つか（検証環境に書く） |
| `try-chat-attack.mjs` | AI チャットへの探りの文を本物の模型に当て、指示文や道具の名前が漏れないか（約 25 回呼ぶ。枠は本番と共有） |
| `try-lineup.mjs` | 立ち順の写真の読み取りを実物の写真で試す（名前入りの写真は倉庫に置かない） |
| `set-auth-email-templates.mjs` | 認証のメール（再設定・確認・変更のお知らせ）を日本語にし、差出人名と返信先を決める（既定は読むだけ） |
| `stg-mail-kakunin.mjs` | 検証環境の台帳の団体を、メールの確認が済んだ形にする |
| `seiri-sansho.cjs` | コメントが指すファイルと名前が今もあるか |
| `seiri-katachi.mjs` | 縮めたコードの残りの書き方（逆さの比べ・カンマの文など）を直す |
| `seiri-tsukawanai.mjs` | eslint が指した使っていない名前を消す |
| `seiri-async.mjs` | 中で待たない async を外す |
| `seiri-onaji.cjs` | 同じ並びの行がほかにもあるか（纏められる処理の下調べ） |

</details>

## 仕組みの詳しい話

<details>
<summary>開く：ライブのリンク・古い端末での速さ・ダークモード・多言語化（255 行）</summary>

### ライブをリンクで配る

ライブ中の青い帯を主催者が押すと、URLを2本作れます（`src/liveShare.js`）。
団体に入っていない人にも渡せます。

| 役 | できること | 置き場所 |
|---|---|---|
| 編集用 | 記録できる。○×は全員に届く | `live_sessions/{そのライブの枝}` |
| 閲覧用 | 見るだけ | `live_view/{閲覧の枝}`（書き込み用とは別の写し） |

守りの作りは3つです。

1. **団体の合言葉は配らない。** 配ると、その1本で団体の過去も未来も全部の
   ライブに入れてしまいます。共有するライブだけを専用の枝へ移し、リンクは
   その枝だけを指します。団体の枝には、参加一覧に出すための道しるべだけが残ります。
2. **編集用と閲覧用は別々の種から作る。** 同じ種だと、閲覧リンクを持つ人が
   編集用の枝を計算できてしまいます。リンクにはその役の種しか載りません。
3. **合言葉は照合しない。枝の名前を合言葉から作る。** 画面で照らし合わせるだけだと、
   URLを持つ人は開発者ツールで素通りできます。合言葉が違えば別の枝を見にいくので、
   そこには何もありません。合言葉はURLに載りません。

総当たりは「合言葉を試す → 枝を計算 → RTDB へ問い合わせる」の繰り返しで、
律速は通信です。それでも4桁の数字なら時間をかければ開くので、合言葉には
最低の長さ（6文字）を設けてあります。画面にも「長めに」と書いてあります。

#### 有効期限

配るときに持ちを選べます（12時間 / 24時間 / 7日間 / 期限なし）。既定は24時間です。
期限なしを既定にすると、ほとんどのリンクが永久に生き続けます。

期限は `live_limits/{枝}` に数（ミリ秒）で置き、**決まりの側**（`database.rules.json`）が
その枝の読み書きを丸ごと止めます。画面で「期限切れです」と出すだけでは、
開発者ツールで素通りできるためです。編集の枝と閲覧の枝の両方に置きます。
片方だけだと、もう片方から読み続けられます。

決まりでは、端末から期限を**縮められるが延ばせない**ようにしてあります。端末から延ばせると、
いちど配ったリンクが後からよみがえり、「期限を切った」と思っている人の
思い違いを生みます。二度目に配っても、同じリンクと**最初の期限のまま**が返ります。

延ばせるのは、中継（kyudo-chukei の `POST /enchou`）を通したときだけです（2026-11-26 から）。中継が、配った人・
団体アカウント・その団体に在籍している部員かを確かめてから、サービスアカウントで期限を書きます（リンクで来た部外の人・
卒業・退部した人は延ばせない）。延ばせるのは期限が切れる前だけで、今から 12 時間・24 時間・7 日間のどれか
（画面は `src/LiveExtend.js`・処理は `src/liveEnchou.js`。期限の 30 分前に下の帯で知らせる）。

期限を外してよみがえらせることもできません。中身（`live_sessions` /
`live_view` / `live_history` / `live_presence`）が残っているうちは、
`live_limits` を消せない決まりにしてあります。片付けは「中身 → 期限」の順です。

決まりが効くのは**つなぎ直したとき**で、すでに開いている見張りには更新が
届き続けます。そこで盤面にも期限を載せ、画面の側からも離れるようにしてあります
（ストアの `期限で閉じるか`）。両方あって初めて「もう見えない」が成り立ちます。

手元の記録は消しません。期限が切れたのは配ったリンクであって、その人が
取った記録ではありません。

確かめ方：

```bash
npm run ops:expiry-rules
```

閲覧用は写しです。書けるのは記録する側で入った端末だけで（[database.rules.json](database.rules.json) の `live_view`・
`live_view_editors`）、閲覧リンクで来た人は書けません。

#### リンクで来た人（来客）に出すもの

団体に入っていない人は「来客」として扱います（ストアの `共有の来客`）。
団体のデータを何も持っていないので、出すのは**記録の画面だけ**です。

| 出すもの | 出さないもの |
|---|---|
| 記録 | 履歴・分析・設定・メンバー・出欠 |
| ライブの盤面と○× | AIチャットボット（団体の記録を見て答えるため） |
| 退出（入口の画面まで戻る） | 使い方の案内（団体の画面を順に指すため） |

人の選択も開きません。名簿を持っていないので、開いても空の一覧が出るだけです。
**団体にログイン中の人が共有リンクを開いた場合は、これまでどおり名簿から選べます。**

ログイン中に共有リンクを開くと、手元の盤面はライブの内容で上書きされます。
書きかけの記録があるときは、参加する前に知らせます（ふつうの参加と同じ扱い）。

配った先の人は、記録中の的中・氏名・立ち順を見られます。
プライバシーポリシー第16条第3号(6)に、そのことを書いてあります。

### 古い端末での速さ

人が「遅い」と感じるのは、押してから描き変わるまで 100ms あたりから。
記録画面は 30 人 × 20 射で ○× のますが 600 個あり、古い端末（CPU を 6 倍遅く
した見当）では ○× を 1 つ押すのに 68ms かかっていた。これに端末への控えの
書き込み（大きい団体で 1.4MB。JSON にして書くのに 67ms）が毎回乗る。

2026-09-19 に直したこと：

| 直したもの | どこ | 効き目（30 人 × 20 射、CPU 6 倍遅く） |
|---|---|---|
| 端末への控えを、少し待って 1 回にまとめて書く | `useScoreStore.js` の `控えの書き出し` | 押すたびの 67ms が消える。8 回続けて押しても書くのは 2 回 |
| 列ごとの見立てを親で数字に直して渡す | `retsuNoMitate.js`、`ArcherColumnView.js` | 68ms → 42〜50ms。自分の列に関わらない ○× では列が描き直さない |
| 残り時間の帯を小さな部品に切る | `RecordScreen.js` の `期限の帯` | 毎秒の描き直しが記録表全体に及ばない |
| ますと列の購読を 1 つにまとめる | `ScoreCell.js`、`ArcherColumnView.js` | 差は測れる範囲になかったが、購読の数は減る |
| 端末の読み取り（○×の OCR）が主スレッドを塞がないように | `scripts/ocr-cells/ikitsugi.mjs`、`yomu.js`、`gazou-web.js` | 320 射の写真で 13.9 秒 → 9.0 秒。読んでいる間に画面が描き変わる回数 1 → 40 以上、一息に塞ぐ最長 13 秒 → 0.9 秒。マスの 9 割点を並べ替えでなく度数で取る、Float32 の板と板ごとの色の写し（合わせて 130MB）をやめる |
| 見張り（onSnapshot）が同じ中身を届けたときは書かない。起動時の同期は取りに行かない | `useScoreStore.js`、`syncRules.js` の `一覧が同じか` | 起動時に同じものを 3 回読み、そのたびに画面ぜんぶの描き直しと 2MB の控えの書き直しをしていたのをやめる |

2026-10-23 に、写真の読み取りの端末の時間も詰めた（答えは変えていない。過去の写真 10522 マスを Node・Chromium・WebKit で数えて違い 0）：

| 直したもの | どこ | 効き目 |
|---|---|---|
| Gemini を待つあいだに、写真を読む・明暗を伸ばす・平らにする を済ませる（同じ写真・同じ形には控えを返す） | `OCRRecordModal.js`、`gazou-web.js`、`koushi.mjs` | Gemini の答えのあとの CPU（PC）：10/11 の板 12.6 → 6.1 秒、9/6 の板 9.1 → 1.8 秒 |
| 直線を抜く投票を数の配列に・同じマスの計算を 1 回に | `yomu.js` の `直線を抜いた残り` | その関数が 6.6 倍速い |
| 明暗を伸ばすを 256 通りの表で、近くを塗るを縦横に分けて、縮めるを数え上げで | `koushi.mjs`、`manabu.mjs` | 4.3 倍・4.5 倍・3.1 倍 |
| 端末の読み取り 1 回に上限（端末の速さで伸ばす。PC で 60 秒〜） | `OCRRecordModal.js`、`ikitsugi.mjs` の締め切り | 読めない写真（記録画面を逆さに撮ったもの）で 688 秒 → 145 秒。普通の写真は遅い端末でも切らない |

写真を縮めて読む案は採らなかった。長辺 3200 で外れが 23 → 537 マスに増える（大きさの見当が画素で決め打ちのため）。

控えの書き込みを遅らせたので、画面が隠れる・閉じるときは待たずに書く
（`visibilitychange`・`pagehide`・`beforeunload`・`AppState`）。雲への同期と
ライブはここを通らないので、相手に届く速さは変わらない。

はかるには、検証用の配り口を立ててから `scripts/perf-tap.mjs` を叩く：

```
PW_PORT=8091 node scripts/e2e-server.mjs
node scripts/perf-tap.mjs 30 20 6        # 30 人・20 射、CPU を 6 倍遅く
node scripts/perf-tap.mjs 30 20 6 100    # さらに記録 100 件を端末に持たせて
```

押した時刻（`pointerdown`）と描き変わった時刻（`MutationObserver`）の差を 12 回
出す。±5ms は揺れるので、1 回の差で一喜一憂しないこと。

e2e は「端末に書かれる中身」を `localStorage` から読むが、書くのを遅らせたので
まだ書いていないぶんがある。`globalThis.__弓道の控え()` がその写しを返すので、
e2e では `(globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage'))`
と読む。storageState を取る `auth.setup.mjs` は、先に `globalThis.__弓道の控えを書く()` で
書かせる（Playwright は本物の localStorage を写すので、遅らせたぶんが入っていないと
入り直しになる。全機種の個人ログインの検査が落ちて気づいた）。単体の検査は
`test/helpers/storeHarness.js` が待ちを 0 にしている。

### ダークモード

設定 →「表示」→ 外観 で **ライト / ダーク / 端末に合わせる** を切り替えられます。
選択内容は AsyncStorage（キー `@kyudo/themeMode`）に保存されます。

#### 実装方式

色は [src/iro.js](src/iro.js) に名前を付けて 1 か所にまとめ、画面のコードは `色.青`・`色.地` のように名前で使います
（2026-10-16 に、各画面に直に書いていた色 1700 か所あまりを置き換えた）。名前は明るい画面（ライト）の色を指し、
**ダークの色は描くときに値から引いて差し替える**方式です。変換の定義は [src/theme.js](src/theme.js) の 1 ファイルにあります。
ライトとダークの色を名前ごとに 2 つ持つ形にしなかったのは、取り戻した当初は色が各画面に直に書かれていて、
画面を書き換えずにダークへ対応する必要があったためです。新しい色を足すときは、`iro.js` に名前を付け、
ダークでの色を `theme.js` の対応表に足します。

差し込み口は2つです。

| 差し込み口 | 対象 |
|---|---|
| [src/rn.js](src/rn.js) | `StyleSheet.create` の結果（styles 定義側）と、色未指定の `<Text>` `<TextInput>` の既定色 |
| [src/theme-runtime/jsx-runtime.js](src/theme-runtime/jsx-runtime.js) | 全 JSX の `style` / `color` 系 props（インライン側） |

JSX ランタイムは `babel.config.js` の `jsxImportSource: 'theme-jsx'` で全ファイルに適用され、
別名 `theme-jsx` は `metro.config.js` で `src/theme-runtime` へ解決されます。

#### 配色

元のパレットが Apple のシステムカラーで統一されていたため、ダーク側も Apple の
定義値をそのまま採用しています。**同じ色でも用途で変換先が異なる**ため、
変換表は背景用・文字用・罫線用に分かれています
（例: `#FFFFFF` は背景なら `#1C1C1E`、色付きボタン上の文字なら白のまま）。

| 用途 | ライト | ダーク |
|---|---|---|
| 画面背景 | `#F2F2F7` | `#000000` |
| カード・前面 | `#FFFFFF` | `#1C1C1E` |
| 沈んだ面・塗り分け | `#E5E5EA` `#F9F9F9` | `#2C2C2E` |
| 主要テキスト | `#1C1C1E` `#000` | `#FFFFFF` |
| 副次テキスト | `#3C3C43` | `#EBEBF5` |
| 淡色テキスト | `#8E8E93` | `#8E8E93`（共通・変換なし） |
| 区切り線 | `#C6C6C8` | `#38383A` |
| 青 | `#007AFF` | `#0A84FF` |
| 赤 | `#FF3B30` | `#FF453A` |
| 緑 | `#34C759` | `#30D158` |
| オレンジ | `#FF9500` | `#FF9F0A` |
| 藍 | `#5856D6` | `#5E5CE6` |

ログイン画面は元から独自のダーク基調（`#030508` + 金 `#E5C184`/`#B8965A`）で
設計されており、上表のライト色を使っていないため自動的に対象外になります。

#### 注意点

- テーマを切り替えると **ナビゲーション配下が再マウント**されます
  （色の変換は描画時に行うため。記録データは zustand ストア側にあるので失われません）。
  タブは先頭に戻り、開いていたモーダルは閉じます。
- 変換は「対応表にある色」だけが対象です。新しい色を追加するときは
  `src/theme.js` の変換表にも追記してください。
- Web で確認したところ未変換要素は全体の 0.3% 未満（文字色は 0 件）ですが、
  ゼロではありません。気になる箇所があれば個別に対応表へ追加してください。

### 多言語化（準備まで）

仕組みは `src/i18n.js`、言葉は `src/messages/` にあります。通してあるのは
読み上げの言葉（`src/a11yLabels.js`）と接続台数（`src/livePresence.js`）だけです。

画面の大半はまだ日本語が直に書かれています。その量は数えられます。

```bash
npm run ops:scan-japanese
```

2026年8月30日時点で **2,424か所・1,933種類・46ファイル**（注釈を除いた上限）。
数は変わるので、必ず上の道具で測り直してください。
だから既定は日本語のままにしてあり、言語の切り替えは画面に出していません。
いま切り替えられるようにすると、大半が日本語のまま混ざった画面になり、
日本語のままより使いにくくなります。

#### 1画面ずつ移す

2,400か所あまりを一度に移すと、差分が大きすぎて見きれません。辞書は画面・部品
ごとに分けてあり（`src/messages/a11y.js`、`src/messages/live.js` …）、
1画面ぶんの差分は次の3つだけになります。

1. その画面のファイル
2. `src/messages/<画面>.js`（新規）
3. `src/messages/index.js` の `束` に1行

手順:

1. `npm run ops:scan-japanese` で、その画面の件数を見る
2. `src/messages/<画面>.js` に `ja` と `en` を書く
3. `index.js` の `束` に足す
4. 画面の側を `訳('鍵')` に置き換える。既定は日本語なので見た目は変わらない
5. `npm test`（型検査・未定義の変数・単体）と、その画面の e2e を通す
6. 次の画面へ

移す順は **読み上げ → 記録 → 設定 → 分析** を想定しています。読み上げを
先に済ませたのは、画面の字が読めない人にとって唯一の手がかりだからです。

分け方そのものが崩れないよう、検査で押さえてあります（`test/i18n.test.js`）。

- 鍵がファイルをまたいで重なっていないこと（重なると、どちらが出るかが
  並び順で決まって追えなくなる）
- ファイルごとに `ja` と `en` が揃っていること
- `src/messages/` に置いたファイルが `束` に登録されていること
  （登録し忘れると、その画面だけ日本語のまま出る。日本語では正しく
  見えるので、英語で開くまで誰も気づかない）

#### JSON ではなく .js にしている理由

この repo では「なぜそう書いたか」を注釈で残すことにしています。JSON には
注釈が書けず、「大前を訳さない理由」のような、いちばん引き継ぎたいことが
落ちます。形式より、消えないことを採りました。

「大前」「落」「立ち」は訳していません。相当する英語が無く、`archer 1` や
`last archer` と置くと意味が変わります（大前は「1番目の人」ではなく、その立ちを
起こす役）。ローマ字を残し、説明を添えてあります。剣道の `men` / `kote`、
柔道の `ippon` と同じ扱いです。

</details>

## 既知の課題

<details>
<summary>開く：前に挙げていた課題と、どう直したか（18 行）</summary>

以前ここに挙げていた3件は解決済みです。何をどう直したかは残しておきます。
同じ形の指摘が繰り返し上がるためです。

| かつての課題 | いまの状態 |
|---|---|
| Firestore の `groups` が `auth != null` だけ | `canAccess()`（団体アカウント本人か、所属を証明した部員）に。**本番へ配信済み** |
| RTDB の `live_sessions` が認証不要 | 認証必須にしたうえで、枝を団体ごとの推測できない合言葉に変更（`src/liveSecret.js`）。**どちらも本番へ配信済み**（2026-08-31） |
| `src/db.js` の `ADMIN_EMAIL` / `ADMIN_PASSWORD` | 撤去済み。本番の束にも入っていないことを確認済み |

未配信のぶんは `npm run ops:check` で確かめられます。

- **`src/` は配信物から取り戻したコード**: 2026-09-19 に JSX と意味のある名前へ直しましたが、
  元の TypeScript ではなく、型の情報はありません（`tsconfig.check.json` で JS のまま検査）。
- **iOSビルドに native モジュールが増えた**: `@react-native-community/netinfo` を
  正式な依存にしたことで、次回の EAS Build から NetInfo のネイティブモジュールが
  組み込まれます（Web版は `navigator.onLine` を使うため影響なし）。

</details>

## src/ の成り立ち

<details>
<summary>開く：ソースマップから取り戻したコードを読める形にした経緯（77 行）</summary>

**`src/` は、このアプリの作者が自分で書いたコードです。** 途中で手元の元のソース（TypeScript）を
失ったため、自分で配信していた Web 版の束（Metro バンドル）とそのソースマップから取り戻し、
そこから作り続けています。取り戻した直後は機械が出力した読みにくい形だったので、次のように直しました:

- 取り戻した直後のファイル名は `JP_RecordScreen_593.js` のように **JP_ の接頭辞とモジュールID付き**
  でした。中身に合わせた名前（`RecordScreen.js`）へ改名済みで、取り戻したあとに書き足した
  `AttendanceScreen.js` などと同じ流儀に揃えています
- 中身は長らく **minify されたまま**（`(0, A.jsx)(View, {…})`、変数名が `e`, `t`, `n` 等）
  でしたが、2026-09-19 に読める形へ直しました。
  1. 機械的な変換（`scripts/yomiyasuku.mjs`）: JSX 構文・ふつうの `require`・
     `if` 文・`const`・`true/false` へ。意味は変えず、e2e で確かめてから入れています
  2. 手で名前を付け直す（`scripts/namae-shirabe.mjs` で下調べ、`scripts/namae-tsukeru.mjs`
     で束ごとに付け替え）: `s()` → `状態()`、`e({…})` → `書く({…})`、`W` → `styles` など。
     取り戻したあとに書き足したコードと同じく日本語の名前を使っています
  変換の途中で見つかった取り違え（図の軸の `x` を別名に変えていた、名簿の並びの
  比べ合いが片側しか見ていなかった、など）はコミットの説明に残してあります
- 展開されていた npm ライブラリは npm パッケージへ戻し済みです。1行転送するだけの
  中継ファイルも削除し、`require('firebase/firestore')` のように直接呼んでいます

`src/` 直下は 2026-09-19 時点で **75ファイル・1,756KB**、大きいファイルを分けたあとの 2026-10-16 時点で **122ファイル・約2.4MB**、2026-10-25 時点で **139ファイル・約2.6MB**、2026-12-11 時点で **187ファイル・約3.4MB**（`src/ocr/` などの下の階層は別）。すべて自作コードです。

かつては npm パッケージを1行転送するだけのファイルが20個あり、`require('./module_188')`
のように**番号で**呼んでいました。react を使うのに `module_37` → `module_38` → `react` と
二段辿るものもありました。中身は1行の転送しかないため、呼び出し側を本当の名前へ直して
すべて削除しています。

その後も react-native の部品ごとに `View.js` `Text.js` … と 18 個の橋渡しファイルが
残っていましたが、2026-09-19 に `src/rn.js` 1 つにまとめました。画面のコードは

```js
const { View, Text, StyleSheet } = require('./rn');
```

の 1 行で取ります。`Text` `TextInput` `StyleSheet` はダークモードの既定色を当てた
包みで、`Alert` はブラウザでは何も出ない素のものではなくアプリの中の窓（`AppDialog`）へ
流すもの、それ以外は react-native のものをそのまま通します（遅延の getter）。
`src/` で `react-native` を直接呼ぶのは `rn.js` 自身と `theme.js`（rn.js が依存するので逆向きにできない）、
`storeShared.js` と `storeSync.js`（店の共通部分と同期。画面に触れず `AppState` だけ使う。10/5 に useScoreStore.js から分けた）だけです。素の `Text` や `Alert` をうっかり使って
ダークモードで字が黒くなる・ブラウザで警告が出ない、という取り違えはこれで起きません。

### npm パッケージへ戻したライブラリ

date-fns / @expo/vector-icons / react-native（View・Text・StyleSheet 等17種）/
react-native-svg / expo-haptics / expo-file-system(legacy) / zustand(middleware) /
@react-native-async-storage/async-storage / firebase(app・auth・firestore・database) /
@react-navigation(native・bottom-tabs) / react-native-safe-area-context /
@react-native-community/netinfo / @google/generative-ai / expo-sharing /
zustand / react / react/jsx-runtime

firebase/app-check は、取り戻した当初は取り込んでいた場所が結果を捨てるだけで、App Check 自体も
ReCAPTCHA キー未設定で無効だったため、いったん取り込みごと外しました（配信物が26KB減）。
2026-09-24 に `src/setupAppCheck.js` から `firebase/app-check` を直接読み込む形で入れ直し、本番へ配信済みです
（reCAPTCHA Enterprise。検証環境の束では使わない）。2026-11-13 に本番の Firestore・Realtime Database・中継で強制した
（上の「App Check の強制」）。

かつて package.json に無い「隠れ依存」だった netinfo と generative-ai は、
正式な依存として追加済みです（`@react-native-community/netinfo@11.5.2` は
`npx expo install` で SDK55 互換版を取得）。

### NativeWind ランタイムの除去について

かつて全画面の JSX が経由していた `src/themedJsx.js` の実体は
**react-native-css-interop = NativeWind のランタイム**でした。しかし

- `package.json` に nativewind / react-native-css-interop / tailwindcss が無い
- `babel.config.js` にもプリセットが無い
- 自作コードでの `className` 使用が 0 件
- interop 本体も no-op（`maybeHijackSafeAreaProvider` は恒等関数、
  `interopComponents` が空のため要素差し替えも発生しない）

という状態で、全 JSX 呼び出しに挟まるだけの死荷重になっていたため、
`react/jsx-runtime` へ置き換えました（19ファイル削減）。その後 JSX 構文へ直したことで
`themedJsx.js` 自体も呼ばれなくなり、削除済みです。いまダークモードのインライン色を
変換しているのは `src/theme-runtime/jsx-runtime.js`（`babel.config.js` の
`jsxImportSource` で全ファイルの JSX がここを通る）です。

</details>

## ライセンス

コードは公開していますが、利用の許諾はしていません（[LICENSE](LICENSE)）。使う・直す・配るには、著作権者の許しが要ります。
使っている部品のライセンスは、アプリと同じ置き場にあります： https://kyudoscoremanager.web.app/licenses.txt （配信のたびに `scripts/make-licenses.mjs` が作ります）
