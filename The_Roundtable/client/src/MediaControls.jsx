import { useEffect, useReducer } from 'react';

// 점검 화면에서 면접실로 넘기는 실제 트랙에 상태를 보관한다.
function useTrack(track) {
  const [, refresh] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    if (!track) return;
    const events = ['ended', 'mute', 'unmute'];
    for (const event of events) track.addEventListener(event, refresh);
    return () => {
      for (const event of events) track.removeEventListener(event, refresh);
    };
  }, [track]);

  const available = track?.readyState === 'live';
  return {
    available,
    on: available && track.enabled && !track.muted,
    toggle() {
      if (!available) return;
      track.enabled = !track.enabled;
      refresh();
    },
  };
}

export function useMediaControls(stream) {
  const camera = useTrack(stream?.getVideoTracks()[0]);
  const mic = useTrack(stream?.getAudioTracks()[0]);
  return { camera, mic };
}

function DeviceButton({ device, label, children }) {
  const { available, on, toggle } = device;
  const action = !available ? '사용 불가' : on ? '끄기' : '켜기';
  return (
    <button
      type="button"
      className="device-button"
      aria-label={label}
      aria-pressed={on}
      title={`${label} ${action}`}
      disabled={!available}
      onClick={toggle}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
        {!on && (
          <>
            <path d="M3 3 21 21" stroke="var(--button-bg)" strokeWidth="5" />
            <path d="M3 3 21 21" />
          </>
        )}
      </svg>
      <span>{label} {!available ? '사용 불가' : on ? '켜짐' : '꺼짐'}</span>
    </button>
  );
}

export default function MediaControls({ camera, mic }) {
  return (
    <div className="media-controls" role="group" aria-label="내 장치">
      <DeviceButton device={camera} label="카메라">
        <rect x="2" y="5" width="13" height="14" rx="3" />
        <path d="m15 10 7-4v12l-7-4z" />
      </DeviceButton>
      <DeviceButton device={mic} label="마이크">
        <rect x="9" y="2" width="6" height="13" rx="3" />
        <path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6" />
      </DeviceButton>
    </div>
  );
}
