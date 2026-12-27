// 検索用のベクトルの D1 の文の結合テスト（app/lib/oji/embeddings.server.ts・app/lib/reviews.server.ts の removeOwnReview。
// specs/025-oji-rag の data-model の 1・4、research.md R-05・R-06、tasks.md T006）。ローカルの D1（マイグレーション 0009 まで。合成データ）で確かめる。
import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { decodeVector, OJI_EMBEDDING_DIMENSIONS } from "../../app/lib/oji/embedding-codec";
import {
  bumpEmbeddingVersionStatement,
  embeddingVersionStatement,
  loadEmbeddingRows,
  readEmbeddingSources,
  readVersion,
  resetEmbeddingCacheForTest,
  upsertReviewEmbeddingStatement,
  upsertShopEmbeddingStatement,
} from "../../app/lib/oji/embeddings.server";
import { syntheticEmbedding } from "../../app/lib/oji/synthetic-embedding";
import { removeOwnReview } from "../../app/lib/reviews.server";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const NOW = new Date("2026-12-27T03:00:00.000Z");

const TABLES = [
  "oji_review_embeddings",
  "oji_shop_embeddings",
  "izakaya_reviews",
  "izakaya_checkins",
  "oji_free_turns",
  "oji_recommendations",
  "oji_consultation_turns",
  "oji_consultations",
  "sessions",
  "favorites",
  "plan_items",
  "izakaya_tags",
  "plans",
  "users",
  "izakayas",
  "tags",
  "db_meta",
];

const LISTED = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null).map((e) => e.izakayaId);
const SHOP = LISTED[0]!;
const OTHER_SHOP = LISTED[1]!;
const USER = 1;
const OTHER_USER = 2;

async function insertReview(id: number, izakayaId: number, userId: number, body: string): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO izakaya_reviews (id, izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) ` +
      `VALUES (?1, ?2, ?3, ?4, 'anonymous', NULL, ?5, '2026-12-27', ?6, ?6)`,
  )
    .bind(id, izakayaId, userId, `00000000-0000-4000-8000-${id.toString(16).padStart(12, "0")}`, body, NOW.toISOString())
    .run();
}

async function version(): Promise<number> {
  return readVersion(await embeddingVersionStatement(env.DB).all());
}

async function count(table: string): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
}

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
  await env.DB.prepare(`UPDATE oji_embedding_state SET version = 0 WHERE id = 1`).run();
  resetEmbeddingCacheForTest();
});

afterAll(async () => {
  await env.DB.batch(["oji_review_embeddings", "oji_shop_embeddings", "izakaya_reviews"].map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
});

describe("店とクチコミのベクトルを書く文", () => {
  it("同じ入力で2回流しても同じ行（店）", async () => {
    const values = syntheticEmbedding("店");
    const statement = () => upsertShopEmbeddingStatement(env.DB, { izakayaId: SHOP, hash: "h1", values, now: NOW });
    await env.DB.batch([statement(), statement()]);
    const rows = (await env.DB.prepare(`SELECT izakaya_id, source_hash, vector, scale FROM oji_shop_embeddings`).all<{ izakaya_id: number; source_hash: string; vector: string; scale: number }>()).results;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ izakaya_id: SHOP, source_hash: "h1" });
    expect(decodeVector(rows[0]!.vector)).toHaveLength(OJI_EMBEDDING_DIMENSIONS);
    expect(rows[0]!.scale).toBeGreaterThan(0);
    // ハッシュが変われば書き換える
    await upsertShopEmbeddingStatement(env.DB, { izakayaId: SHOP, hash: "h2", values, now: NOW }).run();
    expect((await env.DB.prepare(`SELECT source_hash FROM oji_shop_embeddings`).first<{ source_hash: string }>())!.source_hash).toBe("h2");
  });

  it("無い店には書かない", async () => {
    await upsertShopEmbeddingStatement(env.DB, { izakayaId: 999_999, hash: "h", values: syntheticEmbedding("x"), now: NOW }).run();
    expect(await count("oji_shop_embeddings")).toBe(0);
  });

  it("クチコミのベクトルは、クチコミがあれば店の番号ごと書き、無ければ何もしない", async () => {
    await insertReview(5001, SHOP, USER, "安くてうまい");
    await env.DB.batch([
      upsertReviewEmbeddingStatement(env.DB, { reviewId: 5001, hash: "r1", values: syntheticEmbedding("a"), now: NOW }),
      upsertReviewEmbeddingStatement(env.DB, { reviewId: 5001, hash: "r1", values: syntheticEmbedding("a"), now: NOW }),
      upsertReviewEmbeddingStatement(env.DB, { reviewId: 5999, hash: "r9", values: syntheticEmbedding("b"), now: NOW }),
    ]);
    const rows = (await env.DB.prepare(`SELECT review_id, izakaya_id FROM oji_review_embeddings`).all()).results;
    expect(rows).toEqual([{ review_id: 5001, izakaya_id: SHOP }]);
  });

  it("版の番号は 0 から始まり、上げる文で1つずつ上がる", async () => {
    expect(await version()).toBe(0);
    await env.DB.batch([bumpEmbeddingVersionStatement(env.DB, NOW), bumpEmbeddingVersionStatement(env.DB, NOW)]);
    expect(await version()).toBe(2);
  });
});

describe("loadEmbeddingRows", () => {
  it("版が同じならメモリの値を使い回し、版が変われば読み直す", async () => {
    await upsertShopEmbeddingStatement(env.DB, { izakayaId: SHOP, hash: "h", values: syntheticEmbedding("1"), now: NOW }).run();
    const first = await loadEmbeddingRows(env.DB, 0);
    expect(first).toHaveLength(1);
    await upsertShopEmbeddingStatement(env.DB, { izakayaId: OTHER_SHOP, hash: "h", values: syntheticEmbedding("2"), now: NOW }).run();
    expect(await loadEmbeddingRows(env.DB, 0)).toBe(first);
    const second = await loadEmbeddingRows(env.DB, 1);
    expect(second.map((row) => row.izakayaId).sort()).toEqual([SHOP, OTHER_SHOP].sort());
  });

  it("店とクチコミの行を、種類と番号つきで返す。読み解けない行は捨てる", async () => {
    await insertReview(5001, SHOP, USER, "本文");
    await env.DB.batch([
      upsertShopEmbeddingStatement(env.DB, { izakayaId: SHOP, hash: "h", values: syntheticEmbedding("1"), now: NOW }),
      upsertReviewEmbeddingStatement(env.DB, { reviewId: 5001, hash: "h", values: syntheticEmbedding("2"), now: NOW }),
      env.DB.prepare(`INSERT INTO oji_shop_embeddings (izakaya_id, source_hash, vector, scale, created_at) VALUES (?1, 'h', 'broken', 1, ?2)`).bind(OTHER_SHOP, NOW.toISOString()),
    ]);
    const rows = await loadEmbeddingRows(env.DB, 7);
    expect(rows.map((row) => [row.kind, row.izakayaId, row.reviewId])).toEqual([
      ["shop", SHOP, null],
      ["review", SHOP, 5001],
    ]);
  });
});

describe("readEmbeddingSources", () => {
  it("全店（タグつき）・全クチコミ（店名つき）・今のハッシュを読む", async () => {
    await insertReview(5001, SHOP, USER, "本文");
    await upsertShopEmbeddingStatement(env.DB, { izakayaId: SHOP, hash: "hs", values: syntheticEmbedding("1"), now: NOW }).run();
    const sources = await readEmbeddingSources(env.DB);
    expect(sources.shops.length).toBe(SYNTHETIC_SEED_EXTRAS.length);
    expect(sources.reviews).toEqual([expect.objectContaining({ id: 5001, izakayaId: SHOP, body: "本文" })]);
    expect(sources.reviews[0]!.shopName.length).toBeGreaterThan(0);
    expect(sources.shopHashes.get(SHOP)).toBe("hs");
    expect(sources.reviewHashes.size).toBe(0);
  });
});

describe("removeOwnReview（ベクトル → 版 → クチコミの batch()）", () => {
  it("本人のクチコミを消すと、ベクトルも消え、版が上がる", async () => {
    await insertReview(5001, SHOP, USER, "本文");
    await upsertReviewEmbeddingStatement(env.DB, { reviewId: 5001, hash: "h", values: syntheticEmbedding("1"), now: NOW }).run();
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: 5001, now: NOW })).toBe("removed");
    expect(await count("izakaya_reviews")).toBe(0);
    expect(await count("oji_review_embeddings")).toBe(0);
    expect(await version()).toBe(1);
  });

  it("ほかの人のクチコミでは何も消えない", async () => {
    await insertReview(5001, SHOP, USER, "本文");
    await upsertReviewEmbeddingStatement(env.DB, { reviewId: 5001, hash: "h", values: syntheticEmbedding("1"), now: NOW }).run();
    expect(await removeOwnReview(env.DB, { userId: OTHER_USER, reviewId: 5001, now: NOW })).toBe("not_found");
    expect(await count("izakaya_reviews")).toBe(1);
    expect(await count("oji_review_embeddings")).toBe(1);
  });

  it("途中の文が失敗すると全部戻る（版の行が無いと UPDATE は通るので、クチコミの行を消せない形にして確かめる）", async () => {
    await insertReview(5001, SHOP, USER, "本文");
    await upsertReviewEmbeddingStatement(env.DB, { reviewId: 5001, hash: "h", values: syntheticEmbedding("1"), now: NOW }).run();
    // クチコミを参照する行を別に作り、クチコミを消す文を参照の壊れで失敗させる（ベクトルの行は1つ目の文で消えるが、全部戻るはず）
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS test_review_refs (review_id INTEGER NOT NULL REFERENCES izakaya_reviews(id))`).run();
    await env.DB.prepare(`INSERT INTO test_review_refs (review_id) VALUES (5001)`).run();
    try {
      await expect(removeOwnReview(env.DB, { userId: USER, reviewId: 5001, now: NOW })).rejects.toThrow();
      expect(await count("izakaya_reviews")).toBe(1);
      expect(await count("oji_review_embeddings")).toBe(1);
      expect(await version()).toBe(0);
    } finally {
      await env.DB.prepare(`DROP TABLE test_review_refs`).run();
    }
  });
});
