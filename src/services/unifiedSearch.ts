/**
 * Unified Vocabulary Pool - 统一词汇集合
 * 
 * 设计理念：
 * - 底层：一个去重的单词全集，每个单词只存储一次
 * - 上层：通过tags/bankId来组织不同视图（考试、场景、用户自定义）
 * - 搜索：从全集统一索引，支持英文和中文双向检索
 */

import type { Word } from '@/types';

// 词库元信息（仅用于UI展示和安装管理）
export interface VocabBankMeta {
  id: string;
  name: string;
  description: string;
  level: string;
  wordCount: number;
  category: 'exam' | 'scene';
  tags: string[];
  dataFile: string;
}

export const VOCAB_BANKS_META: VocabBankMeta[] = [
  { id: 'cet4', name: 'CET-4 四级词汇', description: '大学英语四级核心词汇', level: '基础', wordCount: 7508, category: 'exam', tags: ['考试', '大学', '四级'], dataFile: '/vocab-banks/cet4.json' },
  { id: 'cet6', name: 'CET-6 六级词汇', description: '大学英语六级核心词汇', level: '进阶', wordCount: 5651, category: 'exam', tags: ['考试', '大学', '六级'], dataFile: '/vocab-banks/cet6.json' },
  { id: 'kaoyan', name: '考研词汇', description: '全国硕士研究生入学考试核心词汇', level: '进阶', wordCount: 6662, category: 'exam', tags: ['考试', '考研'], dataFile: '/vocab-banks/kaoyan.json' },
  { id: 'ielts', name: '雅思词汇', description: 'IELTS 考试高频词汇', level: '进阶', wordCount: 7002, category: 'exam', tags: ['考试', '留学', '雅思'], dataFile: '/vocab-banks/ielts.json' },
  { id: 'toefl', name: '托福词汇', description: 'TOEFL 考试核心词汇', level: '进阶', wordCount: 13477, category: 'exam', tags: ['考试', '留学', '托福'], dataFile: '/vocab-banks/toefl.json' },
  { id: 'gre', name: 'GRE 词汇', description: 'GRE 考试高频难词', level: '高级', wordCount: 11993, category: 'exam', tags: ['考试', '留学', 'GRE'], dataFile: '/vocab-banks/gre.json' },
  { id: 'business', name: '商务英语', description: '商务场景高频词汇', level: '进阶', wordCount: 2282, category: 'scene', tags: ['商务', '职场', '场景'], dataFile: '/vocab-banks/business.json' },
  { id: 'travel', name: '旅游英语', description: '旅行场景实用词汇', level: '基础', wordCount: 2887, category: 'scene', tags: ['旅游', '出行', '场景'], dataFile: '/vocab-banks/travel.json' },
  { id: 'academic', name: '学术英语', description: '学术写作与研究词汇', level: '高级', wordCount: 204, category: 'scene', tags: ['学术', '研究', '场景'], dataFile: '/vocab-banks/academic.json' },
];

// 简单的Levenshtein距离计算（用于拼写纠错）
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

// ===== 统一搜索服务（从全集搜索） =====

/**
 * 从本地词库全集搜索单词（支持英文和中文）
 */
export async function searchVocabulary(
  query: string,
  options: {
    limit?: number;
    searchChinese?: boolean;
    filterBankId?: string;
    fuzzyMatch?: boolean;
  } = {}
): Promise<Word[]> {
  const { limit = 20, searchChinese = true, filterBankId, fuzzyMatch = false } = options;
  if (!query || query.trim().length < 1) return [];

  try {
    const { getDB, getActiveUser } = await import('@/db');
    const database = await getDB();
    const activeUser = await getActiveUser();
    const uid = activeUser?.id;

    const tx = database.transaction(['words'], 'readonly');
    const store = tx.objectStore('words');
    const allWords = await new Promise<Word[]>((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
    });

    // 按用户过滤
    const userWords = uid ? allWords.filter(w => (w as any).userId === uid || !(w as any).userId) : allWords;
    
    // 按词库过滤
    const filteredWords = filterBankId ? userWords.filter(w => w.bankId === filterBankId) : userWords;

    const queryLower = query.toLowerCase().trim();
    const results: Array<{ word: Word; score: number }> = [];

    for (const w of filteredWords) {
      const wordLower = (w.word || '').toLowerCase();
      const definitionLower = (w.definition || '').toLowerCase();
      const zhTranslation = ((w as any).translations?.zh || '').toLowerCase();

      let score = 0;

      // 英文精确匹配（最高优先级）
      if (wordLower === queryLower) {
        score = 100;
      }
      // 英文前缀匹配
      else if (wordLower.startsWith(queryLower)) {
        score = 90;
      }
      // 英文包含匹配
      else if (wordLower.includes(queryLower)) {
        score = 80;
      }
      // 中文翻译匹配
      else if (searchChinese && zhTranslation && zhTranslation.includes(queryLower)) {
        score = 70;
      }
      // 释义匹配
      else if (definitionLower.includes(queryLower)) {
        score = 60;
      }
      // 模糊匹配（拼写纠错）
      else if (fuzzyMatch && queryLower.length >= 3) {
        const dist = levenshteinDistance(queryLower, wordLower);
        if (dist <= 2 && dist > 0) {
          score = 50 - dist * 10;
        }
      }

      if (score > 0) {
        results.push({ word: w, score });
      }
    }

    // 按分数排序，取前N个
    return results
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(r => r.word);
  } catch (error) {
    console.error('[UnifiedSearch] Search error:', error);
    return [];
  }
}

/**
 * 获取自动补全建议（从全集前缀匹配）
 */
export async function getAutocompleteSuggestions(
  query: string,
  limit = 10
): Promise<Array<{ word: string; definition: string; bankId: string; phonetic: string }>> {
  if (!query || query.length < 1) return [];

  try {
    const { getDB, getActiveUser } = await import('@/db');
    const database = await getDB();
    const activeUser = await getActiveUser();
    const uid = activeUser?.id;

    const tx = database.transaction(['words'], 'readonly');
    const store = tx.objectStore('words');
    const allWords = await new Promise<Word[]>((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
    });

    const queryLower = query.toLowerCase();
    const userWords = uid ? allWords.filter(w => (w as any).userId === uid || !(w as any).userId) : allWords;

    // 前缀匹配（优先）
    const prefixMatches = userWords.filter(w =>
      (w.word || '').toLowerCase().startsWith(queryLower)
    );

    // 包含匹配（次要）
    const containsMatches = userWords.filter(w =>
      (w.word || '').toLowerCase().includes(queryLower) &&
      !prefixMatches.includes(w)
    );

    const combined = [...prefixMatches, ...containsMatches]
      .slice(0, limit)
      .map(w => ({
        word: w.word || '',
        definition: (w as any).translations?.zh || w.definition || '',
        bankId: w.bankId || 'general',
        phonetic: w.phonetic || '',
      }));

    return combined;
  } catch {
    return [];
  }
}

/**
 * 通过中文翻译搜索英文单词
 */
export async function searchByChineseTranslation(
  chineseQuery: string,
  limit = 20
): Promise<Word[]> {
  return searchVocabulary(chineseQuery, {
    limit,
    searchChinese: true,
    fuzzyMatch: false,
  });
}

/**
 * 拼写纠错建议
 */
export async function getSpellingSuggestions(
  misspelled: string,
  maxDistance = 2,
  limit = 5
): Promise<Array<{ word: string; definition: string; distance: number }>> {
  if (!misspelled || misspelled.length < 2) return [];

  try {
    const { getDB, getActiveUser } = await import('@/db');
    const database = await getDB();
    const activeUser = await getActiveUser();
    const uid = activeUser?.id;

    const tx = database.transaction(['words'], 'readonly');
    const store = tx.objectStore('words');
    const allWords = await new Promise<Word[]>((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
    });

    const suggestions: Array<{ word: string; definition: string; distance: number }> = [];

    for (const w of allWords) {
      if (uid && (w as any).userId !== uid) continue;
      const dist = levenshteinDistance(misspelled.toLowerCase(), (w.word || '').toLowerCase());
      if (dist <= maxDistance && dist > 0) {
        suggestions.push({
          word: w.word || '',
          definition: (w as any).translations?.zh || w.definition || '',
          distance: dist,
        });
      }
    }

    return suggestions
      .sort((a, b) => a.distance - b.distance)
      .slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * 获取词库统计信息（从全集统计）
 */
export async function getVocabularyStats(): Promise<{
  totalWords: number;
  byCategory: Record<string, number>;
  byLevel: Record<string, number>;
  installedBanks: string[];
}> {
  try {
    const { getDB, getActiveUser } = await import('@/db');
    const database = await getDB();
    const activeUser = await getActiveUser();
    const uid = activeUser?.id;

    const tx = database.transaction(['words'], 'readonly');
    const store = tx.objectStore('words');
    const allWords = await new Promise<Word[]>((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
    });

    const userWords = uid ? allWords.filter(w => (w as any).userId === uid || !(w as any).userId) : allWords;

    const byCategory: Record<string, number> = {};
    const byLevel: Record<string, number> = {};
    const installedBanks = new Set<string>();

    for (const w of userWords) {
      // 统计词库
      if (w.bankId) {
        installedBanks.add(w.bankId);
      }
      
      // 统计标签类别
      const tags = (w as any).tags || [];
      for (const tag of tags) {
        byCategory[tag] = (byCategory[tag] || 0) + 1;
      }
    }

    // 按词库等级分类
    for (const meta of VOCAB_BANKS_META) {
      if (installedBanks.has(meta.id)) {
        byLevel[meta.level] = (byLevel[meta.level] || 0) + meta.wordCount;
      }
    }

    return {
      totalWords: userWords.length,
      byCategory,
      byLevel,
      installedBanks: Array.from(installedBanks),
    };
  } catch {
    return { totalWords: 0, byCategory: {}, byLevel: {}, installedBanks: [] };
  }
}
