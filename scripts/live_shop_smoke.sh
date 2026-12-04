#!/usr/bin/env bash
# Read-only live HTTP smoke for Sassy Closet. GET only: no tokens, no cookies,
# no deploy, no Blob/Meta/price writes. Never prints response bodies; any
# cost/source leak is reported by field NAME only.
#
# Usage: scripts/live_shop_smoke.sh [--dry-run] [--with-privacy]
#   --dry-run       list every check; no network.
#   --with-privacy  also run scripts/post_deploy_privacy_check.sh (GET-only by default).
# Env: SHOP_HOSTS (space list, default both shop hosts), INTAKE_BASE,
#      HELD_MAS (space list; default = data/held.json heldIncomplete + neverList),
#      MIN_CATALOG (default 1), CHECK_TIMEOUT (default 20).
# Exit 0 only when every check PASSes.
# Held mãs must also 404 on /share/m/<mã> and /products/<mã>/cover.jpg.
# S06's $25 lock is its own Product JSON-LD offer (sku S06, price 25.00), not any "$25" on the page.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
DRY=0; PRIV=0
for a in "$@"; do case "$a" in --dry-run) DRY=1;; --with-privacy) PRIV=1;; *) echo "unknown arg $a" >&2; exit 2;; esac; done
SHOPS="${SHOP_HOSTS:-https://sassy-closet-shop.vercel.app https://sassycloset.vercel.app}"
# A blank or whitespace-only SHOP_HOSTS is not a host list. It used to leave SHOPS
# non-empty but word-split to zero words, so every shop check was skipped and the
# smoke could print PASS having fetched no shop page at all. Treat it as unset.
if [ -z "${SHOPS//[[:space:]]/}" ]; then
  SHOPS="https://sassy-closet-shop.vercel.app https://sassycloset.vercel.app"
fi
INTAKE="${INTAKE_BASE:-https://sassy-closet.vercel.app}"
T="${CHECK_TIMEOUT:-20}"; MIN="${MIN_CATALOG:-1}"
# Intake home is the Nhung form (has a "Taobao link" label), so only cost field names count there.
LEAK_RE='cost_cny|cost_usd|costCny|costUsd'
# Held list from the one source (data/held.json), canonicalised by scripts/held_mas.py.
HELD="$(HELD_MAS="${HELD_MAS:-}" python3 "$HERE/held_mas.py")" || { echo "FAIL  could not build held list"; exit 1; }
# Q02 is a normal mã (Boss 2026-10-12). Held -> the held loop requires 404.
# Not held -> 404 (absent, today) or 200 (a later approved listing) both PASS.
Q02_HELD=0; case " $HELD " in *" Q02 "*) Q02_HELD=1;; esac

if [ "$DRY" = 1 ]; then
  echo "DRY RUN (no network). shops=[$SHOPS] intake=$INTAKE"
  for s in $SHOPS; do
    echo "CHECK GET  $s/api/health -> 200 reading=blob, blob.readable=true, productCount>=$MIN"
    echo "CHECK GET  $s/m/S06 -> 200 shows \$25 (own JSON-LD offer, sku S06, price 25.00)"
    for m in $HELD; do
      echo "CHECK GET  $s/m/$m -> 404 (held)"
      echo "CHECK GET  $s/share/m/$m -> 404 (held)"
      echo "CHECK GET  $s/products/$m/cover.jpg -> 404 (held)"
    done
    [ "$Q02_HELD" = 1 ] || echo "CHECK GET  $s/m/Q02 -> 404 absent or 200 listed (normal mã, not held)"
  done
  echo "CHECK GET  $INTAKE/ -> 200, no cost/source field names"
  [ "$PRIV" = 1 ] && { echo "--- post_deploy_privacy_check.sh --dry-run ---"; WRITE_PROBES=0 "$HERE/post_deploy_privacy_check.sh" --dry-run; } \
    || echo "NOTE  privacy gates: run scripts/post_deploy_privacy_check.sh (or --with-privacy)"
  exit 0
fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
FAILS=0
get() { curl -s -m "$T" -o "$TMP/body" -w '%{http_code}' "$1" 2>/dev/null || echo 000; }
res() { if [ "$1" = ok ]; then echo "PASS  $2"; else echo "FAIL  $2  ($3)"; FAILS=$((FAILS+1)); fi; }
for s in $SHOPS; do
  c=$(get "$s/api/health")
  r=$(python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));print(d.get("reading"),(d.get("blob") or {}).get("readable") is True,int(d.get("productCount") or 0))' "$TMP/body" 2>/dev/null || echo "? False 0")
  read -r rd rb n <<<"$r"
  { [ "$c" = 200 ] && [ "$rd" = blob ] && [ "$rb" = True ] && [ "$n" -ge "$MIN" ]; } && res ok "$s health reading=blob, blob readable, catalog=$n" || res no "$s health" "http $c reading=$rd readable=$rb catalog=$n"
  c=$(get "$s/m/S06"); p=$(python3 "$HERE/pdp_own_offer.py" "$TMP/body" S06 2>/dev/null) || p="?"
  { [ "$c" = 200 ] && [ "$p" = "25.00" ]; } && res ok "$s /m/S06 shows \$25" || res no "$s /m/S06 \$25" "http $c, S06 own offer $p - S06 MUST BE \$25, tell Boss"
  for m in $HELD; do
    c=$(get "$s/m/$m"); [ "$c" = 404 ] && res ok "$s /m/$m 404 (held)" || res no "$s /m/$m held" "http $c - HELD MÃ VISIBLE, tell Boss"
    c=$(get "$s/share/m/$m"); [ "$c" = 404 ] && res ok "$s /share/m/$m 404 (held)" || res no "$s /share/m/$m held" "http $c - HELD SHARE CARD VISIBLE, tell Boss"
    c=$(get "$s/products/$m/cover.jpg"); [ "$c" = 404 ] && res ok "$s /products/$m/cover.jpg 404 (held)" || res no "$s /products/$m/cover.jpg held" "http $c - HELD PHOTO VISIBLE, tell Boss"
  done
  if [ "$Q02_HELD" = 0 ]; then
    c=$(get "$s/m/Q02")
    case "$c" in
      404) res ok "$s /m/Q02 404 (absent, normal mã)";;
      200) res ok "$s /m/Q02 200 (listed, normal mã)";;
      *)   res no "$s /m/Q02" "http $c - expected 404 absent or 200 listed";;
    esac
  fi
done
c=$(get "$INTAKE/"); f=$(grep -oiE "$LEAK_RE" "$TMP/body" | sort -u | tr '\n' ' ')
if [ "$c" != 200 ]; then res no "intake home" "http $c"
elif [ -n "$f" ]; then res no "intake home" "200 but LEAK fields: $f"
else res ok "intake home 200"; fi

PF=0
if [ "$PRIV" = 1 ]; then
  echo "--- post_deploy_privacy_check.sh (GET-only) ---"
  WRITE_PROBES=0 INTAKE_BASE="$INTAKE" HELD_MAS="$HELD" SHOP_BASE="${SHOPS%% *}" CHECK_TIMEOUT="$T" "$HERE/post_deploy_privacy_check.sh" || PF=1
fi
echo
if [ "$FAILS" = 0 ]; then echo "LIVE SHOP SMOKE: PASS"; else echo "LIVE SHOP SMOKE: FAIL ($FAILS fails)"; fi
[ "$PRIV" = 1 ] && { [ "$PF" = 0 ] && echo "PRIVACY CHECK: PASS" || echo "PRIVACY CHECK: FAIL"; }
[ "$FAILS" = 0 ] && [ "$PF" = 0 ]
