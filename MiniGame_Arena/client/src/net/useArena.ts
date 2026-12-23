import { useCallback, useEffect, useRef, useState } from 'react';
import type { Ack, GameId, JoinedPayload, Notice, RoomState } from '@arena/shared';
import type { Toast } from '../ui/Toasts';
import { setRoomParam } from './roomUrl';
import { getClientId, resetClientId } from './session';
import { socket } from './socket';

const ACK_TIMEOUT_MS = 6000;
const TOAST_MS = 3800;
let toastSeq = 0;

type EnterResult = { ok: true } | { ok: false; error: string };

/** 서버 연결 상태, 현재 방, 알림(토스트)을 관리하는 앱 전역 훅 */
export function useArena() {
  const [connected, setConnected] = useState(socket.connected);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const roomCode = useRef<string | null>(null);
  const nicknameRef = useRef('');
  const latestRoom = useRef<RoomState | null>(null);
  const entering = useRef(false);
  const entryVersion = useRef(0);

  const toast = useCallback((message: string, kind: Notice['kind'] = 'info') => {
    const id = ++toastSeq;
    setToasts((list) => [...list.slice(-2), { id, kind, message }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), TOAST_MS);
  }, []);

  const exitRoom = useCallback(() => {
    entryVersion.current++;
    entering.current = false;
    latestRoom.current = null;
    roomCode.current = null;
    setRoom(null);
    setMyId(null);
    setRoomParam(null);
  }, []);

  const enter = useCallback(
    async (nickname: string, request: () => Promise<Ack<JoinedPayload>>): Promise<EnterResult> => {
      if (!socket.connected) return { ok: false, error: '서버에 연결한 뒤 다시 시도해 주세요.' };
      const version = ++entryVersion.current;
      entering.current = true;
      latestRoom.current = null;
      let res: Ack<JoinedPayload>;
      try {
        res = await request();
      } catch {
        return { ok: false, error: '서버 응답이 없습니다. 잠시 후 다시 시도해 주세요.' };
      } finally {
        if (version === entryVersion.current) entering.current = false;
      }
      if (version !== entryVersion.current) return { ok: false, error: '입장이 취소되었습니다.' };
      if (!res.ok) return res;
      nicknameRef.current = nickname;
      roomCode.current = res.data.room.code;
      setMyId(res.data.playerId);
      const newest = latestRoom.current as RoomState | null;
      setRoom(newest?.code === res.data.room.code ? newest : res.data.room);
      setRoomParam(res.data.room.code);
      return { ok: true };
    },
    [],
  );

  const requestJoin = useCallback(
    (nickname: string, code: string) =>
      enter(nickname, () =>
        socket.timeout(ACK_TIMEOUT_MS).emitWithAck('room:join', { nickname, code, clientId: getClientId() }),
      ),
    [enter],
  );

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      // 방에 있던 중 끊겼다가 다시 연결됨 → 같은 자리로 복귀 (서버가 clientId 로 같은 플레이어를 찾는다)
      const code = roomCode.current;
      if (!code) return;
      void requestJoin(nicknameRef.current, code).then((result) => {
        if (result.ok || roomCode.current !== code) return;
        exitRoom();
        toast(`방에 다시 들어가지 못했어요. ${result.error}`, 'warn');
      });
    };
    // 끊겨도 방 화면은 유지하고 '다시 연결 중' 을 보여 준다
    const onDisconnect = () => setConnected(false);
    const onRoomUpdate = (next: RoomState) => {
      latestRoom.current = next;
      if (next.code === roomCode.current) setRoom(next);
    };
    const onMatched = (payload: JoinedPayload) => {
      if (!roomCode.current && !entering.current) return;
      roomCode.current = payload.room.code;
      setMyId(payload.playerId);
      setRoom(payload.room);
      setRoomParam(payload.room.code);
    };
    const onNotice = (notice: Notice) => toast(notice.message, notice.kind);
    const onLeft = (notice: Notice) => {
      // 다른 탭이 같은 플레이어로 들어와 이 탭이 밀려남 → 이 탭은 새 플레이어 ID 로 새로 시작
      resetClientId();
      exitRoom();
      toast(notice.message, notice.kind);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:update', onRoomUpdate);
    socket.on('room:matched', onMatched);
    socket.on('room:notice', onNotice);
    socket.on('room:left', onLeft);
    setConnected(socket.connected);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:update', onRoomUpdate);
      socket.off('room:matched', onMatched);
      socket.off('room:notice', onNotice);
      socket.off('room:left', onLeft);
    };
  }, [exitRoom, requestJoin, toast]);

  const createRoom = useCallback(
    async (nickname: string, gameId: GameId) => {
      const result = await enter(nickname, () =>
        socket.timeout(ACK_TIMEOUT_MS).emitWithAck('room:create', { nickname, gameId, clientId: getClientId() }),
      );
      if (!result.ok) toast(result.error, 'warn');
      return result.ok;
    },
    [enter, toast],
  );

  const joinRoom = useCallback(
    async (nickname: string, code: string) => {
      const result = await requestJoin(nickname, code);
      if (!result.ok) toast(result.error, 'warn');
      return result.ok;
    },
    [requestJoin, toast],
  );

  const quickJoin = useCallback(
    async (nickname: string, gameId: GameId) => {
      const result = await enter(nickname, () =>
        socket.timeout(ACK_TIMEOUT_MS).emitWithAck('room:quick', {
          nickname,
          gameId,
          clientId: getClientId(),
        }),
      );
      if (!result.ok) toast(result.error, 'warn');
      return result.ok;
    },
    [enter, toast],
  );

  const leaveRoom = useCallback(() => {
    socket.emit('room:leave');
    exitRoom();
  }, [exitRoom]);

  const setReady = useCallback((ready: boolean) => {
    socket.emit('room:ready', ready);
  }, []);

  return { connected, room, myId, toasts, createRoom, quickJoin, joinRoom, leaveRoom, setReady };
}
