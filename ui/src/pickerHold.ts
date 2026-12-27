import { useCallback, useRef, useState } from "react";

/** Keeps a face list from reloading while a person picker is open. */
export function usePickerHold(): {
  holding: boolean;
  onPicker: (open: boolean) => void;
} {
  const count = useRef(0);
  const [holding, setHolding] = useState(false);
  const onPicker = useCallback((open: boolean) => {
    count.current = Math.max(0, count.current + (open ? 1 : -1));
    setHolding(count.current > 0);
  }, []);
  return { holding, onPicker };
}
