// ホーム画面に追加の導線（specs/021-pwa-install の US1・FR-006〜FR-011、research.md R-03〜R-05・R-07、tasks.md T006）。
// - マイページの一番下（サイトの情報へのリンクの上）に「ホーム画面に追加」の1行を出す（C-046）。
//   トップには出さない（はじめは入口のカードの下にも出していたが、2026-12-25 Nao の「pwaの案内はマイページにもうあるので外す」で外した）
// - iPhone の Safari の UA では、押すとページメニュー（アドレス欄の左）の「共有」からの手順のシート。閉じるとボタンにフォーカスが戻る（ja・en）
// - iPhone の Chrome の UA（CriOS）では、アドレスバーの右の共有ボタンからの手順のシート
// - Android の UA で確認を出せないときは、メニュー（︙）の「インストールしてショートカットを作成」からの手順のシート
// - 手順は iOS 27 と今の Chrome の画面に合わせ、図を添える（2026-12-28 Nao「実装に進む」。案C）。図は読み上げない（文だけで手順が伝わる）
// - Safari・Chrome でないブラウザ（iPhone の Firefox、Android の Samsung Internet など）には、図の無い、どのブラウザにも合う言い方の手順（PR #131 のレビュー）
// - 偽の beforeinstallprompt では、押すとその prompt が1回呼ばれ、appinstalled で行が消える。2回目は手順のシート
// - ホーム画面から開いた形（display-mode: standalone）では、出さない。アプリ内ブラウザ（ログインできないのでマイページを開けない）と
//   JavaScript なしで出さないことは、判定の単体テスト（test/pwa-install-guide.test.ts）と、部品が画面が動き出してから描くことで確かめる
// - service worker を登録しない（S-01 の A）
// 本物のブラウザが出す beforeinstallprompt は、どのテストでも止める（Chromium が自分で出すと、UA によらず「確認を出せる」になるため）。
// 偽のイベントには印（__e2eFake）を付けて通す。合成データだけを使う（マイページにログインする人は合成の新しい人）。
import type { Locator, Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./helpers/login";
import { legalLinksNav } from "./helpers/legal-links";

const MOBILE = { width: 390, height: 844 } as const;
const LOCALES = ["ja", "en"] as const;

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iphoneFirefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidSamsung:
    "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36",
};

const TEXTS = {
  ja: {
    button: "ホーム画面に追加",
    title: "ホーム画面に追加する",
    iosStep1: "アドレス欄の左のページメニューボタン（≡）",
    iosStep3: "「ウェブアプリとして開く」",
    iosChromeStep1: "アドレスバーの右の共有ボタン",
    androidStep1: "アドレスバーの右のメニュー（︙）",
    iosOtherStep1: "画面の共有ボタン",
    androidOtherStep1: "ブラウザのメニュー（︙",
    androidStep2: "「インストールしてショートカットを作成」",
    iosNote: "最初の1回だけもう一度ログイン",
    close: "閉じる",
  },
  en: {
    button: "Add to Home Screen",
    title: "Add to Home Screen",
    iosStep1: "Page Menu button (≡)",
    iosStep3: "“Open as Web App”",
    iosChromeStep1: "Share button on the right of the address bar",
    androidStep1: "menu (⋮) on the right of the address bar",
    iosOtherStep1: "Tap the Share button (a square",
    androidOtherStep1: "Tap the browser menu (⋮)",
    androidStep2: "“Install and create shortcut”",
    iosNote: "sign in once more the first time",
    close: "Close",
  },
} as const;

/** 本物の beforeinstallprompt を止める（偽のイベントだけを通す）。どのテストでも、移動の前に入れる */
async function blockRealInstallPrompt(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.addEventListener(
      "beforeinstallprompt",
      (event) => {
        if (!(event as Event & { __e2eFake?: boolean }).__e2eFake) event.stopImmediatePropagation();
      },
      { capture: true },
    );
  });
}

/** 偽の beforeinstallprompt を送る。prompt が呼ばれた数は window.__e2ePromptCalls に数える */
async function dispatchFakeInstallPrompt(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __e2ePromptCalls: number };
    w.__e2ePromptCalls = 0;
    const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      __e2eFake: boolean;
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: string }>;
    };
    event.__e2eFake = true;
    event.prompt = async () => {
      w.__e2ePromptCalls += 1;
    };
    event.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(event);
  });
}

/** 手順の図が数のとおりにあり、どれも読み上げない（aria-hidden）こと */
async function expectFigures(dialog: Locator, count: number): Promise<void> {
  const figures = dialog.locator("[data-testid='install-step-figure']");
  await expect(figures).toHaveCount(count);
  for (const figure of await figures.all()) {
    await expect(figure).toHaveAttribute("aria-hidden", "true");
  }
}

async function promptCalls(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __e2ePromptCalls?: number }).__e2ePromptCalls ?? 0);
}

function card(page: Page, locale: Locale): Locator {
  return page.getByRole("region", { name: TEXTS[locale].button, exact: true });
}

function addButton(page: Page, locale: Locale): Locator {
  return card(page, locale).getByRole("button", { name: TEXTS[locale].button, exact: true });
}

function sheet(page: Page, locale: Locale): Locator {
  return page.getByRole("dialog", { name: TEXTS[locale].title, exact: true });
}

/** a が b より文書の後ろにある */
async function follows(a: Locator, b: Locator): Promise<boolean> {
  const handle = await b.elementHandle();
  return a.evaluate((el, other) => !!(other!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING), handle);
}

/** カードは画面が動き出した後の再描画で出るので、「出ない」を確かめる前に1こま待つ（レビューの低-4） */
async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))));
}

async function openTop(page: Page, locale: Locale): Promise<void> {
  await open(page, "/", { locale, colorScheme: "dark" });
  await waitForHydration(page);
}

async function openProfile(page: Page, locale: Locale, googleSub: string): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub, name: "合成のホーム画面の確かめ" });
  await open(page, "/", { locale, colorScheme: "dark" });
  await loginViaNav(page, locale);
  await page.goto(`/profile?locale=${locale}`);
  await waitForHydration(page);
}

test.describe("iPhone の Safari（手順のシート）", () => {
  test.use({ viewport: MOBILE, userAgent: UA.iphoneSafari, hasTouch: true });
  test.beforeEach(async ({ page }) => blockRealInstallPrompt(page));

  for (const locale of LOCALES) {
    test(`${locale}: トップには案内が無い（マイページだけ）`, async ({ page }) => {
      await openTop(page, locale);
      await nextFrame(page);
      await expect(page.getByRole("button", { name: TEXTS[locale].button, exact: true })).toHaveCount(0);
      await expect(card(page, locale)).toHaveCount(0);
    });

    test(`${locale}: マイページの一番下（サイトの情報へのリンクの上）に行があり、押すと共有ボタンからの手順が出て、閉じるとボタンに戻る`, async ({ page }, testInfo) => {
      await openProfile(page, locale, uniqueGoogleSub(testInfo));
      await expect(card(page, locale)).toBeVisible();
      expect(await follows(legalLinksNav(page, locale), card(page, locale))).toBe(true);

      await addButton(page, locale).click();
      const dialog = sheet(page, locale);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("listitem")).toHaveCount(3);
      await expect(dialog.getByRole("listitem").first()).toContainText(TEXTS[locale].iosStep1);
      await expect(dialog.getByRole("listitem").nth(2)).toContainText(TEXTS[locale].iosStep3);
      await expect(dialog).toContainText(TEXTS[locale].iosNote);
      // 図は読み上げない（aria-hidden）。手順は文だけで伝わる
      await expectFigures(dialog, 3);

      await dialog.getByRole("button", { name: TEXTS[locale].close, exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(addButton(page, locale)).toBeFocused();

      // Esc でも閉じて、ボタンに戻る
      await addButton(page, locale).click();
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(addButton(page, locale)).toBeFocused();
    });
  }

  test("ja: ホーム画面から開いた形（display-mode: standalone）では、マイページに行が無い", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (!query.includes("display-mode: standalone")) return original(query);
        const noop = () => {};
        return {
          matches: true,
          media: query,
          onchange: null,
          addEventListener: noop,
          removeEventListener: noop,
          addListener: noop,
          removeListener: noop,
          dispatchEvent: () => false,
        } as unknown as MediaQueryList;
      };
    });
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await nextFrame(page);
    await expect(page.getByRole("button", { name: TEXTS.ja.button, exact: true })).toHaveCount(0);
  });
});

test.describe("iPhone の Chrome（手順のシート）", () => {
  test.use({ viewport: MOBILE, userAgent: UA.iphoneChrome, hasTouch: true });
  test.beforeEach(async ({ page }) => blockRealInstallPrompt(page));

  for (const locale of LOCALES) {
    test(`${locale}: アドレスバーの右の共有ボタンからの手順が出る（Safari の手順ではない）`, async ({ page }, testInfo) => {
      await openProfile(page, locale, uniqueGoogleSub(testInfo));
      await addButton(page, locale).click();
      const dialog = sheet(page, locale);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("listitem")).toHaveCount(3);
      await expect(dialog.getByRole("listitem").first()).toContainText(TEXTS[locale].iosChromeStep1);
      await expect(dialog).not.toContainText(TEXTS[locale].iosStep1);
      await expect(dialog).toContainText(TEXTS[locale].iosNote);
      await expectFigures(dialog, 3);
    });
  }
});

test.describe("iPhone の Safari・Chrome でないブラウザ（Firefox）", () => {
  test.use({ viewport: MOBILE, userAgent: UA.iphoneFirefox, hasTouch: true });
  test.beforeEach(async ({ page }) => blockRealInstallPrompt(page));

  test("ja: どのブラウザにも合う言い方の手順が出て、図は無い", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await addButton(page, "ja").click();
    const dialog = sheet(page, "ja");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveCount(3);
    await expect(dialog.getByRole("listitem").first()).toContainText(TEXTS.ja.iosOtherStep1);
    await expect(dialog).not.toContainText(TEXTS.ja.iosStep1);
    await expect(dialog).toContainText(TEXTS.ja.iosNote);
    await expectFigures(dialog, 0);
  });
});

test.describe("Android の Chrome", () => {
  test.use({ viewport: MOBILE, userAgent: UA.androidChrome, hasTouch: true });
  test.beforeEach(async ({ page }) => blockRealInstallPrompt(page));

  for (const locale of LOCALES) {
    test(`${locale}: 確認を出せないときは、メニューからの手順が出る`, async ({ page }, testInfo) => {
      await openProfile(page, locale, uniqueGoogleSub(testInfo));
      await addButton(page, locale).click();
      await expect(sheet(page, locale)).toBeVisible();
      await expect(sheet(page, locale).getByRole("listitem")).toHaveCount(3);
      await expect(sheet(page, locale).getByRole("listitem").first()).toContainText(TEXTS[locale].androidStep1);
      await expect(sheet(page, locale).getByRole("listitem").nth(1)).toContainText(TEXTS[locale].androidStep2);
      await expect(sheet(page, locale)).not.toContainText(TEXTS[locale].iosNote);
      await expectFigures(sheet(page, locale), 3);
    });
  }

  test("ja: 確認を出せるときは、押すと確認が1回出て、手順のシートは出ない。2回目は手順。追加が済むと行が消える", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await dispatchFakeInstallPrompt(page);
    await addButton(page, "ja").click();
    await expect.poll(() => promptCalls(page)).toBe(1);
    await expect(sheet(page, "ja")).toHaveCount(0);

    // 確認は1回しか使えない。もう一度押すと手順を出す
    await addButton(page, "ja").click();
    await expect(sheet(page, "ja")).toBeVisible();
    expect(await promptCalls(page)).toBe(1);
    await page.keyboard.press("Escape");

    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(card(page, "ja")).toHaveCount(0);
  });
});

test.describe("Android の Chrome でないブラウザ（Samsung Internet）", () => {
  test.use({ viewport: MOBILE, userAgent: UA.androidSamsung, hasTouch: true });
  test.beforeEach(async ({ page }) => blockRealInstallPrompt(page));

  test("ja: 確認を出せないときは、どのブラウザにも合う言い方の手順が出て、図は無い", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await addButton(page, "ja").click();
    const dialog = sheet(page, "ja");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveCount(3);
    await expect(dialog.getByRole("listitem").first()).toContainText(TEXTS.ja.androidOtherStep1);
    await expect(dialog).not.toContainText(TEXTS.ja.androidStep2);
    await expectFigures(dialog, 0);
  });
});

test.describe("パソコン（S-02 の A）", () => {
  test.beforeEach(async ({ page }) => blockRealInstallPrompt(page));

  test("ja: 確認を出せないときは出さず、出せるようになると出して、押すと確認が出る。使った後は行が消える（パソコンの手順は無い）", async ({ page }, testInfo) => {
    await openProfile(page, "ja", uniqueGoogleSub(testInfo));
    await nextFrame(page);
    await expect(page.getByRole("button", { name: TEXTS.ja.button, exact: true })).toHaveCount(0);
    await dispatchFakeInstallPrompt(page);
    await addButton(page, "ja").click();
    await expect.poll(() => promptCalls(page)).toBe(1);
    await expect(card(page, "ja")).toHaveCount(0);
  });
});

test.describe("service worker（S-01 の A）", () => {
  test("どの画面でも登録しない", async ({ page }) => {
    for (const path of ["/", "/izakayas", "/login"]) {
      await open(page, path, { locale: "ja" });
      await waitForHydration(page);
      expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
    }
  });
});
