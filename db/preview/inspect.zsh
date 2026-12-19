#!/bin/zsh -f
# Run interactively from the repository root. No password in files, arguments or environment.
emulate -L zsh
set -eu
umask 077
[[ -t 0 && -t 1 ]] || { print 'Interactive terminal required'; exit 1; }
git check-ignore -q tmp/neon-inspection.txt
mkdir -p tmp
report=$(mktemp tmp/neon-inspection.XXXXXXXX)
trap 'unlink "$report" 2>/dev/null || true' EXIT
read -rs 'endpoint?Direct Singapore hostname only (hidden): '
print
[[ $endpoint =~ '^ep-[a-z0-9-]+([.][a-z0-9-]+)*[.]ap-southeast-1[.]aws[.]neon[.]tech$' && $endpoint != *-pooler.* ]] ||
  { print 'Expected a direct Neon Singapore hostname'; exit 1; }
[[ -r /etc/ssl/cert.pem && -s /etc/ssl/cert.pem ]] || { print 'TLS CA bundle missing'; exit 1; }
# psql prompts on /dev/tty. Capture stderr in memory only, never echo driver output.
if diagnostic=$(env -i HOME="$HOME" PGHOST="$endpoint" PGPORT=5432 PGDATABASE=travelfit_preview PGUSER=neondb_owner \
    PGSSLMODE=verify-full PGSSLROOTCERT=/etc/ssl/cert.pem PGGSSENCMODE=disable PGCONNECT_TIMEOUT=30 \
    /Applications/Postgres.app/Contents/Versions/17/bin/psql -X -W -v ON_ERROR_STOP=1 -v VERBOSITY=verbose \
    -f db/preview/inspect.sql 2>&1 >"$report"); then
  print 'Client TLS verify-full passed' >>"$report"
  mv -f "$report" tmp/neon-inspection.txt
  trap - EXIT
  print 'Inspection complete. Private report saved.'
else
  rc=$?
  case "$diagnostic" in
    *'could not translate host name'*|*'could not resolve'*) reason='DNS resolution failed before TLS. Check direct host and local DNS/VPN.' ;;
    *'does not match host name'*) reason='TLS hostname mismatch' ;;
    *'certificate'*|*'SSL error'*) reason='TLS or CA verification failed' ;;
    *'statement timeout'*) reason='SQL statement timeout (5s)' ;;
    *'timeout'*|*'timed out'*) reason='Connection timeout (30s). Check network or compute wake.' ;;
    *'password authentication failed'*|*'no password supplied'*) reason='Authentication failed' ;;
    *'Unexpected inspection target'*) reason='Database, role or read-only guard rejected session' ;;
    *'connection refused'*) reason='Connection refused' ;;
    *) reason="psql failed (exit $rc)" ;;
  esac
  if [[ $diagnostic =~ 'inspect.sql:([0-9]+):' ]]; then
    reason+=" at SQL line $match[1]"
  fi
  if [[ $diagnostic =~ '(ERROR|FATAL): +([0-9A-Z]{5}):' ]]; then
    reason+=" SQLSTATE $match[2]"
  fi
  unset diagnostic
  print -r -- "$reason. No new report saved."
  exit 1
fi
