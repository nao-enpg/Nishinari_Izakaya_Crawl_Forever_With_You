// ホーム画面に追加の案内を出すかの判定（specs/021-pwa-install の research.md R-03、FR-007・FR-008）。
// 外の部品を読み込まない純粋な関数。ブラウザの中だけで呼ぶ（サーバーでは判定しない。描画の食い違いを作らない。A-002 の判定と同じ考え方）。
// - hidden: 出さない（ホーム画面から開いている・アプリ内ブラウザ・確認を出せないパソコン）
// - prompt: ブラウザの追加の確認（beforeinstallprompt）を出す
// - ios: iPhone・iPad の Safari の、ページメニューの「共有」からの手順を出す（iOS にはサイトから出せる確認が無い）
// - ios_chrome: iPhone・iPad の Chrome（UA に CriOS）の、アドレスバーの右の共有ボタンからの手順を出す（2026-12-28 Nao「実装に進む」。案C）
// - ios_other: iPhone・iPad のほかのブラウザ（Edge・Firefox・Google アプリなど）。どのブラウザにも合う言い方の手順を出す（PR #131 のレビュー）
// - android: Android の Chrome の、メニュー（︙）からの手順を出す（確認を出せないとき）
// - android_other: Android のほかのブラウザ（Samsung Internet・Firefox・Edge など）。どのブラウザにも合う言い方の手順を出す（PR #131 のレビュー）
// Safari と Chrome は UA の印で見分ける。印の無い Chrome 系（Brave など）は見分けられず、Safari・Chrome の手順になる
import { isInAppBrowser } from "~/lib/auth/in-app-browser";

export type InstallGuide = "hidden" | "prompt" | "ios" | "ios_chrome" | "ios_other" | "android" | "android_other";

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

/** iOS の Safari でないブラウザの印（Chrome は CriOS で別に見分ける） */
const IOS_OTHER_MARKERS = ["FxiOS/", "EdgiOS/", "OPiOS/", "OPT/", "GSA/", "YaBrowser/", "DuckDuckGo/", "Focus/"];
/** Android の Chrome の UA に Chrome/ と並んで付く、ほかのブラウザの印 */
const ANDROID_OTHER_MARKERS = ["SamsungBrowser/", "EdgA/", "OPR/", "YaBrowser/", "UCBrowser/", "MiuiBrowser/", "HuaweiBrowser/", "Vivaldi/", "DuckDuckGo/"];

function iosGuide(userAgent: string): InstallGuide {
  if (userAgent.includes("CriOS/")) return "ios_chrome";
  if (IOS_OTHER_MARKERS.some((marker) => userAgent.includes(marker))) return "ios_other";
  // Safari は「Version/」と「Safari/」を持つ（iPhone・iPad の Safari、Mac を名乗る iPadOS の Safari）
  return userAgent.includes("Version/") && userAgent.includes("Safari/") ? "ios" : "ios_other";
}

function androidGuide(userAgent: string): InstallGuide {
  if (!userAgent.includes("Chrome/") || ANDROID_OTHER_MARKERS.some((marker) => userAgent.includes(marker))) return "android_other";
  return "android";
}

export function decideInstallGuide(input: InstallGuideInput): InstallGuide {
  if (input.standalone) return "hidden";
  if (isInAppBrowser(input.userAgent)) return "hidden";
  if (input.hasPrompt) return "prompt";
  if (isIos(input.userAgent, input.maxTouchPoints)) return iosGuide(input.userAgent);
  if (input.userAgent.includes("Android")) return androidGuide(input.userAgent);
  // 確認を出せないパソコンには出さない（S-02 の A）
  return "hidden";
}
