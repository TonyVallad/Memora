import { invoke } from "@tauri-apps/api/core";

export const LANGUAGES = ["en", "fr", "es", "it"] as const;
export type Language = (typeof LANGUAGES)[number];
export type Theme = "light" | "dark";

/** Must match `MAX_NAME_LEN` in `memora-core/src/profiles.rs`. */
export const MAX_PROFILE_NAME_LEN = 50;

export interface UserProfile {
  id: string;
  name: string;
  /** `null` means "follow the system language". */
  language: Language | null;
  theme: Theme;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface LockOwner {
  user: string;
  machine: string;
  pid: number;
}

export type LibraryStatus =
  | { state: "notConfigured" }
  | { state: "open"; path: string }
  | { state: "missing"; path: string }
  | { state: "locked"; path: string; owner: LockOwner | null }
  | { state: "failed"; path: string; message: string };

export interface AppStatus {
  library: LibraryStatus;
  profiles: UserProfile[];
  lastProfileId: string | null;
  activeProfileId: string | null;
}

export type CommandError =
  | { kind: "noLibrary" }
  | { kind: "libraryFolderMissing"; path: string }
  | { kind: "libraryLocked"; owner: LockOwner | null }
  | { kind: "databaseTooNew" }
  | { kind: "profileNotFound" }
  | { kind: "invalidProfileName" }
  | { kind: "profileNameTaken" }
  | { kind: "internal"; message: string };

export function asCommandError(error: unknown): CommandError {
  if (typeof error === "object" && error !== null && "kind" in error) {
    return error as CommandError;
  }
  return { kind: "internal", message: String(error) };
}

export const api = {
  getStatus: () => invoke<AppStatus>("get_status"),
  openLibrary: (path: string) => invoke<AppStatus>("open_library", { path }),
  createProfile: (name: string) => invoke<UserProfile>("create_profile", { name }),
  renameProfile: (id: string, name: string) => invoke<UserProfile>("rename_profile", { id, name }),
  deleteProfile: (id: string) => invoke<void>("delete_profile", { id }),
  selectProfile: (id: string) => invoke<UserProfile>("select_profile", { id }),
  leaveProfile: () => invoke<void>("leave_profile"),
  setProfileLanguage: (id: string, language: Language | null) =>
    invoke<UserProfile>("set_profile_language", { id, language }),
  setProfileTheme: (id: string, theme: Theme) =>
    invoke<UserProfile>("set_profile_theme", { id, theme }),
};
