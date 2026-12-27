// 相談の口の経路のテストの共通の部品（test/oji-consultations-route.test.ts・test/oji-answers-route.test.ts。specs/010-oji-consult の tasks.md T019・T020）。
// - D1 は合成データ（scripts/seed/synthetic.ts）で作り直す。相談のテーブルは users・izakayas より先に消す
// - Gemini は fetch を差し替える。差し替えた fetch は、generativelanguage.googleapis.com の想定の要求のほかは失敗にする（書き忘れで本物を呼ばないように）
// - vitest は .dev.vars を読むので、env の GEMINI_API_KEY は偽の値（test-gemini-key）か無しに、いつも上書きする（tasks.md の共通の決まり）
// - 時計は Date だけを偽にして固定する（経路の関数は new Date() を1回だけ取る）
// - 経路は action を直接呼び、userContext にログイン中のユーザーを入れる
// - F11（specs/011-oji-variety の research.md R-02）: 経路の乱数（cryptoRandom が使う crypto.getRandomValues）を、決まった列に差し替える
//   （fixRandom）。毎回のテストの前は、いつも 0.99 を返す列にする（おまかせの問が出ない。F10 のテストの期待が変わらないように）
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { expect, vi } from "vitest";

import { userContext, type SessionUser } from "../../app/lib/auth/user-context";
import { toDbDateTime } from "../../app/lib/db-datetime";
import type { Random } from "../../app/lib/oji/random";
import { buildSeedStatements, syntheticReviewStatements } from "../../scripts/seed/seed-sql.ts";

export const ORIGIN = "https://nishinari.example";
export const SEED_TIME = new Date("2026-12-06T03:00:00.000Z");
/** 日本時間 2026-12-16 の昼 */
export const NOW = new Date("2026-12-16T03:00:00.000Z");
export const DAY = "2026-12-16";
/** NOW の次の日本時間 0 時（UTC の 15 時） */
export const RETRY_AT = "2026-12-16T15:00:00.000Z";

export const FAKE_KEY = "test-gemini-key";
export const GEMINI_MODEL = "gemini-3.5-flash-lite";
export const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

/** ログに出ないこと・Gemini に渡らないことを確かめる、合成のユーザー（番号は目立つ値） */
export const MARKED_USER_ID = 987_654;
export const MARKED_USER_NAME = "合成のおぢ相談者めじるし";
export const MARKED_GOOGLE_SUB = "synthetic-oji-google-sub-marker";
export const MARKED_EMAIL = "oji-marker@synthetic.example";
export const MARKED_SESSION = "synthetic-oji-session-value-marker";
export const MARKED_CSRF = "synthetic-oji-csrf-value-marker";
export const MARKED_USER: SessionUser = { id: MARKED_USER_ID, name: MARKED_USER_NAME };

export const USER_1: SessionUser = { id: 1, name: "合成ユーザー1" };
export const USER_2: SessionUser = { id: 2, name: "合成ユーザー2" };

// F25: 自由に聞くの往復（oji_free_turns）は相談を参照するので先に消す。ベクトルはクチコミと店を参照するので、クチコミ・店より先に消す
export const OJI_TABLES = ["oji_free_turns", "oji_recommendations", "oji_consultation_turns", "oji_consultations"];
const TABLES = [...OJI_TABLES, "oji_review_embeddings", "oji_shop_embeddings", "izakaya_reviews", "sessions", "favorites", "plan_items", "izakaya_tags", "plans", "users", "izakayas", "tags", "db_meta", "sqlite_sequence"];

const mutableEnv = env as unknown as Record<string, string | undefined>;
const originalKey = mutableEnv.GEMINI_API_KEY;

let uuidCounter = 0;
/** 合成の requestId（UUID の形） */
export function newRequestId(): string {
  uuidCounter += 1;
  return `00000000-0000-4000-8000-${uuidCounter.toString(16).padStart(12, "0")}`;
}

/** 毎回のテストの前: D1 を合成データで作り直し、目印のユーザーを足し、キーを偽の値にし、時計を固定する */
export async function resetOjiRouteTest(): Promise<void> {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  await env.DB.batch([...buildSeedStatements(SEED_TIME), ...syntheticReviewStatements()].map((s) => env.DB.prepare(s)));
  await env.DB.prepare(`INSERT INTO users (id, name, google_sub, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)`)
    .bind(MARKED_USER_ID, MARKED_USER_NAME, MARKED_GOOGLE_SUB, toDbDateTime(SEED_TIME))
    .run();
  setGeminiKey(FAKE_KEY);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  fixRandom(() => 0.99);
}

/** 毎回のテストの後: 差し替えと時計とキーを戻す */
export function restoreOjiRouteTest(): void {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setGeminiKey(originalKey);
}

/** ほかのファイルのテストが users・izakayas を消せるように、相談の行を残さない（afterAll） */
export async function clearOjiTables(): Promise<void> {
  await env.DB.batch(OJI_TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
}

/** env の GEMINI_API_KEY を上書きする（undefined なら消す） */
export function setGeminiKey(value: string | undefined): void {
  if (value === undefined) delete mutableEnv.GEMINI_API_KEY;
  else mutableEnv.GEMINI_API_KEY = value;
}

// ---- 乱数の差し替え（F11） ---------------------------------------------------------------------

const UINT32_RANGE = 4_294_967_296;

/**
 * 経路の乱数を決まった列にする（crypto.getRandomValues を差し替える。Uint32Array の各要素に random() の値を入れる）。
 * 呼ばれた回数を返す（引き直さないことの確かめ）。経路が受け取る値は quantized(random) と同じ
 */
export function fixRandom(random: Random): { calls: () => number } {
  const spy = vi.spyOn(crypto, "getRandomValues").mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
    if (array instanceof Uint32Array) {
      for (let i = 0; i < array.length; i += 1) array[i] = Math.floor(random() * UINT32_RANGE);
    }
    return array;
  });
  spy.mockClear();
  return { calls: () => spy.mock.calls.length };
}

/** fixRandom に渡した列を、経路が受け取る値（32 ビットの整数を経た値）にする（テストの期待を作るため） */
export function quantized(random: Random): Random {
  return () => Math.floor(random() * UINT32_RANGE) / UINT32_RANGE;
}

/** 相談の行の variety_json を書き換える（null は NULL） */
export async function setVarietyJson(consultationId: number, json: string | null): Promise<void> {
  await env.DB.prepare(`UPDATE oji_consultations SET variety_json = ?1 WHERE id = ?2`).bind(json, consultationId).run();
}

/** 相談の行の variety_json を読む */
export async function varietyJsonOf(consultationId: number): Promise<string | null> {
  const row = await env.DB.prepare(`SELECT variety_json FROM oji_consultations WHERE id = ?1`).bind(consultationId).first<{ variety_json: string | null }>();
  return row?.variety_json ?? null;
}

/** Gemini への要求の本文から、利用者の欄の文と、答えの形（schema）を取り出す */
export function sentPrompt(captured: CapturedGemini): { text: string; schema: Record<string, unknown> } {
  const request = JSON.parse(captured.body) as {
    contents: { parts: { text: string }[] }[];
    generationConfig: { responseFormat: { text: { schema: Record<string, unknown> } } };
  };
  return { text: request.contents[0]!.parts[0]!.text, schema: request.generationConfig.responseFormat.text.schema };
}

/** 資料の欄（<<<資料>>> から <<<資料ここまで>>> まで）の文 */
export function dataSectionOf(text: string): string {
  const start = text.indexOf("<<<資料>>>");
  const end = text.indexOf("<<<資料ここまで>>>");
  expect(start, "資料の欄の始め").toBeGreaterThanOrEqual(0);
  expect(end, "資料の欄の終わり").toBeGreaterThan(start);
  return text.slice(start, end);
}

// ---- Gemini の差し替え -------------------------------------------------------------------------

/** 差し替えた fetch が受けた要求（宛先・方法・ヘッダー・本文の文字列） */
export type CapturedGemini = { url: string; method: string | undefined; headers: [string, string][]; body: string };

/** Gemini の 200 の応答（答えの JSON を text に入れる） */
export function geminiResponse(output: unknown, options: { finishReason?: string; usage?: Record<string, number> } = {}): Response {
  return Response.json({
    candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(output) }] }, finishReason: options.finishReason ?? "STOP" }],
    usageMetadata: options.usage ?? { promptTokenCount: 3000, candidatesTokenCount: 150, thoughtsTokenCount: 40, totalTokenCount: 3190 },
  });
}

/** 上の応答のトークンの数（入力 3000、出力 150 + 40） */
export const USAGE = { inputTokens: 3000, outputTokens: 190 };

/**
 * fetch を差し替える。respond は呼ばれた順の番号（0 から）を受ける。想定の宛先（ENDPOINT）でなければ失敗にする。
 * 受けた要求を返す配列に積む
 */
export function stubGemini(respond: (index: number) => Promise<Response> | Response): CapturedGemini[] {
  const captured: CapturedGemini[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== ENDPOINT) throw new Error(`想定の外の宛先: ${url}`);
    const headers = [...new Headers(init?.headers).entries()];
    captured.push({ url, method: init?.method, headers, body: String(init?.body ?? "") });
    return respond(captured.length - 1);
  });
  return captured;
}

/** 呼ばれたら失敗にする fetch（Gemini を呼ばないことの確かめ） */
export function stubNoFetch(): { calls: () => number } {
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("Gemini を呼ばないはずの要求で fetch が呼ばれた");
  });
  return { calls: () => spy.mock.calls.length };
}

/** 打ち切り（AbortSignal.timeout の失敗と同じ名前の DOMException） */
export function timeoutError(): DOMException {
  return new DOMException("The operation was aborted due to timeout", "TimeoutError");
}

// ---- 経路の呼び出し -----------------------------------------------------------------------------

type Handler = (args: unknown) => unknown;

export function contextWith(user: SessionUser | null): RouterContextProvider {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

/** 目印の Cookie と CSRF の値を付けた、JSON の要求 */
export function jsonRequest(path: string, body: unknown, options: { method?: string; contentType?: string | null } = {}): Request {
  const method = options.method ?? "POST";
  const headers: Record<string, string> = {
    Cookie: `__Host-session=${MARKED_SESSION}; __Host-csrf=${MARKED_CSRF}`,
    "X-CSRF-Token": MARKED_CSRF,
    Origin: ORIGIN,
    "X-Synthetic-Email": MARKED_EMAIL,
  };
  if (options.contentType !== null) headers["Content-Type"] = options.contentType ?? "application/json";
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: method === "GET" || method === "HEAD" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** 経路の結果（返した Response と、出たログの type: "oji" の行・type: "error" の行） */
export type RouteOutcome = {
  response: Response;
  thrown: boolean;
  json: unknown;
  ojiLines: string[];
  errorLines: string[];
};

/**
 * action を呼ぶ。返した Response か投げた Response を受け、ログ（console.log・console.error）を集める。
 * どの応答にも Cache-Control: no-store があることを、ここで確かめる
 */
export async function runRouteAction(action: unknown, request: Request, user: SessionUser | null): Promise<RouteOutcome> {
  const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  let value: unknown;
  let thrown = false;
  try {
    value = await (action as Handler)({ request, context: contextWith(user), params: {} });
  } catch (error) {
    value = error;
    thrown = true;
  }
  const lines = logSpy.mock.calls.map((call) => String(call[0]));
  const errorLines = errorSpy.mock.calls.map((call) => String(call[0]));
  logSpy.mockRestore();
  errorSpy.mockRestore();
  expect(value).toBeInstanceOf(Response);
  const response = value as Response;
  expect(response.headers.get("Cache-Control"), "Cache-Control").toBe("no-store");
  const text = await response.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  const ojiLines = lines.filter((line) => {
    try {
      return (JSON.parse(line) as { type?: unknown }).type === "oji";
    } catch {
      return false;
    }
  });
  return { response, thrown, json, ojiLines, errorLines };
}

/** type: "oji" の行がちょうど1つで、決まった項目だけを持ち、ユーザーの番号・相談の番号・本文の文を含まないこと。行の中身を返す */
export function expectOneOjiLine(outcome: RouteOutcome, forbidden: string[] = []): Record<string, unknown> {
  expect(outcome.ojiLines, "type: oji の行").toHaveLength(1);
  const line = outcome.ojiLines[0]!;
  const log = JSON.parse(line) as Record<string, unknown>;
  for (const key of Object.keys(log)) {
    expect(["type", "step", "result", "geminiStatus", "ms", "inputTokens", "outputTokens", "maps", "sources", "fallback", "mapsStatus", "otherPlace", "missed"], key).toContain(key);
  }
  for (const value of [String(MARKED_USER_ID), MARKED_USER_NAME, MARKED_SESSION, MARKED_CSRF, MARKED_EMAIL, "consultationId", ...forbidden]) {
    expect(line.includes(value), `ログに ${value}`).toBe(false);
  }
  return log;
}

/** 目印のユーザーの値が、Gemini への要求（本文とヘッダー）に無いこと。ヘッダーは content-type と x-goog-api-key の2つだけ */
export function expectNoUserValuesSent(captured: CapturedGemini[]): void {
  expect(captured.length).toBeGreaterThan(0);
  for (const request of captured) {
    expect(request.headers.map(([name]) => name).sort()).toEqual(["content-type", "x-goog-api-key"]);
    const sent = `${request.body}\n${JSON.stringify(request.headers)}`;
    for (const value of [String(MARKED_USER_ID), MARKED_USER_NAME, MARKED_GOOGLE_SUB, MARKED_EMAIL, MARKED_SESSION, MARKED_CSRF]) {
      expect(sent.includes(value), `Gemini への要求に ${value}`).toBe(false);
    }
  }
}

// ---- D1 の読み ----------------------------------------------------------------------------------

export type ConsultationRow = {
  id: number;
  user_id: number;
  request_id: string;
  locale: string;
  status: string;
  counted: number;
  day_jst: string;
  gemini_calls: number;
  input_tokens: number;
  output_tokens: number;
};

export async function consultationRows(): Promise<ConsultationRow[]> {
  return (
    await env.DB.prepare(
      `SELECT id, user_id, request_id, locale, status, counted, day_jst, gemini_calls, input_tokens, output_tokens FROM oji_consultations ORDER BY id`,
    ).all<ConsultationRow>()
  ).results;
}

export type TurnRow = { consultation_id: number; turn_no: number; greeting: string | null; question: string; choices_json: string; answer_index: number | null };

export async function turnRows(): Promise<TurnRow[]> {
  return (
    await env.DB.prepare(
      `SELECT consultation_id, turn_no, greeting, question, choices_json, answer_index FROM oji_consultation_turns ORDER BY consultation_id, turn_no`,
    ).all<TurnRow>()
  ).results;
}

export async function recommendationRows(): Promise<{ consultation_id: number; izakaya_id: number; position: number; reason: string }[]> {
  return (
    await env.DB.prepare(`SELECT consultation_id, izakaya_id, position, reason FROM oji_recommendations ORDER BY consultation_id, position`).all<{
      consultation_id: number;
      izakaya_id: number;
      position: number;
      reason: string;
    }>()
  ).results;
}

/** 相談の行を直接入れる（数えの準備・二重送信の準備）。番号を返す */
export async function insertConsultation(
  userId: number,
  options: { requestId?: string; status?: string; counted?: 0 | 1; day?: string; geminiCalls?: number; locale?: "ja" | "en" } = {},
): Promise<number> {
  const row = await env.DB.prepare(
    `INSERT INTO oji_consultations (user_id, request_id, locale, status, counted, day_jst, gemini_calls, input_tokens, output_tokens, created_at, updated_at) ` +
      `VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, 0, ?8, ?8) RETURNING id`,
  )
    .bind(
      userId,
      options.requestId ?? newRequestId(),
      options.locale ?? "ja",
      options.status ?? "recommended",
      options.counted ?? 1,
      options.day ?? DAY,
      options.geminiCalls ?? 0,
      toDbDateTime(NOW),
    )
    .first<{ id: number }>();
  return row!.id;
}

/** やりとりの行を直接入れる */
export async function insertTurn(
  consultationId: number,
  turnNo: number,
  options: { greeting?: string | null; question?: string; choices?: string[]; answerIndex?: number | null } = {},
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO oji_consultation_turns (consultation_id, turn_no, greeting, question, choices_json, answer_index, created_at, answered_at) ` +
      `VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
  )
    .bind(
      consultationId,
      turnNo,
      options.greeting === undefined ? (turnNo === 1 ? "やあ、おぢだヨ" : null) : options.greeting,
      options.question ?? `合成の質問${turnNo}`,
      JSON.stringify(options.choices ?? [`合成の答え${turnNo}-0`, `合成の答え${turnNo}-1`, `合成の答え${turnNo}-2`]),
      options.answerIndex ?? null,
      toDbDateTime(NOW),
      options.answerIndex === undefined || options.answerIndex === null ? null : toDbDateTime(NOW),
    )
    .run();
}

/** 相談の行を、合成の users を足して n 件入れる（サイトの上限の準備）。ユーザーは番号 from から */
export async function fillSiteLimit(from: number, users: number, perUser: number): Promise<void> {
  const ids = Array.from({ length: users }, (_, i) => from + i);
  await env.DB.batch(
    ids.map((id) =>
      env.DB.prepare(`INSERT INTO users (id, name, google_sub, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)`).bind(
        id,
        `合成ユーザー${id}`,
        `synthetic-oji-route-user-${id}`,
        toDbDateTime(SEED_TIME),
      ),
    ),
  );
  const statements = ids.flatMap((id) =>
    Array.from({ length: perUser }, () =>
      env.DB.prepare(
        `INSERT INTO oji_consultations (user_id, request_id, locale, status, counted, day_jst, gemini_calls, input_tokens, output_tokens, created_at, updated_at) ` +
          `VALUES (?1, ?2, 'ja', 'recommended', 1, ?3, 4, 0, 0, ?4, ?4)`,
      ).bind(id, newRequestId(), DAY, toDbDateTime(NOW)),
    ),
  );
  for (let i = 0; i < statements.length; i += 50) await env.DB.batch(statements.slice(i, i + 50));
}
