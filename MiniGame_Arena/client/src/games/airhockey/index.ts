import { AIRHOCKEY, type GameResult } from '@arena/shared';
import type { ClientGameModule, Outcome } from '../types';
import { AirHockeyIcon } from './AirHockeyIcon';
import { AirHockeyView } from './AirHockeyView';

export const airHockeyModule: ClientGameModule<'airhockey'> = {
  id: 'airhockey',
  meta: {
    title: '에어하키',
    tagline: `미끄러지는 퍽을 받아쳐 상대 골문에 꽂아라! 먼저 ${AIRHOCKEY.WIN_SCORE}골을 넣으면 이기는 실시간 대결`,
    tags: ['실시간', '1 vs 1', `${AIRHOCKEY.WIN_SCORE}골 선승`],
    accent: '#a78bfa',
    // 둥근 말렛은 돌려도 티가 나지 않아서 위아래로 띄운다
    iconMotion: 'animate-float',
    controls: [
      { keys: ['←', '↑', '↓', '→'], label: '이동' },
      { keys: ['SPACE'], label: '스매시' },
    ],
    rules: [
      `퍽을 상대 골문에 넣으면 1점, 먼저 ${AIRHOCKEY.WIN_SCORE}점을 내면 승리`,
      `스매시: 누르고 있는 방향으로 돌진하며 퍽을 그 방향으로 강하게 날립니다 (쿨다운 ${AIRHOCKEY.SMASH_COOLDOWN_SEC}초)`,
      '방향을 입력하지 않고 스매시하면 퍽 쪽으로 돌진합니다',
      '말렛은 센터라인을 넘어 상대 진영으로 갈 수 없고, 골을 내준 쪽에서 퍽이 다시 나옵니다',
      `${AIRHOCKEY.TIME_LIMIT_SEC}초가 끝나면 점수가 높은 쪽이 이깁니다. 동점이면 연장전에서 먼저 득점한 쪽이 이기고, ${AIRHOCKEY.OVERTIME_SEC}초간 득점이 없으면 무승부입니다`,
      '휴대폰에서는 화면 왼쪽 조이스틱으로 이동, 오른쪽 버튼으로 스매시',
    ],
    Icon: AirHockeyIcon,
  },
  View: AirHockeyView,
  describeResult,
};

function describeResult(result: GameResult, outcome: Outcome): string {
  if (result.reason === 'forfeit') return '상대가 나가서 부전승!';
  const score = scoreLine(result, outcome);
  if (result.reason === 'goldengoal') {
    return outcome === 'win' ? `${score}연장전 골든골로 승리!` : `${score}연장전 골든골을 내줬어요…`;
  }
  if (result.reason === 'timeout') {
    if (outcome === 'draw') return `${score}연장전까지 승부가 나지 않았어요!`;
    return outcome === 'win' ? `${score}시간 종료 — 리드를 지켜 판정승!` : `${score}시간 종료 — 판정패`;
  }
  return outcome === 'win'
    ? `${score}먼저 ${AIRHOCKEY.WIN_SCORE}골을 넣었어요!`
    : `${score}상대가 먼저 ${AIRHOCKEY.WIN_SCORE}골을 넣었어요…`;
}

/** 내 점수를 앞에 둔 최종 스코어 (이긴 쪽이 항상 점수가 높다) */
function scoreLine(result: GameResult, outcome: Outcome): string {
  if (!result.score) return '';
  const high = Math.max(...result.score);
  const low = Math.min(...result.score);
  return outcome === 'lose' ? `${low} : ${high} · ` : `${high} : ${low} · `;
}
