#!/bin/bash
# Copie les données collectées (posts, profils Bluesky, historique de collecte) d'une base vers une autre,
# par exemple les tweets des manifestations dans la base de recherche :
#   ./copy-posts.sh manif_france_2026 worldcup2026
# Seules ces trois collections sont copiées : comptes, annotations, réglages et fiches d'événement de la
# base source ne sont jamais touchés ni copiés. La base source n'est pas modifiée.
# Rien n'est écrasé : un document déjà présent dans la cible (même _id) est ignoré, on peut donc relancer
# le script pour ajouter les posts collectés depuis la dernière copie.
# L'API de la cible reconstruit post_facts d'elle-même (au plus 10 minutes après la fin de la copie).
set -euo pipefail
cd "$(dirname "$0")"
set -a; source .env; set +a
source_db="${1:?usage : ./copy-posts.sh BASE_SOURCE BASE_CIBLE}"
target_db="${2:?usage : ./copy-posts.sh BASE_SOURCE BASE_CIBLE}"
[ "$source_db" != "$target_db" ] || { echo "La source et la cible doivent être différentes."; exit 1; }

auth=(-u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin)
count() {
  docker compose exec -T mongo mongosh --quiet "${auth[@]}" "$1" --eval "db.getCollection('$2').estimatedDocumentCount()"
}

for collection in posts bluesky_profiles collection_runs; do
  before=$(count "$target_db" "$collection")
  # Le flux passe d'un mongodump à un mongorestore sans fichier intermédiaire.
  # Sans --drop, mongorestore ignore les doublons (erreurs « duplicate key », non bloquantes).
  docker compose exec -T mongo mongodump --quiet "${auth[@]}" --db "$source_db" --collection "$collection" --archive \
    | docker compose exec -T mongo mongorestore --quiet "${auth[@]}" --archive \
        --nsInclude "$source_db.$collection" --nsFrom "$source_db.$collection" --nsTo "$target_db.$collection" 2>&1 \
    | grep -v "duplicate key" || true
  after=$(count "$target_db" "$collection")
  echo "$collection : $before -> $after documents dans $target_db (+$((after - before)))"
done
