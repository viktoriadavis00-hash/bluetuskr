import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import {
  getSpinAngleForPosition,
  resolveSpinOutcome,
  type SpinSegment,
} from '@/lib/rewardsStore';

const segments: SpinSegment[] = [
  { label: 'Lose', amount: 0, color: '#ef4444' },
  { label: '$100.00', amount: 100, color: '#10b981' },
  { label: 'Lose', amount: 0, color: '#ef4444' },
  { label: 'Lose', amount: 0, color: '#ef4444' },
  { label: '$500.00', amount: 500, color: '#f59e0b' },
];

describe('Spin & Win forced outcomes', () => {
  it('uses natural random selection across all wheel positions without an override', () => {
    const outcome = resolveSpinOutcome(segments, null, () => 0.25);

    expect(outcome.position).toBe(2);
    expect(outcome.amount).toBe(100);
  });

  it('uses the exact configured amount and position for a forced win', () => {
    const outcome = resolveSpinOutcome(segments, {
      override_id: 'override-1',
      forced_mode: 'force_win',
      target_position: 5,
      custom_win_amount: 725.5,
    });

    expect(outcome.position).toBe(5);
    expect(outcome.amount).toBe(725.5);
    expect(outcome.label).toBe('$725.50');
    expect(outcome.segments[4].label).toBe('$725.50');
  });

  it('forces a selected losing position without awarding a payout', () => {
    const outcome = resolveSpinOutcome(segments, {
      override_id: 'override-2',
      forced_mode: 'force_lose',
      target_position: 4,
      custom_win_amount: null,
    });

    expect(outcome.position).toBe(4);
    expect(outcome.amount).toBe(0);
  });

  it('chooses randomly only among losing positions for an untargeted forced loss', () => {
    const outcome = resolveSpinOutcome(segments, {
      override_id: 'override-3',
      forced_mode: 'force_lose',
      target_position: null,
      custom_win_amount: null,
    }, () => 0.99);

    expect(outcome.position).toBe(4);
    expect(outcome.amount).toBe(0);
  });

  it('points the wheel to the center of the exact one-based position', () => {
    expect(getSpinAngleForPosition(2, 5)).toBe(2772);
    expect(getSpinAngleForPosition(5, 5, 2772)).toBe(5436);
  });
});
