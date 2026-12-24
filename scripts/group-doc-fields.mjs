/**
 * 団体の 2 つの文書に、いまの版が置く欄の一覧。見る道具（check-group-account-rules.mjs）と片付ける道具
 * （tidy-group-docs.mjs）が使う。ここに無い欄は「余計」と言われ、片付ける道具が消す。
 * firestore.rules が許す欄と合っているかは test/publicGroupDocFields.test.js が見る。
 */

/**
 * 誰でも読める帳面（group_accounts/{団体}）。
 *   verified … 登録メールアドレスを確かめた印
 *   pendingEmail・pendingUid … 登録メールアドレスの切り替え中だけ
 *   previousEmail・ownerUid … 切り替えてから 30 日だけ（src/groupLogin.js）
 *   stopped … 運営者がログインを止めているあいだだけ
 */
export const 帳面の欄 = [
  'id',
  'email',
  'verified',
  'pendingEmail',
  'pendingUid',
  'previousEmail',
  'ownerUid',
  'stopped',
];

/**
 * 団体の文書（groups/{団体}）。liveSecretRenew・liveSecretOut は、ライブの合言葉の作り直しに使う。
 * liveStopped … 運営者がこの団体のライブ記録を止めているあいだだけある（止めた時刻）。
 * liveCut … そのうち、いま続いているライブも終わらせるとき（true）
 * notice … 運営者がこの団体だけに出しているお知らせ（src/shirase.js の 団体だけの帯）
 */
export const 団体の欄 = [
  'groupName',
  'liveSecret',
  'liveSecretRenew',
  'liveSecretOut',
  'liveStopped',
  'liveCut',
  'notice',
];
