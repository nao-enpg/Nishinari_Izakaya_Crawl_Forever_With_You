// ナビ（specs/009-design-refresh の FR-006〜FR-008、contracts/screens.md の 1・2、research.md R-03・R-06・R-08、data-model.md の 2・3、docs/design.md の 6、tasks.md T015）。
// - 項目は navItems（app/lib/nav-items.ts）の1か所で決める（ホーム・さがす・旅程表・4つ目）。4つ目は未ログインなら「ログイン」、ログイン中なら「マイページ」
// - 2つの描き方。どちらも名前 nav.label の <nav>。画面の幅ごとに片方だけが見え、もう片方は display: none で読み上げにも出ない
//   - variant="header": ヘッダーの中。パソコンの幅（1024px 以上）だけ（hidden lg:flex）。4項目をアイコンと文字で並べる
//   - variant="bottom": root で <header> の外に置き、画面の下に貼り付く。スマホとタブレットの幅（1024px 未満）だけ（lg:hidden）。
//     4項目ともアイコンと小さな文字（13px）。今いる項目は光で分ける（2026-12-24 Nao が改善点の16を採用。差分台帳 C-046。
//     F9 では今いる項目だけ文字を出し、ほかは見えない文字〈sr-only〉だった）。押せる大きさは 48×44px 以上。
//     iPhone の下の端の余白（env(safe-area-inset-bottom)）と、横向きの左右の安全域（env(safe-area-inset-left・right)）を足す。
//     <header> の中に置かないのは、ヘッダーの backdrop-blur が fixed の基準になるため
// - 1〜3 と「マイページ」は LocaleLink（言語の指定を保つ。D-008）。「ログイン」は navItems が組み立てた href のふつうのリンク（その場で Google のログインを始めない。FR-020）
// - 今いる項目は aria-current="page"。シアンの明るい側の文字と、中の光（--glow。docs/design.md の 2）
// - 入力中（スマホのキーボードが出ているとき）は、下のナビを隠す（見た目を消して inert）。次の3つがそろったときだけ（R-03）:
//   フォーカスが入力欄（文字を打つ input・textarea・select・contenteditable。checkbox・radio・ボタンの類・range・color・file の input は除く）にある、
//   visualViewport の高さが読み込んでからの innerHeight の最大の 75% 未満、visualViewport の拡大率がほぼ 1（ピンチで拡大しただけでは隠さない）。
//   画面の向きが変わったら（orientationchange か innerWidth の変化）、innerHeight の最大をそのときの値に取り直す（T039 のレビュー）。
//   JavaScript が無いときは隠さない（サーバーの描画は隠さない形）。判定は app/lib/keyboard-area.ts（おぢのシートと共通）
import { Home, LogIn, Route, Search, UserRound, type LucideIcon } from "lucide-react";
import { useLocation, useRouteLoaderData } from "react-router";

import { LocaleLink } from "~/components/locale-link";
import { useLocale, useT, type Messages } from "~/i18n";
import { useTypingWithKeyboard } from "~/lib/keyboard-area";
import { navItems, type NavItem } from "~/lib/nav-items";
import { cn } from "~/lib/utils";
import type { loader } from "~/root";

const ICONS: Record<NavItem["icon"], LucideIcon> = { Home, Search, Route, UserRound, LogIn };

/** 線の太さ（docs/design.md の 5、R-08） */
const ICON_STROKE_WIDTH = 1.75;

/** 項目の名前（辞書のキーから引く。道筋を省略せずに書く〈test/i18n.test.ts が探す〉） */
function labelOf(t: Messages, labelKey: string): string {
  switch (labelKey) {
    case "nav.home":
      return t.nav.home;
    case "nav.search":
      return t.nav.search;
    case "nav.plans":
      return t.nav.plans;
    case "nav.login":
      return t.nav.login;
    case "header.mypage":
      return t.header.mypage;
    default:
      throw new Error(`ナビの項目の名前が辞書に無い: ${labelKey}`);
  }
}

/** 今の画面のナビの項目 */
function useNavItems(): NavItem[] {
  const { pathname, search } = useLocation();
  const locale = useLocale();
  // エラーページでは loader のデータが無いことがある（無ければ、ログインしていない側を出す）
  const signedIn = useRouteLoaderData<typeof loader>("root")?.isLoggedIn ?? false;
  return navItems({ pathname, search, locale, signedIn });
}

/** 項目のリンク（「ログイン」は組み立てた href のふつうのリンク。ほかは言語を保つ LocaleLink） */
function NavLink({ item, className, children }: { item: NavItem; className: string; children: React.ReactNode }) {
  const current = item.current ? ("page" as const) : undefined;
  if (item.icon === "LogIn") {
    return (
      <a href={item.href} aria-current={current} className={className}>
        {children}
      </a>
    );
  }
  return (
    <LocaleLink to={item.href} aria-current={current} className={className}>
      {children}
    </LocaleLink>
  );
}

/** 今いる項目の文字の光（中。docs/design.md の 2） */
const CURRENT_TEXT = "text-primary-strong [text-shadow:var(--glow)]";
/** 今いる項目のアイコンの光 */
const CURRENT_ICON = "[filter:drop-shadow(var(--glow))]";

export function BottomNav({ variant }: { variant: "header" | "bottom" }) {
  return variant === "header" ? <HeaderNav /> : <BottomBar />;
}

/** ヘッダーの中の描き方（パソコンの幅だけ。4項目をアイコンと文字で並べる） */
function HeaderNav() {
  const t = useT();
  const items = useNavItems();
  return (
    <nav aria-label={t.nav.label} className="hidden lg:flex">
      <ul className="flex items-center gap-1">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          return (
            <li key={item.id}>
              <NavLink
                item={item}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm whitespace-nowrap",
                  item.current ? CURRENT_TEXT : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className={cn("size-4 shrink-0", item.current && CURRENT_ICON)} />
                <span>{labelOf(t, item.labelKey)}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** 画面の下に貼り付く描き方（スマホの幅だけ）。入力中は隠して inert */
function BottomBar() {
  const t = useT();
  const items = useNavItems();
  const hidden = useTypingWithKeyboard();
  return (
    <nav
      aria-label={t.nav.label}
      inert={hidden}
      className={cn(
        // 高さはちょうど --nav-offset（上の線と下の端の余白を含む）。帯（F7）の bottom・本文の下の余白と同じ値にそろえ、1px もはみ出さない。
        // fixed なので <body> の左右の安全域の余白（app/app.css）を受けない。地は画面の端まで、項目は左右の安全域の内側に置く（T039 のレビュー）
        "fixed inset-x-0 bottom-0 z-40 h-(--nav-offset) border-t bg-header pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur-sm lg:hidden",
        hidden && "invisible",
      )}
    >
      <ul className="mx-auto grid h-full max-w-md grid-cols-4">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const label = labelOf(t, item.labelKey);
          return (
            <li key={item.id} className="flex">
              <NavLink
                item={item}
                className={cn(
                  "flex min-h-11 min-w-12 flex-1 flex-col items-center justify-center gap-0.5 text-[13px]",
                  item.current ? CURRENT_TEXT : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon aria-hidden="true" strokeWidth={ICON_STROKE_WIDTH} className={cn("size-6 shrink-0", item.current && CURRENT_ICON)} />
                {/* 4項目とも文字を出す（C-046）。狭い幅（320px）でも1行に収める */}
                <span className="whitespace-nowrap">{label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
