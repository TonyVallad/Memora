import { useT } from "../i18n";
import { BackButton } from "../previewSize";
import { NavIcon } from "./NavIcon";

export const IMPORT_PHASES = ["versions", "organize", "dates", "suggest", "tag", "people"] as const;

export type ImportPhase = (typeof IMPORT_PHASES)[number];

/** Back on the left, step trail in the middle, primary action on the right. */
export function ImportStepBar({
  onBack,
  actionLabel,
  onAction,
  actionDisabled = false,
  current,
  onGo,
}: {
  onBack?: () => void;
  actionLabel: string;
  onAction: () => void;
  actionDisabled?: boolean;
  current: ImportPhase;
  onGo: (phase: ImportPhase) => void;
}) {
  const t = useT();
  const currentIndex = IMPORT_PHASES.indexOf(current);
  return (
    <div className="import-step-bar">
      {onBack ? <BackButton onClick={onBack} /> : <span className="import-step-bar-slot" />}
      <nav className="import-step-trail" aria-label={t("import-phases")}>
        <NavIcon id="import" />
        {IMPORT_PHASES.map((phase, index) => {
          const done = index < currentIndex;
          const active = phase === current;
          const reachable = index <= currentIndex;
          return (
            <span key={phase} className="import-step-trail-item">
              <span className="import-step-trail-arrow" aria-hidden="true">
                →
              </span>
              <button
                type="button"
                className={
                  active
                    ? "import-step-trail-step active"
                    : done
                      ? "import-step-trail-step done"
                      : "import-step-trail-step"
                }
                disabled={!reachable}
                aria-current={active ? "step" : undefined}
                onClick={() => reachable && !active && onGo(phase)}
              >
                {done && (
                  <span className="import-phase-check" aria-hidden="true">
                    ✓
                  </span>
                )}
                {t(`import-phase-${phase}`)}
              </button>
            </span>
          );
        })}
      </nav>
      <button type="button" className="primary" disabled={actionDisabled} onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}
