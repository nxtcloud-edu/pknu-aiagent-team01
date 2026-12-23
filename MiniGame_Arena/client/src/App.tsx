import { useEffect, useRef, useState } from 'react';
import { LobbyScreen } from './lobby/LobbyScreen';
import { NicknameScreen } from './lobby/NicknameScreen';
import { RoomScreen } from './lobby/RoomScreen';
import { clearSessionNickname, loadLastNickname, loadSessionNickname, saveNickname } from './lobby/nickname';
import { readRoomParam, setRoomParam } from './net/roomUrl';
import { useArena } from './net/useArena';
import { Toasts } from './ui/Toasts';

export default function App() {
  const arena = useArena();
  const { connected, room, myId, joinRoom } = arena;
  const [nickname, setNickname] = useState(loadSessionNickname);
  const [inviteCode] = useState(readRoomParam);
  const joining = useRef(false);

  // 초대 링크(?room=CODE)로 들어왔거나 새로고침·재연결된 경우 자동으로 방에 입장
  useEffect(() => {
    if (!nickname || !connected || room || joining.current) return;
    const code = readRoomParam();
    if (!code) return;
    joining.current = true;
    void joinRoom(nickname, code).then((ok) => {
      joining.current = false;
      if (!ok) setRoomParam(null);
    });
  }, [nickname, connected, room, joinRoom]);

  const submitNickname = (name: string) => {
    saveNickname(name);
    setNickname(name);
  };

  const changeNickname = () => {
    clearSessionNickname();
    setNickname('');
  };

  let screen;
  if (!nickname) {
    screen = <NicknameScreen initialName={loadLastNickname()} inviteCode={inviteCode} onSubmit={submitNickname} />;
  } else if (room && myId) {
    screen = (
      <RoomScreen room={room} myId={myId} connected={connected} onReady={arena.setReady} onLeave={arena.leaveRoom} />
    );
  } else {
    screen = (
      <LobbyScreen
        nickname={nickname}
        connected={connected}
        onCreate={(gameId) => arena.createRoom(nickname, gameId)}
        onQuickJoin={(gameId) => arena.quickJoin(nickname, gameId)}
        onJoin={(code) => joinRoom(nickname, code)}
        onChangeNickname={changeNickname}
      />
    );
  }

  return (
    <>
      {screen}
      <Toasts toasts={arena.toasts} />
    </>
  );
}
