#!/bin/bash
# Crée (ou remet à jour) l'utilisateur MongoDB de l'instance de TP, limité à la lecture/écriture de
# TP_MONGO_DB : l'API du TP ne peut ni lire ni modifier worldcup2026. À lancer une fois, après avoir
# rempli la section TP de .env :  ./create-tp-user.sh
set -euo pipefail
cd "$(dirname "$0")"
set -a; source .env; set +a
: "${TP_MONGO_DB:?TP_MONGO_DB manquant dans .env}" "${TP_MONGO_USER:?TP_MONGO_USER manquant}" "${TP_MONGO_PASSWORD:?TP_MONGO_PASSWORD manquant}"
[ "$TP_MONGO_DB" = "worldcup2026" ] && { echo "TP_MONGO_DB ne doit pas être worldcup2026"; exit 1; }
docker compose exec -T mongo mongosh --quiet -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin <<JS
const db2 = db.getSiblingDB('$TP_MONGO_DB');
const roles = [{ role: 'readWrite', db: '$TP_MONGO_DB' }];
if (db2.getUser('$TP_MONGO_USER')) { db2.updateUser('$TP_MONGO_USER', { pwd: '$TP_MONGO_PASSWORD', roles }); print('Utilisateur $TP_MONGO_USER mis à jour (readWrite sur $TP_MONGO_DB).'); }
else { db2.createUser({ user: '$TP_MONGO_USER', pwd: '$TP_MONGO_PASSWORD', roles }); print('Utilisateur $TP_MONGO_USER créé (readWrite sur $TP_MONGO_DB).'); }
JS
