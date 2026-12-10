# Architecture et maintenance

## Flux des données

Le client React appelle l’API Express via `/api`. En développement, Create React App proxy ces requêtes vers `localhost:5000`. Le backend utilise `server/db/data-source.js` pour sélectionner MongoDB, une base restaurée depuis une archive, ou le fallback archive chargé en mémoire.

Les routes lisent et valident les paramètres, les services normalisent les documents et calculent les agrégats. Les types frontend décrivent le contrat consommé par les composants.

## Backend

| Fichier | Responsabilité |
| --- | --- |
| `server/index.js` | Création Express, middleware, gestion d’erreurs et enregistrement des modules de routes. |
| `server/db/data-source.js` | Configuration MongoDB, connexion, choix de source et restauration/lecture d’archive. |
| `server/routes/posts.js` | Routes `/api/posts` (pagination `limit`/`skip`, tri `sort`, recherche `q`, type `kind`) et `/api/collection-runs`. |
| `server/routes/analytics.js` | Routes `/api/stats`, `/api/graph`, `/api/stats/timeline` (pas adaptatif) et `POST /api/graph/subgraph` (posts d’un sous-graphe). |
| `server/routes/conversations.js` | Routes `/api/conversations` (liste paginée, résumés en cache), `/api/conversation` (arbre d’une conversation depuis `rootId` ou `postId` : 5 000 posts affichés au plus, `pending` pour les réponses non chargées, `branch=<post_id>` pour charger une branche, `stats` sur toute la conversation) et `/api/conversation/export` (conversation entière en CSV ou JSON, envoyée par lots). |
| `server/routes/settings.js` | Réglages partagés : `GET /api/settings/public` (titre, sans connexion, pour l’écran de connexion), `GET /api/settings` (tous) et `PUT /api/settings` (administrateurs ; sections `app`, `vocabularies`, `event_types`, `custom_dimensions`, `custom_moment_kinds` fusionnées, une liste de vocabulaire vide revient à sa valeur par défaut). |
| `server/services/settings.js` | Valeurs par défaut (titre, listes des dimensions d’annotation `DEFAULT_VOCABULARIES`, types d’événement `DEFAULT_EVENT_TYPES`, `MOMENT_KINDS` et types mineurs `MINOR_MOMENT_KINDS`), validation (`cleanSettings` : dimensions personnalisées `{id, label, kind, tab, options}`, types de moments ajoutés `{id, label, minor}`, acceptés dans les types d’événement ; `moment_kinds_version` : les faits de jeu ajoutés en version 2 sont proposés au type « Match sportif » déjà enregistré tant que les types n’ont pas été réenregistrés), fusion et stockage dans la collection `settings` (document `_id: 'app'`, ou en mémoire). |
| `server/routes/eventSheets.js` | Fiches des événements de collecte : `GET /api/event-sheets` (tous), `PUT` et `DELETE /api/event-sheets/:event` (administrateurs). |
| `server/services/eventSheets.js` | Validation des fiches (`cleanSheet` : `type` d’événement, jusqu’à 20 participants, type de moment connu ou ajouté dans les réglages, identifiant court), stockage dans la collection `event_sheets` (ou en mémoire) et fusion avec les fiches pré-remplies. |
| `server/services/userMoments.js` | Contributions (moments ajoutés par chacun) : validation (`cleanUserMoment`), stockage dans la collection `user_moments` (ou en mémoire) et visibilité (`visibleUserMoments` : les siennes ; celles des autres partagées avec le lecteur, par moment `shared_with` ou par le partage global `moment_shared_with` du compte de l’auteur ; toutes les partagées, jamais les privées, pour un administrateur). Routes dans `server/routes/eventSheets.js` : `GET/POST /api/user-moments`, `PUT/DELETE /api/user-moments/:id` (auteur ; suppression aussi par un administrateur), `POST /api/user-moments/:id/promote` (administrateurs : copie dans la fiche puis retrait), `GET/PUT /api/user-moments/shares`. |
| `server/data/eventSheets.js` | Fiches pré-remplies d’après le document de contexte des collectes (type, tour, coup d’envoi UTC, collectes, mots-clés, anomalies) et comptes rendus des matchs (`MATCH_REPORTS` : score, lieu, moments). |
| `server/services/conversationTree.js` | Arbre léger d’une conversation (sur `post_facts`), sélection affichée et branches en attente, résumé, `raw_json` allégé pour l’affichage, lignes CSV. |
| `server/routes/accounts.js` | Connexion, compte courant, gestion des utilisateurs (admin), annuaire, annotations (`/api/annotations`, import, export), partage (`/api/annotations/shares`) et détail par post (`/api/annotations/post` : mes annotations et celles qui me sont partagées). |
| `server/services/conversations.js` | Rattachement des réponses à leur racine (collectée ou manquante) et résumés de conversations. |
| `server/services/blueskyProfiles.js` | Noms, pseudos et avatars des comptes Bluesky (API publique de Bluesky, cache mémoire et collection `bluesky_profiles`, 7 jours). |
| `server/services/accounts.js` | Validation des annotations (`cleanAnnotation` : champs texte `ANNOTATION_TEXT_FIELDS`, listes `ANNOTATION_LIST_FIELDS`, `actors`, `intensity`, `mixed_languages`, `moment_time`, `custom`), hachage scrypt, jetons signés HMAC, validation, stockage MongoDB ou mémoire, création du premier admin. |
| `server/middleware/auth.js` | Vérification du jeton de session, rôle admin et limitation des échecs de connexion. |
| `server/routes/collections.js` | Route `/api/collections` : collectes avec leur volume, leur événement (`collection_context.event`) et leur date de début (`started_at`), agrégées côté Mongo ou regroupées depuis l’archive. |
| `server/services/normalization.js` | Forme canonique des posts, du contexte de collecte, des dates et des médias. |
| `server/services/collections.js` | Identité, regroupement et expressions Mongo des collectes. |
| `server/services/query.js` | Filtres de l’API sur `post_facts` (`buildFactsMatch`, dont recherche `q` et type `kind`), clé de cache stable (`pickFilters`) et équivalent pour les posts chargés en mémoire (`matchesPostQuery`). |
| `server/services/facts.js` | Collection allégée `post_facts` : une entrée par post (`factOf`), nœuds du graphe (`factEntities`), index, état et reconstruction. |
| `server/services/factsManager.js` | Tient `post_facts` à jour (démarrage, puis toutes les 5 minutes) et précharge les vues principales après chaque reconstruction. |
| `server/services/factsGraph.js` | Graphes (statiques et dynamiques) calculés en deux temps sur `post_facts`. |
| `server/services/responseCache.js` | Cache des réponses coûteuses, vidé à chaque reconstruction de `post_facts`. |
| `server/services/analytics.js` | Calcul des threads, statistiques locales, graphes, sous-graphes et série temporelle depuis une liste de posts. |
| `server/services/analytics.test.js` | Tests Node : types de posts, hashtags Unicode, sous-graphes, série temporelle, pagination. |
| `server/services/collections.test.js` | Tests Node intégrés pour collectes, filtres, médias et poids de graphe. |

### Identité des collectes

Une collecte est identifiée par le nom nettoyé de `collection_context.collection_name`. Les espaces répétitifs et la casse ne créent pas de catégories supplémentaires. `event`, `platform` et `started_at` restent des métadonnées de contexte, pas des clés de duplication ; les mots-clés et champs batch ne servent jamais à inventer une collecte. Un contexte absent est présenté comme « Collecte inconnue ».

La clé est dérivée des données : il n’existe pas de liste codée en dur ni de limite arbitraire sur le nombre de collectes. Les routes de liste, statistiques, posts, threads, graphes et timeline doivent garder la même identité et le même filtre.

## Frontend

| Fichier | Responsabilité |
| --- | --- |
| `src/index.tsx` | Point de montage React et styles globaux. |
| `src/App.tsx` | Navigation (menu réductible), titre tiré des réglages, filtres, statistiques de la vue globale et thème ; chaque autre onglet charge ses propres données à l’ouverture. |
| `src/config.tsx` | Titre par défaut, onglets et limites des graphes. |
| `src/components/AppData.tsx` | Contexte `AppDataProvider` : réglages et fiches d’événement chargés une fois (`useAppData`, `useSettings`, `useEventTitles`) et aides `vocabulary`, `labelOf`, `eventTypeOf`. |
| `src/components/EventsTab.tsx` | Onglet Événements : liste des événements (sélection et fiches sans posts), déroulé, informations et modification des fiches. |
| `src/components/SettingsTab.tsx` | Onglet Réglages (administrateurs) : titre, listes des dimensions d’annotation, types d’événement. |
| `src/components/AnnotationFields.tsx` | Onglets du formulaire d’annotation (`ANNOTATION_TABS`, et `annotationTabs` avec les dimensions personnalisées), listes, choix multiples, acteurs, échelle d’intensité, moments, et résumé d’une annotation (`annotationDetails`). |
| `src/utils/layout.ts` | Seuil des grands écrans (`WIDE_SCREEN` = 1 500 px) et `usePersistentFlag` (préférence gardée dans le navigateur) pour le menu, les panneaux et les listes repliables. |
| `src/components/ErrorBoundary.tsx` | Message d’erreur à la place d’une page blanche si un onglet plante. |
| `src/App.css` et `src/index.css` | Mise en page et styles globaux. |
| `src/components/ChartFrame.tsx` | Cadre des graphiques : plein écran (filtres de l’en-tête repris dans le cadre) et fenêtre séparée. La fenêtre séparée est le dashboard rouvert en vue seule (`?solo=<graphique>&state=<onglet, filtres, thème, réglages>`) : `App` n’y affiche que les filtres et ce graphique (`SoloPortal`), reliée à la page d’origine par `src/utils/sync.ts`. `ChartBox` remplace `ResponsiveContainer` : il mesure sa zone à l’image suivante et donne la taille au graphique, qui occupe la hauteur disponible une fois agrandi. |
| `src/utils/sync.ts` | Fenêtres reliées : `useSyncedState(clé, valeur)` partage une valeur entre la page et les copies qu’elle a ouvertes (BroadcastChannel, groupe passé dans l’adresse de la copie) ; `broadcast` / `useBroadcast` pour les signaux ponctuels (fiche enregistrée, moments modifiés, réglages). La langue passe par le stockage du navigateur. |
| `src/components/TimeZoom.tsx` | Zoom des courbes de temps (glisser pour zoomer, boutons zoom / période / vue entière), partagé entre fenêtres reliées. |
| `src/i18n/` | Langue de l’interface (FR / EN) : `t('texte français', { variables })`, `tn` pour l’accord, formats de date et de nombre de la langue courante, bouton `LanguageSwitch`. Le dictionnaire `en.ts` est indexé par le texte français ; `i18n.test.ts` vérifie que chaque texte du code a sa traduction. |
| `src/components/OverviewTab.tsx` | Indicateurs et graphiques de synthèse (le déroulé des événements est passé dans l’onglet Événements). |
| `src/components/ExplorerTab.tsx` | Lecteur-annotateur : liste filtrable et repliable, lecture, détails, panneau d’annotation, annotations multiples par post, partage et exports (une colonne CSV par champ d’annotation). |
| `src/components/GraphsTab.tsx` | Rendu Sigma, spatialisation, voisinage, sélection, graphe dynamique et export de sous-graphe. |
| `src/components/GraphTimeBar.tsx` | Frise du graphe dynamique (volume par tranche, fenêtre, lecture) et courbe d’activité d’un nœud. |
| `src/components/DashboardFilters.tsx` | Contrôles partagés de collectes (choix multiple, `collectionId=a,b`), plateforme, langue et période. |
| `src/components/AnnotationPanel.tsx` | Panneau d’annotation commun à l’Explorer et à Threads (formulaire en onglets, moments proposés d’après la fiche de l’événement du post, mes annotations du post, annotations partagées) et hooks `useMyAnnotations`, `useDirectory`. |
| `src/components/ThreadsTab.tsx` | Liste des conversations, lecture en arbre, annotation des posts et export d’une conversation. |
| `src/components/AuthGate.tsx` | Écran de connexion et contexte de l’utilisateur connecté (`useAuth`). |
| `src/components/UsersTab.tsx` | Gestion des comptes (administrateurs). |
| `src/components/ChangePasswordDialog.tsx` | Changement de son mot de passe. |
| `src/components/GuidedTour.tsx` | Tour guidé relançable et navigation entre les vues. |
| `src/components/KpiCard.tsx` | Carte réutilisable d’indicateur. |
| `src/services/api.ts` | Appels HTTP : toutes les fonctions sont dans l’objet `api` (jeton de session ajouté, 401 renvoyant à la connexion). |
| `src/types/index.ts` | Modèles métier partagés (`Post`, `DashboardData`…). |
| `src/types/api.ts` | Formats des requêtes et réponses de l’API. |
| `src/data/dashboardData.ts` | Données vides, construction des données de la vue globale depuis `/api/stats`, libellés de langues et couleurs. |
| `src/utils/format.ts` | Formatage partagé des nombres et valeurs. |
| `src/utils/languages.ts` | Libellés de langues et regroupement « Autres ». |
| `src/utils/postRecord.ts` | Vue lecteur d’un post (raw_json X / Bluesky). |
| `src/utils/annotations.ts` | Modèle d’annotation (`Annotation`, `defaultAnnotation`, `ANNOTATION_FIELDS`, `isFilled`) et ancien stockage local de l’Explorer. |
| `src/utils/graphLayouts.ts` | Spatialisations (graphology : ForceAtlas2, force, Noverlap, Louvain/circlepack) et dispositions géométriques. |
| `src/utils/subgraphExport.ts` | Sous-graphe induit et exports JSON / CSV / GEXF (statique ou dynamique). |
| `src/components/EventSheets.tsx` | Briques des fiches d’événement : `EventTimeline` (courbe resserrée via `/api/stats/timeline` avec `startTime` / `endTime`, moments officiels en trait plein et contributions en pointillés, faits mineurs en petits traits, libellés étagés sur 4 lignes au plus ; filtres par origine et par type ; ajout d’un moment par bouton ou clic sur la courbe, partage, suppression et officialisation), `momentMeta` (libellé, libellé court, couleur et niveau d’un type de moment connu ou ajouté), `EventDetails`, `EventSheetEditor` (libellés et moments selon le type) et `MOMENT_KINDS`. |
| `src/utils/events.ts` | Événements de collecte : libellés lisibles (titre et étape de la fiche, sinon dérivés de l’identifiant), regroupement des collectes par événement, libellé d’une sélection, nom d’affichage et période réelle d’une collecte. |
| `src/utils/graphTime.ts` | Fenêtres de temps du graphe dynamique : sommes sur une fenêtre, bornes, tailles proposées. |
| `src/utils/download.ts` | Téléchargements et CSV côté navigateur. |
| `src/App.test.tsx` et `src/setupTests.ts` | Test de rendu et configuration Testing Library. |

## Données et fichiers de projet

- `docker-compose.yml` : configuration du service MongoDB local.
- `public/` : document HTML de montage et ressources publiques servies telles quelles.
- `build/` : sortie générée par `npm run build`; ne pas modifier directement.
- `package.json` : scripts npm, dépendances frontend/backend et proxy CRA.
- `tsconfig.json` : options de compilation TypeScript du frontend.
- `mongorestore_help.txt` : aide historique fournie pour les outils de restauration.

## Ajouter une route ou une métrique

Placez le traitement HTTP dans le module `server/routes` concerné. Gardez les conversions de schéma dans `normalization.js` et les calculs purs réutilisables dans `services/analytics.js`; adaptez en parallèle les chemins Mongo (sur `post_facts`) et archive, puis ajoutez un test `node:test` couvrant les deux modes quand ils divergent. Un champ nouveau nécessaire à un calcul s’ajoute dans `factOf` ; augmentez alors `FACTS_VERSION` pour que `post_facts` soit reconstruit au prochain démarrage.

Ajoutez toute nouvelle variable backend à `server/.env.example` et au tableau du README. N’ajoutez aucun identifiant réel au dépôt. Après une modification : `npm run test:server`, les tests React et `npm run build`.
## Gros volumes : `post_facts` et cache

Les posts (`posts`) gardent leurs données brutes (`raw_json`) : avec 3,8 millions de posts, la collection pèse 13 Go, bien plus que le cache de MongoDB. Les statistiques, la courbe, la liste des collectes, les graphes, le tri de l’Explorer et les conversations lisent donc une collection allégée, `post_facts` : une entrée par post (même `_id`), sans `raw_json`, avec les champs déjà normalisés (`collection_key`, `event`, `date`, `platform`, `lang`, `author_handle`, `text`, `keywords`, `hashtags`, `mentions`, `author_node`, `emojis`, `has_link`, `is_reply`, `is_retweet`, `is_quote`, `reply_to_id`, compteurs d’engagement). Pour 3,8 millions de posts : 0,9 Go sur disque, 1,1 Go d’index, construite en 7 minutes environ.

- **Mise à jour** : au démarrage puis toutes les 5 minutes, `factsManager` compare `post_facts` aux posts (nombre de documents, `FACTS_VERSION` dans `facts_meta`). S’ils diffèrent, par exemple après un import, et que le nombre de posts n’a pas bougé depuis la vérification précédente (pour ne pas reconstruire au milieu d’un import ; au démarrage, c’est immédiat), la collection est reconstruite dans `post_facts_build` puis remplace l’ancienne d’un coup : l’ancienne version reste servie pendant le calcul. Les index de `post_facts` (`FACT_INDEXES`) sont synchronisés au démarrage, sans reconstruction.
- **Première construction** : tant que `post_facts` n’existe pas, les routes répondent `503` avec `preparing: true` ; le frontend réessaie toutes les 10 secondes.
- **Filtres** : `buildFactsMatch` ne produit que des conditions indexables (pas de `$expr`). Les index de tri de l’Explorer (`sort_likes`, `sort_date`…) contiennent plateforme, champ trié, `_id` et collecte : la page de 200 posts se lit dans l’index, puis seuls ces posts sont chargés depuis `posts`. Une recherche de texte essaie l’index 1,5 s puis lit le corpus dans l’ordre (environ 8 s au pire sur 3,8 millions de posts).
- **Cache** : statistiques, courbe, collectes, graphes et résumés de conversations sont gardés en mémoire (`responseCache`, 80 entrées) jusqu’à la prochaine reconstruction. Les clés ne dépendent pas de l’ordre des collectes cochées. Après chaque reconstruction sont préchargés : la liste des collectes, la Vue globale et la courbe (sans filtre, par plateforme et pour chaque événement), le graphe des hashtags par défaut et la première page de Threads.
- **Hashtags** : les statistiques comptent les posts qui contiennent un hashtag (comme la taille des nœuds du graphe), et non plus ses occurrences.

Temps mesurés sur 3,8 millions de posts (machine locale) : vues préchargées < 0,01 s ; Vue globale d’une sélection non préchargée 2 à 10 s la première fois ; Explorer 0,01 à 0,4 s ; Threads 0,1 s par page (20 s pour le premier calcul sans filtre) ; graphe 10 à 20 s la première fois, puis instantané.

## Index MongoDB

Au démarrage, l’API crée si besoin les index `posts.post_id`, `posts.reply_to_id`, `users.username` (unique), `annotations.{user_id, platform, post_id}` et `annotations.{platform, post_id}` (l’ancien index unique `user_post_unique` est supprimé : une personne peut annoter plusieurs fois un même post). Un index déjà présent sur les mêmes champs est réutilisé. `createIndex` est sans effet quand l’index existe : un déploiement les crée donc sur Atlas sans manipulation. Si l’utilisateur Atlas n’a pas les droits d’écriture, un avertissement est journalisé et l’API continue (conversations plus lentes).

## Graphes

`GET /api/graph` renvoie les `maxNodes` nœuds les plus fréquents (20 000 au plus ; l’onglet Graphes prévient au-delà de 5 000) et les arêtes d’un poids au moins `minEdgeWeight` entre eux. Sur MongoDB, le calcul se fait en deux temps sur `post_facts` (`factsGraph.js`) : une agrégation compte les nœuds et garde les plus fréquents, puis seules les entrées contenant l’un d’eux sont lues pour compter les arêtes entre eux. `total_nodes` donne le nombre total de nœuds ; `total_links` vaut `null` (compter toutes les paires d’un gros corpus coûterait trop cher). En mode archive, `createGraphBuilder` fait le même calcul en mémoire. Les réponses de l’API sont compressées (gzip). Le rendu utilise Sigma.js (WebGL) sur un graphe graphology ; ForceAtlas2 et Noverlap tournent dans un web worker, la force simple image par image, les autres dispositions sont calculées puis animées. Dans le graphe des mentions, les comptes Bluesky sont identifiés par leur DID (auteurs et facets de mention) et étiquetés avec leur pseudo.

Avec `temporal=1`, chaque nœud et arête reçoit (`buildFactsTemporalGraph`, ou `createTemporalGraphBuilder` en mode archive) une série creuse `series: [[tranche, posts], …]`, et la réponse un objet `time` (`start`, `bucket_minutes`, `buckets`, `volume` par tranche, `excluded`). La date est celle de la courbe (timestamp, puis createdAt, puis collected_at) et les dates aberrantes sont écartées avec la même règle (`coreTimeBounds`). La tranche vient de `bucketMinutes` ou est choisie pour donner au plus 300 tranches ; `peaks=k` ajoute les k nœuds les plus fréquents de chaque tranche. Le navigateur parcourt ensuite le temps sans nouvelle requête : l’activité de la fenêtre est calculée dans un effet et appliquée par les reducers Sigma, la disposition restant celle de toute la période. Pour 2 000 hashtags (29 000 arêtes) sur un mois, la réponse pèse environ 2,5 Mo, 250 Ko compressés. `startTime` / `endTime` (ISO) filtrent les posts à la seconde près, notamment pour l’export des posts d’un sous-graphe limité à la fenêtre.

## Annotations : plusieurs par post, partage

Chaque annotation est un document de `annotations` avec son identifiant, `created_at` et `updated_at` : `POST /api/annotations` en ajoute une, `PUT` et `DELETE /api/annotations/:id` la modifient ou la suppriment (seulement par son auteur). Le statut affiché dans la liste de l’Explorer est celui de l’annotation la plus récente.

Le partage complet est stocké sur le compte du propriétaire (`users.shared_with`, `users.share_notes`) ; le partage annotation par annotation sur l’annotation elle-même (`annotations.shared_with`, `annotations.share_notes`, route `PUT /api/annotations/:id/share`). Quand `share_notes` vaut `false`, le commentaire libre est retiré de la réponse (`note_hidden: true`). Dans les deux cas, les destinataires lisent sans modifier, et la liste des destinataires n’est renvoyée qu’à l’auteur. `GET /api/annotations/shared-with-me` liste les posts dont une annotation est visible par l’utilisateur ; `/api/posts?ids=…` charge ces posts.

**Champs.** Une annotation contient : `status`, `relevance`, `theme`, `tone`, `emotion`, `intensity` (0 à 5), `irony`, `content_type`, `interaction`, `actors` (`[{category, name, stance}]`, 20 au plus), `issues`, `toxicity`, `toxicity_level`, `media_types`, `media_role`, `lang_actual`, `mixed_languages`, `phase`, `moment_time` (ISO, un moment de la fiche), `dialogue`, `keywords`, `note`, et `custom` : les valeurs des dimensions personnalisées par identifiant (texte, liste de textes ou niveau 1–5, valeurs vides absentes ; colonnes `perso_<identifiant>` du CSV, y compris pour une dimension retirée des réglages qui a encore des valeurs). Les valeurs sont enregistrées en texte : modifier une liste dans les réglages ne change pas les annotations existantes, et une valeur absente de la liste s’affiche « (hors liste) ». Une dimension simple s’ajoute sans code depuis les réglages. Pour ajouter une dimension intégrée (widget particulier) : le champ dans `cleanAnnotation` (serveur), dans `Annotation`, `defaultAnnotation` et `ANNOTATION_FIELDS` (`src/utils/annotations.ts`), dans `ANNOTATION_TABS` et `annotationDetails` (`AnnotationFields.tsx`), sa liste dans `DEFAULT_VOCABULARIES` si besoin, et sa colonne dans l’export CSV de l’Explorer.

## Mise en page : menu, panneaux et listes

Sous `WIDE_SCREEN` (1 500 px), le menu de gauche est réduit aux icônes par défaut et les panneaux de droite sont fermés à l’ouverture de l’onglet (`usePanelFlag`). Le panneau d’annotation de l’Explorer et de Threads reste toujours dans la grille, à côté du contenu : sous 1 500 px puis 1 200 px, la liste et le panneau se resserrent ; entre 761 et 1 000 px, la liste passe au-dessus ; sur téléphone, tout s’empile et la publication ou la conversation a une hauteur limitée pour que le panneau la suive. Classes : `panel-open` / `panel-closed` et `list-open` / `list-closed` (bouton « Liste »). Seul le panneau du nœud de Graphes s’ouvre encore en tiroir par-dessus le graphe sous 1 500 px. Préférences dans `localStorage` : `heimdall-sidebar-collapsed`, `heimdall-panel-*`, `heimdall-list-explorer`, `heimdall-list-threads`.
