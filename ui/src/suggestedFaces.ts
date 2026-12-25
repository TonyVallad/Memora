import type { FaceView } from "./api";

export interface SuggestedPerson {
  id: string;
  name: string | null;
}

export interface SuggestedGroup {
  personId: string | null;
  name: string | null;
  faces: FaceView[];
}

/** The person currently offered on a suggested face, if any. */
export function offeredPerson(face: FaceView): SuggestedPerson | null {
  if (face.personId) return { id: face.personId, name: face.personName };
  const candidate = face.candidates[0];
  if (!candidate) return null;
  return { id: candidate.personId, name: candidate.name };
}

/** Best match for a group of similar untagged faces, if any candidate exists. */
export function groupBestMatch(faces: FaceView[]): SuggestedPerson | null {
  const votes = new Map<string, { name: string | null; count: number; score: number }>();
  for (const face of faces) {
    const candidate = face.candidates[0];
    if (!candidate) continue;
    const current = votes.get(candidate.personId);
    if (current) {
      current.count += 1;
      current.score = Math.max(current.score, candidate.score);
      if (!current.name) current.name = candidate.name;
    } else {
      votes.set(candidate.personId, {
        name: candidate.name,
        count: 1,
        score: candidate.score,
      });
    }
  }
  let best: { id: string; name: string | null; count: number; score: number } | null = null;
  for (const [id, vote] of votes) {
    if (
      !best ||
      vote.count > best.count ||
      (vote.count === best.count && vote.score > best.score)
    ) {
      best = { id, name: vote.name, count: vote.count, score: vote.score };
    }
  }
  return best ? { id: best.id, name: best.name } : null;
}

/** Groups suggestions by person. Larger groups first; unnamed faces last. */
export function groupSuggestedFaces(faces: FaceView[]): SuggestedGroup[] {
  const groups = new Map<string, SuggestedGroup>();
  const unnamed: FaceView[] = [];
  for (const face of faces) {
    const offered = offeredPerson(face);
    if (!offered) {
      unnamed.push(face);
      continue;
    }
    const existing = groups.get(offered.id);
    if (existing) {
      existing.faces.push(face);
      if (!existing.name && offered.name) existing.name = offered.name;
      continue;
    }
    groups.set(offered.id, { personId: offered.id, name: offered.name, faces: [face] });
  }
  const list = [...groups.values()].sort((left, right) => {
    if (right.faces.length !== left.faces.length) return right.faces.length - left.faces.length;
    return (left.name ?? "").localeCompare(right.name ?? "", undefined, { sensitivity: "base" });
  });
  if (unnamed.length > 0) {
    list.push({ personId: null, name: null, faces: unnamed });
  }
  return list;
}
