# Guide utilisateur

## Navigation et filtres

La barre latérale donne accès aux onglets Vue globale, Événements, Explorer, Threads et Graphes (plus « Utilisateurs » et « Réglages » pour les administrateurs). Le bouton « Prise en main » relance à tout moment le tour guidé.

**Menu réductible.** « Réduire le menu », en haut de la barre latérale, la ramène aux seules icônes (leur nom s’affiche au survol) pour laisser la place au contenu. Le menu est réduit d’office sur les écrans de moins de 1 500 px de large ; votre choix est ensuite gardé par le navigateur.

**Titre et types d’événement.** La plateforme n’est pas réservée au football : le titre du dashboard, les listes d’annotation et les types d’événement (match, manifestation, élection, cérémonie, conférence, direct…) se règlent dans l’onglet « Réglages ».

## Compte et connexion

Chacun se connecte avec son identifiant et son mot de passe, fournis par un administrateur. « Mon mot de passe » permet de le changer ; « Se déconnecter » ferme la session (sinon valable 7 jours). Les administrateurs créent les comptes, changent les rôles, réinitialisent les mots de passe et désactivent un accès dans l’onglet « Utilisateurs ».

Les filtres en haut de page sont partagés par toutes les vues : collectes, plateforme, langue et période. Les sélections sont cumulatives. Le menu « Événements » propose une case par événement, dans l’ordre chronologique, d’après le champ `collection_context.event` des posts : cocher un événement sélectionne toutes les collectes qui s’y rattachent, sans avoir à les connaître. Plusieurs événements peuvent être cochés ; le champ de recherche filtre par nom d’événement ; aucune case cochée correspond à tous les événements. Les identifiants sont traduits en libellés d’après le titre et l’étape de la fiche de l’événement (`fra_eng_pf` → « France – Angleterre · petite finale ») ; un identifiant inconnu est affiché tel quel, et une collecte sans événement apparaît sous son propre nom. L’en-tête reste visible pendant le défilement (sauf sur téléphone). Le nombre affiché à côté d’une collecte correspond aux posts dont `collection_context.collection_name` correspond à cette collecte. Les noms sont normalisés pour ignorer les différences de casse et les espaces superflus.

## Vue globale

Les indicateurs résument les posts filtrés ; seules les plateformes présentes dans la sélection sont affichées (cartes, courbe, totaux). La courbe « Nombre de posts dans le temps » choisit automatiquement son pas (de 1 minute à 1 semaine) selon la période couverte ; les quelques posts dont la date est aberrante (ex. horodatages Bluesky de 2009) sont exclus et comptés à part.

Le camembert des langues regroupe dans « Autres » les codes non identifiés (`qme` = médias seuls, `und`, `zxx`…), les langues sous le seuil choisi (1 % par défaut) et celles au-delà du nombre maximal de parts (9 par défaut) ; les deux réglages sont en haut de la carte, et le survol de « Autres » donne le détail. Le second camembert propose trois comparaisons, nommées au-dessus du graphique (Replies, Retweets, Citations) : cliquez sur l’une d’elles ou utilisez les flèches. Le tableau « Statistiques par événement » apparaît quand la sélection contient plusieurs événements (ou aucun filtre) : une ligne par événement, avec les totaux de ses collectes.

« Top keywords détectés » compare deux sources distinctes : les hashtags extraits du texte (top 20 par nombre de posts qui les contiennent) et les mots-clés de paramètres (`matched_keywords`, ceux qui ont servi à la collecte). Un mot-clé de paramètre peut être du texte libre ou une mention, donc absent des hashtags ; un point vert signale ceux qui figurent aussi dans le top des hashtags.


## Événements

L’onglet « Événements » rassemble les fiches des événements collectés. À gauche, la liste : les événements de la sélection (collectes cochées dans le filtre, sinon tous), avec leur type, leur date, leur nombre de posts et leur résultat, puis les fiches sans posts importés (« aucun post importé »). À droite, pour l’événement choisi :
- **Déroulé** : une courbe resserrée sur l’événement, de 30 minutes avant le début à une heure après le dernier moment saisi (ou deux heures après le début). Chaque moment majeur (coup d’envoi, but, carton, prise de parole, incident, fin…) y est marqué par une ligne verticale avec son nom court et sa minute (« But 30′ ») ; les faits mineurs (coup franc, hors-jeu, corner, tir, arrêt, faute…) sont de petits traits en bas de la courbe. La liste des moments est sous la courbe, et survoler un moment met sa ligne en évidence (et affiche le nom d’un fait mineur).
- **Filtres de la courbe** : trois cases choisissent l’origine des moments affichés, **Officiels** (trait plein, ceux de la fiche), **Mes moments** et **Partagés avec moi** (pointillés). Les pastilles des types présents (But, Hors-jeu…) masquent ou affichent un type ; « Majeurs » et « Mineurs » masquent ou affichent tout un groupe d’un clic.
- **Informations** : type, étape, participants, lieu, début, résultat et résumé. La méthodologie de la collecte (collectes, mots-clés, remarques) n'est pas affichée ; les administrateurs la renseignent dans « Modifier la fiche ».

Les fiches des matchs sont pré-remplies (coups d’envoi en UTC affichés en heure locale, scores et moments repris de comptes rendus publics : **à vérifier**). Les administrateurs les complètent avec « Modifier la fiche » (ou « Créer la fiche » pour un événement qui n’en a pas). Le **type** de la fiche choisit les libellés (Équipes, Organisateurs, Candidats… ; Score, Bilan, Résultat… ; Coup d’envoi, Début, Ouverture…) et les moments proposés pour le déroulé : un match propose but, carton, VAR, mi-temps ; une manifestation propose prise de parole, temps fort, incident, intervention, annonce. Un moment déjà saisi reste proposé si l’on change de type. Les participants sont en nombre libre (jusqu’à 20). Pour un match, l’heure d’un moment est calculée d’après la minute de jeu et le coup d’envoi (à ajuster au besoin). « Fiche pré-remplie » annule les modifications enregistrées.

**Ajouter un moment sans ouvrir la fiche** : sous la courbe, « Ajouter un moment » ouvre une ligne de saisie (type, minute, heure, participant, description). Le plus simple est de cliquer directement sur la courbe à l’heure voulue : l’heure est pré-remplie et un trait vert marque l’emplacement. La corbeille de chaque moment le supprime (après confirmation).

- **Administrateurs** : « Ajouter comme » choisit entre un **moment officiel** (enregistré aussitôt dans la fiche, visible par tous) et une contribution personnelle.
- **Tout le monde** : le moment ajouté est une **contribution**, distincte des moments officiels (pointillés, avec le nom de son auteur). Elle est **privée** : personne d’autre ne la voit tant qu’elle n’est pas partagée. Le bouton de partage d’une contribution choisit les personnes qui la voient ; « Partager tous mes moments » choisit les personnes qui voient toutes vos contributions, sur tous les événements (ce partage est indépendant de celui des annotations). Seul l’auteur modifie ou partage sa contribution.
- **Ce que voient les administrateurs** : toutes les contributions partagées (avec au moins une personne), jamais les privées. Ils peuvent en supprimer une (modération) ou l’**officialiser** : elle est ajoutée aux moments officiels de la fiche et retirée des contributions.

## Réglages (administrateurs)

Les réglages valent pour toute l’équipe ; la date et l’auteur de la dernière modification sont indiqués en haut.
- **Titre du dashboard** : titre et sous-titre affichés dans le menu, l’onglet du navigateur et l’écran de connexion.
- **Listes des dimensions d’annotation** : une valeur par ligne. Pour garder une valeur enregistrée différente du libellé affiché, écrivez « valeur = Libellé » (par exemple `positive = Positive`). Une liste vidée revient à sa liste par défaut. Changer une liste ne modifie pas les annotations existantes : une valeur retirée reste lisible, marquée « (hors liste) » dans le formulaire.
- **Dimensions personnalisées** : « Ajouter une dimension » crée une dimension d’annotation qui n’existe pas encore (par exemple « Registre de langue »). On choisit son nom, sa saisie (choix unique dans une liste, choix multiples en pastilles, texte libre ou échelle de 1 à 5), ses valeurs proposées, et l’onglet où elle s’affiche : un onglet existant (Acteurs, Émotions…) ou son propre onglet. Elle apparaît ensuite sur les cartes d’annotation et dans les exports CSV (colonne `perso_<identifiant>`). Supprimer une dimension la retire du formulaire, sans effacer les valeurs déjà saisies.
- **Types d’événement** : nom, identifiant (non modifiable une fois enregistré, car il est stocké dans les fiches), libellés des participants, du résultat et du début, et moments proposés (cases à cocher). « Ajouter un type » en crée un nouveau.
- **Types de moments ajoutés** : en plus des moments prévus (but, prise de parole, incident…, et pour un match les faits mineurs : coup franc, hors-jeu, corner, tir cadré, tir non cadré, arrêt du gardien, poteau ou barre, faute, blessure, pause hydratation, temps additionnel annoncé), « Ajouter un type de moment » en crée un nouveau : un nom, par exemple Chant, et la case « Mineur » pour un fait secondaire (petit trait en bas de la courbe). Cochez-le ensuite dans les types d’événement où il doit être proposé.

Chaque section a son propre bouton « Enregistrer ».

## Explorateur

Lecteur-annotateur repris de l’ancien fichier `lecteur_X_Bluesky_annotation_responsive_v2.html`. Les onglets Tweets X / Posts Bluesky n’affichent que les plateformes présentes dans les filtres. À gauche : recherche dans la base (texte, auteur, mot-clé), tri (récents, likes, vues, reposts, réponses), type de publication, filtres d’annotation, de langue et de média, puis la liste (« Charger plus » ajoute 200 publications). Au centre : la publication complète (médias, lien externe, citation, métriques, entités), navigation par flèches ← →, « Voir les détails » (métadonnées et JSON brut), « Voir le thread » et lien vers l’original. À droite : le panneau d’annotation et vos annotations du post.

**Panneau d’annotation.** Il s’affiche toujours à côté de la publication, jamais par-dessus. Sur les écrans de moins de 1 500 px, il est fermé à l’ouverture de l’onglet : le bouton « Annoter » (au-dessus de la publication, avec le nombre de vos annotations sur le post) l’ouvre, et la liste de gauche se resserre pour laisser la place ; « Masquer l’annotation » ou la croix le referme. Le bouton « Liste » replie la liste des publications pour agrandir la publication et le panneau (cliquer de nouveau la rouvre ; le choix est gardé par le navigateur). Sur un écran étroit, la liste passe au-dessus ; sur téléphone, le panneau vient juste sous la publication. Les mêmes règles valent dans Threads.

**Dimensions d’annotation.** Le statut reste au-dessus du formulaire ; les champs sont répartis en onglets, et une pastille signale les onglets déjà renseignés :
- **Général** : pertinence, thème, mots-clés, commentaire libre ;
- **Émotions** : tonalité, émotion dominante, intensité (0 à 5), ironie ou humour ;
- **Acteurs** : les acteurs visés ou cités (catégorie, nom, posture : soutien, critique, neutre, ambivalent), plusieurs par annotation ;
- **Contenu** : type de contenu (information, opinion, humour ou mème, appel à l’action, témoignage…) et interaction ;
- **Enjeux** : enjeux de société évoqués (racisme et discriminations, politique, genre, migration…), plusieurs choix possibles ;
- **Toxicité** : formes de toxicité (insulte, discours de haine, harcèlement, désinformation…) et gravité ;
- **Médias** : types de médias, rôle du média, langue réelle du post et mélange de langues ;
- **Déroulé** : phase (avant, pendant, après l’événement, ou sans lien temporel) et rattachement à un moment de la fiche de l’événement ;
- **Dialogue** : dynamique de l’échange (accord, désaccord, montée de la polémique, détournement, question…).

Les listes proposées se règlent dans « Réglages », où l’on peut aussi ajouter ses propres dimensions : elles s’affichent dans l’onglet choisi ou dans leur propre onglet.

Un post peut recevoir plusieurs annotations, comme des commentaires. « Ajouter l’annotation » enregistre le formulaire sur le serveur sous votre compte, place l’annotation en tête de « Mes annotations sur ce tweet » et vide le formulaire. Chaque annotation est datée et propose « Modifier » (le formulaire se remplit ; « Enregistrer les modifications » ou « Annuler »), « Partager » et « Supprimer ». Rien n’est enregistré sans cliquer : un formulaire commencé est gardé si vous passez à un autre post et le retrouve en revenant. Dans la liste, le statut affiché est celui de votre annotation la plus récente, avec le nombre d’annotations quand il y en a plusieurs. « Exporter » propose le CSV de la liste (une ligne par annotation, une colonne par champ ; les acteurs, enjeux, formes de toxicité et types de médias sont séparés par « | »), le JSON enrichi, toutes vos annotations et, pour les administrateurs, celles de l’équipe (colonne « annotateur »). Les annotations faites dans un navigateur avant l’arrivée des comptes s’importent avec le bouton proposé dans le panneau d’annotation.

**Partager ses annotations** se fait de deux façons, en lecture seule (les destinataires ne peuvent pas modifier) :
- **annotation par annotation** : le bouton « Partager » d’une de vos annotations permet de cocher les personnes qui pourront la lire. La carte indique avec qui elle est partagée, et la liste affiche un repère « partagée » ;
- **tout partager** : le bouton « Tout partager » de la barre d’outils donne accès à toutes vos annotations, présentes et futures, aux personnes cochées.

Dans les deux cas, la case « Inclure mon commentaire libre » (ou « mes commentaires libres ») permet de ne pas partager le commentaire : les destinataires voient alors tous les autres champs, et la mention « Commentaire libre non partagé ». Si une même annotation est partagée des deux façons, le commentaire est visible dès qu’un des partages l’autorise. Décochez une personne pour retirer le partage. Sous le formulaire, « Partagées avec moi » affiche les annotations du post en cours qui vous sont partagées (les administrateurs voient celles de toute l’équipe). La vue « Partagés avec moi », en haut de la liste, rassemble tous les posts dont une annotation vous est partagée, avec le nom de leur auteur.


Les médias distants dépendent des URL enregistrées et de leur accessibilité depuis le navigateur. Les plateformes peuvent limiter ou faire expirer certaines URL.

## Threads

Les conversations sont reconstruites à partir des réponses collectées (`reply_to_id`). Quand le post d’origine n’a pas été collecté (un tweet officiel auquel des supporters répondent, par exemple), il apparaît comme « Post d’origine non collecté », avec un lien vers l’original : les réponses ne sont plus présentées comme leur propre parent.

À gauche, la liste se filtre avec les filtres globaux, une recherche dans les réponses, une taille minimale et l’origine (collectée ou non), et se trie par nombre de réponses, de participants, profondeur, likes ou date. À droite, la conversation s’affiche en arbre : chaque réponse sous celle à laquelle elle répond, avec un résumé (réponses, participants, profondeur, durée). Les grandes conversations s’ouvrent repliées au-delà du premier niveau ; « Tout déplier » et l’ordre chronologique ou par likes sont dans l’en-tête. Le résumé (réponses, participants, profondeur, durée) porte toujours sur toute la conversation.

**Grandes conversations.** L’arbre affiche d’abord 5 000 réponses au plus : les premiers niveaux, plus le chemin vers le post venu de l’Explorer. Un badge indique alors la part affichée (« 5.0k sur 6.6k affichées »), et « Charger N réponses de plus » apparaît sous chaque post dont des réponses manquent : un clic ajoute sa branche. Les exports **CSV** et **JSON** de l’en-tête sont générés par le serveur et contiennent **toute** la conversation, réponses non affichées comprises, avec la profondeur de chaque post ; la case « raw_json » ajoute au JSON les données brutes de chaque post (fichier beaucoup plus lourd). Depuis l’Explorer, « Voir le thread » ouvre la conversation du post, surligné avec le chemin qui le relie à la racine.

Le panneau de droite permet d’annoter les posts de la conversation, comme dans l’Explorer (mêmes champs, plusieurs annotations par post, modification, partage, annotations partagées avec vous). Le bouton « Annoter » de chaque post le choisit ; il affiche ensuite le nombre de vos annotations sur ce post. Le post venu de l’Explorer, ou à défaut le post d’origine collecté, est choisi d’office. Sur un écran de moins de 1 500 px, le panneau est fermé par défaut : « Annoter » ou le bouton de l’en-tête l’ouvrent à côté de la conversation, et « Liste » replie la liste des conversations pour gagner de la place.

## Graphes

Le graphe se charge à l’ouverture de l’onglet. **Hashtags** : un nœud est un hashtag (taille = nombre de posts qui le contiennent) ; une arête relie deux hashtags présents dans un même post (épaisseur = nombre de ces posts). **Mentions** : un nœud est un compte, auteur ou mentionné ; une arête relie un auteur à un compte qu’il a mentionné (le sens n’est pas conservé). Les comptes Bluesky sont affichés avec leur pseudo.

« Nœuds » fixe combien de nœuds charger : ce sont toujours **les plus fréquents** (jusqu’à 20 000 ; au-delà de 5 000, un avertissement rappelle que l’affichage et les dispositions deviennent lents, et une valeur hors limites est signalée). « Fréq. min. » masque les nœuds moins fréquents ; « Poids min. des arêtes » écarte les liens trop rares, ce qui allège beaucoup les grands graphes. Le résumé indique le volume affiché et le volume total pour les filtres choisis.

« Spatialisation du graphe » change la disposition sans recharger la page : ForceAtlas2 (défaut), ForceAtlas2 + anti-chevauchement, force-directed simple, Communautés (Louvain, le plus lisible pour les grands graphes), circulaire, concentrique, radial et hiérarchique (centrés sur le nœud sélectionné). Les dispositions de force se calculent en tâche de fond : le graphe se met en place sous vos yeux sans figer la page. « Paramètres avancés » donne les réglages de la disposition choisie (espacement, gravité, LinLog, influence des poids, Barnes-Hut, durée du calcul, marge, résolution de Louvain) ; « Valeurs par défaut » les rétablit. « Couleurs par communauté » colore les nœuds selon Louvain. « Plein écran » (barre d’outils, ou bouton en haut à droite du graphe) affiche le graphe seul sur tout l’écran ; Échap ou « Quitter le plein écran » pour revenir.

Cliquer un nœud ouvre son voisinage (niveaux 1 à 3) dans le panneau de droite (le bouton « Panneau » de la barre d’outils l’affiche ou le masque ; sur un écran de moins de 1 500 px, il s’ouvre par-dessus le graphe), sans sélectionner tout le sous-graphe : cochez les nœuds à conserver, ou utilisez « Tout sélectionner », « Tout désélectionner », « Voisins directs uniquement » et la recherche. ↗ explore depuis un voisin en gardant la sélection ; Maj + clic sur le graphe ajoute ou retire un nœud. « Isoler la sélection » masque le reste.

L’export porte sur les nœuds sélectionnés et les arêtes qui les relient : JSON complet (métadonnées, nœuds, arêtes, posts), CSV (trois fichiers) ou GEXF pour Gephi. JSON et CSV incluent les posts contenant au moins un nœud sélectionné, avec les filtres actifs ; `subgraph_nodes` et `subgraph_edges` relient chaque post aux nœuds et arêtes. « Exporter le graphe affiché (GEXF) » enregistre tout le graphe visible pour l’analyser dans Gephi.

**Évolution dans le temps.** Cochez « Évolution dans le temps » pour faire défiler le graphe dans le temps. Une frise apparaît en haut du graphe (elle reste visible en plein écran) : la courbe montre le nombre de posts par tranche, la zone verte la fenêtre affichée et le trait rouge sa fin. Cliquez ou glissez sur la courbe pour vous déplacer (← → au clavier), ▶ lance la lecture (vitesse ×0,5 à ×4) et ⏮ revient au début.
- **Cumulé depuis le début** : le réseau se construit au fil du temps.
- **Fenêtre glissante** (1 h à 7 jours) : seulement l’activité de la fenêtre, pratique pour voir l’effet d’un match.

Dans la fenêtre, la taille d’un nœud et l’épaisseur d’un lien dépendent de leur nombre de posts ; les nœuds inactifs sont estompés, ou masqués avec « Masquer les inactifs ». La disposition est calculée une fois sur toute la période : les nœuds gardent leur place. « Tranches » règle la finesse (automatique : environ 300 tranches sur la période, soit 3 h sur un mois ; restreindre les dates avec « Du / Au » donne des tranches plus fines). Seuls les nœuds les plus fréquents sur toute la période sont chargés : « Inclure les pics de chaque tranche » ajoute les 3 plus fréquents de chaque tranche, même rares sur l’ensemble. La date retenue est celle de publication ; les posts sans date ou aux dates aberrantes sont écartés (leur nombre est indiqué).

Le panneau du nœud indique ses posts dans la fenêtre et sa courbe d’activité. À l’export du sous-graphe, « Posts de la fenêtre seulement » limite JSON et CSV aux posts de la fenêtre affichée. « GEXF dynamique » (sous-graphe ou graphe affiché) exporte toute la période pour la frise de Gephi : chaque nœud et lien n’existe que sur ses tranches actives, avec le nombre de posts par tranche (attribut `activity` des nœuds, poids des liens).
