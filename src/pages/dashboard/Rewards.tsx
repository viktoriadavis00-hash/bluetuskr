import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarCheck, Gift, Sparkles, Loader2, Lock, LockOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import {
  fetchEventConfigs, fetchUserAssignments, fetchUserClaims, recordClaim,
  consumeSpinOutcomeAssignment, consumeMagicBoxAssignment, resolveSpinOutcome, resolveMagicBoxOutcome, getSpinAngleForPosition,
  readPlayedKeys, markAssignmentPlayed,
  type EventConfig, type EventAssignment, type EventClaim, type SpinConfig, type SpinSegment, type MagicBoxConfig, type CheckinConfig,
} from '@/lib/rewardsStore';
import { addToBalance, getBalance } from '@/lib/profileStore';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { recordRewardReceipt } from '@/lib/rewardReceipts';
import SpinWheel from '@/components/events/SpinWheel';
import MagicBoxVisual from '@/components/events/MagicBoxVisual';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

export default function Rewards() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [configs, setConfigs] = useState<EventConfig[]>([]);
  const [assignments, setAssignments] = useState<EventAssignment[]>([]);
  const [claims, setClaims] = useState<EventClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [spinning, setSpinning] = useState(false);
  const [spinAngle, setSpinAngle] = useState(0);
  const [spinDisplaySegments, setSpinDisplaySegments] = useState<SpinSegment[] | null>(null);
  const [openingBox, setOpeningBox] = useState(false);
  const [boxResult, setBoxResult] = useState<string | null>(null);
  const [boxPick, setBoxPick] = useState<number | null>(null);
  const [boxPrize, setBoxPrize] = useState<string | null>(null);
  const [claimedNow, setClaimedNow] = useState(false);
  const [payout, setPayout] = useState<{ label: string; amount: number; before: number; tax: number | null; assignmentId?: string } | null>(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [doneKeys, setDoneKeys] = useState<string[]>([]);

  const readDone = (): string[] => (user ? readPlayedKeys(user.id) : []);
  const markDone = (eventType: string, assignmentId: string) => {
    if (!user) return;
    setDoneKeys(markAssignmentPlayed(user.id, eventType, assignmentId));
  };

  const reload = useCallback(async () => {
    if (!user) return;
    const [c, a, cl] = await Promise.all([fetchEventConfigs(), fetchUserAssignments(user.id), fetchUserClaims(user.id)]);
    setConfigs(c); setAssignments(a); setClaims(cl); setDoneKeys(readDone()); setLoading(false);
    // Restore the pending withdrawal card: it stays until the admin disables the
    // withdraw option or deletes the event assignment.
    try {
      const raw = localStorage.getItem(`dm_event_payout_${user.id}`);
      const saved = raw ? JSON.parse(raw) : null;
      const owner = saved ? a.find(x => x.id === saved.assignmentId) : undefined;
      if (saved && owner && owner.withdraw_enabled !== false) setPayout(saved);
      else { setPayout(null); if (saved) localStorage.removeItem(`dm_event_payout_${user.id}`); }
    } catch { /* ignore */ }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void reload();
    const channel = supabase
      .channel(`user-rewards-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_configs' }, () => { void reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_assignments', filter: `user_id=eq.${user.id}` }, () => { void reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_claims', filter: `user_id=eq.${user.id}` }, () => { void reload(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [reload, user]);

  const savePayout = (p: { label: string; amount: number; before: number; tax: number | null; assignmentId: string }) => {
    setPayout(p);
    if (user) { try { localStorage.setItem(`dm_event_payout_${user.id}`, JSON.stringify(p)); } catch { /* ignore */ } }
  };

  const cfgFor = (t: EventConfig['event_type']) => configs.find(c => c.event_type === t);
  const rawAssignedFor = (t: EventConfig['event_type']) => assignments.find(a =>
    a.event_type === t && ((t !== 'spin' && t !== 'magic_box') || !a.consumed),
  );
  /** True once the current assignment has been played — the card stays visible
   *  (only an admin deleting the assignment removes it) but controls are dead. */
  const playedFor = (t: EventConfig['event_type']) => {
    const a = rawAssignedFor(t);
    return !!a && doneKeys.includes(`${t}:${a.id}`);
  };
  /** Assignment that is still playable. */
  const assignedFor = (t: EventConfig['event_type']) => (playedFor(t) ? undefined : rawAssignedFor(t));

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }

  // ----- Check-in -----
  const checkinCfg = cfgFor('checkin');
  const checkinConf = (checkinCfg?.config || {}) as CheckinConfig;
  const checkinAssigned = !!rawAssignedFor('checkin');
  const checkinPlayed = playedFor('checkin');
  const checkinEnabled = !!checkinCfg?.enabled;

  const handleCheckin = async () => {
    const a = assignedFor('checkin');
    if (!user || !a) return;
    markDone('checkin', a.id);
    const reward = Number(checkinConf.reward || 0);
    const before = await getBalance(user.id);
    await recordClaim(user.id, 'checkin', reward, `+$${reward}`);
    if (reward > 0) await addToBalance(user.id, reward);
    await recordRewardReceipt(user.id, user.name, 'checkin', reward);
    toast.success(`Check-in success! +$${reward.toFixed(2)}`);
    savePayout({ label: 'Daily Check-in', amount: reward, before, tax: a.tax_amount ?? null, assignmentId: a.id });
    setClaimedNow(true);
    reload();
  };

  // ----- Spin -----
  const spinCfg = cfgFor('spin');
  const spinConf = (spinCfg?.config || { segments: [] }) as SpinConfig;
  const segments = spinConf.segments || [];
  const pendingSpinAssignment = rawAssignedFor('spin');
  const spinSubmissionPosition = pendingSpinAssignment?.submission_position ?? pendingSpinAssignment?.position;
  const spinPositionLocked = spinSubmissionPosition !== null
    && spinSubmissionPosition !== undefined
    && Number(spinSubmissionPosition) > 0;
  // stays visible while the current spin animation plays, then locks for good
  const spinAssigned = !!pendingSpinAssignment || spinning;
  const spinPlayed = playedFor('spin');
  const spinEnabled = !!spinCfg?.enabled;

  const handleSpin = async () => {
    const spinAssignment = assignedFor('spin');
    if (!user || !spinAssignment || spinPositionLocked || spinning || segments.length === 0) return;
    setSpinning(true);
    let outcome;
    try {
      const override = await consumeSpinOutcomeAssignment();
      outcome = resolveSpinOutcome(segments, override);
    } catch (error) {
      console.error('Unable to start Spin & Win:', error);
      toast.error(error instanceof Error ? error.message : 'Spin & Win could not be started.');
      setSpinning(false);
      return;
    }
    const before = await getBalance(user.id);
    const taxSet = spinAssignment.tax_amount ?? null;
    setSpinDisplaySegments(outcome.segments);
    setSpinAngle(getSpinAngleForPosition(outcome.position, segments.length, spinAngle));
    markDone('spin', spinAssignment.id);
    setTimeout(async () => {
      try {
        await recordClaim(user.id, 'spin', outcome.amount, outcome.label);
        if (outcome.amount > 0) {
          const credited = await addToBalance(user.id, outcome.amount);
          if (!credited) throw new Error('The Spin & Win payout could not be credited.');
        }
        await recordRewardReceipt(user.id, user.name, 'spin', outcome.amount);
        toast[outcome.amount > 0 ? 'success' : 'error'](
          outcome.amount > 0 ? `You won ${outcome.label}!` : 'Better luck next time!',
        );
        savePayout({ label: `Spin & Win — ${outcome.label}`, amount: outcome.amount, before, tax: taxSet, assignmentId: spinAssignment.id });
      } catch (error) {
        console.error('Unable to settle Spin & Win:', error);
        toast.error(error instanceof Error ? error.message : 'Spin & Win could not be settled.');
      } finally {
        setSpinning(false);
        setClaimedNow(true);
        reload();
      }
    }, 5300);
  };

  // ----- Magic Box -----
  const boxCfg = cfgFor('magic_box');
  const boxConf = (boxCfg?.config || { tiers: [] }) as MagicBoxConfig;
  const tiers = boxConf.tiers || [];
  const pendingBoxAssignment = rawAssignedFor('magic_box');
  const boxSubmissionPosition = pendingBoxAssignment?.submission_position ?? pendingBoxAssignment?.position;
  const boxPositionLocked = boxSubmissionPosition !== null
    && boxSubmissionPosition !== undefined
    && Number(boxSubmissionPosition) > 0;
  const boxAssignment = assignedFor('magic_box');
  const boxAssigned = !!pendingBoxAssignment || openingBox || !!boxResult;
  const boxPlayed = openingBox || !!boxResult || playedFor('magic_box');
  const boxEnabled = !!boxCfg?.enabled;

  const handleOpenBox = async (pick: number) => {
    if (!user || !boxAssignment || boxPositionLocked || openingBox) return;
    if (boxResult) return;
    setBoxPick(pick);
    setOpeningBox(true);
    setBoxResult(null);
    try {
      resolveMagicBoxOutcome(tiers, {
        target_tier: boxAssignment.target_tier ?? boxAssignment.forced_outcome,
        target_box_position: boxAssignment.target_box_position ?? null,
        custom_reward_amount: boxAssignment.custom_reward_amount ?? null,
      });
      const assignment = await consumeMagicBoxAssignment();
      const outcome = resolveMagicBoxOutcome(tiers, assignment);
      markDone('magic_box', boxAssignment.id);
      const before = await getBalance(user.id);
      const taxSet = boxAssignment.tax_amount ?? null;
      setTimeout(async () => {
        try {
          await recordClaim(user.id, 'magic_box', outcome.amount, outcome.label);
          if (outcome.amount > 0) {
            const credited = await addToBalance(user.id, outcome.amount);
            if (!credited) throw new Error('The Magic Box reward could not be credited.');
            await recordRewardReceipt(user.id, user.name, 'magic_box', outcome.amount);
          }
          setBoxPrize(outcome.amount > 0 ? `+$${outcome.amount.toFixed(2)}` : 'Lose');
          setBoxResult(outcome.amount > 0
            ? `Box #${outcome.position} — ${outcome.tier.icon} ${outcome.tier.label} — +$${outcome.amount.toFixed(2)}`
            : `Box #${outcome.position} — ${outcome.tier.icon} Lose`);
          toast[outcome.amount > 0 ? 'success' : 'error'](
            outcome.amount > 0
              ? `${outcome.tier.label}: +$${outcome.amount.toFixed(2)}`
              : 'Magic Box: Lose',
          );
          savePayout({
            label: `Magic Box — ${outcome.label}`,
            amount: outcome.amount,
            before,
            tax: taxSet,
            assignmentId: boxAssignment.id,
          });
          setClaimedNow(true);
        } catch (error) {
          console.error('Unable to settle Magic Box reward:', error);
          toast.error(error instanceof Error ? error.message : 'Magic Box reward could not be settled.');
        } finally {
          setOpeningBox(false);
          reload();
        }
      }, 1700);
    } catch (error) {
      console.error('Unable to open Magic Box:', error);
      toast.error(error instanceof Error ? error.message : 'Magic Box could not be opened.');
      setOpeningBox(false);
      setBoxPick(null);
    }
  };

  const UNAVAILABLE_MSG: Record<string, string> = {
    checkin: 'Daily Check-in is currently unavailable',
    spin: 'Spin & Win currently unavailable',
    magic_box: 'Magic Box is currently unavailable',
  };
  const notifyUnavailable = (type: 'checkin' | 'spin' | 'magic_box') => {
    toast.error(UNAVAILABLE_MSG[type], { description: 'Please check back later.' });
  };
  const LockBadge = ({ open }: { open: boolean }) => (
    <div
      className={`h-8 w-8 rounded-full flex items-center justify-center ${
        open ? 'bg-emerald-500/15 text-emerald-600' : 'bg-muted text-muted-foreground'
      }`}
      title={open ? 'Unlocked' : 'Locked'}
    >
      {open ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto space-y-4 animate-fade-in pb-20">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)}><ArrowLeft className="h-5 w-5" /></Button>
        <div>
          <h1 className="font-display text-xl font-bold">Daily Events & Rewards</h1>
          <p className="text-xs text-muted-foreground">Check-in, Spin & Win, and Magic Box</p>
        </div>
      </div>

      {/* Check-in */}
      {payout && (
        <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-3 animate-fade-in">
          <h3 className="font-display font-bold">{payout.label}</h3>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Account balance</span>
              <span className="font-semibold">${payout.before.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">+ Reward amount</span>
              <span className="font-semibold text-emerald-600">+${payout.amount.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between border-t pt-2">
              <span className="font-medium">Total balance</span>
              <span className="font-display text-lg font-black">${(payout.before + payout.amount).toFixed(2)}</span>
            </div>
          </div>
          <Button className="w-full" onClick={() => setWithdrawOpen(true)}>Withdraw</Button>
        </div>
      )}

      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">Withdraw funds</DialogTitle>
          </DialogHeader>
          {payout && (
            <div className="space-y-4">
              <div className="rounded-xl border bg-muted/30 p-4 text-center">
                <p className="text-xs text-muted-foreground">Total withdrawable amount</p>
                <p className="font-display text-3xl font-black">${(payout.before + payout.amount).toFixed(2)}</p>
              </div>
              {payout.tax !== null && payout.tax > 0 ? (
                <>
                  <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
                    <span className="font-medium">Withdrawal tax due</span>
                    <span className="font-display font-black text-amber-600">${payout.tax.toFixed(2)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Pay the withdrawal tax to release your funds. Taxes are paid from your deposit wallet.
                  </p>
                  <Button className="w-full" onClick={() => { setWithdrawOpen(false); navigate('/dashboard/wallet'); }}>
                    Pay tax ${payout.tax.toFixed(2)}
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground text-center">No tax is required for this withdrawal.</p>
                  <Button className="w-full" onClick={() => { setWithdrawOpen(false); navigate('/dashboard/wallet'); }}>
                    Continue to withdrawal
                  </Button>
                </>
              )}
              <Button variant="ghost" className="w-full" onClick={() => setWithdrawOpen(false)}>Not now</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {claimedNow && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center justify-between gap-3 animate-fade-in">
          <p className="text-sm font-medium">Reward claimed — this event is now closed.</p>
          <Button size="sm" onClick={() => navigate('/dashboard/submit')}>Continue task</Button>
        </div>
      )}
      <div
        className={`rounded-2xl border bg-card p-5 shadow-sm ${
          !checkinEnabled || !checkinAssigned ? 'cursor-pointer hover:bg-muted/30 transition-colors' : ''
        }`}
        onClick={() => { if (!checkinEnabled || !checkinAssigned) notifyUnavailable('checkin'); }}
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="h-10 w-10 rounded-xl bg-emerald-500/10 flex items-center justify-center">
            <CalendarCheck className="h-5 w-5 text-emerald-500" />
          </div>
          <div className="flex-1">
            <h2 className="font-display font-bold">Daily Check-in</h2>
            <p className="text-xs text-muted-foreground">Claim your daily reward</p>
          </div>
          <LockBadge open={checkinEnabled && checkinAssigned && !checkinPlayed} />
        </div>
        {checkinEnabled && checkinAssigned && (
            <div className="space-y-3">
              <div className="text-center py-6 rounded-xl bg-gradient-to-br from-emerald-500/10 to-emerald-500/5 border border-emerald-500/20">
                <p className="text-xs text-muted-foreground">Today's Reward</p>
                <p className="text-3xl font-display font-black text-emerald-600">${Number(checkinConf.reward || 0).toFixed(2)}</p>
              </div>
              <Button className="w-full" onClick={handleCheckin} disabled={checkinPlayed}>
                {checkinPlayed ? 'Already checked in' : 'Check in now'}
              </Button>
            </div>
          )}
      </div>

      {/* Spin */}
      <div
        className={`rounded-2xl border bg-card p-5 shadow-sm ${
          !spinEnabled || !spinAssigned || segments.length === 0 ? 'cursor-pointer hover:bg-muted/30 transition-colors' : ''
        }`}
        onClick={() => { if (!spinEnabled || !spinAssigned || segments.length === 0) notifyUnavailable('spin'); }}
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="h-10 w-10 rounded-xl bg-violet-500/10 flex items-center justify-center">
            <Sparkles className="h-5 w-5 text-violet-500" />
          </div>
          <div className="flex-1">
            <h2 className="font-display font-bold">Spin & Win</h2>
            <p className="text-xs text-muted-foreground">Spin the wheel for a chance to win</p>
          </div>
          <LockBadge open={spinEnabled && spinAssigned && !spinPositionLocked && !spinPlayed && segments.length > 0} />
        </div>
        {spinEnabled && spinAssigned && segments.length > 0 && (
            <div className="space-y-4">
              <SpinWheel segments={spinDisplaySegments || segments} angle={spinAngle} spinning={spinning} />
              {spinPositionLocked && (
                <p className="text-center text-xs text-muted-foreground">
                  This spin unlocks automatically at task #{spinSubmissionPosition}.
                </p>
              )}
              <Button className="w-full" onClick={handleSpin} disabled={spinning || spinPlayed || spinPositionLocked}>
                {spinning ? 'Spinning…'
                  : spinPlayed ? 'Already spun'
                  : spinPositionLocked ? `Available at task #${spinSubmissionPosition}`
                  : 'Spin'}
              </Button>
            </div>
          )}
      </div>

      {/* Magic Box */}
      <div
        className={`rounded-2xl border bg-card p-5 shadow-sm ${
          !boxEnabled || !boxAssigned ? 'cursor-pointer hover:bg-muted/30 transition-colors' : ''
        }`}
        onClick={() => { if (!boxEnabled || !boxAssigned) notifyUnavailable('magic_box'); }}
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="h-10 w-10 rounded-xl bg-amber-500/10 flex items-center justify-center">
            <Gift className="h-5 w-5 text-amber-500" />
          </div>
          <div className="flex-1">
            <h2 className="font-display font-bold">Magic Box</h2>
            <p className="text-xs text-muted-foreground">Open your mystery reward</p>
          </div>
          <LockBadge open={boxEnabled && boxAssigned && !boxPositionLocked && !boxPlayed} />
        </div>
        {boxEnabled && boxAssigned && (
            <div className="space-y-3">
              <div className="text-center py-8 rounded-xl bg-gradient-to-br from-amber-500/15 to-amber-500/5 border border-amber-500/20">
                <MagicBoxVisual
                  state={openingBox ? 'shaking' : (boxResult || boxPlayed) ? 'opened' : 'idle'}
                  selected={boxPick}
                  prize={boxPrize}
                  imageUrl={boxConf.image_url}
                  onSelect={boxPlayed || boxPositionLocked ? () => {} : handleOpenBox}
                />
                {boxResult && <p className="mt-3 font-display font-bold text-lg">{boxResult}</p>}
              </div>
              <p className="text-center text-xs text-muted-foreground">
                {openingBox ? 'Opening…'
                  : boxResult || boxPlayed ? 'Box opened'
                  : boxPositionLocked ? `This box unlocks automatically at task #${boxSubmissionPosition}.`
                  : 'Tap a box to open it'}
              </p>
            </div>
          )}
      </div>

      {/* History */}
      {claims.length > 0 && (
        <div className="rounded-2xl border bg-card p-5">
          <h3 className="font-display font-bold mb-3">Recent Rewards</h3>
          <div className="space-y-2">
            {claims.slice(0, 8).map(c => (
              <div key={c.id} className="flex items-center justify-between text-sm py-2 border-b last:border-0">
                <span className="capitalize">{c.event_type.replace('_',' ')}</span>
                <span className="text-muted-foreground text-xs">{new Date(c.claimed_at).toLocaleString()}</span>
                <span className={`font-semibold ${c.amount > 0 ? 'text-green-600' : 'text-muted-foreground'}`}>{c.amount > 0 ? `+$${c.amount.toFixed(2)}` : c.result}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}