# Implementation Plan: 西成おぢの RAG 化と「自由に聞く」（F25）

**Branch**: `feat/f25-oji-rag` | **Date**: 2026-12-27 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/025-oji-rag/spec.md`（Parent roadmap: ROADMAP.md → entry F25。Claude Doc「西成泥酔旅行 RAG 化と西成おぢの要求・要件」の要求7つと要件10個、F25 の clarify の3つ。差分台帳 A-005・A-008 の続き）

## Summary

おぢのシートに入口（「3問で選ぶ」「自由に聞く」）を足し、「自由に聞く」で1〜200文字の質問を3往復まで受けて、おぢの文章と0〜3店のカードで答える。おぢの根拠は、店ごと・クチコミごとの検索用のベクトル（`gemini-embedding-2`・768 次元を 8 ビットに縮めて D1 に置く）で質問に近い12店に絞った、その店の店名・紹介・タグ・クチコミの本文。3問のおすすめは今と何も変えない（全店・クチコミなし。2026-12-27 Nao「今と同じ」）。載せている店のことでサイトのデータに無い事実を聞かれたときだけ、同じ1回の呼び出しに Google マップの道具を付けて答え、出典を出す（S-01 の B。断られたら道具を外して呼び直す）。書いた文とおぢの答えの文は、3往復目・新しい相談・1時間のどれかで消す。

作り方の要点（詳細は [research.md](research.md)）:

- **1回で両方使う**（S-01 の B。2026-12-27 Nao の決定・C-1）: 1回の呼び出しに JSON の形と Google マップの道具を付ける。文書に無い組み合わせなので、断られたら道具を外して1回だけ呼び直し、staging で出典が空にならないかを数える（空が出たら2回に分ける作りに直す）。
- **道具を付けるかはサーバーが決める**（S-02）: 呼ぶ前に、質問に店名か前の店を指す言葉があるかで決める。
- **Google マップの上限は置かない**（S-03 の B。2026-12-27 Nao の決定）: 無料枠を超えた分は1回0.014ドル。記録の `maps_calls` を見て決め直す。
- **ベクトルは 8 ビットの文字で D1 に置き、isolate のメモリに持つ**（S-04・C-2・R-06）: D1 の BLOB は数の配列で返るので使わない。版の番号が変わるまで読み直さない。
- **作り直し**（R-05・S-06）: クチコミを書いたら `waitUntil` で作り、消したら同じ `batch()` で消す。店は Nao の PC の取り込みの最後に作る。取りこぼしは毎時の定期処理（1回20件）で揃える。
- **競合を防ぐ**（R-02・R-04）: 往復は1つの文で先に取り、書く文はどれも「文を消していない」を条件にする。新しい相談の `batch()` では、消す3文を行を作る文より前に置く。
- **必ず入れる店**（R-06）: 質問に店名がそのまま入った店と、前の往復ですすめた店は、近さにかかわらず12店に入れる。
- **Google マップの情報は相談の間だけ**（FR-019・C-1）: 答えの文は D1 に相談の間だけ持って終わりに消し、出典はタブの中に答えと一緒にだけ持つ（規約のチャットの履歴の範囲）。
- **文を消す**（R-02）: 文の列を NULL にし、理由を空にする。行・店の番号・回数・トークンは残す。
- **考える量**（S-05・C-4）: low で作り、staging だけ変数で medium に切り替えて比べる。

## Technical Context

**Language/Version**: TypeScript 6.0。CI は Node 26

**Primary Dependencies**: React Router 8.5（画面を持たない経路の action、`useFetcher` は使わず今のおぢと同じ `fetch`）、Gemini API の REST（`generateContent`・`embedContent`・`batchEmbedContents`。今と同じ `fetch`）、Workers の `atob`・`btoa`・`crypto.subtle.digest`・`Intl.Segmenter`。**依存は足さない**（R-14）

**Storage**: D1。`migrations/0009_oji_rag.sql`（`oji_shop_embeddings`・`oji_review_embeddings`・`oji_embedding_state`・`oji_free_turns` を作り、`oji_consultations` に5列を足す。足すだけ。[data-model.md](data-model.md)）。要求の中は今までどおり `env.DB` の文だけ

**Testing**: Vitest 5.1（ドメインロジックの単体、`@cloudflare/vitest-plugin` のローカルの D1 での口と文と定期処理の結合）と Playwright（E2E のビルド。Gemini の生成と埋め込みを差し替え。スマホの幅 390px とパソコンの幅）

**Target Platform**: Cloudflare Workers（Paid。P7 で加入し、本番の CPU の上限は 30,000ms。リポジトリの文書の T7 はまだ Free のまま）とスマホのブラウザ

**Project Type**: ウェブアプリ（React Router のフレームワークモード、SSR）

**Performance Goals**: 自由に聞くの1往復は、シートの待ち 15 秒の内（サーバーは 13 秒を超えて Gemini を呼ばない。R-04）。3問は今と同じ

**Constraints**:

- Workers Paid（本番の CPU の上限 30,000ms）。おぢの口で足す CPU は、ベクトルの読み込み（冷えた isolate だけ。今の約250件で 1ms 未満、2,000件で約4ms）と近さの計算（2,000件で約1.6ms）で、上限には遠い。マージの後に staging で CPU 時間を測る（quickstart の 3）。staging の CPU の上限がいくつかは画面で確かめる（リポジトリの `wrangler.jsonc` には `limits` が無い）。
- Workers の外への呼び出し（Paid は1要求 1,000 回）: おぢの口で多くて3回、定期処理で埋め込み多くて2回（店とクチコミ）。定期処理の CPU は、1回20件の埋め込みの値を縮めるのと、全行のハッシュの計算で数 ms の見込み（R-05。テストで目安を計り、staging の 1102 で確かめる）。
- D1（Paid の含まれる量は月 読み 250 億行・書き 5,000 万行）: 冷えた isolate でベクトルの全行（今 約250、多くて 2,000）を読む。暖まっていれば版の1行。月 500 PV の前提で上限の 1% 未満。
- Gemini の費用（C-3）: 自由に聞く1相談 約0.010〜0.012 ドル、3問の1相談は今と同じ約0.0087 ドル。月の上限（800 円）の内。Google マップの検索は上限を置かない（月 5,000 回の無料枠を超えた分は1回 0.014 ドル。S-03）。
- Google Maps Platform の SKU は増えない（Places などを呼ばない。Google マップの情報は Gemini API の機能。請求は Gemini の側）。
- Google マップの情報は保存しない（出典の題と URL も。保存してよいのは placeId・reviewId だけで、それも保存しない）。
- 利用者の文・おぢの答えの文・ベクトルをログに出さない（憲法 III）。
- D1 のマイグレーションを含むので、staging には main に入れた後に出す。

**Scale/Scope**: おぢのシート（入口・自由に聞く・出典の行・タブの中の会話）、新しい口1つ（`POST /oji/ask`）、新しいドメインロジック（質問の整え方・近さ・縮め方・資料）、埋め込みの呼び出し（と E2E の差し替え）、定期処理2つ（ベクトルの揃え・文の消去）、クチコミの削除の文、マイグレーション1つ、辞書、規約とプライバシーポリシーの直し、運営の手順書の直し、合成データ、テストと E2E

## Constitution Check（設計の前）

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 照らした結果 |
| --- | --- |
| I. Legacy Parity | おぢ（A-005）とクチコミ（A-008）の続き。どちらも差分台帳に「F25 で足すもの・変えるもの」を書き、状態は承認（2026-12-27 Nao、壁打ちと clarify）。規約（S09）・プライバシーポリシー（S10）の直しも A-005・A-008 に含める。マージ済みの F10・F11・F16・F23 の spec は直さない |
| II. Data Integrity on D1 | `$transaction` を使わない。クチコミの削除は、ベクトルの行 → クチコミの順の1回の `batch()`（子から親）。文の消去・新しい相談・答えの記録も1回の `batch()`。連鎖削除を使わない（参照は `ON DELETE NO ACTION`）。マイグレーションは `prisma migrate diff` で作り、足すだけ |
| III. Security & Privacy | 相談の持ち主はセッションのユーザー。CSRF は今の入口の確かめ。本文は許可した名前だけ。ほかの人の相談で 404 をテストする。Gemini にユーザーの値を送らない（要求の材料はユーザーの値を持てない型）。利用者の文・答えの文・ベクトルをログに出さない。文は相談の終わりに消す |
| IV. Google の規約 | Google マップの機能は Gemini API の機能で、Places API の値を保存しない。出典は文書の決まり（R-09）どおりに出す。Google の有料の呼び出し（Google マップの検索）を足すので、月の件数と費用を見積もり（C-3）、無料枠を超えたときの費用を示したうえで、上限を置かないと Nao が決めた（S-03 の B。憲法 IV の「無料枠を超える見込みなら Nao の判断を得る」）。Gemini や埋め込みが失敗しても、シートの中の知らせだけで、ページを止めない |
| V. Bilingual | 新しい文言は日本語と英語を辞書に置く（文言の案）。おぢの文章は画面の言語で書かせる。「Google Maps」の表記は訳さない（Google の決まり）。規約とプライバシーポリシーは日本語だけ（Q-006） |
| VI. Test Coverage | ドメインロジックのテストを実装より前に置く。D1 の文と口と定期処理はローカルの D1 で確かめ、`batch()` の途中の失敗で戻ることをテストする（クチコミの削除）。未ログインとほかの人の相談をテストする。US1〜US3 の主な場面に E2E。差し替えは E2E のビルドだけ |

## Constitution Check（設計の後）

| 原則 | 照らした結果 |
| --- | --- |
| I | data-model と contracts は spec の FR と A-005・A-008 の範囲の中。3問の口の形は変えない |
| II | 書く処理はどれも1回の `batch()`（data-model の 4）。定期処理は upsert（ハッシュで決まる行を作り直す。何度流しても同じ結果） |
| III | 新しい口の確かめの順は今のおぢの口と同じ（contracts/http.md）。ログの1行に足すのは種類・段・経過・Google マップを使ったかだけ |
| IV | Google マップの情報は相談の間だけ（規約のチャットの履歴の範囲）で、出典は D1 に保存しない。道具に利用者の現在地を渡さない。上限は置かない（S-03 の B。Nao の判断） |
| V・VI | 文言の案と E2E の差し替えの形は research.md と contracts に書いた |

違反は無い。SHOULD から外れるものも無い（Complexity Tracking は空）。

## Selections for Gate 1

関門1で Nao が承認するもの（詳細と比べた案は research.md）:

| 番号 | 選ぶもの | 推し |
| --- | --- | --- |
| S-01 | Google マップを使う往復の作り | **決定 B**（2026-12-27 Nao「1回で両方使う」）: 1回の呼び出しで JSON と Google マップ。断られたら道具を外して呼び直す |
| S-02 | 道具を付けるかの判定 | **決定 A**（2026-12-27 Nao「サーバーが決める」）: 質問に店名か前の店を指す言葉があるときだけ、サーバーが付ける |
| S-03 | Google マップの1日の上限 | **決定 B**（2026-12-27 Nao「やっぱり上限なしで」）: 上限を置かない。記録を見て決め直す |
| S-04 | 検索用のベクトルの形 | **決定 A**（2026-12-27 Nao「768次元を縮める」）: gemini-embedding-2・768 次元・8 ビットの文字で D1 |
| S-05 | 考える量の比べ方 | **決定 A**（2026-12-27 Nao「stagingで比べる」）: staging だけ変数で low と medium を比べる。本番は low |
| S-06 | 店の取り込みの後の作り直し | **決定 B**（2026-12-27 Nao「取り込みの最後」）: Nao の PC の取り込みの最後に作る（Gemini のキーを PC の環境変数で渡す）。取りこぼしは毎時の定期処理で揃える |
| S-07 | 探す店の数とクチコミの渡し方 | **決定 A**（2026-12-27 Nao「12店・3件」）: 上位12店・1店3件まで・紹介は 200 字まで |
| S-08 | 画面の撮影 | **決定 A**（2026-12-27 Nao「7枚」）: スマホ日本語5枚・英語1枚・パソコン1枚。画像は共有フォルダ `f25-oji-rag-shots/` に置いて報告に添える（Nao の希望） |
| 文言 | 入口・自由に聞く・出典の行の文言 | **承認**（2026-12-27 Nao「このままでいい」）: research.md の文言の案 |

### Nao に知らせること

2026-12-27 の関門1で Nao が了承（「この形で進める」。3問の項目は Nao の判断で「3問は今と何も変えない」に直した後）。

- **プランと CPU**: 本番は P7 で Workers Paid に入り、CPU の上限は 30,000ms（P7 のセッションの記録）なので、この機能の CPU（多くて数 ms）は制約にならない。リポジトリの文書（CLAUDE.md・憲法・STATUS.md の T7）がまだ「Free」のままなのは、別の文書直しの PR で揃える（この PR では触らない）。
- **Google マップの費用の上限**（S-03 の B と合わせて）: 本番公開の後の確認で、Gemini の本番キーが Maps のプロジェクトにあり、800 円の前払いの上限が効くか分からないと記録されている。効かないと、Google マップの検索の上限を置かない形では、使われ方しだいで請求が増え続けうる。本番に出す前に、Google AI Studio の前払いの上限か予算アラートが本番キーのプロジェクトに効いていることを Nao が確かめる（T054a の前）。
- **1つの要求で呼ぶ Gemini が増える**: 今は1要求で Gemini 1回の決まり（F10 の R-02）。自由に聞くは埋め込み1回＋生成1回（店のことを聞いて地図の道具が断られたときは生成2回）。3問は今のまま1回。
- **Google マップの検索に上限が無い**（S-03 の B）: 使われ方しだいで無料枠（月 5,000 回）を超え、超えた分は1回 0.014 ドル。月の上限（800 円）に当たると、その月はおぢ全体が休みになる。記録の `maps_calls` で見守る。
- **3問は今と何も変えない**（2026-12-27 Nao「近い12点の候補から選ぶのをやめていい」「今と同じ」）。全店の資料・紹介の 80 字の切り・クチコミなしのまま。
- **最初のベクトル**（R-18）: 本番のデプロイの後に、Nao が PC で `pnpm migrate:import production --embeddings` を1回流して全店のベクトルを作る。それまでの間、自由に聞くは回数を使わずに「おぢは休み」。流し忘れても毎時の定期処理が1回20件ずつ作る（約10時間）。staging も同じ。
- **Nao の PC に Gemini の API キーが要る**（S-06 の B）: 取り込みで店のベクトルを作るため。Places のサーバー用キーと同じく環境変数で渡し、リポジトリと `.migration/` に置かない。
- **「1時間で消す」は、続けられなくなるのが1時間で、消えるのは遅くとも次の1時間のうち**（毎時の定期処理。R-02）。プライバシーポリシーの文案もこの形で書く。
- **プライバシーポリシーと規約は、直した版を出した時点で効く**ので、この PR のデプロイで同時に変わる（既にあるクチコミも、その後は送る対象。clarify の3つ目）。
- **計測（GA4）には送らない**（今のおぢと同じ）。

## Project Structure

### Documentation (this feature)

```text
specs/025-oji-rag/
├── spec.md
├── plan.md              # このファイル
├── research.md          # C-1〜C-4、S-01〜S-08、文言の案、R-01〜R-16
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http.md          # POST /oji/ask と、3問の相談を始めるときに文を消すこと
│   ├── gemini.md        # 埋め込み・自由に聞く（Google マップの道具を含む）
│   └── screens.md       # 入口・自由に聞く・出典の行・戻ったとき
├── checklists/
│   ├── requirements.md
│   └── review.md        # /speckit-checklist（Nao が印を付ける）
└── tasks.md
```

### Source Code (repository root)

```text
app/
├── routes.ts                                  # oji/ask を足す
├── routes/oji-ask.ts                          # 新しい。自由に聞くの口
├── routes/oji-consultations.ts                # 新しい相談で自由に聞くの文を消す
├── routes/oji-answers.ts・oji-pick.ts・oji-others.ts   # おすすめの段の資料を12店に
├── routes/izakaya-reviews.tsx・izakaya-review.tsx   # 書いた後に waitUntil（cloudflare:workers）で埋め込み・削除でベクトルも消す
├── components/oji-sheet.tsx                   # 入口・自由に聞く・出典の行・戻ったとき
├── lib/oji/free-question.ts                   # 新しい。質問の整え方
├── lib/oji/retrieval.ts                       # 新しい。近さと上位12店
├── lib/oji/embedding-codec.ts                 # 新しい。8 ビットの縮めと戻し・ハッシュの元の文
├── lib/oji/embedding-client.server.ts         # 新しい。埋め込みの REST（と .e2e.server.ts の差し替え）
├── lib/oji/embeddings.server.ts               # 新しい。D1 の読み書きと isolate のメモリの値
├── lib/oji/free.server.ts                     # 新しい。自由に聞くの相談と往復の文（作る・記録・消す）
├── lib/oji/gemini-client.server.ts            # 自由に聞く（道具つきと、道具を外した呼び直し）
├── lib/oji/gemini-client.e2e.server.ts        # 差し替えに自由に聞くと出典を足す
├── lib/oji/prompt.server.ts                   # 資料の組み立て（空の欄なし・クチコミ）と自由に聞くの要求
├── lib/oji/output.server.ts                   # 自由に聞くの答えと出典の検査
├── lib/oji/consultations.server.ts            # おすすめの段の資料・文を消す文
├── lib/oji/return-state.ts                    # タブの中の会話
├── lib/oji/oji-log.server.ts                  # free・ask・ms・maps
├── lib/oji/limits.ts                          # 3往復・12店・3件
├── lib/reviews.server.ts                      # 削除の batch() にベクトルの行
├── i18n/ja.ts・en.ts                          # 文言
└── content/terms.tsx・privacy-policy.tsx      # 直し（文案は関門2）
workers/
├── app.ts                                     # 定期処理の仕事の並びに2つを足す
├── scheduled.ts                               # 仕事の名前の型を広げる
├── oji-embeddings-sync.ts                     # 新しい。ベクトルを揃える（毎時）
└── oji-free-cleanup.ts                        # 新しい。1時間を過ぎた文を消す（毎時）
prisma/schema.prisma・migrations/0009_oji_rag.sql
docs/operations/review-removal.md              # ベクトルの行を先に消す SQL
scripts/migrate/import.ts                      # --places の最後に店のベクトル、--embeddings で全店（S-06 の B・R-18）
scripts/seed/                                  # 合成のベクトル（E2E の差し替えと同じ決まった関数。R-17）
scripts/check-build-artifacts.ts               # 埋め込みの差し替えの目印
test/・e2e/                                    # 単体・結合・E2E
```

### architecture.md と design.md の変える所（tasks で写す）

- `docs/architecture.md` の 4 節（URL の互換表に `POST /oji/ask`）、8 節（おぢのログの1行に `ask`・`maps`、定期処理の2つの1行）、9 節（`GEMINI_THINKING_LEVEL` を staging の vars に。本番は置かない）、14 節（テーブルと参照に3つ、「定期の処理」に2つの仕事、「クチコミの読み書き」の削除の順）。
- `docs/design.md`: 出典の行の灰（#5E5E5E 相当）が今の変数に無ければ足す。

### CI に足すもの

- 無し（今の CI の型チェック・禁止パターン・テスト・E2E・ビルドで確かめる）。

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| （無し） | | |
