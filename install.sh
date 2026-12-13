#!/usr/bin/env bash
# Pocket Agent installer.
#
#   curl -fsSL https://raw.githubusercontent.com/sohangujari/pocket-agent/main/install.sh | bash
#
# or, from a clone:  ./install.sh
#
# Clones (or updates) the repo, writes .env with fresh secrets, asks for a model
# provider, then builds and starts the Docker stack. Safe to re-run: existing
# secrets are never replaced (MASTER_KEY encrypts your saved keys).
#
# Options:  --yes        accept defaults, ask nothing
#           --no-start   configure only, don't run docker compose
# Env:      POCKET_DIR   install location (default ~/pocket-agent)
#           POCKET_REPO  git URL to clone

set -euo pipefail

REPO="${POCKET_REPO:-https://github.com/sohangujari/pocket-agent.git}"
DIR="${POCKET_DIR:-$HOME/pocket-agent}"
ASSUME_YES=0
START=1
for arg in "$@"; do
  case "$arg" in
    --yes | -y) ASSUME_YES=1 ;;
    --no-start) START=0 ;;
    -h | --help) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

# ---- output ---------------------------------------------------------------
if [ -t 1 ]; then B=$'\033[1m'; D=$'\033[2m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; I=$'\033[38;5;105m'; N=$'\033[0m'
else B=""; D=""; G=""; Y=""; R=""; I=""; N=""; fi
step() { printf '\n%s▸ %s%s\n' "$I$B" "$1" "$N"; }
ok() { printf '  %s✓%s %s\n' "$G" "$N" "$1"; }
warn() { printf '  %s!%s %s\n' "$Y" "$N" "$1"; }
die() { printf '\n%s✗ %s%s\n' "$R" "$1" "$N" >&2; exit 1; }

# Prompts read from the terminal even when this script arrives through a pipe.
if [ "$ASSUME_YES" = 0 ] && [ -t 0 ]; then TTY=/dev/stdin
elif [ "$ASSUME_YES" = 0 ] && { : </dev/tty; } 2>/dev/null; then TTY=/dev/tty
else TTY=""; ASSUME_YES=1; fi

ask() { # ask "Question" default -> echoes answer
  local reply=""
  if [ -n "$TTY" ]; then printf '  %s %s[%s]%s ' "$1" "$D" "$2" "$N" >&2; read -r reply <"$TTY" || true; fi
  printf '%s' "${reply:-$2}"
}
ask_secret() { # hidden input, may be empty
  local reply=""
  if [ -n "$TTY" ]; then printf '  %s ' "$1" >&2; read -rs reply <"$TTY" || true; printf '\n' >&2; fi
  printf '%s' "$reply"
}

# ---- .env helpers ---------------------------------------------------------
env_get() { { grep -E "^$1=" .env 2>/dev/null || true; } | head -1 | cut -d= -f2- | sed 's/[[:space:]]*#.*$//; s/[[:space:]]*$//'; }
env_set() { # replace KEY=... (or append), value passed via env to avoid escaping bugs
  K="$1" V="$2" awk 'BEGIN { k = ENVIRON["K"]; v = ENVIRON["V"] }
    index($0, k "=") == 1 { print k "=" v; done = 1; next } { print }
    END { if (!done) print k "=" v }' .env >.env.tmp
  cat .env.tmp >.env && rm -f .env.tmp # overwrite in place: keeps the 600 mode
}
secret() { openssl rand -hex 32; }

cat <<EOF

${I}${B}  Pocket Agent${N}
${D}  A personal agent that keeps working after you close the tab.${N}
EOF

# ---- 1. requirements ------------------------------------------------------
step "Checking requirements"
command -v git >/dev/null || die "git is required: https://git-scm.com/downloads"
command -v openssl >/dev/null || die "openssl is required."
if [ "$START" = 1 ]; then
  command -v docker >/dev/null || die "Docker is required: https://docs.docker.com/get-docker/"
  docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is required (docker compose)."
  docker info >/dev/null 2>&1 || die "Docker is installed but not running. Start Docker Desktop and re-run."
fi
ok "git, openssl$([ "$START" = 1 ] && printf ', docker')"

# ---- 2. code --------------------------------------------------------------
step "Getting the code"
if [ -f docker-compose.yml ] && [ -d apps/web ]; then
  DIR="$(pwd)"
  ok "Using this checkout: $DIR"
elif [ -d "$DIR/.git" ]; then
  cd "$DIR"
  git pull --ff-only --quiet && ok "Updated $DIR" || warn "Could not fast-forward $DIR; keeping your local version."
else
  git clone --quiet --depth 1 "$REPO" "$DIR" || die "Could not clone $REPO"
  cd "$DIR"
  ok "Cloned into $DIR"
fi

# ---- 3. configuration -----------------------------------------------------
step "Configuring"
if [ ! -f .env ]; then cp .env.example .env; ok "Created .env from .env.example"; else ok "Keeping your existing .env"; fi
chmod 600 .env

for key in AUTH_SECRET MASTER_KEY CRON_SECRET SETUP_TOKEN; do
  if [ -z "$(env_get "$key")" ]; then env_set "$key" "$(secret)"; ok "Generated $key"; fi
done

# Provider: id | label | key var | main model | small model
PROVIDERS="openrouter|OpenRouter (one key, every model)|OPENROUTER_API_KEY|anthropic/claude-sonnet-4.5|google/gemini-2.5-flash
openai|OpenAI|OPENAI_API_KEY|gpt-5.1|gpt-5-mini
anthropic|Anthropic (Claude)|ANTHROPIC_API_KEY|claude-sonnet-4-5|claude-haiku-4-5
gemini|Google Gemini|GEMINI_API_KEY|gemini-2.5-pro|gemini-2.5-flash
zai|Z.ai (GLM)|ZAI_API_KEY|glm-4.6|glm-4.5-air
nvidia|NVIDIA NIM|NVIDIA_API_KEY|meta/llama-3.3-70b-instruct|meta/llama-3.3-70b-instruct"

if [ "$ASSUME_YES" = 0 ]; then
  printf '\n  %sWhich model provider will you use?%s\n' "$B" "$N" >&2
  i=1
  while IFS='|' read -r _ label _ _ _; do printf '    %s%d%s  %s\n' "$I" "$i" "$N" "$label" >&2; i=$((i + 1)); done <<<"$PROVIDERS"
  printf '    %s%d%s  Skip, I will add it in Settings\n' "$I" "$i" "$N" >&2
  choice="$(ask "Choose 1-$i" 1)"
  line="$(sed -n "${choice}p" <<<"$PROVIDERS")"
  if [ -n "$line" ]; then
    IFS='|' read -r pid label keyvar main small <<<"$line"
    key="$(ask_secret "Paste your $label API key (hidden, Enter to skip):")"
    if [ -n "$key" ]; then env_set "$keyvar" "$key"; ok "Saved $keyvar"; else warn "No key yet: add it later in Settings → Providers"; fi
    env_set LLM_MAIN "$pid:$main"
    for role in FAST SUMMARY VISION REVIEW; do env_set "LLM_$role" "$pid:$small"; done
    ok "Models: $main (main), $small (fast)"
  else
    warn "Skipped: add a provider later in Settings → Providers"
  fi

  tz="$(ask "Your timezone?" "$(env_get DEFAULT_TIMEZONE || true)")"
  [ -n "$tz" ] && env_set DEFAULT_TIMEZONE "$tz"

  tg="$(ask_secret "Telegram bot token from @BotFather (optional, Enter to skip):")"
  [ -n "$tg" ] && env_set TELEGRAM_BOT_TOKEN "$tg" && ok "Saved TELEGRAM_BOT_TOKEN"
fi

if [ "$START" = 0 ]; then
  printf '\n%s✓ Configured.%s Start it any time with: %scd %s && docker compose up -d --build%s\n\n' "$G$B" "$N" "$B" "$DIR" "$N"
  exit 0
fi

# ---- 4. start -------------------------------------------------------------
step "Building and starting (first build takes a few minutes)"
docker compose up -d --build 2>&1 | sed 's/^/  /' | tail -n 5
URL="$(env_get APP_URL)"; URL="${URL:-http://localhost:3000}"
printf '  Waiting for the app'
for _ in $(seq 1 60); do
  if curl -fsS "http://localhost:3000/api/health" >/dev/null 2>&1; then printf '\n'; ok "Healthy at $URL"; HEALTHY=1; break; fi
  printf '.'; sleep 2
done
[ "${HEALTHY:-0}" = 1 ] || { printf '\n'; die "The app did not become healthy. See: docker compose logs app"; }

cat <<EOF

${G}${B}  ✓ Pocket Agent is running${N}

  ${B}Open${N}          $URL
  ${B}Setup token${N}   $(env_get SETUP_TOKEN)
                ${D}asked once, when you set your password${N}

  ${B}Next${N}          set a password, then send your first task
  ${B}Logs${N}          docker compose logs -f app
  ${B}Stop${N}          docker compose down
  ${B}Update${N}        re-run this installer

  ${D}Installed in $DIR · secrets are in .env (keep MASTER_KEY safe)${N}

EOF
