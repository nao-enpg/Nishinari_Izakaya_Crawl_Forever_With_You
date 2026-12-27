// Gemini の呼び出し（specs/010-oji-consult の contracts/gemini.md の 1・4、research.md S-07・R-04・R-07、FR-016・FR-017・FR-017b）。
// - SDK を足さず、fetch で REST の generateContent を呼ぶ。ヘッダーは content-type と x-goog-api-key の2つだけ（新しい Headers で作る。
//   Cookie・Authorization・ブラウザの値を付けない）。打ち切りは 8 秒、3問の答えから選ぶおすすめは 13 秒（AbortSignal.timeout）。1つの要求で呼ぶのは1回だけ（呼ぶ側の決まり）
// - 受けるのは OjiPromptInput と設定（モデル名・キー）だけ。ユーザー・セッション・要求（Request）の型と値は読み込まない（R-04）
// - 結果: キーが無い → 呼ばずに resting、429 → resting、打ち切り → timeout、ほかの 4xx・5xx・通信の失敗・JSON でない・検査に合わない → failed
//   （状態の番号だけを持ち、応答の文は持たない）。200 で検査を通る → 成功と、入力と出力（考えた分を含む）のトークンの数
// - E2E のビルドでは、vite.config.ts の別名でこのファイルが gemini-client.e2e.server.ts に替わる（読み込みの書き方は `~/lib/oji/gemini-client.server` の1つだけ）
// - F11（specs/011-oji-variety の contracts/gemini.md の 1・4）: 検査に、反応（wantReaction）とおすすめの種類（mode）を要求の材料から渡す。
//   おまかせの文は要求の材料に入れない（Gemini に渡さない）ので、3つ目の引数で受けて検査に渡す
import { buildFreeGeminiRequest, buildFreeMapsRequest, type OjiFreePromptInput } from "./free-prompt.server";
import {
  parseFreeOutput,
  parseFreeReply,
  parseQuestionOutput,
  parseRecommendOutput,
  readGeminiJson,
  readGeminiText,
  type OjiFreeOutput,
  type OjiQuestionOutput,
  type OjiRecommendOutput,
} from "./output.server";
import { buildGeminiRequest, choosesFromAnswers, type OjiPromptInput } from "./prompt.server";

/** 1回の呼び出しの打ち切り（ミリ秒。R-02・R-07） */
export const GEMINI_TIMEOUT_MS = 8_000;
/** 3問の答えから選ぶおすすめ（考える量 medium）の打ち切り（ミリ秒。シートの待ち 15 秒の内。2026-12-27） */
export const GEMINI_RECOMMEND_TIMEOUT_MS = 13_000;

/** 段に合わせた打ち切りの時間 */
export function geminiTimeoutMs(input: Pick<OjiPromptInput, "step" | "mode">): number {
  return choosesFromAnswers(input) ? GEMINI_RECOMMEND_TIMEOUT_MS : GEMINI_TIMEOUT_MS;
}

const ENDPOINT_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";

/** 呼び出しの設定（vars の GEMINI_MODEL と secret の GEMINI_API_KEY を、経路の関数が渡す） */
export type GeminiConfig = { model: string; apiKey: string | undefined };

/** 入力と出力（考えた分を含む）のトークンの数。分からないときは 0 */
export type GeminiUsage = { inputTokens: number; outputTokens: number };

/** 検査を通った答え */
export type OjiGeminiOutput = ({ kind: "question" } & OjiQuestionOutput) | ({ kind: "recommend" } & OjiRecommendOutput);

/** 呼び出しの結果。status は Gemini の応答の状態の番号（呼ばなかった・応答が無かったときは null） */
export type GeminiCallResult =
  | { ok: true; status: number; output: OjiGeminiOutput; usage: GeminiUsage }
  | { ok: false; reason: "resting" | "timeout" | "failed"; status: number | null; usage: GeminiUsage };

const NO_USAGE: GeminiUsage = { inputTokens: 0, outputTokens: 0 };

function tokenCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
}

/** usageMetadata の入力（promptTokenCount）と出力（candidatesTokenCount と thoughtsTokenCount の和）のトークンの数 */
function readUsage(body: unknown): GeminiUsage {
  if (typeof body !== "object" || body === null) return NO_USAGE;
  const usage = (body as { usageMetadata?: unknown }).usageMetadata;
  if (typeof usage !== "object" || usage === null) return NO_USAGE;
  const metadata = usage as { promptTokenCount?: unknown; candidatesTokenCount?: unknown; thoughtsTokenCount?: unknown };
  return {
    inputTokens: tokenCount(metadata.promptTokenCount),
    outputTokens: tokenCount(metadata.candidatesTokenCount) + tokenCount(metadata.thoughtsTokenCount),
  };
}

/** 答えの検査の、要求の材料のほかに渡すもの（F11） */
export type GeminiCheckOptions = {
  /** おまかせの問のとき、辞書のおまかせの文（相談の言語）。検査を通った選択肢の最後に足す */
  omakaseText?: string;
};

/** 答えの JSON を、段に合わせて確かめる。合わなければ null */
function checkOutput(input: OjiPromptInput, value: unknown, options: GeminiCheckOptions): OjiGeminiOutput | null {
  if (input.step === "recommend") {
    const listed = new Set((input.izakayas ?? []).map((shop) => shop.id));
    const output = parseRecommendOutput(value, listed, {
      mode: input.mode,
      wantReaction: input.wantReaction,
      // おまかせの答えは条件にしないので数えない
      questionNos: input.turns.flatMap((turn, index) => (turn.omakase ? [] : [index + 1])),
    });
    return output === null ? null : { kind: "recommend", ...output };
  }
  const output = parseQuestionOutput(value, input.step, {
    wantReaction: input.step === "next" && input.wantReaction === true,
    omakaseText: options.omakaseText,
  });
  return output === null ? null : { kind: "question", ...output };
}

/** Gemini を1回呼ぶ */
export async function callGemini(input: OjiPromptInput, config: GeminiConfig, options: GeminiCheckOptions = {}): Promise<GeminiCallResult> {
  const apiKey = config.apiKey?.trim() ?? "";
  if (apiKey === "") return { ok: false, reason: "resting", status: null, usage: NO_USAGE };

  const headers = new Headers();
  headers.set("content-type", "application/json");
  headers.set("x-goog-api-key", apiKey);

  let response: Response;
  try {
    response = await fetch(`${ENDPOINT_BASE}${encodeURIComponent(config.model)}:generateContent`, {
      method: "POST",
      headers,
      body: JSON.stringify(buildGeminiRequest(input)),
      signal: AbortSignal.timeout(geminiTimeoutMs(input)),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { ok: false, reason: timedOut ? "timeout" : "failed", status: null, usage: NO_USAGE };
  }

  if (response.status === 429) {
    await response.body?.cancel().catch(() => {});
    return { ok: false, reason: "resting", status: 429, usage: NO_USAGE };
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    return { ok: false, reason: "failed", status: response.status, usage: NO_USAGE };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    // 本文を読む途中の打ち切りも、時間切れとして扱う
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { ok: false, reason: timedOut ? "timeout" : "failed", status: 200, usage: NO_USAGE };
  }
  const usage = readUsage(body);
  const json = readGeminiJson(body);
  const output = json.ok ? checkOutput(input, json.value, options) : null;
  if (output === null) return { ok: false, reason: "failed", status: 200, usage };
  return { ok: true, status: 200, output, usage };
}

// ---- F25 自由に聞く（specs/025-oji-rag の contracts/gemini.md の 2、research.md R-04・R-08・S-01） ----

/** Google マップの出典（D1 に保存しない。タブの中の会話にだけ持つ。FR-019） */
export type OjiMapsSource = { uri: string; title: string };

type FreeCallFailure = { ok: false; reason: "resting" | "timeout" | "failed"; status: number | null; usage: GeminiUsage };
export type FreeGeminiCallResult = { ok: true; status: number; output: OjiFreeOutput; usage: GeminiUsage } | FreeCallFailure;
/**
 * Google マップだけの文章の結果。sources が空のとき（調べなかった・出典が返らなかった・別の店の出典だった）は、呼ぶ側が文章を使わない。
 * otherPlace は、出典に聞かれた店のほかの店（同じ名前の別の店など）があったこと
 */
export type FreeMapsCallResult =
  | { ok: true; status: number; reply: string; sources: OjiMapsSource[]; otherPlace: boolean; usage: GeminiUsage }
  | FreeCallFailure;

/** 出典の数の上限（画面の1行に収める） */
const MAPS_SOURCES_MAX = 5;

/** groundingMetadata.groundingChunks[].maps の uri と title（https だけ。重なりは前を残す） */
export function readMapsSources(body: unknown): OjiMapsSource[] {
  const candidate = (body as { candidates?: { groundingMetadata?: { groundingChunks?: unknown } }[] } | null)?.candidates?.[0];
  const chunks = candidate?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const sources: OjiMapsSource[] = [];
  for (const chunk of chunks) {
    const maps = (chunk as { maps?: { uri?: unknown; title?: unknown } } | null)?.maps;
    if (typeof maps?.uri !== "string" || !maps.uri.startsWith("https://")) continue;
    const title = typeof maps.title === "string" && maps.title.trim() !== "" ? maps.title.trim() : maps.uri;
    if (sources.some((source) => source.uri === maps.uri)) continue;
    sources.push({ uri: maps.uri, title: Array.from(title).slice(0, 80).join("") });
    if (sources.length >= MAPS_SOURCES_MAX) break;
  }
  return sources;
}

/**
 * 出典の店（groundingChunks[].maps.placeId）が、どれも placeIds の店か。出典が無ければ true。
 * 番号は、本物の応答では place_id のまま（2026-12-27 に確かめた）。公式文書には places/{place_id} とあるので、どちらの形も受ける
 */
function onlyAskedPlaces(body: unknown, placeIds: readonly string[]): boolean {
  const chunks = (body as { candidates?: { groundingMetadata?: { groundingChunks?: unknown } }[] } | null)?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return true;
  const asked = new Set(placeIds);
  return chunks.every((chunk) => {
    const maps = (chunk as { maps?: { placeId?: unknown } } | null)?.maps;
    return maps === undefined || (typeof maps.placeId === "string" && asked.has(maps.placeId.replace(/^places\//, "")));
  });
}

/** 自由に聞くの要求を1回送り、200 の本文（JSON を読んだもの）とトークンを返す */
async function postFree(request: object, config: GeminiConfig, timeoutMs: number): Promise<{ ok: true; body: unknown; usage: GeminiUsage } | FreeCallFailure> {
  const apiKey = config.apiKey?.trim() ?? "";
  if (apiKey === "") return { ok: false, reason: "resting", status: null, usage: NO_USAGE };
  if (timeoutMs <= 0) return { ok: false, reason: "timeout", status: null, usage: NO_USAGE };

  const headers = new Headers();
  headers.set("content-type", "application/json");
  headers.set("x-goog-api-key", apiKey);

  let response: Response;
  try {
    response = await fetch(`${ENDPOINT_BASE}${encodeURIComponent(config.model)}:generateContent`, {
      method: "POST",
      headers,
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { ok: false, reason: timedOut ? "timeout" : "failed", status: null, usage: NO_USAGE };
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    return { ok: false, reason: response.status === 429 ? "resting" : "failed", status: response.status, usage: NO_USAGE };
  }
  try {
    const body: unknown = await response.json();
    return { ok: true, body, usage: readUsage(body) };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { ok: false, reason: timedOut ? "timeout" : "failed", status: 200, usage: NO_USAGE };
  }
}

/** 自由に聞くの答え（JSON。道具なし）を1回呼ぶ */
export async function callFreeGemini(input: OjiFreePromptInput, config: GeminiConfig, timeoutMs: number): Promise<FreeGeminiCallResult> {
  const result = await postFree(buildFreeGeminiRequest(input), config, timeoutMs);
  if (!result.ok) return result;
  const json = readGeminiJson(result.body);
  const output = json.ok ? parseFreeOutput(json.value, new Set(input.izakayas.map((shop) => shop.id))) : null;
  if (output === null) return { ok: false, reason: "failed", status: 200, usage: result.usage };
  return { ok: true, status: 200, output, usage: result.usage };
}

/**
 * Google マップだけの文章を1回呼ぶ（input.izakayas は調べる店だけ）。太字の印（**）は、画面が文字のまま出すので外す。
 * placeIds は調べる店の place_id。Gemini には送らず、出典の店と突き合わせるだけに使う（同じ名前の別の店の情報を答えないため）
 */
export async function callFreeMaps(input: OjiFreePromptInput, config: GeminiConfig, timeoutMs: number, placeIds: readonly string[]): Promise<FreeMapsCallResult> {
  const result = await postFree(buildFreeMapsRequest(input), config, timeoutMs);
  if (!result.ok) return result;
  const reply = parseFreeReply((readGeminiText(result.body) ?? "").replaceAll("**", ""));
  if (reply === null) return { ok: false, reason: "failed", status: 200, usage: result.usage };
  const otherPlace = !onlyAskedPlaces(result.body, placeIds);
  return { ok: true, status: 200, reply, sources: otherPlace ? [] : readMapsSources(result.body), otherPlace, usage: result.usage };
}
