import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getAllWords, getWordsByBank, addErrorRecord, createStudyRecord, getDueReviews, getWordById } from '@/db';
import { handleReview } from '@/services/scheduler';
import { speak } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Volume2, ArrowLeft, CheckCircle, XCircle, RefreshCw, ChevronDown, Database } from 'lucide-react';
import { useBankMemory } from '@/hooks/useBankMemory';
import type { Word } from '@/types';

interface DictationItem extends Word {
  mode: 'new' | 'review';
  recordId?: number;
  stage?: number;
}

export function Dictation() {
  const [items, setItems] = useState<DictationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswer, setUserAnswer] = useState('');
  const [showResult, setShowResult] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showBankDropdown, setShowBankDropdown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const bankIdFromUrl = searchParams.get('bank') || '';
  const { selectedId, currentBank, installedBanks, update: updateBankSelection } = useBankMemory('dictation');
  const effectiveBankId = bankIdFromUrl || selectedId;

  // Session persistence
  const SESSION_KEY = 'dictation_session';

  useEffect(() => {
    const init = async () => {
      // Try to restore session first
      try {
        const savedSession = sessionStorage.getItem(SESSION_KEY);
        if (savedSession) {
          const parsed = JSON.parse(savedSession);
          if (parsed.items && parsed.items.length > 0 && parsed.effectiveBankId === effectiveBankId) {
            setItems(parsed.items);
            setCurrentIndex(parsed.currentIndex || 0);
            setUserAnswer('');
            setShowResult(false);
            setIsLoading(false);
            return; // Use saved session
          }
        }
      } catch (e) {
        // Session corrupt, proceed with fresh load
      }
      loadItems(effectiveBankId);
    };
    init();
  }, []);

  // Save session when state changes
  useEffect(() => {
    if (items.length > 0 && !isLoading) {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          items,
          currentIndex,
          effectiveBankId,
          timestamp: Date.now(),
        }));
      } catch (e) {}
    }
  }, [items, currentIndex, effectiveBankId, isLoading]);

  const loadItems = async (bankId?: string) => {
    setIsLoading(true);
    try {
      // 优先加载到期复习的单词
      const dueReviews = await getDueReviews(bankId);
      const reviewItems: DictationItem[] = [];
      
      for (const review of dueReviews.slice(0, 30)) {
        const word = await getWordById(review.wordId);
        if (word) {
          reviewItems.push({
            ...word,
            mode: 'review',
            recordId: review.id,
            stage: review.stage,
          });
        }
      }

      // 如果复习单词不够，补充新单词
      let allWords: Word[] = [];
      if (bankId) {
        allWords = await getWordsByBank(bankId);
      } else {
        allWords = await getAllWords();
      }
      
      const newItems: DictationItem[] = allWords
        .filter(w => !reviewItems.find(r => r.id === w.id))
        .slice(0, 20)
        .map(w => ({ ...w, mode: 'new' as const }));

      const combinedItems = [...reviewItems, ...newItems].slice(0, 50);
      combinedItems.sort(() => Math.random() - 0.5);
      
      setItems(combinedItems);
      setCurrentIndex(0);
      setUserAnswer('');
      setShowResult(false);
    } catch (error) {
      console.error('Failed to load items:', error);
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  };

  const currentItem = items[currentIndex];

  const handlePlayAudio = () => {
    if (currentItem) {
      setIsPlaying(true);
      speak(currentItem.word);
      setTimeout(() => setIsPlaying(false), 1500);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentItem || !userAnswer.trim()) return;
    const correct = userAnswer.trim().toLowerCase() === currentItem.word.toLowerCase();
    setIsCorrect(correct);
    setShowResult(true);
    
    if (correct) {
      // 听写正确，接入记忆曲线
      if (currentItem.mode === 'review' && currentItem.recordId) {
        await handleReview(currentItem.recordId, true);
      } else if (currentItem.id) {
        const nextReview = new Date();
        nextReview.setMinutes(nextReview.getMinutes() + 20);
        await createStudyRecord({
          wordId: currentItem.id,
          bankId: currentItem.bankId || 'unknown',
          stage: 1,
          nextReviewAt: nextReview.toISOString(),
          lastReviewAt: new Date().toISOString(),
          reviewCount: 1,
          isMastered: false,
          createdAt: new Date().toISOString(),
        });
      }
    } else {
      // 听写错误，加入错题本并重置记忆曲线
      if (currentItem.id) {
        addErrorRecord(
          currentItem.id,
          currentItem.bankId || 'unknown',
          currentItem.word,
          userAnswer.trim(),
          currentItem.word
        );
      }
      if (currentItem.mode === 'review' && currentItem.recordId) {
        await handleReview(currentItem.recordId, false);
      }
    }
  };

  const handleNext = () => {
    if (currentIndex < items.length - 1) {
      setCurrentIndex(prev => prev + 1);
    } else {
      setCurrentIndex(0);
    }
    setUserAnswer('');
    setShowResult(false);
    setTimeout(() => inputRef.current?.focus(), 100);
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

  if (items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20">
        <h2 className="heading-display mb-4">暂无单词</h2>
        <p className="body-text mb-2">
          {effectiveBankId ? '该词库中没有单词' : '请先安装词库并学习一些单词'}
        </p>
        {installedBanks.length > 0 && (
          <div className="mb-6 max-w-xs mx-auto">
            <label className="text-sm text-text-secondary mb-2 block">切换词库：</label>
            <select
              value={selectedId}
              onChange={(e) => {
                updateBankSelection(e.target.value);
                loadItems(e.target.value);
              }}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm"
            >
              <option value="">全部词库</option>
              {installedBanks.map(bank => (
                <option key={bank.id} value={bank.id}>{bank.name} ({bank.wordCount}词)</option>
              ))}
            </select>
          </div>
        )}
        <Link to="/banks">
          <Button variant="secondary">管理词库</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <button onClick={() => navigate(-1)} className="btn-ghost">
          <ArrowLeft className="w-5 h-5 mr-2" />返回
        </button>
        <div className="flex items-center gap-3">
          {installedBanks.length > 0 && (
            <div className="relative">
              <button
                onClick={() => setShowBankDropdown(!showBankDropdown)}
                className="flex items-center gap-1 text-xs font-medium px-3 py-1.5 bg-bg-secondary rounded-lg hover:bg-bg-tertiary transition-colors"
              >
                <Database className="w-3.5 h-3.5 text-text-secondary" />
                <span className="max-w-[80px] truncate">{currentBank?.name || '选择词库'}</span>
                <ChevronDown className={`w-3 h-3 text-text-tertiary transition-transform ${showBankDropdown ? 'rotate-180' : ''}`} />
              </button>
              {showBankDropdown && (
                <div className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-50 max-h-64 overflow-y-auto">
                  <div className="p-1">
                    {installedBanks.map(bank => (
                      <button
                        key={bank.id}
                        onClick={() => {
                          updateBankSelection(bank.id);
                          setShowBankDropdown(false);
                          loadItems(bank.id);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-md text-xs hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors ${
                          currentBank?.id === bank.id ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600' : 'text-text-primary'
                        }`}
                      >
                        <div className="font-medium">{bank.name}</div>
                        <div className="text-text-tertiary text-[10px]">{bank.wordCount}词</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <span className="caption">{currentIndex + 1} / {items.length}</span>
        </div>
      </div>

      <div className="mb-8">
        <div className="w-full bg-bg-tertiary rounded-full h-1">
          <div className="bg-accent-primary h-1 rounded-full transition-all"
            style={{ width: `${((currentIndex + 1) / items.length) * 100}%` }}
          />
        </div>
      </div>

      <Card className="mb-8">
        <CardContent className="p-10 text-center">
          <p className="caption mb-6">听发音，输入单词</p>
          
          <button
            onClick={handlePlayAudio}
            className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 transition-all ${
              isPlaying ? 'bg-accent-primary text-white scale-110' : 'bg-accent-light text-accent-primary hover:bg-accent-hover hover:text-white'
            }`}
          >
            <Volume2 className="w-8 h-8" />
          </button>

          <form onSubmit={handleSubmit} className="max-w-md mx-auto">
            <input
              ref={inputRef}
              type="text"
              value={userAnswer}
              onChange={(e) => setUserAnswer(e.target.value)}
              placeholder="输入你听到的单词..."
              className="input text-center text-xl py-3 mb-4"
              disabled={showResult}
              autoFocus
            />
            {!showResult && (
              <Button type="submit" className="w-full" disabled={!userAnswer.trim()}>
                确认
              </Button>
            )}
          </form>

          {showResult && (
            <div className="mt-6">
              <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${isCorrect ? 'bg-green-100' : 'bg-red-100'}`}>
                {isCorrect ? <CheckCircle className="w-8 h-8 text-green-600" /> : <XCircle className="w-8 h-8 text-red-600" />}
              </div>
              {isCorrect ? (
                <p className="heading-title text-green-600 mb-2">正确！</p>
              ) : (
                <div className="mb-4">
                  <p className="text-red-600 font-medium mb-1">不正确</p>
                  <p className="body-text">正确答案：<span className="font-bold text-accent-primary">{currentItem?.word}</span></p>
                  <p className="caption text-text-tertiary">{currentItem?.phonetic}</p>
                </div>
              )}
              <Button onClick={handleNext} size="lg">
                {currentIndex < items.length - 1 ? '下一个' : '重新开始'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-center gap-4">
        <Button variant="ghost" onClick={() => loadItems()}>
          <RefreshCw className="w-4 h-4 mr-2" />换一批
        </Button>
      </div>
    </div>
  );
}
