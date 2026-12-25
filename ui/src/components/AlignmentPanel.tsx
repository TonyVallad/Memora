import { useState } from "react";

import type { AlignPoint, VersionInfo } from "../api";
import { faceWindow } from "../faceWindow";
import { useT } from "../i18n";
import { thumbnailUrl } from "../thumbnails";

export interface AlignPick {
  versionId: string;
  index: 0 | 1;
}

interface Props {
  versions: VersionInfo[];
  current: VersionInfo | null;
  thumbnailsDir: string;
  pick: AlignPick | null;
  caption: (version: VersionInfo) => string;
  onPick: (pick: AlignPick) => void;
  onClose: () => void;
}

export function AlignmentPanel({
  versions,
  current,
  thumbnailsDir,
  pick,
  caption,
  onPick,
  onClose,
}: Props) {
  const t = useT();
  const original = versions.find((version) => version.kind === "original") ?? null;
  const showOriginal = current?.kind === "original";
  const showVersion = current != null && current.kind !== "original" && current.kind !== "verso";
  return (
    <aside className="side-panel align-panel">
      <div className="side-panel-header">
        <h3>{t("viewer-align-points")}</h3>
        <button type="button" onClick={onClose}>
          {t("details-close")}
        </button>
      </div>
      {current?.kind === "verso" && <p className="muted">{t("viewer-align-verso")}</p>}
      {showOriginal && current && (
        <section className="align-version">
          <h4>{caption(current)}</h4>
          <PointRow
            index={0}
            point={current.alignPoint1}
            versionId={current.id}
            thumbnailsDir={thumbnailsDir}
            picking={pick?.versionId === current.id && pick.index === 0}
            onPick={onPick}
          />
          <PointRow
            index={1}
            point={current.alignPoint2}
            versionId={current.id}
            thumbnailsDir={thumbnailsDir}
            picking={pick?.versionId === current.id && pick.index === 1}
            onPick={onPick}
          />
        </section>
      )}
      {showVersion && current && (
        <section className="align-version">
          <h4>{caption(current)}</h4>
          <PointRow
            index={0}
            point={current.alignPoint1}
            versionId={current.id}
            thumbnailsDir={thumbnailsDir}
            originalPoint={original?.alignPoint1 ?? null}
            originalId={original?.id}
            picking={pick?.versionId === current.id && pick.index === 0}
            onPick={onPick}
          />
          <PointRow
            index={1}
            point={current.alignPoint2}
            versionId={current.id}
            thumbnailsDir={thumbnailsDir}
            originalPoint={original?.alignPoint2 ?? null}
            originalId={original?.id}
            picking={pick?.versionId === current.id && pick.index === 1}
            onPick={onPick}
          />
        </section>
      )}
    </aside>
  );
}

function PointRow({
  index,
  point,
  versionId,
  thumbnailsDir,
  originalPoint = null,
  originalId,
  picking,
  onPick,
}: {
  index: 0 | 1;
  point: AlignPoint | null;
  versionId: string;
  thumbnailsDir: string;
  originalPoint?: AlignPoint | null;
  originalId?: string;
  picking: boolean;
  onPick: (pick: AlignPick) => void;
}) {
  const t = useT();
  return (
    <div className={picking ? "align-point-row picking" : "align-point-row"}>
      <span className="align-point-label">{t("viewer-align-point", { n: index + 1 })}</span>
      {originalId && originalPoint && (
        <PointCrop
          versionId={originalId}
          thumbnailsDir={thumbnailsDir}
          point={originalPoint}
          label={t("viewer-align-original-point")}
        />
      )}
      {point && (
        <PointCrop
          versionId={versionId}
          thumbnailsDir={thumbnailsDir}
          point={point}
          label={t("viewer-align-point", { n: index + 1 })}
        />
      )}
      <button type="button" onClick={() => onPick({ versionId, index })}>
        {t(point ? "viewer-align-edit-point" : "viewer-align-set-point")}
      </button>
    </div>
  );
}

function PointCrop({
  versionId,
  thumbnailsDir,
  point,
  label,
}: {
  versionId: string;
  thumbnailsDir: string;
  point: AlignPoint;
  label: string;
}) {
  const [aspect, setAspect] = useState<number | null>(null);
  const src = thumbnailUrl(thumbnailsDir, versionId);
  const box = {
    x: point.x - 0.09,
    y: point.y - 0.09,
    width: 0.18,
    height: 0.18,
  };
  const frame = aspect ? faceWindow(box, aspect, 1) : null;
  if (!src) return <div className="point-crop placeholder" />;
  return (
    <div className="point-crop" title={label}>
      <img
        src={src}
        alt={label}
        draggable={false}
        onLoad={(event) => {
          const image = event.currentTarget;
          if (image.naturalWidth > 0 && image.naturalHeight > 0) {
            setAspect(image.naturalWidth / image.naturalHeight);
          }
        }}
        style={
          frame
            ? {
                width: `${100 / frame.width}%`,
                height: `${100 / frame.height}%`,
                left: `${(-frame.x / frame.width) * 100}%`,
                top: `${(-frame.y / frame.height) * 100}%`,
              }
            : { visibility: "hidden" }
        }
      />
      {frame && (
        <span
          className="point-crop-cross"
          style={{
            left: `${((point.x - frame.x) / frame.width) * 100}%`,
            top: `${((point.y - frame.y) / frame.height) * 100}%`,
          }}
        />
      )}
    </div>
  );
}
