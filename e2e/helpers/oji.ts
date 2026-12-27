// 西成おぢに相談の E2E の共通の部品（specs/010-oji-consult の tasks.md T021、contracts/screens.md、data-model.md の 6）。
// - 相談するテストは、どれも uniqueGoogleSub の新しい人でログインする（1人1日 10 回に当たらないように。合成の旧ユーザーを使わない）
// - Gemini は E2E のビルドの差し替え（app/lib/oji/gemini-client.e2e.server.ts）が決まった答えを返す。ここに同じ文を写す（変わったら、ここを合わせる）
// - 決まった文言（oji.*）は辞書の案（app/i18n/ja.ts・en.ts。関門2で Nao が承認する）。変わったら、ここを合わせる
// - F11（specs/011-oji-variety の data-model.md の 6、tasks.md T026）: 質問の文と選択肢は、相談の始めに選ぶもの（E2E のビルドでは
//   app/lib/oji/variety.e2e.server.ts の決まった組）で変わる。質問は文で待たず、「何問目か」（n/3）と選択肢のボタンの数（役割と数）で待つ
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

import { open, type Locale } from "../fixtures";
import { waitForSeedIfList } from "./list-seed";
import { loginViaNav, setE2eLogin, uniqueGoogleSub, waitForHydration } from "./login";

/** 決まった文言（辞書の oji.* の案） */
export const OJI_TEXTS: Record<
  Locale,
  {
    button: string;
    title: string;
    close: string;
    /** 待つ間の一言の束（F11 US4。考え中に入るたびにどれか1つが出る。辞書の oji.sheet.thinkingPhrases と同じ並び） */
    thinkingPhrases: readonly string[];
    recommended: string;
    failed: string;
    /** おすすめの店ごとの「詳細を見る」（US2） */
    showDetail: string;
    /** 旅程表が無い人への案内の文と、旅程表を作る画面へのリンク（F5 の plans.index.create_plan。US2） */
    noPlans: string;
    createPlan: string;
    /** おすすめの後と失敗の知らせの「もう一度相談する」（US3・US4。FR-013・FR-019） */
    retry: string;
    /** 未ログイン・ログイン切れのときの案内の文と、ログインの画面へ進むボタンのリンク（oji.sheet.login_button。US4。FR-014。Issue #67） */
    loginRequired: string;
    login: string;
    /** 失敗の知らせ（US4。FR-015・FR-019。1人の上限の文は回数〈10。F11 の FR-021a で 20 から下げた〉を埋めたもの） */
    limitedUser: string;
    timeout: string;
    /** 1問目の「おぢのきまぐれ」（F11 US5。oji.pick.button。2026-12-17 Nao 承認） */
    pick: string;
    /** 「ほかの店も」のボタン・回の見出し（{n} は回の番号）・残りの店が無い知らせ・失敗の知らせ（F11 US6。oji.others.*。2026-12-17 Nao 承認） */
    others: string;
    othersHeading: (n: number) => string;
    othersExhausted: string;
    othersFailed: string;
    /** F25: 入口の一言と2つのボタン（oji.entry.*。2026-12-27 関門1で Nao 承認） */
    entryLead: string;
    entryPick: string;
    entryFree: string;
  }
> = {
  ja: {
    button: "西成おぢに相談",
    title: "西成おぢに相談",
    close: "閉じる",
    thinkingPhrases: [
      "おぢが考え中…",
      "おぢが、店の一覧をめくってるヨ…",
      "おぢが、腕を組んで考えてるヨ…",
      "おぢが、うーんと、うなってるヨ…",
      "おぢが、思い出してるトコ…",
      "おぢが、メモを見返してるヨ…",
    ],
    recommended: "おぢのおすすめ",
    failed: "おぢがうまく答えられませんでした。もう一度相談してください。",
    showDetail: "詳細を見る",
    noPlans: "旅程表を作ると、おすすめの店を旅程表に追加できます。",
    createPlan: "旅程表を作成",
    retry: "もう一度相談する",
    loginRequired: "Googleアカウントでログインすると、おぢに相談できます。",
    login: "ログイン画面に進む",
    limitedUser: "今日はもう店じまいだヨ。おぢへの相談は1人1日10回までです。",
    timeout: "おぢが考えるのに時間がかかりすぎました。もう一度相談してください。",
    pick: "おぢのきまぐれ",
    others: "ほかの店も",
    othersHeading: (n) => `ほかのおすすめ その${n}`,
    othersExhausted: "おぢがすすめられる店は、もう全部出したヨ。",
    othersFailed: "ほかの店を探せませんでした。前のおすすめは残っています。",
    entryLead: "どうやって相談するカナ？😊",
    entryPick: "3問で選ぶ",
    entryFree: "自由に聞く",
  },
  en: {
    button: "Ask Nishinari Oji",
    title: "Ask Nishinari Oji",
    close: "Close",
    thinkingPhrases: [
      "Oji is thinking…",
      "Oji is flipping through the shop list…",
      "Oji is mulling it over…",
      "Oji is humming and hawing…",
      "Oji is trying to remember…",
      "Oji is checking the notes…",
    ],
    recommended: "Oji's picks",
    failed: "Oji couldn't answer. Please ask again.",
    showDetail: "See details",
    noPlans: "Create an itinerary to add these picks to it.",
    createPlan: "Create Itinerary",
    retry: "Ask again",
    loginRequired: "Log in with your Google account to ask Oji.",
    login: "Go to log in",
    limitedUser: "Oji's done for today. You can ask up to 10 times a day.",
    timeout: "Oji took too long to answer. Please ask again.",
    pick: "Oji's pick",
    others: "Show me others",
    othersHeading: (n) => `More picks (${n})`,
    othersExhausted: "Oji has no more shops to suggest.",
    othersFailed: "Oji couldn't find more shops. Your earlier picks are still here.",
    entryLead: "How do you wanna ask me? 😊",
    entryPick: "Pick in 3 questions",
    entryFree: "Ask freely",
  },
};

/**
 * E2E の差し替えの Gemini の決まった答え（gemini-client.e2e.server.ts の TEXT と同じ）。
 * choices は、E2E の決まった組（1問目は5個、2問目は3個とおまかせ、3問目は4個。variety.e2e.server.ts）で各問に出る選択肢。
 * 先頭の2つは、ふつうに選んでよい答え（試しの答えでない）。並びは画面の並びではない（ボタンは名前で探す）。
 * 質問の文は題材で変わるので、ここに持たない（expectOjiQuestion で、何問目かと選択肢の数で待つ）
 */
export const OJI_STUB: Record<
  Locale,
  {
    greeting: string;
    choices: [string[], string[], string[]];
    intro: string;
    reasons: [string, string];
    /** 反応の一言（F11 US2。直前の答えが「反応を崩す」なら出ない） */
    reaction: string;
    /** きまぐれの前置き（F11 US5。店は渡された店のうち番号の最も小さい1店、理由は reasons の1つ目） */
    pickIntro: string;
    /**
     * 「ほかの店も」の前置き（F11 US6。ふつうの相談は、渡された店〈すすめた店を除いた一覧〉のうち番号の小さい2店、理由は reasons の順。
     * 3問目の答えが「ほかは無し」なら 0 店〈none〉で、この前置きだけ。きまぐれの相談は pickIntro で1店）
     */
    othersIntro: string;
    /** 3問目の答えにすると「ほかの店も」が 0 店（none）になる試しの答え */
    noOthers: string;
  }
> = {
  ja: {
    greeting: "やあ、おぢだヨ😎🍺 さっき、どて焼き、食べてきたトコ😋",
    choices: [
      ["ひとり", "2〜3人", "失敗する", "遅れる", "形が崩れる"],
      ["がっつり食べたい", "つまみ程度", "反応を崩す", "おぢにおまかせ"],
      ["静かなお店", "にぎやかなお店", "反応を崩す", "ほかは無し"],
    ],
    intro: "それなら、この2軒が、いいと思うヨ😎👍",
    reasons: ["立ち呑みで、サクッと、いけるヨ😃", "つまみが、うまいんダ🍺🍺"],
    reaction: "いいネ😎 わかったヨ🍺",
    pickIntro: "今日は、おぢの、きまぐれで、ここにしたヨ😎",
    othersIntro: "ほかにも、このお店が、あるヨ😃",
    noOthers: "ほかは無し",
  },
  en: {
    greeting: "Hey, it's Oji 😎🍺 Just had some doteyaki lol",
    choices: [
      ["Just me", "Two or three", "Fail", "Delay", "Break the format"],
      ["Very hungry", "Just snacks", "Break the reaction", "Up to Oji"],
      ["Quiet", "Lively", "Break the reaction", "No others"],
    ],
    intro: "Then these two should be good 😎👍",
    reasons: ["Quick standing bar, easy to drop in 😃", "The snacks are great 🍺"],
    reaction: "Nice 😎 Got it 🍺",
    pickIntro: "Today it's Oji's whim: this one 😎",
    othersIntro: "Here are some more 😃",
    noOthers: "No others",
  },
};

/** 質問の囲み（何問目かと質問の文。data-oji-question） */
export function ojiQuestionBox(sheet: Locator): Locator {
  return sheet.locator("[data-oji-question]");
}

/** おぢの反応の吹き出し（data-oji-reaction。F11 US2） */
export function ojiReaction(sheet: Locator): Locator {
  return sheet.locator("[data-oji-reaction]");
}

/** 今の問の選択肢のボタン（質問の囲みのすぐ後の欄の中のボタン） */
export function ojiChoiceButtons(sheet: Locator): Locator {
  return sheet.locator("[data-oji-question] + div").getByRole("button");
}

/** n 問目が出るまで待つ（何問目か〈n/3〉と、2 個以上の選択肢のボタン。質問の文は題材で変わるので、文では待たない） */
export async function expectOjiQuestion(sheet: Locator, n: 1 | 2 | 3): Promise<void> {
  await expect(ojiQuestionBox(sheet).getByText(`${n}/3`, { exact: true })).toBeVisible();
  await expect.poll(() => ojiChoiceButtons(sheet).count()).toBeGreaterThanOrEqual(2);
}

/** 今の問の質問の文（質問の囲みの最後の段落） */
export async function ojiQuestionText(sheet: Locator): Promise<string> {
  return (await ojiQuestionBox(sheet).locator("p").last().innerText()).trim();
}

/** 新しい人（uniqueGoogleSub）としてログインし、path（既定はおぢのボタンがある居酒屋一覧。Issue #67）を開いて動き出すのを待つ */
export async function loginAsNewPerson(page: Page, testInfo: TestInfo, locale: Locale = "ja", path = "/izakayas"): Promise<void> {
  await setE2eLogin(page, { result: "success", googleSub: uniqueGoogleSub(testInfo), name: "合成のおぢの相談者" });
  await open(page, "/", { locale });
  await loginViaNav(page, locale);
  if (path !== "/") await open(page, path, { locale });
  await waitForHydration(page);
  // 居酒屋一覧なら、URL に種が書き込まれるのを待つ（書き込みで開いたシートが閉じないように。F13）
  await waitForSeedIfList(page);
}

/** おぢのボタン（名前 oji.button.label） */
export function ojiButton(page: Page, locale: Locale = "ja"): Locator {
  return page.getByRole("button", { name: OJI_TEXTS[locale].button, exact: true });
}

/** 相談のシート（dialog） */
export function ojiSheet(page: Page, locale: Locale = "ja"): Locator {
  return page.getByRole("dialog", { name: OJI_TEXTS[locale].title, exact: true });
}

/** ボタンを押してシートを開き、1問目が出るまで待つ */
export async function openOjiSheet(page: Page, locale: Locale = "ja"): Promise<Locator> {
  const sheet = await openOjiEntry(page, locale);
  await chooseOjiPickEntry(sheet, locale);
  await expectOjiQuestion(sheet, 1);
  return sheet;
}

/** F25: 入口の大きなボタン（名前はラベルと添え書き。ラベルで始まる） */
export function ojiEntryButton(sheet: Locator, locale: Locale, which: "pick" | "free"): Locator {
  const label = which === "pick" ? OJI_TEXTS[locale].entryPick : OJI_TEXTS[locale].entryFree;
  return sheet.getByRole("button", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) });
}

/** F25: おぢのボタンを押して、入口（「3問で選ぶ」「自由に聞く」）が出るまで待つ */
export async function openOjiEntry(page: Page, locale: Locale = "ja"): Promise<Locator> {
  await waitForHydration(page);
  await waitForSeedIfList(page);
  await ojiButton(page, locale).click();
  const sheet = ojiSheet(page, locale);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText(OJI_TEXTS[locale].entryLead, { exact: true })).toBeVisible();
  return sheet;
}

/** F25: 入口の「3問で選ぶ」を押す（今の相談を始める） */
export async function chooseOjiPickEntry(sheet: Locator, locale: Locale = "ja"): Promise<void> {
  await ojiEntryButton(sheet, locale, "pick").click();
}

/** シートの中の選択肢を押す */
export async function chooseOjiAnswer(sheet: Locator, text: string): Promise<void> {
  await sheet.getByRole("button", { name: text, exact: true }).click();
}

/** おすすめの店（店名の見出しと理由の組）を読む。店ごとの欄は名前が店名の article */
export async function readOjiRecommendations(sheet: Locator): Promise<{ name: string; reason: string }[]> {
  const cards = sheet.getByRole("article");
  const count = await cards.count();
  const result: { name: string; reason: string }[] = [];
  for (let i = 0; i < count; i += 1) {
    const card = cards.nth(i);
    const name = (await card.getByRole("heading").innerText()).trim();
    const reason = (await card.locator("[data-oji-reason]").innerText()).trim();
    result.push({ name, reason });
  }
  return result;
}

/** シートを開き、3問に（それぞれ最初の選べる答えで）答えて、おすすめが出るまで進める（US2 から。1問目の「失敗する」などは選ばない） */
export async function consultUntilRecommended(page: Page, locale: Locale = "ja"): Promise<Locator> {
  const sheet = await openOjiSheet(page, locale);
  const choices = OJI_STUB[locale].choices;
  await chooseOjiAnswer(sheet, choices[0][0]!);
  await expectOjiQuestion(sheet, 2);
  await chooseOjiAnswer(sheet, choices[1][0]!);
  await expectOjiQuestion(sheet, 3);
  await chooseOjiAnswer(sheet, choices[2][0]!);
  await expect(sheet.getByRole("heading", { name: OJI_TEXTS[locale].recommended, exact: true })).toBeVisible();
  return sheet;
}

/** シートの閉じ方（US3 の場面 1。閉じるボタン・Esc・背景） */
export type OjiCloseWay = "button" | "escape" | "backdrop";

/** シートを閉じ、シートが消えるまで待つ */
export async function closeOjiSheet(page: Page, sheet: Locator, way: OjiCloseWay, locale: Locale = "ja"): Promise<void> {
  switch (way) {
    case "button":
      await sheet.getByRole("button", { name: OJI_TEXTS[locale].close, exact: true }).click();
      break;
    case "escape":
      await page.keyboard.press("Escape");
      break;
    case "backdrop":
      // シートは下から出て、画面の上の端は背景（暗くした覆い）
      await page.mouse.click(8, 8);
      break;
  }
  await expect(sheet).toHaveCount(0);
}

/** 始める口（POST /oji/consultations）へ出た要求の requestId を、出た順に集める（US3。開くたびに新しい requestId） */
export function recordOjiStartRequests(page: Page): () => string[] {
  const ids: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" || new URL(request.url()).pathname !== "/oji/consultations") return;
    const body: unknown = request.postDataJSON();
    ids.push(typeof body === "object" && body !== null && "requestId" in body && typeof body.requestId === "string" ? body.requestId : "");
  });
  return () => [...ids];
}

/**
 * 上限の知らせの「いつからまた使えるか」の文（辞書 oji.sheet.retry_at と oji.sheet.retry_time の案。US4。FR-015）。
 * retryAt（429 の本文。ISO 8601）を日本時間（UTC+9。夏時間なし）で出す。変わったら、ここを合わせる
 */
export function ojiRetryAtText(retryAt: string, locale: Locale): string {
  const jst = new Date(new Date(retryAt).getTime() + 9 * 60 * 60 * 1000);
  const month = jst.getUTCMonth() + 1;
  const day = jst.getUTCDate();
  const time = `${jst.getUTCHours()}:${String(jst.getUTCMinutes()).padStart(2, "0")}`;
  if (locale === "ja") return `${month}月${day}日 ${time}（日本時間）から、また相談できます。`;
  const monthName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" }).format(jst);
  return `You can ask again from ${monthName} ${day}, ${time} (Japan time).`;
}

/** 相談の口（/oji/ で始まる道）へ出た要求の数を数える（US4。未ログインでは口を呼ばない。FR-014） */
export function countOjiRequests(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/oji/")) count += 1;
  });
  return () => count;
}

/** 画面の中の fetch で、相談の口に JSON を送り、状態の番号と本文を返す（同じオリジン。CSRF の確かめを通る） */
export async function postOji(page: Page, path: "/oji/consultations" | "/oji/answers" | "/oji/pick" | "/oji/others", body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  return page.evaluate(
    async ({ path, body }) => {
      const response = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return { status: response.status, json: (await response.json()) as Record<string, unknown> };
    },
    { path, body },
  );
}

/** 待つ間の一言の束のどれか1つと、ちょうど一致する（F11 US4。どれが出るかは乱数で決まる） */
export function ojiThinkingPattern(locale: Locale): RegExp {
  const escaped = OJI_TEXTS[locale].thinkingPhrases.map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^(?:${escaped.join("|")})$`);
}
