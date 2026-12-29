// ヘッダーの下の知らせ（Cookie のフラッシュだけ。画面を移った先の知らせ。specs/001-foundation の research.md R-08、
// specs/007-error-notices の research.md R-01・S-01・S-02 の A、data-model.md の 6、contracts/screens.md の 1、tasks.md T024）。
// - 知らせごとに key を替えて、出し直す（同じ文の知らせが続いても読み上げ直す。specs/003-auth-mypage の R-16）
// - 欄の下に出すキー（FIELD_FLASH_KEYS。店の追加で旅程表を選んでいない）は出さない（使う画面が欄の下に出す）
// - 消す時期（2026-12-25 Nao。差分台帳 C-055。計算は app/lib/flash-auto-hide.ts）: root の loader はサイトの中の移動では読み直されないので、
//   何もしないと同じ知らせが出たまま残る。画面の下の帯とそろえ、
//   - 右の閉じるボタン（×、44×44 px、読み上げは「閉じる」）で消す。押したときにボタンにフォーカスがあれば、本文の見出しへ移す
//   - 初めて出した画面から、サイトの中のほかの画面へ移る（戻る・進むを含む）と消す。移ったら閉じたものとして扱い、出した画面に戻っても出し直さない
//   - 成功・お知らせの知らせは、画面が動き出してから 5 秒で消す。指（ポインター）を置いている間と、フォーカスが中にある間は数えるのを止め、離れたら残りから数える。
//     エラー・注意の知らせは時間では消さない（2026-12-25 Nao「1 エラーは消さない」）
//   閉じるボタンは、画面が動き出すまでは場所だけ取って見せない（JavaScript が無いときは、画面を移るたびに読み直すので、次の画面で消える）
import { useEffect, useRef, useState, type FocusEvent } from "react";
import { useLocation } from "react-router";

import { findMainHeading } from "~/components/action-notice-bar";
import { FlashMessage } from "~/components/flash-message";
import { useT } from "~/i18n";
import { FIELD_FLASH_KEYS, type FlashKey, type FlashType } from "~/lib/flash";
import {
  autoHidesFlash,
  createAutoHideTimer,
  hasMovedAway,
  isFlashHidden,
  pauseAutoHide,
  resumeAutoHide,
  type AutoHideTimer,
  type FlashShownAt,
} from "~/lib/flash-auto-hide";

export type ServerFlash = { type: FlashType; key: FlashKey; id: string };

export function FlashArea({ serverFlash }: { serverFlash: ServerFlash | null }) {
  const t = useT();
  const { key: locationKey } = useLocation();
  const flash = serverFlash !== null && !(FIELD_FLASH_KEYS as readonly FlashKey[]).includes(serverFlash.key) ? serverFlash : null;
  const flashId = flash?.id ?? null;

  // 画面が動き出したか（閉じるボタンを見せ、時間を数え始める）
  const [hydrated, setHydrated] = useState(false);
  // 知らせを初めて出した画面（移ったら消すため）
  const [shownAt, setShownAt] = useState<FlashShownAt | null>(null);
  // 閉じた（時間切れを含む）知らせの id
  const [closedId, setClosedId] = useState<string | null>(null);
  // 指を置いている・フォーカスが中にある（数えるのを止める）
  const [pointerInside, setPointerInside] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<AutoHideTimer>(createAutoHideTimer());
  const timerIdRef = useRef<string | null>(null);

  useEffect(() => setHydrated(true), []);

  // 新しい知らせ: 出した画面を覚える。出した画面から移ったら、閉じたものとして扱う（戻ると key が元に戻るため。PR #118 のレビュー）
  useEffect(() => {
    if (flashId === null) return;
    if (shownAt?.id !== flashId) {
      setShownAt({ id: flashId, locationKey });
      return;
    }
    if (hasMovedAway(shownAt, flashId, locationKey)) setClosedId(flashId);
  }, [flashId, locationKey, shownAt]);
  // 新しい知らせ: 止める印を外す（前の知らせを閉じたときの指・フォーカスの印を持ち越さない）
  useEffect(() => {
    setPointerInside(false);
    setFocusInside(false);
  }, [flashId]);

  const hidden = isFlashHidden({ flashId, shownAt, locationKey, closedId });
  const paused = pointerInside || focusInside;
  const timed = flash !== null && autoHidesFlash(flash.type);

  // 成功・お知らせは 5 秒で消す（止めている間は数えない。止めたら残りを覚える）
  useEffect(() => {
    if (!hydrated || flashId === null || !timed || hidden || paused) return;
    if (timerIdRef.current !== flashId) {
      timerIdRef.current = flashId;
      timerRef.current = createAutoHideTimer();
    }
    timerRef.current = resumeAutoHide(timerRef.current, Date.now());
    const handle = window.setTimeout(() => setClosedId(flashId), timerRef.current.remainingMs);
    return () => {
      window.clearTimeout(handle);
      timerRef.current = pauseAutoHide(timerRef.current, Date.now());
    };
  }, [hydrated, flashId, timed, hidden, paused]);

  // 出ている間は、知らせの高さを <html> の --header-flash-height に書く（トップの <main> が最初の画面の高さからこの分を引き、入口の2枚が下のナビに隠れない。
  // 差分台帳 C-058、PR #132 のレビュー）。文の長さ・画面の幅で変わるので測り続け、消えたら外す
  const areaRef = useRef<HTMLDivElement>(null);
  const visible = flash !== null && !hidden;
  useEffect(() => {
    const area = areaRef.current;
    if (!visible || area === null) return;
    const root = document.documentElement;
    const write = () => root.style.setProperty("--header-flash-height", `${area.getBoundingClientRect().height}px`);
    write();
    const observer = new ResizeObserver(write);
    observer.observe(area);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--header-flash-height");
    };
  }, [visible, flashId]);

  if (flash === null || hidden) return null;

  function close() {
    const hadFocus = document.activeElement === closeRef.current;
    setClosedId(flashId);
    if (hadFocus) findMainHeading()?.focus();
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setFocusInside(false);
  }

  return (
    <div
      ref={areaRef}
      data-testid="header-flash"
      className="mx-auto max-w-6xl space-y-2 px-4 pt-4"
      onPointerEnter={() => setPointerInside(true)}
      onPointerLeave={() => setPointerInside(false)}
      onFocus={() => setFocusInside(true)}
      onBlur={handleBlur}
    >
      <FlashMessage
        key={`server-${flash.id}`}
        type={flash.type}
        message={t.flash.messages[flash.key]}
        onClose={close}
        closeLabel={t.action_notice.close}
        closeVisible={hydrated}
        closeRef={closeRef}
      />
    </div>
  );
}
