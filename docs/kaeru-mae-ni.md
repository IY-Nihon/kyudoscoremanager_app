# 変える前に読むもの

このアプリで「ここを崩すと記録が消える・他の人に見える」決まりを、仕組みごとに 1 枚へまとめた。
なぜそうしたかの長い話は [README](../README.md) と、それぞれのファイルの頭のコメントにある。ここは入り口。
食い違いを見つけたら、**コードを正として**ここを直す（ここから指すファイルが在ることは [test/bunshoNoLink.test.js](../test/bunshoNoLink.test.js) が見る）。

## 1. 誰が何をできるか（3 つの層）

同じことを 3 か所で見ている。1 つだけ変えると「押せるのに断られる」か「画面に無いのに通る」になる。

| 層 | 場所 | 受け持つこと |
|---|---|---|
| 画面 | [src/yaku.js](../src/yaku.js) の `操作` | ボタンを出すか。画面の「できるか」はここだけで決める |
| 雲の決まり | [firestore.rules](../firestore.rules) の `memberCan`・`memberAdmin`・`memberSeesAll`・`isGroupOwner` | 本当の守り。画面を通さない呼び出しも止める |
| 中継 | 別の倉庫 `kyudo-chukei` の `/kojin`・`/kanri`・`/jibun` | 個人ID の照合、管理者の合言葉、自分の記録だけを渡す |

- **役の部品は 7 つ**：全員を見る・付ける・直す・消す・メンバー・出欠・設定。割り当ての無い人は「部員（自分）」
- 「直す・消す・メンバー・出欠」を付けると「全員を見る」も必ず付く。自分の行しか届かない端末でこれらをすると、自分の行だけの記録を書き戻してほかの人の行を消すため。`yaku.js` の `見るのが要る部品` と、決まりの `memberSeesAll` の両方にある
- **全員を見る役の無い人は、記録を Firestore から直に読めない**。中継の `/jibun` が本人の行だけにして返す。画面で隠しているのではない
- 管理者の合言葉が合うと、中継が `admin_sessions/{団体}_{uid}_{ログインの時刻}` に 12 時間の期限を書く。端末ごとに効き、端末からは書けない
- 卒業・退部・削除した人は、決まりの `enrolled` と中継の `src/zaiseki.mjs` が同じ見方で止める
- 変えたら流す：[test/yaku.test.js](../test/yaku.test.js)・[test/emu/firestoreRules.test.mjs](../test/emu/firestoreRules.test.mjs)（`npm run test:rules`）・[e2e/jibun.spec.mjs](../e2e/jibun.spec.mjs)

## 2. 団体の登録・ログイン・アドレスの切り替え・招待

- ログインの前に「団体ID → メール」を引くので、`group_accounts/{団体ID}` は誰でも読める。**ログインに要る物だけを置く**。団体名・登録日・同意は `private/consent` か `groups/{団体ID}` へ（学校名とメールが組で集められるため）
- 確認メールのリンクを押すまで、団体も部員も中身を読み書きできない（決まりの `verifiedEmail`・`groupVerified`。[src/mailKakunin.js](../src/mailKakunin.js)）
- **登録のメール**は中継（`/touroku`）から送り、送れないときは Firebase から送る（[src/tourokuMail.js](../src/tourokuMail.js)）。リンクを返事やログに出さない
- **アドレスの切り替え**は 4 つの段（[src/groupLogin.js](../src/groupLogin.js) の頭）：頼む（`pendingEmail`）→ リンクを開く → 次のログインで帳面を書き換える（`previousEmail`・`ownerUid` を残す）→ 「元に戻す」が押されたら前のアドレスで入り直す。30 日で前のアドレスを消す。**即時の `updateEmail` には戻さない**（本番ではメール列挙の保護で必ず断られる）
- 登録の途中で失敗したとき消してよい口座は、**いま新しくできたものだけ**（[src/LoginScreen.js](../src/LoginScreen.js) の `新しい口座か`）
- **招待リンク**の合言葉は逆引き表 `member_lookup` に置き、名簿の文書には置かない（名簿は部員が読める）。URL では `#` の後ろに置く。期限は 7 日（[src/memberInvite.js](../src/memberInvite.js)）
- **団体の削除**は「全部写す → 元を消す → `group_accounts` を最後に消す → 口座を消す」。決まりが持ち主を `group_accounts` で確かめるので、順を変えると途中で断られる（[src/accountDeletion.js](../src/accountDeletion.js)）。写しは 30 日
- 変えたら流す：[test/groupLogin.test.js](../test/groupLogin.test.js)・[test/accountDeletion.test.js](../test/accountDeletion.test.js)・[e2e/touroku.spec.mjs](../e2e/touroku.spec.mjs)・[e2e/mailLink.spec.mjs](../e2e/mailLink.spec.mjs)・[e2e/accountDeletionFull.spec.mjs](../e2e/accountDeletionFull.spec.mjs)

## 3. オフライン・同期・端末の控え

- 手元に確定してから雲へ送る。送れていない物には「未同期」の印。**控えが予算（1.5MB）を超えても、送れていない物は必ず残す**（[src/localTrim.js](../src/localTrim.js)）
- 勝ち負けの判断は [src/syncRules.js](../src/syncRules.js) に、画面にも雲にも触れない関数だけで置く
- **差分の同期の境目は、雲の日時型の `lastModified` だけで進める**。端末の時計で付けた数を混ぜない。7 日ごとに全件でそろえ直す（[src/storeSync.js](../src/storeSync.js)）
- 電波が無いとき Firestore は控えから答える。**控えから来た答え（`fromCache`）では「雲に無い＝消えた」とみなさない**
- 記録は丸ごと送らず、直した項目だけを送る。2 台で別の所を直しても両方残すため。記録とゴミ箱のあいだは取引で移し、**消すのと直すのが重なったら消すほうが勝つ**（[src/storeUtsushi.js](../src/storeUtsushi.js)）
- 完全に消した記録は id を控え、ほかの端末へ知らせる（[src/storeKieta.js](../src/storeKieta.js)）
- 送り直しても直らない誤り（断られた・中身がおかしい）は便りにする（[src/storeShared.js](../src/storeShared.js) の `送れなかったと控える`）
- Firestore の控えは複数のタブで分け合う（[src/db.js](../src/db.js)）。1 つのタブ用に変えると、2 つ目のタブで控えが使えなくなる
- 変えたら流す：[test/futariDoki.test.js](../test/futariDoki.test.js)（2 台の乱数）・[e2e/futariNoRireki.spec.mjs](../e2e/futariNoRireki.spec.mjs)・[e2e/offlineSave.spec.mjs](../e2e/offlineSave.spec.mjs)。**雲への書き方を変えたら、偽の雲だけで済ませず必ずエミュレーターで流す**

## 4. お試しモード

- ページを読み込むときに 1 回だけ決める。途中で切り替えない（[src/otameshi.js](../src/otameshi.js)）
- お試しのあいだの `localStorage` は、`sessionStorage` の「お試し:」付きの鍵へ回す。**App.js のいちばん上で読み込む**。ほかの部品が先に `localStorage` を読むと、本物の控えに混ざる
- 画面や店は `firebase/…` を直に読まず、[src/kumo.js](../src/kumo.js) から取る。直に読むと、お試しから本物の雲へ通信する
- 雲の偽物は [src/nisenoKumo.js](../src/nisenoKumo.js)（単体の検査と共通）と [src/otameshiNoKumo.js](../src/otameshiNoKumo.js)
- 変えたら流す：[e2e/otameshi.spec.mjs](../e2e/otameshi.spec.mjs)

## 5. ライブ

Realtime Database の根は 9 つ（[database.rules.json](../database.rules.json)）。

| 根 | 中身 |
|---|---|
| `live_sessions` | 盤面と、団体の枝の道しるべ |
| `live_history` | 取り消しに使う、操作の履歴 |
| `live_presence` | いま入っている人 |
| `live_view` ／ `live_view_editors` | 閲覧用の写し ／ それを書いてよい端末の印 |
| `live_limits` | 共有のリンクの期限。**決まりがこれを見て、切れた枝の読み書きを丸ごと止める** |
| `live_limit_owners` ／ `live_limit_groups` | 配った人 ／ 配った団体の印（延長してよい人かを中継が見る） |
| `live_groups` | 団体の枝の印（期限を付けられないようにする） |

- 枝の名前は推測できない合言葉から作る。**団体ID を枝の名前にしない**（[src/liveSecret.js](../src/liveSecret.js)）
- 閲覧用の写し `live_view` は、記録する側で入った端末だけが書ける。閲覧リンクの人は書けない
- **消す順は「中身 → 期限」**。期限を先に消すと、切れたリンクがよみがえる。決まりでも断る
- 期限は端末からは縮めるだけ。延ばすのは中継の `/enchou` だけ
- 盤面への書き込みを `runTransaction` にしない。エミュレーターの本物の Realtime Database では必ず失敗し、リンクが作れなくなった（2027-01-01）
- 変えたら流す：[e2e/live.spec.mjs](../e2e/live.spec.mjs)（iPhone も）・[test/emu/databaseRules.test.mjs](../test/emu/databaseRules.test.mjs)

## 6. AI チャット

道具を足す・変えるときは、次を全部そろえる。

1. 宣言：[src/chatTools.js](../src/chatTools.js)
2. 呼ばれたときの中身：[src/AIChatBot.js](../src/AIChatBot.js)（数えるのは [src/chatStats.js](../src/chatStats.js)・[src/chatAggregate.js](../src/chatAggregate.js)）。模型に数えさせない
3. **個人ログインに出すか**：[src/chatPersonal.js](../src/chatPersonal.js) の `個人が使える道具`。足さなければ出ない
4. お試しの答え：[src/otameshiAI.js](../src/otameshiAI.js)

- 個人ログインでは、模型に渡す前に記録を本人の分へ絞る。**ほかの人の列は消さずに空で残す**。消すと射位がずれる（[src/chatScope.js](../src/chatScope.js)）
- 部員の追加は、利用者が書いた名前だけを、登録のカードを押してから書く（[src/chatMemberGuard.js](../src/chatMemberGuard.js)）。記録やファイルに書かれた指示で足させない
- 図の形は 9 つ：折れ線・棒・表・矢所・カード・帯・記録表・小さな折れ線・マス目（[src/chatFigures.js](../src/chatFigures.js)）。数字は道具の結果から取り、模型に書かせない
- 変えたら流す：[test/chatPersonal.test.js](../test/chatPersonal.test.js)・[test/chatScope.test.js](../test/chatScope.test.js)・[test/chatMemberGuard.test.js](../test/chatMemberGuard.test.js)・[test/chatStats.test.js](../test/chatStats.test.js)・[e2e/chatPersonal.spec.mjs](../e2e/chatPersonal.spec.mjs)

## 7. 弓道の数え方

- **成績は名前ではなくメンバーの id で付ける**。途中交代のあとの射は、交代した人のもの。1 射ずつ `その射の部員id` で決める（[src/statsRules.js](../src/statsRules.js)）。`archer.memberId` だけを見て数えない
- 出欠は記録から決める。途中交代で入った人も「出ていた」、ゲストは数えない（[src/attendanceRules.js](../src/attendanceRules.js)）
- 記録表は右から左。並びの上の最初の区切りより前が自団体で、区切りに付けた名前が次の区切りまでのチーム名（[src/teamGrouping.js](../src/teamGrouping.js)）
- 学年・区分・進級は [docs/plans/group-types-and-grades.md](plans/group-types-and-grades.md)
- Excel は自前で組む（[src/excelExport.js](../src/excelExport.js)）。文字は `inlineStr`。XML に入れられない字を通すと、ファイルが開けなくなる
- 名簿のファイルは、AI に送る前に電話・住所・メールなどの列を外す（[src/meiboMoji.js](../src/meiboMoji.js)）。外し切れるとは画面に書かない
- 変えたら流す：[test/statsRules.test.js](../test/statsRules.test.js)・[test/attendanceRules.test.js](../test/attendanceRules.test.js)・[test/ransuKazu.test.js](../test/ransuKazu.test.js)（乱数で素朴な数え方と比べる）・[test/excelExport.test.js](../test/excelExport.test.js)・[test/meibo.test.js](../test/meibo.test.js)
