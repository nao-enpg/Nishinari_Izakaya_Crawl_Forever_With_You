// 本人が自分のクチコミを消す口（`DELETE /izakaya_reviews/:id`。specs/023-izakaya-reviews の contracts/http.md の 0・2、data-model.md の 3.3・5、
// research.md R-04・R-15・S-01 の B・S-03 の D、FR-009・FR-016・FR-019、tasks.md T044）。
// - 画面の経路（loader・action・何も描かない部品）にする（app/routes/izakaya-reviews.tsx・izakaya-plan.tsx と同じ。GET に React Router の 400 の JSON を出さないため）。
//   loader は、いつも 404 を投げる。部品は null
// - 入口（workers/handler.ts）の CSRF の確かめを先に通る（よそのオリジンは 403 で、ここまで届かない）
// - action の確かめる順（contracts/http.md の 2）:
//   1. 方法が DELETE でなければ 404 を投げる（POST も 404。ログインの確かめより前。JavaScript が無いと消せない。画面の中の確認を経ずに消さない。C-022）
//   2. 本文の inline を読む（決めた名前 inline だけ。REVIEW_DESTROY_MAX_BYTES まで。readReviewDestroyInline）
//   3. inline=1 が無ければ 400 を投げる（ログインの確かめより前。何も消さない・ログインの画面へ移さない。S-01 の B）
//   4. 未ログイン（切れた）は 401 の値（requireUser で /login へ移さない）
//   5. 番号の形（parseId）が合わなければ not_found
//   6. 消す（removeOwnReview。行ごと消す〈物理削除。S-03 の D〉。持ち主の条件〈user_id = ログイン中のユーザー〉は文の中）。
//      他人の・無い・もう消した番号は、どれも同じ not_found（あるかどうかを明かさない）
// - 消す人は、セッションのユーザー（userContext）だけ。本文・クエリの値（user_id など）は読まない（憲法 III）
// - 応答は値（JSON）だけ。303 と Cookie の知らせ（flash）は使わない。応答に、書いた人の番号・クチコミの番号・本文を入れない（FR-009）
// - ログの項目を足さない。本文・表示名・番号をログにも例外の文にも出さない（FR-019。番号は bind で渡す）。D1 の失敗は捕まえずに投げる（clientAction が server の値にする）
// - 消した後（200）は詳細の loader が既定で読み直し、404 の値でも詳細の shouldRevalidate（isGoneActionResult）が読み直す（app/routes/izakaya.tsx。C2）
import { env } from "cloudflare:workers";
import { data } from "react-router";

import type { Route } from "./+types/izakaya-review";
import { runServerAction } from "~/lib/action-failure";
import { userContext } from "~/lib/auth/user-context";
import { parseId } from "~/lib/izakaya-search";
import { readReviewDestroyInline } from "~/lib/reviews-request.server";
import { removeOwnReview } from "~/lib/reviews.server";

/** GET・HEAD は、いつも 404 */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

export async function action({ request, context, params }: Route.ActionArgs) {
  // 1. 受けない方法は 404（ログインの確かめより前。未ログインでも 404）
  if (request.method.toUpperCase() !== "DELETE") throw new Response(null, { status: 404 });

  // 2. 本文の inline を読む（決めた名前だけ）
  const inline = await readReviewDestroyInline(request);
  // 3. 画面を移らない送信（inline=1）でなければ 400（ログインの確かめより前。何も消さない。S-01 の B）
  if (!inline) throw new Response(null, { status: 400 });

  // 4. 未ログイン（切れた）: 何も消さずに 401 の値（ログインの画面へは移さない）
  const user = context.get(userContext);
  if (user === null) return data({ ok: false as const, error: "unauthenticated" as const }, { status: 401 });

  // 5. 番号の形: 合わなければ、無い番号と同じ not_found
  const reviewId = parseId(params.id);
  if (reviewId === null) return data({ ok: false as const, error: "not_found" as const }, { status: 404 });

  // 6. 消す（持ち主の条件は文の中。他人の・無い・もう消した番号は 0 行で not_found）
  const outcome = await removeOwnReview(env.DB, { userId: user.id, reviewId, now: new Date() });
  if (outcome === "removed") return data({ ok: true as const });
  return data({ ok: false as const, error: "not_found" as const }, { status: 404 });
}

/** 通信とサーバーの失敗を、投げずに { ok: false, error } の値で返す（F7。specs/007-error-notices の research.md R-03） */
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => runServerAction(serverAction);

/** 画面の経路にするためだけの部品（描かれることは無い） */
export default function IzakayaReview() {
  return null;
}
