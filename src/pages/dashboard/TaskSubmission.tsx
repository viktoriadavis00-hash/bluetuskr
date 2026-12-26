import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { MEMBERSHIP_LIMITS, MEMBERSHIP_LABELS, type MembershipLevel } from '@/types/membership';
import { MembershipBadge } from '@/components/MembershipBadge';
import { toast } from 'sonner';
import { ArrowLeft, DollarSign, Wallet, Clock, Star, Heart, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { getCarouselProducts, fetchCarouselProductsFromCloud, subscribeCarouselProducts, type CarouselProduct } from '@/lib/contentStore';
import { addSubmission, getTodaySubmissions, getGroupSubmissions, getPendingProduct, setPendingProduct, clearPendingProduct, loadSubmissions, getTaskSetProfitRangeError, calculatePremiumComboProfit, type PendingProduct } from '@/lib/submissionStore';
import { getUpgradeTarget } from '@/lib/upgradeStore';
import { fetchProfile, holdFundsForTask, releaseOnHoldFundsToBalance, creditReferrerCloud, type ProfileData } from '@/lib/profileStore';
import { supabase } from '@/integrations/supabase/client';
import {
  fetchUserTaskAssignment,
  fetchUserPremiumTaskAssignments,
  getPremiumTaskAssignmentForPosition,
  upsertTaskAssignment,
  type PremiumTaskAssignment,
  type TaskAssignmentRecord,
} from '@/lib/taskAssignmentStore';
import { generateWarehouseForLevelWithEdits, invalidateWarehouseEditsCache } from '@/pages/admin/ProductWarehouse';
import { deleteUserSubmissions } from '@/lib/submissionStore';
import { fetchPlatformClosed, subscribePlatformClosed } from '@/lib/platformStateStore';
import { fetchUserAssignments, fetchEventConfigs, isAssignmentPlayed, type EventAssignment, type EventConfig } from '@/lib/rewardsStore';

const AUTO_RESET_BALANCE: Record<MembershipLevel, number> = {
  trial: 25,
  normal: 50,
  silver: 399,
  gold: 999,
  platinum: 3999,
  diamond: 7999,
};

const brandColors: Record<string, string> = {
  SHEIN: '0 0% 10%',
  Amazon: '33 100% 50%',
  Walmart: '210 80% 45%',
  Alibaba: '25 90% 52%',
  eBay: '0 72% 50%',
  Target: '0 72% 50%',
  Nike: '0 0% 15%',
  Zara: '0 0% 10%',
};

// Get warehouse products for the user's assigned group - loads edits from DB
async function getAssignedProductsFromAssignment(assignment: TaskAssignmentRecord | null, membership: MembershipLevel) {
  if (!assignment?.group) return { products: [], group: '' };
  const match = assignment.group.match(/Day (\d+) ([AB])/i);
  if (!match) return { products: [], group: '' };
  const day = parseInt(match[1]);
  const group = match[2].toLowerCase() as 'a' | 'b';
  const warehouseDays = await generateWarehouseForLevelWithEdits(membership);
  const products = warehouseDays?.[day]?.[group];
  if (products && products.length > 0) {
    return {
      products: products.filter(product =>
        !('isPremium' in product && product.isPremium === true) &&
        !('is_premium' in product && product.is_premium === true) &&
        !('_isPremiumCombo' in product && product._isPremiumCombo === true),
      ),
      group: assignment.group,
    };
  }
  return { products: [], group: assignment.group };
}

function toPremiumSelection(assignment: PremiumTaskAssignment) {
  return {
    name: assignment.product.name,
    image: assignment.product.image || '',
    price: assignment.product.amount,
    commission: assignment.product.commission,
    _isPremiumCombo: true,
    _premiumData: { ...assignment.product, position: assignment.position },
  };
}

const levelConfig: Record<MembershipLevel, { count: number; commission: number }> = {
  trial: { count: 25, commission: 0.5 },
  normal: { count: 30, commission: 0.5 },
  silver: { count: 35, commission: 0.75 },
  gold: { count: 40, commission: 1 },
  platinum: { count: 45, commission: 1.5 },
  diamond: { count: 50, commission: 2 },
};

export default function TaskSubmission() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Product submission dialog
  const [showProduct, setShowProduct] = useState(false);
  const [currentProductIndex, setCurrentProductIndex] = useState(0);
  const [userRating, setUserRating] = useState(0);
  const [userReview, setUserReview] = useState('');
  const [isSubmittingPending, setIsSubmittingPending] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const processingRef = useRef(false);

   // Snapshot of the product locked at dialog-open time so it never changes mid-submission
  const [lockedProduct, setLockedProduct] = useState<{
    name: string; image: string; cost: number; profit: number; commission: number;
    group: string; isPremium: boolean; productIndex: number;
    // For premium dual-product combos
    secondProduct?: { name: string; image: string; cost: number; profit: number };
  } | null>(null);

  const [cloudProfile, setCloudProfile] = useState<ProfileData | null>(null);
  const [dbAssignment, setDbAssignment] = useState<TaskAssignmentRecord | null>(null);
  const [premiumAssignments, setPremiumAssignments] = useState<PremiumTaskAssignment[]>([]);
  const [assignmentLoaded, setAssignmentLoaded] = useState(false);
  const currentMembership = (cloudProfile?.membership ?? user?.membership ?? 'normal') as MembershipLevel;

  // Force re-render when submissions change
  const [storageVersion, setStorageVersion] = useState(0);
  const [platformClosed, setPlatformClosed] = useState(false);

  // ---- Position-triggered events (Spin & Win / Magic Box / Check-in) ----
  const [eventAssignments, setEventAssignments] = useState<EventAssignment[]>([]);
  const [eventConfigs, setEventConfigs] = useState<EventConfig[]>([]);
  const [activeEvent, setActiveEvent] = useState<EventAssignment | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const loadEvents = async () => {
      const [a, c] = await Promise.all([fetchUserAssignments(user.id), fetchEventConfigs()]);
      if (!cancelled) { setEventAssignments(a); setEventConfigs(c); }
    };
    void loadEvents();
    const channel = supabase
      .channel(`user-events-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_assignments', filter: `user_id=eq.${user.id}` }, () => {
        void loadEvents();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_configs' }, () => {
        void loadEvents();
      })
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [user?.id, storageVersion]);

  useEffect(() => {
    fetchPlatformClosed().then(setPlatformClosed).catch(error => {
      console.error('Unable to load task availability setting:', error);
      setPlatformClosed(true);
      toast.error('Unable to verify task availability');
    });
    const unsub = subscribePlatformClosed(setPlatformClosed);
    return unsub;
  }, []);

  // While the mandatory event gate is open, watch for the assignment being cleared
  // (i.e. the user claimed the reward) and unlock the submission immediately.
  useEffect(() => {
    if (!activeEvent || !user) return;
    let cancelled = false;
    const check = async () => {
      const fresh = await fetchUserAssignments(user.id);
      if (cancelled) return;
      setEventAssignments(fresh);
      const still = fresh.find(e => e.id === activeEvent.id);
      if (!still || isAssignmentPlayed(user.id, activeEvent.event_type, activeEvent.id)) {
        setActiveEvent(null);
        try { const p = await fetchProfile(user.id); if (p) setCloudProfile(p); } catch (e) { console.error(e); }
        toast.success('Reward claimed — you can now continue your submission.');
      }
    };
    const interval = setInterval(check, 3000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [activeEvent?.id, user?.id]);

  const loadCloudProfile = useCallback(async () => {
    if (!user) return;
    const profile = await fetchProfile(user.id);
    if (profile) setCloudProfile(profile);
  }, [user]);

  const loadAssignment = useCallback(async () => {
    if (!user) return;
    const assignment = await fetchUserTaskAssignment(user.id);
    setDbAssignment(assignment);
    setAssignmentLoaded(true);
  }, [user]);

  const loadPremiumAssignments = useCallback(async () => {
    if (!user) return;
    try {
      setPremiumAssignments(await fetchUserPremiumTaskAssignments(user.id));
    } catch (error) {
      console.error('Unable to verify premium task assignments:', error);
      setPremiumAssignments([]);
      toast.error('Unable to verify your premium task assignments');
    }
  }, [user]);

  useEffect(() => {
    loadCloudProfile();
    loadAssignment();
    loadPremiumAssignments();
    if (user) {
      loadSubmissions(user.id).then(() => setStorageVersion(v => v + 1));
    }
    // Preload warehouse for the user's level so products render instantly when Start is tapped
    if (user) {
      generateWarehouseForLevelWithEdits(currentMembership).catch(() => {});
    }
  }, [loadCloudProfile, loadAssignment, loadPremiumAssignments, currentMembership]);

  // Realtime subscription for profile balance changes and task assignment changes
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('task-balance-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `user_id=eq.${user.id}` }, () => {
        loadCloudProfile();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_assignments', filter: `user_id=eq.${user.id}` }, () => {
        loadAssignment();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'premium_task_assignments', filter: `user_id=eq.${user.id}` }, () => {
        loadPremiumAssignments();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions', filter: `user_id=eq.${user.id}` }, async () => {
        // Admin cleared records or new submission added — refresh local cache and bump version
        await loadSubmissions(user.id);
        setStorageVersion(v => v + 1);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'warehouse_edits' }, async () => {
        invalidateWarehouseEditsCache();
        try {
          await generateWarehouseForLevelWithEdits(currentMembership);
          setStorageVersion(v => v + 1);
        } catch (error) {
          console.error('Unable to refresh warehouse products:', error);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, loadCloudProfile, loadAssignment, loadPremiumAssignments, currentMembership]);

  // Auto-assign: ONLY when admin has deleted the assignment (no assignment exists) and balance meets threshold.
  // When tasks reach the limit (e.g. 30/30), do NOT auto-reset — admin must clear records first.
  // The assignment row persists until admin explicitly deletes it, blocking any auto-assign.
  const [autoResetInProgress, setAutoResetInProgress] = useState(false);
  useEffect(() => {
    if (!user || !assignmentLoaded || !cloudProfile || autoResetInProgress) return;
    const membership = currentMembership;
    const balance = cloudProfile.balance ?? 0;
    const requiredBalance = AUTO_RESET_BALANCE[membership];
    if (balance < requiredBalance) return;

    const hardLimit = MEMBERSHIP_LIMITS[membership];
    const dayCount = membership === 'trial' ? 1 : 5;
    const allGroups = Array.from({ length: dayCount * 2 }, (_, i) => `Day ${Math.floor(i / 2) + 1} ${i % 2 === 0 ? 'A' : 'B'}`);
    const pickGroup = () => allGroups[Math.floor(Math.random() * allGroups.length)];

    // Only auto-assign when NO assignment exists (admin never created or has wiped it).
    // When admin uses "Clear Record" the assignment row stays but submissions are deleted —
    // the realtime submissions subscription above refreshes the local cache and the
    // currentProductIndex effect resets to 0, so the user can submit immediately
    // against their existing group without needing a new assignment.
    const shouldAssign = !dbAssignment;
    if (!shouldAssign) return;

    setAutoResetInProgress(true);
    const newGroup = pickGroup();

    const run = async () => {
      const saved = await upsertTaskAssignment({
        userId: user.id,
        userName: cloudProfile.name || user.name || '',
        membership,
        maxSubmissions: hardLimit,
        premiumTasks: 0,
        group: newGroup,
        isManual: false,
        premiumProduct: null,
      });
      if (!saved) {
        setAutoResetInProgress(false);
        toast.error('Unable to assign a product group. Please try again or contact support.');
        return;
      }
      await loadAssignment();
      toast.success(`Tasks are ready! Group: ${newGroup}. You can start submitting.`, { duration: 5000 });
      setCurrentProductIndex(0);
      setAutoResetInProgress(false);
    };
    run().catch(error => {
      console.error('Unable to create task assignment:', error);
      toast.error('Unable to assign a product group. Please try again or contact support.');
      setAutoResetInProgress(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, assignmentLoaded, cloudProfile?.balance, currentMembership, dbAssignment, storageVersion]);

  // Keep currentProductIndex in sync with submissions for the assigned group
  useEffect(() => {
    if (!user || !dbAssignment?.group) return;
    const groupSubs = getGroupSubmissions(user.id, dbAssignment.group);
    setCurrentProductIndex(groupSubs.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageVersion, user?.id, dbAssignment?.group]);

  // Get assigned products for this user from DB assignment (async due to DB edits)
  const [assignedProducts, setAssignedProducts] = useState<any[]>([]);
  const [assignedGroup, setAssignedGroup] = useState('');

  const assignmentGroup = dbAssignment?.group || '';

  useEffect(() => {
    if (!user || !dbAssignment) {
      setAssignedProducts([]);
      setAssignedGroup('');
      return;
    }
    getAssignedProductsFromAssignment(dbAssignment, currentMembership).then(result => {
      setAssignedProducts(result.products);
      setAssignedGroup(result.group);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, currentMembership, assignmentGroup, storageVersion]);

  const [carouselProducts, setCarouselProducts] = useState<CarouselProduct[]>(() => user ? getCarouselProducts(currentMembership) : []);

  useEffect(() => {
    if (!user) { setCarouselProducts([]); return; }
    // seed immediately with local/default cache for current level
    setCarouselProducts(getCarouselProducts(currentMembership));
    // then fetch the canonical list from the cloud
    let cancelled = false;
    fetchCarouselProductsFromCloud(currentMembership).then(items => {
      if (!cancelled && items) setCarouselProducts(items);
    });
    const unsub = subscribeCarouselProducts(currentMembership, items => setCarouselProducts(items));
    return () => { cancelled = true; unsub(); };
  }, [user?.id, currentMembership]);

  if (!user) return null;

  const hardLimit = MEMBERSHIP_LIMITS[currentMembership];
  // Always honor the user's CURRENT membership tier limit, ignoring any stale
  // maxSubmissions cached on an older assignment record.
  const limit = hardLimit;
  const groupSubmissions = dbAssignment?.group ? getGroupSubmissions(user.id, dbAssignment.group) : [];
  const submitted = groupSubmissions.length;
  const todaySubmissions = getTodaySubmissions(user.id);
  const todayEarnings = todaySubmissions.reduce((sum, s) => sum + s.profit, 0);

  // Use cloud balance
  const balance = cloudProfile?.balance ?? 0;
  const onHold = cloudProfile?.on_hold_balance ?? 0;

  // Build a dedup set from prior submissions for this group. Each submission contributes
  // every identifying token we know — name, combined combo name ("A + B"), each side of
  // the combo, and the image URL — so the same product can never be submitted twice in a
  // single group cycle, regardless of whether it's a regular product or a premium combo.
  const norm = (s: string) => (s || '').trim().toLowerCase();
  const submittedTokens = new Set<string>();
  for (const s of groupSubmissions) {
    const fullName = norm(s.productName);
    if (fullName) {
      submittedTokens.add(`n:${fullName}`);
      // Split combo names so "A + B" also matches a future "A" or "B" attempt
      for (const part of fullName.split('+').map(p => p.trim()).filter(Boolean)) {
        submittedTokens.add(`n:${part}`);
      }
    }
  }
  const isAlreadySubmitted = (p: any) => {
    if (!p) return false;
    const isCombo = !!p._isPremiumCombo;
    const primaryName = norm(isCombo ? p._premiumData?.name : p.name);
    const secondName = isCombo ? norm(p._premiumData?.name2) : '';
    const comboName = isCombo && secondName ? norm(`${p._premiumData?.name} + ${p._premiumData?.name2}`) : '';
    if (primaryName && submittedTokens.has(`n:${primaryName}`)) return true;
    if (secondName && submittedTokens.has(`n:${secondName}`)) return true;
    if (comboName && submittedTokens.has(`n:${comboName}`)) return true;
    return false;
  };
  // The next task must be based on saved submissions, not only the local
  // index state. Realtime/local state can briefly run one ahead and block
  // the final allowed product (for example Silver at 34/35).
  const nextSubmissionIndex = Math.min(currentProductIndex, submitted);
  let effectiveIndex = nextSubmissionIndex;
  while (
    effectiveIndex < assignedProducts.length &&
    isAlreadySubmitted(assignedProducts[effectiveIndex])
  ) {
    effectiveIndex++;
  }
  const activePremiumAssignment = dbAssignment?.group
    ? getPremiumTaskAssignmentForPosition(premiumAssignments, user.id, dbAssignment.group, submitted + 1)
    : undefined;
  const premiumProductForCurrentPosition = activePremiumAssignment ? toPremiumSelection(activePremiumAssignment) : null;
  const currentProduct = premiumProductForCurrentPosition || assignedProducts[effectiveIndex] || null;
  const commissionRate = currentProduct?.commission ?? levelConfig[currentMembership].commission;
  const cost = currentProduct?.price ?? 0;
  const profit = +(cost * commissionRate / 100).toFixed(2);

  // Premium products are only selected from a pending assignment at the next exact position.
  const isPremiumPosition = !!currentProduct?._isPremiumCombo;
  const premiumComboData = currentProduct?._premiumData;
  const premiumCommissionRate = isPremiumPosition ? (premiumComboData?.commission ?? commissionRate) : commissionRate;
  const displayName = isPremiumPosition ? premiumComboData.name : (currentProduct?.name || 'Product');
  const displayCost = isPremiumPosition ? premiumComboData.amount : cost;
  const displayProfit = isPremiumPosition
    ? calculatePremiumComboProfit(
      premiumComboData.price1 ?? premiumComboData.amount,
      premiumComboData.price1 == null ? 0 : (premiumComboData.price2 ?? 0),
      premiumCommissionRate,
    )
    : profit;
  const displayImage = isPremiumPosition ? (premiumComboData.image || currentProduct?.image || '') : (currentProduct?.image || '');

  const pendingProduct = getPendingProduct(user.id);

  const handleStart = async () => {
    // Prevent double-tap: only one Start action may run at a time, and never
    // while a product dialog is already open or a submission is processing.
    if (processingRef.current || showProduct) return;
    processingRef.current = true;
    setIsProcessing(true);
    try {
    if (platformClosed) {
      toast.error("We're closed for today. Task submissions are paused — please check back tomorrow.", { duration: 6000 });
      return;
    }
    // Trial tier: enforce $25 minimum balance to start
    if (currentMembership === 'trial' && (cloudProfile?.balance ?? 0) < 25) {
      toast.error('Trial requires a minimum balance of $25 to start. Please deposit to begin your trial tasks.', { duration: 6000 });
      return;
    }
    // Check if user has an upgrade target set by admin
    const upgradeTarget = getUpgradeTarget(user.id);
    if (upgradeTarget) {
      toast.error(`You must upgrade to ${MEMBERSHIP_LABELS[upgradeTarget.targetLevel]} before you can submit tasks. Go to Activities to upgrade.`, { duration: 6000 });
      return;
    }

    await loadSubmissions(user.id);
    const currentSubmitted = dbAssignment?.group ? getGroupSubmissions(user.id, dbAssignment.group).length : 0;
    if (currentSubmitted >= limit) {
      toast.error('No task available, please contact customer support', { duration: 5000 });
      return;
    }
    if (!dbAssignment?.group) {
      toast.error('No product group is assigned to your account. Please contact customer support.');
      return;
    }

    // Mandatory event gate: if the admin set an event at this exact submission
    // position, the user must claim it on the Events & Rewards page first.
    const nextPosition = currentSubmitted + 1;
    const freshEvents = await fetchUserAssignments(user.id);
    setEventAssignments(freshEvents);
    const dueEvent = freshEvents.find(
      e => Number(e.position) === nextPosition && !isAssignmentPlayed(user.id, e.event_type, e.id),
    );
    if (dueEvent) {
      setActiveEvent(dueEvent);
      return;
    }

    // If assignment exists but products haven't loaded yet, fetch them now so user
    // doesn't have to tap Start again
    let productsForStart = assignedProducts;
    let groupForStart = assignedGroup;
    if (productsForStart.length === 0 && dbAssignment) {
      const result = await getAssignedProductsFromAssignment(dbAssignment, currentMembership);
      setAssignedProducts(result.products);
      setAssignedGroup(result.group);
      productsForStart = result.products;
      groupForStart = result.group;
    }

    // Recompute the effective current product against the (possibly freshly loaded) array
    const latestSubmitted = dbAssignment?.group ? getGroupSubmissions(user.id, dbAssignment.group).length : currentSubmitted;
    let effIdx = Math.min(currentProductIndex, latestSubmitted);
    while (effIdx < productsForStart.length && isAlreadySubmitted(productsForStart[effIdx])) effIdx++;
    let freshPremiumAssignments: PremiumTaskAssignment[];
    try {
      freshPremiumAssignments = await fetchUserPremiumTaskAssignments(user.id);
    } catch (error) {
      console.error('Unable to verify premium task assignments before submission:', error);
      setPremiumAssignments([]);
      toast.error('Unable to verify your task assignment. Please try again.');
      return;
    }
    setPremiumAssignments(freshPremiumAssignments);
    const matchingPremiumAssignment = getPremiumTaskAssignmentForPosition(
      freshPremiumAssignments,
      user.id,
      dbAssignment.group,
      latestSubmitted + 1,
    );
    const curProd: any = matchingPremiumAssignment
      ? toPremiumSelection(matchingPremiumAssignment)
      : productsForStart[effIdx] || null;

    // Final dedup guard — never allow the same product to start twice in this group.
    // This catches stale state and double-taps that slipped past the React-level guards.
    if (curProd && !curProd._isPremiumCombo && isAlreadySubmitted(curProd)) {
      toast.info('This product was already submitted in this group. Loading the next one…', { duration: 3000 });
      setCurrentProductIndex(effIdx + 1);
      return;
    }
    const curIsPremium = !!curProd?._isPremiumCombo;
    const curPremiumData = curProd?._premiumData;
    const curCommission = curProd?.commission ?? levelConfig[currentMembership].commission;
    const curCost = curProd?.price ?? 0;
    const curProfit = +(curCost * curCommission / 100).toFixed(2);
    const curName = curIsPremium ? curPremiumData.name : (curProd?.name || 'Product');
    const curCostDisp = curIsPremium ? curPremiumData.amount : curCost;
    const curProfitDisp = curIsPremium
      ? calculatePremiumComboProfit(
        curPremiumData.price1 ?? curPremiumData.amount,
        curPremiumData.price1 == null ? 0 : (curPremiumData.price2 ?? 0),
        curPremiumData?.commission ?? curCommission,
      )
      : curProfit;
    const curImage = curIsPremium ? (curPremiumData.image || curProd?.image || '') : (curProd?.image || '');
    const curCommRate = curIsPremium ? (curPremiumData?.commission ?? curCommission) : curCommission;

    // If there's a pending product, block and show message
    if (pendingProduct) {
      toast.error('You have a pending product. Please submit the pending product from your Records page to continue.');
      return;
    }

    // Hard cap: only show "No task available" when the user has ACTUALLY submitted
    // the full tier quota (e.g. 25/25 for Trial). Never fire it based solely on the
    // running effIdx, which can be advanced by the dedup skip loop above and would
    // otherwise block the user before they complete the required submissions.
    if (latestSubmitted >= limit) {
      toast.error('No task available, please contact customer support', { duration: 5000 });
      return;
    }

    if (!curProd || (!curProd._isPremiumCombo && effIdx >= productsForStart.length)) {
      toast.error('No more products are available in your assigned group. Please contact customer support.');
      return;
    }

    // For premium positions, use the stored dual-product combo data
    const isPremium = curIsPremium;
    let taskCost = isPremium ? curPremiumData.amount : curCost;
    let secondProduct: { name: string; image: string; cost: number; profit: number } | undefined;

    if (isPremium && curPremiumData) {
      // Build second product from the stored premium combo data
      const p2Cost = curPremiumData.price2 || 0;
      const p2Profit = +(p2Cost * curCommRate / 100).toFixed(2);
      secondProduct = {
        name: curPremiumData.name2 || 'Product 2',
        image: curPremiumData.image2 || curPremiumData.image || '',
        cost: p2Cost,
        profit: p2Profit,
      };
      taskCost = curPremiumData.amount; // Already the combined total
    }

    // Check if user has sufficient balance
    if (balance < taskCost) {
      await holdFundsForTask(user.id, taskCost);
      await loadCloudProfile();
      
      setPendingProduct({
        userId: user.id,
        productName: isPremium ? `${curPremiumData.name} + ${secondProduct?.name || 'Product'}` : curName,
        productImage: curImage,
        cost: taskCost,
        commission: curCommRate,
        profit: curProfitDisp,
        group: groupForStart,
        isPremium: !!isPremium,
        productIndex: effIdx,
        createdAt: new Date().toISOString(),
        secondProduct: isPremium && secondProduct ? secondProduct : undefined,
      });
      setCurrentProductIndex(effIdx + 1);
      const negativeAmount = taskCost - balance;
      toast.error(
        `Insufficient balance! Your balance is now -$${negativeAmount.toFixed(2)}. Product is on hold ($${taskCost.toFixed(2)}). Please deposit funds to continue.`,
        { duration: 8000 }
      );
      return;
    }

    // Deduct cost from balance and hold it
    await holdFundsForTask(user.id, taskCost);
    await loadCloudProfile();

    // Lock the product snapshot so it can't change while dialog is open
    setLockedProduct({
      name: curName, image: curImage,
      cost: isPremium ? (curPremiumData.price1 || curPremiumData.amount) : curCostDisp,
      profit: curProfitDisp, commission: curCommRate,
      group: groupForStart, isPremium: !!isPremium, productIndex: effIdx,
      secondProduct,
    });
    setIsSubmittingPending(false);
    setUserRating(0);
    setUserReview('');
    setShowProduct(true);
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
    }
  };

  // When user closes the dialog without submitting, keep funds on hold and put product in pending
  const handleDialogClose = (open: boolean) => {
    if (!open && showProduct && !isSubmittingPending) {
      const lp = lockedProduct;
      if (lp && onHold > 0) {
        setPendingProduct({
          userId: user.id,
          productName: lp.name,
          productImage: lp.image,
          cost: lp.cost,
          commission: lp.commission,
          profit: lp.profit,
          group: lp.group,
          isPremium: lp.isPremium,
          productIndex: lp.productIndex,
          createdAt: new Date().toISOString(),
          secondProduct: lp.secondProduct,
        });
        setCurrentProductIndex(prev => prev + 1);
        toast.warning('Product moved to Pending. Funds remain on hold until you submit it.');
      }
    }
    setShowProduct(false);
    setLockedProduct(null);
  };

  const creditAndRecord = async (name: string, image: string, pCost: number, pComm: number, pProfit: number, pGroup: string, premium: boolean, returnHeld: boolean) => {
    const saved = await addSubmission({
      id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
      userId: user.id,
      productName: name,
      productImage: image,
      cost: pCost,
      commission: pComm,
      profit: pProfit,
      rating: userRating || undefined,
      review: userReview || undefined,
      submittedAt: new Date().toISOString(),
      group: pGroup,
      isPremium: premium,
    });
    if (!saved) {
      toast.error('Submission could not be saved. Your product is still available; please try again.');
      return false;
    }
    setPremiumAssignments(await fetchUserPremiumTaskAssignments(user.id));

    // Return held amount + profit to balance via cloud
    if (returnHeld) {
      await releaseOnHoldFundsToBalance(user.id, pProfit);
      await loadCloudProfile();
    }

    // Credit referrer via cloud (only if referral commission is enabled for this account)
    const profile = await fetchProfile(user.id);
    if (profile?.referred_by && profile.referral_commission_enabled) {
      await creditReferrerCloud(profile.referred_by, pProfit);
    }
    return true;
  };

  const handleSubmitProduct = async () => {
    // Prevent double-tap on Submit / Submit Task — one submission counts once,
    // and combos (treated as a single product) also count once.
    if (processingRef.current) return;
    processingRef.current = true;
    setIsProcessing(true);
    try {
    if (isSubmittingPending && pendingProduct) {
      const currentProfit = pendingProduct.profit;
      await loadSubmissions(user.id);
      const prevSubmissions = getGroupSubmissions(user.id, pendingProduct.group);
      // Separate combo profit from regular product profits for range validation
      const accumulatedRegularProfit = prevSubmissions.filter(s => !s.isPremium).reduce((sum, s) => sum + s.profit, 0);
      const accumulatedComboProfit = prevSubmissions.filter(s => s.isPremium).reduce((sum, s) => sum + s.profit, 0);
      const regularProfit = pendingProduct.isPremium ? accumulatedRegularProfit : +(accumulatedRegularProfit + currentProfit).toFixed(2);
      const comboProfit = pendingProduct.isPremium ? +(accumulatedComboProfit + currentProfit).toFixed(2) : accumulatedComboProfit;
      const finalTotalProfit = +(regularProfit + comboProfit).toFixed(2);
      const isLastSubmission = (prevSubmissions.length + 1) >= limit;

      const profitRangeError = getTaskSetProfitRangeError({
        previousSubmissions: prevSubmissions,
        currentProfit,
        currentIsPremium: pendingProduct.isPremium,
        membership: currentMembership,
        submissionLimit: limit,
      });
      if (profitRangeError) {
        toast.error(profitRangeError, { duration: 8000 });
        return;
      }

      if (!await creditAndRecord(pendingProduct.productName, pendingProduct.productImage, pendingProduct.cost, pendingProduct.commission, pendingProduct.profit, pendingProduct.group, pendingProduct.isPremium, true)) return;
      clearPendingProduct(user.id);

      if (isLastSubmission) {
        toast.success(`All products submitted! Total earnings: $${finalTotalProfit.toFixed(2)}${comboProfit > 0 ? ` (includes $${comboProfit.toFixed(2)} combo premium)` : ''}`, { duration: 6000 });
      } else {
        toast.success(`Pending product submitted! Earned $${pendingProduct.profit.toFixed(2)}`);
      }
    } else if (lockedProduct) {
      const currentProfit = lockedProduct.profit;
      const totalCost = lockedProduct.cost + (lockedProduct.secondProduct?.cost || 0);

      await loadSubmissions(user.id);
      const prevSubmissions = getGroupSubmissions(user.id, lockedProduct.group);
      // Separate combo profit from regular product profits for range validation
      const accumulatedRegularProfit = prevSubmissions.filter(s => !s.isPremium).reduce((sum, s) => sum + s.profit, 0);
      const accumulatedComboProfit = prevSubmissions.filter(s => s.isPremium).reduce((sum, s) => sum + s.profit, 0);
      const regularProfit = lockedProduct.isPremium ? accumulatedRegularProfit : +(accumulatedRegularProfit + currentProfit).toFixed(2);
      const comboProfit = lockedProduct.isPremium ? +(accumulatedComboProfit + currentProfit).toFixed(2) : accumulatedComboProfit;
      const finalTotalProfit = +(regularProfit + comboProfit).toFixed(2);
      const isLastSubmission = (prevSubmissions.length + 1) >= limit;

      const profitRangeError = getTaskSetProfitRangeError({
        previousSubmissions: prevSubmissions,
        currentProfit,
        currentIsPremium: lockedProduct.isPremium,
        membership: currentMembership,
        submissionLimit: limit,
      });
      if (profitRangeError) {
        toast.error(profitRangeError, { duration: 8000 });
        return;
      }

      if (!await creditAndRecord(lockedProduct.name, lockedProduct.image, totalCost, lockedProduct.commission, currentProfit, lockedProduct.group, lockedProduct.isPremium, true)) return;

      if (isLastSubmission) {
        toast.success(`All products submitted! Total earnings: $${finalTotalProfit.toFixed(2)}${comboProfit > 0 ? ` (includes $${comboProfit.toFixed(2)} combo premium)` : ''}`, { duration: 6000 });
      } else {
        toast.success(`Submitted! Earned $${currentProfit.toFixed(2)}`);
      }
      setCurrentProductIndex(prev => prev + 1);
    }
    setShowProduct(false);
    setIsSubmittingPending(false);
    setLockedProduct(null);
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
    }
  };

  // Display values for dialog - use locked snapshot or pending product data
  const dialogName = isSubmittingPending && pendingProduct ? pendingProduct.productName : (lockedProduct?.name ?? displayName);
  const dialogImage = isSubmittingPending && pendingProduct ? pendingProduct.productImage : (lockedProduct?.image ?? displayImage);
  const dialogCost = isSubmittingPending && pendingProduct ? pendingProduct.cost : (lockedProduct?.cost ?? displayCost);
  const dialogProfit = isSubmittingPending && pendingProduct ? pendingProduct.profit : (lockedProduct?.profit ?? displayProfit);
  const dialogCommission = isSubmittingPending && pendingProduct ? pendingProduct.commission : (lockedProduct?.commission ?? commissionRate);

  // Continuous marquee — visually scrolls non-stop. Content only changes when admin updates it.
  // Duplicate the list so the -50% translate creates a seamless loop.
  const scrollProducts = [...carouselProducts, ...carouselProducts];

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/dashboard')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="font-display text-xl font-bold">Starting</h1>
        </div>
        <MembershipBadge level={currentMembership} size="md" />
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <div className="group relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-4 sm:p-5 shadow-[0_8px_30px_-12px_hsl(var(--primary)/0.35)] transition-all hover:shadow-[0_12px_40px_-12px_hsl(var(--primary)/0.55)]">
          <div className="absolute -top-8 -right-8 h-24 w-24 rounded-full bg-primary/20 blur-2xl" />
          <div className="relative flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 ring-1 ring-primary/25">
                <Wallet className="h-4 w-4 text-primary" />
              </div>
              <p className="text-[10px] sm:text-xs font-bold uppercase tracking-[0.15em] text-primary/80">Balance</p>
            </div>
          </div>
          <p className={`relative text-2xl sm:text-3xl font-black font-display tracking-tight ${balance < 0 ? 'text-red-400' : 'text-blue-200'}`}>
            ${balance.toFixed(2)}
          </p>
        </div>
        <div
          className="group relative overflow-hidden rounded-2xl border p-4 sm:p-5 transition-all"
          style={{
            borderColor: 'hsl(var(--membership-gold) / 0.25)',
            background: 'linear-gradient(135deg, hsl(var(--membership-gold) / 0.12), hsl(var(--membership-gold) / 0.04) 60%, transparent)',
            boxShadow: '0 8px 30px -12px hsl(var(--membership-gold) / 0.35)',
          }}
        >
          <div className="absolute -top-8 -right-8 h-24 w-24 rounded-full blur-2xl" style={{ backgroundColor: 'hsl(var(--membership-gold) / 0.25)' }} />
          <div className="relative flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg ring-1" style={{ backgroundColor: 'hsl(var(--membership-gold) / 0.15)', borderColor: 'hsl(var(--membership-gold) / 0.25)' }}>
                <Clock className="h-4 w-4" style={{ color: 'hsl(var(--membership-gold))' }} />
              </div>
              <p className="text-[10px] sm:text-xs font-bold uppercase tracking-[0.15em]" style={{ color: 'hsl(var(--membership-gold))' }}>On Hold</p>
            </div>
          </div>
          <p className="relative text-2xl sm:text-3xl font-black font-display tracking-tight" style={{ color: 'hsl(var(--membership-gold))' }}>
            ${onHold.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Moving Carousel */}
      <div>
        <h3 className="font-display text-base font-semibold mb-3">Top Rated & Best Selling Products</h3>
        <div className="overflow-hidden rounded-xl border bg-card py-4">
          <div className="product-carousel-track">
            {scrollProducts.map((product, i) => (
              <div
                key={`${product.id}-${i}`}
                className="flex-shrink-0 w-44 mx-3 rounded-xl border bg-card overflow-hidden text-left card-elevated group"
              >
                <div className="relative h-28 overflow-hidden">
                  <img src={product.image} alt={product.title} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110" />
                  <span className="absolute top-1.5 left-1.5 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-accent text-accent-foreground">
                    {product.tag}
                  </span>
                  <span
                    className="absolute top-1.5 right-1.5 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded-full text-white"
                    style={{ backgroundColor: `hsl(${brandColors[product.brand] || '0 0% 30%'})` }}
                  >
                    {product.brand}
                  </span>
                </div>
                <div className="p-2.5 space-y-1.5">
                  <p className="text-[11px] font-semibold font-display line-clamp-1">{product.title}</p>
                  <div className="flex items-center gap-1">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                    <span className="text-[10px] font-bold text-foreground">{product.rating}</span>
                    <span className="text-[9px] text-muted-foreground">({(product.reviews / 1000).toFixed(1)}k)</span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span className="flex items-center gap-0.5 text-[9px]">
                      <Heart className="h-2.5 w-2.5 fill-destructive text-destructive" />
                      {(product.likes / 1000).toFixed(1)}k
                    </span>
                    <span className="flex items-center gap-0.5 text-[9px]">
                      <Eye className="h-2.5 w-2.5" />
                      {(product.sold / 1000).toFixed(1)}k sold
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-primary">${product.price}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* START Button */}
      <div className="flex justify-center">
        <Button
          onClick={handleStart}
          disabled={submitted >= limit || isProcessing || showProduct}
          className="group relative overflow-hidden rounded-2xl py-6 px-12 sm:px-16 text-sm sm:text-base font-black font-display tracking-[0.2em] uppercase gap-2 bg-gradient-to-r from-primary via-primary to-primary/90 hover:from-primary/95 hover:to-primary text-primary-foreground shadow-[0_10px_40px_-10px_hsl(var(--primary)/0.6)] hover:shadow-[0_14px_50px_-10px_hsl(var(--primary)/0.8)] hover:-translate-y-0.5 transition-all duration-300 disabled:opacity-50 disabled:hover:translate-y-0"
        >
          <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
          <span className="relative">Start</span>
          <span className="relative inline-flex items-center justify-center min-w-[3rem] rounded-full bg-white/15 backdrop-blur-sm px-2.5 py-0.5 text-xs font-black ring-1 ring-white/20">
            {Math.min(submitted, limit)}/{limit}
          </span>
        </Button>
      </div>

      {/* Operating Hours Notice */}
      <div className="rounded-xl border bg-card p-4 space-y-2">
        <h3 className="font-display font-bold text-sm">Operating Hours</h3>
        <p className="text-sm text-muted-foreground">• Users may optimize the Product during the daily operation hours from 10am to 22:59pm</p>
        <div className="rounded-lg border bg-accent/10 p-3 text-center">
          <p className="text-xs text-muted-foreground">
            <strong>Notice:</strong> For further explanation, please click "Support" on the platform to contact our online customer service
          </p>
        </div>
      </div>

      {/* Product Submission Dialog */}
      <Dialog open={showProduct} onOpenChange={handleDialogClose}>
        <DialogContent className="w-[100vw] h-[100vh] max-w-[100vw] max-h-[100vh] sm:w-full sm:max-w-lg sm:h-auto sm:max-h-[95vh] p-0 overflow-y-auto bg-background border-0 sm:border sm:rounded-lg rounded-none" aria-describedby={undefined}>
          <DialogTitle className="sr-only">Product Submission</DialogTitle>
          {(currentProduct || isSubmittingPending) && (
            <div className="text-center">
              {isSubmittingPending && (
                <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-2">
                  <p className="text-xs font-bold text-amber-600 uppercase tracking-wider">⚠ Pending Product</p>
                </div>
              )}

              {/* Premium dual-product layout */}
              {lockedProduct?.secondProduct && !isSubmittingPending ? (
                <>
                  {/* Premium Combo Banner */}
                  <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-2">
                    <p className="text-xs font-bold text-amber-600 uppercase tracking-wider">🎁 Premium Combo</p>
                  </div>

                  <h2 className="font-display text-base font-bold pt-4 px-5">
                    {lockedProduct.name} + {lockedProduct.secondProduct.name}
                  </h2>

                  {/* Product 1 */}
                  <div className="px-5 pt-3">
                    <div className="flex items-start gap-3">
                      <div className="rounded-xl overflow-hidden border shadow-md w-24 h-24 flex-shrink-0 bg-muted">
                        <img src={lockedProduct.image} alt={lockedProduct.name} className="w-full h-full object-cover" />
                      </div>
                      <div className="text-left space-y-1 pt-1 flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{lockedProduct.name}</p>
                        <p className="text-sm text-muted-foreground">
                          Cost: <span className="font-bold text-foreground">${lockedProduct.cost.toFixed(2)}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Product 2 */}
                  <div className="px-5 pt-3">
                    <div className="flex items-start gap-3">
                      <div className="rounded-xl overflow-hidden border shadow-md w-24 h-24 flex-shrink-0 bg-muted">
                        <img src={lockedProduct.secondProduct.image} alt={lockedProduct.secondProduct.name} className="w-full h-full object-cover" />
                      </div>
                      <div className="text-left space-y-1 pt-1 flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate">{lockedProduct.secondProduct.name}</p>
                        <p className="text-sm text-muted-foreground">
                          Cost: <span className="font-bold text-foreground">${lockedProduct.secondProduct.cost.toFixed(2)}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Combined details */}
                  <div className="px-5 pt-3 pb-2 space-y-1">
                    <div className="border-t pt-3 space-y-1">
                      <p className="text-sm text-muted-foreground">
                        Combined Cost: <span className="font-bold text-foreground">${(lockedProduct.cost + lockedProduct.secondProduct.cost).toFixed(2)}</span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Total Profit: <span className="font-bold text-green-600">${(lockedProduct.profit + lockedProduct.secondProduct.profit).toFixed(2)}</span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Commission: <span className="font-bold text-foreground">{lockedProduct.commission}%</span>
                      </p>
                    </div>
                  </div>

                  <div className="border-t mx-5" />
                  <div className="px-5 pt-3 pb-2">
                    <p className="text-sm text-muted-foreground mb-2">Rating (optional):</p>
                    <div className="flex justify-center gap-1">
                      {[1, 2, 3, 4, 5].map(star => (
                        <button key={star} onClick={() => setUserRating(prev => prev === star ? 0 : star)} className="focus:outline-none">
                          <Star className={`h-6 w-6 transition-colors ${star <= userRating ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30'}`} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="px-5 pb-3">
                    <p className="text-sm text-muted-foreground mb-1">Review (optional):</p>
                    <Textarea value={userReview} onChange={e => setUserReview(e.target.value)} placeholder="Share your thoughts..." className="text-sm min-h-[50px]" />
                  </div>

                  {/* Single submit for both */}
                  <div className="px-5 pb-5 pt-1">
                    <Button onClick={handleSubmitProduct} disabled={isProcessing} className="w-full font-bold font-display text-sm py-3">
                      {isProcessing ? 'Submitting...' : 'Submit Task'}
                    </Button>
                  </div>
                </>
              ) : (
                /* Standard single-product layout */
                <>
                  <h2 className="font-display text-lg font-bold pt-5 px-5">{dialogName}</h2>
                  <div className="px-8 py-4">
                    <div className="rounded-xl overflow-hidden border shadow-md mx-auto w-full max-w-[220px] aspect-square bg-muted">
                      <img src={dialogImage} alt={dialogName} className="w-full h-full object-cover" />
                    </div>
                  </div>
                  <div className="space-y-1 px-5 pb-3">
                    <p className="text-sm text-muted-foreground">
                      Cost: <span className="font-bold text-foreground">${dialogCost.toFixed(2)}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Profit: <span className="font-bold text-green-600">${dialogProfit.toFixed(2)}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Commission: <span className="font-bold text-foreground">{dialogCommission}%</span>
                    </p>
                  </div>
                  <div className="border-t mx-5" />
                  <div className="px-5 pt-3 pb-2">
                    <p className="text-sm text-muted-foreground mb-2">Rating (optional):</p>
                    <div className="flex justify-center gap-1">
                      {[1, 2, 3, 4, 5].map(star => (
                        <button key={star} onClick={() => setUserRating(prev => prev === star ? 0 : star)} className="focus:outline-none">
                          <Star className={`h-7 w-7 transition-colors ${star <= userRating ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30'}`} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="px-5 pb-4">
                    <p className="text-sm text-muted-foreground mb-2">Review (optional):</p>
                    <Textarea value={userReview} onChange={e => setUserReview(e.target.value)} placeholder="Share your thoughts..." className="text-sm min-h-[60px]" />
                  </div>
                  <div className="px-5 pb-5">
                    <Button onClick={handleSubmitProduct} disabled={isProcessing} className="w-full font-bold font-display text-sm py-3">
                      {isProcessing ? 'Submitting...' : 'Submit Task'}
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!activeEvent} onOpenChange={() => { /* mandatory */ }}>
        <DialogContent
          className="sm:max-w-sm border-0 p-0 overflow-hidden [&>button]:hidden"
          onPointerDownOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <div className="bg-[hsl(235,60%,10%)] text-white px-6 py-7 space-y-5 text-center">
            <DialogTitle className="font-display text-2xl font-black text-white">
              {activeEvent?.event_type === 'spin' ? 'Spin & Win unlocked'
                : activeEvent?.event_type === 'magic_box' ? 'Magic Box unlocked'
                : 'Daily Check-in unlocked'}
            </DialogTitle>
            <p className="text-sm text-white/70">
              An event has been unlocked at task #{submitted + 1}. Go to Events &amp; Rewards and claim it
              before you can continue with this submission.
            </p>
            <Button className="w-full h-11" onClick={() => navigate('/dashboard/rewards')}>
              Go to Events &amp; Rewards
            </Button>
            <button
              type="button"
              className="text-xs text-white/60 underline"
              onClick={async () => {
                const fresh = await fetchUserAssignments(user.id);
                setEventAssignments(fresh);
                const still = fresh.find(
                  e => Number(e.position) === submitted + 1 && !isAssignmentPlayed(user.id, e.event_type, e.id),
                );
                if (still) { toast.error('Please claim your event first.'); return; }
                setActiveEvent(null);
                try { const p = await fetchProfile(user.id); if (p) setCloudProfile(p); } catch (e) { console.error(e); }
                toast.success('Event completed — you can now continue your submission.');
              }}
            >
              I have claimed it
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
