// 自由に聞くの口（`POST /oji/ask`。specs/025-oji-rag の contracts/http.md の 2・3、research.md R-03・R-04・R-06・S-01・S-02、
// spec FR-004〜FR-013・FR-015・FR-018・FR-021〜FR-026、tasks.md T027・T032）。
// - 画面を持たない経路（resource route）。loader は、いつも 404 を投げる。action は Response.json() で返す（方法の 404 だけは投げる）
// - 確かめの順: 方法 → ログイン（401）→ 本文（400。CSRF は Worker の入口で確かめ済み）→ 持ち主（404）→ 文が消えた・最後の往復から1時間（409 expired）
//   → 状態と往復の番号（409 conflict）。往復は1つの文で先に取り、同時の二重送信は片方だけが Gemini を呼ぶ
// - 1往復: 質問の埋め込み（3 秒）→ 近い順に12店（必ず入れる店を含む）→ 資料 → Gemini（1回。店のことを聞かれたときだけ Google マップの道具。
//   道具つきで断られた・読めない答えで、経過が 5 秒以内なら道具を外して1回だけ呼び直す）→ 1回の batch() で記録（3往復目は文も消す）
// - サーバーは、要求を受けてから 13 秒を超えて Gemini を呼ばない（シートの待ちは 15 秒）
// - 誰の相談かは、セッションのユーザーの番号だけで決める。Gemini への要求は OjiFreePromptInput（ユーザーの値を持てない型）だけで作る
// - Google マップの出典は D1 に保存しない（応答にだけ入れる。FR-019）
// - ログは type: "oji" の1行（ojiLogLine。step は ask。質問の文・答えの文・ベクトル・店の番号・相談の番号を出さない。FR-025）
// - 時計は new Date() を1回だけ取る（経過の計算だけは Date.now()）。応答はどれも Cache-Control: no-store
import { env } from "cloudflare:workers";

import type { Route } from "./+types/oji-ask";
import { userContext } from "~/lib/auth/user-context";
import { hasListedIzakayas, startConsultation } from "~/lib/oji/consultations.server";
import { nextDayStartJst } from "~/lib/oji/day-jst";
import { embedQuery } from "~/lib/oji/embedding-client.server";
import { queryText } from "~/lib/oji/embedding-codec";
import { loadEmbeddingRows } from "~/lib/oji/embeddings.server";
import { thinkingLevelFrom, type OjiFreePromptInput } from "~/lib/oji/free-prompt.server";
import { normalizeFreeQuestion } from "~/lib/oji/free-question";
import {
  claimFreeTurn,
  clearExpiredConsultation,
  failFreeConsultation,
  readTurnAnswer,
  readFreeConsultation,
  readFreeSources,
  readReviewBodies,
  recordFreeTurn,
  releaseFreeTurn,
  type OjiFreeSpend,
} from "~/lib/oji/free.server";
import { callFreeGemini, type FreeGeminiCallResult, type GeminiUsage, type OjiMapsSource } from "~/lib/oji/gemini-client.server";
import {
  OJI_EMBED_QUERY_TIMEOUT_MS,
  OJI_FREE_BUDGET_MS,
  OJI_FREE_EXPIRE_MS,
  OJI_FREE_REVIEWS_PER_SHOP,
  OJI_FREE_RETRY_WITHIN_MS,
  OJI_FREE_SHOP_COUNT,
  OJI_FREE_TURN_MAX,
} from "~/lib/oji/limits";
import { shouldUseMapsTool } from "~/lib/oji/maps-decision";
import { ojiLogLine, type OjiLogResult } from "~/lib/oji/oji-log.server";
import { parseAskBody } from "~/lib/oji/request.server";
import { rankShops, type PreviousTurn } from "~/lib/oji/retrieval";
import { timeOfDayJst } from "~/lib/oji/time-of-day";
import { buildDetaillessErrorLog, formatErrorLog } from "../../workers/request-log";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const NO_USAGE: GeminiUsage = { inputTokens: 0, outputTokens: 0 };
/** 1回の Gemini の打ち切りの上限（ミリ秒。gemini-client.server.ts の GEMINI_TIMEOUT_MS と同じ） */
const GEMINI_CALL_MAX_MS = 8_000;
/** 応答の理由と出典の題の長さの上限（コードポイント。contracts/http.md の 2） */
const REASON_MAX = 120;
const SOURCE_TITLE_MAX = 120;

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404, headers: NO_STORE });
}

type FailureReason = "resting" | "timeout" | "failed";
const FAILURE_STATUS = { resting: 503, timeout: 504, failed: 502 } as const;

type AskResponseBody =
  | {
      ok: true;
      kind: "free_answer";
      consultationId: number;
      turn: 1 | 2 | 3;
      reply: string;
      izakayas: { id: number; name: string; reason: string }[];
      plans: { id: number; name: string | null }[];
      sources: OjiMapsSource[];
      turnsLeft: number;
    }
  | { ok: false; error: "invalid" | "unauthenticated" | "not_found" | "conflict" | "expired" | "server" | "no_izakayas" | FailureReason }
  | { ok: false; error: "limited"; scope: "user" | "site"; retryAt: string };

const clip = (text: string, max: number) => Array.from(text).slice(0, max).join("");

export async function action({ request, context }: Route.ActionArgs): Promise<Response> {
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404, headers: NO_STORE });

  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  let usage: GeminiUsage = NO_USAGE;
  let geminiStatus: number | null = null;
  let mapsTool = false;
  let fallback = false;
  let sourceCount = 0;
  const respond = (body: AskResponseBody, status: number, result?: OjiLogResult) => {
    if (result !== undefined) {
      console.log(
        ojiLogLine({
          step: "ask",
          result,
          ...(geminiStatus !== null ? { geminiStatus } : {}),
          ms: elapsed(),
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          maps: mapsTool,
          sources: sourceCount,
          fallback,
        }),
      );
    }
    return Response.json(body, { status, headers: NO_STORE });
  };

  const user = context.get(userContext);
  if (user === null) return respond({ ok: false, error: "unauthenticated" }, 401);

  const parsed = await parseAskBody(request);
  if (!parsed.ok) return respond({ ok: false, error: "invalid" }, 400, "invalid");
  const normalized = normalizeFreeQuestion(parsed.body.question);
  if (!normalized.ok) return respond({ ok: false, error: "invalid" }, 400, "invalid");
  const question = normalized.question;
  const body = parsed.body;
  const now = new Date();

  // この要求で取った往復と、使った分（失敗しても相談に足す）
  let consultationId: number | null = null;
  let claimedTurn: 1 | 2 | 3 | null = null;
  const spend: OjiFreeSpend = { geminiCalls: 0, usage: NO_USAGE, embedCalls: 0, embedChars: 0, mapsCalls: 0 };
  let recorded = false;

  /** 失敗で終える（1回目は failed、2・3回目は往復を戻す）。投げない */
  const settle = async () => {
    if (consultationId === null || claimedTurn === null || recorded) return;
    try {
      if (claimedTurn === 1) await failFreeConsultation(env.DB, { consultationId, userId: user.id, spend, now });
      else await releaseFreeTurn(env.DB, { consultationId, userId: user.id, turn: claimedTurn, spend, now });
      recorded = true;
    } catch (error) {
      console.error(formatErrorLog(buildDetaillessErrorLog(request, error, 500)));
    }
  };
  const fail = async (reason: FailureReason) => {
    await settle();
    return respond({ ok: false, error: reason }, FAILURE_STATUS[reason], reason);
  };

  /**
   * 記録済みの往復を返す（送り直しの応答。PR #128 のレビューの指摘）。同じ質問で、文が残り、Google マップを使っていない往復だけ
   * （Google マップの出典は保存しないので、使った往復は出典なしで返さずに null → 409 conflict）
   */
  const replay = async (id: number, turn: 1 | 2 | 3, asked: string, freeTurn: number, plans: { id: number; name: string | null }[]) => {
    const saved = await readTurnAnswer(env.DB, { consultationId: id, userId: user.id, turn });
    if (saved === null || saved.mapsUsed || saved.question !== asked) return null;
    return respond(
      {
        ok: true,
        kind: "free_answer",
        consultationId: id,
        turn,
        reply: saved.reply,
        izakayas: saved.picks,
        plans,
        sources: [],
        // 次の往復が先に進んでいても、今の残りを返す
        turnsLeft: Math.max(0, OJI_FREE_TURN_MAX - freeTurn),
      },
      200,
      "ok",
    );
  };

  try {
    let locale: "ja" | "en";
    let history: { question: string; reply: string }[] = [];
    let previous: PreviousTurn[] = [];
    // 1回目は始める前に読んだ材料を使い回す（D1 を2度読まない）
    let firstSources: Awaited<ReturnType<typeof readFreeSources>> | null = null;
    let firstRows: Awaited<ReturnType<typeof loadEmbeddingRows>> | null = null;

    if (body.turn === 1) {
      locale = body.locale;
      if (!(await hasListedIzakayas(env.DB))) return respond({ ok: false, error: "no_izakayas" }, 503, "no_izakayas");
      // ベクトルが1つも無い（デプロイの直後など）: 相談を作らず数えずに休み（FR-021）
      const probe = await readFreeSources(env.DB, user.id);
      const probeRows = await loadEmbeddingRows(env.DB, probe.version);
      if (probeRows.length === 0) return respond({ ok: false, error: "resting" }, 503, "resting");
      firstSources = probe;
      firstRows = probeRows;

      const started = await startConsultation(env.DB, { userId: user.id, requestId: body.requestId, locale, now, kind: "free" });
      if (started.kind === "limited") {
        return respond({ ok: false, error: "limited", scope: started.scope, retryAt: nextDayStartJst(now).toISOString() }, 429, "limited");
      }
      if (started.kind === "existing") {
        // 二重送信: 1往復目が記録済みで文が消えていなければ、その答えを返す（Gemini を呼ばない）
        const read = await readFreeConsultation(env.DB, { consultationId: started.consultationId, userId: user.id });
        if (read === null || read.kind !== "free") return respond({ ok: false, error: "conflict" }, 409, "conflict");
        if (read.textsCleared) return respond({ ok: false, error: "expired" }, 409, "expired");
        const replayed = await replay(started.consultationId, 1, question, read.freeTurn, probe.plans);
        return replayed ?? respond({ ok: false, error: "conflict" }, 409, "conflict");
      }
      consultationId = started.consultationId;
      claimedTurn = 1;
    } else {
      const read = await readFreeConsultation(env.DB, { consultationId: body.consultationId, userId: user.id });
      if (read === null || read.kind !== "free") return respond({ ok: false, error: "not_found" }, 404, "not_found");
      if (read.textsCleared) return respond({ ok: false, error: "expired" }, 409, "expired");
      if (now.getTime() - read.updatedAt.getTime() > OJI_FREE_EXPIRE_MS) {
        await clearExpiredConsultation(env.DB, { consultationId: body.consultationId, userId: user.id, now });
        return respond({ ok: false, error: "expired" }, 409, "expired");
      }
      if (read.freeTurn >= body.turn) {
        // 送り直し（書いた後に通信が切れた）: 同じ質問で記録済みなら、その答えを返す（Gemini を呼ばない）。ほかは 409 conflict
        const replayed = await replay(body.consultationId, body.turn, question, read.freeTurn, (await readFreeSources(env.DB, user.id)).plans);
        return replayed ?? respond({ ok: false, error: "conflict" }, 409, "conflict");
      }
      if (read.status !== "in_progress" || read.freeTurn !== body.turn - 1) return respond({ ok: false, error: "conflict" }, 409, "conflict");
      if (!(await claimFreeTurn(env.DB, { consultationId: body.consultationId, userId: user.id, turn: body.turn, now }))) {
        const again = await readFreeConsultation(env.DB, { consultationId: body.consultationId, userId: user.id });
        if (again?.textsCleared === true) return respond({ ok: false, error: "expired" }, 409, "expired");
        return respond({ ok: false, error: "conflict" }, 409, "conflict");
      }
      consultationId = body.consultationId;
      claimedTurn = body.turn;
      locale = read.locale;
      const done = read.turns.filter((turn) => turn.question !== null && turn.reply !== null);
      history = done.map((turn) => ({ question: turn.question!, reply: turn.reply! }));
      previous = done
        .slice()
        .reverse()
        .map((turn) => ({ question: turn.question!, recommendedIds: turn.recommendedIds }));
    }

    // 探す材料（載せている店・旅程表・版）と、質問の埋め込み
    const sources = firstSources ?? (await readFreeSources(env.DB, user.id));
    const rows = firstRows ?? (await loadEmbeddingRows(env.DB, sources.version));
    if (rows.length === 0) return await fail("resting");
    const text = queryText(
      question,
      previous.map((turn) => turn.question),
    );
    const embedded = await embedQuery(text, (env as Env & GeminiSecretEnv).GEMINI_API_KEY, OJI_EMBED_QUERY_TIMEOUT_MS);
    if (embedded.ok || embedded.status !== null || embedded.reason !== "resting") {
      spend.embedCalls += 1;
      spend.embedChars += text.length;
    }
    if (!embedded.ok) return await fail(embedded.reason);

    const ranked = rankShops({
      query: embedded.values,
      rows,
      shops: sources.shops,
      question,
      previous,
      limit: OJI_FREE_SHOP_COUNT,
      reviewsPerShop: OJI_FREE_REVIEWS_PER_SHOP,
    });
    const bodies = await readReviewBodies(
      env.DB,
      ranked.flatMap((shop) => shop.reviewIds),
    );
    const shopById = new Map(sources.shops.map((shop) => [shop.id, shop] as const));
    const izakayas: OjiFreePromptInput["izakayas"] = ranked.flatMap((item) => {
      const shop = shopById.get(item.izakayaId);
      if (shop === undefined) return [];
      // 本文が読めない（消した）クチコミは資料に入れない（SC-005）
      const reviews = item.reviewIds.map((id) => bodies.get(id)).filter((review): review is string => review !== undefined);
      return [{ id: shop.id, name: shop.name, description: shop.description, tags: shop.tags, reviews }];
    });
    if (izakayas.length === 0) return await fail("failed");

    mapsTool = shouldUseMapsTool({ question, shops: sources.shops, previousRecommendedIds: previous.flatMap((turn) => turn.recommendedIds) });
    const promptInput: OjiFreePromptInput = {
      locale,
      question,
      history,
      izakayas,
      time: timeOfDayJst(now),
      mapsTool,
      thinkingLevel: thinkingLevelFrom((env as Env & { GEMINI_THINKING_LEVEL?: string }).GEMINI_THINKING_LEVEL),
    };
    const config = { model: env.GEMINI_MODEL, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY };
    const addCall = (result: FreeGeminiCallResult, withTool: boolean) => {
      if (result.ok || result.status !== null || result.reason !== "resting") {
        spend.geminiCalls += 1;
        if (withTool) spend.mapsCalls += 1;
      }
      spend.usage = { inputTokens: spend.usage.inputTokens + result.usage.inputTokens, outputTokens: spend.usage.outputTokens + result.usage.outputTokens };
      usage = spend.usage;
      geminiStatus = result.status;
    };
    const budget = () => Math.min(GEMINI_CALL_MAX_MS, OJI_FREE_BUDGET_MS - elapsed());
    let gemini = await callFreeGemini(promptInput, config, budget());
    addCall(gemini, mapsTool);
    // 道具つきで断られた（4xx）・読めない答えで、経過が 5 秒以内なら、道具を外して1回だけ呼び直す（S-01 の B）
    const refused = !gemini.ok && gemini.reason === "failed" && gemini.status !== null && gemini.status >= 400 && gemini.status < 500;
    const unreadable = !gemini.ok && gemini.reason === "failed" && gemini.status === 200;
    if (mapsTool && (refused || unreadable) && elapsed() <= OJI_FREE_RETRY_WITHIN_MS) {
      fallback = true;
      gemini = await callFreeGemini({ ...promptInput, mapsTool: false }, config, budget());
      addCall(gemini, false);
    }
    if (!gemini.ok) return await fail(gemini.reason);

    const names = new Map(izakayas.map((shop) => [shop.id, shop.name] as const));
    const picks = gemini.output.picks.map((pick) => ({ id: pick.id, name: names.get(pick.id) ?? "", reason: clip(pick.reason, REASON_MAX) }));
    const sourcesOut = gemini.sources.map((source) => ({ uri: source.uri, title: clip(source.title, SOURCE_TITLE_MAX) }));
    sourceCount = sourcesOut.length;
    const turn = claimedTurn!;
    const ok = await recordFreeTurn(env.DB, {
      consultationId: consultationId!,
      userId: user.id,
      turn,
      question,
      reply: gemini.output.reply,
      mapsUsed: sourcesOut.length > 0,
      picks: picks.map(({ id, reason }) => ({ id, reason })),
      spend,
      final: turn === OJI_FREE_TURN_MAX,
      now,
    });
    if (!ok) {
      // 書く前に文が消えた（新しい相談・1時間）: 使った分を足し、続けずに新しい相談を案内する
      await settle();
      return respond({ ok: false, error: "expired" }, 409, "expired");
    }
    recorded = true;
    return respond(
      {
        ok: true,
        kind: "free_answer",
        consultationId: consultationId!,
        turn,
        reply: gemini.output.reply,
        izakayas: picks,
        plans: sources.plans,
        sources: sourcesOut,
        turnsLeft: OJI_FREE_TURN_MAX - turn,
      },
      200,
      "ok",
    );
  } catch (error) {
    console.error(formatErrorLog(buildDetaillessErrorLog(request, error)));
    await settle();
    return respond({ ok: false, error: "server" }, 500, "server");
  }
}
