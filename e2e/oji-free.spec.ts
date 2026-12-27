// 西成おぢの入口と「自由に聞く」（F25。specs/025-oji-rag の spec.md の US1・US2・US3、FR-001・FR-004〜FR-013a・FR-019、
// contracts/screens.md の 1〜4、tasks.md T014・T024・T032）。
// - 開くと入口が出て、口（/oji/*）への要求は出ない。「3問で選ぶ」は今の相談（ほかの E2E が続けて確かめる）
// - 「自由に聞く」で3往復まで聞ける。答えの下にカード（0〜3枚）。3往復の後は欄が消え「新しく相談する」で入口へ戻る
// - 失敗しても欄の文は残る。店の名前を書くと、Google マップの出典の行（訳さない Google Maps と新しいタブのリンク）が出る
// - 詳細へ移って戻ると、会話が開き直る（口への要求なし）
// - 合成データ（pnpm db:reset の後。合成のベクトルつき）と、E2E のビルドの差し替えの Gemini と埋め込み（外に通信しない）だけを使う。
//   差し替えは、渡された店のうち番号の小さい2店をすすめる。「失敗」で失敗、「雑談」で店なし、Google マップを使うときは決まった出典を返す
import type { Locator, Page } from "@playwright/test";

import { SYNTHETIC_SEED_DATASET } from "../scripts/seed/synthetic.ts";
import { expect, test, type Locale } from "./fixtures";
import { countOjiRequests, loginAsNewPerson, OJI_TEXTS, ojiEntryButton, ojiSheet, openOjiEntry } from "./helpers/oji";

const FREE_TEXTS: Record<Locale, { lead: string; field: string; send: string; turnsLeft: (n: number) => string; finished: string; newChat: string; sourcesLead: string }> = {
  ja: {
    lead: "なんでも聞いてネ。おぢが載せてる店から探すヨ😉",
    field: "おぢに聞くこと",
    send: "送る",
    turnsLeft: (n) => `このおぢにはあと${n}回聞けます`,
    finished: "この相談はここまでだヨ。また聞いてネ😊",
    newChat: "新しく相談する",
    sourcesLead: "Google マップの案内",
  },
  en: {
    lead: "Ask me anything. I'll look through the shops on this site 😉",
    field: "Your question",
    send: "Send",
    turnsLeft: (n) => `Questions left in this chat: ${n}`,
    finished: "That's all for this chat. Ask me again anytime 😊",
    newChat: "Start a new chat",
    sourcesLead: "From Google Maps",
  },
};

const STUB_ANSWER: Record<Locale, (turn: number) => string> = {
  ja: (turn) => `${turn}回目の答えだヨ。この2軒がええと思うヨ😎`,
  en: (turn) => `Answer number ${turn}. These two should be good 😎`,
};

const firstShopName = SYNTHETIC_SEED_DATASET.izakayas.find((shop) => shop.id === 1)!.name;

/** 「自由に聞く」を開く（入口から） */
async function openFree(page: Page, locale: Locale): Promise<Locator> {
  const sheet = await openOjiEntry(page, locale);
  await ojiEntryButton(sheet, locale, "free").click();
  await expect(sheet.getByText(FREE_TEXTS[locale].lead, { exact: true })).toBeVisible();
  await expect(sheet.getByLabel(FREE_TEXTS[locale].field)).toBeFocused();
  return sheet;
}

/** 質問を書いて送り、答えのある往復（n 往復目）が出るまで待つ */
async function ask(page: Page, sheet: Locator, locale: Locale, question: string): Promise<number> {
  const response = page.waitForResponse((r) => new URL(r.url()).pathname === "/oji/ask" && r.request().method() === "POST");
  await sheet.getByLabel(FREE_TEXTS[locale].field).fill(question);
  await sheet.getByRole("button", { name: FREE_TEXTS[locale].send, exact: true }).click();
  return (await response).status();
}

test.describe("入口（US1、FR-001）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 開くと入口（一言と2つのボタン）が出て、口への要求が出ない。フォーカスは「3問で選ぶ」`, async ({ page }, testInfo) => {
      const ojiRequests = countOjiRequests(page);
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await openOjiEntry(page, locale);
      await expect(ojiEntryButton(sheet, locale, "pick")).toBeFocused();
      await expect(ojiEntryButton(sheet, locale, "free")).toBeVisible();
      for (const which of ["pick", "free"] as const) {
        const box = await ojiEntryButton(sheet, locale, which).boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      expect(ojiRequests()).toBe(0);
    });
  }
});

test.describe("自由に聞く（US2・US3）", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`${locale}: 3往復まで聞けて、答えの下にカードが出る。3往復の後は「新しく相談する」で入口へ戻る`, async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, locale);
      const sheet = await openFree(page, locale);
      await expect(sheet.getByText(FREE_TEXTS[locale].turnsLeft(3))).toHaveCount(0);

      for (const turn of [1, 2, 3]) {
        expect(await ask(page, sheet, locale, `合成の質問 ${turn}`)).toBe(200);
        await expect(sheet.getByText(STUB_ANSWER[locale](turn), { exact: true })).toBeVisible();
        await expect(sheet.getByRole("log").getByText(`合成の質問 ${turn}`, { exact: true })).toBeVisible();
        if (turn < 3) {
          await expect(sheet.getByText(FREE_TEXTS[locale].turnsLeft(3 - turn), { exact: true })).toBeVisible();
          await expect(sheet.getByLabel(FREE_TEXTS[locale].field)).toHaveValue("");
        }
      }
      await expect(sheet.getByRole("article")).toHaveCount(6);
      await expect(sheet.getByLabel(FREE_TEXTS[locale].field)).toHaveCount(0);
      await expect(sheet.getByText(FREE_TEXTS[locale].finished, { exact: true })).toBeVisible();

      await sheet.getByRole("button", { name: FREE_TEXTS[locale].newChat, exact: true }).click();
      await expect(sheet.getByText(OJI_TEXTS[locale].entryLead, { exact: true })).toBeVisible();
    });
  }

  test("失敗しても欄の文は残り、そのまま送り直せる", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openFree(page, "ja");
    expect(await ask(page, sheet, "ja", "合成の失敗する質問")).toBe(502);
    await expect(sheet.getByRole("alert")).toBeVisible();
    await expect(sheet.getByLabel(FREE_TEXTS.ja.field)).toHaveValue("合成の失敗する質問");

    expect(await ask(page, sheet, "ja", "合成の質問")).toBe(200);
    await expect(sheet.getByText(STUB_ANSWER.ja(1), { exact: true })).toBeVisible();
    await expect(sheet.getByRole("alert")).toHaveCount(0);
  });

  test("雑談には店のカードを出さない", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openFree(page, "ja");
    expect(await ask(page, sheet, "ja", "合成の雑談")).toBe(200);
    await expect(sheet.getByText("おぢは、店のことなら聞けるヨ😉", { exact: true })).toBeVisible();
    await expect(sheet.getByRole("article")).toHaveCount(0);
  });

  test("店の名前を書くと、おぢの一言と、Google マップの文章と出典の枠が出る（訳さない Google Maps・新しいタブのリンク）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openFree(page, "ja");
    expect(await ask(page, sheet, "ja", `${firstShopName}って何時まで開いてる？`)).toBe(200);
    const sources = sheet.locator("[data-oji-sources]");
    await expect(sheet.getByText("Google マップで、調べてきたヨ😎👍 下を、見てネ🍺", { exact: true })).toBeVisible();
    await expect(sources).toContainText(FREE_TEXTS.ja.sourcesLead);
    await expect(sources.getByText("夜の11時まで開いています。", { exact: true })).toBeVisible();
    await expect(sources.locator('span[translate="no"]')).toHaveText("Google Maps");
    const link = sources.getByRole("link").first();
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(await link.getAttribute("href")).toMatch(/^https:\/\//);
  });

  test("会話から詳細へ移って戻ると、会話が開き直る（口への要求なし）", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openFree(page, "ja");
    expect(await ask(page, sheet, "ja", "合成の質問")).toBe(200);
    await expect(sheet.getByText(STUB_ANSWER.ja(1), { exact: true })).toBeVisible();

    const ojiRequests = countOjiRequests(page);
    await sheet.getByRole("article").first().getByRole("link", { name: new RegExp(`^${OJI_TEXTS.ja.showDetail} `) }).click();
    await expect(page).toHaveURL((url) => /^\/izakayas\/[1-9][0-9]*$/.test(url.pathname));
    await expect(ojiSheet(page, "ja")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/izakayas");
    const reopened = ojiSheet(page, "ja");
    await expect(reopened.getByText(STUB_ANSWER.ja(1), { exact: true })).toBeVisible();
    await expect(reopened.getByText(FREE_TEXTS.ja.turnsLeft(2), { exact: true })).toBeVisible();
    expect(ojiRequests()).toBe(0);
  });
});

/** 最新の往復（n 往復目）の質問が、シートのスクロールする箱の上に来ている（箱の上端から 0〜40px）。箱の終わりまで流れているなら、質問が見えていればよい */
async function expectLatestTurnShown(sheet: Locator, turn: number): Promise<void> {
  await expect
    .poll(() =>
      sheet.locator("[data-oji-scroll]").evaluate((box, turn) => {
        const target = box.querySelector(`[data-oji-free-turn="${turn}"]`)!;
        const top = target.getBoundingClientRect().top - box.getBoundingClientRect().top;
        const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
        return top >= 0 && (top <= 40 || (atEnd && top < box.clientHeight));
      }, turn),
    )
    .toBe(true);
}

/** スマホのキーボードが出たときの代わり（visualViewport の値を差し替える。null で本物に戻す。e2e/bottom-nav.spec.ts と同じやり方） */
async function setKeyboard(page: Page, area: { height: number; offsetTop: number } | null): Promise<void> {
  await page.evaluate((area) => {
    const visual = window.visualViewport!;
    for (const key of ["height", "offsetTop"] as const) {
      if (area === null) delete (visual as unknown as Record<string, unknown>)[key];
      else Object.defineProperty(visual, key, { configurable: true, get: () => area[key] });
    }
    visual.dispatchEvent(new Event("resize"));
  }, area);
}

/** シートの後ろのページ（ヘッダー・本文・ナビ）のうち透けていない数と、シートが見えているか、地の色がシートと同じか */
async function pageBehindSheet(page: Page): Promise<{ behindShown: number; sheetShown: boolean; sameColor: boolean }> {
  return page.evaluate(() => {
    const opacity = (element: Element | null): number => (element === null ? 1 : Number(getComputedStyle(element).opacity) * opacity(element.parentElement));
    const sheet = document.querySelector('[data-slot="sheet-content"]')!;
    return {
      behindShown: [...document.querySelectorAll("header, main, nav")].filter((element) => !sheet.contains(element) && opacity(element) > 0).length,
      sheetShown: opacity(sheet) === 1,
      sameColor: getComputedStyle(document.documentElement).backgroundColor === getComputedStyle(sheet).backgroundColor,
    };
  });
}

// 2026-12-27 Nao の実機の指摘: キーボードでシートがせり上がって見出しが隠れる・答えの後に入力欄の位置のままで答えが見えない
test.describe("スマホのキーボードと、答えの位置", () => {
  test.describe("スマホ（指で触る端末）", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("開いても欄にフォーカスしない。キーボードの間はシートが見えている範囲に収まり、送ると閉じて、答えが上に来る", async ({ page }, testInfo) => {
      await loginAsNewPerson(page, testInfo, "ja");
      const sheet = await openOjiEntry(page, "ja");
      await ojiEntryButton(sheet, "ja", "free").click();
      const field = sheet.getByLabel(FREE_TEXTS.ja.field);
      await expect(field).toBeVisible();
      await expect(field).not.toBeFocused();
      expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
      await page.waitForTimeout(400);
      const before = (await sheet.boundingBox())!;

      for (const turn of [1, 2, 3]) {
        await field.tap();
        await setKeyboard(page, { height: 460, offsetTop: 120 });
        await expect.poll(async () => Math.round((await sheet.boundingBox())!.y)).toBe(120);
        // 見出し・欄・「送る」が、見えている範囲（120〜580）に入っている。地はキーボードの裏まで続く
        for (const inside of [sheet.getByRole("heading").first(), field, sheet.getByRole("button", { name: FREE_TEXTS.ja.send, exact: true })]) {
          await expect
            .poll(async () => {
              const box = (await inside.boundingBox())!;
              return box.y >= 120 && box.y + box.height <= 580;
            })
            .toBe(true);
        }
        const covered = (await sheet.boundingBox())!;
        expect(covered.y + covered.height).toBeGreaterThanOrEqual(844);
        // iPhone は固定の要素を見えている範囲の下端で切り、その下に後ろのページを描くので、後ろのページを消して地をシートと同じ色にする
        expect(await pageBehindSheet(page)).toEqual({ behindShown: 0, sheetShown: true, sameColor: true });

        expect(await ask(page, sheet, "ja", `合成の質問 ${turn}`)).toBe(200);
        if (turn < 3) await expect(field).not.toBeFocused();
        await setKeyboard(page, null);
        await expect.poll(async () => (await pageBehindSheet(page)).behindShown).toBeGreaterThan(0);
        await expect(sheet.getByText(STUB_ANSWER.ja(turn), { exact: true })).toBeInViewport();
        await expectLatestTurnShown(sheet, turn);
        expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
        expect(await sheet.boundingBox()).toEqual(before);
      }
    });
  });

  test("パソコン: 欄のフォーカスとシートの大きさ・位置は今のまま（窓が低くなっても動かない）。答えは上に来る", async ({ page }, testInfo) => {
    await loginAsNewPerson(page, testInfo, "ja");
    const sheet = await openFree(page, "ja");
    await page.waitForTimeout(400);
    const viewport = page.viewportSize()!;
    const box = (await sheet.boundingBox())!;
    expect(box.width).toBe(480);
    expect(Math.round(box.height)).toBe(Math.round(viewport.height * 0.75));
    expect(Math.round(box.y + box.height)).toBe(viewport.height);

    await setKeyboard(page, { height: 300, offsetTop: 0 });
    await page.waitForTimeout(100);
    expect(await sheet.boundingBox()).toEqual(box);
    expect((await pageBehindSheet(page)).behindShown).toBeGreaterThan(0);
    await setKeyboard(page, null);

    for (const turn of [1, 2, 3]) {
      expect(await ask(page, sheet, "ja", `合成の質問 ${turn}`)).toBe(200);
      await expect(sheet.getByText(STUB_ANSWER.ja(turn), { exact: true })).toBeInViewport();
      await expectLatestTurnShown(sheet, turn);
      expect(await sheet.boundingBox()).toEqual(box);
    }
    await expect(sheet.getByRole("button", { name: FREE_TEXTS.ja.newChat, exact: true })).toBeFocused();
  });
});
