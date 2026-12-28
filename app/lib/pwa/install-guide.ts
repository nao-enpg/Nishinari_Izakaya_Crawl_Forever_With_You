// ホーム画面に追加の案内を出すかの判定（specs/021-pwa-install の research.md R-03、FR-007・FR-008）。
// 外の部品を読み込まない純粋な関数。ブラウザの中だけで呼ぶ（サーバーでは判定しない。描画の食い違いを作らない。A-002 の判定と同じ考え方）。
// - hidden: 出さない（ホーム画面から開いている・アプリ内ブラウザ・確認を出せないパソコン）
// - prompt: ブラウザの追加の確認（beforeinstallprompt）を出す
// - ios: iPhone・iPad の Safari の、ページメニューの「共有」からの手順を出す（iOS にはサイトから出せる確認が無い）
// - ios_chrome: iPhone・iPad の Chrome（UA に CriOS）の、アドレスバーの右の共有ボタンからの手順を出す（2026-12-28 Nao「実装に進む」。案C）。
//   Chrome のほかの iOS のブラウザ（Edge など）は今までどおり ios
// - android: ブラウザのメニューからの手順を出す（Android で確認を出せないとき）
import { isInAppBrowser } from "~/lib/auth/in-app-browser";

export type InstallGuide = "hidden" | "prompt" | "ios" | "ios_chrome" | "android";

export type InstallGuideInput = {
  userAgent: string;
  /** navigator.maxTouchPoints（Mac を名乗る iPadOS を見分ける） */
  maxTouchPoints: number;
  /** ホーム画面から開いている（display-mode: standalone か navigator.standalone） */
  standalone: boolean;
  /** 追加の確認のイベントを持っている */
  hasPrompt: boolean;
};

function isIos(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS 13 以降の Safari は Mac を名乗る。タッチがあれば iPad とみなす
  return userAgent.includes("Macintosh") && maxTouchPoints > 1;
}

export function decideInstallGuide(input: InstallGuideInput): InstallGuide {
  if (input.standalone) return "hidden";
  if (isInAppBrowser(input.userAgent)) return "hidden";
  if (input.hasPrompt) return "prompt";
  if (isIos(input.userAgent, input.maxTouchPoints)) return input.userAgent.includes("CriOS/") ? "ios_chrome" : "ios";
  if (input.userAgent.includes("Android")) return "android";
  // 確認を出せないパソコンには出さない（S-02 の A）
  return "hidden";
}
