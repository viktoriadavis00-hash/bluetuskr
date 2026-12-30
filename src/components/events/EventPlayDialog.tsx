import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import SpinWheel from './SpinWheel';
import MagicBoxVisual from './MagicBoxVisual';
import {
  recordClaim, consumeSpinOutcomeAssignment, consumeMagicBoxAssignment,
  resolveSpinOutcome, resolveMagicBoxOutcome, getSpinAngleForPosition,
  type EventAssignment, type EventConfig, type SpinSegment, type MagicTier,
} from '@/lib/rewardsStore';
import { addToBalance } from '@/lib/profileStore';
import { recordRewardReceipt } from '@/lib/rewardReceipts';

interface Props {
  open: boolean;
  userId: string;
  userName: string;
  assignment: EventAssignment | null;
  config: EventConfig | null;
  onCompleted: () => void;
}

/**
 * Mandatory in-flow event popup. Fires at the exact submission position the admin
 * configured — the user must play it through before the task can continue.
 */
export default function EventPlayDialog({ open, userId, userName, assignment, config, onCompleted }: Props) {
  const [angle, setAngle] = useState(0);
  const [spinDisplaySegments, setSpinDisplaySegments] = useState<SpinSegment[] | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [boxState, setBoxState] = useState<'idle' | 'shaking' | 'opened'>('idle');
  const [boxPick, setBoxPick] = useState<number | null>(null);
  const [boxPrize, setBoxPrize] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setAngle(0); setSpinDisplaySegments(null); setSpinning(false); setBoxState('idle');
      setBoxPick(null); setBoxPrize(null); setResult(null); setBusy(false);
    }
  }, [open, assignment?.id]);

  if (!assignment || !config) return null;
  const type = assignment.event_type;
  const conf: any = config.config || {};
  const segments: SpinSegment[] = conf.segments || [];
  const tiers: MagicTier[] = conf.tiers || [];

  const settle = async (amount: number, label: string) => {
    await recordClaim(userId, type, amount, label);
    if (amount > 0) {
      const credited = await addToBalance(userId, amount);
      if (!credited && (type === 'spin' || type === 'magic_box')) {
        throw new Error(`${type === 'spin' ? 'Spin & Win' : 'Magic Box'} reward could not be credited.`);
      }
      await recordRewardReceipt(userId, userName, type, amount);
    }
    setResult(amount > 0
      ? `${label} — +$${amount.toFixed(2)}`
      : type === 'magic_box' ? label : `${label} — no win this time`);
    toast[amount > 0 ? 'success' : 'error'](
      amount > 0 ? `You won $${amount.toFixed(2)}!` : type === 'magic_box' ? 'Magic Box: Lose' : 'Better luck next time!',
    );
    setBusy(false);
  };

  const doSpin = async () => {
    if (busy || spinning || segments.length === 0) return;
    setBusy(true); setSpinning(true);
    try {
      const override = await consumeSpinOutcomeAssignment();
      const outcome = resolveSpinOutcome(segments, override);
      setSpinDisplaySegments(outcome.segments);
      setAngle(getSpinAngleForPosition(outcome.position, segments.length, angle));
      window.setTimeout(async () => {
        setSpinning(false);
        try {
          await settle(outcome.amount, outcome.label);
        } catch (error) {
          console.error('Unable to settle Spin & Win:', error);
          toast.error(error instanceof Error ? error.message : 'Spin & Win could not be settled.');
          setBusy(false);
        }
      }, 5300);
    } catch (error) {
      console.error('Unable to start Spin & Win:', error);
      toast.error(error instanceof Error ? error.message : 'Spin & Win could not be started.');
      setBusy(false);
      setSpinning(false);
    }
  };

  const doOpen = async (pick: number) => {
    if (busy || boxState !== 'idle') return;
    setBusy(true);
    setBoxPick(pick);
    try {
      resolveMagicBoxOutcome(tiers, {
        target_tier: assignment.target_tier ?? assignment.forced_outcome,
        target_box_position: assignment.target_box_position ?? null,
        custom_reward_amount: assignment.custom_reward_amount ?? null,
      });
      const consumed = await consumeMagicBoxAssignment();
      const outcome = resolveMagicBoxOutcome(tiers, consumed);
      setBoxState('shaking');
      window.setTimeout(async () => {
        setBoxState('opened');
        setBoxPrize(outcome.amount > 0 ? `+$${outcome.amount.toFixed(2)}` : 'Lose');
        try {
          await settle(
            outcome.amount,
            outcome.amount > 0
              ? `Box #${outcome.position} — ${outcome.tier.icon} ${outcome.tier.label}`
              : `Box #${outcome.position} — Lose`,
          );
        } catch (error) {
          console.error('Unable to settle Magic Box reward:', error);
          toast.error(error instanceof Error ? error.message : 'Magic Box reward could not be settled.');
          setBusy(false);
        }
      }, 1700);
    } catch (error) {
      console.error('Unable to open Magic Box:', error);
      toast.error(error instanceof Error ? error.message : 'Magic Box could not be opened.');
      setBusy(false);
      setBoxPick(null);
    }
  };

  const doCheckin = async () => {
    if (busy) return;
    setBusy(true);
    await settle(Number(conf.reward || 0), 'Daily Check-in');
  };

  const title = type === 'spin' ? 'Spin & Win' : type === 'magic_box' ? 'Magic Box' : 'Daily Check-in';
  const subtitle = result
    ? 'Reward credited to your wallet'
    : 'Complete this event to continue your submission';

  return (
    <Dialog open={open} onOpenChange={() => { /* mandatory — cannot dismiss */ }}>
      <DialogContent
        className="sm:max-w-md border-0 p-0 overflow-hidden [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <div className="bg-[hsl(235,60%,10%)] text-white px-6 py-6 space-y-5">
          <div className="text-center space-y-1">
            <DialogTitle className="font-display text-2xl font-black tracking-tight text-white">{title}</DialogTitle>
            <p className="text-xs text-white/60">{subtitle}</p>
          </div>

          {type === 'spin' && <SpinWheel segments={spinDisplaySegments || segments} angle={angle} spinning={spinning} />}
          {type === 'magic_box' && (
            <MagicBoxVisual state={boxState} selected={boxPick} prize={boxPrize} imageUrl={conf.image_url} onSelect={doOpen} />
          )}
          {type === 'checkin' && (
            <div className="text-center py-6 rounded-2xl bg-white/5 border border-white/10">
              <p className="text-xs text-white/60">Today's Reward</p>
              <p className="text-4xl font-display font-black text-emerald-400">${Number(conf.reward || 0).toFixed(2)}</p>
            </div>
          )}

          {result && (
            <div className="text-center rounded-xl bg-amber-400/15 border border-amber-400/30 py-3 px-4">
              <p className="font-display font-bold text-amber-300">{result}</p>
            </div>
          )}

          {result ? (
            <Button className="w-full h-11" onClick={onCompleted}>Continue submission</Button>
          ) : type === 'magic_box' ? (
            <p className="text-center text-xs text-white/60 py-2">
              {busy ? 'Opening…' : 'Tap one of the boxes to reveal your reward'}
            </p>
          ) : (
            <Button
              className="w-full h-11"
              disabled={busy}
              onClick={type === 'spin' ? doSpin : doCheckin}
            >
              {busy
                ? type === 'spin' ? 'Spinning…' : 'Claiming…'
                : type === 'spin' ? 'Spin the wheel' : 'Check in now'}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}