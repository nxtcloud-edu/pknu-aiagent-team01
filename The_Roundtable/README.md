# The Roundtable · AI 압박면접

웹캠·마이크로 진행하는 AI 모의면접 서비스. 질문 생성·답변 분석·평가는 Kiro CLI를 ACP(Agent Client Protocol)로 연결해 처리한다.

```
client (React + Vite, :5173) ──HTTP /api──▶ server (Express, :3002) ──JSON-RPC/stdio──▶ kiro-cli acp
```

## 준비

- Node.js 20 이상
- Kiro CLI 설치 및 로그인 (`kiro-cli login`). PATH에 없으면 `KIRO_CLI_PATH`에 실행 파일 경로 지정
- 데스크톱 Chrome (Web Speech 음성 인식 사용)

## 실행

```bash
cd server && npm install && npm start     # http://127.0.0.1:3002
cd client && npm install && npm run dev   # http://localhost:5173
```

브라우저에서 http://localhost:5173 을 열고 **Kiro AI 연결**을 누른다. 카메라·마이크 권한은 localhost 또는 HTTPS에서만 동작한다.

서버 시작과 상태 확인(`GET /api/health`)은 Kiro를 실행하지 않는다. `ok`는 서버 상태, `kiroConnected`는 Kiro 연결 상태다.
연결 버튼은 `POST /api/kiro/connect`에 JSON `{}`를 보낸다. 연결은 서버 전체에서 공유하며, 프로세스가 종료되면 수동으로 다시 연결한다.
로그인은 서버 터미널에서 별도로 진행한다. 아래 E2E 스크립트는 실행 시 연결을 요청한다.

## EC2 웹 IDE에서 실행

저장소 루트에서 `cd The_Roundtable`로 이동한 뒤 아래 명령을 실행한다.
이미 3002번에서 이 앱이 실행 중이면 기존 터미널에서 종료하고 진행한다.

```bash
npm ci --prefix client --include=dev &&
npm run build --prefix client &&
npm ci --prefix server --omit=dev &&
PORT=3002 npm start --prefix server
```

Express가 빌드된 화면과 API를 함께 제공한다. 다른 터미널에서
`curl -fsS http://127.0.0.1:3002/api/health`로 확인한다. 연결 버튼을 누르기 전에는
`kiroConnected`가 `false`다. Kiro CLI 로그인도 같은 EC2 사용자로 진행한다.

인증된 code-server의 포트 프록시를 사용할 수 있다면 웹 IDE 주소의 경로를
`/proxy/3002/`로 바꿔 새 탭에서 연다. 마지막 슬래시를 포함한다.
이 방식은 IDE 로그인 사용자용이며 3002번을 인터넷에 직접 열 필요가 없다.
웹캠과 마이크에는 브라우저가 신뢰하는 HTTPS 연결이 필요하다.
터미널에서 실행한 서버는 프로세스가 종료되면 중단된다.

## 테스트

```bash
cd server && npm test                    # 응답 검증·측정 로직 단위 테스트
cd server && node scripts/e2e.mjs        # 실행 중인 서버 + 실제 Kiro로 면접 전체 흐름 검증
```

## 서버 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `PORT` | 3002 | API 포트 |
| `KIRO_CLI_PATH` | `kiro-cli` | Kiro CLI 실행 파일 |
| `ACP_WORKSPACE` | `server/.acp-workspace` | Kiro 세션 전용 빈 작업 디렉터리 |
| `ACP_PROMPT_TIMEOUT_MS` | 120000 | Kiro 응답 제한 시간 |

## 구성

- `server/src/acpClient.js` — `kiro-cli acp --agent-engine=v3 --workspace-trust=untrusted` 실행, `initialize` → `session/new` → `session/prompt`. 도구 권한 요청은 모두 거부
- `server/src/prompts.js` — Interviewer / Critic / Evaluator 역할 프롬프트 (세션 1개에서 역할별 프롬프트 사용)
- `server/src/schema.js` — 응답 JSON 검증. 미측정 영역 점수는 서버에서 null로 강제
- `client/src/lib/speech.js` — TTS(speechSynthesis), STT(SpeechRecognition)
- `client/src/lib/media.js` — 카메라·마이크 획득, 음량·발화/침묵 측정(Web Audio)
- `client/src/lib/face.js` — MediaPipe 얼굴 검출(본인 식별 아님, 브라우저 안에서만 처리)

## 개인정보

- 원본 영상·음성은 저장하지 않고 서버로 보내지 않는다.
- Chrome 음성 인식은 음성을 Google 서버로 보내 텍스트로 변환한다. 장치 점검 화면에서 이를 안내한다.
- Kiro에는 지원 정보, STT 텍스트, 측정 수치만 전달한다.
- 면접 기록은 서버 메모리에만 있고 2시간 뒤 또는 서버 재시작 시 사라진다.
