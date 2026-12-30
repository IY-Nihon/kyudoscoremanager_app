'use strict';

/**
 * 小さい字や×だけのボタンの、押せる範囲を広げる。見た目と並びはそのまま（padding のぶんを margin で戻す）。
 * hitSlop は Web では効かないので、これを style に渡す
 */
const 押しやすく = { paddingVertical: 10, marginVertical: -10, paddingHorizontal: 8, marginHorizontal: -8 };

module.exports = { 押しやすく };
