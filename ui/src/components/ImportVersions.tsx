import { useMemo, useState, type CSSProperties, type ReactNode } from "react";

import {
  api,
  type ImportPicture,
  type NearDuplicate,
  type VersionInfo,
  type VersionKind,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { SizeSlider, thumbStyle, usePreviewSizes } from "../previewSize";
import { thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ConfirmDialog } from "./ConfirmDialog";
import { ErrorText } from "./ErrorText";
import { PictureHover } from "./FaceCrop";
import { ImportBatchPicker } from "./ImportBatchPicker";
import { ImportStepBar, type ImportPhase } from "./ImportStepBar";

function fileName(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || path;
}

function versionSuffixLabel(version: VersionInfo): string {
  const note = version.notes?.trim();
  if (note) return note;
  return version.kind;
}

/** Longest edge = `thumb`; keeps the picture's aspect (no crop). */
function tileSize(
  width: number | null | undefined,
  height: number | null | undefined,
  thumb: number,
): CSSProperties {
  const w = width && width > 0 ? width : 3;
  const h = height && height > 0 ? height : 4;
  const aspect = w / h;
  if (aspect >= 1) {
    return { width: thumb, height: thumb / aspect };
  }
  return { width: thumb * aspect, height: thumb };
}

/** Starts from stored size, then follows the loaded thumb (handles EXIF orientation). */
function useTileBox(
  width: number | null | undefined,
  height: number | null | undefined,
  thumb: number,
): [CSSProperties, (naturalWidth: number, naturalHeight: number) => void] {
  const boxKey = `${width ?? ""}:${height ?? ""}:${thumb}`;
  const [loaded, setLoaded] = useState<{ key: string; box: CSSProperties } | null>(null);
  const box = loaded?.key === boxKey ? loaded.box : tileSize(width, height, thumb);
  return [
    box,
    (naturalWidth, naturalHeight) => {
      if (naturalWidth > 0 && naturalHeight > 0) {
        setLoaded({ key: boxKey, box: tileSize(naturalWidth, naturalHeight, thumb) });
      }
    },
  ];
}

type PickerMode =
  | { role: "verso"; targetId: string; initialSelected?: string }
  | { role: "version"; targetId: string; defaultKind: VersionKind; initialSelected?: string };

/** Import Versions step: every leftover picture as original | verso + versions + add. */
export function ImportVersions({
  profileId,
  pictures,
  thumbnailsDir,
  nearItems,
  onChanged,
  onDone,
  onGo,
}: {
  profileId: string;
  pictures: ImportPicture[];
  thumbnailsDir: string;
  nearItems: NearDuplicate[];
  onChanged: () => void;
  onDone: () => void;
  onGo: (phase: ImportPhase) => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const { pictures: thumbSize } = usePreviewSizes();
  const { run, busy, error } = useAction();
  const [picker, setPicker] = useState<PickerMode | null>(null);
  const [pendingUnlink, setPendingUnlink] = useState<VersionInfo | null>(null);
  const [suffixEdit, setSuffixEdit] = useState<VersionInfo | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);

  const ordered = useMemo(
    () =>
      [...pictures].sort((a, b) =>
        fileName(a.path).localeCompare(fileName(b.path), undefined, { sensitivity: "base" }),
      ),
    [pictures],
  );

  /** Only leftover pairs that can still be linked as a suggestion on the board. */
  const visible = useMemo(() => {
    if (showAll) return ordered;
    const leftover = new Set(ordered.map((picture) => picture.id));
    return ordered.filter((picture) =>
      nearItems.some((item) => {
        const other =
          item.pictureId === picture.id
            ? item.otherId
            : item.otherId === picture.id
              ? item.pictureId
              : null;
        return other != null && leftover.has(other) && other !== picture.id;
      }),
    );
  }, [ordered, showAll, nearItems]);

  const available = useMemo(() => {
    const ids = new Set(ordered.map((picture) => picture.id));
    return ordered.filter((picture) => ids.has(picture.id));
  }, [ordered]);

  const candidatesFor = (targetId: string): ImportPicture[] =>
    available.filter((picture) => picture.id !== targetId);

  const afterChange = () => {
    refresh();
    onChanged();
  };

  const link = (sourceId: string, targetId: string, kind: VersionKind, suffix: string) =>
    void run(async () => {
      await api.linkNearDuplicate(sourceId, targetId, kind, suffix || null, false);
      setPicker(null);
      afterChange();
    });

  const unlink = (version: VersionInfo) =>
    void run(async () => {
      await api.unlinkVersion(version.id);
      setPendingUnlink(null);
      afterChange();
    });

  const dismissSuggest = (pictureId: string, otherId: string) =>
    void run(async () => {
      await api.dismissNearDuplicate(pictureId, otherId);
      afterChange();
    });

  const saveSuffix = (version: VersionInfo, value: string) =>
    void run(async () => {
      const trimmed = value.trim();
      await api.setVersionSuffix(version.id, trimmed || null);
      setSuffixEdit(null);
      afterChange();
    });

  return (
    <div className="import-step import-versions" style={thumbStyle(thumbSize)}>
      <div className="import-step-body">
        <div className="import-versions-toolbar">
          <div>
            <h3>{t("import-versions-title")}</h3>
            <p className="muted">{t("import-versions-body")}</p>
            <label className="import-versions-show-all">
              <input
                type="checkbox"
                checked={showAll}
                onChange={(event) => setShowAll(event.target.checked)}
              />
              {t("import-versions-show-all")}
            </label>
            {nearItems.length > 0 && (
              <button type="button" disabled={busy} onClick={() => setConfirmReject(true)}>
                {t("near-reject-all")}
              </button>
            )}
          </div>
          <SizeSlider kind="pictures" />
        </div>
        {ordered.length === 0 ? (
          <p className="muted">{t("import-versions-empty")}</p>
        ) : visible.length === 0 ? (
          <p className="muted">{t("import-versions-none-suggested")}</p>
        ) : (
          <ul className="import-version-rows">
            {visible.map((picture) => (
              <VersionRow
                key={picture.id}
                picture={picture}
                thumbnailsDir={thumbnailsDir}
                nearItems={nearItems}
                availableIds={new Set(available.map((item) => item.id))}
                byId={new Map(available.map((item) => [item.id, item]))}
                busy={busy}
                onPickVerso={() => setPicker({ role: "verso", targetId: picture.id })}
                onPickVersion={() =>
                  setPicker({ role: "version", targetId: picture.id, defaultKind: "other" })
                }
                onRecommend={(sourceId) =>
                  setPicker({
                    role: "version",
                    targetId: picture.id,
                    defaultKind: "other",
                    initialSelected: sourceId,
                  })
                }
                onUnlink={(version) => setPendingUnlink(version)}
                onDismissSuggest={dismissSuggest}
                onEditSuffix={(version) => setSuffixEdit(version)}
              />
            ))}
          </ul>
        )}
        <ErrorText error={error} />
      </div>
      <ImportStepBar
        actionLabel={t("import-continue")}
        onAction={onDone}
        actionDisabled={busy}
        current="versions"
        onGo={onGo}
      />
      {confirmReject && (
        <ConfirmDialog
          title={t("near-reject-all-title")}
          body={t("near-reject-all-body")}
          confirmLabel={t("near-reject-all")}
          busy={busy}
          onConfirm={() =>
            void run(async () => {
              await api.dismissNearDuplicatesAmong(pictures.map((picture) => picture.id));
              setConfirmReject(false);
              afterChange();
            })
          }
          onCancel={() => setConfirmReject(false)}
        />
      )}
      {picker &&
        (() => {
          const target = ordered.find((picture) => picture.id === picker.targetId);
          if (!target) return null;
          return (
            <ImportBatchPicker
              profileId={profileId}
              pictures={candidatesFor(picker.targetId)}
              anchor={target}
              thumbnailsDir={thumbnailsDir}
              title={
                picker.role === "verso"
                  ? t("import-versions-pick-verso")
                  : t("import-versions-pick-version")
              }
              defaultKind={picker.role === "verso" ? "verso" : picker.defaultKind}
              kindFixed={picker.role === "verso"}
              initialSelected={picker.initialSelected ?? null}
              busy={busy}
              error={error}
              onClose={() => setPicker(null)}
              onPick={(pictureId, kind, suffix) => link(pictureId, picker.targetId, kind, suffix)}
            />
          );
        })()}
      {pendingUnlink && (
        <ConfirmDialog
          title={t("import-versions-unlink")}
          confirmLabel={t("import-versions-unlink-yes")}
          busy={busy}
          onConfirm={() => unlink(pendingUnlink)}
          onCancel={() => setPendingUnlink(null)}
          body={
            <p>
              {t("import-versions-unlink-body", {
                kind: t(`version-kind-${pendingUnlink.kind}`),
              })}
            </p>
          }
        />
      )}
      {suffixEdit && (
        <SuffixDialog
          version={suffixEdit}
          busy={busy}
          onClose={() => setSuffixEdit(null)}
          onSave={(value) => saveSuffix(suffixEdit, value)}
        />
      )}
    </div>
  );
}

function VersionRow({
  picture,
  thumbnailsDir,
  nearItems,
  availableIds,
  byId,
  busy,
  onPickVerso,
  onPickVersion,
  onRecommend,
  onUnlink,
  onDismissSuggest,
  onEditSuffix,
}: {
  picture: ImportPicture;
  thumbnailsDir: string;
  nearItems: NearDuplicate[];
  availableIds: Set<string>;
  byId: Map<string, ImportPicture>;
  busy: boolean;
  onPickVerso: () => void;
  onPickVersion: () => void;
  onRecommend: (sourceId: string) => void;
  onUnlink: (version: VersionInfo) => void;
  onDismissSuggest: (pictureId: string, otherId: string) => void;
  onEditSuffix: (version: VersionInfo) => void;
}) {
  const t = useT();
  const verso = picture.versions.find((version) => version.kind === "verso") ?? null;
  const extras = picture.versions.filter(
    (version) => version.kind !== "original" && version.kind !== "verso",
  );
  const recommendations = nearItems.filter((item) => {
    if (item.pictureId === picture.id) {
      return availableIds.has(item.otherId) && item.otherId !== picture.id;
    }
    if (item.otherId === picture.id) {
      return availableIds.has(item.pictureId) && item.pictureId !== picture.id;
    }
    return false;
  });
  const { pictures: thumb } = usePreviewSizes();
  const [originalBox, onOriginalNatural] = useTileBox(picture.width, picture.height, thumb);

  return (
    <li className="import-version-row">
      <div className="import-version-pair">
        <span className="import-version-slot is-main" style={{ width: originalBox.width }}>
          <HoverThumb pictureId={picture.id} thumbId={picture.id} thumbnailsDir={thumbnailsDir}>
            <PictureFrame
              picture={picture}
              thumbnailsDir={thumbnailsDir}
              box={originalBox}
              onNatural={onOriginalNatural}
            />
          </HoverThumb>
          <span className="import-version-filename muted">{fileName(picture.path)}</span>
        </span>
        <span className="import-version-pair-rule" aria-hidden="true" />
        <span className="import-version-slot">
          {verso ? (
            <VersionTile
              pictureId={picture.id}
              version={verso}
              thumbnailsDir={thumbnailsDir}
              thumb={thumb}
              busy={busy}
              onUnlink={() => onUnlink(verso)}
              onEditSuffix={() => onEditSuffix(verso)}
            />
          ) : (
            <button
              type="button"
              className="import-version-verso-empty"
              style={originalBox}
              disabled={busy}
              aria-label={t("import-versions-add-verso")}
              title={t("import-versions-add-verso")}
              onClick={onPickVerso}
            >
              <span className="import-version-verso-mark" aria-hidden="true">
                ✕
              </span>
              <span className="import-version-verso-label">{t("version-kind-verso")}</span>
              <span className="import-version-add-mark" aria-hidden="true">
                +
              </span>
            </button>
          )}
        </span>
      </div>

      <div className="import-version-extras">
        {extras.map((version) => (
          <VersionTile
            key={version.id}
            pictureId={picture.id}
            version={version}
            thumbnailsDir={thumbnailsDir}
            thumb={thumb}
            busy={busy}
            onUnlink={() => onUnlink(version)}
            onEditSuffix={() => onEditSuffix(version)}
          />
        ))}
        {recommendations.map((item) => (
          <SuggestTile
            key={`${item.pictureId}:${item.otherId}`}
            item={item}
            pictureId={picture.id}
            byId={byId}
            thumbnailsDir={thumbnailsDir}
            thumb={thumb}
            busy={busy}
            onRecommend={onRecommend}
            onDismissSuggest={onDismissSuggest}
          />
        ))}
        <button
          type="button"
          className="import-version-add"
          style={originalBox}
          disabled={busy}
          aria-label={t("import-versions-add-version")}
          title={t("import-versions-add-version")}
          onClick={onPickVersion}
        >
          <span className="import-version-add-mark is-visible" aria-hidden="true">
            +
          </span>
        </button>
      </div>
    </li>
  );
}

function SuggestTile({
  item,
  pictureId,
  byId,
  thumbnailsDir,
  thumb,
  busy,
  onRecommend,
  onDismissSuggest,
}: {
  item: NearDuplicate;
  pictureId: string;
  byId: Map<string, ImportPicture>;
  thumbnailsDir: string;
  thumb: number;
  busy: boolean;
  onRecommend: (sourceId: string) => void;
  onDismissSuggest: (pictureId: string, otherId: string) => void;
}) {
  const t = useT();
  const sourceId = item.pictureId === pictureId ? item.otherId : item.pictureId;
  const source = byId.get(sourceId);
  const [box, onNatural] = useTileBox(source?.width, source?.height, thumb);
  if (!source) return null;
  return (
    <span className="import-version-recommend-wrap" style={box}>
      <button
        type="button"
        className="import-version-recommend"
        style={box}
        disabled={busy}
        title={t("import-versions-recommend")}
        onClick={() => onRecommend(sourceId)}
      >
        <HoverThumb pictureId={source.id} thumbId={source.id} thumbnailsDir={thumbnailsDir}>
          <PictureFrame
            picture={source}
            thumbnailsDir={thumbnailsDir}
            box={box}
            onNatural={onNatural}
          />
        </HoverThumb>
      </button>
      <button
        type="button"
        className="import-version-trash"
        disabled={busy}
        aria-label={t("import-versions-dismiss-suggest")}
        title={t("import-versions-dismiss-suggest")}
        onClick={(event) => {
          event.stopPropagation();
          onDismissSuggest(item.pictureId, item.otherId);
        }}
      >
        <BinIcon />
      </button>
    </span>
  );
}

function VersionTile({
  pictureId,
  version,
  thumbnailsDir,
  thumb,
  busy,
  onUnlink,
  onEditSuffix,
}: {
  pictureId: string;
  version: VersionInfo;
  thumbnailsDir: string;
  thumb: number;
  busy: boolean;
  onUnlink: () => void;
  onEditSuffix: () => void;
}) {
  const t = useT();
  const suffix = versionSuffixLabel(version);
  const [box, onNatural] = useTileBox(version.width, version.height, thumb);
  return (
    <span className="import-version-tile" style={box}>
      <HoverThumb pictureId={pictureId} thumbId={version.id} thumbnailsDir={thumbnailsDir}>
        <VersionFrame
          pictureId={pictureId}
          version={version}
          thumbnailsDir={thumbnailsDir}
          box={box}
          onNatural={onNatural}
        />
      </HoverThumb>
      <button
        type="button"
        className="import-version-trash"
        disabled={busy}
        aria-label={t("import-versions-unlink")}
        title={t("import-versions-unlink")}
        onClick={onUnlink}
      >
        <BinIcon />
      </button>
      <button
        type="button"
        className="import-version-suffix"
        disabled={busy}
        aria-label={t("import-versions-suffix-edit")}
        title={t("import-versions-suffix-edit")}
        onClick={onEditSuffix}
      >
        .{suffix}
      </button>
    </span>
  );
}

function HoverThumb({
  pictureId,
  thumbId,
  thumbnailsDir,
  children,
}: {
  pictureId: string;
  thumbId: string;
  thumbnailsDir: string;
  children: ReactNode;
}) {
  return (
    <PictureHover
      pictureId={pictureId}
      thumbId={thumbId}
      thumbnailsDir={thumbnailsDir}
      x={0}
      y={0}
      width={0}
      height={0}
      mark={false}
      showNames={false}
    >
      {children}
    </PictureHover>
  );
}

function PictureFrame({
  picture,
  thumbnailsDir,
  box,
  onNatural,
}: {
  picture: ImportPicture;
  thumbnailsDir: string;
  box: CSSProperties;
  onNatural?: (width: number, height: number) => void;
}) {
  const t = useT();
  return (
    <span className="import-version-frame" style={box}>
      {picture.hasThumbnail ? (
        <img
          className="thumb"
          src={thumbnailUrl(thumbnailsDir, picture.id)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={(event) => {
            const image = event.currentTarget;
            onNatural?.(image.naturalWidth, image.naturalHeight);
          }}
        />
      ) : (
        <span className="thumb placeholder">{t("thumbnail-unavailable")}</span>
      )}
    </span>
  );
}

function VersionFrame({
  pictureId,
  version,
  thumbnailsDir,
  box,
  onNatural,
}: {
  pictureId: string;
  version: VersionInfo;
  thumbnailsDir: string;
  box: CSSProperties;
  onNatural?: (width: number, height: number) => void;
}) {
  const [src, setSrc] = useState(thumbnailUrl(thumbnailsDir, version.id));
  return (
    <span className="import-version-frame" style={box}>
      <img
        className="thumb"
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onLoad={(event) => {
          const image = event.currentTarget;
          onNatural?.(image.naturalWidth, image.naturalHeight);
        }}
        onError={() => {
          if (version.id !== pictureId) {
            setSrc(thumbnailUrl(thumbnailsDir, pictureId));
          }
        }}
      />
    </span>
  );
}

function SuffixDialog({
  version,
  busy,
  onClose,
  onSave,
}: {
  version: VersionInfo;
  busy: boolean;
  onClose: () => void;
  onSave: (value: string) => void;
}) {
  const t = useT();
  const [value, setValue] = useState(versionSuffixLabel(version));
  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={t("import-versions-suffix-edit")}
        onClick={(event) => event.stopPropagation()}
      >
        <h3>{t("import-versions-suffix-edit")}</h3>
        <label>
          {t("import-versions-suffix")}
          <input
            value={value}
            disabled={busy}
            autoFocus
            placeholder={t("import-versions-suffix-hint")}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onSave(value);
            }}
          />
        </label>
        <p className="muted">{t("import-versions-suffix-clear")}</p>
        <div className="row">
          <button type="button" className="primary" disabled={busy} onClick={() => onSave(value)}>
            {t("import-versions-suffix-save")}
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}

function BinIcon() {
  return (
    <svg className="mark-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16" />
      <path d="M9 7V5h6v2" />
      <path d="M6 7l1 14h10l1-14" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}
