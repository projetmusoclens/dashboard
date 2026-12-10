import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Download, ExternalLink, GitBranch, Info, PanelLeftClose, PanelLeftOpen, PencilLine, Search, Share2, X, ZoomIn } from 'lucide-react';
import api from '../services/api';
import { AnnotationShares, AppSettings, Post, PostKind, PostSort, QueryParams, SharedPostRef, StoredAnnotation } from '../types';
import { fmtNum } from '../utils/format';
import { langLabel } from '../utils/languages';
import { downloadFile, toCsv } from '../utils/download';
import { bskyPostUrl, mediaKind, PostRecord, safeUrl, toRecord } from '../utils/postRecord';
import { Annotation, annotationKey, defaultAnnotation, loadAnnotations, RELEVANCE_LABELS, STATUS_LABELS } from '../utils/annotations';
import AnnotationPanel, { formatDate, fromServer, useDirectory, useMyAnnotations } from './AnnotationPanel';
import { useAuth } from './AuthGate';
import { platformLabel } from './OverviewTab';
import { usePanelFlag, usePersistentFlag } from '../utils/layout';
import { useAppData } from './AppData';
import { dateFormat, t } from '../i18n';

interface ExplorerTabProps {
  filters: QueryParams;
  platformCounts: Record<string, number>;
  onOpenThread: (post: Post) => void;
}

type Platform = 'twitter' | 'bluesky';
const PLATFORMS: Platform[] = ['twitter', 'bluesky'];
const PAGE_SIZE = 200;

const SORT_OPTIONS: { value: PostSort; label: string }[] = [
  { value: 'date', label: 'Plus récents' },
  { value: 'likes', label: 'Likes' },
  { value: 'views', label: 'Vues' },
  { value: 'reposts', label: 'Reposts' },
  { value: 'replies', label: 'Réponses' },
];

const KIND_OPTIONS: { value: '' | PostKind; label: string }[] = [
  { value: '', label: 'Tous les types' },
  { value: 'original', label: 'Posts originaux' },
  { value: 'reply', label: 'Réponses' },
  { value: 'retweet', label: 'Retweets / reposts' },
  { value: 'quote', label: 'Citations' },
];

// Sans engagement côté Bluesky, le tri par date y est plus utile.
const defaultSortFor = (platform: Platform): PostSort => (platform === 'bluesky' ? 'date' : 'likes');

const shortDate = (raw: string | null) => {
  if (!raw) return '';
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : dateFormat({ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
};

function copyText(text: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const area = document.createElement('textarea');
  area.value = text;
  document.body.append(area);
  area.select();
  document.execCommand('copy');
  area.remove();
  return Promise.resolve();
}

const DetailSection: React.FC<{ title: string; rows: [string, React.ReactNode][] }> = ({ title, rows }) => (
  <div className="explorer-detail-section">
    <h3>{title}</h3>
    <div className="explorer-detail-rows">
      {rows.map(([key, value]) => (
        <div className="explorer-detail-row" key={key}>
          <div className="explorer-detail-key">{key}</div>
          <div className="explorer-detail-value">{value === null || value === undefined || value === '' ? '—' : value}</div>
        </div>
      ))}
    </div>
  </div>
);

// « a, b et c »
const frenchList = (items: string[]) => (items.length < 2 ? items.join('') : t('{v} et {v2}', { v: items.slice(0, -1).join(', '), v2: items[items.length - 1] }));

// Colonnes des exports CSV d'annotations : une par champ ; les listes sont jointes par « | », les acteurs
// écrits « catégorie : nom (position) ».
const ANNOTATION_HEADERS = [
  'annotation_id', 'statut', 'pertinence', 'theme', 'tonalite', 'emotion', 'intensite', 'ironie_humour', 'type_contenu', 'interaction',
  'acteurs', 'enjeux', 'toxicite', 'gravite', 'types_media', 'role_media', 'langue_reelle', 'melange_langues', 'phase', 'moment', 'dialogue',
  'mots_cles', 'commentaire', 'annotation_creee_le', 'annotation_modifiee_le',
];
const joinList = (values?: string[]) => (values || []).join(' | ');
const annotationCells = (item: StoredAnnotation) => [
  item.id, item.status, item.relevance, item.theme, item.tone, item.emotion, item.intensity || '', item.irony, item.content_type, item.interaction,
  (item.actors || []).map((actor) => `${actor.category}${actor.name ? ` : ${actor.name}` : ''}${actor.stance ? ` (${actor.stance})` : ''}`).join(' | '),
  joinList(item.issues), joinList(item.toxicity), item.toxicity_level, joinList(item.media_types), item.media_role, item.lang_actual, item.mixed_languages ? t('oui') : '',
  item.phase, item.moment_time, item.dialogue, item.keywords, item.note, item.created_at, item.updated_at,
];
// Dimensions ajoutées dans les réglages : une colonne « perso_<identifiant> » chacune, plus celles retirées des
// réglages mais présentes dans les annotations exportées.
const customColumns = (settings: AppSettings, items: StoredAnnotation[]) => Array.from(new Set([
  ...settings.custom_dimensions.map((dimension) => dimension.id),
  ...items.flatMap((item) => Object.keys(item.custom || {})),
]));
const customCells = (columns: string[], item: StoredAnnotation) => columns.map((id) => {
  const value = item.custom?.[id];
  return Array.isArray(value) ? joinList(value) : value ?? '';
});

const ExplorerTab: React.FC<ExplorerTabProps> = ({ filters, platformCounts, onOpenThread }) => {
  const { user } = useAuth();
  const { settings } = useAppData();
  const legacyFlag = `heimdall-explorer-annotations:imported:${user.id}`;
  const availablePlatforms = useMemo<Platform[]>(() => {
    if (filters.platform) return PLATFORMS.filter((platform) => platform === filters.platform);
    const present = PLATFORMS.filter((platform) => (platformCounts[platform] || 0) > 0);
    return present.length ? present : PLATFORMS;
  }, [filters.platform, platformCounts]);

  const [activePlatform, setActivePlatform] = useState<Platform>(availablePlatforms[0] || 'twitter');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<PostSort>(defaultSortFor(availablePlatforms[0] || 'twitter'));
  const [kind, setKind] = useState<'' | PostKind>('');
  const [statusFilter, setStatusFilter] = useState('');
  const [relevanceFilter, setRelevanceFilter] = useState('');
  const [langFilter, setLangFilter] = useState('');
  const [mediaFilter, setMediaFilter] = useState('');

  // « Tous les posts » (recherche dans la base) ou « Partagés avec moi » (posts annotés par d'autres pour moi).
  const [viewMode, setViewMode] = useState<'all' | 'shared'>('all');
  const [sharedRefs, setSharedRefs] = useState<SharedPostRef[] | null>(null);
  const [dbPosts, setDbPosts] = useState<Post[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [legacyCount, setLegacyCount] = useState(0);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  // Panneau d'annotation : tiroir ouvert par « Annoter » (inséré à côté du post sur un grand écran,
  // par-dessus sinon) ; ouvert ou fermé selon le dernier choix fait dans ce navigateur.
  const [annotationOpen, setAnnotationOpen, toggleAnnotation] = usePanelFlag('heimdall-panel-explorer');
  // Liste de gauche repliable, pour laisser la place au post et au panneau d'annotation.
  const [listOpen, , toggleList] = usePersistentFlag('heimdall-list-explorer', () => true);
  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState('');

  const listRef = useRef<HTMLDivElement | null>(null);
  const toastRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastRef.current);
    toastRef.current = window.setTimeout(() => setToast(''), 1800);
  }, []);

  // Mes annotations, par post (plusieurs par post possibles, de la plus récente à la plus ancienne).
  const { annotations, reload: reloadAnnotations, update: updateMine } = useMyAnnotations(showToast);
  const directory = useDirectory();

  useEffect(() => {
    // Annotations faites dans ce navigateur avant l'arrivée des comptes : proposées à l'import une seule fois.
    try {
      if (!localStorage.getItem(legacyFlag)) setLegacyCount(Object.keys(loadAnnotations()).length);
    } catch {
      setLegacyCount(0);
    }
  }, [legacyFlag]);

  const importLegacy = async () => {
    const items = Object.entries(loadAnnotations()).map(([key, annotation]) => {
      const [platform, ...rest] = key.split(':');
      return { ...annotation, platform, post_id: rest.join(':') };
    });
    try {
      const result = await api.importAnnotations(items);
      try { localStorage.setItem(legacyFlag, new Date().toISOString()); } catch { /* sans stockage, la proposition reviendra */ }
      setLegacyCount(0);
      await reloadAnnotations();
      showToast(t('{imported} annotation(s) importée(s){v}', { imported: result.imported, v: result.skipped ? t(' · {skipped} ignorée(s) (déjà présentes ou invalides)', { skipped: result.skipped }) : '' }));
    } catch (error: any) {
      showToast(`Import impossible : ${error.message || error}`);
    }
  };

  useEffect(() => {
    if (!availablePlatforms.includes(activePlatform) && availablePlatforms[0]) {
      setActivePlatform(availablePlatforms[0]);
      setSort(defaultSortFor(availablePlatforms[0]));
    }
  }, [availablePlatforms, activePlatform]);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filtersKey = JSON.stringify(filters);
  const serverParams = useMemo(() => ({
    ...JSON.parse(filtersKey) as QueryParams,
    platform: activePlatform,
    ...(query ? { q: query } : {}),
    ...(kind ? { kind } : {}),
    sort,
  }), [filtersKey, activePlatform, query, kind, sort]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    // Vue « Partagés avec moi » : les posts sont chargés par identifiant, sans les filtres de recherche.
    const load = viewMode === 'shared'
      ? api.getSharedWithMe().then(({ posts: refs }) => {
        if (cancelled) return [];
        setSharedRefs(refs);
        const ids = refs.filter((ref) => ref.platform === activePlatform).map((ref) => ref.post_id);
        return ids.length ? api.getPosts({ ids: ids.slice(0, 500).join(','), platform: activePlatform, sort: 'date', limit: 500 }) : [];
      })
      : api.getPosts({ ...serverParams, limit: PAGE_SIZE, skip: 0 });
    load
      .then((posts) => {
        if (cancelled) return;
        setDbPosts(posts);
        setHasMore(viewMode === 'all' && posts.length === PAGE_SIZE);
      })
      .catch((error) => { if (!cancelled) setLoadError(error.message || String(error)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [serverParams, viewMode, activePlatform]);

  const loadMore = () => {
    setLoading(true);
    api.getPosts({ ...serverParams, limit: PAGE_SIZE, skip: dbPosts.length })
      .then((posts) => {
        setDbPosts((current) => {
          const known = new Set(current.map((post) => post.post_id));
          return [...current, ...posts.filter((post) => !known.has(post.post_id))];
        });
        setHasMore(posts.length === PAGE_SIZE);
      })
      .catch((error) => setLoadError(error.message || String(error)))
      .finally(() => setLoading(false));
  };

  const records = useMemo(() => dbPosts.map(toRecord), [dbPosts]);
  // Statut d'un post dans la liste et les filtres : celui de ma plus récente annotation.
  const annotationFor = useCallback((record: PostRecord): Annotation => {
    const latest = annotations[annotationKey(record.platform, record.id)]?.[0];
    return latest ? fromServer(latest) : defaultAnnotation();
  }, [annotations]);

  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    records.forEach((record) => { if (record.lang) counts.set(record.lang, (counts.get(record.lang) || 0) + 1); });
    return Array.from(counts.entries()).sort((left, right) => right[1] - left[1]);
  }, [records]);

  const filtered = useMemo(() => records.filter((record) => {
    const annotation = annotationFor(record);
    const media = mediaKind(record);
    return (!statusFilter || annotation.status === statusFilter)
      && (!relevanceFilter || annotation.relevance === relevanceFilter)
      && (!langFilter || record.lang === langFilter)
      && (!mediaFilter || (mediaFilter === 'media' ? media !== 'none' : media === mediaFilter));
  }), [records, annotationFor, statusFilter, relevanceFilter, langFilter, mediaFilter]);

  const position = filtered.findIndex((record) => record.id === currentId);
  const current = position >= 0 ? filtered[position] : null;

  useEffect(() => {
    if (!filtered.length) { setCurrentId(null); return; }
    if (!filtered.some((record) => record.id === currentId)) setCurrentId(filtered[0].id);
  }, [filtered, currentId]);

  // Partage : personnes avec qui je partage, et qui partagent avec moi.
  const [shares, setShares] = useState<AnnotationShares | null>(null);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareDraft, setShareDraft] = useState<Set<string>>(() => new Set());
  const [shareSaving, setShareSaving] = useState(false);
  const [shareNotesDraft, setShareNotesDraft] = useState(true);

  useEffect(() => {
    api.getSharedWithMe().then(({ posts }) => setSharedRefs(posts)).catch(() => setSharedRefs(null));
  }, []);
  const sharedOwners = useMemo(() => new Map((sharedRefs || []).map((ref) => [annotationKey(ref.platform, ref.post_id), ref.owners.join(', ')])), [sharedRefs]);

  useEffect(() => {
    api.getShares().then(setShares).catch(() => setShares(null));
  }, []);

  const openShareDialog = () => {
    setShareDraft(new Set((shares?.shared_with || []).map((item) => item.id)));
    setShareNotesDraft(shares?.include_notes !== false);
    setShareDialogOpen(true);
  };

  const saveShares = async () => {
    setShareSaving(true);
    try {
      await api.setShares(Array.from(shareDraft), shareNotesDraft);
      setShares(await api.getShares());
      setShareDialogOpen(false);
      showToast(shareDraft.size ? t('Annotations partagées avec {size} personne(s){v}', { size: shareDraft.size, v: shareNotesDraft ? '' : t(', sans les commentaires libres') }) : t('Partage désactivé'));
    } catch (error: any) {
      showToast(`Partage impossible : ${error.message || error}`);
    } finally {
      setShareSaving(false);
    }
  };

  const move = useCallback((delta: number) => {
    if (!filtered.length) return;
    const next = ((position < 0 ? 0 : position) + delta + filtered.length) % filtered.length;
    setCurrentId(filtered[next].id);
  }, [filtered, position]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setDetailsOpen(false); setZoomUrl(null); setExportOpen(false); return; }
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag && ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;
      if (event.key === 'ArrowLeft') move(-1);
      if (event.key === 'ArrowRight') move(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [move]);

  useEffect(() => {
    listRef.current?.querySelector('.explorer-item.active')?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);

  const selectPlatform = (platform: Platform) => {
    setActivePlatform(platform);
    setSort(defaultSortFor(platform));
    setLangFilter('');
  };

  const exportRecords = (format: 'csv' | 'json') => {
    setExportOpen(false);
    const withAnnotations = filtered.map((record) => ({ record, items: annotations[annotationKey(record.platform, record.id)] || [] }));
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const enriched = withAnnotations.map(({ record, items }) => ({ ...record.post, raw_json: record.raw, annotations: items }));
      downloadFile(JSON.stringify(enriched, null, 2), `corpus_${activePlatform}_annote_${stamp}.json`, 'application/json;charset=utf-8');
    } else {
      // Une ligne par annotation des posts de la liste.
      const columns = customColumns(settings, withAnnotations.flatMap(({ items }) => items));
      const headers = ['annotateur', 'plateforme', 'publication_id', 'url', 'collecte', 'date_publication', 'date_collecte', 'auteur', 'compte', 'texte', ...ANNOTATION_HEADERS, ...columns.map((id) => `perso_${id}`)];
      const rows = withAnnotations.flatMap(({ record, items }) => items.map((item) => [user.username, record.platform, record.id, record.url, record.collection, record.createdAt, record.collectedAt, record.author.name, record.author.handle, record.text, ...annotationCells(item), ...customCells(columns, item)]));
      if (!rows.length) { showToast(t('Aucune annotation dans cette liste')); return; }
      downloadFile(toCsv(headers, rows), `annotations_${activePlatform}_${stamp}.csv`, 'text/csv;charset=utf-8');
    }
    showToast(t('Export créé'));
  };

  // Export de toutes les annotations enregistrées (les siennes, ou celles de l'équipe pour l'admin), avec le texte des posts.
  const exportAllAnnotations = async (scope: 'mine' | 'all') => {
    setExportOpen(false);
    try {
      const { annotations: items } = await api.exportAnnotations(scope);
      if (!items.length) { showToast(t('Aucune annotation enregistrée')); return; }
      const columns = customColumns(settings, items);
      const headers = ['annotateur', 'plateforme', 'publication_id', 'auteur', 'collecte', 'date_publication', 'langue', 'texte', ...ANNOTATION_HEADERS, ...columns.map((id) => `perso_${id}`)];
      const rows = items.map((item) => [item.username, item.platform, item.post_id, item.post?.author_handle, item.post?.collection_name, item.post?.timestamp, item.post?.lang, item.post?.text, ...annotationCells(item), ...customCells(columns, item)]);
      downloadFile(toCsv(headers, rows), `annotations_${scope === 'all' ? 'equipe' : user.username}_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
      showToast(t('{length} annotation(s) exportée(s)', { length: rows.length }));
    } catch (error: any) {
      showToast(`Export impossible : ${error.message || error}`);
    }
  };

  const annotationValues = records.map(annotationFor);
  const done = annotationValues.filter((annotation) => annotation.status === 'analyse').length;
  const toDiscuss = annotationValues.filter((annotation) => annotation.status === 'a_discuter').length;
  const tabCount = (platform: Platform) => platformCounts[platform] || 0;

  const renderReader = () => {
    if (!current) {
      return <div className="explorer-empty">{loading ? t('Chargement des publications…') : t('Aucune publication à afficher.')}</div>;
    }
    const metrics: [string, number | null][] = [[t('Réponses'), current.metrics.reply], ['Republications', current.metrics.retweet], ['Citations', current.metrics.quote], [t('J’aime'), current.metrics.like], ['Vues', current.metrics.view]];
    const hasMetrics = metrics.some(([, value]) => value !== null);
    const chips = [...current.entities.hashtags, ...current.entities.mentions, ...current.matchedKeywords.map((keyword) => t('mot-clé : {keyword}', { keyword }))];
    const avatar = safeUrl(current.author.avatar);
    return (
      <article className="explorer-card">
        <div className="explorer-card-head">
          <div className="explorer-author">
            {avatar
              ? <img className="explorer-avatar" src={avatar} alt="" onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} />
              : <div className={`explorer-avatar placeholder ${current.platform}`}>{current.platform === 'bluesky' ? 'B' : (current.author.name[0] || '?').toUpperCase()}</div>}
            <div style={{ minWidth: 0 }}>
              <div className="explorer-author-name">{current.author.name}{current.author.verified && <span className="explorer-verified">{' '}{t('● vérifié')}</span>}</div>
              <div className="explorer-author-handle">{current.author.handle || '—'}</div>
            </div>
          </div>
          <div className="explorer-card-actions">
            <button type="button" className="explorer-btn" onClick={() => copyText(current.text).then(() => showToast(t('Texte copié')))}><Copy size={13} />{' '}{t('Copier le texte')}</button>
            <button type="button" className="explorer-btn" onClick={() => setDetailsOpen(true)}><Info size={13} />{' '}{t('Voir les détails')}</button>
            {(current.isReply || current.post.reply_to_id || (current.metrics.reply || 0) > 0) && (
              <button type="button" className="explorer-btn" onClick={() => onOpenThread(current.post)}><GitBranch size={13} />{' '}{t('Voir le thread')}</button>
            )}
            {current.url && <a className="explorer-btn primary" href={current.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} /> {current.platform === 'bluesky' ? t('Voir sur Bluesky') : t('Voir sur X')}</a>}
          </div>
        </div>
        <div className="explorer-card-body">
          <div className="explorer-type-row">
            <span className={`explorer-pill ${current.platform === 'bluesky' ? 'bsky' : ''}`}>{platformLabel(current.platform)}</span>
            {current.isReply && <span className="explorer-pill">{t('réponse')}</span>}
            {current.isRetweet && <span className="explorer-pill">{t('retweet / repost')}</span>}
            {current.isQuote && <span className="explorer-pill">{t('citation')}</span>}
            <span className="explorer-pill">{current.collection}</span>
          </div>
          {current.isRetweet && !current.text
            ? (
              <div className="explorer-repost">
                {t('Republication sans texte propre.')}
                {current.repostOf && (
                  <>
                    {' '}{t('Publication republiée :')}{' '}
                    {safeUrl(current.repostOf) || bskyPostUrl(current.repostOf)
                      ? <a href={safeUrl(current.repostOf) || bskyPostUrl(current.repostOf)} target="_blank" rel="noopener noreferrer">{current.repostOf}</a>
                      : current.repostOf}
                  </>
                )}
              </div>
            )
            : <div className="explorer-text">{current.text || t('Publication sans texte')}</div>}
          {current.media.length > 0 && (
            <div className={`explorer-media ${current.media.length === 1 ? 'single' : ''}`}>
              {current.media.map((media, index) => {
                const url = safeUrl(media.url);
                if (media.type === 'video' && url) {
                  return <video key={`${url}-${index}`} controls preload="metadata" src={url} poster={safeUrl(media.poster) || undefined} />;
                }
                if (media.type === 'image' && url) {
                  return (
                    <button key={`${url}-${index}`} type="button" className="explorer-media-zoom" onClick={() => setZoomUrl(url)} aria-label={t('Agrandir le média {v}', { v: index + 1 })}>
                      <img loading="lazy" src={url} alt={media.alt || t('Image associée')} onError={(event) => { (event.currentTarget.parentElement as HTMLElement).classList.add('broken'); }} />
                      <span className="explorer-zoom-hint"><ZoomIn size={13} />{' '}{t('Agrandir')}</span>
                    </button>
                  );
                }
                return <div key={index} className="explorer-media-placeholder">{media.alt || t('Média présent mais non accessible directement')}</div>;
              })}
            </div>
          )}
          {current.external && (
            <a className="explorer-external" href={safeUrl(current.external.url) || '#'} target="_blank" rel="noopener noreferrer">
              <div className="explorer-external-title">{current.external.title || t('Lien externe')}</div>
              {current.external.description && <div className="explorer-external-description">{current.external.description}</div>}
              <div className="explorer-external-url">{current.external.url}</div>
            </a>
          )}
          <div className="explorer-meta">
            {formatDate(current.createdAt)} · {current.source} · {current.lang ? langLabel(current.lang) : t('langue inconnue')}
            {current.collectedAt ? t(' · collecté le {date}', { date: formatDate(current.collectedAt) }) : ''}
          </div>
          {hasMetrics ? (
            <div className="explorer-metrics">
              {metrics.map(([label, value]) => (
                <div key={label} className="explorer-metric"><strong>{fmtNum(value)}</strong><span>{label}</span></div>
              ))}
            </div>
          ) : <div className="explorer-note">{t('Les données d’engagement ne sont pas présentes pour cette publication.')}</div>}
          {chips.length > 0 && <div className="explorer-entities">{chips.map((chip) => <span key={chip} className="explorer-entity">{chip}</span>)}</div>}
          {current.quote && (
            <div className="explorer-quoted">
              <div className="explorer-quoted-label">{t('Publication citée')}</div>
              <div className="explorer-author-handle">{current.quote.author || current.quote.uri}</div>
              {current.quote.text && <div className="explorer-quoted-text">{current.quote.text}</div>}
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="explorer">
      <div className="explorer-toolbar">
        <div className="explorer-tabs" role="tablist">
          {availablePlatforms.map((platform) => (
            <button key={platform} type="button" role="tab" aria-selected={platform === activePlatform} className={`explorer-tab ${platform === activePlatform ? 'active' : ''} ${platform}`} onClick={() => selectPlatform(platform)}>
              {platform === 'bluesky' ? t('Posts Bluesky') : t('Tweets X')} <span className="explorer-tab-count">{fmtNum(tabCount(platform))}</span>
            </button>
          ))}
        </div>
        <div className="explorer-actions">
          <button type="button" className="explorer-btn" onClick={openShareDialog} title={t('Partager toutes vos annotations avec une ou plusieurs personnes')}>
            <Share2 size={13} />{' '}{t('Tout partager')}{shares?.shared_with.length ? ` (${shares.shared_with.length})` : ''}
          </button>
          <div className="explorer-export">
            <button type="button" className="explorer-btn primary" aria-expanded={exportOpen} onClick={() => setExportOpen((open) => !open)}><Download size={13} />{' '}{t('Exporter ▾')}</button>
            {exportOpen && (
              <div className="explorer-menu">
                <button type="button" onClick={() => exportRecords('csv')}>{t('Annotations de la liste en CSV')}</button>
                <button type="button" onClick={() => exportRecords('json')}>{t('Corpus enrichi de la liste en JSON')}</button>
                <button type="button" onClick={() => exportAllAnnotations('mine')}>{t('Toutes mes annotations (CSV)')}</button>
                {user.role === 'admin' && <button type="button" onClick={() => exportAllAnnotations('all')}>{t('Annotations de toute l’équipe (CSV)')}</button>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={`explorer-workspace ${annotationOpen ? 'panel-open' : 'panel-closed'} ${listOpen ? 'list-open' : 'list-closed'}`}>
        <aside className="explorer-pane explorer-left">
          <div className="explorer-filters">
            <div className="explorer-view-toggle" role="tablist" aria-label={t('Posts affichés')}>
              <button type="button" role="tab" aria-selected={viewMode === 'all'} className={viewMode === 'all' ? 'active' : ''} onClick={() => setViewMode('all')}>{t('Tous les posts')}</button>
              <button type="button" role="tab" aria-selected={viewMode === 'shared'} className={viewMode === 'shared' ? 'active' : ''} onClick={() => setViewMode('shared')}>
                {t('Partagés avec moi')}{sharedRefs ? ` (${sharedRefs.length})` : ''}
              </button>
            </div>
            {viewMode === 'shared' ? (
              <div className="explorer-section-empty">{t('Posts dont une annotation vous est partagée (tweet par tweet ou par un partage complet), du plus récent au plus ancien. Les filtres de collecte et la recherche ne s’appliquent pas à cette vue.')}</div>
            ) : (
              <div className="explorer-search">
                <Search size={14} />
                <input type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder={t('Rechercher dans la base (texte, auteur, mot-clé)…')} />
              </div>
            )}
            {viewMode === 'all' && (
            <div className="explorer-filter-row">
                <select aria-label={t('Tri')} value={sort} onChange={(event) => setSort(event.target.value as PostSort)}>
                  {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{t('Tri :')}{' '}{t(option.label)}</option>)}
                </select>
                <select aria-label={t('Type de publication')} value={kind} onChange={(event) => setKind(event.target.value as '' | PostKind)}>
                  {KIND_OPTIONS.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
                </select>
              </div>
            )}
            <div className="explorer-filter-row">
              <select aria-label={t('Statut d’annotation')} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="">{t('Tous les statuts')}</option>
                {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
              </select>
              <select aria-label={t('Pertinence')} value={relevanceFilter} onChange={(event) => setRelevanceFilter(event.target.value)}>
                <option value="">{t('Toute pertinence')}</option>
                {Object.entries(RELEVANCE_LABELS).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
              </select>
            </div>
            <div className="explorer-filter-row">
              <select aria-label={t('Langue')} value={langFilter} onChange={(event) => setLangFilter(event.target.value)}>
                <option value="">{t('Toutes les langues')}</option>
                {languages.map(([code, count]) => <option key={code} value={code}>{langLabel(code)} ({count})</option>)}
              </select>
              <select aria-label={t('Médias')} value={mediaFilter} onChange={(event) => setMediaFilter(event.target.value)}>
                <option value="">{t('Toutes les publications')}</option>
                <option value="media">{t('Avec média')}</option>
                <option value="image">{t('Avec image')}</option>
                <option value="video">{t('Avec vidéo')}</option>
                <option value="none">{t('Sans média')}</option>
              </select>
            </div>
          </div>
          <div className="explorer-status">
            {filtered.length}{' '}{t('affichée(s) sur')}{' '}{records.length}{' '}{t('chargée(s) ·')}{' '}{done}{' '}{t('analysée(s) ·')}{' '}{toDiscuss}{' '}{t('à discuter')}
            <div className="explorer-progress"><div style={{ width: `${records.length ? Math.round((done / records.length) * 100) : 0}%` }} /></div>
            {loadError && <div className="explorer-error">{t('Erreur :')}{' '}{loadError}</div>}
          </div>
          <div className="explorer-list" ref={listRef}>
            {!filtered.length && !loading && <div className="explorer-empty">{t('Aucune publication ne correspond aux filtres.')}</div>}
            {filtered.map((record) => {
              const annotation = annotationFor(record);
              const media = mediaKind(record);
              const statusClass = annotation.status === 'analyse' ? 'saved' : annotation.status === 'a_discuter' ? 'discuss' : '';
              return (
                <button key={record.id} type="button" className={`explorer-item ${record.id === currentId ? 'active' : ''}`} onClick={() => { setCurrentId(record.id); if (window.innerWidth <= 760) document.querySelector('.explorer-center')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                  <div className="explorer-item-top">
                    <span className="explorer-item-author">{record.author.name}</span>
                    <span className="explorer-item-date">{shortDate(record.createdAt)}</span>
                  </div>
                  <div className="explorer-item-text">{record.text || (record.isRetweet ? t('Republication sans texte') : t('Publication sans texte'))}</div>
                  <div className="explorer-item-footer">
                    {media !== 'none' && <span className="explorer-pill">{media === 'video' ? t('vidéo') : 'image'}</span>}
                    {record.external && <span className="explorer-pill">{t('lien')}</span>}
                    {record.isQuote && <span className="explorer-pill">{t('cité')}</span>}
                    {record.isReply && <span className="explorer-pill">{t('réponse')}</span>}
                    {record.isRetweet && <span className="explorer-pill">{t('repost')}</span>}
                    {(annotations[annotationKey(record.platform, record.id)] || []).length > 1 && <span className="explorer-pill">{annotations[annotationKey(record.platform, record.id)].length}{' '}{t('annotations')}</span>}
                    {(annotations[annotationKey(record.platform, record.id)] || []).some((item) => item.shared_with?.length) && <span className="explorer-pill bsky">{t('partagée')}</span>}
                    {viewMode === 'shared' && sharedOwners.get(annotationKey(record.platform, record.id)) && (
                      <span className="explorer-pill saved">{t('de :')}{' '}{sharedOwners.get(annotationKey(record.platform, record.id))}</span>
                    )}
                    {record.metrics.like !== null && <span className="explorer-pill">♥ {fmtNum(record.metrics.like)}</span>}
                    <span className={`explorer-pill ${statusClass}`}>{t(STATUS_LABELS[annotation.status])}</span>
                    {annotation.relevance && <span className={`explorer-pill ${annotation.relevance === 'non' ? 'no' : annotation.relevance === 'incertain' ? 'discuss' : 'saved'}`}>{t(RELEVANCE_LABELS[annotation.relevance] || annotation.relevance)}</span>}
                    {annotation.theme && <span className="explorer-pill">{annotation.theme}</span>}
                  </div>
                </button>
              );
            })}
            {hasMore && (
              <button type="button" className="explorer-btn explorer-load-more" disabled={loading} onClick={loadMore}>
                {loading ? t('Chargement…') : t('Charger {PAGE_SIZE} publications de plus', { PAGE_SIZE })}
              </button>
            )}
            {loading && !dbPosts.length && <div className="explorer-empty">{t('Chargement…')}</div>}
          </div>
        </aside>

        <section className="explorer-pane explorer-center">
          <div className="explorer-reader-top">
            <div className="explorer-position">{current ? `${current.platform === 'bluesky' ? t('Post') : t('Tweet')} ${position + 1} / ${filtered.length}` : ''}</div>
            <div className="explorer-nav">
              <button type="button" className="explorer-btn explorer-list-toggle" aria-expanded={listOpen} onClick={toggleList} title={listOpen ? t('Replier la liste pour agrandir le post') : t('Afficher la liste des publications')}>
                {listOpen ? <PanelLeftClose size={13} /> : <PanelLeftOpen size={13} />}{' '}{t('Liste')}
              </button>
              <button type="button" className={`explorer-btn explorer-panel-toggle ${annotationOpen ? 'active' : ''}`} aria-expanded={annotationOpen} onClick={toggleAnnotation} disabled={!current}>
                <PencilLine size={13} /> {annotationOpen ? t('Masquer l’annotation') : t('Annoter')}
                {current && (annotations[annotationKey(current.platform, current.id)] || []).length > 0 && <span className="explorer-panel-count">{(annotations[annotationKey(current.platform, current.id)] || []).length}</span>}
              </button>
              <button type="button" className="explorer-icon-btn" aria-label={t('Publication précédente')} onClick={() => move(-1)}><ChevronLeft size={16} /></button>
              <button type="button" className="explorer-icon-btn" aria-label={t('Publication suivante')} onClick={() => move(1)}><ChevronRight size={16} /></button>
            </div>
          </div>
          {renderReader()}
        </section>

        <aside className={`explorer-pane explorer-annotation ${annotationOpen ? 'open' : ''}`}>
          <AnnotationPanel
            target={current ? { platform: current.platform, id: current.id } : null}
            eventId={current?.post.collection_context?.event || null}
            mine={current ? annotations[annotationKey(current.platform, current.id)] || [] : []}
            onMineChange={updateMine}
            directory={directory}
            notify={showToast}
            headerAction={<button type="button" className="explorer-icon-btn explorer-annotation-close" aria-label={t('Fermer l’annotation')} onClick={() => setAnnotationOpen(false)}><X size={16} /></button>}
          />

          {legacyCount > 0 ? (
            <div className="explorer-hint">
              {legacyCount}{' '}{t('annotation(s) faites avant les comptes sont encore dans ce navigateur.')}
              <button type="button" className="explorer-btn primary" style={{ marginTop: 8 }} onClick={importLegacy}>{t('Les importer dans mon compte')}</button>
            </div>
          ) : (
            <div className="explorer-hint">
              {t('Vos annotations sont visibles par')}{' '}{frenchList(['vous', t('les administrateurs'), ...(shares?.shared_with || []).map((item) => item.name)])}.{shares?.shared_with.length && shares.include_notes === false ? t(' Vos commentaires libres ne sont pas inclus dans le partage complet.') : ''}
              {shares?.shared_with_me.length ? t(' Partagées avec vous par : {v}.', { v: shares.shared_with_me.map((item) => item.name).join(', ') }) : ''}
            </div>
          )}
        </aside>
      </div>

      {shareDialogOpen && (
        <div className="explorer-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShareDialogOpen(false); }}>
          <div className="explorer-modal explorer-share-modal" role="dialog" aria-modal="true" aria-labelledby="explorer-share-title">
            <div className="explorer-modal-head">
              <h2 id="explorer-share-title">{t('Partager toutes mes annotations')}</h2>
              <button type="button" className="explorer-btn" onClick={() => setShareDialogOpen(false)}>{t('Fermer')}</button>
            </div>
            <div className="explorer-modal-body">
              <p className="explorer-share-help">
                {t('Les personnes cochées pourront lire toutes vos annotations, présentes et futures, sans pouvoir les modifier. Pour ne partager qu’une annotation, utilisez « Partager » sur cette annotation dans le panneau d’annotation. Les administrateurs voient déjà les annotations de toute l’équipe.')}
              </p>
              <div className="explorer-share-list">
                {!directory.length && <div className="explorer-section-empty">{t('Chargement des comptes…')}</div>}
                {directory.filter((item) => item.id !== user.id).map((item) => (
                  <label key={item.id} className="explorer-share-row">
                    <input
                      type="checkbox"
                      checked={shareDraft.has(item.id)}
                      onChange={() => setShareDraft((current) => {
                        const next = new Set(current);
                        if (next.has(item.id)) next.delete(item.id); else next.add(item.id);
                        return next;
                      })}
                    />
                    <span><strong>{item.name}</strong> <span className="explorer-share-username">{item.username}</span></span>
                  </label>
                ))}
              </div>
              <label className="explorer-share-notes">
                <input type="checkbox" checked={shareNotesDraft} onChange={(event) => setShareNotesDraft(event.target.checked)} />
                {t('Inclure mes commentaires libres (sinon, seuls le statut, la pertinence, le thème, la tonalité, l’interaction et les mots-clés sont partagés)')}
              </label>
              {shares?.shared_with_me.length ? (
                <p className="explorer-share-help">{t('Partagent leurs annotations avec vous :')}{' '}{shares.shared_with_me.map((item) => item.name).join(', ')}.</p>
              ) : null}
              <div className="explorer-save-row">
                <button type="button" className="explorer-btn primary" disabled={shareSaving} onClick={saveShares}>{shareSaving ? t('Enregistrement…') : t('Enregistrer le partage')}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {detailsOpen && current && (
        <div className="explorer-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsOpen(false); }}>
          <div className="explorer-modal" role="dialog" aria-modal="true" aria-labelledby="explorer-details-title">
            <div className="explorer-modal-head">
              <h2 id="explorer-details-title">{t('Détails techniques de la publication')}</h2>
              <button type="button" className="explorer-btn" onClick={() => setDetailsOpen(false)}>{t('Fermer')}</button>
            </div>
            <div className="explorer-modal-body">
              <DetailSection title={t('Identification')} rows={[['Plateforme', platformLabel(current.platform)], ['Identifiant', current.id], ['Collecte', current.collection], ['Conversation', current.conversationId], [t('Réponse'), current.isReply ? t('Oui') : t('Non')], ['Publication parent', current.parentId], ['Retweet / repost', current.isRetweet ? t('Oui{v}', { v: current.repostOf ? ` (${current.repostOf})` : '' }) : t('Non')], ['Citation', current.isQuote ? t('Oui') : t('Non')]]} />
              <DetailSection title={t('Publication')} rows={[[t('Date de publication'), formatDate(current.createdAt)], [t('Date de collecte'), formatDate(current.collectedAt)], ['Langue', current.lang ? `${langLabel(current.lang)} (${current.lang})` : null], ['Source', current.source], ['URL', current.url], [t('Supprimée'), current.isDeleted ? t('Oui') : t('Non')]]} />
              <DetailSection title={t('Auteur')} rows={[['Nom', current.author.name], ['Compte / DID', current.author.handle], ['Identifiant auteur', current.author.id], [t('Vérifié'), current.author.verified ? t('Oui') : t('Non')]]} />
              <DetailSection title={t('Contenu')} rows={[['Hashtags', current.entities.hashtags.join(', ')], ['Mentions', current.entities.mentions.join(', ')], ['Liens', current.entities.urls.join('\n') || current.external?.url], [t('Médias'), current.media.length], [t('Mots-clés collectés'), current.matchedKeywords.join(', ')], [t('Version des mots-clés'), current.keywordsVersion]]} />
              <textarea className="explorer-raw-json" readOnly value={JSON.stringify(current.raw, null, 2)} />
            </div>
          </div>
        </div>
      )}

      {zoomUrl && (
        <div className="explorer-modal-backdrop zoom" role="dialog" aria-modal="true" onClick={() => setZoomUrl(null)}>
          <button type="button" className="explorer-zoom-close" aria-label={t('Fermer')} onClick={() => setZoomUrl(null)}><X size={18} /></button>
          <img src={zoomUrl} alt={t('Média agrandi')} onClick={(event) => event.stopPropagation()} />
        </div>
      )}

      <div className={`explorer-toast ${toast ? 'show' : ''}`} role="status">{toast}</div>
    </div>
  );
};

export default ExplorerTab;
