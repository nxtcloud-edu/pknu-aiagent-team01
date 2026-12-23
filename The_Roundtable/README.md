# The Roundtable · AI 압박면접

웹캠·마이크로 진행하는 AI 모의면접 서비스. 질문 생성·답변 분석·평가는 Kiro CLI를 ACP(Agent Client Protocol)로 연결해 처리한다.

```
client (React + Vite, :5173) ──HTTP /api──▶ server (Express, :3002) ──JSON-RPC/stdio──▶ kiro-cli acp
```

## 준비

- Node.js 20 이상
- Linux EC2에 Kiro CLI 3.12 이상 설치. 웹 IDE에서 공용 계정으로 로그인하지 않는다.
  `kiro-cli acp --help`에서 `--workspace-trust` 지원을 확인한다. [Kiro ACP 문서](https://kiro.dev/docs/cli/acp/)
- 데스크톱 Chrome (Web Speech 음성 인식 사용)

## 실행

```bash
cd server && npm install && npm start     # http://127.0.0.1:3002
cd client && npm install && npm run dev   # http://localhost:5173
```

브라우저에서 http://localhost:5173 또는 배포된 HTTPS 주소를 연다. 카메라·마이크 권한은 localhost 또는 HTTPS에서만 동작한다.

## AWS 기관 로그인 설정 (선택)

기관에서 Kiro 사용 권한을 받은 사용자는 AWS IAM Identity Center로 로그인할 수 있다.
서버 실행 환경에 기관 관리자가 안내한 AWS 액세스 포털 시작 주소와 리전을 지정한다.
아래 예시는 서울 리전이며 `school`을 실제 기관의 포털 이름으로 바꾼다.

```bash
export KIRO_START_URL=https://school.awsapps.com/start
export KIRO_REGION=ap-northeast-2
```

같은 터미널에서 서버를 시작하거나 아래 EC2 배포 명령을 실행한다.
`KIRO_START_URL`을 생략하면 기존 개인 로그인만 표시한다. `KIRO_REGION`의 기본값은 서울이다.
`workflowStateHandle`이 포함된 일회용 주소는 설정에 넣지 않는다.

**AWS 기관 계정으로 계속**을 선택하면 서버가 방문자 전용 환경에서 Kiro CLI 기기 인증을 시작한다.
**AWS 기관 인증 페이지 열기**를 눌러 본인이 요청한 코드와 일치하는지 확인하고 기관 계정으로 승인한다.
인증 실패 시 서버 계정으로 대체하지 않는다. 기관 구독의 사용량 처리 방식은 관리자에게 확인한다.

## 자기소개서 입력

면접 준비 화면에서 직접 입력하거나 **파일 불러오기**로 PDF(최대 100페이지) 또는 Word(.docx)를 선택한다.
파일은 최대 10MB이며 브라우저에서 읽는다. 면접 요청에는 파일 원본 없이 입력란의 텍스트만 포함한다.
문단 순서와 내용을 확인하고 5,000자 이내로 편집한 뒤 진행한다.
스캔본은 먼저 문자 인식이 필요하며 구형 .doc 문서는 .docx로 다시 저장한다.

## 방문자 로그인

1. 첫 화면에서 바로 지원 정보를 작성할 수 있다. 상단의 **Kiro 로그인하기** 버튼을 눌러 팝업에서 계정 유형을 선택한다.
2. 새 탭의 [Kiro 기기 인증](https://kiro.dev/docs/getting-started/authentication/) 화면에서 직접 요청한 코드를 확인하고 승인한다. 코드와 링크를 공유하지 않는다.
3. 승인 후 팝업이 닫히면 작성한 내용을 확인하고 장치 점검으로 넘어간다. 이때 첫 질문을 요청한다. 공용 PC에서는 면접이 끝나면 로그아웃한다.

장치 점검과 면접실에서 내 영상 하단의 카메라·마이크 버튼으로 각 입력을 켜거나 끌 수 있다.
카메라가 꺼진 구간은 얼굴 검출에서 제외한다. 마이크를 끈 채 답변을 시작하면 해당 문항은 텍스트로 작성한다.
음성 답변 도중 마이크를 끄면 인식과 타이머가 일시 정지되며, 다시 켜면 기존 답변에 이어서 말할 수 있다.

이 기능은 EC2에서 방문자별 Kiro CLI를 실행한다. 사이트에서 비밀번호나 API 키를 받지 않는다.
승인은 이 서버의 CLI에 본인의 Kiro 계정 사용 권한을 부여한다. 사용량은 해당 계정에 부과될 수 있다.
브라우저별로 HttpOnly 쿠키를 발급하며 같은 브라우저 프로필의 탭들은 세션을 공유한다.
서버에서 로그인 전용 임시 홈, 작업 공간, 면접 기록을 나눈다. 이전 로그인이 감지되면 연결을 거부한다.
로그인 승인은 5분간 유효하다. 로그아웃, 면접 요청 없이 30분 경과, 로그인 후 2시간 경과, 정상 종료 시 프로필을 정리한다.
창을 닫는 것만으로 즉시 로그아웃되지는 않는다.

로그인 정보는 CLI가 EC2에 임시 보관한다. 모든 프로세스가 같은 OS 계정을 사용하므로 해당 계정에 접근하는 운영자는 파일을 읽을 수 있다.
서버와 웹 IDE 접근자를 신뢰할 수 있는 실습 환경에서 사용한다. 프로필 폴더를 백업하거나 공개하지 않는다.
배포 스크립트는 프로필을 저장소 밖 `~/.local/state/the-roundtable/visitors`에 만든다. 강제 종료로 남은 프로필은 서버 실행 중 생성 후 125분이 지난 것을 시작 시와 15분마다 확인해 삭제한다.
불특정 다수에게 제공하려면 운영 환경에 맞는 사용자별 OS 격리와 자격 증명 관리가 필요하다.

## EC2 웹 IDE에서 실행

### PM2로 업데이트

기존 `roundtable`을 실행한 계정으로 저장소의 main 브랜치에서 실행한다.

```bash
cd /home/ec2-user/pknu-aiagent-team01 &&
git pull --ff-only origin main &&
bash The_Roundtable/scripts/deploy-ec2.sh
```

스크립트는 `~/.local/bin`을 먼저 확인한다. 필수 ACP 옵션이 없으면 Kiro CLI를 업데이트하고,
여전히 지원하지 않거나 설치되어 있지 않으면 [공식 설치 프로그램](https://kiro.dev/downloads/)을 실행한다.
빌드와 테스트 후 실행 파일의 절대 경로를 PM2에 전달해 3002번 서버만 재시작한다.
진행 중인 면접은 초기화되며 Cloudflare 터널은 재시작하지 않는다. 배포 후 사이트에서 새로고침한다.

연결 실패 시 `pm2 logs roundtable --lines 30 --nostream`으로 최근 오류 코드를 확인한다.

| 코드 | 확인할 항목 |
|---|---|
| `KIRO_INCOMPATIBLE` | `kiro-cli acp --help`의 `--workspace-trust` 옵션과 CLI 버전 |
| `KIRO_NOT_FOUND`, `KIRO_PERMISSION` | PM2 실행 계정의 `command -v kiro-cli` 경로와 실행 권한 |
| `KIRO_LOGIN_REQUIRED` | 사이트에서 본인 계정으로 다시 로그인 |
| `KIRO_PROFILE_ERROR` | 프로필 분리 실패. EC2의 사용자 디렉터리 및 CLI 환경 확인 |
| `KIRO_NETWORK`, `KIRO_TIMEOUT` | EC2의 외부 통신과 Kiro 서비스 응답 상태 |

### 터미널에서 직접 실행

저장소 루트에서 `cd The_Roundtable`로 이동한 뒤 아래 명령을 실행한다.
이미 3002번에서 이 앱이 실행 중이면 기존 터미널에서 종료하고 진행한다.

```bash
npm ci --prefix client --include=dev &&
npm run build --prefix client &&
npm ci --prefix server --omit=dev &&
PORT=3002 npm start --prefix server
```

Express가 빌드된 화면과 API를 함께 제공한다. 다른 터미널에서
`curl -fsS http://127.0.0.1:3002/api/health`로 확인한다. 로그인하기 전에는
`kiroConnected`가 `false`다. 웹 브라우저와 터미널은 쿠키를 공유하지 않으므로 브라우저 로그인 후에도 터미널의 응답은 `false`다.

인증된 code-server의 포트 프록시를 사용할 수 있다면 웹 IDE 주소의 경로를
`/proxy/3002/`로 바꿔 새 탭에서 연다. 마지막 슬래시를 포함한다.
이 방식은 IDE 로그인 사용자용이며 3002번을 인터넷에 직접 열 필요가 없다.
웹캠과 마이크에는 브라우저가 신뢰하는 HTTPS 연결이 필요하다.
터미널에서 실행한 서버는 프로세스가 종료되면 중단된다.

## 테스트

```bash
npm test --prefix client                 # 음소거·카메라 측정 테스트
npm test --prefix server                 # 인증·응답 검증·측정 테스트
node server/scripts/e2e.mjs              # 실행 중인 서버 + 실제 Kiro로 면접 전체 흐름 검증
```

## 서버 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `PORT` | 3002 | API 포트 |
| `KIRO_CLI_PATH` | Linux에서는 `~/.local/bin/kiro-cli` 우선, 그 외 PATH | Kiro CLI 실행 파일 절대 경로 |
| `ACP_WORKSPACE` | `server/.acp-workspace` | 개인별 임시 프로필과 작업 공간의 상위 폴더 |
| `MAX_VISITORS` | 3 | 동시 로그인 수 제한 (승인 대기 포함) |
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
- 면접 상태는 서버 메모리에 보관한다. Kiro CLI가 임시 프로필 안에 대화 기록을 저장할 수 있다.
