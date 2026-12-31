/**
 * エミュレーター向けの検査（管理の資格 Bearer owner で団体を作る・雲へ直に書く）と、お試しモードの検査を、検証環境の
 * 本物の Firestore・Realtime Database・中継で流す（2027-01-01 本人「お試しモードではなくちゃんと検証環境で確認して」）。
 *
 *   npm run e2e:stg -- e2e/futariNoRireki.spec.mjs --project=iPhone
 *
 * STG_KANRI=1 のとき playwright.config.mjs が読む。検査の側（Node）から検証環境への問い合わせの「Bearer owner」だけを、
 * Firebase CLI の権限（firebase login）の通行証に替える。検証環境（kyudoscoremanager-stg）のほかには渡さない。
 * アプリ（ブラウザ）は、ふだんどおり決まりを通る。作った団体は e2e/.auth/stg-dantai-….txt に控え、
 * npm run e2e:stg の終わりに scripts/stg-kensa-katazuke.mjs が消す
 */
import { configFor, 検証環境の通行証 } from '../scripts/fb-rest.mjs';

const 企画 = 'kyudoscoremanager-stg';
const 設定 = configFor('stg');
if (設定.projectId !== 企画) throw new Error('.env.development.local が検証環境を指していません');
const ライブの根 = String(設定.databaseURL || '').replace(/\/+$/, '');

const 元 = globalThis.fetch;
if (!globalThis.__検証環境の管理) {
  globalThis.__検証環境の管理 = true;
  let 証 = null;
  let 取った時 = 0;
  const 通行証 = () => {
    if (!証 || Date.now() - 取った時 > 40 * 60_000) {
      取った時 = Date.now();
      証 = 検証環境の通行証();
      証.catch(() => (証 = null));
    }
    return 証;
  };
  globalThis.fetch = async (宛先, 頼み = {}) => {
    if (typeof 宛先 !== 'string') return 元(宛先, 頼み);
    const 道 = 宛先.replace(/\?key=emu$/, `?key=${設定.apiKey}`);
    const 頭 = { ...(頼み.headers || {}) };
    if (頭.Authorization !== 'Bearer owner') return 元(道, 頼み);
    const 雲か = new RegExp(
      `^https://(firestore|identitytoolkit)\\.googleapis\\.com/v1/projects/${企画}/`
    ).test(道);
    const ライブか = !!ライブの根 && 道.startsWith(ライブの根 + '/');
    if (!雲か && !ライブか) throw new Error('検証環境のほかへ管理の資格を渡さない');
    頭.Authorization = `Bearer ${await 通行証()}`;
    if (雲か) 頭['x-goog-user-project'] = 企画;
    return 元(道, { ...頼み, headers: 頭 });
  };
}
