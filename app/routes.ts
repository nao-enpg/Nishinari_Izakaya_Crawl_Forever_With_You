// 経路（specs/001-foundation/contracts/routes.md。docs/architecture.md の URL の互換表）。
// 現行の Rails と同じく、パスの大文字と小文字を区別する（/Contact は 404）。
// 最後の `*` が、ほかに当たらない URL を 404 にする（research.md R-11）。
import { type RouteConfig, type RouteConfigEntry, index, route } from "@react-router/dev/routes";

// ビルドの時に Node で読む（Workers のコードの型には process が無いので、読む値だけを宣言する）
declare const process: { env: Record<string, string | undefined> };

// テスト用ログインの経路は、E2E のビルド（CLOUDFLARE_ENV=e2e）だけに足す（specs/003-auth-mypage の contracts/test-login.md、research.md R-21）。
// ビルドの時に読むだけで、出力には入らない。staging・本番・手元のビルドには経路そのものが無い（scripts/check-build-artifacts.ts が毎回確かめる）。
const e2eRoutes: RouteConfigEntry[] =
  process.env.CLOUDFLARE_ENV === "e2e" ? [route("__e2e/login", "routes/e2e-login.ts", { caseSensitive: true })] : [];

export default [
  index("routes/home.tsx"),
  route("contact", "routes/contact.tsx", { caseSensitive: true }),
  route("terms", "routes/terms.tsx", { caseSensitive: true }),
  route("privacy_policy", "routes/privacy-policy.tsx", { caseSensitive: true }),
  route("izakayas", "routes/izakayas.tsx", { caseSensitive: true }),
  route("izakayas/:id", "routes/izakaya.tsx", { caseSensitive: true }),
  route("favorites", "routes/favorites.tsx", { caseSensitive: true }),
  route("favorites/:id", "routes/favorite.tsx", { caseSensitive: true }),
  route("izakaya_plans", "routes/izakaya-plans.tsx", { caseSensitive: true }),
  route("izakaya_plans/:id", "routes/izakaya-plan.tsx", { caseSensitive: true }),
  route("izakaya_plans/:id/reorder", "routes/izakaya-plan-reorder.tsx", { caseSensitive: true }),
  // クチコミを書く口（F23。specs/023-izakaya-reviews の contracts/http.md の 1。画面の経路で action を持つ。POST だけ）
  route("izakaya_reviews", "routes/izakaya-reviews.tsx", { caseSensitive: true }),
  // 本人が自分のクチコミを消す口（F23。contracts/http.md の 2。DELETE だけ）
  route("izakaya_reviews/:id", "routes/izakaya-review.tsx", { caseSensitive: true }),
  // チェックインする口（F24。specs/024-izakaya-checkins の contracts/http.md の 1。画面の経路で action を持つ。POST だけ）
  route("izakaya_checkins", "routes/izakaya-checkins.tsx", { caseSensitive: true }),
  route("plans", "routes/plans.tsx", { caseSensitive: true }),
  // plans/new を plans/:id より先に置く（/plans/new が詳細に当たらないように）
  route("plans/new", "routes/plan-new.tsx", { caseSensitive: true }),
  route("plans/:id", "routes/plan.tsx", { caseSensitive: true }),
  route("plans/:id/edit", "routes/plan-edit.tsx", { caseSensitive: true }),
  // お気に入りから旅程表に足す口（改善点の洗い出しの 10。差分台帳 A-011。画面の経路で action を持つ。POST だけ）
  route("plans/:id/favorites", "routes/plan-favorites.tsx", { caseSensitive: true }),
  route("login", "routes/login.tsx", { caseSensitive: true }),
  route("profile", "routes/profile.tsx", { caseSensitive: true }),
  route("profile/edit", "routes/profile-edit.tsx", { caseSensitive: true }),
  route("oauth/google", "routes/oauth-google.tsx", { caseSensitive: true }),
  // 西成おぢに相談の口（F10。画面を持たない経路。POST だけ。specs/010-oji-consult の contracts/http.md）
  route("oji/consultations", "routes/oji-consultations.ts", { caseSensitive: true }),
  route("oji/answers", "routes/oji-answers.ts", { caseSensitive: true }),
  // おぢのきまぐれの口（F11 US5。specs/011-oji-variety の contracts/http.md の 3）
  route("oji/pick", "routes/oji-pick.ts", { caseSensitive: true }),
  // ほかの店もの口（F11 US6。specs/011-oji-variety の contracts/http.md の 4）
  route("oji/others", "routes/oji-others.ts", { caseSensitive: true }),
  // 自由に聞くの口（F25。specs/025-oji-rag の contracts/http.md の 2）
  route("oji/ask", "routes/oji-ask.ts", { caseSensitive: true }),
  route("__e2e/server-error", "routes/e2e-server-error.tsx", { caseSensitive: true }),
  ...e2eRoutes,
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
