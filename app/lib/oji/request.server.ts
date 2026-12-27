// 相談の口の要求の本文の読み方（specs/010-oji-consult の contracts/http.md の 2・3、research.md R-05、FR-017a）。
// - 本文は JSON（Content-Type の種類が application/json）で 1,024 バイトまで（app/lib/read-limited-body.ts。申告された長さが上限を超えるなら読まない）
// - 決めた項目だけを受ける（zod の strict。ほかの項目があれば断る）。ユーザーの値（番号・メールなど）は本文で受けない（FR-017b）
// - どの誤り（大きすぎる・JSON でない・形が違う）も invalid。投げない
// - F11（specs/011-oji-variety の contracts/http.md の 3・4）: きまぐれ（POST /oji/pick）とほかの店も（POST /oji/others）の本文を足した
// - F25（specs/025-oji-rag の contracts/http.md の 2、research.md R-03）: 自由に聞く（POST /oji/ask）の本文を足した。上限は 8,192 バイト（200 書記素の質問が収まる大きさ。PR #128 のレビューで 4,096 から上げた）
//   （200 書記素の質問〈絵文字の合成を含む〉のため）。質問の文の整え方は free-question.ts（ここでは文字列であることだけを見る）
import { z } from "zod";

import { readLimitedBody } from "../read-limited-body";

/** 本文の上限（バイト） */
export const OJI_BODY_MAX_BYTES = 1_024;
/** 自由に聞くの本文の上限（バイト。F25） */
export const OJI_ASK_BODY_MAX_BYTES = 8_192;

/** 相談を始める本文（POST /oji/consultations） */
export type OjiStartBody = { requestId: string; locale: "ja" | "en" };
/** 答える本文（POST /oji/answers） */
export type OjiAnswerBody = { consultationId: number; turn: 1 | 2 | 3; choice: number };
/** きまぐれの本文（POST /oji/pick。F11） */
export type OjiPickBody = { consultationId: number };
/** ほかの店もの本文（POST /oji/others。F11。round は 1 か 2） */
export type OjiOthersBody = { consultationId: number; round: 1 | 2 };
/** 自由に聞くの本文（POST /oji/ask。F25）。1回目は requestId と locale、2・3回目は consultationId */
export type OjiAskBody =
  | { turn: 1; requestId: string; locale: "ja" | "en"; question: string }
  | { turn: 2 | 3; consultationId: number; question: string };

export type OjiBodyResult<T> = { ok: true; body: T } | { ok: false; error: "invalid" };

const startSchema = z.strictObject({
  requestId: z.uuid(),
  locale: z.enum(["ja", "en"]),
});

const consultationIdSchema = z.int().min(1).max(999_999_999);

const answerSchema = z.strictObject({
  consultationId: consultationIdSchema,
  turn: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  choice: z.int().min(0).max(4),
});

const pickSchema = z.strictObject({ consultationId: consultationIdSchema });

const askFirstSchema = z.strictObject({
  requestId: z.uuid(),
  locale: z.enum(["ja", "en"]),
  turn: z.literal(1),
  question: z.string(),
});

const askNextSchema = z.strictObject({
  consultationId: consultationIdSchema,
  turn: z.union([z.literal(2), z.literal(3)]),
  question: z.string(),
});

const othersSchema = z.strictObject({
  consultationId: consultationIdSchema,
  round: z.union([z.literal(1), z.literal(2)]),
});

/** Content-Type の種類（; 以降の付け足しを除き、小文字にしたもの）が application/json か */
function isJsonContentType(contentType: string | null): boolean {
  if (contentType === null) return false;
  return contentType.split(";")[0]!.trim().toLowerCase() === "application/json";
}

/** 申告された長さが、上限を超える・数でないなら偽（読まずに断る）。無いときは真（読みながら上限で止める） */
function isDeclaredSizeAcceptable(request: Request, maxBytes: number): boolean {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength === null) return true;
  return /^\d+$/.test(contentLength) && Number(contentLength) <= maxBytes;
}

/** 本文を JSON として読む。読めないときは undefined（JSON の null と分ける） */
async function readJson(request: Request, maxBytes: number = OJI_BODY_MAX_BYTES): Promise<unknown> {
  if (!isJsonContentType(request.headers.get("Content-Type"))) return undefined;
  if (!isDeclaredSizeAcceptable(request, maxBytes)) return undefined;
  try {
    const bytes = await readLimitedBody(request, maxBytes);
    if (bytes === null) return undefined;
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return undefined;
  }
}

/** 相談を始める本文を読む */
export async function parseStartBody(request: Request): Promise<OjiBodyResult<OjiStartBody>> {
  const parsed = startSchema.safeParse(await readJson(request));
  return parsed.success ? { ok: true, body: { requestId: parsed.data.requestId, locale: parsed.data.locale } } : { ok: false, error: "invalid" };
}

/** 答える本文を読む */
export async function parseAnswerBody(request: Request): Promise<OjiBodyResult<OjiAnswerBody>> {
  const parsed = answerSchema.safeParse(await readJson(request));
  return parsed.success
    ? { ok: true, body: { consultationId: parsed.data.consultationId, turn: parsed.data.turn, choice: parsed.data.choice } }
    : { ok: false, error: "invalid" };
}

/** きまぐれの本文を読む（F11） */
export async function parsePickBody(request: Request): Promise<OjiBodyResult<OjiPickBody>> {
  const parsed = pickSchema.safeParse(await readJson(request));
  return parsed.success ? { ok: true, body: { consultationId: parsed.data.consultationId } } : { ok: false, error: "invalid" };
}

/** ほかの店もの本文を読む（F11） */
export async function parseOthersBody(request: Request): Promise<OjiBodyResult<OjiOthersBody>> {
  const parsed = othersSchema.safeParse(await readJson(request));
  return parsed.success ? { ok: true, body: { consultationId: parsed.data.consultationId, round: parsed.data.round } } : { ok: false, error: "invalid" };
}

/** 自由に聞くの本文を読む（F25。8,192 バイトまで。1回目と2・3回目の形のどちらか） */
export async function parseAskBody(request: Request): Promise<OjiBodyResult<OjiAskBody>> {
  const value = await readJson(request, OJI_ASK_BODY_MAX_BYTES);
  const first = askFirstSchema.safeParse(value);
  if (first.success) return { ok: true, body: { turn: 1, requestId: first.data.requestId, locale: first.data.locale, question: first.data.question } };
  const next = askNextSchema.safeParse(value);
  if (next.success) return { ok: true, body: { turn: next.data.turn, consultationId: next.data.consultationId, question: next.data.question } };
  return { ok: false, error: "invalid" };
}
