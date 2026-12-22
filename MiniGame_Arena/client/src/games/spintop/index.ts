import { SPINTOP } from '@arena/shared';
import type { ClientGameModule } from '../types';
import { SpinTopIcon } from './SpinTopIcon';
import { SpinTopView } from './SpinTopView';

export const spinTopModule: ClientGameModule<'spintop'> = {
  id: 'spintop',
  meta: {
    title: '팽이 대전',
    tagline: '부딪히고 튕겨내라! 원형 경기장 밖으로 상대 팽이를 밀어내는 실시간 배틀',
    tags: ['실시간', '1 vs 1', '링아웃'],
    accent: '#22d3ee',
    controls: [
      { keys: ['←', '↑', '↓', '→'], label: '이동' },
      { keys: ['SPACE'], label: '돌진' },
    ],
    rules: [
      '상대 팽이를 경기장 밖으로 밀어내면 승리',
      `돌진 중에 부딪히면 넉백 ${SPINTOP.DASH_HIT_MULT}배 (쿨다운 ${SPINTOP.DASH_COOLDOWN_SEC}초)`,
      `${SPINTOP.SHRINK_START_SEC}초가 지나면 경기장이 점점 줄어듭니다`,
      `${SPINTOP.TIME_LIMIT_SEC}초가 끝나면 중앙에 더 가까운 쪽이 판정승`,
      '휴대폰에서는 화면 왼쪽 조이스틱으로 이동, 오른쪽 버튼으로 돌진',
    ],
    Icon: SpinTopIcon,
  },
  View: SpinTopView,
  describeResult(result, outcome) {
    if (result.reason === 'forfeit') return '상대가 나가서 부전승!';
    if (result.reason === 'timeout') {
      if (outcome === 'draw') return '시간 종료 — 무승부!';
      return outcome === 'win' ? '시간 종료 — 중앙을 지켜 판정승!' : '시간 종료 — 판정패';
    }
    if (outcome === 'draw') return '둘 다 동시에 링 밖으로 떨어졌어요!';
    return outcome === 'win' ? '상대 팽이를 링 밖으로 날려버렸어요!' : '링 밖으로 밀려났어요…';
  },
};
