# この倉庫を触る前に

- 読む：[README.md](README.md)（全体）・[docs/kaeru-mae-ni.md](docs/kaeru-mae-ni.md)（崩してはいけない決まり）
- push の前に流す：`npm test`（型・名前の抜け・単体）と `npm run lint`（警告も通さない）
- `firestore.rules`・`database.rules.json` を変えたら：`npm run test:rules`
- 画面や雲への書き方を変えたら：`npm run build:emu` → `npm run e2e:emu -- --project=スマホ`
- 配信（`npm run deploy:*`）は、運営者に言われたときだけ。順番はアプリが先、決まりが後
- この倉庫は公開。団体や部員の名前・ID、鍵、メールアドレスを、コード・コメント・コミットの文に書かない
- 画面と雲の部品は `react-native`・`firebase/…` を直に読まず、`src/rn.js`・`src/kumo.js` から取る
