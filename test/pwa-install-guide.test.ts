// ホーム画面に追加の案内を出すかの判定と、追加の確認のイベントの置き場（specs/021-pwa-install の research.md R-03・R-04、FR-007・FR-008、tasks.md T003）。
// - decideInstallGuide: ホーム画面から開いている・アプリ内ブラウザでは出さない。確認を出せるなら prompt。iPhone・iPad は Safari が ios、Chrome が ios_chrome、
//   ほかのブラウザ（Edge・Firefox・Google アプリなど）が ios_other。Android は Chrome が android、ほか（Samsung Internet・Firefox など）が android_other。
//   パソコンは出さない（S-02 の A）。ブラウザごとの分け方は 2026-12-28 Nao「実装に進む」（案C）と PR #131 のレビューで決めた
// - createInstallPromptStore: beforeinstallprompt を止めて持ち、1回だけ使える。appinstalled で捨てて「追加済み」にする
import { describe, expect, it, vi } from "vitest";

import { decideInstallGuide, type InstallGuideInput } from "../app/lib/pwa/install-guide";
import { createInstallPromptStore } from "../app/lib/pwa/install-prompt";

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  ipadChrome:
    "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iphoneEdge:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.2903.68 Mobile/15E148 Safari/605.1.15",
  iphoneFirefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15",
  // Google アプリの中のブラウザ（GSA）
  iphoneGoogleApp:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/346.0.704810410 Mobile/15E148 Safari/604.1",
  // iPad の Chrome のパソコン用サイトの表示（Mac を名乗るが CriOS がある）
  ipadChromeDesktop:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Safari/604.1",
  androidSamsung:
    "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
  androidEdge:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.2903.87",
  ipadOld:
    "Mozilla/5.0 (iPad; CPU OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
  // iPadOS 13 以降の Safari は、パソコンの Mac を名乗る
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  windowsChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  iphoneX:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.70",
  androidLine:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Line/14.20.0",
};

function input(overrides: Partial<InstallGuideInput>): InstallGuideInput {
  return { userAgent: UA.iphoneSafari, maxTouchPoints: 5, standalone: false, hasPrompt: false, ...overrides };
}

describe("decideInstallGuide（R-03）", () => {
  it("iPhone の Safari は ios（ページメニューの共有からの手順）", () => {
    expect(decideInstallGuide(input({}))).toBe("ios");
  });

  it("iPhone・iPad の Chrome は ios_chrome（アドレスバーの右の共有からの手順。UA の CriOS で見分ける）", () => {
    expect(decideInstallGuide(input({ userAgent: UA.iphoneChrome }))).toBe("ios_chrome");
    expect(decideInstallGuide(input({ userAgent: UA.ipadChrome }))).toBe("ios_chrome");
  });

  it("iPad の Chrome のパソコン用サイトの表示（Mac を名乗る）も、タッチがあれば ios_chrome", () => {
    expect(decideInstallGuide(input({ userAgent: UA.ipadChromeDesktop, maxTouchPoints: 5 }))).toBe("ios_chrome");
  });

  it("iPhone の Safari・Chrome でないブラウザ（Edge・Firefox・Google アプリ）は ios_other（どのブラウザにも合う言い方）", () => {
    expect(decideInstallGuide(input({ userAgent: UA.iphoneEdge }))).toBe("ios_other");
    expect(decideInstallGuide(input({ userAgent: UA.iphoneFirefox }))).toBe("ios_other");
    expect(decideInstallGuide(input({ userAgent: UA.iphoneGoogleApp }))).toBe("ios_other");
  });

  it("iPhone の Chrome でも、ホーム画面から開いているときとアプリ内ブラウザでは出さない", () => {
    expect(decideInstallGuide(input({ userAgent: UA.iphoneChrome, standalone: true }))).toBe("hidden");
    expect(decideInstallGuide(input({ userAgent: `${UA.iphoneChrome} Line/14.20.0` }))).toBe("hidden");
  });

  it("iPad は ios（古い iPad の UA も、Mac を名乗るがタッチのある iPadOS も）", () => {
    expect(decideInstallGuide(input({ userAgent: UA.ipadOld }))).toBe("ios");
    expect(decideInstallGuide(input({ userAgent: UA.macSafari, maxTouchPoints: 5 }))).toBe("ios");
  });

  it("タッチの無い Mac の Safari は出さない（パソコン。S-02 の A）", () => {
    expect(decideInstallGuide(input({ userAgent: UA.macSafari, maxTouchPoints: 0 }))).toBe("hidden");
  });

  it("Android の Chrome で確認を出せないときは android（Chrome のメニューからの手順）", () => {
    expect(decideInstallGuide(input({ userAgent: UA.androidChrome }))).toBe("android");
  });

  it("Android の Chrome でないブラウザ（Samsung Internet・Firefox・Edge）は android_other（どのブラウザにも合う言い方）", () => {
    expect(decideInstallGuide(input({ userAgent: UA.androidSamsung }))).toBe("android_other");
    expect(decideInstallGuide(input({ userAgent: UA.androidFirefox }))).toBe("android_other");
    expect(decideInstallGuide(input({ userAgent: UA.androidEdge }))).toBe("android_other");
  });

  it("Android の Chrome でないブラウザでも、確認を出せるときは prompt", () => {
    expect(decideInstallGuide(input({ userAgent: UA.androidSamsung, hasPrompt: true }))).toBe("prompt");
  });

  it("確認を出せるときは prompt（Android でもパソコンでも）", () => {
    expect(decideInstallGuide(input({ userAgent: UA.androidChrome, hasPrompt: true }))).toBe("prompt");
    expect(decideInstallGuide(input({ userAgent: UA.windowsChrome, maxTouchPoints: 0, hasPrompt: true }))).toBe("prompt");
  });

  it("確認を出せないパソコンは出さない（S-02 の A）", () => {
    expect(decideInstallGuide(input({ userAgent: UA.windowsChrome, maxTouchPoints: 0 }))).toBe("hidden");
  });

  it("ホーム画面から開いているときは、どの端末でも出さない", () => {
    expect(decideInstallGuide(input({ standalone: true }))).toBe("hidden");
    expect(decideInstallGuide(input({ userAgent: UA.androidChrome, standalone: true, hasPrompt: true }))).toBe("hidden");
  });

  it("アプリ内ブラウザ（A-002 の一覧）では出さない", () => {
    expect(decideInstallGuide(input({ userAgent: UA.iphoneX }))).toBe("hidden");
    expect(decideInstallGuide(input({ userAgent: UA.androidLine, hasPrompt: true }))).toBe("hidden");
  });
});

/** beforeinstallprompt の偽物（prompt と userChoice を持つ） */
function fakeBeforeInstallPrompt() {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  };
  event.prompt = vi.fn(async () => {});
  event.userChoice = Promise.resolve({ outcome: "dismissed" as const });
  return event;
}

describe("createInstallPromptStore（R-04）", () => {
  it("はじめは確認を持たず、追加済みでもない", () => {
    const store = createInstallPromptStore(new EventTarget());
    expect(store.getSnapshot()).toEqual({ hasPrompt: false, installed: false });
  });

  it("beforeinstallprompt を止めて持ち、購読者に知らせる", () => {
    const target = new EventTarget();
    const store = createInstallPromptStore(target);
    const listener = vi.fn();
    store.subscribe(listener);
    const event = fakeBeforeInstallPrompt();
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(store.getSnapshot()).toEqual({ hasPrompt: true, installed: false });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("状態が変わらない間は、同じオブジェクトを返す（useSyncExternalStore のため）", () => {
    const store = createInstallPromptStore(new EventTarget());
    expect(store.getSnapshot()).toBe(store.getSnapshot());
  });

  it("確認は1回だけ使える（prompt を呼び、持っていたイベントを捨てる）", async () => {
    const target = new EventTarget();
    const store = createInstallPromptStore(target);
    const event = fakeBeforeInstallPrompt();
    target.dispatchEvent(event);
    await expect(store.prompt()).resolves.toBe(true);
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toEqual({ hasPrompt: false, installed: false });
    await expect(store.prompt()).resolves.toBe(false);
    expect(event.prompt).toHaveBeenCalledTimes(1);
  });

  it("appinstalled で持っていた確認を捨て、追加済みにする", () => {
    const target = new EventTarget();
    const store = createInstallPromptStore(target);
    target.dispatchEvent(fakeBeforeInstallPrompt());
    target.dispatchEvent(new Event("appinstalled"));
    expect(store.getSnapshot()).toEqual({ hasPrompt: false, installed: true });
  });

  it("購読をやめた後は知らせない", () => {
    const target = new EventTarget();
    const store = createInstallPromptStore(target);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    target.dispatchEvent(fakeBeforeInstallPrompt());
    expect(listener).not.toHaveBeenCalled();
  });
});
