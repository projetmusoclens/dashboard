#!/bin/bash
# Crée (ou remet à jour) l'utilisateur MongoDB de l'instance de TP, limité à la lecture/écriture de
# TP_MONGO_DB : l'API du TP ne peut ni lire ni modifier worldcup2026. À lancer une fois, après avoir
# rempli la section TP de .env :  ./create-tp-user.sh
# Le mot de passe passe par une variable d'environnement, jamais dans le texte de la commande :
# il ne peut pas apparaître dans un message d'erreur.
set -euo pipefail
cd "$(dirname "$0")"
set -a; source .env; set +a
: "${TP_MONGO_DB:?TP_MONGO_DB manquant dans .env}" "${TP_MONGO_USER:?TP_MONGO_USER manquant}" "${TP_MONGO_PASSWORD:?TP_MONGO_PASSWORD manquant}"
[ "$TP_MONGO_DB" = "worldcup2026" ] && { echo "TP_MONGO_DB ne doit pas être worldcup2026"; exit 1; }

# Une seule instruction (mongosh lit l'entrée ligne par ligne).
script='(() => { const name = process.env.TP_DB, user = process.env.TP_USER, pwd = process.env.TP_PWD; const target = db.getSiblingDB(name); const roles = [{ role: "readWrite", db: name }]; if (target.getUser(user)) { target.updateUser(user, { pwd, roles }); print(`Utilisateur ${user} mis à jour (readWrite sur ${name}).`); } else { target.createUser({ user, pwd, roles }); print(`Utilisateur ${user} créé (readWrite sur ${name}).`); } })()'

docker compose exec -T -e TP_DB="$TP_MONGO_DB" -e TP_USER="$TP_MONGO_USER" -e TP_PWD="$TP_MONGO_PASSWORD" mongo \
  mongosh --quiet -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin --eval "$script"
