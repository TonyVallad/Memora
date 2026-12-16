import { FluentBundle, FluentResource, type FluentVariable } from "@fluent/bundle";
import { LocalizationProvider, ReactLocalization, useLocalization } from "@fluent/react";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";

import { LANGUAGES, type Language } from "./api";

const FALLBACK: Language = "en";

const sources = import.meta.glob<string>("../../locales/*/main.ftl", {
  query: "?raw",
  import: "default",
  eager: true,
});

function sourceFor(language: Language): string {
  const entry = Object.entries(sources).find(([path]) => path.includes(`/locales/${language}/`));
  return entry?.[1] ?? "";
}

function createBundle(language: Language): FluentBundle {
  const bundle = new FluentBundle(language);
  const errors = bundle.addResource(new FluentResource(sourceFor(language)));
  for (const error of errors) {
    console.error(`[i18n] ${language}:`, error);
  }
  return bundle;
}

function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}

/** The profile's language if set, otherwise the first supported system language, otherwise English. */
export function resolveLanguage(
  preferred: Language | null,
  systemLanguages: readonly string[],
): Language {
  if (preferred) return preferred;
  for (const tag of systemLanguages) {
    const base = tag.split("-")[0]?.toLowerCase() ?? "";
    if (isLanguage(base)) return base;
  }
  return FALLBACK;
}

export function I18nProvider({ language, children }: { language: Language; children: ReactNode }) {
  const l10n = useMemo(() => {
    const bundles = [createBundle(language)];
    if (language !== FALLBACK) bundles.push(createBundle(FALLBACK));
    return new ReactLocalization(bundles);
  }, [language]);

  return (
    <LanguageContext value={language}>
      <LocalizationProvider l10n={l10n}>{children}</LocalizationProvider>
    </LanguageContext>
  );
}

const LanguageContext = createContext<Language>(FALLBACK);

/** The resolved UI language, for `Intl` formatting. */
export function useLanguage(): Language {
  return useContext(LanguageContext);
}

export type Translate = (id: string, args?: Record<string, FluentVariable>) => string;

export function useT(): Translate {
  const { l10n } = useLocalization();
  return useCallback((id, args) => l10n.getString(id, args), [l10n]);
}
