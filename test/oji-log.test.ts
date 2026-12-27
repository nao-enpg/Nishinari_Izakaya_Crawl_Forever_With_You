// 相談のログの1行の単体テスト（app/lib/oji/oji-log.server.ts の ojiLogLine。specs/010-oji-consult の research.md R-10、FR-022、憲法 III、tasks.md T010）。
// 出す項目は type: "oji"・step・result・geminiStatus・ms・inputTokens・outputTokens だけ。ユーザーの番号・相談の番号・本文・質問・選択肢・理由は、
// 引数に余計な項目があっても出さない（項目を1つずつ写す）。
import { describe, expect, it } from "vitest";

import { OJI_LOG_RESULTS, ojiLogLine, type OjiLogInput } from "../app/lib/oji/oji-log.server";

describe("ojiLogLine", () => {
  it("項目は type・step・result・geminiStatus・ms・inputTokens・outputTokens だけ", () => {
    const line = ojiLogLine({ step: "answer", result: "ok", geminiStatus: 200, ms: 1234, inputTokens: 12000, outputTokens: 400 });
    expect(JSON.parse(line)).toEqual({
      type: "oji",
      step: "answer",
      result: "ok",
      geminiStatus: 200,
      ms: 1234,
      inputTokens: 12000,
      outputTokens: 400,
    });
  });

  it("1行（改行を含まない JSON）", () => {
    const line = ojiLogLine({ step: "start", result: "ok", geminiStatus: 200, ms: 5, inputTokens: 1, outputTokens: 1 });
    expect(line).not.toContain("\n");
  });

  it("Gemini を呼ばなかったときは geminiStatus を出さない", () => {
    const parsed = JSON.parse(ojiLogLine({ step: "start", result: "limited", ms: 3, inputTokens: 0, outputTokens: 0 }));
    expect(Object.keys(parsed).sort()).toEqual(["inputTokens", "ms", "outputTokens", "result", "step", "type"]);
  });

  it("ms は整数に丸める", () => {
    expect(JSON.parse(ojiLogLine({ step: "start", result: "ok", ms: 12.6, inputTokens: 0, outputTokens: 0 })).ms).toBe(13);
  });

  it("ほかの項目を渡しても出さない（ユーザーの番号・相談の番号・本文・質問・選択肢・理由・メール）", () => {
    const polluted = {
      step: "answer",
      result: "failed",
      geminiStatus: 502,
      ms: 10,
      inputTokens: 5,
      outputTokens: 6,
      userId: 4711,
      consultationId: 9876,
      body: '{"choice":0}',
      question: "合成の質問の文",
      choices: ["合成の選択肢"],
      reason: "合成の理由の文",
      email: "synthetic-oji@example.invalid",
      error: "合成の D1 のエラーの文",
    } as unknown as OjiLogInput;
    const line = ojiLogLine(polluted);
    expect(Object.keys(JSON.parse(line)).sort()).toEqual(["geminiStatus", "inputTokens", "ms", "outputTokens", "result", "step", "type"]);
    for (const secret of ["4711", "9876", "choice", "合成の質問の文", "合成の選択肢", "合成の理由の文", "example.invalid", "合成の D1"]) {
      expect(line).not.toContain(secret);
    }
  });

  // F11 で none・exhausted を足した（specs/011-oji-variety の research.md R-13、tasks.md T009）
  it("result は R-10 の一覧だけ（no_izakayas と、F11 の none・exhausted を含む）", () => {
    expect([...OJI_LOG_RESULTS]).toEqual([
      "ok",
      "limited",
      "invalid",
      "rejected",
      "conflict",
      "not_found",
      "resting",
      "no_izakayas",
      "timeout",
      "failed",
      "server",
      "none",
      "exhausted",
      // F25（specs/025-oji-rag の contracts/http.md の 2・3）
      "expired",
    ]);
    for (const result of OJI_LOG_RESULTS) {
      expect(JSON.parse(ojiLogLine({ step: "start", result, ms: 1, inputTokens: 0, outputTokens: 0 })).result).toBe(result);
    }
  });

  it("一覧に無い result は出さず、server にする（型の外から渡されたとき）", () => {
    const line = ojiLogLine({ step: "start", result: "合成の自由な文" as OjiLogInput["result"], ms: 1, inputTokens: 0, outputTokens: 0 });
    expect(JSON.parse(line).result).toBe("server");
    expect(line).not.toContain("合成の自由な文");
  });

  // F11 で pick・others を足した（specs/011-oji-variety の research.md R-13、tasks.md T009）
  it("step は start・answer・pick・others だけ（型の外から渡された文は出さない）", () => {
    const line = ojiLogLine({ step: "合成" as OjiLogInput["step"], result: "ok", ms: 1, inputTokens: 0, outputTokens: 0 });
    expect(line).not.toContain("合成");
    expect(["start", "answer", "pick", "others"]).toContain(JSON.parse(line).step);
  });

  it("数でない geminiStatus・トークンの数は出さない・0 にする", () => {
    const parsed = JSON.parse(
      ojiLogLine({
        step: "start",
        result: "ok",
        geminiStatus: "合成" as unknown as number,
        ms: 1,
        inputTokens: "x" as unknown as number,
        outputTokens: Number.NaN,
      }),
    );
    expect(parsed).not.toHaveProperty("geminiStatus");
    expect(parsed.inputTokens).toBe(0);
    expect(parsed.outputTokens).toBe(0);
  });
});

// ここから F11（specs/011-oji-variety の research.md R-13、tasks.md T009）
describe("ojiLogLine（F11: きまぐれとほかの店も）", () => {
  it.each(["pick", "others"] as const)("step %s を出す", (step) => {
    const parsed = JSON.parse(ojiLogLine({ step, result: "ok", geminiStatus: 200, ms: 7, inputTokens: 10, outputTokens: 20 }));
    expect(parsed).toEqual({ type: "oji", step, result: "ok", geminiStatus: 200, ms: 7, inputTokens: 10, outputTokens: 20 });
  });

  it("ほかの店もの result none（0 店）と exhausted（残りの店が無い）を出す", () => {
    expect(JSON.parse(ojiLogLine({ step: "others", result: "none", geminiStatus: 200, ms: 1, inputTokens: 1, outputTokens: 1 })).result).toBe("none");
    expect(JSON.parse(ojiLogLine({ step: "others", result: "exhausted", ms: 1, inputTokens: 0, outputTokens: 0 }))).toEqual({
      type: "oji",
      step: "others",
      result: "exhausted",
      ms: 1,
      inputTokens: 0,
      outputTokens: 0,
    });
  });

  it("1行に文（前置き・理由・反応・題材・前回の質問・回の番号）が入らない", () => {
    const polluted = {
      step: "others",
      result: "none",
      geminiStatus: 200,
      ms: 3,
      inputTokens: 4,
      outputTokens: 5,
      intro: "合成の前置きの文",
      reaction: "合成の反応の文",
      topic: "合成の題材",
      previousQuestions: ["合成の前回の質問"],
      round: 2,
      consultationId: 8642,
    } as unknown as OjiLogInput;
    const line = ojiLogLine(polluted);
    expect(line).not.toContain("\n");
    expect(Object.keys(JSON.parse(line)).sort()).toEqual(["geminiStatus", "inputTokens", "ms", "outputTokens", "result", "step", "type"]);
    for (const secret of ["合成の前置き", "合成の反応", "合成の題材", "合成の前回", "8642", "round"]) expect(line).not.toContain(secret);
  });
});

describe("ojiLogLine（F25 の ask）", () => {
  it("step が ask のときだけ maps・sources・fallback を outputTokens の後に出す", () => {
    expect(ojiLogLine({ step: "ask", result: "ok", geminiStatus: 200, ms: 12, inputTokens: 5000, outputTokens: 400, maps: true, sources: 2, fallback: false })).toBe(
      '{"type":"oji","step":"ask","result":"ok","geminiStatus":200,"ms":12,"inputTokens":5000,"outputTokens":400,"maps":true,"sources":2,"fallback":false}',
    );
    expect(ojiLogLine({ step: "ask", result: "invalid", ms: 1, inputTokens: 0, outputTokens: 0 })).toBe(
      '{"type":"oji","step":"ask","result":"invalid","ms":1,"inputTokens":0,"outputTokens":0,"maps":false,"sources":0,"fallback":false}',
    );
    expect(ojiLogLine({ step: "start", result: "ok", ms: 1, inputTokens: 0, outputTokens: 0, maps: true })).toBe(
      '{"type":"oji","step":"start","result":"ok","ms":1,"inputTokens":0,"outputTokens":0}',
    );
  });
});

describe("拾えなかった問の数（missed。2026-12-27）", () => {
  const base = { result: "ok", ms: 1, inputTokens: 1, outputTokens: 1 } as const;
  it("answer で数を渡したときだけ出す（0 も出す）", () => {
    expect(JSON.parse(ojiLogLine({ ...base, step: "answer", missed: 0 })).missed).toBe(0);
    expect(JSON.parse(ojiLogLine({ ...base, step: "answer", missed: 2 })).missed).toBe(2);
    expect(JSON.parse(ojiLogLine({ ...base, step: "answer" }))).not.toHaveProperty("missed");
    expect(JSON.parse(ojiLogLine({ ...base, step: "others", missed: 1 }))).not.toHaveProperty("missed");
  });
});

describe("Google マップの呼び出しの状態の番号（mapsStatus。2026-12-27）", () => {
  const base = { result: "ok", ms: 1, inputTokens: 1, outputTokens: 1 } as const;
  it("ask で番号を渡したときだけ出す", () => {
    expect(JSON.parse(ojiLogLine({ ...base, step: "ask", maps: true, mapsStatus: 400 })).mapsStatus).toBe(400);
    expect(JSON.parse(ojiLogLine({ ...base, step: "ask", maps: true }))).not.toHaveProperty("mapsStatus");
    expect(JSON.parse(ojiLogLine({ ...base, step: "answer", mapsStatus: 400 }))).not.toHaveProperty("mapsStatus");
    // 出典が別の店だったとき（otherPlace）だけ書く
    expect(JSON.parse(ojiLogLine({ ...base, step: "ask", maps: true, otherPlace: true })).otherPlace).toBe(true);
    expect(JSON.parse(ojiLogLine({ ...base, step: "ask", maps: true, otherPlace: false }))).not.toHaveProperty("otherPlace");
    expect(JSON.parse(ojiLogLine({ ...base, step: "answer", otherPlace: true }))).not.toHaveProperty("otherPlace");
  });
});
