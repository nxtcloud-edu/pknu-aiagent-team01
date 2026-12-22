import type { ComponentType } from 'react';
import type { GameId, GameInputMap, GameResult, GameStateMap, RoomState } from '@arena/shared';
import type { ControlHint } from '../ui/KeyCap';

/**
 * 게임 화면이 받는 props — 게임 모듈은 소켓을 직접 다루지 않고
 * subscribe(서버 상태 수신) / sendInput(입력 전송) 만 사용한다.
 */
export interface GameViewProps<G extends GameId> {
  room: RoomState;
  myId: string;
  /** 서버 상태 스트림 구독. 반환 함수로 구독 해제 */
  subscribe: (listener: (state: GameStateMap[G]) => void) => () => void;
  /** 입력 전송 — 적용 여부와 결과는 서버가 판정한다 */
  sendInput: (input: GameInputMap[G]) => void;
}

export interface GameMeta {
  title: string;
  tagline: string;
  tags: string[];
  /** 카드·대기실 강조 색 */
  accent: string;
  controls: ControlHint[];
  rules: string[];
  /** 로비 카드와 대기실 플레이어 슬롯에 쓰는 아이콘 (color = 플레이어 색) */
  Icon: ComponentType<{ className?: string; color?: string }>;
  /** 로비 카드와 준비 완료한 플레이어 아이콘에 줄 애니메이션 클래스. 기본값은 회전(animate-spin-slow) */
  iconMotion?: string;
}

export type Outcome = 'win' | 'lose' | 'draw';

/** 클라이언트 게임 모듈 계약 */
export interface ClientGameModule<G extends GameId> {
  id: G;
  meta: GameMeta;
  View: ComponentType<GameViewProps<G>>;
  /** 결과 화면에 보여줄 게임별 문구 */
  describeResult?: (result: GameResult, outcome: Outcome) => string;
}
