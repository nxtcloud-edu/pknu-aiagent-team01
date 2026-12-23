import type { GameId } from './games/index';

/** 방 하나에 들어갈 수 있는 최대 인원 (1:1 대전) */
export const MAX_PLAYERS = 2;
/** 모든 플레이어가 준비하면 시작되는 카운트다운(초) */
export const COUNTDOWN_SEC = 3;
export const NICKNAME_MAX_LENGTH = 12;
/** 방 코드는 숫자 4자리 — 한글 입력 상태에서도 그대로 입력된다 */
export const ROOM_CODE_LENGTH = 4;

/** 0 = P1, 1 = P2. 색상·스폰 위치 등 게임 내 구분에 사용 */
export type PlayerSlot = 0 | 1;

export interface PlayerInfo {
  /** 방 안의 플레이어 ID. 새로고침·재접속해도 유지된다 */
  id: string;
  nickname: string;
  slot: PlayerSlot;
  /** 대기실 준비 / 결과 화면의 재경기 요청 */
  ready: boolean;
  /** 이 방에서 거둔 승리 수 (세션 전적) */
  wins: number;
  /** false 면 연결이 끊겨 재접속을 기다리는 중 (유예 시간이 지나면 퇴장) */
  connected: boolean;
}

/**
 * waiting   : 대기실 (인원 모집 / 준비)
 * countdown : 시작 카운트다운
 * playing   : 게임 진행 중 (서버가 판정)
 * finished  : 결과 화면 (둘 다 재경기를 누르면 다시 countdown)
 */
export type RoomStatus = 'waiting' | 'countdown' | 'playing' | 'finished';
export type RoomMode = 'invite' | 'quick';

/**
 * 게임이 끝난 이유. 새 게임은 필요한 사유를 여기에 추가한다.
 * ringout: 팽이 링아웃 / goal: 에어하키 목표 점수 도달 / goldengoal: 에어하키 연장전 골든골
 */
export type ResultReason =
  | 'ringout'
  | 'timeout'
  | 'forfeit'
  | 'goal'
  | 'goldengoal'
  | 'touch'
  | 'goldenpoint'
  | 'knockout';

export interface GameResult {
  round: number;
  /** null 이면 무승부 */
  winnerId: string | null;
  reason: ResultReason;
  /** 점수가 있는 게임의 최종 점수 (slot 순: [P1, P2]). 부전승 등에서는 없음 */
  score?: [number, number];
}

export interface RoomState {
  code: string;
  gameId: GameId;
  mode: RoomMode;
  status: RoomStatus;
  /** slot 순으로 정렬 */
  players: PlayerInfo[];
  /** 게임이 시작될 때마다 1씩 증가 */
  round: number;
  /** status === 'countdown' 일 때 남은 초 */
  countdown: number;
  lastResult: GameResult | null;
}

/** 방 코드 정규화. 초대 링크를 통째로 붙여넣어도 ?room= 값만 뽑아 숫자만 남긴다 */
export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const fromLink = /[?&]room=([^&#\s]*)/i.exec(raw);
  return (fromLink ? fromLink[1] : raw).replace(/\D/g, '').slice(0, ROOM_CODE_LENGTH);
}

/** 탭마다 발급하는 재접속용 식별자 형식 (서버에만 전달되고 다른 플레이어에게는 공개되지 않음) */
export function isValidClientId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(raw);
}

export function sanitizeNickname(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, NICKNAME_MAX_LENGTH) : '';
}
