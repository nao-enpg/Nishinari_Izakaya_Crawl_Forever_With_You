// 自由に聞くの Gemini の呼び出しの単体テスト（app/lib/oji/gemini-client.server.ts の callFreeGemini・readMapsSources。
// specs/025-oji-rag の contracts/gemini.md の 2、research.md R-04・R-08・S-01、tasks.md T029）。fetch を差し替える。
import { afterEach, describe, expect, it, vi } from "vitest";

import type { OjiFreePromptInput } from "../app/lib/oji/free-prompt.server";
import { callFreeGemini, callFreeMaps, readMapsSources } from "../app/lib/oji/gemini-client.server";

const FAKE_KEY = "test-gemini-key";
const MODEL = "gemini-3.5-flash-lite";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const INPUT: OjiFreePromptInput = {
  locale: "ja",
  question: "架空酒場いち は何時まで？",
  history: [],
  izakayas: [{ id: 3, name: "架空酒場いち", description: "", tags: [], reviews: [] }],
  time: { day: "平日", band: "夜", season: "冬" },
  thinkingLevel: "low",
};

function geminiBody(output: unknown, grounding?: unknown) {
  return {
    candidates: [
      {
        content: { role: "model", parts: [{ text: typeof output === "string" ? output : JSON.stringify(output) }] },
        finishReason: "STOP",
        ...(grounding === undefined ? {} : { groundingMetadata: grounding }),
      },
    ],
    usageMetadata: { promptTokenCount: 5000, candidatesTokenCount: 300, thoughtsTokenCount: 100 },
  };
}

let bodies: unknown[] = [];
function stubFetch(respond: () => Response | Promise<Response>): void {
  bodies = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== ENDPOINT) throw new Error(`想定していない宛先: ${url}`);
    bodies.push(JSON.parse(String(init?.body)));
    return respond();
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("callFreeGemini", () => {
  it("道具を付けずに呼び、答えとトークンを返す", async () => {
    stubFetch(() => Response.json(geminiBody({ reply: "夜11時までやって", picks: [{ id: 3, reason: "ここ" }] })));
    const result = await callFreeGemini(INPUT, { model: MODEL, apiKey: FAKE_KEY }, 8000);
    expect(result).toEqual({
      ok: true,
      status: 200,
      output: { reply: "夜11時までやって", picks: [{ id: 3, reason: "ここ" }] },
      usage: { inputTokens: 5000, outputTokens: 400 },
    });
    expect(bodies[0]).not.toHaveProperty("tools");
  });

  it("キーが無い・打ち切りが 0 以下は呼ばない", async () => {
    stubFetch(() => Response.json({}));
    expect(await callFreeGemini(INPUT, { model: MODEL, apiKey: undefined }, 8000)).toMatchObject({ ok: false, reason: "resting" });
    expect(await callFreeGemini(INPUT, { model: MODEL, apiKey: FAKE_KEY }, 0)).toMatchObject({ ok: false, reason: "timeout" });
    expect(bodies).toHaveLength(0);
  });

  it("400 は failed、429 は resting", async () => {
    stubFetch(() => new Response("bad", { status: 400 }));
    expect(await callFreeGemini(INPUT, { model: MODEL, apiKey: FAKE_KEY }, 8000)).toMatchObject({ ok: false, reason: "failed", status: 400 });
    vi.restoreAllMocks();
    stubFetch(() => new Response("slow", { status: 429 }));
    expect(await callFreeGemini(INPUT, { model: MODEL, apiKey: FAKE_KEY }, 8000)).toMatchObject({ ok: false, reason: "resting", status: 429 });
  });

  it("検査に合わない答えは failed（トークンは返す）", async () => {
    stubFetch(() => Response.json(geminiBody({ reply: "https://example.com", picks: [] })));
    expect(await callFreeGemini(INPUT, { model: MODEL, apiKey: FAKE_KEY }, 8000)).toEqual({
      ok: false,
      reason: "failed",
      status: 200,
      usage: { inputTokens: 5000, outputTokens: 400 },
    });
  });
});

describe("callFreeMaps（Google マップだけの文章）", () => {
  const GROUNDING = { groundingChunks: [{ maps: { uri: "https://maps.google.com/?cid=1", title: "架空酒場いち", placeId: "p1" } }] };
  const call = (apiKey: string | undefined = FAKE_KEY) => callFreeMaps(INPUT, { model: MODEL, apiKey }, 8000, ["p1", "p2"]);

  it("道具だけを付けて呼び、文章（太字の印は外す）と出典とトークンを返す", async () => {
    stubFetch(() => Response.json(geminiBody("夜は **23:00** までだヨ\n\n\n\nまた来てネ", GROUNDING)));
    expect(await call()).toEqual({
      ok: true,
      status: 200,
      reply: "夜は 23:00 までだヨ\n\nまた来てネ",
      sources: [{ uri: "https://maps.google.com/?cid=1", title: "架空酒場いち" }],
      otherPlace: false,
      usage: { inputTokens: 5000, outputTokens: 400 },
    });
    expect(bodies[0]).toMatchObject({ tools: [{ googleMaps: {} }] });
    expect((bodies[0] as { generationConfig: object }).generationConfig).not.toHaveProperty("responseFormat");
  });

  it("出典が無ければ sources は空（使うかは呼ぶ側が決める）", async () => {
    stubFetch(() => Response.json(geminiBody("分からないヨ")));
    expect(await call()).toMatchObject({ ok: true, sources: [], otherPlace: false });
  });

  it.each([
    ["別の店", [{ maps: { uri: "https://a", title: "A", placeId: "other" } }]],
    ["聞かれた店と別の店が混ざる", [{ maps: { uri: "https://a", title: "A", placeId: "p1" } }, { maps: { uri: "https://b", title: "B", placeId: "other" } }]],
    ["店の番号が無い", [{ maps: { uri: "https://a", title: "A" } }]],
    ["https でない出典が別の店", [{ maps: { uri: "https://a", title: "A", placeId: "p1" } }, { maps: { uri: "http://b", title: "B", placeId: "other" } }]],
  ])("出典が聞かれた店だけでなければ（%s）、出典を返さない（使わせない）", async (_label, groundingChunks) => {
    stubFetch(() => Response.json(geminiBody("水曜日が休みだヨ", { groundingChunks })));
    expect(await call()).toMatchObject({ ok: true, sources: [], otherPlace: true });
  });

  it("店の番号は、places/ が付いた形（公式文書の形）でも同じ店とみなす", async () => {
    stubFetch(() => Response.json(geminiBody("水曜日が休みだヨ", { groundingChunks: [{ maps: { uri: "https://a", title: "A", placeId: "places/p1" } }] })));
    expect(await call()).toMatchObject({ ok: true, otherPlace: false, sources: [{ uri: "https://a" }] });
  });

  it("聞かれた2店の出典なら、どちらも返す", async () => {
    stubFetch(() => Response.json(geminiBody("どちらも月曜日が休みだヨ", { groundingChunks: ["p1", "p2"].map((p) => ({ maps: { uri: `https://${p}`, title: p, placeId: p } })) })));
    expect(await call()).toMatchObject({ ok: true, otherPlace: false, sources: [{ uri: "https://p1" }, { uri: "https://p2" }] });
  });

  it("リンクを含む・長すぎる・空の文章、400、キーなしは失敗", async () => {
    for (const bad of ["https://example.com を見てネ", "あ".repeat(601), " "]) {
      stubFetch(() => Response.json(geminiBody(bad, GROUNDING)));
      expect(await call()).toMatchObject({ ok: false, reason: "failed", status: 200 });
      vi.restoreAllMocks();
    }
    stubFetch(() => new Response("bad", { status: 400 }));
    expect(await call()).toMatchObject({ ok: false, reason: "failed", status: 400 });
    expect(await callFreeMaps(INPUT, { model: MODEL, apiKey: undefined }, 8000, ["p1"])).toMatchObject({ ok: false, reason: "resting", status: null });
  });
});

describe("readMapsSources", () => {
  it("https だけ、重なりは前、題が無ければ uri、5件まで", () => {
    const chunks = [
      { maps: { uri: "https://a", title: " A " } },
      { maps: { uri: "http://b", title: "B" } },
      { maps: { uri: "https://a", title: "A2" } },
      { maps: { uri: "https://c" } },
      { web: { uri: "https://web" } },
      ...Array.from({ length: 6 }, (_, i) => ({ maps: { uri: `https://n${i}`, title: `N${i}` } })),
    ];
    const sources = readMapsSources({ candidates: [{ groundingMetadata: { groundingChunks: chunks } }] });
    expect(sources).toEqual([
      { uri: "https://a", title: "A" },
      { uri: "https://c", title: "https://c" },
      { uri: "https://n0", title: "N0" },
      { uri: "https://n1", title: "N1" },
      { uri: "https://n2", title: "N2" },
    ]);
  });

  it("形が違えば空", () => {
    expect(readMapsSources(null)).toEqual([]);
    expect(readMapsSources({ candidates: [{}] })).toEqual([]);
  });
});
