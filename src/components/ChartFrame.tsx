import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Maximize2, Minimize2 } from 'lucide-react';
import { t } from '../i18n';
import { TabId } from '../types';
import { LINK_GROUP } from '../utils/sync';

// Cadre des graphiques : plein écran (API du navigateur, ou cadre fixe par-dessus la page si elle manque)
// et fenêtre séparée.
// - Plein écran : les filtres de l'en-tête sont repris en haut du cadre, pour travailler sur le graphique sans en sortir.
// - Fenêtre séparée : une copie du graphique, ouverte dans une autre fenêtre du navigateur (un autre écran, par exemple).
//   Elle est reliée à la page : filtres, thème, langue et réglages des graphiques changent des deux côtés (utils/sync).
//   Techniquement, c'est le dashboard rouvert en « vue seule » (?solo=…) qui n'affiche que ce graphique.

// Filtres de l'en-tête, repris dans la vue seule et en plein écran.
export interface SoloFilters { collections: string[]; platform: string; lang: string; startDate: string; endDate: string }
export interface SoloView {
  chart: string;
  tab: TabId;
  title: string;
  filters: SoloFilters;
  dark: boolean;
  // Réglages propres au graphique (événement affiché, paramètres du graphe…).
  extra: Record<string, any>;
  // Groupe de fenêtres reliées (voir utils/sync).
  group?: string;
}

const EMPTY_FILTERS: SoloFilters = { collections: [], platform: '', lang: '', startDate: '', endDate: '' };

// Vue seule demandée par l'adresse de la page (fenêtre séparée).
export function readSoloView(search = typeof window === 'undefined' ? '' : window.location.search): SoloView | null {
  const query = new URLSearchParams(search);
  const chart = query.get('solo');
  if (!chart) return null;
  let state: Partial<SoloView> = {};
  try { state = JSON.parse(query.get('state') || '{}'); } catch { /* adresse abîmée : valeurs par défaut */ }
  return {
    chart,
    tab: (state.tab || 'overview') as TabId,
    title: String(state.title || ''),
    filters: { ...EMPTY_FILTERS, ...(state.filters || {}) },
    dark: Boolean(state.dark),
    extra: state.extra && typeof state.extra === 'object' ? state.extra : {},
    group: typeof state.group === 'string' ? state.group : undefined,
  };
}

export function soloUrl(view: SoloView) {
  const { chart, ...state } = view;
  const query = new URLSearchParams({ solo: chart, state: JSON.stringify({ ...state, group: LINK_GROUP }) });
  return `${window.location.pathname}?${query.toString()}`;
}

interface ChartEnvironment {
  // Vue seule en cours (fenêtre séparée), et l'élément où le graphique s'affiche.
  solo: SoloView | null;
  soloRoot: HTMLElement | null;
  // Filtres de l'en-tête, à afficher en plein écran.
  filtersBar: React.ReactNode;
  // Ouvre une fenêtre séparée pour un graphique de l'onglet courant.
  openWindow: (chart: string, title: string, extra?: Record<string, any>) => void;
  // Vue seule : titre du graphique affiché, dans la langue du moment.
  reportTitle: (title: string) => void;
}

const ChartEnvironmentContext = createContext<ChartEnvironment>({ solo: null, soloRoot: null, filtersBar: null, openWindow: () => {}, reportTitle: () => {} });
export const ChartEnvironmentProvider = ChartEnvironmentContext.Provider;
export const useChartEnvironment = () => useContext(ChartEnvironmentContext);

// Ouvre la copie dans une nouvelle fenêtre (une par graphique : un second clic la ramène au premier plan).
export function openSoloWindow(view: SoloView) {
  const win = window.open(soloUrl(view), `heimdall-${view.chart}-${Date.now()}`, 'width=1100,height=720');
  if (!win) window.alert(t('Le navigateur a bloqué la fenêtre : autorisez les fenêtres pop-up pour ce site.'));
  return win;
}

// Affiche son contenu normalement ; dans une fenêtre séparée, seulement s'il s'agit du graphique demandé
// (il est alors déplacé dans la zone de la vue seule).
export const SoloPortal: React.FC<{ id: string; title: string; children: React.ReactNode }> = ({ id, title, children }) => {
  const { solo, soloRoot, reportTitle } = useChartEnvironment();
  const active = solo?.chart === id;
  useEffect(() => { if (active) reportTitle(title); }, [active, title, reportTitle]);
  if (!solo) return <>{children}</>;
  if (solo.chart !== id || !soloRoot) return null;
  return createPortal(children, soloRoot);
};

// Agrandi (plein écran ou fenêtre séparée) : les graphiques prennent la hauteur disponible.
const ExpandedContext = createContext(false);

// Remplace <ResponsiveContainer width="100%" height={…}> : mesure la zone et donne sa taille au graphique.
// La mesure est faite à l'image suivante, ce qui évite les boucles de redimensionnement
// (« ResizeObserver loop completed with undelivered notifications »).
export const ChartBox: React.FC<{ height: number; children: React.ReactElement<{ width?: number; height?: number }> }> = ({ height, children }) => {
  const expanded = useContext(ExpandedContext);
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    let frame = 0;
    const measure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const width = Math.floor(box.clientWidth);
        const boxHeight = Math.floor(box.clientHeight);
        setSize((current) => (current && current.width === width && current.height === boxHeight ? current : { width, height: boxHeight }));
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return () => window.cancelAnimationFrame(frame);
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => { observer.disconnect(); window.cancelAnimationFrame(frame); };
  }, []);
  return (
    <div ref={ref} className={expanded ? 'chart-box expanded' : 'chart-box'} style={expanded ? undefined : { height }}>
      <div className="chart-box-inner">
        {size && size.width > 0 && size.height > 0 && React.cloneElement(children, { width: size.width, height: size.height })}
      </div>
    </div>
  );
};

interface ChartFrameProps {
  // Identifiant du graphique (unique dans l'onglet) : retrouvé par la fenêtre séparée.
  id: string;
  // Titre de la fenêtre séparée.
  title: string;
  // Réglages repris par la fenêtre séparée (événement affiché…).
  extra?: Record<string, any>;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

const ChartFrame: React.FC<ChartFrameProps> = ({ id, title, extra, className, style, children }) => {
  const { solo, soloRoot, filtersBar, openWindow, reportTitle } = useChartEnvironment();
  const soloActive = solo?.chart === id;
  useEffect(() => { if (soloActive) reportTitle(title); }, [soloActive, title, reportTitle]);
  const frameRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [pseudo, setPseudo] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  useEffect(() => {
    if (!pseudo) return undefined;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setPseudo(false); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pseudo]);

  // Dans une fenêtre séparée, seul le graphique demandé est affiché, sur toute la fenêtre.
  if (solo) {
    if (solo.chart !== id || !soloRoot) return null;
    return createPortal(
      <div className={`chart-frame chart-frame-solo ${className || ''}`} style={style}>
        <ExpandedContext.Provider value>{children}</ExpandedContext.Provider>
      </div>,
      soloRoot,
    );
  }

  const toggleFullscreen = () => {
    if (fullscreen) { document.exitFullscreen?.(); return; }
    if (pseudo) { setPseudo(false); return; }
    const frame = frameRef.current;
    if (frame?.requestFullscreen) frame.requestFullscreen().catch(() => setPseudo(true));
    else setPseudo(true);
  };
  const detach = () => {
    if (fullscreen) document.exitFullscreen?.();
    setPseudo(false);
    openWindow(id, title, extra);
  };

  const expanded = fullscreen || pseudo;
  return (
    <div ref={frameRef} className={`chart-frame ${expanded ? 'chart-frame-expanded' : ''} ${pseudo ? 'chart-frame-pseudo' : ''} ${className || ''}`} style={style}>
      <div className="chart-frame-tools">
        <button type="button" onClick={toggleFullscreen} title={expanded ? t('Quitter le plein écran') : t('Plein écran')} aria-label={expanded ? t('Quitter le plein écran') : t('Plein écran')}>
          {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
        <button type="button" onClick={detach} title={t('Ouvrir une copie dans une fenêtre séparée')} aria-label={t('Ouvrir une copie dans une fenêtre séparée')}><ExternalLink size={13} /></button>
      </div>
      {expanded && filtersBar && <div className="chart-frame-filters">{filtersBar}</div>}
      <ExpandedContext.Provider value={expanded}>{children}</ExpandedContext.Provider>
    </div>
  );
};

export default ChartFrame;
