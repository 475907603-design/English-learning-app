import { useState, useEffect } from 'react';
import { getAllFavorites, removeFavorite, getWordById } from '@/db';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Heart, Trash2, Volume2, BookOpen, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { speak } from '@/lib/utils';
import type { Favorite, Word } from '@/types';

interface FavoriteWithWord extends Favorite {
  wordData?: Word;
}

export function Favorites() {
  const [favorites, setFavorites] = useState<FavoriteWithWord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBank, setSelectedBank] = useState<string>('all');

  useEffect(() => {
    loadFavorites();
  }, []);

  const loadFavorites = async () => {
    setIsLoading(true);
    try {
      const favs = await getAllFavorites();
      const enriched: FavoriteWithWord[] = [];
      for (const fav of favs) {
        const wordData = await getWordById(fav.wordId);
        enriched.push({ ...fav, wordData: wordData || undefined });
      }
      setFavorites(enriched);
    } catch (error) {
      console.error('Failed to load favorites:', error);
    }
    setIsLoading(false);
  };

  const handleRemove = async (wordId: number) => {
    await removeFavorite(wordId);
    setFavorites(prev => prev.filter(f => f.wordId !== wordId));
  };

  const handlePlayAudio = (word: string) => {
    speak(word);
  };

  const bankIds = [...new Set(favorites.map(f => f.bankId))];

  const filteredFavorites = favorites.filter(f => {
    const matchesBank = selectedBank === 'all' || f.bankId === selectedBank;
    const matchesSearch = !searchQuery ||
      f.word.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (f.wordData?.definition || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesBank && matchesSearch;
  });

  const bankNameMap: Record<string, string> = {
    cet4: 'CET-4',
    cet6: 'CET-6',
    ielts: '雅思',
    toefl: '托福',
    gre: 'GRE',
    business: '商务英语',
    travel: '旅游英语',
    academic: '学术英语',
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent-primary mx-auto mb-4"></div>
          <p className="text-text-secondary">加载中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="heading-display">生词本</h2>
          <p className="body-text mt-1">共收藏 {favorites.length} 个单词</p>
        </div>
        <Link to="/search">
          <Button variant="secondary" size="sm">
            <Search className="w-4 h-4 mr-1" />
            搜索单词
          </Button>
        </Link>
      </div>

      {favorites.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-20 h-20 bg-bg-secondary rounded-full flex items-center justify-center mx-auto mb-6">
            <Heart className="w-10 h-10 text-text-tertiary" />
          </div>
          <h3 className="heading-title mb-2">生词本为空</h3>
          <p className="body-text mb-6">在学习单词时点击收藏按钮，单词会自动添加到这里</p>
          <Link to="/words">
            <Button>
              <BookOpen className="w-5 h-5 mr-2" />
              开始学习
            </Button>
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
              <input
                type="text"
                placeholder="搜索单词或释义..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="input pl-10"
              />
            </div>
            <select
              value={selectedBank}
              onChange={e => setSelectedBank(e.target.value)}
              className="input w-auto min-w-[140px]"
            >
              <option value="all">全部词库</option>
              {bankIds.map(id => (
                <option key={id} value={id}>{bankNameMap[id] || id}</option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {filteredFavorites.map(fav => (
              <Card key={fav.id} hover>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-lg font-bold text-text-primary">{fav.word}</span>
                        <button
                          onClick={() => handlePlayAudio(fav.word)}
                          className="p-1.5 rounded-full hover:bg-accent-light text-accent-primary transition-colors"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                        <span className="text-xs px-2 py-0.5 bg-accent-light text-accent-primary rounded">
                          {bankNameMap[fav.bankId] || fav.bankId}
                        </span>
                      </div>
                      {fav.wordData?.phonetic && (
                        <p className="text-sm text-text-tertiary mb-1">{fav.wordData.phonetic}</p>
                      )}
                      <p className="text-sm text-text-secondary truncate">
                        {fav.wordData?.definition || '暂无释义'}
                      </p>
                      {fav.wordData?.examples && fav.wordData.examples.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {fav.wordData.examples.slice(0, 2).map((ex, i) => (
                            <div key={i} className="pl-2 border-l-2 border-accent-primary">
                              <p className="text-xs text-text-primary">{ex}</p>
                              {fav.wordData?.exampleTranslations?.[i] && (
                                <p className="text-xs text-text-tertiary mt-0.5">{fav.wordData.exampleTranslations[i]}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {fav.wordData?.definitions && fav.wordData.definitions.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {fav.wordData.definitions.slice(0, 3).map((def, i) => (
                            <div key={i} className="flex items-start gap-2 text-sm">
                              <span className="text-xs px-1.5 py-0.5 bg-bg-tertiary text-text-secondary rounded shrink-0">
                                {def.pos}
                              </span>
                              <span className="text-text-secondary">{def.cn}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {fav.wordData?.synonyms && fav.wordData.synonyms.length > 0 && (
                        <div className="mt-2">
                          <p className="text-xs font-semibold text-text-tertiary mb-1">同义词</p>
                          <div className="flex flex-wrap gap-1.5">
                            {fav.wordData.synonyms.map((syn, i) => (
                              <span
                                key={i}
                                className="text-xs px-2 py-0.5 bg-bg-secondary text-text-primary rounded-full"
                              >
                                {syn.words.slice(0, 3).join(', ')}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link to={`/words?bank=${fav.bankId}`}>
                        <Button variant="ghost" size="sm">学习</Button>
                      </Link>
                      <button
                        onClick={() => handleRemove(fav.wordId)}
                        className="p-2 rounded-md text-text-tertiary hover:text-danger hover:bg-red-50 transition-colors"
                        title="取消收藏"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {filteredFavorites.length === 0 && searchQuery && (
            <div className="text-center py-12">
              <p className="text-text-secondary">没有找到匹配的单词</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
