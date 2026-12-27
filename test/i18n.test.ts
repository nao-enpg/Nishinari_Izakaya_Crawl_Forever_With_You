// 表示言語の決め方・言語の切り替え・訳語の辞書（specs/001-foundation/contracts/locale.md、data-model.md の Locale・Messages）。
import { describe, expect, it } from "vitest";

import { getLocale, LOCALES, messages, withLocale } from "../app/i18n";

describe("getLocale（contracts/locale.md「表示言語の決め方」）", () => {
  it.each([
    ["/", "ja"],
    ["/?locale=ja", "ja"],
    ["/?locale=en", "en"],
    ["/?locale=", "ja"],
    ["/?locale=EN", "ja"],
    ["/?locale=Ja", "ja"],
    ["/?locale=fr", "ja"],
    ["/?locale=%3Cscript%3E", "ja"],
    ["/?locale=en&locale=ja", "ja"],
    ["/?locale=ja&locale=en", "en"],
    ["/?locale=en&locale=fr", "ja"],
    ["/?locale[]=en", "ja"],
    ["/contact?foo=1&locale=en", "en"],
  ] as const)("%s → %s", (path, expected) => {
    expect(getLocale(new URL(path, "https://example.com"))).toBe(expected);
  });

  it("値は ja と en だけ（data-model.md の Locale.値）", () => {
    expect(LOCALES).toEqual(["ja", "en"]);
  });
});

describe("withLocale（contracts/locale.md「言語の切り替え」と「サイト内のリンク」）", () => {
  it.each([
    ["/", "en", "/?locale=en"],
    ["/", "ja", "/?locale=ja"],
    ["/contact?locale=ja", "en", "/contact?locale=en"],
    ["/contact", "en", "/contact?locale=en"],
    ["/izakayas?tag=1", "en", "/izakayas?tag=1&locale=en"],
    ["/izakayas?tag=1&tag=2&locale=ja", "en", "/izakayas?tag=1&tag=2&locale=en"],
    ["/izakayas?locale=en&locale=fr", "ja", "/izakayas?locale=ja"],
    ["/terms?locale=en#top", "ja", "/terms?locale=ja#top"],
  ] as const)("%s を %s に → %s", (href, locale, expected) => {
    expect(withLocale(href, locale)).toBe(expected);
  });
});

/** 辞書の葉（文字列）までの道筋を、すべて並べる */
function leafPaths(value: unknown, prefix: string[] = []): string[] {
  if (typeof value === "string") return [prefix.join(".")];
  if (value === null || typeof value !== "object") throw new Error(`辞書に文字列でない値: ${prefix.join(".")}`);
  return Object.entries(value).flatMap(([key, child]) => leafPaths(child, [...prefix, key]));
}

/** 辞書のオブジェクト（葉でない節）の道筋を、すべて並べる（空のオブジェクトの比べ合わせに使う） */
function nodePaths(value: unknown, prefix: string[] = []): string[] {
  if (value === null || typeof value !== "object") return [];
  return [
    prefix.join("."),
    ...Object.entries(value).flatMap(([key, child]) => nodePaths(child, [...prefix, key])),
  ];
}

describe("訳語の辞書（data-model.md の Messages）", () => {
  it("ja と en のキーの形が同じ（data-model.md の Messages.en）", () => {
    expect(leafPaths(messages.en).sort()).toEqual(leafPaths(messages.ja).sort());
    expect(nodePaths(messages.en).sort()).toEqual(nodePaths(messages.ja).sort());
  });

  it("空の文言が無い", () => {
    for (const locale of LOCALES) {
      for (const path of leafPaths(messages[locale])) {
        const text = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], messages[locale]);
        expect(text, `${locale}.${path}`).not.toBe("");
      }
    }
  });

  it("「Welcome to DEEP OSAKA」は日本語の辞書でも英語（Q-007）", () => {
    expect(messages.ja.static_pages.top.welcome).toBe("Welcome to DEEP OSAKA");
    expect(messages.en.static_pages.top.welcome).toBe("Welcome to DEEP OSAKA");
  });
});

// 画面のコード（辞書そのものと、生成したコード（Prisma。git に入れない）以外の app/ の下）を文字列として読む
const sources = import.meta.glob<string>(["/app/**/*.{ts,tsx}", "!/app/i18n/**", "!/app/generated/**"], {
  query: "?raw",
  import: "default",
  eager: true,
});

/**
 * 画面のコードで道筋を省略せずに書かなくてよいキー（理由つき）。
 * - flash.types: フラッシュの種類（success など）で引く（t.flash.types[type]）。種類は4つに決まっている（data-model.md の Flash.type）
 * - flash.messages: フラッシュのキー（oauth_login_success など）で引く（t.flash.messages[key]）。キーは Cookie の値や、workers/ のセッションを作る口が
 *   `serializeFlash({ key })` で決めるので、画面のコードに道筋を省略せずに書かれない（F3 の data-model.md の 4）
 * - field_errors: 欄の下の理由（F7）。fieldErrorKey（app/lib/field-errors.ts）が理由から返すキーで引く（t.field_errors[key]）。
 *   キーの一覧は test/field-errors.test.ts が、返すキーと辞書のキーが一致することで確かめる（specs/007-error-notices の data-model.md の 5）
 * - oji.sheet.thinkingPhrases: 待つ間の一言の束（F11 US4）。考え中に入るたびに乱数で番号を選んで引く（t.oji.sheet.thinkingPhrases[phrase]）。
 *   日英の数と空でないことは test/oji-sheet-thinking.test.tsx が確かめる（specs/011-oji-variety の research.md R-14）
 * - oji.free.maps_leads: Google マップで調べた往復の、おぢの一言の束（F25）。往復の番号で引く（t.oji.free.maps_leads[index]）。
 *   日英の数と、往復ごとに出ることは test/oji-free-view.test.tsx が確かめる（specs/025-oji-rag の research.md S-01）
 * - action_notice.view_plan: 帯の行き先のリンクの文字（F14）。知らせの link.label で引く（t.action_notice[notice.link.label]）。
 *   使われることは test/action-notice-bar.test.tsx が確かめる
 * - izakayas.index.tag_categories: タグの欄の見出し（差分台帳 C-054）。見出しのキーで引く（t.izakayas.index.tag_categories[group.key]）。
 *   日英で出ることは test/izakayas-page.test.tsx の「タグの見出し」が確かめる
 */
const LOOKED_UP_BY_KEY = [
  /^flash\.types\./,
  /^flash\.messages\./,
  /^field_errors\./,
  /^oji\.sheet\.thinkingPhrases\./,
  /^oji\.free\.maps_leads\./,
  /^action_notice\.view_plan$/,
  /^izakayas\.index\.tag_categories\./,
];

describe("使われていない訳語が無い（FR-013）", () => {
  it("画面のコードが読み込めている", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(0);
  });

  const code = Object.values(sources).join("\n");
  const paths = leafPaths(messages.ja).filter((path) => !LOOKED_UP_BY_KEY.some((rule) => rule.test(path)));

  it.each(paths)("%s が t.<道筋> か messages[locale].<道筋> で使われている", (path) => {
    const pattern = new RegExp(`\\.${path.replaceAll(".", "\\.")}(?![A-Za-z0-9_$])`);
    expect(pattern.test(code), `${pattern} が app/ の下に無い`).toBe(true);
  });
});
