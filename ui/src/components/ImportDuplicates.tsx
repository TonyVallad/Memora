import { useState } from "react";

import type { ImportDuplicate } from "../api";
import { useT } from "../i18n";
import { Thumbnail } from "./Thumbnail";

/** Says how many files were left out as already in the library, and opens their list. */
export function ImportDuplicates({
  duplicates,
  thumbnailsDir,
  onImport,
}: {
  duplicates: ImportDuplicate[];
  thumbnailsDir: string;
  onImport: (files: ImportDuplicate[]) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (duplicates.length === 0) return null;
  return (
    <div className="import-duplicates-notice">
      <span>{t("import-stat-duplicates", { count: duplicates.length })}</span>
      <button type="button" onClick={() => setOpen(true)}>
        {t("import-duplicates-show")}
      </button>
      {open && (
        <DuplicatesDialog
          duplicates={duplicates}
          thumbnailsDir={thumbnailsDir}
          onClose={() => setOpen(false)}
          onImport={(files) => {
            setOpen(false);
            onImport(files);
          }}
        />
      )}
    </div>
  );
}

function DuplicatesDialog({
  duplicates,
  thumbnailsDir,
  onClose,
  onImport,
}: {
  duplicates: ImportDuplicate[];
  thumbnailsDir: string;
  onClose: () => void;
  onImport: (files: ImportDuplicate[]) => void;
}) {
  const t = useT();
  const [chosen, setChosen] = useState<ReadonlySet<ImportDuplicate>>(new Set());

  const toggle = (file: ImportDuplicate) => {
    const next = new Set(chosen);
    if (!next.delete(file)) next.add(file);
    setChosen(next);
  };

  return (
    <div className="modal-backdrop">
      <div
        className="modal import-duplicates"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-duplicates-title"
      >
        <h3 id="import-duplicates-title">{t("import-duplicates-title")}</h3>
        <p className="muted">{t("import-duplicates-hint")}</p>
        <label className="check">
          <input
            type="checkbox"
            checked={chosen.size === duplicates.length}
            onChange={(event) => setChosen(new Set(event.target.checked ? duplicates : []))}
          />
          {t("import-duplicates-all")}
        </label>
        <ul>
          {duplicates.map((file, index) => (
            <li key={`${index}:${file.path}`}>
              <label>
                <input type="checkbox" checked={chosen.has(file)} onChange={() => toggle(file)} />
                <span className="import-duplicates-thumb">
                  <Thumbnail picture={file.existing.picture} thumbnailsDir={thumbnailsDir} />
                </span>
                <span className="import-duplicates-places">
                  <span>{file.path}</span>
                  <span className="muted">
                    {t("import-duplicates-album", {
                      album:
                        file.existing.albums.length > 0
                          ? file.existing.albums.join(" › ")
                          : t("import-loose"),
                    })}
                  </span>
                  <span className="muted">
                    {t("import-duplicates-file", { path: file.existing.path })}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={chosen.size === 0}
            onClick={() => onImport(duplicates.filter((file) => chosen.has(file)))}
          >
            {t("import-duplicates-import", { count: chosen.size })}
          </button>
          <button type="button" onClick={onClose}>
            {t("details-close")}
          </button>
        </div>
      </div>
    </div>
  );
}
