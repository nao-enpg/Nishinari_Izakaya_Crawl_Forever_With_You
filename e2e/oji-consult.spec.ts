// 西成おぢに相談（specs/010-oji-consult の spec.md の US1 の受け入れの場面 1〜6、FR-001〜FR-005・FR-027、SC-001・SC-002、
// contracts/screens.md の 1・2、tasks.md T021）。US2（おすすめから詳細と旅程表へ。FR-009〜FR-011、contracts/http.md の 4、tasks.md T027）と、
// US3（一時的なやりとり。FR-012・FR-013、data-model.md の 5、tasks.md T030）と、US4（守り。FR-014・FR-015・FR-019、
// contracts/http.md の 1、contracts/screens.md の 2、data-model.md の 6、tasks.md T032）も、ここに足す。
// 最後に、画面の確かめ（SC-007、contracts/screens.md の 3、tasks.md T038）: スマホとパソコンの幅 × 日本語と英語の4つで、ボタンが下のナビ・
// 「次の10件を表示」・Google の帰属（写真の部品と地図）・旅程表の並べ替えのボタンを隠さないこと、シートの中の色のコントラスト（axe）、ボタンのフォーカスの輪（F9）。
// - 合成データ（pnpm db:reset の後）と、E2E のビルドの差し替えの Gemini（app/lib/oji/gemini-client.e2e.server.ts。外に通信しない）だけを使う
// - 相談するテストは、どれもテストごとに新しい人（uniqueGoogleSub）でログインする（e2e/helpers/oji.ts）
// - Gemini を呼ぶのはサーバーなので、ブラウザの要求の差し替えでは止められない。本物を呼ばないことはビルドの検査（scripts/check-build-artifacts.ts の
//   --expect-present）で守り、ここでは、ブラウザから generativelanguage.googleapis.com への要求が無いことだけを確かめる
// - 店名は scripts/seed/synthetic.ts の SYNTHETIC_SEED_DATASET から読む。差し替えは、載せている店のうち番号の小さい2店（1・2）をすすめる
// - F11（specs/011-oji-variety の tasks.md T026）: 質問の文と選択肢の数は、相談の始めに選ぶもので変わる。質問は文で待たず、何問目か（n/3）と
//   選択肢のボタンの数で待つ（e2e/helpers/oji.ts の expectOjiQuestion）。前の質問の文は、画面から読んで確かめる
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, open, test, type Locale } from "./fixtures";
import { ACTION_NOTICE_TEXTS } from "./helpers/action-notice";
import { createPlan } from "./helpers/error-notices";
import { openF4State, waitForAnimations } from "./helpers/f4-screens";
import { openF8State } from "./helpers/f8-screens";
import { E2E_LIST_SEED, waitForSeedWritten } from "./helpers/list-seed";
import { loginPageButton, mainNav, navMypageLink, NAV_TEXTS, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import {
  chooseOjiAnswer,
  closeOjiSheet,
  consultUntilRecommended,
  countOjiRequests,
  expectOjiQuestion,
  loginAsNewPerson,
  OJI_STUB,
  OJI_TEXTS,
  ojiButton,
  ojiQuestionBox,
  ojiQuestionText,
  ojiRetryAtText,
  ojiThinkingPattern,
  ojiSheet,
  openOjiSheet,
  openOjiEntry,
  ojiEntryButton,
  chooseOjiPickEntry,
  postOji,
  readOjiRecommendations,
  recordOjiStartRequests,
  type OjiCloseWay,
} from "./helpers/oji";

const nameOf = (id: number): string => SYNTHETIC_SEED_DATASET.izakayas.find((i) => i.id === id)!.name;

/** ブラウザから Gemini の宛先へ出た要求の数を数える（FR-027） */
function countGeminiRequests(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "generativelanguage.googleapis.com") count += 1;
  });
  return () => count;
}

/** /oji/answers の応答を少し遅らせる（考え中の表示を確かめるため。中身は変えない） */
/** <html> に書かれた、おぢのボタンの分の下の空き（--oji-button-space。出していなければ空） */
async function ojiButtonSpace(page: Page): Promise<string> {
  return page.evaluate(() => document.documentElement.style.getPropertyValue("--oji-button-space"));
}

async function delayAnswers(page: Page, ms: number): Promise<void> {
  await page.route(
    (url) => url.pathname === "/oji/answers",
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    },
  );
}

test.describe("おぢのボタン（場面 1、FR-001）", () => {
  test("ログイン中に、居酒屋一覧にボタンがあり、名前は「西成おぢに相談」、押せる大きさは 44px 以上。下の空き（--oji-button-space）が付く", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const button = ojiButton(page, "ja");
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(await ojiButtonSpace(page)).toBe("calc(72px + 1rem)");
  });

  test("ログイン中に、居酒屋一覧でない画面（トップ・詳細・旅程表の一覧・マイページ）には無く、下の空きも付かない（Issue #67）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    for (const path of ["/", "/izakayas/1", "/plans", "/profile"]) {
      await open(page, path, { locale: "ja" });
      await waitForHydration(page);
      await expect(ojiButton(page, "ja"), path).toHaveCount(0);
      expect(await ojiButtonSpace(page), path).toBe("");
    }
  });

  test("ナビで居酒屋一覧から別の画面へ移るとボタンと下の空きが消え、一覧へ戻ると出る（Issue #67）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    await expect(ojiButton(page, "ja")).toBeVisible();
    await mainNav(page, "ja").getByRole("link", { name: NAV_TEXTS.ja.plans, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/plans");
    await expect(ojiButton(page, "ja")).toHaveCount(0);
    expect(await ojiButtonSpace(page)).toBe("");
    await mainNav(page, "ja").getByRole("link", { name: NAV_TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await expect(ojiButton(page, "ja")).toBeVisible();
    expect(await ojiButtonSpace(page)).toBe("calc(72px + 1rem)");
  });

  test("404 と 500 のエラーページには無い（ログイン中）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    for (const path of ["/no-such-page", "/__e2e/server-error"]) {
      await open(page, path, { locale: "ja" });
      await waitForHydration(page);
      await expect(page.locator("html[data-hydrated]")).toHaveCount(1);
      await expect(ojiButton(page, "ja"), path).toHaveCount(0);
    }
  });

  test("/login には無い", async ({ page }) => {
    await open(page, "/login", { locale: "ja" });
    await waitForHydration(page);
    await expect(ojiButton(page, "ja")).toHaveCount(0);
  });

  test.describe("JavaScript を止めた画面", () => {
    test.use({ javaScriptEnabled: false });

    test("ボタンは無い", async ({ page }) => {
      for (const path of ["/", "/izakayas"]) {
        await open(page, path, { locale: "ja" });
        await expect(ojiButton(page, "ja"), path).toHaveCount(0);
      }
    });
  });
});

test.describe("相談の流れ（場面 2〜5、FR-002〜FR-004）", () => {
  test("押すとシートが開き、フォーカスが中に移り、後ろを押せない。あいさつと1問目と「1/3」", async ({ page }, testInfo) => {
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, "ja", "/izakayas");
    const sheet = await openOjiSheet(page, "ja");
    await expect(sheet.getByText(OJI_STUB.ja.greeting, { exact: true })).toBeVisible();
    await expect(sheet.getByText("1/3", { exact: true })).toBeVisible();
    for (const choice of OJI_STUB.ja.choices[0]) await expect(sheet.getByRole("button", { name: choice, exact: true })).toBeVisible();
    // フォーカスはシートの中
    expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    // 後ろの画面は読み上げからも外れ（aria-hidden）、押せない
    await expect(page.getByRole("main")).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).toBe("none");
    // Esc で閉じると、フォーカスはボタンに戻る
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(ojiButton(page, "ja")).toBeFocused();
    expect(geminiRequests()).toBe(0);
  });

  test("3問に答えると、考え中の表示（role=status）が出て、おすすめの店（載せている店の 1・2）と理由が出る。前の質問と答えは上に残る", async ({ page }, testInfo) => {
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");

    const firstQuestion = await ojiQuestionText(sheet);
    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][0]!);
    await expectOjiQuestion(sheet, 2);
    await expect(sheet.getByText("2/3", { exact: true })).toBeVisible();
    // 前の質問と答えは上に小さく残る（押せない文字として）
    await expect(sheet.getByText(firstQuestion, { exact: true })).toBeVisible();
    await expect(sheet.getByRole("button", { name: OJI_STUB.ja.choices[0][0]!, exact: true })).toHaveCount(0);

    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[1][1]!);
    await expectOjiQuestion(sheet, 3);
    await expect(sheet.getByText("3/3", { exact: true })).toBeVisible();

    await delayAnswers(page, 800);
    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[2][0]!);
    // シートの下の考え中の欄（おすすめの「ほかの店も」の下にも role=status があるので、目印で選ぶ。F11 US6）
    const status = sheet.getByRole("status").and(sheet.locator("[data-oji-thinking]"));
    await expect(status).toHaveText(ojiThinkingPattern("ja"));

    await expect(sheet.getByRole("heading", { name: OJI_TEXTS.ja.recommended, exact: true })).toBeVisible();
    await expect(sheet.getByText(OJI_STUB.ja.intro, { exact: true })).toBeVisible();
    expect(await readOjiRecommendations(sheet)).toEqual([
      { name: nameOf(1), reason: OJI_STUB.ja.reasons[0] },
      { name: nameOf(2), reason: OJI_STUB.ja.reasons[1] },
    ]);
    await expect(status).toHaveText("");
    expect(geminiRequests()).toBe(0);
  });

  test("Gemini が失敗すると、シートの中に失敗の1文が出る（ページは止まらない）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");
    await chooseOjiAnswer(sheet, "失敗する");
    await expect(sheet.getByText(OJI_TEXTS.ja.failed, { exact: true })).toBeVisible();
    await sheet.getByRole("button", { name: OJI_TEXTS.ja.close, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("main")).toBeVisible();
  });
});

test.describe("英語（場面 6、FR-005）", () => {
  test("?locale=en で、決まった文言とおぢの文が英語", async ({ page }, testInfo) => {
    const locale: Locale = "en";
    const geminiRequests = countGeminiRequests(page);
    await loginAsNewPerson(page, testInfo, locale);
    const button = ojiButton(page, locale);
    await expect(button).toBeVisible();
    const sheet = await openOjiSheet(page, locale);
    await expect(sheet.getByText(OJI_STUB.en.greeting, { exact: true })).toBeVisible();
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[0][1]!);
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[1][0]!);
    await chooseOjiAnswer(sheet, OJI_STUB.en.choices[2][1]!);
    await expect(sheet.getByRole("heading", { name: OJI_TEXTS.en.recommended, exact: true })).toBeVisible();
    expect(await readOjiRecommendations(sheet)).toEqual([
      { name: nameOf(1), reason: OJI_STUB.en.reasons[0] },
      { name: nameOf(2), reason: OJI_STUB.en.reasons[1] },
    ]);
    await expect(sheet.getByRole("button", { name: OJI_TEXTS.en.close, exact: true })).toBeVisible();
    expect(geminiRequests()).toBe(0);
  });
});

// ---- US2: おすすめから詳細と旅程表へ（場面 1〜4、FR-009〜FR-011、contracts/http.md の 4） ---------------------------------

/** F5 の文言（旅程表の選ぶ欄・追加・知らせ・欄の下の理由）。今ある辞書の訳語のまま（izakayas.index.*・flash.messages.*） */
const F5_TEXTS: Record<Locale, { selectPlan: string; add: string; added: string; planRequired: string; logout: string }> = {
  ja: { selectPlan: "旅程表を選択", add: "追加", added: "旅程表に追加しました。", planRequired: "追加する旅程表を選んでください。", logout: "ログアウト" },
  en: { selectPlan: "Select Itinerary", add: "Add", added: "Added to the itinerary.", planRequired: "Choose an itinerary to add to.", logout: "Logout" },
};

/** シートの中の、旅程表を選ぶ欄（1つだけ）と、店ごとの「追加」（読み上げの名前は「追加 + 店名」） */
const sheetSelect = (sheet: Locator, locale: Locale) => sheet.getByRole("combobox", { name: F5_TEXTS[locale].selectPlan, exact: true });
const sheetAdd = (sheet: Locator, locale: Locale, shopName: string) =>
  sheet.getByRole("button", { name: `${F5_TEXTS[locale].add} ${shopName}`, exact: true });

/** 旅程表の詳細の店の見出し（並べた順） */
async function planItemNames(page: Page): Promise<string[]> {
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  return (await main.getByRole("article").getByRole("heading", { level: 2 }).allTextContents()).map((text) => text.trim());
}

test.describe("おすすめから詳細と旅程表へ（US2、FR-009〜FR-011）", () => {
  test("「詳細を見る」で、シートが閉じて、その店の詳細（今の言語のまま）へ移る（場面 1、FR-010）", async ({ page }, testInfo) => {
    const locale: Locale = "en";
    await loginAsNewPerson(page, testInfo, locale);
    const sheet = await consultUntilRecommended(page, locale);
    const card = sheet.getByRole("article", { name: nameOf(1), exact: true });
    await card.getByRole("link", { name: `${OJI_TEXTS[locale].showDetail} ${nameOf(1)}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/izakayas/1\\?locale=${locale}$`));
    await expect(ojiSheet(page, locale)).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(nameOf(1));
  });

  test("旅程表がある人: シートの欄で旅程表を選んで店の「追加」を押すと、シートは開いたままで、欄の下に F5 の知らせと「旅程表を見る」が出る。旅程表の最後にその店がある（場面 2、FR-011。F14 で移らない形に）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const planId = await createPlan(page, locale, "合成のおぢの旅程表");
    await open(page, "/izakayas", { locale });
    const sheet = await consultUntilRecommended(page, locale);

    // 選ぶ欄はシートの中に1つ。最初は「旅程表を選択」、続けて自分の旅程表
    await expect(sheetSelect(sheet, locale)).toHaveCount(1);
    await expect(sheetSelect(sheet, locale)).toHaveValue("");
    await sheetSelect(sheet, locale).selectOption({ label: "合成のおぢの旅程表" });
    const url = page.url();
    const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.startsWith("/izakaya_plans"));
    await sheetAdd(sheet, locale, nameOf(2)).click();
    await posted;

    // F14（specs/014-in-page-actions の US1 の 3、research.md R-08）: 移らず、シートも結果も選んだ旅程表もそのまま。知らせはシートの中の欄の下
    expect(page.url()).toBe(url);
    await expect(ojiSheet(page, locale)).toHaveCount(1);
    await expect(sheetSelect(sheet, locale)).toHaveValue(String(planId));
    await expect(sheetAdd(sheet, locale, nameOf(2))).toBeVisible();
    const inline = sheet.getByTestId("inline-action-notice");
    await expect(inline.getByRole("status")).toContainText(F5_TEXTS[locale].added);
    await expect(inline.getByRole("link", { name: "旅程表を見る", exact: true })).toHaveAttribute("href", `/plans/${planId}?locale=${locale}`);
    // 帯（シートに隠れる）には出さない
    await expect(page.getByTestId("action-notice")).toHaveCount(0);
    await inline.getByRole("link", { name: "旅程表を見る", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/plans/${planId}\\?locale=${locale}$`));
    expect(await planItemNames(page)).toEqual([nameOf(2)]);
  });

  test("旅程表を選ばずに「追加」を押すと、送らずに、シートの欄の下に理由が出る（場面 2、F7 の欄の下の理由）", async ({ page }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    const planId = await createPlan(page, locale, "合成の選ばないおぢの旅程表");
    await open(page, "/izakayas", { locale });
    let posted = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname.startsWith("/izakaya_plans")) posted += 1;
    });
    const sheet = await consultUntilRecommended(page, locale);

    await sheetAdd(sheet, locale, nameOf(1)).click();
    const select = sheetSelect(sheet, locale);
    await expect(select).toHaveAttribute("aria-invalid", "true");
    const reasonId = ((await select.getAttribute("aria-describedby")) ?? "").split(" ")[0]!;
    await expect(sheet.locator(`[id="${reasonId}"]`)).toHaveText(F5_TEXTS[locale].planRequired);
    await expect(select).toBeFocused();
    // シートは開いたまま、画面も移らない
    await expect(ojiSheet(page, locale)).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("locale") === locale);
    expect(posted).toBe(0);

    await page.goto(`/plans/${planId}?locale=${locale}`);
    expect(await planItemNames(page)).toEqual([]);
  });

  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 旅程表が無い人には、選ぶ欄と「追加」の代わりに、旅程表を作る画面（/plans/new）への案内が出る（場面 3）`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await consultUntilRecommended(page, locale);
      await expect(sheet.getByText(OJI_TEXTS[locale].noPlans, { exact: true })).toBeVisible();
      await expect(sheet.getByRole("link", { name: OJI_TEXTS[locale].createPlan, exact: true })).toHaveAttribute("href", `/plans/new?locale=${locale}`);
      await expect(sheet.getByRole("combobox")).toHaveCount(0);
      await expect(sheet.getByRole("button", { name: new RegExp(`^${F5_TEXTS[locale].add} `) })).toHaveCount(0);
    });
  }

  test("おすすめの中に、写真の部品（Places UI Kit）と地図が無い（FR-009）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    await createPlan(page, "ja", "合成のおぢの旅程表");
    await open(page, "/izakayas", { locale: "ja" });
    const sheet = await consultUntilRecommended(page, "ja");
    expect(await readOjiRecommendations(sheet)).toHaveLength(2);
    expect(await sheet.evaluate((element) => [...element.querySelectorAll("*")].filter((el) => el.tagName.toLowerCase().startsWith("gmp-")).length)).toBe(0);
    await expect(sheet.locator("iframe")).toHaveCount(0);
    // 絵は見出しのおぢだけ（店の写真は無い）
    await expect(sheet.getByRole("article").locator("img")).toHaveCount(0);
  });

  test("おすすめを出した後に、別のタブでログアウトしてから「追加」を押すと、画面を移らず、シートの中の欄の下にログインが切れた知らせとログインのリンク（場面 4。F14）", async ({ page, context }, testInfo) => {
    const locale: Locale = "ja";
    await loginAsNewPerson(page, testInfo, locale);
    await createPlan(page, locale, "合成のおぢの旅程表");
    await open(page, "/izakayas", { locale });
    const sheet = await consultUntilRecommended(page, locale);

    // 別のタブ（同じ Cookie）で、マイページの最後のボタンからログアウトする
    const other = await context.newPage();
    await other.goto(`/profile?locale=${locale}`);
    await waitForHydration(other);
    await other.getByRole("main").getByRole("button", { name: F5_TEXTS[locale].logout, exact: true }).click();
    await expect(other).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
    await other.close();

    await sheetSelect(sheet, locale).selectOption({ label: "合成のおぢの旅程表" });
    const url = new URL(page.url());
    await sheetAdd(sheet, locale, nameOf(1)).click();
    // F14（specs/014-in-page-actions の US4、research.md R-08）: 移らず、シートも開いたまま。知らせはシートの中の欄の下（帯はシートに隠れるため）
    const inline = sheet.getByTestId("inline-action-notice");
    await expect(inline.getByRole("alert")).toContainText(ACTION_NOTICE_TEXTS[locale].sessionExpired);
    await expect(inline.getByRole("link", { name: ACTION_NOTICE_TEXTS[locale].login, exact: true })).toHaveAttribute(
      "href",
      `/login?locale=${locale}&return_to=${encodeURIComponent(url.pathname + url.search)}`,
    );
    expect(page.url()).toBe(url.href);
    await expect(ojiSheet(page, locale)).toHaveCount(1);
  });
});

// ---- US3: 相談は一時的なやりとり（場面 1〜3、FR-012・FR-013、data-model.md の 5） ---------------------------------------------

/** 新しい相談の始め（あいさつと1問目と「1/3」。前の質問と答えは残っていない）が出ていることを確かめる */
async function expectFreshConsultation(sheet: Locator, locale: Locale): Promise<void> {
  await expect(sheet.getByText(OJI_STUB[locale].greeting, { exact: true })).toBeVisible();
  await expectOjiQuestion(sheet, 1);
  await expect(sheet.getByText("1/3", { exact: true })).toBeVisible();
  await expect(sheet.getByText("2/3", { exact: true })).toHaveCount(0);
  // 前の質問と答え（上に残る一覧）は無い
  await expect(sheet.getByRole("listitem")).toHaveCount(0);
  await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toHaveCount(0);
}

/** requestId がどれも UUID の形で、重なっていない */
function expectDistinctRequestIds(ids: string[], count: number): void {
  expect(ids).toHaveLength(count);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  expect(new Set(ids).size).toBe(count);
}

/** シートを開いている間、後ろの画面は読み上げから外れて押せない（<header> も aria-hidden になり、役割では探せないので要素で探す）。
 *  画面の部品のクリックの出来事だけを送る（リンクの移動は React Router が受ける） */
async function clickBehindSheet(link: Locator): Promise<void> {
  await link.dispatchEvent("click", { button: 0 });
}

const CLOSE_WAYS: readonly { way: OjiCloseWay; label: string }[] = [
  { way: "button", label: "閉じるボタン" },
  { way: "escape", label: "Esc" },
  { way: "backdrop", label: "背景" },
];

test.describe("閉じたら消える（US3 の場面 1・2、FR-012）", () => {
  for (const { way, label } of CLOSE_WAYS) {
    test(`相談の途中に${label}で閉じると、フォーカスがボタンに戻り、開き直すとあいさつと1問目から（新しい requestId）`, async ({ page }, testInfo) => {
      const startIds = recordOjiStartRequests(page);
      await loginAsNewPerson(page, testInfo, "ja");
      const sheet = await openOjiSheet(page, "ja");
      await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][1]!);
      await expectOjiQuestion(sheet, 2);

      await closeOjiSheet(page, sheet, way, "ja");
      await expect(ojiButton(page, "ja")).toBeFocused();

      const reopened = await openOjiSheet(page, "ja");
      await expectFreshConsultation(reopened, "ja");
      expectDistinctRequestIds(startIds(), 2);
    });

    test(`おすすめの後に${label}で閉じると、フォーカスがボタンに戻り、開き直すとあいさつと1問目から（新しい requestId）`, async ({ page }, testInfo) => {
      const startIds = recordOjiStartRequests(page);
      await loginAsNewPerson(page, testInfo, "ja");
      const sheet = await consultUntilRecommended(page, "ja");

      await closeOjiSheet(page, sheet, way, "ja");
      await expect(ojiButton(page, "ja")).toBeFocused();

      const reopened = await openOjiSheet(page, "ja");
      await expectFreshConsultation(reopened, "ja");
      expect(await readOjiRecommendations(reopened)).toEqual([]);
      expectDistinctRequestIds(startIds(), 2);
    });
  }
});

test.describe("「もう一度相談する」（US3 の場面 3、FR-013）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: おすすめの後に「もう一度相談する」を押すと、新しい相談（あいさつと1問目。新しい requestId）が始まる`, async ({ page }, testInfo) => {
      const startIds = recordOjiStartRequests(page);
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await consultUntilRecommended(page, locale);
      await sheet.getByRole("button", { name: OJI_TEXTS[locale].retry, exact: true }).click();
      await expectFreshConsultation(sheet, locale);
      await expect(sheet.getByRole("button", { name: OJI_TEXTS[locale].retry, exact: true })).toHaveCount(0);
      expectDistinctRequestIds(startIds(), 2);

      // 新しい相談も最後まで進められる
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[0][0]!);
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[1][0]!);
      await chooseOjiAnswer(sheet, OJI_STUB[locale].choices[2][0]!);
      await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toBeVisible();
      expect(startIds()).toHaveLength(2);
    });
  }

  test("「もう一度相談する」を続けて2回押しても、始める要求は1つ（送っている間は押せない）", async ({ page }, testInfo) => {
    const startIds = recordOjiStartRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await consultUntilRecommended(page, "ja");
    expect(startIds()).toHaveLength(1);

    const response = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/consultations" && r.request().method() === "POST");
    await sheet.getByRole("button", { name: OJI_TEXTS.ja.retry, exact: true }).dblclick();
    await response;
    await expectFreshConsultation(sheet, "ja");
    expectDistinctRequestIds(startIds(), 2);
  });
});

test.describe("二重押し（spec の Edge Cases）", () => {
  test("入口の「3問で選ぶ」を続けて2回押しても、始める要求は1つ（F25: おぢのボタンは入口を出すだけ）", async ({ page }, testInfo) => {
    const startIds = recordOjiStartRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    const entry = await openOjiEntry(page, "ja");
    expect(startIds()).toHaveLength(0);
    const response = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/consultations" && r.request().method() === "POST");
    await ojiEntryButton(entry, "ja", "pick").dblclick();
    await response;
    // 2回目の押下で要求が出るなら、1つ目の応答より前に出ている
    expectDistinctRequestIds(startIds(), 1);
  });
});

test.describe("開いたまま画面を移ると閉じる（FR-012）", () => {
  test("ナビで画面を移ると、シートが閉じている。開き直すと新しい相談", async ({ page }, testInfo) => {
    const startIds = recordOjiStartRequests(page);
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");
    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][0]!);
    await expectOjiQuestion(sheet, 2);

    const plansLink = page.locator("header").getByRole("link", { name: "旅程表", exact: true, includeHidden: true });
    await clickBehindSheet(plansLink);
    await expect(page).toHaveURL((url) => url.pathname === "/plans" && url.searchParams.get("locale") === "ja");
    await expect(ojiSheet(page, "ja")).toHaveCount(0);
    await expect(page.getByRole("main")).toBeVisible();

    // ボタンは居酒屋一覧にだけある（Issue #67）ので、一覧へ戻ってから開き直す
    await mainNav(page, "ja").getByRole("link", { name: NAV_TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    const reopened = await openOjiSheet(page, "ja");
    await expectFreshConsultation(reopened, "ja");
    expectDistinctRequestIds(startIds(), 2);
  });

  test("言語を切り替えると、シートが閉じている。開き直すと、切り替えた言語の新しい相談", async ({ page }, testInfo) => {
    const startIds = recordOjiStartRequests(page);
    await loginAsNewPerson(page, testInfo, "ja", "/izakayas");
    const sheet = await consultUntilRecommended(page, "ja");

    const enLink = page.locator("header").getByRole("link", { name: "EN", exact: true, includeHidden: true });
    await clickBehindSheet(enLink);
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas" && url.searchParams.get("locale") === "en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(sheet).toHaveCount(0);
    await expect(ojiSheet(page, "en")).toHaveCount(0);

    const reopened = await openOjiSheet(page, "en");
    await expectFreshConsultation(reopened, "en");
    expectDistinctRequestIds(startIds(), 2);
  });
});

// ---- US4: 回数の上限などでおぢを守る（場面 1〜4、FR-014・FR-015・FR-019、SC-004、contracts/http.md の 1） -------------------------

/** 別のタブ（同じ Cookie）で、マイページの最後のボタンからログアウトする */
async function logoutInAnotherTab(page: Page, locale: Locale): Promise<void> {
  const other = await page.context().newPage();
  await other.goto(`/profile?locale=${locale}`);
  await waitForHydration(other);
  await other.getByRole("main").getByRole("button", { name: NAV_TEXTS[locale].logout, exact: true }).click();
  await expect(other).toHaveURL((url) => url.pathname === "/" && url.searchParams.get("locale") === locale);
  await other.close();
}

/** シートの中のログインの案内（文と、真ん中の「ログイン画面に進む」のリンク。Issue #67）。リンクの戻り先は今の画面 */
async function expectLoginGuide(sheet: Locator, locale: Locale, returnTo: string): Promise<Locator> {
  await expect(sheet.getByText(OJI_TEXTS[locale].loginRequired, { exact: true })).toBeVisible();
  const link = sheet.getByRole("link", { name: OJI_TEXTS[locale].login, exact: true });
  await expect(link).toHaveAttribute("href", `/login?locale=${locale}&return_to=${encodeURIComponent(returnTo)}`);
  // 選択肢・おすすめ・「もう一度相談する」は無い
  await expect(ojiQuestionBox(sheet)).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: OJI_TEXTS[locale].retry, exact: true })).toHaveCount(0);
  return link;
}

test.describe("ログインしていない人（US4、FR-014）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: ボタンを押すと、シートにログインの案内が出て、口への要求が出ない。リンクからログインすると元の画面へ戻る`, async ({ page }, testInfo) => {
      const ojiRequests = countOjiRequests(page);
      await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のおぢの相談者" });
      await open(page, "/izakayas", { locale });
      await waitForHydration(page);
      // 一覧の URL には、動き出した後に種が書き込まれる（F13）。戻り先は書き込みの後の URL
      await waitForSeedWritten(page);
      const listUrl = `/izakayas?locale=${locale}&random=${E2E_LIST_SEED}`;

      await ojiButton(page, locale).click();
      const sheet = ojiSheet(page, locale);
      await expect(sheet).toBeVisible();
      const link = await expectLoginGuide(sheet, locale, listUrl);
      expect(ojiRequests()).toBe(0);

      // リンクからログインすると、元の画面（居酒屋一覧。同じ種）へ戻り、相談できる
      await link.click();
      await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("return_to") === listUrl);
      await waitForHydration(page);
      await loginPageButton(page, locale).click();
      await expect(navMypageLink(page, locale)).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname + url.search === listUrl);
      expect(ojiRequests()).toBe(0);
      await openOjiSheet(page, locale);
    });
  }

  test("相談の途中に、別のタブでログアウトしてから答えると、シートがログインの案内に替わる（contracts/http.md の 1 の 401）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openOjiSheet(page, "ja");
    await logoutInAnotherTab(page, "ja");

    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/answers" && r.request().method() === "POST");
    await chooseOjiAnswer(sheet, OJI_STUB.ja.choices[0][0]!);
    expect((await answered).status()).toBe(401);
    await expectLoginGuide(sheet, "ja", `/izakayas?locale=ja&random=${E2E_LIST_SEED}`);
    await expect(sheet.getByRole("alert")).toHaveCount(0);
  });
});

test.describe("1人1日の上限（US4 の場面 1、FR-015、data-model.md の 6）", () => {
  // 1人1日の上限は F11 で 20 → 10 に下げた（specs/011-oji-variety の FR-021a、tasks.md T020a）
  test("10 回始めた人がボタンを押すと、上限の知らせといつからまた使えるか（日本時間）が出て、「もう一度相談する」が無い", async ({ page }, testInfo) => {
    const geminiRequests = countGeminiRequests(page);
    // 上限の確かめだけに使う合成の新しい人
    await loginAsNewPerson(page, testInfo, "ja");
    for (let i = 0; i < 10; i += 1) {
      const { status } = await postOji(page, "/oji/consultations", { requestId: crypto.randomUUID(), locale: "ja" });
      expect(status, `${i + 1} 回目`).toBe(200);
    }

    const limited = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/consultations" && r.request().method() === "POST");
    // F25: 入口の「3問で選ぶ」で始める（開いただけでは口を呼ばない）
    const entry = await openOjiEntry(page, "ja");
    await chooseOjiPickEntry(entry, "ja");
    const response = await limited;
    expect(response.status()).toBe(429);
    const body = (await response.json()) as { error?: unknown; scope?: unknown; retryAt?: unknown };
    expect(body).toMatchObject({ error: "limited", scope: "user" });
    expect(typeof body.retryAt).toBe("string");

    const sheet = ojiSheet(page, "ja");
    const alert = sheet.getByRole("alert");
    await expect(alert).toContainText(OJI_TEXTS.ja.limitedUser);
    await expect(alert).toContainText(ojiRetryAtText(body.retryAt as string, "ja"));
    await expect(sheet.getByRole("button", { name: OJI_TEXTS.ja.retry, exact: true })).toHaveCount(0);
    await expect(ojiQuestionBox(sheet)).toHaveCount(0);

    // シートを閉じれば、ナビと後ろの画面が使える
    await sheet.getByRole("button", { name: OJI_TEXTS.ja.close, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await mainNav(page, "ja").getByRole("link", { name: NAV_TEXTS.ja.search, exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    await expect(page.getByRole("main")).toBeVisible();
    expect(geminiRequests()).toBe(0);
  });
});

test.describe("Gemini の失敗・時間切れ・形の崩れ（US4 の場面 3、FR-019、SC-004）", () => {
  const CASES = [
    { choice: "失敗する", text: OJI_TEXTS.ja.failed, label: "失敗" },
    { choice: "遅れる", text: OJI_TEXTS.ja.timeout, label: "時間切れ" },
    { choice: "形が崩れる", text: OJI_TEXTS.ja.failed, label: "失敗" },
  ] as const;

  for (const { choice, text, label } of CASES) {
    test(`1問目で「${choice}」を選ぶと、${label}の知らせと「もう一度相談する」が出る。押すと新しい相談、閉じればナビと後ろの画面が使える`, async ({ page }, testInfo) => {
      const startIds = recordOjiStartRequests(page);
      await loginAsNewPerson(page, testInfo, "ja");
      const sheet = await openOjiSheet(page, "ja");
      await chooseOjiAnswer(sheet, choice);

      await expect(sheet.getByRole("alert")).toHaveText(text);
      const retry = sheet.getByRole("button", { name: OJI_TEXTS.ja.retry, exact: true });
      await expect(retry).toBeVisible();

      // 「もう一度相談する」で、新しい相談（新しい requestId）が始まる（FR-013）
      await retry.click();
      await expectFreshConsultation(sheet, "ja");
      await expect(sheet.getByRole("alert")).toHaveCount(0);
      expectDistinctRequestIds(startIds(), 2);

      await sheet.getByRole("button", { name: OJI_TEXTS.ja.close, exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await mainNav(page, "ja").getByRole("link", { name: NAV_TEXTS.ja.plans, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/plans");
      await expect(page.getByRole("main")).toBeVisible();
    });
  }

  test("英語の画面でも、失敗の知らせが英語で出る", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "en");
    const sheet = await openOjiSheet(page, "en");
    await chooseOjiAnswer(sheet, "Delay");
    await expect(sheet.getByRole("alert")).toHaveText(OJI_TEXTS.en.timeout);
    await expect(sheet.getByRole("button", { name: OJI_TEXTS.en.retry, exact: true })).toBeVisible();
  });
});

test.describe("選択肢に無い答え（US4 の場面 4、FR-017a）", () => {
  test("受けた選択肢の数を超える choice を送ると 400 rejected、その後の答えは 409", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const start = await postOji(page, "/oji/consultations", { requestId: crypto.randomUUID(), locale: "ja" });
    expect(start.status).toBe(200);
    const consultationId = start.json.consultationId as number;
    // 1問目の選択肢の並びは、相談の始めに選ぶもので変わる（試しの答えでない、ふつうの答えの番号を探す）
    const firstChoice = (start.json.choices as string[]).indexOf(OJI_STUB.ja.choices[0][0]!);
    expect(firstChoice).toBeGreaterThanOrEqual(0);

    const second = await postOji(page, "/oji/answers", { consultationId, turn: 1, choice: firstChoice });
    expect(second.status).toBe(200);
    expect(second.json).toMatchObject({ ok: true, kind: "question", turn: 2 });
    // 2問目の選択肢の数は、相談の始めに選ぶもので変わる（受けた数を使う）。本文の choice は 0〜4 なので、受けた数が 4 以下のときだけ
    // 「選択肢に無い番号」を送れる（E2E の決まった組では、2問目は3個とおまかせの4個）
    const choices = second.json.choices as string[];
    expect(choices.length).toBeGreaterThanOrEqual(2);
    expect(choices.length).toBeLessThanOrEqual(4);

    // 受けた数（choices.length）の番号は選択肢に無い
    const rejected = await postOji(page, "/oji/answers", { consultationId, turn: 2, choice: choices.length });
    expect(rejected).toEqual({ status: 400, json: { ok: false, error: "rejected" } });

    const after = await postOji(page, "/oji/answers", { consultationId, turn: 2, choice: 0 });
    expect(after).toEqual({ status: 409, json: { ok: false, error: "conflict" } });
  });
});

// ---- 画面の確かめ（SC-007、contracts/screens.md の 3、tasks.md T038） ------------------------------------------------
// - 4つの組（スマホ 390×844・パソコン 1280×800 × 日本語・英語）で流す。F9 から暗い配色だけなので、配色では分けない（open の既定のまま）
// - ボタンは右下に固定なので、スクロールの途中では、どの内容もいつかはボタンの下を通る。確かめるのは「内容を画面のまんなかへ動かせば、
//   ボタンに隠れない」こと: 対象の下の端を画面のまんなかへスクロールし（ページの終わりではそれ以上動かないので、最後の内容はそこで測る）、
//   ボタンの矩形と重ならないことを見る。下のナビはどちらも固定なので、そのまま比べる
// - Google の帰属は、写真の部品（Places UI Kit）と地図の下の端に出る。偽の Google の帰属の要素は大きさが無いので、写真の枠と地図の箱の
//   下の端の帯（ATTRIBUTION_STRIP）を帰属の場所として比べる（本物の帰属は staging で見る。quickstart.md の 8）
// - 色のコントラストは、シートを開いた状態で、シート（dialog）の中を axe の color-contrast で見る（e2e/contrast.spec.ts の作りに倣う。
//   シートの外は後ろを暗くした幕の下で、読む対象ではない）。ボタン自体は絵と読み上げ用の名前だけで、見える文字が無い
// - フォーカスの輪は、F9 の2色の輪（シアン〈--ring〉の 2px の outline と、地の色〈--background〉の 2px の隙間の box-shadow。e2e/top.spec.ts と同じ測り方）

type Rect = { x: number; y: number; width: number; height: number };

const SC007_DEVICES = [
  { name: "phone", viewport: { width: 390, height: 844 } },
  // タブレットの縦（下のナビの境目を 1024px に上げたので、768〜1023px も下のナビの上にボタンが来る。2026-12-24）
  { name: "tablet", viewport: { width: 820, height: 1180 } },
  { name: "desktop", viewport: { width: 1280, height: 800 } },
] as const;

/** 帰属が出る、写真の枠と地図の箱の下の端の帯の高さ（px） */
const ATTRIBUTION_STRIP = 24;

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function describeRect(rect: Rect): string {
  return `x=${Math.round(rect.x)} y=${Math.round(rect.y)} w=${Math.round(rect.width)} h=${Math.round(rect.height)}`;
}

/** ボタンの矩形（画面の中に全部が入っていることも確かめる） */
async function ojiButtonRect(page: Page, locale: Locale): Promise<Rect> {
  const button = ojiButton(page, locale);
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  expect(box).not.toBeNull();
  const viewport = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  return box!;
}

/** 要素の下の端を画面のまんなかへスクロールする（ページの終わりでは止まる）。動きは待たずに置く */
async function scrollBottomToMiddle(page: Page, target: Locator): Promise<void> {
  await target.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    window.scrollBy({ top: rect.bottom - window.innerHeight / 2, behavior: "instant" });
  });
  await waitForAnimations(page);
}

/**
 * 対象のそれぞれを画面のまんなかへ動かし、測る部分（strip なら下の端の帯、無ければ全体）がボタンと重ならないことを確かめる。
 * 測る部分が画面に入っていることも確かめる（スクロールの後に画面の外なら、確かめにならないため）
 */
async function expectNotHiddenByOji(page: Page, locale: Locale, targets: Locator, what: string, options: { strip?: number } = {}): Promise<void> {
  const count = await targets.count();
  expect(count, `${what} が無い`).toBeGreaterThan(0);
  const viewport = page.viewportSize()!;
  for (let i = 0; i < count; i++) {
    const target = targets.nth(i);
    await scrollBottomToMiddle(page, target);
    const box = await target.boundingBox();
    expect(box, `${what} ${i}`).not.toBeNull();
    const part: Rect =
      options.strip === undefined
        ? box!
        : { x: box!.x, y: box!.y + box!.height - Math.min(options.strip, box!.height), width: box!.width, height: Math.min(options.strip, box!.height) };
    expect(part.y + part.height, `${what} ${i} が画面の下の外`).toBeLessThanOrEqual(viewport.height);
    expect(part.y, `${what} ${i} が画面の上の外`).toBeGreaterThanOrEqual(0);
    const button = await ojiButtonRect(page, locale);
    expect(overlaps(part, button), `${what} ${i}（${describeRect(part)}）がボタン（${describeRect(button)}）と重なる`).toBe(false);
  }
}

/** 下のナビとボタンが重ならない（どちらも固定。ページの先頭と終わりで見る） */
async function expectNavNotHidden(page: Page, locale: Locale): Promise<void> {
  for (const top of [0, Number.MAX_SAFE_INTEGER]) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);
    await waitForAnimations(page);
    const nav = await mainNav(page, locale).boundingBox();
    expect(nav).not.toBeNull();
    const button = await ojiButtonRect(page, locale);
    expect(overlaps(nav!, button), `ナビ（${describeRect(nav!)}）がボタン（${describeRect(button)}）と重なる`).toBe(false);
  }
}

/** 写真の枠（Places UI Kit の部品の場所）。帰属は枠の下の端に出る。操作（リンク・ボタン）は、見えているものだけを数える（:visible） */
const photoFrames = (page: Page) => page.getByRole("main").getByTestId("place-photo");

/** シート（dialog）の中の色のコントラストの違反が 0（e2e/contrast.spec.ts の expectNoContrastViolations と同じ形。範囲をシートに絞る） */
async function expectNoSheetContrastViolations(page: Page): Promise<void> {
  await waitForAnimations(page);
  const results = await new AxeBuilder({ page }).include('[role="dialog"]').withRules(["color-contrast"]).analyze();
  const summary = results.violations.flatMap((violation) => violation.nodes.map((node) => `${node.target.join(" ")}: ${node.failureSummary ?? ""}`));
  expect(summary).toEqual([]);
}

for (const device of SC007_DEVICES) {
  for (const locale of ["ja", "en"] as const) {
    test.describe(`画面の確かめ（SC-007）: ${device.name} ${locale}`, () => {
      test.use({ viewport: device.viewport });

      test("居酒屋一覧: ボタンが下のナビ・「次の10件を表示」・写真の部品の帰属を隠さない", async ({ page }) => {
        await openF8State(page, "more", { locale, colorScheme: "dark" });
        await expectNavNotHidden(page, locale);
        await expectNotHiddenByOji(page, locale, page.getByTestId("izakaya-list-more"), "「次の10件を表示」");
        await expectNotHiddenByOji(page, locale, photoFrames(page), "写真の部品の帰属", { strip: ATTRIBUTION_STRIP });
      });

      test("居酒屋一覧（地図を開いた状態）: ボタンが地図の帰属と写真の部品の帰属を隠さない", async ({ page }, testInfo) => {
        await openF4State(page, "list-map", { locale, colorScheme: "dark", googleSub: uniqueGoogleSub(testInfo) });
        await expectNavNotHidden(page, locale);
        await expectNotHiddenByOji(page, locale, page.getByTestId("map"), "地図の帰属", { strip: ATTRIBUTION_STRIP });
        await expectNotHiddenByOji(page, locale, photoFrames(page), "写真の部品の帰属", { strip: ATTRIBUTION_STRIP });
      });

      test("シートの中の色のコントラスト（axe）: 1問目・失敗・おすすめ（旅程表の欄つき）・ログインの案内で違反が 0", async ({ page }, testInfo) => {
        // ログインの案内（未ログイン）。URL への種の書き込みを待ってから開く（書き込みでシートが閉じないように。F13）
        await open(page, "/izakayas", { locale });
        await waitForHydration(page);
        await waitForSeedWritten(page);
        await ojiButton(page, locale).click();
        const guide = ojiSheet(page, locale);
        await expect(guide.getByText(OJI_TEXTS[locale].loginRequired, { exact: true })).toBeVisible();
        await expectNoSheetContrastViolations(page);
        await closeOjiSheet(page, guide, "button", locale);

        // 1問目と失敗（新しい人）
        await loginAsNewPerson(page, testInfo, locale, "/izakayas");
        const first = await openOjiSheet(page, locale);
        await expectNoSheetContrastViolations(page);
        await chooseOjiAnswer(first, OJI_STUB[locale].choices[0][2]!);
        await expect(first.getByText(OJI_TEXTS[locale].failed, { exact: true })).toBeVisible();
        await expectNoSheetContrastViolations(page);
        await closeOjiSheet(page, first, "button", locale);

        // おすすめ（旅程表を選ぶ欄が出るよう、旅程表を1つ作ってから）
        await createPlan(page, locale, "合成のおぢの確かめの旅程表");
        await open(page, "/izakayas", { locale });
        await waitForHydration(page);
        await consultUntilRecommended(page, locale);
        await expectNoSheetContrastViolations(page);
      });

      test("ボタンのフォーカスの輪が、F9 の2色の輪", async ({ page }) => {
        // ボタンは居酒屋一覧にだけある（Issue #67）。種の書き込みを待ってから Tab で進む
        await open(page, "/izakayas", { locale });
        await waitForHydration(page);
        await waitForSeedWritten(page);
        const button = ojiButton(page, locale);
        await expect(button).toBeVisible();
        // Tab でボタンまで進む（ボタンは root の App の最後。ヘッダー・本文・ナビの後。一覧は店のカードの分だけ多い）
        for (let i = 0; i < 300 && !(await button.evaluate((el) => el === document.activeElement)); i++) {
          await page.keyboard.press("Tab");
        }
        await expect(button).toBeFocused();
        await waitForAnimations(page);
        const ring = await button.evaluate((el) => {
          const style = getComputedStyle(el);
          // 比べる色を、同じ変数を使った要素から読む（ブラウザの色の表し方に合わせるため）
          const probe = document.createElement("span");
          document.body.append(probe);
          probe.style.color = "var(--ring)";
          const ringColor = getComputedStyle(probe).color;
          probe.style.color = "var(--background)";
          const gapColor = getComputedStyle(probe).color;
          probe.remove();
          return {
            focusVisible: el.matches(":focus-visible"),
            style: style.outlineStyle,
            width: style.outlineWidth,
            offset: style.outlineOffset,
            color: style.outlineColor,
            shadow: style.boxShadow,
            ringColor,
            gapColor,
          };
        });
        expect(ring.focusVisible, JSON.stringify(ring)).toBe(true);
        expect(ring.style, JSON.stringify(ring)).toBe("solid");
        expect(ring.width, JSON.stringify(ring)).toBe("2px");
        expect(ring.offset, JSON.stringify(ring)).toBe("2px");
        expect(ring.color, JSON.stringify(ring)).toBe(ring.ringColor);
        // 隙間（outline-offset の 2px）を地の色で塗る広がり 2px の box-shadow
        expect(ring.shadow, JSON.stringify(ring)).toContain(`${ring.gapColor} 0px 0px 0px 2px`);
      });
    });
  }
}
