import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { getSubmissions, loadSubmissions, loadSubmissionsForUsers, deleteUserSubmissions, clearPendingProduct, clearHoldAmount, clearNegativeFlag } from '@/lib/submissionStore';
import { MEMBERSHIP_LABELS, MEMBERSHIP_LIMITS, type MembershipLevel } from '@/types/membership';
import { fetchPremiumWarehouseFromCloud, getPremiumProductsForLevel, subscribePremiumWarehouse } from './ProductWarehouse';
import { setUpgradeTarget, getUpgradeTarget, clearUpgradeTarget, getNextLevels } from '@/lib/upgradeStore';
import { toast } from 'sonner';
import { ArrowLeft, Plus, Trash2, XCircle, FileX, User, ArrowUpCircle, Search, Sparkles } from 'lucide-react';
import { assignEvent, unassignEvent, setWithdrawEnabled, fetchEventConfigs, fetchUserAssignments, type EventType, type EventAssignment, type EventConfig, type MagicTier } from '@/lib/rewardsStore';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllProfiles, adminUpdateProfile } from '@/lib/profileStore';
import {
  fetchAllPremiumTaskAssignments,
  fetchAllTaskAssignments,
  upsertMultipleAssignments,
  createPremiumTaskAssignments,
  cancelPendingPremiumTaskAssignments,
  deletePremiumTaskAssignments,
  deleteTaskAssignment,
  type PremiumTaskAssignment,
  type TaskAssignmentRecord,
} from '@/lib/taskAssignmentStore';

interface AssignedUser {
  userId: string;
  userName: string;
  membership: MembershipLevel;
  balance: number;
  totalSubmitted: number;
  maxSubmissions: number;
  premiumTasks: number;
  group: string;
  isManual: boolean;
  isTraining: boolean;
  premiumAssignments: PremiumTaskAssignment[];
}

// allUsers is fetched inside the component for fresh data

const levelGroups: Record<MembershipLevel, string[]> = {
  trial: ['Day 1 A', 'Day 1 B'],
  normal: Array.from({ length: 20 }, (_, i) => `Day ${Math.floor(i / 2) + 1} ${i % 2 === 0 ? 'A' : 'B'}`),
  silver: Array.from({ length: 20 }, (_, i) => `Day ${Math.floor(i / 2) + 1} ${i % 2 === 0 ? 'A' : 'B'}`),
  gold: Array.from({ length: 20 }, (_, i) => `Day ${Math.floor(i / 2) + 1} ${i % 2 === 0 ? 'A' : 'B'}`),
  platinum: Array.from({ length: 20 }, (_, i) => `Day ${Math.floor(i / 2) + 1} ${i % 2 === 0 ? 'A' : 'B'}`),
  diamond: Array.from({ length: 20 }, (_, i) => `Day ${Math.floor(i / 2) + 1} ${i % 2 === 0 ? 'A' : 'B'}`),
};


const membershipBadgeColor: Record<MembershipLevel, string> = {
  trial: 'bg-teal-600 text-white',
  normal: 'bg-[hsl(210,50%,35%)] text-white',
  silver: 'bg-gray-400 text-white',
  gold: 'bg-orange-500 text-white',
  platinum: 'bg-green-600 text-white',
  diamond: 'bg-blue-600 text-white',
};

export default function TaskAssignment() {
  const [cloudFunds, setCloudFunds] = useState<Record<string, { balance: number; onHold: number }>>({});
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [assignedUsers, setAssignedUsers] = useState<AssignedUser[]>([]);
  const [storageVersion, setStorageVersion] = useState(0);
  const [, setPremiumWarehouseVersion] = useState(0);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [selectedTaskUser, setSelectedTaskUser] = useState<AssignedUser | null>(null);
  const [taskSearch, setTaskSearch] = useState('');

  // Step 1: user selection
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  // Step 2: group selection
  const [selectedGroup, setSelectedGroup] = useState('');
  // Step 3: premium product (optional)
  const [premiumEnabled, setPremiumEnabled] = useState(false);
  const [premiumProductId, setPremiumProductId] = useState('');
  const [premiumPosition, setPremiumPosition] = useState('1');
  const [premiumPrice1, setPremiumPrice1] = useState('');
  const [premiumPrice2, setPremiumPrice2] = useState('');
  const [premiumCommission, setPremiumCommission] = useState('');

  // Add premium dialog
  const [addPremiumOpen, setAddPremiumOpen] = useState(false);
  const [addPremiumUserId, setAddPremiumUserId] = useState('');
  const [addPremiumProductId, setAddPremiumProductId] = useState('');
  const [addPremiumPosition, setAddPremiumPosition] = useState('');
  const [addPremiumPrice1, setAddPremiumPrice1] = useState('');
  const [addPremiumPrice2, setAddPremiumPrice2] = useState('');
  const [addPremiumCommission, setAddPremiumCommission] = useState('');

  // Upgrade target dialog
  const [upgradeTargetOpen, setUpgradeTargetOpen] = useState(false);
  const [upgradeTargetUserId, setUpgradeTargetUserId] = useState('');
  const [upgradeTargetLevel, setUpgradeTargetLevel] = useState('');

  // Event dialog (Spin & Win / Magic Box / Check-in at a submission position)
  const [eventOpen, setEventOpen] = useState(false);
  const [eventUserId, setEventUserId] = useState('');
  const [eventType, setEventType] = useState<EventType>('spin');
  const [eventPosition, setEventPosition] = useState('');
  const [eventOutcome, setEventOutcome] = useState('');
  const [eventTax, setEventTax] = useState('');
  const [eventConfigs, setEventConfigs] = useState<EventConfig[]>([]);
  const [userEvents, setUserEvents] = useState<EventAssignment[]>([]);

  const openEventDialog = async (userId: string) => {
    setEventUserId(userId);
    setEventType('spin');
    setEventPosition('');
    setEventOutcome('');
    setEventOpen(true);
    const [cfgs, assigns] = await Promise.all([fetchEventConfigs(), fetchUserAssignments(userId)]);
    setEventConfigs(cfgs);
    setUserEvents(assigns);
  };

  // Debounce ref for realtime updates
  const realtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLoadingRef = useRef(false);
  const assignedUserIdsRef = useRef<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchPremiumWarehouseFromCloud()
      .then(() => { if (active) setPremiumWarehouseVersion(version => version + 1); })
      .catch(error => {
        console.error('Unable to load premium task products:', error);
        toast.error('Failed to load premium task products');
      });
    const unsubscribe = subscribePremiumWarehouse(() => {
      if (active) setPremiumWarehouseVersion(version => version + 1);
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  // Separate loaders so one doesn't block the other
  const loadProfiles = useCallback(async () => {
    const profiles = await fetchAllProfiles();
    if (profiles.length === 0) return;
    const fundsMap: Record<string, { balance: number; onHold: number }> = {};
    const users: any[] = [];
    profiles.forEach(p => {
      fundsMap[p.user_id] = { balance: p.balance, onHold: p.on_hold_balance };
      users.push({
        id: p.user_id, name: p.name, username: p.username, email: p.email,
        membership: p.membership as MembershipLevel, status: p.status, isTraining: p.is_training,
      });
    });
    setCloudFunds(fundsMap);
    setAllUsers(users);
    return { fundsMap, users };
  }, []);

  const loadAssignments = useCallback(async (fundsMap?: Record<string, { balance: number; onHold: number }>, users?: any[]) => {
    const [dbAssignments, premiumAssignments] = await Promise.all([
      fetchAllTaskAssignments(),
      fetchAllPremiumTaskAssignments(),
    ]);
    if (dbAssignments.length === 0 && assignedUsers.length > 0) return;
    const mapped: AssignedUser[] = dbAssignments.map(a => {
      const userInfo = users?.find((u: any) => u.id === a.userId);
      const currentMembership = ((userInfo?.membership as MembershipLevel) ?? a.membership) as MembershipLevel;
      const userPremiumAssignments = premiumAssignments.filter(p => p.userId === a.userId);
      return {
        userId: a.userId, userName: a.userName, membership: currentMembership,
        balance: fundsMap?.[a.userId]?.balance ?? 0, totalSubmitted: 0,
        maxSubmissions: MEMBERSHIP_LIMITS[currentMembership],
        premiumTasks: userPremiumAssignments.filter(p => p.status === 'pending' && !p.used).length,
        group: a.group, isManual: a.isManual, isTraining: userInfo?.isTraining ?? false,
        premiumAssignments: userPremiumAssignments,
      };
    });
    setAssignedUsers(mapped);
    await loadSubmissionsForUsers(mapped.map(a => a.userId));
  }, []);

  const loadCloudData = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    try {
      const result = await loadProfiles();
      await loadAssignments(result?.fundsMap, result?.users);
    } catch (error) {
      console.error('Unable to load task assignment data:', error);
      toast.error('Unable to load task assignments. Please refresh and try again.');
    } finally {
      isLoadingRef.current = false;
    }
  }, [loadProfiles, loadAssignments]);

  // Debounced handler for realtime events — prevents cascading re-fetches
  const debouncedReload = useCallback((target: 'profiles' | 'assignments') => {
    if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
    realtimeTimerRef.current = setTimeout(() => {
      // Always reload both so membership changes flow into assigned rows
      loadCloudData();
    }, 3500);
  }, [loadProfiles, loadCloudData]);

  useEffect(() => {
    assignedUserIdsRef.current = assignedUsers.map(a => a.userId);
  }, [assignedUsers]);

  useEffect(() => {
    loadCloudData();
    const channel = supabase
      .channel('admin-task-balance')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload: any) => {
        const profile = payload?.new;
        if (!profile?.user_id) return;
        const nextMembership = profile.membership as MembershipLevel;
        setCloudFunds(prev => ({
          ...prev,
          [profile.user_id]: {
            balance: Number(profile.balance ?? prev[profile.user_id]?.balance ?? 0),
            onHold: Number(profile.on_hold_balance ?? prev[profile.user_id]?.onHold ?? 0),
          },
        }));
        setAllUsers(prev => prev.map(u => u.id === profile.user_id ? {
          ...u,
          name: profile.name ?? u.name,
          username: profile.username ?? u.username,
          email: profile.email ?? u.email,
          membership: nextMembership || u.membership,
          status: profile.status ?? u.status,
          isTraining: profile.is_training ?? u.isTraining,
        } : u));
        setAssignedUsers(prev => prev.map(u => u.userId === profile.user_id ? {
          ...u,
          userName: profile.name ?? u.userName,
          membership: nextMembership || u.membership,
          maxSubmissions: MEMBERSHIP_LIMITS[nextMembership] ?? u.maxSubmissions,
          balance: Number(profile.balance ?? u.balance),
          isTraining: profile.is_training ?? u.isTraining,
        } : u));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments' }, () => debouncedReload('assignments'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'premium_task_assignments' }, () => debouncedReload('assignments'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions' }, async (payload: any) => {
        const changedUserId = payload?.new?.user_id || payload?.old?.user_id;
        if (changedUserId) {
          await loadSubmissions(changedUserId);
        } else {
          await loadSubmissionsForUsers(assignedUserIdsRef.current);
        }
        setStorageVersion(v => v + 1);
      })
      .subscribe();

    // Slow safety refresh only; realtime handles normal updates.
    const interval = setInterval(() => setStorageVersion(v => v + 1), 60000);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current);
    };
  }, [loadCloudData, debouncedReload]);

  const getLiveBalance = useCallback((userId: string): number => {
    return cloudFunds[userId]?.balance ?? 0;
  }, [cloudFunds]);

  const getLiveOnHold = useCallback((userId: string): number => {
    return cloudFunds[userId]?.onHold ?? 0;
  }, [cloudFunds]);

  const getLiveSubmitted = useCallback((userId: string): number => {
    const user = assignedUsers.find(u => u.userId === userId);
    const group = user?.group || '';
    if (!group) return 0;
    return getSubmissions().filter(s => s.userId === userId && s.group === group).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageVersion, assignedUsers]);

  const saveAssignmentsToDb = async (users: AssignedUser[]): Promise<boolean> => {
    setAssignedUsers(users);
    const records = users.map(u => ({
      userId: u.userId,
      userName: u.userName,
      membership: u.membership,
      maxSubmissions: MEMBERSHIP_LIMITS[u.membership],
      premiumTasks: u.premiumTasks,
      group: u.group,
      isManual: u.isManual,
      premiumProduct: null,
    }));
    const success = await upsertMultipleAssignments(records);
    if (!success) {
      toast.error('Failed to save task assignment. Please try again.');
      // Reload from DB to get correct state
      loadCloudData();
      return false;
    }
    return true;
  };

  const openWizard = () => {
    setStep(1);
    setSelectedUserIds([]);
    setSelectedGroup('');
    setPremiumEnabled(false);
    setPremiumProductId('');
    setPremiumPosition('1');
    setPremiumPrice1('');
    setPremiumPrice2('');
    setPremiumCommission('');
    setWizardOpen(true);
  };

  const toggleUser = (id: string) => {
    setSelectedUserIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  // Get the membership level of selected users (all must be same level for group assignment)
  const selectedUsersData = allUsers.filter(u => selectedUserIds.includes(u.id));
  const selectedLevel = selectedUsersData.length > 0 ? selectedUsersData[0].membership : null;
  const allSameLevel = selectedUsersData.every(u => u.membership === selectedLevel);

  const availableGroups = selectedLevel && allSameLevel ? levelGroups[selectedLevel] : [];
  const levelPremiumProducts = selectedLevel ? getPremiumProductsForLevel(selectedLevel) : [];

  const handleAssign = async () => {
    if (selectedUserIds.length === 0) { toast.error('No users selected'); return; }
    if (!selectedGroup) { toast.error('No group selected'); return; }

    // Check if selected users have existing uncleared records
    const today = new Date().toISOString().split('T')[0];
    const allSubs = getSubmissions();
    const usersWithRecords = selectedUsersData.filter(u => {
      const userSubs = allSubs.filter(s => s.userId === u.id && s.submittedAt?.startsWith(today));
      return userSubs.length > 0;
    });

    if (usersWithRecords.length > 0) {
      const names = usersWithRecords.map(u => u.name).join(', ');
      toast.error(`Cannot create new task. Clear existing records first for: ${names}`, { duration: 5000 });
      return;
    }

    const selectedPremium = levelPremiumProducts.find(p => p.id === premiumProductId);
    const premiumProduct = premiumEnabled && premiumProductId && selectedPremium
      ? {
          name: selectedPremium.name,
          name2: selectedPremium.name2 || 'Product 2',
          image: selectedPremium.image,
          image2: selectedPremium.image2 || selectedPremium.image,
          price1: parseFloat(premiumPrice1) || selectedPremium.price,
          price2: parseFloat(premiumPrice2) || selectedPremium.price2 || 0,
          amount: (parseFloat(premiumPrice1) || selectedPremium.price) + (parseFloat(premiumPrice2) || selectedPremium.price2 || 0),
          commission: parseFloat(premiumCommission) || selectedPremium.commission,
          position: parseInt(premiumPosition, 10),
        }
      : undefined;
    if (premiumEnabled && !premiumProduct) {
      toast.error('Select a premium product before assigning it.');
      return;
    }
    if (premiumProduct && (
      premiumProduct.position < 1 ||
      premiumProduct.position > MEMBERSHIP_LIMITS[selectedLevel!]
    )) {
      toast.error(`Premium position must be between 1 and ${MEMBERSHIP_LIMITS[selectedLevel!]}.`);
      return;
    }
    if (premiumProduct && selectedUsersData.some(u => {
      const existing = assignedUsers.find(a => a.userId === u.id);
      const submittedCount = getLiveSubmitted(u.id);
      return premiumProduct.position <= submittedCount ||
        !!existing?.premiumAssignments.some(p =>
          p.status === 'pending' && !p.used && p.position === premiumProduct.position,
        );
    })) {
      toast.error('Choose an unused premium position after each selected user’s current submissions.');
      return;
    }

    const newAssignments: AssignedUser[] = selectedUsersData.map(u => ({
      userId: u.id,
      userName: u.name,
      membership: u.membership,
      balance: getLiveBalance(u.id),
      totalSubmitted: 0,
      maxSubmissions: MEMBERSHIP_LIMITS[u.membership],
      premiumTasks: assignedUsers.find(a => a.userId === u.id)?.premiumTasks ?? 0,
      group: selectedGroup,
      isManual: true,
      isTraining: u.isTraining ?? false,
      premiumAssignments: assignedUsers.find(a => a.userId === u.id)?.premiumAssignments ?? [],
    }));

    const updated = [...assignedUsers.filter(a => !selectedUserIds.includes(a.userId)), ...newAssignments];
    if (!await saveAssignmentsToDb(updated)) return;
    if (premiumProduct) {
      const savedPremiumAssignments = await createPremiumTaskAssignments(selectedUsersData.map(u => ({
        userId: u.id,
        group: selectedGroup,
        position: premiumProduct.position,
        product: premiumProduct,
      })));
      if (!savedPremiumAssignments.success) {
        toast.error(`The task group was assigned, but the premium product assignment could not be saved: ${savedPremiumAssignments.error}`);
        await loadCloudData();
        return;
      }
    }
    setWizardOpen(false);
    await loadCloudData();
    toast.success(`Assigned ${selectedUserIds.length} user(s) to ${selectedGroup}`);
  };

  const handleDelete = async (userId: string) => {
    if (!confirm('⚠️ DELETE USER ACTIVITY: This will permanently remove the task assignment, all submission records, combo/premium assignment, pending products, and reset the user balance and earnings to $0. This action is IRREVERSIBLE. Continue?')) return;
    if (!await deleteTaskAssignment(userId)) {
      toast.error('Failed to delete the task assignment.');
      await loadCloudData();
      return;
    }
    if (!await deletePremiumTaskAssignments(userId)) {
      toast.error('The task assignment was deleted, but premium assignments could not be removed.');
      await loadCloudData();
      return;
    }
    if (!await deleteUserSubmissions(userId)) {
      toast.error('The task assignment was deleted, but submission records could not be cleared.');
      await loadCloudData();
      return;
    }
    if (!await adminUpdateProfile(userId, { balance: 0, on_hold_balance: 0, negative_cleared: false })) {
      toast.error('Activity was deleted, but the user balance could not be reset.');
      await loadCloudData();
      return;
    }
    setAssignedUsers(prev => prev.filter(a => a.userId !== userId));
    clearPendingProduct(userId);
    clearHoldAmount(userId);
    clearNegativeFlag(userId);
    setCloudFunds(prev => ({ ...prev, [userId]: { balance: 0, onHold: 0 } }));
    toast.success('User activity wiped. Balance, earnings, records and combo all reset.');
  };

  const handleClearNegative = async (userId: string) => {
    const bal = cloudFunds[userId]?.balance ?? 0;
    if (bal >= 0) {
      toast.info('This user has no negative balance to clear.');
      return;
    }
    if (!confirm('⚠️ CLEAR NEGATIVE: This will reset the negative balance to $0.00 and return on-hold funds to the balance. Continue?')) return;

    const onHold = cloudFunds[userId]?.onHold ?? 0;
    const success = await adminUpdateProfile(userId, { balance: onHold, on_hold_balance: 0, negative_cleared: true });
    if (!success) {
      toast.error('Failed to clear the negative balance.');
      return;
    }

    clearPendingProduct(userId);
    clearHoldAmount(userId);
    clearNegativeFlag(userId);

    setCloudFunds(prev => ({ ...prev, [userId]: { balance: onHold, onHold: 0 } }));
    setStorageVersion(v => v + 1);
    toast.success(`Negative balance cleared. $${onHold.toFixed(2)} returned to balance.`);
  };

  const handleClearRecord = async (userId: string) => {
    if (!confirm('⚠️ CLEAR RECORD: This will reset the submission counter to 0/limit, delete ALL submission records (admin + user views), and remove any assigned combo/premium task. The task assignment group remains. Continue?')) return;
    if (!await deleteUserSubmissions(userId)) {
      toast.error('Failed to clear submission records.');
      return;
    }
    if (!await adminUpdateProfile(userId, { on_hold_balance: 0 })) {
      toast.error('Records were deleted, but the user balance could not be updated.');
      return;
    }
    if (!await cancelPendingPremiumTaskAssignments(userId)) {
      toast.error('Records were cleared, but pending premium assignments could not be cancelled.');
      await loadCloudData();
      return;
    }
    clearPendingProduct(userId);
    clearHoldAmount(userId);
    clearNegativeFlag(userId);
    // Reset combo/premium counting in task assignment
    setAssignedUsers(prev => prev.map(a => a.userId === userId ? {
      ...a,
      totalSubmitted: 0,
      premiumTasks: 0,
      premiumAssignments: a.premiumAssignments.map(p => p.status === 'pending' ? { ...p, status: 'cancelled' } : p),
    } : a));
    setCloudFunds(prev => ({ ...prev, [userId]: { balance: prev[userId]?.balance ?? 0, onHold: 0 } }));
    setStorageVersion(v => v + 1);
    toast.success('Records cleared. Submissions reset to 0 and combo removed.');
  };

  const filteredAssigned = useMemo(() => assignedUsers.filter(u =>
    u.userName.toLowerCase().includes(taskSearch.toLowerCase())
  ), [assignedUsers, taskSearch]);

  const realUsers = useMemo(() => filteredAssigned.filter(u => !u.isTraining), [filteredAssigned]);
  const virtualUsers = useMemo(() => filteredAssigned.filter(u => u.isTraining), [filteredAssigned]);

  const renderUserRow = (user: AssignedUser) => (
    <button
      key={user.userId}
      onClick={() => setSelectedTaskUser(user)}
      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
    >
      <div className="h-9 w-9 rounded-full bg-muted flex items-center justify-center shrink-0">
        <User className="h-5 w-5 text-muted-foreground" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm text-foreground truncate">{user.userName}</p>
        <div className="flex items-center gap-2">
          {user.isManual && (
            <span className="text-[9px] font-bold text-orange-600 dark:text-orange-400 uppercase">Manual</span>
          )}
          {!user.isManual && (
            <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Auto</span>
          )}
          <span className="text-[10px] text-muted-foreground">{user.group}</span>
        </div>
      </div>
      <Badge className={`text-[10px] px-2 py-0.5 shrink-0 ${membershipBadgeColor[user.membership]}`}>
        {MEMBERSHIP_LABELS[user.membership].toUpperCase()}
      </Badge>
    </button>
  );

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => window.history.back()}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="font-display text-2xl font-bold">Product Tasks</h1>
        </div>
        <Button onClick={openWizard} className="bg-[hsl(190,80%,50%)] hover:bg-[hsl(190,80%,45%)] text-white rounded-full px-6">
          <Plus className="h-4 w-4 mr-1" /> Create
        </Button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search assigned users..." value={taskSearch} onChange={e => setTaskSearch(e.target.value)} className="pl-10" />
      </div>

      {/* Assigned Users List — Side by Side */}
      {filteredAssigned.length === 0 && (
        <div className="text-center py-20 text-muted-foreground">
          <User className="h-12 w-12 mx-auto mb-3 opacity-40" />
          <p className="text-lg font-medium">No task assignments yet</p>
          <p className="text-sm">Tap "Create" to assign product tasks to users</p>
        </div>
      )}

      {filteredAssigned.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Real Accounts */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <div className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              <h3 className="text-sm font-bold text-foreground">Real Accounts</h3>
              <span className="text-xs text-muted-foreground">({realUsers.length})</span>
            </div>
            <div className="rounded-xl border bg-card divide-y">
              {realUsers.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">No real accounts assigned</p>
              ) : (
                realUsers.map(renderUserRow)
              )}
            </div>
          </div>

          {/* Virtual Accounts */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <div className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              <h3 className="text-sm font-bold text-foreground">Virtual Accounts</h3>
              <span className="text-xs text-muted-foreground">({virtualUsers.length})</span>
            </div>
            <div className="rounded-xl border bg-card divide-y">
              {virtualUsers.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">No virtual accounts assigned</p>
              ) : (
                virtualUsers.map(renderUserRow)
              )}
            </div>
          </div>
        </div>
      )}
      {/* Task Detail Dialog */}
      <Dialog open={!!selectedTaskUser} onOpenChange={() => setSelectedTaskUser(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          {selectedTaskUser && (() => {
            const user = assignedUsers.find(u => u.userId === selectedTaskUser.userId) || selectedTaskUser;
            const liveBalance = getLiveBalance(user.userId);
            const liveOnHold = getLiveOnHold(user.userId);
            const liveSubmitted = getLiveSubmitted(user.userId);
            const hasNegative = liveBalance < 0;
            const target = getUpgradeTarget(user.userId);
            return (
              <div className="space-y-4">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 flex-wrap">
                    <User className="h-5 w-5" />
                    {user.userName}
                    <Badge className={`text-[10px] px-2 py-0.5 ${membershipBadgeColor[user.membership]}`}>
                      VIP Level {['normal','silver','gold','platinum','diamond'].indexOf(user.membership) + 1}
                    </Badge>
                    {user.isManual ? (
                      <Badge className="text-[9px] px-1.5 py-0 bg-orange-500 text-white">MANUAL</Badge>
                    ) : (
                      <Badge className="text-[9px] px-1.5 py-0 bg-emerald-500 text-white">AUTO</Badge>
                    )}
                  </DialogTitle>
                  <p className="text-xs text-muted-foreground">Group: {user.group}</p>
                </DialogHeader>

                {/* Stats */}
                <div className="grid grid-cols-2 gap-3">
                  <div className={`rounded-lg p-3 text-center ${hasNegative ? 'bg-red-50 dark:bg-red-950/30' : 'bg-blue-50 dark:bg-blue-950/30'}`}>
                    <p className={`text-xs font-medium ${hasNegative ? 'text-red-600 dark:text-red-400' : 'text-blue-600 dark:text-blue-400'}`}>Balance</p>
                    <p className={`text-lg font-bold ${hasNegative ? 'text-red-700 dark:text-red-300' : 'text-blue-700 dark:text-blue-300'}`}>
                      {hasNegative ? '-' : ''}${Math.abs(liveBalance).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="bg-amber-50 dark:bg-amber-950/30 rounded-lg p-3 text-center">
                    <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">On Hold</p>
                    <p className="text-lg font-bold text-amber-700 dark:text-amber-300">${liveOnHold.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                  </div>
                  <div className="bg-amber-50 dark:bg-amber-950/30 rounded-lg p-3 text-center">
                    <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">Total Submitted</p>
                    <p className="text-lg font-bold text-amber-700 dark:text-amber-300">{liveSubmitted} / {MEMBERSHIP_LIMITS[user.membership]}</p>
                  </div>
                  <div className="bg-amber-50 dark:bg-amber-950/30 rounded-lg p-3 text-center">
                    <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">Premium Tasks</p>
                    <p className="text-lg font-bold text-amber-700 dark:text-amber-300">{user.premiumTasks}</p>
                  </div>
                </div>
                {user.premiumAssignments.some(p => p.status === 'pending' && !p.used) && (
                  <p className="text-xs text-muted-foreground">
                    Pending premium positions: {user.premiumAssignments
                      .filter(p => p.status === 'pending' && !p.used)
                      .map(p => `#${p.position}`)
                      .join(', ')}
                  </p>
                )}

                {/* Upgrade target */}
                {target && (
                  <div className="px-3 py-2 rounded-lg bg-purple-50 dark:bg-purple-950/30 flex items-center justify-between">
                    <p className="text-xs font-medium text-purple-700 dark:text-purple-300">
                      ⬆ Upgrade required to <span className="font-bold">{MEMBERSHIP_LABELS[target.targetLevel]}</span>
                    </p>
                    <Button size="sm" variant="ghost" className="h-6 text-xs text-purple-600 hover:text-purple-800 px-2" onClick={() => { clearUpgradeTarget(user.userId); setStorageVersion(v => v + 1); toast.success('Upgrade target removed'); }}>
                      Remove
                    </Button>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" className="h-8 bg-green-600 hover:bg-green-700 text-white text-xs px-3 gap-1" onClick={() => {
                    setAddPremiumUserId(user.userId);
                    setAddPremiumProductId('');
                    setAddPremiumPosition('');
                    setAddPremiumPrice1('');
                    setAddPremiumPrice2('');
                    setAddPremiumCommission('');
                    setAddPremiumOpen(true);
                  }}>
                    <Plus className="h-3.5 w-3.5" /> Add Premium
                  </Button>
                  <Button size="sm" className="h-8 bg-amber-500 hover:bg-amber-600 text-white text-xs px-3 gap-1" onClick={() => handleClearNegative(user.userId)}>
                    <XCircle className="h-3.5 w-3.5" /> Clear Negative
                  </Button>
                  <Button size="sm" className="h-8 bg-blue-500 hover:bg-blue-600 text-white text-xs px-3 gap-1" onClick={() => handleClearRecord(user.userId)}>
                    <FileX className="h-3.5 w-3.5" /> Clear Record
                  </Button>
                  <Button size="sm" variant="destructive" className="h-8 text-xs px-3 gap-1" onClick={() => handleDelete(user.userId)}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                  <Button size="sm" className="h-8 bg-purple-600 hover:bg-purple-700 text-white text-xs px-3 gap-1" onClick={() => {
                    setUpgradeTargetUserId(user.userId);
                    setUpgradeTargetLevel('');
                    setUpgradeTargetOpen(true);
                  }}>
                    <ArrowUpCircle className="h-3.5 w-3.5" /> Set Upgrade
                  </Button>
                  <Button size="sm" className="h-8 bg-fuchsia-600 hover:bg-fuchsia-700 text-white text-xs px-3 gap-1" onClick={() => openEventDialog(user.userId)}>
                    <Sparkles className="h-3.5 w-3.5" /> Set Event
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
      <Dialog open={wizardOpen} onOpenChange={setWizardOpen}>
        <DialogContent className="sm:max-w-md">
          {/* Step 1: Select Users */}
          {step === 1 && (
            <>
              <DialogHeader>
                <DialogTitle className="text-lg font-bold">Step 1: Select Users</DialogTitle>
              </DialogHeader>
              <div className="space-y-2 mt-2">
                <Label className="font-semibold text-sm">Select Users</Label>
                <div className="max-h-[300px] overflow-y-auto space-y-1 border rounded-lg p-2">
                  {allUsers.map(u => {
                    const bal = cloudFunds[u.id]?.balance ?? 0;
                    return (
                    <label key={u.id} className="flex items-center justify-between p-2 hover:bg-muted/50 rounded cursor-pointer">
                      <div className="flex items-center gap-3">
                        <Checkbox
                          checked={selectedUserIds.includes(u.id)}
                          onCheckedChange={() => toggleUser(u.id)}
                        />
                        <div className="flex flex-col">
                          <span className="text-sm font-medium">{u.name}</span>
                          <span className={`text-[11px] font-medium ${bal < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                            Balance: {bal < 0 ? '-' : ''}${Math.abs(bal).toFixed(2)}
                          </span>
                        </div>
                      </div>
                      <Badge className={`text-[10px] px-2 py-0.5 ${membershipBadgeColor[u.membership]}`}>
                        VIP {['normal','silver','gold','platinum','diamond'].indexOf(u.membership) + 1}
                      </Badge>
                    </label>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">{selectedUserIds.length} user(s) selected</p>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button variant="outline" onClick={() => setWizardOpen(false)} className="flex-1">Cancel</Button>
                <Button
                  onClick={() => {
                    if (selectedUserIds.length === 0) { toast.error('Select at least one user'); return; }
                    if (!allSameLevel) { toast.error('All selected users must be the same membership level'); return; }
                    setStep(2);
                  }}
                  className="flex-1 bg-[hsl(190,80%,50%)] hover:bg-[hsl(190,80%,45%)] text-white"
                >
                  Next
                </Button>
              </DialogFooter>
            </>
          )}

          {/* Step 2: Select Group */}
          {step === 2 && (
            <>
              <DialogHeader>
                <DialogTitle className="text-lg font-bold">Step 2: Select Group</DialogTitle>
              </DialogHeader>
              <div className="space-y-3 mt-2">
                <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-2.5 text-sm text-blue-700 dark:text-blue-300 space-y-1">
                  <p>{selectedUserIds.length} user(s) selected — {selectedLevel ? MEMBERSHIP_LABELS[selectedLevel] : ''} Level</p>
                  {selectedUserIds.length === 1 && (() => {
                    const uid = selectedUserIds[0];
                    const bal = cloudFunds[uid]?.balance ?? 0;
                    return (
                      <p className={`text-xs font-semibold ${bal < 0 ? 'text-destructive' : ''}`}>
                        Balance: {bal < 0 ? '-' : ''}${Math.abs(bal).toFixed(2)}
                      </p>
                    );
                  })()}
                </div>
                <div className="space-y-1.5">
                  <Label className="font-semibold text-sm">Select Group</Label>
                  <Select value={selectedGroup} onValueChange={setSelectedGroup}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a group" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableGroups.map(g => (
                        <SelectItem key={g} value={g}>{g}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button variant="outline" onClick={() => setStep(1)} className="flex-1">Back</Button>
                <Button
                  onClick={() => {
                    if (!selectedGroup) { toast.error('Select a group'); return; }
                    setStep(3);
                  }}
                  className="flex-1 bg-[hsl(190,80%,50%)] hover:bg-[hsl(190,80%,45%)] text-white"
                >
                  Next
                </Button>
              </DialogFooter>
            </>
          )}

          {/* Step 3: Premium Product (Optional) */}
          {step === 3 && (
            <>
              <DialogHeader>
                <DialogTitle className="text-lg font-bold">Step 3: Premium Product (Optional)</DialogTitle>
              </DialogHeader>
              <div className="space-y-3 mt-2">
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={premiumEnabled}
                    onCheckedChange={(c) => setPremiumEnabled(!!c)}
                    id="premium-toggle"
                  />
                  <Label htmlFor="premium-toggle" className="text-sm cursor-pointer">Add a premium product</Label>
                </div>

                {premiumEnabled && (
                  <div className="space-y-3 border rounded-lg p-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Premium Product ({selectedLevel ? MEMBERSHIP_LABELS[selectedLevel] : ''} level)</Label>
                      <Select value={premiumProductId} onValueChange={(id) => {
                        setPremiumProductId(id);
                         const p = levelPremiumProducts.find(pp => pp.id === id);
                        if (p) {
                          setPremiumPrice1(p.price.toString());
                          setPremiumPrice2((p.price2 || 0).toString());
                          setPremiumCommission(p.commission.toString());
                        }
                      }}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select product" />
                        </SelectTrigger>
                        <SelectContent>
                          {levelPremiumProducts.map(p => (
                            <SelectItem key={p.id} value={p.id}>{p.name} + {p.name2 || 'Product 2'}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {levelPremiumProducts.length === 0 && (
                        <p className="text-xs text-destructive">No premium products for this level. Add them in the Product Warehouse.</p>
                      )}
                    </div>

                    {/* Combo preview */}
                    {(() => {
                      const selP = levelPremiumProducts.find(p => p.id === premiumProductId);
                      if (!selP) return null;
                      const p1 = parseFloat(premiumPrice1) || 0;
                      const p2 = parseFloat(premiumPrice2) || 0;
                      const totalAmount = p1 + p2;
                      const comm = parseFloat(premiumCommission) || 0;
                      const profit = totalAmount * comm / 100;
                      return (
                        <div className="rounded-lg border border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 dark:border-amber-800 p-3 space-y-2">
                          <Badge className="bg-amber-500 text-white text-[10px]">PREMIUM COMBO</Badge>
                          <div className="flex items-center gap-3">
                            <img src={selP.image} alt={selP.name} className="w-12 h-12 rounded object-cover bg-muted" />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold truncate">{selP.name}</p>
                              <Input type="number" min="0" step="0.01" value={premiumPrice1} onChange={e => setPremiumPrice1(e.target.value)} className="h-7 text-xs w-28 mt-1" />
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <img src={selP.image2 || selP.image} alt={selP.name2} className="w-12 h-12 rounded object-cover bg-muted" />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold truncate">{selP.name2 || 'Product 2'}</p>
                              <Input type="number" min="0" step="0.01" value={premiumPrice2} onChange={e => setPremiumPrice2(e.target.value)} className="h-7 text-xs w-28 mt-1" />
                            </div>
                          </div>
                          <div className="border-t border-amber-200 dark:border-amber-800 pt-2 space-y-1">
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <Label className="text-xs font-medium">Position</Label>
                                <Input type="number" min="1" max={selectedLevel ? MEMBERSHIP_LIMITS[selectedLevel] : 55} value={premiumPosition} onChange={e => setPremiumPosition(e.target.value)} className="h-8 text-sm" />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs font-medium">Commission (%)</Label>
                                <Input type="number" min="0" step="0.1" value={premiumCommission} onChange={e => setPremiumCommission(e.target.value)} className="h-8 text-sm" />
                              </div>
                            </div>
                            <p className="text-xs font-bold text-green-600">
                              Combined: ${totalAmount.toFixed(2)} · Total Profit: ${profit.toFixed(2)}
                            </p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button variant="outline" onClick={() => setStep(2)} className="flex-1">Back</Button>
                <Button
                  onClick={handleAssign}
                  className="flex-1 bg-[hsl(190,80%,50%)] hover:bg-[hsl(190,80%,45%)] text-white"
                >
                  Assign
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Premium Task Dialog */}
      <Dialog open={addPremiumOpen} onOpenChange={setAddPremiumOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Add Premium Task</DialogTitle>
          </DialogHeader>
          {(() => {
            const targetUser = assignedUsers.find(a => a.userId === addPremiumUserId);
            const userLevel = targetUser?.membership || 'normal';
            const products = getPremiumProductsForLevel(userLevel);
            const selectedP = products.find(p => p.id === addPremiumProductId);
            return (
              <div className="space-y-3 mt-2">
                <p className="text-sm text-muted-foreground">
                  Adding premium task for <span className="font-bold text-foreground">{targetUser?.userName}</span>
                </p>
                {targetUser && (() => {
                  const bal = cloudFunds[targetUser.userId]?.balance ?? 0;
                  return (
                    <p className={`text-xs font-semibold ${bal < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                      Balance: {bal < 0 ? '-' : ''}${Math.abs(bal).toFixed(2)}
                    </p>
                  );
                })()}
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Premium Product ({MEMBERSHIP_LABELS[userLevel]})</Label>
                  <Select value={addPremiumProductId} onValueChange={(id) => {
                    setAddPremiumProductId(id);
                    const p = products.find(pp => pp.id === id);
                    if (p) {
                      setAddPremiumPrice1(p.price.toString());
                      setAddPremiumPrice2((p.price2 || 0).toString());
                      setAddPremiumCommission(p.commission.toString());
                    }
                  }}>
                    <SelectTrigger><SelectValue placeholder="Select product" /></SelectTrigger>
                    <SelectContent>
                      {products.map(p => (
                        <SelectItem key={p.id} value={p.id}>{p.name} + {p.name2 || 'Product 2'}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Combo preview */}
                {selectedP && (() => {
                  const p1 = parseFloat(addPremiumPrice1) || 0;
                  const p2 = parseFloat(addPremiumPrice2) || 0;
                  const totalAmount = p1 + p2;
                  const comm = parseFloat(addPremiumCommission) || 0;
                  const profit = totalAmount * comm / 100;
                  return (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 dark:border-amber-800 p-3 space-y-2">
                      <Badge className="bg-amber-500 text-white text-[10px]">PREMIUM COMBO</Badge>
                      <div className="flex items-center gap-3">
                        <img src={selectedP.image} alt={selectedP.name} className="w-12 h-12 rounded object-cover bg-muted" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{selectedP.name}</p>
                          <Input type="number" min="0" step="0.01" value={addPremiumPrice1} onChange={e => setAddPremiumPrice1(e.target.value)} className="h-7 text-xs w-28 mt-1" />
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <img src={selectedP.image2 || selectedP.image} alt={selectedP.name2} className="w-12 h-12 rounded object-cover bg-muted" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{selectedP.name2 || 'Product 2'}</p>
                          <Input type="number" min="0" step="0.01" value={addPremiumPrice2} onChange={e => setAddPremiumPrice2(e.target.value)} className="h-7 text-xs w-28 mt-1" />
                        </div>
                      </div>
                      <div className="border-t border-amber-200 dark:border-amber-800 pt-2 space-y-1">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs font-medium">Position</Label>
                            <Input type="number" min="1" max={targetUser ? MEMBERSHIP_LIMITS[targetUser.membership] : undefined} value={addPremiumPosition} onChange={e => setAddPremiumPosition(e.target.value)} placeholder="Exact submission number" className="h-8 text-sm" />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs font-medium">Commission (%)</Label>
                            <Input type="number" value={addPremiumCommission} onChange={e => setAddPremiumCommission(e.target.value)} className="h-8 text-sm" />
                          </div>
                        </div>
                        <p className="text-xs font-bold text-green-600">
                          Combined: ${totalAmount.toFixed(2)} · Total Profit: ${profit.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })()}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setAddPremiumOpen(false)} className="flex-1">Cancel</Button>
            <Button className="flex-1 bg-green-600 hover:bg-green-700 text-white" onClick={async () => {
              if (!addPremiumProductId) { toast.error('Select a premium product'); return; }
              const targetUser = assignedUsers.find(a => a.userId === addPremiumUserId);
              if (!targetUser) return;
              const products = getPremiumProductsForLevel(targetUser.membership);
              const selectedP = products.find(p => p.id === addPremiumProductId);
              if (!selectedP) return;
              const positionNum = parseInt(addPremiumPosition);
              if (!addPremiumPosition.trim() || isNaN(positionNum) || positionNum < 1) {
                toast.error('Please set the position before adding the premium task');
                return;
              }
              if (!targetUser.group) {
                toast.error('Assign a product group to this user before adding a premium task.');
                return;
              }
              if (positionNum > MEMBERSHIP_LIMITS[targetUser.membership]) {
                toast.error(`Position must not exceed ${MEMBERSHIP_LIMITS[targetUser.membership]} submissions.`);
                return;
              }
              if (positionNum <= getLiveSubmitted(targetUser.userId)) {
                toast.error('Choose a premium position after the user’s current submissions.');
                return;
              }
              if (targetUser.premiumAssignments.some(p =>
                p.status === 'pending' && !p.used && p.position === positionNum,
              )) {
                toast.error('A pending premium task already uses this submission position.');
                return;
              }
              const p1 = parseFloat(addPremiumPrice1) || selectedP.price;
              const p2 = parseFloat(addPremiumPrice2) || selectedP.price2 || 0;
              const combined = p1 + p2;
              const userBalance = cloudFunds[targetUser.userId]?.balance ?? 0;
              if (userBalance > combined) {
                toast.error(`User balance ($${userBalance.toFixed(2)}) exceeds combined amount ($${combined.toFixed(2)}). Please increase the combined amount.`);
                return;
              }
              const saved = await createPremiumTaskAssignments([{
                userId: targetUser.userId,
                group: targetUser.group,
                position: positionNum,
                product: {
                  name: selectedP.name,
                  name2: selectedP.name2 || 'Product 2',
                  image: selectedP.image,
                  image2: selectedP.image2 || selectedP.image,
                  price1: p1,
                  price2: p2,
                  amount: combined,
                  commission: parseFloat(addPremiumCommission) || selectedP.commission,
                },
              }]);
              if (!saved.success) {
                toast.error(`Premium task could not be assigned: ${saved.error}`);
                return;
              }
              setAddPremiumOpen(false);
              await loadCloudData();
              toast.success('Premium task added successfully');
            }}>
              Add Premium
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set Upgrade Target Dialog */}
      <Dialog open={upgradeTargetOpen} onOpenChange={setUpgradeTargetOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Set Upgrade Target</DialogTitle>
          </DialogHeader>
          {(() => {
            const targetUser = assignedUsers.find(a => a.userId === upgradeTargetUserId);
            const userLevel = targetUser?.membership || 'normal';
            const nextLevels = getNextLevels(userLevel);
            return (
              <div className="space-y-3 mt-2">
                <p className="text-sm text-muted-foreground">
                  Set a required upgrade for <span className="font-bold text-foreground">{targetUser?.userName}</span> (currently {MEMBERSHIP_LABELS[userLevel]}).
                  The user will not be able to submit tasks until they upgrade.
                </p>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Target Level</Label>
                  <Select value={upgradeTargetLevel} onValueChange={setUpgradeTargetLevel}>
                    <SelectTrigger><SelectValue placeholder="Select target level" /></SelectTrigger>
                    <SelectContent>
                      {nextLevels.map(level => (
                        <SelectItem key={level} value={level}>{MEMBERSHIP_LABELS[level]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {nextLevels.length === 0 && (
                  <p className="text-xs text-muted-foreground">This user is already at the highest level.</p>
                )}
              </div>
            );
          })()}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setUpgradeTargetOpen(false)} className="flex-1">Cancel</Button>
            <Button className="flex-1 bg-purple-600 hover:bg-purple-700 text-white" onClick={() => {
              if (!upgradeTargetLevel) { toast.error('Select a target level'); return; }
              setUpgradeTarget(upgradeTargetUserId, upgradeTargetLevel as MembershipLevel);
              setUpgradeTargetOpen(false);
              setStorageVersion(v => v + 1);
              toast.success(`Upgrade target set. User must upgrade to ${MEMBERSHIP_LABELS[upgradeTargetLevel as MembershipLevel]} before submitting tasks.`);
            }}>
              Set Target
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set Event Dialog */}
      <Dialog open={eventOpen} onOpenChange={setEventOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Set Event</DialogTitle>
          </DialogHeader>
          {(() => {
            const targetUser = assignedUsers.find(a => a.userId === eventUserId);
            const cfg = eventConfigs.find(c => c.event_type === eventType);
            const tiers: MagicTier[] = (cfg?.config as any)?.tiers || [];
            const segments: any[] = (cfg?.config as any)?.segments || [];
            return (
              <div className="space-y-3 mt-2">
                <p className="text-sm text-muted-foreground">
                  Pop an event for <span className="font-bold text-foreground">{targetUser?.userName}</span> at an exact
                  submission position. The user must complete the event before the task can continue.
                </p>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Event</Label>
                  <Select value={eventType} onValueChange={(v) => { setEventType(v as EventType); setEventOutcome(''); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="spin">Spin &amp; Win</SelectItem>
                      <SelectItem value="magic_box">Magic Box</SelectItem>
                      <SelectItem value="checkin">Check-in Bonus</SelectItem>
                    </SelectContent>
                  </Select>
                  {cfg && !cfg.enabled && (
                    <p className="text-xs text-amber-600">This event is disabled — enable it in Events &amp; Rewards.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Submission position (e.g. 5 = 5th task)</Label>
                  <Input type="number" min={1} placeholder="Position" value={eventPosition} onChange={e => setEventPosition(e.target.value)} />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Withdrawal tax (optional)</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Leave empty for no tax"
                    value={eventTax}
                    onChange={e => setEventTax(e.target.value)}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Shown to the user when they tap Withdraw after claiming this reward.
                  </p>
                </div>

                {eventType === 'magic_box' && tiers.length > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Forced outcome</Label>
                    <Select value={eventOutcome} onValueChange={setEventOutcome}>
                      <SelectTrigger><SelectValue placeholder="Select tier" /></SelectTrigger>
                      <SelectContent>
                        {tiers.map(t => <SelectItem key={t.key} value={t.key}>{t.icon} {t.label} (${t.amount})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {eventType === 'spin' && segments.length > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Forced outcome (optional)</Label>
                    <Select value={eventOutcome} onValueChange={setEventOutcome}>
                      <SelectTrigger><SelectValue placeholder="Random" /></SelectTrigger>
                      <SelectContent>
                        {segments.map((s: any, i: number) => <SelectItem key={i} value={s.label}>{s.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {userEvents.length > 0 && (
                  <div className="border-t pt-2 space-y-1">
                    <p className="text-xs font-semibold text-muted-foreground">Active events</p>
                    {userEvents.map(ev => (
                      <div key={ev.id} className="flex items-center justify-between text-xs bg-muted/40 rounded px-2 py-1.5">
                        <span className="capitalize">
                          {ev.event_type.replace('_', ' ')}{ev.position ? ` — task #${ev.position}` : ' — rewards page'}
                          {ev.forced_outcome ? ` (${ev.forced_outcome})` : ''}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 text-xs px-2"
                            onClick={async () => {
                              const next = ev.withdraw_enabled === false;
                              try {
                                await setWithdrawEnabled(ev.id, next);
                                setUserEvents(await fetchUserAssignments(eventUserId));
                                toast.success(next ? 'Withdraw option enabled' : 'Withdraw option disabled');
                              } catch (e: any) { toast.error(e.message || 'Failed to update'); }
                            }}
                          >
                            {ev.withdraw_enabled === false ? 'Enable withdraw' : 'Disable withdraw'}
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 text-xs px-2 text-destructive" onClick={async () => {
                            await unassignEvent(eventUserId, ev.event_type);
                            setUserEvents(await fetchUserAssignments(eventUserId));
                            toast.success('Event removed');
                          }}>Remove</Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setEventOpen(false)} className="flex-1">Cancel</Button>
            <Button className="flex-1 bg-fuchsia-600 hover:bg-fuchsia-700 text-white" onClick={async () => {
              const pos = parseInt(eventPosition, 10);
              if (!eventPosition.trim() || isNaN(pos) || pos < 1) {
                toast.error('Please set the position before adding the event');
                return;
              }
              const targetUser = assignedUsers.find(a => a.userId === eventUserId);
              if (!targetUser) return;
              if (pos > targetUser.maxSubmissions) {
                toast.error(`Position must be within the user's ${targetUser.maxSubmissions} task submissions.`);
                return;
              }
              if (eventType === 'magic_box' && !eventOutcome) {
                toast.error('Select the Magic Box outcome');
                return;
              }
              try {
                const taxVal = eventTax.trim() === '' ? null : Number(eventTax);
                if (taxVal !== null && (isNaN(taxVal) || taxVal < 0)) {
                  toast.error('Enter a valid tax amount');
                  return;
                }
                await assignEvent(eventUserId, targetUser.userName, eventType, eventOutcome || null, pos, taxVal);
                setUserEvents(await fetchUserAssignments(eventUserId));
                setEventOpen(false);
                toast.success(`Event set — it will pop at task #${pos}`);
              } catch (e: any) { toast.error(e.message || 'Failed to set event'); }
            }}>
              Set Event
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
