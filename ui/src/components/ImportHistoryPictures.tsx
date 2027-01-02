import { useEffect, useState } from "react";

import { api, type ImportBatchPictures } from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { Thumbnail } from "./Thumbnail";
import { Viewer } from "./Viewer";

interface Props {
  batchId: string;
  libraryPath: string;
  registerVersionDrop: (handler: ((path: string) => void) | null) => void;
  onOpenPerson: (id: string) => void;
}

/** Pictures of one import. Mounted only while its section is open, so nothing loads before. */
export function ImportHistoryPictures({
  batchId,
  libraryPath,
  registerVersionDrop,
  onOpenPerson,
}: Props) {
  const t = useT();
  const { libraryVersion } = useImport();
  const { run, error } = useAction();
  const [loaded, setLoaded] = useState<ImportBatchPictures | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void run(async () => {
      const found = await api.importBatchPictures(batchId);
      if (!cancelled) setLoaded(found);
    });
    return () => {
      cancelled = true;
    };
  }, [batchId, libraryVersion, run]);

  if (error) return <ErrorText error={error} />;
  if (!loaded) return <p className="muted">{t("loading")}</p>;
  if (loaded.pictures.length === 0) {
    return <p className="muted">{t("import-history-no-pictures")}</p>;
  }

  return (
    <>
      <div className="import-history-pictures">
        {loaded.pictures.map((picture, index) => (
          <button
            key={picture.id}
            type="button"
            className="cover-pick-cell"
            aria-label={picture.fileName ?? t("import-history-open-picture")}
            title={picture.fileName ?? undefined}
            onClick={() => setOpen(index)}
          >
            <Thumbnail picture={picture} thumbnailsDir={loaded.thumbnailsDir} />
          </button>
        ))}
      </div>
      {open !== null && (
        <Viewer
          pictures={loaded.pictures}
          startIndex={Math.min(open, loaded.pictures.length - 1)}
          thumbnailsDir={loaded.thumbnailsDir}
          libraryPath={libraryPath}
          registerVersionDrop={registerVersionDrop}
          onOpenPerson={onOpenPerson}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
