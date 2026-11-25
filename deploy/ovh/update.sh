#!/bin/bash
# Mise à jour de l'API après un push : récupère le code et reconstruit le conteneur api
# (et api-tp quand le profil « tp » est actif, COMPOSE_PROFILES=tp dans .env).
#   ./update.sh          les deux instances
#   ./update.sh api-tp   seulement l'instance de TP (ou ./update.sh api pour la seule instance principale)
set -euo pipefail
cd "$(dirname "$0")"
git pull --ff-only
services="$*"
if [ -z "$services" ]; then
  services="api"
  set -a; source .env; set +a
  [[ ",${COMPOSE_PROFILES:-}," == *",tp,"* ]] && services="api api-tp"
fi
# --no-deps : seuls les services nommés sont reconstruits et relancés (mongo et caddy ne bougent pas).
docker compose up -d --build --no-deps $services
docker image prune -f > /dev/null
docker compose ps
