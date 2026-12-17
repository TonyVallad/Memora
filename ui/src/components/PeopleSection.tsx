import { useEffect, useState } from "react";

import {
  api,
  type FaceBox,
  type FaceView,
  type PartialDate,
  type Person,
  type PersonDraft,
  type PersonSummary,
} from "../api";
import { useT } from "../i18n";
import { useImport } from "../import/ImportProvider";
import { thumbnailUrl } from "../thumbnails";
import { useAction } from "../useAction";
import { ErrorText } from "./ErrorText";
import { FaceCrop } from "./FaceCrop";

type Screen = "list" | "review" | "clusters";

interface Props {
  profileId: string;
  focusId: string | null;
  onFocus: (id: string | null) => void;
}

export function PeopleSection({ profileId, focusId, onFocus }: Props) {
  const t = useT();
  const [screen, setScreen] = useState<Screen>("list");
  if (focusId) {
    return <PersonProfile profileId={profileId} personId={focusId} onBack={() => onFocus(null)} />;
  }
  return (
    <div className="people">
      <div className="viewer-toolbar">
        <button className={screen === "list" ? "primary" : ""} onClick={() => setScreen("list")}>
          {t("nav-people")}
        </button>
        <button
          className={screen === "review" ? "primary" : ""}
          onClick={() => setScreen("review")}
        >
          {t("people-review")}
        </button>
        <button
          className={screen === "clusters" ? "primary" : ""}
          onClick={() => setScreen("clusters")}
        >
          {t("people-clusters")}
        </button>
        <button onClick={() => onFocus("new")}>{t("people-new")}</button>
      </div>
      {screen === "list" && <PeopleList onOpen={onFocus} />}
      {screen === "review" && <Review onOpen={onFocus} />}
      {screen === "clusters" && <Clusters />}
    </div>
  );
}

function PeopleList({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useT();
  const { libraryVersion } = useImport();
  const [people, setPeople] = useState<PersonSummary[] | null>(null);
  const [dir, setDir] = useState("");
  const { run, error } = useAction();

  useEffect(() => {
    void run(async () => {
      const view = await api.listPeople();
      setDir(view.thumbnailsDir);
      setPeople(view.items);
    });
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!people) return <p className="muted">{t("loading")}</p>;
  if (people.length === 0) return <p className="muted">{t("people-empty")}</p>;
  return (
    <div className="people-grid">
      {people.map((person) => (
        <button key={person.id} className="person-card" onClick={() => onOpen(person.id)}>
          {person.avatar ? (
            <FaceCrop
              pictureId={person.avatar.pictureId}
              thumbnailsDir={dir}
              x={person.avatar.x}
              y={person.avatar.y}
              width={person.avatar.width}
              height={person.avatar.height}
              alt=""
            />
          ) : (
            <div className="thumb placeholder" />
          )}
          <span>{person.displayName}</span>
          <span className="muted">{t("people-pictures", { count: person.pictureCount })}</span>
        </button>
      ))}
    </div>
  );
}

function Review({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const [faces, setFaces] = useState<FaceView[] | null>(null);
  const [dir, setDir] = useState("");
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const view = await api.reviewFaces();
      setDir(view.thumbnailsDir);
      setFaces(view.items);
    });
  }, [run, libraryVersion]);

  if (error) return <ErrorText error={error} />;
  if (!faces) return <p className="muted">{t("loading")}</p>;
  if (faces.length === 0) return <p className="muted">{t("people-review-empty")}</p>;
  return (
    <div className="review-list">
      {faces.map((face) => (
        <div key={face.id} className="review-row">
          <FaceCrop
            pictureId={face.pictureId}
            thumbnailsDir={dir}
            x={face.x}
            y={face.y}
            width={face.width}
            height={face.height}
            alt=""
          />
          <div className="grow">
            <strong>{face.personName ?? t("people-unknown")}</strong>
            {face.personId && (
              <button className="link" onClick={() => onOpen(face.personId!)}>
                {t("people-open")}
              </button>
            )}
          </div>
          {face.personId && (
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.confirmFace(face.id, face.personId!);
                  refresh();
                })
              }
            >
              {t("people-confirm")}
            </button>
          )}
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.rejectFace(face.id);
                refresh();
              })
            }
          >
            {t("people-reject")}
          </button>
        </div>
      ))}
    </div>
  );
}

function Clusters() {
  const t = useT();
  const { libraryVersion, refresh } = useImport();
  const [groups, setGroups] = useState<FaceBox[][] | null>(null);
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [dir, setDir] = useState("");
  const [names, setNames] = useState<Record<number, string>>({});
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      const [clusters, listed] = await Promise.all([api.faceClusters(), api.listPeople()]);
      setDir(clusters.thumbnailsDir);
      setGroups(clusters.items);
      setPeople(listed.items);
    });
  }, [run, libraryVersion]);

  const nameGroup = (index: number, faces: FaceBox[]) =>
    run(async () => {
      const typed = names[index]?.trim();
      const existing = people.find(
        (person) => person.displayName.toLocaleLowerCase() === (typed ?? "").toLocaleLowerCase(),
      );
      const person = existing ? existing : await api.savePerson(null, emptyDraft(typed ?? ""));
      await api.nameFaces(
        faces.map((face) => face.id),
        person.id,
      );
      refresh();
    });

  if (error) return <ErrorText error={error} />;
  if (!groups) return <p className="muted">{t("loading")}</p>;
  if (groups.length === 0) return <p className="muted">{t("people-clusters-empty")}</p>;
  return (
    <div className="cluster-list">
      {groups.map((faces, index) => (
        <section key={faces.map((face) => face.id).join("-")}>
          <div className="people-grid">
            {faces.map((face) => (
              <FaceCrop
                key={face.id}
                pictureId={face.pictureId}
                thumbnailsDir={dir}
                x={face.x}
                y={face.y}
                width={face.width}
                height={face.height}
                alt=""
              />
            ))}
          </div>
          <div className="field-row">
            <input
              value={names[index] ?? ""}
              placeholder={t("people-name-cluster")}
              onChange={(event) =>
                setNames((current) => ({ ...current, [index]: event.target.value }))
              }
            />
            <button
              className="primary"
              disabled={busy || !(names[index] ?? "").trim()}
              onClick={() => void nameGroup(index, faces)}
            >
              {t("people-save")}
            </button>
          </div>
        </section>
      ))}
    </div>
  );
}

function PersonProfile({
  profileId,
  personId,
  onBack,
}: {
  profileId: string;
  personId: string;
  onBack: () => void;
}) {
  const t = useT();
  const { refresh } = useImport();
  const [person, setPerson] = useState<Person | null>(personId === "new" ? blankPerson() : null);
  const [me, setMe] = useState<string | null>(null);
  const [pictures, setPictures] = useState<FaceBox[]>([]);
  const [dir, setDir] = useState("");
  const [crops, setCrops] = useState(true);
  const { run, error, busy } = useAction();

  useEffect(() => {
    void run(async () => {
      setMe(await api.getMe(profileId));
      if (personId === "new") return;
      const [loaded, pics] = await Promise.all([
        api.getPerson(personId),
        api.personPictures(personId),
      ]);
      setPerson(loaded);
      setPictures(pics.items);
      setDir(pics.thumbnailsDir);
    });
  }, [run, personId, profileId]);

  if (error) return <ErrorText error={error} />;
  if (!person) return <p className="muted">{t("loading")}</p>;

  const save = () =>
    run(async () => {
      const saved = await api.savePerson(person.id || null, draftOf(person));
      setPerson(saved);
      refresh();
      if (personId === "new") onBack();
    });

  return (
    <div className="person-profile">
      <button onClick={onBack}>{t("people-back")}</button>
      <div className="settings">
        <label className="field">
          <span>{t("people-display-name")}</span>
          <input
            value={person.displayName}
            onChange={(event) => setPerson({ ...person, displayName: event.target.value })}
          />
        </label>
        <label className="field">
          <span>{t("people-given")}</span>
          <input
            value={person.givenName ?? ""}
            onChange={(event) =>
              setPerson({ ...person, givenName: emptyToNull(event.target.value) })
            }
          />
        </label>
        <label className="field">
          <span>{t("people-family")}</span>
          <input
            value={person.familyName ?? ""}
            onChange={(event) =>
              setPerson({ ...person, familyName: emptyToNull(event.target.value) })
            }
          />
        </label>
        <label className="field">
          <span>{t("people-maiden")}</span>
          <input
            value={person.maidenName ?? ""}
            onChange={(event) =>
              setPerson({ ...person, maidenName: emptyToNull(event.target.value) })
            }
          />
        </label>
        <label className="field">
          <span>{t("people-nicknames")}</span>
          <input
            value={person.nicknames.join(", ")}
            onChange={(event) =>
              setPerson({
                ...person,
                nicknames: event.target.value
                  .split(",")
                  .map((name) => name.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
        <label className="field">
          <span>{t("people-gender")}</span>
          <select
            value={person.gender ?? ""}
            onChange={(event) =>
              setPerson({
                ...person,
                gender: (event.target.value || null) as Person["gender"],
              })
            }
          >
            <option value="">{t("people-gender-none")}</option>
            <option value="female">{t("people-gender-female")}</option>
            <option value="male">{t("people-gender-male")}</option>
            <option value="other">{t("people-gender-other")}</option>
          </select>
        </label>
        <DateFields
          label={t("people-birth")}
          place={person.birthPlace}
          date={person.birth}
          onDate={(birth) => setPerson({ ...person, birth })}
          onPlace={(birthPlace) => setPerson({ ...person, birthPlace })}
        />
        <DateFields
          label={t("people-death")}
          place={person.deathPlace}
          date={person.death}
          onDate={(death) => setPerson({ ...person, death })}
          onPlace={(deathPlace) => setPerson({ ...person, deathPlace })}
        />
        <label className="field">
          <span>{t("people-notes")}</span>
          <textarea
            value={person.notes ?? ""}
            onChange={(event) => setPerson({ ...person, notes: emptyToNull(event.target.value) })}
          />
        </label>
        <div className="field-row">
          <button className="primary" disabled={busy} onClick={() => void save()}>
            {t("people-save")}
          </button>
          {person.id && (
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const next = me === person.id ? null : person.id;
                  await api.setMe(profileId, next);
                  setMe(next);
                })
              }
            >
              {t(me === person.id ? "people-me-clear" : "people-me")}
            </button>
          )}
          {person.id && (
            <button
              disabled={busy}
              onClick={() => {
                if (!window.confirm(t("people-delete-confirm", { name: person.displayName })))
                  return;
                void run(async () => {
                  await api.deletePerson(person.id);
                  refresh();
                  onBack();
                });
              }}
            >
              {t("people-delete")}
            </button>
          )}
        </div>
      </div>
      {person.id && (
        <>
          <div className="viewer-toolbar">
            <button className={crops ? "primary" : ""} onClick={() => setCrops(true)}>
              {t("people-crops")}
            </button>
            <button className={crops ? "" : "primary"} onClick={() => setCrops(false)}>
              {t("people-full")}
            </button>
          </div>
          <div className="people-grid">
            {pictures.map((face) => (
              <button
                key={face.id}
                className="person-card"
                title={t("people-profile-face")}
                onClick={() =>
                  void run(async () => {
                    await api.setProfileFace(person.id, face.id);
                    setPerson({ ...person, profileFaceId: face.id });
                  })
                }
              >
                {crops ? (
                  <FaceCrop
                    pictureId={face.pictureId}
                    thumbnailsDir={dir}
                    x={face.x}
                    y={face.y}
                    width={face.width}
                    height={face.height}
                    alt=""
                  />
                ) : (
                  <img src={thumbnailUrl(dir, face.pictureId)} alt="" className="thumb" />
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function DateFields({
  label,
  date,
  place,
  onDate,
  onPlace,
}: {
  label: string;
  date: PartialDate | null;
  place: string | null;
  onDate: (date: PartialDate | null) => void;
  onPlace: (place: string | null) => void;
}) {
  const t = useT();
  const year = date ? ("decade" in date ? date.decade : date.year) : "";
  const month = date && "month" in date ? date.month : "";
  const day = date && "day" in date ? date.day : "";
  const change = (nextYear: string, nextMonth: string, nextDay: string) => {
    const y = Number(nextYear);
    if (!nextYear || !Number.isInteger(y)) return onDate(null);
    if (!nextMonth) return onDate({ precision: "year", year: y });
    const m = Number(nextMonth);
    if (!nextDay) return onDate({ precision: "month", year: y, month: m });
    onDate({ precision: "day", year: y, month: m, day: Number(nextDay) });
  };
  return (
    <div className="field">
      <span>{label}</span>
      <div className="field-row">
        <input
          inputMode="numeric"
          placeholder={t("people-year")}
          value={year}
          onChange={(event) => change(event.target.value, String(month), String(day))}
        />
        <input
          inputMode="numeric"
          placeholder={t("people-month")}
          value={month}
          onChange={(event) => change(String(year), event.target.value, String(day))}
        />
        <input
          inputMode="numeric"
          placeholder={t("people-day")}
          value={day}
          onChange={(event) => change(String(year), String(month), event.target.value)}
        />
        <input
          placeholder={t("people-place")}
          value={place ?? ""}
          onChange={(event) => onPlace(emptyToNull(event.target.value))}
        />
      </div>
    </div>
  );
}

function blankPerson(): Person {
  return {
    id: "",
    displayName: "",
    givenName: null,
    familyName: null,
    maidenName: null,
    nicknames: [],
    gender: null,
    birth: null,
    birthPlace: null,
    death: null,
    deathPlace: null,
    notes: null,
    profileFaceId: null,
  };
}

function draftOf(person: Person): PersonDraft {
  return {
    displayName: person.displayName,
    givenName: person.givenName,
    familyName: person.familyName,
    maidenName: person.maidenName,
    nicknames: person.nicknames,
    gender: person.gender,
    birth: person.birth,
    birthPlace: person.birthPlace,
    death: person.death,
    deathPlace: person.deathPlace,
    notes: person.notes,
  };
}

function emptyDraft(displayName: string): PersonDraft {
  return { ...draftOf(blankPerson()), displayName };
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
