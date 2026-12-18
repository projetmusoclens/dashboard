#!/bin/bash
# Sauvegarde des bases worldcup2026 et TP_MONGO_DB (instance de TP, si configurée) dans deploy/ovh/backups/.
# Seules les BACKUP_KEEP dernières sauvegardes réussies de chaque base sont gardées (7 par défaut, réglable dans .env) :
# une sauvegarde complète de worldcup2026 pèse près de 3 Go, et 14 jours de sauvegardes remplissaient le disque.
# Le compte se fait en nombre, pas en âge : après plusieurs nuits en échec, les dernières sauvegardes réussies restent.
# À lancer chaque nuit par cron :  0 3 * * * /home/ubuntu/dashboard/deploy/ovh/backup.sh >> /home/ubuntu/backup.log 2>&1
# Avec HC_BACKUP_URL dans .env, signale le début, la réussite ou l'échec à Healthchecks.io : une nuit sans
# sauvegarde réussie déclenche un e-mail.
set -euo pipefail
cd "$(dirname "$0")"
set -a; source .env; set +a
ping() { [ -n "${HC_BACKUP_URL:-}" ] && curl -fsS -m 10 --retry 3 --data-raw "${2:-}" "${HC_BACKUP_URL}$1" > /dev/null || true; }
trap 'ping /fail "Sauvegarde en échec (ligne $LINENO), voir backup.log"' ERR
ping /start
mkdir -p backups
# Bases sauvegardées : worldcup2026, et celle de l'instance de TP si elle est configurée (TP_MONGO_DB).
summary=""
for database in worldcup2026 ${TP_MONGO_DB:-}; do
  file="backups/${database}_$(date +%Y-%m-%d_%H%M).archive.gz"
  docker compose exec -T mongo mongodump --quiet -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin --db "$database" --archive --gzip > "$file"
  # Une archive presque vide signale un mongodump qui n'a rien exporté.
  # Elle est supprimée : monitor.sh ne doit pas la prendre pour une sauvegarde récente.
  [ "$(stat -c %s "$file")" -gt 1000000 ] || { echo "$(date -Is) sauvegarde trop petite, supprimée : $file"; rm -f "$file"; false; }
  # Rotation : les plus anciennes au-delà de BACKUP_KEEP sont supprimées, une fois la nouvelle sauvegarde réussie.
  ls -1t backups/"${database}"_*.archive.gz | tail -n +"$(( ${BACKUP_KEEP:-7} + 1 ))" | xargs -r rm -f --
  summary+="${summary:+, }$file ($(du -h "$file" | cut -f1))"
done
message="$(date -Is) sauvegarde : $summary, $(df -h --output=avail / | tail -1 | tr -d ' ') libres"
echo "$message"
ping "" "$message"
