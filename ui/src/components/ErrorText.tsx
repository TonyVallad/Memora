import { useLocalization } from "@fluent/react";

import type { CommandError } from "../api";
import { errorMessage } from "../errors";

export function ErrorText({ error }: { error: CommandError | null }) {
  const { l10n } = useLocalization();
  if (!error) return null;
  return (
    <p className="error" role="alert">
      {errorMessage(l10n, error)}
    </p>
  );
}
