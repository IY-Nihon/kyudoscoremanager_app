/**
 * 日付をずらして検査を流す（2027-01-02）。
 *
 *   PW_HIZUKE=2027-04-01 npx playwright test e2e/yokonaga.spec.mjs --project=スマホ --no-deps
 *
 * お試しの部の記録は「今日」から作るので、日が変わると中身も変わる。1/2 になったとたん、「13人」の記録を上から探して
 * 押していた検査が 3 機種とも落ちた（押す記録が 20 射のものに替わり、表が画面に入りきらない）。月の初め・年度の初めに
 * 落ちる検査や崩れる画面を、その日が来る前に見つけるためのもの。検査の側（Node）と画面の側の両方の今日をずらす。
 * 雲に入る検査では使わない（証の期限が合わなくなる）。お試しで見る検査だけに使う。
 */
const 日 = process.env.PW_HIZUKE;
const 本物のDate = globalThis.Date;
/** いまから何ミリ秒ずらすか（日本時間のその日の 10 時にする）。指定が無ければ 0 */
export const ずらす長さ = 日 ? new 本物のDate(`${日}T10:00:00+09:00`).getTime() - 本物のDate.now() : 0;

/** Date の「いま」だけをずらす。画面の中でも使うので、外の物を参照しない */
export const 今をずらす = (長さ) => {
  // 検査が自分で時計を決めている（page.clock）ときは、そのまま。上に足すと、決めた日でなくなる
  if (/** @type {any} */ (globalThis).__pwClock) return;
  const 元 = globalThis.Date;
  globalThis.Date = class extends 元 {
    constructor(...引数) {
      if (引数.length) super(.../** @type {[any]} */ (引数));
      else super(元.now() + 長さ);
    }
    static now() {
      return 元.now() + 長さ;
    }
  };
};
if (ずらす長さ) 今をずらす(ずらす長さ);
