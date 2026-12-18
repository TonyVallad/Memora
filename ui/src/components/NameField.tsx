import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";

import { api, type PersonSummary } from "../api";
import { useImport } from "../import/ImportProvider";
import { personMatches, type NamePart } from "../personLabel";
import { FaceCrop } from "./FaceCrop";
import { PersonName } from "./PersonName";

/** People already in the library, for name suggestions. */
export function usePeople(): { people: PersonSummary[]; thumbnailsDir: string } {
  const { libraryVersion } = useImport();
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [thumbnailsDir, setThumbnailsDir] = useState("");
  useEffect(() => {
    let cancelled = false;
    api
      .listPeople()
      .then((listed) => {
        if (cancelled) return;
        setPeople(listed.items);
        setThumbnailsDir(listed.thumbnailsDir);
      })
      .catch((error: unknown) => console.error("[faces]", error));
    return () => {
      cancelled = true;
    };
  }, [libraryVersion]);
  return { people, thumbnailsDir };
}

/** A name box that offers people already in the library as you type. */
export function NameField({
  value,
  onChange,
  people,
  placeholder,
  part,
  onPick,
  thumbnailsDir,
  margin = 1.6,
  light = false,
  side = false,
}: {
  value: string;
  onChange: (value: string) => void;
  people: PersonSummary[];
  placeholder: string;
  /** Which part of the name this box edits. Suggestions only search that part. */
  part: NamePart;
  onPick?: (person: PersonSummary) => void;
  thumbnailsDir?: string;
  margin?: number;
  /** White field and list, for placing the box on top of a picture. */
  light?: boolean;
  /** Draw suggestions beside the tagging card so they don't cover the other fields. */
  side?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const anchor = useAnchor(input, open, side);
  const matches = people.filter((person) => personMatches(person, value, part)).slice(0, 8);
  const measure = () => setOpen(true);

  return (
    <div className="name-field">
      <input
        ref={input}
        value={value}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value);
          measure();
        }}
        onFocus={measure}
        onBlur={() => setOpen(false)}
      />
      {open &&
        matches.length > 0 &&
        anchor &&
        createPortal(
          <ul
            className={light ? "name-suggest light" : "name-suggest"}
            style={suggestStyle(anchor.field, anchor.card)}
          >
            {matches.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    if (onPick) onPick(person);
                    else onChange(person.displayName);
                    setOpen(false);
                  }}
                >
                  {person.avatar && thumbnailsDir ? (
                    <FaceCrop
                      pictureId={person.avatar.pictureId}
                      thumbnailsDir={thumbnailsDir}
                      x={person.avatar.x}
                      y={person.avatar.y}
                      width={person.avatar.width}
                      height={person.avatar.height}
                      alt=""
                      margin={margin}
                    />
                  ) : (
                    <span className="name-suggest-gap" />
                  )}
                  <PersonName person={person} />
                </button>
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}

interface Anchor {
  field: DOMRect;
  /** The tagging card, when suggestions should sit beside it. */
  card: DOMRect | null;
}

/** Keeps the suggestion list glued to the input while the page scrolls. */
function useAnchor(
  input: RefObject<HTMLInputElement | null>,
  open: boolean,
  side: boolean,
): Anchor | null {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  useEffect(() => {
    if (!open) return;
    const update = () => {
      const element = input.current;
      if (!element) return;
      const card = side ? element.closest(".face-tag") : null;
      setAnchor({
        field: element.getBoundingClientRect(),
        card: card ? card.getBoundingClientRect() : null,
      });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [input, open, side]);
  return open ? anchor : null;
}

function suggestStyle(rect: DOMRect, card: DOMRect | null): CSSProperties {
  if (card) return besideStyle(card);
  const margin = 8;
  const width = Math.min(Math.max(rect.width, 260), window.innerWidth - margin * 2);
  const left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin);
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
  return {
    position: "fixed",
    left,
    width,
    top: openUp ? undefined : rect.bottom + 2,
    bottom: openUp ? window.innerHeight - rect.top + 2 : undefined,
    maxHeight: Math.max(80, openUp ? spaceAbove : spaceBelow),
    overflow: "auto",
    zIndex: 40,
  };
}

/** Places the list next to the tagging card, on the side with more room. */
function besideStyle(card: DOMRect): CSSProperties {
  const margin = 8;
  const roomRight = window.innerWidth - card.right - margin;
  const roomLeft = card.left - margin;
  const openRight = roomRight >= roomLeft;
  const width = Math.min(280, Math.max(openRight ? roomRight : roomLeft, 160));
  const left = openRight
    ? Math.min(card.right + margin, window.innerWidth - width - margin)
    : Math.max(margin, card.left - margin - width);
  const top = Math.max(margin, Math.min(card.top, window.innerHeight - margin - 120));
  return {
    position: "fixed",
    left,
    top,
    width,
    maxHeight: Math.max(120, window.innerHeight - top - margin),
    overflow: "auto",
    zIndex: 40,
  };
}
