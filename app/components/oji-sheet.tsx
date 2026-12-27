// 相談のシート（specs/010-oji-consult の contracts/screens.md の 2、contracts/http.md の 4、data-model.md の 5、research.md R-02・R-06・R-12、
// FR-002〜FR-005・FR-012、tasks.md T025）。
// - shadcn/ui の Sheet（app/components/ui/sheet.tsx。下から出る）の中身。開いたボタンと Sheet の根は app/components/oji-button.tsx
// - 開くと requestId を crypto.randomUUID() で作って useRef に持ち、POST /oji/consultations を fetch で呼ぶ（credentials: "same-origin"、
//   AbortSignal.timeout(15000)。root の loader を呼び直さない。plan の Complexity Tracking）。選択肢を押すとすぐ loading にして押せなくし、POST /oji/answers を呼ぶ
// - 何問目か（「n/3」。読み上げは「3問中n問目」）、前の質問と答えは上に小さく残す、おすすめの店名と理由
// - おすすめから「詳細を見る」（シートを閉じて店の詳細へ）と「旅程表に追加」（F5 の部品と口をそのまま使う）（US2。tasks.md T029）
// - おぢの文（あいさつ・質問・選択肢・理由）は文字としてだけ出す（React が逃がす。dangerouslySetInnerHTML を使わない。R-06）
// - 考え中は role="status" の欄（いつも置き、考え中のときだけ、入るたびに束から選んだ一言を入れる〈F11 US4〉。読み上げに伝わる）。絵の動きは motion-reduce で止める
// - 守り（US4。FR-014・FR-015・FR-019、contracts/http.md の 1、research.md R-07・R-12、tasks.md T034）:
//   - ログインしていない（root の loader の isLoggedIn）ときは、開いても口を呼ばずに login_required（ログインの案内）にする。
//     相談の途中で 401 が返ったときも login_required に替える。案内のリンクの戻り先は F9 のナビの「ログイン」と同じ（navItems() の account の href）
//   - 応答の error ごとの知らせ（ojiFailureState。limited は scope で limited_user／limited_site、resting・no_izakayas・timeout・failed、
//     ほかの 4xx・5xx は failed、fetch が投げた・JSON でない応答は network）。知らせは role="alert"（F7 の帯と同じ読み上げ・色と印）。
//     上限では、いつからまた使えるか（retryAt）を日本時間で出す。「もう一度相談する」は timeout・failed・network だけに出す
//   - ログインの案内・知らせに、ユーザーの番号などの値を出さない（出すのは辞書の文と retryAt の時刻だけ）
// - 状態ごとの中身は、export する部品（OjiQuestionView・OjiRecommendedView・OjiErrorView・OjiLoginRequiredView）に分ける（Radix の Sheet は
//   portal なので、サーバーの描画の部品のテストでは中身が出ないため。data-model.md の 5）
// - 相談は一時的なやりとり（US3。FR-012・FR-013、tasks.md T031）: 閉じたら closed に戻し、requestId を捨てる（届いた応答も捨てる）。
//   開くたびと「もう一度相談する」で新しい requestId を作る（beginOjiSession・discardOjiSession）。画面の移動（pathname と search の変化。
//   言語の切り替えを含む）で閉じるのは、開け閉めを持つ oji-button.tsx が ojiLocationKey の変化で行う。送っている間は「もう一度相談する」も押せない
// - フォーカス（contracts/screens.md の 2。WCAG 2.4.3・4.1.3）: 選択肢・「もう一度相談する」を押すと、押したボタンが考え中の表示で消えるので、
//   次の質問（「3問中n問目」と質問の文の囲み）か、おすすめの見出しへフォーカスを移す（tabIndex={-1}。移ると読み上げられる）。
//   シートを開いたときの1問目では移さない（開いたときは Radix が中の最初の操作〈閉じるボタン〉へ移し、1問目が出てもそこに残る）。
//   失敗の知らせは role="alert" で読み上げるので、フォーカスは移さない
// - onCloseAutoFocus（閉じた後にフォーカスをどこへ戻すか）は、開け閉めを持つ oji-button.tsx から受けて、そのまま Radix に渡す
// F11 US2（specs/011-oji-variety の contracts/screens.md、contracts/http.md の 2、data-model.md の 5、research.md R-15、FR-009〜FR-011、tasks.md T029）:
// - 反応の吹き出し（OjiReactionBubble）: 答える口の応答の reaction（文字列でなければ null）を状態に持ち、2問目・3問目では質問の上、
//   おすすめでは前置きの上に出す。null なら出さない。Gemini が作った文なので、文字としてだけ出す（React が逃がす）。
//   質問では、フォーカスを移す囲み（data-oji-question）の先頭に置く（読み上げは反応、「3問中n問目」、質問の順）。
//   おすすめでは、見出し（フォーカスの移り先）のすぐ後に置く。出るときの動きは motion-safe のときだけで、motion-reduce で止める
// - おすすめの状態は、回ごとの並び（rounds）にした（data-model.md の 5）。「ほかの店も」の回（見出し・none・exhausted の文）は US6 で足した
// F11 US5（specs/011-oji-variety の contracts/screens.md、contracts/http.md の 3、data-model.md の 5、research.md R-10・R-15、FR-019、tasks.md T036）:
// - 「おぢのきまぐれ」（辞書 oji.pick.button）: 1問目の画面にだけ、選択肢の欄の後ろに、選択肢と見た目を分けた副のボタン（docs/design.md の
//   outline。高さ 44px）で置く。押すとすぐ考え中（step は pick。待つ間の一言は束から選ぶ）にして押せなくし、POST /oji/pick を呼ぶ。
//   200 はおすすめの状態にし（ojiPickStateFrom。反応は無し、店は1回分）、見出しへフォーカスを移す。失敗は答える口と同じ知らせ（ojiFailureState）
// F11 US6（specs/011-oji-variety の contracts/screens.md、contracts/http.md の 4・5、data-model.md の 5、research.md R-15、FR-020、tasks.md T039）:
// - 「ほかの店も」（辞書 oji.others.button）: おすすめの最後の回の下に置く。othersLeft が 0 のときと、最後の回が exhausted のときは出さない。
//   押すと送っている間（othersLoading）にしてボタンを押せなくし、待つ間の一言（束から選ぶ）をボタンの下の role="status" に出して、
//   POST /oji/others を呼ぶ（round は 3 − othersLeft。ojiNextOthersRound）。シート全体は考え中にしない（前のおすすめを残す）
// - 応答（ojiOthersStateFrom）: 200 は回を足す（recommended は見出し〈oji.others.round_heading。{n} は回の並びの番号〉・前置き・店のカード、
//   none はおぢの前置きの文だけ、exhausted は辞書の決まった文〈oji.others.exhausted〉）。失敗は、前のおすすめを残したまま、その下に
//   role="alert" で辞書の文（oji.others.failed。理由に関わらず同じ文）を出す。残りの回数は、本文の othersLeft があればそれに合わせ
//   （409 も同じ）、時間切れ・通信の失敗で応答が無いときは回を1つ使ったものとして1減らす。401 はログインの案内
// - フォーカス: 回が増えたら、新しい回の見出し（none・exhausted ならその文の囲み。tabIndex={-1}）へ移す。失敗では移さない（role="alert" で読み上げる）。
//   おすすめの見出しへ移すのは、出たとき（相談が替わったとき）だけ（「ほかの店も」の描き直しで見出しへ戻さない）
// F16（specs/016-oji-return の research.md R-01〜R-04、FR-001〜FR-010。差分台帳 A-005 の Issue #68 の変更）:
// - おすすめの状態になったとき（送っている間を除く）と「詳細を見る」を押したときに、結果をタブの中に持つ（app/lib/oji/return-state.ts。
//   戻り先は今の location の key と pathname + search。「詳細を見る」では押した店の番号も持つ）。新しい相談を始めたら捨てる
// - 開け閉めを持つ oji-button.tsx が、同じ一覧の履歴の位置に戻ったときに、持った結果（restore）を渡して開く。そのときは口を呼ばず、
//   渡された状態をそのまま出す（FR-002）。フォーカスは押した「詳細を見る」のリンク（同じ店が2つの回にあれば最後の回）、無ければ見出しへ（S-03 の A）
// 改善8 の(1)（差分台帳 A-009。2026-12-24 Nao「1だけ対応するが、ユーザーが位置情報共有を許可しなかった場合に落ちないようハンドリングすること」）:
// - おすすめの店のカードの店名の下に、店までの歩く距離（「約250m・徒歩4分」）を出す。現在地は、近い10件で取ってタブのメモリに置いたもの
//   （app/lib/current-position.ts。15分を過ぎたものは使わない）。おぢのシートからは位置情報を聞かない。店の座標は一覧の loader の値から引く
// - 現在地が無い（近い10件を押していない・位置情報を断られた・使えないブラウザ）ときと、座標の無い店では、距離を出さないだけ（ほかは今のまま）
// - 現在地はサーバーに送らない（相談の口に渡す値は変えない）
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocation, useRouteLoaderData } from "react-router";

import { freshPosition, useStoredPosition } from "~/lib/current-position";
import type { LatLng } from "~/lib/nearby";
import { distanceTextsOf, walkingDistanceLabel } from "~/lib/walking-distance";

import { AddToPlanButton, AddToPlanForm } from "~/components/add-to-plan-form";
import { FLASH_STYLES } from "~/components/flash-message";
import { LocaleLink } from "~/components/locale-link";
import { Button } from "~/components/ui/button";
import { SheetContent, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { messages, useLocale, useT, type Locale, type Messages } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { withoutRandom } from "~/lib/izakaya-search";
import { useKeyboardCover, useTouchKeyboardArea, type KeyboardArea } from "~/lib/keyboard-area";
import { navItems } from "~/lib/nav-items";
import { OJI_OTHERS_MAX, OJI_QUESTION_COUNT, OJI_USER_DAILY_LIMIT } from "~/lib/oji/limits";
import { clearOjiReturn, ojiFreeReturnRecordFrom, ojiReturnRecordFrom, writeOjiReturn } from "~/lib/oji/return-state";
import { OjiEntryView, OjiFreeView, ojiFreeInitialState, ojiFreeNextState } from "~/components/oji-free-view";
import { cn } from "~/lib/utils";
import type { loader as rootLoader } from "~/root";

/** 失敗の知らせの理由（data-model.md の 5） */
export type OjiErrorReason = "limited_user" | "limited_site" | "resting" | "no_izakayas" | "timeout" | "failed" | "network";

/** おすすめの1回分（最初のおすすめ・きまぐれ・「ほかの店も」。data-model.md の 5） */
export type OjiRecommendRound =
  | { kind: "recommended"; intro: string; izakayas: { id: number; name: string; reason: string }[] }
  | { kind: "none"; intro: string }
  | { kind: "exhausted" };

/** 自由に聞くの1往復（F25。specs/025-oji-rag の research.md R-11。出典はタブの中の会話にだけ持ち、答えの文と一緒にしか出さない） */
export type OjiFreeTurn = {
  question: string;
  reply: string;
  izakayas: { id: number; name: string; reason: string }[];
  sources: { uri: string; title: string }[];
};

/** 自由に聞くの会話の最後に出す知らせ（F25。contracts/screens.md の 2） */
export type OjiFreeNotice = { kind: "error"; reason: OjiErrorReason; retryAt?: string } | { kind: "invalid" } | { kind: "expired" } | { kind: "conflict" };

/** 自由に聞くの状態（F25） */
export type OjiFreeState = {
  kind: "free";
  /** 1回目に送る値（1回目が失敗したら作り直す） */
  requestId: string;
  /** 1回目の答えが来るまでは null */
  consultationId: number | null;
  turns: OjiFreeTurn[];
  plans: { id: number; name: string | null }[];
  /** あと何回聞けるか（0〜3） */
  turnsLeft: number;
  sending: boolean;
  notice: OjiFreeNotice | null;
};

/** シートの状態（data-model.md の 5。保存しない） */
export type OjiSheetState =
  | { kind: "closed" }
  | { kind: "login_required" }
  /** F25: 相談の入口（「3問で選ぶ」「自由に聞く」。口を呼ばない） */
  | { kind: "entry" }
  | OjiFreeState
  /** phrase は待つ間の一言の番号（辞書の oji.sheet.thinkingPhrases。考え中に入るたびに選ぶ。F11 US4） */
  | { kind: "loading"; step: "start" | "answer" | "pick"; phrase: number }
  | {
      kind: "question";
      consultationId: number;
      turn: 1 | 2 | 3;
      greeting: string | null;
      /** 直前の答えへのおぢの反応（1問目と、捨てたときは null。F11） */
      reaction: string | null;
      question: string;
      choices: string[];
      history: { question: string; answer: string }[];
    }
  | {
      kind: "recommended";
      consultationId: number;
      /** 3問目の答えへの反応（きまぐれと、捨てたときは null。F11） */
      reaction: string | null;
      /** 最初のおすすめと「ほかの店も」の結果を、出た順に（F11） */
      rounds: OjiRecommendRound[];
      plans: { id: number; name: string | null }[];
      /** 「ほかの店も」をあと何回押せるか（0〜2。F11） */
      othersLeft: number;
      /** 「ほかの店も」を送っている間（F11） */
      othersLoading: boolean;
      /** 「ほかの店も」の失敗（前のおすすめは残す。F11） */
      othersError: OjiErrorReason | null;
    }
  | { kind: "error"; reason: OjiErrorReason; retryAt?: string };

type QuestionState = Extract<OjiSheetState, { kind: "question" }>;
type RecommendedState = Extract<OjiSheetState, { kind: "recommended" }>;
type ErrorState = Extract<OjiSheetState, { kind: "error" }>;

/** ブラウザの待ちの上限（ミリ秒。contracts/http.md の 4） */
const REQUEST_TIMEOUT_MS = 15_000;

/** 口を呼んだ結果。JSON でない応答は、状態の番号を残して body を null にする（401 はログインの案内にするため） */
export type OjiPostResult = { kind: "response"; status: number; body: unknown } | { kind: "network" };

/** 自サイトの口に JSON を送る。通信の失敗・時間切れは network */
export async function postJson(path: string, payload: unknown): Promise<OjiPostResult> {
  try {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    try {
      return { kind: "response", status: response.status, body: await response.json() };
    } catch {
      return { kind: "response", status: response.status, body: null };
    }
  } catch {
    return { kind: "network" };
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");
const isTurn = (value: unknown): value is 1 | 2 | 3 => value === 1 || value === 2 || value === 3;

/**
 * 成功でない応答を、シートの状態にする（contracts/http.md の 1 の一覧、data-model.md の 5）。
 * - 401 → login_required（本文に関わらない）
 * - limited → scope で limited_user／limited_site（retryAt は文字のときだけ持つ）。resting・no_izakayas・timeout はそのまま
 * - ほかの 4xx・5xx（invalid・rejected・not_found・conflict・server・failed、知らない error、形の違う 200）→ failed
 * - 通信の失敗・時間切れ・JSON でない応答（本文がオブジェクトでない）→ network
 */
export function ojiFailureState(result: OjiPostResult): ErrorState | { kind: "login_required" } {
  if (result.kind === "response" && result.status === 401) return { kind: "login_required" };
  if (result.kind === "network" || !isRecord(result.body)) return { kind: "error", reason: "network" };
  const body = result.body;
  switch (body.error) {
    case "limited":
      return {
        kind: "error",
        reason: body.scope === "user" ? "limited_user" : "limited_site",
        ...(typeof body.retryAt === "string" ? { retryAt: body.retryAt } : {}),
      };
    case "resting":
    case "no_izakayas":
    case "timeout":
      return { kind: "error", reason: body.error };
    default:
      return { kind: "error", reason: "failed" };
  }
}

/** 始める口の成功の応答を、1問目の状態にする。形が違えば null */
function firstQuestionFrom(body: unknown): QuestionState | null {
  if (!isRecord(body) || body.ok !== true) return null;
  const { consultationId, greeting, question, choices } = body;
  if (typeof consultationId !== "number" || typeof question !== "string" || !isStringArray(choices)) return null;
  return {
    kind: "question",
    consultationId,
    turn: 1,
    greeting: typeof greeting === "string" ? greeting : null,
    reaction: null,
    question,
    choices,
    history: [],
  };
}

/** 応答の反応（文字列のときだけ。ほかは null。中身の検査はサーバーが済ませている） */
const reactionOf = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** 「ほかの店も」の残りの回数（0〜OJI_OTHERS_MAX の整数のときだけ。ほかは 0〈ボタンを出さない〉） */
const othersLeftOf = (value: unknown): number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= OJI_OTHERS_MAX ? value : 0;

/** 答える口の成功の応答を、次の質問かおすすめの状態にする。形が違えば null（F11: 反応と、おすすめの回の並び・残りの回数を持つ） */
export function ojiNextStateFrom(body: unknown, previous: QuestionState, choice: number): QuestionState | RecommendedState | null {
  if (!isRecord(body) || body.ok !== true) return null;
  if (body.kind === "question") {
    const { turn, question, choices } = body;
    if (!isTurn(turn) || typeof question !== "string" || !isStringArray(choices)) return null;
    return {
      kind: "question",
      consultationId: previous.consultationId,
      turn,
      greeting: null,
      reaction: reactionOf(body.reaction),
      question,
      choices,
      history: [...previous.history, { question: previous.question, answer: previous.choices[choice] ?? "" }],
    };
  }
  if (body.kind === "recommended") return recommendedStateFrom(body, previous.consultationId, reactionOf(body.reaction));
  return null;
}

/** 応答のおすすめの店（形の合うものだけ。番号・店名・理由のほかは捨てる） */
function shopsOf(izakayas: unknown[]): { id: number; name: string; reason: string }[] {
  return izakayas
    .filter(
      (shop): shop is { id: number; name: string; reason: string } =>
        isRecord(shop) && typeof shop.id === "number" && typeof shop.name === "string" && typeof shop.reason === "string",
    )
    .map(({ id, name, reason }) => ({ id, name, reason }));
}

/** おすすめの応答（kind が recommended の本文）を、1回分のおすすめの状態にする。店が無い・形が違えば null */
function recommendedStateFrom(body: Record<string, unknown>, consultationId: number, reaction: string | null): RecommendedState | null {
  const { intro, izakayas, plans } = body;
  if (typeof intro !== "string" || !Array.isArray(izakayas) || !Array.isArray(plans)) return null;
  const shops = shopsOf(izakayas);
  const planOptions = plans.filter(
    (plan): plan is { id: number; name: string | null } => isRecord(plan) && typeof plan.id === "number" && (typeof plan.name === "string" || plan.name === null),
  );
  if (shops.length === 0) return null;
  return {
    kind: "recommended",
    consultationId,
    reaction,
    rounds: [{ kind: "recommended", intro, izakayas: shops }],
    plans: planOptions.map(({ id, name }) => ({ id, name })),
    othersLeft: othersLeftOf(body.othersLeft),
    othersLoading: false,
    othersError: null,
  };
}

/**
 * きまぐれの口の成功の応答を、おすすめの状態にする（F11 US5。contracts/http.md の 3）。形が違えば null。
 * きまぐれは質問に答えていないので、反応はいつも null（応答に入っていても出さない）
 */
export function ojiPickStateFrom(body: unknown, previous: QuestionState): RecommendedState | null {
  if (!isRecord(body) || body.ok !== true || body.kind !== "recommended") return null;
  return recommendedStateFrom(body, previous.consultationId, null);
}

/** 「ほかの店も」で次に送る回（3 − othersLeft。contracts/http.md の 4）。残りが無ければ null */
export function ojiNextOthersRound(state: RecommendedState): 1 | 2 | null {
  const round = OJI_OTHERS_MAX + 1 - state.othersLeft;
  return round === 1 || round === 2 ? round : null;
}

/** 「ほかの店も」を送り始めた状態（送っている間にし、前の失敗を消す。回と店はそのまま） */
export function ojiOthersLoadingState(state: RecommendedState): RecommendedState {
  return { ...state, othersLoading: true, othersError: null };
}

/** 「ほかの店も」の成功の応答を、足す1回分にする。形が違えば null（店の無い recommended も null） */
function othersRoundFrom(body: Record<string, unknown>): OjiRecommendRound | null {
  if (body.kind === "exhausted") return { kind: "exhausted" };
  if (typeof body.intro !== "string") return null;
  if (body.kind === "none") return { kind: "none", intro: body.intro };
  if (body.kind !== "recommended" || !Array.isArray(body.izakayas)) return null;
  const shops = shopsOf(body.izakayas);
  return shops.length === 0 ? null : { kind: "recommended", intro: body.intro, izakayas: shops };
}

/**
 * 「ほかの店も」の応答を、おすすめの状態にする（F11 US6。contracts/http.md の 4・5、data-model.md の 5）。前のおすすめはいつも残す。
 * - 401 → login_required
 * - 200（recommended・none・exhausted）→ 回を足し、残りの回数を応答の othersLeft にする
 * - ほかの応答（409 を含む）・形の違う 200 → 失敗の知らせ（othersError）。残りの回数は、本文に othersLeft があればそれに合わせ、無ければ変えない
 * - 応答が無い（時間切れ・通信の失敗）→ 失敗の知らせ。回を1つ使ったものとして othersLeft を1減らす（送り直しが 409 になるのを避ける）
 */
export function ojiOthersStateFrom(result: OjiPostResult, previous: RecommendedState): RecommendedState | { kind: "login_required" } {
  if (result.kind === "response" && result.status === 401) return { kind: "login_required" };
  const settled: RecommendedState = { ...previous, othersLoading: false, othersError: null };
  if (result.kind === "network") return { ...settled, othersLeft: Math.max(0, previous.othersLeft - 1), othersError: "network" };
  const body = isRecord(result.body) ? result.body : null;
  if (result.status === 200 && body !== null && body.ok === true) {
    const round = othersRoundFrom(body);
    if (round !== null) return { ...settled, rounds: [...previous.rounds, round], othersLeft: othersLeftOf(body.othersLeft) };
  }
  const failure = ojiFailureState(result);
  const reason = result.status !== 200 && failure.kind === "error" ? failure.reason : "failed";
  const left = body !== null && body.othersLeft !== undefined ? othersLeftOf(body.othersLeft) : previous.othersLeft;
  return { ...settled, othersLeft: left, othersError: reason };
}

/**
 * 相談の区切り（data-model.md の 5。保存しない）
 * - requestId: 始める口に送る値。開いたときと「もう一度相談する」を押したときに1回作る。閉じている間は null
 * - generation: 閉じた・始め直した後に届いた応答を捨てるための番号。始めるたびと閉じるたびに進める
 */
export type OjiSession = { generation: number; requestId: string | null };

/** 閉じている（一度も開いていない）ときの区切り */
export const OJI_SESSION_CLOSED: OjiSession = { generation: 0, requestId: null };

/** 新しい相談を始める（開いたとき・「もう一度相談する」）。新しい requestId を作り、番号を進める */
export function beginOjiSession(session: OjiSession, newRequestId: () => string = () => crypto.randomUUID()): OjiSession {
  return { generation: session.generation + 1, requestId: newRequestId() };
}

/** 閉じる。requestId を捨て、番号を進める（閉じる前に送った要求の応答は、番号が合わないので捨てる。FR-012） */
export function discardOjiSession(session: OjiSession): OjiSession {
  return { generation: session.generation + 1, requestId: null };
}

/**
 * 画面の移動を見分ける値（pathname と search。言語の切り替えは ?locale= の変化。# だけの変化は移動としない。FR-012）。
 * 一覧の並びの種 random（F13）は除く（動き出した後に URL へ種を書き込むのは、画面の移動ではない。specs/013-izakaya-list-random の R-03）
 */
export function ojiLocationKey(location: { pathname: string; search: string; hash?: string }): string {
  return JSON.stringify([location.pathname, withoutRandom(location.search)]);
}

/** 相談の状態と、口の呼び出し（開いている間だけ動く） */
function useOjiConsultation(open: boolean, random: () => number, restore: RecommendedState | OjiFreeState | null, restoreFocusShopId: number | null) {
  const locale = useLocale();
  const location = useLocation();
  // 結果を持つときの戻り先（今の一覧の履歴の位置と URL。シートはモーダルなので、開いている間は変わらない）
  const entry = { key: location.key, path: location.pathname + location.search };
  // 最後に押した「詳細を見る」の店の番号（F16。持つ値に入れ、戻ったときのフォーカスに使う）
  const focusShopId = useRef<number | null>(null);
  // ログイン中か（root の loader。エラーページでは無いが、ボタンはエラーページに出ない。無ければ、ログインしていない側にする）
  const signedIn = useRouteLoaderData<typeof rootLoader>("root")?.isLoggedIn ?? false;
  const [state, setState] = useState<OjiSheetState>({ kind: "closed" });
  const session = useRef<OjiSession>(OJI_SESSION_CLOSED);
  // 送っている間（loading の間）は、次の送信（選択肢・「もう一度相談する」）を受けない（二重押しを止める）
  const sending = useRef(false);
  // 次に出る質問・おすすめへフォーカスを移すか（選択肢・「もう一度相談する」を押した後だけ。開いたときの1問目では移さない）
  const [moveFocus, setMoveFocus] = useState(false);
  // 「ほかの店も」を送っている間の、待つ間の一言の番号（F11 US6。押すたびに選ぶ）
  const [othersPhrase, setOthersPhrase] = useState(0);
  // 自由に聞くの質問を送っている間の、待つ間の一言の番号（F25。送るたびに選ぶ）
  const [freePhrase, setFreePhrase] = useState(0);

  const start = useCallback(async () => {
    // 新しい相談を始めたら、持っていた結果を捨てる（F16。FR-006）
    clearOjiReturn();
    focusShopId.current = null;
    session.current = beginOjiSession(session.current);
    const { generation, requestId } = session.current;
    sending.current = true;
    setState(ojiLoadingState("start", random));
    const result = await postJson("/oji/consultations", { requestId, locale });
    if (session.current.generation !== generation) return;
    sending.current = false;
    const first = result.kind === "response" && result.status === 200 ? firstQuestionFrom(result.body) : null;
    setState(first ?? ojiFailureState(result));
  }, [locale, random]);

  useEffect(() => {
    setMoveFocus(false);
    if (open && !signedIn) {
      // ログインしていない: 口を呼ばずにログインの案内（FR-014）
      session.current = discardOjiSession(session.current);
      sending.current = false;
      setState({ kind: "login_required" });
      return;
    }
    if (open && restore !== null) {
      // 戻ったとき（F16）: 口を呼ばずに、持っていた結果をそのまま出す（FR-002）。届いていない応答は番号を進めて捨てる
      session.current = discardOjiSession(session.current);
      sending.current = false;
      focusShopId.current = restoreFocusShopId;
      setState(restore);
      return;
    }
    if (open) {
      // F25: 開いたら、まず入口（「3問で選ぶ」「自由に聞く」）を出す。口を呼ばず、回数も使わない（FR-001）
      session.current = discardOjiSession(session.current);
      sending.current = false;
      setState({ kind: "entry" });
      return;
    }
    session.current = discardOjiSession(session.current);
    sending.current = false;
    setState({ kind: "closed" });
    // 開いたときだけ始める（言語が変わったら、画面を移るので閉じる。FR-012）
  }, [open]);

  // おすすめの状態になったら、結果を持つ（F16。送っている間は書かず、送る前の値を残す。R-02）。
  // F25: 自由に聞くの会話も、往復が1つ以上あれば同じ鍵に持つ（FR-013a。送っている間は書かない）
  useEffect(() => {
    if (state.kind === "recommended") {
      const record = ojiReturnRecordFrom(state, entry, locale, focusShopId.current);
      if (record !== null) writeOjiReturn(record);
    } else if (state.kind === "free" && !state.sending && state.turns.length > 0) {
      const record = ojiFreeReturnRecordFrom(state, entry, locale, focusShopId.current);
      if (record !== null) writeOjiReturn(record);
    }
    // 状態が替わったときだけ書く（戻り先と言語は、開いている間は変わらない）
  }, [state]);

  /** 「詳細を見る」を押したとき（F16）: 押した店の番号を足して持ち直す（この後に画面を移る） */
  const rememberDetail = useCallback(
    (shopId: number) => {
      focusShopId.current = shopId;
      const record =
        state.kind === "recommended"
          ? ojiReturnRecordFrom(state, entry, locale, shopId)
          : state.kind === "free"
            ? ojiFreeReturnRecordFrom(state, entry, locale, shopId)
            : null;
      if (record !== null) writeOjiReturn(record);
    },
    [state, entry.key, entry.path, locale],
  );

  const answer = useCallback(async (previous: QuestionState, choice: number) => {
    if (sending.current) return;
    const { generation } = session.current;
    sending.current = true;
    setMoveFocus(true);
    setState(ojiLoadingState("answer", random));
    const result = await postJson("/oji/answers", { consultationId: previous.consultationId, turn: previous.turn, choice });
    if (session.current.generation !== generation) return;
    sending.current = false;
    const next = result.kind === "response" && result.status === 200 ? ojiNextStateFrom(result.body, previous, choice) : null;
    setState(next ?? ojiFailureState(result));
  }, [random]);

  /** 「おぢのきまぐれ」（F11 US5。1問目から、質問を飛ばして1店をすすめてもらう。回数に数えない） */
  const pick = useCallback(async (previous: QuestionState) => {
    if (sending.current) return;
    const { generation } = session.current;
    sending.current = true;
    setMoveFocus(true);
    setState(ojiLoadingState("pick", random));
    const result = await postJson("/oji/pick", { consultationId: previous.consultationId });
    if (session.current.generation !== generation) return;
    sending.current = false;
    const next = result.kind === "response" && result.status === 200 ? ojiPickStateFrom(result.body, previous) : null;
    setState(next ?? ojiFailureState(result));
  }, [random]);

  /**
   * 「ほかの店も」（F11 US6。おすすめの後に、すすめた店を除いた店を出してもらう。回数に数えない）。シート全体は考え中にせず、
   * 前のおすすめを残したまま送っている間にする。待つ間の一言は、ボタンの下に出す番号を選び直す
   */
  const others = useCallback(async (previous: RecommendedState) => {
    const round = ojiNextOthersRound(previous);
    if (sending.current || previous.othersLoading || round === null) return;
    const { generation } = session.current;
    sending.current = true;
    const loadingState = ojiOthersLoadingState(previous);
    setOthersPhrase(thinkingPhraseIndex(random));
    setState(loadingState);
    const result = await postJson("/oji/others", { consultationId: previous.consultationId, round });
    if (session.current.generation !== generation) return;
    sending.current = false;
    setState(ojiOthersStateFrom(result, loadingState));
  }, [random]);

  /** 「もう一度相談する」（FR-013。新しい requestId で始め直す。回数に数える） */
  const retry = useCallback(() => {
    if (sending.current) return;
    setMoveFocus(true);
    void start();
  }, [start]);

  /** F25: 入口の「自由に聞く」。口は呼ばない（1回目の送信で相談を始める）。持っていた結果は捨てる */
  const chooseFree = useCallback(() => {
    if (sending.current) return;
    clearOjiReturn();
    focusShopId.current = null;
    session.current = beginOjiSession(session.current);
    setState(ojiFreeInitialState(session.current.requestId ?? crypto.randomUUID()));
  }, []);

  /** F25: 自由に聞くの質問を送る（1回目は相談を始めて回数を使う。2・3回目は使わない） */
  const sendFree = useCallback(
    async (previous: OjiFreeState, question: string) => {
      if (sending.current || previous.sending) return;
      const { generation } = session.current;
      sending.current = true;
      setFreePhrase(thinkingPhraseIndex(random));
      const loadingState: OjiFreeState = { ...previous, sending: true, notice: null };
      setState(loadingState);
      const turn = previous.turns.length + 1;
      const payload =
        previous.consultationId === null
          ? { requestId: previous.requestId, locale, turn: 1, question }
          : { consultationId: previous.consultationId, turn, question };
      const result = await postJson("/oji/ask", payload);
      if (session.current.generation !== generation) return;
      sending.current = false;
      setState(ojiFreeNextState(loadingState, question, result));
    },
    [locale, random],
  );

  /** F25: 「新しく相談する」（入口へ戻る。持っていた会話は捨てる） */
  const newChat = useCallback(() => {
    if (sending.current) return;
    clearOjiReturn();
    focusShopId.current = null;
    session.current = discardOjiSession(session.current);
    setMoveFocus(true);
    setState({ kind: "entry" });
  }, []);

  /** F25: 入口の「3問で選ぶ」（今の相談を始める。回数に数える） */
  const choosePick = useCallback(() => {
    if (sending.current) return;
    setMoveFocus(true);
    void start();
  }, [start]);

  return { state, answer, pick, others, retry, moveFocus, othersPhrase, rememberDetail, chooseFree, sendFree, newChat, choosePick, freePhrase };
}

/** 一覧の loader の値のうち、距離に使う所（店の番号と座標）。一覧の画面でないときは無い */
type ListShopsData = { shops?: { id: number; location: LatLng | null }[] } | undefined;

/**
 * おすすめの店までの歩く距離の文字を返す関数（改善8 の(1)）。置き場の現在地（15分以内）と、一覧の loader の店の座標から作る。
 * どちらかが無ければ null（距離を出さない。位置情報を断られたときも落ちない）
 */
function useOjiDistance(t: Messages): (shopId: number) => string | null {
  const stored = useStoredPosition();
  const listData = useRouteLoaderData("routes/izakayas") as ListShopsData;
  const shops = listData?.shops;
  const locations = useMemo(() => new Map((shops ?? []).map((shop) => [shop.id, shop.location])), [shops]);
  const texts = distanceTextsOf(t);
  return (shopId) => walkingDistanceLabel(freshPosition(stored), locations.get(shopId) ?? null, texts);
}

/**
 * シートの中身（Sheet の根と開くボタンは oji-button.tsx。onClose はシートを閉じる。「詳細を見る」で使う。
 * onCloseAutoFocus は閉じた後のフォーカスの戻し方〈Radix〉。画面を移って閉じたときに、ボタンへ戻さないために oji-button.tsx が渡す）
 */
export function OjiSheet({
  open,
  onClose,
  onCloseAutoFocus,
  random = Math.random,
  restore = null,
  restoreFocusShopId = null,
}: {
  open: boolean;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
  /** 戻ったときに出す、持っていた結果（F16。あれば口を呼ばずにこれを出す。F25: 自由に聞くの会話も） */
  restore?: RecommendedState | OjiFreeState | null;
  /** 戻ったときにフォーカスを戻す店の番号（F16。S-03 の A） */
  restoreFocusShopId?: number | null;
  /** 待つ間の一言を選ぶ乱数（0 以上 1 未満。ふだんは Math.random。F11 US4、research.md R-14） */
  random?: () => number;
}) {
  const t = useT();
  const { state, answer, pick, others, retry, moveFocus, othersPhrase, rememberDetail, chooseFree, sendFree, newChat, choosePick, freePhrase } =
    useOjiConsultation(open, random, restore, restoreFocusShopId);
  const distanceOf = useOjiDistance(t);
  // スマホのキーボードが出ている間は、シートを見えている範囲に収める（差分台帳 A-005。パソコンでは null のまま）
  const keyboardArea = useTouchKeyboardArea();
  useKeyboardCover(keyboardArea !== null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // 収めた後、打っている欄と「送る」が箱の下の端に来るように、箱だけを流す
    const box = scrollRef.current;
    const active = document.activeElement;
    if (keyboardArea === null || box === null || active === null || !box.contains(active)) return;
    const target = active.closest("form") ?? active;
    box.scrollTop += target.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + SCROLL_PADDING;
  }, [keyboardArea?.height]);
  const loading = state.kind === "loading";
  // 戻って開いたときは、Radix に閉じるボタンへ移させず、押した「詳細を見る」へ移す（OjiRecommendedView。R-04）
  const restoring = restore !== null && state === restore;

  return (
    <SheetContent
      style={keyboardArea === null ? undefined : keyboardSheetStyle(keyboardArea)}
      closeLabel={t.oji.sheet.close}
      aria-describedby={undefined}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenAutoFocus={restore !== null ? (event) => event.preventDefault() : undefined}
    >
      <SheetHeader className="flex-row items-center gap-3 border-b pr-16">
        <img src="/images/oji.png" alt="" width={58} height={124} className="h-10 w-auto shrink-0" />
        <SheetTitle>{t.oji.sheet.title}</SheetTitle>
      </SheetHeader>
      <div ref={scrollRef} data-oji-scroll="" className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        {loading && (
          <div className="flex flex-1 items-center justify-center py-8">
            <img
              src="/images/oji.png"
              alt=""
              width={58}
              height={124}
              className="h-24 w-auto motion-safe:animate-pulse motion-reduce:animate-none"
            />
          </div>
        )}
        {state.kind === "entry" && <OjiEntryView t={t} onPick={choosePick} onFree={chooseFree} />}
        {state.kind === "free" && (
          <OjiFreeView
            state={state}
            t={t}
            thinkingPhrase={t.oji.sheet.thinkingPhrases[freePhrase] ?? t.oji.sheet.thinkingPhrases[0]}
            onSend={(question) => void sendFree(state, question)}
            onNewChat={newChat}
            onShowDetail={(shopId) => {
              rememberDetail(shopId);
              onClose();
            }}
            distanceOf={distanceOf}
            restoring={restoring}
          />
        )}
        {state.kind === "question" && (
          <OjiQuestionView
            state={state}
            t={t}
            disabled={loading}
            autoFocus={moveFocus}
            onChoose={(choice) => void answer(state, choice)}
            onPick={() => void pick(state)}
          />
        )}
        {state.kind === "recommended" && (
          <OjiRecommendedView
            state={state}
            t={t}
            autoFocus={moveFocus || restoring}
            returnFocusShopId={restoring ? restoreFocusShopId : null}
            onShowDetail={(shopId) => {
              rememberDetail(shopId);
              onClose();
            }}
            onRetry={retry}
            retryDisabled={loading || state.othersLoading}
            onOthers={() => void others(state)}
            othersPhrase={othersPhrase}
            distanceOf={distanceOf}
          />
        )}
        {state.kind === "error" && <OjiErrorView state={state} t={t} onRetry={retry} retryDisabled={loading} />}
        {state.kind === "login_required" && <OjiLoginRequiredView t={t} />}
        <OjiThinkingStatus state={state} t={t} />
      </div>
    </SheetContent>
  );
}

/**
 * 考え中の状態（F11 US4。research.md R-14、FR-017）。考え中に入るたびに、待つ間の一言の束（辞書の oji.sheet.thinkingPhrases。日英で同じ数）から
 * 1つ選ぶ。random は 0 以上 1 未満を返す関数（ふだんは Math.random。テストでは固定する）。1 が返っても束の外には出さない
 */
export function ojiLoadingState(step: "start" | "answer" | "pick", random: () => number = Math.random): OjiSheetState {
  return { kind: "loading", step, phrase: thinkingPhraseIndex(random) };
}

/** 待つ間の一言の番号を選ぶ（束の外には出さない。考え中と「ほかの店も」の送っている間で使う） */
function thinkingPhraseIndex(random: () => number): number {
  const count = messages.ja.oji.sheet.thinkingPhrases.length;
  return Math.min(count - 1, Math.max(0, Math.floor(random() * count)));
}

/** スクロールする箱の余白（p-4） */
const SCROLL_PADDING = 16;

/**
 * キーボードが出ている間のシートの形。中身は見えている範囲（area）にちょうど収め、地だけをその下（キーボードの裏）へ画面1つ分のばす
 * （Android など、固定の要素がキーボードの裏まで描かれる端末のため。iPhone は切られるので、後ろのページを useKeyboardCover で消す）
 */
function keyboardSheetStyle(area: KeyboardArea): React.CSSProperties {
  return { top: area.top, bottom: "auto", height: `calc(${area.height}px + 100vh)`, paddingBottom: "100vh" };
}

/** 考え中の知らせ（いつも置き、考え中のときだけ選んだ一言を入れる。読み上げは role="status"。F10・F11 US4） */
export function OjiThinkingStatus({ state, t }: { state: OjiSheetState; t: Messages }) {
  const loading = state.kind === "loading";
  return (
    <p role="status" data-oji-thinking="" className={cn("text-center text-sm text-muted-foreground", !loading && "sr-only")}>
      {loading ? (t.oji.sheet.thinkingPhrases[state.phrase] ?? t.oji.sheet.thinkingPhrases[0]) : ""}
    </p>
  );
}

/**
 * おぢの反応の吹き出し（F11 US2。contracts/screens.md）。おぢの小さな絵（飾り。alt は空）の横に、反応の文を文字としてだけ出す。
 * 出るときの短い動きは motion-safe のときだけ（motion-reduce で止める）
 */
function OjiReactionBubble({ text }: { text: string }) {
  return (
    <div
      data-oji-reaction=""
      className="flex items-start gap-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 motion-reduce:animate-none"
    >
      <img src="/images/oji.png" alt="" width={58} height={124} className="h-10 w-auto shrink-0" />
      <p className="min-w-0 rounded-[20px] border bg-background px-4 py-2 break-words">{text}</p>
    </div>
  );
}

/**
 * 質問（あいさつは1問目だけ、何問目か、前の質問と答え、反応〈2・3問目〉、質問、選択肢のボタン、1問目だけ「おぢのきまぐれ」）。
 * autoFocus のときは、出たとき（と問が替わったとき）に「何問目か」と質問の文の囲み（tabIndex={-1}）へフォーカスを移す。
 * 「おぢのきまぐれ」は、選択肢の欄（質問の囲みのすぐ後の欄）の外の後ろに、線で区切って副のボタンで置く（F11 US5。押すと onPick）
 */
export function OjiQuestionView({
  state,
  t,
  disabled,
  autoFocus = false,
  onChoose,
  onPick,
}: {
  state: QuestionState;
  t: Messages;
  disabled: boolean;
  autoFocus?: boolean;
  onChoose: (choice: number) => void;
  /** 「おぢのきまぐれ」を押したとき（F11 US5） */
  onPick?: () => void;
}) {
  const values = { n: state.turn, total: OJI_QUESTION_COUNT };
  const focusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (autoFocus) focusRef.current?.focus();
  }, [autoFocus, state.consultationId, state.turn]);
  return (
    <div className="flex flex-col gap-4">
      {state.history.length > 0 && (
        <ol className="flex flex-col gap-2 text-[13px] text-muted-foreground">
          {state.history.map((item, index) => (
            <li key={index} className="flex flex-col gap-0.5">
              <span>{item.question}</span>
              <span className="text-foreground">{item.answer}</span>
            </li>
          ))}
        </ol>
      )}
      {state.greeting !== null && <p>{state.greeting}</p>}
      {/* フォーカスの移り先（直前の答えへの反応・何問目か・質問の文。読み上げは反応、「3問中n問目」、質問の順） */}
      <div ref={focusRef} tabIndex={-1} data-oji-question="" className="flex flex-col gap-4 rounded-md">
        {state.reaction !== null && <OjiReactionBubble text={state.reaction} />}
        <p className="text-sm text-muted-foreground">
          <span aria-hidden="true">{fillMessage(t.oji.sheet.progress, values)}</span>
          <span className="sr-only">{fillMessage(t.oji.sheet.progress_label, values)}</span>
        </p>
        <p className="text-lg">{state.question}</p>
      </div>
      <div className="flex flex-col gap-2">
        {state.choices.map((choice, index) => (
          <button
            key={index}
            type="button"
            disabled={disabled}
            onClick={() => onChoose(index)}
            className="min-h-11 rounded-lg border border-input bg-transparent px-4 py-2 text-left text-foreground hover:bg-input-surface disabled:pointer-events-none disabled:opacity-50"
          >
            {choice}
          </button>
        ))}
      </div>
      {/* 「おぢのきまぐれ」（1問目だけ。選択肢の欄の外。F11 US5） */}
      {state.turn === 1 && (
        <div className="border-t pt-4">
          <Button type="button" variant="outline" size="lg" className="h-11 px-4" disabled={disabled} onClick={onPick}>
            {t.oji.pick.button}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * おすすめ（前置き、旅程表を選ぶ欄、店ごとのカード。FR-009〜FR-011、contracts/http.md の 4、contracts/screens.md の 2、tasks.md T029）
 * - 店ごとのカード: 店名・理由・「詳細を見る」・「追加」。写真の部品（Places UI Kit）と地図は出さない（FR-009）
 * - 「詳細を見る」: その店の詳細（/izakayas/:id。LocaleLink で今の言語のまま）へのリンク。押すと onShowDetail でシートを閉じてから移る（FR-010）。
 *   読み上げの名前は「詳細を見る + 店名」（同じ名前のリンクが並ぶため。plan-card.tsx の「見る」と同じ）
 * - 「旅程表に追加」: F5 の部品（app/components/add-to-plan-form.tsx）をそのまま使い回す。新しい口を作らない（FR-011）。
 *   シートの中に旅程表を選ぶ欄（AddToPlanForm。POST /izakaya_plans?locale=<言語> への同じオリジンのふつうのフォーム）を1つ置き、
 *   店ごとの「追加」（AddToPlanButton。form 属性でその欄のフォームに結ぶ。読み上げの名前は「追加 + 店名」）で送る。
 *   旅程表を選んでいないときは、送らずに欄の下に理由を出す（AddToPlanForm の F7 の決まりのまま）。送った後は、画面を移らず、シートも開いたまま
 *   （F14。specs/014-in-page-actions の research.md R-08）。結果は帯でなく欄の下に出す（帯はシートに隠れるため。noticeIn="inline"）。JavaScript が無いときは F5 の口が 303 で移す
 *   （成功は旅程表の詳細と知らせ、ログイン切れはログインの画面。シートは画面の移動で閉じる）
 * - 旅程表が無い（plans が空）ときは、欄と「追加」の代わりに、旅程表を作る画面（/plans/new）への案内
 * - 最後に「もう一度相談する」（FR-013、US3。tasks.md T031）。フォームに結ばないふつうのボタンで、押すと onRetry で新しい相談を始める。
 *   送っている間（retryDisabled）は押せない
 * - autoFocus のときは、出たときに見出し（tabIndex={-1}）へフォーカスを移す（3問目の選択肢が消えるため）。相談が替わったときだけ移す
 *   （「ほかの店も」の描き直しで見出しへ戻さない）
 * - F11 US6: 最初の回の後ろに「ほかの店も」の回を、出た順に縦に並べる（見出し・前置き・店のカード、none は前置きだけ、exhausted は辞書の文）。
 *   その下に失敗の知らせ（role="alert"）、「ほかの店も」のボタン（onOthers）と待つ間の一言（role="status"。othersPhrase は束の番号）。
 *   回が増えたら、新しい回の見出し（none・exhausted ならその文の囲み）へフォーカスを移す
 */
export function OjiRecommendedView({
  state,
  t,
  autoFocus = false,
  onShowDetail,
  onRetry,
  retryDisabled = false,
  onOthers,
  othersPhrase = 0,
  returnFocusShopId = null,
  distanceOf,
}: {
  state: RecommendedState;
  t: Messages;
  autoFocus?: boolean;
  /** 「詳細を見る」を押したとき（押した店の番号。F16 で結果を持つため） */
  onShowDetail?: (shopId: number) => void;
  /** 戻って開いたときに、フォーカスを戻す「詳細を見る」の店の番号（F16。S-03 の A。autoFocus のときだけ使う） */
  returnFocusShopId?: number | null;
  onRetry?: () => void;
  retryDisabled?: boolean;
  /** 「ほかの店も」を押したとき（F11 US6） */
  onOthers?: () => void;
  /** 「ほかの店も」を送っている間の、待つ間の一言の番号（辞書 oji.sheet.thinkingPhrases。F11 US6） */
  othersPhrase?: number;
  /** 店までの歩く距離の文字（改善8 の(1)）。出せないときは null。渡さなければ出さない */
  distanceOf?: (shopId: number) => string | null;
}) {
  const idPrefix = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!autoFocus) return;
    // 戻って開いたとき（F16）: 押した店の「詳細を見る」のリンク（同じ店が2つの回にあれば最後の回）へ。無ければ見出しへ
    if (returnFocusShopId !== null) {
      const links = Array.from(sectionRef.current?.querySelectorAll("a") ?? []).filter(
        (link) => link.getAttribute("data-oji-detail") === String(returnFocusShopId),
      );
      const link = links.at(-1);
      if (link !== undefined) {
        link.focus();
        return;
      }
    }
    headingRef.current?.focus();
  }, [autoFocus, state.consultationId]);
  // 回が増えたら（「ほかの店も」の応答）、新しい回の見出しか文の囲みへ移す。出たときは移さない（上の見出しへ移すため）
  const lastRoundRef = useRef<HTMLElement | null>(null);
  const setLastRound = useCallback((node: HTMLElement | null) => {
    lastRoundRef.current = node;
  }, []);
  const roundCount = state.rounds.length;
  const shownRounds = useRef(roundCount);
  useEffect(() => {
    if (roundCount > shownRounds.current) lastRoundRef.current?.focus();
    shownRounds.current = roundCount;
  }, [roundCount]);
  const formId = `${idPrefix}-add-to-plan`;
  const hasPlans = state.plans.length > 0;
  const [first, ...otherRounds] = state.rounds;
  const showOthers = state.othersLeft > 0 && state.rounds.at(-1)?.kind !== "exhausted";
  const failure = FLASH_STYLES.danger;
  return (
    <section ref={sectionRef} className="flex flex-col gap-3" aria-labelledby={`${idPrefix}-heading`}>
      <h3 ref={headingRef} id={`${idPrefix}-heading`} tabIndex={-1} className="rounded-md text-lg">
        {t.oji.sheet.recommended_heading}
      </h3>
      {/* 3問目の答えへの反応（見出しの後・前置きの前。null なら出さない） */}
      {state.reaction !== null && <OjiReactionBubble text={state.reaction} />}
      {first !== undefined && first.kind !== "exhausted" && <p>{first.intro}</p>}
      {hasPlans ? (
        <AddToPlanForm formId={formId} plans={state.plans} noticeIn="inline" />
      ) : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">{t.oji.sheet.no_plans}</p>
          <Button asChild variant="outline" size="lg" className="h-11 px-4">
            <LocaleLink to="/plans/new">{t.plans.index.create_plan}</LocaleLink>
          </Button>
        </div>
      )}
      {first?.kind === "recommended" && (
        <OjiShopCards shops={first.izakayas} idPrefix={idPrefix} formId={formId} hasPlans={hasPlans} t={t} onShowDetail={onShowDetail} distanceOf={distanceOf} />
      )}
      {/* 「ほかの店も」の回（出た順。最後の回だけにフォーカスの移り先の ref を付ける） */}
      {otherRounds.map((round, index) => {
        const n = index + 1;
        const ref = n === otherRounds.length ? setLastRound : undefined;
        switch (round.kind) {
          case "recommended":
            return (
              <div key={n} className="flex flex-col gap-3 pt-2">
                <h3 ref={ref} tabIndex={-1} className="rounded-md text-lg">
                  {fillMessage(t.oji.others.round_heading, { n })}
                </h3>
                <p>{round.intro}</p>
                <OjiShopCards shops={round.izakayas} idPrefix={idPrefix} formId={formId} hasPlans={hasPlans} t={t} onShowDetail={onShowDetail} distanceOf={distanceOf} />
              </div>
            );
          case "none":
            return (
              <p key={n} ref={ref} tabIndex={-1} className="rounded-md pt-2">
                {round.intro}
              </p>
            );
          case "exhausted":
            return (
              <p key={n} ref={ref} tabIndex={-1} className="rounded-md pt-2">
                {t.oji.others.exhausted}
              </p>
            );
        }
      })}
      {/* 「ほかの店も」の失敗（前のおすすめは残したまま、その下に） */}
      {state.othersError !== null && (
        <div role="alert" className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", failure.className)}>
          <failure.Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>{t.oji.others.failed}</p>
        </div>
      )}
      {showOthers && (
        <>
          {/* 送っている間は aria-disabled（disabled にすると押したボタンからフォーカスがシートの外へ落ちるため。押しは送らない＝フックが止める） */}
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 self-start px-4 aria-disabled:pointer-events-none aria-disabled:opacity-50"
            aria-disabled={state.othersLoading ? "true" : undefined}
            onClick={state.othersLoading ? undefined : onOthers}
          >
            {t.oji.others.button}
          </Button>
          <p role="status" className={cn("text-sm text-muted-foreground", !state.othersLoading && "sr-only")}>
            {state.othersLoading ? (t.oji.sheet.thinkingPhrases[othersPhrase] ?? t.oji.sheet.thinkingPhrases[0]) : ""}
          </p>
        </>
      )}
      <Button type="button" variant="outline" size="lg" className="h-11 self-start px-4" disabled={retryDisabled} onClick={onRetry}>
        {t.oji.sheet.retry}
      </Button>
    </section>
  );
}

/** おすすめの店のカードの並び（1回分。店ごとに店名・理由・「詳細を見る」・「追加」） */
export function OjiShopCards({
  shops,
  idPrefix,
  formId,
  hasPlans,
  t,
  onShowDetail,
  distanceOf,
}: {
  shops: { id: number; name: string; reason: string }[];
  idPrefix: string;
  formId: string;
  hasPlans: boolean;
  t: Messages;
  onShowDetail?: (shopId: number) => void;
  distanceOf?: (shopId: number) => string | null;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {shops.map((shop) => {
        const headingId = `${idPrefix}-shop-${shop.id}`;
        const detailId = `${headingId}-detail`;
        const distance = distanceOf?.(shop.id) ?? null;
        return (
          <li key={shop.id}>
            <article aria-labelledby={headingId} className="flex flex-col gap-2 rounded-[20px] border bg-background p-4">
              <h4 id={headingId} className="font-heading text-base break-words">
                {shop.name}
              </h4>
              {distance !== null && (
                <p data-oji-distance="" className="text-sm text-primary">
                  {distance}
                </p>
              )}
              <p data-oji-reason="" className="text-sm text-muted-foreground">
                {shop.reason}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="lg" className="h-11 px-4">
                  <LocaleLink
                    to={`/izakayas/${shop.id}`}
                    onClick={() => onShowDetail?.(shop.id)}
                    aria-labelledby={`${detailId} ${headingId}`}
                    data-oji-detail={shop.id}
                  >
                    <span id={detailId}>{t.oji.sheet.show_detail}</span>
                  </LocaleLink>
                </Button>
                {hasPlans && <AddToPlanButton formId={formId} izakayaId={shop.id} headingId={headingId} />}
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}

/** 「もう一度相談する」を出す理由（contracts/screens.md の 2。上限・休み・店が無いときは出さない） */
const RETRYABLE_REASONS: ReadonlySet<ErrorState["reason"]> = new Set(["timeout", "failed", "network"]);

/** 理由ごとの文（辞書 oji.sheet.errors。test/i18n.test.ts が道筋を探すので、キーごとに書く） */
export function errorText(t: Messages, reason: ErrorState["reason"]): string {
  switch (reason) {
    case "limited_user":
      return fillMessage(t.oji.sheet.errors.limited_user, { limit: OJI_USER_DAILY_LIMIT });
    case "limited_site":
      return t.oji.sheet.errors.limited_site;
    case "resting":
      return t.oji.sheet.errors.resting;
    case "no_izakayas":
      return t.oji.sheet.errors.no_izakayas;
    case "timeout":
      return t.oji.sheet.errors.timeout;
    case "failed":
      return t.oji.sheet.errors.failed;
    case "network":
      return t.oji.sheet.errors.network;
  }
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * いつからまた使えるか（retryAt。ISO 8601）を日本時間（UTC+9。夏時間なし）の文にする。読めなければ null。
 * 端末の時間帯に関わらず日本時間で出す（「1日」は日本時間の 0 時で区切る。FR-015）
 */
export function retryAtText(t: Messages, locale: Locale, retryAt: string | undefined): string | null {
  if (retryAt === undefined) return null;
  const time = new Date(retryAt).getTime();
  if (!Number.isFinite(time)) return null;
  const jst = new Date(time + JST_OFFSET_MS);
  const values = {
    m: jst.getUTCMonth() + 1,
    mon: new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", { timeZone: "UTC", month: "short" }).format(jst),
    d: jst.getUTCDate(),
    h: jst.getUTCHours(),
    mm: String(jst.getUTCMinutes()).padStart(2, "0"),
  };
  return fillMessage(t.oji.sheet.retry_at, { time: fillMessage(t.oji.sheet.retry_time, values) });
}

/**
 * 失敗の知らせ（US4。FR-015・FR-019、contracts/screens.md の 2、research.md R-07）
 * - 理由ごとの文を、role="alert" の知らせに出す（F7 の帯と同じ読み上げ。色と印は FLASH_STYLES。上限・休み・店が無いは注意、ほかはエラー）
 * - 上限（その人・サイト）は、いつからまた使えるかを日本時間で足す
 * - timeout・failed・network だけ「もう一度相談する」を出す（押すと onRetry で新しい相談。送っている間は押せない）
 */
export function OjiErrorView({
  state,
  t,
  onRetry,
  retryDisabled = false,
}: {
  state: ErrorState;
  t: Messages;
  onRetry?: () => void;
  retryDisabled?: boolean;
}) {
  const locale = useLocale();
  const limited = state.reason === "limited_user" || state.reason === "limited_site";
  const retryable = RETRYABLE_REASONS.has(state.reason);
  const sentences = [errorText(t, state.reason), limited ? retryAtText(t, locale, state.retryAt) : null].filter(
    (sentence): sentence is string => sentence !== null,
  );
  const { Icon, className } = FLASH_STYLES[retryable ? "danger" : "alert"];
  return (
    <div className="flex flex-col gap-3">
      <div role="alert" className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", className)}>
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>{sentences.join(locale === "en" ? " " : "")}</p>
      </div>
      {retryable && (
        <Button type="button" variant="outline" size="lg" className="h-11 self-start px-4" disabled={retryDisabled} onClick={onRetry}>
          {t.oji.sheet.retry}
        </Button>
      )}
    </div>
  );
}

/**
 * ログインの案内（US4。FR-014、contracts/screens.md の 2、research.md R-12。Issue #67 で文言とボタンを直した）
 * - Google アカウントでログインすると相談できる文と、ログインの画面へ進むボタン（見た目はボタンのリンク）。口は呼ばない
 * - 文とボタンはシートの真ん中にそろえる。ボタンの文字は「ログイン画面に進む」（辞書 oji.sheet.login_button。ナビの「ログイン」とは別）
 * - リンクの先は F9 のナビの「ログイン」と同じ（navItems() が未ログインのときに返す account の href。戻り先は今の pathname + search）。
 *   言語の指定まで付けた完全な URL なので、LocaleLink でなくふつうのリンクにする（bottom-nav.tsx の NavLink と同じ）
 */
export function OjiLoginRequiredView({ t }: { t: Messages }) {
  const { pathname, search } = useLocation();
  const locale = useLocale();
  const account = navItems({ pathname, search, locale, signedIn: false }).find((item) => item.id === "account");
  return (
    <div className="flex flex-col items-center gap-4 py-4 text-center">
      <p>{t.oji.sheet.login_required}</p>
      {account !== undefined && (
        <Button asChild size="lg" className="h-11 px-6">
          <a href={account.href}>{t.oji.sheet.login_button}</a>
        </Button>
      )}
    </div>
  );
}
