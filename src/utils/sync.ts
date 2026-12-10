import { useCallback, useEffect, useRef, useState } from 'react';

// Fenêtres reliées : la page et ses copies en fenêtre séparée partagent filtres, thème et réglages des graphiques.
// Chaque valeur partagée a une clé ; un changement dans une fenêtre est envoyé aux autres (BroadcastChannel,
// limité aux fenêtres du même site dans le même navigateur). Une fenêtre qui s'ouvre demande les valeurs en cours.

type Message =
  | { type: 'set'; key: string; value: unknown; from: string }
  | { type: 'get'; key: string; from: string }
  | { type: 'event'; key: string; value: unknown; from: string };

const SELF = Math.random().toString(36).slice(2);
// Groupe de fenêtres reliées : la page et les copies qu'elle a ouvertes (deux onglets du dashboard ouverts
// séparément restent indépendants). Une copie reçoit le groupe de sa page dans son adresse.
function readGroup(): string {
  if (typeof window === 'undefined') return SELF;
  try {
    const state = JSON.parse(new URLSearchParams(window.location.search).get('state') || '{}');
    if (typeof state.group === 'string' && state.group) return state.group;
  } catch { /* adresse abîmée */ }
  return SELF;
}
export const LINK_GROUP = readGroup();
const channel: BroadcastChannel | null = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('heimdall-sync');
const listeners = new Set<(message: Message) => void>();
if (channel) channel.onmessage = (event: MessageEvent<Message>) => { if (event.data?.from !== SELF) listeners.forEach((listener) => listener(event.data)); };

function post(message: { type: Message['type']; key: string; value?: unknown }) {
  try { channel?.postMessage({ ...message, key: `${LINK_GROUP}:${message.key}`, from: SELF }); } catch { /* valeur non transmissible : ignorée */ }
}

function subscribe(listener: (message: Message) => void) {
  const prefix = `${LINK_GROUP}:`;
  const scoped = (message: Message) => { if (message.key?.startsWith(prefix)) listener({ ...message, key: message.key.slice(prefix.length) }); };
  listeners.add(scoped);
  return () => { listeners.delete(scoped); };
}

// Comme useState, mais la valeur est la même dans toutes les fenêtres reliées.
// Une valeur reçue d'une autre fenêtre n'est pas renvoyée (pas d'écho).
export function useSyncedState<T>(key: string, initial: T | (() => T)): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(initial);
  const valueRef = useRef(value);
  valueRef.current = value;
  const lastJson = useRef(JSON.stringify(value));
  const mounted = useRef(false);

  useEffect(() => subscribe((message) => {
    if (message.key !== key) return;
    if (message.type === 'get') post({ type: 'set', key, value: valueRef.current });
    if (message.type === 'set') {
      const json = JSON.stringify(message.value);
      if (json === lastJson.current) return;
      lastJson.current = json;
      setValue(message.value as T);
    }
  }), [key]);

  // À l'ouverture : valeur en cours dans les autres fenêtres, s'il y en a.
  useEffect(() => { post({ type: 'get', key }); }, [key]);

  useEffect(() => {
    const json = JSON.stringify(value);
    if (!mounted.current) { mounted.current = true; lastJson.current = json; return; }
    if (json === lastJson.current) return;
    lastJson.current = json;
    post({ type: 'set', key, value });
  }, [key, value]);

  return [value, setValue];
}

// Signal ponctuel aux autres fenêtres (fiche d'événement enregistrée, moments modifiés…).
export function broadcast(key: string, value?: unknown) {
  post({ type: 'event', key, value });
}

export function useBroadcast(key: string, handler: (value: unknown) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => subscribe((message) => { if (message.type === 'event' && message.key === key) handlerRef.current(message.value); }), [key]);
}

// Ensemble partagé (stocké en tableau, transmissible) : valeur et bascule d'un élément.
export function useSyncedSet(key: string): [Set<string>, (update: (current: Set<string>) => Set<string>) => void] {
  const [list, setList] = useSyncedState<string[]>(key, []);
  const set = new Set(list);
  const update = useCallback((fn: (current: Set<string>) => Set<string>) => setList((current) => Array.from(fn(new Set(current))).sort()), [setList]);
  return [set, update];
}
