import { useState, useEffect, useCallback, useRef } from 'react';
import { getWordsByBank, getAllErrorRecords, addErrorRecord, removeFromErrorNotebook, getAllWords, createStudyRecord } from '@/db';
import { handleReview } from '@/services/scheduler';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Keyboard as KeyboardIcon, CheckCircle, XCircle, ArrowLeft, RotateCw, Volume2, SkipForward, Trophy, Eye, EyeOff, ChevronDown, Database } from 'lucide-react';
import { Link } from 'react-router-dom';
import { speak } from '@/lib/utils';
import { useBankMemory } from '@/hooks/useBankMemory';
import { isMobile } from '@/lib/platform';
import type { Word } from '@/types';

interface SpellingItem extends Word {
  mode: 'new' | 'error' | 'review';
  recordId?: number;
  stage?: number;
}

export function SpellingPractice() {
  const [items, setItems] = useState<SpellingItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userInput, setUserInput] = useState('');
  const [showResult, setShowResult] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [practiceMode, setPracticeMode] = useState<'all' | 'error'>('all');
  const [showBankDropdown, setShowBankDropdown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const { currentBank, installedBanks, update: updateBankSelection } = useBankMemory('spelling');

  // Session persistence - restore from sessionStorage if available
  const SESSION_KEY = 'spellingPractice_session';

  useEffect(() => {
    const init = async () => {
      // Try to restore session first
      try {
        const savedSession = sessionStorage.getItem(SESSION_KEY);
        if (savedSession) {
          const parsed = JSON.parse(savedSession);
          if (parsed.items && parsed.items.length > 0 && parsed.practiceMode === practiceMode) {
            setItems(parsed.items);
            setCurrentIndex(parsed.currentIndex || 0);
            setCorrectCount(parsed.correctCount || 0);
            setWrongCount(parsed.wrongCount || 0);
            setIsComplete(parsed.isComplete || false);
            setIsLoading(false);
            return; // Use saved session
          }
        }
      } catch (e) {
        // Session corrupt, proceed with fresh load
      }

      // Fresh load
      loadItems();
    };
    init();
  }, []);

  // Save session whenever state changes
  useEffect(() => {
    if (items.length > 0 && !isLoading) {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          items,
          currentIndex,
          correctCount,
          wrongCount,
          isComplete,
          practiceMode,
          timestamp: Date.now(),
        }));
      } catch (e) {
        // sessionStorage full, ignore
      }
    }
  }, [items, currentIndex, correctCount, wrongCount, isComplete, practiceMode, isLoading]);

  const loadItems = async (bankId?: string) => {
    setIsLoading(true);
    try {
      let spellingItems: SpellingItem[] = [];

      if (practiceMode === 'error') {
        const errorRecords = await getAllErrorRecords(bankId || undefined);
        for (const err of errorRecords) {
          const word = await (async () => {
            const { getWordById } = await import('@/db');
            return getWordById(err.wordId);
          })();
          if (word) {
            spellingItems.push({ ...word, mode: 'error' });
          }
        }
      } else {
        let words: Word[] = [];
        if (bankId) {
          words = await getWordsByBank(bankId);
        } else {
          words = await getAllWords();
        }
        spellingItems = words.slice(0, 30).map(w => ({ ...w, mode: 'new' as const }));
      }

      spellingItems.sort(() => Math.random() - 0.5);
      setItems(spellingItems.slice(0, 20));
      setCurrentIndex(0);
      setCorrectCount(0);
      setWrongCount(0);
      setIsComplete(false);
    } catch (error) {
      console.error('Failed to load spelling items:', error);
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  };

  const currentItem = items[currentIndex];

  const getHint = useCallback((word: string): string => {
    if (word.length <= 2) return word[0] + '_';
    const chars = word.split('');
    const visibleIndices = [0, Math.floor(word.length / 2), word.length - 1];
    return chars.map((c, i) => visibleIndices.includes(i) ? c : '_').join('');
  }, []);

  const checkAnswer = useCallback(async () => {
    if (!currentItem) return;
    const correct = userInput.trim().toLowerCase() === currentItem.word.toLowerCase();
    setIsCorrect(correct);
    setShowResult(true);

    if (correct) {
      setCorrectCount(prev => prev + 1);
      if (currentItem.mode === 'error' && currentItem.id) {
        removeFromErrorNotebook(currentItem.id);
      }
      // 接入记忆曲线：拼写正确时提升stage
      if (currentItem.mode === 'review' && currentItem.recordId) {
        await handleReview(currentItem.recordId, true);
      } else if (currentItem.id) {
        // 新词，创建复习记录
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
      setWrongCount(prev => prev + 1);
      if (currentItem.id) {
        addErrorRecord(
          currentItem.id,
          currentItem.bankId || 'unknown',
          currentItem.word,
          userInput.trim(),
          currentItem.word
        );
      }
      // 接入记忆曲线：拼写错误时重置stage
      if (currentItem.mode === 'review' && currentItem.recordId) {
        await handleReview(currentItem.recordId, false);
      }
    }
  }, [currentItem, userInput]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      if (showResult) {
        handleNext();
      } else {
        checkAnswer();
      }
    }
  };

  const handleNext = () => {
    setShowResult(false);
    setUserInput('');
    setShowHint(false);
    if (currentIndex < items.length - 1) {
      setCurrentIndex(prev => prev + 1);
      inputRef.current?.focus();
    } else {
      setIsComplete(true);
    }
  };

  const handleSkip = () => {
    if (!currentItem) return;
    setIsCorrect(false);
    setShowResult(true);
    setWrongCount(prev => prev + 1);
    if (currentItem.id) {
      addErrorRecord(
        currentItem.id,
        currentItem.bankId || 'unknown',
        currentItem.word,
        '(跳过)',
        currentItem.word
      );
    }
  };

  const handlePlayAudio = () => {
    if (currentItem) speak(currentItem.word);
  };

  const getDefinition = (item: SpellingItem): string => {
    if (item.definitions && item.definitions.length > 0) {
      return item.definitions.map(d => `${d.pos ? d.pos + ' ' : ''}${d.cn}`).join('；');
    }
    return item.definition;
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
        <div className="w-20 h-20 bg-bg-secondary rounded-full flex items-center justify-center mx-auto mb-6">
          <KeyboardIcon className="w-10 h-10 text-text-tertiary" />
        </div>
        <h2 className="heading-display mb-4">暂无练习内容</h2>
        <p className="body-text mb-2">
          {practiceMode === 'error' ? '错题本中没有错词' : '没有可练习的单词'}
        </p>
        <p className="caption text-text-tertiary mb-8">
          {practiceMode === 'error' ? '先去学习新单词，答错的会自动加入错题本' : '前往词库管理安装词库'}
        </p>
        <div className="flex gap-4 justify-center">
          <Link to="/banks">
            <Button variant="secondary">管理词库</Button>
          </Link>
          <Button onClick={() => setPracticeMode(practiceMode === 'error' ? 'all' : 'error')}>
            {practiceMode === 'error' ? '全部单词' : '错题练习'}
          </Button>
        </div>
      </div>
    );
  }

  if (isComplete) {
    const total = correctCount + wrongCount;
    const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    return (
      <div className="max-w-2xl mx-auto text-center py-12">
        <div className={`w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6 ${
          accuracy >= 80 ? 'bg-green-100' : accuracy >= 60 ? 'bg-amber-100' : 'bg-red-100'
        }`}>
          <Trophy className={`w-12 h-12 ${
            accuracy >= 80 ? 'text-green-600' : accuracy >= 60 ? 'text-amber-600' : 'text-red-600'
          }`} />
        </div>
        <h2 className="heading-display mb-2">练习完成！</h2>
        <p className="body-text mb-8">
          正确率 <strong className={accuracy >= 80 ? 'text-green-600' : accuracy >= 60 ? 'text-amber-600' : 'text-red-600'}>
            {accuracy}%
          </strong>
        </p>

        <div className="grid grid-cols-3 gap-4 max-w-md mx-auto mb-8">
          <Card>
            <CardContent className="p-4 text-center">
              <p className="heading-title text-green-600">{correctCount}</p>
              <p className="caption">正确</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <p className="heading-title text-red-600">{wrongCount}</p>
              <p className="caption">错误</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <p className="heading-title text-accent-primary">{total}</p>
              <p className="caption">总计</p>
            </CardContent>
          </Card>
        </div>

        <div className="flex gap-4 justify-center">
          <Button variant="secondary" onClick={() => loadItems()}>
            <RotateCw className="w-5 h-5 mr-2" />
            再练一次
          </Button>
          <Link to="/errors">
            <Button variant="secondary">查看错题本</Button>
          </Link>
          <Link to="/">
            <Button>返回首页</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto pb-28">
      <div className="flex items-center justify-between mb-6">
        <Link to="/" className="btn-ghost">
          <ArrowLeft className="w-5 h-5 mr-2" />
          返回
        </Link>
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
          <div className="flex gap-1">
            <button
              onClick={() => setPracticeMode('all')}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                practiceMode === 'all' ? 'bg-accent-primary text-white' : 'bg-bg-secondary text-text-secondary hover:bg-bg-tertiary'
              }`}
            >
              全部
            </button>
            <button
              onClick={() => setPracticeMode('error')}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                practiceMode === 'error' ? 'bg-accent-primary text-white' : 'bg-bg-secondary text-text-secondary hover:bg-bg-tertiary'
              }`}
            >
              错题
            </button>
          </div>
          <span className="caption">
            {currentIndex + 1} / {items.length}
          </span>
        </div>
      </div>

      <div className="mb-4">
        <div className="w-full bg-bg-tertiary rounded-full h-1.5">
          <div className="bg-accent-primary h-1.5 rounded-full transition-all duration-300"
            style={{ width: `${((currentIndex + 1) / items.length) * 100}%` }}
          />
        </div>
      </div>

      <div className="flex items-center gap-4 mb-6">
        <div className="flex items-center gap-1 text-sm">
          <CheckCircle className="w-4 h-4 text-green-500" />
          <span className="text-green-600 font-medium">{correctCount}</span>
        </div>
        <div className="flex items-center gap-1 text-sm">
          <XCircle className="w-4 h-4 text-red-500" />
          <span className="text-red-600 font-medium">{wrongCount}</span>
        </div>
      </div>

      <Card className="mb-6 p-8">
        <div className="text-center mb-6">
          <p className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-3">请根据释义拼写单词</p>
          <p className="text-lg text-text-primary leading-relaxed">
            {getDefinition(currentItem)}
          </p>
          {currentItem.phonetic && (
            <p className="text-sm text-text-tertiary mt-2">{currentItem.phonetic}</p>
          )}
          <button
            onClick={handlePlayAudio}
            className="mt-3 p-2 rounded-full hover:bg-accent-light text-accent-primary transition-colors mx-auto"
            title="播放发音提示"
          >
            <Volume2 className="w-5 h-5" />
          </button>
        </div>

        {showHint && (
          <div className="text-center mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <p className="text-sm text-amber-700">
              提示: <span className="font-mono font-bold tracking-wider">{getHint(currentItem.word)}</span>
            </p>
          </div>
        )}

        <div className="max-w-sm mx-auto">
          <input
            ref={inputRef}
            type="text"
            value={userInput}
            onChange={e => setUserInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入单词拼写..."
            disabled={showResult}
            className={`input text-center text-lg font-mono py-3 ${
              showResult
                ? isCorrect
                  ? 'border-green-500 bg-green-50 focus:ring-green-500'
                  : 'border-red-500 bg-red-50 focus:ring-red-500'
                : ''
            }`}
            autoFocus
          />
        </div>

        {showResult && (
          <div className={`mt-6 text-center p-4 rounded-lg ${isCorrect ? 'bg-green-50' : 'bg-red-50'}`}>
            {isCorrect ? (
              <div className="flex items-center justify-center gap-2">
                <CheckCircle className="w-6 h-6 text-green-600" />
                <span className="text-lg font-medium text-green-600">正确！</span>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-center gap-2 mb-2">
                  <XCircle className="w-6 h-6 text-red-600" />
                  <span className="text-lg font-medium text-red-600">错误</span>
                </div>
                <p className="text-sm text-text-secondary">
                  你的输入: <span className="font-mono text-red-600 line-through">{userInput}</span>
                </p>
                <p className="text-sm text-text-primary mt-1">
                  正确答案: <span className="font-mono font-bold text-green-600">{currentItem.word}</span>
                </p>
              </div>
            )}
          </div>
        )}
      </Card>

      <div className={`fixed left-0 right-0 bg-white/95 backdrop-blur-sm border-t border-border p-4 max-w-2xl mx-auto ${
        isMobile() ? 'bottom-14' : 'bottom-0'
      }`}>
        {!showResult ? (
          <div className="flex gap-3">
            <Button variant="ghost" onClick={() => setShowHint(!showHint)} className="shrink-0">
              {showHint ? <EyeOff className="w-5 h-5 mr-1" /> : <Eye className="w-5 h-5 mr-1" />}
              提示
            </Button>
            <Button variant="secondary" onClick={handleSkip} className="shrink-0">
              <SkipForward className="w-5 h-5 mr-1" />
              跳过
            </Button>
            <Button className="flex-1" onClick={checkAnswer} disabled={!userInput.trim()}>
              <CheckCircle className="w-5 h-5 mr-2" />
              提交
            </Button>
          </div>
        ) : (
          <Button className="w-full" onClick={handleNext} size="lg">
            {currentIndex < items.length - 1 ? '下一个' : '查看结果'}
          </Button>
        )}
      </div>
    </div>
  );
}
