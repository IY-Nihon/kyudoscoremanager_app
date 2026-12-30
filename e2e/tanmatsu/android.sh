#!/bin/bash
# エミュレーターの画面の形をそろえてから、確かめる台本を流す。引数：切り欠き 下の帯 大きさ 細かさ
adb shell wm size; adb shell wm density "$4"
adb shell cmd overlay enable "com.android.internal.display.cutout.emulation.$1"
adb shell cmd overlay enable-exclusive --category "com.android.internal.systemui.navbar.$2"
sleep 4
adb shell cmd overlay list | grep -E '^\[x\].*(cutout|navbar)'
adb shell dumpsys package com.android.chrome | grep -m1 versionName
PW_PORT=8090 PW_DIST=dist-stg-e2e node scripts/e2e-server.mjs > /dev/null 2>&1 &
sleep 2
node e2e/tanmatsu/tashikame.mjs
