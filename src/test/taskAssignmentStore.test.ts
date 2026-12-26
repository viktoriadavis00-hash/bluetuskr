import { getPremiumTaskAssignmentForPosition, type PremiumTaskAssignment } from '@/lib/taskAssignmentStore';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const assignment = (overrides: Partial<PremiumTaskAssignment> = {}): PremiumTaskAssignment => ({
  id: 'premium-1',
  userId: 'user-1',
  group: 'Day 1 A',
  position: 3,
  product: { name: 'Camera Drone 4K', amount: 100, commission: 1 },
  status: 'pending',
  used: false,
  createdAt: '',
  ...overrides,
});

describe('premium task assignment position matching', () => {
  it('returns only an active assignment for the exact user, group, and position', () => {
    const expected = assignment();
    const assignments = [
      assignment({ id: 'other-user', userId: 'user-2' }),
      assignment({ id: 'other-group', group: 'Day 1 B' }),
      assignment({ id: 'other-position', position: 4 }),
      assignment({ id: 'already-used', status: 'used', used: true }),
      expected,
    ];

    expect(getPremiumTaskAssignmentForPosition(assignments, 'user-1', 'Day 1 A', 3)).toBe(expected);
  });

  it('does not match consumed or otherwise unassigned positions', () => {
    expect(getPremiumTaskAssignmentForPosition([
      assignment({ status: 'used', used: true }),
    ], 'user-1', 'Day 1 A', 3)).toBeUndefined();
    expect(getPremiumTaskAssignmentForPosition([
      assignment(),
    ], 'user-1', 'Day 1 A', 2)).toBeUndefined();
  });
});
