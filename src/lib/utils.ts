import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date): string {
  const d = new Date(date);
  return d.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function formatDateTime(date: string | Date): string {
  const d = new Date(date);
  return d.toLocaleString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isDue(date: string | Date): boolean {
  const now = new Date();
  const dueDate = new Date(date);
  return dueDate <= now;
}

export function getRelativeTime(date: string | Date): string {
  const now = new Date();
  const target = new Date(date);
  const diffMs = target.getTime() - now.getTime();
  const diffMins = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMs / 3600000);
  const diffDays = Math.round(diffMs / 86400000);

  if (diffMins < 0) return '已到期';
  if (diffMins < 60) return `${diffMins}分钟后`;
  if (diffHours < 24) return `${diffHours}小时后`;
  if (diffDays === 1) return '明天';
  if (diffDays === 2) return '后天';
  return `${diffDays}天后`;
}

// Ebbinghaus forgetting curve review intervals (in minutes)
export const REVIEW_INTERVALS = [
  20,        // Stage 1: 20 minutes
  60,        // Stage 2: 1 hour
  9 * 60,    // Stage 3: 9 hours
  24 * 60,   // Stage 4: 1 day
  2 * 24 * 60,   // Stage 5: 2 days
  6 * 24 * 60,   // Stage 6: 6 days
  31 * 24 * 60,  // Stage 7: 31 days
];

export function calculateNextReview(stage: number): Date {
  const now = new Date();
  const intervalMinutes = REVIEW_INTERVALS[stage] ?? REVIEW_INTERVALS[REVIEW_INTERVALS.length - 1];
  return new Date(now.getTime() + intervalMinutes * 60000);
}

export function getStageLabel(stage: number): string {
  const labels = ['新学', '第1次复习', '第2次复习', '第3次复习', '第4次复习', '第5次复习', '第6次复习', '第7次复习'];
  return labels[stage] ?? `第${stage}次复习`;
}

export function getStageDescription(stage: number): string {
  const descriptions = [
    '刚刚学习，20分钟后第一次复习',
    '第一次复习完成，1小时后第二次复习',
    '第二次复习完成，9小时后第三次复习',
    '第三次复习完成，1天后第四次复习',
    '第四次复习完成，2天后第五次复习',
    '第五次复习完成，6天后第六次复习',
    '第六次复习完成，31天后第七次复习',
    '已完成全部复习，已掌握！',
  ];
  
  return descriptions[stage] ?? '学习进行中';
}

export function speak(text: string, lang: string = 'en-US'): void {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.8;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  }
}

export function stopSpeaking(): void {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
