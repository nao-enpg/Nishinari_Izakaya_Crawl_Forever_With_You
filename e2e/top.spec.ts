// トップ（specs/001-foundation/spec.md の US1 シナリオ1・2・6、FR-002・FR-004・FR-014、contracts/locale.md）。
// 文言は台帳（docs/legacy/source/locales/views.*.yml、docs/legacy/screens.md S00・S01）から起こした。
// F9 からフッターは無い（2026-12-15 Nao が関門2で決めた。FR-021、C-031）。お問い合わせ・利用規約・プライバシーポリシーへのリンクは
// ログインの画面とマイページの一番下へ移した（e2e/legal-links.spec.ts）。X の共有と © は、どの画面にも出さない。
// F9（specs/009-design-refresh の FR-009・FR-010、contracts/screens.md の 1〜3、tasks.md T019）から、ヘッダーはサイト名と言語の切り替えだけで、
// ログインはナビの「ログイン」（/login へのふつうのリンク）。Google のロゴ（飾り。D-028）は /login のボタンにだけ出る（e2e/auth.spec.ts で確かめる）。
// トップは、ネオンの写真（今の写真）をヘッダーの下から最初の画面いっぱいに敷き、下へいくほど暗くする覆いをかけ、その上に見出しと説明、入口の2枚（どの幅でも横に2枚。C-046）。
// スマホの幅は、見出しを1行にし、入口の2枚が最初の画面に全部入るところまで見出しと説明を上げる。パソコンの幅は写真を上に合わせ、文字と入口の位置は今のまま（C-058。2026-12-29 Nao）。
// ホーム画面に追加の案内はトップに置かない（2026-12-25 Nao。マイページの1行だけ。e2e/pwa-install.spec.ts）。
// 入口の2枚は、今までのビール（呑みに行く）と乾杯（呑み計画を立てる）の写真のカード（2026-12-15 Nao が関門2で決めた。tasks.md T049）。
import type { Page } from "@playwright/test";

import { expect, open, test, type Locale } from "./fixtures";
import { expectNoShareOrCopyright, LEGAL_LINK_TEXTS } from "./helpers/legal-links";
import { loginViaNav, logoutViaProfile, mainNav, NAV_TEXTS, setE2eLogin, uniqueGoogleSub } from "./helpers/login";

interface TopTexts {
  siteName: string;
  login: string;
  description: string;
  izakaya: string;
  izakayaDescription: string;
  plan: string;
  planDescription: string;
}

const TEXTS: Record<Locale, TopTexts> = {
  ja: {
    siteName: "西成泥酔旅行",
    login: "Googleログイン",
    // 「最高の居酒屋情報を提供します」の前で改行（C-044）。getByText は改行も空白1つにそろえて比べる。
    // C-046 で替えた文言は、2026-12-25 Nao の「文言も元に戻す」で元に戻した
    description: "大阪西成で飲み歩きするあなたに\n最高の居酒屋情報を提供します",
    izakaya: "呑みに行く",
    izakayaDescription: "行きたい居酒屋を検索できます",
    plan: "呑み計画を立てる",
    planDescription: "最高の飲み歩き計画を作れます",
  },
  en: {
    siteName: "Nishinari Izakaya Crawl",
    login: "Google Login",
    description: "Providing the best izakaya information for you to izakaya crawl in Osaka Nishinari",
    izakaya: "Go Drinking",
    izakayaDescription: "You can search for the izakaya you want to go to",
    plan: "Make a Drinking Plan",
    planDescription: "You can create the best izakaya crawl plan",
  },
};

/** 今までのフッターにあった文言（©サイト名と、X の共有の本文のタグ）。F9 からどこにも出さない（FR-021） */
const FORMER_FOOTER_TEXTS: Record<Locale, { copyright: string; tag: string }> = {
  ja: { copyright: "©西成泥酔旅行", tag: "#西成泥酔旅行" },
  en: { copyright: "©Nishinari Izakaya Crawl", tag: "#Nishinari_Izakaya_Crawl" },
};

/** 画面の中の写真の出どころ（CSS の背景の画像と、<img> の src・srcset）を、改行でつないで返す */
async function photoSources(page: Page): Promise<string> {
  return page.evaluate(() =>
    [
      ...[...document.querySelectorAll<HTMLElement>("body *")].map((element) => getComputedStyle(element).backgroundImage).filter((value) => value !== "none"),
      ...[...document.querySelectorAll<HTMLImageElement | HTMLSourceElement>("img, source")].flatMap((element) => [
        element.getAttribute("src") ?? "",
        element.getAttribute("srcset") ?? "",
        element instanceof HTMLImageElement ? element.currentSrc : "",
      ]),
    ]
      .filter((value) => value !== "")
      .join("\n"),
  );
}

async function expectTop(page: Page, locale: Locale) {
  const t = TEXTS[locale];
  await expect(page.locator("html")).toHaveAttribute("lang", locale);

  // ヘッダー（FR-002。F9 から、サイト名と言語の切り替えだけ。FR-009）
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: t.siteName, exact: true })).toHaveAttribute("href", `/?locale=${locale}`);
  await expect(header.getByRole("link", { name: "JP", exact: true })).toBeVisible();
  await expect(header.getByRole("link", { name: "EN", exact: true })).toBeVisible();
  // ヘッダーの中に、Google のログインのリンク（ロゴつき）は無い
  await expect(header.getByRole("link", { name: t.login, exact: true })).toHaveCount(0);
  // ログインはナビの「ログイン」で、/login へのふつうのリンク（言語を保つ。contracts/screens.md の 2・7）。
  // 戻り先は今の画面のパスとクエリ（app/lib/nav-items.ts。data-model.md の 2）。言語の指定の無い `/` で開くと `/` になる
  const login = mainNav(page, locale).getByRole("link", { name: NAV_TEXTS[locale].login, exact: true });
  await expect(login).toBeVisible();
  const href = new URL((await login.getAttribute("href"))!, "http://e2e.invalid");
  expect(href.pathname).toBe("/login");
  expect(href.searchParams.get("locale")).toBe(locale);
  const place = new URL(page.url());
  expect(href.searchParams.get("return_to")).toBe(place.pathname + place.search);

  // 見出し（Q-007: どちらの言語でも英語。日本語の画面では、その部分の言語を英語と示す）
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Welcome to DEEP OSAKA");
  if (locale === "ja") await expect(heading).toHaveAttribute("lang", "en");

  // 説明とカード2枚（FR-014）。カードのリンクの名前は aria-label（izakaya・plan の訳語）
  const main = page.getByRole("main");
  await expect(main.getByText(t.description, { exact: true })).toBeVisible();
  // 写真はカードの CSS の背景（写真が届く前に文字が出る。F1 の SC-006・R-18）。呑みに行くはビール、呑み計画を立てるは乾杯（T049）
  const cards = [
    { name: t.izakaya, description: t.izakayaDescription, href: `/izakayas?locale=${locale}`, photo: /\/images\/beer\.(avif|jpg)/ },
    { name: t.plan, description: t.planDescription, href: `/plans?locale=${locale}`, photo: /\/images\/cheers\.(avif|jpg)/ },
  ];
  for (const card of cards) {
    const link = main.getByRole("link", { name: card.name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", card.href);
    await expect(link.getByRole("heading", { level: 2 })).toHaveText(card.name);
    await expect(link).toContainText(card.description);
    // 説明は aria-describedby で読み上げる（今のまま。contracts/screens.md の 3）
    await expect(link).toHaveAccessibleDescription(card.description);
    // カードの写真（カードか、その中の要素の CSS の背景）。T049
    const cardBackgrounds = await link.evaluate((el) =>
      [el, ...el.querySelectorAll<HTMLElement>("*")]
        .map((element) => getComputedStyle(element).backgroundImage)
        .filter((value) => value !== "none")
        .join("\n"),
    );
    expect(cardBackgrounds).toMatch(card.photo);
    // 写真の上の名前と説明は、半透明の暗い地（--photo-scrim）の上に載せる（パソコンの幅。この describe は Desktop Chrome の幅で動く。スマホの幅は箱を置かない〈C-046。下の「トップの写真と入口」〉）。
    // 写真が白でも黒でも読める。比は test/node/contrast.test.ts。
    // 名前から上へたどって最初に地の色を持つ要素（カードの中）が --photo-scrim の地で、説明もその中にある
    const scrim = await link.evaluate((el) => {
      const heading = el.querySelector("h2");
      const probe = document.createElement("span");
      document.body.append(probe);
      probe.style.backgroundColor = "var(--photo-scrim)";
      const scrimColor = getComputedStyle(probe).backgroundColor;
      probe.remove();
      let panel: Element | null = heading?.parentElement ?? null;
      while (panel && panel !== el && getComputedStyle(panel).backgroundColor === "rgba(0, 0, 0, 0)") panel = panel.parentElement;
      const description = document.getElementById(el.getAttribute("aria-describedby") ?? "");
      return {
        panelColor: panel && panel !== el ? getComputedStyle(panel).backgroundColor : null,
        scrimColor,
        describedInPanel: Boolean(panel && panel !== el && description && panel.contains(description)),
      };
    });
    expect(scrim.panelColor, `名前の地が --photo-scrim でない: ${JSON.stringify(scrim)}`).toBe(scrim.scrimColor);
    expect(scrim.describedInPanel, "説明が名前と同じ半透明の地の上に無い").toBe(true);
    // カードに光と影は付けない（docs/design.md の 2・4。フォーカスしていないとき）
    expect(await link.evaluate((el) => getComputedStyle(el).boxShadow)).toBe("none");
  }

  // フッターは無い（FR-021、C-031）。X の共有のリンク・X のロゴ・©（コピーライト）も無い
  await expectNoShareOrCopyright(page);
  for (const text of Object.values(FORMER_FOOTER_TEXTS[locale])) await expect(page.getByText(text)).toHaveCount(0);
  // お問い合わせ・利用規約・プライバシーポリシーへのリンクは、トップには無い（ログインの画面とマイページの一番下だけ。e2e/legal-links.spec.ts）
  const legal = LEGAL_LINK_TEXTS[locale];
  for (const name of [legal.contact, legal.terms, legal.privacy]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
}

test.describe("トップ（/）", () => {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`言語の指定が無いと日本語（${colorScheme}）`, async ({ page }) => {
      const response = await open(page, "/", { colorScheme });
      expect(response?.status()).toBe(200);
      await expectTop(page, "ja");
    });

    test(`?locale=en で英語（${colorScheme}）`, async ({ page }) => {
      const response = await open(page, "/", { locale: "en", colorScheme });
      expect(response?.status()).toBe(200);
      await expectTop(page, "en");
    });
  }

  for (const colorScheme of ["light", "dark"] as const) {
    test(`キーボードでカードに移ると、写真の上でも見える2色の輪が出る（${colorScheme}）`, async ({ page }) => {
      await open(page, "/", { colorScheme });
      const card = page.getByRole("main").getByRole("link", { name: TEXTS.ja.izakaya, exact: true });
      // Tab でカードまで進む（ヘッダーのサイト名・言語、ナビの後）
      for (let i = 0; i < 15 && !(await card.evaluate((el) => el === document.activeElement)); i++) {
        await page.keyboard.press("Tab");
      }
      await expect(card).toBeFocused();
      // 入口のカードは写真のカード（T049）。フォーカスの輪は、シアン（--ring）の 2px の輪（outline）と、カードとの間の 2px の隙間を
      // 地の色（--background）に塗った box-shadow の2色（research.md R-07、docs/design.md の 5。WCAG の技法 C40）。
      // 隙間が地の色に固まるので、輪はカードの写真の明るさに左右されない。3:1 の確かめは e2e/contrast.spec.ts
      const ring = await card.evaluate((el) => {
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
          style: style.outlineStyle,
          width: style.outlineWidth,
          offset: style.outlineOffset,
          color: style.outlineColor,
          shadow: style.boxShadow,
          ringColor,
          gapColor,
        };
      });
      expect(ring.style, JSON.stringify(ring)).toBe("solid");
      expect(ring.width, JSON.stringify(ring)).toBe("2px");
      expect(ring.offset, JSON.stringify(ring)).toBe("2px");
      expect(ring.color, JSON.stringify(ring)).toBe(ring.ringColor);
      // 隙間（outline-offset の 2px）を地の色で塗る広がり 2px の box-shadow
      expect(ring.shadow, JSON.stringify(ring)).toContain(`${ring.gapColor} 0px 0px 0px 2px`);
    });
  }

  test("?locale=ja で日本語", async ({ page }) => {
    await open(page, "/", { locale: "ja" });
    await expectTop(page, "ja");
  });

  test("背景は写真（AVIF と JPEG、幅 1280 と 2560 から選ぶ）", async ({ page }) => {
    await open(page, "/");
    // 写真は CSS の背景か <img>（<picture>）のどちらで出してもよい（F9。今のネオンの写真。contracts/screens.md の 3）
    const backgrounds = await photoSources(page);
    expect(backgrounds).toMatch(/\/images\/top-(1280|2560)\.(avif|jpg)/);
    // 入口のカードは、今までのビールと乾杯の写真（T049。contracts/screens.md の 3）
    expect(backgrounds).toMatch(/\/images\/beer\.(avif|jpg)/);
    expect(backgrounds).toMatch(/\/images\/cheers\.(avif|jpg)/);
  });
});

/** 今のネオンの写真（/images/top-*）を出している要素（CSS の背景か <img>）のうち、いちばん高いものの、ページの上からの位置・背景の位置・覆いの有無 */
async function topPhoto(page: Page) {
  return page.evaluate(() => {
    const elements = [...document.querySelectorAll<HTMLElement>("body *")].filter((element) => {
      if (/\/images\/top-/.test(getComputedStyle(element).backgroundImage)) return true;
      return element instanceof HTMLImageElement && /\/images\/top-/.test(element.currentSrc || element.getAttribute("src") || "");
    });
    if (elements.length === 0) return null;
    const element = elements.reduce((a, b) => (b.getBoundingClientRect().height > a.getBoundingClientRect().height ? b : a));
    const rect = element.getBoundingClientRect();
    // 覆い（写真の中の、写真と同じ大きさのグラデーションの層）
    const veil = [...element.querySelectorAll<HTMLElement>("*")].find((child) => {
      const box = child.getBoundingClientRect();
      return getComputedStyle(child).backgroundImage.includes("linear-gradient") && Math.abs(box.height - rect.height) <= 1 && Math.abs(box.width - rect.width) <= 1;
    });
    return {
      top: rect.top + window.scrollY,
      bottom: rect.bottom + window.scrollY,
      position: getComputedStyle(element).backgroundPosition,
      veil: veil !== undefined,
      innerHeight: window.innerHeight,
    };
  });
}

/** ヘッダーの下の端（ページの上から） */
async function headerBottom(page: Page): Promise<number> {
  return page.getByRole("banner").evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
}

/**
 * 見出しと説明が、文字の後ろの影（data-testid="top-text-shade"）の濃い所に入っているか（PR #132 のレビュー）。
 * 影は上の 3rem で写真から薄く始まり、下の 1rem で消えるので、見出しの上の端は影の上の端から 3rem より下、説明の下の端は影の下の端から 1rem より上。
 * 影は画面の幅いっぱい
 */
async function textShade(page: Page) {
  return page.evaluate(() => {
    const shade = document.querySelector<HTMLElement>('[data-testid="top-text-shade"]');
    const heading = document.querySelector("main h1");
    const description = heading?.nextElementSibling;
    if (!shade || !heading || !description) return null;
    const box = shade.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return {
      gradient: getComputedStyle(shade).backgroundImage.includes("linear-gradient"),
      darkFrom: box.top + 3 * rem,
      darkTo: box.bottom - rem,
      headingTop: heading.getBoundingClientRect().top,
      descriptionBottom: description.getBoundingClientRect().bottom,
      left: box.left,
      right: box.right,
      width: document.documentElement.clientWidth,
    };
  });
}

async function expectTextOnShade(page: Page) {
  const shade = await textShade(page);
  expect(shade, "文字の後ろの影が無い").not.toBeNull();
  expect(shade!.gradient, JSON.stringify(shade)).toBe(true);
  expect(shade!.headingTop, `見出しが影の薄い所にかかる: ${JSON.stringify(shade)}`).toBeGreaterThanOrEqual(shade!.darkFrom - 1);
  expect(shade!.descriptionBottom, `説明が影の薄い所にかかる: ${JSON.stringify(shade)}`).toBeLessThanOrEqual(shade!.darkTo + 1);
  expect(shade!.left, "影が画面の幅いっぱいでない").toBeLessThanOrEqual(0);
  expect(shade!.right, "影が画面の幅いっぱいでない").toBeGreaterThanOrEqual(shade!.width);
}

/** 入口の2枚のリンクの矩形（呑みに行く・呑み計画を立てるの順） */
async function entryBoxes(page: Page, locale: Locale) {
  const main = page.getByRole("main");
  return Promise.all(
    [TEXTS[locale].izakaya, TEXTS[locale].plan].map(async (name) => (await main.getByRole("link", { name, exact: true }).boundingBox())!),
  );
}

// 写真と入口（C-058。2026-12-29 Nao「見出しを1行にでいきましょう」「案B」）。写真はヘッダーのすぐ下から最初の画面の下（下のナビの裏）まで敷き、
// 下へいくほど暗くする覆いをかける。見出しは1行にし、入口の2枚が動かさずに最初の画面に全部入るところまで見出しと説明を上げる
// （背の高い画面では、写真の高さを 65% にしていた頃の位置より下へは下げない）。
// 375×550 は iPhone SE の Safari の見える高さ、390×664 は iPhone 14 の Safari の見える高さ（ツールバーの分を引いた高さ。PR #109 のレビュー）、
// 390×701 は iOS 27 の Safari の見える高さ（2026-12-28 の Nao のスクリーンショット）、412×791 は Pixel 11 の Chrome の見える高さの見積もり
for (const viewport of [
  { width: 390, height: 844 },
  { width: 390, height: 701 },
  { width: 390, height: 664 },
  { width: 375, height: 550 },
  { width: 412, height: 791 },
]) {
  test.describe(`トップの写真と入口（スマホの幅 ${viewport.width}×${viewport.height}）`, () => {
    test.use({ viewport });

    for (const locale of ["ja", "en"] as const) {
      test(`${locale}: ネオンの写真がヘッダーのすぐ下から画面の下まで敷かれ、真ん中に合わせ、覆いがかかる`, async ({ page }) => {
        await open(page, "/", { locale, colorScheme: "dark" });
        const photo = await topPhoto(page);
        expect(photo, "ネオンの写真の要素が無い").not.toBeNull();
        expect(Math.abs(photo!.top - (await headerBottom(page))), "写真がヘッダーのすぐ下から始まらない").toBeLessThanOrEqual(1);
        expect(photo!.bottom, "写真が画面の下まで届かない").toBeGreaterThanOrEqual(photo!.innerHeight - 1);
        expect(photo!.position).toBe("50% 50%");
        expect(photo!.veil, "写真に覆いが無い").toBe(true);
      });

      test(`${locale}: 入口の2枚が横に並び、動かさなくても2枚とも下のナビより上に全部見える`, async ({ page }) => {
        await open(page, "/", { locale, colorScheme: "dark" });
        const [izakaya, plan] = await entryBoxes(page, locale);
        // 横に並ぶ（上の端がそろい、呑みに行くが左）
        expect(Math.abs(izakaya!.y - plan!.y), "2枚の上の端がそろわない").toBeLessThanOrEqual(1);
        expect(izakaya!.x + izakaya!.width).toBeLessThanOrEqual(plan!.x);
        // 最初の画面で、2枚とも下のナビの上の端より上で終わり、ヘッダーより下から始まる
        const navTop = (await mainNav(page, locale).boundingBox())!.y;
        const top = await headerBottom(page);
        for (const box of [izakaya!, plan!]) {
          expect(box.y + box.height, "入口が下のナビに隠れる").toBeLessThanOrEqual(navTop + 0.5);
          expect(box.y, "入口がヘッダーに隠れる").toBeGreaterThanOrEqual(top - 0.5);
        }
        // 見出しもヘッダーの下に出る
        const heading = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
        expect(heading.y, "見出しがヘッダーに隠れる").toBeGreaterThanOrEqual(top - 0.5);
      });

      // 覆いの濃さは写真の高さに対する位置で決まるので、背の低い画面では文字が覆いの薄い所に来る。文字の後ろの影で読める濃さを保つ（PR #132 のレビュー）
      test(`${locale}: 見出しと説明が、文字の後ろの影の濃い所にある`, async ({ page }) => {
        await open(page, "/", { locale, colorScheme: "dark" });
        await expectTextOnShade(page);
      });

      test(`${locale}: 入口のカードの中に角丸の箱（--photo-scrim の地）は無く、写真の下側をぼかした地の上に名前と説明がある`, async ({ page }) => {
        await open(page, "/", { locale, colorScheme: "dark" });
        for (const name of [TEXTS[locale].izakaya, TEXTS[locale].plan]) {
          const link = page.getByRole("main").getByRole("link", { name, exact: true });
          const result = await link.evaluate((el) => {
            const heading = el.querySelector("h2")!;
            const probe = document.createElement("span");
            document.body.append(probe);
            probe.style.backgroundColor = "var(--photo-scrim)";
            const scrimColor = getComputedStyle(probe).backgroundColor;
            probe.remove();
            // 名前からカードまでの間に、地の色を持つ要素が無い
            let panelColored = false;
            for (let node: Element | null = heading; node && node !== el; node = node.parentElement) {
              const color = getComputedStyle(node).backgroundColor;
              if (color !== "rgba(0, 0, 0, 0)" && color !== "transparent") panelColored = true;
            }
            // カードの中に、ぼかし（グラデーションの背景）の飾りがあり、見えている
            const overlay = [...el.querySelectorAll<HTMLElement>("[aria-hidden='true']")].find((child) => getComputedStyle(child).backgroundImage.includes("linear-gradient"));
            return { panelColored, overlayVisible: overlay !== undefined && getComputedStyle(overlay).display !== "none" };
          });
          expect(result, name).toEqual({ panelColored: false, overlayVisible: true });
          // 日本語の名前は1行（375px 以上の幅。左右のカードの名前の高さがそろう）
          if (locale === "ja") expect(await link.getByRole("heading", { level: 2 }).evaluate((h) => Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)))).toBe(1);
        }
      });
    }
  });
}

// 英語は名前と説明が長く、横に2枚の狭いカードでは何行にも折れて、文字がカードの上のほうまで来る（PR #117 のレビュー）。
// ぼかしは名前と説明に付いて伸び、文字の上の端より 3rem 上から始まるので、文字の後ろは地の色の 80% 以上のまま（home.tsx の TopCard）
test.describe("トップの入口の英語の文字とぼかし（スマホの幅）", () => {
  for (const width of [320, 390]) {
    test(`en: 幅 ${width} で、名前と説明の後ろが、ぼかしの濃い所（文字の上の端から 3rem 上より下）に入る`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page, "/", { locale: "en", colorScheme: "dark" });
      for (const name of [TEXTS.en.izakaya, TEXTS.en.plan]) {
        const link = page.getByRole("main").getByRole("link", { name, exact: true });
        const result = await link.evaluate((el) => {
          const heading = el.querySelector("h2")!.getBoundingClientRect();
          const description = el.querySelector("p")!.getBoundingClientRect();
          const overlay = [...el.querySelectorAll<HTMLElement>("[aria-hidden='true']")].find((child) =>
            getComputedStyle(child).backgroundImage.includes("linear-gradient"),
          );
          if (!overlay) return null;
          const box = overlay.getBoundingClientRect();
          const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
          return { darkFrom: box.top + 3 * rem, textTop: heading.top, overlayBottom: box.bottom, textBottom: description.bottom };
        });
        expect(result, `${name}: ぼかしが無い`).not.toBeNull();
        expect(result!.textTop, `${name}: 文字がぼかしの薄い所にかかる`).toBeGreaterThanOrEqual(result!.darkFrom - 1);
        expect(result!.overlayBottom, `${name}: ぼかしが説明の下まで届かない`).toBeGreaterThanOrEqual(result!.textBottom);
      }
    });
  }
});

// ヘッダーの下の知らせが出ている間も、入口の2枚は最初の画面に入る（知らせの高さ〈--header-flash-height〉を <main> の高さから引く。PR #132 のレビュー）。
// ログアウトの後のトップ（「ログアウトしました」）で確かめる。成功の知らせは 5 秒で消えるので、知らせに指を置いて止めてから測る
for (const viewport of [
  { width: 375, height: 550 },
  { width: 390, height: 701 },
]) {
  test.describe(`トップのヘッダーの下の知らせ（${viewport.width}×${viewport.height}）`, () => {
    test.use({ viewport });

    test("ログアウトの後の知らせが出ていても、入口の2枚が下のナビより上に全部見える", async ({ page }, testInfo) => {
      await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のトップの確かめ" });
      await open(page, "/", { locale: "ja", colorScheme: "dark" });
      await loginViaNav(page, "ja");
      await logoutViaProfile(page);
      const flash = page.getByTestId("header-flash");
      await expect(flash).toBeVisible();
      await flash.hover();
      await page.evaluate(() => window.scrollTo(0, 0));
      const [izakaya, plan] = await entryBoxes(page, "ja");
      const navTop = (await mainNav(page, "ja").boundingBox())!.y;
      for (const box of [izakaya!, plan!]) expect(box.y + box.height, "知らせが出ると入口が下のナビに隠れる").toBeLessThanOrEqual(navTop + 0.5);
      await expect(flash).toBeVisible();
    });
  });
}

// 横向き（PR #132 のレビュー）。iPhone SE の横向き（667×375）はスマホの幅、iPhone 14 の横向き（844×390）は 768px 以上の形。
// どちらも入口の2枚は最初の画面に入りきらないが、見出しはヘッダーの下に出て、見出しと説明は文字の後ろの影の濃い所にある
for (const viewport of [
  { width: 667, height: 375 },
  { width: 844, height: 390 },
]) {
  test.describe(`トップの横向き（${viewport.width}×${viewport.height}）`, () => {
    test.use({ viewport });

    test("見出しがヘッダーの下に出て、見出しと説明が文字の後ろの影の濃い所にある", async ({ page }) => {
      await open(page, "/", { colorScheme: "dark" });
      const heading = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      expect(heading.y, "見出しがヘッダーに隠れる").toBeGreaterThanOrEqual((await headerBottom(page)) - 0.5);
      await expectTextOnShade(page);
    });
  });
}

// 高精細のスマホでは、トップの写真だけ 2560 幅を使う（2026-12-29 Nao「大きい写真にする」。C-058）。ほかの画面の背景（/login など）は 1280 幅のまま
test.describe("トップの写真の大きさ（高精細のスマホ 390×844・3倍）", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });

  test("トップは 2560 幅、ログインの画面の背景は 1280 幅", async ({ page }) => {
    await open(page, "/", { colorScheme: "dark" });
    expect(await photoSources(page)).toMatch(/\/images\/top-2560\.(avif|jpg)/);
    await open(page, "/login", { colorScheme: "dark" });
    const login = await photoSources(page);
    expect(login).toMatch(/\/images\/top-1280\.(avif|jpg)/);
    expect(login).not.toMatch(/\/images\/top-2560\./);
  });
});

test.describe("トップの写真の大きさ（高精細でないスマホ 390×844・1倍）", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });

  test("トップは 1280 幅", async ({ page }) => {
    await open(page, "/", { colorScheme: "dark" });
    const sources = await photoSources(page);
    expect(sources).toMatch(/\/images\/top-1280\.(avif|jpg)/);
    expect(sources).not.toMatch(/\/images\/top-2560\./);
  });
});

// 文字を大きくする設定（ルートの文字の大きさ）を大きくすると、見出しも大きくなる（1.25rem より小さくしない。PR #132 のレビュー）
test.describe("トップの見出しと文字の大きさの設定（スマホの幅 375×844）", () => {
  test.use({ viewport: { width: 375, height: 844 } });

  test("ルートの文字の大きさを 24px にすると、見出しは 30px（1.25rem）以上になる", async ({ page }) => {
    await open(page, "/", { colorScheme: "dark" });
    const base = await page.getByRole("heading", { level: 1 }).evaluate((h) => parseFloat(getComputedStyle(h).fontSize));
    await page.addStyleTag({ content: "html { font-size: 24px !important; }" });
    const enlarged = await page.getByRole("heading", { level: 1 }).evaluate((h) => parseFloat(getComputedStyle(h).fontSize));
    expect(enlarged).toBeGreaterThanOrEqual(30 - 0.5);
    expect(enlarged).toBeGreaterThan(base);
  });
});

// タブレットの幅（768〜1023px。下のナビがあり、形は 768px 以上のもの）: 写真は上に合わせ、見出しの位置は今のまま（PR #132 のレビュー）。
// iPad の縦では入口の2枚の下が少し下のナビにかかることがある（C-058 の前と同じ。パソコンの形は今のまま）ので、そこは確かめない
for (const viewport of [
  { width: 768, height: 1024 },
  { width: 820, height: 1180 },
]) {
  test.describe(`トップの写真と入口（タブレットの幅 ${viewport.width}×${viewport.height}）`, () => {
    test.use({ viewport });

    test("ネオンの写真は上に合わせて下のナビの裏まで敷き、見出しの位置は今のまま", async ({ page }) => {
      await open(page, "/", { colorScheme: "dark" });
      const photo = await topPhoto(page);
      expect(photo, "ネオンの写真の要素が無い").not.toBeNull();
      const top = await headerBottom(page);
      expect(Math.abs(photo!.top - top), "写真がヘッダーのすぐ下から始まらない").toBeLessThanOrEqual(1);
      expect(photo!.bottom, "写真が画面の下まで届かない").toBeGreaterThanOrEqual(photo!.innerHeight - 1);
      expect(photo!.position).toBe("50% 0%");
      expect(photo!.veil, "写真に覆いが無い").toBe(true);
      const heading = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      expect(Math.abs(heading.y - (top + Math.max(320, viewport.height * 0.7) - 144)), "見出しの位置が今と違う").toBeLessThanOrEqual(2);
      const [izakaya] = await entryBoxes(page, "ja");
      expect(izakaya!.height).toBeGreaterThanOrEqual(224);
      await expectTextOnShade(page);
    });
  });
}

// パソコンの幅（C-058）: 写真はヘッダーのすぐ下から入口の下まで敷いて上に合わせ（2026-12-29 Nao「上に合わせる」）、覆いをかける。
// 見出し・説明・入口の位置は今のまま（見出しの上の端は、ヘッダーの下から「画面の高さの 70%〈20rem 以上〉− 9rem」）
test.describe("トップの写真と入口（パソコンの幅 1280×800）", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("ネオンの写真は上に合わせて入口の下まで敷き、見出しと入口の位置は今のまま", async ({ page }) => {
    await open(page, "/", { colorScheme: "dark" });
    const photo = await topPhoto(page);
    expect(photo, "ネオンの写真の要素が無い").not.toBeNull();
    const top = await headerBottom(page);
    expect(Math.abs(photo!.top - top), "写真がヘッダーのすぐ下から始まらない").toBeLessThanOrEqual(1);
    expect(photo!.position).toBe("50% 0%");
    expect(photo!.veil, "写真に覆いが無い").toBe(true);
    const heading = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(Math.abs(heading.y - (top + Math.max(320, 800 * 0.7) - 144)), "見出しの位置が今と違う").toBeLessThanOrEqual(2);
    const [izakaya, plan] = await entryBoxes(page, "ja");
    expect(Math.abs(izakaya!.y - plan!.y)).toBeLessThanOrEqual(1);
    // 入口のカードの高さは今のまま（14rem 以上）
    expect(izakaya!.height).toBeGreaterThanOrEqual(224);
    // 写真は入口の下まで敷かれている
    expect(photo!.bottom, "写真が入口の下まで届かない").toBeGreaterThanOrEqual(izakaya!.y + izakaya!.height);
    await expectTextOnShade(page);
  });
});

// 見出し「Welcome to DEEP OSAKA」は、スマホの幅で1行（C-058。iPhone SE の 320 から Pro Max の 440 まで）。パソコンの幅は今までどおり1行
test.describe("トップの見出しの行（スマホの幅）", () => {
  for (const width of [320, 375, 390, 412, 440]) {
    test(`幅 ${width} で見出しが1行で、横にはみ出さない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page, "/", { colorScheme: "dark" });
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      const result = await heading.evaluate((h) => ({
        lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)),
        right: h.getBoundingClientRect().right,
        left: h.getBoundingClientRect().left,
        width: document.documentElement.clientWidth,
      }));
      expect(result.lines, JSON.stringify(result)).toBe(1);
      expect(result.left).toBeGreaterThanOrEqual(0);
      expect(result.right).toBeLessThanOrEqual(result.width);
    });
  }
});

// トップの説明は、日本語は「最高の居酒屋情報を提供します」の前で改行して、ちょうど2行（C-044）。
// iPhone の幅（SE の 320 から Pro Max の 430）で、どちらの行もさらに折り返さないことを確かめる。英語は改行を入れない（上の expectTop で1文のまま出ることを確かめる）
test.describe("トップの説明の行（スマホの幅）", () => {
  for (const width of [320, 375, 390, 430]) {
    test(`ja: 幅 ${width} で2行、2行目は「最高の居酒屋情報を提供します」`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page, "/", { colorScheme: "dark" });
      const description = page.getByRole("main").getByText(TEXTS.ja.description, { exact: true });
      await expect(description).toBeVisible();
      const lines = await description.evaluate((element) => {
        // 文字ごとの位置から、行ごとの文字を集める（改行の文字は飛ばす）
        const text = element.firstChild!;
        const rows = new Map<number, string>();
        for (let i = 0; i < (text.textContent ?? "").length; i++) {
          const char = text.textContent![i]!;
          if (char === "\n") continue;
          const range = document.createRange();
          range.setStart(text, i);
          range.setEnd(text, i + 1);
          const top = Math.round(range.getBoundingClientRect().top);
          rows.set(top, (rows.get(top) ?? "") + char);
        }
        return [...rows.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);
      });
      expect(lines).toEqual(["大阪西成で飲み歩きするあなたに", "最高の居酒屋情報を提供します"]);
    });
  }
});
