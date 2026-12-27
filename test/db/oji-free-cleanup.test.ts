// 自由に聞くの文を消す定期処理の結合テスト（workers/oji-free-cleanup.ts。specs/025-oji-rag の research.md R-02・R-12、data-model の 4、
// spec FR-024、tasks.md T036）。ローカルの D1（合成データ）で確かめる。
import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { startConsultation } from "../../app/lib/oji/consultations.server";
import { recordFreeTurn, type OjiFreeSpend } from "../../app/lib/oji/free.server";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";
import { cleanupOjiFreeTexts } from "../../workers/oji-free-cleanup";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const START = new Date("2026-12-27T03:00:00.000Z");
const MINUTE = 60_000;
const LISTED = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null).map((e) => e.izakayaId);
const SPEND: OjiFreeSpend = { geminiCalls: 1, usage: { inputTokens: 10, outputTokens: 10 }, embedCalls: 1, embedChars: 4, mapsCalls: 0 };

const OJI_TABLES = ["oji_free_turns", "oji_recommendations", "oji_consultation_turns", "oji_consultations"];
const TABLES = [...OJI_TABLES, "oji_review_embeddings", "oji_shop_embeddings", "izakaya_reviews", "izakaya_checkins", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta"];

let counter = 0;
const newRequestId = () => `00000000-0000-4000-9000-${(++counter).toString(16).padStart(12, "0")}`;

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
});

afterAll(async () => {
  await env.DB.batch(OJI_TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
});

/** 自由に聞くの相談を1往復まで進める（すすめた店つき）。最後の往復の時刻は at */
async function freeConsultation(userId: number, at: Date): Promise<number> {
  const started = await startConsultation(env.DB, { userId, requestId: newRequestId(), locale: "ja", now: at, kind: "free" });
  if (started.kind !== "started") throw new Error(started.kind);
  const recorded = await recordFreeTurn(env.DB, {
    consultationId: started.consultationId,
    userId,
    turn: 1,
    question: "合成の質問",
    reply: "合成の答え",
    mapsUsed: false,
    picks: [{ id: LISTED[0]!, reason: "合成の理由" }],
    spend: SPEND,
    final: false,
    now: at,
  });
  expect(recorded).toBe(true);
  return started.consultationId;
}

type Row = Record<string, unknown>;
const textsOf = async (id: number) => ({
  consultation: (await env.DB.prepare(`SELECT texts_cleared_at FROM oji_consultations WHERE id = ?1`).bind(id).first<Row>())!,
  turns: (await env.DB.prepare(`SELECT question, reply FROM oji_free_turns WHERE consultation_id = ?1`).bind(id).all<Row>()).results,
  reasons: (await env.DB.prepare(`SELECT izakaya_id, reason FROM oji_recommendations WHERE consultation_id = ?1`).bind(id).all<Row>()).results,
});

function run(now: Date) {
  const lines: string[] = [];
  let tick = 0;
  return cleanupOjiFreeTexts({ db: env.DB, now, log: (line) => lines.push(line), clock: () => (tick += 5) }).then((result) => ({ result, lines }));
}

describe("cleanupOjiFreeTexts", () => {
  it("最後の往復から 61 分の相談の文だけを消し、59 分の相談は残す。番号と店は残る", async () => {
    const old = await freeConsultation(1, START);
    const fresh = await freeConsultation(2, new Date(START.getTime() + 2 * MINUTE));
    const { result, lines } = await run(new Date(START.getTime() + 61 * MINUTE));
    expect(result).toEqual({ ok: true, cleared: 1 });

    const cleared = await textsOf(old);
    expect(cleared.consultation.texts_cleared_at).not.toBeNull();
    expect(cleared.turns).toEqual([{ question: null, reply: null }]);
    expect(cleared.reasons).toEqual([{ izakaya_id: LISTED[0], reason: "" }]);

    const kept = await textsOf(fresh);
    expect(kept.consultation.texts_cleared_at).toBeNull();
    expect(kept.turns).toEqual([{ question: "合成の質問", reply: "合成の答え" }]);
    expect(kept.reasons).toEqual([{ izakaya_id: LISTED[0], reason: "合成の理由" }]);

    expect(lines).toEqual([JSON.stringify({ type: "scheduled", job: "oji-free-cleanup", ok: true, cleared: 1, ms: 5 })]);
  });

  it("消した相談は2度消さない（2回目は cleared 0）", async () => {
    await freeConsultation(1, START);
    const later = new Date(START.getTime() + 61 * MINUTE);
    expect((await run(later)).result).toEqual({ ok: true, cleared: 1 });
    expect((await run(new Date(later.getTime() + 60 * MINUTE))).result).toEqual({ ok: true, cleared: 0 });
  });

  it("3問の相談には触らない", async () => {
    const started = await startConsultation(env.DB, { userId: 3, requestId: newRequestId(), locale: "ja", now: START });
    if (started.kind !== "started") throw new Error(started.kind);
    await env.DB.prepare(`INSERT INTO oji_recommendations (consultation_id, izakaya_id, position, round, reason, created_at) VALUES (?1, ?2, 1, 0, '3問の理由', ?3)`)
      .bind(started.consultationId, LISTED[0], "2026-12-27T03:00:00.000+00:00")
      .run();
    expect((await run(new Date(START.getTime() + 3 * 60 * MINUTE))).result).toEqual({ ok: true, cleared: 0 });
    const row = await env.DB.prepare(`SELECT reason FROM oji_recommendations WHERE consultation_id = ?1`).bind(started.consultationId).first<Row>();
    expect(row!.reason).toBe("3問の理由");
  });

  it("D1 が失敗したら ok: false・cleared 0 の1行で終え、例外を投げない。エラーの文は出さない", async () => {
    const failing = {
      prepare: (sql: string) => env.DB.prepare(sql),
      batch: async () => {
        throw new Error("合成の D1 の失敗 SECRET");
      },
    } as unknown as D1Database;
    const lines: string[] = [];
    const result = await cleanupOjiFreeTexts({ db: failing, now: START, log: (line) => lines.push(line), clock: () => 0 });
    expect(result).toEqual({ ok: false, cleared: 0 });
    expect(lines).toEqual([JSON.stringify({ type: "scheduled", job: "oji-free-cleanup", ok: false, cleared: 0, ms: 0 })]);
  });

  it("3文の batch() の途中が失敗したら、全部戻る（消した印も入らない）", async () => {
    const id = await freeConsultation(1, START);
    const broken = {
      prepare: (sql: string) => env.DB.prepare(sql.startsWith("UPDATE oji_recommendations") ? sql.replace("oji_recommendations", "oji_no_such_table") : sql),
      batch: (statements: D1PreparedStatement[]) => env.DB.batch(statements),
    } as unknown as D1Database;
    const result = await cleanupOjiFreeTexts({ db: broken, now: new Date(START.getTime() + 61 * MINUTE), log: () => {}, clock: () => 0 });
    expect(result.ok).toBe(false);
    const after = await textsOf(id);
    expect(after.consultation.texts_cleared_at).toBeNull();
    expect(after.turns).toEqual([{ question: "合成の質問", reply: "合成の答え" }]);
  });
});
