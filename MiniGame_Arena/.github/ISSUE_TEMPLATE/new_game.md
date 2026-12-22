---
name: "새 게임 모듈"
about: "플랫폼에 새 게임을 추가하는 작업을 등록해 주세요."
title: "[Game] "
labels: [enhancement]
assignees: []
---

## 게임 개요

<!-- 게임 이름, 한 줄 소개, 승리 조건, 조작 방법을 적어 주세요. -->

- 게임 ID: <!-- 예: fortress -->
- 승리 조건:
- 조작:

## 공통 계약 (shared)

<!-- 상태·입력 타입 초안과 추가할 종료 사유(ResultReason)를 적어 주세요. -->

## 구현 체크리스트

- [ ] `shared/src/games/<id>.ts` 상태·입력 타입과 상수 정의, `shared/src/index.ts` 에서 export
- [ ] `shared/src/games/index.ts` 의 `GameStateMap`, `GameInputMap` 에 등록
- [ ] `server/src/games/<id>/` 에 `GameSession` 구현 (승패는 `ctx.finish()` 로만 확정)
- [ ] `server/src/games/registry.ts` 에 등록
- [ ] `client/src/games/<id>/` 에 `View`·`meta`·`describeResult` 구현
- [ ] `client/src/games/registry.ts` 에 등록, `UPCOMING_GAMES` 에서 제거
- [ ] 다른 게임 모듈을 import 하지 않음
- [ ] `npm run typecheck`, `npm run build` 통과
- [ ] 두 브라우저로 대전 → 승패 → 재경기 → 상대 이탈 확인

## 범위 밖

<!-- 이번 작업에서 하지 않을 것을 적어 주세요. -->
