'use strict';

/**
 * 雲（Firebase のアプリ・Firestore・認証・Realtime Database）の部品の入口。
 *
 * 画面や店は firebase/… を直に読まず、ここから取る。お試しモード（アカウントなしで架空の部を触る。
 * 端末の中だけで動き、雲には書かない）では、ここが端末の中の偽物を返すようにする
 * （作っている途中。notes 詳しく/otameshi-tsukurikata-1206.md）。
 * 単体の検査の土台（test/helpers/storeHarness.js）は firebase/… の名前を横取りして偽物を渡すので、ここを通っても効く。
 */
exports.FirebaseApp = require('firebase/app');
exports.Firestore = require('firebase/firestore');
exports.FirebaseAuth = require('firebase/auth');
exports.RTDB = require('firebase/database');
