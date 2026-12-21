# 夕立のあと ｜ 雨上がりの路地を歩く

Three.js で作った、雨上がりの夕暮れの日本の住宅街の路地です。一人称で歩けます。濡れた路面の映り込み、街灯とヘッドライトの落ち影、空からの冷たい環境光と灯りの暖色のバウンスライトを、ブラウザでリアルタイムに描きます。モデルは手続き生成で、外部の 3D アセットは使っていません。

## 動かし方

```sh
npm install
npm start        # http://127.0.0.1:5173/ （ポートは環境変数 PORT で変更）
HOST=0.0.0.0 npm start   # ほかの端末から開けるようにする（同じネットワークの全員に公開されます）
```

- WebGL2 と浮動小数点の描画バッファ（`EXT_color_buffer_float`）に対応したブラウザが必要です。
- ビルド工程はありません。three.js 0.180.0 を `node_modules` から importmap で読みます。
- 実機の GPU を想定しています。GPU の無い環境でも動きますが、毎秒 1 フレーム程度です。

## 操作

| | |
|---|---|
| 歩く | `W` `A` `S` `D` または矢印キー |
| 小走り | `Shift` |
| 見回す | ドラッグ。クリックすると視点固定（マウスを動かすだけで見回せる）、`Esc` で解除 |
| 操作案内 | `H` または右下の「?」 |
| 歩行の揺れ | `B` または案内の中の「揺れ」ボタン |
| タッチ | 画面の左側で歩く、右側で見回す |

操作案内は開いた直後に出て、少し歩くと消えます。

## URL パラメータ

| パラメータ | 意味 |
|---|---|
| `?quality=low\|balanced\|high\|auto` | 描画の解像度と鏡像の品質。既定は `auto`（遅いときに解像度を下げる） |
| `?fast` | `balanced` 相当で MSAA なし |
| `?msaa=2\|4` | MSAA の標本数（既定は 0。アンチエイリアスは TAA が担当） |
| `?taa=0` | TAA を切る |
| `?lighting=full\|coarse` | 照明の経路。`coarse` は影を粗い格子で代用する軽量版（`quality=low` とソフトウェア描画では自動で選ばれる） |
| `?shadow=0\|low` | 影なし、または低解像度の影 |
| `?gi=0` | 間接光（バウンス）を切る |
| `?light=gi\|occlusion\|normal\|shadow` | 照明の成分を単独で表示（確認用） |
| `?roadview=layers` | 路面の標示・補修跡の層を表示（確認用） |
| `?test` | 自動再生せず、確認用の入口 `window.street` を公開する |

## 構成

| 場所 | 内容 |
|---|---|
| `index.html`、`src/style.css` | ページと操作案内 |
| `src/main.js` | 起動と描画ループ |
| `src/walk.js`、`src/guide.js` | 歩行、当たり判定、入力、操作案内 |
| `src/performance.js` | 品質の段階、解像度の自動調整、シェーダーの事前準備 |
| `src/sky.js`、`src/sky-light.js` | 空と雲、空から来る環境光 |
| `src/radiosity.js`、`src/shadow-atlas.js` | 間接光（バウンス）と、街灯・ヘッドライトの影 |
| `src/road.js`、`src/road-history.js` | 濡れた路面と鏡像、路面標示、補修跡 |
| `src/houses*.js`、`src/surfaces.js` | 家屋、塀、素材 |
| `src/gardens.js`、`src/props*.js` | 庭木、電柱と電線、街灯、生活の小物、車 |
| `src/film.js` | 後処理（TAA、ブルーム、自動露出、レンズの歪み、グレイン） |
| `public/` | テクスチャ |
| `tools/` | 配信サーバーと確認用の道具 |
| `docs/` | 参考写真（`docs/refs/`、出典は `SOURCES.md`）と、確認に使った画像・記録（`docs/shots/`） |
| `DOT.md` | 制作の連絡帳（依頼、完了報告、確認結果、座標や視点の決まり） |

## 確認用の道具

ブラウザを自動で動かして確かめます（Playwright と Chromium が必要）。GPU の無い環境ではソフトウェア描画で動き、1 本ずつ順番に走ります。

| コマンド | 内容 |
|---|---|
| `npm test` | 歩行テスト。速さ、目の高さ、ヘッドボブ、フレームレート非依存、物を通り抜けないこと、キーボード・マウス・タッチの実入力 |
| `node tools/visit.mjs` | 訪問者テスト。`?test` なしの実ページで、起動、操作案内、キーで歩けることを確かめる |
| `node tools/shot.mjs --out 接頭辞 --pose "名前=x,y,s,yaw,pitch"` | 決まった視点の撮影 |
| `node tools/stats.mjs 画像かフォルダ` | 明るさと色の統計（白飛び、黒つぶれ、暖色と寒色の割合） |
| `node tools/compare.mjs --before A --after B --out 接頭辞` | 2 組の撮影を左右に並べた比較 |
| `node tools/exposure.mjs` | 自動露出の時間応答の測定 |

`node tools/single.mjs` は、コードとテクスチャをすべて埋め込んだ単独の HTML（`dist/yudachi-no-ato.html`、約 30 MB）を作ります。サーバー無しで、ファイルを開くだけで動きます。作成済みのものは GitHub の Releases にあります。`--light` を付けると、テクスチャを半分の解像度の WebP にした軽量版（約 3 MB、`ffmpeg` が必要）になります。容量に上限のある場所に置くとき用です。

視点の書き方、基準の 15 視点、座標の決まりは `DOT.md` の 2 章にあります。

## ライセンス

[MIT License](LICENSE)。ただし `docs/refs/` の参考写真は対象外で、それぞれの作者とライセンス（`docs/refs/SOURCES.md`）に従います。
