import type { DictionaryResult, Word } from '@/types';
import { addWord, getWordByText, createStudyRecord, getDB, getActiveUser } from '@/db';
import { speak } from '@/lib/utils';

const DICTIONARY_API_URL = 'https://api.dictionaryapi.dev/api/v2/entries/en';

/**
 * 从本地词库中查找单词（有中文翻译）
 */
export async function lookupLocalWord(word: string): Promise<Partial<Word> | null> {
  try {
    const database = await getDB();
    const activeUser = await getActiveUser();
    const uid = activeUser?.id;

    const tx = database.transaction(['words'], 'readonly');
    const store = tx.objectStore('words');
    const allWords = await new Promise<any[]>((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
    });

    // 精确匹配
    const match = allWords.find(w =>
      w.word.toLowerCase() === word.toLowerCase() &&
      (!uid || (w as any).userId === uid)
    );

    if (match) {
      return {
        word: match.word,
        phonetic: match.phonetic || '',
        definition: match.definition || '',
        translations: match.translations || (match.translation ? { zh: match.translation } : {}),
        examples: match.examples || [],
        synonyms: match.synonyms || [],
        audioUrl: match.audioUrl || '',
        bankId: match.bankId || 'general',
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 获取自动补全建议（从本地词库匹配）
 */
export async function getSuggestions(query: string, limit = 10): Promise<Array<{ word: string; definition: string; bankId: string }>> {
  if (!query || query.length < 1) return [];

  try {
    const database = await getDB();
    const activeUser = await getActiveUser();
    const uid = activeUser?.id;

    const tx = database.transaction(['words'], 'readonly');
    const store = tx.objectStore('words');
    const allWords = await new Promise<any[]>((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
    });

    const queryLower = query.toLowerCase();

    // 先找前缀匹配，再找包含匹配
    const prefixMatches = allWords.filter(w =>
      w.word.toLowerCase().startsWith(queryLower) &&
      (!uid || (w as any).userId === uid)
    );

    const containsMatches = allWords.filter(w =>
      w.word.toLowerCase().includes(queryLower) &&
      !prefixMatches.includes(w) &&
      (!uid || (w as any).userId === uid)
    );

    const combined = [...prefixMatches, ...containsMatches]
      .slice(0, limit)
      .map(w => ({
        word: w.word,
        definition: w.definition || w.translations?.zh || '',
        bankId: w.bankId || 'general',
      }));

    return combined;
  } catch {
    return [];
  }
}

/**
 * 简单的Levenshtein距离计算（用于拼写纠错）
 */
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

/**
 * 拼写纠错：从本地词库中找最接近的单词
 */
export async function getSuggestionsForMisspelling(misspelled: string, maxDistance = 2, limit = 5): Promise<Array<{ word: string; definition: string; distance: number }>> {
  if (!misspelled || misspelled.length < 2) return [];

  try {
    const database = await getDB();
    const activeUser = await getActiveUser();
    const uid = activeUser?.id;

    const tx = database.transaction(['words'], 'readonly');
    const store = tx.objectStore('words');
    const allWords = await new Promise<any[]>((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
    });

    const suggestions: Array<{ word: string; definition: string; distance: number }> = [];

    for (const w of allWords) {
      if (uid && (w as any).userId !== uid) continue;
      const dist = levenshteinDistance(misspelled.toLowerCase(), w.word.toLowerCase());
      if (dist <= maxDistance) {
        suggestions.push({
          word: w.word,
          definition: w.definition || w.translations?.zh || '',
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
 * 调用外部词典API获取英文释义
 */
export async function lookupExternalWord(word: string): Promise<DictionaryResult | null> {
  try {
    const response = await fetch(`${DICTIONARY_API_URL}/${encodeURIComponent(word)}`);
    if (!response.ok) {
      if (response.status === 404) return null;
      throw new Error(`API error: ${response.status}`);
    }
    const data = await response.json();
    return data[0];
  } catch (error) {
    console.error('Dictionary lookup failed:', error);
    throw error;
  }
}

/**
 * 综合查找：优先使用本地中文释义，外部API作为补充
 */
export async function lookupWord(word: string): Promise<{
  localResult: Partial<Word> | null;
  externalResult: DictionaryResult | null;
  word: string;
}> {
  const localResult = await lookupLocalWord(word);
  let externalResult: DictionaryResult | null = null;

  // 如果本地有中文翻译（translations.zh 或 translation字段），优先使用本地结果
  if (localResult && (localResult.translations?.zh || (localResult as any).translation)) {
    return { localResult, externalResult: null, word };
  }

  // 如果本地有部分数据但没有中文翻译，尝试补充外部API
  if (localResult) {
    try {
      externalResult = await lookupExternalWord(word);
    } catch {
      // 外部API失败，返回本地结果
    }
    return { localResult, externalResult, word };
  }

  // 本地没找到，尝试外部API
  try {
    externalResult = await lookupExternalWord(word);
  } catch {
    // 外部API失败，返回空
  }

  return { localResult: null, externalResult, word };
}

export function parseDictionaryResult(result: DictionaryResult): Partial<Word> {
  const firstMeaning = result.meanings[0];
  const firstDefinition = firstMeaning?.definitions[0];

  const audioEntry = result.phonetics?.find((p: { audio?: string; text: string }) => p.audio);
  const audioUrl = audioEntry?.audio || '';

  const definitions = result.meanings.map((m: { partOfSpeech: string; definitions: Array<{ definition: string; example?: string }> }) => {
    const defs = m.definitions.map((d: { definition: string }) => d.definition).join('; ');
    return `${m.partOfSpeech}: ${defs}`;
  }).join('\n');

  const examples = firstDefinition?.example ? [firstDefinition.example] : [];

  return {
    word: result.word,
    phonetic: result.phonetic || result.phonetics?.[0]?.text || '',
    definition: definitions,
    examples: examples,
    audioUrl: audioUrl,
  };
}

export async function addWordToLearning(word: string): Promise<{ success: boolean; message: string; wordId?: number }> {
  const existingWord = await getWordByText(word);
  if (existingWord) {
    return { success: false, message: '该单词已在学习列表中' };
  }

  const { localResult, externalResult } = await lookupWord(word);

  let wordData: Partial<Word>;
  if (localResult) {
    wordData = localResult;
  } else if (externalResult) {
    wordData = parseDictionaryResult(externalResult);
  } else {
    return { success: false, message: '未找到该单词的释义' };
  }

  const wordId = await addWord({
    word: wordData.word || word,
    phonetic: wordData.phonetic || '',
    definition: wordData.definition || '',
    examples: wordData.examples || [],
    audioUrl: wordData.audioUrl || '',
    bankId: 'general',
    translation: (wordData as any).translation || wordData.translations?.zh || '',
  } as any);

  const nextReview = new Date();
  nextReview.setMinutes(nextReview.getMinutes() + 20);
  await createStudyRecord({
    wordId,
    bankId: 'general',
    stage: 1,
    nextReviewAt: nextReview.toISOString(),
    lastReviewAt: new Date().toISOString(),
    reviewCount: 1,
    isMastered: false,
    createdAt: new Date().toISOString(),
  });

  return { success: true, message: '添加成功', wordId };
}

export function playWordAudio(audioUrl?: string, word?: string): void {
  if (audioUrl) {
    const audio = new Audio(audioUrl);
    audio.play().catch(() => {
      if (word) speak(word);
    });
  } else if (word) {
    speak(word);
  }
}
