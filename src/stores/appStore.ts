import { create } from 'zustand';
import { getDueReviews, getOrCreateTodayStats, getTotalStatsOptimized, addStudyMinutes } from '@/db';
import { getTodayReviewsWithLimit, type LimitedReviews } from '@/services/scheduler';
import type { ReviewItemWithWord, StudyStats } from '@/db';

// 学习计划设置（使用localStorage持久化）
const STORAGE_KEY = 'learning-plan-settings';

export interface LearningPlanSettings {
  dailyNewWords: number;  // 每日新学单词数
  dailyReviewWords: number;  // 每日复习单词数
  dailyStudyMinutes: number;  // 每日学习时长（分钟）
  // 双模式学习计划
  planMode: 'daily' | 'target-days';  // 定额模式 | 定天数模式
  targetBankId?: string;  // 目标词库ID（定天数模式使用）
  targetDays?: number;  // 目标完成天数（定天数模式使用）
  startDate?: string;  // 计划开始日期（定天数模式使用）
}

export interface MemoryCurveSettings {
  // 艾宾浩斯遗忘曲线复习间隔（毫秒）
  intervals: number[];
  // 默认每日新词数
  defaultDailyNewWords: number;
  // 默认每日复习数
  defaultDailyReviewWords: number;
  // 复习时"认识"按钮stage增加量
  knownStageIncrement: number;
  // 复习时"模糊"按钮stage增加量
  vagueStageIncrement: number;
  // 复习时"忘记"按钮stage减少量
  forgottenStageDecrement: number;
}

const DEFAULT_MEMORY_CURVE_SETTINGS: MemoryCurveSettings = {
  intervals: [
    20 * 60 * 1000,   // Stage 0 → 20分钟
    30 * 60 * 1000,   // Stage 1 → 30分钟
    12 * 60 * 60 * 1000,  // Stage 2 → 12小时
    1 * 24 * 60 * 60 * 1000,  // Stage 3 → 1天
    2 * 24 * 60 * 60 * 1000,  // Stage 4 → 2天
    4 * 24 * 60 * 60 * 1000,  // Stage 5 → 4天
    7 * 24 * 60 * 60 * 1000,  // Stage 6 → 7天
    15 * 24 * 60 * 60 * 1000, // Stage 7 → 15天
  ],
  defaultDailyNewWords: 20,
  defaultDailyReviewWords: 50,
  knownStageIncrement: 1,
  vagueStageIncrement: 0,
  forgottenStageDecrement: 1,
};

const MEMORY_CURVE_STORAGE_KEY = 'memory-curve-settings';

export function loadMemoryCurveSettings(): MemoryCurveSettings {
  try {
    const saved = localStorage.getItem(MEMORY_CURVE_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...DEFAULT_MEMORY_CURVE_SETTINGS, ...parsed };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_MEMORY_CURVE_SETTINGS };
}

export function saveMemoryCurveSettings(settings: Partial<MemoryCurveSettings>): void {
  const current = loadMemoryCurveSettings();
  const updated = { ...current, ...settings };
  localStorage.setItem(MEMORY_CURVE_STORAGE_KEY, JSON.stringify(updated));
}

const DEFAULT_SETTINGS: LearningPlanSettings = {
  dailyNewWords: 20,
  dailyReviewWords: 50,
  dailyStudyMinutes: 30,
  planMode: 'daily',
  targetDays: 30,
};

export function loadLearningPlanSettings(): LearningPlanSettings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
      
      // 如果是定天数模式，自动计算每日学习量
      if (parsed.planMode === 'target-days' && parsed.targetDays) {
        const dailyWords = Math.ceil(1000 / parsed.targetDays); // 默认按1000词计算
        parsed.dailyNewWords = Math.max(5, dailyWords); // 确保至少5个
        parsed.dailyReviewWords = Math.max(10, dailyWords * 2); // 复习量是学习量的2倍
      }
      
      return parsed;
    }
  } catch {
    // ignore parse errors
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveLearningPlanSettings(settings: Partial<LearningPlanSettings>) {
  try {
    const current = loadLearningPlanSettings();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...settings }));
  } catch {
    // ignore storage errors
  }
}

export function getLearningPlanStats() {
  const settings = loadLearningPlanSettings();
  return {
    settings,
    dailyNewWords: settings.dailyNewWords,
    dailyReviewWords: settings.dailyReviewWords,
    dailyStudyMinutes: settings.dailyStudyMinutes,
    planMode: settings.planMode,
    targetDays: settings.targetDays,
  };
}

/**
 * 计算定天数模式下每日应学习的单词数
 */
export function calculateDailyWordsForTargetMode(): { dailyNewWords: number; daysRemaining: number; totalWords: number } | null {
  const settings = loadLearningPlanSettings();
  
  if (settings.planMode !== 'target-days' || !settings.targetBankId || !settings.targetDays) {
    return null;
  }
  
  // 需要从数据库获取词库总词数，这里使用简化版本
  // 实际使用时需要传入词库信息
  const totalWords = 1000; // 默认值，实际应从词库获取
  const startDate = settings.startDate ? new Date(settings.startDate) : new Date();
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + settings.targetDays);
  
  const now = new Date();
  const daysRemaining = Math.max(1, Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
  
  return {
    dailyNewWords: Math.ceil(totalWords / settings.targetDays),
    daysRemaining,
    totalWords,
  };
}

interface AppState {
  dueReviews: ReviewItemWithWord[];
  setDueReviews: (reviews: ReviewItemWithWord[]) => void;
  refreshDueReviews: () => Promise<void>;
  // 智能限额相关
  limitedReviews: ReviewItemWithWord[];  // 今日实际要复习的（已按限额截取）
  totalDue: number;                       // 总共到期的
  reviewBacklog: number;                  // 积压数量
  refreshLimitedReviews: () => Promise<void>;
  
  todayStats: StudyStats | null;
  setTodayStats: (stats: StudyStats | null) => void;
  refreshTodayStats: () => Promise<void>;
  
  isStudying: boolean;
  studyStartTime: Date | null;
  startStudy: () => void;
  endStudy: () => Promise<void>;
  
  totalStats: {
    totalWords: number;
    masteredWords: number;
    dueToday: number;
  } | null;
  refreshTotalStats: () => Promise<void>;
  
  isInitialized: boolean;
  setInitialized: (value: boolean) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  dueReviews: [],
  setDueReviews: (reviews) => set({ dueReviews: reviews }),
  refreshDueReviews: async () => {
    try {
      const reviews = await getDueReviews();
      set({ dueReviews: reviews });
    } catch (error) {
      console.error('Failed to refresh due reviews:', error);
    }
  },
  
  // 智能限额相关
  limitedReviews: [],
  totalDue: 0,
  reviewBacklog: 0,
  refreshLimitedReviews: async () => {
    try {
      const plan = loadLearningPlanSettings();
      const result: LimitedReviews = await getTodayReviewsWithLimit(plan.dailyReviewWords);
      set({ 
        limitedReviews: result.reviews,
        totalDue: result.totalDue,
        reviewBacklog: result.backlog,
      });
    } catch (error) {
      console.error('Failed to refresh limited reviews:', error);
      set({ limitedReviews: [], totalDue: 0, reviewBacklog: 0 });
    }
  },
  
  todayStats: null,
  setTodayStats: (stats) => set({ todayStats: stats }),
  refreshTodayStats: async () => {
    try {
      const stats = await getOrCreateTodayStats();
      set({ todayStats: stats });
    } catch (error) {
      console.error('Failed to refresh today stats:', error);
    }
  },
  
  isStudying: false,
  studyStartTime: null,
  startStudy: () => set({ isStudying: true, studyStartTime: new Date() }),
  endStudy: async () => {
    const { studyStartTime } = get();
    if (studyStartTime) {
      const endTime = new Date();
      const minutes = Math.round((endTime.getTime() - studyStartTime.getTime()) / 60000);
      if (minutes > 0) {
        try {
          await addStudyMinutes(minutes);
        } catch (error) {
          console.error('Failed to record study time:', error);
        }
      }
    }
    set({ isStudying: false, studyStartTime: null });
  },
  
  totalStats: null,
  refreshTotalStats: async () => {
    try {
      // Use optimized version that only uses count queries
      const stats = await getTotalStatsOptimized();
      set({ totalStats: stats });
    } catch (error) {
      console.error('Failed to refresh total stats:', error);
      set({ totalStats: { totalWords: 0, masteredWords: 0, dueToday: 0 } });
    }
  },
  
  isInitialized: false,
  setInitialized: (value) => set({ isInitialized: value }),
}));
