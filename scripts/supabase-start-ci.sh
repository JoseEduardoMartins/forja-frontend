#!/usr/bin/env bash
# Sobe o Supabase local no CI, sem os serviços que os testes não usam. Se a subida falhar (porta
# ocupada, contêiner que não respondeu), registra quem ocupa as portas 5432x e os contêineres,
# derruba tudo e tenta uma segunda vez. Só a subida do ambiente é repetida; os testes, nunca.
set -uo pipefail
cd "${FORJA_BACKEND_DIR:-forja-backend}"
EXCLUDE=storage-api,realtime,studio,edge-runtime,logflare,vector,postgres-meta,imgproxy

if npx supabase start -x "$EXCLUDE"; then
  exit 0
fi

echo "::warning title=Supabase local::a primeira subida falhou; tentando de novo (veja as portas abaixo)"
(sudo -n ss -ltnp 2>/dev/null || ss -ltn) | grep -E ':543[0-9]{2}\b' || echo "nenhuma porta 5432x ocupada agora"
docker ps -a --format '{{.Names}}\t{{.Status}}\t{{.Ports}}' || true
npx supabase stop --no-backup || true
npx supabase start -x "$EXCLUDE"
