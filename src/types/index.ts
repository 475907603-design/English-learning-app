export interface User {
  id?: number
  username: string
  avatar: string
  createdAt: string
  isActive: boolean
}

export interface Word {
  id?: number
  userId?: number
  word: string
  phonetic: string
  ukPhone?: string
  usPhone?: string
  definition: string
  definitions?: Array<{ cn: string; en: string; pos?: string }>
  examples: string[]
  exampleTranslations?: string[]
  examSentences?: Array<{ text: string; year?: string; type?: string; paper?: string }>
  synonyms?: Array<{ pos: string; words: string[]; translations?: string[]; tran?: string }>
  antonyms?: string[]
  phrases?: Array<{ phrase: string; translation: string }>
  audioUrl?: string
  bankId: string
  tags?: string[]
  difficulty?: number
  frequency?: number
  partOfSpeech?: string
  translation?: string
  translations?: { zh?: string }
  wordFamily?: string[] | Array<{ pos: string; words: Array<{ word: string; translation: string }> }>
  collocations?: string[]
  createdAt?: string
  memoryTip?: string
  // 联想学习系统
  etymology?: {
    roots: Array<{ text: string; meaning: string; examples?: string[] }>
    prefixes: Array<{ text: string; meaning: string; examples?: string[] }>
    suffixes: Array<{ text: string; meaning: string; examples?: string[] }>
  }
  mnemonic?: {
    homophone?: string
    story?: string
    image?: string
  }
  sceneAssociation?: string
  similarWords?: Array<{ word: string; difference: string; meaning: string }>
}

export interface StudyRecord {
  id?: number
  userId?: number
  wordId: number
  bankId: string
  stage: number
  nextReviewAt: string
  lastReviewAt?: string
  reviewCount: number
  isMastered: boolean
  createdAt: string
}

export interface ReviewItem {
  id: number
  wordId: number
  word: string
  phonetic: string
  definition: string
  examples: string[]
  stage: number
  nextReviewAt: string
  bankId: string
}

export interface PhraseExample {
  en: string
  zh: string
  context?: string
}

export interface PhraseCollocation {
  pattern: string
  meaning: string
  example: string
}

export interface Phrase {
  id?: number
  userId?: number
  phrase: string
  meaning: string
  literalMeaning?: string
  category: string
  subCategory?: string
  type?: 'phrasal-verb' | 'idiom' | 'collocation' | 'fixed-expression' | 'conversational'
  cefr?: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'
  frequency?: number
  register?: 'informal' | 'neutral' | 'formal'
  scenario?: string
  examples?: PhraseExample[]
  collocations?: PhraseCollocation[]
  tips?: string
  synonyms?: string[]
  antonyms?: string[]
  relatedWords?: string[]
  grammarNote?: string
  commonErrors?: string[]
  origin?: string
  tags?: string[]
  difficulty?: number
  createdAt?: string
}

export interface StudyStats {
  id?: number
  userId?: number
  date: string
  wordsLearned: number
  wordsReviewed: number
  studyMinutes: number
}

export interface Favorite {
  id?: number
  userId?: number
  wordId: number
  bankId: string
  word: string
  createdAt: string
}

export interface ErrorRecord {
  id?: number
  userId?: number
  wordId: number
  bankId: string
  word: string
  correctAnswer: string
  lastUserInput: string
  errorCount: number
  lastErrorAt: string
  createdAt: string
}

export interface VocabularyBank {
  id: string
  name: string
  description: string
  level: string
  wordCount: number
}

export interface DictEntry {
  word: string
  phonetic: string
  phoneticUK?: string
  phoneticUS?: string
  meanings: Array<{
    partOfSpeech: string
    definitions: Array<{ definition: string; example?: string }>
    synonyms?: string[]
    antonyms?: string[]
  }>
  phonetics: Array<{ text: string; audio?: string }>
}

export interface DictionaryResult extends DictEntry {}

export interface StudyPlan {
  startDate: string
  endDate: string
  totalWords: number
  dailyWords: number
  completedDays: number
}

export interface Achievement {
  id: string
  name: string
  nameEn: string
  description: string
  icon: string
  unlocked: boolean
  unlockedAt?: number
}

export interface UserSettings {
  dailyGoal: number
  reviewPerSession: number
  autoPlayPronunciation: boolean
  showTranslation: boolean
  theme: 'light' | 'dark'
  notificationEnabled: boolean
}

export interface DailyStats {
  date: string
  learned: number
  reviewed: number
  correct: number
  incorrect: number
  studyTime: number
}

export interface StudyDay {
  date: string
  count: number
}
