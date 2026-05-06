import { getAllPhrases } from '@/db'
import type { Phrase } from '@/types'

export interface RelatedPhrase {
  phrase: string
  meaning: string
  register?: string
  category?: string
  examples?: Array<{ en: string; zh: string }>
  tips?: string
  scenario?: string
  literalMeaning?: string
}

const cache: { phrases: Phrase[] | null; map: Map<string, RelatedPhrase[]> | null } = {
  phrases: null,
  map: null,
}

export async function getRelatedPhrasesForWord(word: string): Promise<RelatedPhrase[]> {
  if (!cache.phrases) {
    cache.phrases = await getAllPhrases()
    cache.map = buildPhraseMap(cache.phrases)
  }

  const normalizedWord = word.toLowerCase().trim()
  return cache.map?.get(normalizedWord) || []
}

function buildPhraseMap(phrases: Phrase[]): Map<string, RelatedPhrase[]> {
  const map = new Map<string, RelatedPhrase[]>()

  for (const phrase of phrases) {
    const words = extractWords(phrase.phrase)

    for (const w of words) {
      const related: RelatedPhrase = {
        phrase: phrase.phrase,
        meaning: phrase.meaning,
        register: phrase.register,
        category: phrase.category,
        examples: phrase.examples,
        tips: phrase.tips,
        scenario: phrase.scenario,
        literalMeaning: phrase.literalMeaning,
      }

      const existing = map.get(w) || []
      existing.push(related)
      map.set(w, existing)
    }
  }

  return map
}

function extractWords(phrase: string): string[] {
  const words = phrase
    .toLowerCase()
    .replace(/['']/g, '')
    .split(/[^a-z]+/)
    .filter(w => w.length > 1)

  const stopWords = new Set([
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been',
    'to', 'of', 'in', 'on', 'at', 'for', 'with', 'by', 'from',
    'or', 'and', 'but', 'if', 'it', 'its', 'my', 'your', 'his',
    'her', 'our', 'their', 'that', 'this', 'these', 'those',
    'some', 'any', 'no', 'not', 'so', 'up', 'out', 'about',
  ])

  return words.filter(w => !stopWords.has(w))
}

export function clearPhraseCache(): void {
  cache.phrases = null
  cache.map = null
}
