/**
 * 紹介への掲載の許可（groups/{団体}/config/listing）を、団体の持ち主だけが書けるか（firestore.rules・2026-10-09）を、
 * 検証環境の Firestore に当てて確かめる。
 *
 *   node scripts/check-listing-rules.mjs
 *
 * 部員の端末（個人ログイン）から団体の答えを変えられないことを見たいので、REST を直に叩く（改造した端末の役）。
 * 部員は中継の /kojin で入る（決まりは端末に所属のしるしを書かせない。fb-rest.mjs の 部員として入る）。役の割り当ての無い
 * 部員（既定の「部員（自分）」）を選ぶ。
 * 書くのは 団体 100003 の config/listing・確かめ用の仮の設定（config/zz確かめ…。書けないはずだが、通ったときのため）・
 * 中継が書いた所属のしるし（member_claims/{匿名の uid}）だけで、終わったら全部消す。config/listing は
 * e2e/listingConsent.spec.mjs も前後で消すので、同じ時間に流さない。ほかの文書には触らない（DELETE はこの 3 つだけ）。
 */
import { configFor, signIn, signInAnonymously, req, setDoc, listAll, 部員として入る, 検証のパスワード } from './fb-rest.mjs';

const { apiKey, projectId } = configFor('stg');
if (projectId !== 'kyudoscoremanager-stg') {
  console.error('停止：検証環境を指していません');
  process.exit(1);
}
const 団体 = '100003';
const 持ち主 = await signIn(apiKey, 'stg-c@example.com', 検証のパスワード());
if (!持ち主) throw new Error('検証環境の団体 100003 に入れませんでした');

// 部員：役の割り当ての無い人の個人ID を逆引き表から選び、中継の /kojin で入る（アプリの個人ログインと同じ道）
const 役 = await req(projectId, `/groups/${団体}/config/roles`, { token: 持ち主 });
const 割り当て = (役.json && 役.json.fields && 役.json.fields.割り当て && 役.json.fields.割り当て.mapValue.fields) || {};
const 逆引き = await listAll(projectId, `/groups/${団体}/member_lookup`, 持ち主);
const 行 = 逆引き.find(
  (d) => /^[A-HJKMNP-Z2-9]{6}$/.test(d.id) && d.data.memberId && !d.data.招待 && !(d.data.memberId in 割り当て)
);
if (!行) throw new Error('役の無い部員の個人ID が見つかりません');
const 匿名 = await 部員として入る('stg', 団体, 行.id);
if (匿名.結果 !== '入れた') throw new Error('部員として入れませんでした：' + 匿名.結果);
const しるし = `/member_claims/${匿名.uid}`;

const 許可 = `/groups/${団体}/config/listing`;
const 仮の設定 = `/groups/${団体}/config/zz確かめ${Date.now().toString(36)}`;
const 答え = {
  載せ方: '地域',
  名前: '',
  地域: '関東',
  ホームページ: true,
  他校への案内: true,
  聞いた文の版: 'ルール確認',
};
const 結果 = [];
const 確かめる = (題, 実際, 期待) => {
  const ok = 期待.includes(実際);
  結果.push(ok);
  console.log(`  ${ok ? '○' : '×'} ${題}：${実際}${ok ? '' : `（期待は ${期待.join('/')}）`}`);
};
try {
  console.log(`接続先: ${projectId}・団体 ${団体}`);
  確かめる('持ち主が許可を書く', (await setDoc(projectId, 許可, 答え, 持ち主)).status, [200]);
  確かめる('部員が許可を読む', (await req(projectId, 許可, { token: 匿名.idToken })).status, [200]);
  確かめる(
    '部員が許可を書き換える',
    (await setDoc(projectId, 許可, { ...答え, 載せ方: '団体名' }, 匿名.idToken)).status,
    [403]
  );
  確かめる(
    '部員が許可を消す',
    (await req(projectId, 許可, { token: 匿名.idToken, method: 'DELETE' })).status,
    [403]
  );
  確かめる(
    '役の無い部員がほかの設定を書く（役に「設定」が無いので断る。11/19 から）',
    (await setDoc(projectId, 仮の設定, { 確かめ: true }, 匿名.idToken)).status,
    [403]
  );
  確かめる(
    '所属のない匿名が許可を読む',
    (await req(projectId, 許可, { token: (await signInAnonymously(apiKey)).idToken })).status,
    [403]
  );
} finally {
  await req(projectId, 仮の設定, { token: 持ち主, method: 'DELETE' });
  await req(projectId, 許可, { token: 持ち主, method: 'DELETE' });
  await req(projectId, しるし, { token: 匿名.idToken, method: 'DELETE' });
}
const 落ち = 結果.filter((x) => !x).length;
console.log(落ち ? `\n${落ち} 件が期待と違う` : '\n全部期待どおり');
process.exit(落ち ? 1 : 0);
