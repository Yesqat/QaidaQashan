#!/bin/sh
# Consistent online backup of the QaidaQashan SQLite database, keeping the newest N copies.
#
#   scripts/backup.sh /path/to/game.sqlite3 BACKUP_DIR [KEEP]   a database file on this machine
#   scripts/backup.sh --compose BACKUP_DIR [KEEP]               the database in the compose "app" volume
#
# The SQLite online backup API copies a consistent snapshot, including pages still in the WAL,
# while the game keeps running. Copying the file with cp is not safe. KEEP defaults to 14.
set -eu

usage() {
    echo "usage: $0 DATABASE BACKUP_DIR [KEEP] | $0 --compose BACKUP_DIR [KEEP]" >&2
    exit 2
}

[ $# -ge 2 ] || usage
source=$1
dir=$2
keep=${3:-14}
case $keep in '' | *[!0-9]* | 0) usage ;; esac

mkdir -p "$dir"
target="$dir/game-$(date -u +%Y%m%d-%H%M%S).sqlite3"
partial="$target.partial"
# A failed run leaves no partial copy behind.
trap 'rm -f "$partial"' EXIT

# The same backup, run by Python's sqlite3 module, which every image with the game has.
backup_py='import sqlite3, sys
source = sqlite3.connect(f"file:{sys.argv[1]}?mode=rw", uri=True)
target = sqlite3.connect(sys.argv[2])
source.backup(target)
assert target.execute("PRAGMA integrity_check").fetchone()[0] == "ok", "integrity check failed"
target.close()
source.close()'

if [ "$source" = "--compose" ]; then
    # The app image has no sqlite3 program. Back up inside the volume, then copy it out.
    inner=/data/.backup.sqlite3
    status=0
    docker compose exec -T app sh -c 'python -c "$1" "$DATABASE_PATH" "$2"' sh "$backup_py" "$inner" &&
        docker compose cp "app:$inner" "$partial" || status=$?
    # Remove the copy inside the volume even when copying it out failed.
    docker compose exec -T app rm -f "$inner"
    [ "$status" -eq 0 ] || exit "$status"
elif command -v sqlite3 >/dev/null 2>&1; then
    [ -f "$source" ] || { echo "no database at $source" >&2; exit 1; }
    sqlite3 "$source" ".backup '$partial'"
    [ "$(sqlite3 "$partial" 'PRAGMA integrity_check')" = ok ] || { echo "integrity check failed" >&2; exit 1; }
else
    [ -f "$source" ] || { echo "no database at $source" >&2; exit 1; }
    python3 -c "$backup_py" "$source" "$partial"
fi
mv "$partial" "$target"
echo "$target"

# Keep the newest KEEP backups. The names sort by time.
ls -1 "$dir"/game-*.sqlite3 2>/dev/null | sort -r | tail -n +"$((keep + 1))" | while read -r old; do
    rm -f "$old"
done
