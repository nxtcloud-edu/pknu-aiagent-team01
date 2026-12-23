export const START_SECONDS = 10;

// 백그라운드 탭에서 타이머가 늦게 실행돼도 실제 경과 시간을 기준으로 표시한다.
export function startCountdown(onTick) {
  const deadline = performance.now() + START_SECONDS * 1000;
  let timer;
  function tick() {
    const ms = Math.max(0, deadline - performance.now());
    const seconds = Math.ceil(ms / 1000);
    onTick(seconds);
    if (seconds) timer = setTimeout(tick, ms - (seconds - 1) * 1000);
  }
  tick();
  return () => clearTimeout(timer);
}
