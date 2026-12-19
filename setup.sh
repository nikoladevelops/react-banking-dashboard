#!/bin/sh
# One command from a fresh clone to a running bank on http://localhost:8080.
#
#   ./setup.sh             start everything, with demo customers
#   ./setup.sh --no-demo   start everything, admin only
#
# It needs Docker with Docker Compose, and nothing else. It creates .env with
# fresh random secrets if there is none (an existing .env is never changed),
# builds and starts MongoDB, the API and the web app, then creates the admin
# and, unless --no-demo, the demo customers. Safe to run again.
set -eu
cd "$(dirname "$0")"

demo=yes
for arg in "$@"; do
  case "$arg" in
    --no-demo) demo=no ;;
    -h | --help)
      sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (try --help)" >&2
      exit 2
      ;;
  esac
done

if ! docker compose version > /dev/null 2>&1; then
  echo "Docker with Docker Compose is required: https://docs.docker.com/get-docker/" >&2
  exit 1
fi

# 32 random bytes as 64 hex characters, from whichever tool is available.
random_hex() {
  if command -v openssl > /dev/null 2>&1; then
    openssl rand -hex 32
  else
    od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
  fi
}

if [ -f .env ]; then
  echo "Using the existing .env (not changed)."
else
  admin_password="Kb-$(random_hex | cut -c1-20)!"
  sed \
    -e "s/^JWT_SECRET=$/JWT_SECRET=$(random_hex)/" \
    -e "s/^PII_HASH_KEY=$/PII_HASH_KEY=$(random_hex)/" \
    -e "s/^PII_ENCRYPTION_KEY=$/PII_ENCRYPTION_KEY=$(random_hex)/" \
    -e "s/^SEED_ADMIN_PASSWORD=$/SEED_ADMIN_PASSWORD=$admin_password/" \
    .env.example > .env
  if [ "$demo" = yes ]; then
    # Shows a "Try the demo" button on the sign-in page.
    sed -i.bak -e 's/^# VITE_DEMO_USERNAME=/VITE_DEMO_USERNAME=/' \
      -e 's/^# VITE_DEMO_PASSWORD=/VITE_DEMO_PASSWORD=/' .env && rm -f .env.bak
  fi
  chmod 600 .env
  echo "Created .env with fresh secrets."
fi

echo "Building and starting MongoDB, the API and the web app (the first build takes a few minutes)..."
docker compose up -d --build --wait

docker compose exec -T api node dist/scripts/seed-admin.js
if [ "$demo" = yes ]; then
  # The demo passwords are public: the script refuses production unless told.
  docker compose exec -T -e NODE_ENV=development api node dist/scripts/seed-demo.js
fi

admin_user=$(sed -n 's/^SEED_ADMIN_USERNAME=//p' .env)
cat << EOF

Kestrel Bank is running: http://localhost:8080

  Admin:     ${admin_user:-admin}, password: SEED_ADMIN_PASSWORD in .env
EOF
if [ "$demo" = yes ]; then
  echo "  Customers: demo and maria, password: Demo1234!"
fi
cat << EOF

Stop with "docker compose down" (keeps the data) or "docker compose down -v"
(deletes it too).
EOF
