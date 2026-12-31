/**
 * アイコンは Ionicons だけを束に入れる（2026-12-04 本人 ⑧「起動を速くするのは小さくするだけ」）。
 *
 * @expo/vector-icons の入口（index）を 1 か所でも直に読むと、使っていない 18 の組の字の対応表
 * （合わせて約 400KB）がまた束に入り、起動が重くなる。画面は src/ionicons-only.js から読む。
 * 同じく date-fns の入口（約 140KB）と、ブラウザで使わない react-native-reanimated も見張る
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const 根 = path.join(__dirname, '..');

/** src の下と App.js のうち、型に当たる読み込みがあるファイルの名前 */
function 読む所(型) {
  const 出 = [];
  const 見る = (場所) => {
    for (const 名 of fs.readdirSync(場所)) {
      const p = path.join(場所, 名);
      if (fs.statSync(p).isDirectory()) {
        見る(p);
        continue;
      }
      if (!/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(名)) continue;
      if (型.test(fs.readFileSync(p, 'utf8'))) 出.push(path.relative(根, p).split(path.sep).join('/'));
    }
  };
  見る(path.join(根, 'src'));
  if (型.test(fs.readFileSync(path.join(根, 'App.js'), 'utf8'))) 出.push('App.js');
  return 出;
}

test('@expo/vector-icons の入口を直に読まない（Ionicons だけを ./ionicons-only から読む）', () => {
  assert.deepStrictEqual(
    読む所(/(require\(|from\s+)['"]@expo\/vector-icons['"]/),
    [],
    'ここは require("./ionicons-only") にする。入口を読むと使わない組の対応表まで束に入る'
  );
});

test('date-fns は関数ごとに読む（入口は 250 ほどの関数をまとめて束に入れる）', () => {
  assert.deepStrictEqual(
    読む所(/(require\(|from\s+)['"]date-fns['"]/),
    [],
    'require("date-fns/getYear") のように読む'
  );
});

test('react-native-reanimated を読むのは端末用の背景の動きだけ（ブラウザの束に入れない）', () => {
  assert.deepStrictEqual(
    読む所(/(require\(|from\s+)['"]react-native-reanimated['"]/),
    ['src/KyudoBackgroundAnimation.js'],
    'ブラウザでも読まれるファイルから読むと、使わない 680KB が束に入る。端末だけの物は .web.js と分ける'
  );
  // ブラウザ用（.web.js）があり、そちらは reanimated を読まない
  const ブラウザ用 = fs.readFileSync(path.join(根, 'src', 'KyudoBackgroundAnimation.web.js'), 'utf8');
  assert.doesNotMatch(ブラウザ用, /(require\(|from\s+)['"]react-native-reanimated['"]/);
});
