#!/usr/bin/env bash
set -euo pipefail
cd /home/ceahu/projects/notes-app
backup_dir=${1:?Pass the backup directory printed by migrate-wsl.sh}
cmp -s .env "$backup_dir/lab1.env"
current_volume=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' notes-app-db-1)
test "$current_volume" = "$(cat "$backup_dir/volume-name.txt")"
fingerprint=$(docker compose exec -T db sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT md5(coalesce(string_agg(row_to_json(t)::text, chr(10) ORDER BY id), chr(32))) FROM users t; SELECT md5(coalesce(string_agg(row_to_json(t)::text, chr(10) ORDER BY id), chr(32))) FROM notes t;"')
test "$fingerprint" = "$(cat "$backup_dir/data-fingerprint.txt")"
test "$(docker compose exec -T api whoami)" = 'node'
test "$(docker inspect --format '{{len .HostConfig.PortBindings}}' notes-app-api-1)" = 0
test "$(docker inspect --format '{{len .HostConfig.PortBindings}}' notes-app-db-1)" = 0
printf 'Preserved: .env, original database volume, all user and note rows. API user: node; DB/API ports are private.\n'
docker compose ps
node scripts/docker-smoke.cjs
