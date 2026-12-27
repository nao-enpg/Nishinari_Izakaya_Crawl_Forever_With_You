// Gemini の答えの検査の単体テスト（app/lib/oji/output.server.ts の readGeminiJson・parseQuestionOutput・parseRecommendOutput。
// specs/010-oji-consult の contracts/gemini.md の 3・4、research.md R-06、tasks.md T006）。
// 合わない答えは失敗（null）にする。呼び直さない。長さはコードポイントの数で数える。値は合成のもの。
import { describe, expect, it } from "vitest";

import { parseQuestionOutput, parseReaction, parseRecommendOutput, readGeminiJson } from "../app/lib/oji/output.server";

const FIRST = { greeting: "やあ、おぢだヨ", question: "何人で、呑むのカナ？", choices: ["ひとり", "2〜3人", "4人以上"] };
const NEXT = { question: "お腹は、どれくらい、空いてるカナ？", choices: ["がっつり", "つまみ程度"] };
const LISTED = new Set([3, 5, 8, 13]);
const RECOMMEND = {
  intro: "それなら、この2軒が、いいと思うヨ",
  picks: [
    { id: 5, reason: "立ち呑みで、サクッと、いけるヨ" },
    { id: 8, reason: "つまみが、うまいんダ" },
  ],
};

const repeat = (char: string, n: number) => Array.from({ length: n }, () => char).join("");

describe("readGeminiJson（応答の本文から答えの JSON を取り出す）", () => {
  /** finishReason が null なら、項目を置かない */
  const response = (text: string, finishReason: string | null = "STOP") => ({
    candidates: [{ content: { role: "model", parts: [{ text }] }, ...(finishReason === null ? {} : { finishReason }) }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
  });

  it("finishReason が STOP で、文が JSON なら、その値", () => {
    expect(readGeminiJson(response(JSON.stringify(FIRST)))).toEqual({ ok: true, value: FIRST });
  });

  it("文が JSON でなければ失敗", () => {
    expect(readGeminiJson(response("やあ、おぢだヨ"))).toEqual({ ok: false });
    expect(readGeminiJson(response(`${JSON.stringify(FIRST).slice(0, -1)}`))).toEqual({ ok: false });
  });

  it("finishReason が STOP でない（MAX_TOKENS・SAFETY・無い）なら、文が JSON でも失敗", () => {
    for (const reason of ["MAX_TOKENS", "SAFETY", "OTHER", null]) {
      expect(readGeminiJson(response(JSON.stringify(FIRST), reason)), String(reason)).toEqual({ ok: false });
    }
  });

  it("候補が無い・形が違う応答は失敗", () => {
    expect(readGeminiJson({})).toEqual({ ok: false });
    expect(readGeminiJson({ candidates: [] })).toEqual({ ok: false });
    expect(readGeminiJson(null)).toEqual({ ok: false });
    expect(readGeminiJson("text")).toEqual({ ok: false });
    expect(readGeminiJson({ candidates: [{ finishReason: "STOP", content: { parts: [] } }] })).toEqual({ ok: false });
  });

  it("考えた分の部分（thought: true）は答えの文に入れない", () => {
    const body = {
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: "考え中の文", thought: true }, { text: JSON.stringify(NEXT) }] },
        },
      ],
    };
    expect(readGeminiJson(body)).toEqual({ ok: true, value: NEXT });
  });
});

describe("parseQuestionOutput（質問）", () => {
  it("first: あいさつ・質問・選択肢がそろえば、その値（前後の空白を切る）", () => {
    expect(parseQuestionOutput(FIRST, "first")).toEqual(FIRST);
    expect(
      parseQuestionOutput({ greeting: "  やあ ", question: " 何人？ ", choices: [" ひとり", "ふたり "] }, "first"),
    ).toEqual({ greeting: "やあ", question: "何人？", choices: ["ひとり", "ふたり"] });
  });

  it("first: あいさつが無ければ失敗", () => {
    expect(parseQuestionOutput({ question: FIRST.question, choices: FIRST.choices }, "first")).toBeNull();
  });

  it("next: あいさつは null で返す。あいさつがある答えは受けない", () => {
    expect(parseQuestionOutput(NEXT, "next")).toEqual({ greeting: null, ...NEXT });
    expect(parseQuestionOutput({ greeting: "やあ", ...NEXT }, "next")).toBeNull();
  });

  it("スキーマに無い項目がある答えは失敗", () => {
    expect(parseQuestionOutput({ ...FIRST, extra: "x" }, "first")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, done: true }, "next")).toBeNull();
  });

  it("オブジェクトでない答えは失敗", () => {
    expect(parseQuestionOutput(null, "first")).toBeNull();
    expect(parseQuestionOutput([FIRST], "first")).toBeNull();
    expect(parseQuestionOutput("text", "next")).toBeNull();
  });

  it("あいさつは 1〜120 字（コードポイント）", () => {
    expect(parseQuestionOutput({ ...FIRST, greeting: repeat("あ", 120) }, "first")).not.toBeNull();
    expect(parseQuestionOutput({ ...FIRST, greeting: repeat("あ", 121) }, "first")).toBeNull();
    expect(parseQuestionOutput({ ...FIRST, greeting: "" }, "first")).toBeNull();
    expect(parseQuestionOutput({ ...FIRST, greeting: "   " }, "first")).toBeNull();
  });

  it("長さはコードポイントで数える（絵文字1つで1字。サロゲートの組を2字に数えない）", () => {
    // 😎 は UTF-16 では2つ（サロゲートの組）だが、1字に数える
    const emoji120 = repeat("😎", 120);
    expect(emoji120.length).toBe(240);
    expect(parseQuestionOutput({ ...FIRST, greeting: emoji120 }, "first")).not.toBeNull();
    expect(parseQuestionOutput({ ...FIRST, greeting: repeat("😎", 121) }, "first")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, question: repeat("🍺", 80) }, "next")).not.toBeNull();
  });

  it("質問は 1〜80 字", () => {
    expect(parseQuestionOutput({ ...NEXT, question: repeat("あ", 80) }, "next")).not.toBeNull();
    expect(parseQuestionOutput({ ...NEXT, question: repeat("あ", 81) }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, question: "" }, "next")).toBeNull();
  });

  it("選択肢は 2〜5 個", () => {
    expect(parseQuestionOutput({ ...NEXT, choices: ["a"] }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["a", "b"] }, "next")).not.toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["a", "b", "c", "d", "e"] }, "next")).not.toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["a", "b", "c", "d", "e", "f"] }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: [] }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: "a,b" }, "next")).toBeNull();
  });

  it("選択肢は各 1〜30 字", () => {
    expect(parseQuestionOutput({ ...NEXT, choices: [repeat("あ", 30), "b"] }, "next")).not.toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: [repeat("あ", 31), "b"] }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["", "b"] }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: [" ", "b"] }, "next")).toBeNull();
  });

  it("選択肢は重ならない（前後の空白を切ってから比べる）", () => {
    expect(parseQuestionOutput({ ...NEXT, choices: ["ひとり", "ひとり"] }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["ひとり", " ひとり "] }, "next")).toBeNull();
  });

  it("選択肢は絵文字（Extended_Pictographic）を含まない。質問とあいさつには含めてよい", () => {
    expect(parseQuestionOutput({ ...NEXT, choices: ["ひとり🍺", "ふたり"] }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["ひとり", "😎"] }, "next")).toBeNull();
    expect(parseQuestionOutput({ greeting: "やあ😎🍺", question: "何人カナ⁉️", choices: ["ひとり", "2〜3人"] }, "first")).not.toBeNull();
  });

  it.each([
    ["http", "http://example.invalid を見てネ"],
    ["https", "詳しくは https://example.invalid"],
    ["HTTP（大文字）", "HTTP で見てネ"],
    ["www.", "www.example.invalid"],
    ["<", "<b>太字</b>"],
    [">", "a > b"],
    ["改行（制御文字）", "1行目\n2行目"],
    ["タブ（制御文字）", "a\tb"],
    ["NUL（制御文字）", "a\u0000b"],
    ["書く向きの上書き（U+202E）", "a\u202Eb"],
    ["書く向きの埋め込み（U+202A）", "a\u202Ab"],
    ["書く向きの隔離（U+2066）", "a\u2066b"],
    ["書く向きの隔離の終わり（U+2069）", "a\u2069b"],
  ])("どの文も、%s を含むと失敗", (_name, bad) => {
    expect(parseQuestionOutput({ ...FIRST, greeting: bad }, "first")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, question: bad }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: [bad.slice(0, 30), "ふたり"] }, "next")).toBeNull();
  });

  it("ゼロ幅接合子（U+200D。絵文字の組み合わせに使う）は、質問とあいさつに入れてよい", () => {
    expect(parseQuestionOutput({ greeting: "やあ👨\u200D🍳", question: "何人カナ？", choices: ["ひとり", "2〜3人"] }, "first")).not.toBeNull();
  });

  it("文字でない値は失敗", () => {
    expect(parseQuestionOutput({ ...NEXT, question: 1 }, "next")).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["a", 2] }, "next")).toBeNull();
  });
});

describe("parseRecommendOutput（おすすめ）", () => {
  it("前置きと 1〜3 店がそろえば、その値（前後の空白を切る）", () => {
    expect(parseRecommendOutput(RECOMMEND, LISTED)).toEqual(RECOMMEND);
    expect(parseRecommendOutput({ intro: " 前置き ", picks: [{ id: 3, reason: " 理由 " }] }, LISTED)).toEqual({
      intro: "前置き",
      picks: [{ id: 3, reason: "理由" }],
    });
  });

  it("前置きは 1〜120 字", () => {
    expect(parseRecommendOutput({ ...RECOMMEND, intro: repeat("あ", 120) }, LISTED)).not.toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, intro: repeat("あ", 121) }, LISTED)).toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, intro: "" }, LISTED)).toBeNull();
  });

  it("理由は 1〜60 字（コードポイント）", () => {
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [{ id: 3, reason: repeat("🍺", 60) }] }, LISTED)).not.toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [{ id: 3, reason: repeat("あ", 61) }] }, LISTED)).toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [{ id: 3, reason: "" }] }, LISTED)).toBeNull();
  });

  it("店は 1〜3 店（0 店・4 店は失敗）", () => {
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [] }, LISTED)).toBeNull();
    const four = [3, 5, 8, 13].map((id) => ({ id, reason: "よい" }));
    expect(parseRecommendOutput({ ...RECOMMEND, picks: four }, LISTED)).toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, picks: four.slice(0, 3) }, LISTED)?.picks).toHaveLength(3);
  });

  it("載っていない店の番号は捨てる（残りの店で通る）", () => {
    const result = parseRecommendOutput({ ...RECOMMEND, picks: [{ id: 99, reason: "無い店" }, { id: 5, reason: "ある店" }] }, LISTED);
    expect(result).toEqual({ intro: RECOMMEND.intro, picks: [{ id: 5, reason: "ある店" }] });
  });

  it("重なった番号は、後のものを捨てる", () => {
    const result = parseRecommendOutput(
      { ...RECOMMEND, picks: [{ id: 5, reason: "1つ目" }, { id: 5, reason: "2つ目" }, { id: 8, reason: "3つ目" }] },
      LISTED,
    );
    expect(result?.picks).toEqual([
      { id: 5, reason: "1つ目" },
      { id: 8, reason: "3つ目" },
    ]);
  });

  it("載っている店が1店も残らなければ失敗", () => {
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [{ id: 99, reason: "無い" }, { id: 100, reason: "無い" }] }, LISTED)).toBeNull();
    expect(parseRecommendOutput(RECOMMEND, new Set())).toBeNull();
  });

  it("番号が整数でなければ失敗", () => {
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [{ id: "5", reason: "よい" }] }, LISTED)).toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [{ id: 5.5, reason: "よい" }] }, LISTED)).toBeNull();
  });

  it("スキーマに無い項目がある答えは失敗（外側と店の中）", () => {
    expect(parseRecommendOutput({ ...RECOMMEND, extra: 1 }, LISTED)).toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [{ id: 5, reason: "よい", name: "架空酒場" }] }, LISTED)).toBeNull();
  });

  it.each([
    ["http", "http://example.invalid"],
    ["www.", "www.example.invalid"],
    ["<", "<script>"],
    [">", "a > b"],
    ["制御文字", "a\rb"],
  ])("前置きと理由は、%s を含むと失敗", (_name, bad) => {
    expect(parseRecommendOutput({ ...RECOMMEND, intro: bad }, LISTED)).toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, picks: [{ id: 5, reason: bad }] }, LISTED)).toBeNull();
  });

  it("オブジェクトでない答えは失敗", () => {
    expect(parseRecommendOutput(null, LISTED)).toBeNull();
    expect(parseRecommendOutput([RECOMMEND], LISTED)).toBeNull();
  });
});

// ここから F11（specs/011-oji-variety の contracts/gemini.md の 4、research.md R-06・R-09・R-11、FR-004・FR-009・FR-010・FR-020、SC-004、tasks.md T007）。
describe("F11: 反応の一言（parseReaction と、反応を求めたときの検査）", () => {
  const OPTIONS = { wantReaction: true } as const;

  it("反応は前後の空白を切って 1〜60 字（コードポイント）なら残す", () => {
    expect(parseReaction(" 立ち呑みカ〜、いいネ ")).toBe("立ち呑みカ〜、いいネ");
    expect(parseReaction(repeat("あ", 60))).toBe(repeat("あ", 60));
    expect(parseReaction(repeat("🍺", 60))).toBe(repeat("🍺", 60));
  });

  it("反応には絵文字を入れてよい（選択肢と違う。ゼロ幅接合子の組み合わせも）", () => {
    expect(parseReaction("いいネ😎🍺")).toBe("いいネ😎🍺");
    expect(parseReaction("まかされたヨ👨\u200D🍳")).toBe("まかされたヨ👨\u200D🍳");
  });

  it.each([
    ["61 字", repeat("あ", 61)],
    ["空", ""],
    ["空白だけ", "   "],
    ["http", "http://example.invalid"],
    ["www.", "www.example.invalid"],
    ["<", "<b>"],
    [">", "a > b"],
    ["改行", "1行目\n2行目"],
    ["書く向きの上書き", "a\u202Eb"],
  ])("反応が %s なら null", (_name, bad) => {
    expect(parseReaction(bad)).toBeNull();
  });

  it("文字列でない・無い反応は null", () => {
    expect(parseReaction(undefined)).toBeNull();
    expect(parseReaction(null)).toBeNull();
    expect(parseReaction(3)).toBeNull();
    expect(parseReaction(["いいネ"])).toBeNull();
  });

  it("next: 反応が合えば反応つき、合わなければ反応だけ null で、質問と選択肢はそのまま通す（SC-004）", () => {
    expect(parseQuestionOutput({ ...NEXT, reaction: "いいネ😎" }, "next", OPTIONS)).toEqual({ greeting: null, ...NEXT, reaction: "いいネ😎" });
    for (const reaction of [repeat("あ", 61), "http://example.invalid", 5, null]) {
      expect(parseQuestionOutput({ ...NEXT, reaction }, "next", OPTIONS), String(reaction)).toEqual({ greeting: null, ...NEXT, reaction: null });
    }
    expect(parseQuestionOutput(NEXT, "next", OPTIONS)).toEqual({ greeting: null, ...NEXT, reaction: null });
  });

  it("next: 反応が合っても、質問か選択肢が合わなければ答え全体が失敗", () => {
    expect(parseQuestionOutput({ ...NEXT, question: "", reaction: "いいネ" }, "next", OPTIONS)).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["a"], reaction: "いいネ" }, "next", OPTIONS)).toBeNull();
  });

  it("反応を求めないとき（F10 の形）は、reaction のある答えはスキーマに無い項目として失敗", () => {
    expect(parseQuestionOutput({ ...NEXT, reaction: "いいネ" }, "next")).toBeNull();
    expect(parseRecommendOutput({ ...RECOMMEND, reaction: "いいネ" }, LISTED)).toBeNull();
  });

  it("おすすめ（normal）: 反応が合えば反応つき、合わなければ反応だけ null", () => {
    expect(parseRecommendOutput({ ...RECOMMEND, reaction: "いいネ😎" }, LISTED, { mode: "normal", wantReaction: true })).toEqual({
      ...RECOMMEND,
      reaction: "いいネ😎",
    });
    expect(parseRecommendOutput({ ...RECOMMEND, reaction: "<b>" }, LISTED, { mode: "normal", wantReaction: true })).toEqual({
      ...RECOMMEND,
      reaction: null,
    });
  });
});

describe("F11: おまかせの選択肢（R-06）", () => {
  const OMAKASE = "おぢにおまかせ";

  it("サーバーがおまかせの文を最後に足す", () => {
    expect(parseQuestionOutput({ ...NEXT, choices: ["合成A", "合成B"] }, "next", { omakaseText: OMAKASE })).toEqual({
      greeting: null,
      question: NEXT.question,
      choices: ["合成A", "合成B", OMAKASE],
    });
    expect(parseQuestionOutput(FIRST, "first", { omakaseText: OMAKASE })?.choices).toEqual([...FIRST.choices, OMAKASE]);
  });

  it("Gemini の選択肢におまかせと同じ文（前後の空白を切って比べる）があれば、答え全体が失敗", () => {
    expect(parseQuestionOutput({ ...NEXT, choices: ["合成A", OMAKASE] }, "next", { omakaseText: OMAKASE })).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: [` ${OMAKASE} `, "合成A"] }, "next", { omakaseText: OMAKASE })).toBeNull();
    expect(parseQuestionOutput({ ...NEXT, choices: ["Up to Oji", "合成A"] }, "next", { omakaseText: "Up to Oji" })).toBeNull();
  });

  it("Gemini の分が5個で返ったら、後ろを切って、足した後の合計を5個にする", () => {
    const five = ["合成1", "合成2", "合成3", "合成4", "合成5"];
    expect(parseQuestionOutput({ ...NEXT, choices: five }, "next", { omakaseText: OMAKASE })?.choices).toEqual([
      "合成1",
      "合成2",
      "合成3",
      "合成4",
      OMAKASE,
    ]);
  });

  it("おまかせでない問では、Gemini の選択肢におまかせと同じ文があっても通す（F10 の検査のまま）", () => {
    expect(parseQuestionOutput({ ...NEXT, choices: ["合成A", OMAKASE] }, "next")?.choices).toEqual(["合成A", OMAKASE]);
  });

  it("おまかせを足しても、反応の検査は別に行う", () => {
    expect(parseQuestionOutput({ ...NEXT, choices: ["合成A", "合成B"], reaction: "いいネ" }, "next", { omakaseText: OMAKASE, wantReaction: true })).toEqual({
      greeting: null,
      question: NEXT.question,
      choices: ["合成A", "合成B", OMAKASE],
      reaction: "いいネ",
    });
  });
});

describe("F11: きまぐれ（pick）とほかの店も（others）の店の数（R-10・R-11）", () => {
  it("pick: 載っている店がちょうど1店なら通る", () => {
    expect(parseRecommendOutput({ intro: "前置き", picks: [{ id: 5, reason: "理由" }] }, LISTED, { mode: "pick" })).toEqual({
      intro: "前置き",
      picks: [{ id: 5, reason: "理由" }],
    });
  });

  it("pick: 0 店・2 店・載っていない店は失敗", () => {
    expect(parseRecommendOutput({ intro: "前置き", picks: [] }, LISTED, { mode: "pick" })).toBeNull();
    expect(parseRecommendOutput(RECOMMEND, LISTED, { mode: "pick" })).toBeNull();
    expect(parseRecommendOutput({ intro: "前置き", picks: [{ id: 99, reason: "無い店" }] }, LISTED, { mode: "pick" })).toBeNull();
  });

  it("others: 0 店なら店の無い答え（none）として通る", () => {
    expect(parseRecommendOutput({ intro: "合う店が無いヨ", picks: [] }, LISTED, { mode: "others" })).toEqual({ intro: "合う店が無いヨ", picks: [] });
  });

  it("others: 1〜3 店で、載っていない店（除いた店を含む）の番号は捨てる", () => {
    expect(parseRecommendOutput(RECOMMEND, LISTED, { mode: "others" })).toEqual(RECOMMEND);
    expect(
      parseRecommendOutput({ intro: "前置き", picks: [{ id: 99, reason: "除いた店" }, { id: 3, reason: "残る店" }] }, LISTED, { mode: "others" }),
    ).toEqual({ intro: "前置き", picks: [{ id: 3, reason: "残る店" }] });
  });

  it("others: 店を返したのに全部捨てたなら失敗。4 店は失敗", () => {
    expect(parseRecommendOutput({ intro: "前置き", picks: [{ id: 99, reason: "除いた店" }] }, LISTED, { mode: "others" })).toBeNull();
    const four = [3, 5, 8, 13].map((id) => ({ id, reason: "よい" }));
    expect(parseRecommendOutput({ intro: "前置き", picks: four }, LISTED, { mode: "others" })).toBeNull();
  });

  it("others と pick は反応を受けない（reaction のある答えは失敗）", () => {
    expect(parseRecommendOutput({ ...RECOMMEND, reaction: "いいネ" }, LISTED, { mode: "others" })).toBeNull();
    expect(parseRecommendOutput({ intro: "前置き", picks: [{ id: 5, reason: "理由" }], reaction: "いいネ" }, LISTED, { mode: "pick" })).toBeNull();
  });

  it("normal（既定）は F10 のまま 1〜3 店で、0 店は失敗", () => {
    expect(parseRecommendOutput({ intro: "前置き", picks: [] }, LISTED, { mode: "normal" })).toBeNull();
    expect(parseRecommendOutput(RECOMMEND, LISTED, { mode: "normal" })).toEqual(RECOMMEND);
  });
});

// 2026-12-27: 3問の答えのどれかを黙って落としたことに気づくための、店ごとの「合う問の番号」（matches。差分台帳 A-005）
describe("parseRecommendOutput: 合う問の番号（matches）と拾えなかった問の数（missed）", () => {
  const output = (matches: unknown[]) => ({ intro: "前置き", picks: matches.map((value, index) => ({ id: [3, 5, 8][index]!, matches: value, reason: "理由" })) });

  it("渡した問のうち、どの店にも合わない問の数を返す。matches は picks に残さない", () => {
    expect(parseRecommendOutput(output([[1, 3]]), LISTED, { questionNos: [1, 2, 3] })).toEqual({ intro: "前置き", picks: [{ id: 3, reason: "理由" }], missed: 1 });
    expect(parseRecommendOutput(output([[1, 3], [1, 2]]), LISTED, { questionNos: [1, 2, 3] })?.missed).toBe(0);
    expect(parseRecommendOutput(output([[1]]), LISTED, { questionNos: [1] })?.missed).toBe(0);
  });

  it("捨てた店（載っていない番号）の matches は数えない", () => {
    const value = { intro: "前置き", picks: [{ id: 99, matches: [2], reason: "無い店" }, { id: 5, matches: [1, 3], reason: "ある店" }] };
    expect(parseRecommendOutput(value, LISTED, { questionNos: [1, 2, 3] })?.missed).toBe(1);
  });

  it("matches が無い・形が違っても、おすすめは失敗にしない（合う問なしとして数える）", () => {
    for (const bad of [undefined, "1", [1.5, "2", 9], null]) {
      expect(parseRecommendOutput(output([bad]), LISTED, { questionNos: [1, 2] })).toMatchObject({ picks: [{ id: 3 }], missed: 2 });
    }
  });

  it("問の番号を渡さないとき・きまぐれ・ほかの店もには missed が無い", () => {
    expect(parseRecommendOutput(output([[1]]), LISTED)).toEqual({ intro: "前置き", picks: [{ id: 3, reason: "理由" }] });
    const plain = { intro: "前置き", picks: [{ id: 5, reason: "理由" }] };
    for (const mode of ["pick", "others"] as const) expect(parseRecommendOutput(plain, LISTED, { mode, questionNos: [1] })).not.toHaveProperty("missed");
  });
});
