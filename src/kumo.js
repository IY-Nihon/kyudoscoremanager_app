'use strict';

/**
 * 雲（Firebase のアプリ・Firestore・認証・Realtime Database）の部品の入口。
 *
 * 画面や店は firebase/… を直に読まず、ここから取る。お試しモード（アカウントなしで架空の部を触る。
 * 端末の中だけで動き、雲には書かない）では、ここが端末の中の偽物（src/otameshiNoKumo.js）を返す
 * （2026-12-07 に配信。notes 詳しく/otameshi-tsukurikata-1206.md）。
 * 単体の検査の土台（test/helpers/storeHarness.js）は firebase/… の名前を横取りして偽物を渡すので、ここを通っても効く。
 */
const お試し = require('./otameshi');
if (お試し.お試し中()) {
  // お試しの間は端末の中の偽物（src/otameshiNoKumo.js）。本物の firebase/… は読み込まない
  const 偽 = require('./otameshiNoKumo').お試しの雲を作る(お試し.お試しの種類());
  exports.FirebaseApp = 偽.FirebaseApp;
  exports.Firestore = 偽.Firestore;
  exports.FirebaseAuth = 偽.FirebaseAuth;
  exports.RTDB = 偽.RTDB;
  exports.お試しの部 = 偽.部;
} else {
  exports.FirebaseApp = require('firebase/app');
  exports.Firestore = require('firebase/firestore');
  exports.FirebaseAuth = require('firebase/auth');
  exports.RTDB = require('firebase/database');
  exports.お試しの部 = null;
}
