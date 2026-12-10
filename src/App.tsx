import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Sun, CircleHelp, KeyRound, LogOut, PanelLeftClose, PanelLeftOpen, SlidersHorizontal } from 'lucide-react';
import { Collection, DashboardData, Post, QueryParams, TabId, TimelineResponse } from './types';
import { buildDashboardData, emptyDashboardData } from './data/dashboardData';
import { TABS } from './config';
import api from './services/api';
import OverviewTab from './components/OverviewTab';
import ExplorerTab from './components/ExplorerTab';
import ThreadsTab from './components/ThreadsTab';
import GraphsTab from './components/GraphsTab';
import GuidedTour from './components/GuidedTour';
import UsersTab from './components/UsersTab';
import ChangePasswordDialog from './components/ChangePasswordDialog';
import { useAuth } from './components/AuthGate';
import DashboardFilters from './components/DashboardFilters';
import ErrorBoundary from './components/ErrorBoundary';
import { fmtNum } from './utils/format';
import './App.css';
import { describeSelection } from './utils/events';
import { AppDataProvider, useAppData, useEventTitles } from './components/AppData';
import EventsTab from './components/EventsTab';
import SettingsTab from './components/SettingsTab';
import { isWideScreen, usePersistentFlag, WIDE_SCREEN } from './utils/layout';

const PAGE_SUBTITLES: Record<TabId, string> = {
  overview: 'Vue d’ensemble de la sélection : volume, langues, types de publications et mots-clés',
  events: 'Fiches des événements collectés : déroulé, informations et méthodologie de la collecte',
  posts: 'Lire, qualifier et annoter les publications X et Bluesky de la sélection',
  threads: 'Conversations reconstruites à partir des réponses collectées',
  graphs: 'Réseaux de hashtags et de mentions',
  users: 'Créer les comptes, attribuer les rôles et désactiver un accès',
  settings: 'Titre du dashboard, listes des dimensions d’annotation et types d’événement',
};

function AppContent() {
  const { settings } = useAppData();
  // Menu de gauche réduit aux icônes : préférence gardée, réduit d'office sur les écrans étroits.
  const [sidebarCollapsed, , toggleSidebar] = usePersistentFlag('heimdall-sidebar-collapsed', () => window.innerWidth < WIDE_SCREEN);
  const eventTitles = useEventTitles();
  const appTitle = settings.app.title;
  const appSubtitle = settings.app.subtitle;
  const { user, logout } = useAuth();
  const isAdmin = user.role === 'admin';
  const visibleTabs = TABS.filter((tab) => !tab.adminOnly || isAdmin);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [dashboardData, setDashboardData] = useState<DashboardData>(emptyDashboardData);
  const [darkMode, setDarkMode] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [selectedCollections, setSelectedCollections] = useState<string[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [platform, setPlatform] = useState<string>('');
  const [lang, setLang] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  // Filtres de l'en-tête : toujours affichés sur grand écran ; repliables en dessous (repliés à l'ouverture)
  // pour que l'en-tête fixé en haut ne mange pas la page.
  const [filtersOpen, setFiltersOpen] = useState(isWideScreen);
  // Hauteur de l'en-tête sticky (variable : filtres ouverts ou repliés) : --header-h, pour placer les
  // éléments collants sous l'en-tête (liste des événements).
  const headerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => document.documentElement.style.setProperty('--header-h', `${Math.round(header.getBoundingClientRect().height)}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  const activeFilters = [selectedCollections.length > 0, platform, lang, startDate, endDate].filter(Boolean).length;
  const [loadingWidgets, setLoadingWidgets] = useState(false);

  useEffect(() => {
    api.getCollections()
      .then((result) => setCollections(result.collections || []))
      .catch((error) => console.error('Collections indisponibles', error));
  }, []);

  const filters = useMemo<QueryParams>(() => ({
    ...(selectedCollections.length ? { collectionId: selectedCollections.join(',') } : {}),
    ...(platform ? { platform } : {}),
    ...(lang ? { lang } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
  }), [selectedCollections, platform, lang, startDate, endDate]);

  // Statistiques et courbe de la sélection, rechargées à chaque changement de filtre.
  // Les autres onglets chargent leurs propres données quand ils sont ouverts.
  useEffect(() => {
    // Ignore la réponse si les filtres ont changé entre-temps (requête devenue obsolète).
    let cancelled = false;
    setLoadingWidgets(true);
    Promise.all([api.getStats(filters), api.getTimeline(filters)])
      .then(([stats, tl]) => {
        if (cancelled) return;
        setDashboardData(buildDashboardData(stats));
        setTimeline(tl || null);
        setLoadingError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Impossible de récupérer les statistiques :', error);
        setLoadingError(error.message || String(error));
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingWidgets(false);
        setLoadingData(false);
      });
    return () => { cancelled = true; };
  }, [filters]);

  const handleSelectPost = (post: Post) => {
    setSelectedPost(post);
    setActiveTab('threads');
  };

  const activeLabel = TABS.find((tab) => tab.id === activeTab)?.label;
  useEffect(() => {
    document.title = `${appTitle} · ${activeLabel ?? 'Dashboard'}`;
  }, [activeLabel, appTitle]);

  const collectionLabel = describeSelection(collections, selectedCollections, eventTitles);
  const platformsLabel = Object.keys(dashboardData.by_platform).filter((key) => dashboardData.by_platform[key] > 0).join(' / ');

  return (
    <div className={`app ${darkMode ? 'dark' : ''} ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="logo-mark" title={appTitle}>{(appTitle || 'H').charAt(0).toUpperCase()}</div>
          <div className="sidebar-label">
            <div className="app-name">{appTitle}</div>
            <div className="app-sub">{appSubtitle}</div>
          </div>
        </div>
        <button type="button" className="sidebar-toggle" onClick={toggleSidebar} aria-expanded={!sidebarCollapsed} title={sidebarCollapsed ? 'Afficher le menu' : 'Réduire le menu'}>
          {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          <span className="sidebar-label">Réduire le menu</span>
        </button>

        <nav className="nav">
          {visibleTabs.map(tab => (
            <button
              key={tab.id}
              className={`nav-item ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              title={sidebarCollapsed ? tab.label : undefined}
            >
              {tab.icon}
              <span className="sidebar-label">{tab.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="stat-row sidebar-label">
            <span>{fmtNum(dashboardData.total_posts)} posts sélectionnés</span>
            <span>{platformsLabel}</span>
          </div>
          <div className="sidebar-user sidebar-label">
            <span className="sidebar-user-name">{user.name}</span>
            <span className="sidebar-user-role">{isAdmin ? 'Administrateur' : 'Utilisateur'} · {user.username}</span>
          </div>
          <button className="theme-toggle" onClick={() => setDarkMode(!darkMode)} title={darkMode ? 'Mode clair' : 'Mode sombre'}>
            {darkMode ? <Sun size={14} /> : <Moon size={14} />}
            <span className="sidebar-label">{darkMode ? 'Mode clair' : 'Mode sombre'}</span>
          </button>
          <button className="theme-toggle" onClick={() => setTourOpen(true)} title="Prise en main">
            <CircleHelp size={14} />
            <span className="sidebar-label">Prise en main</span>
          </button>
          <button className="theme-toggle" onClick={() => setPasswordOpen(true)} title="Mon mot de passe">
            <KeyRound size={14} />
            <span className="sidebar-label">Mon mot de passe</span>
          </button>
          <button className="theme-toggle" onClick={logout} title="Se déconnecter">
            <LogOut size={14} />
            <span className="sidebar-label">Se déconnecter</span>
          </button>
        </div>
      </aside>

      <main className="main">
        <div ref={headerRef} className={`page-header ${filtersOpen ? '' : 'filters-collapsed'}`}>
          <div>
            <h1 className="page-title">
              {appTitle} · {activeLabel}
            </h1>
            <p className="page-sub">
              {activeTab === 'threads' && selectedPost ? `Conversation du post de @${selectedPost.author_handle}` : PAGE_SUBTITLES[activeTab]}
            </p>
            {activeTab !== 'users' && (
              <>
                <div className="filters-panel">
                <DashboardFilters
                  collections={collections}
                  languages={dashboardData.by_lang}
                  selectedCollections={selectedCollections}
                  platform={platform}
                  language={lang}
                  startDate={startDate}
                  endDate={endDate}
                  onCollectionsChange={setSelectedCollections}
                  onPlatformChange={setPlatform}
                  onLanguageChange={setLang}
                  onStartDateChange={setStartDate}
                  onEndDateChange={setEndDate}
                />
                </div>
                <div className="page-header-bar">
                  <div className="page-highlight">
                    <span className="db-dot" />
                    <span>Sélection : {collectionLabel} · {fmtNum(dashboardData.total_posts)} posts</span>
                    {loadingWidgets && <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>Mise à jour…</span>}
                  </div>
                  <button type="button" className={`filters-toggle ${activeFilters ? 'has-active' : ''}`} onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen}>
                    <SlidersHorizontal size={13} /> {filtersOpen ? 'Masquer les filtres' : `Filtres${activeFilters ? ` (${activeFilters} actif${activeFilters > 1 ? 's' : ''})` : ''}`}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="content">
          {loadingData && (
            <div style={{ padding: '2rem', color: 'var(--text-secondary)' }}>
              Chargement des données…
            </div>
          )}
          {loadingError && (
            <div style={{ padding: '2rem', color: '#e34948' }}>
              Erreur de chargement : {loadingError}
            </div>
          )}
          {!loadingData && !loadingError && (
            <ErrorBoundary resetKey={activeTab}>
              {activeTab === 'overview' && <OverviewTab data={dashboardData} timeline={timeline} collections={collections} />}
              {activeTab === 'posts' && (
                <ExplorerTab
                  filters={filters}
                  platformCounts={dashboardData.by_platform}
                  onOpenThread={handleSelectPost}
                />
              )}
              {activeTab === 'threads' && (
                <ThreadsTab
                  filters={filters}
                  highlightedPost={selectedPost}
                  onClearHighlight={() => setSelectedPost(null)}
                />
              )}
              {activeTab === 'graphs' && <GraphsTab filters={filters} />}
              {activeTab === 'events' && <EventsTab collections={collections} filters={filters} />}
              {activeTab === 'users' && isAdmin && <UsersTab />}
              {activeTab === 'settings' && isAdmin && <SettingsTab />}
            </ErrorBoundary>
          )}
        </div>
      </main>
      <GuidedTour open={tourOpen} onNavigate={setActiveTab} onClose={() => setTourOpen(false)} />
      {passwordOpen && <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />}
    </div>
  );
}

// Réglages et fiches d'événement chargés une fois pour tous les onglets.
function App() {
  return (
    <AppDataProvider>
      <AppContent />
    </AppDataProvider>
  );
}

export default App;
