// 自由に聞くの D1 の文の結合テスト（app/lib/oji/free.server.ts・consultations.server.ts の startConsultation。specs/025-oji-rag の
// data-model の 2〜4、research.md R-01・R-02・R-04、spec FR-006〜FR-008・FR-024、tasks.md T020）。ローカルの D1（合成データ）で確かめる。
import { env } from "cloudflare:workers";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { startConsultation } from "../../app/lib/oji/consultations.server";
import {
  claimFreeTurn,
  clearExpiredConsultation,
  clearExpiredFreeTexts,
  failFreeConsultation,
  readFreeConsultation,
  recordFreeTurn,
  releaseFreeTurn,
  type OjiFreeSpend,
} from "../../app/lib/oji/free.server";
import { OJI_FREE_GEMINI_CALLS_MAX, OJI_USER_DAILY_LIMIT } from "../../app/lib/oji/limits";
import { buildSeedStatements } from "../../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_EXTRAS } from "../../scripts/seed/synthetic.ts";

const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
const NOW = new Date("2026-12-27T03:00:00.000Z");
const LATER = new Date("2026-12-27T03:05:00.000Z");
const USER = 1;
const OTHER_USER = 2;
const LISTED = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null).map((e) => e.izakayaId);
const SPEND: OjiFreeSpend = { geminiCalls: 1, usage: { inputTokens: 5000, outputTokens: 400 }, embedCalls: 1, embedChars: 40, mapsCalls: 0 };

const OJI_TABLES = ["oji_free_turns", "oji_recommendations", "oji_consultation_turns", "oji_consultations"];
const TABLES = [...OJI_TABLES, "oji_review_embeddings", "oji_shop_embeddings", "izakaya_reviews", "izakaya_checkins", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta"];

let uuidCounter = 0;
function newRequestId(): string {
  uuidCounter += 1;
  return `00000000-0000-4000-8000-${uuidCounter.toString(16).padStart(12, "0")}`;
}

beforeEach(async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch(buildSeedStatements(SEED_TIME).map((s) => env.DB.prepare(s)));
});

afterAll(async () => {
  await env.DB.batch(OJI_TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
});

async function startFree(userId = USER, requestId = newRequestId(), now = NOW): Promise<number> {
  const result = await startConsultation(env.DB, { userId, requestId, locale: "ja", now, kind: "free" });
  if (result.kind !== "started") throw new Error(`始められなかった: ${result.kind}`);
  return result.consultationId;
}

async function record(consultationId: number, turn: 1 | 2 | 3, options: { userId?: number; picks?: { id: number; reason: string }[]; now?: Date } = {}) {
  return recordFreeTurn(env.DB, {
    consultationId,
    userId: options.userId ?? USER,
    turn,
    question: `質問${turn}`,
    reply: `答え${turn}`,
    mapsUsed: false,
    picks: options.picks ?? [],
    spend: SPEND,
    final: turn === 3,
    now: options.now ?? NOW,
  });
}

type Row = Record<string, unknown>;
async function consultation(id: number): Promise<Row> {
  return (await env.DB.prepare(`SELECT * FROM oji_consultations WHERE id = ?1`).bind(id).first<Row>())!;
}
async function turns(id: number): Promise<Row[]> {
  return (await env.DB.prepare(`SELECT turn_no, question, reply FROM oji_free_turns WHERE consultation_id = ?1 ORDER BY turn_no`).bind(id).all<Row>()).results;
}
async function recommendations(id: number): Promise<Row[]> {
  return (await env.DB.prepare(`SELECT izakaya_id, position, round, reason FROM oji_recommendations WHERE consultation_id = ?1 ORDER BY position`).bind(id).all<Row>()).results;
}

describe("自由に聞くの相談を始める", () => {
  it("1回目で free・in_progress・free_turn 1 の行を作って数える", async () => {
    const id = await startFree();
    expect(await consultation(id)).toMatchObject({ kind: "free", status: "in_progress", counted: 1, free_turn: 1, texts_cleared_at: null });
  });

  it("上限なら limited（3問と合わせて数える）", async () => {
    for (let i = 0; i < OJI_USER_DAILY_LIMIT - 1; i += 1) await startConsultation(env.DB, { userId: USER, requestId: newRequestId(), locale: "ja", now: NOW });
    await startFree();
    const result = await startConsultation(env.DB, { userId: USER, requestId: newRequestId(), locale: "ja", now: NOW, kind: "free" });
    expect(result).toEqual({ kind: "limited", scope: "user" });
  });

  it("同じ requestId の2回目は行を作らず existing", async () => {
    const requestId = newRequestId();
    const id = await startFree(USER, requestId);
    const again = await startConsultation(env.DB, { userId: USER, requestId, locale: "ja", now: NOW, kind: "free" });
    expect(again).toMatchObject({ kind: "existing", consultationId: id, status: "in_progress" });
  });
});

describe("往復を取る・書く", () => {
  it("2回目の往復は1つしか取れない（同時の二重送信）", async () => {
    const id = await startFree();
    expect(await record(id, 1)).toBe(true);
    expect(await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER })).toBe(true);
    expect(await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER })).toBe(false);
    expect(await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 3, now: LATER })).toBe(true);
    expect(await claimFreeTurn(env.DB, { consultationId: id, userId: OTHER_USER, turn: 3, now: LATER })).toBe(false);
  });

  it("すすめた店の position は相談の中の続きの番号、round は往復の番号", async () => {
    const id = await startFree();
    await record(id, 1, { picks: [{ id: LISTED[0]!, reason: "a" }, { id: LISTED[1]!, reason: "b" }] });
    await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER });
    await record(id, 2, { picks: [{ id: LISTED[2]!, reason: "c" }] });
    expect(await recommendations(id)).toEqual([
      { izakaya_id: LISTED[0], position: 1, round: 1, reason: "a" },
      { izakaya_id: LISTED[1], position: 2, round: 1, reason: "b" },
      { izakaya_id: LISTED[2], position: 3, round: 2, reason: "c" },
    ]);
    expect(await consultation(id)).toMatchObject({ gemini_calls: 2, input_tokens: 10000, output_tokens: 800, embed_calls: 2, embed_chars: 80 });
  });

  it("3往復目で finished にし、文を NULL・理由を空に。店の番号と回数とトークンは残る", async () => {
    const id = await startFree();
    await record(id, 1, { picks: [{ id: LISTED[0]!, reason: "a" }] });
    for (const turn of [2, 3] as const) {
      await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn, now: LATER });
      await record(id, turn);
    }
    expect(await consultation(id)).toMatchObject({ status: "finished", free_turn: 3, gemini_calls: 3 });
    expect((await consultation(id)).texts_cleared_at).not.toBeNull();
    expect(await turns(id)).toEqual([
      { turn_no: 1, question: null, reply: null },
      { turn_no: 2, question: null, reply: null },
      { turn_no: 3, question: null, reply: null },
    ]);
    expect(await recommendations(id)).toEqual([{ izakaya_id: LISTED[0], position: 1, round: 1, reason: "" }]);
  });

  it("ほかの人の相談には書かない", async () => {
    const id = await startFree();
    expect(await record(id, 1, { userId: OTHER_USER })).toBe(false);
    expect(await turns(id)).toEqual([]);
  });

  it("2・3回目の失敗で、往復の番号が戻り、回数とトークンが足される（状態は in_progress）", async () => {
    const id = await startFree();
    await record(id, 1);
    await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER });
    await releaseFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, spend: SPEND, now: LATER });
    expect(await consultation(id)).toMatchObject({ status: "in_progress", free_turn: 1, gemini_calls: 2 });
    expect(await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER })).toBe(true);
  });

  it("1回目の失敗は failed（使った分は足す）", async () => {
    const id = await startFree();
    await failFreeConsultation(env.DB, { consultationId: id, userId: USER, spend: SPEND, now: NOW });
    expect(await consultation(id)).toMatchObject({ status: "failed", gemini_calls: 1, input_tokens: 5000 });
  });
});

describe("文を消す", () => {
  it("新しい相談（3問・自由・上限で断った試み）で、前の自由に聞くの文が消える。同じ requestId の相談は消さない", async () => {
    const first = await startFree();
    await record(first, 1, { picks: [{ id: LISTED[0]!, reason: "a" }] });
    await startConsultation(env.DB, { userId: USER, requestId: newRequestId(), locale: "ja", now: LATER });
    expect(await turns(first)).toEqual([{ turn_no: 1, question: null, reply: null }]);
    expect((await recommendations(first))[0]).toMatchObject({ reason: "" });
    expect((await consultation(first)).texts_cleared_at).not.toBeNull();

    const requestId = newRequestId();
    const second = await startFree(USER, requestId, LATER);
    await record(second, 1, { now: LATER });
    await startConsultation(env.DB, { userId: USER, requestId, locale: "ja", now: LATER, kind: "free" });
    expect(await turns(second)).toEqual([{ turn_no: 1, question: "質問1", reply: "答え1" }]);

    // 上限で断った試みでも消す
    for (let i = 0; i < OJI_USER_DAILY_LIMIT; i += 1) await startConsultation(env.DB, { userId: OTHER_USER, requestId: newRequestId(), locale: "ja", now: NOW });
    const otherFree = (await env.DB.prepare(`SELECT id FROM oji_consultations WHERE user_id = ?1 ORDER BY id DESC LIMIT 1`).bind(OTHER_USER).first<{ id: number }>())!.id;
    await env.DB.prepare(`UPDATE oji_consultations SET kind = 'free', free_turn = 1 WHERE id = ?1`).bind(otherFree).run();
    await record(otherFree, 1, { userId: OTHER_USER });
    expect(await startConsultation(env.DB, { userId: OTHER_USER, requestId: newRequestId(), locale: "ja", now: LATER })).toMatchObject({ kind: "limited" });
    expect(await turns(otherFree)).toEqual([{ turn_no: 1, question: null, reply: null }]);
  });

  it("ほかの人の相談は消さない", async () => {
    const mine = await startFree(USER);
    await record(mine, 1);
    await startConsultation(env.DB, { userId: OTHER_USER, requestId: newRequestId(), locale: "ja", now: LATER });
    expect(await turns(mine)).toEqual([{ turn_no: 1, question: "質問1", reply: "答え1" }]);
  });

  it("消した後に往復を書く文は何も書かない（競合）", async () => {
    const id = await startFree();
    await record(id, 1);
    await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER });
    await startConsultation(env.DB, { userId: USER, requestId: newRequestId(), locale: "ja", now: LATER });
    expect(await record(id, 2)).toBe(false);
    expect(await turns(id)).toEqual([{ turn_no: 1, question: null, reply: null }]);
    expect(await recommendations(id)).toEqual([]);
  });

  it("消した後に往復を書けなかったときは、使った分も状態も書かない（呼ぶ側の失敗の処理が1回だけ足す。独立レビューの指摘）", async () => {
    const id = await startFree();
    await record(id, 1);
    const before = await consultation(id);
    await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER });
    await startConsultation(env.DB, { userId: USER, requestId: newRequestId(), locale: "ja", now: LATER });
    expect(await record(id, 2)).toBe(false);
    const after = await consultation(id);
    expect(after.gemini_calls).toBe(before.gemini_calls);
    expect(after.input_tokens).toBe(before.input_tokens);
    expect(after.status).toBe("in_progress");
  });

  it("3往復目を書けなかったときは finished にしない", async () => {
    const id = await startFree();
    await record(id, 1);
    await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER });
    await record(id, 2, { now: LATER });
    await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 3, now: LATER });
    await startConsultation(env.DB, { userId: USER, requestId: newRequestId(), locale: "ja", now: LATER });
    expect(await record(id, 3, { now: LATER })).toBe(false);
    expect((await consultation(id)).status).toBe("in_progress");
  });

  it("往復を取っても、失敗で戻しても updated_at は進まない（1時間は最後に答えた往復から数える）", async () => {
    const id = await startFree();
    await record(id, 1);
    const answeredAt = (await consultation(id)).updated_at;
    expect(await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER })).toBe(true);
    await releaseFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, spend: SPEND, now: LATER });
    const after = await consultation(id);
    expect(after.updated_at).toBe(answeredAt);
    expect(after.free_turn).toBe(1);
    expect(after.gemini_calls).toBe(2);
  });

  it("1つの相談で Gemini を呼んだ回数が上限に達したら、2・3回目を取れない（わざと失敗させて呼び続けられない）", async () => {
    const id = await startFree();
    await record(id, 1);
    // 1往復で多くて2回呼ぶので、上限 − 1 回まで呼んでいたら取れない（取ると上限を超えうる）
    await env.DB.prepare(`UPDATE oji_consultations SET gemini_calls = ?2 WHERE id = ?1`).bind(id, OJI_FREE_GEMINI_CALLS_MAX - 1).run();
    expect(await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER })).toBe(false);
    await env.DB.prepare(`UPDATE oji_consultations SET gemini_calls = ?2 WHERE id = ?1`).bind(id, OJI_FREE_GEMINI_CALLS_MAX - 2).run();
    expect(await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 2, now: LATER })).toBe(true);
  });

  it("1時間を過ぎた相談の文を、その相談の番号か updated_at の条件で消す", async () => {
    const id = await startFree();
    await record(id, 1);
    expect(await clearExpiredFreeTexts(env.DB, { before: NOW, now: LATER })).toBe(0);
    expect(await clearExpiredFreeTexts(env.DB, { before: new Date(NOW.getTime() + 1), now: LATER })).toBe(1);
    expect(await turns(id)).toEqual([{ turn_no: 1, question: null, reply: null }]);
    // 消した相談は2度消さない
    expect(await clearExpiredFreeTexts(env.DB, { before: new Date(NOW.getTime() + 1), now: LATER })).toBe(0);

    const other = await startFree(OTHER_USER);
    await record(other, 1, { userId: OTHER_USER });
    expect(await clearExpiredConsultation(env.DB, { consultationId: other, userId: USER, now: LATER })).toBe(false);
    expect(await clearExpiredConsultation(env.DB, { consultationId: other, userId: OTHER_USER, now: LATER })).toBe(true);
  });

  it("3問の相談には触らない", async () => {
    const result = await startConsultation(env.DB, { userId: USER, requestId: newRequestId(), locale: "ja", now: NOW });
    const id = (result as { consultationId: number }).consultationId;
    await clearExpiredFreeTexts(env.DB, { before: LATER, now: LATER });
    expect((await consultation(id)).texts_cleared_at).toBeNull();
  });

  it("readFreeConsultation: 往復の文とすすめた店を往復ごとに読み、ほかの人には null", async () => {
    const id = await startFree();
    await record(id, 1, { picks: [{ id: LISTED[0]!, reason: "a" }] });
    const read = await readFreeConsultation(env.DB, { consultationId: id, userId: USER });
    expect(read).toMatchObject({ status: "in_progress", kind: "free", freeTurn: 1, textsCleared: false });
    expect(read!.turns).toEqual([{ turnNo: 1, question: "質問1", reply: "答え1", recommendedIds: [LISTED[0]] }]);
    expect(await readFreeConsultation(env.DB, { consultationId: id, userId: OTHER_USER })).toBeNull();
  });

  it("3往復目の batch() の途中の文が失敗したら、全部戻る", async () => {
    const id = await startFree();
    await record(id, 1);
    for (const turn of [2] as const) {
      await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn, now: LATER });
      await record(id, turn);
    }
    await claimFreeTurn(env.DB, { consultationId: id, userId: USER, turn: 3, now: LATER });
    // 載っていない店の番号（参照の壊れ）で、すすめた店の文を失敗させる
    await expect(record(id, 3, { picks: [{ id: 999_999, reason: "x" }] })).rejects.toThrow();
    expect(await turns(id)).toHaveLength(2);
    expect(await consultation(id)).toMatchObject({ status: "in_progress", texts_cleared_at: null });
  });
});
