import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";

import { api } from "./api";
import { useT } from "./i18n";

export type PreviewKind = "cards" | "people" | "pictures" | "faces";

export const CARD_SIZE = { min: 96, max: 280 };
export const PICTURE_SIZE = { min: 96, max: 320 };
export const FACE_REVIEW_SIZE = { min: 48, max: 120 };

interface Sizes {
  cards: number;
  people: number;
  pictures: number;
  faces: number;
}

interface PreviewSizes extends Sizes {
  setSize: (kind: PreviewKind, value: number, commit: boolean) => void;
}

const PreviewContext = createContext<PreviewSizes | null>(null);

export function PreviewSizeProvider({
  profileId,
  initial,
  children,
}: {
  profileId: string;
  initial: Sizes;
  children: ReactNode;
}) {
  const [sizes, setSizes] = useState(initial);

  const setSize = (kind: PreviewKind, value: number, commit: boolean) => {
    setSizes((current) => ({ ...current, [kind]: value }));
    if (!commit) return;
    void api.setPreviewSize(profileId, kind, value).catch((error: unknown) => {
      console.error("[preview size]", error);
    });
  };

  return (
    <PreviewContext.Provider value={{ ...sizes, setSize }}>{children}</PreviewContext.Provider>
  );
}

export function usePreviewSizes(): PreviewSizes {
  const value = useContext(PreviewContext);
  if (!value) throw new Error("preview sizes are only available inside a profile");
  return value;
}

export function SizeSlider({ kind }: { kind: PreviewKind }) {
  const t = useT();
  const sizes = usePreviewSizes();
  const limits =
    kind === "pictures" ? PICTURE_SIZE : kind === "faces" ? FACE_REVIEW_SIZE : CARD_SIZE;
  const label =
    kind === "pictures" ? "size-pictures" : kind === "faces" ? "size-faces" : "size-preview";
  return (
    <input
      className="size-slider"
      type="range"
      min={limits.min}
      max={limits.max}
      value={sizes[kind]}
      aria-label={t(label)}
      onChange={(event) => sizes.setSize(kind, Number(event.target.value), false)}
      onPointerUp={(event) => sizes.setSize(kind, Number(event.currentTarget.value), true)}
      onKeyUp={(event) => sizes.setSize(kind, Number(event.currentTarget.value), true)}
    />
  );
}

export function BackButton({ onClick, className }: { onClick: () => void; className?: string }) {
  const t = useT();
  return (
    <button
      type="button"
      className={className ? `back-button ${className}` : "back-button"}
      onClick={onClick}
      aria-label={t("back")}
    >
      <span aria-hidden="true">←</span>
    </button>
  );
}

export function thumbStyle(size: number): CSSProperties {
  return { "--thumb": `${size}px` } as CSSProperties;
}

export function cardStyle(size: number): CSSProperties {
  return { "--card": `${size}px` } as CSSProperties;
}

export function faceReviewStyle(size: number): CSSProperties {
  return { "--face-review": `${size}px` } as CSSProperties;
}
