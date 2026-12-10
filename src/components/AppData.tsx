import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import { APP_TITLE } from '../config';
import { AppSettings, EventSheet, VocabularyItem } from '../types';
import { t } from '../i18n';
import { broadcast, useBroadcast } from '../utils/sync';

// Données communes aux onglets, chargées une fois après la connexion : réglages du dashboard
// (titre, listes d'annotation, types d'événement) et fiches des événements de collecte.

// Valeurs affichées le temps du chargement des réglages (listes vides : les champs restent utilisables).
const LOADING_SETTINGS: AppSettings = {
  app: { title: APP_TITLE, subtitle: '' },
  vocabularies: {},
  vocabulary_labels: {},
  event_types: [],
  custom_dimensions: [],
  custom_moment_kinds: [],
  moment_kinds: [],
  minor_moment_kinds: [],
  collection_labels: {},
  event_labels: {},
  updated_at: null,
  updated_by: null,
};

interface AppDataValue {
  settings: AppSettings;
  setSettings: (settings: AppSettings) => void;
  sheets: EventSheet[];
  replaceSheet: (event: string, sheet: EventSheet | null) => void;
}

const AppDataContext = createContext<AppDataValue | null>(null);

export const AppDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(LOADING_SETTINGS);
  const [sheets, setSheets] = useState<EventSheet[]>([]);
  useEffect(() => {
    api.getSettings().then(setSettings).catch(() => {});
    api.getEventSheets().then((result) => setSheets(result.sheets)).catch(() => setSheets([]));
  }, []);
  const applySheet = useCallback((event: string, sheet: EventSheet | null) => setSheets((current) => (sheet
    ? [...current.filter((item) => item.event !== event), sheet]
    : current.filter((item) => item.event !== event))), []);
  // Fiche enregistrée ici : aussi mise à jour dans les fenêtres reliées (copies des graphiques).
  const replaceSheet = useCallback((event: string, sheet: EventSheet | null) => {
    applySheet(event, sheet);
    broadcast('sheet', { event, sheet });
  }, [applySheet]);
  useBroadcast('sheet', (value) => {
    const { event, sheet } = value as { event: string; sheet: EventSheet | null };
    if (typeof event === 'string') applySheet(event, sheet);
  });
  // Réglages enregistrés ici (noms des collectes, types d'événement…) : repris par les fenêtres reliées.
  const saveSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    broadcast('settings', next);
  }, []);
  useBroadcast('settings', (value) => { if (value && typeof value === 'object') setSettings(value as AppSettings); });
  const value = useMemo(() => ({ settings, setSettings: saveSettings, sheets, replaceSheet }), [settings, saveSettings, sheets, replaceSheet]);
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
};

// Hors de AppDataProvider (tests de composants isolés), les réglages de chargement sont renvoyés.
export function useAppData(): AppDataValue {
  return useContext(AppDataContext) || { settings: LOADING_SETTINGS, setSettings: () => {}, sheets: [], replaceSheet: () => {} };
}

export const useSettings = () => useAppData().settings;

// Noms d'affichage des collectes (Réglages), par clé de collecte.
export const useCollectionLabels = () => useAppData().settings.collection_labels || {};

// Libellé de chaque événement d'après sa fiche : « titre · tour » (par ex. « France – Angleterre · match pour la 3e place »).
// Titres des fiches (avec la phase, s'il y en a une).
export function useSheetTitles(): Record<string, string> {
  const { sheets } = useAppData();
  return useMemo(() => Object.fromEntries(sheets.filter((sheet) => sheet.title).map((sheet) => [
    sheet.event,
    sheet.stage ? `${sheet.title} · ${sheet.stage.charAt(0).toLowerCase()}${sheet.stage.slice(1)}` : sheet.title,
  ])), [sheets]);
}

// Noms des événements montrés aux utilisateurs : le nom choisi dans les Réglages, sinon le titre de la fiche.
export function useEventTitles(): Record<string, string> {
  const sheetTitles = useSheetTitles();
  const { settings } = useAppData();
  return useMemo(() => ({ ...sheetTitles, ...(settings.event_labels || {}) }), [sheetTitles, settings.event_labels]);
}

// Éléments d'une liste d'annotation, et libellé d'une valeur (la valeur elle-même si elle n'est plus dans la liste).
export const vocabulary = (settings: AppSettings, key: string): VocabularyItem[] => settings.vocabularies[key] || [];
export const labelOf = (settings: AppSettings, key: string, value: string) => t(vocabulary(settings, key).find((entry) => entry.value === value)?.label || value);

// Type d'événement d'une fiche (libellés des participants, du résultat, moments proposés).
export const eventTypeOf = (settings: AppSettings, type: string | undefined) => settings.event_types.find((item) => item.id === type)
  || settings.event_types.find((item) => item.id === 'other')
  || { id: 'other', label: 'Autre', participants_label: 'Participants', result_label: 'Résultat', start_label: 'Début', moment_kinds: [] };
