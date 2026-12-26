# 星灯の開発と動作確認

公開ファイルは `public/hoshibi/` にあります。このディレクトリだけを静的に配信できます。ビルドや依存パッケージのインストールは不要です。既存のCloudflare Workerによるホスト名の振り分けもそのまま使用できます。

## ローカルでの起動

リポジトリのルートで次を実行します。

```sh
python3 -m http.server 3000 --bind 127.0.0.1 --directory public/hoshibi
```

- [旅行の計画](http://localhost:3000/)で、通常版の4航路と地球一周の軽量版を選べます。最初は通常版です。地球一周でのモード変更はブラウザに保存します。
- [通常版を自動画質で開く](http://localhost:3000/?mode=3d&q=auto)と、スマホでは最初から低画質用の画像と画面解像度を使い、3Dで搭乗します。画質を手動で中・高にすることもできます。
- [通常版の互換表示](http://localhost:3000/?mode=3d&q=auto&display=compat)は、iPhoneなどでボタンしか見えない場合に使えます。4航路、客室、乗員、カメラと飛行の進行は通常版と同じです。搭乗後の「設定」からも、同じ便を互換表示で再開できます。便は最初から始まります。
- [地球一周の軽量版](http://localhost:3000/?mode=lite)はWebGL不要です。地球側、星空側、3種類のペースを選べます。「搭乗券を受け取る」「搭乗する」の順で開始します。
- [低画質の通常版](http://localhost:3000/?mode=3d&q=0)では小さい素材を使います。通常版はWebGL2が必要です。搭乗後に画質を変えると解像度や描画効果が変わります。画像の切り替えは次回の搭乗時です。
- `?plan=moon`、`?plan=mars`、`?plan=saturn` などの航路指定や、シーンを直接表示する既存の `?mt=`、`?phase=`、`?shot` などの指定も有効です。シーン直行時は搭乗手続きを省きます。

## 構成

- `boarding/` は旅行の計画、搭乗券、設定、出典を担当します。発券時に選んだモードの入口だけを先読みして、「搭乗する」で実行します。保存設定には従来の `hoshibi.settings` を使います。
- `lite/journey.js` の5場面を `lite/flight.js` で再生します。見回しはパノラマ内に限定され、飛行情報は演出用の目安です。効果音はWeb Audioで合成します。標準の長さは2分、すぐ着くは1分、ゆっくりは3分20秒です。タブを隠すと進行と音が止まります。
- `assets/` は元の3D版と `low/` の小さい画像です。画質設定は描画初期化前に反映します。画質ごとに画素数を制限し、自動画質は実フレーム間隔で下げます。低画質はブルームを省略し、立体雲の描画を簡略化します。WebGLが使えない場合は軽量版へのリンクを出します。
- タッチ対応で画面の短辺が1024 CSSピクセル以下の場合、自動画質では描画解像度を端末ピクセル比1倍までに制限します。読み込みが20秒を超えた場合は処理を続けながら再試行の選択肢を表示します。再試行では同じ搭乗券を開き、3Dの解像度をさらに下げて立体雲の処理を省きます。
- 浮動小数点の描画先が使えないGPUでは空の明るさを8ビットの画像で計測します。`DecompressionStream` のないブラウザでは星表と人物の展開時だけ `assets/gunzip.js` を読み込みます。これは `fflate@0.8.2` の `gunzipSync` を `esbuild@0.25.12` でブラウザ向けESモジュールにまとめたものです。MITライセンスをファイル先頭に記載しています。
- iOSでは不透明な描画バッファを保持し、複雑な影や立体雲を省きます。発券後の初回描画時にフレームバッファと出力画素を検査し、映像が黒ければ画面に直接3Dを描きます。夜景や暗転演出を誤判定しないよう、飛行中には検査しません。互換表示では最初から直接描画し、WebKitの画面合成を切り分けるため表示用の別のキャンバスへ毎フレーム転送します。色合いと描画負荷は通常時と異なります。

## テスト

Node.js、PlaywrightとChromiumを用意した環境で実行します。通常のPlaywrightのブラウザを使う場合は `CHROMIUM` を省略できます。URLや保存先を変える場合は `HOSHIBI_URL` と `HOSHIBI_CAPTURES` を指定します。

```sh
node tools/hoshibi/patch-3d.mjs --check
CHROMIUM=/usr/bin/chromium node tools/hoshibi/smoke.cjs
CHROMIUM=/usr/bin/chromium SOFTWARE_GL=1 node tools/hoshibi/flight-3d.cjs
CHROMIUM=/usr/bin/chromium SOFTWARE_GL=1 MOBILE_3D=1 node tools/hoshibi/flight-3d.cjs
CHROMIUM=/usr/bin/chromium SOFTWARE_GL=1 MOBILE_3D=1 LIMITED_GL=1 node tools/hoshibi/flight-3d.cjs
WEBKIT=1 node tools/hoshibi/flight-3d.cjs
WEBKIT=1 HOSHIBI_URL='http://localhost:3000/?mode=3d&q=auto&display=compat' node tools/hoshibi/flight-3d.cjs
CHROMIUM=/usr/bin/chromium SOFTWARE_GL=1 MOBILE_3D=1 BLACK_FRAME=1 node tools/hoshibi/flight-3d.cjs
```

- 最初のブラウザテストはスマホ縦、PC、横長画面で実行し、入口の通信が300 KB未満、軽量版の最初の窓景色と次の場面の先読みまでが1 MB未満であることを検査します。軽量版では3D用の素材を読まないことも確認します。
- 3Dのテストは保存後の再読み込み、搭乗と着席、低画質の素材、乗務員の読み込みを確認します。ソフトウェア描画では数分かかることがあります。実機の速度は別に計測してください。ハードウェアで描画する場合は `SOFTWARE_GL` を省略します。
- `MOBILE_3D=1` ではスマホ相当の縦画面で搭乗し、実際のスクリーンショットから黒画面を検出します。`LIMITED_GL=1` は浮動小数点バッファの拡張機能と標準のgzip展開機能を無効にした状態を再現します。
- `WEBKIT=1` ではPlaywrightのWebKitとiPhone 14の画面設定で検証します。AppleのGPUやiOS実機は再現しません。`BLACK_FRAME=1` は初回の画素チェックに限って黒い値を返し、直接描画に切り替わって実際の映像が表示されることを検証します。

## 再生成が必要な場合

いずれもリポジトリのルートから実行します。生成物を同梱しているので、通常の配信には不要です。

```sh
# Python 3、NumPy、SciPy、Pillow
python3 tools/hoshibi/render-planets.py
python3 tools/hoshibi/render-views.py
# Node.js、ImageMagick 7
node tools/hoshibi/low-textures.mjs
# 3Dの変更を再適用
node tools/hoshibi/patch-3d.mjs
```

元の3D版はビルド済みファイルだけがこのリポジトリにあります。パッチの変更時は、基準となるコミット `e0a2543863747a5655a1cdd9f2bbd85238f28e45` の元ファイルをGitで参照できる状態で実行してください。手作業で編集された配信ファイルや未知の版は上書きしません。

地球のテクスチャなどの出典と原版に残る確認事項は、メニューの「出典と注記」と `boarding/credits.json` に記載しています。入口の背景 `boarding/dawn.webp` は新規生成のイメージ画像です。惑星サムネイルと軽量版の風景は既存の素材を使ったオフライン描画です。
