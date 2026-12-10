import React, { useMemo } from 'react';
import {
  PieChart, Pie, Cell, Tooltip, BarChart, Bar, LabelList,
  XAxis, YAxis, CartesianGrid, LineChart, Line, Legend,
} from 'recharts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Collection, CollectionStats, DashboardData, TimelineResponse } from '../types';
import { useCollectionLabels, useEventTitles } from './AppData';
import ChartFrame, { ChartBox } from './ChartFrame';
import { useTimeZoom, ZoomControls, zoomArea } from './TimeZoom';
import { dateFormat, t, tn, useLang } from '../i18n';
import { CHART_COLORS } from '../data/dashboardData';
import KpiCard from './KpiCard';
import { useSyncedState } from '../utils/sync';
import { fmtNum } from '../utils/format';
import { groupLanguages, LanguageSlice } from '../utils/languages';
import { collectionKeyOf, collectionLabel, eventLabel, groupByEvent } from '../utils/events';

interface OverviewTabProps { data: DashboardData; timeline?: TimelineResponse | null; collections?: Collection[] }

export const PLATFORM_META: Record<string, { label: string; color: string }> = {
  twitter: { label: 'Twitter', color: '#2a78d6' },
  bluesky: { label: 'Bluesky', color: '#eda100' },
};
const TOTAL_COLOR = '#1d9e75';
const OTHERS_COLOR = '#9aa3ad';

const cardStyle: React.CSSProperties = { background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '1.25rem' };
const titleStyle: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '1rem' };
const tooltipBoxStyle: React.CSSProperties = { background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', fontSize: 12, color: 'var(--text-primary)', boxShadow: 'var(--shadow)', maxWidth: 280 };

export const platformLabel = (platform: string) => PLATFORM_META[platform]?.label || platform;

function bucketLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${minutes / 60} h`;
  return tn(minutes / 1440, '{n} jour', '{n} jours');
}

function formatBucket(ts: number, minutes: number, withYear = false) {
  const options: Intl.DateTimeFormatOptions = minutes < 1440
    ? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', ...(withYear ? { year: 'numeric' } : {}) };
  return dateFormat(options).format(new Date(ts));
}

const LanguageTooltip: React.FC<any> = ({ active, payload, total }) => {
  if (!active || !payload?.length) return null;
  const slice = payload[0].payload as LanguageSlice;
  const share = total ? ((slice.value / total) * 100).toFixed(1) : '0';
  return (
    <div style={tooltipBoxStyle}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{t('{name} · {n} posts ({share} %)', { name: slice.name, n: fmtNum(slice.value), share })}</div>
      {slice.details && (
        <div style={{ display: 'grid', gap: 2, color: 'var(--text-secondary)' }}>
          {slice.details.slice(0, 12).map((item) => (
            <div key={item.code} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <span>{item.label}</span><span>{fmtNum(item.value)}</span>
            </div>
          ))}
          {slice.details.length > 12 && <div style={{ color: 'var(--text-muted)' }}>{t('+ {n} autres codes', { n: slice.details.length - 12 })}</div>}
        </div>
      )}
    </div>
  );
};

// Cellules chiffrées d'une ligne du tableau (total d'un événement, ou collecte sans événement).
const StatCells: React.FC<{ item: Omit<CollectionStats, 'collection_name'> }> = ({ item }) => {
  const cell: React.CSSProperties = { textAlign: 'right', padding: '0.75rem 0.5rem' };
  return (
    <>
      <td style={cell}>{fmtNum(item.count)}</td>
      <td style={cell}>{fmtNum(item.reposts)}</td>
      <td style={cell}>{fmtNum(item.quotes)}</td>
      <td style={cell}>{fmtNum(item.emojis)}</td>
      <td style={cell}>{fmtNum(item.links)}</td>
      <td style={cell}>{item.link_rate.toFixed(1)}%</td>
    </>
  );
};

const OverviewTab: React.FC<OverviewTabProps> = ({ data, timeline = null, collections = [] }) => {
  // Libellés des événements tirés de leur fiche (onglet Événements).
  const titles = useEventTitles();
  const labels = useCollectionLabels();
  const { lang } = useLang();

  // Tableau regroupé par événement (collection_context.event) : une ligne par événement, totaux de ses collectes.
  // Une collecte sans événement garde sa propre ligne.
  const eventStats = useMemo(() => {
    const rows = new Map<string, { key: string; event: string; label: string; total: Omit<CollectionStats, 'collection_name'> }>();
    data.collection_stats.forEach((item) => {
      const event = item.event || '';
      const key = event ? `event:${event}` : item.collection_name;
      const row = rows.get(key) || { key, event, label: event ? eventLabel(event, titles) : collectionLabel({ id: collectionKeyOf(item.collection_name), name: item.collection_name }, labels), total: { count: 0, reposts: 0, quotes: 0, emojis: 0, links: 0, link_rate: 0 } };
      (['count', 'reposts', 'quotes', 'emojis', 'links'] as const).forEach((metric) => { row.total[metric] += item[metric] || 0; });
      row.total.link_rate = row.total.count ? (row.total.links / row.total.count) * 100 : 0;
      rows.set(key, row);
    });
    // Même ordre que le sélecteur : chronologique (début de la collecte), puis par volume.
    const order = new Map(groupByEvent(collections, titles).map((group, index) => [group.event, index]));
    return Array.from(rows.values()).sort((left, right) => (order.get(left.event) ?? 999) - (order.get(right.event) ?? 999) || right.total.count - left.total.count);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.collection_stats, collections, titles, labels, lang]);
  const [typeSlide, setTypeSlide] = useSyncedState('overview.typeSlide', 0);
  // Seuils du regroupement « Autres » : part minimale d'une langue et nombre maximal de parts.
  const [langMinShare, setLangMinShare] = useSyncedState('overview.langMinShare', 0.01);
  const [langMaxSlices, setLangMaxSlices] = useSyncedState('overview.langMaxSlices', 9);

  // Seules les plateformes réellement présentes dans la sélection sont affichées.
  const platformCounts = data.by_platform || {};
  const presentPlatforms = Object.keys(platformCounts).filter((platform) => (platformCounts[platform] || 0) > 0)
    .sort((left, right) => (platformCounts[right] || 0) - (platformCounts[left] || 0));
  const multiPlatform = presentPlatforms.length > 1;

  const timelinePoints = timeline?.points || [];

  // Zoom de la courbe (glisser dessus ; double-clic pour la vue entière).
  const zoom = useTimeZoom('overview-timeline', timelinePoints as { ts: number }[]);
  const timelinePlatforms = (timeline?.platforms || []).filter((platform) => timelinePoints.some((point) => Number(point[platform]) > 0));
  const bucketMinutes = timeline?.bucket_minutes || 60;

  const langData = groupLanguages(data.by_lang, { minShare: langMinShare, maxSlices: langMaxSlices });
  const langTotal = langData.reduce((sum, slice) => sum + slice.value, 0);
  const langColor = (slice: LanguageSlice, index: number) => slice.key === '__others__' ? OTHERS_COLOR : CHART_COLORS[index % CHART_COLORS.length];

  const total = data.total_posts || 0;
  const byType = data.by_type || { original: data.posts_vs_replies.posts, replies: data.posts_vs_replies.replies, retweets: 0, quotes: 0 };
  const typeSlides = [
    { title: t('Posts vs Replies'), part: t('Replies'), value: byType.replies, rest: t('Posts (hors replies)'), note: t('selon reply_to_id') },
    { title: t('Posts vs Retweets'), part: t('Retweets'), value: byType.retweets, rest: t('Posts (hors retweets)'), note: t('retweets X et reposts Bluesky collectés') },
    { title: t('Posts vs Citations'), part: t('Citations'), value: byType.quotes, rest: t('Posts (hors citations)'), note: t('tweets cités et embeds Bluesky de type record') },
  ];
  const slide = typeSlides[typeSlide];
  const typeData = [
    { name: slide.rest, value: Math.max(total - slide.value, 0) },
    { name: slide.part, value: slide.value },
  ];

  const totalRetweets = data.engagement_sum.reposts || 0;
  const totalQuotes = data.engagement_sum.quotes || 0;
  const totalEmojis = data.collection_stats.reduce((sum, item) => sum + item.emojis, 0);
  const postsWithLinks = data.collection_stats.reduce((sum, item) => sum + item.links, 0);
  const linkShare = total > 0 ? (postsWithLinks / total) * 100 : 0;

  const topAuthorsList = Object.entries(data.top_authors)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k, v]) => ({ name: '@' + k, value: v }));

  const avg = (value: number | null | undefined) => value === null || value === undefined ? null : Math.round(value);
  const ENG_COLORS = ['#1d9e75', '#eda100', '#2a78d6', '#4a3aa7'];
  const engData = [
    { metric: t('Likes moy.'), value: avg(data.engagement_avg.likes), color: ENG_COLORS[0] },
    { metric: t('Reposts moy.'), value: avg(data.engagement_avg.reposts), color: ENG_COLORS[1] },
    { metric: t('Replies moy.'), value: avg(data.engagement_avg.replies), color: ENG_COLORS[2] },
    { metric: t('Vues moy.'), value: avg(data.engagement_avg.views), color: ENG_COLORS[3] },
  ];

  // Mots-clés de paramètres = matched_keywords de la collecte ; hashtags = extraits du texte des posts.
  const parameterKeywords = Object.entries(data.by_keyword)
    .filter(([keyword]) => !keyword.startsWith('__'))
    .sort((a, b) => b[1] - a[1]);
  const topParameterKeywords = parameterKeywords.slice(0, 20);
  const kwData = parameterKeywords.map(([name, value]) => ({ name, value }));
  const hashtagEntries = Object.entries(data.hashtags).sort((a, b) => b[1] - a[1]);
  const topHashtags = hashtagEntries.slice(0, 20);
  const topHashtagSet = new Set(topHashtags.map(([tag]) => tag));
  const hashtagCountFor = (keyword: string) => data.hashtags[`#${keyword.toLowerCase().replace(/\s+/g, '')}`];

  const renderCustomLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, percent }: any) => {
    if (percent < 0.04) return null;
    const RADIAN = Math.PI / 180;
    const radius = innerRadius + (outerRadius - innerRadius) * 0.55;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    return (
      <text x={x} y={y} fill="#fff" textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={600}>
        {`${(percent * 100).toFixed(0)}%`}
      </text>
    );
  };

  const arrowButtonStyle: React.CSSProperties = { display: 'grid', placeItems: 'center', width: 28, height: 28, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card-bg)', color: 'var(--text-secondary)', cursor: 'pointer' };

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, fontWeight: 700 }}>{t('Total (sélection) : {n}', { n: fmtNum(total) })}</div>
        {presentPlatforms.map((platform) => (
          <div key={platform} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{platformLabel(platform)} : {fmtNum(platformCounts[platform])}</div>
        ))}
      </div>


      <ChartFrame id="overview-timeline" title={t('Nombre de posts dans le temps')} style={{ ...cardStyle, padding: '1rem', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
          <h3 style={{ ...titleStyle, marginBottom: 0 }}>{t('Nombre de posts dans le temps')}</h3>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {t('Pas : {step} · date de publication, heure locale', { step: bucketLabel(bucketMinutes) })}
            {timeline?.excluded ? ` · ${tn(timeline.excluded, '{n} post aux dates aberrantes exclu', '{n} posts aux dates aberrantes exclus')}` : ''}
          </span>
        </div>
        {timelinePoints.length > 0 && <ZoomControls zoom={zoom} hint={t('Glissez sur la courbe pour zoomer · double-clic pour la vue entière')} />}
        {timelinePoints.length === 0 ? (
          <div style={{ height: 200, display: 'grid', placeItems: 'center', color: 'var(--text-muted)', fontSize: 13 }}>{t('Aucune donnée datée pour cette sélection.')}</div>
        ) : (
          <div onDoubleClick={zoom.reset} className="zoomable">
          <ChartBox height={220}>
            <LineChart data={zoom.visible(timelinePoints as { ts: number }[])} margin={{ top: 6, right: 12, left: 0, bottom: 0 }} {...zoom.chartProps}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="ts"
                type="number"
                scale="time"
                domain={zoom.domain}
                allowDataOverflow
                tickFormatter={(value) => formatBucket(Number(value), bucketMinutes)}
                tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                minTickGap={40}
              />
              <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} tickFormatter={fmtNum} width={44} allowDecimals={false} />
              <Tooltip
                labelFormatter={(value) => formatBucket(Number(value), bucketMinutes, true)}
                formatter={(value, name) => [t('{n} posts', { n: fmtNum(Number(value)) }), name]}
                contentStyle={tooltipBoxStyle}
              />
              <Legend />
              {timelinePlatforms.length > 1 && <Line type="monotone" dataKey="total" name={t('Total')} stroke={TOTAL_COLOR} strokeWidth={2} dot={false} isAnimationActive={false} />}
              {timelinePlatforms.map((platform) => (
                <Line key={platform} type="monotone" dataKey={platform} name={platformLabel(platform)} stroke={PLATFORM_META[platform]?.color || '#73726c'} strokeWidth={timelinePlatforms.length > 1 ? 1.5 : 2} dot={false} isAnimationActive={false} />
              ))}
              {zoomArea(zoom)}
            </LineChart>
          </ChartBox>
          </div>
        )}
      </ChartFrame>


      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: '1.5rem' }}>
        <KpiCard label={t('Total posts')} value={fmtNum(total)} sub={multiPlatform || !presentPlatforms[0] ? t('total') : `100 % ${platformLabel(presentPlatforms[0])}`} accent />
        {multiPlatform && presentPlatforms.map((platform) => (
          <KpiCard key={platform} label={t('{platform} posts', { platform: platformLabel(platform) })} value={fmtNum(platformCounts[platform])} sub={t('{share} % de la sélection', { share: ((platformCounts[platform] / (total || 1)) * 100).toFixed(1) })} />
        ))}
        <KpiCard label={t('Vues totales')} value={fmtNum(data.engagement_sum.views)} sub={t('cumul engagement')} />
        <KpiCard label={t('Posts originaux')} value={fmtNum(byType.original)} sub={t('ni reply, ni retweet, ni citation')} />
        <KpiCard label={t('Replies collectées')} value={fmtNum(byType.replies)} sub={t('selon reply_to_id')} />
        <KpiCard label={t('Retweets collectés')} value={fmtNum(byType.retweets)} sub={t('retweets / reposts présents dans la collecte')} />
        <KpiCard label={t('Citations collectées')} value={fmtNum(byType.quotes)} sub={t('posts qui citent un autre post')} />
        {/* Compteurs fournis par la plateforme : les retweets eux-mêmes ne sont pas collectés. */}
        <KpiCard label={t('Retweets reçus')} value={fmtNum(totalRetweets)} sub={t('compteur de la plateforme : retweets des posts collectés (non collectés eux-mêmes)')} />
        <KpiCard label={t('Citations reçues')} value={fmtNum(totalQuotes)} sub={t('compteur de la plateforme : citations des posts collectés')} />
        <KpiCard label={t('Nbre de emojis')} value={fmtNum(totalEmojis)} sub={t('émoticônes détectées')} />
        <KpiCard label={t('Nbre de lien')} value={fmtNum(postsWithLinks)} sub={t('posts avec URL')} />
        <KpiCard label={t('Proportion des tweets avec liens')} value={`${linkShare.toFixed(1)}%`} sub={t('parmi les posts collectés')} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
        <ChartFrame id="overview-languages" title={t('Répartition par langue')} style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: '1rem' }}>
            <h3 style={{ ...titleStyle, marginBottom: 0 }}>{t('Répartition par langue')}</h3>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11, color: 'var(--text-muted)' }}>
              <label htmlFor="lang-min-share">{t('Seuil')}</label>
              <select id="lang-min-share" value={langMinShare} onChange={(event) => setLangMinShare(Number(event.target.value))} style={{ fontSize: 11, padding: '3px 6px', borderRadius: 6 }}>
                {[0, 0.002, 0.005, 0.01, 0.02, 0.05].map((value) => <option key={value} value={value}>{value === 0 ? t('aucun') : `${value * 100} %`}</option>)}
              </select>
              <label htmlFor="lang-max-slices">{t('Langues')}</label>
              <select id="lang-max-slices" value={langMaxSlices} onChange={(event) => setLangMaxSlices(Number(event.target.value))} style={{ fontSize: 11, padding: '3px 6px', borderRadius: 6 }}>
                {[5, 9, 12, 15].map((value) => <option key={value} value={value}>{t('{n} max.', { n: value })}</option>)}
              </select>
            </div>
          </div>
          <ChartBox height={200}>
            <PieChart>
              <Pie data={langData} cx="50%" cy="50%" outerRadius={80} dataKey="value" labelLine={false} label={renderCustomLabel} isAnimationActive={false}>
                {langData.map((slice, i) => <Cell key={slice.key} fill={langColor(slice, i)} />)}
              </Pie>
              <Tooltip content={<LanguageTooltip total={langTotal} />} />
            </PieChart>
          </ChartBox>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 12px', marginTop: 8 }}>
            {langData.map((slice, i) => (
              <span key={slice.key} title={slice.details ? t('Survolez la part « Autres » pour le détail') : undefined} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-secondary)' }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: langColor(slice, i), flexShrink: 0 }} />
                {slice.name} <span style={{ color: 'var(--text-muted)' }}>{fmtNum(slice.value)}</span>
              </span>
            ))}
          </div>
          {langData.some((slice) => slice.details) && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
              {t('« Autres » regroupe les codes non identifiés (qme, und, zxx…), les langues sous le seuil choisi et celles au-delà du nombre maximal ; survolez-la pour le détail.')}
            </div>
          )}
        </ChartFrame>

        <ChartFrame id="overview-types" title={t('Types de posts')} style={cardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
            <h3 style={{ ...titleStyle, marginBottom: 0 }}>{slide.title}</h3>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{typeSlide + 1} / {typeSlides.length}</span>
          </div>
          {/* Les trois comparaisons sont nommées pour qu'on voie d'emblée qu'il y en a d'autres. */}
          <div role="tablist" aria-label={t('Comparaisons de types de posts')} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '0.75rem', flexWrap: 'wrap' }}>
            <button type="button" aria-label={t('Comparaison précédente')} style={arrowButtonStyle} onClick={() => setTypeSlide((typeSlide + typeSlides.length - 1) % typeSlides.length)}><ChevronLeft size={15} /></button>
            {typeSlides.map((item, index) => (
              <button
                key={item.title}
                type="button"
                role="tab"
                aria-selected={index === typeSlide}
                onClick={() => setTypeSlide(index)}
                style={{ padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: `1px solid ${index === typeSlide ? 'var(--accent)' : 'var(--border)'}`, background: index === typeSlide ? 'var(--accent-dim)' : 'transparent', color: index === typeSlide ? 'var(--accent)' : 'var(--text-secondary)' }}
              >
                {item.part}
              </button>
            ))}
            <button type="button" aria-label={t('Comparaison suivante')} style={arrowButtonStyle} onClick={() => setTypeSlide((typeSlide + 1) % typeSlides.length)}><ChevronRight size={15} /></button>
          </div>
          <ChartBox height={200}>
            <PieChart>
              <Pie data={typeData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} dataKey="value" labelLine={false} label={renderCustomLabel} isAnimationActive={false}>
                <Cell fill="#1d9e75" />
                <Cell fill="#eda100" />
              </Pie>
              <Tooltip formatter={(v, name) => [fmtNum(Number(v)), name]} contentStyle={tooltipBoxStyle} />
            </PieChart>
          </ChartBox>
          <div style={{ display: 'flex', gap: 20, justifyContent: 'center', marginTop: 8, flexWrap: 'wrap' }}>
            {typeData.map((d, i) => (
              <span key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-secondary)' }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: i === 0 ? '#1d9e75' : '#eda100' }} />
                {d.name} <strong style={{ color: 'var(--text-primary)' }}>{fmtNum(d.value)}</strong>
              </span>
            ))}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 6 }}>{slide.note}</div>
        </ChartFrame>
      </div>

      {/* Comparaison utile dès que la sélection couvre plusieurs événements. */}
      {eventStats.length > 1 && (
        <div style={{ ...cardStyle, marginBottom: '1rem' }}>
          <h3 style={titleStyle}>{eventStats.some((row) => row.event) ? t('Statistiques par événement') : t('Statistiques par collecte')}</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '0.75rem 0.5rem', color: 'var(--text-muted)' }}>{eventStats.some((row) => row.event) ? t('Événement') : t('Collecte')}</th>
                  <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', color: 'var(--text-muted)' }}>{t('Posts')}</th>
                  <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', color: 'var(--text-muted)' }}>{t('Retweets')}</th>
                  <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', color: 'var(--text-muted)' }}>{t('Citations')}</th>
                  <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', color: 'var(--text-muted)' }}>{t('Emojis')}</th>
                  <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', color: 'var(--text-muted)' }}>{t('Liens')}</th>
                  <th style={{ textAlign: 'right', padding: '0.75rem 0.5rem', color: 'var(--text-muted)' }}>{t('% Liens')}</th>
                </tr>
              </thead>
              <tbody>
                {eventStats.map((row) => (
                  <tr key={row.key} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-primary)', minWidth: 145 }}>{row.label}</td>
                    <StatCells item={row.total} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ChartFrame id="overview-keywords" title={t('Top keywords détectés')} style={{ ...cardStyle, marginBottom: '1rem' }}>
        <h3 style={titleStyle}>{t('Top keywords détectés')}</h3>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '1rem' }}>
          {t('Les deux listes n’ont pas la même source. Les')} <strong style={{ color: '#1d9e75' }}>{t('hashtags')}</strong> {t('sont extraits du texte des posts. Les')}{' '}
          <strong style={{ color: '#2a78d6' }}>{t('mots-clés de paramètres')}</strong> {t('sont ceux qui ont servi à collecter les posts')} (<code>matched_keywords</code>){' '}:
          {' '}{t('ils peuvent correspondre à du texte libre (« opening ceremony »), à une mention (@FIFAWorldCup) ou à un hashtag moins fréquent, et n’apparaissent donc pas toujours parmi les hashtags.')}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              {t('Hashtags détectés · top {n} par nombre de posts', { n: topHashtags.length })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {topHashtags.length > 0 ? topHashtags.map(([tag, count]) => (
                <span key={tag} title={t('{n} posts contenant ce hashtag', { n: fmtNum(count) })} style={{ background: 'rgba(29,158,117,0.12)', color: '#1d9e75', padding: '0.35rem 0.65rem', borderRadius: 999, fontSize: 12 }}>
                  {tag.startsWith('#') ? tag : `#${tag}`} <span style={{ opacity: 0.7 }}>{fmtNum(count)}</span>
                </span>
              )) : <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{t('Aucun hashtag détecté')}</span>}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              {t('Mots clés de paramètres · top {n} sur {total} par nombre de posts', { n: topParameterKeywords.length, total: parameterKeywords.length })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {topParameterKeywords.length > 0 ? topParameterKeywords.map(([keyword, count]) => {
                const asHashtag = hashtagCountFor(keyword);
                const inTop = topHashtagSet.has(`#${keyword.toLowerCase().replace(/\s+/g, '')}`);
                return (
                  <span
                    key={keyword}
                    title={`${t('{n} posts collectés', { n: fmtNum(count) })} · ${asHashtag ? t('#{keyword} : {n} posts avec ce hashtag', { keyword, n: fmtNum(asHashtag) }) : t('absent des hashtags les plus fréquents')}`}
                    style={{ background: 'rgba(42,120,214,0.12)', color: '#2a78d6', padding: '0.35rem 0.65rem', borderRadius: 999, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    {inTop && <span aria-label={t('aussi dans le top des hashtags')} style={{ width: 6, height: 6, borderRadius: 999, background: '#1d9e75' }} />}
                    {keyword} <span style={{ opacity: 0.7 }}>{fmtNum(count)}</span>
                  </span>
                );
              }) : <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{t('Aucun mot-clé de paramètre')}</span>}
            </div>
            {topParameterKeywords.length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: 999, background: '#1d9e75', marginRight: 5 }} />
                {t('présent aussi dans le top des hashtags · survolez un mot-clé pour le nombre de posts qui l’emploient en hashtag')}
              </div>
            )}
          </div>
        </div>
        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.5rem' }}>{t('Posts par mot-clé de paramètre')}</div>
        <ChartBox height={200}>
          <BarChart data={kwData} margin={{ top: 4, right: 8, left: 0, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} angle={-30} textAnchor="end" interval={0} />
            <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickFormatter={fmtNum} width={40} />
            <Tooltip formatter={(v) => [t('{n} posts', { n: fmtNum(Number(v)) }), t('Occurrences')]} />
            <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {kwData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
            </Bar>
          </BarChart>
        </ChartBox>
      </ChartFrame>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
        <ChartFrame id="overview-authors" title={t('Top 10 auteurs les plus actifs')} style={{ ...cardStyle, padding: '1rem' }}>
          <h3 style={{ ...titleStyle, marginBottom: '0.75rem' }}>{t('Top 10 auteurs les plus actifs')}</h3>
          <ChartBox height={320}>
            <BarChart data={topAuthorsList} layout="vertical" margin={{ top: 0, right: 24, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} tickFormatter={fmtNum} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: 'var(--text-secondary)' }} width={160} />
              <Tooltip formatter={(v) => [t('{n} posts', { n: fmtNum(Number(v)) }), '']} />
              <Bar dataKey="value" fill="#2a78d6" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                <LabelList dataKey="value" position="right" formatter={(v: any) => fmtNum(Number(v))} />
              </Bar>
            </BarChart>
          </ChartBox>
        </ChartFrame>

        <ChartFrame id="overview-engagement" title={t('Engagement moyen par métrique')} style={cardStyle}>
          <h3 style={titleStyle}>{t('Engagement moyen par métrique')}</h3>
          <ChartBox height={260}>
            <BarChart data={engData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="metric" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
              <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickFormatter={fmtNum} width={45} />
              <Tooltip formatter={(v) => [fmtNum(Number(v)), t('Moyenne')]} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {engData.map((d) => <Cell key={d.metric} fill={d.color} />)}
                <LabelList dataKey="value" position="top" formatter={(v: any) => fmtNum(Number(v))} />
              </Bar>
            </BarChart>
          </ChartBox>
        </ChartFrame>
      </div>
    </div>
  );
};

export default OverviewTab;
