# ねこのおすそわけ（neko-osusowake）

カックロ系パズル（全 40 面・8 ワールド）。たて・よこの合計に なるように 1〜9 を 同じ列で かさならず 入れる。仕様・検証は README.md。全アプリ共通の進め方は C:\claude\CLAUDE.md。

- ヘッダー・シート・ホームは shared-ui（`src/styles/shared/`・`src/ui/shared/` は生成物。直接編集しない）。
- 面は `npm run levels` で作る（ワールドごとに `scripts/build-levels.ts <1-8>` → `scripts/lv-w<n>.tmp.json` に候補、`combine` で 40 面を通して選ぶ。設計図は `scripts/plan.ts`）。パラメータを変えたら `npm test`（audit）を必ず流す。
- 論理は `src/logic.ts`（実装 A）、独立の検算は `scripts/audit.ts`（実装 B）。タッチ判定は `src/ui/touch.ts`（純粋関数。測定は `scripts/touch-sim.ts`）。
- 保存キーの接頭辞は `osusowake:`。公開は `npm run deploy`（gh-pages）。ポート 5422。
- 絵はすべてコード製の SVG（`src/ui/art.ts`）。画像ファイルは持たない。
