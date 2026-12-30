import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Plus, Trash2, Users, CalendarCheck, Sparkles, Gift, Loader2, Save } from 'lucide-react';
import {
  fetchEventConfigs, updateEventConfig, fetchEventAssignments, assignEvent, assignMagicBoxEvent, assignSpinEvent, unassignEvent,
  spinSegmentAmount, DEFAULT_SPIN_SEGMENTS,
  type EventConfig, type EventAssignment, type EventType, type CheckinConfig, type MagicBoxConfig, type SpinConfig, type SpinSegment, type MagicTier,
  type SpinForcedMode,
} from '@/lib/rewardsStore';
import { fetchAllProfiles, type ProfileData } from '@/lib/profileStore';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const META: Record<EventType, { label: string; icon: any; color: string; bg: string }> = {
  checkin:   { label: 'Check-in Bonus', icon: CalendarCheck, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  spin:      { label: 'Spin & Win',     icon: Sparkles,      color: 'text-violet-500',  bg: 'bg-violet-500/10' },
  magic_box: { label: 'Magic Box',      icon: Gift,           color: 'text-amber-500',   bg: 'bg-amber-500/10' },
};

export default function EventsRewards() {
  const [configs, setConfigs] = useState<EventConfig[]>([]);
  const [assignments, setAssignments] = useState<EventAssignment[]>([]);
  const [profiles, setProfiles] = useState<ProfileData[]>([]);
  const [loading, setLoading] = useState(true);
  const [assignDialog, setAssignDialog] = useState<{ open: boolean; type: EventType | null }>({ open: false, type: null });
  const [search, setSearch] = useState('');
  const [positions, setPositions] = useState<Record<string, string>>({});
  const [spinAssignStep, setSpinAssignStep] = useState<1 | 2>(1);
  const [selectedSpinUserId, setSelectedSpinUserId] = useState('');
  const [spinSubmissionPosition, setSpinSubmissionPosition] = useState('');
  const [spinForcedMode, setSpinForcedMode] = useState<SpinForcedMode>('random');
  const [spinTargetPosition, setSpinTargetPosition] = useState('2');
  const [spinCustomWinAmount, setSpinCustomWinAmount] = useState('');
  const [magicAssignStep, setMagicAssignStep] = useState<1 | 2>(1);
  const [selectedMagicUserId, setSelectedMagicUserId] = useState('');
  const [magicSubmissionPosition, setMagicSubmissionPosition] = useState('');
  const [magicTargetBoxPosition, setMagicTargetBoxPosition] = useState('1');
  const [magicCustomRewardAmount, setMagicCustomRewardAmount] = useState('');

  const reload = async () => {
    try {
      const [c, a, p] = await Promise.all([
        fetchEventConfigs(), fetchEventAssignments(), fetchAllProfiles(),
      ]);
      setConfigs(c); setAssignments(a); setProfiles(p);
    } catch (error) {
      console.error('Unable to load event configuration:', error);
      toast.error(error instanceof Error ? error.message : 'Unable to load event configuration.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void reload();
    const channel = supabase
      .channel('admin-events-rewards')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_configs' }, () => { void reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_assignments' }, () => { void reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => { void reload(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const cfg = (t: EventType) => configs.find(c => c.event_type === t);
  const setCfg = (t: EventType, updater: (c: EventConfig) => EventConfig) =>
    setConfigs(prev => prev.map(c => c.event_type === t ? updater(c) : c));

  const saveConfig = async (t: EventType) => {
    const c = cfg(t); if (!c) return;
    if (t === 'spin') {
      const spinConfig = c.config as SpinConfig;
      const segments = Array.isArray(spinConfig.segments) ? spinConfig.segments : [];
      if (segments.length === 0) {
        toast.error('Add at least one wheel segment before saving.');
        return;
      }
      if (segments.some(segment =>
        segment.label.trim().toLowerCase() === 'win' && spinSegmentAmount(segment) <= 0,
      )) {
        toast.error('Enter a positive payout for every Win segment before saving.');
        return;
      }
    }
    try { await updateEventConfig(t, { enabled: c.enabled, config: c.config }); toast.success('Saved'); }
    catch (e: any) { toast.error(e.message || 'Save failed'); }
  };

  const toggleEnabled = async (t: EventType, enabled: boolean) => {
    setCfg(t, c => ({ ...c, enabled }));
    try { await updateEventConfig(t, { enabled }); toast.success(enabled ? 'Enabled' : 'Disabled'); }
    catch (e: any) { toast.error(e.message); }
  };

  const assignedFor = (t: EventType) => assignments.filter(
    a => a.event_type === t && ((t !== 'spin' && t !== 'magic_box') || !a.consumed),
  );

  const handleAssign = async (userId: string, userName: string, t: EventType) => {
    try {
      const posRaw = positions[userId];
      const pos = posRaw && !isNaN(Number(posRaw)) && Number(posRaw) >= 1 ? Number(posRaw) : null;
      await assignEvent(userId, userName, t, null, pos);
      toast.success(`Assigned ${userName}`);
      reload();
    } catch (e: any) { toast.error(e.message); }
  };

  const handleUnassign = async (userId: string, t: EventType) => {
    try { await unassignEvent(userId, t); toast.success('Removed'); reload(); }
    catch (e: any) { toast.error(e.message); }
  };

  const getSpinSegments = (): SpinSegment[] => {
    const config = cfg('spin')?.config as SpinConfig | undefined;
    return config?.segments?.length ? config.segments : DEFAULT_SPIN_SEGMENTS;
  };

  const getMagicTiers = (): MagicTier[] => {
    const config = cfg('magic_box')?.config as MagicBoxConfig | undefined;
    return Array.isArray(config?.tiers) ? config.tiers : [];
  };

  const openAssignDialog = (type: EventType) => {
    setAssignDialog({ open: true, type });
    setSearch('');
    setSpinAssignStep(1);
    setSelectedSpinUserId('');
    setSpinSubmissionPosition('');
    setSpinForcedMode('random');
    setMagicAssignStep(1);
    setSelectedMagicUserId('');
    setMagicSubmissionPosition('');
  };

  const closeAssignDialog = () => {
    setAssignDialog({ open: false, type: null });
    setSpinAssignStep(1);
    setSelectedSpinUserId('');
    setMagicAssignStep(1);
    setSelectedMagicUserId('');
  };

  const selectSpinUser = (profile: ProfileData) => {
    const segments = getSpinSegments();
    const firstWinIndex = segments.findIndex(segment => spinSegmentAmount(segment) > 0);
    setSelectedSpinUserId(profile.user_id);
    setSpinAssignStep(2);
    setSpinSubmissionPosition('');
    setSpinForcedMode('random');
    setSpinTargetPosition(firstWinIndex >= 0 ? String(firstWinIndex + 1) : '');
    setSpinCustomWinAmount(firstWinIndex >= 0 ? String(spinSegmentAmount(segments[firstWinIndex])) : '');
  };

  const selectMagicUser = (profile: ProfileData) => {
    const tiers = getMagicTiers();
    setSelectedMagicUserId(profile.user_id);
    setMagicAssignStep(2);
    setMagicSubmissionPosition('');
    setMagicTargetBoxPosition(tiers.length ? '1' : '');
    setMagicCustomRewardAmount(tiers.length ? String(tiers[0].amount) : '');
  };

  const handleAssignMagicBox = async () => {
    const profile = profiles.find(item => item.user_id === selectedMagicUserId);
    if (!profile) return;
    const tiers = getMagicTiers();
    const submissionPosition = magicSubmissionPosition.trim() ? Number(magicSubmissionPosition) : null;
    if (submissionPosition !== null && (!Number.isInteger(submissionPosition) || submissionPosition < 1)) {
      toast.error('Submission position must be a positive whole number.');
      return;
    }

    const targetBoxPosition = Number(magicTargetBoxPosition);
    const targetTier = tiers[targetBoxPosition - 1];
    const customRewardAmount = magicCustomRewardAmount.trim() ? Number(magicCustomRewardAmount) : Number.NaN;
    if (!targetTier) {
      toast.error('Choose a configured Magic Box tier.');
      return;
    }
    if (!Number.isFinite(customRewardAmount) || customRewardAmount < 0) {
      toast.error('Custom reward amount must be zero or greater.');
      return;
    }

    try {
      await assignMagicBoxEvent(
        profile.user_id,
        profile.name,
        submissionPosition,
        targetTier.key,
        targetBoxPosition,
        customRewardAmount,
      );
      toast.success(`Assigned Magic Box to ${profile.name}`);
      closeAssignDialog();
      await reload();
    } catch (error) {
      console.error('Unable to assign Magic Box:', error);
      toast.error(error instanceof Error ? error.message : 'Unable to assign Magic Box.');
    }
  };

  const handleAssignSpin = async () => {
    const profile = profiles.find(item => item.user_id === selectedSpinUserId);
    if (!profile) return;
    const segments = getSpinSegments();
    const submissionPosition = spinSubmissionPosition.trim() ? Number(spinSubmissionPosition) : null;
    if (
      submissionPosition !== null &&
      (!Number.isInteger(submissionPosition) || submissionPosition < 1)
    ) {
      toast.error('Submission position must be a positive whole number.');
      return;
    }

    let targetPosition: number | null = null;
    let customWinAmount: number | null = null;
    if (spinForcedMode === 'force_win') {
      targetPosition = Number(spinTargetPosition);
      const targetSegment = segments[targetPosition - 1];
      customWinAmount = Number(spinCustomWinAmount);
      if (!targetSegment || spinSegmentAmount(targetSegment) <= 0) {
        toast.error('Choose a configured Win position.');
        return;
      }
      if (!Number.isFinite(customWinAmount) || customWinAmount <= 0) {
        toast.error('Custom win amount must be greater than $0.00.');
        return;
      }
    } else if (spinForcedMode === 'force_lose') {
      const losingPositions = segments
        .map((segment, index) => spinSegmentAmount(segment) <= 0 ? index + 1 : null)
        .filter((position): position is number => position !== null);
      if (losingPositions.length === 0) {
        toast.error('The wheel has no Lose positions to target.');
        return;
      }
      if (spinTargetPosition !== 'any') {
        targetPosition = Number(spinTargetPosition);
        if (!losingPositions.includes(targetPosition)) {
          toast.error('Choose a configured Lose position.');
          return;
        }
      }
    }

    try {
      await assignSpinEvent(
        profile.user_id,
        profile.name,
        submissionPosition,
        spinForcedMode,
        targetPosition,
        customWinAmount,
      );
      toast.success(`Assigned Spin & Win to ${profile.name}`);
      closeAssignDialog();
      await reload();
    } catch (error) {
      console.error('Unable to assign Spin & Win:', error);
      toast.error(error instanceof Error ? error.message : 'Unable to assign Spin & Win.');
    }
  };

  if (loading) return <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  // ----- Renderers per event type -----
  const renderCheckin = () => {
    const c = cfg('checkin'); if (!c) return null;
    const conf = c.config as CheckinConfig;
    return (
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">Interval (hours)</Label>
          <Input type="number" value={conf.interval_hours ?? 24}
            onChange={e => setCfg('checkin', cc => ({ ...cc, config: { ...conf, interval_hours: Number(e.target.value) } }))}
            onBlur={() => saveConfig('checkin')} />
        </div>
        <div>
          <Label className="text-xs">Reward ($)</Label>
          <Input type="number" step="0.01" value={conf.reward ?? 0}
            onChange={e => setCfg('checkin', cc => ({ ...cc, config: { ...conf, reward: Number(e.target.value) } }))}
            onBlur={() => saveConfig('checkin')} />
        </div>
      </div>
    );
  };

  const renderSpin = () => {
    const c = cfg('spin'); if (!c) return null;
    const conf = c.config as SpinConfig;
    const segs: SpinSegment[] = Array.isArray(conf.segments) && conf.segments.length
      ? conf.segments
      : DEFAULT_SPIN_SEGMENTS;
    const updateSeg = (i: number, patch: Partial<SpinSegment>) => {
      const next = segs.map((s, idx) => idx === i ? { ...s, ...patch } : s);
      setCfg('spin', cc => ({ ...cc, config: { ...conf, segments: next } }));
    };
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Configure the wheel segments and win amounts.</p>
          {segs.map((s, i) => {
            const isWin = s.label.trim().toLowerCase() === 'win' || spinSegmentAmount(s) > 0;
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                <input
                  type="color"
                  value={s.color}
                  onChange={e => updateSeg(i, { color: e.target.value })}
                  className="h-9 w-9 rounded border cursor-pointer"
                  aria-label={`Position ${i + 1} color`}
                />
                <span className="min-w-24 text-xs text-muted-foreground">Position #{i + 1}</span>
                <Select
                  value={isWin ? 'win' : 'lose'}
                  onValueChange={value => updateSeg(i, value === 'win'
                    ? { label: 'Win', amount: 100 }
                    : { label: 'Lose', amount: 0 })}
                >
                  <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="lose">Lose</SelectItem>
                    <SelectItem value="win">Win</SelectItem>
                  </SelectContent>
                </Select>
                {isWin && (
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={s.amount > 0 ? s.amount : ''}
                    onChange={e => {
                      const amount = e.target.value === '' ? 0 : Number(e.target.value);
                      updateSeg(i, {
                        amount,
                        label: amount > 0 ? `$${amount.toFixed(2)}` : 'Win',
                      });
                    }}
                    className="w-32"
                    aria-label={`Position ${i + 1} win amount`}
                    placeholder="Payout"
                  />
                )}
                <span className={`ml-auto rounded-full px-2 py-1 text-[11px] ${
                  isWin ? 'bg-amber-500/15 text-amber-700' : 'bg-red-500/10 text-red-600'
                }`}>
                  Pos #{i + 1} • {isWin ? 'Win' : 'Lose'}
                </span>
                <Button size="icon" variant="ghost" onClick={() => {
                  setCfg('spin', cc => ({ ...cc, config: { ...conf, segments: segs.filter((_, idx) => idx !== i) } }));
                }} aria-label={`Delete position ${i + 1}`}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            );
          })}
        <div className="flex gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => {
            setCfg('spin', cc => ({
              ...cc,
              config: { ...conf, segments: [...segs, { label: 'Lose', amount: 0, color: '#3b82f6' }] },
            }));
          }}><Plus className="h-4 w-4 mr-1" /> Add Segment</Button>
          <Button size="sm" onClick={() => saveConfig('spin')}><Save className="h-4 w-4 mr-1" />Save Configuration</Button>
        </div>
      </div>
    );
  };

  const renderMagicBox = () => {
    const c = cfg('magic_box'); if (!c) return null;
    const conf = c.config as any;
    const tiers: MagicTier[] = conf.tiers || [];
    const updateTier = (i: number, patch: Partial<MagicTier>) => {
      const next = tiers.map((t, idx) => idx === i ? { ...t, ...patch } : t);
      setCfg('magic_box', cc => ({ ...cc, config: { ...conf, tiers: next } }));
    };
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Configure mystery box tiers (set amount to 0 for "Lose")</p>
        <div className="space-y-1">
          <Label className="text-xs">Custom box image URL (optional)</Label>
          <Input
            type="url"
            value={conf.image_url || ''}
            onChange={e => setCfg('magic_box', cc => ({ ...cc, config: { ...conf, image_url: e.target.value } }))}
            placeholder="https://..."
          />
        </div>
        {tiers.map((t, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-12 shrink-0 text-xs text-muted-foreground">Box #{i + 1}</span>
            <Input value={t.icon} onChange={e => updateTier(i, { icon: e.target.value })} className="w-14 text-center" />
            <Input value={t.key} onChange={e => updateTier(i, { key: e.target.value })} placeholder="key" className="w-24" />
            <Input value={t.label} onChange={e => updateTier(i, { label: e.target.value })} placeholder="Label" className="flex-1" />
            <Input type="number" step="0.01" value={t.amount} onChange={e => updateTier(i, { amount: Number(e.target.value) })} className="w-24" />
            <Button size="icon" variant="ghost" onClick={() => {
              setCfg('magic_box', cc => ({ ...cc, config: { ...conf, tiers: tiers.filter((_, idx) => idx !== i) } }));
            }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
          </div>
        ))}
        <div className="flex gap-2 pt-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={() => {
            setCfg('magic_box', cc => ({ ...cc, config: { ...conf, tiers: [...tiers, { key: `tier${tiers.length+1}`, label: 'New', amount: 1, icon: '🎁' }] } }));
          }}><Plus className="h-4 w-4 mr-1" /> Add Tier</Button>
          <Button size="sm" onClick={() => saveConfig('magic_box')}><Save className="h-4 w-4 mr-1" />Save</Button>
        </div>
      </div>
    );
  };

  const renderEvent = (t: EventType) => {
    const M = META[t]; const Icon = M.icon;
    const c = cfg(t); if (!c) return null;
    const assigned = assignedFor(t);
    return (
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className={`h-9 w-9 rounded-lg ${M.bg} flex items-center justify-center`}><Icon className={`h-5 w-5 ${M.color}`} /></div>
          <div className="flex-1">
            <p className="font-semibold text-sm">{M.label}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => openAssignDialog(t)}>
            <Users className="h-4 w-4 mr-1" /> Assign
          </Button>
          <Switch checked={c.enabled} onCheckedChange={v => toggleEnabled(t, v)} />
        </div>

        {c.enabled && (
          <div className="border-t pt-3">
            {t === 'checkin' && renderCheckin()}
            {t === 'spin' && renderSpin()}
            {t === 'magic_box' && renderMagicBox()}
          </div>
        )}

        {assigned.length > 0 ? (
          <div className="border-t pt-3 space-y-1">
            <p className="text-xs font-semibold text-muted-foreground mb-1">Assigned users ({assigned.length})</p>
            {assigned.map(a => (
              <div key={a.id} className="flex items-center justify-between text-xs bg-muted/40 rounded px-2 py-1.5">
                <span>
                  {a.user_name}
                  {t === 'magic_box' && (a.target_tier || a.forced_outcome)
                    ? ` — Box #${a.target_box_position ?? '?'} ${a.target_tier ?? a.forced_outcome}${
                      a.custom_reward_amount === null || a.custom_reward_amount === undefined
                        ? ''
                        : a.custom_reward_amount === 0
                          ? ' (Lose)'
                          : ` ($${Number(a.custom_reward_amount).toFixed(2)})`
                    }`
                    : ''}
                  {(a.submission_position ?? a.position)
                    ? ` — pops at task #${a.submission_position ?? a.position}`
                    : ' — available in Rewards page'}
                </span>
                <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => handleUnassign(a.user_id, t)}>
                  <Trash2 className="h-3 w-3 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        ) : <p className="text-xs italic text-muted-foreground border-t pt-3">No users assigned</p>}
      </div>
    );
  };

  const filtered = profiles.filter(p =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.username.toLowerCase().includes(search.toLowerCase())
  );
  const dialogType = assignDialog.type;
  const tiers = getMagicTiers();
  const selectedSpinUser = profiles.find(profile => profile.user_id === selectedSpinUserId);
  const selectedMagicUser = profiles.find(profile => profile.user_id === selectedMagicUserId);
  const spinSegments = getSpinSegments();
  const spinWinningPositions = spinSegments
    .map((segment, index) => spinSegmentAmount(segment) > 0 ? index + 1 : null)
    .filter((position): position is number => position !== null);
  const spinLosingPositions = spinSegments
    .map((segment, index) => spinSegmentAmount(segment) <= 0 ? index + 1 : null)
    .filter((position): position is number => position !== null);

  return (
    <div className="space-y-3">
      {(['checkin','spin','magic_box'] as EventType[]).map(t => <div key={t}>{renderEvent(t)}</div>)}

      <Dialog open={assignDialog.open} onOpenChange={open => { if (!open) closeAssignDialog(); }}>
        <DialogContent className={dialogType === 'spin' || dialogType === 'magic_box' ? 'max-w-2xl' : 'max-w-md'}>
          {dialogType === 'spin' ? (
            spinAssignStep === 1 ? (
              <>
                <DialogHeader>
                  <DialogTitle>Assign users to Spin &amp; Win</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                  Select a user to configure their task submission position and Spin &amp; Win target outcome.
                </p>
                <Input
                  placeholder="Search users..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
                <div className="max-h-[420px] overflow-y-auto divide-y rounded-lg border">
                  {filtered.map(profile => {
                    const already = assignedFor('spin').some(assignment => assignment.user_id === profile.user_id);
                    return (
                      <div key={profile.user_id} className="flex items-center gap-3 px-3 py-2.5">
                        <div className="h-9 w-9 shrink-0 rounded-full bg-muted flex items-center justify-center text-xs font-semibold">
                          {profile.avatar_url
                            ? <img src={profile.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                            : profile.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{profile.name}</p>
                          <p className="truncate text-xs text-muted-foreground">@{profile.username}</p>
                        </div>
                        {already ? (
                          <Button size="sm" variant="secondary" disabled>Assigned</Button>
                        ) : (
                          <Button size="sm" onClick={() => selectSpinUser(profile)}>Select -&gt;</Button>
                        )}
                      </div>
                    );
                  })}
                  {filtered.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No users found</p>}
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <Button variant="ghost" size="sm" className="-ml-2 w-fit" onClick={() => setSpinAssignStep(1)}>
                    &lt;- Back
                  </Button>
                  <DialogHeader>
                    <DialogTitle>
                      Configure Spin &amp; Win — {selectedSpinUser?.name} (@{selectedSpinUser?.username})
                    </DialogTitle>
                  </DialogHeader>
                </div>

                <section className="space-y-2">
                  <div>
                    <h3 className="text-sm font-semibold">Task Submission Trigger Position</h3>
                    <Label className="mt-2 block text-xs">Submission Position (optional)</Label>
                  </div>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="e.g. 5"
                    value={spinSubmissionPosition}
                    onChange={e => setSpinSubmissionPosition(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Pop up automatically at this exact task submission. Leave empty for Rewards page only.
                  </p>
                </section>

                <section className="space-y-3 border-t pt-3">
                  <div>
                    <h3 className="text-sm font-semibold">Forced Spin Outcome &amp; Target Wheel Position</h3>
                    <p className="text-xs text-muted-foreground">Override natural odds for this user’s assigned spin.</p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {([
                      ['random', 'Random (Natural Odds)'],
                      ['force_win', 'Force Win (Target Position)'],
                      ['force_lose', 'Force Lose'],
                    ] as [SpinForcedMode, string][]).map(([mode, label]) => (
                      <Button
                        key={mode}
                        type="button"
                        variant={spinForcedMode === mode ? 'default' : 'outline'}
                        className={`h-auto min-h-11 whitespace-normal ${
                          spinForcedMode === mode && mode === 'force_win' ? 'bg-blue-700 hover:bg-blue-800' : ''
                        }`}
                        onClick={() => {
                          setSpinForcedMode(mode);
                          if (mode === 'force_win') {
                            const position = spinWinningPositions[0];
                            if (position) {
                              setSpinTargetPosition(String(position));
                              setSpinCustomWinAmount(String(spinSegmentAmount(spinSegments[position - 1])));
                            }
                          } else if (mode === 'force_lose') {
                            setSpinTargetPosition('any');
                          }
                        }}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>

                  {spinForcedMode === 'force_win' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Target Wheel Position</Label>
                        <Select
                          value={spinWinningPositions.includes(Number(spinTargetPosition)) ? spinTargetPosition : undefined}
                          onValueChange={position => {
                            setSpinTargetPosition(position);
                            setSpinCustomWinAmount(String(spinSegmentAmount(spinSegments[Number(position) - 1])));
                          }}
                          disabled={spinWinningPositions.length === 0}
                        >
                          <SelectTrigger><SelectValue placeholder="Select a Win position" /></SelectTrigger>
                          <SelectContent>
                            {spinSegments.map((segment, index) => (
                              <SelectItem
                                key={index}
                                value={String(index + 1)}
                                disabled={!spinWinningPositions.includes(index + 1)}
                              >
                                Position #{index + 1} — {spinWinningPositions.includes(index + 1)
                                  ? `Win ($${spinSegmentAmount(segment).toFixed(2)})`
                                  : 'Lose'}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Custom Win Amount ($)</Label>
                        <Input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={spinCustomWinAmount}
                          onChange={e => setSpinCustomWinAmount(e.target.value)}
                        />
                      </div>
                    </div>
                  )}

                  {spinForcedMode === 'force_lose' && (
                    <div className="space-y-1 sm:max-w-sm">
                      <Label className="text-xs">Target Lose Position</Label>
                      <Select
                        value={spinLosingPositions.includes(Number(spinTargetPosition)) ? spinTargetPosition : 'any'}
                        onValueChange={setSpinTargetPosition}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">Any Lose position</SelectItem>
                          {spinLosingPositions.map(position => (
                            <SelectItem key={position} value={String(position)}>Position #{position} — Lose</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </section>

                <div className="flex justify-end gap-2 border-t pt-3">
                  <Button variant="outline" onClick={closeAssignDialog}>Cancel</Button>
                  <Button onClick={handleAssignSpin}>Assign Spin &amp; Win</Button>
                </div>
              </>
            )
          ) : dialogType === 'magic_box' ? (
            magicAssignStep === 1 ? (
              <>
                <DialogHeader>
                  <DialogTitle>Assign users to Magic Box</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                  Select a user to configure their task submission position and target Magic Box reward.
                </p>
                <Input
                  placeholder="Search users..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
                <div className="max-h-[420px] overflow-y-auto divide-y rounded-lg border">
                  {filtered.map(profile => {
                    const already = assignedFor('magic_box').some(assignment => assignment.user_id === profile.user_id);
                    return (
                      <div key={profile.user_id} className="flex items-center gap-3 px-3 py-2.5">
                        <div className="h-9 w-9 shrink-0 rounded-full bg-muted flex items-center justify-center text-xs font-semibold">
                          {profile.avatar_url
                            ? <img src={profile.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                            : profile.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{profile.name}</p>
                          <p className="truncate text-xs text-muted-foreground">@{profile.username}</p>
                        </div>
                        {already ? (
                          <Button size="sm" variant="secondary" disabled>Assigned</Button>
                        ) : (
                          <Button size="sm" onClick={() => selectMagicUser(profile)}>Select -&gt;</Button>
                        )}
                      </div>
                    );
                  })}
                  {filtered.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No users found</p>}
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <Button variant="ghost" size="sm" className="-ml-2 w-fit" onClick={() => setMagicAssignStep(1)}>
                    &lt;- Back
                  </Button>
                  <DialogHeader>
                    <DialogTitle>
                      Configure Magic Box — {selectedMagicUser?.name} (@{selectedMagicUser?.username})
                    </DialogTitle>
                  </DialogHeader>
                </div>

                <section className="space-y-2">
                  <div>
                    <h3 className="text-sm font-semibold">Task Submission Trigger Position</h3>
                    <Label className="mt-2 block text-xs">Submission Position (optional)</Label>
                  </div>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="e.g. 21"
                    value={magicSubmissionPosition}
                    onChange={e => setMagicSubmissionPosition(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Pop up automatically at this exact task submission. Leave empty for Rewards page only.
                  </p>
                </section>

                <section className="space-y-3 border-t pt-3">
                  <div>
                    <h3 className="text-sm font-semibold">Target Magic Box Tier &amp; Reward</h3>
                    <p className="text-xs text-muted-foreground">Select which mystery box tier/position this user will open.</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Target Box Position / Tier</Label>
                      <Select
                        value={magicTargetBoxPosition}
                        onValueChange={position => {
                          const tier = tiers[Number(position) - 1];
                          setMagicTargetBoxPosition(position);
                          setMagicCustomRewardAmount(tier ? String(tier.amount) : '');
                        }}
                        disabled={tiers.length === 0}
                      >
                        <SelectTrigger><SelectValue placeholder="Select a box tier" /></SelectTrigger>
                        <SelectContent>
                          {tiers.map((tier, index) => (
                            <SelectItem key={`${tier.key}-${index}`} value={String(index + 1)}>
                              Box #{index + 1} — {tier.label} — {Number(tier.amount) === 0
                                ? 'Lose ($0.00)'
                                : `$${Number(tier.amount).toFixed(2)}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Custom Reward Amount ($)</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={magicCustomRewardAmount}
                        onChange={e => setMagicCustomRewardAmount(e.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">Set amount to 0 for "Lose".</p>
                    </div>
                  </div>
                </section>

                <div className="flex justify-end gap-2 border-t pt-3">
                  <Button variant="outline" onClick={closeAssignDialog}>Cancel</Button>
                  <Button onClick={handleAssignMagicBox}>Assign Magic Box</Button>
                </div>
              </>
            )
          ) : (
            <>
              <DialogHeader><DialogTitle>Assign users to {dialogType ? META[dialogType].label : ''}</DialogTitle></DialogHeader>
              <Input placeholder="Search users..." value={search} onChange={e => setSearch(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                Set a position to make the event pop up automatically at that exact task submission. Leave empty for the Rewards page only.
              </p>
              <div className="max-h-[400px] overflow-y-auto space-y-1">
                {filtered.map(p => {
                  const already = dialogType ? assignedFor(dialogType).some(a => a.user_id === p.user_id) : false;
                  return (
                    <div key={p.id} className="flex items-center gap-2 border rounded p-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{p.name}</p>
                        <p className="text-xs text-muted-foreground truncate">@{p.username}</p>
                      </div>
                      {!already && (
                        <Input
                          type="number"
                          min={1}
                          placeholder="Pos"
                          className="w-16 h-8 text-xs"
                          value={positions[p.user_id] || ''}
                          onChange={e => setPositions(s => ({ ...s, [p.user_id]: e.target.value }))}
                        />
                      )}
                      {already
                        ? <Button size="sm" variant="outline" disabled>Assigned</Button>
                        : <Button size="sm" onClick={() => dialogType && handleAssign(p.user_id, p.name, dialogType)}>Assign</Button>}
                    </div>
                  );
                })}
                {filtered.length === 0 && <p className="text-sm text-center text-muted-foreground py-6">No users found</p>}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}