'use strict';

/**
 * 画面の部品（関数）の中で、別の部品を定義して <名 …> の形で使っていないか（2026-12-31）。
 *
 * 描くたびに別の部品と見なされて、中のボタンが全部作り直される。押したあとにキーボードと読み上げの位置が外れ、
 * 人数の多い団体では重くもなる。出欠の最終確認のボタンと、分析の選択肢の帯がそうなっていた。
 * 部品は外（ファイルのいちばん外側）に置くか、関数として {名({ … })} と呼ぶ
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;

function 中で定義した部品(文, 名) {
  const 出 = new Set();
  const 木 = parser.parse(文, { sourceType: 'unambiguous', plugins: ['jsx'] });
  traverse(木, {
    JSXOpeningElement(道) {
      const 印 = 道.node.name;
      if (印.type !== 'JSXIdentifier') return;
      const 元 = 道.scope.getBinding(印.name);
      if (!元 || !元.scope.getFunctionParent()) return;
      const 初め = 元.path.node.init;
      if (元.path.isFunctionDeclaration() || (初め && /Function/.test(初め.type)))
        出.add(`${名}:${元.path.node.loc.start.line} ${印.name}`);
    },
  });
  return [...出];
}

test('部品の中で部品を定義していない', () => {
  const 根 = path.join(__dirname, '..', 'src');
  const 見つけた = fs
    .readdirSync(根)
    .filter((名) => 名.endsWith('.js'))
    .flatMap((名) => 中で定義した部品(fs.readFileSync(path.join(根, 名), 'utf8'), 名));
  assert.deepEqual(見つけた, []);
});

test('見つけ方：中で定義した部品を見つけ、外の部品・関数として呼ぶものは数えない', () => {
  assert.deepEqual(中で定義した部品('const A = () => { const B = () => <p/>; return <B/>; };', 'x'), [
    'x:1 B',
  ]);
  assert.deepEqual(中で定義した部品('const B = () => <p/>; const A = () => <B/>;', 'x'), []);
  assert.deepEqual(
    中で定義した部品('const A = () => { const b = () => <p/>; return <i>{b()}</i>; };', 'x'),
    []
  );
});
