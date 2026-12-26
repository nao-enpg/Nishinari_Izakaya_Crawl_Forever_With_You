// おぢのボタン（specs/010-oji-consult の contracts/screens.md の 1、research.md R-12、FR-001・FR-001a・FR-012、tasks.md T024）。
// - root の App に置く（Layout には置かない。Layout はエラーページでも使われ、root の ErrorBoundary は App を使わないので、エラーページには出ない）
// - ハイドレーションの後だけ出す（JavaScript が無い環境では出さない）。出すのは居酒屋一覧（/izakayas）だけ（Issue #67。#53 の Nao の要望。
//   前は /login 以外の全画面だった）。ほかの画面では出さず、下の空き（--oji-button-space）も書かない
// - 右下に固定。スマホの幅は下のナビの上（--nav-offset はすでに env(safe-area-inset-bottom) を含むので2重に足さない）、
//   パソコンの幅（--nav-offset が 0）では env(safe-area-inset-bottom) を足す
// - 画面の下の帯（action-notice-bar.tsx）が出ている間は、帯が書く --action-notice-height の分だけ上へ動く（帯とフォーカスがボタンに、ボタンが帯に隠れない。
//   帯の高さは下の余白〈パソコンの幅では iPhone の下の端の余白を含む〉込みなので、パソコンの幅では env(safe-area-inset-bottom) と大きいほうを使う）
// - 直径 72px の白い丸（360px 未満の幅では 64px。カードの文字やハートに重なる面を減らす。2026-12-24。下の空き --oji-button-space は 72px のまま）、縁の線なし。中に /images/oji.png を高さ約 86% で全身が見えるように置き、alt は空（ボタンの名前で伝える）
// - 画面を移ったら（パスかクエリが変わったら。言語の切り替えを含む。ojiLocationKey）シートを閉じる（FR-012、tasks.md T031）。
//   画面の移動で閉じたとき（「詳細を見る」で閉じたときも）は、閉じた後にフォーカスをボタンへ戻さない（Radix の onCloseAutoFocus を止める。
//   移った先の画面の頭からにするため）。閉じるボタン・Esc・背景で閉じたときは、今までどおりボタンへ戻す（FR-002）
// - 下の空き（WCAG 2.4.11。contracts/screens.md の 1）: ボタンを出している間は、<html> に --oji-button-space（ボタンの高さと下の余白）を書く。
//   app/app.css の <body> の下の余白と scroll-padding-bottom、帯（action-notice-bar.tsx）が書く scroll-padding-bottom がこの分を足すので、
//   ページの終わりの内容と Tab で移ったフォーカスがボタンに隠れない。ボタンを出していないとき（ハイドレーションの前・居酒屋一覧でない画面）と、外れたときは消す
// - F16（specs/016-oji-return の research.md R-02・R-03、FR-001・FR-006・FR-007）: 画面を移るたびとハイドレーションの後に、持っていた
//   おすすめの結果（app/lib/oji/return-state.ts）を読み、ログイン中で、持った位置（location.key と URL）と言語が今と同じなら、シートを開いて
//   その結果を渡す（口を呼ばない）。閉じるボタン・Esc・背景で閉じたときと、ログインしていないときは捨てる。ボタンで開いたときは新しい相談
import { useEffect, useRef, useState, type RefObject } from "react";
import { useLocation, useRouteLoaderData } from "react-router";

import { OjiSheet, ojiLocationKey, type OjiSheetState } from "~/components/oji-sheet";
import { Sheet, SheetTrigger } from "~/components/ui/sheet";
import { useLocale, useT } from "~/i18n";
import { clearOjiReturn, ojiReturnStateOf, readOjiReturn, shouldReopenOji } from "~/lib/oji/return-state";
import type { loader as rootLoader } from "~/root";

/** ボタンの分の下の空き（直径 72px と、下の余白 1rem） */
export const OJI_BUTTON_SPACE = "calc(72px + 1rem)";

/**
 * ボタンを出す画面か（居酒屋一覧だけ。Issue #67）。経路と同じく大文字と小文字を区別し、末尾の / は同じ画面として扱う
 */
export function isOjiButtonPage(pathname: string): boolean {
  return pathname === "/izakayas" || pathname === "/izakayas/";
}

/** ボタンを出している間だけ、<html> に --oji-button-space を書く（出さなくなったら・外れたら消す） */
export function useOjiButtonSpace(shown: boolean): void {
  useEffect(() => {
    if (!shown) return;
    const root = document.documentElement;
    root.style.setProperty("--oji-button-space", OJI_BUTTON_SPACE);
    return () => {
      root.style.removeProperty("--oji-button-space");
    };
  }, [shown]);
}

/**
 * 閉じた後のフォーカスの戻し方（Radix の onCloseAutoFocus）。画面の移動で閉じたときは戻さない（preventDefault）。
 * 印（closedByNavigation）は1回で下ろす
 */
export function handleOjiCloseAutoFocus(closedByNavigation: RefObject<boolean>, event: Pick<Event, "preventDefault">): void {
  if (!closedByNavigation.current) return;
  closedByNavigation.current = false;
  event.preventDefault();
}

export function OjiButton() {
  const t = useT();
  const location = useLocation();
  const { pathname } = location;
  const locationKey = ojiLocationKey(location);
  const [hydrated, setHydrated] = useState(false);
  const [open, setOpen] = useState(false);
  const locale = useLocale();
  // ログイン中か（root の loader。無ければ、ログインしていない側にする）
  const signedIn = useRouteLoaderData<typeof rootLoader>("root")?.isLoggedIn ?? false;
  // 戻ったときに出す、持っていた結果と、フォーカスを戻す店（F16。ボタンで開いたときは null）
  const [restore, setRestore] = useState<{ state: Extract<OjiSheetState, { kind: "recommended" | "free" }>; focusShopId: number | null } | null>(null);
  // 画面の移動で閉じたか（閉じた後にフォーカスをボタンへ戻さない）
  const closedByNavigation = useRef(false);
  const shown = hydrated && isOjiButtonPage(pathname);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useOjiButtonSpace(shown);

  // 画面を移ったら閉じる（届いていない応答はシートの側で捨てる）。持っていた結果は捨てない（戻ったら開き直す。F16）
  useEffect(() => {
    if (open) closedByNavigation.current = true;
    setOpen(false);
    setRestore(null);
    // 移ったときだけ（open の変化では動かさない）
  }, [locationKey]);

  // ログインしていないときは、持っていた結果を捨てる（ログアウト・ログイン切れ。F16 の FR-006）
  useEffect(() => {
    if (!signedIn) clearOjiReturn();
  }, [signedIn]);

  // 同じ一覧の履歴の位置に戻ったら（戻る・進む・読み直し）、持っていた結果でシートを開き直す（F16。R-03）。上の「閉じる」の後に動く
  useEffect(() => {
    if (!hydrated) return;
    const record = readOjiReturn();
    if (!shouldReopenOji(record, { key: location.key, pathname, search: location.search, locale, signedIn })) return;
    setRestore({ state: ojiReturnStateOf(record!), focusShopId: record!.focusShopId });
    setOpen(true);
    // 履歴の位置が替わったときとハイドレーションの後だけ
  }, [location.key, hydrated]);

  if (!shown) return null;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        // 閉じるボタン・Esc・背景で閉じたときは、ボタンへ戻し、持っていた結果を捨てる（F16 の FR-006）。ボタンで開いたときは新しい相談
        closedByNavigation.current = false;
        if (!next) clearOjiReturn();
        setRestore(null);
        setOpen(next);
      }}
    >
      <SheetTrigger asChild>
        <button
          type="button"
          className="fixed right-[calc(env(safe-area-inset-right)+1rem)] bottom-[calc(var(--nav-offset)+var(--action-notice-height,0px)+1rem)] z-30 flex size-[72px] max-[359px]:size-16 items-end justify-center overflow-hidden rounded-full bg-white lg:bottom-[calc(max(env(safe-area-inset-bottom),var(--action-notice-height,0px))+1rem)]"
        >
          <img src="/images/oji.png" alt="" width={58} height={124} className="h-[86%] w-auto" />
          <span className="sr-only">{t.oji.button.label}</span>
        </button>
      </SheetTrigger>
      <OjiSheet
        open={open}
        onClose={() => {
          // 「詳細を見る」: この後に画面を移るので、ボタンへ戻さない
          closedByNavigation.current = true;
          setOpen(false);
        }}
        onCloseAutoFocus={(event) => handleOjiCloseAutoFocus(closedByNavigation, event)}
        restore={restore?.state ?? null}
        restoreFocusShopId={restore?.focusShopId ?? null}
      />
    </Sheet>
  );
}
