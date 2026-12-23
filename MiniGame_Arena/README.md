# MiniGame Arena

친구와 실시간으로 1:1 대결하는 웹 미니게임 플랫폼입니다.
회원가입 없이 닉네임만 정하고, 방 코드(또는 초대 링크)를 공유해 바로 대전합니다.

> 현재 구현된 게임: **팽이 대전**, **에어하키**, **펜싱 대전**, **Skillshot**
> 포트리스는 다음 단계에서 개발 예정이며, 로비에는 '준비 중' 카드로만 표시됩니다.

## 주요 기능

- 닉네임 입장 (회원가입·DB 없음), 게임 선택 로비
- 로비는 게임 그림·설명과 **방 만들기 / 바로 입장** 버튼을 표시하고, 조작법·규칙은 입장 후 대기실에서 확인
- **바로 입장**은 게임별 공개 대기방에 먼저 온 순서대로 연결
  - 대기자가 없으면 공개 방에 혼자 입장해 기다리고, 다음 이용자는 같은 방에 합류
  - 방 만들기로 만든 초대방은 자동 매칭에서 제외하며, 매칭 후에도 두 사람이 준비해야 경기 시작
  - 중복 요청은 같은 좌석을 반환하고, 끊긴 연결의 자리는 유예 시간 동안 매칭 후보에서 제외
  - 재접속이나 상대 퇴장으로 혼자 남은 공개 대기방이 여러 개면 한 방으로 합침
- 방 생성 → **숫자 4자리 방 코드** / 초대 링크로 친구 초대
  - `localhost` 로 열어도 초대 링크는 자동으로 이 PC의 네트워크 주소(예: `http://192.168.0.10:5173/?room=1234`)로 만들어짐
  - 숫자 코드라 한글 입력 상태에서도 그대로 입력되고, 초대 링크를 코드 칸에 붙여넣어도 참가됨
- 2인 실시간 대전 (Socket.IO): 준비 → 3초 카운트다운 → 대전
- **서버 기준 판정**: 물리 시뮬레이션과 승패를 서버가 계산하고, 클라이언트는 입력만 보냄
- 결과 화면, 재경기(둘 다 동의 시), 방 안의 세션 전적 표시
- 접속 끊김 처리
  - 새로고침·순간 끊김은 20초 동안 자리를 유지하고, 상대가 있는 방은 같은 자리(전적·진행 중인 게임 포함)로 자동 복귀
  - 20초 안에 돌아오지 않으면 퇴장 처리 (게임 중이면 상대 부전승)
  - 모두 나간 방도 5분 동안 유지되어 초대 링크가 바로 무효가 되지 않음
- 휴대폰에서는 팽이 대전은 조이스틱과 돌진 버튼으로, 에어하키는 터치와 드래그로, 펜싱은 방향과 기술 버튼으로 조작

`npm run test:matchmaking`으로 동시 24명 입장, 게임별 분리, 중복 요청, 대기 취소, 재접속 및 대기방 합치기를 검증할 수 있습니다.

### 팽이 대전

| 조작 | 설명 |
| --- | --- |
| `←` `↑` `↓` `→` (또는 `WASD`) / 화면 왼쪽 조이스틱 | 이동 |
| `Space` / 화면 오른쪽 `돌진` 버튼 | 돌진 (쿨다운 1.5초) |

- 원형 경기장 밖으로 상대 팽이를 밀어내면 승리 (링아웃)
- 팽이끼리 부딪히면 반발력과 넉백이 생기고, 돌진 중에 부딪히면 넉백이 1.35배
- 15초가 지나면 경기장이 점점 줄어들고, 60초가 끝나면 중앙에 더 가까운 쪽이 판정승

### 에어하키

| 조작 | 설명 |
| --- | --- |
| PC 마우스 이동 | 클릭 없이 커서 위치로 말렛 이동 |
| 모바일 터치 또는 드래그 | 마지막으로 터치한 위치까지 말렛 이동 |

- 퍽을 상대 골문에 넣으면 1점, 먼저 5점을 내면 승리 (자책골도 상대 득점)
- 말렛을 움직여 직접 퍽을 쳐냄. 스매시는 현재 비활성화됨
- 말렛은 자기 진영(센터라인 안쪽)에서만 움직이고, 골을 내준 쪽 진영에서 퍽이 다시 나옴
- 90초가 끝나면 점수가 높은 쪽이 판정승. 동점이면 연장전에서 먼저 득점한 쪽이 승리하고, 30초간 득점이 없으면 무승부
- 종료 직전 동점 골이 들어오면 골 연출이 끝나고 퍽이 다시 나온 뒤 연장전 시작
- 재경기를 시작하면 득점은 0 대 0으로 돌아가고 방 안의 누적 승수는 유지됨
- 세로 화면(휴대폰)에서는 테이블이 세워지고 내 골문이 화면 아래에 옴

### 펜싱 대전

하늘색 고양이(P1)와 분홍색 토끼(P2)가 맞붙는 횡뷰 대전입니다. 발밑의 노란 삼각형이 내 위치입니다.

| 동작 | PC | 휴대폰 | 스태미나 |
| --- | --- | --- | --- |
| 이동 | A / D 또는 좌우 방향키 | ← / → | 0 |
| 찌르기 | 좌클릭 또는 J | 찌르기 | 15 |
| 패링 | 우클릭 또는 K | 패링 | 20 |
| 돌진 찌르기 | 앞 방향 두 번 | 돌진 또는 앞 방향 두 번 | 35 |
| 백스텝 | 뒤 방향 두 번 | 백스텝 또는 뒤 방향 두 번 | 20 |

- 0.26초 안에 같은 방향을 두 번 누르면 기술이 발동합니다. P1은 오른쪽(→ 또는 D), P2는 왼쪽(← 또는 A)이 앞 방향입니다.
- 상대를 찌르거나 상대가 끝선을 넘으면 1점. 득점 후 1.5초 뒤 양쪽 모두 시작 위치에서 스태미나 100으로 재개합니다.
- 패링은 0.2초 동안 유효하며 성공하면 상대를 0.5초간 경직시킵니다. 백스텝은 실제로 사거리에서 벗어나야 회피됩니다.
- 기술 사용 0.5초 후부터 초당 25씩 회복합니다. 돌진이 빗나가면 0.65초 동안 움직일 수 없습니다.
- 5점 선승이며 90초가 지나면 점수로 판정합니다. 동점이면 다음 한 점이 승부를 결정합니다.
- 동시 타격은 양쪽에 1점씩 줍니다. 한쪽이라도 4점이거나 연장전이면 동시 타격은 무효입니다.

### Skillshot

대각선 강을 사이에 둔 대칭 사다리꼴 진영에서 건틀릿 대전을 펼칩니다. 하늘색 P1과 분홍색 P2의 체력은 각각 10입니다. 노란 삼각형이 내 캐릭터를 가리킵니다.

| 조작 | 효과 | 쿨타임 |
| --- | --- | --- |
| 좌클릭 또는 우클릭 | 클릭한 지점까지 이동합니다. 이동 중에도 새 목적지로 방향을 바꿀 수 있습니다. | — |
| Q 에너지탄 | 피해 1. 맞히면 Q와 R을 포함한 모든 스킬의 남은 쿨타임이 1초 줄어듭니다. | 1.5초 |
| W 표식 구체 | 4초 동안 표식을 남깁니다. 다음 Q 또는 R 적중 시 표식이 터지며 추가 피해 2를 줍니다. | 6초 |
| E 순간이동 | 조준한 방향으로 175만큼 순간이동합니다. 강둑이나 외곽에 닿으면 멈춥니다. | 8초 |
| R 파동포 | 0.8초간 제자리에서 방향을 고정하고 충전한 뒤 넓은 직선 파동으로 피해 3을 줍니다. | 20초 |

- 마우스를 조준하고 키를 누르면 즉시 해당 방향으로 시전됩니다. 터치 화면에서는 탭으로 이동하고 스킬 버튼을 누른 뒤 발사할 지점을 탭합니다.
- 20초마다 맵 아래에 증강 선택지가 나타납니다. 카드나 숫자키 1~3으로 고르세요. 7초가 지나면 자동 선택되며 한 경기에서 최대 5개를 얻습니다.
- 초고속 이동은 기본 이동 속도의 2배, 확장 탄두는 Q·W 크기 1.8배와 R 크기 1.5배를 적용합니다.
- 충격 표식은 W 적중 시 상대를 2초간 기절시키고 R 충전을 끊습니다. 먹물 안개는 10초마다 상대 시야 일부를 가린 뒤 3초에 걸쳐 사라집니다.
- 상대 체력을 먼저 0으로 만들면 승리합니다. 양쪽의 마지막 공격이 정확히 동시에 적중하면 무승부입니다.
- 경기 시작 후 60초까지 15초마다 체력을 1씩 회복합니다. Q·W·R 투사체 속도는 각각 876·732·1272입니다.
- 육지에서는 캐릭터 중심이 강둑과 외곽까지 이동할 수 있습니다. 화면 확대와 가로·세로 전환 시 조준도 함께 보정합니다.
- 강 너비는 180이며 경기장 크기는 유지됩니다. 기본 E는 강둑에서 멈추고 강 도약 증강이 있으면 반대편에 착지할 수 있습니다.
- 검증 명령과 실시간 동기화 방식은 [Skillshot 검증 문서](docs/skillshot-testing.md)에 정리했습니다.

## 요구 사항

- Node.js 20.19 이상 (22 LTS 권장), npm 10 이상
- 최신 브라우저 (데스크톱은 키보드, 휴대폰은 터치로 조작)

## 시작하기

```bash
git clone <저장소 주소>
cd MiniGame-Arena
npm install
npm run dev
```

브라우저에서 http://localhost:5173 을 엽니다. 게임 서버(http://localhost:3001)는 Vite가 프록시합니다.

### 프로덕션 실행

```bash
npm run build
npm start      # http://localhost:3001 한 포트에서 클라이언트와 게임 서버를 함께 제공
```

## 친구와 플레이하기

게임 서버는 방을 만든 사람의 PC에서 실행됩니다. 친구의 기기가 그 PC에 접속할 수 있어야 합니다.

| 상황 | 방법 |
| --- | --- |
| 같은 PC에서 테스트 | 브라우저 창 두 개(또는 일반 창 + 시크릿 창)를 나란히 띄우고, 한쪽에서 만든 방에 다른 쪽이 코드로 참가 |
| 같은 와이파이·공유기 | 대기실의 **초대 링크 복사**로 보낸 링크를 그대로 열면 됩니다. `localhost` 로 열었어도 링크는 이 PC의 네트워크 주소로 만들어집니다 |
| 다른 네트워크 (원격) | 아래처럼 공개 주소를 만들어야 합니다 |

- Windows 에서 처음 실행할 때 방화벽 창이 뜨면 Node.js 를 **허용**해야 다른 기기가 접속할 수 있습니다.
- 학교·회사·카페 와이파이는 같은 와이파이라도 기기끼리 연결이 막혀 있는 경우가 많습니다.
  링크가 열리지 않으면 휴대폰 핫스팟에 함께 연결하거나, 아래 공개 주소 방법을 쓰세요.
- 대기실의 초대 링크 옆 배지로 열 수 있는 범위를 알려 줍니다. (`같은 네트워크` / `인터넷 공개` / `이 컴퓨터 전용`)

### 다른 네트워크의 친구와 (Cloudflare 임시 터널)

계정 없이 쓸 수 있는 Cloudflare 임시 터널로 공개 https 주소를 만들 수 있습니다.

```bash
npm run build && npm start                       # 1) 게임 서버 실행 (포트 3001)
winget install --id Cloudflare.cloudflared       # 2) 최초 1회 설치
cloudflared tunnel --url http://localhost:3001   # 3) 다른 터미널에서 실행
```

출력된 `https://<임의 이름>.trycloudflare.com` 주소를 **내 브라우저로 직접 열어** 방을 만들면, 초대 링크도 그 공개 주소로 만들어집니다.
터널이 켜져 있는 동안은 주소를 아는 누구나 접속할 수 있으니, 게임이 끝나면 `Ctrl+C` 로 종료하세요.
(개발 서버 `npm run dev` 는 외부 도메인 접속을 막으므로 터널은 `npm start` 와 함께 씁니다.)

## 스크립트

| 명령 | 설명 |
| --- | --- |
| `npm run dev` | 서버(tsx watch)와 클라이언트(Vite)를 동시에 실행 |
| `npm run dev:server` | 게임 서버만 실행. 기본 주소에서 [상태 확인](http://localhost:3001/api/health) |
| `npm run dev:client` | 클라이언트만 실행. 기본 주소는 http://localhost:5173 |
| `npm run build` | 타입 검사 + 서버 번들(esbuild) + 클라이언트 빌드(Vite) |
| `npm start` | 빌드된 서버 실행 (`client/dist` 정적 파일 포함) |
| `npm run typecheck` | 모든 워크스페이스 타입 검사 |
| `npm run smoke` | 세 게임의 봇 대전과 재경기, 방 관리, 에어하키 물리와 펜싱 전투 규칙을 확인 |

## 환경 변수

모두 선택 사항이며, 설정하지 않아도 기본값으로 실행됩니다.
바꿔야 할 때만 `server/.env.example`, `client/.env.example` 을 각각 `.env` 로 복사해 수정하세요.

| 파일 | 변수 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `server/.env` | `PORT` | `3001` | 게임 서버 포트 |
| `server/.env` | `CORS_ORIGIN` | `*` | 클라이언트를 다른 도메인에 배포할 때 허용할 Origin (쉼표로 구분) |
| `server/.env` | `RECONNECT_GRACE_MS` | `20000` | 연결이 끊긴 플레이어의 자리를 유지하는 시간(ms) |
| `server/.env` | `EMPTY_ROOM_TTL_MS` | `300000` | 아무도 없는 방을 지우기 전까지 기다리는 시간(ms) |
| `client/.env` | `DEV_PROXY_TARGET` | `http://localhost:3001` | 개발 서버가 `/socket.io` 를 프록시할 게임 서버 주소 |
| `client/.env` | `VITE_SERVER_URL` | (빈 값) | 클라이언트를 따로 호스팅할 때 접속할 게임 서버 주소 |

## 프로젝트 구조

npm workspaces 모노레포입니다.

```
MiniGame-Arena/
├─ shared/                  # 공통 계약 (@arena/shared). 서버·클라이언트가 함께 import
│  └─ src/
│     ├─ room.ts            # 플레이어·방·결과 타입, 공통 상수
│     ├─ events.ts          # Socket.IO 이벤트와 페이로드 타입
│     └─ games/
│        ├─ index.ts        # GameStateMap / GameInputMap (타입 레벨 게임 등록부)
│        ├─ spintop.ts      # 팽이 대전 상태·입력 타입과 물리 상수
│        ├─ airhockey.ts    # 에어하키 상태·입력 타입과 물리 상수
│        ├─ fencing.ts      # 펜싱 상태·입력 타입과 기술별 시간 및 비용
│        └─ skillshot.ts    # 건틀릿 기술과 강·외곽 경계, 이동 계산
├─ server/                  # Node.js + Socket.IO (@arena/server)
│  ├─ src/
│  │  ├─ realtime/          # 실시간 통신 계층 (Socket.IO ↔ RoomManager)
│  │  ├─ rooms/             # 방 생성·참가·준비·카운트다운·결과·재경기·이탈
│  │  └─ games/
│  │     ├─ types.ts        # GameSession 계약
│  │     ├─ registry.ts     # 서버 게임 등록부
│  │     ├─ spintop/        # 팽이 대전 물리·판정
│  │     ├─ airhockey/      # 에어하키 물리·골·판정
│  │     ├─ fencing/        # 펜싱 동시 타격·패링·스태미나·득점 판정
│  │     └─ skillshot/      # 투사체 충돌, 표식, 쿨타임, 체력과 승패
│  └─ scripts/smoke.ts      # 스모크 테스트
└─ client/                  # React + Vite + Tailwind CSS (@arena/client)
   └─ src/
      ├─ net/               # 소켓 연결, 방 상태·재접속 훅, 초대 링크 주소, 게임 상태 스트림
      ├─ lobby/             # 닉네임·게임 선택·대기실, 게임 화면 틀(헤더·카운트다운·결과)
      ├─ games/
      │  ├─ types.ts        # 클라이언트 게임 모듈 계약
      │  ├─ registry.ts     # 클라이언트 게임 등록부
      │  ├─ spintop/        # 팽이 대전 Canvas 렌더러·키 입력·스냅샷 보간
      │  ├─ airhockey/      # 에어하키 Canvas 렌더러·포인터 입력·화면 배치·스냅샷 보간
      │  ├─ fencing/        # 펜싱 SVG 경기장·선수·PC 및 모바일 조작
      │  └─ skillshot/      # 강과 진영, 캐릭터·스킬 연출, 조준과 이동 예측
      └─ ui/                # 공통 디자인 컴포넌트 (Button, Panel, KeyCap …)
```

## 동작 방식

```
클라이언트                                    서버 (권한 보유)
──────────                                   ────────────────
입력이 바뀔 때 ──── game:input ──────────▶  GameSession: 60Hz 고정 스텝 물리·충돌·승패 판정
Canvas 또는 SVG 렌더 ◀──── game:state ─────  상태 스냅샷 브로드캐스트 (팽이 30Hz, 에어하키와 펜싱 60Hz)
결과·재경기 화면 ◀────── room:update ───────  ctx.finish() → Room 이 승수·방 상태 확정
```

| 방향 | 이벤트 | 설명 |
| --- | --- | --- |
| C → S | `room:create` / `room:join` (ack) | 방 생성 / 코드로 참가. 탭별 `clientId` 가 같으면 원래 자리로 재입장 |
| C → S | `room:ready` | 대기실 준비, 결과 화면의 재경기 요청 |
| C → S | `room:leave` | 방 나가기 |
| C → S | `game:input` | 게임 입력 `{ gameId, input }` |
| S → C | `room:update` | 방 상태. `status`: `waiting` → `countdown` → `playing` → `finished` |
| S → C | `room:notice` | 알림 (상대 연결 끊김·재접속·이탈 등) |
| S → C | `room:left` | 이 탭이 방에서 빠짐 (다른 탭이 같은 플레이어로 접속한 경우) |
| S → C | `game:state` | 게임 상태 스냅샷 `{ gameId, round, state }` |

## 협업 가이드

두 개발자가 각자 다른 게임을 맡아 병렬로 개발하는 것을 전제로 나눈 구조입니다.

### 모듈 경계

| 모듈 | 위치 | 상태 |
| --- | --- | --- |
| 공통 계약 | `shared/src/room.ts`, `events.ts`, `games/index.ts` | 변경 시 두 개발자 모두 리뷰 |
| 로비·방 | `client/src/lobby`, `server/src/rooms` | 구현 완료 |
| 실시간 통신 | `client/src/net`, `server/src/realtime` | 구현 완료 |
| 팽이 대전 | `shared/src/games/spintop.ts`, `server/src/games/spintop`, `client/src/games/spintop` | 구현 완료 |
| 에어하키 | `shared/src/games/airhockey.ts`, `server/src/games/airhockey`, `client/src/games/airhockey` | 구현 완료 |
| Skillshot | `shared/src/games/skillshot.ts`, `server/src/games/skillshot`, `client/src/games/skillshot` | 구현 완료 |
| 포트리스 | `shared/src/games/fortress.ts`, `server/src/games/fortress`, `client/src/games/fortress` | 개발 예정 |

- 게임 모듈끼리는 서로 import 하지 않습니다. 함께 쓸 코드는 `shared` 나 `client/src/ui` 로 옮깁니다.
- 게임 모듈은 Socket.IO 를 직접 다루지 않습니다.
  서버는 `GameContext`(`emitState`, `finish`), 클라이언트는 `GameViewProps`(`subscribe`, `sendInput`)만 사용합니다.
- 승패는 반드시 서버의 `GameSession` 에서 `ctx.finish()` 로 확정합니다. 클라이언트는 판정하지 않습니다.

### 새 게임 추가하기 (예: 포트리스)

1. `shared/src/games/fortress.ts`: 상태(`FortressState`)·입력(`FortressInput`) 타입과 상수를 정의하고 `shared/src/index.ts` 에서 export
2. `shared/src/games/index.ts`: `GameStateMap`, `GameInputMap` 에 `fortress` 를 한 줄씩 추가 (필요하면 `room.ts` 의 `ResultReason` 에 종료 사유 추가)
3. `server/src/games/fortress/`: `GameSession` 을 구현하고 `server/src/games/registry.ts` 에 등록
   (점수가 있는 게임은 `ctx.finish()` 에 `score` 를 함께 넘기면 결과 화면 문구 `describeResult` 에서 쓸 수 있음)
4. `client/src/games/fortress/`: `View`(`GameViewProps<'fortress'>`)와 `meta` 를 작성해 `client/src/games/registry.ts` 에 등록하고, `UPCOMING_GAMES` 에서 제거
5. `npm run typecheck && npm run build` 후 두 브라우저로 대전 확인

등록부는 `GameId` 타입으로 묶여 있어서 2번 이후 3·4번 중 하나라도 빠지면 컴파일 오류가 납니다.

### 브랜치와 PR

- 브랜치 이름: `feat/<모듈>-<내용>`, `fix/<모듈>-<내용>` (예: `feat/fortress-turn`, `fix/spintop-collision`)
- 이슈와 PR은 `.github` 의 템플릿을 사용합니다. 새 게임은 '새 게임 모듈' 이슈 템플릿의 체크리스트를 따릅니다.
- `shared` 를 수정한 PR은 다른 게임 담당자의 리뷰를 받은 뒤 병합합니다.

## 팀 소개

팀원 정보와 담당 모듈로 교체해 주세요. ([.github/CODEOWNERS](.github/CODEOWNERS)의 `@octocat` 도 함께 수정)

| <img src="https://github.com/octocat.png" width="100"> | <img src="https://github.com/octocat.png" width="100"> |
| :---: | :---: |
| [팀원 1](https://github.com/octocat) | [팀원 2](https://github.com/octocat) |
| 담당 모듈 | 담당 모듈 |

## 라이선스

아직 정하지 않았습니다. 라이선스를 정하면 LICENSE 파일을 추가하고 이 섹션에 연결해 주세요.
