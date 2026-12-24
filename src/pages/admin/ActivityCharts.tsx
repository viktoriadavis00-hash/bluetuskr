import { useState } from 'react';
import { TrendingUp, Users, Pencil, Save, X, Plus, Trash2, CalendarCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useActivity, CheckInMilestone, MembershipRow, EmployeeLevel } from '@/context/ActivityContext';
import { toast } from 'sonner';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

const badgeColors: Record<string, string> = {
  Normal: 'bg-membership-normal',
  Silver: 'bg-membership-silver',
  Gold: 'bg-membership-gold',
  Platinum: 'bg-membership-platinum',
  Diamond: 'bg-membership-diamond',
};

export default function ActivityCharts() {
  const { data, updateData } = useActivity();
  const [editSection, setEditSection] = useState<string | null>(null);
  const [checkInDraft, setCheckInDraft] = useState<CheckInMilestone[]>([]);
  const [checkInTermsDraft, setCheckInTermsDraft] = useState('');
  const [membershipDraft, setMembershipDraft] = useState<MembershipRow[]>([]);
  const [employeeDraft, setEmployeeDraft] = useState<EmployeeLevel[]>([]);

  const startEdit = (section: string) => {
    if (section === 'checkin') {
      setCheckInDraft(JSON.parse(JSON.stringify(data.checkInProgram)));
      setCheckInTermsDraft(data.checkInTerms);
    }
    if (section === 'membership') setMembershipDraft(JSON.parse(JSON.stringify(data.membershipData)));
    if (section === 'employee') setEmployeeDraft(JSON.parse(JSON.stringify(data.employeeLevels)));
    setEditSection(section);
  };

  const cancelEdit = () => setEditSection(null);

  const saveEdit = async (section: string) => {
    let updated = data;
    if (section === 'checkin') updated = { ...data, checkInProgram: checkInDraft, checkInTerms: checkInTermsDraft };
    if (section === 'membership') updated = { ...data, membershipData: membershipDraft };
    if (section === 'employee') updated = { ...data, employeeLevels: employeeDraft };
    const saved = await updateData(updated);
    if (!saved) {
      toast.error('Activity settings could not be saved to the server.');
      return;
    }
    setEditSection(null);
    toast.success('Activity data updated successfully! Changes are live for all users.');
  };

  const updateCheckInField = (idx: number, field: keyof CheckInMilestone, value: string | number) => {
    const next = [...checkInDraft];
    next[idx] = { ...next[idx], [field]: field === 'day' ? Number(value) : value };
    setCheckInDraft(next);
  };

  const addCheckInMilestone = () => {
    setCheckInDraft([...checkInDraft, { day: 0, reward: '$0' }]);
  };

  const removeCheckInMilestone = (idx: number) => {
    setCheckInDraft(checkInDraft.filter((_, i) => i !== idx));
  };

  const updateMembershipField = (idx: number, field: keyof MembershipRow, value: string | number) => {
    const next = [...membershipDraft];
    next[idx] = { ...next[idx], [field]: field === 'dailyTasks' ? Number(value) : value } as MembershipRow;
    setMembershipDraft(next);
  };

  const updateEmployeePerk = (lvlIdx: number, perkIdx: number, value: string) => {
    const next = [...employeeDraft];
    next[lvlIdx] = { ...next[lvlIdx], perks: [...next[lvlIdx].perks] };
    next[lvlIdx].perks[perkIdx] = value;
    setEmployeeDraft(next);
  };

  const addPerk = (lvlIdx: number) => {
    const next = [...employeeDraft];
    next[lvlIdx] = { ...next[lvlIdx], perks: [...next[lvlIdx].perks, 'New perk'] };
    setEmployeeDraft(next);
  };

  const removePerk = (lvlIdx: number, perkIdx: number) => {
    const next = [...employeeDraft];
    next[lvlIdx] = { ...next[lvlIdx], perks: next[lvlIdx].perks.filter((_, i) => i !== perkIdx) };
    setEmployeeDraft(next);
  };

  return (
    <div className="space-y-3">

      <Accordion type="single" collapsible className="space-y-3">
        {/* Check In Program */}
        <AccordionItem value="checkin" className="rounded-xl border bg-card px-5 shadow-sm">
          <AccordionTrigger className="py-5 hover:no-underline">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <CalendarCheck className="h-5 w-5 text-primary" />
              </div>
              <div className="text-left">
                <p className="font-display font-bold text-sm uppercase tracking-wide">Check In Program</p>
                <p className="text-xs text-muted-foreground font-normal">Manage check-in milestones and rewards</p>
              </div>
            </div>
          </AccordionTrigger>
          <AccordionContent>
            <div className="flex justify-end mb-3">
              {editSection === 'checkin' ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={cancelEdit}><X className="h-4 w-4 mr-1" />Cancel</Button>
                  <Button size="sm" onClick={() => saveEdit('checkin')}><Save className="h-4 w-4 mr-1" />Save</Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => startEdit('checkin')}><Pencil className="h-4 w-4 mr-1" />Edit</Button>
              )}
            </div>

            <div className="space-y-3">
              {(editSection === 'checkin' ? checkInDraft : data.checkInProgram).map((m, idx) => (
                <div key={idx} className="flex items-center gap-3 rounded-lg border p-3">
                  {editSection === 'checkin' ? (
                    <>
                      <div className="flex-1 space-y-1">
                        <label className="text-xs text-muted-foreground">Day</label>
                        <Input type="number" value={m.day} onChange={e => updateCheckInField(idx, 'day', e.target.value)} className="h-8 text-sm" />
                      </div>
                      <div className="flex-1 space-y-1">
                        <label className="text-xs text-muted-foreground">Reward</label>
                        <Input value={m.reward} onChange={e => updateCheckInField(idx, 'reward', e.target.value)} className="h-8 text-sm" />
                      </div>
                      <Button size="icon" variant="ghost" className="mt-5 shrink-0" onClick={() => removeCheckInMilestone(idx)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <span className="font-bold text-primary">{String(m.day).padStart(2, '0')}</span>
                      </div>
                      <div>
                        <p className="text-sm font-medium">Check-in Day {m.day}</p>
                        <p className="text-lg font-bold text-primary">{m.reward}</p>
                      </div>
                    </>
                  )}
                </div>
              ))}
              {editSection === 'checkin' && (
                <Button size="sm" variant="outline" className="w-full" onClick={addCheckInMilestone}>
                  <Plus className="h-4 w-4 mr-1" />Add Milestone
                </Button>
              )}
            </div>

            <div className="mt-4 space-y-2">
              <label className="text-sm font-semibold">Terms & Conditions</label>
              {editSection === 'checkin' ? (
                <Textarea value={checkInTermsDraft} onChange={e => setCheckInTermsDraft(e.target.value)} className="text-sm" rows={3} />
              ) : (
                <p className="text-xs text-muted-foreground leading-relaxed">{data.checkInTerms}</p>
              )}
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* Membership Level Chart */}
        <AccordionItem value="membership" className="rounded-xl border bg-card px-5 shadow-sm">
          <AccordionTrigger className="py-5 hover:no-underline">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-primary" />
              </div>
              <div className="text-left">
                <p className="font-display font-bold text-sm uppercase tracking-wide">Membership Level Chart</p>
                <p className="text-xs text-muted-foreground font-normal">Benefits and requirements for each level</p>
              </div>
            </div>
          </AccordionTrigger>
          <AccordionContent>
            <div className="flex justify-end mb-3">
              {editSection === 'membership' ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={cancelEdit}><X className="h-4 w-4 mr-1" />Cancel</Button>
                  <Button size="sm" onClick={() => saveEdit('membership')}><Save className="h-4 w-4 mr-1" />Save</Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => startEdit('membership')}><Pencil className="h-4 w-4 mr-1" />Edit</Button>
              )}
            </div>
            <div className="overflow-x-auto pb-2">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 pr-4 font-semibold text-muted-foreground">Level</th>
                    <th className="text-center py-2 px-2 font-semibold">Deposit</th>
                    <th className="text-center py-2 px-2 font-semibold">Tasks/Day</th>
                    <th className="text-center py-2 px-2 font-semibold">Base profit/set</th>
                  </tr>
                </thead>
                <tbody>
                  {(editSection === 'membership' ? membershipDraft : data.membershipData).map((row, idx) => (
                    <tr key={row.level} className="border-b last:border-0">
                      {editSection === 'membership' ? (
                        <>
                          <td className="py-2 pr-2"><Input value={row.level} onChange={e => updateMembershipField(idx, 'level', e.target.value)} className="h-8 text-xs" /></td>
                          <td className="py-2 px-1"><Input value={row.deposit} onChange={e => updateMembershipField(idx, 'deposit', e.target.value)} className="h-8 text-xs text-center" /></td>
                          <td className="py-2 px-1"><Input type="number" value={row.dailyTasks} onChange={e => updateMembershipField(idx, 'dailyTasks', e.target.value)} className="h-8 text-xs text-center" /></td>
                          <td className="py-2 px-1"><Input value={row.commission} onChange={e => updateMembershipField(idx, 'commission', e.target.value)} className="h-8 text-xs text-center" /></td>
                        </>
                      ) : (
                        <>
                          <td className="py-3 pr-4 font-medium">{row.level}</td>
                          <td className="py-3 px-2 text-center">{row.deposit}</td>
                          <td className="py-3 px-2 text-center">{row.dailyTasks}</td>
                          <td className="py-3 px-2 text-center">{row.commission}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* Employee Levels */}
        <AccordionItem value="employee" className="rounded-xl border bg-card px-5 shadow-sm">
          <AccordionTrigger className="py-5 hover:no-underline">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Users className="h-5 w-5 text-primary" />
              </div>
              <div className="text-left">
                <p className="font-display font-bold text-sm uppercase tracking-wide">Membership Levels</p>
                <p className="text-xs text-muted-foreground font-normal">Manage the exact content shown for each membership level</p>
              </div>
            </div>
          </AccordionTrigger>
          <AccordionContent>
            <div className="flex justify-end mb-3">
              {editSection === 'employee' ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={cancelEdit}><X className="h-4 w-4 mr-1" />Cancel</Button>
                  <Button size="sm" onClick={() => saveEdit('employee')}><Save className="h-4 w-4 mr-1" />Save</Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => startEdit('employee')}><Pencil className="h-4 w-4 mr-1" />Edit</Button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(editSection === 'employee' ? employeeDraft : data.employeeLevels).map((lvl, lvlIdx) => (
                <div key={lvl.level} className="rounded-lg border p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className={`h-3 w-3 rounded-full ${badgeColors[lvl.level] || 'bg-primary'}`} />
                    <h4 className="font-display font-bold text-sm">{lvl.level}</h4>
                  </div>
                  <ul className="space-y-1.5">
                    {lvl.perks.map((p, perkIdx) => (
                      <li key={perkIdx} className="text-xs text-muted-foreground flex items-center gap-1.5">
                        {editSection === 'employee' ? (
                          <div className="flex items-center gap-1 w-full">
                            <Input value={p} onChange={e => updateEmployeePerk(lvlIdx, perkIdx, e.target.value)} className="h-7 text-xs flex-1" />
                            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => removePerk(lvlIdx, perkIdx)}>
                              <Trash2 className="h-3 w-3 text-destructive" />
                            </Button>
                          </div>
                        ) : (
                          <>
                            <span className="h-1 w-1 rounded-full bg-primary shrink-0" />
                            {p}
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                  {editSection === 'employee' && (
                    <Button size="sm" variant="ghost" className="mt-2 h-7 text-xs w-full" onClick={() => addPerk(lvlIdx)}>
                      <Plus className="h-3 w-3 mr-1" />Add Perk
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}
