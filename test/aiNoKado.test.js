// AI のボタンの場所を、一覧のいちばん下で空ける決まり（src/aiNoKado.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { AIの置き場を知らせる, 下の余白を読む } = require('../src/aiNoKado');

const 読む = (名) => fs.readFileSync(path.join(__dirname, '..', 'src', 名), 'utf8');

test('ボタンが下に出ているときだけ、一覧の下を空ける', () => {
  assert.strictEqual(下の余白を読む(), 0, 'ボタンが出る前は空けない');
  AIの置き場を知らせる({ 横: 'right', 縦: 'bottom', 出ている: true });
  assert.strictEqual(下の余白を読む(), 80);
  AIの置き場を知らせる({ 横: 'left' });
  assert.strictEqual(下の余白を読む(), 80, '左下でも空ける');
  AIの置き場を知らせる({ 縦: 'top' });
  assert.strictEqual(下の余白を読む(), 0, '上の角へ動かしたら空けない');
  AIの置き場を知らせる({ 縦: 'bottom' });
  assert.strictEqual(下の余白を読む(), 80);
  AIの置き場を知らせる({ 出ている: false });
  assert.strictEqual(下の余白を読む(), 0, 'ボタンの出ない人には空けない');
});

test('空ける高さは、ボタンの下端から上端まで（大きさを変えたら合わせる）', () => {
  const 丸 = 読む('chatStyles.js').match(/floatingButton: \{[\s\S]*?\}/)[0];
  const 値 = (名) => Number(丸.match(new RegExp(`${名}: (\\d+)`))[1]);
  AIの置き場を知らせる({ 縦: 'bottom', 出ている: true });
  assert.strictEqual(下の余白を読む(), 値('bottom') + 値('height'));
  AIの置き場を知らせる({ 出ている: false });
});

test('縦に流す 4 つの一覧は、どれも下を空ける', () => {
  for (const 画面 of ['AnalysisScreen.js', 'HistoryScreen.js', 'MemberScreen.js', 'AttendanceScreen.js'])
    assert.match(読む(画面), /paddingBottom: (?:\d+ \+ )?下の余白 \}/, 画面);
});
