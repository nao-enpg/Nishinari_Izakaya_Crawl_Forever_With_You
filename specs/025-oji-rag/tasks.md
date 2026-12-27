---

description: "Task list for F25 西成おぢの RAG 化と「自由に聞く」"
---

# Tasks: 西成おぢの RAG 化と「自由に聞く」（F25）

**Input**: Design documents from `specs/025-oji-rag/`

**Prerequisites**: plan.md, spec.md（Clarifications は壁打ちと clarify の決定）, research.md（C-1〜C-4、S-01〜S-08、文言の案、R-01〜R-16）, data-model.md, contracts/http.md・gemini.md・screens.md, quickstart.md

**Tests**: 憲法 VI と spec の FR-030 がテストを求めている。ドメインロジック（質問の整え方・近さと上位・8 ビットの縮め・資料の組み立て・答えの検査・Google マップを呼ぶかの判定）の単体テスト、ローカルの D1 の結合テスト（口・文を消す3つの時・クチコミの削除の `batch()`・定期処理・3問の資料が今のままなこと）、US ごとの E2E（Gemini の生成と埋め込みは差し替え）を、実装の前に書き、失敗することを確かめる。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

> **始める条件（憲法の関門1）**
>
> - [x] `/speckit-analyze` を、CRITICAL と HIGH が無くなるまで回す（ROADMAP の F25 の欄・差分台帳・`docs/architecture.md` も読み、対応表の抜け・承認されていない差分・architecture.md との食い違いを報告させる）。MEDIUM は直すか、見送る理由を下書きの PR の本文に書く。
> - [x] 設計に関わっていないサブエージェントのレビュー（plan と tasks）を反映する。
> - [x] （Nao）plan の選択 S-01〜S-08・文言の案（research.md）・「Nao に知らせること」（plan）を承認する。
> - [x] （Nao）`checklists/review.md` の 21 項目に印を付ける。
> - [x] 実装を始める時点の main で、マイグレーションの番号（`0009`）が空いているかを確かめ、合わなければ data-model.md・plan・research.md・この文書を直す。
>
> **共通の決まり**
>
> - 依存を足さない・外さない（R-14）。依存が要りそうなら、止めて報告する。
> - マイグレーションは `migrations/0009_oji_rag.sql` の1つだけ（足すだけ）。生成した SQL に `DROP` があったら止めて報告する（CLAUDE.md の「作業の分担」）。
> - D1 に書く処理はどれも1回の `batch()`（data-model の 4）。要求の中で Prisma の client を使わない（`env.DB` の文）。連鎖削除を使わない（憲法 II）。
> - 利用者の質問の文・おぢの答えの文・ベクトル・店の番号を、ログ（`console` の行）に出さない（FR-025）。Gemini への要求の材料は、ユーザーの値を持てない型からだけ作る（FR-026。今の `OjiPromptInput` の決まり）。
> - Google マップの道具に `toolConfig`（位置）を付けない。Google マップの出典を D1 に保存しない。Google マップの情報を使った答えの文は相談の間だけ持ち、出典と一緒にしか出さない（FR-018・FR-019）。
> - 時刻は経路の関数が `new Date()` を1回だけ取り、日付・1時間の境・経過の計算に使う（テストで固定できるように）。
> - Gemini と埋め込みの差し替えは E2E のビルドだけ（`vite.config.ts` の別名）。staging と本番のビルドに入らないことを、今の `check-build-artifacts` のやり方で確かめる。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- 各タスクの「読む:」は、そのタスクで読む契約・data-model・research の番号。「触る:」は作る・直すファイル。

## Path Conventions

- 1つのプロジェクト（plan.md の Project Structure）。
  - ドメインロジック（純粋な関数）: `app/lib/oji/free-question.ts`・`retrieval.ts`・`embedding-codec.ts`
  - 外への呼び出し: `app/lib/oji/embedding-client.server.ts`（差し替え `embedding-client.e2e.server.ts`）、`app/lib/oji/gemini-client.server.ts`（差し替え `gemini-client.e2e.server.ts`）
  - D1: `app/lib/oji/embeddings.server.ts`・`free.server.ts`・`consultations.server.ts`、`app/lib/reviews.server.ts`
  - 口: `app/routes/oji-ask.ts`（新しい）と今の4つの口、`app/routes/izakaya-reviews.tsx`・`izakaya-review.tsx`
  - 定期処理: `workers/oji-embeddings-sync.ts`・`workers/oji-free-cleanup.ts`、`workers/scheduled.ts`
  - 画面: `app/components/oji-sheet.tsx`、`app/lib/oji/return-state.ts`
  - データ: `prisma/schema.prisma`・`migrations/0009_oji_rag.sql`
- テストの置き場所: workerd 上のテストは `test/`（D1 の結合は `test/db/`）、Node 上のテストは `test/node/`、E2E は `e2e/`。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 始める前の検査が今のブランチのまま通ることを確かめる。

- [x] T001 `.specify/feature.json` が `{"feature_directory":"specs/025-oji-rag"}` であることを確かめ（無ければ作る）、`pnpm install`・`pnpm exec prisma generate`・`node scripts/check-migrations.ts`・`pnpm typecheck`・`pnpm test` が通ることを確かめる（通らなければ止めて報告する）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: どの US も使う、ベクトルの形・探し方・資料・テーブル・作り直しを先に作る。

**⚠️ CRITICAL**: このフェーズが終わるまで、US の作業を始めない。

### テスト（先に書き、失敗することを確かめる）

- [x] T002 [P] 質問の整え方の単体テスト。読む: research.md R-03、spec FR-005。触る: `test/oji-free-question.test.ts`（NFC・制御文字・前後の空白・空白だけ・200 書記素の境〈絵文字の合成を含む〉・201 で `invalid`）。
- [x] T003 [P] 8 ビットの縮めと戻し・元の文とハッシュの単体テスト。読む: research.md S-04・R-05、contracts/gemini.md の 1。触る: `test/oji-embedding-codec.test.ts`（768 個の往復で内積の誤差が小さい・base64 の長さ・倍率 0 の全零・店とクチコミと質問の元の文の形〈空の項目を入れない〉・ハッシュがモデル名と次元で変わる・合成のベクトルで縮める前と後の上位12店がほぼ同じ〈quickstart の 3 の 8〉）。
- [x] T004 [P] 近さと上位の単体テスト。読む: research.md R-06・S-07。触る: `test/oji-retrieval.test.ts`（店とクチコミの点数の大きいほう・同点は番号の小さい順・載せていない店を除く・12店・1店のクチコミは近い順に3件・ベクトルが0件のときの空・必ず入れる店〈質問と前の質問の店名・前の往復ですすめた店。3文字未満の店名は比べない・12店を超えたら新しい往復のものを残す〉・本文が読めないクチコミの番号を資料に入れない）。
- [x] T005 [P] 資料の組み立ての単体テスト。読む: research.md R-07、data-model の 5、contracts/gemini.md の 2。触る: `test/oji-prompt.test.ts` に足す（紹介が空・タグが0・クチコミが0の店で欄を書かない・紹介 200 字まで・クチコミ3件まで・質問とクチコミの中の囲みの印を置き換える・材料の型に名前とユーザーの番号と日付の欄が無いこと〈型のテスト〉。自由に聞くの資料だけで、3問の資料〈80 字の切り・紹介が空の印〉の今のテストはそのまま通ること）。
- [x] T006 [P] ローカルの D1 のテスト（テーブルと文）。読む: data-model の 1・4。触る: `test/db/oji-embeddings.test.ts`（店とクチコミのベクトルの upsert〈同じ入力で2回流して同じ行〉・版の番号・クチコミのベクトルを作る文がクチコミの無いときに何もしない・クチコミの削除の `batch()`〈ベクトル → 版 → クチコミの順。途中の文を失敗させたら全部戻る〉・ほかの人のクチコミでは何も消えない）。
- [x] T007 [P] 埋め込みの呼び出しの単体テスト（`fetch` を差し替える）。読む: contracts/gemini.md の 1。触る: `test/oji-embedding-client.test.ts`（ヘッダーが2つだけ・`outputDimensionality: 768`・質問と店の文の形・キーが無い/429 で `resting`・打ち切り 3 秒で `timeout`・形の違う応答で `failed`・バッチ100件まで）。
- [x] T008 [P] 定期処理（ベクトルを揃える）の結合テスト。読む: research.md R-05・R-12・S-06。触る: `test/db/oji-embeddings-sync.test.ts`（無い店とクチコミを作る・ハッシュが変わった店を作り直す・消えたクチコミの行を消す・1回20件まで・変えたら版を上げる・変わりが無ければ埋め込みを呼ばない・埋め込みの失敗で例外を外に出さず1行のログ〈番号と本文を出さない〉・店約250件とクチコミ約1,000件でハッシュの計算と20件の縮めの時間の目安を計る〈今の CPU の見積もりのテストのやり方〉）。

### 実装

- [x] T009 `prisma/schema.prisma` に data-model の 1・2（4つのテーブルと5列）を足し、`prisma migrate diff` で `migrations/0009_oji_rag.sql` を作る（`oji_embedding_state` の `id = 1` の行を作る文を足す）。出力が空でないこと・`DROP` が無いことを確かめ、`node scripts/check-migrations.ts` を流す。
- [x] T010 [P] `app/lib/oji/free-question.ts`（T002 を通す）と `app/lib/oji/limits.ts` に定数（3往復・200 書記素・12店・3件・埋め込みの打ち切り）。
- [x] T011 [P] `app/lib/oji/embedding-codec.ts`（T003 を通す）。
- [x] T012 [P] `app/lib/oji/retrieval.ts`（T004 を通す）。
- [x] T013 `app/lib/oji/embedding-client.server.ts` と E2E の差し替え `embedding-client.e2e.server.ts`（決まった合成のベクトルを返す）、`vite.config.ts` の別名（T007 を通す）。差し替えが staging と本番のビルドに入らないよう、`scripts/check-build-artifacts.ts` とそのテストに差し替えの目印を足す（憲法 VI）。
- [x] T014 `app/lib/oji/embeddings.server.ts`: 版の番号を読む文・全行を読んで戻す関数・isolate のメモリの値（版が同じなら使い回す）・upsert と削除の文（T006 の前半を通す）。
- [x] T015 `app/lib/oji/prompt.server.ts`: 店の資料の型と組み立てを R-07 に直す（T005 を通す）。
- [x] T016 `workers/oji-embeddings-sync.ts` と、`workers/app.ts` の仕事の並びへの追加（座標の更新・セッションの削除の後）、`workers/scheduled.ts` の仕事の名前の型（T008 を通す）。
- [x] T016a 合成のベクトル（R-17）: `scripts/seed/` の合成データを入れる処理に、E2E の差し替えと同じ決まった関数で作った店のベクトルを入れる段を足し、合成データのテストを足す（`pnpm db:reset` と E2E の準備で入る）。
- [x] T016b 取り込みで店のベクトルを作る（S-06 の B・R-18）: `scripts/migrate/import.ts` の `--places` の最後に、ハッシュが変わった店とベクトルの無い店を作り（1回100件の `batchEmbedContents`）、版を上げる。`--embeddings` で全店を作り直す。キーは環境変数（無ければその段を飛ばして1行で知らせ、取り込みは成功のまま）。テストは `scripts/migrate/test/` に（埋め込みは差し替え）。`scripts/migrate/README.md` に手順を足す。

**Checkpoint**: 定期処理でベクトルができ、どの US からも探せる。

---

## Phase 3: User Story 1 - 相談の入口で聞き方を選ぶ (Priority: P1) 🎯 MVP

**Goal**: シートを開くと入口の2つが出て、「3問で選ぶ」で今の流れが動く。

**Independent Test**: E2E で、入口が出て口を呼ばないこと、「3問で選ぶ」で今の3問が動くこと。

### Tests for User Story 1（先に書き、失敗することを確かめる）

- [x] T017 [P] [US1] シートの描画の単体テスト。読む: contracts/screens.md の 1。触る: `test/oji-sheet-entry.test.tsx`（新しい。入口の一言と2つのボタン・フォーカス・入口では `fetch` を呼ばない・ログインしていないときは今の案内）。
- [x] T018 [P] [US1] E2E。読む: spec US1 の場面 1〜5。触る: `e2e/oji-entry.spec.ts`（新しい）。

### Implementation for User Story 1

- [x] T019 [US1] `app/components/oji-sheet.tsx` に入口の状態（`entry`）を足し、開いたときに入口を出す。「3問で選ぶ」で今の相談を始める。文言を `app/i18n/ja.ts`・`en.ts` に足す（research.md の文言の案。T017・T018 を通す）。

**Checkpoint**: 入口から今の3問が今のとおりに動く。

---

## Phase 4: User Story 2 - 自分の言葉で聞いて店をすすめてもらう (Priority: P1)

**Goal**: 自由に聞くで3往復まで答え、カードを出す。書いた文は3往復目で消える。詳細から戻ると会話が戻る。

**Independent Test**: E2E で質問を3回送れて、答えとカードが出て、3回目の後に欄が閉じること。結合テストで口の状態のすべて。

### Tests for User Story 2（先に書き、失敗することを確かめる）

- [x] T020 [P] [US2] 自由に聞くの D1 の文の結合テスト。読む: data-model の 2〜4、research.md R-01・R-02。触る: `test/db/oji-free.test.ts`（1回目で相談を作って数える・上限・往復を取る文〈同じ番号を2つ目は取れない〉・往復の記録〈`position` が続きの番号〉・3往復目で `finished` と文の NULL と理由の空・店の番号と回数とトークンが残る・新しい相談〈3問・自由・上限で断った試み〉で前の文が消え、同じ `requestId` の相談は消さない・消した後に往復を書く文が何も書かない〈競合〉・2・3回目の失敗で往復が戻り回数とトークンが足される・ほかの人の相談は消さない・新しい相談と3往復目の `batch()` の途中の文を失敗させたら全部戻る）。
- [x] T021 [P] [US2] 自由に聞くの答えの検査と要求の組み立ての単体テスト。読む: contracts/gemini.md の 2、research.md R-08。触る: `test/oji-output.test.ts`・`test/oji-prompt.test.ts` に足す（12店の外の番号を捨てる・重なり・3店まで・`reply` の空と 600 字超え・考える量の変数〈low・medium・ほかは low〉・利用者の文とクチコミが資料の欄の中にあること）。
- [x] T022 [US2] 口 `POST /oji/ask` の結合テスト。読む: contracts/http.md の 2。触る: `test/oji-ask-route.test.ts`（401・CSRF・JSON でない・4,096 バイト超え・ほかの名前・質問の長さ・`turn` の食い違いと4回目で 409・ほかの人の相談で 404・`expired`〈文が消えた・最後の往復から1時間〉・確かめの順・同じ `requestId` の送り直しで同じ答え・同時の二重送信で Gemini は1回・1回目だけ数える・`no_izakayas`・ベクトルが0件で 503 `resting` と数えない・埋め込みの失敗で 502/504・2回目の失敗で往復の番号が進まない・応答の形・ログの1行に文と番号が無い）。
- [x] T023 [P] [US2] タブの中の会話の単体テスト。読む: research.md R-11、contracts/screens.md の 4。触る: `test/oji-return-state.test.ts` に足す（自由に聞くの形の保存と読み出し・捨てる条件・メールアドレスとユーザーの番号を持たない・Google マップの出典がある往復は答えの文と出典を一緒に持つ）。
- [x] T024 [P] [US2] E2E。読む: spec US2 の場面 1〜5・7・8、contracts/screens.md の 2・4。触る: `e2e/oji-free.spec.ts`（新しい。差し替えの答えで3往復・送っている間は欄と送るが押せない・雑談の答えでカードが出ない・カードの詳細と旅程表への追加・戻ると会話が戻り続けられる・201 文字・英語の画面）。

### Implementation for User Story 2

- [x] T025 [US2] `app/lib/oji/free.server.ts`: 相談を作る（今の `startConsultation` の回数の文を使う）・往復の記録・3往復目の消去・新しい相談のときの消去の文（T020 を通す）。`consultations.server.ts` の相談を始める `batch()` に消去の3文を足す。
- [x] T026 [US2] `gemini-client.server.ts`・`output.server.ts`・`prompt.server.ts` に自由に聞くの呼び出し（道具なし。T021 を通す）。E2E の差し替えに自由に聞くの答えを足す。
- [x] T027 [US2] `app/routes/oji-ask.ts` と `app/routes.ts`、本文の読み方（`request.server.ts` に `parseAskBody`。4,096 バイト）、ログの1行（`oji-log.server.ts` の `step` に `ask`、項目に `maps`。T022 を通す）。安全に関わるので Opus が差分を全部読む。
- [x] T028 [US2] `oji-sheet.tsx` に自由に聞くの画面（会話・欄・残りの往復・3往復目の後・失敗・`expired`）と、`return-state.ts` に会話の保存と戻し（T023・T024 を通す）。文言を辞書に足す。

**Checkpoint**: 自由に聞くで店選びの質問に答えられる（Google マップなし）。

---

## Phase 5: User Story 3 - 載せている店のことを聞く (Priority: P2)

**Goal**: 店のことを聞かれたときだけ、同じ1回の呼び出しに Google マップの道具を付けて答え、出典を出す（S-01 の B）。断られたら道具を外して呼び直す。

**Independent Test**: 結合テストで、質問に店名か前の店を指す言葉があるときだけ道具を付け、3問では付けないこと。E2E で出典の行。

### Tests for User Story 3（先に書き、失敗することを確かめる）

- [x] T029 [P] [US3] 道具を付けるかの判定と要求・答えの単体テスト。読む: research.md S-01〜S-03・R-04・R-08、contracts/gemini.md の 2。触る: `test/oji-maps.test.ts`（店名がそのまま入る・3文字未満の店名は比べない・前の店を指す言葉と前の往復の店・どちらも無ければ付けない・`tools` が `googleMaps` だけで `toolConfig` が無く `responseFormat` と一緒・出典の `https` だけ・出典0件なら出典なし・4xx と読めない答えで経過 5 秒以内なら道具を外して1回だけ呼び直す・5 秒を超えたら呼び直さない）。
- [x] T030 [US3] 口の結合テストに足す。触る: `test/oji-ask-route.test.ts`（道具を付けた往復で `sources`・`maps_calls`・トークンの合計・出典が D1 に無いこと・答えの文は相談の間だけ持ち3往復目で消えること・呼び直しのログの `fallback`）。
- [x] T031 [P] [US3] E2E。読む: spec US3 の場面 2・3、contracts/screens.md の 3。触る: `e2e/oji-free.spec.ts` に足す（差し替えの出典つきの答えで、出典の行・「Google Maps」が `translate="no"`・リンク）。

### Implementation for User Story 3

- [x] T032 [US3] `gemini-client.server.ts` に道具つきの呼び出しと呼び直し、`oji-ask.ts` に判定、E2E の差し替えに出典つきの答え（T029・T030 を通す）。
- [x] T033 [US3] `oji-sheet.tsx` に出典の行（contracts/screens.md の 3）。色が docs/design.md に無ければ足し、コントラストを確かめる（T031 を通す）。

**Checkpoint**: 店のことを聞くと Google マップの出典つきで答える。

---

## Phase 6: User Story 4 -（取り下げ）

2026-12-27 の関門1で Nao が3問の絞り込みとクチコミを取り下げた（spec の Clarifications）。T034・T035 は無し。3問の資料が今のままなことは、今の3問の口と `test/oji-prompt.test.ts` のテストが直さずに通ることで確かめる（T040・T047）。

---

## Phase 7: User Story 5 - 書いた文が残らず、クチコミの変化がすぐ反映される (Priority: P3)

**Goal**: 1時間を過ぎた文を消し、クチコミを書いたらすぐベクトルを作り、消したら同時に消す。

**Independent Test**: 結合テストで、定期処理が1時間の境で文を消すこと、クチコミの書く・消すとベクトル。

### Tests for User Story 5（先に書き、失敗することを確かめる）

- [x] T036 [P] [US5] 文を消す定期処理の結合テスト。読む: research.md R-02。触る: `test/db/oji-free-cleanup.test.ts`（59 分と 61 分の境・消した相談は2度消さない・3問の相談に触らない・3文の `batch()` の途中を失敗させたら全部戻る・1行のログ）。
- [x] T037 [P] [US5] クチコミの口の結合テストに足す。読む: research.md R-05。触る: `test/izakaya-reviews-route.test.ts`・`test/izakaya-review-route.test.ts`（書いた後に埋め込みを呼ぶ〈`waitUntil` に渡す〉・埋め込みの失敗でも書く操作は成功・埋め込みの間に消されたら行を作らない・消すとベクトルも消える・ほかの人のクチコミでは消えない）。

### Implementation for User Story 5

- [x] T038 [US5] `workers/oji-free-cleanup.ts` と、`workers/app.ts` の仕事の並び・`workers/scheduled.ts` の名前の型への追加（T036 を通す）。
- [x] T039 [US5] `reviews.server.ts` の削除を `batch()`（ベクトル → 版 → クチコミ）に、`createReview` が作った行の番号を返すようにし、`izakaya-reviews.tsx` の書いた後に `cloudflare:workers` の `waitUntil` で埋め込み（T037 を通す）。安全に関わるので Opus が差分を全部読む。

**Checkpoint**: 文とベクトルの扱いが約束どおり。

---

## Phase 8: 今のテストの直し

- [x] T040 今の E2E（`e2e/oji-consult.spec.ts`・`oji-variety.spec.ts`・`oji-return.spec.ts` ほか）と、シートの単体テスト（`test/oji-sheet-*.test.tsx` の10ファイル）に、入口で「3問で選ぶ」を押す1手を足し、F11 の「紹介が空の印」を前提にした単体テストを直す。確かめる中身は変えない（SC-006）。直したファイルと理由をこの文書の最後に書く。

---

## Phase 9: 文書と文案

- [x] T041 [P] プライバシーポリシーと規約の文案。読む: research.md R-13、spec FR-027。触る: `app/content/privacy-policy.tsx`・`app/content/terms.tsx`（頭のコメントに A-005・A-008 の F25 の直しであることと、関門2で承認する文案であること）。今の静的ページのテストが通る。
- [x] T042 [P] 運営の手順書 `docs/operations/review-removal.md` に、ベクトルの行を先に消す SQL と版を上げる SQL を足す（data-model の 4）。番号・メールアドレスを例に書かない。
- [x] T043 [P] `wrangler.jsonc` の staging の vars に `GEMINI_THINKING_LEVEL: "low"` を足す（本番には置かない）。`workers/env.d.ts` と、今の `test/node/wrangler-config.test.ts` の約束を直す。
- [x] T044 [P] `docs/architecture.md` の 4・8・9・14 節と `docs/design.md`（plan の「architecture.md と design.md の変える所」）。
- [x] T045 `docs/deviations.md` の A-005・A-008 に、関門1の決定（S-01〜S-08）と実装で決まった細部を書き足し、版の行を足す。
- [x] T046 `ROADMAP.md` の F25 の欄と `docs/STATUS.md` を、実装の後の形に直す。

---

## Phase 10: 確かめと関門2

> **関門2（マージの前）**
>
> - [ ] `/speckit-converge` が Converged（または残りが LOW だけで、その一覧と見送る理由を PR の本文に書いた）。
> - [ ] （CI）CI で、型チェック・禁止パターンの検査・テスト（E2E を含む）・ビルドが通った。
> - [ ] （Nao）実装の中で出した文案（プライバシーポリシーと規約の直し、新しい文言）を承認した。
> - [ ] 独立したサブエージェントがコードをレビューし、（Nao）PR を承認した（PR の説明・CI の結果・主な画面の撮影を見る）。

- [x] T047 手元の検査（quickstart の 1）を流し、変えた E2E のファイルを手元で流す。この作業環境でできる quickstart の 2 の確かめをする。
- [x] T048 設計に関わっていないサブエージェント（Opus）にコードをレビューさせる（安全に関わる所〈口の確かめる順・持ち主・本文だけを読むこと・Gemini に送る材料・ログ・CSRF・文を消す文・クチコミの削除の順〉は全部、ほかはテストと要所）。直したことをこの文書の最後に書く。
- [ ] T049 `/speckit-converge` を Converged まで回す。T047 の後にコードが変わったら T047 を流し直す。
- [x] T050 （CI）PR の最後のコミットで、Actions の「CI」を1回動かす（Claude が gh で起こす。起こせなければ Nao に頼む）。流したコミットと run と結果を PR の説明に書く。
- [x] T051 （CI）Actions の「Screenshots」を `@f25` で1回動かす（S-08）。T050 と同じコミット。できた7枚は Claude が gh でアーティファクトから取り出し、プロジェクトの共有フォルダ `/mnt/project-files/f25-oji-rag-shots/` に置いて、報告に添える（Nao がアーティファクトをダウンロードせずにアプリで見られるように。2026-12-27 の Nao の希望）。
- [x] T052 下書きの PR の本文に、関門2で Nao が見るもの（撮影、新しい文言の日英、プライバシーポリシーと規約の文案、運営の手順書の直し、converge の残り）をまとめる。
- [x] T053 （Nao）関門2: 撮影・文言・文案を見て承認し、PR を承認する。マージの PR で `ROADMAP.md` の F25 の状態を完了にする。

---

## Phase 11: マージの後（staging の確認）

**Purpose**: D1 のマイグレーションを含むので、main に入れてから staging に出す（CLAUDE.md の「デプロイ」）。

- [ ] T054 （Nao）「Deploy staging」を main で動かし（`0009` が staging の D1 に当たる）、PC で `pnpm migrate:import staging --embeddings` を流して（R-18）、quickstart の 3 の 1〜6・9 を確かめる。
- [ ] T054b （Nao）本番に出す前に、Gemini の本番キーのプロジェクトに前払いの上限か予算アラートが効いていることを確かめる（Google マップの検索に上限が無いため。plan の「Nao に知らせること」）。
- [ ] T054a （Nao）本番に出したとき（Deploy production の後）、PC で `pnpm migrate:import production --embeddings` を1回流す（R-18）。
- [ ] T055 （Nao）quickstart の 3 の 7（考える量の low と medium の比べ）を行い、本番の考える量を決める。
- [ ] T056 T054・T055 の結果を `docs/staging-checks.md` の F25 の節（新しい）と `docs/STATUS.md` に書く（件数と合否だけ。実データの値は書かない）。

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 → Phase 2（ベクトル・探し方・資料・テーブル・定期処理）→ Phase 3（US1）→ Phase 4（US2）→ Phase 5（US3）。Phase 7（US5）は Phase 2 の後ならいつでもよいが、`oji-sheet.tsx`（US1〜US3）などを共有するので、1つずつ進める（Phase 6 は取り下げ）。
- Phase 8 → Phase 9 → Phase 10 → マージ → Phase 11。

### Within Each User Story

- テストを先に書き、失敗することを確かめてから実装する（憲法 VI）。
- 口と文（T022・T025・T027・T032・T039）の差分は、Opus が全部読む（CLAUDE.md の「作業の分担」）。

### Parallel Opportunities

- Phase 2 のテスト（T002〜T008）は別々のファイルなので並べて書ける。実装は T009 → T010〜T012 → T013・T014 → T015 → T016。
- Phase 9 の T041〜T044 は別々のファイルなので並べて書ける。

---

## Implementation Strategy

### MVP First（User Story 1 と 2）

Phase 2〜4 で、入口から自由に聞くの店選びまでを先に通す。Google マップ（US3）・定期処理の消去とクチコミの作り直し（US5）はその上に足す。

### サブエージェントへの渡し方（CLAUDE.md「作業の分担」）

- 実装は Sonnet（effort high）に、Phase を1つずつ渡す。「（Nao）」「（CI）」のタスクと、Opus が自分でする T048 の確かめ・T049 は渡さない。T042〜T046 の機械的な写しは Sonnet（effort medium）でよい。
- 安全に関わる所（口の確かめ・Gemini に送る材料・ログ・文を消す文・クチコミの削除）は、Opus が差分を全部読む。

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Verify tests fail before implementing
- Commit after each task or logical group（件名は `F25: …`・`F25 US1: …`）
- Stop at any checkpoint to validate story independently

---

## 要件との対応

| 要件 | タスク |
| --- | --- |
| FR-001・FR-003 | T017・T018・T019 |
| FR-002 | T018・T019・T040 |
| FR-004〜FR-008 | T002・T010・T020・T022・T024・T025・T027・T028 |
| FR-009・SC-002 | T021・T026・T029 |
| FR-010・FR-011・FR-012 | T005・T021・T024・T026 |
| FR-013 | T022・T024・T028 |
| FR-013a | T023・T024・T028 |
| FR-014・FR-017 | T005・T015 |
| FR-015 | T003・T004・T011・T012・T013・T014・T016a |
| FR-016 | T040・T047（今の3問のテストがそのまま通る。SC-004 は取り下げ） |
| FR-018・FR-019 | T029・T030・T031・T032・T033 |
| FR-020・SC-005 | T006・T008・T014・T016・T016b・T037・T039・T042・T054a |
| FR-021 | T022 |
| FR-022・FR-023 | T021・T022・T030・T043 |
| FR-024・SC-003 | T020・T025・T036・T038 |
| FR-025・FR-026 | T005・T021・T022・T048 |
| FR-027 | T041・T053 |
| FR-028 | T040 |
| FR-029 | T019・T028・T033 |
| FR-030・SC-006 | 各 Phase のテスト・T040 |
| SC-001・SC-007 | T054・T055 |

---

## 関門1の前の記録（2026-12-27）

- 設計に関わっていないサブエージェント（Opus）のレビュー: CRITICAL 1（Google マップの文を D1 に残す設計）・HIGH 9 と、MEDIUM・LOW の多くを文書に反映した。主な直し: Google マップの2回目の文と出典を D1 とタブの中に残さない（その後、関門1の S-01 で1回で両方使う作りに替わり、答えの文は規約のチャットの履歴の範囲で相談の間だけ持つ形にした）、往復を先に取る文と書く文の条件で消去との競合を無くす、新しい相談で消す文の順と同じ `requestId` の除外、`requestId` の送り直しの応答、`batch()` の戻りのテスト、S-06 を B（取り込みで店のベクトルを作る）に、質問の店名と前にすすめた店を必ず入れる、E2E の合成のベクトル、定期処理を1回20件に、テーブルを店とクチコミに分ける、すすめた店の `position` を続きの番号に、`waitUntil` の受け渡し、ベクトルが無いときは数えずに休み、本番の最初のベクトルの手順、ビルドの確かめ、定期処理のログの約束、ファイル名。
- `/speckit-analyze`（レビューの直しの後）: CRITICAL・HIGH は見つからなかった。残る MEDIUM は次の3つで、どれも plan と research に書いて見送る案として関門1に出す。
  - Google マップの情報を使った文に、載せていない店の名前が出てもサーバーは見分けられない（指示で禁じ、staging で確かめる）。
  - Workers Free の CPU の余裕が小さい（staging の 1102 で確かめ、ベクトルが 2,000 件を超える前に決め直す）。→ 本番は P7 で Workers Paid（CPU の上限 30,000ms）に入っていたので、この項目は無くなった。
  - Google マップの1日150回は目安（1回の呼び出しで複数回検索されうる）。→ 関門1の S-03 で上限を置かないことに決まり、この項目は無くなった。
- 上の「始める条件」の印は、2026-12-27 に Nao が関門1の選択 S-01〜S-08・文言の案・「Nao に知らせること」を承認し、`checklists/review.md` の21項目に「全部に印を付ける」と答えた後に付けた。マイグレーションの `0009` は、その時点の main（4207c97）で空いている。

## 実装の記録（2026-12-27）

- 済んだ印: T001〜T033・T016a・T016b・T036〜T048・T050〜T052。残りは T049（`/speckit-converge`。代わりに設計に関わっていない Opus のレビューを2回〈実装の後と PR #128〉受け、指摘をすべて直した）、T054〜T056（マージの後の Nao の作業）。T053（関門2）は 2026-12-27 に通り、PR #128 をマージした（`ROADMAP.md` の「完了」は、マージの後の文書の PR で直した）。
- T018 の入口の E2E は、`e2e/oji-entry.spec.ts` を作らず、`e2e/oji-free.spec.ts` の「入口（US1、FR-001）」にまとめた（入口と自由に聞くで同じ手順の関数を使うため）。
- T040 で直したファイルと理由（確かめる中身は変えていない。SC-006）:
  - `e2e/helpers/oji.ts`: `openOjiSheet` が、おぢのボタンの後に入口の「3問で選ぶ」を押すようにした（開いただけでは口を呼ばなくなったため）。入口の手順の関数を足した
  - `e2e/oji-consult.spec.ts`: 1人1日の上限の場面と二重押しの場面を、入口の「3問で選ぶ」を押す形にした（二重押しは入口のボタンで確かめる）
  - `e2e/helpers/f10-screens.ts`: 上限の画面を、入口の「3問で選ぶ」を押して出す形にした
  - シートの単体テスト（`test/oji-sheet-*.test.tsx`）は、状態ごとの部品と純粋な関数を確かめていて、開いたときの流れを持たないので直さずに通った
  - `test/oji-return-state.test.ts`: 持つ値の型を、おすすめの形（`OjiRecommendedReturnRecord`）に絞った（自由に聞くの形を足したため）
- 実装で決めたこと（PR の本文と台帳にも書いた）: 1つの相談で Gemini の生成を呼べるのは10回まで、「Google Maps」の表記は白、送り直しは同じ質問で記録済みかつ Google マップを使っていない往復だけ答えを返す、本文の上限は 8,192 バイト、答えの長さの指示は 500 字。
