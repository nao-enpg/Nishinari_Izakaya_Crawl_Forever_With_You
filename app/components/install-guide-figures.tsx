// ホーム画面に追加の手順のシートの図（2026-12-28 Nao「実装に進む」。案C のモック）。
// - 手順の場所がわかるように、ブラウザの画面を簡単にした絵。実機の画面の写しではない
// - 読み上げない（aria-hidden）。手順は文だけで伝わる。図の中の名前は辞書の fig_*（ブラウザの画面の言葉に合わせる）
// - 押すところは、シアン（--primary）の 2px の枠で囲む。光は付けない（docs/design.md の 2）。地は入力欄の地（--input-surface）
// - 押せる要素を置かない（ボタンに見えても div と span）
// - Safari・Chrome でないブラウザ（ios_other・android_other）は、画面がブラウザごとに違うので図を出さない（PR #131 のレビュー）
import { ChevronLeft, Ellipsis, EllipsisVertical, Menu, RotateCw, Share, Smartphone, SquarePlus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useT } from "~/i18n";
import { cn } from "~/lib/utils";

export type InstallSteps = "ios" | "ios_chrome" | "ios_other" | "android" | "android_other";

const ICON = "size-4 shrink-0";
const MARK = "rounded-full border-2 border-primary";

function Figure({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-testid="install-step-figure" aria-hidden="true" className={cn("mt-2 flex flex-col gap-1.5 text-sm", className)}>
      {children}
    </div>
  );
}

/** アドレスバーの形（左右に並ぶ丸いボタンと、真ん中のアドレス欄） */
function Bar({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex h-11 items-center gap-1.5 rounded-full bg-input-surface px-2">
      {left}
      <span className="h-7 min-w-0 flex-1 rounded-full bg-secondary" />
      {right}
    </div>
  );
}

/** 丸いボタン（mark なら押すところの枠） */
function Round({ icon: Icon, mark = false }: { icon: LucideIcon; mark?: boolean }) {
  return (
    <span className={cn("grid size-8 shrink-0 place-items-center text-foreground", mark ? MARK : "text-muted-foreground")}>
      <Icon className={ICON} strokeWidth={1.75} />
    </span>
  );
}

/** メニューやシートの1行（押すところの枠付き） */
function MarkedRow({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <div className="flex min-h-10 items-center gap-2 rounded-lg border-2 border-primary bg-input-surface px-3 py-1.5">
      <Icon className={ICON} strokeWidth={1.75} />
      <span className="min-w-0 break-words">{label}</span>
    </div>
  );
}

/** 右に押すボタンがある行（確認の画面の形） */
function ConfirmRow({ label, button, children }: { label: string; button: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-2 rounded-lg bg-input-surface px-3 py-1.5">
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {children}
      <span className={cn(MARK, "shrink-0 px-3 py-0.5 text-primary")}>{button}</span>
    </div>
  );
}

/** オンになっているスイッチ */
function SwitchOn() {
  return (
    <span className="relative inline-block h-5 w-9 shrink-0 rounded-full bg-primary">
      <span className="absolute top-0.5 right-0.5 size-4 rounded-full bg-primary-foreground" />
    </span>
  );
}

/** 手順ごとの図（steps と 0 から数えた手順の番号）。図の無い手順では何も描かない */
export function InstallStepFigure({ steps, index }: { steps: InstallSteps; index: number }) {
  const t = useT();
  if (steps === "ios_other" || steps === "android_other") return null;
  if (steps === "ios") {
    if (index === 0)
      return (
        <Figure>
          <Bar
            left={
              <>
                <Round icon={ChevronLeft} />
                <Round icon={Menu} mark />
              </>
            }
            right={
              <>
                <Round icon={RotateCw} />
                <Round icon={Ellipsis} />
              </>
            }
          />
          <MarkedRow icon={Share} label={t.pwa_install.fig_share} />
        </Figure>
      );
    if (index === 1)
      return (
        <Figure>
          <MarkedRow icon={SquarePlus} label={t.pwa_install.fig_add_home} />
        </Figure>
      );
    return (
      <Figure>
        <ConfirmRow label={t.pwa_install.fig_web_app} button={t.pwa_install.fig_add}>
          <SwitchOn />
        </ConfirmRow>
      </Figure>
    );
  }
  if (steps === "ios_chrome") {
    if (index === 0)
      return (
        <Figure>
          <Bar right={<Round icon={Share} mark />} />
        </Figure>
      );
    if (index === 1)
      return (
        <Figure>
          <MarkedRow icon={SquarePlus} label={t.pwa_install.fig_add_home} />
        </Figure>
      );
    return (
      <Figure>
        <ConfirmRow label={t.header.title} button={t.pwa_install.fig_add} />
      </Figure>
    );
  }
  if (index === 0)
    return (
      <Figure>
        <Bar right={<Round icon={EllipsisVertical} mark />} />
      </Figure>
    );
  if (index === 1)
    return (
      <Figure>
        <MarkedRow icon={Smartphone} label={t.pwa_install.fig_install_menu} />
      </Figure>
    );
  return (
    <Figure>
      <ConfirmRow label={t.header.title} button={t.pwa_install.fig_install} />
    </Figure>
  );
}
