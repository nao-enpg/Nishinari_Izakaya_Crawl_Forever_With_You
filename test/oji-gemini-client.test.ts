// Gemini の呼び出しの単体テスト（app/lib/oji/gemini-client.server.ts の callGemini。specs/010-oji-consult の contracts/gemini.md の 1・4、
// research.md S-07・R-04・R-07、tasks.md T008）。
// fetch を差し替える。差し替えた fetch は、generativelanguage.googleapis.com の想定の要求のほかは失敗にする（書き忘れで本物を呼ばないように）。
// キーは偽の値（test-gemini-key）か無し。vitest は .dev.vars を読むので、env の GEMINI_API_KEY を偽の値か無しに上書きする（共通の決まり）。
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { callGemini, GEMINI_RECOMMEND_TIMEOUT_MS, GEMINI_TIMEOUT_MS, geminiTimeoutMs } from "../app/lib/oji/gemini-client.server";
import { buildGeminiRequest, type OjiPromptInput } from "../app/lib/oji/prompt.server";

const FAKE_KEY = "test-gemini-key";
const MODEL = "gemini-3.5-flash-lite";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const mutableEnv = env as unknown as Record<string, string | undefined>;
const originalKey = mutableEnv.GEMINI_API_KEY;

/** 時の情報とつまみ（F11。言葉だけ。足した項目が無ければ F10 と同じ要求） */
const TIME: OjiPromptInput["time"] = { day: "平日", band: "夜", season: "冬" };

const firstInput: OjiPromptInput = { locale: "ja", step: "first", questionNo: 1, turns: [], time: TIME, knobs: {} };
const nextInput: OjiPromptInput = {
  locale: "en",
  step: "next",
  questionNo: 2,
  turns: [{ question: "How many?", choices: ["Just me", "Two"], answer: "Two", omakase: false }],
  time: TIME,
  knobs: {},
};
const recommendInput: OjiPromptInput = {
  locale: "ja",
  step: "recommend",
  turns: nextInput.turns,
  izakayas: [
    { id: 3, name: "架空酒場いち", description: "合成", tags: [] },
    { id: 5, name: "架空酒場ご", description: "合成", tags: ["安い"] },
  ],
  time: TIME,
  knobs: {},
};

const FIRST_OUTPUT = { greeting: "やあ、おぢだヨ", question: "何人で、呑むのカナ？", choices: ["ひとり", "ふたり"] };

function geminiResponse(output: unknown, options: { finishReason?: string; usage?: Record<string, number>; status?: number } = {}): Response {
  return Response.json(
    {
      candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(output) }] }, finishReason: options.finishReason ?? "STOP" }],
      usageMetadata: options.usage ?? { promptTokenCount: 3000, candidatesTokenCount: 150, thoughtsTokenCount: 40, totalTokenCount: 3190 },
    },
    { status: options.status ?? 200 },
  );
}

type Captured = { url: string; init: RequestInit | undefined };
let captured: Captured[];

/** 差し替えた fetch。想定の宛先（ENDPOINT）でなければ失敗にする */
function stubFetch(respond: () => Promise<Response> | Response): void {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    captured.push({ url, init });
    if (url !== ENDPOINT) throw new Error(`想定の外の宛先: ${url}`);
    return respond();
  });
}

beforeEach(() => {
  captured = [];
  mutableEnv.GEMINI_API_KEY = FAKE_KEY;
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalKey === undefined) delete mutableEnv.GEMINI_API_KEY;
  else mutableEnv.GEMINI_API_KEY = originalKey;
});

const config = () => ({ model: MODEL, apiKey: mutableEnv.GEMINI_API_KEY });

describe("送り方（contracts/gemini.md の 1）", () => {
  it("送り先は generateContent の URL、方法は POST、本文は buildGeminiRequest の結果", async () => {
    stubFetch(() => geminiResponse(FIRST_OUTPUT));
    await callGemini(firstInput, config());
    expect(captured).toHaveLength(1);
    expect(captured[0]!.url).toBe(ENDPOINT);
    expect(captured[0]!.init?.method).toBe("POST");
    expect(JSON.parse(String(captured[0]!.init?.body))).toEqual(buildGeminiRequest(firstInput));
  });

  it("ヘッダーは content-type と x-goog-api-key の2つだけ（Cookie・Authorization が無い）", async () => {
    stubFetch(() => geminiResponse(FIRST_OUTPUT));
    await callGemini(firstInput, config());
    const headers = new Headers(captured[0]!.init?.headers);
    expect([...headers.keys()].sort()).toEqual(["content-type", "x-goog-api-key"]);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("x-goog-api-key")).toBe(FAKE_KEY);
    expect(headers.has("cookie")).toBe(false);
    expect(headers.has("authorization")).toBe(false);
  });

  it("signal が付いている（打ち切り）。打ち切りの時間は 8 秒", async () => {
    stubFetch(() => geminiResponse(FIRST_OUTPUT));
    await callGemini(firstInput, config());
    expect(captured[0]!.init?.signal).toBeInstanceOf(AbortSignal);
    expect(GEMINI_TIMEOUT_MS).toBe(8_000);
    // 考える量が medium のおすすめだけ 13 秒（シートの待ち 15 秒の内）
    expect(GEMINI_RECOMMEND_TIMEOUT_MS).toBe(13_000);
    expect(geminiTimeoutMs(firstInput)).toBe(8_000);
    expect(geminiTimeoutMs(recommendInput)).toBe(13_000);
    expect(geminiTimeoutMs({ ...recommendInput, mode: "others" })).toBe(13_000);
    expect(geminiTimeoutMs({ ...recommendInput, mode: "pick" })).toBe(8_000);
  });

  it("モデルの名前は設定から（URL に入る）", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.push({ url: String(input), init });
      return geminiResponse(FIRST_OUTPUT);
    });
    await callGemini(firstInput, { model: "gemini-synthetic-model", apiKey: FAKE_KEY });
    expect(captured[0]!.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-synthetic-model:generateContent");
  });
});

describe("結果の分け方（contracts/gemini.md の 4）", () => {
  it("キーが無い・空なら、呼ばずに resting", async () => {
    stubFetch(() => geminiResponse(FIRST_OUTPUT));
    delete mutableEnv.GEMINI_API_KEY;
    expect(await callGemini(firstInput, config())).toMatchObject({ ok: false, reason: "resting", status: null });
    expect(await callGemini(firstInput, { model: MODEL, apiKey: "" })).toMatchObject({ ok: false, reason: "resting" });
    expect(await callGemini(firstInput, { model: MODEL, apiKey: "   " })).toMatchObject({ ok: false, reason: "resting" });
    expect(captured).toHaveLength(0);
  });

  it("429 → resting（状態の番号を持つ）", async () => {
    stubFetch(() => Response.json({ error: { code: 429, message: "合成の上限" } }, { status: 429 }));
    expect(await callGemini(firstInput, config())).toEqual({ ok: false, reason: "resting", status: 429, usage: { inputTokens: 0, outputTokens: 0 } });
  });

  it("打ち切り（DOMException の TimeoutError）→ timeout", async () => {
    // AbortSignal.timeout は vitest の偽の時計で進まないので、差し替えた fetch が TimeoutError で失敗する形で確かめる
    stubFetch(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect(await callGemini(firstInput, config())).toEqual({ ok: false, reason: "timeout", status: null, usage: { inputTokens: 0, outputTokens: 0 } });
  });

  it.each([400, 403, 404, 500, 503])("%s → failed（状態の番号だけを持つ）", async (status) => {
    stubFetch(() => Response.json({ error: { code: status, message: "合成のエラーの文" } }, { status }));
    const result = await callGemini(firstInput, config());
    expect(result).toEqual({ ok: false, reason: "failed", status, usage: { inputTokens: 0, outputTokens: 0 } });
    expect(JSON.stringify(result)).not.toContain("合成のエラーの文");
  });

  it("通信の失敗（TimeoutError 以外の例外・AbortError）→ failed", async () => {
    stubFetch(() => {
      throw new TypeError("合成の通信の失敗");
    });
    expect(await callGemini(firstInput, config())).toMatchObject({ ok: false, reason: "failed", status: null });
    vi.restoreAllMocks();
    stubFetch(() => {
      throw new DOMException("aborted", "AbortError");
    });
    expect(await callGemini(firstInput, config())).toMatchObject({ ok: false, reason: "failed", status: null });
  });

  it("200 で本文が JSON でない → failed", async () => {
    stubFetch(() => new Response("not json", { status: 200, headers: { "content-type": "application/json" } }));
    expect(await callGemini(firstInput, config())).toMatchObject({ ok: false, reason: "failed", status: 200 });
  });

  it("200 で検査に合わない（形の崩れ・finishReason が STOP でない）→ failed。使ったトークンの数は持つ", async () => {
    stubFetch(() => geminiResponse({ question: "あいさつが無い", choices: ["a", "b"] }));
    expect(await callGemini(firstInput, config())).toEqual({
      ok: false,
      reason: "failed",
      status: 200,
      usage: { inputTokens: 3000, outputTokens: 190 },
    });
    vi.restoreAllMocks();
    stubFetch(() => geminiResponse(FIRST_OUTPUT, { finishReason: "MAX_TOKENS" }));
    expect(await callGemini(firstInput, config())).toMatchObject({ ok: false, reason: "failed", status: 200 });
  });

  it("200 で検査を通る（first）→ 成功と、入力と出力（考えた分を含む）のトークンの数", async () => {
    stubFetch(() => geminiResponse(FIRST_OUTPUT));
    expect(await callGemini(firstInput, config())).toEqual({
      ok: true,
      status: 200,
      output: { kind: "question", greeting: FIRST_OUTPUT.greeting, question: FIRST_OUTPUT.question, choices: FIRST_OUTPUT.choices },
      usage: { inputTokens: 3000, outputTokens: 190 },
    });
  });

  it("200 で検査を通る（next）→ あいさつは null", async () => {
    stubFetch(() => geminiResponse({ question: "Hungry?", choices: ["Very", "A bit"] }, { usage: { promptTokenCount: 3200, candidatesTokenCount: 100 } }));
    expect(await callGemini(nextInput, config())).toEqual({
      ok: true,
      status: 200,
      output: { kind: "question", greeting: null, question: "Hungry?", choices: ["Very", "A bit"] },
      usage: { inputTokens: 3200, outputTokens: 100 },
    });
  });

  it("200 で検査を通る（recommend）→ 渡した店に絞ったおすすめ", async () => {
    stubFetch(() =>
      geminiResponse({
        intro: "この2軒ダヨ",
        picks: [
          { id: 5, reason: "安いヨ" },
          { id: 99, reason: "載っていない店" },
        ],
      }),
    );
    expect(await callGemini(recommendInput, config())).toMatchObject({
      ok: true,
      output: { kind: "recommend", intro: "この2軒ダヨ", picks: [{ id: 5, reason: "安いヨ" }] },
    });
  });

  it("recommend で載っている店が1店も残らなければ failed", async () => {
    stubFetch(() => geminiResponse({ intro: "この店ダヨ", picks: [{ id: 99, reason: "無い店" }] }));
    expect(await callGemini(recommendInput, config())).toMatchObject({ ok: false, reason: "failed", status: 200 });
  });

  it("usageMetadata が無い・数でないときは 0 として数える", async () => {
    stubFetch(() =>
      Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(FIRST_OUTPUT) }] }, finishReason: "STOP" }] }),
    );
    expect(await callGemini(firstInput, config())).toMatchObject({ ok: true, usage: { inputTokens: 0, outputTokens: 0 } });
  });
});

// ここから F11（specs/011-oji-variety の contracts/gemini.md の 4、research.md R-06・R-09〜R-11、tasks.md T018）。
// 検査の選びもの（反応・おすすめの種類）は要求の材料（OjiPromptInput）から、おまかせの文は3つ目の引数から渡す。
describe("F11: 検査の選びもの", () => {
  it("next で反応を求めたら、反応つきで返す（合わない反応は null で、質問は通す）", async () => {
    stubFetch(() => geminiResponse({ question: "Hungry?", choices: ["Very", "A bit"], reaction: "Nice 😎" }));
    expect(await callGemini({ ...nextInput, wantReaction: true }, config())).toMatchObject({
      ok: true,
      output: { kind: "question", greeting: null, question: "Hungry?", choices: ["Very", "A bit"], reaction: "Nice 😎" },
    });
    stubFetch(() => geminiResponse({ question: "Hungry?", choices: ["Very", "A bit"], reaction: "http://example.invalid" }));
    expect(await callGemini({ ...nextInput, wantReaction: true }, config())).toMatchObject({ ok: true, output: { reaction: null } });
  });

  it("おまかせの文を渡すと、選択肢の最後に足す。Gemini の選択肢に同じ文があれば failed", async () => {
    stubFetch(() => geminiResponse({ question: "Hungry?", choices: ["Very", "A bit"] }));
    expect(await callGemini(nextInput, config(), { omakaseText: "Up to Oji" })).toMatchObject({
      ok: true,
      output: { choices: ["Very", "A bit", "Up to Oji"] },
    });
    stubFetch(() => geminiResponse({ question: "Hungry?", choices: ["Very", "Up to Oji"] }));
    expect(await callGemini(nextInput, config(), { omakaseText: "Up to Oji" })).toMatchObject({ ok: false, reason: "failed", status: 200 });
  });

  it("おすすめの normal で反応を求めたら、反応つきで返す", async () => {
    stubFetch(() => geminiResponse({ intro: "この店ダヨ", picks: [{ id: 3, reason: "近いヨ" }], reaction: "いいネ" }));
    expect(await callGemini({ ...recommendInput, mode: "normal", wantReaction: true }, config())).toMatchObject({
      ok: true,
      output: { kind: "recommend", picks: [{ id: 3, reason: "近いヨ" }], reaction: "いいネ" },
    });
  });

  it("きまぐれ（pick）は1店だけ。2店なら failed", async () => {
    stubFetch(() => geminiResponse({ intro: "この店ダヨ", picks: [{ id: 5, reason: "安いヨ" }] }));
    expect(await callGemini({ ...recommendInput, mode: "pick", turns: [] }, config())).toMatchObject({ ok: true, output: { picks: [{ id: 5 }] } });
    stubFetch(() =>
      geminiResponse({
        intro: "この2軒ダヨ",
        picks: [
          { id: 3, reason: "近いヨ" },
          { id: 5, reason: "安いヨ" },
        ],
      }),
    );
    expect(await callGemini({ ...recommendInput, mode: "pick", turns: [] }, config())).toMatchObject({ ok: false, reason: "failed" });
  });

  it("ほかの店も（others）は 0 店を店の無い答えとして通す", async () => {
    stubFetch(() => geminiResponse({ intro: "合う店が無いヨ", picks: [] }));
    expect(await callGemini({ ...recommendInput, mode: "others" }, config())).toMatchObject({
      ok: true,
      output: { kind: "recommend", intro: "合う店が無いヨ", picks: [] },
    });
  });
});
