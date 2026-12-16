import { useCallback, useState } from "react";

import { asCommandError, type CommandError } from "./api";

/** Runs an async command, tracking whether it's in progress and the last error. */
export function useAction() {
  const [error, setError] = useState<CommandError | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(asCommandError(e));
    } finally {
      setBusy(false);
    }
  }, []);

  return { run, error, busy };
}
