#!/bin/sh
set -e

BACKUP_DIR="/backups"
DATE=$(date +%Y%m%d_%H%M%S)
DAILY_DIR="$BACKUP_DIR/daily"
WEEKLY_DIR="$BACKUP_DIR/weekly"
MONTHLY_DIR="$BACKUP_DIR/monthly"

mkdir -p "$DAILY_DIR" "$WEEKLY_DIR" "$MONTHLY_DIR"

# Create backup
FILENAME="dutyshift_${DATE}.sql.gz"
echo "[$(date)] Starting backup: $FILENAME"
pg_dump -h "$PGHOST" -U "$PGUSER" "$PGDATABASE" | gzip > "$DAILY_DIR/$FILENAME"
echo "[$(date)] Backup completed: $FILENAME ($(du -sh $DAILY_DIR/$FILENAME | cut -f1))"

# Weekly backup (on Sundays)
if [ "$(date +%u)" = "7" ]; then
    cp "$DAILY_DIR/$FILENAME" "$WEEKLY_DIR/$FILENAME"
    echo "[$(date)] Weekly backup saved"
fi

# Monthly backup (on 1st of month)
if [ "$(date +%d)" = "01" ]; then
    cp "$DAILY_DIR/$FILENAME" "$MONTHLY_DIR/$FILENAME"
    echo "[$(date)] Monthly backup saved"
fi

# Rotation
DAILY_KEEP="${BACKUP_RETENTION_DAILY:-30}"
WEEKLY_KEEP="${BACKUP_RETENTION_WEEKLY:-12}"
MONTHLY_KEEP="${BACKUP_RETENTION_MONTHLY:-12}"

# Keep only N most recent backups
ls -t "$DAILY_DIR"/*.sql.gz 2>/dev/null | tail -n +$((DAILY_KEEP + 1)) | xargs -r rm -f
ls -t "$WEEKLY_DIR"/*.sql.gz 2>/dev/null | tail -n +$((WEEKLY_KEEP + 1)) | xargs -r rm -f
ls -t "$MONTHLY_DIR"/*.sql.gz 2>/dev/null | tail -n +$((MONTHLY_KEEP + 1)) | xargs -r rm -f

echo "[$(date)] Backup rotation completed"
