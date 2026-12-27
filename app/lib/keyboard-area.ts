// スマホのキーボードが出ている間の、見えている範囲（下のナビを隠す・おぢのシートを収めるのに使う。F9 の research.md R-03、差分台帳 A-005）。
// - キーボードが出ているとみなすのは、次の3つがそろったときだけ: フォーカスが入力欄（文字を打つ input・textarea・select・contenteditable）にある、
//   visualViewport の高さが読み込んでからの innerHeight の最大の 75% 未満、visualViewport の拡大率がほぼ 1（ピンチで拡大しただけでは出ていないとみなす）
// - iPhone は、キーボードが出ると見える範囲（visualViewport）だけが縮み、上へずれる（offsetTop）。fixed の要素は動かないので、上の位置と高さを返す
import { useEffect, useState } from "react";

/** 見えている範囲（fixed の基準から見た上の位置と高さ。px の整数） */
export type KeyboardArea = { top: number; height: number };

/** 文字を打たない input の type（フォーカスがあってもキーボードが出ない。T039 のレビュー） */
const NON_TEXT_INPUT_TYPES = ["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"];
/** 文字を打つ input（type が上の一覧に無いもの。type が無い・知らない値は text として扱う） */
const TEXT_INPUT_SELECTOR = `input${NON_TEXT_INPUT_TYPES.map((type) => `:not([type="${type}" i])`).join("")}`;

/** 入力欄か（R-03。キーボードが出る要素） */
function isTextEntry(element: Element | null): boolean {
  if (element === null) return false;
  if (element instanceof HTMLElement && element.isContentEditable) return true;
  return element.matches(`${TEXT_INPUT_SELECTOR}, textarea, select`);
}

/** 拡大率がほぼ 1 とみなす幅 */
const SCALE_TOLERANCE = 0.05;
/** キーボードが出ているとみなす高さの割合（読み込んでからの innerHeight の最大に対して） */
const KEYBOARD_HEIGHT_RATIO = 0.75;

/** 今の値から、キーボードが出ている間の見えている範囲を決める（出ていなければ null） */
export function keyboardAreaOf(input: { textEntry: boolean; height: number; offsetTop: number; scale: number; maxInnerHeight: number }): KeyboardArea | null {
  const keyboard = input.height < input.maxInnerHeight * KEYBOARD_HEIGHT_RATIO;
  const zoomed = Math.abs(input.scale - 1) > SCALE_TOLERANCE;
  if (!input.textEntry || !keyboard || zoomed) return null;
  return { top: Math.round(input.offsetTop), height: Math.round(input.height) };
}

/** キーボードの出入りを見張り、見えている範囲を知らせる（始めに1回と、変わりうるたび）。戻り値で見張りをやめる */
function watchKeyboardArea(onChange: (area: KeyboardArea | null) => void): () => void {
  const visual = window.visualViewport;
  if (!visual) return () => {};
  let maxInnerHeight = window.innerHeight;
  let lastInnerWidth = window.innerWidth;
  let frame = 0;
  const evaluate = () => {
    // 画面の向きが変わった（幅が変わった）ら、高さの最大を今の値に取り直す（縦の向きの最大のまま横の向きで比べると、いつも隠れるため）
    if (window.innerWidth !== lastInnerWidth) {
      lastInnerWidth = window.innerWidth;
      maxInnerHeight = window.innerHeight;
    }
    maxInnerHeight = Math.max(maxInnerHeight, window.innerHeight);
    onChange(
      keyboardAreaOf({ textEntry: isTextEntry(document.activeElement), height: visual.height, offsetTop: visual.offsetTop, scale: visual.scale, maxInnerHeight }),
    );
  };
  // フォーカスが移る途中（focusout の時点）は、まだ次の要素にフォーカスが無いので、描画の前にまとめて決める
  const evaluateLater = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(evaluate);
  };
  // 向きが変わったとき: その時点ではまだ幅と高さが古いことがあるので、描画の前に決める（幅の変化で最大を取り直す）
  const onOrientationChange = () => {
    lastInnerWidth = Number.NaN;
    evaluateLater();
  };
  visual.addEventListener("resize", evaluate);
  visual.addEventListener("scroll", evaluate);
  window.addEventListener("resize", evaluate);
  window.addEventListener("orientationchange", onOrientationChange);
  document.addEventListener("focusin", evaluateLater);
  document.addEventListener("focusout", evaluateLater);
  evaluate();
  return () => {
    cancelAnimationFrame(frame);
    visual.removeEventListener("resize", evaluate);
    visual.removeEventListener("scroll", evaluate);
    window.removeEventListener("resize", evaluate);
    window.removeEventListener("orientationchange", onOrientationChange);
    document.removeEventListener("focusin", evaluateLater);
    document.removeEventListener("focusout", evaluateLater);
  };
}

/** スマホのキーボードが出ていて、入力欄に打っているか。サーバーの描画と、動き出す前は false */
export function useTypingWithKeyboard(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => watchKeyboardArea((area) => setTyping(area !== null)), []);
  return typing;
}

/** 指で触る端末か（スマホ・タブレット。パソコンでは false）。ブラウザの中でだけ呼ぶ */
export function isTouchDevice(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

/** 指で触る端末でキーボードが出ている間の、見えている範囲。出ていない間とパソコンでは null（窓を低くしただけで動かさない） */
export function useTouchKeyboardArea(): KeyboardArea | null {
  const [area, setArea] = useState<KeyboardArea | null>(null);
  useEffect(() => {
    if (!isTouchDevice()) return;
    return watchKeyboardArea((next) => setArea((now) => (now?.top === next?.top && now?.height === next?.height ? now : next)));
  }, []);
  return area;
}

/**
 * キーボードが出ている間、シートの後ろのページを消す印（<html> の data-keyboard-cover。見た目は app.css）。
 * iPhone の Safari は、固定の要素（シートと、後ろを暗くする幕）を見えている範囲の下端で切り、その下（キーボードの上の帯や角の外）に
 * 後ろのページをそのまま描く（2026-12-27 Nao の実機）。シートを下へのばしても届かないので、ページのほうを消す
 */
export function useKeyboardCover(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    document.documentElement.setAttribute("data-keyboard-cover", "");
    return () => {
      document.documentElement.removeAttribute("data-keyboard-cover");
    };
  }, [active]);
}
