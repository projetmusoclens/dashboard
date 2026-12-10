import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { EN } from './en';

// Langue de l'interface (français ou anglais), choisie par l'utilisateur et gardée dans le navigateur.
// Les textes sont écrits en français dans le code : t('Texte') renvoie la traduction anglaise si elle existe
// (dictionnaire en.ts, indexé par le texte français), sinon le texte tel quel. Les données (posts, titres
// saisis, annotations) ne sont pas traduites.

export type Lang = 'fr' | 'en';
export const LANGS: Lang[] = ['fr', 'en'];
const STORAGE_KEY = 'heimdall-lang';

function initialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch { /* stockage indisponible */ }
  return 'fr';
}

let current: Lang = typeof window === 'undefined' ? 'fr' : initialLang();

export const getLang = (): Lang => current;
export const locale = (): string => (current === 'en' ? 'en-GB' : 'fr-FR');

type Vars = Record<string, string | number | null | undefined>;

// Texte dans la langue courante ; {nom} est remplacé par vars.nom.
export function t(fr: string, vars?: Vars): string {
  const base = current === 'en' ? (EN[fr] ?? fr) : fr;
  if (!vars) return base;
  return base.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key] ?? '') : match));
}

// Accord simple : t(un, { n }) si n vaut 1 (ou 0 en français), sinon t(plusieurs, { n }).
export function tn(n: number, one: string, many: string, vars?: Vars): string {
  const singular = current === 'en' ? n === 1 : n < 2;
  return t(singular ? one : many, { n: n.toLocaleString(locale()), ...vars });
}

// Formats de date et de nombre de la langue courante (mis en cache par langue).
const formats = new Map<string, Intl.DateTimeFormat>();
export function dateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${current}|${JSON.stringify(options)}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale(), options);
    formats.set(key, format);
  }
  return format;
}
export const formatNumber = (value: number) => value.toLocaleString(locale());

// Change la langue sans redessiner (le composant LanguageProvider s'en charge ; utile aux tests).
export function applyLang(lang: Lang) {
  current = lang;
  try { window.localStorage.setItem(STORAGE_KEY, lang); } catch { /* stockage indisponible */ }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

interface LanguageValue { lang: Lang; setLang: (lang: Lang) => void }
const LanguageContext = createContext<LanguageValue>({ lang: 'fr', setLang: () => {} });

// À placer à la racine : changer de langue fait redessiner toute l'application.
export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setState] = useState<Lang>(() => {
    applyLang(current);
    return current;
  });
  const setLang = useCallback((next: Lang) => {
    applyLang(next);
    setState(next);
  }, []);
  // Langue changée dans une autre fenêtre du dashboard (copie d'un graphique, autre onglet) : appliquée ici aussi.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || (event.newValue !== 'fr' && event.newValue !== 'en')) return;
      current = event.newValue;
      if (typeof document !== 'undefined') document.documentElement.lang = event.newValue;
      setState(event.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  // Seuls les composants qui lisent la langue (useLang) se redessinent, avec tous leurs enfants : la racine
  // de l'application la lit. Les calculs mis en cache (useMemo) qui produisent du texte dépendent de lang.
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLang = () => useContext(LanguageContext);

// Bouton FR / EN.
export const LanguageSwitch: React.FC<{ className?: string }> = ({ className }) => {
  const { lang, setLang } = useLang();
  return (
    <div className={`language-switch ${className || ''}`} role="group" aria-label={t('Langue de l’interface')}>
      {LANGS.map((item) => (
        <button key={item} type="button" className={item === lang ? 'active' : ''} aria-pressed={item === lang} onClick={() => setLang(item)} lang={item} title={item === 'fr' ? 'Français' : 'English'}>
          {item.toUpperCase()}
        </button>
      ))}
    </div>
  );
};
