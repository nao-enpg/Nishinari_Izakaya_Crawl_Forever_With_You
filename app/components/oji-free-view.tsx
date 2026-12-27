// 相談の入口と「自由に聞く」の画面（F25。specs/025-oji-rag の contracts/screens.md の 1〜4、research.md R-09・R-11、spec FR-001・FR-004〜FR-013a・FR-019）。
// - 入口: おぢの一言と、縦に並んだ2つの大きなボタン（「3問で選ぶ」「自由に聞く」。添え書きつき）。口を呼ばない。フォーカスは1つ目のボタン
// - 自由に聞く: おぢの決まった一言、会話（role="log"。利用者の質問は右寄せ、おぢの答えは左寄せ。答えの下に出典の行〈Google マップを使ったとき〉と
//   カード0〜3枚〈おすすめのカードと同じ部品〉）、残りの往復、質問の欄（複数行・n/200）と「送る」
// - 送っている間は欄と「送る」を押せない（aria-disabled。フォーカスをシートの外へ落とさない）。失敗しても欄の文は残す
// - 3往復目の後は欄を出さず、「この相談はここまでだヨ…」と「新しく相談する」。expired・conflict も「新しく相談する」
// - 出典の行: 前置きの一文、<span translate="no">Google Maps</span>（訳さない・1行・太さ 400・14px・白〈暗い地で 4.5:1 を超える Google の決まりの色〉）、
//   出典の題のリンク（新しいタブ）
// - 答えが届いたら、最新の質問と答えがシートの上に来るように流す（戻って開いたときも同じ）。指で触る端末では、開いても欄にフォーカスせず
//   （キーボードを勝手に出さない）、送ったらキーボードを閉じる（2026-12-27 Nao の実機の指摘。差分台帳 A-005）
import { useEffect, useId, useRef, useState } from "react";

import { FLASH_STYLES } from "~/components/flash-message";
import { AddToPlanForm } from "~/components/add-to-plan-form";
import { errorText, OjiShopCards, retryAtText, type OjiFreeNotice, type OjiFreeState, type OjiFreeTurn, type OjiPostResult, ojiFailureState } from "~/components/oji-sheet";
import { Button } from "~/components/ui/button";
import { useLocale, type Messages } from "~/i18n";
import { fillMessage } from "~/i18n/fill";
import { countGraphemes } from "~/lib/auth/name-rules";
import { isTouchDevice } from "~/lib/keyboard-area";
import { normalizeFreeQuestion } from "~/lib/oji/free-question";
import { OJI_FREE_QUESTION_MAX_GRAPHEMES, OJI_FREE_TURN_MAX } from "~/lib/oji/limits";
import { cn } from "~/lib/utils";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isPositiveInteger = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0;

/** 自由に聞くの始めの状態（「自由に聞く」を押したとき） */
export function ojiFreeInitialState(requestId: string): OjiFreeState {
  return { kind: "free", requestId, consultationId: null, turns: [], plans: [], turnsLeft: OJI_FREE_TURN_MAX, sending: false, notice: null };
}

/** 店のカードの並び（形が違えば null） */
function shopsFrom(value: unknown): OjiFreeTurn["izakayas"] | null {
  if (!Array.isArray(value) || value.length > 3) return null;
  const shops: OjiFreeTurn["izakayas"] = [];
  for (const shop of value) {
    if (!isRecord(shop) || !isPositiveInteger(shop.id) || typeof shop.name !== "string" || typeof shop.reason !== "string") return null;
    shops.push({ id: shop.id, name: shop.name, reason: shop.reason });
  }
  return shops;
}

/** 出典の並び（https だけを残す） */
function sourcesFrom(value: unknown): OjiFreeTurn["sources"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((source) =>
    isRecord(source) && typeof source.uri === "string" && source.uri.startsWith("https://") && typeof source.title === "string"
      ? [{ uri: source.uri, title: source.title }]
      : [],
  );
}

/**
 * 自由に聞くの口の結果を、次の状態にする（contracts/http.md の 2）。401 はログインの案内。
 * 成功（200・kind free_answer）なら往復を足す。失敗は会話を残して知らせだけ（1回目の失敗は requestId を作り直す）
 */
export function ojiFreeNextState(
  previous: OjiFreeState,
  question: string,
  result: OjiPostResult,
  newRequestId: () => string = () => crypto.randomUUID(),
): OjiFreeState | { kind: "login_required" } {
  if (result.kind === "response" && result.status === 401) return { kind: "login_required" };
  const settled = { ...previous, sending: false };
  if (result.kind === "response" && result.status === 200 && isRecord(result.body) && result.body.ok === true && result.body.kind === "free_answer") {
    const body = result.body;
    const izakayas = shopsFrom(body.izakayas);
    const plans = Array.isArray(body.plans)
      ? body.plans.flatMap((plan) => (isRecord(plan) && isPositiveInteger(plan.id) && (typeof plan.name === "string" || plan.name === null) ? [{ id: plan.id, name: plan.name as string | null }] : []))
      : [];
    const turnsLeft = typeof body.turnsLeft === "number" && Number.isInteger(body.turnsLeft) ? Math.max(0, Math.min(OJI_FREE_TURN_MAX, body.turnsLeft)) : 0;
    if (isPositiveInteger(body.consultationId) && typeof body.reply === "string" && izakayas !== null) {
      return {
        ...settled,
        consultationId: body.consultationId,
        turns: [...previous.turns, { question, reply: body.reply, izakayas, sources: sourcesFrom(body.sources) }],
        plans,
        turnsLeft,
        notice: null,
      };
    }
  }
  const firstTurn = previous.consultationId === null;
  // 1回目の失敗は requestId を作り直す（同じ値で送り直すと、失敗した相談への 409 になるため）。ただし通信の失敗・時間切れは、
  // サーバーが答えを書き終えているかもしれないので同じ値のまま（送り直すと書いた答えが返る。まだ途中なら 409 で、そのとき作り直す）
  const retry = firstTurn && result.kind !== "network" ? { requestId: newRequestId() } : {};
  if (result.kind === "response" && isRecord(result.body)) {
    if (result.status === 400 && result.body.error === "invalid") return { ...settled, ...retry, notice: { kind: "invalid" } };
    if (result.status === 409 && result.body.error === "expired") return { ...settled, notice: { kind: "expired" } };
    if (result.status === 409 && result.body.error === "conflict") return { ...settled, ...retry, notice: firstTurn ? { kind: "error", reason: "failed" } : { kind: "conflict" } };
  }
  const failure = ojiFailureState(result);
  if (failure.kind !== "error") return { kind: "login_required" };
  return { ...settled, ...retry, notice: { kind: "error", reason: failure.reason, ...(failure.retryAt !== undefined ? { retryAt: failure.retryAt } : {}) } };
}

/** 入口（contracts/screens.md の 1） */
export function OjiEntryView({ t, onPick, onFree }: { t: Messages; onPick: () => void; onFree: () => void }) {
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    firstRef.current?.focus();
  }, []);
  const choices = [
    { key: "pick", label: t.oji.entry.pick_label, note: t.oji.entry.pick_note, onClick: onPick },
    { key: "free", label: t.oji.entry.free_label, note: t.oji.entry.free_note, onClick: onFree },
  ];
  return (
    <section className="flex flex-col gap-4" data-oji-entry="">
      <p className="rounded-[20px] rounded-tl-sm bg-muted px-4 py-3">{t.oji.entry.lead}</p>
      <div className="flex flex-col gap-3">
        {choices.map((choice, index) => (
          <Button
            key={choice.key}
            ref={index === 0 ? firstRef : undefined}
            type="button"
            variant="outline"
            size="lg"
            className="h-auto min-h-11 w-full flex-col items-start gap-1 whitespace-normal px-4 py-3 text-left"
            onClick={choice.onClick}
          >
            <span className="text-base font-bold">{choice.label}</span>
            <span className="text-sm font-normal text-muted-foreground">{choice.note}</span>
          </Button>
        ))}
      </div>
    </section>
  );
}

/** おぢの答え（吹き出し）。Google マップで調べた往復は、おぢの一言と、Google マップの文章と出典の枠に分ける（混ぜない。contracts/screens.md の 3） */
function OjiFreeReply({ t, turn, index }: { t: Messages; turn: OjiFreeTurn; index: number }) {
  const bubble = "whitespace-pre-wrap break-words rounded-[20px] rounded-tl-sm bg-muted px-4 py-3";
  if (turn.sources.length === 0) return <p className={bubble}>{turn.reply}</p>;
  const leads = t.oji.free.maps_leads;
  return (
    <>
      <p className={bubble}>{leads[index % leads.length]}</p>
      <OjiMapsAnswer t={t} reply={turn.reply} sources={turn.sources} />
    </>
  );
}

/** Google マップの文章と出典の枠（contracts/screens.md の 3、research.md R-09）。文章は書き換えずにそのまま出す */
function OjiMapsAnswer({ t, reply, sources }: { t: Messages; reply: string; sources: OjiFreeTurn["sources"] }) {
  return (
    <div data-oji-sources="" className="flex flex-col gap-2 rounded-lg border px-4 py-3 text-sm text-muted-foreground">
      <p>{t.oji.free.sources_lead}</p>
      <p className="whitespace-pre-wrap break-words text-base text-foreground">{reply}</p>
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {/* 「Google Maps」は Google の決まりの色（白・#1F1F1F・#5E5E5E）のうち、暗い地で 4.5:1 を超える白にする */}
        <span translate="no" className="whitespace-nowrap font-normal text-white">
          Google Maps
        </span>
        {sources.map((source) => (
          <a key={source.uri} href={source.uri} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 break-words">
            {source.title}
          </a>
        ))}
      </p>
    </div>
  );
}

/** 知らせ（会話の最後。role="alert"） */
function OjiFreeNoticeView({ t, notice }: { t: Messages; notice: OjiFreeNotice }) {
  const locale = useLocale();
  let text: string;
  let tone: "danger" | "alert" = "danger";
  switch (notice.kind) {
    case "invalid":
      text = t.oji.free.invalid;
      tone = "alert";
      break;
    case "expired":
      text = t.oji.free.expired;
      tone = "alert";
      break;
    case "conflict":
      text = t.oji.free.conflict;
      break;
    case "error": {
      const limited = notice.reason === "limited_user" || notice.reason === "limited_site";
      text = [errorText(t, notice.reason), limited ? retryAtText(t, locale, notice.retryAt) : null].filter((part): part is string => part !== null).join(locale === "en" ? " " : "");
      if (limited || notice.reason === "resting" || notice.reason === "no_izakayas") tone = "alert";
      break;
    }
  }
  const { Icon, className } = FLASH_STYLES[tone];
  return (
    <div role="alert" className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", className)}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>{text}</p>
    </div>
  );
}

/** 要素の上の端を、シートのスクロールする箱の上の端（余白 16px の下）へ合わせる。箱だけを動かし、後ろのページは動かさない */
function scrollToTopOfSheet(element: HTMLElement | null): void {
  const box = element?.closest?.<HTMLElement>("[data-oji-scroll]");
  if (!element || !box) return;
  box.scrollTop += element.getBoundingClientRect().top - box.getBoundingClientRect().top - 16;
}

/** 自由に聞くの画面（contracts/screens.md の 2・4） */
export function OjiFreeView({
  state,
  t,
  thinkingPhrase,
  onSend,
  onNewChat,
  onShowDetail,
  distanceOf,
  restoring = false,
}: {
  state: OjiFreeState;
  t: Messages;
  /** 送っている間の、待つ間の一言 */
  thinkingPhrase: string;
  onSend: (question: string) => void;
  onNewChat: () => void;
  onShowDetail?: (shopId: number) => void;
  distanceOf?: (shopId: number) => string | null;
  /** 戻って開いたとき（欄にフォーカスしない） */
  restoring?: boolean;
}) {
  const idPrefix = useId();
  const [draft, setDraft] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const newChatRef = useRef<HTMLButtonElement>(null);
  const leadRef = useRef<HTMLParagraphElement>(null);
  const latestTurnRef = useRef<HTMLDivElement>(null);
  const turnCount = state.turns.length;
  // 答えが届いたら欄を空にし、最新の質問と答えをシートの上へ流す（失敗のときは欄の文を残す）
  const shownTurns = useRef(turnCount);
  useEffect(() => {
    if (turnCount > shownTurns.current) setDraft("");
    shownTurns.current = turnCount;
    scrollToTopOfSheet(latestTurnRef.current);
  }, [turnCount]);
  useEffect(() => {
    if (restoring || turnCount > 0) return;
    if (isTouchDevice()) leadRef.current?.focus({ preventScroll: true });
    else fieldRef.current?.focus();
  }, []);

  const terminal = state.notice?.kind === "expired" || state.notice?.kind === "conflict";
  const finished = state.turnsLeft === 0 && turnCount > 0;
  // 欄と「送る」が消えたら、フォーカスを「新しく相談する」へ移す（シートの外へ落とさない）。戻って開いたときは移さない
  const ended = terminal || finished;
  const endedBefore = useRef(ended);
  // 答えが届いて終わったときは、答えを見せたまま移す（流さない）。知らせで終わったときは、知らせとボタンが見えるように流す
  const turnCountAtEnd = useRef(turnCount);
  useEffect(() => {
    if (ended && !endedBefore.current) newChatRef.current?.focus({ preventScroll: turnCountAtEnd.current !== turnCount });
    turnCountAtEnd.current = turnCount;
    endedBefore.current = ended;
  }, [ended, turnCount]);
  const showForm = !terminal && !finished;
  const count = countGraphemes(draft.trim());
  const valid = normalizeFreeQuestion(draft).ok;
  const formId = `${idPrefix}-add-to-plan`;
  const hasPlans = state.plans.length > 0;
  const fieldId = `${idPrefix}-question`;

  const submit = () => {
    if (state.sending || !valid) return;
    // 指で触る端末では、欄からフォーカスを外してキーボードを閉じる（シートの外へは落とさない）
    if (isTouchDevice()) leadRef.current?.focus({ preventScroll: true });
    onSend(draft);
  };

  return (
    <section className="flex flex-col gap-3" data-oji-free="">
      <p ref={leadRef} tabIndex={-1} className="self-start rounded-[20px] rounded-tl-sm bg-muted px-4 py-3 outline-none">
        {t.oji.free.lead}
      </p>
      {hasPlans && <AddToPlanForm formId={formId} plans={state.plans} noticeIn="inline" />}
      <div role="log" aria-live="polite" className="flex flex-col gap-3">
        {state.turns.map((turn, index) => (
          <div key={index} ref={index === turnCount - 1 ? latestTurnRef : undefined} className="flex flex-col gap-3" data-oji-free-turn={index + 1}>
            <p className="max-w-[85%] self-end whitespace-pre-wrap break-words rounded-[20px] rounded-tr-sm bg-primary px-4 py-3 text-primary-foreground">
              {turn.question}
            </p>
            <div className="flex max-w-[95%] flex-col gap-2 self-start">
              <OjiFreeReply t={t} turn={turn} index={index} />
            </div>
            {turn.izakayas.length > 0 && (
              <OjiShopCards
                shops={turn.izakayas}
                idPrefix={`${idPrefix}-${index}`}
                formId={formId}
                hasPlans={hasPlans}
                t={t}
                onShowDetail={onShowDetail}
                distanceOf={distanceOf}
              />
            )}
          </div>
        ))}
      </div>
      {state.sending && (
        <div role="status" className="flex items-center gap-3 text-sm text-muted-foreground">
          <img src="/images/oji.png" alt="" width={58} height={124} className="h-10 w-auto motion-safe:animate-pulse motion-reduce:animate-none" />
          <span>{thinkingPhrase}</span>
        </div>
      )}
      {state.notice !== null && <OjiFreeNoticeView t={t} notice={state.notice} />}
      {finished && !terminal && <p className="self-start rounded-[20px] rounded-tl-sm bg-muted px-4 py-3">{t.oji.free.finished}</p>}
      {(terminal || finished) && (
        <Button ref={newChatRef} type="button" variant="outline" size="lg" className="h-11 self-start px-4" onClick={onNewChat}>
          {t.oji.free.new_chat}
        </Button>
      )}
      {showForm && (
        <form
          className="flex flex-col gap-2 border-t pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {turnCount > 0 && <p className="text-sm text-muted-foreground">{fillMessage(t.oji.free.turns_left, { n: state.turnsLeft })}</p>}
          <label htmlFor={fieldId} className="text-sm font-bold">
            {t.oji.free.field_label}
          </label>
          <textarea
            ref={fieldRef}
            id={fieldId}
            name="question"
            rows={3}
            value={draft}
            placeholder={t.oji.free.placeholder}
            aria-disabled={state.sending ? "true" : undefined}
            readOnly={state.sending}
            onChange={(event) => setDraft(event.target.value)}
            className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-base aria-disabled:opacity-60"
          />
          <div className="flex items-center justify-between gap-2">
            <span className={cn("text-sm", count > OJI_FREE_QUESTION_MAX_GRAPHEMES ? "text-destructive" : "text-muted-foreground")}>
              {fillMessage(t.oji.free.count, { n: count, max: OJI_FREE_QUESTION_MAX_GRAPHEMES })}
            </span>
            <Button
              type="submit"
              size="lg"
              className="h-11 px-6 aria-disabled:pointer-events-none aria-disabled:opacity-50"
              aria-disabled={state.sending || !valid ? "true" : undefined}
            >
              {t.oji.free.send}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
