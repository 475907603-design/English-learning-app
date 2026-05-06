import type { Word } from '@/types'

// Simple format interface (business, travel, gre, academic)
interface RawVocabItem {
  word: string
  phonetic: string
  definition: string
  pos: string
  translations: { zh: string }
  examples: string[] | Array<{ en: string; zh: string }>
  synonyms?: string[] | Array<{ en: string; zh: string }>
  wordFamily?: string[]
  collocations?: string[]
  tags: string[]
  examSentences?: Array<{
    text: string
    translation?: string
    year?: string
    type?: string
    paper?: string
  }>
  memoryTip?: string
  phrases?: Array<{ phrase: string; translation: string }>
}

// CET complex format interface (cet4, cet6, ielts, toefl)
interface CETWordItem {
  wordRank: number
  headWord: string
  content: {
    word: {
      wordHead: string
      wordId: string
      content: {
        usphone?: string
        ukphone?: string
        phone?: string
        trans?: Array<{
          tranCn: string
          pos: string
          descCn?: string
          descOther?: string
          tranOther?: string
        }>
        syno?: {
          synos: Array<{
            pos: string
            tran: string
            hwds: Array<{ w: string }>
          }>
        }
        antos?: {
          anto: Array<{ hwd: string }>
        }
        sentence?: {
          sentences: Array<{
            sContent: string
            sCn?: string
          }>
        }
        realExamSentence?: {
          sentences: Array<{
            sContent: string
            sourceInfo?: {
              paper?: string
              level?: string
              year?: string
              type?: string
            }
          }>
        }
        phrase?: {
          phrases: Array<{
            pContent: string
            pCn?: string
          }>
        }
        relWord?: {
          rels: Array<{
            pos: string
            words: Array<{
              hwd: string
              tran?: string
            }>
          }>
        }
        remMethod?: {
          val: string
          desc: string
        }
        exam?: Array<{
          question: string
          choices?: Array<{ choiceIndex: number; choice: string }>
          answer?: {
            rightIndex: number
            explain: string
          }
        }>
      }
    }
  }
  bookId: string
}

function isExampleWithTranslation(ex: string | { en: string; zh: string }): ex is { en: string; zh: string } {
  return typeof ex === 'object' && 'en' in ex && 'zh' in ex
}

function isSynonymWithTranslation(s: string | { en: string; zh: string }): s is { en: string; zh: string } {
  return typeof s === 'object' && 'en' in s && 'zh' in s
}

function isSimpleFormat(data: any[]): boolean {
  if (data.length === 0) return false
  const first = data[0]
  return 'word' in first && 'definition' in first && 'translations' in first
}

function isCETFormat(data: any[]): boolean {
  if (data.length === 0) return false
  const first = data[0]
  return 'headWord' in first && 'content' in first && 'wordRank' in first
}

// Convert simple format (business, travel, gre, academic)
export function convertVocabItem(raw: RawVocabItem): Word {
  const examples = (raw.examples || []).map(ex => {
    if (isExampleWithTranslation(ex)) {
      return ex.en
    }
    return ex as string
  })

  const exampleTranslations = (raw.examples || []).map(ex => {
    if (isExampleWithTranslation(ex)) {
      return ex.zh
    }
    return ''
  })

  const rawSynonyms = (raw.synonyms || [])
  const synonymWords = rawSynonyms.map(s => {
    if (isSynonymWithTranslation(s)) {
      return s.en
    }
    return s as string
  })
  const synonymTranslations = rawSynonyms.map(s => {
    if (isSynonymWithTranslation(s)) {
      return s.zh
    }
    return ''
  }).filter(Boolean)

  // Handle exam sentences if present
  const examSentences = (raw as any).examSentences || []

  return {
    word: raw.word,
    phonetic: raw.phonetic || '',
    definition: raw.definition || '',
    examples,
    exampleTranslations,
    synonyms: synonymWords.length > 0 ? [{ 
      pos: raw.pos || '', 
      words: synonymWords,
      ...(synonymTranslations.length > 0 ? { translations: synonymTranslations } : {})
    }] : undefined,
    translation: raw.translations?.zh || '',
    partOfSpeech: raw.pos || '',
    wordFamily: raw.wordFamily || [],
    collocations: raw.collocations || [],
    bankId: raw.tags[0] || 'general',
    tags: raw.tags || [],
    difficulty: 3,
    frequency: 3,
    memoryTip: (raw as any).memoryTip || '',
    phrases: (raw as any).phrases || [],
    examSentences,
  }
}

// Convert CET complex format (cet4, cet6, ielts, toefl) - COMPREHENSIVE EXTRACTION
function convertCETWordItem(raw: CETWordItem): Word {
  const content = raw.content?.word?.content || {}
  
  // Extract phonetic - UK and US separately
  const ukPhonetic = content.ukphone || ''
  const usPhonetic = content.usphone || ''
  const phonetic = usPhonetic || ukPhonetic || content.phone || ''
  
  // Extract ALL translations with multiple parts of speech
  const allTrans = content.trans || []
  const definitions = allTrans.map(t => ({
    cn: t.tranCn || '',
    en: t.tranOther || '',
    pos: t.pos || '',
  }))
  
  // Primary definition from first translation
  const firstTrans = allTrans[0]
  const translation = firstTrans?.tranCn || ''
  const partOfSpeech = firstTrans?.pos || ''
  const definition = partOfSpeech && translation 
    ? `${partOfSpeech}. ${translation}`
    : translation
  
  // Extract regular examples
  const sentences = content.sentence?.sentences || []
  const examples = sentences.map(s => s.sContent).filter(Boolean)
  const exampleTranslations = sentences.map(s => s.sCn || '').filter(Boolean)
  
  // Extract EXAM SENTENCES with source info (真题例句)
  const examSentences = (content.realExamSentence?.sentences || []).map(s => ({
    text: s.sContent.replace(/\.\.\./g, '…').replace(/<[^>]*>/g, ''),
    year: s.sourceInfo?.year || '',
    type: s.sourceInfo?.type || '',
    paper: s.sourceInfo?.paper || '',
  }))
  
  // Extract synonyms by part of speech (multiple groups)
  const synos = content.syno?.synos || []
  const allSynonyms = synos.map(s => ({
    pos: s.pos || '',
    words: s.hwds.map(h => h.w).filter(Boolean),
    tran: s.tran || '',
  })).filter(s => s.words.length > 0)
  
  // Extract antonyms
  const antonyms = content.antos?.anto?.map(a => a.hwd).filter(Boolean) || []
  
  // Extract phrases/collocations
  const phrases = content.phrase?.phrases || []
  const collocations = phrases.map(p => p.pContent).filter(Boolean)
  const phraseData = phrases.map(p => ({
    phrase: p.pContent || '',
    translation: p.pCn || '',
  }))
  
  // Extract word family with translations and POS - output as array of objects for rich display
  const relWords = content.relWord?.rels || []
  const richWordFamily = relWords.map(group => ({
    pos: group.pos || '',
    words: group.words.map(w => ({
      word: w.hwd || '',
      translation: w.tran || '',
    })).filter(w => w.word),
  })).filter(g => g.words.length > 0)
  
  // Extract memory tips
  const memoryTip = content.remMethod?.val || ''
  
  return {
    word: raw.headWord,
    phonetic,
    definition,
    definitions: definitions.length > 0 ? definitions : undefined,
    examples,
    exampleTranslations,
    examSentences: examSentences.length > 0 ? examSentences : undefined,
    synonyms: allSynonyms.length > 0 ? allSynonyms : undefined,
    antonyms: antonyms.length > 0 ? antonyms : undefined,
    phrases: phraseData.length > 0 ? phraseData : undefined,
    translation,
    partOfSpeech,
    wordFamily: richWordFamily.length > 0 ? richWordFamily as any : undefined,
    collocations,
    bankId: raw.bookId?.split('_')[0]?.toLowerCase() || 'cet',
    tags: [raw.bookId?.split('_')[0]?.toLowerCase() || 'cet'],
    difficulty: 3,
    frequency: 3,
    memoryTip: memoryTip || undefined,
    ukPhone: ukPhonetic || undefined,
    usPhone: usPhonetic || undefined,
  }
}

export interface VocabBankMeta {
  id: string
  name: string
  description: string
  level: string
  wordCount: number
  category: 'exam' | 'scene'
  tags: string[]
  dataFile: string
}

export const VOCAB_BANKS_META: VocabBankMeta[] = [
  { id: 'cet4', name: 'CET-4 四级词汇', description: '大学英语四级核心词汇（7508词，含真题例句、同义词、反义词、词族、短语搭配、记忆方法）', level: '基础', wordCount: 7508, category: 'exam', tags: ['考试', '大学', '四级'], dataFile: '/vocab-banks/cet4.json' },
  { id: 'cet6', name: 'CET-6 六级词汇', description: '大学英语六级核心词汇（5651词，含真题例句、同义词、反义词、词族、短语搭配、记忆方法）', level: '进阶', wordCount: 5651, category: 'exam', tags: ['考试', '大学', '六级'], dataFile: '/vocab-banks/cet6.json' },
  { id: 'kaoyan', name: '考研词汇', description: '全国硕士研究生入学考试核心词汇（6662词，合并CET-4和CET-6，含真题例句、同义词、短语搭配）', level: '进阶', wordCount: 6662, category: 'exam', tags: ['考试', '考研'], dataFile: '/vocab-banks/kaoyan.json' },
  { id: 'ielts', name: '雅思词汇', description: 'IELTS 考试高频词汇（7002词，含真题例句、同义词、反义词、词族、短语搭配、记忆方法）', level: '进阶', wordCount: 7002, category: 'exam', tags: ['考试', '留学', '雅思'], dataFile: '/vocab-banks/ielts.json' },
  { id: 'toefl', name: '托福词汇', description: 'TOEFL 考试核心词汇（13477词，含真题例句、同义词、反义词、词族、短语搭配、记忆方法）', level: '进阶', wordCount: 13477, category: 'exam', tags: ['考试', '留学', '托福'], dataFile: '/vocab-banks/toefl.json' },
  { id: 'gre', name: 'GRE 词汇', description: 'GRE 考试高频难词（11993词，合并TOEFL和IELTS高级词汇，含真题例句、同义词、反义词、词族）', level: '高级', wordCount: 11993, category: 'exam', tags: ['考试', '留学', 'GRE'], dataFile: '/vocab-banks/gre.json' },
  { id: 'business', name: '商务英语', description: '商务场景高频词汇，涵盖金融、贸易、营销、管理等核心领域', level: '进阶', wordCount: 2282, category: 'scene', tags: ['商务', '职场', '场景'], dataFile: '/vocab-banks/business.json' },
  { id: 'travel', name: '旅游英语', description: '旅行场景实用词汇，涵盖交通、住宿、观光、餐饮等出行必备词汇', level: '基础', wordCount: 2887, category: 'scene', tags: ['旅游', '出行', '场景'], dataFile: '/vocab-banks/travel.json' },
  { id: 'academic', name: '学术英语', description: '学术写作与研究词汇，涵盖论文、实验、分析等学术场景词汇', level: '高级', wordCount: 204, category: 'scene', tags: ['学术', '研究', '场景'], dataFile: '/vocab-banks/academic.json' },
]

export function parseVocabJSON(jsonString: string): Word[] {
  try {
    const data = JSON.parse(jsonString)
    if (!Array.isArray(data) || data.length === 0) {
      console.error('[VocabConverter] Invalid vocab data: not an array or empty')
      return []
    }

    console.log('[VocabConverter] Data sample (first item keys):', Object.keys(data[0]))
    console.log('[VocabConverter] First item:', JSON.stringify(data[0]).substring(0, 300))
    console.log('[VocabConverter] isSimpleFormat:', isSimpleFormat(data))
    console.log('[VocabConverter] isCETFormat:', isCETFormat(data))

    // Detect format and convert accordingly
    if (isSimpleFormat(data)) {
      console.log('[VocabConverter] Detected simple format, converting...')
      return data.map(item => convertVocabItem(item as RawVocabItem))
    } else if (isCETFormat(data)) {
      console.log('[VocabConverter] Detected CET format, converting...')
      return data.map(item => convertCETWordItem(item as CETWordItem))
    } else {
      console.error('[VocabConverter] Unknown vocab format:', Object.keys(data[0]))
      return []
    }
  } catch (error) {
    console.error('[VocabConverter] Error parsing vocab JSON:', error)
    return []
  }
}

export async function fetchAndConvertVocabBank(dataFile: string, bankId: string): Promise<Word[]> {
  const response = await fetch(dataFile)
  if (!response.ok) {
    throw new Error(`Failed to load vocab bank: ${dataFile} (HTTP ${response.status})`)
  }
  const data = await response.json()
  const jsonString = JSON.stringify(data)
  const words = parseVocabJSON(jsonString)
  
  // Assign bankId to all words
  for (const word of words) {
    word.bankId = bankId
  }
  
  return words
}

export async function loadVocabBank(bankId: string): Promise<Word[]> {
  const meta = VOCAB_BANKS_META.find(m => m.id === bankId)
  if (!meta) {
    throw new Error(`Unknown vocab bank: ${bankId}`)
  }
  return fetchAndConvertVocabBank(meta.dataFile, bankId)
}

export async function loadAllVocabBanks(): Promise<Record<string, Word[]>> {
  const banks: Record<string, Word[]> = {}
  for (const bank of VOCAB_BANKS_META) {
    try {
      banks[bank.id] = await loadVocabBank(bank.id)
    } catch (error) {
      console.error(`Failed to load vocab bank ${bank.id}:`, error)
    }
  }
  return banks
}
