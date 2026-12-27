// 答える口（`POST /oji/answers`。specs/010-oji-consult の contracts/http.md の 1・3、data-model.md の 2・3.3〜3.7、
// research.md R-02・R-04・R-05・R-06・R-07・R-09・R-10、FR-006・FR-007・FR-011・FR-017・FR-017a・FR-017b、tasks.md T022）。
// - 画面を持たない経路（resource route）。loader は、いつも 404 を投げる。action は Response.json() で返す（投げない。方法の 404 だけは投げる）
// - 流れ（data-model.md の 3.3〜3.6）: 方法（POST 以外は 404）→ ログイン（null なら 401）→ 本文（parseAnswerBody）→ その人の相談のやりとりを読む
//   （無ければ 404、進行中でない・turn が違う・答え済みなら 409、選択肢の数以上の choice なら rejected で 400）→ 答えを記録（変わった行が 0 なら 409）
//   → 1・2問目の後は次の質問、3問目の後は店と旅程表を batch で読んでおすすめ（R-02。次に何をするかは問の番号だけで決める）→ Gemini（1回だけ）→ 記録
// - Gemini に渡す答えは、サーバーが記録した選択肢の文（要求の本文の値ではない。FR-017a）。店の情報はおすすめのときだけ（FR-007）
// - Gemini の回数がすでに 4 の相談で、さらに呼ぶ必要が出たら（本来は起きない）、呼ばずに失敗にする（data-model.md の 2）
// - おすすめの店は、検査（R-06）で載っている店に絞ったもの。店名は D1 の今の店名（FR-006）。旅程表はその人のもの（F5 の ownPlanOptionsStatement）
// - 時計は new Date() を1回だけ取る。応答はどれも Cache-Control: no-store。ログは app/routes/oji-consultations.ts と同じ決まり
// - 記録の失敗の後始末（research.md R-10、data-model.md の 3.6a）: 答えを記録した後に、Gemini の答えを記録できなかった（409。ほかの要求が相談を
//   終えた）か D1 が投げた（500）ときは、使った Gemini の回数とトークンを相談の行に足し、まだ進行中なら failed にする（settleConsultation。
//   後の答えが 409 で止まらないように）。後始末はできるだけ行い、失敗しても応答の状態の番号は変えない（失敗の名前だけの1行を足す）
// - おすすめのときに載せている店が 0 件なら、Gemini を呼ばずに失敗にする（費用をかけない）
// F11（specs/011-oji-variety の data-model.md の 2・3.3、research.md R-02・R-03・R-04・R-06、FR-002〜FR-005・FR-008、tasks.md T025）:
// - きまぐれにした相談（kind = 'pick'）への答えは、答えの照らし合わせより前に 409（書き換えた答えで、進行中のきまぐれの相談を rejected にしない）
// - 相談の始めに選んだもの（variety_json）を記録から読み直す（乱数を引き直さない）。次の質問の要求に、その問の題材と関わるタグ・選択肢の数・
//   つまみを入れ、おまかせの問なら辞書のおまかせの文（相談の言語）を検査に渡して選択肢の最後に足す。おすすめの要求にはつまみを入れる
// - 形の合わない variety_json（F10 の相談・文書から消した題材）では、題材・選択肢の数・つまみ・おまかせなしの要求にする（F10 と同じ形）
// - 時の情報は、その要求を受けた時の日本時間で計算する（記録の time は使わない）
// - おまかせを選んだ答えかは、記録した答えの文が辞書のおまかせの文（相談の言語）と同じかで決める（variety_json が読めなくても見分ける）
// - 反応の一言（specs/011-oji-variety の contracts/http.md の 2、data-model.md の 3.6・3.7、research.md R-09・R-13、FR-009〜FR-012、tasks.md T029）:
//   次の質問とおすすめの要求で、いつも直前の答えへの反応を求める（wantReaction）。検査（parseReaction）を通った反応だけを応答の reaction に入れ、
//   答えた問の行に記録する（次の質問の行の追加・おすすめの記録と同じ batch）。合わない反応は null にして、相談はそのまま続ける（SC-004）。
//   反応の文はログに出さない。おすすめの応答には「ほかの店も」の残りの回数（othersLeft。初めは OJI_OTHERS_MAX）を入れる
import { env } from "cloudflare:workers";

import type { Route } from "./+types/oji-answers";
import { messages } from "~/i18n";
import { userContext } from "~/lib/auth/user-context";
import {
  endConsultation,
  readConsultationTurns,
  readRecommendSources,
  recordAnswer,
  recordRecommendations,
  recordTurn,
  settleConsultation,
} from "~/lib/oji/consultations.server";
import { callGemini, type GeminiCallResult, type GeminiUsage } from "~/lib/oji/gemini-client.server";
import { OJI_OTHERS_MAX, OJI_QUESTION_COUNT } from "~/lib/oji/limits";
import { ojiLogLine, type OjiLogResult } from "~/lib/oji/oji-log.server";
import type { OjiPromptInput } from "~/lib/oji/prompt.server";
import { cryptoRandom, shuffle } from "~/lib/oji/random";
import { parseAnswerBody } from "~/lib/oji/request.server";
import { timeOfDayJst } from "~/lib/oji/time-of-day";
import { parseVariety } from "~/lib/oji/variety";
import { ojiVoiceConfig } from "~/lib/oji/voice-config";
import { buildDetaillessErrorLog, formatErrorLog } from "../../workers/request-log";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const NO_USAGE: GeminiUsage = { inputTokens: 0, outputTokens: 0 };
/** 1相談で Gemini を呼ぶ回数の上限（1問目・2問目・3問目・おすすめ。FR-017） */
const MAX_GEMINI_CALLS = OJI_QUESTION_COUNT + 1;

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404, headers: NO_STORE });
}

/** 応答の本文（contracts/http.md の 1・3。F11 で reaction と othersLeft を足した） */
type AnswerResponseBody =
  | { ok: true; kind: "question"; turn: 2 | 3; reaction: string | null; question: string; choices: string[] }
  | {
      ok: true;
      kind: "recommended";
      reaction: string | null;
      intro: string;
      izakayas: { id: number; name: string; reason: string }[];
      plans: { id: number; name: string | null }[];
      othersLeft: number;
    }
  | {
      ok: false;
      error: "invalid" | "rejected" | "unauthenticated" | "not_found" | "conflict" | "server" | "failed" | "resting" | "timeout";
    };

/** Gemini の失敗の理由ごとの状態の番号（R-07） */
const FAILURE_STATUS = { resting: 503, timeout: 504, failed: 502 } as const;

/** Gemini の回数に足すか（キーが無くて呼ばなかったときだけ 0） */
function geminiCallsOf(result: GeminiCallResult | null): 0 | 1 {
  if (result === null) return 0;
  return result.ok || result.status !== null || result.reason !== "resting" ? 1 : 0;
}

export async function action({ request, context }: Route.ActionArgs): Promise<Response> {
  // 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404, headers: NO_STORE });

  const startedAt = Date.now();
  const respond = (body: AnswerResponseBody, status: number, log?: { result: OjiLogResult; geminiStatus?: number | null; usage?: GeminiUsage; missed?: number }) => {
    if (log !== undefined) {
      const usage = log.usage ?? NO_USAGE;
      console.log(
        ojiLogLine({
          step: "answer",
          result: log.result,
          ...(typeof log.geminiStatus === "number" ? { geminiStatus: log.geminiStatus } : {}),
          ms: Date.now() - startedAt,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          ...(log.missed !== undefined ? { missed: log.missed } : {}),
        }),
      );
    }
    return Response.json(body, { status, headers: NO_STORE });
  };

  const user = context.get(userContext);
  if (user === null) return respond({ ok: false, error: "unauthenticated" }, 401);

  const parsed = await parseAnswerBody(request);
  if (!parsed.ok) return respond({ ok: false, error: "invalid" }, 400, { result: "invalid" });
  const { consultationId, turn, choice } = parsed.body;

  const now = new Date();
  let gemini: GeminiCallResult | null = null;
  // 答えを記録したか、この要求の Gemini の回数とトークンを記録に入れたか（後始末が要るかの見分け）
  let answered = false;
  let settled = false;

  /** 後始末（3.6a）。投げない。失敗したら名前だけの1行（D1 のエラーの文を出さない） */
  const settleBestEffort = async (consultationId: number, userId: number, status: 409 | 500) => {
    try {
      await settleConsultation(env.DB, { consultationId, userId, geminiCalls: geminiCallsOf(gemini), usage: gemini?.usage ?? NO_USAGE, now });
      settled = true;
    } catch (error) {
      // 失敗の1行の status は、返す応答の状態の番号（409 か 500）
      console.error(formatErrorLog(buildDetaillessErrorLog(request, error, status)));
    }
  };

  try {
    const consultation = await readConsultationTurns(env.DB, consultationId, user.id);
    if (consultation === null) return respond({ ok: false, error: "not_found" }, 404, { result: "not_found" });
    const conflict = () => respond({ ok: false, error: "conflict" }, 409, { result: "conflict" });
    // きまぐれにした相談には答えない（照らし合わせより前。選択肢に無い答えでも rejected にしない。data-model.md の 3.3）
    if (consultation.kind === "pick") return conflict();
    if (consultation.status !== "in_progress") return conflict();
    const last = consultation.turns.at(-1);
    if (last === undefined || last.turnNo !== turn || last.answerIndex !== null) return conflict();

    // 選択肢の数以上の答え: 断って相談を rejected にする（Gemini を呼ばない。FR-017a）
    if (choice >= last.choices.length) {
      await endConsultation(env.DB, { consultationId, userId: user.id, status: "rejected", geminiCalls: 0, usage: NO_USAGE, now });
      return respond({ ok: false, error: "rejected" }, 400, { result: "rejected" });
    }

    if (!(await recordAnswer(env.DB, { consultationId, userId: user.id, turnNo: turn, choice, now }))) return conflict();
    answered = true;

    // 失敗で終える（3.6 の failed。ほかの要求が先に終えていても、使った Gemini の回数とトークンは足す。3.6a）
    const fail = async (reason: "failed" | "resting" | "timeout", result: GeminiCallResult | null) => {
      const usage = result?.usage ?? NO_USAGE;
      await settleConsultation(env.DB, { consultationId, userId: user.id, geminiCalls: geminiCallsOf(result), usage, now });
      settled = true;
      return respond({ ok: false, error: reason }, FAILURE_STATUS[reason], { result: reason, geminiStatus: result?.status ?? null, usage });
    };
    // Gemini の答えを記録できなかった（ほかの要求が相談を終えた）: 409 のまま、使った分を足す
    const conflictAfterGemini = async (result: Extract<GeminiCallResult, { ok: true }>) => {
      await settleBestEffort(consultationId, user.id, 409);
      return respond({ ok: false, error: "conflict" }, 409, { result: "conflict", geminiStatus: result.status, usage: result.usage });
    };

    // 本来は起きない（1・2・3問目とおすすめで4回）。上限に達していたら呼ばずに失敗にする
    if (consultation.geminiCalls >= MAX_GEMINI_CALLS) return await fail("failed", null);

    // 相談の始めに選んだもの（記録を読み直す。引き直さない）。形が合わない・文書に無い題材なら null（題材・つまみなしの要求）
    const config = ojiVoiceConfig();
    const variety = parseVariety(consultation.varietyJson, config.topics);
    const omakaseText = messages[consultation.locale].oji.omakaseChoice;

    // これまでのやりとり（答えはサーバーが記録した選択肢の文）。今答えた問は、今の choice の文
    const turns: OjiPromptInput["turns"] = [];
    for (const row of consultation.turns) {
      const answerIndex = row.turnNo === turn ? choice : row.answerIndex;
      const answer = answerIndex === null ? undefined : row.choices[answerIndex];
      // 前の問が答えていない・記録の選択肢に無い（本来は起きない）なら失敗にする
      if (answer === undefined) return await fail("failed", null);
      turns.push({ question: row.question, choices: row.choices, answer, omakase: answer === omakaseText });
    }

    const geminiConfig = { model: env.GEMINI_MODEL, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY };
    // キーが無くて呼ばなかったときだけ、Gemini の回数を足さない（geminiCallsOf）
    const failFromGemini = (result: GeminiCallResult) => fail(result.ok ? "failed" : result.reason, result);

    if (turn < OJI_QUESTION_COUNT) {
      // 1・2問目の後: 次の質問
      const nextTurn = (turn + 1) as 2 | 3;
      const index = nextTurn - 1;
      const topic = variety === null ? undefined : config.topics.find((entry) => entry.name === variety.topics[index]);
      gemini = await callGemini(
        {
          locale: consultation.locale,
          step: "next",
          questionNo: nextTurn,
          turns,
          time: timeOfDayJst(now),
          knobs: variety?.knobs ?? {},
          wantReaction: true,
          ...(topic !== undefined ? { topic: { name: topic.name, tags: topic.tags } } : {}),
          ...(variety !== null ? { choiceCount: variety.choiceCounts[index] } : {}),
        },
        geminiConfig,
        variety?.omakase[index] === true ? { omakaseText } : {},
      );
      if (!gemini.ok || gemini.output.kind !== "question") return await failFromGemini(gemini);
      const { question, choices } = gemini.output;
      // 反応は検査を通ったものだけ（合わなければ null。答えた問の行に、次の問の行と同じ batch で書く）
      const reaction = gemini.output.reaction ?? null;
      const recorded = await recordTurn(env.DB, {
        consultationId,
        userId: user.id,
        turnNo: nextTurn,
        greeting: null,
        question,
        choices,
        reaction,
        usage: gemini.usage,
        now,
      });
      if (!recorded) return await conflictAfterGemini(gemini);
      settled = true;
      return respond({ ok: true, kind: "question", turn: nextTurn, reaction, question, choices }, 200, {
        result: "ok",
        geminiStatus: gemini.status,
        usage: gemini.usage,
      });
    }

    // 3問目の後: 店の一覧と旅程表を1回の batch で読み、おすすめ
    const sources = await readRecommendSources(env.DB, user.id);
    // 載せている店が 0 件（相談の途中で店が外れた）: すすめられる店が無いので、Gemini を呼ばずに失敗にする
    if (sources.izakayas.length === 0) return await fail("failed", null);
    gemini = await callGemini(
      {
        locale: consultation.locale,
        step: "recommend",
        mode: "normal",
        turns,
        // 店の並びを相談ごとに混ぜる（一覧の先頭の店に偏らないように。F11 US3、research.md R-07。全店のまま）
        izakayas: shuffle(sources.izakayas, cryptoRandom()),
        time: timeOfDayJst(now),
        knobs: variety?.knobs ?? {},
        wantReaction: true,
      },
      geminiConfig,
    );
    if (!gemini.ok || gemini.output.kind !== "recommend") return await failFromGemini(gemini);

    // 検査（R-06）で載っている店に絞ってある。店名は D1 の今の店名
    const names = new Map(sources.izakayas.map((shop) => [shop.id, shop.name]));
    const picks = gemini.output.picks.filter((pick) => names.has(pick.id));
    if (picks.length === 0) return await fail("failed", gemini);
    // 3問目の答えへの反応（検査を通ったものだけ。3問目の行に、すすめた店と同じ batch で書く）
    const reaction = gemini.output.reaction ?? null;
    const recorded = await recordRecommendations(env.DB, {
      consultationId,
      userId: user.id,
      picks: picks.map((pick) => ({ izakayaId: pick.id, reason: pick.reason })),
      round: 0,
      reaction,
      usage: gemini.usage,
      now,
    });
    if (!recorded) return await conflictAfterGemini(gemini);
    settled = true;
    return respond(
      {
        ok: true,
        kind: "recommended",
        reaction,
        intro: gemini.output.intro,
        izakayas: picks.map((pick) => ({ id: pick.id, name: names.get(pick.id)!, reason: pick.reason })),
        plans: sources.plans.map((plan) => ({ id: plan.id, name: plan.name })),
        othersLeft: OJI_OTHERS_MAX,
      },
      200,
      { result: "ok", geminiStatus: gemini.status, usage: gemini.usage, missed: gemini.output.missed },
    );
  } catch (error) {
    // D1 のエラーの文は値を含みうるので出さない。名前だけの1行
    console.error(formatErrorLog(buildDetaillessErrorLog(request, error)));
    // 答えを記録した後なら、後始末（使った Gemini の回数とトークンを足し、進行中なら failed にする。3.6a）
    if (answered && !settled) await settleBestEffort(parsed.body.consultationId, user.id, 500);
    return respond({ ok: false, error: "server" }, 500, { result: "server", geminiStatus: gemini?.status ?? null, usage: gemini?.usage });
  }
}
