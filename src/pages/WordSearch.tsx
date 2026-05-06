import { useState, useEffect, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Search, Plus, BookOpen, Check, Globe } from 'lucide-react';
import { getSuggestions, addWordToLearning } from '@/services/dictionary';
import { searchVocabulary } from '@/services/unifiedSearch';

interface DefItem {
  cn: string;
  en: string;
  pos?: string;
}

interface Suggestion {
  word: string;
  bankId: string;
  phonetic?: string;
  translation?: string;
  definitions?: DefItem[];
}

// 检测是否为中文字符
function isChineseQuery(query: string): boolean {
  return /[\u4e00-\u9fa5]/.test(query);
}

// 将 definitions 按词性分组
function groupByPos(defs: DefItem[]): Map<string, DefItem[]> {
  const grouped = new Map<string, DefItem[]>();
  for (const d of defs) {
    const pos = d.pos || '其他';
    if (!grouped.has(pos)) grouped.set(pos, []);
    grouped.get(pos)!.push(d);
  }
  return grouped;
}

export function WordSearch() {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [addedWords, setAddedWords] = useState<Set<string>>(new Set());
  const [isChineseSearch, setIsChineseSearch] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    if (!query || query.length < 1) {
      setSuggestions([]);
      setIsChineseSearch(false);
      return;
    }

    const chineseQuery = isChineseQuery(query);
    setIsChineseSearch(chineseQuery);

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        setIsLoading(true);
        
        if (chineseQuery) {
          // 中文搜索：从统一词库搜索
          const results = await searchVocabulary(query, { limit: 30, searchChinese: true });
          const mapped: Suggestion[] = results.map((w: any) => {
            const defs: DefItem[] = w.definitions || [];
            // Generate a summary translation from definitions for list preview
            const topDef = defs[0];
            const summary = topDef ? (topDef.pos ? `[${topDef.pos}] ${topDef.cn}` : topDef.cn) : w.definition || '';
            return {
              word: w.word,
              bankId: w.bankId || '',
              phonetic: w.phonetic,
              translation: w.translations?.zh || summary,
              definitions: defs.length > 0 ? defs : undefined,
            };
          });
          setSuggestions(mapped);
        } else {
          // 英文搜索
          const results = await getSuggestions(query, 30);
          const mapped: Suggestion[] = results.map((r: any) => {
            const defs: DefItem[] = r.definitions || [];
            const topDef = defs[0];
            const summary = topDef ? (topDef.pos ? `[${topDef.pos}] ${topDef.cn}` : topDef.cn) : r.definition || '';
            return {
              word: r.word,
              bankId: r.bankId || '',
              phonetic: r.phonetic,
              translation: r.translations?.zh || summary,
              definitions: defs.length > 0 ? defs : undefined,
            };
          });
          setSuggestions(mapped);
        }
      } catch {
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    }, 300);

    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [query]);

  const handleAddToLearning = async (word: string) => {
    try {
      const result = await addWordToLearning(word);
      if (result.success) {
        setAddedWords(prev => new Set(prev).add(word));
      }
    } catch {}
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h2 className="heading-display mb-4">词汇搜索</h2>

      <Card className="mb-4">
        <CardContent className="p-4">
          <div className="relative">
            <input
              type="text"
              className="w-full px-4 py-2.5 rounded-lg border border-border bg-white focus:outline-none focus:ring-2 focus:ring-accent-primary pr-10"
              placeholder="输入英文或中文搜索..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {isLoading ? (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <div className="w-5 h-5 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : query && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                {isChineseSearch ? (
                  <Globe className="w-4 h-4 text-accent-primary" />
                ) : (
                  <Search className="w-4 h-4 text-text-tertiary" />
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {query && suggestions.length === 0 && !isLoading && (
        <Card className="mb-4">
          <CardContent className="p-6 text-center">
            <BookOpen className="w-10 h-10 text-text-tertiary mx-auto mb-2" />
            <p className="text-text-secondary">未找到匹配的单词</p>
            <p className="text-sm text-text-tertiary mt-1">请先在词库管理中安装词库</p>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {suggestions.map((s) => {
          const hasMultiDef = s.definitions && s.definitions.length > 0;
          return (
          <Card key={s.word} hover>
            <CardContent className="p-4">
              {/* Header: word, phonetic, bank, add button */}
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-lg">{s.word}</span>
                    {s.phonetic && (
                      <span className="text-xs text-text-tertiary">/{s.phonetic.replace(/[\/]/g, '')}/</span>
                    )}
                    <span className="text-xs px-1.5 py-0.5 bg-bg-secondary rounded text-text-tertiary">{s.bankId}</span>
                  </div>
                  {/* Preview translation (first definition summary) */}
                  {s.translation && !hasMultiDef && (
                    <p className="text-sm text-text-primary mt-1">{s.translation}</p>
                  )}
                </div>
                <Button
                  variant={addedWords.has(s.word) ? 'secondary' : 'primary'}
                  size="sm"
                  onClick={() => handleAddToLearning(s.word)}
                  disabled={addedWords.has(s.word)}
                  className="shrink-0"
                >
                  {addedWords.has(s.word) ? (
                    <><Check className="w-3 h-3 mr-1" /> 已添加</>
                  ) : (
                    <><Plus className="w-3 h-3 mr-1" /> 学习</>
                  )}
                </Button>
              </div>

              {/* Full multi-meaning display with part-of-speech grouping */}
              {hasMultiDef && (
                <div className="mt-2 space-y-3">
                  {(() => {
                    const grouped = groupByPos(s.definitions!);
                    return Array.from(grouped.entries()).map(([pos, items], gi: number) => (
                      <div key={gi}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="px-2 py-0.5 bg-accent-light text-accent-primary text-xs font-semibold rounded-full">{pos}</span>
                          <div className="flex-1 h-px bg-border" />
                        </div>
                        <ul className="space-y-0.5 ml-1">
                          {items.map((item, j: number) => (
                            <li key={j} className="flex items-start gap-2 text-sm">
                              <span className="text-text-tertiary mt-0.5 shrink-0">{items.length > 1 ? `${j + 1}.` : '•'}</span>
                              <span className="text-text-primary">{item.cn}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </CardContent>
          </Card>
          );
        })}
      </div>

      {!query && (
        <div className="text-center py-12">
          <Search className="w-12 h-12 text-text-tertiary mx-auto mb-3" />
          <h3 className="heading-title text-lg mb-1">搜索已安装词库</h3>
          <p className="text-sm text-text-secondary">输入英文或中文查找释义并快速加入学习</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button className="text-sm text-accent-primary hover:underline" onClick={() => setQuery('hello')}>试试 "hello"</button>
            <button className="text-sm text-accent-primary hover:underline" onClick={() => setQuery('世界')}>试试 "世界"</button>
            <button className="text-sm text-accent-primary hover:underline" onClick={() => setQuery('abruptly')}>试试 "abruptly"</button>
          </div>
        </div>
      )}
    </div>
  );
}
