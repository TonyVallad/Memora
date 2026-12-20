import { useEffect, useState } from "react";

import { api, type PeopleGroup, type PersonSummary } from "../api";
import { useT } from "../i18n";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";

export function GroupsSection() {
  const t = useT();
  const [groups, setGroups] = useState<PeopleGroup[]>([]);
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const [listed, known] = await Promise.all([api.listGroups(), api.listPeople()]);
      setGroups(listed);
      setPeople(known.items);
    });
  }, [run]);

  return (
    <div className="groups">
      <p className="muted">{t("group-hint")}</p>
      <form
        className="editor"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) return;
          void run(async () => {
            await api.createGroup(trimmed, note.trim() || null);
            setName("");
            setNote("");
            const listed = await api.listGroups();
            setGroups(listed);
          });
        }}
      >
        <label className="field">
          <span>{t("group-name")}</span>
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">
          <span>{t("group-note")}</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <button className="primary" disabled={busy || name.trim().length === 0}>
          {t("group-create")}
        </button>
      </form>
      <ErrorText error={error} />
      {groups.map((group) => (
        <GroupCard
          key={group.id}
          group={group}
          people={people}
          onChanged={(next) =>
            setGroups((current) => current.map((item) => (item.id === next.id ? next : item)))
          }
          onDeleted={(id) => setGroups((current) => current.filter((item) => item.id !== id))}
        />
      ))}
    </div>
  );
}

function GroupCard({
  group,
  people,
  onChanged,
  onDeleted,
}: {
  group: PeopleGroup;
  people: PersonSummary[];
  onChanged: (group: PeopleGroup) => void;
  onDeleted: (id: string) => void;
}) {
  const t = useT();
  const [name, setName] = useState(group.name);
  const [note, setNote] = useState(group.note ?? "");
  const { run, error, busy } = useAction();

  const toggle = (personId: string) => {
    const members = group.members.includes(personId)
      ? group.members.filter((id) => id !== personId)
      : [...group.members, personId];
    void run(async () => onChanged(await api.setGroupMembers(group.id, members)));
  };

  return (
    <section className="group-card">
      <div className="row">
        <input value={name} onChange={(event) => setName(event.target.value)} />
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () =>
              onChanged(await api.updateGroup(group.id, name.trim(), note.trim() || null)),
            )
          }
        >
          {t("settings-save")}
        </button>
        <button
          type="button"
          className="danger"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await api.deleteGroup(group.id);
              onDeleted(group.id);
            })
          }
        >
          {t("group-delete")}
        </button>
      </div>
      <textarea value={note} onChange={(event) => setNote(event.target.value)} />
      <div className="check-grid">
        {people.map((person) => (
          <label key={person.id} className="check">
            <input
              type="checkbox"
              checked={group.members.includes(person.id)}
              disabled={busy}
              onChange={() => toggle(person.id)}
            />
            {person.displayName}
          </label>
        ))}
      </div>
      <ErrorText error={error} />
    </section>
  );
}
