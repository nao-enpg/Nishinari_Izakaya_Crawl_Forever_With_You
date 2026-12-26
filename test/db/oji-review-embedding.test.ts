// クチコミを書いた後のベクトル作り（app/lib/oji/review-embedding.server.ts の embedNewReview。specs/025-oji-rag の research.md R-05、
// data-model の 3、spec FR-020、tasks.md T037）。ローカルの D1（合成データ）と、差し替えた fetch（Gemini には出さない）で確かめる。
// 書く口がこれを waitUntil に渡すこと（応答は待たせない）は、口のテスト（test/izakaya-reviews-route.test.ts）が今のまま通ることで確かめる。
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { reviewSourceText, sourceHash } from "../../app/lib/oji/embedding-codec";
import { embedNewReview } from "../../app/lib/oji/review-embedding.server";
import { syntheticEmbedding } from "../../app/lib/oji/synthetic-embedding";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const NOW = new Date("2026-12-27T03:00:00.000Z");
const KEY = "synthetic-key";
const SHOP = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null)[0]!.izakayaId;
const TABLES = ["oji_review_embeddings", "oji_shop_embeddings", "izakaya_reviews", "izakaya_checkins", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta"];

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
  await env.DB.prepare(`UPDATE oji_embedding_state SET version = 0 WHERE id = 1`).run();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await env.DB.batch(["oji_review_embeddings", "izakaya_reviews"].map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
});

async function insertReview(body = "合成のクチコミです。静かに呑める。"): Promise<number> {
  const row = await env.DB.prepare(
    `INSERT INTO izakaya_reviews (izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) ` +
      `VALUES (?1, 1, ?2, 'anonymous', NULL, ?3, '2026-12-27', ?4, ?4) RETURNING id`,
  )
    .bind(SHOP, crypto.randomUUID(), body, toDbDateTime(NOW))
    .first<{ id: number }>();
  return row!.id;
}

/** batchEmbedContents の差し替え（送られた文ごとに合成の値。before があれば返す前に呼ぶ） */
function stubEmbedding(options: { status?: number; before?: () => Promise<void> } = {}) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(String(input));
    await options.before?.();
    if (options.status !== undefined) return new Response("合成の失敗", { status: options.status });
    const texts = (JSON.parse(String(init?.body)) as { requests: { content: { parts: { text: string }[] } }[] }).requests.map((r) => r.content.parts[0]!.text);
    return Response.json({ embeddings: texts.map((text) => ({ values: syntheticEmbedding(text) })) });
  });
  return calls;
}

const version = async () => (await env.DB.prepare(`SELECT version FROM oji_embedding_state WHERE id = 1`).first<{ version: number }>())!.version;
const embeddingRows = async () =>
  (await env.DB.prepare(`SELECT review_id, izakaya_id, source_hash FROM oji_review_embeddings ORDER BY review_id`).all<Record<string, unknown>>()).results;

describe("embedNewReview", () => {
  it("書いたクチコミのベクトルを、店の番号と元の文のハッシュつきで作り、版を上げる", async () => {
    const reviewId = await insertReview();
    const calls = stubEmbedding();
    expect(await embedNewReview({ db: env.DB, apiKey: KEY, reviewId, now: NOW })).toBe(true);
    expect(calls).toHaveLength(1);
    const shopName = (await env.DB.prepare(`SELECT name FROM izakayas WHERE id = ?1`).bind(SHOP).first<{ name: string }>())!.name;
    expect(await embeddingRows()).toEqual([
      { review_id: reviewId, izakaya_id: SHOP, source_hash: await sourceHash(reviewSourceText(shopName, "合成のクチコミです。静かに呑める。")) },
    ]);
    expect(await version()).toBe(1);
  });

  it("埋め込みを待つ間に消されたら、行を作らない", async () => {
    const reviewId = await insertReview();
    stubEmbedding({ before: () => env.DB.prepare(`DELETE FROM izakaya_reviews WHERE id = ?1`).bind(reviewId).run().then(() => undefined) });
    expect(await embedNewReview({ db: env.DB, apiKey: KEY, reviewId, now: NOW })).toBe(false);
    expect(await embeddingRows()).toEqual([]);
  });

  it("Gemini の失敗では行を作らず、例外を投げない", async () => {
    const reviewId = await insertReview();
    stubEmbedding({ status: 500 });
    expect(await embedNewReview({ db: env.DB, apiKey: KEY, reviewId, now: NOW })).toBe(false);
    expect(await embeddingRows()).toEqual([]);
    expect(await version()).toBe(0);
  });

  it("キーが無いときは呼ばずに終える", async () => {
    const reviewId = await insertReview();
    const calls = stubEmbedding();
    expect(await embedNewReview({ db: env.DB, apiKey: undefined, reviewId, now: NOW })).toBe(false);
    expect(calls).toEqual([]);
  });

  it("無いクチコミの番号では呼ばない", async () => {
    const calls = stubEmbedding();
    expect(await embedNewReview({ db: env.DB, apiKey: KEY, reviewId: 999_999, now: NOW })).toBe(false);
    expect(calls).toEqual([]);
  });

  it("D1 が失敗しても例外を投げない", async () => {
    const failing = { prepare: () => ({ bind: () => ({ first: async () => { throw new Error("合成の D1 の失敗"); } }) }) } as unknown as D1Database;
    expect(await embedNewReview({ db: failing, apiKey: KEY, reviewId: 1, now: NOW })).toBe(false);
  });
});
