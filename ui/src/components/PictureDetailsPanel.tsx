import { useEffect, useState, type ReactNode } from "react";

import { api, type AlbumSummary, type DeletePreview, type PictureDetails } from "../api";
import { formatPartialDate, formatTime } from "../dates";
import {
  isEmptyPatch,
  pictureEditPatch,
  toMetadataDraft,
  type DraftError,
  type MetadataDraft,
} from "../editing";
import { useLanguage, useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { MetadataFields } from "./MetadataFields";
import { Thumbnail } from "./Thumbnail";

interface Props {
  pictureId: string;
  thumbnailsDir: string;
  onClose: () => void;
}

export function PictureDetailsPanel({ pictureId, thumbnailsDir, onClose }: Props) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [details, setDetails] = useState<PictureDetails | null>(null);
  const [editing, setEditing] = useState(false);
  const [hour24, setHour24] = useState(true);
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => {
      setDetails(await api.getPictureDetails(pictureId));
      setEditing(false);
    });
  }, [run, pictureId, libraryVersion]);

  useEffect(() => {
    let cancelled = false;
    void api.getStatus().then((status) => {
      if (cancelled) return;
      const profile = status.profiles.find((item) => item.id === status.activeProfileId);
      setHour24(profile?.clock24h ?? true);
    });
    return () => {
      cancelled = true;
    };
  }, [libraryVersion]);

  return (
    <aside className="side-panel">
      <div className="side-panel-header">
        <h3>{t("details-title")}</h3>
        <button onClick={onClose}>{t("details-close")}</button>
      </div>
      <ErrorText error={error} />
      {details && (
        <>
          <div className="side-panel-preview">
            <Thumbnail picture={details} thumbnailsDir={thumbnailsDir} />
          </div>
          <PictureLibrary pictureId={pictureId} onClose={onClose} />
          {editing ? (
            <PictureEditor details={details} onDone={() => setEditing(false)} />
          ) : (
            <PictureInfo details={details} hour24={hour24} onEdit={() => setEditing(true)} />
          )}
        </>
      )}
    </aside>
  );
}

function PictureInfo({
  details,
  hour24,
  onEdit,
}: {
  details: PictureDetails;
  hour24: boolean;
  onEdit: () => void;
}) {
  const t = useT();
  const language = useLanguage();
  const place = [
    details.place.location,
    details.place.city,
    details.place.region,
    details.place.country,
  ]
    .filter(Boolean)
    .join(", ");
  const camera = [details.cameraMake, details.cameraModel].filter(Boolean).join(" ");
  const dateText = details.date
    ? formatPartialDate(details.date, language, t) +
      (details.time ? ` · ${formatTime(details.time, hour24)}` : "")
    : null;

  return (
    <>
      <dl className="info-list">
        <InfoRow label={t("details-date")} value={dateText} />
        <InfoRow label={t("details-description")} value={details.description} />
        <InfoRow
          label={t("details-keywords")}
          value={
            details.keywords.length > 0 ? (
              <span className="chips">
                {details.keywords.map((k) => (
                  <span key={k} className="chip">
                    {k}
                  </span>
                ))}
              </span>
            ) : null
          }
        />
        <InfoRow label={t("details-place")} value={place || null} />
        <InfoRow
          label={t("details-gps")}
          value={
            details.gps
              ? `${details.gps.latitude.toFixed(6)}, ${details.gps.longitude.toFixed(6)}`
              : null
          }
        />
        <InfoRow label={t("details-camera")} value={camera || null} />
        <InfoRow
          label={t("details-files")}
          value={
            <ul className="file-list">
              {details.versions.map((v) => (
                <li key={v.id}>
                  {v.notes?.trim() || t(`version-kind-${v.kind}`)}
                  {v.isPrimary ? ` · ${t("version-primary")}` : ""}
                  <br />
                  <code>{v.path}</code>
                  {v.width && v.height ? ` · ${v.width}×${v.height}` : ""}
                </li>
              ))}
            </ul>
          }
        />
      </dl>
      <button className="primary" onClick={onEdit}>
        {t("details-edit")}
      </button>
    </>
  );
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  const t = useT();
  return (
    <>
      <dt>{label}</dt>
      <dd>{value ?? <span className="muted">{t("details-not-set")}</span>}</dd>
    </>
  );
}

function PictureEditor({ details, onDone }: { details: PictureDetails; onDone: () => void }) {
  const t = useT();
  const { refresh } = useImport();
  const [draft, setDraft] = useState<MetadataDraft>(() => toMetadataDraft(details));
  const [draftError, setDraftError] = useState<DraftError | null>(null);
  const { run, error, busy } = useAction();

  const save = () => {
    const patch = pictureEditPatch(details, draft);
    if (typeof patch === "string") return setDraftError(patch);
    setDraftError(null);
    if (isEmptyPatch(patch)) return onDone();
    void run(async () => {
      await api.editPicture(details.id, patch);
      refresh();
    });
  };

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <MetadataFields draft={draft} onChange={setDraft} disabled={busy} />
      {draftError && <p className="error">{t(`edit-error-${draftError}`)}</p>}
      <ErrorText error={error} />
      <div className="row">
        <button type="submit" className="primary" disabled={busy}>
          {t("settings-save")}
        </button>
        <button type="button" onClick={onDone} disabled={busy}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

function PictureLibrary({ pictureId, onClose }: { pictureId: string; onClose: () => void }) {
  const t = useT();
  const { refresh } = useImport();
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [membership, setMembership] = useState<Record<string, string[]>>({});
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const listed = await api.listAlbums();
      const details = await Promise.all(listed.map((album) => api.getAlbum(album.id)));
      setAlbums(listed);
      setMembership(Object.fromEntries(details.map((album) => [album.id, album.pictures])));
    });
  }, [run, pictureId]);

  const toggle = (albumId: string) => {
    const current = membership[albumId] ?? [];
    const next = current.includes(pictureId)
      ? current.filter((id) => id !== pictureId)
      : [...current, pictureId];
    void run(async () => {
      await api.setAlbumPictures(albumId, next);
      setMembership((value) => ({ ...value, [albumId]: next }));
      refresh();
    });
  };

  return (
    <div className="editor">
      <fieldset>
        <legend>{t("album-membership")}</legend>
        {albums.length === 0 && <p className="muted">{t("album-empty")}</p>}
        {albums.map((album) => (
          <label key={album.id} className="check">
            <input
              type="checkbox"
              checked={(membership[album.id] ?? []).includes(pictureId)}
              disabled={busy}
              onChange={() => toggle(album.id)}
            />
            {album.name}
          </label>
        ))}
      </fieldset>
      <ErrorText error={error} />
      <button
        type="button"
        className="danger"
        disabled={busy}
        onClick={() =>
          void run(async () =>
            setPreview(await api.previewDelete({ kind: "pictures", ids: [pictureId] })),
          )
        }
      >
        {t("picture-delete")}
      </button>
      {preview && (
        <ConfirmDialog
          title={t("delete-title")}
          confirmLabel={t("delete-confirm")}
          busy={busy}
          onCancel={() => setPreview(null)}
          body={
            <>
              <p>{t("delete-pictures", { count: preview.pictures })}</p>
              {preview.otherAlbums.length > 0 && (
                <p>{t("delete-other-albums", { names: preview.otherAlbums.join(", ") })}</p>
              )}
            </>
          }
          onConfirm={() =>
            void run(async () => {
              await api.deleteLibraryItems({ kind: "pictures", ids: [pictureId] });
              setPreview(null);
              refresh();
              onClose();
            })
          }
        />
      )}
    </div>
  );
}
