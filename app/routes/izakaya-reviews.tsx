// クチコミを書く口（`POST /izakaya_reviews`。specs/023-izakaya-reviews の contracts/http.md の 0・1、data-model.md の 3.2・5・6、research.md R-04・R-05・S-01 の B、
// FR-009〜FR-015・FR-019、tasks.md T036）。
// - 画面の経路（loader・action・何も描かない部品）にする（F5 の app/routes/izakaya-plans.tsx と同じ。GET に React Router の 400 の JSON を出さないため）。
//   loader は、いつも 404 を投げる。部品は null
// - 入口（workers/handler.ts）の CSRF の確かめを先に通る（よそのオリジンは 403 で、ここまで届かない）
// - action の確かめる順（contracts/http.md の 1）:
//   1. 方法が POST でなければ 404 を投げる（ログインの確かめより前。未ログインでも 404）
//   2. 本文を1回だけ読む（決めた5つの名前だけ。上限を超える・読めない本文は、どの値も無いものとして扱う。readReviewCreateRequest）
//   3. inline=1 が無ければ 400 を投げる（ログインの確かめより前。何も書かない・ログインの画面へ移さない。JavaScript 無しの書く口は作らない。S-01 の B）
//   4. 未ログイン（切れた）は 401 の値（requireUser で /login へ移さない）
//   5. 店の番号の形（parseId）が合わなければ not_found（無い店と同じ応答。あるかどうかを明かさない）
//   6. request_id の形（小文字の UUID）が合わなければ invalid
//   7. 本文と名前の出し方の検証（validateReviewForm）が通らなければ validation と reasons
//   8. 書く（createReview。1つの batch()。載せている店・二重送信・1日の上限は書く文の条件）
//   9. F25: 作ったら waitUntil で、おぢの検索用のベクトルを作る（応答は待たせない。失敗しても成功の応答）
// - 書いた人（新しく作る行の持ち主）は、セッションのユーザー（userContext）だけ。要求の値（user_id・表示名など）は読まない。名前で出すときの表示名は、
//   書く文の中で DB の今の名前を写す（FR-015）
// - 応答は値（JSON）だけ。303 と Cookie の知らせ（flash）は使わない。応答に、書いた人の番号・Google の ID・作った時刻・クチコミの番号・request_id・本文を入れない（FR-009）
// - ログの項目を足さない。本文・表示名・番号・request_id をログにも例外の文にも出さない（FR-019。値は bind で渡すので、D1 の失敗の文に本文は入らない）。
//   D1 の失敗（例外）は捕まえずに投げる（F1 の 500 のエラーページ。clientAction が server の値にする）
// - 今の時刻は1回だけ取り、日本時間の日付と日時の両方に使う（createReview に渡す。F25 のベクトルの作った日時にも使う）
// - clientAction: 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（F7 の runServerAction）
import { env, waitUntil } from "cloudflare:workers";
import { data } from "react-router";

import type { Route } from "./+types/izakaya-reviews";
import { runServerAction } from "~/lib/action-failure";
import { userContext } from "~/lib/auth/user-context";
import { parseId } from "~/lib/izakaya-search";
import { readReviewCreateRequest } from "~/lib/reviews-request.server";
import { embedNewReview } from "~/lib/oji/review-embedding.server";
import { createReviewWithId, type CreateReviewOutcome } from "~/lib/reviews.server";
import { isReviewRequestId, validateReviewForm } from "~/lib/reviews/rules";

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

/** 書く文の結果ごとの応答（created と duplicate は同じ成功。二重送信は数え直さない） */
const OUTCOME_RESPONSES: Record<Exclude<CreateReviewOutcome, "created" | "duplicate">, { error: "conflict" | "not_found" | "limited"; status: number }> = {
  conflict: { error: "conflict", status: 409 },
  not_found: { error: "not_found", status: 404 },
  limited: { error: "limited", status: 429 },
};

export async function action({ request, context }: Route.ActionArgs) {
  // 1. 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "POST") throw new Response(null, { status: 404 });

  // 2. 本文を1回だけ読む（決めた名前だけ）
  const body = await readReviewCreateRequest(request);
  // 3. 画面を移らない送信（inline=1）でなければ 400（ログインの確かめより前。何も書かない。S-01 の B）
  if (!body.inline) throw new Response(null, { status: 400 });

  // 4. 未ログイン（切れた）: 何も書かずに 401 の値（ログインの画面へは移さない）
  const user = context.get(userContext);
  if (user === null) return data({ ok: false as const, error: "unauthenticated" as const }, { status: 401 });

  // 5. 店の番号の形: 合わなければ、無い店と同じ not_found
  const izakayaId = parseId(body.izakayaId);
  if (izakayaId === null) return data({ ok: false as const, error: "not_found" as const }, { status: 404 });
  // 6. request_id の形
  if (!isReviewRequestId(body.requestId)) return data({ ok: false as const, error: "invalid" as const }, { status: 400 });
  // 7. 本文と名前の出し方の検証（本文は整えてから。理由は重ねて返す）
  const validated = validateReviewForm({ body: body.body, display: body.display });
  if (!validated.ok) return data({ ok: false as const, error: "validation" as const, reasons: validated.reasons }, { status: 422 });

  // 8. 書く（持ち主はセッションのユーザーだけ。今の時刻は1回だけ取る）
  const now = new Date();
  const { outcome, reviewId } = await createReviewWithId(env.DB, {
    userId: user.id,
    izakayaId,
    requestId: body.requestId,
    display: validated.value.display,
    body: validated.value.body,
    now,
  });
  // 9. F25: 作ったら、応答の後におぢの検索用のベクトルを作る（失敗しても書く操作は成功のまま。specs/025-oji-rag の research.md R-05）
  if (outcome === "created" && reviewId !== null) {
    waitUntil(embedNewReview({ db: env.DB, apiKey: (env as Env & GeminiSecretEnv).GEMINI_API_KEY, reviewId, now }));
  }
  if (outcome === "created" || outcome === "duplicate") return data({ ok: true as const });
  const { error, status } = OUTCOME_RESPONSES[outcome];
  return data({ ok: false as const, error }, { status });
}

/** 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（F7。specs/007-error-notices の research.md R-03） */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerAction(serverAction);

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function IzakayaReviews() {
  return null;
}
