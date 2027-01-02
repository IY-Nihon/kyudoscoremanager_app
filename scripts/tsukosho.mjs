/**
 * Firebase CLI のログイン（firebase login）で、運営の台本が使う通行証（access token）を取る。
 * 決まり（rules）を通らずに読み書きできる。前は台本ごとに写していた（2027-01-02 にまとめた）。
 *
 * ・鍵はこの倉庫に無い。手元の configstore にあるものを読むだけ。画面にもログにも出さない
 * ・client_id と client_secret は firebase-tools が公開しているもの（CLI の身元で、秘密ではない）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const 設定 = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');

/**
 * 通行証。取れなければ訳を出して、台本ごと終える。
 * 手元の通行証があと 5 分より長く使えればそれを返し、切れていれば取り直す
 * @returns {Promise<string>}
 */
export async function 運営の通行証() {
  const 鍵 = fs.existsSync(設定) ? JSON.parse(fs.readFileSync(設定, 'utf8')).tokens : null;
  if (!鍵 || !鍵.refresh_token) {
    console.error('Firebase CLI のログインがありません。firebase login をしてください');
    process.exit(1);
  }
  if (鍵.access_token && 鍵.expires_at - Date.now() > 5 * 60 * 1000) return 鍵.access_token;
  const 返事 = await fetch('https://www.googleapis.com/oauth2/v4/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com',
      client_secret: 'j9iVZfS8kkCEFUPaAeJV0sAi',
      refresh_token: 鍵.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const { access_token } = await 返事.json().catch(() => ({}));
  if (!access_token) {
    console.error(`通行証を取れませんでした（${返事.status}）。firebase login --reauth を試してください`);
    process.exit(1);
  }
  return access_token;
}
