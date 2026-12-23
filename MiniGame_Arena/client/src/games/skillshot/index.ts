import { SKILLSHOT as C } from '@arena/shared';
import type { ClientGameModule } from '../types';
import { Gauntlet } from './icons';
import { SkillshotView } from './SkillshotView';

export const skillshotModule: ClientGameModule<'skillshot'> = {
  id: 'skillshot',
  meta: {
    title: 'Skillshot',
    tagline: '좁은 강을 사이에 둔 건틀릿 결투! 표식을 터뜨리고 순간이동으로 반격을 피해 보세요.',
    tags: ['실시간', '1 vs 1', '스킬 대전'],
    accent: '#64f5cd',
    iconMotion: 'animate-float',
    controls: [
      { keys: ['클릭'], label: '이동' },
      { keys: ['Q', 'W', 'E', 'R'], label: '커서 방향 발동' },
      { keys: ['1', '2', '3'], label: '증강 선택' },
    ],
    rules: [
      '상대 체력 10을 먼저 깎으면 승리! 경기장은 끝까지 같은 크기를 유지해요.',
      `Q 에너지탄 · ${C.CD.Q}초 — 피해 1, 적중 시 Q 포함 모든 쿨타임 ${C.REFUND}초 감소`,
      'W 표식 구체 · 6초 — 4초 안에 Q 또는 R을 맞히면 추가 피해 2',
      'E 순간이동 · 8초 — 커서 방향으로 짧게 이동',
      'R 파동포 · 20초 — 0.8초간 멈춰 충전한 뒤 넓은 파동으로 피해 3',
      '터치 화면에서는 탭으로 이동하고, 스킬을 선택한 뒤 발사할 곳을 탭하세요.',
      '전투 15초마다 3초간 경기가 멈춰요. 증강 3개 중 하나를 고르세요. 미선택 시 자동으로 정해지며 최대 5개까지 얻어요.',
      '기본 E는 강둑에서 멈추며, 강 도약 증강을 얻으면 E로 상대 진영에 갈 수 있어요.',
    ],
    Icon: Gauntlet,
  },
  View: SkillshotView,
  describeResult: (result, outcome) =>
    result.reason === 'forfeit'
      ? '상대가 나가서 부전승!'
      : outcome === 'draw'
        ? '동시에 마지막 일격을 맞혔어요!'
        : outcome === 'win'
          ? '마지막 일격으로 상대 건틀릿을 정지시켰어요!'
          : '상대가 먼저 결정타를 맞혔어요.',
};
