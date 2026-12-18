import { useEffect, useState } from "react";

import { api, type Attention } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
export function useFaceAttention(): Attention | null {
  const { libraryVersion } = useImport();
  const [attention, setAttention] = useState<Attention | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .faceAttention()
      .then((value) => {
        if (!cancelled) setAttention(value);
      })
      .catch((error: unknown) => console.error("[faces]", error));
    return () => {
      cancelled = true;
    };
  }, [libraryVersion]);
  return attention;
}

export function FaceAttention({ onReview }: { onReview: () => void }) {
  const t = useT();
  const attention = useFaceAttention();

  if (!attention || attention.unknown + attention.suggested === 0) return null;
  return (
    <div className="banner">
      <span className="grow">
        {attention.unknown > 0 && t("people-attention-unknown", { count: attention.unknown })}
        {attention.unknown > 0 && attention.suggested > 0 && " · "}
        {attention.suggested > 0 && t("people-attention-suggested", { count: attention.suggested })}
      </span>
      <button className="primary" onClick={onReview}>
        {t("people-attention-open")}
      </button>
    </div>
  );
}
