import { supabase } from '@/integrations/supabase/client';

export type EventType = 'checkin' | 'spin' | 'magic_box';

export interface CheckinConfig { interval_hours: number; reward: number }
export interface SpinSegment { label: string; amount: number; color: string }
export interface SpinConfig { interval_hours: number; segments: SpinSegment[] }
export type SpinForcedMode = 'random' | 'force_win' | 'force_lose';
export const DEFAULT_SPIN_SEGMENTS: SpinSegment[] = [
  { label: 'Lose', amount: 0, color: '#ef4444' },
  { label: '$100.00', amount: 100, color: '#10b981' },
  { label: 'Lose', amount: 0, color: '#ef4444' },
  { label: 'Lose', amount: 0, color: '#ef4444' },
  { label: '$500.00', amount: 500, color: '#f59e0b' },
];

export interface SpinOutcomeOverride {
  override_id: string | null;
  forced_mode: SpinForcedMode;
  target_position: number | null;
  custom_win_amount: number | null;
}

export interface ResolvedSpinOutcome {
  position: number;
  amount: number;
  label: string;
  segments: SpinSegment[];
}

/** Parses legacy spin labels whose numeric payout predates the amount field. */
export function segmentAmount(label: string): number {
  const m = String(label ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

export function spinSegmentAmount(segment: SpinSegment): number {
  if (Number.isFinite(segment.amount) && segment.amount !== 0) {
    return Math.max(0, segment.amount);
  }
  if (segment.label.trim().toLowerCase() === 'win') return 0;
  return Math.max(0, segmentAmount(segment.label));
}

export function displaySpinSegmentLabel(segment: SpinSegment): string {
  const amount = spinSegmentAmount(segment);
  return amount > 0 ? `$${amount.toFixed(2)}` : segment.label || 'Lose';
}

export function resolveSpinOutcome(
  segments: SpinSegment[],
  override: SpinOutcomeOverride | null,
  random: () => number = Math.random,
): ResolvedSpinOutcome {
  if (segments.length === 0) throw new Error('The spin wheel has no segments');

  let position: number;
  let amount: number;
  if (override?.forced_mode === 'force_win') {
    position = override.target_position ?? 0;
    const segment = segments[position - 1];
    if (!segment || spinSegmentAmount(segment) <= 0) {
      throw new Error('The forced win position is not a winning wheel segment');
    }
    amount = override.custom_win_amount ?? spinSegmentAmount(segment);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('The forced win amount must be greater than zero');
    }
  } else if (override?.forced_mode === 'force_lose') {
    const losingPositions = segments
      .map((segment, index) => spinSegmentAmount(segment) <= 0 ? index + 1 : null)
      .filter((candidate): candidate is number => candidate !== null);
    if (losingPositions.length === 0) {
      throw new Error('The spin wheel has no losing segments');
    }
    position = override.target_position ?? losingPositions[Math.floor(random() * losingPositions.length)] ?? 0;
    if (!losingPositions.includes(position)) {
      throw new Error('The forced lose position is not a losing wheel segment');
    }
    amount = 0;
  } else {
    position = Math.floor(random() * segments.length) + 1;
    amount = spinSegmentAmount(segments[position - 1]);
  }

  const selectedSegment = segments[position - 1];
  const resultLabel = amount > 0 ? `$${amount.toFixed(2)}` : displaySpinSegmentLabel(selectedSegment);
  const displaySegments = segments.map((segment, index) => {
    if (index !== position - 1 || amount <= 0) {
      return { ...segment, label: displaySpinSegmentLabel(segment) };
    }
    return { ...segment, amount, label: resultLabel };
  });

  return { position, amount, label: resultLabel, segments: displaySegments };
}

export function getSpinAngleForPosition(position: number, segmentCount: number, currentAngle = 0): number {
  if (!Number.isInteger(position) || position < 1 || position > segmentCount) {
    throw new Error('The target wheel position is out of range');
  }
  const segmentDegrees = 360 / segmentCount;
  const centerOffset = 360 - ((position - 1) * segmentDegrees + segmentDegrees / 2);
  const fullTurns = Math.ceil(currentAngle / 360) + 7;
  return fullTurns * 360 + centerOffset;
}
export interface MagicTier { key: string; label: string; amount: number; icon: string }
export interface MagicBoxConfig { interval_hours: number; tiers: MagicTier[]; image_url?: string }
export interface MagicBoxOutcomeAssignment {
  assignment_id?: string;
  target_tier: string | null;
  target_box_position: number | null;
  custom_reward_amount: number | null;
}
export interface ResolvedMagicBoxOutcome {
  position: number;
  tier: MagicTier;
  amount: number;
  label: string;
}

export function resolveMagicBoxOutcome(
  tiers: MagicTier[],
  assignment: MagicBoxOutcomeAssignment,
): ResolvedMagicBoxOutcome {
  if (tiers.length === 0) throw new Error('The Magic Box has no configured tiers');

  const positionIndex = assignment.target_box_position === null
    ? -1
    : assignment.target_box_position - 1;
  const positionMatchesTier = positionIndex >= 0
    && positionIndex < tiers.length
    && (!assignment.target_tier || tiers[positionIndex].key === assignment.target_tier);
  const index = positionMatchesTier
    ? positionIndex
    : assignment.target_tier
      ? tiers.findIndex(tier => tier.key === assignment.target_tier)
      : assignment.target_box_position === null
        ? 0
        : -1;
  const tier = tiers[index];
  if (!tier) throw new Error('The assigned Magic Box tier is no longer configured');

  const amount = assignment.custom_reward_amount ?? tier.amount;
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error('The Magic Box reward amount must be zero or greater');
  }

  return {
    position: index + 1,
    tier,
    amount,
    label: amount === 0 ? 'Lose' : tier.label,
  };
}

export interface EventConfig {
  id: string;
  event_type: EventType;
  enabled: boolean;
  config: CheckinConfig | SpinConfig | MagicBoxConfig | any;
}

export interface EventAssignment {
  id: string;
  user_id: string;
  user_name: string;
  event_type: EventType;
  forced_outcome: string | null;
  position?: number | null;
  submission_position?: number | null;
  forced_mode?: SpinForcedMode;
  target_position?: number | null;
  custom_win_amount?: number | null;
  consumed?: boolean;
  target_tier?: string | null;
  target_box_position?: number | null;
  custom_reward_amount?: number | null;
  tax_amount?: number | null;
  withdraw_enabled?: boolean;
}

export interface EventClaim {
  id: string;
  user_id: string;
  event_type: EventType;
  amount: number;
  result: string;
  claimed_at: string;
}

const EVENT_CONFIG_COLUMNS = 'id,event_type,enabled,config';
const EVENT_ASSIGNMENT_COLUMNS = 'id,user_id,user_name,event_type,forced_outcome,position,submission_position,forced_mode,target_position,custom_win_amount,consumed,target_tier,target_box_position,custom_reward_amount,tax_amount,withdraw_enabled';
const EVENT_CLAIM_COLUMNS = 'id,user_id,event_type,amount,result,claimed_at';

export async function fetchEventConfigs(): Promise<EventConfig[]> {
  const { data, error } = await supabase.from('event_configs').select(EVENT_CONFIG_COLUMNS);
  if (error) { console.error(error); return []; }
  return (data || []) as any;
}

export async function assignSpinEvent(
  userId: string,
  userName: string,
  submissionPosition: number | null,
  forcedMode: SpinForcedMode,
  targetPosition: number | null,
  customWinAmount: number | null,
): Promise<void> {
  const { error } = await supabase
    .from('event_assignments')
    .upsert({
      user_id: userId,
      user_name: userName,
      event_type: 'spin',
      forced_outcome: null,
      position: submissionPosition,
      submission_position: submissionPosition,
      forced_mode: forcedMode,
      target_position: targetPosition,
      custom_win_amount: customWinAmount,
      consumed: false,
    }, { onConflict: 'user_id,event_type' });
  if (error) throw error;
}

export async function assignMagicBoxEvent(
  userId: string,
  userName: string,
  submissionPosition: number | null,
  targetTier: string,
  targetBoxPosition: number,
  customRewardAmount: number,
): Promise<void> {
  const { error } = await supabase
    .from('event_assignments')
    .upsert({
      user_id: userId,
      user_name: userName,
      event_type: 'magic_box',
      forced_outcome: targetTier,
      position: submissionPosition,
      submission_position: submissionPosition,
      target_tier: targetTier,
      target_box_position: targetBoxPosition,
      custom_reward_amount: customRewardAmount,
      consumed: false,
      tax_amount: null,
    }, { onConflict: 'user_id,event_type' });
  if (error) throw error;
}

export async function consumeSpinOutcomeAssignment(): Promise<SpinOutcomeOverride> {
  const { data, error } = await supabase.rpc('consume_spin_outcome_assignment');
  if (error) throw error;
  const assignment = data?.[0];
  if (!assignment) {
    return {
      override_id: null,
      forced_mode: 'random',
      target_position: null,
      custom_win_amount: null,
    };
  }
  return {
    override_id: assignment.assignment_id,
    forced_mode: assignment.forced_mode === 'force_win' || assignment.forced_mode === 'force_lose'
      ? assignment.forced_mode
      : 'random',
    target_position: assignment.target_position,
    custom_win_amount: assignment.custom_win_amount,
  };
}

export async function consumeMagicBoxAssignment(): Promise<MagicBoxOutcomeAssignment> {
  const { data, error } = await supabase.rpc('consume_magic_box_assignment');
  if (error) throw error;
  const assignment = data?.[0];
  if (!assignment) throw new Error('No active Magic Box assignment is available');
  return {
    assignment_id: assignment.assignment_id,
    target_tier: assignment.target_tier,
    target_box_position: assignment.target_box_position,
    custom_reward_amount: assignment.custom_reward_amount,
  };
}

export async function updateEventConfig(eventType: EventType, updates: Partial<Pick<EventConfig, 'enabled' | 'config'>>) {
  const { error } = await supabase.from('event_configs').update(updates as any).eq('event_type', eventType);
  if (error) throw error;
}

export async function fetchEventAssignments(): Promise<EventAssignment[]> {
  const { data, error } = await supabase.from('event_assignments').select(EVENT_ASSIGNMENT_COLUMNS);
  if (error) { console.error(error); return []; }
  return (data || []) as any;
}

export async function assignEvent(
  userId: string,
  userName: string,
  eventType: EventType,
  forcedOutcome: string | null = null,
  position: number | null = null,
  taxAmount: number | null = null,
) {
  const { error } = await supabase.from('event_assignments').upsert(
    { user_id: userId, user_name: userName, event_type: eventType, forced_outcome: forcedOutcome, position, tax_amount: taxAmount } as any,
    { onConflict: 'user_id,event_type' }
  );
  if (error) throw error;
}

export async function unassignEvent(userId: string, eventType: EventType) {
  const { error } = await supabase.from('event_assignments').delete().eq('user_id', userId).eq('event_type', eventType);
  if (error) throw error;
}

/** Admin switch: turn the reward Withdraw option on/off for an assigned event. */
export async function setWithdrawEnabled(assignmentId: string, enabled: boolean) {
  const { error } = await supabase
    .from('event_assignments')
    .update({ withdraw_enabled: enabled } as any)
    .eq('id', assignmentId);
  if (error) throw error;
}

export async function fetchUserAssignments(userId: string): Promise<EventAssignment[]> {
  const { data, error } = await supabase.from('event_assignments').select(EVENT_ASSIGNMENT_COLUMNS).eq('user_id', userId);
  if (error) { console.error(error); return []; }
  return (data || []) as any;
}

export async function fetchUserClaims(userId: string): Promise<EventClaim[]> {
  const { data, error } = await supabase.from('event_claims').select(EVENT_CLAIM_COLUMNS).eq('user_id', userId).order('claimed_at', { ascending: false });
  if (error) { console.error(error); return []; }
  return (data || []) as any;
}

export async function recordClaim(userId: string, eventType: EventType, amount: number, result: string) {
  const { error } = await supabase.from('event_claims').insert({ user_id: userId, event_type: eventType, amount, result } as any);
  if (error) throw error;
}

export function getLastClaim(claims: EventClaim[], eventType: EventType): EventClaim | null {
  return claims.find(c => c.event_type === eventType) || null;
}

export function nextAvailableAt(lastClaimAt: string | null, intervalHours: number): number {
  if (!lastClaimAt) return 0;
  const last = new Date(lastClaimAt).getTime();
  return last + intervalHours * 3600 * 1000;
}

/** Locally-persisted record of assignments the user has already played.
 *  The assignment row itself stays in the DB until an admin deletes it,
 *  so the event card remains visible — just not playable again. */
const doneKey = (userId: string) => `dm_event_done_${userId}`;

export function readPlayedKeys(userId: string): string[] {
  if (!userId) return [];
  try { return JSON.parse(localStorage.getItem(doneKey(userId)) || '[]'); } catch { return []; }
}

export function markAssignmentPlayed(userId: string, eventType: string, assignmentId: string): string[] {
  const next = Array.from(new Set([...readPlayedKeys(userId), `${eventType}:${assignmentId}`])).slice(-50);
  try { localStorage.setItem(doneKey(userId), JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

export function isAssignmentPlayed(userId: string, eventType: string, assignmentId: string): boolean {
  return readPlayedKeys(userId).includes(`${eventType}:${assignmentId}`);
}