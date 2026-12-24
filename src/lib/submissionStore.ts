import { supabase } from '@/integrations/supabase/client';
import { MEMBERSHIP_LABELS, TASK_PROFIT_RANGES, type MembershipLevel } from '@/types/membership';

export interface ProductSubmissionRecord {
  id: string;
  userId: string;
  productName: string;
  productImage: string;
  cost: number;
  commission: number;
  profit: number;
  rating?: number;
  review?: string;
  submittedAt: string;
  group: string;
  isPremium: boolean;
}

export interface PendingProduct {
  userId: string;
  productName: string;
  productImage: string;
  cost: number;
  commission: number;
  profit: number;
  group: string;
  isPremium: boolean;
  productIndex: number;
  createdAt: string;
  secondProduct?: {
    name: string;
    image: string;
    cost: number;
    profit: number;
  };
}

export function calculatePremiumComboProfit(primaryCost: number, secondaryCost: number, commission: number): number {
  const primaryProfit = +(primaryCost * commission / 100).toFixed(2);
  const secondaryProfit = +(secondaryCost * commission / 100).toFixed(2);
  return +(primaryProfit + secondaryProfit).toFixed(2);
}

export function getTaskSetProfitRangeError({
  previousSubmissions,
  currentProfit,
  currentIsPremium,
  membership,
  submissionLimit,
}: {
  previousSubmissions: Pick<ProductSubmissionRecord, 'profit' | 'isPremium'>[];
  currentProfit: number;
  currentIsPremium: boolean;
  membership: MembershipLevel;
  submissionLimit: number;
}): string | null {
  if (
    previousSubmissions.length + 1 < submissionLimit ||
    currentIsPremium ||
    previousSubmissions.some(submission => submission.isPremium)
  ) {
    return null;
  }

  const regularProfit = +(
    previousSubmissions
      .filter(submission => !submission.isPremium)
      .reduce((total, submission) => total + submission.profit, 0) +
    currentProfit
  ).toFixed(2);
  const range = TASK_PROFIT_RANGES[membership];
  if (regularProfit >= range.min && regularProfit <= range.max) return null;

  return `Regular product profit $${regularProfit.toFixed(2)} is outside the allowed range ($${range.min}–$${range.max}) for ${MEMBERSHIP_LABELS[membership]} members. Please contact support.`;
}

function mapRow(row: any): ProductSubmissionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    productName: row.product_name,
    productImage: row.product_image,
    cost: Number(row.cost),
    commission: Number(row.commission),
    profit: Number(row.profit),
    rating: row.rating ?? undefined,
    review: row.review || undefined,
    submittedAt: row.submitted_at,
    group: row.group,
    isPremium: row.is_premium,
  };
}

// In-memory cache
let _cache: ProductSubmissionRecord[] = [];
let _loaded = false;

const SUBMISSION_COLUMNS = 'id,user_id,product_name,product_image,cost,commission,profit,rating,review,submitted_at,group,is_premium';

function mergeRows(rows: ProductSubmissionRecord[], userIds?: string[]) {
  if (userIds?.length) {
    const ids = new Set(userIds);
    _cache = _cache.filter(s => !ids.has(s.userId)).concat(rows);
  } else {
    _cache = rows;
  }
  _cache.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  _loaded = true;
}

export async function loadSubmissions(userId?: string): Promise<ProductSubmissionRecord[]> {
  let query = supabase
    .from('submissions')
    .select(SUBMISSION_COLUMNS)
    .order('submitted_at', { ascending: false });

  if (userId) {
    query = query.eq('user_id', userId).limit(250);
  } else {
    query = query.limit(1000);
  }

  const { data, error } = await query;
  if (error) { console.error('Error fetching submissions:', error); return userId ? _cache.filter(s => s.userId === userId) : _cache; }

  const rows = (data || []).map(mapRow);
  mergeRows(rows, userId ? [userId] : undefined);
  return userId ? _cache.filter(s => s.userId === userId) : _cache;
}

export async function loadSubmissionsForUsers(userIds: string[]): Promise<ProductSubmissionRecord[]> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const { data, error } = await supabase
    .from('submissions')
    .select(SUBMISSION_COLUMNS)
    .in('user_id', uniqueIds)
    .order('submitted_at', { ascending: false })
    .limit(Math.min(Math.max(uniqueIds.length * 250, 250), 5000));

  if (error) {
    console.error('Error fetching submissions for users:', error);
    const idSet = new Set(uniqueIds);
    return _cache.filter(s => idSet.has(s.userId));
  }

  const rows = (data || []).map(mapRow);
  mergeRows(rows, uniqueIds);
  const idSet = new Set(uniqueIds);
  return _cache.filter(s => idSet.has(s.userId));
}

// Sync getter
export function getSubmissions(): ProductSubmissionRecord[] {
  return _cache;
}

export function saveSubmissions(_subs: ProductSubmissionRecord[]): void {
  // No-op
}

// Delete all submissions for a user from cloud
export async function deleteUserSubmissions(userId: string): Promise<boolean> {
  const { error } = await supabase
    .from('submissions')
    .delete()
    .eq('user_id', userId);
  if (error) { console.error('Error deleting submissions:', error); return false; }
  _cache = _cache.filter(s => s.userId !== userId);
  return true;
}

export async function addSubmission(sub: Omit<ProductSubmissionRecord, 'id'> & { id?: string }): Promise<ProductSubmissionRecord | null> {
  const { data, error } = await supabase
    .from('submissions')
    .insert({
      user_id: sub.userId,
      product_name: sub.productName,
      product_image: sub.productImage,
      cost: sub.cost,
      commission: sub.commission,
      profit: sub.profit,
      rating: sub.rating ?? null,
      review: sub.review || '',
      submitted_at: sub.submittedAt,
      group: sub.group,
      is_premium: sub.isPremium,
    })
    .select(SUBMISSION_COLUMNS)
    .single();
  if (error) { console.error('Error adding submission:', error); return null; }
  const mapped = mapRow(data);
  _cache.unshift(mapped);
  return mapped;
}

export function getUserSubmissions(userId: string): ProductSubmissionRecord[] {
  return getSubmissions().filter(s => s.userId === userId);
}

export function getTodaySubmissions(userId: string): ProductSubmissionRecord[] {
  const today = new Date().toISOString().split('T')[0];
  return getSubmissions().filter(s => s.userId === userId && s.submittedAt?.startsWith(today));
}

export function getGroupSubmissions(userId: string, group: string): ProductSubmissionRecord[] {
  if (!group) return [];
  return getSubmissions().filter(s => s.userId === userId && s.group === group);
}

// Pending product helpers (keep in localStorage - temporary per-session)
const PENDING_KEY = 'dm_pending_product';

export function getPendingProduct(userId: string): PendingProduct | null {
  try {
    const data = localStorage.getItem(PENDING_KEY);
    if (!data) return null;
    const pending: PendingProduct = JSON.parse(data);
    return pending.userId === userId ? pending : null;
  } catch { return null; }
}

export function setPendingProduct(pending: PendingProduct): void {
  localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
}

export function clearPendingProduct(userId: string): void {
  const pending = getPendingProduct(userId);
  if (pending) localStorage.removeItem(PENDING_KEY);
}

// Hold amount helpers
const HOLD_KEY = 'dm_hold_amount';

export interface HoldData {
  userId: string;
  amount: number;
  productName: string;
  productIndex: number;
}

export function getHoldAmount(userId: string): HoldData | null {
  try {
    const data = localStorage.getItem(HOLD_KEY);
    if (!data) return null;
    const hold: HoldData = JSON.parse(data);
    return hold.userId === userId ? hold : null;
  } catch { return null; }
}

export function setHoldAmount(hold: HoldData): void {
  localStorage.setItem(HOLD_KEY, JSON.stringify(hold));
}

export function clearHoldAmount(userId: string): void {
  const hold = getHoldAmount(userId);
  if (hold) localStorage.removeItem(HOLD_KEY);
}

// Negative balance flags
const NEGATIVE_CLEARED_KEY = 'dm_negative_cleared';

export function isNegativeCleared(userId: string): boolean {
  try {
    const data = localStorage.getItem(NEGATIVE_CLEARED_KEY);
    if (!data) return false;
    const parsed = JSON.parse(data);
    return parsed.userId === userId && parsed.cleared === true;
  } catch { return false; }
}

export function setNegativeCleared(userId: string): void {
  localStorage.setItem(NEGATIVE_CLEARED_KEY, JSON.stringify({ userId, cleared: true }));
}

export function clearNegativeFlag(userId: string): void {
  try {
    const data = localStorage.getItem(NEGATIVE_CLEARED_KEY);
    if (data) {
      const parsed = JSON.parse(data);
      if (parsed.userId === userId) localStorage.removeItem(NEGATIVE_CLEARED_KEY);
    }
  } catch {}
}

export { loadSubmissions as refreshSubmissions };
