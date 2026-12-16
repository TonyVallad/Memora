import { useState, type FormEvent } from "react";

import { MAX_PROFILE_NAME_LEN } from "../api";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";

interface Props {
  label: string;
  submitLabel: string;
  initialName?: string;
  onSubmit: (name: string) => Promise<void>;
  onCancel?: () => void;
}

export function NameForm({ label, submitLabel, initialName = "", onSubmit, onCancel }: Props) {
  const t = useT();
  const [name, setName] = useState(initialName);
  const { run, error, busy } = useAction();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => onSubmit(name));
  };

  return (
    <form className="name-form" onSubmit={submit}>
      <label>
        <span>{label}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={MAX_PROFILE_NAME_LEN}
          autoFocus
          required
        />
      </label>
      <div className="row">
        <button className="primary" type="submit" disabled={busy || !name.trim()}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy}>
            {t("cancel")}
          </button>
        )}
      </div>
      <ErrorText error={error} />
    </form>
  );
}
