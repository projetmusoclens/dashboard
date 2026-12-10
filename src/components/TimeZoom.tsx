import React, { useRef, useState } from 'react';
import { ReferenceArea } from 'recharts';
import { ChevronLeft, ChevronRight, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { t } from '../i18n';
import { useSyncedState } from '../utils/sync';

// Zoom des courbes de temps, à la manière de Plotly : glisser sur la courbe sélectionne une période et zoome
// dessus ; boutons pour zoomer, dézoomer, se décaler et revenir à la vue entière (double-clic aussi, là où le
// clic n'a pas d'autre usage). L'axe vertical s'ajuste aux points de la période affichée.
// La période zoomée est la même dans la page et ses copies en fenêtre séparée.

type Range = [number, number];

export interface TimeZoom {
  range: Range | null;
  domain: Range | ['dataMin', 'dataMax'];
  // Période sélectionnée pendant le glissement (zone grisée).
  selection: Range | null;
  // Points de la période affichée (avec un point de chaque côté pour que la courbe aille jusqu'au bord).
  visible: <T extends { ts: number }>(points: T[]) => T[];
  chartProps: {
    onMouseDown: (state: any) => void;
    onMouseMove: (state: any) => void;
    onMouseUp: () => void;
    onMouseLeave: () => void;
  };
  // Vrai si le dernier relâchement de la souris a zoomé (le clic qui suit est alors ignoré).
  consumeDrag: () => boolean;
  zoomBy: (factor: number) => void;
  pan: (direction: -1 | 1) => void;
  reset: () => void;
}

const tsOf = (state: any, points: { ts: number }[]) => {
  const label = Number(state?.activeLabel);
  if (Number.isFinite(label)) return label;
  const point = points[Number(state?.activeTooltipIndex ?? state?.activeIndex)];
  return point ? Number(point.ts) : null;
};

// full : étendue complète de l'axe (par défaut, du premier au dernier point).
export function useTimeZoom(key: string, points: { ts: number }[], full?: Range | null): TimeZoom {
  const [stored, setStored] = useSyncedState<Range | null>(`zoom.${key}`, null);
  const [drag, setDrag] = useState<Range | null>(null);
  const dragged = useRef(false);
  const first = Number(points[0]?.ts);
  const last = Number(points[points.length - 1]?.ts);
  const extent: Range | null = full || (Number.isFinite(first) && Number.isFinite(last) && last > first ? [first, last] : null);
  // Période hors des données (filtres changés) : vue entière.
  const range = stored && extent && stored[1] > extent[0] && stored[0] < extent[1] ? stored : null;

  const apply = (lo: number, hi: number) => {
    if (!extent) return;
    const width = Math.min(hi - lo, extent[1] - extent[0]);
    let start = Math.max(extent[0], Math.min(lo, extent[1] - width));
    let end = start + width;
    if (end > extent[1]) { end = extent[1]; start = end - width; }
    setStored(start <= extent[0] && end >= extent[1] ? null : [start, end]);
  };
  const current: Range | null = range || extent;

  return {
    range,
    domain: range || (full ? full : ['dataMin', 'dataMax']),
    selection: drag && drag[0] !== drag[1] ? [Math.min(drag[0], drag[1]), Math.max(drag[0], drag[1])] : null,
    visible: (list) => {
      if (!range) return list;
      const startIndex = list.findIndex((point) => point.ts >= range[0]);
      let endIndex = list.length - 1;
      while (endIndex >= 0 && list[endIndex].ts > range[1]) endIndex -= 1;
      if (startIndex < 0 || endIndex < 0) return [];
      return list.slice(Math.max(0, startIndex - 1), Math.min(list.length, endIndex + 2));
    },
    chartProps: {
      onMouseDown: (state) => { const ts = tsOf(state, points); dragged.current = false; if (ts !== null) setDrag([ts, ts]); },
      onMouseMove: (state) => { if (!drag) return; const ts = tsOf(state, points); if (ts !== null && ts !== drag[1]) setDrag([drag[0], ts]); },
      onMouseUp: () => {
        if (drag && drag[0] !== drag[1]) {
          dragged.current = true;
          apply(Math.min(drag[0], drag[1]), Math.max(drag[0], drag[1]));
        }
        setDrag(null);
      },
      onMouseLeave: () => setDrag(null),
    },
    consumeDrag: () => { const value = dragged.current; dragged.current = false; return value; },
    zoomBy: (factor) => {
      if (!current) return;
      const center = (current[0] + current[1]) / 2;
      const half = ((current[1] - current[0]) * factor) / 2;
      apply(center - half, center + half);
    },
    pan: (direction) => {
      if (!range) return;
      const shift = ((range[1] - range[0]) / 2) * direction;
      apply(range[0] + shift, range[1] + shift);
    },
    reset: () => setStored(null),
  };
}

// Zone grisée de la sélection en cours (à placer dans le graphique).
export function zoomArea(zoom: TimeZoom) {
  return zoom.selection ? <ReferenceArea x1={zoom.selection[0]} x2={zoom.selection[1]} fill="var(--accent)" fillOpacity={0.14} stroke="var(--accent)" strokeOpacity={0.4} ifOverflow="hidden" /> : null;
}

export const ZoomControls: React.FC<{ zoom: TimeZoom; hint?: string }> = ({ zoom, hint }) => (
  <div className="zoom-controls" role="group" aria-label={t('Zoom de la courbe')}>
    <span className="zoom-hint">{hint || t('Glissez sur la courbe pour zoomer')}</span>
    <button type="button" onClick={() => zoom.zoomBy(0.5)} title={t('Zoomer')} aria-label={t('Zoomer')}><ZoomIn size={13} /></button>
    <button type="button" onClick={() => zoom.zoomBy(2)} disabled={!zoom.range} title={t('Dézoomer')} aria-label={t('Dézoomer')}><ZoomOut size={13} /></button>
    <button type="button" onClick={() => zoom.pan(-1)} disabled={!zoom.range} title={t('Période précédente')} aria-label={t('Période précédente')}><ChevronLeft size={13} /></button>
    <button type="button" onClick={() => zoom.pan(1)} disabled={!zoom.range} title={t('Période suivante')} aria-label={t('Période suivante')}><ChevronRight size={13} /></button>
    <button type="button" onClick={zoom.reset} disabled={!zoom.range} title={t('Vue entière')} aria-label={t('Vue entière')}><RotateCcw size={13} /></button>
  </div>
);
