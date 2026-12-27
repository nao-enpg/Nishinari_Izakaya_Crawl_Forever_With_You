// 自由に聞くの画面（F25。app/components/oji-free-view.tsx の OjiFreeView・ojiFreeNextState。specs/025-oji-rag の contracts/screens.md の 2〜4、
// contracts/http.md の 2、spec FR-004〜FR-013、research.md R-09・R-11、tasks.md T023・T031）。
// 状態ごとの部品（サーバーの描画）と、応答から次の状態を作る純粋な関数を確かめる。送る・戻るの流れは E2E（e2e/oji-free.spec.ts）。合成データだけを使う。
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OjiFreeView, ojiFreeInitialState, ojiFreeNextState } from "../app/components/oji-free-view";
import type { OjiFreeState, OjiPostResult } from "../app/components/oji-sheet";
import { LOCALES, messages, type Locale } from "../app/i18n";
import { installFakeDom, mount, type FakeDocument } from "./helpers/fake-dom";

const REQUEST_ID = "11111111-1111-4111-8111-111111111111";
const NEW_ID = "22222222-2222-4222-8222-222222222222";

const ANSWER = {
  ok: true,
  kind: "free_answer",
  consultationId: 21,
  turn: 1,
  reply: "合成の答えだヨ\n2行目",
  izakayas: [{ id: 3, name: "架空酒場いち", reason: "合成の理由" }],
  plans: [],
  sources: [{ uri: "https://maps.google.com/?cid=3", title: "架空酒場いち" }],
  turnsLeft: 2,
};

const ok = (body: unknown): OjiPostResult => ({ kind: "response", status: 200, body });
const fail = (status: number, body: unknown): OjiPostResult => ({ kind: "response", status, body });

const sending = (state: OjiFreeState): OjiFreeState => ({ ...state, sending: true });

function render(state: OjiFreeState, locale: Locale = "ja"): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/izakayas?locale=${locale}`]}>
      <OjiFreeView state={state} t={messages[locale]} thinkingPhrase="合成の待つ間の一言" onSend={() => {}} onNewChat={() => {}} />
    </MemoryRouter>,
  ).replaceAll("&#x27;", "'");
}

const answered = (): OjiFreeState => ojiFreeNextState(sending(ojiFreeInitialState(REQUEST_ID)), "合成の質問", ok(ANSWER)) as OjiFreeState;

describe("応答から次の状態を作る（contracts/http.md の 2）", () => {
  it("1回目の答えで、相談の番号・往復・残りの回数が入り、送っている間が終わる", () => {
    const next = answered();
    expect(next).toEqual({
      kind: "free",
      requestId: REQUEST_ID,
      consultationId: 21,
      turns: [{ question: "合成の質問", reply: ANSWER.reply, izakayas: ANSWER.izakayas, sources: ANSWER.sources }],
      plans: [],
      turnsLeft: 2,
      sending: false,
      notice: null,
    });
  });

  it("https でない出典は捨てる", () => {
    const next = ojiFreeNextState(sending(ojiFreeInitialState(REQUEST_ID)), "q", ok({ ...ANSWER, sources: [{ uri: "javascript:x", title: "t" }] })) as OjiFreeState;
    expect(next.turns[0]!.sources).toEqual([]);
  });

  it("401 はログインの案内", () => {
    expect(ojiFreeNextState(sending(ojiFreeInitialState(REQUEST_ID)), "q", fail(401, { ok: false, error: "unauthenticated" }))).toEqual({ kind: "login_required" });
  });

  it("1回目の失敗は会話を残さず知らせだけ。requestId を作り直す（同じ値で送り直すと 409 になるため）", () => {
    const next = ojiFreeNextState(sending(ojiFreeInitialState(REQUEST_ID)), "q", fail(503, { ok: false, error: "resting" }), () => NEW_ID) as OjiFreeState;
    expect(next.requestId).toBe(NEW_ID);
    expect(next.turns).toEqual([]);
    expect(next.notice).toEqual({ kind: "error", reason: "resting" });
    expect(next.sending).toBe(false);
  });

  it("2回目の失敗は前の往復を残し、requestId は変えない", () => {
    const next = ojiFreeNextState(sending(answered()), "q2", fail(504, { ok: false, error: "timeout" }), () => NEW_ID) as OjiFreeState;
    expect(next.requestId).toBe(REQUEST_ID);
    expect(next.turns).toHaveLength(1);
    expect(next.notice).toEqual({ kind: "error", reason: "timeout" });
  });

  it.each([
    ["limited（ユーザー）", fail(429, { ok: false, error: "limited", scope: "user", retryAt: "2026-12-28T05:00:00.000Z" }), { kind: "error", reason: "limited_user", retryAt: "2026-12-28T05:00:00.000Z" }],
    ["invalid", fail(400, { ok: false, error: "invalid" }), { kind: "invalid" }],
    ["expired", fail(409, { ok: false, error: "expired" }), { kind: "expired" }],
    ["conflict（2回目以降）", fail(409, { ok: false, error: "conflict" }), { kind: "conflict" }],
    ["通信の失敗", { kind: "network" } as OjiPostResult, { kind: "error", reason: "network" }],
    ["形の違う 200", ok({ ok: true, kind: "free_answer" }), { kind: "error", reason: "failed" }],
  ])("%s の知らせ", (_label, result, notice) => {
    const next = ojiFreeNextState(sending(answered()), "q2", result) as OjiFreeState;
    expect(next.notice).toEqual(notice);
  });

  it("1回目の通信の失敗・時間切れは requestId を変えない（サーバーが書き終えていれば、送り直しで書いた答えが返る）", () => {
    const next = ojiFreeNextState(sending(ojiFreeInitialState(REQUEST_ID)), "q", { kind: "network" }, () => NEW_ID) as OjiFreeState;
    expect(next.requestId).toBe(REQUEST_ID);
    expect(next.notice).toEqual({ kind: "error", reason: "network" });
  });

  it("1回目の conflict は失敗の知らせ（新しい requestId で送り直せる）", () => {
    const next = ojiFreeNextState(sending(ojiFreeInitialState(REQUEST_ID)), "q", fail(409, { ok: false, error: "conflict" }), () => NEW_ID) as OjiFreeState;
    expect(next.notice).toEqual({ kind: "error", reason: "failed" });
    expect(next.requestId).toBe(NEW_ID);
  });
});

describe("自由に聞くの画面（contracts/screens.md の 2）", () => {
  it("自由に聞くの文言（2026-12-27 関門1で Nao が承認した案）", () => {
    expect(messages.ja.oji.free.lead).toBe("なんでも聞いてネ。おぢが載せてる店から探すヨ😉");
    expect(messages.ja.oji.free.turns_left).toBe("このおぢにはあと{n}回聞けます");
    expect(messages.en.oji.free.turns_left).toBe("Questions left in this chat: {n}");
    expect(messages.ja.oji.free.sources_lead).toBe("Google マップの案内");
    expect(messages.ja.oji.free.maps_leads).toHaveLength(3);
    expect(messages.en.oji.free.maps_leads).toHaveLength(3);
    // おぢ構文だけ。関西弁は使わない（oji-voice.md。2026-12-27 Nao）
    for (const lead of messages.ja.oji.free.maps_leads) {
      expect(lead).toMatch(/[ヨネ]\p{Emoji_Presentation}/u);
      expect(lead).not.toMatch(/やで|ええ|やな|とる|へん|おおきに/);
    }
  });

  it.each(LOCALES)("%s: 始めは一言・ラベルつきの欄（複数行）・0/200・送る（中身が無いので押せない）。残りの回数は出さない", (locale) => {
    const t = messages[locale];
    const html = render(ojiFreeInitialState(REQUEST_ID), locale);
    expect(html).toContain(t.oji.free.lead);
    expect(html).toMatch(/<label for="([^"]+)"[^>]*>[^<]*<\/label>/);
    const labelFor = html.match(/<label for="([^"]+)"/)![1]!;
    expect(html).toContain(`<textarea id="${labelFor}"`);
    expect(html).toContain(`0/200`);
    expect(html).toMatch(new RegExp(`<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")[^>]*>${t.oji.free.send}</button>`));
    expect(html).not.toContain(t.oji.free.turns_left.replace("{n}", "3"));
    expect(html).toContain('role="log"');
  });

  it("答えの後: 質問（右）・答え（左、改行を残す）・出典の行・カード1枚・残りの回数", () => {
    const html = render(answered());
    expect(html).toContain("合成の質問");
    expect(html).toContain("whitespace-pre-wrap");
    expect(html).toContain("合成の答えだヨ\n2行目");
    expect(html).toContain(messages.ja.oji.free.sources_lead);
    expect(html).toContain('<span translate="no" class="whitespace-nowrap font-normal text-white">Google Maps</span>');
    expect(html).toMatch(/<a href="https:\/\/maps\.google\.com\/\?cid=3" target="_blank" rel="noopener noreferrer"[^>]*>架空酒場いち<\/a>/);
    expect(html.match(/<article/g)).toHaveLength(1);
    expect(html).toContain("このおぢにはあと2回聞けます");
  });

  it("出典があるときは、おぢの吹き出しに一言を出し、Google マップの文章は出典と同じ別の枠に、そのまま出す（混ぜない）", () => {
    const turn = answered().turns[0]!;
    const html = render({ ...answered(), turns: [turn, { ...turn, question: "2つめの質問" }, { ...turn, question: "3つめの質問" }] });
    const frames = html.split("data-oji-sources").slice(1);
    expect(frames).toHaveLength(3);
    for (const [index, frame] of frames.entries()) {
      // 枠の中: 見出し → 文章 → Google Maps の表記と出典
      const order = [messages.ja.oji.free.sources_lead, "合成の答えだヨ\n2行目", ">Google Maps<", "架空酒場いち"].map((text) => frame.indexOf(text));
      expect(order.every((at, i) => at > (order[i - 1] ?? 0))).toBe(true);
      // 一言は往復ごとに替え、枠の前（別の吹き出し）に出す
      const lead = messages.ja.oji.free.maps_leads[index]!;
      expect(html.indexOf(lead)).toBeGreaterThan(-1);
      expect(frame.split("</div>")[0]).not.toContain(lead);
    }
    // 文章は枠の中の1回だけ（吹き出しには出さない）
    expect(html.match(/合成の答えだヨ/g)).toHaveLength(3);
  });

  it("出典が無ければ、答えをおぢの吹き出しに出し、Google マップの一言と枠を出さない", () => {
    const state = answered();
    const html = render({ ...state, turns: [{ ...state.turns[0]!, sources: [] }] });
    expect(html).toContain("合成の答えだヨ\n2行目");
    expect(html).not.toContain(messages.ja.oji.free.maps_leads[0]);
    expect(html).not.toContain("data-oji-sources");
    expect(html).not.toContain("Google Maps");
  });

  it("送っている間は、待つ間の一言（role=status）を出し、欄は読むだけ・送るは押せない", () => {
    const html = render(sending(answered()));
    expect(html).toContain('role="status"');
    expect(html).toContain("合成の待つ間の一言");
    expect(html).toMatch(/<textarea[^>]*aria-disabled="true"[^>]*readOnly=""/);
  });

  it("3往復の後は欄を出さず、締めの一言と「新しく相談する」", () => {
    const html = render({ ...answered(), turnsLeft: 0 });
    expect(html).not.toContain("<textarea");
    expect(html).toContain(messages.ja.oji.free.finished);
    expect(html).toContain(messages.ja.oji.free.new_chat);
  });

  it.each([
    ["expired", { kind: "expired" } as const, messages.ja.oji.free.expired],
    ["conflict", { kind: "conflict" } as const, messages.ja.oji.free.conflict],
  ])("%s は知らせ（role=alert）と「新しく相談する」。欄は出さない", (_label, notice, text) => {
    const html = render({ ...answered(), notice });
    expect(html).toContain('role="alert"');
    expect(html).toContain(text);
    expect(html).toContain(messages.ja.oji.free.new_chat);
    expect(html).not.toContain("<textarea");
  });

  it("失敗の知らせのときは欄が残る（送り直せる）", () => {
    const html = render({ ...answered(), notice: { kind: "error", reason: "timeout" } });
    expect(html).toContain('role="alert"');
    expect(html).toContain("<textarea");
  });
});

describe("フォーカス（contracts/screens.md の 2）", () => {
  let document: FakeDocument;
  beforeEach(() => {
    ({ document } = installFakeDom());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const view = (state: OjiFreeState) => (
    <MemoryRouter initialEntries={["/izakayas?locale=ja"]}>
      <OjiFreeView state={state} t={messages.ja} thinkingPhrase="合成の待つ間の一言" onSend={() => {}} onNewChat={() => {}} />
    </MemoryRouter>
  );

  it("指で触る端末では、始めに質問の欄へフォーカスしない（キーボードを勝手に出さない）。シートの中のおぢの一言へ移す", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)" }));
    (window as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({ matches: query === "(pointer: coarse)" });
    const mounted = await mount(document, view(ojiFreeInitialState(REQUEST_ID)));
    expect(document.activeElement).toBe(mounted.container.findAll("p")[0]);
    expect(mounted.container.findAll("p")[0]!.textContent).toBe(messages.ja.oji.free.lead);
  });

  it("始めは質問の欄にフォーカス（パソコン）", async () => {
    const mounted = await mount(document, view(ojiFreeInitialState(REQUEST_ID)));
    expect(document.activeElement).toBe(mounted.container.findAll("textarea")[0]);
  });

  it("3往復目の答えで欄が消えたら、「新しく相談する」へフォーカスを移す（独立レビューの指摘）", async () => {
    const state = { ...answered(), turnsLeft: 1 };
    const mounted = await mount(document, view(state));
    await mounted.rerender(view({ ...state, turnsLeft: 0 }));
    const button = mounted.container.findAll("button").find((b) => b.textContent === messages.ja.oji.free.new_chat);
    expect(button).toBeDefined();
    expect(document.activeElement).toBe(button);
  });

  it("expired の知らせでも、「新しく相談する」へフォーカスを移す", async () => {
    const state = answered();
    const mounted = await mount(document, view(state));
    await mounted.rerender(view({ ...state, notice: { kind: "expired" } }));
    const button = mounted.container.findAll("button").find((b) => b.textContent === messages.ja.oji.free.new_chat);
    expect(document.activeElement).toBe(button);
  });
});
