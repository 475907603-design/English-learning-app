import type { ReviewItemWithWord } from '@/db';
import { 
  getDueReviews, 
  updateStudyRecord, 
  markAsMastered,
  incrementWordsReviewed,
} from '@/db';
import { loadMemoryCurveSettings } from '@/stores/appStore';

export interface ReviewResult {
  success: boolean;
  nextReview?: Date;
  isMastered: boolean;
  message: string;
}

export interface LimitedReviews {
  reviews: ReviewItemWithWord[];  // 今日要复习的（已按限额截取）
  totalDue: number;               // 总共到期的数量
  backlog: number;                // 积压数量（总到期 - 限额）
}

/**
 * 获取今日待复习的单词（智能限额版本）
 * 按紧急程度排序：stage=0（刚学重置）优先 > 按下次复习时间排序
 */
export async function getTodayReviewsWithLimit(
  maxCount: number,
  bankId?: string
): Promise<LimitedReviews> {
  const allDue = await getDueReviews(bankId);
  const totalDue = allDue.length;

  // 按紧急程度排序：
  // 1. stage=0（忘记重置的）最紧急，排最前
  // 2. 同stage内，按nextReviewAt升序（最早该复习的优先）
  const sorted = [...allDue].sort((a, b) => {
    if (a.stage === 0 && b.stage !== 0) return -1;
    if (a.stage !== 0 && b.stage === 0) return 1;
    return new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime();
  });

  // 截取前 maxCount 个
  const limited = sorted.slice(0, maxCount);

  return {
    reviews: limited,
    totalDue,
    backlog: Math.max(0, totalDue - maxCount),
  };
}

/**
 * 兼容旧版本的 getTodayReviews（不限额）
 */
export async function getTodayReviews(bankId?: string): Promise<ReviewItemWithWord[]> {
  return await getDueReviews(bankId);
}

export async function handleReview(
  recordId: number, 
  remembered: boolean
): Promise<ReviewResult> {
  const records = await getDueReviews();
  const record = records.find(r => r.id === recordId);
  
  if (!record) {
    return { success: false, isMastered: false, message: '未找到学习记录' };
  }
  
  const memoryCurveSettings = loadMemoryCurveSettings();
  const intervals = memoryCurveSettings.intervals;
  const maxStage = intervals.length - 1;
  
  if (remembered) {
    const newStage = Math.min(record.stage + 1, maxStage);
    
    if (newStage >= maxStage) {
      await markAsMastered(recordId);
      await incrementWordsReviewed();
      return { 
        success: true, 
        isMastered: true, 
        message: '恭喜！您已掌握这个单词' 
      };
    }
    
    const nextReview = new Date(Date.now() + intervals[newStage]);
    await updateStudyRecord(recordId, newStage, nextReview);
    await incrementWordsReviewed();
    
    return { 
      success: true, 
      nextReview, 
      isMastered: false, 
      message: `下次复习时间：${nextReview.toLocaleString('zh-CN')}` 
    };
  } else {
    const nextReview = new Date(Date.now() + intervals[0]);
    await updateStudyRecord(recordId, 0, nextReview);
    
    return { 
      success: true, 
      nextReview, 
      isMastered: false, 
      message: '已重置复习进度' 
    };
  }
}

export function getReviewProgress(stage: number): { current: number; total: number; percentage: number } {
  const memoryCurveSettings = loadMemoryCurveSettings();
  const total = memoryCurveSettings.intervals.length;
  const current = Math.min(stage + 1, total);
  const percentage = Math.round((current / total) * 100);
  
  return { current, total, percentage };
}

export function getStageDescription(stage: number): string {
  const descriptions = [
    '初次学习',
    '短期记忆',
    '初步掌握',
    '逐步巩固',
    '持续强化',
    '长期记忆',
    '基本掌握',
    '完全掌握',
  ];
  
  if (stage >= descriptions.length) {
    return '已完全掌握';
  }
  
  return descriptions[stage];
}
