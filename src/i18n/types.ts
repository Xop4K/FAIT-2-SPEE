export type AppLanguage = 'fr' | 'en';

export const DEFAULT_LANGUAGE: AppLanguage = 'fr';
export const LANGUAGE_STORAGE_KEY = 'fait2spee_lang';

export function isAppLanguage(value: unknown): value is AppLanguage {
  return value === 'fr' || value === 'en';
}
