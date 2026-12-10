import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import { APP_TITLE } from '../config';
import { AppSettings, EventSheet, VocabularyItem } from '../types';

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
  const replaceSheet = useCallback((event: string, sheet: EventSheet | null) => setSheets((current) => (sheet
    ? [...current.filter((item) => item.event !== event), sheet]
    : current.filter((item) => item.event !== event))), []);
  const value = useMemo(() => ({ settings, setSettings, sheets, replaceSheet }), [settings, sheets, replaceSheet]);
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
};

// Hors de AppDataProvider (tests de composants isolés), les réglages de chargement sont renvoyés.
export function useAppData(): AppDataValue {
  return useContext(AppDataContext) || { settings: LOADING_SETTINGS, setSettings: () => {}, sheets: [], replaceSheet: () => {} };
}

export const useSettings = () => useAppData().settings;

// Libellé de chaque événement d'après sa fiche : « titre · tour » (par ex. « France – Angleterre · match pour la 3e place »).
export function useEventTitles(): Record<string, string> {
  const { sheets } = useAppData();
  return useMemo(() => Object.fromEntries(sheets.filter((sheet) => sheet.title).map((sheet) => [
    sheet.event,
    sheet.stage ? `${sheet.title} · ${sheet.stage.charAt(0).toLowerCase()}${sheet.stage.slice(1)}` : sheet.title,
  ])), [sheets]);
}

// Éléments d'une liste d'annotation, et libellé d'une valeur (la valeur elle-même si elle n'est plus dans la liste).
export const vocabulary = (settings: AppSettings, key: string): VocabularyItem[] => settings.vocabularies[key] || [];
export const labelOf = (settings: AppSettings, key: string, value: string) => vocabulary(settings, key).find((entry) => entry.value === value)?.label || value;

// Type d'événement d'une fiche (libellés des participants, du résultat, moments proposés).
export const eventTypeOf = (settings: AppSettings, type: string | undefined) => settings.event_types.find((item) => item.id === type)
  || settings.event_types.find((item) => item.id === 'other')
  || { id: 'other', label: 'Autre', participants_label: 'Participants', result_label: 'Résultat', start_label: 'Début', moment_kinds: [] };
