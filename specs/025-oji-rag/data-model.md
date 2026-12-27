# Data Model: 西成おぢの RAG 化と「自由に聞く」（F25）

spec: [spec.md](spec.md)、research: [research.md](research.md)

## 1. テーブル（`prisma/schema.prisma` に足す）

```prisma
/// 店の検索用のベクトル（F25。data-model の 1）。店ごとに1行。research.md R-05・S-04
model OjiShopEmbedding {
  id          Int      @id @default(autoincrement())
  /// どの店の行か（一意）
  izakayaId   Int      @unique @map("izakaya_id")
  /// 元の文（店名・紹介・タグ）とモデル名と次元から作った SHA-256（16進）。変わったら作り直す
  sourceHash  String   @map("source_hash")
  /// 8 ビットに縮めた 768 個の値（-127〜127）の base64
  vector      String
  /// 縮めたときの倍率（元の値 = 縮めた値 × scale）
  scale       Float
  createdAt   DateTime @map("created_at")
  izakaya     Izakaya  @relation(fields: [izakayaId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@map("oji_shop_embeddings")
}

/// クチコミの検索用のベクトル（F25）。クチコミごとに1行。クチコミを消す batch() で先に消す
model OjiReviewEmbedding {
  id          Int           @id @default(autoincrement())
  /// どのクチコミの行か（一意）
  reviewId    Int           @unique @map("review_id")
  /// そのクチコミの店（探すときの突き合わせ用。クチコミの店と同じ）
  izakayaId   Int           @map("izakaya_id")
  /// 元の文（店名・本文）とモデル名と次元から作った SHA-256（16進）
  sourceHash  String        @map("source_hash")
  vector      String
  scale       Float
  createdAt   DateTime      @map("created_at")
  review      IzakayaReview @relation(fields: [reviewId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  izakaya     Izakaya       @relation(fields: [izakayaId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@index([izakayaId], map: "oji_review_embeddings_izakaya_id_idx")
  @@map("oji_review_embeddings")
}

/// 検索用のベクトルの版（1行だけ。id = 1）。ベクトルを足す・変える・消すたびに version を1つ上げ、Worker のメモリの値を読み直す印にする（R-06）
model OjiEmbeddingState {
  id        Int      @id
  version   Int      @default(0)
  updatedAt DateTime @map("updated_at")

  @@map("oji_embedding_state")
}

/// 自由に聞くの往復（F25）。利用者の文とおぢの答えの文は相談の間だけ持ち、終わったら NULL にする（FR-024。R-02）。Google マップの情報を使った答えも同じ（規約のチャットの履歴の範囲。出典は持たない）
model OjiFreeTurn {
  id             Int             @id @default(autoincrement())
  consultationId Int             @map("consultation_id")
  /// 何往復目か（1〜3）
  turnNo         Int             @map("turn_no")
  /// 利用者が書いた質問（整えた後。相談が終わったら NULL）
  question       String?
  /// おぢの答えの文（相談が終わったら NULL）
  reply          String?
  /// Google マップの出典があったか
  mapsUsed       Boolean         @default(false) @map("maps_used")
  createdAt      DateTime        @map("created_at")
  consultation   OjiConsultation @relation(fields: [consultationId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@unique([consultationId, turnNo], map: "oji_free_turns_consultation_id_turn_no_key")
  @@map("oji_free_turns")
}
```

- `Izakaya`・`IzakayaReview`・`OjiConsultation` に対の関係を足す。参照はどれも `ON DELETE NO ACTION`（連鎖削除を使わない。憲法 II）。
- ベクトルの行は D1 にある自前のデータ（店名・紹介・タグ・クチコミ）から作ったもので、Google の値は入らない（憲法 IV）。
- 出典（Google マップの `uri`・`title`）は D1 に保存しない（FR-019。タブの中の会話にだけ持つ）。
- 一意のキー（店の番号・クチコミの番号）があるので、作り直しは `INSERT … ON CONFLICT DO UPDATE` で何度流しても同じ結果になる。

## 2. `oji_consultations` に足す列

| 列 | 型 | 既定 | 中身 |
| --- | --- | --- | --- |
| `free_turn` | INTEGER NOT NULL | 0 | 自由に聞くで取った往復の番号（R-04。3問の相談は 0 のまま） |
| `maps_calls` | INTEGER NOT NULL | 0 | Google マップの文章を呼んだ数（費用の確かめ） |
| `embed_calls` | INTEGER NOT NULL | 0 | 質問の埋め込みを呼んだ数 |
| `embed_chars` | INTEGER NOT NULL | 0 | 質問の埋め込みに渡した文字の数（費用の確かめ。FR-023） |
| `texts_cleared_at` | DATETIME | NULL | 自由に聞くの文を消した日時（R-02）。NULL なら消していない |

- `kind` に `free` を足す（今は `normal`・`pick`）。`status` に `finished`（自由に聞くの3往復目を答えた）を足す。
- `gemini_calls`・`input_tokens`・`output_tokens` は、Google マップの文章も呼んだときは両方の分を足す。
- 3問の相談の行は `free_turn = 0`・`maps_calls = 0` のまま（FR-018）。`embed_calls`・`embed_chars` も 0 のまま（3問は埋め込みを使わない）。

## 3. 状態の移り方（自由に聞く）

| いま | できごと | 次 |
| --- | --- | --- |
| （無い） | 1回目の送信で、ベクトルが0件 | 行を作らない（503 `resting`。数えない） |
| （無い） | 1回目の送信で、回数の内・休みでない | `in_progress`・`free_turn = 1`（1往復目を答える。失敗したら `failed`） |
| （無い） | 1回目の送信で、上限 | `limited`（今と同じ。数えない行） |
| `in_progress` | 2・3回目の送信 | 往復を取る（`free_turn` を進める）。3回目を答えたら `finished` と文を消す。2回目なら `in_progress` のまま |
| `in_progress` | 2・3回目の失敗 | `in_progress` のまま、取った往復を戻す（`free_turn` を1つ戻す。使った回数とトークンは足す） |
| どれでも | 同じ人が新しい相談を始めた・最後の往復から1時間（2・3回目を受けたとき、と毎時の定期処理） | 状態はそのまま、`texts_cleared_at` を入れて文を消す |

## 4. 主な文

- **往復を取る（2・3回目）**: `UPDATE oji_consultations SET free_turn = ?3 WHERE id = ?1 AND user_id = ?2 AND kind = 'free' AND status = 'in_progress' AND free_turn = ?3 - 1 AND texts_cleared_at IS NULL AND gemini_calls <= ?4 - 2`（?4 は1つの相談で生成を呼べる回数の上限 10。1往復で多くて2回呼ぶので、上限を超えないよう2を引く）。`updated_at` は答えを書いたときだけ進める（往復を取る・失敗で戻す・1回目の失敗では進めない。1時間は最後に答えた往復から数える。独立レビューの指摘）。往復を書く `batch()` の回数とトークンの UPDATE は、往復の行を書けたときだけ当たる（書けなければ失敗の処理が1回だけ足す）。変わった行が0なら、相談を読み直して 404・409 `expired`・409 `conflict` を分ける。
- **往復を書く**: `INSERT INTO oji_free_turns (…) SELECT … WHERE EXISTS (SELECT 1 FROM oji_consultations WHERE id = ?1 AND user_id = ?2 AND free_turn = ?3 AND texts_cleared_at IS NULL)` → すすめた店（`position` は相談の中の `MAX(position) + 1` から。今の `recordOthers` と同じ）→ 相談の回数・トークン・状態の UPDATE（同じ条件）。1回の `batch()`。往復の行ができなかったら 409 `expired`。
- **文を消す（新しい相談のとき）**: 行を作る文より前に、`UPDATE oji_free_turns SET question = NULL, reply = NULL WHERE consultation_id IN (SELECT id FROM oji_consultations WHERE user_id = ?1 AND kind = 'free' AND texts_cleared_at IS NULL AND request_id <> ?2)` → `UPDATE oji_recommendations SET reason = '' WHERE consultation_id IN (同じ)` → `UPDATE oji_consultations SET texts_cleared_at = ?3 WHERE user_id = ?1 AND kind = 'free' AND texts_cleared_at IS NULL AND request_id <> ?2`。新しい相談の行を作る文と同じ `batch()`（最後の文で条件の行が変わるので、この順）。上限で断った試みでも消す。
- **文を消す（3往復目・1時間）**: 同じ3文を、その相談の番号（3往復目）か `updated_at < ?（1時間前）`（毎時の定期処理・2・3回目を受けたとき）の条件にしたもの。
- **クチコミを消す（本人）**: `DELETE FROM oji_review_embeddings WHERE review_id = ?1 AND EXISTS (SELECT 1 FROM izakaya_reviews WHERE id = ?1 AND user_id = ?2)` → 版を上げる文（消す行が無くても上げてよい。読み直しが1回増えるだけ）→ 今の `DELETE FROM izakaya_reviews WHERE id = ?1 AND user_id = ?2 RETURNING id`。1回の `batch()`（途中で失敗すれば全部戻る。テストで確かめる）。
- **クチコミのベクトルを作る**: `INSERT INTO oji_review_embeddings (…) SELECT … FROM izakaya_reviews WHERE id = ?1 ON CONFLICT (review_id) DO UPDATE SET …`（クチコミが無ければ何もしない）→ 版を上げる。
- **版を上げる**: `UPDATE oji_embedding_state SET version = version + 1, updated_at = ?1 WHERE id = 1`。マイグレーションで `id = 1` の行を作る。

## 5. 型（ドメインロジック）

- `FreeQuestion`: 整えた質問の文（1〜200 書記素。改行は残す）。整える関数は文字列か `invalid` を返す。
- `EmbeddingRow`: `{ kind: "shop" | "review"; izakayaId: number; reviewId: number | null; values: Int8Array; scale: number }`。
- `RankedShop`: `{ izakayaId: number; score: number; reviewIds: number[] }`（クチコミは近い順に3件まで）。
- `OjiPromptInput` の店の型に `reviews?: string[]`（本文だけ）を足し、`description` を空のとき持たない形にする。ユーザーの値（名前・ユーザーの番号・日付）を持つ欄は足さない。
- 自由に聞くの要求の材料 `OjiFreePromptInput`: `{ locale; question: string; history: { question: string; reply: string }[]; izakayas: …; time; knobs }`。`history.reply` は前の答えの文。ユーザー・セッション・要求の型と値は読み込まない（今の R-04 の決まり）。
