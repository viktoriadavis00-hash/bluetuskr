import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Plus, Trash2, Users, CalendarCheck, Sparkles, Gift, Loader2, Save } from 'lucide-react';
import {
  fetchEventConfigs, updateEventConfig, fetchEventAssignments, assignEvent, unassignEvent,
  fetchSpinOutcomeOverrides, saveSpinOutcomeOverride, spinSegmentAmount, DEFAULT_SPIN_SEGMENTS,
  GLOBAL_SPIN_OVERRIDE_TARGET,
  type EventConfig, type EventAssignment, type EventType, type CheckinConfig, type SpinConfig, type SpinSegment, type MagicTier,
  type SpinForcedMode, type SpinOutcomeOverrideRecord,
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
  const [spinOverrides, setSpinOverrides] = useState<SpinOutcomeOverrideRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [assignDialog, setAssignDialog] = useState<{ open: boolean; type: EventType | null }>({ open: false, type: null });
  const [search, setSearch] = useState('');
  const [forcedTier, setForcedTier] = useState<Record<string, string>>({});
  const [positions, setPositions] = useState<Record<string, string>>({});
  const [spinTargetUserId, setSpinTargetUserId] = useState(GLOBAL_SPIN_OVERRIDE_TARGET);
  const [forcedMode, setForcedMode] = useState<SpinForcedMode>('random');
  const [spinTargetPosition, setSpinTargetPosition] = useState('2');
  const [customWinAmount, setCustomWinAmount] = useState('');

  const reload = async () => {
    try {
      const [c, a, p, o] = await Promise.all([
        fetchEventConfigs(), fetchEventAssignments(), fetchAllProfiles(), fetchSpinOutcomeOverrides(),
      ]);
      setConfigs(c); setAssignments(a); setProfiles(p); setSpinOverrides(o);
    } catch (error) {
      console.error('Unable to load Spin & Win configuration:', error);
      toast.error(error instanceof Error ? error.message : 'Unable to load Spin & Win configuration.');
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spin_outcome_overrides' }, () => { void reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => { void reload(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    const override = spinOverrides.find(row => row.target_user_id === spinTargetUserId);
    setForcedMode(override?.forced_mode ?? 'random');
    setSpinTargetPosition(
      override?.target_position?.toString() ??
      (override?.forced_mode === 'force_lose' ? 'any' : '2'),
    );
    setCustomWinAmount(override?.custom_win_amount?.toString() ?? '');
  }, [spinTargetUserId, spinOverrides]);

  const cfg = (t: EventType) => configs.find(c => c.event_type === t);
  const setCfg = (t: EventType, updater: (c: EventConfig) => EventConfig) =>
    setConfigs(prev => prev.map(c => c.event_type === t ? updater(c) : c));

  const saveConfig = async (t: EventType) => {
    const c = cfg(t); if (!c) return;
    try { await updateEventConfig(t, { enabled: c.enabled, config: c.config }); toast.success('Saved'); }
    catch (e: any) { toast.error(e.message || 'Save failed'); }
  };

  const saveSpinConfiguration = async () => {
    const c = cfg('spin');
    if (!c) return;
    const conf = c.config as SpinConfig;
    const segs: SpinSegment[] = Array.isArray(conf.segments) && conf.segments.length
      ? conf.segments
      : DEFAULT_SPIN_SEGMENTS;
    if (segs.length === 0) {
      toast.error('Add at least one wheel segment before saving.');
      return;
    }
    if (segs.some(segment =>
      segment.label.trim().toLowerCase() === 'win' && spinSegmentAmount(segment) <= 0,
    )) {
      toast.error('Enter a positive payout for every Win segment before saving.');
      return;
    }

    let targetPosition: number | null = null;
    let winAmount: number | null = null;
    if (forcedMode === 'force_win') {
      targetPosition = Number(spinTargetPosition);
      const targetSegment = segs[targetPosition - 1];
      winAmount = Number(customWinAmount);
      if (!targetSegment || spinSegmentAmount(targetSegment) <= 0) {
        toast.error('Choose a winning segment for the forced target position.');
        return;
      }
      if (!Number.isFinite(winAmount) || winAmount <= 0) {
        toast.error('The forced win amount must be greater than $0.00.');
        return;
      }
    } else if (forcedMode === 'force_lose') {
      const losingPositions = segs
        .map((segment, index) => spinSegmentAmount(segment) <= 0 ? index + 1 : null)
        .filter((position): position is number => position !== null);
      if (losingPositions.length === 0) {
        toast.error('Add at least one Lose segment before forcing a loss.');
        return;
      }
      if (spinTargetPosition !== 'any') {
        targetPosition = Number(spinTargetPosition);
        if (!losingPositions.includes(targetPosition)) {
          toast.error('Choose a Lose segment for the forced target position.');
          return;
        }
      }
    }

    try {
      await updateEventConfig('spin', {
        config: { ...conf, segments: segs },
      });
      await saveSpinOutcomeOverride(
        spinTargetUserId === GLOBAL_SPIN_OVERRIDE_TARGET ? null : spinTargetUserId,
        forcedMode,
        targetPosition,
        winAmount,
      );
      toast.success('Spin & Win configuration saved');
      await reload();
    } catch (error) {
      console.error('Unable to save Spin & Win configuration:', error);
      toast.error(error instanceof Error ? error.message : 'Unable to save Spin & Win configuration.');
    }
  };

  const toggleEnabled = async (t: EventType, enabled: boolean) => {
    setCfg(t, c => ({ ...c, enabled }));
    try { await updateEventConfig(t, { enabled }); toast.success(enabled ? 'Enabled' : 'Disabled'); }
    catch (e: any) { toast.error(e.message); }
  };

  const assignedFor = (t: EventType) => assignments.filter(a => a.event_type === t);

  const handleAssign = async (userId: string, userName: string, t: EventType) => {
    try {
      const forced = t === 'magic_box' ? (forcedTier[userId] || (cfg('magic_box')?.config as any)?.tiers?.[0]?.key) : null;
      const posRaw = positions[userId];
      const pos = posRaw && !isNaN(Number(posRaw)) && Number(posRaw) >= 1 ? Number(posRaw) : null;
      await assignEvent(userId, userName, t, forced, pos);
      toast.success(`Assigned ${userName}`);
      reload();
    } catch (e: any) { toast.error(e.message); }
  };

  const handleUnassign = async (userId: string, t: EventType) => {
    try { await unassignEvent(userId, t); toast.success('Removed'); reload(); }
    catch (e: any) { toast.error(e.message); }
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
    const winningPositions = segs
      .map((segment, index) => spinSegmentAmount(segment) > 0 ? index + 1 : null)
      .filter((position): position is number => position !== null);
    const losingPositions = segs
      .map((segment, index) => spinSegmentAmount(segment) <= 0 ? index + 1 : null)
      .filter((position): position is number => position !== null);
    const updateSeg = (i: number, patch: Partial<SpinSegment>) => {
      const next = segs.map((s, idx) => idx === i ? { ...s, ...patch } : s);
      setCfg('spin', cc => ({ ...cc, config: { ...conf, segments: next } }));
    };
    return (
      <div className="space-y-4">
        <section className="rounded-lg border bg-muted/20 p-3 space-y-3">
          <div>
            <p className="text-sm font-semibold">Forced Spin Outcome Mode</p>
            <p className="text-xs text-muted-foreground">Override natural odds for one spin by the selected user or globally.</p>
          </div>
          <div className="grid gap-2 md:grid-cols-3">
            {([
              ['random', 'Random (Natural Odds)'],
              ['force_win', 'Force Win (Target Position)'],
              ['force_lose', 'Force Lose'],
            ] as [SpinForcedMode, string][]).map(([mode, label]) => (
              <Button
                key={mode}
                type="button"
                variant={forcedMode === mode ? 'default' : 'outline'}
                className={`h-auto min-h-14 justify-start whitespace-normal text-left ${
                  forcedMode === mode && mode === 'force_win' ? 'bg-emerald-600 hover:bg-emerald-700' : ''
                }`}
                onClick={() => {
                  setForcedMode(mode);
                  if (mode === 'force_win') {
                    const position = winningPositions[0];
                    if (position) {
                      setSpinTargetPosition(String(position));
                      setCustomWinAmount(String(spinSegmentAmount(segs[position - 1])));
                    }
                  }
                  if (mode === 'force_lose') setSpinTargetPosition('any');
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          {forcedMode === 'force_win' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Target Position</Label>
                <Select
                  value={winningPositions.includes(Number(spinTargetPosition)) ? spinTargetPosition : undefined}
                  onValueChange={position => {
                    setSpinTargetPosition(position);
                    setCustomWinAmount(String(spinSegmentAmount(segs[Number(position) - 1])));
                  }}
                  disabled={winningPositions.length === 0}
                >
                  <SelectTrigger><SelectValue placeholder="Select a winning position" /></SelectTrigger>
                  <SelectContent>
                    {winningPositions.map(position => (
                      <SelectItem key={position} value={String(position)}>
                        Position #{position} — Win (${spinSegmentAmount(segs[position - 1]).toFixed(2)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Edit Win Amount ($)</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={customWinAmount}
                  onChange={e => setCustomWinAmount(e.target.value)}
                  placeholder="100.00"
                />
              </div>
            </div>
          )}
          {forcedMode === 'force_lose' && (
            <div className="space-y-1 sm:max-w-sm">
              <Label className="text-xs">Target Lose Position</Label>
              <Select value={losingPositions.includes(Number(spinTargetPosition)) ? spinTargetPosition : 'any'} onValueChange={setSpinTargetPosition}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any Lose position</SelectItem>
                  {losingPositions.map(position => (
                    <SelectItem key={position} value={String(position)}>Position #{position} — Lose</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </section>

        <section className="rounded-lg border bg-muted/20 p-3 space-y-2">
          <div>
            <p className="text-sm font-semibold">Wheel Segments &amp; Positions</p>
            <p className="text-xs text-muted-foreground">The payout amount is displayed on the wheel. Use the outcome selector to switch a segment between Win and Lose.</p>
          </div>
          {segs.map((s, i) => {
            const isWin = s.label.trim().toLowerCase() === 'win' || spinSegmentAmount(s) > 0;
            const forcedTarget = (forcedMode === 'force_win' || forcedMode === 'force_lose')
              && spinTargetPosition !== 'any'
              && Number(spinTargetPosition) === i + 1;
            return (
              <div
                key={i}
                className={`flex flex-wrap items-center gap-2 rounded-md border p-2 ${
                  forcedTarget ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40' : ''
                }`}
              >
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
                      if (forcedMode === 'force_win' && Number(spinTargetPosition) === i + 1) {
                        setCustomWinAmount(e.target.value);
                      }
                    }}
                    className="w-32"
                    aria-label={`Position ${i + 1} win amount`}
                    placeholder="Payout"
                  />
                )}
                <span className={`ml-auto rounded-full px-2 py-1 text-[11px] ${
                  isWin ? 'bg-amber-500/15 text-amber-700' : 'bg-red-500/10 text-red-600'
                }`}>
                  Pos #{i + 1} • {isWin ? 'Win' : 'Lose'}{forcedTarget ? ' (Forced Target)' : ''}
                </span>
                <Button size="icon" variant="ghost" onClick={() => {
                  setCfg('spin', cc => ({ ...cc, config: { ...conf, segments: segs.filter((_, idx) => idx !== i) } }));
                }} aria-label={`Delete position ${i + 1}`}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            );
          })}
          <Button variant="outline" size="sm" onClick={() => {
            setCfg('spin', cc => ({
              ...cc,
              config: { ...conf, segments: [...segs, { label: 'Lose', amount: 0, color: '#3b82f6' }] },
            }));
          }}><Plus className="h-4 w-4 mr-1" /> Add Segment</Button>
        </section>

        <div className="flex flex-wrap items-end gap-2 border-t pt-3">
          <div className="min-w-56 flex-1 space-y-1">
            <Label className="text-xs">Target User</Label>
            <Select value={spinTargetUserId} onValueChange={setSpinTargetUserId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={GLOBAL_SPIN_OVERRIDE_TARGET}>Global</SelectItem>
                {profiles.map(profile => (
                  <SelectItem key={profile.user_id} value={profile.user_id}>
                    {profile.name} (@{profile.username})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={saveSpinConfiguration}>
            <Save className="h-4 w-4 mr-1" /> Save Configuration
          </Button>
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
          <Button size="sm" variant="outline" onClick={() => setAssignDialog({ open: true, type: t })}>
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
                  {t === 'magic_box' && a.forced_outcome ? ` — ${a.forced_outcome}` : ''}
                  {a.position ? ` — pops at task #${a.position}` : ' — available in Rewards page'}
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
  const tiers: MagicTier[] = (cfg('magic_box')?.config as any)?.tiers || [];

  return (
    <div className="space-y-3">
      {(['checkin','spin','magic_box'] as EventType[]).map(t => <div key={t}>{renderEvent(t)}</div>)}

      <Dialog open={assignDialog.open} onOpenChange={(o) => setAssignDialog({ open: o, type: o ? assignDialog.type : null })}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Assign users to {dialogType ? META[dialogType].label : ''}</DialogTitle></DialogHeader>
          <Input placeholder="Search users…" value={search} onChange={e => setSearch(e.target.value)} />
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
                  {dialogType === 'magic_box' && !already && (
                    <Select value={forcedTier[p.user_id] || tiers[0]?.key} onValueChange={v => setForcedTier(s => ({ ...s, [p.user_id]: v }))}>
                      <SelectTrigger className="w-28 h-8 text-xs"><SelectValue placeholder="Tier" /></SelectTrigger>
                      <SelectContent>
                        {tiers.map(t => <SelectItem key={t.key} value={t.key}>{t.icon} {t.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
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
        </DialogContent>
      </Dialog>
    </div>
  );
}