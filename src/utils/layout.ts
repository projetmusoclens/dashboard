import { useCallback, useState } from 'react';

// Mise en page : préférences d'affichage gardées par ce navigateur (menu replié, panneau latéral ouvert…).
// Sans stockage disponible (navigation privée), la valeur par défaut s'applique à chaque visite.

// Largeur d'écran à partir de laquelle un panneau latéral ouvert s'insère à côté du contenu ;
// en dessous, il s'ouvre par-dessus (mêmes seuils que App.css).
export const WIDE_SCREEN = 1500;
export const isWideScreen = () => typeof window !== 'undefined' && window.innerWidth >= WIDE_SCREEN;

function read(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === '1';
  } catch {
    return fallback;
  }
}

export function usePersistentFlag(key: string, fallback: () => boolean): [boolean, (value: boolean) => void, () => void] {
  const [value, setValue] = useState(() => read(key, fallback()));
  const set = useCallback((next: boolean) => {
    setValue(next);
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* préférence non gardée */ }
  }, [key]);
  const toggle = useCallback(() => setValue((current) => {
    try { localStorage.setItem(key, current ? '0' : '1'); } catch { /* préférence non gardée */ }
    return !current;
  }), [key]);
  return [value, set, toggle];
}

// Panneau latéral (annotation, nœud du graphe) : sur grand écran, ouvert ou fermé selon la dernière préférence
// (ouvert par défaut) ; sur petit écran, toujours fermé à l'ouverture de l'onglet, et l'ouvrir n'y change pas la
// préférence. Redimensionner la fenêtre ne change rien : un panneau en cours d'utilisation reste ouvert.
export function usePanelFlag(key: string): [boolean, (value: boolean) => void, () => void] {
  const [value, setValue] = useState(() => isWideScreen() && read(key, true));
  const remember = (next: boolean) => {
    if (!isWideScreen()) return;
    try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* préférence non gardée */ }
  };
  const set = useCallback((next: boolean) => { setValue(next); remember(next); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = useCallback(() => setValue((current) => { remember(!current); return !current; }), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, set, toggle];
}
