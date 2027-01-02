/**
 * 同じ団体に 2 台で入り、両方をでたらめに押し続けたあと、2 台と雲の中身がそろうか（2027-01-02）。
 * 時間がかかり、当たる所も毎回違うので、種を渡したときだけ流す（全件には入らない）。
 *
 *   DET_TANE=1-6 npm run e2e:emu -- e2e/futariDetarame.spec.mjs --project=スマホ --no-deps
 *     DET_TE=60   1 台の手数
 */
import { test, expect } from '@playwright/test';
import {
  団体で入る,
  案内を止める,
  画面が出るまで待つ,
  入り口が決まるまで待つ,
  管理者の窓で入る,
} from './helpers.mjs';
import { 検査の団体を作る, 管理で書ける, 管理が要る訳, 文書の根, 管理 } from './emu-dantai.mjs';
import { 検証のパスワード, toFields, fromFields } from '../scripts/fb-rest.mjs';
import { 乱数を作る, 画面を見る } from '../scripts/detarame-buhin.mjs';

test.use({ storageState: { cookies: [], origins: [] } });
test.skip(!管理で書ける, 管理が要る訳);
const [初め, 終わり = 初め] = (process.env.DET_TANE || '').split('-').map(Number);
test.skip(!初め, '種（DET_TANE）を渡したときだけ流す');
const 手数 = Number(process.env.DET_TE) || 60;

// 団体から出る・鍵を変える・外へ書く物は押さない
const 押さない =
  /ログアウト|ログイン|パスワード|合言葉|登録メール|Instagram|利用規約|プライバシー|アカウント|ホームページ|PDF|ダウンロード|書き出|お問い合わせ|AI|画像|写真|管理者モード|個人ID|招待|新しくする/;
// 断られるのが正しい物は無いので、雲の断りは全部見る
const 数えない =
  /offline|client is offline|Could not reach|net::ERR_|Failed to load resource|AppCheck|favicon|downloadable font/;

const 控え = (page) =>
  page.evaluate(
    () =>
      JSON.parse(globalThis.__弓道の控え?.() ?? localStorage.getItem('archery-score-storage') ?? '{}')
        .state || {}
  );
/** 比べる中身だけにする。並びは id の順 */
const 印 = (印たち) => (印たち || []).map((一つ) => 一つ || '');
const 記録の形 = (一つ) => ({
  id: 一つ.id,
  題: 一つ.title || '',
  メモ: 一つ.note || '',
  本数: 一つ.shotCount,
  タグ: [...(一つ.tags || [])].sort(),
  統計: 一つ.includeInStats !== false,
  出欠: Object.fromEntries(Object.entries(一つ.attendance || {}).sort()),
  射手: (一つ.archers || []).map((人) => [人.id, 人.name || '', 印(人.marks).join(','), !!人.isSeparator]),
});
const 人の形 = (一つ) => ({
  id: 一つ.id,
  名: 一つ.name,
  性: 一つ.gender || '',
  年: 一つ.grade || 0,
  弓具: (一つ.equipments || []).length,
  区分: [...(一つ.divisionIds || [])].sort(),
});
const 順に = (並び, 形) => (並び || []).map(形).sort((甲, 乙) => String(甲.id).localeCompare(String(乙.id)));
const 比べる形 = (中) => ({
  記録: 順に(中.sessions, 記録の形),
  ゴミ箱: 順に(中.trash, 記録の形),
  名簿: 順に(中.members, 人の形),
  卒業生: 順に(中.alumni, 人の形),
});

for (let 種 = 初め; 種 <= 終わり; 種++)
  test(`2 台をでたらめに押しても、2 台と雲がそろう（種 ${種}）`, async ({ browser }, 情報) => {
    test.setTimeout(300_000);
    const 団体 = await 検査の団体を作る(`det${種}`);
    const 置く = async (道, 中身) =>
      expect(
        (
          await fetch(`${文書の根}/groups/${団体}/${道}`, {
            method: 'PATCH',
            headers: 管理,
            body: JSON.stringify({ fields: toFields({ ...中身, lastModified: new Date() }) }),
          })
        ).ok,
        道
      ).toBe(true);
    const 始めた時 = Date.now();
    const 人たち = Array.from({ length: 5 }, (_, 番) => ({
      id: `m${番}`,
      name: `乱田${番}`,
      gender: 番 % 2 ? '女子' : '男子',
      grade: (番 % 4) + 1,
      isActive: true,
    }));
    await Promise.all([
      ...人たち.map((人) => 置く(`members/${人.id}`, 人)),
      ...[1, 2, 3].map((番) =>
        置く(`sessions/s${番}`, {
          id: `s${番}`,
          title: `乱の記録${番}`,
          note: '',
          date: 始めた時 - 番 * 86400000,
          shotCount: 4,
          tags: [],
          includeInStats: true,
          attendance: {},
          archers: 人たち.slice(0, 3).map((人) => ({
            id: `${番}-${人.id}`,
            memberId: 人.id,
            name: 人.name,
            gender: 人.gender,
            grade: 人.grade,
            marks: ['○', '×', '', ''],
          })),
        })
      ),
    ]);
    const 見つけた = [];
    const 一台 = async (番) => {
      const 乱 = 乱数を作る(種 * 1000 + 番);
      const 選ぶ = (並び) => 並び[Math.floor(乱() * 並び.length)];
      const 場 = await browser.newContext({
        ...情報.project.use,
        storageState: { cookies: [], origins: [] },
      });
      const 頁 = await 場.newPage();
      const 手たち = [];
      const 知らせる = (何, 訳) =>
        見つけた.push(
          `${番 ? '乙' : '甲'} ${手たち.length} 手目 ${何}：${String(訳).slice(0, 300)}\n     ${手たち.slice(-8).join(' → ')}`
        );
      頁.on('pageerror', (誤り) => 知らせる('例外', 誤り.stack || 誤り.message));
      頁.on(
        'console',
        (文) => 文.type() === 'error' && !数えない.test(文.text()) && 知らせる('console.error', 文.text())
      );
      頁.on('popup', (窓) => 窓.close().catch(() => {}));
      await 案内を止める(頁);
      await 頁.goto('/');
      await 画面が出るまで待つ(頁);
      await 入り口が決まるまで待つ(頁);
      await 団体で入る(頁, 団体, 検証のパスワード());
      await 頁.getByRole('tab', { name: '設定' }).click();
      await 頁.getByRole('switch', { name: '管理者モード' }).click();
      await 管理者の窓で入る(頁, 検証のパスワード());
      await 頁.getByRole('tab', { name: 選ぶ(['メンバー', 'メンバー', '履歴', '出欠']) }).click();
      const 押す = async () => {
        let 圏外 = 0;
        for (let 手 = 0; 手 < 手数; 手++) {
          // 圏外にして何手か触り、つなぎ直す。つながっているときだけ、たまに読み込み直す
          if (圏外 && --圏外 === 0) {
            await 場.setOffline(false);
            手たち.push('〈つながる〉');
          } else if (!圏外 && 乱() < 0.05) {
            圏外 = 3 + Math.floor(乱() * 10);
            await 場.setOffline(true);
            手たち.push('〈圏外〉');
          } else if (!圏外 && 乱() < 0.03) {
            手たち.push('〈読み込み直し〉');
            await 頁.reload().catch(() => 頁.waitForTimeout(1000).then(() => 頁.goto('/')));
            await 頁.getByRole('tab', { name: '記録' }).waitFor({ timeout: 30_000 });
          }
          if (乱() < 0.15) {
            await 頁.mouse.move(190, 420);
            await 頁.mouse.wheel(0, 乱() < 0.75 ? 500 : -400);
            await 頁.waitForTimeout(80);
          }
          const 様 = await 頁.evaluate(画面を見る).catch(() => null);
          if (!様) {
            await 頁.waitForTimeout(300);
            continue;
          }
          if (様.変な字) 知らせる('変な字', 様.変な字);
          if (様.落ちた) 知らせる('落ちた画面', 様.落ちた);
          // タブの移動は少なめに（移ってばかりだと、中身がほとんど変わらない）
          const タブも = 乱() < 0.08;
          const 候補 = 様.出.filter(
            (一つ) =>
              !押さない.test(一つ.名) && (タブも || !/^(記録|履歴|分析|メンバー|出欠|設定)$/.test(一つ.名))
          );
          // 直す・消す・保存などに寄せる（でたらめだけだと、中身がほとんど変わらない）
          const 効く = 候補.filter((一つ) =>
            /保存|削除|戻す|追加|登録|射目|編集|直す|出席|遅刻|早退|欠席|完了|乱|男子|女子|年生|卒業|退部|在籍|はい|する$/.test(
              一つ.名
            )
          );
          if (!候補.length) {
            await 頁.waitForTimeout(300);
            continue;
          }
          const 締め = 候補.filter((一つ) => /^(保存|保存する|登録する|更新)$/.test(一つ.名));
          const 先 =
            締め.length && 乱() < 0.3 ? 選ぶ(締め) : 効く.length && 乱() < 0.6 ? 選ぶ(効く) : 選ぶ(候補);
          手たち.push(先.名.replace(/\s+/g, ' ').slice(0, 24));
          await 頁.mouse.click(先.x, 先.y).catch(() => {});
          if (先.欄) await 頁.keyboard.insertText(選ぶ(['あ', '7', '乱', '12'])).catch(() => {});
          if (乱() < 0.05) await 頁.keyboard.press('Escape').catch(() => {});
          await 頁.waitForTimeout(選ぶ([30, 120, 400]));
        }
      };
      return { 頁, 場, 押す, 手たち };
    };
    const 雲を読む = async () => {
      const 読む = async (名) =>
        (
          (await (await fetch(`${文書の根}/groups/${団体}/${名}?pageSize=300`, { headers: 管理 })).json())
            .documents || []
        ).map((文書) => fromFields(文書.fields));
      const [sessions, trash, members, alumni] = await Promise.all(
        ['sessions', 'trash', 'members', 'alumni'].map(読む)
      );
      return 比べる形({ sessions, trash, members, alumni });
    };
    const 初めの雲 = await 雲を読む();
    const 台 = await Promise.all([0, 1].map(一台));
    try {
      await Promise.all(台.map((一つ) => 一つ.押す()));
      await Promise.all(台.map((一つ) => 一つ.場.setOffline(false)));
      // 落ち着くまで待ち、2 台とも雲と同じになるか
      let 違い = '';
      for (let 回 = 0; 回 < 25; 回++) {
        await new Promise((解く) => setTimeout(解く, 1000));
        const [雲, 甲, 乙] = await Promise.all([
          雲を読む(),
          ...台.map(async (一つ) => 比べる形(await 控え(一つ.頁))),
        ]);
        違い = '';
        for (const [名, 手元] of [
          ['甲', 甲],
          ['乙', 乙],
        ])
          for (const 種類 of Object.keys(雲))
            if (JSON.stringify(手元[種類]) !== JSON.stringify(雲[種類]))
              違い += `\n${名}の${種類}が雲と違う\n  手元 ${JSON.stringify(手元[種類])}\n  雲   ${JSON.stringify(雲[種類])}`;
        if (!違い) break;
      }
      if (違い)
        見つけた.push(
          `そろわない${違い.slice(0, 4000)}\n  甲の手 ${台[0].手たち.join(' → ')}\n  乙の手 ${台[1].手たち.join(' → ')}`
        );
      // どれだけ変わったか（何も変わっていなければ、そろっていても確かめたことにならない）
      const 雲 = await 雲を読む();
      const 変 = Object.keys(雲).map((種類) => {
        const 前 = new Map(初めの雲[種類].map((一つ) => [一つ.id, JSON.stringify(一つ)]));
        const 今 = new Map(雲[種類].map((一つ) => [一つ.id, JSON.stringify(一つ)]));
        const 直 = [...今].filter(([id, 字]) => 前.has(id) && 前.get(id) !== 字).length;
        const 足 = [...今.keys()].filter((id) => !前.has(id)).length;
        const 消 = [...前.keys()].filter((id) => !今.has(id)).length;
        return `${種類} 直${直} 足${足} 消${消}`;
      });
      console.log(`[種 ${種}] ${変.join('／')}`);
      // 消えた物は、消す手を押したときだけ。そろっていても、両方から失われていれば不具合
      const 全部の手 = 台.flatMap((一つ) => 一つ.手たち);
      const 残る記録 = new Set([...雲.記録, ...雲.ゴミ箱].map((一つ) => 一つ.id));
      const 消えた記録 = 初めの雲.記録.filter((一つ) => !残る記録.has(一つ.id)).map((一つ) => 一つ.id);
      if (消えた記録.length) {
        const 消す手 = 全部の手.filter((名) => /空に|完全|削除|復元/.test(名)).join(' → ');
        console.log(`[種 ${種}] 完全に消えた ${消えた記録}：${消す手}`);
        // ゴミ箱で選んで消すときのボタンは、どちらも「削除」だけ。その日付を選び、削除 → 確かめの削除と押していれば消えてよい
        const 日の名 = (id) =>
          new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long' }).format(
            始めた時 - Number(id.slice(1)) * 86400000
          );
        const 選んで消した = (id) =>
          台.some((一つ) => {
            const 選 = 一つ.手たち.indexOf(`${日の名(id)} を選ぶ`);
            const 後 = 一つ.手たち.slice(選 + 1).join(' → ');
            return 選 >= 0 && /(^| → )削除 → 削除( → |$)/.test(後);
          });
        if (!/空にする|完全に/.test(消す手) && !消えた記録.every(選んで消した))
          見つけた.push(`完全に消す手を押していないのに記録が無い ${消えた記録}：${消す手}`);
      }
      const 残る人 = new Set([...雲.名簿, ...雲.卒業生].map((一つ) => 一つ.id));
      const 消えた人 = 初めの雲.名簿.filter((一つ) => !残る人.has(一つ.id)).map((一つ) => 一つ.id);
      if (消えた人.length && !全部の手.some((名) => /メンバーを削除/.test(名)))
        見つけた.push(`消す手を押していないのに人がいない ${消えた人}`);
      if (process.env.KEIKA)
        for (const 一つ of 台) console.log(`[種 ${種}] の手：${一つ.手たち.join(' → ')}`);
      console.log(`[種 ${種}] 押した手 ${台.map((一つ) => 一つ.手たち.length).join('・')}`);
    } finally {
      await Promise.all(台.map((一つ) => 一つ.場.close()));
    }
    expect(見つけた.join('\n'), '見つかった物').toBe('');
  });
