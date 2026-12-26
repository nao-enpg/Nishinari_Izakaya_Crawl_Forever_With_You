// 検索用のベクトルを揃える定期処理の結合テスト（workers/oji-embeddings-sync.ts。specs/025-oji-rag の research.md R-05・R-12・S-06、
// tasks.md T008）。ローカルの D1（合成データ）で、埋め込みは fetch の差し替え（想定の宛先のほかは失敗にする）。
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OJI_EMBEDDING_DIMENSIONS } from "../../app/lib/oji/embedding-codec";
import { planEmbeddingWork } from "../../app/lib/oji/embedding-codec";
import { embeddingVersionStatement, readEmbeddingSources, readVersion } from "../../app/lib/oji/embeddings.server";
import { syntheticEmbedding } from "../../app/lib/oji/synthetic-embedding";
import { buildSeedStatements, syntheticEmbeddingStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_REVIEWS, SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";
import { syncOjiEmbeddings } from "../../workers/oji-embeddings-sync";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const NOW = new Date("2026-12-27T03:00:00.000Z");
const FAKE_KEY = "test-gemini-key";
const BATCH_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:batchEmbedContents";
const SHOP_COUNT = SYNTHETIC_SEED_EXTRAS.length;
const USER = 1;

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

let calls: string[][] = [];

/** batchEmbedContents の差し替え。送られた文ごとに合成の値を返す。fail が true なら 500 */
function stubEmbeddings(options: { fail?: boolean } = {}): void {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== BATCH_URL) throw new Error(`想定していない宛先: ${url}`);
    const body = JSON.parse(String(init?.body)) as { requests: { content: { parts: { text: string }[] } }[] };
    const texts = body.requests.map((request) => request.content.parts[0]!.text);
    calls.push(texts);
    if (options.fail === true) return new Response("no", { status: 500 });
    return Response.json({ embeddings: texts.map((text) => ({ values: syntheticEmbedding(text) })) });
  });
}

async function insertReview(id: number, izakayaId: number, body: string): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO izakaya_reviews (id, izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) ` +
      `VALUES (?1, ?2, ?3, ?4, 'anonymous', NULL, ?5, '2026-12-27', ?6, ?6)`,
  )
    .bind(id, izakayaId, USER, `00000000-0000-4000-8000-${id.toString(16).padStart(12, "0")}`, body, NOW.toISOString())
    .run();
}

async function count(table: string): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
}
async function version(): Promise<number> {
  return readVersion(await embeddingVersionStatement(env.DB).all());
}

let logs: string[] = [];
const log = (line: string) => logs.push(line);

beforeEach(async () => {
  logs = [];
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
  await env.DB.prepare(`UPDATE oji_embedding_state SET version = 0 WHERE id = 1`).run();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await env.DB.batch(["oji_review_embeddings", "oji_shop_embeddings", "izakaya_reviews"].map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
});

describe("syncOjiEmbeddings", () => {
  it("無い店とクチコミを作り、版を上げる（店 → クチコミの順）", async () => {
    await insertReview(5001, SYNTHETIC_SEED_EXTRAS[0]!.izakayaId, "安くてうまい");
    stubEmbeddings();
    const result = await syncOjiEmbeddings({ db: env.DB, apiKey: FAKE_KEY, now: NOW, log, batchSize: 100 });
    expect(result).toEqual({ ok: true, created: SHOP_COUNT + 1, deleted: 0, remaining: 0 });
    expect(await count("oji_shop_embeddings")).toBe(SHOP_COUNT);
    expect(await count("oji_review_embeddings")).toBe(1);
    expect(await version()).toBe(1);
    expect(calls[0]!.at(-1)).toMatch(/^title: .+ \| text: 安くてうまい$/);
  });

  it("1回に batchSize 件まで。残りは次の回", async () => {
    stubEmbeddings();
    const first = await syncOjiEmbeddings({ db: env.DB, apiKey: FAKE_KEY, now: NOW, log, batchSize: 3 });
    expect(first).toEqual({ ok: true, created: 3, deleted: 0, remaining: SHOP_COUNT - 3 });
    expect(calls[0]).toHaveLength(3);
    await syncOjiEmbeddings({ db: env.DB, apiKey: FAKE_KEY, now: NOW, log, batchSize: 3 });
    expect(await count("oji_shop_embeddings")).toBe(6);
  });

  it("変わりが無ければ埋め込みを呼ばず、版も上げない", async () => {
    stubEmbeddings();
    await syncOjiEmbeddings({ db: env.DB, apiKey: FAKE_KEY, now: NOW, log, batchSize: 100 });
    calls = [];
    const result = await syncOjiEmbeddings({ db: env.DB, apiKey: FAKE_KEY, now: NOW, log, batchSize: 100 });
    expect(result).toEqual({ ok: true, created: 0, deleted: 0, remaining: 0 });
    expect(calls).toHaveLength(0);
    expect(await version()).toBe(1);
  });

  it("店の紹介が変わったら、その店だけ作り直す", async () => {
    stubEmbeddings();
    await syncOjiEmbeddings({ db: env.DB, apiKey: FAKE_KEY, now: NOW, log, batchSize: 100 });
    const shop = SYNTHETIC_SEED_EXTRAS[1]!.izakayaId;
    await env.DB.prepare(`UPDATE izakayas SET description = '紹介を書き換えた' WHERE id = ?1`).bind(shop).run();
    calls = [];
    const result = await syncOjiEmbeddings({ db: env.DB, apiKey: FAKE_KEY, now: NOW, log, batchSize: 100 });
    expect(result.created).toBe(1);
    expect(calls[0]![0]).toContain("紹介を書き換えた");
  });

  it("元のクチコミが無いベクトルの行を挙げる（参照があるので D1 では起きにくい消し損ねの受け皿）", async () => {
    const plan = await planEmbeddingWork({ ...(await readEmbeddingSources(env.DB)), reviewHashes: new Map([[5001, "h"]]) });
    expect(plan.orphanReviewIds).toEqual([5001]);
  });

  it("埋め込みが失敗しても例外を外に出さず、1行のログ（番号と本文を出さない）", async () => {
    await insertReview(5001, SYNTHETIC_SEED_EXTRAS[0]!.izakayaId, "ひみつの本文");
    stubEmbeddings({ fail: true });
    const result = await syncOjiEmbeddings({ db: env.DB, apiKey: FAKE_KEY, now: NOW, log, batchSize: 100 });
    expect(result).toEqual({ ok: false, created: 0, deleted: 0, remaining: SHOP_COUNT + 1 });
    expect(logs).toHaveLength(1);
    const line = JSON.parse(logs[0]!) as Record<string, unknown>;
    expect(line).toMatchObject({ type: "scheduled", job: "oji-embeddings", ok: false, reason: "failed" });
    expect(Object.keys(line).sort()).toEqual(["created", "deleted", "job", "ms", "ok", "reason", "remaining", "type"]);
    expect(logs[0]).not.toContain("ひみつ");
    expect(logs[0]).not.toContain("5001");
    expect(await version()).toBe(0);
  });

  it("キーが無ければ resting で何も書かない", async () => {
    stubEmbeddings();
    const result = await syncOjiEmbeddings({ db: env.DB, apiKey: undefined, now: NOW, log });
    expect(result.ok).toBe(false);
    expect(JSON.parse(logs[0]!)).toMatchObject({ reason: "resting" });
    expect(calls).toHaveLength(0);
    expect(await count("oji_shop_embeddings")).toBe(0);
  });

  it("店 250・クチコミ 1,000 のハッシュの計算と 20 件の縮めは軽い（目安）", async () => {
    const shops = Array.from({ length: 250 }, (_, i) => ({ id: i + 1, name: `合成の店${i}`, description: "合成の紹介".repeat(10), tags: ["立ち呑み", "串カツ"] }));
    const reviews = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, izakayaId: (i % 250) + 1, shopName: `合成の店${i % 250}`, body: "合成のクチコミ".repeat(20) }));
    const started = Date.now();
    const plan = await planEmbeddingWork({ shops, reviews, shopHashes: new Map(), reviewHashes: new Map() });
    expect(plan.items).toHaveLength(1250);
    const vectors = plan.items.slice(0, 20).map((item) => syntheticEmbedding(item.text));
    expect(vectors[0]).toHaveLength(OJI_EMBEDDING_DIMENSIONS);
    // workerd の時計は I/O の間しか進まないので、値は目安（大きく超えたら気づくように緩く置く）
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe("合成データのベクトル（scripts/seed/seed-sql.ts の syntheticEmbeddingStatements。tasks.md T016a）", () => {
  it("全店と合成のクチコミにベクトルが入り、版が上がり、定期処理が作り直すものが無い", async () => {
    const statements = [...syntheticReviewStatements(), ...(await syntheticEmbeddingStatements(NOW))];
    await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));
    expect(await count("oji_shop_embeddings")).toBe(SHOP_COUNT);
    expect(await count("oji_review_embeddings")).toBe(SYNTHETIC_REVIEWS.length);
    expect(await version()).toBe(1);
    const plan = await planEmbeddingWork(await readEmbeddingSources(env.DB));
    expect(plan).toEqual({ items: [], orphanReviewIds: [] });
    // 2回流しても同じ行
    await env.DB.batch((await syntheticEmbeddingStatements(NOW)).map((statement) => env.DB.prepare(statement)));
    expect(await count("oji_shop_embeddings")).toBe(SHOP_COUNT);
  });
});
