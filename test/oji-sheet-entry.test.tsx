// 相談の入口（F25。app/components/oji-free-view.tsx の OjiEntryView。specs/025-oji-rag の contracts/screens.md の 1、spec FR-001、tasks.md T013）。
// - おぢの一言と、縦に並んだ2つの大きなボタン（「3問で選ぶ」「自由に聞く」。添え書きつき）。押せる高さは 44px 以上
// - 開いたらフォーカスは1つ目のボタン。押すとそれぞれの口（onPick・onFree）を呼ぶ
// 開いたときに口を呼ばないこと（入口を出すだけ）は、フックの流れなので E2E（e2e/oji-entry.spec.ts）で確かめる。合成データだけを使う。
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OjiEntryView } from "../app/components/oji-free-view";
import { LOCALES, messages } from "../app/i18n";
import { installFakeDom, mount, type FakeDocument } from "./helpers/fake-dom";

describe("入口の文言（2026-12-27 関門1で Nao が承認した案）", () => {
  it("日本語", () => {
    expect(messages.ja.oji.entry).toEqual({
      lead: "どうやって相談するカナ？😊",
      pick_label: "3問で選ぶ",
      pick_note: "おぢの質問に答えて選ぶヨ",
      free_label: "自由に聞く",
      free_note: "行きたい店や、気になる店のことを書いてネ",
    });
  });
});

describe("入口の画面（contracts/screens.md の 1）", () => {
  it.each(LOCALES)("%s: 一言と、2つのボタン（3問で選ぶ → 自由に聞く の順。type=button・h-auto で 44px 以上）", (locale) => {
    const t = messages[locale];
    const html = renderToStaticMarkup(<OjiEntryView t={t} onPick={() => {}} onFree={() => {}} />);
    expect(html).toContain(t.oji.entry.lead);
    const buttons = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)];
    expect(buttons).toHaveLength(2);
    expect(buttons[0]![2]).toContain(t.oji.entry.pick_label);
    expect(buttons[0]![2]).toContain(t.oji.entry.pick_note);
    expect(buttons[1]![2]).toContain(t.oji.entry.free_label);
    expect(buttons[1]![2]).toContain(t.oji.entry.free_note);
    for (const [, attrs] of buttons) {
      expect(attrs).toContain('type="button"');
      expect(attrs).toMatch(/\bmin-h-11\b/);
      expect(attrs).toMatch(/\bw-full\b/);
    }
  });
});

describe("入口のフォーカスと押したとき", () => {
  let document: FakeDocument;
  beforeEach(() => {
    ({ document } = installFakeDom());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("開いたらフォーカスは「3問で選ぶ」", async () => {
    const view = await mount(document, <OjiEntryView t={messages.ja} onPick={() => {}} onFree={() => {}} />);
    const [first] = view.container.findAll("button");
    expect(document.activeElement).toBe(first);
  });
});
