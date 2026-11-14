#!/usr/bin/env bash
set -euo pipefail
source_dir='/mnt/f/NestJS projects/lab2'
target_dir='/home/ceahu/projects/notes-app'
cd "$target_dir"
test "$(realpath .)" = "$target_dir"
test -z "$(git status --porcelain)" || { echo 'Target has changes; stopping to preserve them.'; exit 1; }
git show-ref --verify --quiet refs/heads/lab2-injections-v1 && { echo 'Migration branch already exists; inspect before retry.'; exit 1; }
backup_dir="/home/ceahu/projects/.lab2-backups/$(date +%Y%m%d-%H%M%S)"
mkdir -p -m 700 "$backup_dir"
cp -p .env "$backup_dir/lab1.env"
git archive HEAD > "$backup_dir/lab1-source.tar"
docker compose up -d db
ready=0
for attempt in $(seq 1 30); do
  if docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
test "$ready" = 1 || { echo 'Database not ready; stopping before code changes.'; exit 1; }
docker compose exec -T db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$backup_dir/database.dump"
chmod 600 "$backup_dir"/*
docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' notes-app-db-1 > "$backup_dir/volume-name.txt"
docker compose exec -T db sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT md5(coalesce(string_agg(row_to_json(t)::text, chr(10) ORDER BY id), chr(32))) FROM users t; SELECT md5(coalesce(string_agg(row_to_json(t)::text, chr(10) ORDER BY id), chr(32))) FROM notes t;"' > "$backup_dir/data-fingerprint.txt"
git fetch "$source_dir" main:refs/heads/import/lab2-windows
git switch -c lab2-injections-v1
# Copy tracked files; keep the Ubuntu repository, .env and database volume.
git -C "$source_dir" ls-files -z | tar -C "$source_dir" --null -T - -cf - | tar -C "$target_dir" -xf -
if test -f "$source_dir/docs/REPORT copy.md"; then
  cp -n "$source_dir/docs/REPORT copy.md" "$target_dir/docs/REPORT copy.md"
fi
printf 'Migration directory: %s\nBackup directory: %s\n' "$target_dir" "$backup_dir"
git status --short
