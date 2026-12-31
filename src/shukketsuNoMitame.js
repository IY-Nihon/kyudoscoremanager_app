'use strict';

const { 色 } = require('./iro.js');

/** 出欠の 4 つの状態の、札の字と色（並びは札の並び）。履歴の「記録の情報を変える」と、出欠の画面で同じ */
const 出欠の見た目 = {
  present: { label: '出席', color: 色.緑 },
  late: { label: '遅刻', color: 色.橙 },
  early: { label: '早退', color: 色.藍 },
  absent: { label: '欠席', color: 色.灰 },
};

module.exports = { 出欠の見た目 };
