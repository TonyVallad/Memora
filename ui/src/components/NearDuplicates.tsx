import { useEffect, useState } from "react";

import { api, VERSION_KINDS, type NearDuplicateView, type VersionKind } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";

/** Pictures an import found that look like versions of pictures already in the library. */
export function NearDuplicates({
  pictureIds,
  onCount,
}: {
  /** When set, only versions of these pictures are shown. */
  pictureIds?: string[];
  onCount?: (count: number) => void;
}) {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const [view, setView] = useState<NearDuplicateView | null>(null);
  const limited = pictureIds !== undefined;
  const filterKey = pictureIds?.join("\0") ?? "";

  useEffect(() => {
    let cancelled = false;
    const allowed = limited ? new Set(filterKey === "" ? [] : filterKey.split("\0")) : null;
    api
      .nearDuplicates()
      .then((loaded) => {
        if (cancelled) return;
        setView(loaded);
        const count = allowed
          ? loaded.items.filter((item) => allowed.has(item.pictureId)).length
          : loaded.items.length;
        onCount?.(count);
      })
      .catch((error: unknown) => console.error("[near-duplicates]", error));
    return () => {
      cancelled = true;
    };
  }, [libraryVersion, limited, filterKey, onCount]);

  const allowed = pictureIds ? new Set(pictureIds) : null;
  const items = (view?.items ?? []).filter((item) => !allowed || allowed.has(item.pictureId));
  if (!view || items.length === 0) return null;

  return (
    <div className="panel">
      <h3>{t("near-title")}</h3>
      <p className="muted">{t("near-body")}</p>
      <ul className="near-list">
        {items.map((item) => (
          <NearRow
            key={`${item.pictureId}:${item.otherId}`}
            item={item}
            thumbnailsDir={view.thumbnailsDir}
            onChanged={refresh}
          />
        ))}
      </ul>
    </div>
  );
}

function NearRow({
  item,
  thumbnailsDir,
  onChanged,
}: {
  item: NearDuplicateView["items"][number];
  thumbnailsDir: string;
  onChanged: () => void;
}) {
  const t = useT();
  const [kind, setKind] = useState<VersionKind>("other");
  const [name, setName] = useState("");
  const [originalId, setOriginalId] = useState(() => defaultOriginal(item));
  const { run, error, busy } = useAction();

  const link = () =>
    run(async () => {
      const source = originalId === item.pictureId ? item.otherId : item.pictureId;
      await api.linkNearDuplicate(source, originalId, kind, name.trim() || null, false);
      onChanged();
    });

  const dismiss = () =>
    run(async () => {
      await api.dismissNearDuplicate(item.pictureId, item.otherId);
      onChanged();
    });

  return (
    <li>
      <div className="near-pair">
        <VersionShot
          dir={thumbnailsDir}
          id={item.otherId}
          enabled={item.otherHasThumbnail}
          width={item.otherWidth}
          height={item.otherHeight}
          group={item.pictureId}
          original={originalId === item.otherId}
          onChoose={() => setOriginalId(item.otherId)}
        />
        <VersionShot
          dir={thumbnailsDir}
          id={item.pictureId}
          enabled={item.pictureHasThumbnail}
          width={item.pictureWidth}
          height={item.pictureHeight}
          group={item.pictureId}
          original={originalId === item.pictureId}
          onChoose={() => setOriginalId(item.pictureId)}
        />
      </div>
      <p className="muted">{t("near-distance", { distance: item.distance })}</p>
      <div className="row">
        <select
          value={kind}
          onChange={(event) => setKind(event.target.value as VersionKind)}
          disabled={busy}
          aria-label={t("version-add-kind")}
        >
          {VERSION_KINDS.map((itemKind) => (
            <option key={itemKind} value={itemKind}>
              {t(`version-kind-${itemKind}`)}
            </option>
          ))}
        </select>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={busy}
          placeholder={t("near-name-placeholder")}
          aria-label={t("near-name")}
        />
        <button className="primary" disabled={busy} onClick={() => void link()}>
          {t("near-link")}
        </button>
        <button disabled={busy} onClick={() => void dismiss()}>
          {t("near-dismiss")}
        </button>
      </div>
      <ErrorText error={error} />
    </li>
  );
}

function VersionShot({
  dir,
  id,
  enabled,
  width,
  height,
  group,
  original,
  onChoose,
}: {
  dir: string;
  id: string;
  enabled: boolean;
  width: number | null;
  height: number | null;
  group: string;
  original: boolean;
  onChoose: () => void;
}) {
  const t = useT();
  return (
    <div className="near-shot">
      {enabled ? (
        <img className="near-frame" src={thumbnailUrl(dir, id)} alt="" />
      ) : (
        <div className="near-frame" />
      )}
      <span className="muted">{sizeLabel(width, height, t)}</span>
      <label className="check">
        <input type="radio" name={group} checked={original} onChange={onChoose} />
        <span>{t("near-original")}</span>
      </label>
    </div>
  );
}

function defaultOriginal(item: NearDuplicateView["items"][number]): string {
  const incoming = pixelCount(item.pictureWidth, item.pictureHeight);
  const existing = pixelCount(item.otherWidth, item.otherHeight);
  if (incoming > existing) return item.pictureId;
  return item.otherId;
}

function pixelCount(width: number | null, height: number | null): number {
  if (width === null || height === null) return 0;
  return width * height;
}

function sizeLabel(
  width: number | null,
  height: number | null,
  t: ReturnType<typeof useT>,
): string {
  if (width === null || height === null) return t("near-size-unknown");
  return t("near-size", { width, height });
}
