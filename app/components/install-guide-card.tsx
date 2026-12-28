// ホーム画面に追加の1行と手順のシート（specs/021-pwa-install の FR-006〜FR-010、research.md R-03〜R-05）。
// - マイページの一番下（サイトの情報へのリンクの上）に、1行の形（アイコン・「ホーム画面に追加」・「>」。説明の一文は読み上げだけ）で置く（差分台帳 C-046、UI 改善案の2）。
//   はじめはトップの入口のカードの下にもカードの形で置いていたが、2026-12-25 Nao の「pwaの案内はマイページにもうあるので外す」で外し、カードの形も消した
// - サーバーの描画と、画面が動き出す前・JavaScript が無いときは何も描かない（空の要素も置かない）。動き出してから、端末を見て出すかを決める
// - 「ホーム画面に追加」を押すと、ブラウザの追加の確認を出せるならそれを出す。出せない（または1回使った）ときは、端末ごとの手順を下から出るシートで見せる
// - 追加が済んだら（appinstalled）、カードを消す
// - 見た目は docs/design.md の決まり（カードの地・線・角 12px・中の余白 16px、主なボタン）。説明とボタンは真ん中に寄せる。光は付けない
// - シートは今の Sheet（radix の Dialog）。開くとシートの中へ移る。Trigger を使わず open で開け閉めするので、Radix は閉じた後に戻す先を持たない。
//   onCloseAutoFocus で「ホーム画面に追加」のボタンへ自分で戻す（FR-009。レビューの高-1）
// - ブラウザの確認（prompt）が失敗したときは、手順のシートへ進む（レビューの中-3）。パソコンは確認を1回使うとカードが消える（手順が無いため。spec の Edge Cases）
// - 手順は、iPhone・iPad の Safari、iPhone・iPad の Chrome、Android の Chrome の3種類を、iOS 27 と今の Chrome の画面に合わせ、手順ごとに注意の一文と図を添える
//   （2026-12-28 Nao「実装に進む」。案C のモック。図は install-guide-figures.tsx で、読み上げない）。
//   ほかのブラウザ（iPhone・iPad の Edge・Firefox など、Android の Samsung Internet・Firefox など）は、どれにも合う言い方で図を付けない（PR #131 のレビュー）
import { ChevronRight, Smartphone } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { InstallStepFigure, type InstallSteps } from "~/components/install-guide-figures";
import { LIST_ROW_CHEVRON_CLASS, LIST_ROW_CLASS, LIST_ROW_ICON_CLASS } from "~/components/list-row";
import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { useT } from "~/i18n";
import { decideInstallGuide, type InstallGuide } from "~/lib/pwa/install-guide";
import { INITIAL_INSTALL_PROMPT_SNAPSHOT, installPromptStore, type InstallPromptSnapshot } from "~/lib/pwa/install-prompt";

type Device = { userAgent: string; maxTouchPoints: number; standalone: boolean };

const noopSubscribe = () => () => {};
const initialSnapshot = (): InstallPromptSnapshot => INITIAL_INSTALL_PROMPT_SNAPSHOT;

/** ホーム画面から開いているか（Chrome などは display-mode、iPhone・iPad の Safari は navigator.standalone） */
function isStandalone(): boolean {
  const media = typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches;
  return media || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** 出す手順の種類。確認（prompt）を出せなかったときは、今までどおり Android の Chrome の手順 */
function stepsFor(guide: InstallGuide): InstallSteps {
  return guide === "ios" || guide === "ios_chrome" || guide === "ios_other" || guide === "android_other" ? guide : "android";
}

export function InstallGuideCard({ className }: { className?: string }) {
  const t = useT();
  const textId = useId();
  // 画面が動き出してから端末を読む（サーバーと最初の描画では null。何も描かない）
  const [device, setDevice] = useState<Device | null>(null);
  useEffect(() => {
    setDevice({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints ?? 0, standalone: isStandalone() });
  }, []);
  const store = installPromptStore;
  const snapshot = useSyncExternalStore(store?.subscribe ?? noopSubscribe, store?.getSnapshot ?? initialSnapshot, initialSnapshot);
  // 手順のシート（開いていないときは null）
  const [steps, setSteps] = useState<InstallSteps | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  if (device === null || snapshot.installed) return null;
  const guide: InstallGuide = decideInstallGuide({ ...device, hasPrompt: snapshot.hasPrompt });
  if (guide === "hidden") return null;

  async function onClick() {
    if (guide === "prompt" && store) {
      try {
        if (await store.prompt()) return;
      } catch {
        // 確認を出せなかった（ブラウザが断った）。手順へ進む
      }
    }
    setSteps(stepsFor(guide));
  }

  // 手順の文と、その下の注意の一文（無いときは null）
  const items: { text: string; note: string | null }[] =
    steps === "ios"
      ? [
          { text: t.pwa_install.ios_step1, note: t.pwa_install.ios_step1_note },
          { text: t.pwa_install.ios_step2, note: t.pwa_install.ios_step2_note },
          { text: t.pwa_install.ios_step3, note: null },
        ]
      : steps === "ios_chrome"
        ? [
            { text: t.pwa_install.ios_chrome_step1, note: null },
            { text: t.pwa_install.ios_step2, note: t.pwa_install.ios_step2_note },
            { text: t.pwa_install.ios_chrome_step3, note: null },
          ]
        : steps === "ios_other"
          ? [
              { text: t.pwa_install.ios_other_step1, note: null },
              { text: t.pwa_install.ios_step2, note: t.pwa_install.ios_step2_note },
              { text: t.pwa_install.ios_other_step3, note: null },
            ]
          : steps === "android_other"
            ? [
                { text: t.pwa_install.android_other_step1, note: null },
                { text: t.pwa_install.android_other_step2, note: null },
                { text: t.pwa_install.android_other_step3, note: null },
              ]
            : [
            { text: t.pwa_install.android_step1, note: t.pwa_install.android_step1_note },
            { text: t.pwa_install.android_step2, note: null },
            { text: t.pwa_install.android_step3, note: null },
          ];

  const sheet = (
    <Sheet open={steps !== null} onOpenChange={(open) => !open && setSteps(null)}>
      {/* 右上の ✕ は出さない（下の「閉じる」と同じ名前のボタンが2つにならないように）。Esc と外側を押しても閉じる */}
      <SheetContent
        aria-describedby={undefined}
        className="h-auto max-h-[75svh] overflow-auto"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          buttonRef.current?.focus();
        }}
      >
        <SheetHeader className="border-b">
          <SheetTitle>{t.pwa_install.title}</SheetTitle>
        </SheetHeader>
        <div className="space-y-4 p-4">
          <ol className="list-decimal space-y-4 pl-6 text-base leading-relaxed">
            {items.map((item, index) => (
              <li key={item.text}>
                {item.text}
                {item.note !== null && <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{item.note}</span>}
                {steps !== null && <InstallStepFigure steps={steps} index={index} />}
              </li>
            ))}
          </ol>
          {(steps === "ios" || steps === "ios_chrome" || steps === "ios_other") && <p className="text-sm leading-relaxed text-muted-foreground">{t.pwa_install.ios_note}</p>}
          <Button type="button" size="lg" className="w-full" onClick={() => setSteps(null)}>
            {t.pwa_install.close}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );

  return (
    <section aria-label={t.pwa_install.label} className={className}>
      <button ref={buttonRef} type="button" aria-describedby={textId} onClick={onClick} className={LIST_ROW_CLASS}>
        <Smartphone aria-hidden="true" strokeWidth={1.75} className={LIST_ROW_ICON_CLASS} />
        <span>{t.pwa_install.button}</span>
        <ChevronRight aria-hidden="true" strokeWidth={1.75} className={LIST_ROW_CHEVRON_CLASS} />
      </button>
      {/* 説明の一文は見た目に出さず、ボタンの説明として読み上げる */}
      <span id={textId} className="sr-only">
        {t.pwa_install.text}
      </span>
      {sheet}
    </section>
  );
}
