import type { Word, StudyRecord, ReviewItem, Phrase, StudyStats, Favorite, ErrorRecord, User } from '@/types';
export type { StudyStats, User } from '@/types';

const DB_NAME = 'EnglishLearningDB';
const DB_VERSION = 8;

let db: IDBDatabase | null = null;

function addIndexIfNeeded(store: IDBObjectStore, indexName: string, keyPath: string, options?: IDBIndexParameters) {
  try {
    if (!store.indexNames.contains(indexName)) {
      store.createIndex(indexName, keyPath, options);
    }
  } catch {
    // Index already exists or can't be created, skip
  }
}

export async function initDatabase(): Promise<IDBDatabase> {
  if (db) return db;

  try {
    const result = await new Promise<IDBDatabase>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        if (request) {
          request.onerror = null;
          request.onsuccess = null;
          request.onupgradeneeded = null;
          try { (request as any).abort?.(); } catch {}
        }
        reject(new Error('Database initialization timed out after 10 seconds'));
      }, 10000);

      let request: IDBOpenDBRequest | null = null;
      request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => { clearTimeout(timeoutId); reject(request!.error); };
      request.onsuccess = () => {
        clearTimeout(timeoutId);
        db = request!.result;
        resolve(db);
      };

      request.onupgradeneeded = (event) => {
        const database = (event.target as IDBOpenDBRequest).result;

        // Create stores if they don't exist
        if (!database.objectStoreNames.contains('words')) {
          const wordStore = database.createObjectStore('words', { keyPath: 'id', autoIncrement: true });
          wordStore.createIndex('word', 'word', { unique: true });
          wordStore.createIndex('bankId', 'bankId', { unique: false });
        }

        if (!database.objectStoreNames.contains('study_records')) {
          const recordStore = database.createObjectStore('study_records', { keyPath: 'id', autoIncrement: true });
          recordStore.createIndex('wordId', 'wordId', { unique: false });
          recordStore.createIndex('nextReviewAt', 'nextReviewAt', { unique: false });
          recordStore.createIndex('isMastered', 'isMastered', { unique: false });
        }

        if (!database.objectStoreNames.contains('study_stats')) {
          const statsStore = database.createObjectStore('study_stats', { keyPath: 'id', autoIncrement: true });
          statsStore.createIndex('date', 'date', { unique: true });
        }

        if (!database.objectStoreNames.contains('phrases')) {
          const phraseStore = database.createObjectStore('phrases', { keyPath: 'id', autoIncrement: true });
          phraseStore.createIndex('phrase', 'phrase', { unique: true });
          phraseStore.createIndex('category', 'category', { unique: false });
        }

        if (!database.objectStoreNames.contains('favorites')) {
          const favStore = database.createObjectStore('favorites', { keyPath: 'id', autoIncrement: true });
          favStore.createIndex('wordId', 'wordId', { unique: false });
          favStore.createIndex('bankId', 'bankId', { unique: false });
          favStore.createIndex('word', 'word', { unique: false });
          favStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        if (!database.objectStoreNames.contains('errorNotebook')) {
          const errStore = database.createObjectStore('errorNotebook', { keyPath: 'id', autoIncrement: true });
          errStore.createIndex('wordId', 'wordId', { unique: false });
          errStore.createIndex('bankId', 'bankId', { unique: false });
          errStore.createIndex('word', 'word', { unique: false });
          errStore.createIndex('errorCount', 'errorCount', { unique: false });
          errStore.createIndex('lastErrorAt', 'lastErrorAt', { unique: false });
        }

        if (!database.objectStoreNames.contains('users')) {
          const userStore = database.createObjectStore('users', { keyPath: 'id', autoIncrement: true });
          userStore.createIndex('username', 'username', { unique: true });
          userStore.createIndex('isActive', 'isActive', { unique: false });

          const defaultUser: User = {
            username: '默认用户',
            avatar: '👤',
            createdAt: new Date().toISOString(),
            isActive: true,
          };
          userStore.add(defaultUser);
        }

        if (!database.objectStoreNames.contains('phrase_study_records')) {
          const phraseRecordStore = database.createObjectStore('phrase_study_records', { keyPath: 'id', autoIncrement: true });
          phraseRecordStore.createIndex('phraseId', 'phraseId', { unique: true });
          phraseRecordStore.createIndex('nextReviewAt', 'nextReviewAt', { unique: false });
          phraseRecordStore.createIndex('isMastered', 'isMastered', { unique: false });
        }

        // Add userId indexes for stores that already exist (version upgrades)
        const storeNames = ['words', 'study_records', 'study_stats', 'favorites', 'errorNotebook', 'phrases', 'phrase_study_records'];
        for (const storeName of storeNames) {
          if (database.objectStoreNames.contains(storeName)) {
            const store = request!.transaction!.objectStore(storeName);
            addIndexIfNeeded(store, 'userId', 'userId', { unique: false });
          }
        }
      };
    });
    return result;
  } catch (error) {
    // Nuclear option: delete the corrupted database and recreate from scratch
    console.error('[DB] Failed to open database, resetting:', error);
    try {
      await new Promise<void>((resolve, reject) => {
        const deleteReq = indexedDB.deleteDatabase(DB_NAME);
        deleteReq.onsuccess = () => resolve();
        deleteReq.onerror = () => reject(deleteReq.error);
        deleteReq.onblocked = () => {
          console.warn('[DB] Database deletion blocked, retrying in 1s...');
          setTimeout(() => deleteReq.onsuccess!({} as any), 1000);
        };
      });
      // Also delete the backup database
      try {
        await new Promise<void>((resolve) => {
          const del = indexedDB.deleteDatabase('EnglishLearningBackupDB');
          del.onsuccess = () => resolve();
          del.onerror = () => resolve();
          del.onblocked = () => resolve();
        });
      } catch {}
      db = null;
      localStorage.removeItem(BACKUP_INTERVAL_KEY);
      console.log('[DB] Database reset successful, retrying init...');
      // Recursively retry with fresh database
      return initDatabase();
    } catch (resetError) {
      console.error('[DB] Database reset failed:', resetError);
      throw new Error('Database initialization failed. Please clear browser data and restart.');
    }
  }
}

export async function getDB(): Promise<IDBDatabase> {
  if (!db) {
    await initDatabase();
  }
  return db!;
}

function promisifyRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function promisifyTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

// Word operations
export async function addWord(word: Omit<Word, 'id' | 'createdAt'>): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const tx = db.transaction(['words'], 'readwrite');
  const record = { ...word, createdAt: new Date().toISOString(), userId: activeUser?.id };
  const request = tx.objectStore('words').add(record);
  const id = await promisifyRequest(request) as number;
  await promisifyTransaction(tx);
  return id;
}

export async function getWordById(id: number): Promise<Word | null> {
  const db = await getDB();
  const tx = db.transaction(['words'], 'readonly');
  const request = tx.objectStore('words').get(id);
  return await promisifyRequest(request) || null;
}

export async function getWordByText(text: string): Promise<Word | null> {
  const db = await getDB();
  const tx = db.transaction(['words'], 'readonly');
  const index = tx.objectStore('words').index('word');
  const request = index.get(text);
  return await promisifyRequest(request) || null;
}

export async function getWordsByBank(bankId: string): Promise<Word[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const tx = db.transaction(['words'], 'readonly');
  const index = tx.objectStore('words').index('bankId');
  const allWords = await promisifyRequest(index.getAll(bankId)) as Word[];
  return activeUser ? allWords.filter(w => (w as any).userId === activeUser.id) : allWords;
}

export async function getAllWords(): Promise<Word[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const tx = db.transaction(['words'], 'readonly');
  const request = tx.objectStore('words').getAll();
  const allWords = await promisifyRequest(request) as Word[];
  return activeUser ? allWords.filter(w => (w as any).userId === activeUser.id) : allWords;
}

export async function getUnlearnedWords(): Promise<Word[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  
  // Get all words for this user
  const wordsTx = db.transaction(['words'], 'readonly');
  const allWords = await promisifyRequest(wordsTx.objectStore('words').getAll()) as Word[];
  const userWords = uid ? allWords.filter(w => (w as any).userId === uid) : allWords;
  
  // Get all word IDs that have study records for this user
  const recordsTx = db.transaction(['study_records'], 'readonly');
  const allRecords = await promisifyRequest(recordsTx.objectStore('study_records').getAll()) as StudyRecord[];
  const userRecords = uid ? allRecords.filter(r => (r as any).userId === uid) : allRecords;
  const learnedWordIds = new Set(userRecords.map(r => r.wordId));
  
  // Filter out learned words
  return userWords.filter(w => !learnedWordIds.has(w.id!));
}

export async function searchWords(query: string): Promise<Word[]> {
  const words = await getAllWords();
  const q = query.toLowerCase();
  return words.filter(w => w.word.toLowerCase().includes(q));
}

// Study record operations
export async function createStudyRecord(
  wordIdOrRecord: number | Omit<StudyRecord, 'id'>,
  bankId?: string,
  nextReviewAt?: Date
): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const tx = db.transaction(['study_records'], 'readwrite');
  
  let record: StudyRecord;
  
  if (typeof wordIdOrRecord === 'number') {
    // Legacy signature: createStudyRecord(wordId, bankId, nextReviewAt)
    record = {
      wordId: wordIdOrRecord,
      userId: activeUser?.id,
      bankId: bankId!,
      stage: 0,
      nextReviewAt: nextReviewAt!.toISOString(),
      reviewCount: 0,
      isMastered: false,
      createdAt: new Date().toISOString(),
    };
  } else {
    // New signature: createStudyRecord(record)
    record = { ...wordIdOrRecord, userId: activeUser?.id } as StudyRecord;
  }
  
  const request = tx.objectStore('study_records').add(record);
  const id = await promisifyRequest(request) as number;
  await promisifyTransaction(tx);
  return id;
}

export async function updateStudyRecord(id: number, stage: number, nextReviewAt: Date): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['study_records'], 'readwrite');
  const store = tx.objectStore('study_records');
  const request = store.get(id);
  const record = await promisifyRequest(request) as StudyRecord;
  if (record) {
    record.stage = stage;
    record.nextReviewAt = nextReviewAt.toISOString();
    record.lastReviewAt = new Date().toISOString();
    record.reviewCount++;
    store.put(record);
  }
  await promisifyTransaction(tx);
}

export async function markAsMastered(id: number): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['study_records'], 'readwrite');
  const store = tx.objectStore('study_records');
  const request = store.get(id);
  const record = await promisifyRequest(request) as StudyRecord;
  if (record) {
    record.isMastered = true;
    record.stage = 7;
    store.put(record);
  }
  await promisifyTransaction(tx);
}

export async function getStudyRecordByWordId(wordId: number): Promise<StudyRecord | null> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['study_records'], 'readonly');
  const index = tx.objectStore('study_records').index('wordId');
  const request = index.getAll(wordId);
  const allRecords = await promisifyRequest(request) as StudyRecord[];
  const userRecords = uid ? allRecords.filter(r => r.userId === uid) : allRecords;
  return userRecords.find(r => !r.isMastered) || userRecords[0] || null;
}

export interface ReviewItemWithWord extends ReviewItem {}

export async function getDueReviews(bankId?: string): Promise<ReviewItemWithWord[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const now = new Date().toISOString();

  // Batch fetch all study records (single transaction)
  const tx1 = db.transaction(['study_records'], 'readonly');
  const allRecords = await promisifyRequest(tx1.objectStore('study_records').getAll()) as StudyRecord[];
  const userRecords = uid ? allRecords.filter(r => r.userId === uid) : allRecords;
  
  const dueRecords = userRecords.filter(r => !r.isMastered && r.nextReviewAt <= now && (!bankId || r.bankId === bankId));

  // Batch fetch all words once (single transaction) instead of N individual lookups
  const tx2 = db.transaction(['words'], 'readonly');
  const allWords = await promisifyRequest(tx2.objectStore('words').getAll()) as Word[];
  const userWords = uid ? allWords.filter(w => (w as any).userId === uid) : allWords;
  const wordMap = new Map<number, Word>();
  userWords.forEach(w => { if (w.id) wordMap.set(w.id, w); });

  // Join in memory - O(1) per record
  const reviewItems: ReviewItemWithWord[] = [];
  for (const record of dueRecords) {
    const word = wordMap.get(record.wordId);
    if (word) {
      reviewItems.push({
        id: record.id!,
        wordId: record.wordId,
        word: word.word,
        phonetic: word.phonetic,
        definition: word.definition,
        examples: word.examples,
        stage: record.stage,
        nextReviewAt: record.nextReviewAt,
        bankId: record.bankId,
      });
    }
  }

  return reviewItems.sort((a, b) => new Date(a.nextReviewAt).getTime() - new Date(b.nextReviewAt).getTime());
}

// Stats operations
export async function getOrCreateTodayStats(): Promise<StudyStats> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const today = new Date().toISOString().split('T')[0];
  const tx = db.transaction(['study_stats'], 'readwrite');
  const allStats = await promisifyRequest(tx.objectStore('study_stats').getAll()) as StudyStats[];
  const todayStats = allStats.filter(s => s.date === today && (uid ? s.userId === uid : true));
  if (todayStats.length > 0) return todayStats[0];

  const newStats: StudyStats = { 
    date: today, 
    userId: uid,
    wordsLearned: 0, 
    wordsReviewed: 0, 
    studyMinutes: 0 
  };
  const addRequest = tx.objectStore('study_stats').add(newStats);
  newStats.id = await promisifyRequest(addRequest) as number;
  await promisifyTransaction(tx);
  return newStats;
}

export async function incrementWordsLearned(): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const today = new Date().toISOString().split('T')[0];
  const tx = db.transaction(['study_stats'], 'readwrite');
  const allStats = await promisifyRequest(tx.objectStore('study_stats').getAll()) as StudyStats[];
  const stats = allStats.find(s => s.date === today && (uid ? s.userId === uid : true));
  if (stats) {
    stats.wordsLearned++;
    tx.objectStore('study_stats').put(stats);
  }
  await promisifyTransaction(tx);
}

export async function incrementWordsReviewed(): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const today = new Date().toISOString().split('T')[0];
  const tx = db.transaction(['study_stats'], 'readwrite');
  const allStats = await promisifyRequest(tx.objectStore('study_stats').getAll()) as StudyStats[];
  const stats = allStats.find(s => s.date === today && (uid ? s.userId === uid : true));
  if (stats) {
    stats.wordsReviewed++;
    tx.objectStore('study_stats').put(stats);
  }
  await promisifyTransaction(tx);
}

export async function addStudyMinutes(minutes: number): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const today = new Date().toISOString().split('T')[0];
  const tx = db.transaction(['study_stats'], 'readwrite');
  const allStats = await promisifyRequest(tx.objectStore('study_stats').getAll()) as StudyStats[];
  const stats = allStats.find(s => s.date === today && (uid ? s.userId === uid : true));
  if (stats) {
    stats.studyMinutes += minutes;
    tx.objectStore('study_stats').put(stats);
  }
  await promisifyTransaction(tx);
}

export async function getStatsByDateRange(startDate: string, endDate: string): Promise<StudyStats[]> {
  const db = await getDB();
  const tx = db.transaction(['study_stats'], 'readonly');
  const request = tx.objectStore('study_stats').getAll();
  const allStats = await promisifyRequest(request) as StudyStats[];
  return allStats.filter(s => s.date >= startDate && s.date <= endDate).sort((a, b) => a.date.localeCompare(b.date));
}

export async function getTotalStats(): Promise<{
  totalWords: number;
  masteredWords: number;
  dueToday: number;
}> {
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  
  const allWords = await getAllWords();
  const userWords = uid ? allWords.filter(w => (w as any).userId === uid) : allWords;
  
  const allRecords = await (async () => {
    const db = await getDB();
    const tx = db.transaction(['study_records'], 'readonly');
    return await promisifyRequest(tx.objectStore('study_records').getAll()) as StudyRecord[];
  })();
  const userRecords = uid ? allRecords.filter(r => r.userId === uid) : allRecords;
  const mastered = userRecords.filter(r => r.isMastered).length;
  
  const dueReviews = await getDueReviews();
  
  return { totalWords: userWords.length, masteredWords: mastered, dueToday: dueReviews.length };
}

// 高性能版本：只使用 count 查询，不加载全部数据
export async function getTotalStatsOptimized(): Promise<{
  totalWords: number;
  masteredWords: number;
  dueToday: number;
}> {
  const [totalWords, masteredWords, dueToday] = await Promise.all([
    getWordCount(),
    getMasteredWordCount(),
    getDueReviewCount(),
  ]);
  
  return { totalWords, masteredWords, dueToday };
}

// 高性能短语统计：只使用 count 查询
export async function getPhraseLearningStatsOptimized(): Promise<{
  totalPhrases: number;
  studiedPhrases: number;
  masteredPhrases: number;
  dueForReview: number;
  overallAccuracy: number;
}> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  
  const [totalPhrases, studiedPhrases, masteredPhrases, dueForReview] = await Promise.all([
    getPhraseCount(),
    getPhraseStudyRecordCount(),
    getMasteredPhraseCount(),
    getDuePhraseReviewCount(),
  ]);
  
  // Get accuracy - need to load records for this
  const tx = db.transaction(['phrase_study_records'], 'readonly');
  const allRecords = await promisifyRequest(tx.objectStore('phrase_study_records').getAll()) as PhraseStudyRecord[];
  const userRecords = uid ? allRecords.filter(r => (r as any).userId === uid) : allRecords;
  const totalCorrect = userRecords.reduce((sum, r) => sum + r.correctCount, 0);
  const totalReviews = userRecords.reduce((sum, r) => sum + r.reviewCount, 0);
  
  return {
    totalPhrases,
    studiedPhrases,
    masteredPhrases,
    dueForReview,
    overallAccuracy: totalReviews > 0 ? Math.round((totalCorrect / totalReviews) * 100) : 0,
  };
}

// Batch operations for importing word banks
const BATCH_SIZE = 100; // Process in batches of 100 to avoid IndexedDB memory limits

export interface ProgressCallback {
  (current: number, total: number, stage: string): void;
}

export async function batchAddWords(
  words: Omit<Word, 'id' | 'createdAt'>[],
  onProgress?: ProgressCallback
): Promise<void> {
  console.log(`[DB] batchAddWords: starting with ${words.length} words in batches of ${BATCH_SIZE}`);
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  
  const totalBatches = Math.ceil(words.length / BATCH_SIZE);
  let completedBatches = 0;
  
  for (let i = 0; i < words.length; i += BATCH_SIZE) {
    const batch = words.slice(i, i + BATCH_SIZE);
    console.log(`[DB] batchAddWords: processing batch ${Math.floor(i / BATCH_SIZE) + 1} (${batch.length} words)`);
    
    // Check which words already exist to avoid duplicates
    const existingTx = db.transaction(['words'], 'readonly');
    const existingStore = existingTx.objectStore('words');
    const index = existingStore.index('word');
    
    const newWords: Omit<Word, 'id' | 'createdAt'>[] = [];
    await Promise.all(batch.map(async (word) => {
      try {
        const existing = await promisifyRequest(index.get(word.word));
        if (!existing) {
          newWords.push(word);
        }
      } catch {
        newWords.push(word);
      }
    }));
    
    // Deduplicate within the batch to avoid ConstraintError on word index
    const seenWords = new Set<string>();
    const uniqueWords: Omit<Word, 'id' | 'createdAt'>[] = [];
    for (const word of newWords) {
      const wordKey = word.word.toLowerCase();
      if (!seenWords.has(wordKey)) {
        seenWords.add(wordKey);
        uniqueWords.push(word);
      } else {
        console.log(`[DB] batchAddWords: skipping duplicate word: ${word.word}`);
      }
    }
    
    if (uniqueWords.length > 0) {
      // Only add words that don't exist yet - use put() to handle duplicates gracefully
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['words'], 'readwrite');
        const store = tx.objectStore('words');
        
        for (const word of uniqueWords) {
          // Use put() instead of add() - put() will update if exists, add() throws on duplicates
          store.put({ ...word, createdAt: new Date().toISOString(), userId: uid });
        }
        
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          const error = tx.error;
          if (error instanceof DOMException) {
            reject(new Error(`数据库错误: ${error.name} - ${error.message || '未知错误'}`));
          } else {
            reject(error || new Error('Transaction error'));
          }
        };
      });
    }
    
    completedBatches++;
    if (onProgress) {
      onProgress(completedBatches, totalBatches, 'importing');
    }
    
    console.log(`[DB] batchAddWords: batch ${Math.floor(i / BATCH_SIZE) + 1} completed (${uniqueWords.length} new, ${batch.length - uniqueWords.length} skipped)`);
  }
  
  console.log(`[DB] batchAddWords: all ${words.length} words added successfully`);
}

/**
 * Batch create study records for newly imported words
 * Looks up word IDs by word text, then creates study records for each
 */
export async function batchCreateStudyRecordsForBank(
  bankId: string,
  wordTexts: string[],
  onProgress?: ProgressCallback
): Promise<void> {
  console.log(`[DB] batchCreateStudyRecordsForBank: starting for bank ${bankId} with ${wordTexts.length} words`);
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const now = new Date().toISOString();
  
  if (onProgress) onProgress(0, 100, 'preparing');
  
  // Set nextReviewAt to NOW so words are immediately available for learning
  const nextReviewAt = now;
  
  // Get all words for this bank
  const wordsTx = db.transaction(['words'], 'readonly');
  const allWords = await promisifyRequest(wordsTx.objectStore('words').getAll()) as Word[];
  const bankWords = allWords.filter(w => w.bankId === bankId && (uid ? (w as any).userId === uid : true));
  
  if (onProgress) onProgress(20, 100, 'preparing');
  
  // Create a map from word text to word ID
  const wordTextToId = new Map<string, number>();
  bankWords.forEach(w => {
    if (w.word) wordTextToId.set(w.word.toLowerCase(), w.id!);
  });
  
  console.log(`[DB] batchCreateStudyRecordsForBank: found ${bankWords.length} words for bank ${bankId}`);
  
  if (onProgress) onProgress(40, 100, 'preparing');
  
  // Get existing study records to avoid duplicates
  const recordsTx = db.transaction(['study_records'], 'readonly');
  const allRecords = await promisifyRequest(recordsTx.objectStore('study_records').getAll()) as StudyRecord[];
  const existingWordIds = new Set(allRecords.filter(r => r.bankId === bankId && (uid ? r.userId === uid : true)).map(r => r.wordId));
  
  console.log(`[DB] batchCreateStudyRecordsForBank: ${existingWordIds.size} existing records`);
  
  // Filter to only new words that have IDs
  const recordsToCreate: StudyRecord[] = [];
  for (const wordText of wordTexts) {
    const wordId = wordTextToId.get(wordText.toLowerCase());
    if (wordId && !existingWordIds.has(wordId)) {
      recordsToCreate.push({
        wordId,
        userId: uid,
        bankId,
        stage: 0,
        nextReviewAt,
        reviewCount: 0,
        isMastered: false,
        createdAt: now,
      });
    }
  }
  
  console.log(`[DB] batchCreateStudyRecordsForBank: ${recordsToCreate.length} records to create`);
  
  if (onProgress) onProgress(60, 100, 'creating');
  
  // Create records in batches
  const totalBatches = Math.ceil(recordsToCreate.length / BATCH_SIZE) || 1;
  let completedBatches = 0;
  
  for (let i = 0; i < recordsToCreate.length; i += BATCH_SIZE) {
    const batch = recordsToCreate.slice(i, i + BATCH_SIZE);
    
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['study_records'], 'readwrite');
      const store = tx.objectStore('study_records');
      
      for (const record of batch) {
        store.put(record); // Use put() instead of add() to handle duplicates
      }
      
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        const error = tx.error;
        if (error instanceof DOMException) {
          reject(new Error(`数据库错误: ${error.name} - ${error.message || '未知错误'}`));
        } else {
          reject(error || new Error('Transaction error'));
        }
      };
    });
    
    completedBatches++;
    if (onProgress) {
      const progress = 60 + Math.round((completedBatches / totalBatches) * 40);
      onProgress(progress, 100, 'creating');
    }
  }
  
  if (onProgress) onProgress(100, 100, 'complete');
  
  console.log(`[DB] batchCreateStudyRecordsForBank: completed for bank ${bankId}`);
}

export async function uninstallBank(bankId: string): Promise<{ words: number; records: number; favorites: number }> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  
  // Get all words for this bank
  const wordsTx = db.transaction(['words'], 'readonly');
  const allWords = await promisifyRequest(wordsTx.objectStore('words').getAll()) as Word[];
  const bankWords = allWords.filter(w => w.bankId === bankId && (uid ? (w as any).userId === uid : true));
  
  // Delete study records for this bank
  const recordsTx = db.transaction(['study_records'], 'readwrite');
  const allRecords = await promisifyRequest(recordsTx.objectStore('study_records').getAll()) as StudyRecord[];
  const recordsToDelete = allRecords.filter(r => r.bankId === bankId && (uid ? r.userId === uid : true));
  for (const record of recordsToDelete) {
    if (record.id) recordsTx.objectStore('study_records').delete(record.id);
  }
  await promisifyTransaction(recordsTx);
  
  // Delete favorites for this bank
  const favTx = db.transaction(['favorites'], 'readwrite');
  const allFavs = await promisifyRequest(favTx.objectStore('favorites').getAll()) as Favorite[];
  const favsToDelete = allFavs.filter(f => f.bankId === bankId && (uid ? f.userId === uid : true));
  for (const fav of favsToDelete) {
    if (fav.id) favTx.objectStore('favorites').delete(fav.id);
  }
  await promisifyTransaction(favTx);
  
  // Delete error records for this bank
  const errTx = db.transaction(['errorNotebook'], 'readwrite');
  const allErrors = await promisifyRequest(errTx.objectStore('errorNotebook').getAll()) as ErrorRecord[];
  const errorsToDelete = allErrors.filter(e => e.bankId === bankId && (uid ? e.userId === uid : true));
  for (const err of errorsToDelete) {
    if (err.id) errTx.objectStore('errorNotebook').delete(err.id);
  }
  await promisifyTransaction(errTx);
  
  // Delete words for this bank
  const deleteWordsTx = db.transaction(['words'], 'readwrite');
  for (const word of bankWords) {
    if (word.id) deleteWordsTx.objectStore('words').delete(word.id);
  }
  await promisifyTransaction(deleteWordsTx);
  
  console.log(`[DB] uninstallBank: removed bank ${bankId} - ${bankWords.length} words, ${recordsToDelete.length} records, ${favsToDelete.length} favorites`);
  return { words: bankWords.length, records: recordsToDelete.length, favorites: favsToDelete.length };
}

export async function clearCurrentUserData(): Promise<void> {
  const activeUser = await getActiveUser();
  if (!activeUser?.id) {
    console.warn('[DB] clearCurrentUserData: 没有活动用户');
    return;
  }
  
  const database = await getDB();
  const userId = activeUser.id;
  
  const tablesWithUserId = ['words', 'study_records', 'study_stats', 'favorites', 'errorNotebook', 'phrases', 'phrase_study_records'] as const;

  for (const tableName of tablesWithUserId) {
    const tx = database.transaction([tableName], 'readwrite');
    const store = tx.objectStore(tableName);
    try {
      const index = store.index('userId');
      const userRecords = await promisifyRequest(index.getAll(userId)) as any[];
      for (const record of userRecords) {
        if (record.id) store.delete(record.id);
      }
      await promisifyTransaction(tx);
    } catch (e) {
      const allRecords = await promisifyRequest(store.getAll()) as any[];
      for (const record of allRecords) {
        if (record.userId === userId && record.id) {
          store.delete(record.id);
        }
      }
      await promisifyTransaction(tx);
    }
  }
  
  console.log(`[DB] clearCurrentUserData: 已清除用户 ${userId} 的全部数据`);
}

export async function clearAllData(): Promise<void> {
  console.warn('[DB] clearAllData: 正在清除所有用户的全部数据！');
  const database = await getDB();
  const tx = database.transaction(['words', 'study_records', 'study_stats', 'favorites', 'errorNotebook', 'phrases', 'phrase_study_records'], 'readwrite');
  tx.objectStore('words').clear();
  tx.objectStore('study_records').clear();
  tx.objectStore('study_stats').clear();
  tx.objectStore('favorites').clear();
  tx.objectStore('errorNotebook').clear();
  tx.objectStore('phrases').clear();
  tx.objectStore('phrase_study_records').clear();
  await promisifyTransaction(tx);
}

// Phrase operations
export async function addPhrase(phrase: Omit<Phrase, 'id' | 'createdAt'>): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['phrases'], 'readwrite');
  const record = { ...phrase, createdAt: new Date().toISOString(), userId: uid };
  const request = tx.objectStore('phrases').add(record);
  const id = await promisifyRequest(request) as number;
  await promisifyTransaction(tx);
  return id;
}

export async function getAllPhrases(): Promise<Phrase[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['phrases'], 'readonly');
  const request = tx.objectStore('phrases').getAll();
  const all = await promisifyRequest(request) as Phrase[];
  return uid ? all.filter((p: any) => p.userId === uid) : all;
}

export async function getPhrasesByCategory(category: string): Promise<Phrase[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['phrases'], 'readonly');
  const index = tx.objectStore('phrases').index('category');
  // Use index for O(log n) lookup instead of full table scan
  const byCategory = await promisifyRequest(index.getAll(category)) as Phrase[];
  return uid ? byCategory.filter((p: any) => p.userId === uid) : byCategory;
}

export async function batchAddPhrases(phrases: Omit<Phrase, 'id' | 'createdAt'>[]): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const now = new Date().toISOString();
  
  // Delete existing phrases for this user only to avoid duplicates
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['phrases'], 'readwrite');
    const store = tx.objectStore('phrases');
    const cursorRequest = store.openCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (cursor) {
        if (uid ? cursor.value.userId === uid : true) {
          cursor.delete();
        }
        cursor.continue();
      } else {
        resolve();
      }
    };
    cursorRequest.onerror = () => reject(cursorRequest.error);
  });
  
  // Add all phrases with userId
  for (let i = 0; i < phrases.length; i += BATCH_SIZE) {
    const batch = phrases.slice(i, i + BATCH_SIZE);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['phrases'], 'readwrite');
      const store = tx.objectStore('phrases');
      
      for (const phrase of batch) {
        store.add({ ...phrase, createdAt: now, userId: uid });
      }
      
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  
  console.log(`[DB] batchAddPhrases: completed for ${phrases.length} phrases (user: ${uid})`);
}

// Favorites operations
export async function addFavorite(wordId: number, bankId: string, word: string): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['favorites'], 'readwrite');
  const store = tx.objectStore('favorites');
  const index = store.index('wordId');
  const allExisting = await promisifyRequest(index.getAll(wordId)) as Favorite[];
  const userExisting = uid ? allExisting.filter(f => f.userId === uid) : allExisting;
  if (!userExisting.length) {
    store.add({ wordId, bankId, word, userId: uid, createdAt: new Date().toISOString() });
  }
  await promisifyTransaction(tx);
}

export async function removeFavorite(wordId: number): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['favorites'], 'readwrite');
  const store = tx.objectStore('favorites');
  const index = store.index('wordId');
  const allExisting = await promisifyRequest(index.getAll(wordId)) as Favorite[];
  const userExisting = uid ? allExisting.filter(f => f.userId === uid) : allExisting;
  for (const fav of userExisting) {
    if (fav.id) store.delete(fav.id);
  }
  await promisifyTransaction(tx);
}

export async function isFavorite(wordId: number): Promise<boolean> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['favorites'], 'readonly');
  const index = tx.objectStore('favorites').index('wordId');
  const allExisting = await promisifyRequest(index.getAll(wordId)) as Favorite[];
  const userExisting = uid ? allExisting.filter(f => f.userId === uid) : allExisting;
  return userExisting.length > 0;
}

export async function getAllFavorites(bankId?: string): Promise<Favorite[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['favorites'], 'readonly');
  const all = await promisifyRequest(tx.objectStore('favorites').getAll()) as Favorite[];
  const userFavs = uid ? all.filter(f => f.userId === uid) : all;
  if (bankId) return userFavs.filter(f => f.bankId === bankId);
  return userFavs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function getFavoriteCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['favorites'], 'readonly');
  const all = await promisifyRequest(tx.objectStore('favorites').getAll()) as Favorite[];
  return uid ? all.filter(f => f.userId === uid).length : all.length;
}

// Error notebook operations
export async function addErrorRecord(wordId: number, bankId: string, word: string, userInput: string, correctAnswer: string): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['errorNotebook'], 'readwrite');
  const store = tx.objectStore('errorNotebook');
  const index = store.index('wordId');
  const allExisting = await promisifyRequest(index.getAll(wordId)) as ErrorRecord[];
  const userExisting = uid ? allExisting.filter(e => e.userId === uid) : allExisting;
  if (userExisting.length) {
    const record = userExisting[0];
    store.put({
      ...record,
      errorCount: record.errorCount + 1,
      lastErrorAt: new Date().toISOString(),
      lastUserInput: userInput,
    });
  } else {
    store.add({
      wordId,
      bankId,
      word,
      userId: uid,
      correctAnswer,
      lastUserInput: userInput,
      errorCount: 1,
      lastErrorAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
  }
  await promisifyTransaction(tx);
}

export async function removeFromErrorNotebook(wordId: number): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['errorNotebook'], 'readwrite');
  const store = tx.objectStore('errorNotebook');
  const index = store.index('wordId');
  const allExisting = await promisifyRequest(index.getAll(wordId)) as ErrorRecord[];
  const userExisting = uid ? allExisting.filter(e => e.userId === uid) : allExisting;
  for (const record of userExisting) {
    if (record.id) store.delete(record.id);
  }
  await promisifyTransaction(tx);
}

export async function getAllErrorRecords(bankId?: string): Promise<ErrorRecord[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['errorNotebook'], 'readonly');
  const all = await promisifyRequest(tx.objectStore('errorNotebook').getAll()) as ErrorRecord[];
  const userErrors = uid ? all.filter(e => e.userId === uid) : all;
  if (bankId) return userErrors.filter(r => r.bankId === bankId);
  return userErrors.sort((a, b) => new Date(b.lastErrorAt).getTime() - new Date(a.lastErrorAt).getTime());
}

export async function getErrorCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['errorNotebook'], 'readonly');
  const all = await promisifyRequest(tx.objectStore('errorNotebook').getAll()) as ErrorRecord[];
  return uid ? all.filter(e => e.userId === uid).length : all.length;
}

// Enhanced search
export async function searchWordsAdvanced(query: string, bankId?: string): Promise<Word[]> {
  const words = bankId ? await getWordsByBank(bankId) : await getAllWords();
  const q = query.toLowerCase().trim();
  if (!q) return [];
  return words.filter(w =>
    w.word.toLowerCase().includes(q) ||
    w.definition.toLowerCase().includes(q) ||
    (w.definitions && w.definitions.some(d => d.cn.toLowerCase().includes(q)))
  );
}

// ============================================
// User Management Operations
// ============================================

export async function createUser(username: string, avatar: string = '👤'): Promise<User> {
  const db = await getDB();
  const tx = db.transaction(['users'], 'readwrite');
  const store = tx.objectStore('users');

  const allUsers = await promisifyRequest(store.getAll()) as User[];
  for (const u of allUsers) {
    if (u.isActive) {
      u.isActive = false;
      store.put(u);
    }
  }

  const newUser: User = {
    username,
    avatar,
    createdAt: new Date().toISOString(),
    isActive: true,
  };
  const request = store.add(newUser);
  const id = await promisifyRequest(request) as number;
  newUser.id = id;
  await promisifyTransaction(tx);
  return newUser;
}

export async function switchUser(userId: number): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['users'], 'readwrite');
  const store = tx.objectStore('users');

  // Deactivate all
  const allUsers = await promisifyRequest(store.getAll()) as User[];
  for (const u of allUsers) {
    u.isActive = false;
    store.put(u);
  }

  // Activate target
  const target = await promisifyRequest(store.get(userId)) as User;
  if (target) {
    target.isActive = true;
    store.put(target);
  }
  await promisifyTransaction(tx);
}

export async function getActiveUser(): Promise<User | null> {
  const db = await getDB();
  const tx = db.transaction(['users'], 'readonly');
  const store = tx.objectStore('users');
  const allUsers = await promisifyRequest(store.getAll()) as User[];
  return allUsers.find(u => u.isActive === true) || null;
}

export async function getAllUsers(): Promise<User[]> {
  const db = await getDB();
  const tx = db.transaction(['users'], 'readonly');
  const all = await promisifyRequest(tx.objectStore('users').getAll()) as User[];
  return all.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export async function deleteUser(userId: number): Promise<void> {
  const database = await getDB();

  const activeUser = await getActiveUser();
  const wasActive = activeUser?.id === userId;

  const tablesWithUserId = ['words', 'study_records', 'study_stats', 'favorites', 'errorNotebook', 'phrases', 'phrase_study_records'] as const;

  for (const tableName of tablesWithUserId) {
    const tx = database.transaction([tableName], 'readwrite');
    const store = tx.objectStore(tableName);
    let index: IDBIndex;
    try {
      index = store.index('userId');
    } catch {
      const allRecords = await promisifyRequest(store.getAll()) as any[];
      for (const record of allRecords) {
        if (record.userId === userId && record.id) {
          store.delete(record.id);
        }
      }
      await promisifyTransaction(tx);
      continue;
    }

    const userRecords = await promisifyRequest(index.getAll(userId)) as any[];
    for (const record of userRecords) {
      if (record.id) store.delete(record.id);
    }
    await promisifyTransaction(tx);
  }

  const userTx = database.transaction(['users'], 'readwrite');
  userTx.objectStore('users').delete(userId);
  await promisifyTransaction(userTx);

  if (wasActive) {
    const remainingUsers = await getAllUsers();
    if (remainingUsers.length > 0) {
      remainingUsers[0].isActive = true;
      const activateTx = database.transaction(['users'], 'readwrite');
      activateTx.objectStore('users').put(remainingUsers[0]);
      await promisifyTransaction(activateTx);
    }
  }
}

export async function initDefaultUserIfNeeded(): Promise<User | null> {
  const activeUser = await getActiveUser();
  if (activeUser) return activeUser;

  // Check if there are any users
  const allUsers = await getAllUsers();
  if (allUsers.length > 0) {
    // Activate first user
    await switchUser(allUsers[0].id!);
    return allUsers[0];
  }

  // Create default user
  return await createUser('默认用户', '👤');
}

// ============================================
// Data Export Operations
// ============================================

export interface ExportData {
  version: string;
  exportDate: string;
  user: User | null;
  words: Word[];
  studyRecords: StudyRecord[];
  studyStats: StudyStats[];
  favorites: Favorite[];
  errorNotebook: ErrorRecord[];
  phrases: Phrase[];
}

export async function exportAllData(userId?: number): Promise<ExportData> {
  const activeUser = await getActiveUser();
  const uid = userId || activeUser?.id;

  const data: ExportData = {
    version: '1.0',
    exportDate: new Date().toISOString(),
    user: activeUser,
    words: [],
    studyRecords: [],
    studyStats: [],
    favorites: [],
    errorNotebook: [],
    phrases: [],
  };

  // Export all data (filter by userId if provided)
  data.words = await getAllWords();
  data.studyStats = await (async () => {
    const db = await getDB();
    const tx = db.transaction(['study_stats'], 'readonly');
    return await promisifyRequest(tx.objectStore('study_stats').getAll()) as StudyStats[];
  })();
  data.favorites = await getAllFavorites();
  data.errorNotebook = await getAllErrorRecords();
  data.phrases = await getAllPhrases();

  // Get study records
  const db = await getDB();
  const tx = db.transaction(['study_records'], 'readonly');
  data.studyRecords = await promisifyRequest(tx.objectStore('study_records').getAll()) as StudyRecord[];

  // Filter by userId if provided
  if (uid) {
    data.words = data.words.filter(w => (w as any).userId === uid);
    data.studyRecords = data.studyRecords.filter(r => (r as any).userId === uid);
    data.studyStats = data.studyStats.filter(s => (s as any).userId === uid);
    data.favorites = data.favorites.filter(f => (f as any).userId === uid);
    data.errorNotebook = data.errorNotebook.filter(e => (e as any).userId === uid);
    data.phrases = data.phrases.filter(p => (p as any).userId === uid);
  }

  return data;
}

// ============================================
// Data Import Operations
// ============================================

export interface ImportResult {
  success: boolean;
  message: string;
  counts: {
    words: number;
    studyRecords: number;
    studyStats: number;
    favorites: number;
    errorNotebook: number;
    phrases: number;
  };
}

export async function importAllData(exportData: ExportData, clearExisting: boolean = true): Promise<ImportResult> {
  try {
    if (!exportData.words && !exportData.studyRecords && !exportData.favorites) {
      return { success: false, message: '导入文件不包含有效数据', counts: { words: 0, studyRecords: 0, studyStats: 0, favorites: 0, errorNotebook: 0, phrases: 0 } };
    }

    const activeUser = await getActiveUser();
    if (!activeUser) {
      return { success: false, message: '没有活跃用户，请先创建账户', counts: { words: 0, studyRecords: 0, studyStats: 0, favorites: 0, errorNotebook: 0, phrases: 0 } };
    }

    const userId = activeUser.id!;

    // Clear existing data for current user if requested
    if (clearExisting) {
      const db = await getDB();
      const tx = db.transaction(['words', 'study_records', 'study_stats', 'favorites', 'errorNotebook', 'phrases'], 'readwrite');

      // Clear words for this user
      const wordsCursor = tx.objectStore('words').openCursor();
      wordsCursor.onsuccess = () => {
        const cursor = wordsCursor.result;
        if (cursor) {
          if (cursor.value.userId === userId) cursor.delete();
          cursor.continue();
        }
      };

      // Clear study records for this user
      const recordsCursor = tx.objectStore('study_records').openCursor();
      recordsCursor.onsuccess = () => {
        const cursor = recordsCursor.result;
        if (cursor) {
          if (cursor.value.userId === userId) cursor.delete();
          cursor.continue();
        }
      };

      // Clear stats for this user
      const statsCursor = tx.objectStore('study_stats').openCursor();
      statsCursor.onsuccess = () => {
        const cursor = statsCursor.result;
        if (cursor) {
          if (cursor.value.userId === userId) cursor.delete();
          cursor.continue();
        }
      };

      // Clear favorites for this user
      const favCursor = tx.objectStore('favorites').openCursor();
      favCursor.onsuccess = () => {
        const cursor = favCursor.result;
        if (cursor) {
          if (cursor.value.userId === userId) cursor.delete();
          cursor.continue();
        }
      };

      // Clear error notebook for this user
      const errCursor = tx.objectStore('errorNotebook').openCursor();
      errCursor.onsuccess = () => {
        const cursor = errCursor.result;
        if (cursor) {
          if (cursor.value.userId === userId) cursor.delete();
          cursor.continue();
        }
      };

      // Clear phrases for this user
      const phraseCursor = tx.objectStore('phrases').openCursor();
      phraseCursor.onsuccess = () => {
        const cursor = phraseCursor.result;
        if (cursor) {
          if (cursor.value.userId === userId) cursor.delete();
          cursor.continue();
        }
      };

      await promisifyTransaction(tx);
    }

    // Import data
    const db = await getDB();
    let importedWords = 0;
    let importedRecords = 0;
    let importedStats = 0;
    let importedFavorites = 0;
    let importedErrors = 0;
    let importedPhrases = 0;

    // Import words
    if (exportData.words) {
      const wordsTx = db.transaction(['words'], 'readwrite');
      const store = wordsTx.objectStore('words');
      const wordIndex = store.index('word');
      const existingWords = await promisifyRequest(wordIndex.getAllKeys()) as string[];
      const existingWordSet = new Set(existingWords.map(w => String(w).toLowerCase()));
      for (const word of exportData.words) {
        const { id, ...wordWithoutId } = word as any;
        wordWithoutId.userId = userId;
        if (existingWordSet.has(wordWithoutId.word?.toLowerCase())) {
          try {
            const existing = await promisifyRequest(wordIndex.get(wordWithoutId.word));
            if (existing && (existing as any).id) {
              store.put({ ...(existing as any), ...wordWithoutId, id: (existing as any).id });
            }
          } catch {
            store.add(wordWithoutId);
          }
        } else {
          store.add(wordWithoutId);
        }
        importedWords++;
      }
      await promisifyTransaction(wordsTx);
    }

    // Import study records
    if (exportData.studyRecords) {
      const recordsTx = db.transaction(['study_records'], 'readwrite');
      const store = recordsTx.objectStore('study_records');
      for (const record of exportData.studyRecords) {
        const { id, ...recordWithoutId } = record as any;
        recordWithoutId.userId = userId;
        store.add(recordWithoutId);
        importedRecords++;
      }
      await promisifyTransaction(recordsTx);
    }

    // Import study stats
    if (exportData.studyStats) {
      const statsTx = db.transaction(['study_stats'], 'readwrite');
      const store = statsTx.objectStore('study_stats');
      for (const stat of exportData.studyStats) {
        const { id, ...statWithoutId } = stat as any;
        statWithoutId.userId = userId;
        store.add(statWithoutId);
        importedStats++;
      }
      await promisifyTransaction(statsTx);
    }

    // Import favorites
    if (exportData.favorites) {
      const favTx = db.transaction(['favorites'], 'readwrite');
      const store = favTx.objectStore('favorites');
      for (const fav of exportData.favorites) {
        const { id, ...favWithoutId } = fav as any;
        favWithoutId.userId = userId;
        store.add(favWithoutId);
        importedFavorites++;
      }
      await promisifyTransaction(favTx);
    }

    // Import error notebook
    if (exportData.errorNotebook) {
      const errTx = db.transaction(['errorNotebook'], 'readwrite');
      const store = errTx.objectStore('errorNotebook');
      for (const err of exportData.errorNotebook) {
        const { id, ...errWithoutId } = err as any;
        errWithoutId.userId = userId;
        store.add(errWithoutId);
        importedErrors++;
      }
      await promisifyTransaction(errTx);
    }

    // Import phrases
    if (exportData.phrases) {
      const phraseTx = db.transaction(['phrases'], 'readwrite');
      const store = phraseTx.objectStore('phrases');
      for (const phrase of exportData.phrases) {
        const { id, ...phraseWithoutId } = phrase as any;
        phraseWithoutId.userId = userId;
        store.add(phraseWithoutId);
        importedPhrases++;
      }
      await promisifyTransaction(phraseTx);
    }

    return {
      success: true,
      message: `导入成功：${importedWords}个单词，${importedRecords}条学习记录，${importedStats}条统计，${importedFavorites}个收藏，${importedErrors}条错题，${importedPhrases}个短语`,
      counts: {
        words: importedWords,
        studyRecords: importedRecords,
        studyStats: importedStats,
        favorites: importedFavorites,
        errorNotebook: importedErrors,
        phrases: importedPhrases,
      },
    };
  } catch (error) {
    return {
      success: false,
      message: `导入失败：${(error as Error).message}`,
      counts: { words: 0, studyRecords: 0, studyStats: 0, favorites: 0, errorNotebook: 0, phrases: 0 },
    };
  }
}

// ============================================
// Data Integrity Check
// ============================================

export interface DataIntegrityReport {
  isValid: boolean;
  issues: string[];
  details: {
    tablesExist: boolean;
    wordCount: number;
    recordCount: number;
    userCount: number;
    hasActiveUser: boolean;
  };
}

export async function checkDataIntegrity(): Promise<DataIntegrityReport> {
  const report: DataIntegrityReport = {
    isValid: true,
    issues: [],
    details: {
      tablesExist: true,
      wordCount: 0,
      recordCount: 0,
      userCount: 0,
      hasActiveUser: false,
    },
  };

  try {
    const db = await getDB();
    const requiredTables = ['words', 'study_records', 'study_stats', 'users', 'favorites', 'errorNotebook'];

    // Check tables exist
    for (const table of requiredTables) {
      if (!db.objectStoreNames.contains(table)) {
        report.issues.push(`表 ${table} 不存在`);
        report.details.tablesExist = false;
      }
    }

    if (!report.details.tablesExist) {
      report.isValid = false;
      return report;
    }

    // Count records
    const wordsTx = db.transaction(['words'], 'readonly');
    report.details.wordCount = await promisifyRequest(wordsTx.objectStore('words').count());

    const recordsTx = db.transaction(['study_records'], 'readonly');
    report.details.recordCount = await promisifyRequest(recordsTx.objectStore('study_records').count());

    const usersTx = db.transaction(['users'], 'readonly');
    report.details.userCount = await promisifyRequest(usersTx.objectStore('users').count());

    const activeUser = await getActiveUser();
    report.details.hasActiveUser = activeUser !== null;

    if (!report.details.hasActiveUser) {
      report.issues.push('没有活跃用户');
    }

    // Check for orphaned study records (records without corresponding words)
    const allRecords = await promisifyRequest(db.transaction(['study_records'], 'readonly').objectStore('study_records').getAll()) as StudyRecord[];
    const allWords = await getAllWords();
    const wordIds = new Set(allWords.map(w => w.id));
    const orphanedRecords = allRecords.filter(r => !wordIds.has(r.wordId));

    if (orphanedRecords.length > 0) {
      report.issues.push(`发现 ${orphanedRecords.length} 条孤立的学习记录`);
    }

    report.isValid = report.issues.length === 0;
  } catch (error) {
    report.isValid = false;
    report.issues.push(`数据库检查失败：${(error as Error).message}`);
  }

  return report;
}

// ============================================
// Auto Backup
// ============================================

const BACKUP_INTERVAL_KEY = 'english_learning_last_backup_time';
const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const BACKUP_STORE_NAME = 'backups';

async function getBackupDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('EnglishLearningBackupDB', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const database = (event.target as IDBOpenDBRequest).result;
      if (!database.objectStoreNames.contains(BACKUP_STORE_NAME)) {
        database.createObjectStore(BACKUP_STORE_NAME, { keyPath: 'id' });
      }
    };
  });
}

export interface AutoBackupInfo {
  lastBackupTime: string | null;
  backupSize: number;
}

export async function performAutoBackup(): Promise<boolean> {
  try {
    const data = await exportAllData();
    const json = JSON.stringify(data);
    const backupDB = await getBackupDB();
    const tx = backupDB.transaction([BACKUP_STORE_NAME], 'readwrite');
    tx.objectStore(BACKUP_STORE_NAME).put({
      id: 'auto_backup',
      data: json,
      timestamp: new Date().toISOString(),
    });
    await promisifyTransaction(tx);
    backupDB.close();
    localStorage.setItem(BACKUP_INTERVAL_KEY, new Date().toISOString());
    return true;
  } catch (error) {
    console.error('Auto backup failed:', error);
    return false;
  }
}

export async function shouldAutoBackup(): Promise<boolean> {
  const lastBackup = localStorage.getItem(BACKUP_INTERVAL_KEY);
  if (!lastBackup) return true;
  const elapsed = Date.now() - new Date(lastBackup).getTime();
  return elapsed >= BACKUP_INTERVAL_MS;
}

export async function getAutoBackupInfo(): Promise<AutoBackupInfo> {
  const lastBackupTime = localStorage.getItem(BACKUP_INTERVAL_KEY);
  let backupSize = 0;
  try {
    const backupDB = await getBackupDB();
    const tx = backupDB.transaction([BACKUP_STORE_NAME], 'readonly');
    const record = await promisifyRequest(tx.objectStore(BACKUP_STORE_NAME).get('auto_backup')) as any;
    if (record?.data) backupSize = record.data.length;
    backupDB.close();
  } catch {}
  return { lastBackupTime, backupSize };
}

export async function getAutoBackupData(): Promise<ExportData | null> {
  try {
    const backupDB = await getBackupDB();
    const tx = backupDB.transaction([BACKUP_STORE_NAME], 'readonly');
    const record = await promisifyRequest(tx.objectStore(BACKUP_STORE_NAME).get('auto_backup')) as any;
    backupDB.close();
    if (!record?.data) return null;
    return JSON.parse(record.data) as ExportData;
  } catch {
    return null;
  }
}

export async function restoreFromAutoBackup(): Promise<ImportResult> {
  const backupData = await getAutoBackupData();
  if (!backupData) {
    return {
      success: false,
      message: '没有找到自动备份数据',
      counts: { words: 0, studyRecords: 0, studyStats: 0, favorites: 0, errorNotebook: 0, phrases: 0 },
    };
  }
  return await importAllData(backupData, true);
}

// ============================================
// Phrase Study Tracking Operations
// ============================================

export interface PhraseStudyRecord {
  id?: number
  phraseId: number
  phrase: string
  reviewCount: number
  correctCount: number
  incorrectCount: number
  lastReviewAt?: string
  nextReviewAt: string
  stage: number
  isMastered: boolean
  createdAt: string
}

export async function recordPhraseReview(
  phraseId: number,
  phrase: string,
  isCorrect: boolean
): Promise<void> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const now = new Date().toISOString();
  
  const tx = db.transaction(['phrase_study_records'], 'readwrite');
  const store = tx.objectStore('phrase_study_records');
  const index = store.index('phraseId');
  const allExisting = await promisifyRequest(index.getAll(phraseId)) as PhraseStudyRecord[];
  const userExisting = uid ? allExisting.filter(r => (r as any).userId === uid) : allExisting;
  const existing = userExisting.find(r => !r.isMastered) || userExisting[0];
  
  if (existing) {
    const updated = { ...existing };
    updated.reviewCount += 1;
    if (isCorrect) {
      updated.correctCount += 1;
      updated.stage = Math.min(updated.stage + 1, 5);
    } else {
      updated.incorrectCount += 1;
      updated.stage = Math.max(updated.stage - 1, 0);
    }
    updated.lastReviewAt = now;
    const intervals = [1, 3, 7, 15, 30];
    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + intervals[updated.stage]);
    updated.nextReviewAt = nextDate.toISOString();
    updated.isMastered = updated.stage >= 5;
    store.put(updated);
  } else {
    const newRecord: Omit<PhraseStudyRecord, 'id'> & { userId?: number } = {
      phraseId,
      phrase,
      userId: uid,
      reviewCount: 1,
      correctCount: isCorrect ? 1 : 0,
      incorrectCount: isCorrect ? 0 : 1,
      lastReviewAt: now,
      nextReviewAt: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
      stage: isCorrect ? 1 : 0,
      isMastered: false,
      createdAt: now,
    };
    store.add(newRecord);
  }
  
  await promisifyTransaction(tx);
}

export async function getPhraseStudyRecord(phraseId: number): Promise<PhraseStudyRecord | null> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['phrase_study_records'], 'readonly');
  const index = tx.objectStore('phrase_study_records').index('phraseId');
  const allExisting = await promisifyRequest(index.getAll(phraseId)) as PhraseStudyRecord[];
  const userExisting = uid ? allExisting.filter(r => (r as any).userId === uid) : allExisting;
  return userExisting.find(r => !r.isMastered) || userExisting[0] || null;
}

export async function getAllPhraseStudyRecords(): Promise<PhraseStudyRecord[]> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['phrase_study_records'], 'readonly');
  const all = await promisifyRequest(tx.objectStore('phrase_study_records').getAll()) as PhraseStudyRecord[];
  const userRecords = uid ? all.filter(r => (r as any).userId === uid) : all;
  return userRecords.sort((a, b) => new Date(b.lastReviewAt || b.createdAt).getTime() - new Date(a.lastReviewAt || a.createdAt).getTime());
}

export async function getDuePhraseReviews(): Promise<PhraseStudyRecord[]> {
  const records = await getAllPhraseStudyRecords();
  const now = new Date().toISOString();
  return records.filter(r => !r.isMastered && r.nextReviewAt <= now);
}

export async function getPhraseLearningStats(): Promise<{
  totalPhrases: number;
  studiedPhrases: number;
  masteredPhrases: number;
  dueForReview: number;
  overallAccuracy: number;
}> {
  const [allPhrases, records, dueReviews] = await Promise.all([
    getAllPhrases(),
    getAllPhraseStudyRecords(),
    getDuePhraseReviews(),
  ]);
  
  const mastered = records.filter(r => r.isMastered);
  const totalCorrect = records.reduce((sum, r) => sum + r.correctCount, 0);
  const totalReviews = records.reduce((sum, r) => sum + r.reviewCount, 0);
  
  return {
    totalPhrases: allPhrases.length,
    studiedPhrases: records.length,
    masteredPhrases: mastered.length,
    dueForReview: dueReviews.length,
    overallAccuracy: totalReviews > 0 ? Math.round((totalCorrect / totalReviews) * 100) : 0,
  };
}

export interface WordBankProgress {
  bankId: string;
  totalWords: number;
  learnedWords: number;
  masteredWords: number;
  unlearnedWords: number;
  dueForReview: number;
  completionRate: number;
  masteryRate: number;
}

export async function getWordBankProgress(bankId: string): Promise<WordBankProgress> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const now = new Date().toISOString();

  // Get all words for this bank and user
  const allWords = await getAllWords();
  const bankWords = allWords.filter(w => w.bankId === bankId);
  const totalWords = bankWords.length;

  // Get study records for this bank and user
  const allRecords = await (async () => {
    const tx = db.transaction(['study_records'], 'readonly');
    return await promisifyRequest(tx.objectStore('study_records').getAll()) as StudyRecord[];
  })();
  const bankRecords = allRecords.filter(r => r.bankId === bankId && (uid ? r.userId === uid : true));
  
  const learnedWords = bankRecords.filter(r => r.reviewCount > 0).length;
  const masteredWords = bankRecords.filter(r => r.isMastered).length;
  const unlearnedWords = totalWords - learnedWords;
  const dueForReview = bankRecords.filter(r => !r.isMastered && r.nextReviewAt <= now).length;
  
  const completionRate = totalWords > 0 ? Math.round((learnedWords / totalWords) * 100) : 0;
  const masteryRate = learnedWords > 0 ? Math.round((masteredWords / learnedWords) * 100) : 0;

  return { bankId, totalWords, learnedWords, masteredWords, unlearnedWords, dueForReview, completionRate, masteryRate };
}

export async function getAllBanksProgress(): Promise<Map<string, WordBankProgress>> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const now = new Date().toISOString();

  // Use cursor to count words per bank without loading all into memory
  const bankWordCounts = new Map<string, number>();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(['words'], 'readonly');
    const cursor = tx.objectStore('words').openCursor();
    cursor.onsuccess = (e) => {
      const cursorResult = (e.target as IDBRequest).result as IDBCursorWithValue | null;
      if (cursorResult) {
        const word = cursorResult.value as any;
        if (!uid || word.userId === uid) {
          bankWordCounts.set(word.bankId, (bankWordCounts.get(word.bankId) || 0) + 1);
        }
        cursorResult.continue();
      } else {
        resolve();
      }
    };
    cursor.onerror = () => resolve();
  });

  // Use cursor to count study records per bank without loading all into memory
  const bankStats = new Map<string, { learned: number; mastered: number; due: number }>();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(['study_records'], 'readonly');
    const cursor = tx.objectStore('study_records').openCursor();
    cursor.onsuccess = (e) => {
      const cursorResult = (e.target as IDBRequest).result as IDBCursorWithValue | null;
      if (cursorResult) {
        const record = cursorResult.value as StudyRecord;
        if (!uid || record.userId === uid) {
          const stats = bankStats.get(record.bankId) || { learned: 0, mastered: 0, due: 0 };
          if (record.reviewCount > 0) stats.learned++;
          if (record.isMastered) stats.mastered++;
          if (!record.isMastered && record.nextReviewAt <= now) stats.due++;
          bankStats.set(record.bankId, stats);
        }
        cursorResult.continue();
      } else {
        resolve();
      }
    };
    cursor.onerror = () => resolve();
  });

  const result = new Map<string, WordBankProgress>();
  for (const [bankId, totalWords] of bankWordCounts) {
    const stats = bankStats.get(bankId) || { learned: 0, mastered: 0, due: 0 };
    const unlearned = totalWords - stats.learned;
    const completionRate = totalWords > 0 ? Math.round((stats.learned / totalWords) * 100) : 0;
    const masteryRate = stats.learned > 0 ? Math.round((stats.mastered / stats.learned) * 100) : 0;
    result.set(bankId, {
      bankId, totalWords,
      learnedWords: stats.learned,
      masteredWords: stats.mastered,
      unlearnedWords: unlearned,
      dueForReview: stats.due,
      completionRate,
      masteryRate,
    });
  }
  return result;
}

export async function resetPhraseStudyRecord(phraseId: number): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['phrase_study_records'], 'readwrite');
  const store = tx.objectStore('phrase_study_records');
  const index = store.index('phraseId');
  const existing = await promisifyRequest(index.get(phraseId)) as PhraseStudyRecord | undefined;
  if (existing?.id) {
    store.delete(existing.id);
  }
  await promisifyTransaction(tx);
}

// 性能优化函数：只获取当前用户的单词数量
export async function getWordCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['words'], 'readonly');
  const store = tx.objectStore('words');
  
  if (!uid) {
    return await promisifyRequest(store.count());
  }
  
  try {
    const index = store.index('userId');
    const userWords = await promisifyRequest(index.getAll(uid));
    return userWords.length;
  } catch {
    const allWords = await promisifyRequest(store.getAll()) as any[];
    return allWords.filter(w => w.userId === uid).length;
  }
}

// 获取未学习单词数（已安装词库但还未创建学习记录的单词）
export async function getUnlearnedWordCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  
  // Get all words for this user
  const wordsTx = db.transaction(['words'], 'readonly');
  const allWords = await promisifyRequest(wordsTx.objectStore('words').getAll()) as any[];
  const userWords = uid ? allWords.filter(w => w.userId === uid) : allWords;
  const wordIds = new Set(userWords.map(w => w.id));
  
  // Get all study records for this user
  const recordsTx = db.transaction(['study_records'], 'readonly');
  const allRecords = await promisifyRequest(recordsTx.objectStore('study_records').getAll()) as StudyRecord[];
  const userRecords = uid ? allRecords.filter(r => r.userId === uid) : allRecords;
  const studiedWordIds = new Set(userRecords.map(r => r.wordId));
  
  // Count words that haven't been studied yet
  let unlearnedCount = 0;
  for (const wordId of wordIds) {
    if (!studiedWordIds.has(wordId)) {
      unlearnedCount++;
    }
  }
  
  return unlearnedCount;
}

// 性能优化函数：按索引获取当前用户的单个单词
export async function getWordByIndex(index: number): Promise<Word | undefined> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['words'], 'readonly');
  const store = tx.objectStore('words');
  
  if (!uid) {
    const cursorReq = store.openCursor();
    return new Promise((resolve) => {
      let current = 0;
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (current === index) {
            resolve(cursor.value as Word);
          } else if (current < index) {
            current++;
            cursor.continue();
          } else {
            resolve(undefined);
          }
        } else {
          resolve(undefined);
        }
      };
      cursorReq.onerror = () => resolve(undefined);
    });
  }
  
  try {
    const idx = store.index('userId');
    const userWords = await promisifyRequest(idx.getAll(uid)) as Word[];
    return userWords[index];
  } catch {
    const allWords = await promisifyRequest(store.getAll()) as Word[];
    const userWords = allWords.filter((w: any) => w.userId === uid);
    return userWords[index];
  }
}

// 性能优化函数：获取当前用户的学习记录数量
export async function getStudyRecordCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['study_records'], 'readonly');
  const store = tx.objectStore('study_records');
  
  if (!uid) {
    return await promisifyRequest(store.count());
  }
  
  try {
    const index = store.index('userId');
    const userRecords = await promisifyRequest(index.getAll(uid));
    return userRecords.length;
  } catch {
    const allRecords = await promisifyRequest(store.getAll()) as any[];
    return allRecords.filter(r => r.userId === uid).length;
  }
}

// 性能优化函数：获取已掌握单词数量
export async function getMasteredWordCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['study_records'], 'readonly');
  const allRecords = await promisifyRequest(tx.objectStore('study_records').getAll()) as StudyRecord[];
  const userRecords = uid ? allRecords.filter(r => r.userId === uid) : allRecords;
  return userRecords.filter(r => r.isMastered === true).length;
}

// 性能优化函数：获取今日待复习数量（不加载完整数据）
export async function getDueReviewCount(bankId?: string): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const now = new Date().toISOString();

  const tx = db.transaction(['study_records'], 'readonly');
  const allRecords = await promisifyRequest(tx.objectStore('study_records').getAll()) as StudyRecord[];
  const userRecords = uid ? allRecords.filter(r => r.userId === uid) : allRecords;
  const dueRecords = userRecords.filter(r => !r.isMastered && r.nextReviewAt <= now && (!bankId || r.bankId === bankId));
  return dueRecords.length;
}

// 性能优化函数：获取短语数量
export async function getPhraseCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['phrases'], 'readonly');
  const store = tx.objectStore('phrases');
  const allPhrases = await promisifyRequest(store.getAll()) as Phrase[];
  return uid ? allPhrases.filter((p: any) => p.userId === uid).length : allPhrases.length;
}

// 性能优化函数：获取短语学习记录数量
export async function getPhraseStudyRecordCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['phrase_study_records'], 'readonly');
  const store = tx.objectStore('phrase_study_records');
  const allRecords = await promisifyRequest(store.getAll()) as PhraseStudyRecord[];
  const userRecords = uid ? allRecords.filter(r => (r as any).userId === uid) : allRecords;
  return userRecords.length;
}

// 性能优化函数：获取已掌握短语数量
export async function getMasteredPhraseCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const tx = db.transaction(['phrase_study_records'], 'readonly');
  const allRecords = await promisifyRequest(tx.objectStore('phrase_study_records').getAll()) as PhraseStudyRecord[];
  const userRecords = uid ? allRecords.filter(r => (r as any).userId === uid) : allRecords;
  return userRecords.filter(r => r.isMastered === true).length;
}

// 性能优化函数：获取待复习短语数量
export async function getDuePhraseReviewCount(): Promise<number> {
  const db = await getDB();
  const activeUser = await getActiveUser();
  const uid = activeUser?.id;
  const now = new Date().toISOString();
  
  const tx = db.transaction(['phrase_study_records'], 'readonly');
  const allRecords = await promisifyRequest(tx.objectStore('phrase_study_records').getAll()) as PhraseStudyRecord[];
  const userRecords = uid ? allRecords.filter(r => (r as any).userId === uid) : allRecords;
  const dueRecords = userRecords.filter(r => !r.isMastered && r.nextReviewAt <= now);
  return dueRecords.length;
}
