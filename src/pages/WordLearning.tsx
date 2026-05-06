import { useState, useEffect, useCallback } from 'react';
import { useAppStore } from '@/stores/appStore';
import { getTodayReviewsWithLimit, handleReview, getReviewProgress, getStageDescription } from '@/services/scheduler';
import { loadLearningPlanSettings } from '@/stores/appStore';
import { getUnlearnedWords, createStudyRecord, getWordsByBank, addFavorite, removeFavorite, isFavorite, addErrorRecord } from '@/db';
import { getRelatedPhrasesForWord, type RelatedPhrase } from '@/services/phraseMapper';
import { useBankMemory } from '@/hooks/useBankMemory';
import { speak } from '@/lib/utils';
import { isMobile } from '@/lib/platform';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Volume2, RotateCw, CheckCircle, XCircle, ArrowLeft, BookOpen, Lightbulb, FileText, Bookmark, Layers, Link2, Heart, Settings2, PenLine, ChevronDown, Database } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { Word } from '@/types';

interface LearningItem extends Word {
  mode: 'review' | 'new';
  recordId?: number;
  stage?: number;
  wordId?: number;
  id?: number;
}

export function WordLearning() {
  const [items, setItems] = useState<LearningItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [resultMessage, setResultMessage] = useState('');
  const [isMastered, setIsMastered] = useState(false);
  const [activeTab, setActiveTab] = useState<'definition' | 'examples' | 'phrases' | 'synonyms' | 'family' | 'etymology' | 'mnemonic' | 'similar'>('definition');
  const [isFav, setIsFav] = useState(false);
  const [relatedPhrases, setRelatedPhrases] = useState<RelatedPhrase[]>([]);
  const [showBankDropdown, setShowBankDropdown] = useState(false);
  const [isPlanCompleted, setIsPlanCompleted] = useState(false);
  const [excessLearnedCount, setExcessLearnedCount] = useState(0);
  
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const bankIdFromUrl = searchParams.get('bank') || '';
  const { refreshDueReviews, refreshTotalStats, startStudy, endStudy, isInitialized, totalDue, reviewBacklog } = useAppStore();
  
  const { selectedId, currentBank, installedBanks, update: updateBankSelection } = useBankMemory('wordLearning');
  
  const effectiveBankId = bankIdFromUrl || selectedId || (installedBanks.length > 0 ? installedBanks[installedBanks.length - 1].id : '');
  
  useEffect(() => {
    if (installedBanks.length > 0 && !selectedId && !bankIdFromUrl) {
      const latestBank = installedBanks[installedBanks.length - 1];
      updateBankSelection(latestBank.id);
    }
  }, [installedBanks]);

  // Session persistence - restore from sessionStorage if available
  const SESSION_KEY = 'wordLearning_session';
  
  const init = async () => {
    if (isInitialized) return;

    // Try to restore session first
    try {
      const savedSession = sessionStorage.getItem(SESSION_KEY);
      if (savedSession) {
        const parsed = JSON.parse(savedSession);
        if (parsed.items && parsed.items.length > 0) {
          setItems(parsed.items);
          setCurrentIndex(parsed.currentIndex || 0);
          setIsFlipped(false);
          setShowResult(false);
          setActiveTab('definition');
          setIsLoading(false);
          startStudy();
          return; // Use saved session, don't reload
        }
      }
    } catch (e) {
      // Session corrupt, proceed with fresh load
    }

    // Fresh load
    await loadItems(effectiveBankId);
    startStudy();
  };

  // Save session whenever items or index changes
  useEffect(() => {
    if (items.length > 0) {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          items,
          currentIndex,
          timestamp: Date.now(),
        }));
      } catch (e) {
        // sessionStorage full, ignore
      }
    }
  }, [items, currentIndex]);

  useEffect(() => {
    init();
    return () => { endStudy(); };
  }, [isInitialized]);

  useEffect(() => {
    if (currentItem?.id) {
      isFavorite(currentItem.id).then(setIsFav);
      loadRelatedPhrases();
    } else {
      setIsFav(false);
      setRelatedPhrases([]);
    }
  }, [currentIndex, items]);

  const loadRelatedPhrases = async () => {
    if (currentItem?.word) {
      const rp = await getRelatedPhrasesForWord(currentItem.word);
      setRelatedPhrases(rp);
    }
  };

  const loadItems = async (bankId?: string) => {
    setIsLoading(true);
    let loadedItems: LearningItem[] = [];

    try {
      if (bankId) {
        const words = await getWordsByBank(bankId);
        if (words.length === 0) {
          setItems([]);
          return;
        }
        loadedItems = words.map(w => ({
          mode: 'new' as const,
          ...w,
        }));
      } else {
        // 使用智能限额：按学习计划设置的数量获取复习单词
        const plan = loadLearningPlanSettings();
        const limitedResult = await getTodayReviewsWithLimit(plan.dailyReviewWords);
        const fullWords: LearningItem[] = [];
        for (const r of limitedResult.reviews) {
          fullWords.push({
            mode: 'review' as const,
            id: r.wordId,
            recordId: r.id,
            wordId: r.wordId,
            word: r.word,
            phonetic: r.phonetic,
            definition: r.definition,
            examples: r.examples,
            stage: r.stage,
            bankId: r.bankId,
          });
        }
        loadedItems = fullWords;

        if (loadedItems.length === 0) {
          const unlearned = await getUnlearnedWords();
          loadedItems = unlearned.slice(0, plan.dailyNewWords).map(w => ({
            mode: 'new' as const,
            ...w,
          }));
        }
      }

      if (bankIdFromUrl) {
        loadedItems.sort(() => Math.random() - 0.5);
      }
      
      setItems(loadedItems.slice(0, bankIdFromUrl ? 50 : undefined));
      setCurrentIndex(0);
      setIsFlipped(false);
      setShowResult(false);
      setActiveTab('definition');
    } catch (error) {
      console.error('Failed to load items:', error);
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  };

  const currentItem = items[currentIndex];
  const progress = currentItem && currentItem.stage !== undefined 
    ? getReviewProgress(currentItem.stage) 
    : null;

  const handlePlayAudio = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (currentItem) speak(currentItem.word);
  }, [currentItem]);

  const handleToggleFavorite = useCallback(async () => {
    if (!currentItem?.id) return;
    if (isFav) {
      await removeFavorite(currentItem.id);
      setIsFav(false);
    } else {
      await addFavorite(currentItem.id, currentItem.bankId || 'unknown', currentItem.word);
      setIsFav(true);
    }
  }, [currentItem, isFav]);

  const handleRemembered = async () => {
    if (!currentItem) return;
    setIsLoading(true);

    try {
      if (currentItem.mode === 'review' && currentItem.recordId) {
        const result = await handleReview(currentItem.recordId, true);
        setResultMessage(result.message);
        setIsMastered(result.isMastered);
      } else {
        const nextReview = new Date();
        nextReview.setMinutes(nextReview.getMinutes() + 20);
        
        await createStudyRecord({
          wordId: currentItem.wordId || currentItem.id || 0,
          bankId: currentItem.bankId || 'unknown',
          stage: 1,
          nextReviewAt: nextReview.toISOString(),
          lastReviewAt: new Date().toISOString(),
          reviewCount: 1,
          isMastered: false,
          createdAt: new Date().toISOString(),
        });
        
        setResultMessage('已添加到复习队列，20分钟后复习');
        setIsMastered(false);
      }
    } catch (error) {
      console.error('Failed to handle review:', error);
      setResultMessage('处理失败，请重试');
      setIsMastered(false);
    } finally {
      setIsLoading(false);
      setShowResult(true);
    }
    
    try {
      await Promise.all([refreshDueReviews(), refreshTotalStats()]);
    } catch (error) {
      console.error('Failed to refresh stats:', error);
    }
  };

  const handleForgot = async () => {
    if (!currentItem) return;
    setIsLoading(true);

    try {
      if (currentItem.mode === 'review' && currentItem.recordId) {
        const result = await handleReview(currentItem.recordId, false);
        setResultMessage(result.message);
      } else {
        const nextReview = new Date();
        nextReview.setMinutes(nextReview.getMinutes() + 10);
        
        await createStudyRecord({
          wordId: currentItem.wordId || currentItem.id || 0,
          bankId: currentItem.bankId || 'unknown',
          stage: 0,
          nextReviewAt: nextReview.toISOString(),
          lastReviewAt: new Date().toISOString(),
          reviewCount: 1,
          isMastered: false,
          createdAt: new Date().toISOString(),
        });
        
        setResultMessage('已重置，10分钟后再次学习');
      }

      if (currentItem.id) {
        await addErrorRecord(
          currentItem.id,
          currentItem.bankId || 'unknown',
          currentItem.word,
          '(不认识)',
          currentItem.word
        );
      }
    } catch (error) {
      console.error('Failed to handle forgot:', error);
      setResultMessage('处理失败，请重试');
    } finally {
      setIsLoading(false);
      setShowResult(true);
    }
    
    try {
      await Promise.all([refreshDueReviews(), refreshTotalStats()]);
    } catch (error) {
      console.error('Failed to refresh stats:', error);
    }
  };

  const handleNext = () => {
    setShowResult(false);
    setIsFlipped(false);
    setActiveTab('definition');
    if (currentIndex < items.length - 1) {
      setCurrentIndex(prev => prev + 1);
    } else {
      loadItems(effectiveBankId);
    }
  };

  const handleContinueLearning = async () => {
    setIsPlanCompleted(false);
    setIsLoading(true);
    try {
      const backlogResult = await getTodayReviewsWithLimit(totalDue + reviewBacklog, effectiveBankId || undefined);
      
      if (backlogResult.reviews.length > excessLearnedCount) {
        const nextBatch = backlogResult.reviews.slice(excessLearnedCount, excessLearnedCount + 20);
        
        if (nextBatch.length > 0) {
          const loadedItems: LearningItem[] = nextBatch.map(r => ({
            mode: 'review' as const,
            id: r.wordId,
            recordId: r.id,
            wordId: r.wordId,
            word: r.word,
            phonetic: r.phonetic,
            definition: r.definition,
            examples: r.examples,
            stage: r.stage,
            bankId: r.bankId,
          }));
          
          setItems(loadedItems);
          setCurrentIndex(0);
          setExcessLearnedCount(prev => prev + nextBatch.length);
          return;
        }
      }
      
      const allUnlearned = await getUnlearnedWords();
      if (allUnlearned.length > 0) {
        const batch = allUnlearned.slice(0, 20);
        const loadedItems: LearningItem[] = batch.map(w => ({
          mode: 'new' as const,
          ...w,
        }));
        
        setItems(loadedItems);
        setCurrentIndex(0);
        setExcessLearnedCount(prev => prev + batch.length);
        return;
      }
      
      setIsPlanCompleted(true);
    } catch (error) {
      console.error('Failed to continue learning:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (items.length === 0 && !isLoading && !effectiveBankId) {
      setIsPlanCompleted(true);
    }
  }, [items.length, isLoading, effectiveBankId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!currentItem) return;
      
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setIsFlipped(prev => !prev);
      } else if (e.key === '1' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (!showResult) handleForgot();
      } else if (e.key === '2' || e.key === 'ArrowRight') {
        e.preventDefault();
        if (!showResult) handleRemembered();
      } else if (e.key === 'n' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (showResult) handleNext();
      } else if (e.key === 's' || e.key === 'ArrowUp') {
        e.preventDefault();
        handlePlayAudio();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentItem, showResult, isFlipped, handleForgot, handleRemembered, handleNext, handlePlayAudio]);

  if (items.length === 0 && isPlanCompleted) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="w-10 h-10 text-green-600" />
        </div>
        <h2 className="heading-display mb-2">今日学习任务已完成！</h2>
        <p className="body-text mb-1">所有待复习单词已处理完毕</p>
        <p className="caption text-text-tertiary mb-8">
          新学的单词会在适当时间安排复习，坚持每天打开查看哦
        </p>
        
        {reviewBacklog > 0 && (
          <div className="mb-6 p-4 bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-lg">
            <p className="text-sm text-orange-700 dark:text-orange-300">
              📊 还有 <span className="font-bold">{reviewBacklog}</span> 个单词待复习（超出今日限额）
            </p>
          </div>
        )}
        
        <div className="flex flex-wrap gap-3 justify-center mb-8">
          <Button onClick={handleContinueLearning} variant="primary" size="lg" isLoading={isLoading}>
            🚀 继续学习
            <span className="ml-2 text-xs opacity-75">
              ({excessLearnedCount > 0 ? `已超额学习 ${excessLearnedCount} 词` : '突破计划限制'})
            </span>
          </Button>
          <Link to="/banks">
            <Button variant="secondary">安装更多词库</Button>
          </Link>
        </div>
        
        <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
          <Link to="/spelling" className="p-4 bg-bg-secondary rounded-lg hover:bg-accent-light transition-colors text-center">
            <PenLine className="w-6 h-6 text-accent-primary mx-auto mb-2" />
            <p className="text-sm font-medium">拼写练习</p>
            <p className="text-xs text-text-tertiary">巩固记忆</p>
          </Link>
          <Link to="/dictation" className="p-4 bg-bg-secondary rounded-lg hover:bg-accent-light transition-colors text-center">
            <Volume2 className="w-6 h-6 text-accent-primary mx-auto mb-2" />
            <p className="text-sm font-medium">听写练习</p>
            <p className="text-xs text-text-tertiary">训练听力</p>
          </Link>
          <Link to="/favorites" className="p-4 bg-bg-secondary rounded-lg hover:bg-accent-light transition-colors text-center">
            <Heart className="w-6 h-6 text-red-400 mx-auto mb-2" />
            <p className="text-sm font-medium">生词本</p>
            <p className="text-xs text-text-tertiary">重点复习</p>
          </Link>
          <Link to="/errors" className="p-4 bg-bg-secondary rounded-lg hover:bg-accent-light transition-colors text-center">
            <XCircle className="w-6 h-6 text-amber-500 mx-auto mb-2" />
            <p className="text-sm font-medium">错题本</p>
            <p className="text-xs text-text-tertiary">查漏补缺</p>
          </Link>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="w-10 h-10 text-green-600" />
        </div>
        <h2 className="heading-display mb-2">
          {effectiveBankId ? '该词库暂无可学习内容' : '今日学习任务已完成！'}
        </h2>
        <p className="body-text mb-1">
          {effectiveBankId ? '请切换其他词库开始学习' : '所有待复习单词已处理完毕'}
        </p>
        <p className="caption text-text-tertiary mb-8">
          {effectiveBankId ? '' : '新学的单词会在适当时间安排复习，坚持每天打开查看哦'}
        </p>
        
        {/* Bank switcher in empty state */}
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
        
        <div className="flex flex-wrap gap-3 justify-center mb-8">
          <Link to="/">
            <Button variant="secondary">返回首页</Button>
          </Link>
          <Link to="/banks">
            <Button>安装更多词库</Button>
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
          <Link to="/spelling" className="p-4 bg-bg-secondary rounded-lg hover:bg-accent-light transition-colors text-center">
            <PenLine className="w-6 h-6 text-accent-primary mx-auto mb-2" />
            <p className="text-sm font-medium">拼写练习</p>
            <p className="text-xs text-text-tertiary">巩固记忆</p>
          </Link>
          <Link to="/dictation" className="p-4 bg-bg-secondary rounded-lg hover:bg-accent-light transition-colors text-center">
            <Volume2 className="w-6 h-6 text-accent-primary mx-auto mb-2" />
            <p className="text-sm font-medium">听写练习</p>
            <p className="text-xs text-text-tertiary">训练听力</p>
          </Link>
          <Link to="/favorites" className="p-4 bg-bg-secondary rounded-lg hover:bg-accent-light transition-colors text-center">
            <Heart className="w-6 h-6 text-red-400 mx-auto mb-2" />
            <p className="text-sm font-medium">生词本</p>
            <p className="text-xs text-text-tertiary">重点复习</p>
          </Link>
          <Link to="/errors" className="p-4 bg-bg-secondary rounded-lg hover:bg-accent-light transition-colors text-center">
            <XCircle className="w-6 h-6 text-amber-500 mx-auto mb-2" />
            <p className="text-sm font-medium">错题本</p>
            <p className="text-xs text-text-tertiary">查漏补缺</p>
          </Link>
        </div>
      </div>
    );
  }

  const definitions = (currentItem as any).definitions || [];
  const exampleTranslations = (currentItem as any).exampleTranslations || [];
  const examSentences = (currentItem as any).examSentences || [];
  const phrases = (currentItem as any).phrases || [];
  const synonyms = (currentItem as any).synonyms || [];
  const antonyms = (currentItem as any).antonyms || [];
  const wordFamily = (currentItem as any).wordFamily || [];
  const memoryTip = (currentItem as any).memoryTip || '';
  const usPhone = (currentItem as any).usPhone || '';
  const ukPhone = (currentItem as any).ukPhone || '';
  const examples = currentItem?.examples || [];
  // 联想学习系统数据
  const etymology = (currentItem as any).etymology || null;
  const mnemonic = (currentItem as any).mnemonic || null;
  const sceneAssociation = (currentItem as any).sceneAssociation || '';
  const similarWords = (currentItem as any).similarWords || [];

  const mobile = isMobile();

  return (
    <div className="max-w-2xl mx-auto pb-28">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate(-1)} className="btn-ghost">
            <ArrowLeft className="w-5 h-5 mr-2" />
            返回
          </button>
        </div>
        <div className="flex items-center gap-2">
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
                        <div className="text-text-tertiary text-[10px]">{bank.wordCount}词 · {bank.level}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <Link to="/banks">
            <Button variant="ghost" size="sm" className="text-text-tertiary">
              <Settings2 className="w-4 h-4 mr-1" />
              词库管理
            </Button>
          </Link>
          <button
            onClick={handleToggleFavorite}
            className={`flex items-center gap-1.5 p-1.5 rounded-full transition-colors ${
              isFav ? 'text-red-500 hover:bg-red-50' : 'text-text-tertiary hover:bg-bg-secondary hover:text-text-primary'
            }`}
            title={isFav ? '取消收藏' : '收藏到生词本'}
          >
            <Heart className={`w-5 h-5 ${isFav ? 'fill-current' : ''}`} />
            <span className="text-xs font-medium">收藏</span>
          </button>
          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border-2 ${
            currentItem?.mode === 'new' 
              ? 'bg-green-50 text-green-700 border-green-300' 
              : 'bg-orange-50 text-orange-700 border-orange-300'
          }`}>
            {currentItem?.mode === 'new' ? '📖 新学' : '🔄 复习'}
          </span>
          <span className="caption">{currentIndex + 1} / {items.length}</span>
        </div>
      </div>

      <div className="mb-6">
        <div className="w-full bg-bg-tertiary rounded-full h-1.5">
          <div className="bg-accent-primary h-1.5 rounded-full transition-all duration-300"
            style={{ width: `${((currentIndex + 1) / items.length) * 100}%` }}
          />
        </div>
      </div>

      {progress && currentItem?.stage !== undefined && (
        <div className="mb-4 text-center">
          <span className="inline-flex items-center px-3 py-1 rounded-full text-caption bg-accent-light text-accent-primary">
            {getStageDescription(currentItem.stage)}
          </span>
        </div>
      )}

      <div className="mb-6 perspective-1000" style={{ perspective: '1000px' }}>
        <div
          className={`relative transition-transform duration-500 cursor-pointer ${
            isFlipped ? '' : ''
          }`}
          style={{
            transformStyle: 'preserve-3d',
            transition: 'transform 0.6s cubic-bezier(0.4, 0, 0.2, 1)',
            transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
          }}
          onClick={() => setIsFlipped(!isFlipped)}
        >
          <Card
            className="p-8 text-center"
            style={{ backfaceVisibility: 'hidden' }}
          >
            <div className="flex items-center justify-center gap-3 mb-3">
              <h2 className="heading-display">{currentItem?.word}</h2>
              <button 
                onClick={handlePlayAudio}
                className="p-2 rounded-full bg-accent-light text-accent-primary hover:bg-accent-hover transition-colors"
                title="播放发音"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            </div>
            {currentItem?.phonetic && (
              <p className="text-text-secondary text-lg mb-1">{currentItem.phonetic}</p>
            )}
            {ukPhone && usPhone && (
              <p className="text-sm text-text-tertiary">
                英 {ukPhone}  美 {usPhone}
              </p>
            )}
            <p className="caption text-text-tertiary mt-4">
              点击翻转查看完整释义
            </p>
          </Card>

          <div
            className="absolute inset-0"
            style={{
              backfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
            }}
          >
            <Card className="overflow-hidden">
              <div className="flex border-b border-border overflow-x-auto">
                {[
                  { key: 'definition' as const, label: '释义', icon: FileText, has: definitions.length > 0 || currentItem?.definition },
                  { key: 'examples' as const, label: '例句', icon: BookOpen, has: examples.length > 0 || examSentences.length > 0 },
                  { key: 'phrases' as const, label: '短语', icon: Bookmark, has: phrases.length > 0 || relatedPhrases.length > 0 },
                  { key: 'synonyms' as const, label: '同义', icon: Layers, has: synonyms.length > 0 },
                  { key: 'family' as const, label: '词族', icon: Link2, has: wordFamily.length > 0 },
                  { key: 'etymology' as const, label: '词根', icon: Database, has: etymology && (etymology.roots?.length > 0 || etymology.prefixes?.length > 0 || etymology.suffixes?.length > 0) },
                  { key: 'mnemonic' as const, label: '记忆', icon: Lightbulb, has: mnemonic || sceneAssociation },
                  { key: 'similar' as const, label: '形近', icon: Settings2, has: similarWords.length > 0 },
                ].filter(t => t.has).map(tab => (
                  <button
                    key={tab.key}
                    onClick={(e) => { e.stopPropagation(); setActiveTab(tab.key); }}
                    className={`flex-1 px-4 py-3 text-sm font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      activeTab === tab.key
                        ? 'text-accent-primary border-b-2 border-accent-primary bg-accent-light/30'
                        : 'text-text-secondary hover:text-text-primary hover:bg-bg-secondary'
                    }`}
                  >
                    <tab.icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-6 min-h-[200px]">
                {activeTab === 'definition' && (
                  <div>
                    {definitions.length > 0 ? (
                      <div className="space-y-4">
                        {definitions.map((def: any, i: number) => (
                          <div key={i} className="pb-3 border-b border-border last:border-0">
                            <div className="flex items-start gap-2">
                              <span className="inline-block px-2 py-0.5 bg-accent-light text-accent-primary text-xs font-semibold rounded shrink-0">
                                {def.pos}
                              </span>
                              <span className="text-text-primary text-base">{def.cn}</span>
                            </div>
                            {def.en && (
                              <p className="text-sm text-text-tertiary mt-1 ml-12 italic">{def.en}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-text-primary text-base">{currentItem?.definition}</p>
                    )}

                    {memoryTip && (
                      <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                        <div className="flex items-start gap-2">
                          <Lightbulb className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                          <div>
                            <span className="text-xs font-semibold text-amber-700">记忆技巧</span>
                            <p className="text-sm text-amber-800 mt-1">{memoryTip}</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {antonyms.length > 0 && (
                      <div className="mt-4">
                        <h4 className="text-xs font-semibold text-text-tertiary mb-2">反义词</h4>
                        <div className="flex flex-wrap gap-2">
                          {antonyms.map((a: string, i: number) => (
                            <span key={i} className="inline-flex items-center px-3 py-1.5 bg-red-50 text-red-700 rounded-full text-sm">
                              {a}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'examples' && (
                  <div className="space-y-4">
                    {examples.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-2">例句</h4>
                        <div className="space-y-3">
                          {examples.map((ex: string, i: number) => (
                            <div key={i} className="pl-3 border-l-2 border-accent-primary">
                              <p className="text-sm text-text-primary">{ex}</p>
                              {exampleTranslations[i] && (
                                <p className="text-xs text-text-tertiary mt-1">{exampleTranslations[i]}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {examSentences.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-2">真题例句</h4>
                        <div className="space-y-3">
                          {examSentences.slice(0, 5).map((es: any, i: number) => (
                            <div key={i} className="pl-3 border-l-2 border-purple-300">
                              <p className="text-sm text-text-primary">{es.text}</p>
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                {es.year && <span className="text-xs text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">{es.year}</span>}
                                {es.type && <span className="text-xs text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">{es.type}</span>}
                                {es.paper && <span className="text-xs text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">{es.paper}</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'phrases' && (
                  <div className="space-y-3">
                    {phrases.length > 0 ? (
                      phrases.map((p: any, i: number) => (
                        <div key={i} className="p-3 bg-bg-secondary rounded-lg">
                          <p className="text-sm font-medium text-text-primary">{p.phrase}</p>
                          <p className="text-xs text-text-tertiary mt-1">{p.translation}</p>
                        </div>
                      ))
                    ) : relatedPhrases.length > 0 ? (
                      <>
                        <p className="text-xs text-text-tertiary mb-2">包含该单词的常用短语（共 {relatedPhrases.length} 条）</p>
                        {relatedPhrases.map((p: RelatedPhrase, i: number) => (
                          <div key={i} className="p-3 bg-bg-secondary rounded-lg">
                            <div className="flex items-center justify-between mb-1">
                              <p className="text-sm font-medium text-text-primary">{p.phrase}</p>
                              <div className="flex items-center gap-1">
                                {p.register && (
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                    p.register === 'informal' ? 'bg-amber-100 text-amber-700' :
                                    p.register === 'formal' ? 'bg-purple-100 text-purple-700' :
                                    'bg-gray-100 text-gray-600'
                                  }`}>
                                    {p.register === 'informal' ? '口语' : p.register === 'formal' ? '正式' : '通用'}
                                  </span>
                                )}
                              </div>
                            </div>
                            <p className="text-xs text-text-secondary mt-1">{p.meaning}</p>
                            {p.scenario && (
                              <p className="text-[10px] text-text-tertiary mt-1">📌 {p.scenario}</p>
                            )}
                            {p.examples && p.examples.length > 0 && (
                              <div className="mt-2 pt-2 border-t border-border">
                                {p.examples.slice(0, 2).map((ex, j) => (
                                  <div key={j} className="mb-1 last:mb-0">
                                    <p className="text-xs text-text-primary italic">"{ex.en}"</p>
                                    {ex.zh && <p className="text-[10px] text-text-tertiary">{ex.zh}</p>}
                                  </div>
                                ))}
                              </div>
                            )}
                            {p.tips && (
                              <div className="mt-2 pt-2 border-t border-border">
                                <p className="text-[10px] text-amber-700 bg-amber-50 px-2 py-1 rounded">💡 {p.tips}</p>
                              </div>
                            )}
                          </div>
                        ))}
                      </>
                    ) : (
                      <p className="text-sm text-text-tertiary text-center py-4">暂无相关短语</p>
                    )}
                  </div>
                )}

                {activeTab === 'synonyms' && (
                  <div className="space-y-4">
                    {synonyms.map((s: any, i: number) => (
                      <div key={i}>
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-xs font-semibold text-accent-primary bg-accent-light px-2 py-0.5 rounded">
                            {s.pos}
                          </span>
                          {s.tran && <span className="text-xs text-text-tertiary">{s.tran}</span>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {s.words.map((w: string, j: number) => (
                            <span key={j} className="inline-flex items-center gap-1 px-3 py-1.5 bg-bg-secondary rounded-full text-sm text-text-primary hover:bg-accent-light hover:text-accent-primary transition-colors cursor-pointer group">
                              {w}
                              {s.translations?.[j] && (
                                <span className="text-xs text-text-tertiary group-hover:text-text-secondary">
                                  {s.translations[j]}
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activeTab === 'family' && (
                  <div className="space-y-4">
                    {wordFamily.length > 0 ? wordFamily.map((group: any, i: number) => (
                      <div key={i}>
                        <span className="text-xs font-semibold text-accent-primary bg-accent-light px-2 py-0.5 rounded">
                          {group.pos}
                        </span>
                        <div className="mt-2 space-y-2">
                          {group.words.map((w: any, j: number) => (
                            <div key={j} className="flex items-start gap-2 pl-3 border-l-2 border-border">
                              <span className="text-sm font-medium text-text-primary">{w.word}</span>
                              <span className="text-xs text-text-tertiary">{w.translation}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )) : (
                      <p className="text-sm text-text-tertiary text-center py-4">暂无词族数据</p>
                    )}
                  </div>
                )}

                {activeTab === 'etymology' && etymology && (
                  <div className="space-y-4">
                    {/* 词根 */}
                    {etymology.roots && etymology.roots.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-accent-primary bg-accent-light/50 px-2 py-1 rounded inline-block mb-2">词根</h4>
                        <div className="space-y-2">
                          {etymology.roots.map((root: any, i: number) => (
                            <div key={i} className="p-3 bg-bg-secondary rounded-lg">
                              <div className="flex items-baseline gap-2">
                                <span className="text-sm font-bold text-accent-primary">{root.text}</span>
                                <span className="text-xs text-text-secondary">= {root.meaning}</span>
                              </div>
                              {root.examples && root.examples.length > 0 && (
                                <p className="text-xs text-text-tertiary mt-1">
                                  例：{root.examples.join('、')}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {/* 前缀 */}
                    {etymology.prefixes && etymology.prefixes.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-green-600 bg-green-100 px-2 py-1 rounded inline-block mb-2">前缀</h4>
                        <div className="space-y-2">
                          {etymology.prefixes.map((prefix: any, i: number) => (
                            <div key={i} className="p-3 bg-bg-secondary rounded-lg">
                              <div className="flex items-baseline gap-2">
                                <span className="text-sm font-bold text-green-600">{prefix.text}</span>
                                <span className="text-xs text-text-secondary">= {prefix.meaning}</span>
                              </div>
                              {prefix.examples && prefix.examples.length > 0 && (
                                <p className="text-xs text-text-tertiary mt-1">
                                  例：{prefix.examples.join('、')}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {/* 后缀 */}
                    {etymology.suffixes && etymology.suffixes.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-purple-600 bg-purple-100 px-2 py-1 rounded inline-block mb-2">后缀</h4>
                        <div className="space-y-2">
                          {etymology.suffixes.map((suffix: any, i: number) => (
                            <div key={i} className="p-3 bg-bg-secondary rounded-lg">
                              <div className="flex items-baseline gap-2">
                                <span className="text-sm font-bold text-purple-600">{suffix.text}</span>
                                <span className="text-xs text-text-secondary">= {suffix.meaning}</span>
                              </div>
                              {suffix.examples && suffix.examples.length > 0 && (
                                <p className="text-xs text-text-tertiary mt-1">
                                  例：{suffix.examples.join('、')}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'mnemonic' && (
                  <div className="space-y-4">
                    {/* 谐音记忆法 */}
                    {mnemonic?.homophone && (
                      <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                        <div className="flex items-start gap-2">
                          <span className="text-lg">🎵</span>
                          <div>
                            <h4 className="text-xs font-semibold text-amber-700 mb-1">谐音记忆</h4>
                            <p className="text-sm text-amber-800">{mnemonic.homophone}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {/* 场景联想故事 */}
                    {sceneAssociation && (
                      <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                        <div className="flex items-start gap-2">
                          <span className="text-lg">🎬</span>
                          <div>
                            <h4 className="text-xs font-semibold text-blue-700 mb-1">场景联想</h4>
                            <p className="text-sm text-blue-800">{sceneAssociation}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {/* 记忆故事 */}
                    {mnemonic?.story && (
                      <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                        <div className="flex items-start gap-2">
                          <span className="text-lg">📖</span>
                          <div>
                            <h4 className="text-xs font-semibold text-green-700 mb-1">记忆故事</h4>
                            <p className="text-sm text-green-800">{mnemonic.story}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {/* 记忆图像 */}
                    {mnemonic?.image && (
                      <div className="p-4 bg-purple-50 border border-purple-200 rounded-lg">
                        <div className="flex items-start gap-2">
                          <span className="text-lg">🖼️</span>
                          <div>
                            <h4 className="text-xs font-semibold text-purple-700 mb-1">图像联想</h4>
                            <p className="text-sm text-purple-800">{mnemonic.image}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {!mnemonic && !sceneAssociation && (
                      <p className="text-sm text-text-tertiary text-center py-4">暂无记忆技巧</p>
                    )}
                  </div>
                )}

                {activeTab === 'similar' && similarWords.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-xs text-text-tertiary mb-2">容易混淆的形近词对比</p>
                    {similarWords.map((sw: any, i: number) => (
                      <div key={i} className="p-3 bg-bg-secondary rounded-lg">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-bold text-text-primary">{sw.word}</span>
                          <span className="text-xs text-text-tertiary">{sw.meaning}</span>
                        </div>
                        <p className="text-xs text-amber-700 bg-amber-50 px-2 py-1 rounded">
                          💡 {sw.difference}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>

      <div className={`fixed left-0 right-0 bg-white/95 backdrop-blur-sm border-t border-border p-4 max-w-2xl mx-auto ${
        mobile ? 'bottom-14' : 'bottom-0'
      }`}>
        {!showResult ? (
          <div className="space-y-2">
            <div className="flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={handleForgot} isLoading={isLoading}>
                <XCircle className="w-5 h-5 mr-2" />
                不认识
              </Button>
              <Button className="flex-1" onClick={handleRemembered} isLoading={isLoading}>
                <CheckCircle className="w-5 h-5 mr-2" />
                认识
              </Button>
            </div>
            {!mobile && (
              <div className="flex justify-center gap-4 text-xs text-text-tertiary">
                <span><kbd className="px-1.5 py-0.5 bg-bg-secondary rounded text-text-secondary">Space</kbd> 翻转</span>
                <span><kbd className="px-1.5 py-0.5 bg-bg-secondary rounded text-text-secondary">←</kbd> 不认识</span>
                <span><kbd className="px-1.5 py-0.5 bg-bg-secondary rounded text-text-secondary">→</kbd> 认识</span>
                <span><kbd className="px-1.5 py-0.5 bg-bg-secondary rounded text-text-secondary">S</kbd> 发音</span>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3 ${isMastered ? 'bg-green-100' : 'bg-accent-light'}`}>
              {isMastered ? <CheckCircle className="w-6 h-6 text-green-600" /> : <RotateCw className="w-6 h-6 text-accent-primary" />}
            </div>
            <p className="text-sm text-text-primary mb-4">{resultMessage}</p>
            <div className="flex gap-2 justify-center">
              <Button onClick={handleNext} size="lg">
                {currentIndex < items.length - 1 ? '下一个' : '完成'}
              </Button>
              {currentIndex >= items.length - 1 && (
                <Button onClick={handleContinueLearning} variant="secondary" size="lg" isLoading={isLoading}>
                  🚀 继续学习
                </Button>
              )}
            </div>
            {!mobile && (
              <div className="mt-2 text-xs text-text-tertiary">
                <kbd className="px-1.5 py-0.5 bg-bg-secondary rounded text-text-secondary">N</kbd> 或 <kbd className="px-1.5 py-0.5 bg-bg-secondary rounded text-text-secondary">↓</kbd> 继续
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
