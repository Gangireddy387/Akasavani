# Postgres backup & restore

Phase 0 disaster-recovery baseline for Akasavani. Uses `pg_dump` / `pg_restore` against the database configured in `backend/.env`.

## Prerequisites

- PostgreSQL client tools on `PATH` (`pg_dump`, `pg_restore`, `psql`)
- Working `backend/.env` with `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`

## Backup

### Windows (PowerShell)

```powershell
cd backend
..\docs\ops\scripts\backup-db.ps1
```

Optional:

```powershell
..\docs\ops\scripts\backup-db.ps1 -OutDir "D:\backups\akasavani"
```

### Linux / macOS

```bash
cd backend
bash ../docs/ops/scripts/backup-db.sh
```

Backups land in `backups/` at the repo root by default as:

`akasavani-YYYYMMDD-HHMMSS.dump` (custom format `-Fc`)

## Restore

**Warning:** restore overwrites objects in the target database. Prefer restoring into a fresh DB name first.

### Windows

```powershell
cd backend
..\docs\ops\scripts\restore-db.ps1 -DumpPath "..\backups\akasavani-20261218-113000.dump"
```

### Linux / macOS

```bash
cd backend
bash ../docs/ops/scripts/restore-db.sh ../backups/akasavani-20261218-113000.dump
```

After restore:

```bash
cd backend
npm run migrate   # apply any newer migrations
```

## Retention (recommended)

| Environment | Keep |
|-------------|------|
| Local/dev | Last 7 dumps |
| Staging | 14 daily |
| Production | 7 daily + 4 weekly off-host |

Store production dumps **off the API host** (object storage or another machine).

## Verification checklist

1. `pg_dump` exit code 0 and file size > 0  
2. Restore into a scratch database  
3. `SELECT COUNT(*) FROM users;` and `SELECT COUNT(*) FROM posts;` match expectations  
4. `npm run migrate` is idempotent  
5. `/api/health` returns DB up  

## What this does not cover yet

- Continuous WAL archiving / PITR  
- Automated scheduled jobs (cron/Task Scheduler — wire after first manual success)  
- Encrypted dumps at rest (encrypt in your backup store)
