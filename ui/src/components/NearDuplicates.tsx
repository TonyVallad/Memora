import { useEffect, useState } from "react";

import { api, VERSION_KINDS, type NearDuplicateView, type VersionKind } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";

/** Pictures an import found that look like versions of pictures already in the library. */
export function NearDuplicates() {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const [view, setView] = useState<NearDuplicateView | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .nearDuplicates()
      .then((loaded) => {
        if (!cancelled) setView(loaded);
      })
      .catch((error: unknown) => console.error("[near-duplicates]", error));
    return () => {
      cancelled = true;
    };
  }, [libraryVersion]);

  if (!view || view.items.length === 0) return null;

  return (
    <div className="panel">
      <h3>{t("near-title")}</h3>
      <p className="muted">{t("near-body")}</p>
      <ul className="near-list">
        {view.items.map((item) => (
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
  const { run, error, busy } = useAction();

  const link = () =>
    run(async () => {
      await api.linkNearDuplicate(item.pictureId, item.otherId, kind, false);
      onChanged();
    });

  const dismiss = () =>
    run(async () => {
      await api.dismissNearDuplicate(item.pictureId, item.otherId);
      onChanged();
    });

  return (
    <li>
      <div className="row">
        <MiniThumb dir={thumbnailsDir} id={item.otherId} enabled={item.otherHasThumbnail} />
        <MiniThumb dir={thumbnailsDir} id={item.pictureId} enabled={item.pictureHasThumbnail} />
        <span className="muted grow">{t("near-distance", { distance: item.distance })}</span>
        <select
          value={kind}
          onChange={(event) => setKind(event.target.value as VersionKind)}
          disabled={busy}
        >
          {VERSION_KINDS.map((itemKind) => (
            <option key={itemKind} value={itemKind}>
              {t(`version-kind-${itemKind}`)}
            </option>
          ))}
        </select>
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

function MiniThumb({ dir, id, enabled }: { dir: string; id: string; enabled: boolean }) {
  if (!enabled) return <div className="mini-thumb" />;
  return <img className="mini-thumb" src={thumbnailUrl(dir, id)} alt="" />;
}
