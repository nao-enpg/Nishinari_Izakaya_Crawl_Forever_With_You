// 検索用のベクトルの D1 の文と、isolate のメモリの値（specs/025-oji-rag の data-model の 1・4、research.md R-05・R-06）。
// - 版の番号（oji_embedding_state の id = 1）を読み、メモリの値と版が同じなら使い回す。違えば全行を読み直して元に戻す
// - メモリに持つのはベクトルと店・クチコミの番号だけ。クチコミの本文は毎回 D1 から読む（消したクチコミの本文が渡らない。SC-005）
// - 書く文はどれも何度流しても同じ結果（一意のキーで ON CONFLICT DO UPDATE）。ベクトルを変えたら同じ batch() で版を上げる
// - 利用者の文・ベクトル・店の番号をログに出さない（FR-025）
import { toDbDateTime } from "~/lib/db-datetime";

import { decodeVector, encodeVector, quantize, type PlanReview, type PlanShop } from "./embedding-codec";
import type { EmbeddingRow } from "./retrieval";

type Db = D1Database;

/** 版の番号を読む文（結果は { version } の1行） */
export function embeddingVersionStatement(db: Db): D1PreparedStatement {
  return db.prepare(`SELECT version FROM oji_embedding_state WHERE id = 1`);
}

/** 版を上げる文 */
export function bumpEmbeddingVersionStatement(db: Db, now: Date): D1PreparedStatement {
  return db.prepare(`UPDATE oji_embedding_state SET version = version + 1, updated_at = ?1 WHERE id = 1`).bind(toDbDateTime(now));
}

/** 版の番号を読む（行が無ければ 0） */
export function readVersion(result: D1Result | undefined): number {
  const row = (result?.results as { version: number }[] | undefined)?.[0];
  return typeof row?.version === "number" ? row.version : 0;
}

type ShopVectorRow = { izakaya_id: number; vector: string; scale: number };
type ReviewVectorRow = { review_id: number; izakaya_id: number; vector: string; scale: number };

let cache: { version: number; rows: EmbeddingRow[] } | null = null;

/** テストだけ: メモリの値を捨てる */
export function resetEmbeddingCacheForTest(): void {
  cache = null;
}

/** 版に合うベクトルの全行（メモリにあれば使い回す。読み解けない行は捨てる） */
export async function loadEmbeddingRows(db: Db, version: number): Promise<EmbeddingRow[]> {
  if (cache !== null && cache.version === version) return cache.rows;
  const [shopResult, reviewResult] = await db.batch([
    db.prepare(`SELECT izakaya_id, vector, scale FROM oji_shop_embeddings ORDER BY izakaya_id`),
    db.prepare(`SELECT review_id, izakaya_id, vector, scale FROM oji_review_embeddings ORDER BY review_id`),
  ]);
  const rows: EmbeddingRow[] = [];
  for (const row of (shopResult?.results ?? []) as ShopVectorRow[]) {
    const values = decodeVector(row.vector);
    if (values !== null) rows.push({ kind: "shop", izakayaId: row.izakaya_id, reviewId: null, values, scale: row.scale });
  }
  for (const row of (reviewResult?.results ?? []) as ReviewVectorRow[]) {
    const values = decodeVector(row.vector);
    if (values !== null) rows.push({ kind: "review", izakayaId: row.izakaya_id, reviewId: row.review_id, values, scale: row.scale });
  }
  cache = { version, rows };
  return rows;
}

/** 店のベクトルを書く文（店の番号で一意。何度流しても同じ行） */
export function upsertShopEmbeddingStatement(db: Db, args: { izakayaId: number; hash: string; values: ArrayLike<number>; now: Date }): D1PreparedStatement {
  const q = quantize(args.values);
  return db
    .prepare(
      `INSERT INTO oji_shop_embeddings (izakaya_id, source_hash, vector, scale, created_at) ` +
        `SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM izakayas WHERE id = ?1) ` +
        `ON CONFLICT (izakaya_id) DO UPDATE SET source_hash = excluded.source_hash, vector = excluded.vector, scale = excluded.scale, created_at = excluded.created_at`,
    )
    .bind(args.izakayaId, args.hash, encodeVector(q.values), q.scale, toDbDateTime(args.now));
}

/** クチコミのベクトルを書く文（クチコミが無ければ何もしない。店の番号はクチコミの行から取る） */
export function upsertReviewEmbeddingStatement(db: Db, args: { reviewId: number; hash: string; values: ArrayLike<number>; now: Date }): D1PreparedStatement {
  const q = quantize(args.values);
  return db
    .prepare(
      `INSERT INTO oji_review_embeddings (review_id, izakaya_id, source_hash, vector, scale, created_at) ` +
        `SELECT id, izakaya_id, ?2, ?3, ?4, ?5 FROM izakaya_reviews WHERE id = ?1 ` +
        `ON CONFLICT (review_id) DO UPDATE SET izakaya_id = excluded.izakaya_id, source_hash = excluded.source_hash, vector = excluded.vector, scale = excluded.scale, created_at = excluded.created_at`,
    )
    .bind(args.reviewId, args.hash, encodeVector(q.values), q.scale, toDbDateTime(args.now));
}

/** 元のクチコミが無いベクトルの行を消す文 */
export function deleteOrphanReviewEmbeddingStatement(db: Db, reviewId: number): D1PreparedStatement {
  return db
    .prepare(`DELETE FROM oji_review_embeddings WHERE review_id = ?1 AND NOT EXISTS (SELECT 1 FROM izakaya_reviews WHERE id = ?1)`)
    .bind(reviewId);
}

/** 本人のクチコミのベクトルを消す文（クチコミを消す batch() の先頭。data-model の 4） */
export function deleteOwnReviewEmbeddingStatement(db: Db, reviewId: number, userId: number): D1PreparedStatement {
  return db
    .prepare(
      `DELETE FROM oji_review_embeddings WHERE review_id = ?1 AND EXISTS (SELECT 1 FROM izakaya_reviews WHERE id = ?1 AND user_id = ?2)`,
    )
    .bind(reviewId, userId);
}

// ---- 作り直しの材料（定期処理・クチコミを書いたとき） ----

type SourceShopRow = { id: number; name: string; description: string | null };
type SourceTagRow = { izakaya_id: number; name: string };
type SourceReviewRow = { id: number; izakaya_id: number; shop_name: string; body: string };
type HashRow = { key_id: number; source_hash: string };

/** 作り直しを決める材料（全店・全クチコミ・今のハッシュ）を batch() の1回で読む */
export async function readEmbeddingSources(db: Db): Promise<{
  shops: PlanShop[];
  reviews: PlanReview[];
  shopHashes: Map<number, string>;
  reviewHashes: Map<number, string>;
}> {
  const [shopResult, tagResult, reviewResult, shopHashResult, reviewHashResult] = await db.batch([
    db.prepare(`SELECT id, name, description FROM izakayas ORDER BY id`),
    db.prepare(`SELECT it.izakaya_id, t.name FROM izakaya_tags it JOIN tags t ON t.id = it.tag_id ORDER BY t.sort_order, t.id`),
    db.prepare(`SELECT r.id, r.izakaya_id, i.name AS shop_name, r.body FROM izakaya_reviews r JOIN izakayas i ON i.id = r.izakaya_id ORDER BY r.id`),
    db.prepare(`SELECT izakaya_id AS key_id, source_hash FROM oji_shop_embeddings`),
    db.prepare(`SELECT review_id AS key_id, source_hash FROM oji_review_embeddings`),
  ]);
  const tags = new Map<number, string[]>();
  for (const row of (tagResult?.results ?? []) as SourceTagRow[]) {
    const list = tags.get(row.izakaya_id);
    if (list) list.push(row.name);
    else tags.set(row.izakaya_id, [row.name]);
  }
  const toMap = (result: D1Result | undefined) =>
    new Map(((result?.results ?? []) as HashRow[]).map((row) => [row.key_id, row.source_hash] as const));
  return {
    shops: ((shopResult?.results ?? []) as SourceShopRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      tags: tags.get(row.id) ?? [],
    })),
    reviews: ((reviewResult?.results ?? []) as SourceReviewRow[]).map((row) => ({
      id: row.id,
      izakayaId: row.izakaya_id,
      shopName: row.shop_name,
      body: row.body,
    })),
    shopHashes: toMap(shopHashResult),
    reviewHashes: toMap(reviewHashResult),
  };
}

/** 1件のクチコミの材料（作り直しの文に使う）。無ければ null */
export async function readReviewSource(db: Db, reviewId: number): Promise<PlanReview | null> {
  const row = await db
    .prepare(`SELECT r.id, r.izakaya_id, i.name AS shop_name, r.body FROM izakaya_reviews r JOIN izakayas i ON i.id = r.izakaya_id WHERE r.id = ?1`)
    .bind(reviewId)
    .first<SourceReviewRow>();
  return row === null ? null : { id: row.id, izakayaId: row.izakaya_id, shopName: row.shop_name, body: row.body };
}
