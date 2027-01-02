/**
 * 遅い電波のライブを 2 台ででたらめに触り続けたあと、入れた ○× が残っているか・2 台がそろうか（2027-01-02）。
 * 単体の test/ransuLive.test.js は 1 手ごとに返事が着ききるのを待つので、返事の前に次を押す・電波が止まる・
 * 読み込み直す・抜けて入り直す・途中でリンクを配る、が重なったときはここで見る。
 * 時間がかかり、当たる所も毎回違うので、種を渡したときだけ流す（全件には入らない）。
 *
 *   DET_TANE=1-6 npm run e2e:emu -- e2e/liveDetarame.spec.mjs --project=スマホ --no-deps
 *     DET_TE=40   1 台の手数
 *     KEIKA=1     押した手も出す
 *
 * 奇数の種 … 2 台が別の人の ○× を触り、たまに人を足す。入れた ○× は、1 つも失われてはいけない
 * 偶数の種 … 取り消し・やり直し・人の追加も、同じ人の ○× も混ぜる。終わったら 2 台がそろう
 */
import { test, expect } from '@playwright/test';
import { 案内を止める, 画面が出るまで待つ, 入り口が決まるまで待つ } from './helpers.mjs';
import { 団体で入る, 確かに打つ, 同意の窓なら同意する } from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳 } from './emu-dantai.mjs';
import { 検証のパスワード } from '../scripts/fb-rest.mjs';
import { 乱数を作る } from '../scripts/detarame-buhin.mjs';

test.use({ storageState: { cookies: [], origins: [] } });
test.skip(!管理で書ける, 管理が要る訳);
const [初め, 終わり = 初め] = (process.env.DET_TANE || '').split('-').map(Number);
test.skip(!初め, '種（DET_TANE）を渡したときだけ流す');
const 手数 = Number(process.env.DET_TE) || 40;
const 人数 = 4;

/** ライブの線（WebSocket）を遅らせる・止める。順は入れ替えない。送りと返りは別々に遅れる */
const 遅い線 = async (頁, 乱) => {
  const 関 = { 止めた: false, 遅れ: 0, 切る: () => {}, 記録: [] };
  await 頁.routeWebSocket(/.*/, (手前) => {
    const 先 = 手前.connectToServer();
    // 回線ごと切る。送りかけの文は届かず、アプリは自分でつなぎ直して送り直す
    let 切れた = false;
    const 線の番 = 関.記録.push({ 道: 手前.url().replace(/[?].*/, ''), 送: 0, 受: 0, 切: 0 }) - 1;
    関.切る = () => {
      切れた = true;
      関.記録[線の番].切 = 1;
      手前.close().catch(() => {});
      先.close().catch(() => {});
    };
    const 通す = (送る, 向き) => {
      let 列 = Promise.resolve();
      return (文) => {
        // 遅れは重ねない（1 通ごとに足すと、続けて送ったときに何十秒もたまり、電波の遅さと違う形になる）
        const 着く時 = Date.now() + 乱() * 関.遅れ;
        列 = 列.then(async () => {
          const 残り = 着く時 - Date.now();
          if (残り > 0) await new Promise((解く) => setTimeout(解く, 残り));
          while (関.止めた) await new Promise((解く) => setTimeout(解く, 50));
          if (切れた) return;
          try {
            送る(文);
            関.記録[線の番][向き]++;
          } catch {
            /* もう切れた線 */
          }
        });
      };
    };
    手前.onMessage(通す((文) => 先.send(文), '送'));
    先.onMessage(通す((文) => 手前.send(文), '受'));
  });
  return 関;
};
const 盤面 = (頁) =>
  頁.evaluate(() => {
    const 中 = JSON.parse(
      globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage') ?? '{}'
    ).state;
    return ((中 && 中.archers) || []).map((人) => ({
      id: 人.id,
      名: 人.name || '',
      印: Array.from({ length: 中.shotsPerRound || 4 }, (_, 番) => (人.marks || [])[番] || '・').join(''),
      鍵: JSON.stringify(人.lockedBlocks || {}),
    }));
  });

const 未達がある = () =>
  !!(
    JSON.parse(globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage') ?? '{}').state
      ?.ライブの続き || {}
  ).未達;

for (let 種 = 初め; 種 <= 終わり; 種++)
  test(`遅い電波のライブをでたらめに触っても、○× が失われず 2 台がそろう（種 ${種}）`, async ({
    browser,
  }, 情報) => {
    test.setTimeout(300_000);
    const 分ける = 種 % 2 === 1;
    const 団体 = await 検査の団体を作る(`ldet${種}`);
    const 名 = 'det' + 種 + Date.now().toString(36);
    const 見つけた = [];
    const 台 = await Promise.all(
      [0, 1].map(async (番) => {
        const 乱 = 乱数を作る(種 * 1000 + 番);
        const 場 = await browser.newContext({
          ...情報.project.use,
          storageState: { cookies: [], origins: [] },
        });
        const 頁 = await 場.newPage();
        const 一台 = { 番, 乱, 場, 頁, 手たち: [], 入れた: new Map() };
        頁.on('pageerror', (誤り) => {
          // iPhone（WebKit）は、読み込み直しで取り消した通信も誤りとして出す
          if (/due to access control checks/.test(String(誤り))) return;
          見つけた.push(`${番 ? '乙' : '甲'} 例外 ${誤り.stack || 誤り}`);
        });
        頁.on('console', (文) => {
          // 抜けたあとに回線が切れた手は、送り直さない（storeShared の 切れても送り直す）
          if (/場所取りに失敗: Error: disconnect/.test(文.text())) return;
          if (文.type() === 'error' && /\[Store\]|permission|ライブ/i.test(文.text()))
            見つけた.push(`${番 ? '乙' : '甲'} console ${文.text().split('\n')[0].slice(0, 200)}`);
        });
        一台.線 = await 遅い線(頁, 乱);
        await 案内を止める(頁);
        await 頁.goto('/');
        await 画面が出るまで待つ(頁);
        await 入り口が決まるまで待つ(頁);
        await 団体で入る(頁, 団体, 検証のパスワード());
        await 同意の窓なら同意する(頁);
        return 一台;
      })
    );
    const [甲, 乙] = 台;
    const マス = (頁, 人, 射) => 頁.locator(`[data-testid="ます-${人}-${射}"]`);
    const 参加する = async ({ 頁 }) => {
      await 頁.getByText('ライブ', { exact: true }).first().click();
      await 頁.getByText('ライブ記録に参加', { exact: true }).click();
      const 決定 = 頁.getByText('決定', { exact: true });
      await expect(async () => {
        await 頁.getByText(名, { exact: true }).first().click({ timeout: 5_000 });
        await expect(決定).toBeEnabled({ timeout: 2_000 });
      }).toPass({ timeout: 40_000 });
      await 決定.click();
      await 頁.getByText('記録用', { exact: true }).click();
      await expect(頁.locator('[data-testid^="ます-"]').first()).toBeVisible({ timeout: 40_000 });
    };
    let 終えた = false;
    try {
      for (let 回 = 1; 回 <= 人数; 回++) {
        await 甲.頁.locator('[aria-label="人（射手を追加）"]').first().click();
        await expect.poll(async () => (await 盤面(甲.頁)).length).toBe(回);
      }
      await 甲.頁.getByText('ライブ', { exact: true }).first().click();
      await 甲.頁.getByText('ライブ記録を開始', { exact: true }).click();
      await 確かに打つ(甲.頁.getByPlaceholder('session_name_123'), 名);
      await 甲.頁.getByText('決定', { exact: true }).click();
      await expect(甲.頁.getByText('ライブを開始', { exact: true })).toBeHidden({ timeout: 60_000 });
      await 参加する(乙);
      const 人たち = (await 盤面(甲.頁)).map((人) => 人.id);
      for (const 一台 of 台) 一台.線.遅れ = 一台.遅れ = [0, 150, 600, 1500][Math.floor(一台.乱() * 4)];

      const 触る = async (一台) => {
        const { 頁, 乱, 線, 番, 手たち, 入れた } = 一台;
        const 選ぶ = (並び) => 並び[Math.floor(乱() * 並び.length)];
        const 抜ける手 = Math.floor(乱() * 手数 * 1.5);
        const 配る手 = Math.floor(乱() * 手数 * 2);
        let 止め = 0;
        for (let 手 = 0; 手 < 手数; 手++) {
          if (止め && --止め === 0) {
            線.止めた = false;
            手たち.push('〈動く〉');
          } else if (!止め && 乱() < 0.08) {
            止め = 2 + Math.floor(乱() * 8);
            線.止めた = true;
            手たち.push('〈止まる〉');
          }
          if (乱() < 0.03) {
            手たち.push('〈切れる〉');
            線.切る();
          }
          if (!止め && 乱() < 0.02) {
            手たち.push('〈読み込み直し〉');
            // 住所の書き換えと重なると、読み込み直しのほうが取り消されることがある
            await 頁.reload().catch(() => 頁.waitForTimeout(1000).then(() => 頁.goto('/')));
            await expect(頁.getByText(/ライブ中/)).toBeVisible({ timeout: 60_000 });
            await expect(頁.locator('[data-testid^="ます-"]').first()).toBeVisible({ timeout: 60_000 });
            continue;
          }
          if (手 === 抜ける手 && 番 === 1) {
            手たち.push('〈退出〉');
            // 圏外で付けた ○× は、リンクができたのを知る前に抜けると、前の枝に残って誰にも届かない（知っている残り。
            // 2027-01-02）。○× が残るかを見る種では、届いてから抜ける
            if (分ける) {
              線.止めた = false;
              await expect.poll(() => 頁.evaluate(未達がある), { timeout: 30_000 }).toBe(false);
              await 頁.waitForTimeout(3000);
            }
            await 頁.getByText('退出', { exact: true }).click();
            await expect(頁.getByText(/ライブ中/)).toHaveCount(0);
            await 頁.waitForTimeout(乱() * 1500);
            線.止めた = false;
            止め = 0;
            await 参加する(一台);
            手たち.push('〈参加〉');
            continue;
          }
          if (手 === 配る手 && !止め) {
            手たち.push('〈リンク〉');
            await 頁.getByText('共有', { exact: true }).first().click();
            const 欄 = 頁.getByPlaceholder(/文字以上/);
            const 出た = 頁.getByText('編集用', { exact: true });
            await expect(欄.or(出た).first()).toBeVisible({ timeout: 40_000 });
            if (await 欄.isVisible()) {
              await 確かに打つ(欄, 'ひみつ123').catch(() => {});
              await 頁
                .getByText('リンクを作る', { exact: true })
                .click({ timeout: 5_000 })
                .catch(() => {});
            }
            await expect(出た).toBeVisible({ timeout: 60_000 });
            await 頁.getByText('閉じる', { exact: true }).click();
            await expect(頁.getByText('ライブをリンクで共有', { exact: true })).toHaveCount(0);
            continue;
          }
          const 何 = 乱();
          if (!分ける && 何 < 0.15) {
            const 印 = 何 < 0.1 ? '取り消し' : 'やり直し';
            const 鈕 = 頁.locator(`[data-testid="${印}"]`);
            if (await 鈕.isEnabled().catch(() => false)) {
              手たち.push(印);
              await 鈕.click({ timeout: 3_000 }).catch(() => {});
            }
          } else if (何 >= 0.15 && 何 < (分ける ? 0.18 : 0.2)) {
            手たち.push('人を足す');
            await 頁.locator('[aria-label="人（射手を追加）"]').first().click();
          } else {
            const 人 = 分ける ? 人たち[番 * 2 + Math.floor(乱() * 2)] : 選ぶ(人たち);
            const 射 = Math.floor(乱() * 4);
            const 所 = マス(頁, 人, 射);
            try {
              await 所.click({ timeout: 5_000 });
              const 字 = (await 所.innerText()).trim() || '・';
              入れた.set(`${人} ${射}`, 字);
              手たち.push(`${人たち.indexOf(人)}-${射}${字}`);
            } catch {
              手たち.push(`${人たち.indexOf(人)}-${射}を押せない`);
            }
          }
          await 頁.waitForTimeout(選ぶ([0, 30, 120, 400]));
        }
        線.止めた = false;
        線.遅れ = 0;
      };
      await Promise.all(台.map(触る));
      const そろうまで = async (いつ) => {
        let 二つ;
        let 続き = 0;
        for (let 回 = 0; 回 < 25 && 続き < 3; 回++) {
          await new Promise((解く) => setTimeout(解く, 1000));
          二つ = await Promise.all(台.map(({ 頁 }) => 盤面(頁)));
          続き = JSON.stringify(二つ[0]) === JSON.stringify(二つ[1]) ? 続き + 1 : 0;
        }
        if (!続き)
          見つけた.push(
            `${いつ} 2 台が違う\n  甲 ${JSON.stringify(二つ[0])}\n  乙 ${JSON.stringify(二つ[1])}`
          );
        for (const [番, 表] of 二つ.entries()) {
          const 無い = 人たち.filter((人) => !表.some((行) => 行.id === 人));
          // 人を足した手を取り消すと、その人は消えてよい。初めの 4 人は、ライブの前に足したので消えない
          if (無い.length) 見つけた.push(`${いつ} ${番 ? '乙' : '甲'}に初めの人がいない ${無い.length} 人`);
          if (!分ける) continue;
          for (const 一台 of 台)
            for (const [所, 字] of 一台.入れた) {
              const [人, 射] = 所.split(' ');
              const 今 = ((表.find((行) => 行.id === 人) || {}).印 || '')[射];
              if (今 !== 字)
                見つけた.push(
                  `${いつ} ${番 ? '乙' : '甲'}の画面で、${一台.番 ? '乙' : '甲'}が入れた ${人たち.indexOf(人)}-${射} が ${字} でなく ${今}`
                );
            }
        }
      };
      await そろうまで('終わって');
      // 雲から読み直しても同じか（あとから入る人が見る盤面）
      await 乙.頁.reload();
      await expect(乙.頁.getByText(/ライブ中/)).toBeVisible({ timeout: 60_000 });
      await そろうまで('読み直して');
      終えた = true;
    } finally {
      const 手 = 台
        .map((一台) => `${一台.番 ? '乙' : '甲'}（遅れ ${一台.遅れ}）の手 ${一台.手たち.join(' ')}`)
        .join('\n  ');
      const 線 = 台.map((一台) => JSON.stringify(一台.線.記録)).join('\n  線 ');
      if (process.env.KEIKA || 見つけた.length || !終えた) console.log(`[種 ${種}]\n  ${手}\n  線 ${線}`);
      else console.log(`[種 ${種}] 押した手 ${台.map((一台) => 一台.手たち.length).join('・')}`);
      await Promise.all(台.map((一台) => 一台.場.close()));
    }
    expect(見つけた.join('\n'), '見つかった物').toBe('');
  });
