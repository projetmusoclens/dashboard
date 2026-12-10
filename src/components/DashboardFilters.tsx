import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Collection } from '../types';
import { collectionLabel, collectionPeriod, describeSelection, eventDays, groupByEvent } from '../utils/events';
import { useCollectionLabels, useEventTitles } from './AppData';
import { formatNumber, t, useLang } from '../i18n';
import { langLabel } from '../utils/languages';

interface DashboardFiltersProps {
  collections: Collection[];
  languages: Record<string, number>;
  selectedCollections: string[];
  platform: string;
  language: string;
  startDate: string;
  endDate: string;
  onCollectionsChange: (value: string[]) => void;
  onPlatformChange: (value: string) => void;
  onLanguageChange: (value: string) => void;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
}


// Liste déroulante à cases à cocher : une case par événement (toutes ses collectes à la fois).
// Les collectes sans événement gardent chacune leur case. Aucune case cochée = toutes les collectes.
const CollectionPicker: React.FC<{ collections: Collection[]; selected: string[]; onChange: (value: string[]) => void }> = ({ collections, selected, onChange }) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  // Options : un événement = toutes ses collectes ; une collecte sans événement = elle seule.
  // Un événement affiche ses jours (plusieurs s'il déborde sur le lendemain), une collecte sa période réelle.
  const titles = useEventTitles();
  const labels = useCollectionLabels();
  const { lang } = useLang();
  const options = useMemo(() => groupByEvent(collections, titles).flatMap((group) => (group.event
    ? [{ key: `event:${group.event}`, label: group.label, ids: group.collections.map((collection) => collection.id), count: group.count, date: eventDays(group.firstAt, group.lastAt), title: '' }]
    : group.collections.map((collection) => ({ key: collection.id, label: collectionLabel(collection, labels), ids: [collection.id], count: collection.count, date: collectionPeriod(collection), title: collection.name })))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [collections, titles, labels, lang]);
  const chosen = new Set(selected);
  const toggle = (ids: string[]) => {
    const all = ids.every((id) => chosen.has(id));
    onChange(all ? selected.filter((id) => !ids.includes(id)) : Array.from(new Set([...selected, ...ids])));
  };
  const needle = search.trim().toLowerCase();
  const visible = needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  const label = describeSelection(collections, selected, titles, labels);
  const hasEvents = collections.some((collection) => collection.event);

  return (
    <div className="collection-picker" ref={rootRef}>
      <button type="button" id="collection-filter" className="collection-picker-button" aria-haspopup="true" aria-expanded={open} title={selected.length ? label : undefined} onClick={() => setOpen((value) => !value)}>
        <span>{selected.length ? label : hasEvents ? t('Tous les événements') : t('Toutes les collectes')}</span> <ChevronDown size={14} />
      </button>
      {open && (
        <div className="collection-picker-menu" role="group" aria-label={hasEvents ? t('Événements') : t('Collectes')}>
          <div className="collection-picker-actions">
            <button type="button" onClick={() => onChange([])} disabled={!selected.length}>{hasEvents ? t('Tous les événements') : t('Toutes les collectes')}</button>
            <button type="button" onClick={() => setOpen(false)}>{t('Fermer')}</button>
          </div>
          {options.length > 10 && (
            <input className="collection-picker-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={hasEvents ? t('Filtrer les événements…') : t('Filtrer les collectes…')} aria-label={t('Filtrer')} autoFocus />
          )}
          {!visible.length && <div className="collection-picker-empty">{t('Aucun résultat.')}</div>}
          {visible.map((option) => {
            const picked = option.ids.filter((id) => chosen.has(id)).length;
            return (
              <label key={option.key} className="collection-picker-row" title={option.title || undefined}>
                <input type="checkbox" checked={picked === option.ids.length} onChange={() => toggle(option.ids)} />
                <span className="collection-picker-name">{option.label}</span>
                <span className="collection-picker-count">{option.date ? `${option.date} · ` : ''}{formatNumber(option.count)}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
};

const DashboardFilters: React.FC<DashboardFiltersProps> = ({
  collections,
  languages,
  selectedCollections,
  platform,
  language,
  startDate,
  endDate,
  onCollectionsChange,
  onPlatformChange,
  onLanguageChange,
  onStartDateChange,
  onEndDateChange,
}) => (
  // Chaque filtre garde son libellé collé à son champ, même quand la ligne passe à la ligne.
  <div className="filters">
    {collections.length > 0 && (
      <div className="filter filter-collections">
        <label htmlFor="collection-filter">{collections.some((collection) => collection.event) ? t('Événements') : t('Collectes')}</label>
        <CollectionPicker collections={collections} selected={selectedCollections} onChange={onCollectionsChange} />
      </div>
    )}
    <div className="filter">
      <label htmlFor="platform-filter">{t('Plateforme')}</label>
      <select id="platform-filter" value={platform} onChange={(event) => onPlatformChange(event.target.value)}>
        <option value="">{t('Toutes')}</option>
        <option value="twitter">Twitter</option>
        <option value="bluesky">Bluesky</option>
      </select>
    </div>
    <div className="filter">
      <label htmlFor="language-filter">{t('Langue')}</label>
      <select id="language-filter" value={language} onChange={(event) => onLanguageChange(event.target.value)}>
        <option value="">{t('Toutes les langues')}</option>
        {Object.entries(languages)
          .sort((left, right) => right[1] - left[1])
          .map(([code, count]) => <option key={code} value={code}>{langLabel(code)} ({count})</option>)}
      </select>
    </div>
    <div className="filter filter-date">
      <label htmlFor="start-date-filter">{t('Du')}</label>
      <input id="start-date-filter" type="date" value={startDate} onChange={(event) => onStartDateChange(event.target.value)} />
    </div>
    <div className="filter filter-date">
      <label htmlFor="end-date-filter">{t('Au')}</label>
      <input id="end-date-filter" type="date" value={endDate} onChange={(event) => onEndDateChange(event.target.value)} />
    </div>
  </div>
);

export default DashboardFilters;