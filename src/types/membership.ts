export type MembershipLevel = 'trial' | 'normal' | 'silver' | 'gold' | 'platinum' | 'diamond';

export const MEMBERSHIP_LIMITS: Record<MembershipLevel, number> = {
  trial: 25,
  normal: 30,
  silver: 35,
  gold: 40,
  platinum: 45,
  diamond: 50,
};

export const TASK_PROFIT_RANGES: Record<MembershipLevel, { min: number; max: number }> = {
  trial: { min: 1, max: 4 },
  normal: { min: 4, max: 6 },
  silver: { min: 10, max: 15 },
  gold: { min: 25, max: 30 },
  platinum: { min: 35, max: 40 },
  diamond: { min: 45, max: 50 },
};

export const MEMBERSHIP_LABELS: Record<MembershipLevel, string> = {
  trial: 'Trial',
  normal: 'Normal',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
  diamond: 'Diamond',
};

export interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  role: 'user' | 'admin' | 'super_admin';
  membership: MembershipLevel;
  avatar?: string;
  joinedAt: string;
  referralCode?: string;
  transactionPassword?: string;
}

export interface ProductSubmission {
  id: string;
  userId: string;
  title: string;
  description: string;
  url: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  assignedBy?: string;
}

export interface TaskAssignment {
  id: string;
  userId: string;
  userName: string;
  membership: MembershipLevel;
  assignedProducts: number;
  maxProducts: number;
}
