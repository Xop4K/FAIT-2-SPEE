import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
} from 'react';
import { fr, type TranslationDict } from './fr';
import { en } from './en';
import {
  DEFAULT_LANGUAGE,
  isAppLanguage,
  LANGUAGE_STORAGE_KEY,
  type AppLanguage,
} from './types';

export {
  DEFAULT_LANGUAGE,
  isAppLanguage,
  LANGUAGE_STORAGE_KEY,
  type AppLanguage,
} from './types';
export { type TranslationDict } from './fr';
export {
  getLocalizedCategory,
  getLocalizedEquipment,
  getLocalizedEquipmentHint,
  getLocalizedMuscle,
  getLocalizedRole,
  getLocalizedWeekday,
  GOAL_FULL_LABELS,
  GOAL_HINTS,
  GOAL_LABELS,
  LEVEL_DESCS,
  LEVEL_LABELS,
  LIMITATION_HINTS,
  LIMITATION_LABELS,
  ORGANISATION_HINTS,
  ORGANISATION_LABELS,
  EQUIPMENT_PREF_LABELS,
  STRATEGY_LABELS,
  SALLE_TYPE_LABELS,
  TRANSITION_CATEGORY_LABELS,
} from './taxonomy';
export {
  getLocalizedExerciseName,
  getLocalizedExerciseInstructions,
  getFrenchExerciseNameById,
  matchesExerciseSearch,
  getCatalogueI18nStats,
} from './exercise';
export { localizeServiceMessage } from './serviceMessages';

const DICTS: Record<AppLanguage, TranslationDict> = { fr, en };

/**
 * Resolves the active language using the strict priority rule:
 * 1. Persisted database preference (`db.preferences.langue`)
 * 2. Local mirror (`localStorage['fait2spee_lang']`)
 * 3. Default `'fr'`
 */
export function resolveInitialLanguage(dbLang?: unknown): AppLanguage {
  if (isAppLanguage(dbLang)) return dbLang;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (isAppLanguage(stored)) return stored;
    }
  } catch {
    // Ignore storage access errors (private browsing, SSR, etc.)
  }
  return DEFAULT_LANGUAGE;
}

export function persistLanguageMirror(lang: AppLanguage): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function getLocaleTag(lang: AppLanguage): string {
  return lang === 'en' ? 'en-US' : 'fr-FR';
}

export function formatDateLocalized(
  value: string | number | Date,
  lang: AppLanguage,
  options?: Intl.DateTimeFormatOptions,
): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat(
    getLocaleTag(lang),
    options ?? { day: 'numeric', month: 'short', year: 'numeric' },
  ).format(d);
}

export function formatDateTimeLocalized(
  value: string | number | Date,
  lang: AppLanguage,
): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat(getLocaleTag(lang), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function interpolate(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    params[key] !== undefined ? String(params[key]) : `{${key}}`,
  );
}

export interface I18nContextValue {
  lang: AppLanguage;
  dict: TranslationDict;
  setLanguage: (lang: AppLanguage) => void;
  t: (
    path: string,
    params?: Record<string, string | number>,
  ) => string;
  tr: (frText: string, enText: string) => string;
}

function lookupPath(obj: unknown, path: string): string | undefined {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in cur) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof cur === 'string' ? cur : undefined;
}

const DEFAULT_CONTEXT: I18nContextValue = {
  lang: DEFAULT_LANGUAGE,
  dict: fr,
  setLanguage: () => {},
  t: (path, params) => interpolate(lookupPath(fr, path) ?? path, params),
  tr: (frText, _enText) => frText,
};

const I18nContext = createContext<I18nContextValue>(DEFAULT_CONTEXT);

export interface I18nProviderProps {
  lang: AppLanguage;
  onChangeLanguage: (lang: AppLanguage) => void;
  children: React.ReactNode;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({
  lang,
  onChangeLanguage,
  children,
}) => {
  const setLanguage = useCallback(
    (next: AppLanguage) => {
      if (!isAppLanguage(next)) return;
      persistLanguageMirror(next);
      onChangeLanguage(next);
    },
    [onChangeLanguage],
  );

  // Sync <html lang> and <title> with active language
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.title = DICTS[lang].app.title;
    }
    persistLanguageMirror(lang);
  }, [lang]);

  const value = useMemo<I18nContextValue>(() => {
    const dict = DICTS[lang];
    return {
      lang,
      dict,
      setLanguage,
      t: (path, params) => {
        const raw = lookupPath(dict, path) ?? lookupPath(fr, path) ?? path;
        return interpolate(raw, params);
      },
      tr: (frText, enText) => (lang === 'en' ? enText : frText),
    };
  }, [lang, setLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
