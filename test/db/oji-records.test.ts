// 相談の記録とログの結合テスト（app/routes/oji-consultations.ts・app/routes/oji-answers.ts・app/lib/oji/consultations.server.ts。
// specs/010-oji-consult の spec.md US5 の受け入れの場面 1・2、FR-021・FR-022、SC-006、research.md R-10、tasks.md T035）。
// - ローカルの D1（合成データ）で、2つの口の action を直接呼び、始めからおすすめ・上限・断り・失敗まで流して、残った行を確かめる
// - Gemini は fetch の差し替え（test/helpers/oji-route.ts の stubGemini。想定の宛先のほかは失敗にする）。キーは偽の値に上書きする（本物を呼ばない）
// - 相談の番号は、ログの中で数として見分けられるように、番号の記録（sqlite_sequence）を大きな値に上げてから始める
// - 流した間の console.log・console.info・console.warn・console.error をすべて捕まえ、答えと質問の文・ユーザーの番号・相談の番号・
//   合成のメール・Google の ID・セッションと CSRF の値・IP アドレスが無いことを確かめる
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionUser } from "../../app/lib/auth/user-context";
import { toDbDateTime } from "../../app/lib/db-datetime";
import { OJI_USER_DAILY_LIMIT } from "../../app/lib/oji/limits";
import * as answersRoute from "../../app/routes/oji-answers";
import * as startRoute from "../../app/routes/oji-consultations";
import {
  clearOjiTables,
  consultationRows,
  contextWith,
  DAY,
  geminiResponse,
  insertConsultation,
  jsonRequest,
  MARKED_CSRF,
  MARKED_EMAIL,
  MARKED_GOOGLE_SUB,
  MARKED_SESSION,
  MARKED_USER,
  MARKED_USER_ID,
  MARKED_USER_NAME,
  newRequestId,
  NOW,
  recommendationRows,
  resetOjiRouteTest,
  restoreOjiRouteTest,
  stubGemini,
  stubNoFetch,
  turnRows,
  USAGE,
} from "../helpers/oji-route";

/** 相談の番号の振り始め（ログの中で、ほかの数と取り違えない大きさ） */
const SEQUENCE_START = 7_654_320;
/** 要求に付ける合成の IP アドレス（文書用の範囲。記録とログに出ないことを確かめる） */
const MARKED_IP = "203.0.113.77";

/** 合成の文（記録には残るが、ログには出ないことを確かめる目印） */
const FIRST_OUTPUT = {
  greeting: "やあ、記録のめじるしおぢだヨ",
  question: "記録のめじるし質問いち",
  choices: ["記録のめじるし答えいちの0", "記録のめじるし答えいちの1", "記録のめじるし答えいちの2"],
};
const SECOND_OUTPUT = { question: "記録のめじるし質問に", choices: ["記録のめじるし答えにの0", "記録のめじるし答えにの1"] };
const THIRD_OUTPUT = { question: "記録のめじるし質問さん", choices: ["記録のめじるし答えさんの0", "記録のめじるし答えさんの1"] };
/** 載せている店 2・1 の順（合成データ） */
const RECOMMEND_OUTPUT = {
  intro: "記録のめじるし前置き",
  picks: [
    { id: 2, reason: "記録のめじるし理由の店2" },
    { id: 1, reason: "記録のめじるし理由の店1" },
  ],
};
const OUTPUT_TEXTS = [
  FIRST_OUTPUT.greeting,
  FIRST_OUTPUT.question,
  ...FIRST_OUTPUT.choices,
  SECOND_OUTPUT.question,
  ...SECOND_OUTPUT.choices,
  THIRD_OUTPUT.question,
  ...THIRD_OUTPUT.choices,
  RECOMMEND_OUTPUT.intro,
  ...RECOMMEND_OUTPUT.picks.map((pick) => pick.reason),
];
/** どの行にも、どのログにも無いはずの個人の値 */
const PERSONAL_VALUES = [MARKED_EMAIL, MARKED_GOOGLE_SUB, MARKED_SESSION, MARKED_CSRF, MARKED_IP];

/** 流した間に出たログの行（どの出し方も） */
let logLines: string[] = [];

beforeEach(async () => {
  await resetOjiRouteTest();
  await env.DB.prepare(`INSERT INTO sqlite_sequence (name, seq) VALUES ('oji_consultations', ?1)`).bind(SEQUENCE_START).run();
  logLines = [];
});

afterEach(restoreOjiRouteTest);

afterAll(clearOjiTables);

/** 目印の Cookie・CSRF・メールのヘッダーに、合成の IP のヘッダーを足した要求 */
function markedRequest(path: string, body: unknown): Request {
  const request = jsonRequest(path, body);
  const headers = new Headers(request.headers);
  headers.set("CF-Connecting-IP", MARKED_IP);
  headers.set("X-Forwarded-For", MARKED_IP);
  return new Request(request, { headers });
}

/** action を呼び、出たログをすべて logLines に足す。応答の状態の番号と本文を返す */
async function run(action: unknown, request: Request, user: SessionUser): Promise<{ status: number; json: Record<string, unknown> }> {
  const spies = (["log", "info", "warn", "error"] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
  let response: Response;
  try {
    response = (await (action as (args: unknown) => Promise<Response>)({
      request,
      context: contextWith(user),
      params: {},
    })) as Response;
  } finally {
    for (const spy of spies) {
      logLines.push(...spy.mock.calls.map((call) => call.map((part) => (typeof part === "string" ? part : JSON.stringify(part))).join(" ")));
      spy.mockRestore();
    }
  }
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

const start = (locale: "ja" | "en") => run(startRoute.action, markedRequest("/oji/consultations", { requestId: newRequestId(), locale }), MARKED_USER);
const answer = (consultationId: number, turn: number, choice: number) =>
  run(answersRoute.action, markedRequest("/oji/answers", { consultationId, turn, choice }), MARKED_USER);

/** 3つの記録のテーブルの全部の行（全部の列） */
async function allRecordRows(): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (const table of ["oji_consultations", "oji_consultation_turns", "oji_recommendations"]) {
    rows.push(...(await env.DB.prepare(`SELECT * FROM "${table}"`).all<Record<string, unknown>>()).results);
  }
  return rows;
}

/** どの行のどの値にも、個人の値（メール・Google の ID・セッション・CSRF・IP）が無いこと（FR-022） */
async function expectNoPersonalValuesInRows(): Promise<void> {
  const rows = await allRecordRows();
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    for (const value of Object.values(row)) {
      for (const personal of PERSONAL_VALUES) expect(String(value).includes(personal), `記録に ${personal}`).toBe(false);
    }
  }
}

/**
 * 流した間のログに、答えと質問の文・ユーザーの番号と名前・相談の番号・個人の値が無いこと（FR-022、R-10）。
 * type: "oji" の行は、口を呼んだ回数だけある
 */
async function expectCleanLogs(calls: number): Promise<void> {
  const ojiLines = logLines.filter((line) => line.includes(`"type":"oji"`));
  expect(ojiLines, "type: oji の行").toHaveLength(calls);
  const consultationIds = (await consultationRows()).map((row) => String(row.id));
  expect(consultationIds.length).toBeGreaterThan(0);
  const forbidden = [...OUTPUT_TEXTS, String(MARKED_USER_ID), MARKED_USER_NAME, ...consultationIds, ...PERSONAL_VALUES, "consultationId", "userId"];
  for (const line of logLines) {
    for (const value of forbidden) expect(line.includes(value), `ログに ${value}`).toBe(false);
  }
}

describe("記録のテーブルの列（FR-022）", () => {
  it("メール・Google の ID・緯度経度・IP・セッション・Cookie を入れる列が無い", async () => {
    const columns = async (table: string) =>
      (await env.DB.prepare(`SELECT name FROM pragma_table_info(?1) ORDER BY cid`).bind(table).all<{ name: string }>()).results.map((r) => r.name);
    expect(await columns("oji_consultations")).toEqual([
      "id",
      "user_id",
      "request_id",
      "locale",
      "status",
      "counted",
      "day_jst",
      "gemini_calls",
      "input_tokens",
      "output_tokens",
      "created_at",
      "updated_at",
      // F11 で足した列（specs/011-oji-variety の data-model.md の 1。マイグレーション 0004）
      "kind",
      "variety_json",
      "others_count",
      // F25 で足した列（specs/025-oji-rag の data-model の 2。マイグレーション 0009）
      "free_turn",
      "maps_calls",
      "embed_calls",
      "embed_chars",
      "texts_cleared_at",
    ]);
    expect(await columns("oji_consultation_turns")).toEqual([
      "id",
      "consultation_id",
      "turn_no",
      "greeting",
      "question",
      "choices_json",
      "answer_index",
      "created_at",
      "answered_at",
      "reaction",
    ]);
    expect(await columns("oji_recommendations")).toEqual(["id", "consultation_id", "izakaya_id", "position", "reason", "created_at", "round"]);
  });
});

describe("おすすめまで終わった相談（US5 の場面 1、FR-021）", () => {
  it("相談の行（日時・言語・ユーザーの番号・recommended・Gemini 4回・トークン）、やりとりの3行、すすめた店の行が残る。個人の値は行にもログにも無い", async () => {
    const outputs = [FIRST_OUTPUT, SECOND_OUTPUT, THIRD_OUTPUT, RECOMMEND_OUTPUT];
    const captured = stubGemini((index) => geminiResponse(outputs[index]));

    const started = await start("en");
    expect(started.status).toBe(200);
    const id = started.json.consultationId as number;
    expect(id).toBe(SEQUENCE_START + 1);
    expect((await answer(id, 1, 2)).json).toMatchObject({ ok: true, kind: "question", turn: 2 });
    expect((await answer(id, 2, 0)).json).toMatchObject({ ok: true, kind: "question", turn: 3 });
    const last = await answer(id, 3, 1);
    expect(last.status).toBe(200);
    expect(last.json).toMatchObject({ ok: true, kind: "recommended" });
    expect(captured).toHaveLength(4);

    const rows = await env.DB.prepare(`SELECT * FROM oji_consultations`).all<Record<string, unknown>>();
    expect(rows.results).toEqual([
      {
        id,
        user_id: MARKED_USER_ID,
        request_id: expect.stringMatching(/^00000000-0000-4000-8000-[0-9a-f]{12}$/),
        locale: "en",
        status: "recommended",
        counted: 1,
        day_jst: DAY,
        gemini_calls: 4,
        input_tokens: USAGE.inputTokens * 4,
        output_tokens: USAGE.outputTokens * 4,
        created_at: toDbDateTime(NOW),
        updated_at: toDbDateTime(NOW),
        // F11 で足した列（specs/011-oji-variety の data-model.md の 1）。相談の始めに選んだもの（variety_json）は経路が記録する（FR-013）。
        // 中身は test/oji-consultations-route.test.ts で確かめるので、ここでは文字列で残ることと個人の値が無いことだけを見る
        kind: "normal",
        variety_json: expect.any(String),
        others_count: 0,
        // F25
        free_turn: 0,
        maps_calls: 0,
        embed_calls: 0,
        embed_chars: 0,
        texts_cleared_at: null,
      },
    ]);

    const turns = await env.DB.prepare(
      `SELECT consultation_id, turn_no, greeting, question, choices_json, answer_index, created_at, answered_at FROM oji_consultation_turns ORDER BY turn_no`,
    ).all();
    const now = toDbDateTime(NOW);
    expect(turns.results).toEqual([
      {
        consultation_id: id,
        turn_no: 1,
        greeting: FIRST_OUTPUT.greeting,
        question: FIRST_OUTPUT.question,
        choices_json: JSON.stringify(FIRST_OUTPUT.choices),
        answer_index: 2,
        created_at: now,
        answered_at: now,
      },
      {
        consultation_id: id,
        turn_no: 2,
        greeting: null,
        question: SECOND_OUTPUT.question,
        choices_json: JSON.stringify(SECOND_OUTPUT.choices),
        answer_index: 0,
        created_at: now,
        answered_at: now,
      },
      {
        consultation_id: id,
        turn_no: 3,
        greeting: null,
        question: THIRD_OUTPUT.question,
        choices_json: JSON.stringify(THIRD_OUTPUT.choices),
        answer_index: 1,
        created_at: now,
        answered_at: now,
      },
    ]);

    expect(await recommendationRows()).toEqual([
      { consultation_id: id, izakaya_id: 2, position: 0, reason: RECOMMEND_OUTPUT.picks[0]!.reason },
      { consultation_id: id, izakaya_id: 1, position: 1, reason: RECOMMEND_OUTPUT.picks[1]!.reason },
    ]);

    await expectNoPersonalValuesInRows();
    await expectCleanLogs(4);
  });
});

describe("おすすめまで行かなかった相談も、それぞれの結果で残る（FR-021）", () => {
  it("上限（limited）: Gemini を呼ばず、limited・数えない・Gemini 0回の行が残る", async () => {
    for (let i = 0; i < OJI_USER_DAILY_LIMIT; i += 1) await insertConsultation(MARKED_USER_ID);
    const fetchSpy = stubNoFetch();

    const outcome = await start("ja");
    expect(outcome.status).toBe(429);
    expect(outcome.json).toMatchObject({ ok: false, error: "limited", scope: "user" });
    expect(fetchSpy.calls()).toBe(0);

    const limited = (await consultationRows()).filter((row) => row.status === "limited");
    expect(limited).toEqual([
      {
        id: expect.any(Number),
        user_id: MARKED_USER_ID,
        request_id: expect.any(String),
        locale: "ja",
        status: "limited",
        counted: 0,
        day_jst: DAY,
        gemini_calls: 0,
        input_tokens: 0,
        output_tokens: 0,
      },
    ]);
    expect(limited[0]!.id).toBeGreaterThan(SEQUENCE_START);
    expect(await turnRows()).toEqual([]);
    expect(await recommendationRows()).toEqual([]);

    await expectNoPersonalValuesInRows();
    await expectCleanLogs(1);
  });

  it("選択肢に無い答え（rejected）: rejected の行と、答えの無い1問目のやりとりが残る（2回目の Gemini は呼ばない）", async () => {
    const captured = stubGemini(() => geminiResponse(FIRST_OUTPUT));
    const started = await start("ja");
    const id = started.json.consultationId as number;

    const outcome = await answer(id, 1, FIRST_OUTPUT.choices.length + 1);
    expect(outcome.status).toBe(400);
    expect(outcome.json).toEqual({ ok: false, error: "rejected" });
    expect(captured).toHaveLength(1);

    expect(await consultationRows()).toEqual([
      expect.objectContaining({
        id,
        user_id: MARKED_USER_ID,
        locale: "ja",
        status: "rejected",
        counted: 1,
        day_jst: DAY,
        gemini_calls: 1,
        input_tokens: USAGE.inputTokens,
        output_tokens: USAGE.outputTokens,
      }),
    ]);
    expect(await turnRows()).toEqual([
      {
        consultation_id: id,
        turn_no: 1,
        greeting: FIRST_OUTPUT.greeting,
        question: FIRST_OUTPUT.question,
        choices_json: JSON.stringify(FIRST_OUTPUT.choices),
        answer_index: null,
      },
    ]);
    expect(await recommendationRows()).toEqual([]);

    await expectNoPersonalValuesInRows();
    await expectCleanLogs(2);
  });

  it("Gemini の失敗（failed）: failed の行と、答えた1問目のやりとりが残る。失敗した呼び出しも Gemini の回数に入る", async () => {
    const captured = stubGemini((index) => (index === 0 ? geminiResponse(FIRST_OUTPUT) : new Response("synthetic failure", { status: 500 })));
    const started = await start("ja");
    const id = started.json.consultationId as number;

    const outcome = await answer(id, 1, 0);
    expect(outcome.status).toBe(502);
    expect(outcome.json).toEqual({ ok: false, error: "failed" });
    expect(captured).toHaveLength(2);

    expect(await consultationRows()).toEqual([
      expect.objectContaining({
        id,
        user_id: MARKED_USER_ID,
        locale: "ja",
        status: "failed",
        counted: 1,
        day_jst: DAY,
        gemini_calls: 2,
        input_tokens: USAGE.inputTokens,
        output_tokens: USAGE.outputTokens,
      }),
    ]);
    expect((await turnRows()).map((turn) => [turn.turn_no, turn.question, turn.answer_index])).toEqual([[1, FIRST_OUTPUT.question, 0]]);
    expect(await recommendationRows()).toEqual([]);

    await expectNoPersonalValuesInRows();
    await expectCleanLogs(2);
  });
});
