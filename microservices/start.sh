#!/usr/bin/env bash
SERVICES=(match news prediction team user)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== Verification des dependances ==="
for svc in "${SERVICES[@]}"; do
  if [ ! -d "$SCRIPT_DIR/$svc/node_modules" ]; then
    echo "[$svc] Installation des dependances..."
    (cd "$SCRIPT_DIR/$svc" && npm install --no-audit --no-fund)
  fi
done

echo "=== Demarrage des microservices ==="
# Demarre match en premier et attend qu'il ecoute (evite la course au telechargement du binaire MongoMemoryServer)
echo "[match] demarrage..."
(cd "$SCRIPT_DIR/match" && node server.mjs </dev/null) &
for i in $(seq 1 30); do
  if (echo > /dev/tcp/127.0.0.1/8010) 2>/dev/null; then
    break
  fi
  sleep 1
done

for svc in news prediction team user; do
  echo "[$svc] demarrage..."
  (cd "$SCRIPT_DIR/$svc" && node server.mjs </dev/null) &
done

echo "Microservices lances : match(8010), news(8020), prediction(8030), team(8040), user(8050)"
echo "Pour tous les arreter : pkill -f 'node server.mjs'"
