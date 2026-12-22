#!/usr/bin/env bash
# EC2 웹 IDE에서 기존 roundtable 앱만 업데이트한다. Cloudflare 터널은 유지한다.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$PATH"
export PORT=3002

for cmd in node npm curl pm2; do
  command -v "$cmd" >/dev/null || { echo "$cmd 명령을 찾을 수 없습니다." >&2; exit 1; }
done

supports_acp() {
  local help
  help=$(kiro-cli acp --help 2>&1) || return 1
  [[ $help == *--agent-engine* && $help == *--workspace-trust* ]]
}

if ! supports_acp; then
  if command -v kiro-cli >/dev/null; then
    echo "Kiro CLI가 현재 ACP 옵션을 지원하지 않아 업데이트합니다."
    kiro-cli update || echo "기본 업데이트 실패. 사용자 설치 경로를 확인합니다." >&2
    hash -r
  fi
  if ! supports_acp; then
    echo "공식 설치 프로그램으로 사용자 계정에 Kiro CLI를 설치합니다."
    curl -fsSL --proto '=https' --proto-redir '=https' https://cli.kiro.dev/install | bash
    hash -r
  fi
fi

export KIRO_CLI_PATH
KIRO_CLI_PATH=$(type -P kiro-cli)
echo "Kiro CLI 실행 파일: $KIRO_CLI_PATH"
"$KIRO_CLI_PATH" --version
if ! supports_acp; then
  echo '이 CLI는 --workspace-trust를 지원하지 않습니다. 기존 서버를 유지합니다.' >&2
  exit 1
fi
if ! "$KIRO_CLI_PATH" whoami >/dev/null 2>&1; then
  echo 'EC2 사용자 계정으로 Kiro 로그인을 완료하세요.'
  "$KIRO_CLI_PATH" login --use-device-flow
  "$KIRO_CLI_PATH" whoami >/dev/null
fi

npm ci --prefix client --include=dev
npm run build --prefix client
npm ci --prefix server --omit=dev
npm test --prefix server

cd server
if pm2 describe roundtable >/dev/null 2>&1; then
  pm2 restart roundtable --update-env
else
  pm2 start src/index.js --name roundtable
fi

for attempt in {1..15}; do
  if curl -fsS --max-time 2 "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q '"kiroConnected"'; then
    pm2 save
    echo '서버가 준비되었습니다. 기존 사이트에서 새로고침한 뒤 Kiro AI 연결을 누르세요.'
    exit 0
  fi
  sleep 1
done
echo '서버 상태 확인 실패. pm2 logs roundtable --lines 30 --nostream 으로 확인하세요.' >&2
exit 1
