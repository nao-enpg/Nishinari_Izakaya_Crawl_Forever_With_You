// 自由に聞くの口（app/routes/oji-ask.ts）の結合テスト（specs/025-oji-rag の contracts/http.md の 2・3、research.md R-03・R-04・S-01・S-02、
// spec FR-004〜FR-013・FR-018・FR-019・FR-021〜FR-026、tasks.md T022・T030）。
// ローカルの D1（合成データと合成のベクトル）で action を直接呼ぶ。埋め込みと Gemini は fetch の差し替え（想定の宛先のほかは失敗にする）。
import { env } from "cloudflare:workers";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startConsultation } from "../app/lib/oji/consultations.server";
import { syntheticEmbedding } from "../app/lib/oji/synthetic-embedding";
import { resetEmbeddingCacheForTest } from "../app/lib/oji/embeddings.server";
import * as askRoute from "../app/routes/oji-ask";
import { syntheticEmbeddingStatements } from "../scripts/seed/seed-sql.ts";
import { SYNTHETIC_SEED_DATASET, SYNTHETIC_SEED_EXTRAS } from "../scripts/seed/synthetic.ts";
import {
  clearOjiTables,
  ENDPOINT,
  expectNoUserValuesSent,
  expectOneOjiLine,
  jsonRequest,
  MARKED_USER,
  newRequestId,
  NOW,
  resetOjiRouteTest,
  restoreOjiRouteTest,
  runRouteAction,
  USER_2,
  type CapturedGemini,
} from "./helpers/oji-route";

const EMBED_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent";
const LISTED = SYNTHETIC_SEED_EXTRAS.filter((e) => !e.hidden && e.placeId !== null).map((e) => e.izakayaId);
const SHOP_NAMES = new Map(SYNTHETIC_SEED_DATASET.izakayas.map((shop) => [shop.id, shop.name] as const));
/** 3文字以上の店名の、載せている店（店名で Google マップの道具を付ける確かめ） */
const NAMED_SHOP = LISTED.find((id) => Array.from((SHOP_NAMES.get(id) ?? "").replace(/\s/g, "")).length >= 3)!;
/** 出典の店の番号の形（place_id のまま。2026-12-27 に本物の応答で確かめた）。place_id は合成データの形 */
const NAMED_PLACE = `synthetic-place-${String(NAMED_SHOP).padStart(4, "0")}`;

type Reply = { reply: string; picks: { id: number; reason: string }[] };
type GeminiPlan = { status?: number; output?: unknown; grounding?: unknown; throwTimeout?: boolean };

let geminiCalls: CapturedGemini[] = [];
let mapsCalls: CapturedGemini[] = [];
let embedCalls = 0;

/** 埋め込みと生成の差し替え。gemini は JSON の答えの、maps は Google マップだけの文章の呼び出し（それぞれ呼ばれた順の番号〈0 から〉で答えを決める） */
function stubApis(options: { embed?: { status?: number }; gemini?: (index: number) => GeminiPlan; maps?: (index: number) => GeminiPlan } = {}): void {
  geminiCalls = [];
  mapsCalls = [];
  embedCalls = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === EMBED_URL) {
      embedCalls += 1;
      if ((options.embed?.status ?? 200) !== 200) return new Response("no", { status: options.embed!.status });
      const body = JSON.parse(String(init?.body)) as { content: { parts: { text: string }[] } };
      return Response.json({ embedding: { values: syntheticEmbedding(body.content.parts[0]!.text) } });
    }
    if (url !== ENDPOINT) throw new Error(`想定の外の宛先: ${url}`);
    const captured = { url, method: init?.method, headers: [...new Headers(init?.headers).entries()], body: String(init?.body ?? "") };
    const withMaps = "tools" in (JSON.parse(captured.body) as object);
    const calls = withMaps ? mapsCalls : geminiCalls;
    calls.push(captured);
    const plan = (withMaps ? options.maps : options.gemini)?.(calls.length - 1) ?? {};
    if (plan.throwTimeout === true) throw new DOMException("timeout", "TimeoutError");
    if ((plan.status ?? 200) !== 200) return new Response("no", { status: plan.status });
    const sent = JSON.parse(captured.body) as { contents: { parts: { text: string }[] }[] };
    const ids = [...sent.contents[0]!.parts[0]!.text.matchAll(/番号 (\d+)｜/g)].map((m) => Number(m[1]));
    const output = plan.output ?? (withMaps ? "夜まで開いてるみたいだヨ" : { reply: "ここがええヨ", picks: ids.slice(0, 2).map((id) => ({ id, reason: "合う" })) } satisfies Reply);
    return Response.json({
      candidates: [
        {
          content: { role: "model", parts: [{ text: typeof output === "string" ? output : JSON.stringify(output) }] },
          finishReason: "STOP",
          ...(plan.grounding !== undefined ? { groundingMetadata: plan.grounding } : {}),
        },
      ],
      usageMetadata: { promptTokenCount: 5000, candidatesTokenCount: 300, thoughtsTokenCount: 100 },
    });
  });
}

function askFirst(question: string, requestId = newRequestId(), locale: "ja" | "en" = "ja") {
  return jsonRequest("/oji/ask", { requestId, locale, turn: 1, question });
}
function askNext(consultationId: number, turn: 2 | 3, question: string) {
  return jsonRequest("/oji/ask", { consultationId, turn, question });
}

type Row = Record<string, unknown>;
async function consultation(id: number): Promise<Row> {
  return (await env.DB.prepare(`SELECT * FROM oji_consultations WHERE id = ?1`).bind(id).first<Row>())!;
}
async function freeTurns(id: number): Promise<Row[]> {
  return (await env.DB.prepare(`SELECT turn_no, question, reply, maps_used FROM oji_free_turns WHERE consultation_id = ?1 ORDER BY turn_no`).bind(id).all<Row>()).results;
}

beforeEach(async () => {
  await resetOjiRouteTest();
  await env.DB.batch((await syntheticEmbeddingStatements(NOW)).map((statement) => env.DB.prepare(statement)));
  resetEmbeddingCacheForTest();
});

afterEach(() => {
  restoreOjiRouteTest();
});

afterAll(async () => {
  await clearOjiTables();
  await env.DB.batch(["oji_review_embeddings", "oji_shop_embeddings"].map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
});

describe("確かめ", () => {
  it("ログインしていなければ 401（ログの oji 行なし）", async () => {
    stubApis();
    const outcome = await runRouteAction(askRoute.action, askFirst("静かな店"), null);
    expect(outcome.response.status).toBe(401);
    expect(outcome.ojiLines).toHaveLength(0);
  });

  it("本文の誤り（JSON でない・ほかの名前・201 文字・空白だけ・8,192 バイト超え）は 400 invalid で Gemini を呼ばない", async () => {
    stubApis();
    const bad = [
      jsonRequest("/oji/ask", "not json", { contentType: "text/plain" }),
      jsonRequest("/oji/ask", { requestId: newRequestId(), locale: "ja", turn: 1, question: "x", extra: 1 }),
      askFirst("あ".repeat(201)),
      askFirst("   "),
      jsonRequest("/oji/ask", { requestId: newRequestId(), locale: "ja", turn: 1, question: "あ".repeat(3000) }),
    ];
    for (const request of bad) {
      const outcome = await runRouteAction(askRoute.action, request, MARKED_USER);
      expect(outcome.response.status).toBe(400);
      expect(outcome.json).toEqual({ ok: false, error: "invalid" });
    }
    expect(geminiCalls).toHaveLength(0);
    expect(embedCalls).toBe(0);
  });
});

describe("本文の大きさ", () => {
  it("200 書記素で 2,000 コード単位の質問（UTF-8 で約 6,000 バイト）は受ける（4,096 バイトでは足りない。PR #128 のレビューの指摘）", async () => {
    stubApis();
    const heavy = ("あ" + "\u20DD".repeat(9)).repeat(200);
    expect(new TextEncoder().encode(JSON.stringify({ question: heavy })).length).toBeGreaterThan(4096);
    const outcome = await runRouteAction(askRoute.action, askFirst(heavy), MARKED_USER);
    expect(outcome.response.status).toBe(200);
  });
});

describe("1回目", () => {
  it("相談を作って数え、埋め込み1回・生成1回（道具なし）で答える", async () => {
    stubApis();
    const outcome = await runRouteAction(askRoute.action, askFirst("静かに飲める立ち呑みある？"), MARKED_USER);
    expect(outcome.response.status).toBe(200);
    const body = outcome.json as Record<string, unknown>;
    expect(body).toMatchObject({ ok: true, kind: "free_answer", turn: 1, reply: "ここがええヨ", sources: [], turnsLeft: 2 });
    const izakayas = body.izakayas as { id: number; name: string; reason: string }[];
    expect(izakayas).toHaveLength(2);
    for (const shop of izakayas) {
      expect(LISTED).toContain(shop.id);
      expect(shop.name).toBe(SHOP_NAMES.get(shop.id));
    }
    expect(Array.isArray(body.plans)).toBe(true);
    expect(embedCalls).toBe(1);
    expect(geminiCalls).toHaveLength(1);
    expect(JSON.parse(geminiCalls[0]!.body)).not.toHaveProperty("tools");
    expectNoUserValuesSent(geminiCalls);
    const id = body.consultationId as number;
    expect(await consultation(id)).toMatchObject({ kind: "free", status: "in_progress", counted: 1, free_turn: 1, gemini_calls: 1, embed_calls: 1, maps_calls: 0 });
    expect(await freeTurns(id)).toEqual([{ turn_no: 1, question: "静かに飲める立ち呑みある？", reply: "ここがええヨ", maps_used: 0 }]);
    const log = expectOneOjiLine(outcome, ["静かに飲める", "ここがええヨ"]);
    expect(log).toMatchObject({ step: "ask", result: "ok", maps: false, sources: 0, fallback: false });
  });

  it("ベクトルが1つも無ければ 503 resting で、相談を作らず数えない", async () => {
    await env.DB.batch(["oji_review_embeddings", "oji_shop_embeddings"].map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
    await env.DB.prepare(`UPDATE oji_embedding_state SET version = version + 1 WHERE id = 1`).run();
    stubApis();
    const outcome = await runRouteAction(askRoute.action, askFirst("静かな店"), MARKED_USER);
    expect(outcome.response.status).toBe(503);
    expect(outcome.json).toEqual({ ok: false, error: "resting" });
    expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM oji_consultations`).first<{ n: number }>())!.n).toBe(0);
  });

  it("同じ requestId の送り直しは、同じ答えを Gemini を呼ばずに返す", async () => {
    stubApis();
    const requestId = newRequestId();
    const first = await runRouteAction(askRoute.action, askFirst("静かな店", requestId), MARKED_USER);
    const again = await runRouteAction(askRoute.action, askFirst("静かな店", requestId), MARKED_USER);
    expect(again.response.status).toBe(200);
    const a = first.json as Record<string, unknown>;
    const b = again.json as Record<string, unknown>;
    expect(b).toMatchObject({ consultationId: a.consultationId, reply: a.reply, izakayas: a.izakayas, sources: [] });
    expect(geminiCalls).toHaveLength(1);
  });

  it("1往復目がまだ途中（答えを書く前）の同じ requestId の送り直しは 409 conflict で、Gemini を呼ばない", async () => {
    stubApis();
    const requestId = newRequestId();
    await startConsultation(env.DB, { userId: MARKED_USER.id, requestId, locale: "ja", now: NOW, kind: "free" });
    const again = await runRouteAction(askRoute.action, askFirst("静かな店", requestId), MARKED_USER);
    expect(again.response.status).toBe(409);
    expect(again.json).toEqual({ ok: false, error: "conflict" });
    expect(geminiCalls).toHaveLength(0);
  });

  it("Google マップを使った1往復目の送り直しは、出典なしで返さず 409 conflict", async () => {
    const name = SHOP_NAMES.get(NAMED_SHOP)!;
    stubApis({ maps: () => ({ grounding: { groundingChunks: [{ maps: { uri: "https://maps.google.com/?cid=1", title: name, placeId: NAMED_PLACE } }] } }) });
    const requestId = newRequestId();
    const first = await runRouteAction(askRoute.action, askFirst(`${name}って開いてる？`, requestId), MARKED_USER);
    expect((first.json as { sources: unknown[] }).sources.length).toBeGreaterThan(0);
    const again = await runRouteAction(askRoute.action, askFirst(`${name}って開いてる？`, requestId), MARKED_USER);
    expect(again.response.status).toBe(409);
    expect(again.json).toEqual({ ok: false, error: "conflict" });
  });

  it("同じ requestId の送り直しの turnsLeft は、今の残り（2往復目が進んでいれば 1）", async () => {
    stubApis();
    const requestId = newRequestId();
    const first = await runRouteAction(askRoute.action, askFirst("静かな店", requestId), MARKED_USER);
    const id = (first.json as { consultationId: number }).consultationId;
    await runRouteAction(askRoute.action, askNext(id, 2, "もう少し安い店"), MARKED_USER);
    const again = await runRouteAction(askRoute.action, askFirst("静かな店", requestId), MARKED_USER);
    expect(again.response.status).toBe(200);
    expect((again.json as { turnsLeft: number }).turnsLeft).toBe(1);
  });

  it("埋め込みの失敗は 502 failed で、相談は failed（使った分は足す）", async () => {
    stubApis({ embed: { status: 500 } });
    const outcome = await runRouteAction(askRoute.action, askFirst("静かな店"), MARKED_USER);
    expect(outcome.response.status).toBe(502);
    const row = (await env.DB.prepare(`SELECT status, embed_calls, gemini_calls FROM oji_consultations`).first<Row>())!;
    expect(row).toEqual({ status: "failed", embed_calls: 1, gemini_calls: 0 });
  });

  it("生成の打ち切りは 504 timeout", async () => {
    stubApis({ gemini: () => ({ throwTimeout: true }) });
    const outcome = await runRouteAction(askRoute.action, askFirst("静かな店"), MARKED_USER);
    expect(outcome.response.status).toBe(504);
    expect(outcome.json).toEqual({ ok: false, error: "timeout" });
  });
});

describe("2・3回目", () => {
  async function started(): Promise<number> {
    const outcome = await runRouteAction(askRoute.action, askFirst("静かな店"), MARKED_USER);
    return (outcome.json as { consultationId: number }).consultationId;
  }

  it("2回目を書いた後に同じ質問で送り直すと、記録済みの答えを Gemini を呼ばずに返す（通信が切れたとき。PR #128 のレビューの指摘）", async () => {
    stubApis();
    const id = await started();
    const second = await runRouteAction(askRoute.action, askNext(id, 2, "もう少し安い店"), MARKED_USER);
    expect(second.response.status).toBe(200);
    const calls = geminiCalls.length;
    const again = await runRouteAction(askRoute.action, askNext(id, 2, "もう少し安い店"), MARKED_USER);
    expect(again.response.status).toBe(200);
    const a = second.json as Record<string, unknown>;
    expect(again.json).toMatchObject({ consultationId: id, turn: 2, reply: a.reply, izakayas: a.izakayas, sources: [], turnsLeft: 1 });
    expect(geminiCalls).toHaveLength(calls);
    expect((await consultation(id)).free_turn).toBe(2);
  });

  it("2回目の送り直しでも、質問が違えば 409 conflict", async () => {
    stubApis();
    const id = await started();
    await runRouteAction(askRoute.action, askNext(id, 2, "もう少し安い店"), MARKED_USER);
    const other = await runRouteAction(askRoute.action, askNext(id, 2, "別の質問"), MARKED_USER);
    expect(other.response.status).toBe(409);
    expect(other.json).toEqual({ ok: false, error: "conflict" });
  });

  it("Google マップを使った往復の送り直しは、出典なしで返さず 409 conflict（出典は保存しないため）", async () => {
    const name = SHOP_NAMES.get(NAMED_SHOP)!;
    stubApis({
      maps: () => ({ grounding: { groundingChunks: [{ maps: { uri: "https://maps.google.com/?cid=1", title: name, placeId: NAMED_PLACE } }] } }),
    });
    const id = await started();
    const second = await runRouteAction(askRoute.action, askNext(id, 2, `${name}って開いてる？`), MARKED_USER);
    expect((second.json as { sources: unknown[] }).sources.length).toBeGreaterThan(0);
    const again = await runRouteAction(askRoute.action, askNext(id, 2, `${name}って開いてる？`), MARKED_USER);
    expect(again.response.status).toBe(409);
    expect(again.json).toEqual({ ok: false, error: "conflict" });
  });

  it("3往復で答え、3往復目で finished にして文を消す。4回目は 409 conflict", async () => {
    stubApis();
    const id = await started();
    const second = await runRouteAction(askRoute.action, askNext(id, 2, "もっと安い店は？"), MARKED_USER);
    expect(second.json).toMatchObject({ ok: true, turn: 2, turnsLeft: 1 });
    // 2回目の要求の資料に、前の往復の質問と答えが入る
    expect(geminiCalls[1]!.body).toContain("1往復目の質問: 静かな店");
    const third = await runRouteAction(askRoute.action, askNext(id, 3, "ほかには？"), MARKED_USER);
    expect(third.json).toMatchObject({ ok: true, turn: 3, turnsLeft: 0, reply: "ここがええヨ" });
    expect(await consultation(id)).toMatchObject({ status: "finished", free_turn: 3, gemini_calls: 3, embed_calls: 3 });
    expect((await freeTurns(id)).map((turn) => [turn.question, turn.reply])).toEqual([
      [null, null],
      [null, null],
      [null, null],
    ]);
    const fourth = await runRouteAction(askRoute.action, askNext(id, 3, "まだある？"), MARKED_USER);
    expect(fourth.response.status).toBe(409);
  });

  it("往復の番号の食い違いは 409 conflict、ほかの人の相談は 404", async () => {
    stubApis();
    const id = await started();
    expect((await runRouteAction(askRoute.action, askNext(id, 3, "x"), MARKED_USER)).response.status).toBe(409);
    expect((await runRouteAction(askRoute.action, askNext(id, 2, "x"), USER_2)).response.status).toBe(404);
  });

  it("新しい相談で文が消えたら 409 expired（Gemini を呼ばない）", async () => {
    stubApis();
    const id = await started();
    await runRouteAction(askRoute.action, askFirst("べつの相談"), MARKED_USER);
    const calls = geminiCalls.length;
    const outcome = await runRouteAction(askRoute.action, askNext(id, 2, "続き"), MARKED_USER);
    expect(outcome.response.status).toBe(409);
    expect(outcome.json).toEqual({ ok: false, error: "expired" });
    expect(geminiCalls).toHaveLength(calls);
  });

  it("最後の往復から1時間を過ぎたら 409 expired で、この要求で文を消す", async () => {
    stubApis();
    const id = await started();
    vi.setSystemTime(new Date(NOW.getTime() + 61 * 60 * 1000));
    const outcome = await runRouteAction(askRoute.action, askNext(id, 2, "続き"), MARKED_USER);
    expect(outcome.json).toEqual({ ok: false, error: "expired" });
    expect((await consultation(id)).texts_cleared_at).not.toBeNull();
    expect((await freeTurns(id))[0]).toMatchObject({ question: null, reply: null });
  });

  it("2回目の生成の失敗では、往復の番号を進めず、もう一度送れる", async () => {
    stubApis({ gemini: (index) => (index === 1 ? { status: 500 } : {}) });
    const id = await started();
    const failed = await runRouteAction(askRoute.action, askNext(id, 2, "続き"), MARKED_USER);
    expect(failed.response.status).toBe(502);
    expect(await consultation(id)).toMatchObject({ status: "in_progress", free_turn: 1, gemini_calls: 2 });
    const retried = await runRouteAction(askRoute.action, askNext(id, 2, "続き"), MARKED_USER);
    expect(retried.json).toMatchObject({ ok: true, turn: 2 });
  });
});

// 2026-12-27: Gemini は道具と JSON の形を一緒に受けない（400）ので、JSON の答えと Google マップだけの文章を同時に呼ぶ
describe("Google マップ（US3）", () => {
  const name = SHOP_NAMES.get(NAMED_SHOP)!;
  const GROUNDING = { groundingChunks: [{ maps: { uri: "https://maps.google.com/?cid=123", title: name, placeId: NAMED_PLACE } }, { maps: { uri: "http://insecure", title: "x", placeId: NAMED_PLACE } }] };
  const base = { output: { reply: "サイトだけの答えだヨ", picks: [{ id: NAMED_SHOP, reason: "ここ" }] } };
  const idOf = (outcome: { json: unknown }) => (outcome.json as { consultationId: number }).consultationId;

  it("質問に載せている店の店名があれば、Google マップだけの文章も呼び、その文章と出典・JSON のカードを返す。出典は D1 に保存しない", async () => {
    stubApis({ gemini: () => base, maps: () => ({ output: "夜 **23時** まで開いてるみたいだヨ", grounding: GROUNDING }) });
    const outcome = await runRouteAction(askRoute.action, askFirst(`${name}は何時まで？`), MARKED_USER);
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toMatchObject({
      reply: "夜 23時 まで開いてるみたいだヨ",
      izakayas: [{ id: NAMED_SHOP, reason: "ここ" }],
      sources: [{ uri: "https://maps.google.com/?cid=123", title: name }],
    });
    expect(geminiCalls).toHaveLength(1);
    expect(mapsCalls).toHaveLength(1);
    const sent = JSON.parse(mapsCalls[0]!.body) as { generationConfig: object; contents: { parts: { text: string }[] }[] };
    expect(sent.generationConfig).not.toHaveProperty("responseFormat");
    expect(sent).not.toHaveProperty("toolConfig");
    // 調べるのは聞かれた店だけ
    expect([...sent.contents[0]!.parts[0]!.text.matchAll(/番号 (\d+)｜/g)].map((m) => Number(m[1]))).toEqual([NAMED_SHOP]);
    expect(await consultation(idOf(outcome))).toMatchObject({ maps_calls: 1, gemini_calls: 2, input_tokens: 10000, output_tokens: 800 });
    expect((await freeTurns(idOf(outcome)))[0]).toMatchObject({ reply: "夜 23時 まで開いてるみたいだヨ", maps_used: 1 });
    const dump = JSON.stringify((await env.DB.prepare(`SELECT * FROM oji_free_turns`).all()).results);
    expect(dump).not.toContain("maps.google.com");
    expect(expectOneOjiLine(outcome)).toMatchObject({ geminiStatus: 200, maps: true, mapsStatus: 200, sources: 1, fallback: false });
    expectNoUserValuesSent([...geminiCalls, ...mapsCalls]);
    // 店の place_id は突き合わせだけに使い、Gemini に送らない
    for (const call of [...geminiCalls, ...mapsCalls]) expect(call.body).not.toContain("synthetic-place-");
  });

  // 2026-12-27 の staging で、同じ名前の別の店の定休日を出典つきで答えた
  it("出典が聞かれた店と違う店（同じ名前の別の店）なら、その文章を使わず、サイトだけの答えを返す", async () => {
    const other = { groundingChunks: [{ maps: { uri: "https://maps.google.com/?cid=999", title: name, placeId: "other-place" } }] };
    stubApis({ gemini: () => base, maps: () => ({ output: "水曜日が休みだヨ", grounding: other }) });
    const outcome = await runRouteAction(askRoute.action, askFirst(`${name}の定休日は？`), MARKED_USER);
    expect(outcome.json).toMatchObject({ reply: "サイトだけの答えだヨ", sources: [] });
    expect((await freeTurns(idOf(outcome)))[0]).toMatchObject({ maps_used: 0 });
    expect(expectOneOjiLine(outcome)).toMatchObject({ maps: true, mapsStatus: 200, sources: 0, fallback: false, otherPlace: true });
  });

  it("店選びの質問では Google マップを呼ばない", async () => {
    stubApis();
    const outcome = await runRouteAction(askRoute.action, askFirst("安くて静かな店"), MARKED_USER);
    expect(mapsCalls).toHaveLength(0);
    expect(expectOneOjiLine(outcome)).not.toHaveProperty("mapsStatus");
  });

  it("前の店を指す言葉と前の往復の店があれば、その店を調べる", async () => {
    stubApis();
    const first = await runRouteAction(askRoute.action, askFirst("安くて静かな店"), MARKED_USER);
    await runRouteAction(askRoute.action, askNext(idOf(first), 2, "そこは何時まで？"), MARKED_USER);
    expect(mapsCalls).toHaveLength(1);
    const picked = (first.json as { izakayas: { id: number }[] }).izakayas.map((shop) => shop.id);
    expect([...mapsCalls[0]!.body.matchAll(/番号 (\d+)｜/g)].map((m) => Number(m[1]))).toEqual(picked);
  });

  it.each([
    ["断られた（400）", { status: 400 }, 400, true],
    ["時間切れ", { throwTimeout: true }, undefined, true],
    ["リンクを含む文章", { output: "http://example.com を見てネ", grounding: GROUNDING }, 200, true],
    ["出典が0件（規約の出典を出せないので使わない）", { output: "23時までだヨ" }, 200, false],
  ])("Google マップの文章が使えないとき（%s）は、サイトだけの答えを出典なしで返す", async (_label, plan, mapsStatus, fallback) => {
    stubApis({ gemini: () => base, maps: () => plan });
    const outcome = await runRouteAction(askRoute.action, askFirst(`${name}って開いてる？`), MARKED_USER);
    expect(outcome.response.status).toBe(200);
    expect(outcome.json).toMatchObject({ reply: "サイトだけの答えだヨ", sources: [] });
    expect((await freeTurns(idOf(outcome)))[0]).toMatchObject({ maps_used: 0 });
    const log = expectOneOjiLine(outcome);
    expect(log).toMatchObject({ geminiStatus: 200, maps: true, sources: 0, fallback });
    expect(log.mapsStatus).toBe(mapsStatus);
  });

  it("JSON の答えが失敗したら、Google マップの文章があっても失敗の知らせ。使った回数は両方足す", async () => {
    stubApis({ gemini: () => ({ status: 500 }), maps: () => ({ grounding: GROUNDING }) });
    const outcome = await runRouteAction(askRoute.action, askFirst(`${name}って開いてる？`), MARKED_USER);
    expect(outcome.response.status).toBe(502);
    expect((await env.DB.prepare(`SELECT status, gemini_calls, maps_calls FROM oji_consultations`).first<Row>())!).toEqual({ status: "failed", gemini_calls: 2, maps_calls: 1 });
  });
});
