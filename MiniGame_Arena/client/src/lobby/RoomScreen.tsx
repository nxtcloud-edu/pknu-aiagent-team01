import { useCallback, useEffect, useState } from 'react';
import type { GameId, GameInputMap, GameInputPayload, GameStateMap, RoomState, RoomStatus } from '@arena/shared';
import { getGameModule } from '../games/registry';
import { subscribeGameState } from '../net/gameStream';
import { socket } from '../net/socket';
import { GameHeader } from './GameHeader';
import { CountdownOverlay, GoOverlay, ReconnectOverlay, ResultOverlay } from './Overlays';
import { WaitingRoom } from './WaitingRoom';

interface Props {
  room: RoomState;
  myId: string;
  connected: boolean;
  onReady: (ready: boolean) => void;
  onLeave: () => void;
}

/** 방 화면: 대기실 ↔ 게임 화면(+카운트다운/결과 오버레이) 전환. 게임별 화면은 레지스트리에서 꺼낸다. */
export function RoomScreen({ room, myId, connected, onReady, onLeave }: Props) {
  const { code, gameId, round, status } = room;
  const mod = getGameModule(gameId);
  const showGo = useGoFlash(status);

  const subscribe = useCallback(
    (listener: (state: GameStateMap[GameId]) => void) =>
      subscribeGameState((payload) => {
        if (payload.code === code && payload.gameId === gameId && payload.round === round) listener(payload.state);
      }),
    [code, gameId, round],
  );

  // 입력은 끊긴 동안 쌓아 두지 않는다 (재연결 후 현재 입력을 다시 보냄)
  const sendInput = useCallback(
    (input: GameInputMap[GameId]) => {
      const payload = { gameId, input } as GameInputPayload;
      // 클릭 목적지와 단발 기술은 다음 프레임에 재전송되지 않는다.
      if ((gameId === 'skillshot' || (gameId === 'fencing' && 'action' in input)) && socket.connected)
        socket.emit('game:input', payload);
      else socket.volatile.emit('game:input', payload);
    },
    [gameId],
  );

  if (status === 'waiting') {
    return (
      <>
        <WaitingRoom room={room} myId={myId} onReady={onReady} onLeave={onLeave} />
        {!connected && <ReconnectOverlay />}
      </>
    );
  }

  const View = mod.View;
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <GameHeader room={room} myId={myId} title={mod.meta.title} onLeave={onLeave} />
      <main className="relative min-h-0 flex-1">
        <View key={code + ':' + round} room={room} myId={myId} subscribe={subscribe} sendInput={sendInput} />
        {status === 'countdown' && <CountdownOverlay value={room.countdown} />}
        {showGo && <GoOverlay />}
        {status === 'finished' && (
          <ResultOverlay room={room} myId={myId} describe={mod.describeResult} onReady={onReady} onLeave={onLeave} />
        )}
      </main>
      {!connected && <ReconnectOverlay />}
    </div>
  );
}

/** countdown → playing 으로 바뀌는 순간 GO! 를 잠깐 보여준다 */
function useGoFlash(status: RoomStatus): boolean {
  const [prev, setPrev] = useState(status);
  const [go, setGo] = useState(false);
  if (prev !== status) {
    setPrev(status);
    setGo(prev === 'countdown' && status === 'playing');
  }
  useEffect(() => {
    if (!go) return;
    const timer = window.setTimeout(() => setGo(false), 800);
    return () => window.clearTimeout(timer);
  }, [go]);
  return go;
}
