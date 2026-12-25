import { useState } from "react";

import { api, type DeletePreview } from "../api";
import { useImport } from "../import/ImportProvider";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { BulkDateDialog } from "./BulkDateDialog";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { MoveToAlbumDialog, MoveToAlbumIcon } from "./MoveToAlbumDialog";

/** Select-mode actions shared by search and person galleries. */
export function GalleryBatchBar({
  selecting,
  selected,
  onSelectingChange,
  onSelectedChange,
}: {
  selecting: boolean;
  selected: string[];
  onSelectingChange: (value: boolean) => void;
  onSelectedChange: (value: string[]) => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const { run, busy, error } = useAction();
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [dateEdit, setDateEdit] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  return (
    <>
      <div className="row">
        <button
          type="button"
          className={selecting ? "primary" : ""}
          onClick={() => {
            onSelectingChange(!selecting);
            onSelectedChange([]);
          }}
        >
          {t(selecting ? "cancel" : "collection-select")}
        </button>
      </div>
      {selecting && (
        <div className="collection-actions">
          <span className="muted">{t("collection-selected", { count: selected.length })}</span>
          <button
            type="button"
            disabled={busy || selected.length === 0}
            onClick={() => setDateEdit(true)}
          >
            {t("bulk-date-action")}
          </button>
          <button
            type="button"
            className="danger"
            disabled={busy || selected.length === 0}
            onClick={() =>
              void run(async () =>
                setPreview(await api.previewDelete({ kind: "pictures", ids: selected })),
              )
            }
          >
            {t("collection-delete")}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("album-move")}
            title={t("album-move")}
            disabled={busy || selected.length === 0}
            onClick={() => setMoveOpen(true)}
          >
            <MoveToAlbumIcon />
          </button>
          <ErrorText error={error} />
        </div>
      )}
      {dateEdit && (
        <BulkDateDialog
          pictureIds={selected}
          onClose={() => setDateEdit(false)}
          onApplied={() => {
            setDateEdit(false);
            onSelectingChange(false);
            onSelectedChange([]);
            refresh();
          }}
        />
      )}
      {moveOpen && (
        <MoveToAlbumDialog
          pictureIds={selected}
          onClose={() => setMoveOpen(false)}
          onMoved={() => {
            setMoveOpen(false);
            onSelectingChange(false);
            onSelectedChange([]);
            refresh();
          }}
        />
      )}
      {preview && (
        <ConfirmDialog
          title={t("delete-title")}
          confirmLabel={t("delete-confirm")}
          busy={busy}
          onCancel={() => setPreview(null)}
          onConfirm={() =>
            void run(async () => {
              await api.deleteLibraryItems({ kind: "pictures", ids: selected });
              setPreview(null);
              onSelectingChange(false);
              onSelectedChange([]);
              refresh();
            })
          }
          body={<p>{t("delete-pictures", { count: preview.pictures })}</p>}
        />
      )}
    </>
  );
}
