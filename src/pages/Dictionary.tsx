import { useState, useEffect, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Search, BookOpen, Globe, Volume2, Plus, AlertCircle, Check, Languages, Star } from 'lucide-react';
import { lookupWord, getSuggestionsForMisspelling, addWordToLearning, playWordAudio } from '@/services/dictionary';
import { searchVocabulary, getAutocompleteSuggestions } from '@/services/unifiedSearch';
import type { Word } from '@/types';

interface Suggestion {
  word: string;
  definition: string;
  bankId: string;
  phonetic: string;
}

interface SpellingSuggestion {
  word: string;
  definition: string;
  distance: number;
}

// 检测是否为中文字符
function isChineseQuery(query: string): boolean {
  return /[\u4e00-\u9fa5]/.test(query);
}

export function Dictionary() {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    word: string;
    localResult: Partial<Word> | null;
    externalResult: any | null;
    isChineseSearch: boolean;
    chineseMatches: Word[];
  } | null>(null);
  const [spellingSuggestions, setSpellingSuggestions] = useState<SpellingSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isAdded, setIsAdded] = useState(false);
  const [error, setError] = useState('');
  const searchTimeoutRef = useRef<NodeJS.Timeout>();
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 自动补全：从统一词汇集合获取建议
  useEffect(() => {
    if (!query || query.length < 1) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await getAutocompleteSuggestions(query, 12);
        setSuggestions(results);
        setShowSuggestions(results.length > 0);
      } catch {
        setSuggestions([]);
      }
    }, 150); // 降低延迟提高响应速度

    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [query]);

  const handleSearch = async (word?: string) => {
    const searchWord = word || query.trim();
    if (!searchWord) return;

    setQuery(searchWord);
    setShowSuggestions(false);
    setIsLoading(true);
    setError('');
    setSearchResult(null);
    setSpellingSuggestions([]);
    setIsAdded(false);

    const chineseQuery = isChineseQuery(searchWord);

    try {
      if (chineseQuery) {
        // 中文检索英文：从统一词汇集合中搜索中文翻译
        const results = await searchVocabulary(searchWord, {
          limit: 20,
          searchChinese: true,
        });
        
        setSearchResult({
          word: searchWord,
          localResult: null,
          externalResult: null,
          isChineseSearch: true,
          chineseMatches: results,
        });
      } else {
        // 英文检索：先本地后外部API
        const result = await lookupWord(searchWord);
        setSearchResult({
          word: result.word,
          localResult: result.localResult,
          externalResult: result.externalResult,
          isChineseSearch: false,
          chineseMatches: [],
        });

        // 如果没找到，提供拼写建议
        if (!result.localResult && !result.externalResult) {
          const spellingResults = await getSuggestionsForMisspelling(searchWord);
          setSpellingSuggestions(spellingResults);
          setError(`未找到 "${searchWord}"，请检查拼写`);
        }
      }
    } catch (err) {
      console.error('Search error:', err);
      if (!isChineseQuery(searchWord)) {
        const spellingResults = await getSuggestionsForMisspelling(searchWord);
        setSpellingSuggestions(spellingResults);
      }
      setError('查询出错，请检查网络连接');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddToLearning = async () => {
    if (!searchResult?.word) return;
    setIsAdding(true);
    try {
      const result = await addWordToLearning(searchResult.word);
      if (result.success) {
        setIsAdded(true);
      } else {
        setError(result.message);
      }
    } catch (err) {
      setError('添加失败');
    } finally {
      setIsAdding(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSearch();
  };

  // 渲染音标（统一使用//包裹）
  const renderPhonetic = (phonetic: string | undefined): string => {
    if (!phonetic) return '';
    const cleaned = phonetic.replace(/[\/]/g, '');
    return `/${cleaned}/`;
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h2 className="heading-display mb-4">在线词典</h2>

      {/* Search Input with Autocomplete */}
      <Card className="mb-4">
        <CardContent className="p-4">
          <div className="relative">
            <div className="flex gap-2">
              <div className="flex-1 relative">
                <div className="relative">
                  <input
                    ref={inputRef}
                    type="text"
                    className="w-full px-4 py-2.5 rounded-lg border border-border bg-white focus:outline-none focus:ring-2 focus:ring-accent-primary focus:border-transparent pr-10"
                    placeholder="输入英文或中文搜索..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                  {query && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      {isChineseQuery(query) ? (
                        <Languages className="w-4 h-4 text-accent-primary" />
                      ) : (
                        <BookOpen className="w-4 h-4 text-text-tertiary" />
                      )}
                    </div>
                  )}
                </div>
                {showSuggestions && suggestions.length > 0 && (
                  <div
                    ref={suggestionsRef}
                    className="absolute z-50 w-full mt-1 bg-white border border-border rounded-lg shadow-lg max-h-60 overflow-y-auto"
                  >
                    {suggestions.map((s, i) => (
                      <button
                        key={i}
                        className="w-full px-4 py-2.5 text-left hover:bg-bg-secondary flex items-start justify-between border-b border-border last:border-b-0"
                        onClick={() => {
                          setQuery(s.word);
                          handleSearch(s.word);
                        }}
                      >
                        <div className="flex flex-col">
                          <span className="font-medium text-text-primary">{s.word}</span>
                          <span className="text-xs text-text-tertiary">{s.definition}</span>
                        </div>
                        <span className="text-xs px-2 py-0.5 bg-bg-secondary rounded text-text-tertiary">{s.bankId}</span>
                      </button>
                    ))}
                  </div>
                )}
                {query && showSuggestions && suggestions.length === 0 && (
                  <div className="absolute z-50 w-full mt-1 bg-white border border-border rounded-lg shadow-lg p-4 text-center">
                    <p className="text-sm text-text-tertiary">
                      {isChineseQuery(query)
                        ? `未找到包含 "${query}" 的词汇`
                        : `本地词库中没有找到 "${query}" 的匹配项`
                      }
                    </p>
                    <p className="text-xs text-text-tertiary mt-1">
                      按 Enter 键搜索外部词典
                    </p>
                  </div>
                )}
              </div>
              <Button onClick={() => handleSearch()} isLoading={isLoading} disabled={isLoading}>
                <Search className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error Message */}
      {error && (
        <Card className="mb-4 border-amber-200 bg-amber-50">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm text-amber-800">{error}</p>
                {spellingSuggestions.length > 0 && (
                  <div className="mt-2">
                    <p className="text-xs text-amber-700 mb-1">您是不是要找：</p>
                    <div className="flex flex-wrap gap-2">
                      {spellingSuggestions.map((s, i) => (
                        <button
                          key={i}
                          className="px-3 py-1 bg-amber-100 text-amber-800 rounded-full text-sm hover:bg-amber-200"
                          onClick={() => handleSearch(s.word)}
                        >
                          {s.word}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Chinese Search Results */}
      {searchResult?.isChineseSearch && (
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-border">
              <Languages className="w-5 h-5 text-accent-primary" />
              <h3 className="heading-title">中文检索结果</h3>
              <span className="text-sm text-text-tertiary">
                找到 {searchResult.chineseMatches.length} 个相关词汇
              </span>
            </div>

            {searchResult.chineseMatches.length === 0 ? (
              <div className="text-center py-8 text-text-tertiary">
                <Languages className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>未找到包含 "{searchResult.word}" 的词汇</p>
                <p className="text-sm mt-1">请尝试其他关键词</p>
              </div>
            ) : (
              <div className="space-y-3">
                {searchResult.chineseMatches.slice(0, 15).map((w: Word, i: number) => (
                  <div
                    key={i}
                    className="flex items-start justify-between p-3 bg-bg-secondary rounded-lg hover:bg-bg-tertiary transition-colors cursor-pointer"
                    onClick={() => {
                      setQuery(w.word);
                      handleSearch(w.word);
                    }}
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-text-primary">{w.word}</span>
                        {w.phonetic && (
                          <span className="text-sm text-text-tertiary">
                            {renderPhonetic(w.phonetic)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-text-secondary mt-1">
                        {(w as any).translations?.zh || w.definition}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 ml-3">
                      <span className="text-xs px-2 py-0.5 bg-accent-light rounded text-accent-primary">
                        {w.bankId}
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          playWordAudio((w as any).audioUrl, w.word);
                        }}
                      >
                        <Volume2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                ))}
                {searchResult.chineseMatches.length > 15 && (
                  <p className="text-center text-sm text-text-tertiary pt-2">
                    还有 {searchResult.chineseMatches.length - 15} 个结果...
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* English Search Results */}
      {searchResult && !searchResult.isChineseSearch && (
        <Card>
          <CardContent className="p-5">
            <div className="flex items-start justify-between mb-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="heading-title text-2xl">{searchResult.word}</h3>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => playWordAudio(searchResult.localResult?.audioUrl, searchResult.word)}
                  >
                    <Volume2 className="w-4 h-4" />
                  </Button>
                </div>
                <p className="text-sm text-text-tertiary">
                  {searchResult.localResult?.phonetic || searchResult.externalResult?.phonetics?.[0]?.text || ''
                    ? `/${(searchResult.localResult?.phonetic || searchResult.externalResult?.phonetics?.[0]?.text || '').replace(/[\/]/g, '')}/`
                    : ''}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleAddToLearning}
                  isLoading={isAdding}
                  disabled={isAdded}
                  variant={isAdded ? 'secondary' : 'primary'}
                >
                  {isAdded ? <Check className="w-4 h-4 mr-1" /> : <Plus className="w-4 h-4 mr-1" />}
                  {isAdded ? '已添加' : '加入学习'}
                </Button>
                <Button
                  onClick={() => {
                    // TODO: 添加到生词本/收藏
                    playWordAudio(searchResult.localResult?.audioUrl, searchResult.word);
                  }}
                  variant="secondary"
                  size="sm"
                >
                  <Star className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Definitions - Full multi-meaning, multi-part-of-speech display */}
            {searchResult.localResult && (
              <div className="mb-4">
                {/* Show rich definitions if available */}
                {(searchResult.localResult as any).definitions && (searchResult.localResult as any).definitions.length > 0 ? (
                  <div>
                    <p className="text-xs text-text-tertiary mb-2 font-medium">释义</p>
                    <div className="space-y-3">
                      {(() => {
                        const defs = (searchResult.localResult as any).definitions as Array<{ cn: string; en: string; pos?: string }>;
                        // Group by part of speech
                        const grouped = new Map<string, Array<{ cn: string; en: string }>>();
                        for (const d of defs) {
                          const pos = d.pos || '其他';
                          if (!grouped.has(pos)) grouped.set(pos, []);
                          grouped.get(pos)!.push({ cn: d.cn, en: d.en });
                        }
                        return Array.from(grouped.entries()).map(([pos, items], gi: number) => (
                          <div key={gi}>
                            <div className="flex items-center gap-2 mb-1.5">
                              <span className="px-2 py-0.5 bg-accent-light text-accent-primary text-xs font-semibold rounded-full">{pos}</span>
                              <div className="flex-1 h-px bg-border" />
                            </div>
                            <ul className="space-y-1 ml-1">
                              {items.map((item: any, j: number) => (
                                <li key={j} className="flex items-start gap-2 text-sm">
                                  <span className="text-text-tertiary mt-1.5 shrink-0">{items.length > 1 ? `${j + 1}.` : '•'}</span>
                                  <span className="text-text-primary">{item.cn}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                ) : searchResult.localResult.translations?.zh ? (
                  <div>
                    <p className="text-xs text-text-tertiary mb-1 font-medium">中文释义</p>
                    <p className="text-base text-text-primary">
                      {searchResult.localResult.translations.zh}
                    </p>
                  </div>
                ) : (searchResult.localResult as any).translation ? (
                  <div>
                    <p className="text-xs text-text-tertiary mb-1 font-medium">中文释义</p>
                    <p className="text-base text-text-primary">
                      {(searchResult.localResult as any).translation}
                    </p>
                  </div>
                ) : null}
              </div>
            )}

            {/* Examples */}
            {searchResult.localResult?.examples && searchResult.localResult.examples.length > 0 && (
              <div className="mb-4">
                <p className="text-xs text-text-tertiary mb-2">例句</p>
                <div className="space-y-2">
                  {searchResult.localResult.examples.map((ex: any, i: number) => (
                    <div key={i} className="text-sm border-l-2 border-accent-light pl-3">
                      <p className="text-text-secondary">{typeof ex === 'string' ? ex : ex.en || ex}</p>
                      {typeof ex === 'object' && ex.zh && (
                        <p className="text-text-tertiary text-xs mt-0.5">{ex.zh}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Definitions (Chinese first if available, then English) */}
            {(searchResult.localResult?.translations?.zh || (searchResult.localResult as any)?.translation || searchResult.externalResult) && (
              <div>
                <p className="text-xs text-text-tertiary mb-2">
                  {(searchResult.localResult?.translations?.zh || (searchResult.localResult as any)?.translation) ? '中文释义' : 'English Definition'}
                </p>
                {searchResult.localResult?.translations?.zh && (
                  <p className="text-sm text-text-primary mb-3">{(searchResult.localResult as any).translations.zh}</p>
                )}
                {(searchResult.localResult as any)?.translation && !searchResult.localResult?.translations?.zh && (
                  <p className="text-sm text-text-primary mb-3">{(searchResult.localResult as any).translation}</p>
                )}
                {/* Only show external English definitions if NO local Chinese translation exists */}
                {searchResult.externalResult && !(searchResult.localResult?.translations?.zh || (searchResult.localResult as any)?.translation) && (
                  <div className="space-y-3">
                    {searchResult.externalResult.meanings?.map((m: any, i: number) => (
                    <div key={i}>
                      <p className="text-sm font-medium text-text-secondary">{m.partOfSpeech}</p>
                      <ul className="text-sm text-text-tertiary mt-1 space-y-1">
                        {m.definitions?.slice(0, 3).map((d: any, j: number) => (
                <li key={j} className="flex items-start gap-1.5">
                  <span className="text-text-tertiary mt-1">•</span>
                  <span>{typeof d.definition === 'string' ? d.definition : String(d.definition || '')}</span>
                </li>
              ))}
                      </ul>
                      {m.definitions?.[0]?.example && (
                        <p className="text-xs text-accent-primary mt-1 italic">
                          "{m.definitions[0].example}"
                        </p>
                      )}
                    </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Synonyms */}
            {searchResult.localResult?.synonyms && searchResult.localResult.synonyms.length > 0 && (
              <div className="mt-4">
                <p className="text-xs text-text-tertiary mb-2">同义词</p>
                <div className="flex flex-wrap gap-2">
                  {searchResult.localResult.synonyms.map((s: any, i: number) => (
                    <span key={i} className="px-2 py-1 bg-bg-secondary rounded text-sm text-text-secondary">
                      {typeof s === 'string' ? s : s.en || s.word}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Source Badge */}
            <div className="mt-4 pt-3 border-t border-border flex items-center gap-2">
              {searchResult.localResult ? (
                <>
                  <BookOpen className="w-3 h-3 text-blue-500" />
                  <span className="text-xs text-text-tertiary">来自本地词库</span>
                  {searchResult.localResult.bankId && (
                    <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-600 rounded-full">
                      {searchResult.localResult.bankId}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <Globe className="w-3 h-3 text-text-tertiary" />
                  <span className="text-xs text-text-tertiary">English Dictionary API</span>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty State */}
      {!searchResult && !isLoading && !error && (
        <div className="text-center py-12">
          <BookOpen className="w-12 h-12 text-text-tertiary mx-auto mb-3" />
          <h3 className="heading-title text-lg mb-1">在线词典</h3>
          <p className="text-sm text-text-secondary">
            输入英文或中文查询释义，支持自动补全和拼写纠错
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              className="text-sm text-accent-primary hover:underline"
              onClick={() => handleSearch('hello')}
            >
              试试 "hello"
            </button>
            <button
              className="text-sm text-accent-primary hover:underline"
              onClick={() => handleSearch('世界')}
            >
              "世界"
            </button>
            <button
              className="text-sm text-accent-primary hover:underline"
              onClick={() => handleSearch('学习')}
            >
              "学习"
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
