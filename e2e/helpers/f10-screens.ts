// F10（西成おぢに相談）の画面を「ある状態」にして開く部品（画面の撮影 e2e/screenshots.spec.ts の `@f10`。specs/010-oji-consult の
// contracts/screens.md の 3、tasks.md T041）。
// - 合成データ（pnpm db:reset の後）と、偽の Google（app/lib/google/maps-loader.e2e.ts）と、差し替えの Gemini（app/lib/oji/gemini-client.e2e.server.ts。
//   外に通信しない）だけを使う。おぢの文は差し替えの決まった文、店名は scripts/seed/synthetic.ts の合成の店名
// - 配色は暗い配色だけ（F9 から。憲法 1.1.0 の関門2）。OS の設定も dark にして開く
// - 状態は5つ（contracts/screens.md の 3）。どれも居酒屋一覧（/izakayas）の上で開く
//   - button: 一覧の上のボタン（未ログイン。シートは開かない）
//   - question: 1問目（あいさつ・「1/3」・質問・選択肢）
//   - recommended: おすすめ（店ごとのカードと、旅程表を選ぶ欄。旅程表を1つ作ってから相談する）
//   - limited: 1人1日の上限の知らせ（この状態だけの新しい人で、画面の中の fetch で相談を 10 回〈F11 で 20 から下げた〉始めてから、ボタンを押す）
//   - login: ログインの案内（未ログインでボタンを押す。口は呼ばない）
// - 相談する状態は、どれも e2e/helpers/oji.ts の loginAsNewPerson で、テストごとに新しい人（uniqueGoogleSub）としてログインする（1人1日10回に当たらない）
// - spec の Edge Cases の確かめ（tasks.md T041 の最後の文）: 長い選択肢（30 字）と長い店名は、差し替えの Gemini と合成データに無いので、
//   撮影の中でシートの文字だけを合成の長い文に替える（replaceWithLongOjiTexts）。DB と差し替えの応答は替えない
import type { Page, TestInfo } from "@playwright/test";

import { expect, open, type Locale } from "../fixtures";
import { createPlan } from "./error-notices";
import { settlePhotos, waitForAnimations } from "./f4-screens";
import { LONG_SHOP_NAME } from "./f9-screens";
import { waitForSeedWritten } from "./list-seed";
import { waitForHydration } from "./login";
import { consultUntilRecommended, loginAsNewPerson, OJI_STUB, OJI_TEXTS, ojiButton, ojiSheet, openOjiSheet, openOjiEntry, chooseOjiPickEntry, postOji } from "./oji";

/** 画面の状態の名前 */
export type F10State = "button" | "question" | "recommended" | "limited" | "login";

export const F10_STATES: readonly F10State[] = ["button", "question", "recommended", "limited", "login"];

/** F10 の配色（暗い配色だけ。F9 と同じ） */
const COLOR_SCHEME = "dark" as const;

/** おすすめの状態で作る旅程表の名前（合成） */
const PLAN_NAME: Record<Locale, string> = {
  ja: "合成のおぢの撮影の旅程表",
  en: "Synthetic oji screenshot plan",
};

/** 長い選択肢（合成。30 字。おぢの選択肢の上限〈各 30 字まで。app/lib/oji/prompt.server.ts の長さの決まり〉と同じ長さ） */
export const LONG_CHOICE = "合成の長い選択肢の確かめ用でちどりあしの横丁の奥まで呑み歩く";

// ---- 部品 -------------------------------------------------------------------------------------

/** おぢの絵が読み込まれるのを待つ（撮影で絵が空にならないため）。シートを開いている間はボタンが読み上げから外れ、役割では探せないので、絵の要素で探す */
async function waitForOjiImage(page: Page): Promise<void> {
  const image = page.locator('img[src="/images/oji.png"]').first();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
}

/** 居酒屋一覧を開き、写真の場所を整えて、動き出すのを待つ（未ログインのまま）。URL に種が書き込まれるのも待つ（書き込みで開いたシートが閉じないように。F13） */
async function openList(page: Page, locale: Locale): Promise<void> {
  await open(page, "/izakayas", { locale, colorScheme: COLOR_SCHEME });
  await waitForHydration(page);
  await waitForSeedWritten(page);
  await settlePhotos(page, false);
}

// ---- 状態 -------------------------------------------------------------------------------------

/** 状態になるまで操作する。呼び出し側は、続けて撮る（移り変わりが終わった後） */
export async function openF10State(page: Page, state: F10State, locale: Locale, testInfo: TestInfo): Promise<void> {
  await page.emulateMedia({ colorScheme: COLOR_SCHEME });
  await openF10StateInner(page, state, locale, testInfo);
  await waitForOjiImage(page);
  await waitForAnimations(page);
}

async function openF10StateInner(page: Page, state: F10State, locale: Locale, testInfo: TestInfo): Promise<void> {
  const texts = OJI_TEXTS[locale];
  switch (state) {
    case "button": {
      await openList(page, locale);
      await expect(ojiButton(page, locale)).toBeVisible();
      break;
    }
    case "question": {
      await loginAsNewPerson(page, testInfo, locale, "/izakayas");
      await settlePhotos(page, false);
      await openOjiSheet(page, locale);
      break;
    }
    case "recommended": {
      await loginAsNewPerson(page, testInfo, locale);
      await createPlan(page, locale, PLAN_NAME[locale]);
      await openList(page, locale);
      const sheet = await consultUntilRecommended(page, locale);
      await expect(sheet.getByRole("article").first()).toBeVisible();
      break;
    }
    case "limited": {
      // 上限の確かめだけに使う合成の新しい人。画面の中の fetch で、相談を 10 回始める（Gemini は差し替え。上限は F11 の FR-021a で 10）
      await loginAsNewPerson(page, testInfo, locale, "/izakayas");
      for (let i = 0; i < 10; i += 1) {
        const { status } = await postOji(page, "/oji/consultations", { requestId: crypto.randomUUID(), locale });
        expect(status, `${i + 1} 回目`).toBe(200);
      }
      await openList(page, locale);
      // F25: 入口の「3問で選ぶ」で始める
      await chooseOjiPickEntry(await openOjiEntry(page, locale), locale);
      await expect(ojiSheet(page, locale).getByRole("alert")).toContainText(texts.limitedUser);
      break;
    }
    case "login": {
      await openList(page, locale);
      await ojiButton(page, locale).click();
      await expect(ojiSheet(page, locale).getByText(texts.loginRequired, { exact: true })).toBeVisible();
      break;
    }
  }
}

/** 文字の行の数（要素の内側の高さ ÷ 行の高さ） */
async function lineCount(page: Page, selector: { sheetLocale: Locale; kind: "choice" | "shop" }): Promise<number> {
  const sheet = ojiSheet(page, selector.sheetLocale);
  const element = selector.kind === "choice" ? sheet.getByRole("button", { name: LONG_CHOICE, exact: true }) : sheet.getByRole("article").first().getByRole("heading");
  return element.evaluate((node) => {
    const style = getComputedStyle(node);
    const inner = node.getBoundingClientRect().height - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
    return Math.round(inner / Number.parseFloat(style.lineHeight));
  });
}

/**
 * シートの文字を、合成の長い文に替え、折り返して横にはみ出さないことを確かめる（spec の Edge Cases）。
 * question の状態では1つ目の選択肢を LONG_CHOICE（30 字）に、recommended の状態では1つ目の店名を LONG_SHOP_NAME（F9 の合成の長い店名）に替える。
 * 画面の中の文字だけを替える（DB・差し替えの応答は替えない）。フォントが届いた後（document.fonts.ready の後）に呼ぶ
 */
export async function replaceWithLongOjiTexts(page: Page, state: "question" | "recommended", locale: Locale): Promise<void> {
  const sheet = ojiSheet(page, locale);
  if (state === "question") {
    // 1問目の選択肢の1つ目（差し替えの Gemini の決まった文）
    const first = sheet.getByRole("button", { name: OJI_STUB[locale].choices[0][0]!, exact: true });
    await first.evaluate((element, text) => {
      element.textContent = text;
    }, LONG_CHOICE);
    await expect(sheet.getByRole("button", { name: LONG_CHOICE, exact: true })).toBeVisible();
    expect(await lineCount(page, { sheetLocale: locale, kind: "choice" }), "長い選択肢が折り返す").toBeGreaterThanOrEqual(2);
  } else {
    const heading = sheet.getByRole("article").first().getByRole("heading");
    await heading.evaluate((element, name) => {
      element.textContent = name;
    }, LONG_SHOP_NAME);
    await expect(heading).toHaveText(LONG_SHOP_NAME);
    expect(await lineCount(page, { sheetLocale: locale, kind: "shop" }), "長い店名が折り返す").toBeGreaterThanOrEqual(2);
  }
  // シートの中が横にはみ出さない
  expect(await sheet.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await waitForAnimations(page);
}
