// クチコミの文の結合テスト（app/lib/reviews.server.ts。specs/023-izakaya-reviews の data-model.md の 1・3・7、research.md R-03・R-05・R-06・R-14、
// S-03 の D、FR-009・FR-014・FR-015・FR-016・FR-019、tasks.md T003）。ローカルの D1（マイグレーション 0005 まで。合成データ。モックにしない）で確かめる。
// 合成データは scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET（ユーザー 1〜3、載せている店・非表示の店・place_id の無い店）。
// クチコミの行は、このファイルの中で createReview か直接の INSERT で作る（合成データのクチコミには頼らない）。
import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { toDbDateTime } from "../../app/lib/db-datetime";
import { createReview, removeOwnReview, reviewListStatements } from "../../app/lib/reviews.server";
import { REVIEW_DAILY_LIMIT, REVIEW_LIST_MAX } from "../../app/lib/reviews/rules";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
/** 日本時間 2026-12-16 の昼 */
const NOW = new Date("2026-12-16T03:00:00.000Z");
const DAY = "2026-12-16";
const PREVIOUS_DAY = "2026-12-15";

const TABLES = [
  "izakaya_reviews",
  "sessions",
  "favorites",
  "plan_items",
  "izakaya_tags",
  "plans",
  "users",
  "izakayas",
  "tags",
  "db_meta",
  "sqlite_sequence",
];

const LISTED = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null).map((e) => e.izakayaId);
const SHOP = LISTED[0]!;
const OTHER_SHOP = LISTED[1]!;
const HIDDEN_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.hidden && e.placeId !== null)!.izakayaId;
const NO_PLACE_SHOP = SYNTHETIC_SEED_EXTRAS.find((e) => e.placeId === null)!.izakayaId;
const MISSING_SHOP = 999_999;

/** 合成のユーザー（合成データの 1〜3）。名前は合成データのまま */
const USER = 1;
const OTHER_USER = 2;
const THIRD_USER = 3;

let uuidCounter = 0;
/** 合成の request_id（小文字の UUID の形） */
function newRequestId(): string {
  uuidCounter += 1;
  return `00000000-0000-4000-8000-${uuidCounter.toString(16).padStart(12, "0")}`;
}

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
  // 合成データのクチコミ（あれば）は消し、このファイルの行だけで確かめる
  await env.DB.prepare(`DELETE FROM izakaya_reviews`).run();
});

afterAll(async () => {
  // ほかのファイルのテストが users・izakayas を消せるように、クチコミの行を残さない
  await env.DB.prepare(`DELETE FROM izakaya_reviews`).run();
});

type ReviewRow = {
  id: number;
  izakaya_id: number;
  user_id: number;
  request_id: string;
  display: string;
  display_name: string | null;
  body: string;
  day_jst: string;
  created_at: string;
  updated_at: string;
};

async function reviewRows(): Promise<ReviewRow[]> {
  return (await env.DB.prepare(`SELECT * FROM izakaya_reviews ORDER BY id`).all<ReviewRow>()).results;
}

async function reviewsSeq(): Promise<number | null> {
  const row = await env.DB.prepare(`SELECT seq FROM sqlite_sequence WHERE name = 'izakaya_reviews'`).first<{ seq: number }>();
  return row?.seq ?? null;
}

/** クチコミの行を直接入れる（一覧・上限の準備）。作った行の番号を返す */
async function insertReviews(
  n: number,
  options: { userId?: number; izakayaId?: number; day?: string; display?: "named" | "anonymous"; displayName?: string | null } = {},
): Promise<number[]> {
  if (n === 0) return [];
  const display = options.display ?? "anonymous";
  const statements = Array.from({ length: n }, (_, i) =>
    env.DB.prepare(
      `INSERT INTO izakaya_reviews (izakaya_id, user_id, request_id, display, display_name, body, day_jst, created_at, updated_at) ` +
        `VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8) RETURNING id`,
    ).bind(
      options.izakayaId ?? SHOP,
      options.userId ?? USER,
      newRequestId(),
      display,
      display === "named" ? (options.displayName ?? "合成の名前") : null,
      `合成のクチコミ${i + 1}`,
      options.day ?? DAY,
      toDbDateTime(NOW),
    ),
  );
  const ids: number[] = [];
  // D1 の batch は大きすぎないように分ける
  for (let i = 0; i < statements.length; i += 50) {
    const results = await env.DB.batch<{ id: number }>(statements.slice(i, i + 50));
    for (const result of results) ids.push(result.results[0]!.id);
  }
  return ids;
}

function write(overrides: Partial<Parameters<typeof createReview>[1]> = {}) {
  return createReview(env.DB, {
    userId: USER,
    izakayaId: SHOP,
    requestId: newRequestId(),
    display: "anonymous",
    body: "合成のクチコミです。",
    now: NOW,
    ...overrides,
  });
}

type ListRow = { mine_id: number | null; display: string; display_name: string | null; body: string; day_jst: string };

/** 一覧と件数の2文を流す */
async function readList(izakayaId: number, viewerId: number): Promise<{ total: number; rows: ListRow[] }> {
  const [countStatement, listStatement] = reviewListStatements(env.DB, izakayaId, viewerId);
  const [countResult, listResult] = await env.DB.batch([countStatement, listStatement]);
  return { total: (countResult!.results[0] as { total: number }).total, rows: listResult!.results as ListRow[] };
}

/** prepare() に渡った文を記録する D1 の包み（中身は本物のローカルの D1） */
function recordingDb() {
  const queries: string[] = [];
  const db = {
    prepare: (query: string) => {
      queries.push(query);
      return env.DB.prepare(query);
    },
    batch: <T>(statements: D1PreparedStatement[]) => env.DB.batch<T>(statements),
  };
  return { db, queries };
}

describe("一覧と件数（data-model.md の 3.1）", () => {
  it("新しい順（番号の大きい順）で、50 件まで。件数は 50 件を超えても実際の数", async () => {
    const ids = await insertReviews(REVIEW_LIST_MAX + 3);
    const { total, rows } = await readList(SHOP, 0);
    expect(total).toBe(REVIEW_LIST_MAX + 3);
    expect(rows).toHaveLength(REVIEW_LIST_MAX);
    // 新しい順: 最後に入れた行が先頭、古い 3 件は入らない
    expect(rows[0]!.body).toBe(`合成のクチコミ${REVIEW_LIST_MAX + 3}`);
    expect(rows.at(-1)!.body).toBe("合成のクチコミ4");
    expect(ids).toHaveLength(REVIEW_LIST_MAX + 3);
  });

  it("ほかの店の行は入らない。クチコミの無い店は 0 件", async () => {
    await insertReviews(2, { izakayaId: SHOP });
    await insertReviews(3, { izakayaId: OTHER_SHOP });
    expect((await readList(SHOP, 0)).total).toBe(2);
    expect((await readList(OTHER_SHOP, 0)).rows).toHaveLength(3);
    const empty = await readList(LISTED[2]!, 0);
    expect(empty).toEqual({ total: 0, rows: [] });
  });

  it("見ている人の行だけ mine_id が番号で、ほかは NULL", async () => {
    const [mine] = await insertReviews(1, { userId: USER });
    await insertReviews(2, { userId: OTHER_USER });
    const { rows } = await readList(SHOP, USER);
    expect(rows.map((r) => r.mine_id)).toEqual([null, null, mine]);
  });

  it("ログインしていない（0）ときは、どの行も mine_id が NULL", async () => {
    await insertReviews(1, { userId: USER });
    await insertReviews(1, { userId: OTHER_USER });
    const { rows } = await readList(SHOP, 0);
    expect(rows.map((r) => r.mine_id)).toEqual([null, null]);
  });

  it("選んだ列は mine_id・display・display_name・body・day_jst だけ（user_id・created_at・request_id・番号を選ばない）", async () => {
    await insertReviews(1, { userId: USER, display: "named", displayName: "合成の名前" });
    await insertReviews(1, { userId: OTHER_USER });
    const { rows } = await readList(SHOP, USER);
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(["body", "day_jst", "display", "display_name", "mine_id"]);
    expect(rows[1]).toEqual({ mine_id: expect.any(Number), display: "named", display_name: "合成の名前", body: "合成のクチコミ1", day_jst: DAY });
  });

  it("件数の文と一覧の文は、izakaya_reviews_izakaya_id_id_idx を使う（EXPLAIN QUERY PLAN）", async () => {
    const { db, queries } = recordingDb();
    reviewListStatements(db, SHOP, USER);
    expect(queries).toHaveLength(2);
    const binds = [[SHOP], [SHOP, USER, REVIEW_LIST_MAX]] as const;
    for (const [index, query] of queries.entries()) {
      const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN ${query}`)
        .bind(...binds[index]!)
        .all<{ detail: string }>();
      const details = plan.results.map((r) => r.detail).join("\n");
      expect(details).toContain("izakaya_reviews_izakaya_id_id_idx");
      // 一覧は索引の順に読み、並べ替えの一時の B 木を作らない
      expect(details).not.toContain("TEMP B-TREE");
    }
  });

  it("値は文に埋め込まない（prepare に渡る文に番号が入らない）", async () => {
    const { db, queries } = recordingDb();
    reviewListStatements(db, 123456, 654321);
    for (const query of queries) {
      expect(query).not.toContain("123456");
      expect(query).not.toContain("654321");
      expect(query).toContain("?");
    }
  });
});

describe("書く（data-model.md の 3.2。createReview）", () => {
  it("行の値: 名前で出すときは投稿したときの users.name、request_id・本文・日本時間の日付・日時", async () => {
    const requestId = newRequestId();
    expect(await write({ requestId, display: "named", body: "うまい\n安い" })).toBe("created");
    const [row] = await reviewRows();
    expect(row).toEqual({
      id: expect.any(Number),
      izakaya_id: SHOP,
      user_id: USER,
      request_id: requestId,
      display: "named",
      display_name: "合成ユーザー1",
      body: "うまい\n安い",
      day_jst: DAY,
      created_at: toDbDateTime(NOW),
      updated_at: toDbDateTime(NOW),
    });
  });

  it("匿名のときは display_name が NULL", async () => {
    expect(await write({ display: "anonymous" })).toBe("created");
    const [row] = await reviewRows();
    expect(row!.display).toBe("anonymous");
    expect(row!.display_name).toBeNull();
  });

  it("後で users.name を変えても、行の名前は変わらない（FR-015）", async () => {
    await write({ display: "named" });
    await env.DB.prepare(`UPDATE users SET name = ? WHERE id = ?`).bind("合成の新しい名前", USER).run();
    expect((await reviewRows())[0]!.display_name).toBe("合成ユーザー1");
    // 変えた後に書いた行は、新しい名前
    await write({ display: "named" });
    expect((await reviewRows())[1]!.display_name).toBe("合成の新しい名前");
  });

  it("日本時間の日付は、UTC の 15 時で次の日になる", async () => {
    await write({ now: new Date("2026-12-16T14:59:59.999Z") });
    await write({ now: new Date("2026-12-16T15:00:00.000Z") });
    expect((await reviewRows()).map((r) => r.day_jst)).toEqual(["2026-12-16", "2026-12-17"]);
  });

  it.each([
    ["非表示の店", HIDDEN_SHOP],
    ["place_id の無い店", NO_PLACE_SHOP],
    ["無い店", MISSING_SHOP],
  ])("%s は行を作らず not_found", async (_label, izakayaId) => {
    expect(await write({ izakayaId })).toBe("not_found");
    expect(await reviewRows()).toEqual([]);
  });

  it("同じ人の同じ request_id の2回目は行を作らず duplicate。番号の記録も進めない", async () => {
    const requestId = newRequestId();
    expect(await write({ requestId })).toBe("created");
    const firstId = (await reviewRows())[0]!.id;
    expect(await write({ requestId, body: "直した本文" })).toBe("duplicate");
    expect(await reviewRows()).toHaveLength(1);
    expect((await reviewRows())[0]!.body).toBe("合成のクチコミです。");
    expect(await reviewsSeq()).toBe(firstId);
    // 別の request_id で作った行の番号は1つだけ進む
    expect(await write()).toBe("created");
    expect((await reviewRows())[1]!.id).toBe(firstId + 1);
  });

  it("同じ request_id で違う店は conflict（作らない）", async () => {
    const requestId = newRequestId();
    await write({ requestId, izakayaId: SHOP });
    expect(await write({ requestId, izakayaId: OTHER_SHOP })).toBe("conflict");
    expect(await reviewRows()).toHaveLength(1);
  });

  it("1回目の行を消した後に同じ request_id で送ると、新しい行として作れる", async () => {
    const requestId = newRequestId();
    await write({ requestId });
    const firstId = (await reviewRows())[0]!.id;
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: firstId, now: NOW })).toBe("removed");
    expect(await write({ requestId })).toBe("created");
    const rows = await reviewRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(firstId + 1);
  });

  it("ほかの人の同じ request_id は、別の行として作れる", async () => {
    const requestId = newRequestId();
    expect(await write({ requestId, userId: USER })).toBe("created");
    expect(await write({ requestId, userId: OTHER_USER })).toBe("created");
    expect((await reviewRows()).map((r) => r.user_id)).toEqual([USER, OTHER_USER]);
  });

  it("その日に残っている行が 9 件なら 10 件目を作れ、10 件あれば limited。店を問わず数える", async () => {
    await insertReviews(REVIEW_DAILY_LIMIT - 5, { izakayaId: SHOP });
    await insertReviews(4, { izakayaId: OTHER_SHOP });
    expect(await write({ izakayaId: LISTED[2]! })).toBe("created");
    expect(await write({ izakayaId: LISTED[3]! })).toBe("limited");
    expect(await write({ izakayaId: SHOP })).toBe("limited");
    expect((await reviewRows()).filter((r) => r.user_id === USER)).toHaveLength(REVIEW_DAILY_LIMIT);
  });

  it("上限のとき、番号の記録を進めない", async () => {
    await insertReviews(REVIEW_DAILY_LIMIT);
    const before = await reviewsSeq();
    expect(await write()).toBe("limited");
    expect(await reviewsSeq()).toBe(before);
  });

  it("そのうち1件を消すと（残っている行で数えるので）また作れる（S-03 の D）", async () => {
    const ids = await insertReviews(REVIEW_DAILY_LIMIT);
    expect(await write()).toBe("limited");
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: ids[3]!, now: NOW })).toBe("removed");
    expect(await write()).toBe("created");
    expect(await write()).toBe("limited");
  });

  it("前の日（day_jst が違う）の行と、ほかの人の行は数えない", async () => {
    await insertReviews(REVIEW_DAILY_LIMIT, { day: PREVIOUS_DAY });
    await insertReviews(REVIEW_DAILY_LIMIT, { userId: OTHER_USER });
    await insertReviews(REVIEW_DAILY_LIMIT - 1);
    expect(await write()).toBe("created");
    expect(await write()).toBe("limited");
    // ほかの人（その日 0 件）は作れる
    expect(await write({ userId: THIRD_USER })).toBe("created");
  });

  it("日本時間の日が替われば、また作れる", async () => {
    await insertReviews(REVIEW_DAILY_LIMIT, { day: DAY });
    expect(await write({ now: new Date("2026-12-16T14:59:59.999Z") })).toBe("limited");
    expect(await write({ now: new Date("2026-12-16T15:00:00.000Z") })).toBe("created");
  });

  it("上限でも、載せていない店なら not_found（理由は店が先）", async () => {
    await insertReviews(REVIEW_DAILY_LIMIT);
    expect(await write({ izakayaId: HIDDEN_SHOP })).toBe("not_found");
  });

  it("二重送信は、上限に達していても duplicate（1回目と同じ成功。数え直さない）", async () => {
    const requestId = newRequestId();
    await insertReviews(REVIEW_DAILY_LIMIT - 1);
    expect(await write({ requestId })).toBe("created");
    expect(await write({ requestId })).toBe("duplicate");
  });

  it("同時に届いた同じ request_id の2つは、1行だけ作る", async () => {
    const requestId = newRequestId();
    const results = await Promise.all([write({ requestId }), write({ requestId })]);
    expect([...results].sort()).toEqual(["created", "duplicate"]);
    expect(await reviewRows()).toHaveLength(1);
  });
});

describe("消す（data-model.md の 3.3。removeOwnReview）", () => {
  it("本人の行は行ごと無くなる（S-03 の D）", async () => {
    await write();
    const [row] = await reviewRows();
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: row!.id, now: NOW })).toBe("removed");
    expect(await reviewRows()).toEqual([]);
  });

  it("他人の行・無い番号・もう消した番号は、どれも not_found で、ほかの行は変わらない", async () => {
    const [mine] = await insertReviews(1, { userId: USER });
    const [others] = await insertReviews(1, { userId: OTHER_USER });
    const before = await reviewRows();
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: others!, now: NOW })).toBe("not_found");
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: 987_654, now: NOW })).toBe("not_found");
    expect(await reviewRows()).toEqual(before);
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: mine!, now: NOW })).toBe("removed");
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: mine!, now: NOW })).toBe("not_found");
    expect((await reviewRows()).map((r) => r.id)).toEqual([others]);
  });

  it("載せていない店の自分の行は消せる", async () => {
    const [hidden] = await insertReviews(1, { userId: USER, izakayaId: HIDDEN_SHOP });
    expect(await removeOwnReview(env.DB, { userId: USER, reviewId: hidden!, now: NOW })).toBe("removed");
    expect(await reviewRows()).toEqual([]);
  });

  it("消した後は、一覧と件数に出ない", async () => {
    const ids = await insertReviews(3, { userId: USER });
    await removeOwnReview(env.DB, { userId: USER, reviewId: ids[1]!, now: NOW });
    const { total, rows } = await readList(SHOP, USER);
    expect(total).toBe(2);
    expect(rows.map((r) => r.mine_id)).toEqual([ids[2], ids[0]]);
  });

  it("消した番号は使い直されない（次に作った行の番号が進む）", async () => {
    await write();
    const [row] = await reviewRows();
    await removeOwnReview(env.DB, { userId: USER, reviewId: row!.id, now: NOW });
    await write();
    expect((await reviewRows())[0]!.id).toBe(row!.id + 1);
  });
});

describe("列（FR-009・FR-019。SC-004）", () => {
  it("izakaya_reviews の列は 10 個で、メール・Google の ID・IP・セッション・Cookie・緯度経度に当たる列が無い", async () => {
    const columns = (await env.DB.prepare(`PRAGMA table_info('izakaya_reviews')`).all<{ name: string }>()).results.map((c) => c.name);
    expect(columns).toEqual([
      "id",
      "izakaya_id",
      "user_id",
      "request_id",
      "display",
      "display_name",
      "body",
      "day_jst",
      "created_at",
      "updated_at",
    ]);
    for (const column of columns) expect(column).not.toMatch(/mail|google|sub|ip_|^ip$|session|cookie|lat|lng|agent|removed/i);
  });
});
