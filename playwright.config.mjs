/**
 * Playwright の設定。書き出した dist/ を配って、本物のブラウザで動かす。
 *
 *   npm run build:stg     … 検証環境向けに書き出す（先に一度）
 *   npm run e2e           … 検査を流す
 *   npm run e2e:ui        … 目で見ながら流す
 *
 * ■ なぜこれを入れたか
 * 案内（チュートリアル）の不具合は、これまで全部この repo の人間が手で
 * 20回くらい押して目で見つけてきた。吹き出しの位置、行き止まり、押しやすさ。
 * どれも機械で測れるものだった。
 *
 * ■ 注意
 * dist/ は書き出したときの接続先（本番／検証）を焼き込んでいる。
 * 検査を流す前に、必ず検証環境向けに書き出し直すこと。
 */
import { defineConfig, devices } from '@playwright/test';
// 手元のエミュレーターで流すとき（npm run e2e:emu）は、検査の側の問い合わせも手元へ向ける（e2e/emu-fetch.mjs）
if (process.env.FB_EMULATOR === '1') await import('./e2e/emu-fetch.mjs');
// 検証環境に検査の団体を作って流すとき（npm run e2e:stg。e2e/stg-kanri.mjs）
else if (process.env.STG_KANRI === '1') await import('./e2e/stg-kanri.mjs');
// 日付をずらして流すとき（PW_HIZUKE=2027-04-01。お試しで見る検査だけ。e2e/hizuke.mjs）
if (process.env.PW_HIZUKE) await import('./e2e/hizuke.mjs');

// 港と配り元は環境変数で差し替えられる。検査を流している最中に、
// 別の束を別の港で試したいときに使う（既定はこれまでと同じ）。
// 港は 8090 か 8091。検証環境の中継は決めた出どころしか通さない（chukei/wrangler.toml の ALLOWED_ORIGINS）。
// ほかの港では個人ログイン（中継の /kojin）が CORS で断られ、下ごしらえの「団体100002に個人で入っておく」が
// 90 秒待って落ち、残りの検査が 1 件も流れない（12/6 に 8093 で 3 回。手元のエミュレーターは中継も手元なので別）
const 港 = Number(process.env.PW_PORT) || 8091;
if (process.env.FB_EMULATOR !== '1' && ![8090, 8091].includes(港))
  console.warn(
    `PW_PORT=${港} は検証環境の中継が通さない港です。個人ログインの下ごしらえが落ちます（8090 か 8091 を使う）`
  );
const 配り元 = process.env.PW_DIST || 'dist';
const 画面 = process.env.PW_GAMEN ? process.env.PW_GAMEN.split('x').map(Number) : null;

export default defineConfig({
  testDir: './e2e',
  // ファイルの中の検査も別々の列に配る（1つの検査の中の手順は、どの設定でも順番どおり）。
  // 順番に頼るファイルは、ファイルの中で test.describe.configure({ mode: 'serial' }) を指定してある。
  // 2026-10-10：ファイルごとに 1 列だと、iPhone（WebKit）のライブの検査 12 件が 1 列に並んで 45 分かかり、
  // 全体が 51 分だった（WebKit は 2 台・3 台のライブで応答がまとまって遅れ、1 件 5〜15 倍遅い）。
  // 分けて 6 並列で 15.8 分。落ちる数は変わらない（iPhone の時間切れが 2〜3 件、単独では通る）。
  // 並列だけ 6 に上げても 49 分だった（ライブの 1 列が決める）
  fullyParallel: process.env.PW_FULLY !== '0',
  // 検査の束（ファイル）どうしは並列でよい。団体を分けてあるので取り合わない
  //（scripts/stg-fixtures.mjs、test/e2eSetup.test.js で決まりを押さえている）
  // 2026-10-21 に測り直した（28 スレッドの PC・全 490 件）：
  //   6 並列 20.0 分・落ち 3 ／ 9 並列 14.4 分・落ち 2 ／ 12 並列 11.7 分・落ち 5
  // 6 並列のときは、検査の合計時間を 6 列で割った値とほぼ同じ（列は隙間なく埋まっていた）。
  // 12 では、ライブを開き直す検査（3 機種とも団体 100006）と端末での読み取り（CPU を食う）が新たに落ちた。
  // 9 で落ちた 2 件は、単独で流すと通った
  workers: Number(process.env.PW_WORKERS) || 9,
  // GitHub（CI）でだけ、落ちた検査を 1 回流し直す（2026-12-11 本人）。11/6 から 20 回中 18 回が「失敗」で、落ちるのは毎回
  // 3〜13 件の取り合い（手元で 1 件ずつ流すと通る）。いつも赤いと本物の落ちに気づけないため。2 回目で通ったものは
  // 「flaky」として結果に残る（そこも見る）。手元は 0 のまま（落ちたら単独で流し直して見分ける。AGENTS.md）
  retries: process.env.CI ? 1 : 0,
  // 案内は27手順あり、手順ごとに位置を測る間がある。既定の30秒では足りない
  timeout: 180_000,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${港}`,
    // 全件の流しでは記録（trace）を取らない。取ると CPU の仕事が 3 割増える（10/21：12 並列で合計 7616→5831 秒）。
    // 落ちた検査を単独で流し直すときに PW_TRACE=retain-on-failure を付けて取る
    trace: process.env.PW_TRACE || 'off',
    screenshot: 'only-on-failure',
  },
  // iPhone は WebKit で回す。日本では利用者の多くが Safari で開くうえ、
  // この案内は絶対配置・位置の実測・scrollIntoView に頼っていて、
  // そこは Chromium と WebKit で振る舞いが分かれやすい
  projects: [
    // 先に団体ごとのログインを1回だけ済ませ、控えを作る。
    // 各検査はそれを読み込むので、ログインの往復を繰り返さない。
    // 認証を短い間に何十回も投げなくなるので、429で落ちる取り合いも減る
    { name: '下ごしらえ', testMatch: /auth.setup.mjs/ },
    {
      name: 'スマホ',
      dependencies: ['下ごしらえ'],
      // PW_GAMEN=320x500 で、画面の大きさを変えて流す（画面の見張り e2e/miharu.js と使う）
      use: { ...devices['Pixel 5'], ...(画面 ? { viewport: { width: 画面[0], height: 画面[1] } } : {}) },
    },
    // iPhone(WebKit) も通っている。ここでしか出ない差が実際にあるので外さないこと
    // （例：localStorage のメソッドは WebKit では差し替えられず、検査が
    //  空振りしていた。パソコンだけ見ていると気づけない）
    // PW_IPHONE_NO_LIVE=1（GitHub の台）では iPhone のライブを外す。4 コアの台では WebKit を
    // 何台も同時に動かすライブが 5〜15 分かかって落ちた（10/22）。ライブの iPhone は手元で流す
    {
      name: 'iPhone',
      dependencies: ['下ごしらえ'],
      use: { ...devices['iPhone 13'] },
      ...(process.env.PW_IPHONE_NO_LIVE === '1' ? { testIgnore: /live\.spec\.mjs/ } : {}),
    },
    { name: 'パソコン', dependencies: ['下ごしらえ'], use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    // 無い道は index.html へ回す（本番の Firebase Hosting の rewrites と同じ）。
    // これが無いと、ログイン後に URL が /record へ変わったあとの再読み込みで
    // /record を取りにいって404になり、画面が白紙になる。
    //
    // 以前は `npx --yes http-server … --proxy http://127.0.0.1:${港}?` を使って
    // いたが、2つ困ることがあった（scripts/e2e-server.mjs に詳しく書いてある）。
    //   ・転送先が自分自身で、無い道が来るたびに接続が倍になる。機種を3つ
    //     同時に流すと配り口ごと落ちた（174件中120件が接続失敗で全滅）
    //   ・npx が間に入るので、止めても下の http-server が生き残り、
    //     港が掴まれたまま次の実行が始められなくなった
    // いまは node が直に聴いている。止めれば必ず離す。
    command: `node scripts/e2e-server.mjs`,
    env: { PW_PORT: String(港), PW_DIST: 配り元 },
    url: `http://127.0.0.1:${港}`,
    // 使い回さない。前の実行の配り口が残っていると、焼き直す前の束を
    // 配ってしまい、直したはずのものが直っていないように見える
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
