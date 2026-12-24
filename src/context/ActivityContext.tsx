import { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { fetchPlatformSetting, savePlatformSetting, subscribePlatformSetting } from '@/lib/platformStateStore';
import { useAuth } from '@/context/AuthContext';
import { hasAdminAccess } from '@/lib/userStore';
import { MEMBERSHIP_LIMITS, TASK_PROFIT_RANGES, type MembershipLevel } from '@/types/membership';

export interface CheckInMilestone {
  day: number;
  reward: string;
}

export interface MembershipRow {
  level: string;
  deposit: string;
  dailyTasks: number;
  commission: string;
}

export interface EmployeeLevel {
  level: string;
  perks: string[];
}

export interface ActivityData {
  checkInProgram: CheckInMilestone[];
  checkInTerms: string;
  membershipData: MembershipRow[];
  employeeLevels: EmployeeLevel[];
}

function baseProfitLabel(level: MembershipLevel) {
  const { min, max } = TASK_PROFIT_RANGES[level];
  return `$${min}-$${max}/set`;
}

function baseProfitPerk(level: MembershipLevel) {
  const { min, max } = TASK_PROFIT_RANGES[level];
  return `Base profit of $${min}-$${max} per ${MEMBERSHIP_LIMITS[level]}-product set, excluding Premium Combos`;
}

const defaultData: ActivityData = {
  checkInProgram: [
    { day: 5, reward: '$800' },
    { day: 15, reward: '$1,500' },
    { day: 30, reward: '$3,800' },
  ],
  checkInTerms: 'Every user is required to complete 2 sets a day to be entitled for this program. Withdrawable incentives are to be credited to your account consecutively on 5, 15 & 30 days.',
  membershipData: [
    { level: 'Normal', deposit: '$99', dailyTasks: 30, commission: baseProfitLabel('normal') },
    { level: 'Silver', deposit: '$399', dailyTasks: 35, commission: baseProfitLabel('silver') },
    { level: 'Gold', deposit: '$999', dailyTasks: 40, commission: baseProfitLabel('gold') },
    { level: 'Platinum', deposit: '$3,999', dailyTasks: 45, commission: baseProfitLabel('platinum') },
    { level: 'Diamond', deposit: '$7,999', dailyTasks: 50, commission: baseProfitLabel('diamond') },
  ],
  employeeLevels: [
    { level: 'Normal', perks: ['Normal users are assigned general usage access to data collection', 'Applicable to most data collection situations of light to medium level of usage involving the Products', baseProfitPerk('normal'), 'No access to other premium features'] },
    { level: 'Silver', perks: ['Silver users are assigned general usage access to data collection', 'Applicable to most data collection situations of light to medium level of usage involving the Products', baseProfitPerk('silver'), 'No access to other premium features'] },
    { level: 'Gold', perks: ['Gold users are assigned general usage access to data collection', 'Applicable to most data collection situations of light to medium level of usage involving the Products', baseProfitPerk('gold'), 'No access to other premium features'] },
    { level: 'Platinum', perks: ['Platinum users are assigned general usage access to data collection', 'Applicable to most data collection situations of light to medium level of usage involving the Products', baseProfitPerk('platinum'), 'No access to other premium features'] },
    { level: 'Diamond', perks: ['Diamond users are assigned general usage access to data collection', 'Applicable to most data collection situations of light to medium level of usage involving the Products', baseProfitPerk('diamond'), 'No access to other premium features'] },
  ],
};

const STORAGE_KEY = 'activity-data-v7';
const ACTIVITY_SCHEMA_VERSION = 4;

function normalizeActivityData(value: unknown): ActivityData {
  const parsed = (typeof value === 'object' && value !== null ? value : {}) as Partial<ActivityData> & { schemaVersion?: number };
  const hasCurrentSchema = parsed.schemaVersion === ACTIVITY_SCHEMA_VERSION;

  return {
    checkInProgram: Array.isArray(parsed.checkInProgram) && parsed.checkInProgram.length ? parsed.checkInProgram : defaultData.checkInProgram,
    checkInTerms: typeof parsed.checkInTerms === 'string' && parsed.checkInTerms.trim() ? parsed.checkInTerms : defaultData.checkInTerms,
    membershipData: hasCurrentSchema && Array.isArray(parsed.membershipData) && parsed.membershipData.length ? parsed.membershipData : defaultData.membershipData,
    employeeLevels: hasCurrentSchema && Array.isArray(parsed.employeeLevels) && parsed.employeeLevels.length ? parsed.employeeLevels : defaultData.employeeLevels,
  };
}

interface ActivityContextType {
  data: ActivityData;
  updateData: (newData: ActivityData) => Promise<boolean>;
}

const ActivityContext = createContext<ActivityContextType | undefined>(undefined);

export function ActivityProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [data, setData] = useState<ActivityData>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? normalizeActivityData(JSON.parse(stored)) : defaultData;
    } catch {
      return defaultData;
    }
  });
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    let active = true;
    const applyValue = (value: unknown) => {
      const next = normalizeActivityData(value);
      if (!active) return;
      setData(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, schemaVersion: ACTIVITY_SCHEMA_VERSION }));
      } catch (error) {
        console.error('Unable to cache activity settings:', error);
      }
      window.dispatchEvent(new CustomEvent('activity-data-updated'));
    };

    const cachedData = { ...dataRef.current, schemaVersion: ACTIVITY_SCHEMA_VERSION };
    fetchPlatformSetting<unknown | null>('activity_data', null)
      .then(value => {
        if (value) {
          applyValue(value);
          return;
        }
        applyValue(cachedData);
        if (hasAdminAccess(user?.email, user?.role)) {
          savePlatformSetting('activity_data', cachedData)
            .catch(error => console.error('Unable to migrate cached activity settings:', error));
        }
      })
      .catch(error => console.error('Unable to load activity settings:', error));
    const unsubscribe = subscribePlatformSetting<unknown>('activity_data', value => {
      if (value) applyValue(value);
    });

    const handler = () => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) setData(normalizeActivityData(JSON.parse(stored)));
      } catch (error) {
        console.error('Unable to read cached activity settings:', error);
      }
    };
    window.addEventListener('storage', handler);
    window.addEventListener('activity-data-updated', handler);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('storage', handler);
      window.removeEventListener('activity-data-updated', handler);
    };
  }, [user?.id, user?.email, user?.role]);

  const updateData = async (newData: ActivityData): Promise<boolean> => {
    const next = normalizeActivityData({ ...newData, schemaVersion: ACTIVITY_SCHEMA_VERSION });
    try {
      await savePlatformSetting('activity_data', { ...next, schemaVersion: ACTIVITY_SCHEMA_VERSION });
      setData(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, schemaVersion: ACTIVITY_SCHEMA_VERSION }));
      } catch (error) {
        console.error('Unable to cache saved activity settings:', error);
      }
      window.dispatchEvent(new CustomEvent('activity-data-updated'));
      return true;
    } catch (error) {
      console.error('Unable to save activity settings:', error);
      return false;
    }
  };

  return (
    <ActivityContext.Provider value={{ data, updateData }}>
      {children}
    </ActivityContext.Provider>
  );
}

export function useActivity() {
  const ctx = useContext(ActivityContext);
  if (!ctx) throw new Error('useActivity must be used within ActivityProvider');
  return ctx;
}
