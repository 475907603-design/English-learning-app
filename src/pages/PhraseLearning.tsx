import { useState, useEffect } from 'react';
import { getAllPhrases, getPhrasesByCategory, recordPhraseReview, getPhraseStudyRecord, getDuePhraseReviews, type PhraseStudyRecord } from '@/db';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { speak } from '@/lib/utils';
import { Volume2, ChevronLeft, ChevronRight, Tag, ArrowLeft, Lightbulb, MapPin, BookOpen, MessageSquare, RotateCw, Star, StarOff, Play, Dumbbell, Check, X, BookCheck, BookOpen as BookOpenIcon, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { Phrase } from '@/types';

const CATEGORIES = [
  { id: 'all', label: '全部', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'daily', label: '日常用语', icon: <MessageSquare className="w-4 h-4" /> },
  { id: 'work', label: '商务工作', icon: <MapPin className="w-4 h-4" /> },
  { id: 'travel', label: '旅行出行', icon: <Tag className="w-4 h-4" /> },
];

const REGISTER_LABELS: Record<string, string> = {
  informal: '非正式',
  neutral: '中性',
  formal: '正式',
};

const REGISTER_COLORS: Record<string, string> = {
  informal: 'bg-amber-100 text-amber-700',
  neutral: 'bg-blue-100 text-blue-700',
  formal: 'bg-purple-100 text-purple-700',
};

const MASTERY_LABELS: Record<number, string> = {
  0: '未学习',
  1: '初识',
  2: '了解',
  3: '熟悉',
  4: '掌握',
  5: '精通',
};

type ViewMode = 'learn' | 'detail';

const SESSION_KEY = 'phraseLearning_session';

export function PhraseLearning() {
  const [phrases, setPhrases] = useState<Phrase[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [viewMode, setViewMode] = useState<ViewMode>('learn');
  const [favorites, setFavorites] = useState<Set<number>>(new Set());
  const [studyRecords, setStudyRecords] = useState<Map<number, PhraseStudyRecord>>(new Map());
  const [dueReviewCount, setDueReviewCount] = useState(0);
  const [isReviewMode, setIsReviewMode] = useState(false);
  const navigate = useNavigate();

  useEffect(() => { loadPhrases(); }, [selectedCategory]);

  // Save session whenever state changes
  useEffect(() => {
    if (phrases.length > 0) {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          phrases,
          currentIndex,
          viewMode,
          selectedCategory,
          timestamp: Date.now(),
        }));
      } catch (e) {
        // sessionStorage full, ignore
      }
    }
  }, [phrases, currentIndex, viewMode, selectedCategory]);

  const loadPhrases = async () => {
    // Try to restore session first
    try {
      const savedSession = sessionStorage.getItem(SESSION_KEY);
      if (savedSession) {
        const parsed = JSON.parse(savedSession);
        if (parsed.phrases && parsed.phrases.length > 0 && parsed.selectedCategory === selectedCategory) {
          setPhrases(parsed.phrases);
          setCurrentIndex(parsed.currentIndex || 0);
          setViewMode(parsed.viewMode || 'learn');
          // Load favorites from IndexedDB
          try {
            const saved = localStorage.getItem('phrase_favorites');
            if (saved) setFavorites(new Set(JSON.parse(saved)));
          } catch {}
          // Load study records
          const records: Map<number, PhraseStudyRecord> = new Map();
          for (const phrase of parsed.phrases) {
            if (phrase.id) {
              const record = await getPhraseStudyRecord(phrase.id);
              if (record) records.set(phrase.id, record);
            }
          }
          setStudyRecords(records);
          return; // Use saved session
        }
      }
    } catch (e) {
      // Session corrupt, proceed with fresh load
    }

    // Fresh load - prioritize due reviews
    const dueReviews = await getDuePhraseReviews();
    setDueReviewCount(dueReviews.length);
    
    let data: Phrase[];
    if (dueReviews.length > 0) {
      // Load phrases that are due for review first
      const duePhraseIds = dueReviews.map(r => r.phraseId);
      const allPhrases = selectedCategory === 'all' ? await getAllPhrases() : await getPhrasesByCategory(selectedCategory);
      const duePhrases = allPhrases.filter(p => p.id && duePhraseIds.includes(p.id));
      const otherPhrases = allPhrases.filter(p => !p.id || !duePhraseIds.includes(p.id));
      // Due reviews first, then others
      data = [...duePhrases, ...otherPhrases];
      setIsReviewMode(true);
    } else {
      data = selectedCategory === 'all' ? await getAllPhrases() : await getPhrasesByCategory(selectedCategory);
      setIsReviewMode(false);
    }
    
    setPhrases(data);
    setCurrentIndex(0);
    setViewMode('learn');
    // Load favorites from IndexedDB
    try {
      const saved = localStorage.getItem('phrase_favorites');
      if (saved) setFavorites(new Set(JSON.parse(saved)));
    } catch {}
    // Load study records
    const records: Map<number, PhraseStudyRecord> = new Map();
    for (const phrase of data) {
      if (phrase.id) {
        const record = await getPhraseStudyRecord(phrase.id);
        if (record) records.set(phrase.id, record);
      }
    }
    setStudyRecords(records);
  };

  const currentPhrase = phrases[currentIndex];
  const currentStudyRecord = currentPhrase?.id ? studyRecords.get(currentPhrase.id) : null;

  const handlePlayAudio = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (currentPhrase) speak(currentPhrase.phrase);
  };

  const handlePrevious = () => {
    if (currentIndex > 0) { setCurrentIndex(currentIndex - 1); setViewMode('learn'); }
  };

  const handleNext = () => {
    if (currentIndex < phrases.length - 1) { setCurrentIndex(currentIndex + 1); setViewMode('learn'); }
  };

  const handleKnow = async () => {
    if (!currentPhrase) return;
    await recordPhraseReview(currentPhrase.id!, currentPhrase.phrase, true);
    const record = await getPhraseStudyRecord(currentPhrase.id!);
    if (record && currentPhrase.id) {
      setStudyRecords(prev => new Map(prev).set(currentPhrase.id!, record));
    }
    handleNext();
  };

  const handleDontKnow = async () => {
    if (!currentPhrase) return;
    await recordPhraseReview(currentPhrase.id!, currentPhrase.phrase, false);
    const record = await getPhraseStudyRecord(currentPhrase.id!);
    if (record && currentPhrase.id) {
      setStudyRecords(prev => new Map(prev).set(currentPhrase.id!, record));
    }
    setViewMode('detail');
  };

  const toggleFavorite = () => {
    if (!currentPhrase) return;
    const newFavorites = new Set(favorites);
    if (newFavorites.has(currentPhrase.id!)) {
      newFavorites.delete(currentPhrase.id!);
    } else {
      newFavorites.add(currentPhrase.id!);
    }
    setFavorites(newFavorites);
    localStorage.setItem('phrase_favorites', JSON.stringify([...newFavorites]));
  };

  const highlightPhraseInExample = (sentence: string, phrase: string) => {
    const words = phrase.toLowerCase().split(' ');
    if (words.length === 0) return null;
    
    const lowerSentence = sentence.toLowerCase();
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    
    for (const word of words) {
      const regex = new RegExp(`\\b${word}\\b`, 'gi');
      let match;
      while ((match = regex.exec(lowerSentence)) !== null) {
        if (match.index > lastIndex) {
          parts.push(sentence.slice(lastIndex, match.index));
        }
        parts.push(
          <span key={match.index} className="text-accent-primary font-semibold">
            {sentence.slice(match.index, match.index + match[0].length)}
          </span>
        );
        lastIndex = match.index + match[0].length;
      }
    }
    
    if (parts.length === 0) return null;
    
    if (lastIndex < sentence.length) {
      parts.push(sentence.slice(lastIndex));
    }
    
    return (
      <p className="text-xs text-text-tertiary mt-1">
        <span className="font-medium text-text-secondary">关键词：</span>
        {parts}
      </p>
    );
  };

  const renderMasteryBadge = () => {
    if (!currentStudyRecord) {
      return <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-500">未学习</span>;
    }
    const stage = currentStudyRecord.stage;
    const isMastered = currentStudyRecord.isMastered;
    return (
      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
        isMastered ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
      }`}>
        {MASTERY_LABELS[stage] || '未学习'} · {currentStudyRecord.reviewCount}次
      </span>
    );
  };

  // Learn mode - flip card style
  const renderLearnMode = () => {
    if (!currentPhrase) return null;
    const isFav = favorites.has(currentPhrase.id!);

    return (
      <div className="space-y-4">
        {/* Top info bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
              CATEGORIES.find(c => c.id === currentPhrase.category) 
                ? 'bg-accent-light text-accent-primary'
                : 'bg-bg-tertiary text-text-tertiary'
            }`}>
              {CATEGORIES.find(c => c.id === currentPhrase.category)?.label || currentPhrase.category}
            </span>
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${REGISTER_COLORS[currentPhrase.register || 'neutral'] || 'bg-gray-100 text-gray-600'}`}>
              {REGISTER_LABELS[currentPhrase.register || 'neutral'] || '中性'}
            </span>
            {renderMasteryBadge()}
          </div>
          <button onClick={toggleFavorite} className="p-1 hover:bg-bg-tertiary rounded transition-colors">
            {isFav 
              ? <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
              : <StarOff className="w-5 h-5 text-text-tertiary" />
            }
          </button>
        </div>

        {/* Main phrase */}
        <div className="py-4">
          <h2 className="text-3xl font-bold text-text-primary text-center mb-3">
            {currentPhrase.phrase}
          </h2>
          <button onClick={handlePlayAudio} className="inline-flex items-center gap-2 px-4 py-2 bg-accent-light text-accent-primary rounded-lg hover:bg-accent-hover hover:text-white transition-colors mx-auto">
            <Volume2 className="w-5 h-5" />播放发音
          </button>
        </div>

        {/* Action buttons */}
        <div className="space-y-3 border-t border-border pt-4">
          <Button className="w-full" onClick={() => setViewMode('detail')}>
            <Lightbulb className="w-4 h-4 mr-2" />查看释义和例句
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" className="bg-green-50 text-green-700 hover:bg-green-100 border-green-200" onClick={handleKnow}>
              <Check className="w-4 h-4 mr-1" />认识
            </Button>
            <Button variant="secondary" className="bg-red-50 text-red-700 hover:bg-red-100 border-red-200" onClick={handleDontKnow}>
              <X className="w-4 h-4 mr-1" />不认识
            </Button>
          </div>
        </div>
      </div>
    );
  };

  // Detail mode - full info
  const renderDetailMode = () => {
    if (!currentPhrase) return null;
    const isFav = favorites.has(currentPhrase.id!);

    return (
      <div className="space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
              CATEGORIES.find(c => c.id === currentPhrase.category) 
                ? 'bg-accent-light text-accent-primary'
                : 'bg-bg-tertiary text-text-tertiary'
            }`}>
              {CATEGORIES.find(c => c.id === currentPhrase.category)?.label || currentPhrase.category}
            </span>
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${REGISTER_COLORS[currentPhrase.register || 'neutral'] || 'bg-gray-100 text-gray-600'}`}>
              {REGISTER_LABELS[currentPhrase.register || 'neutral'] || '中性'}
            </span>
            {renderMasteryBadge()}
          </div>
          <button onClick={toggleFavorite} className="p-1 hover:bg-bg-tertiary rounded transition-colors">
            {isFav 
              ? <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
              : <StarOff className="w-5 h-5 text-text-tertiary" />
            }
          </button>
        </div>

        {/* Phrase + Audio */}
        <div className="text-center py-2">
          <h2 className="text-2xl font-bold text-text-primary mb-2">{currentPhrase.phrase}</h2>
          <button onClick={handlePlayAudio} className="inline-flex items-center gap-1 px-3 py-1 bg-accent-light text-accent-primary rounded-lg hover:bg-accent-hover hover:text-white transition-colors text-sm">
            <Volume2 className="w-4 h-4" />播放
          </button>
        </div>

        {/* Meaning */}
        <div className="bg-accent-light rounded-lg p-4">
          <p className="text-xs font-semibold text-accent-primary mb-1">中文释义</p>
          <p className="text-xl text-accent-primary font-medium">{currentPhrase.meaning}</p>
          {currentPhrase.literalMeaning && (
            <p className="text-sm text-text-tertiary mt-1">{currentPhrase.literalMeaning}</p>
          )}
        </div>

        {/* Scenario */}
        {currentPhrase.scenario && (
          <div className="bg-blue-50 rounded-lg p-4">
            <p className="text-xs font-semibold text-blue-600 mb-1 flex items-center gap-1">
              <MapPin className="w-3 h-3" />使用场景
            </p>
            <p className="text-sm text-blue-800">{currentPhrase.scenario}</p>
          </div>
        )}

        {/* Examples */}
        {currentPhrase.examples && currentPhrase.examples.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-text-tertiary mb-2 flex items-center gap-1">
              <MessageSquare className="w-3 h-3" />例句 ({currentPhrase.examples.length})
            </p>
            <div className="space-y-3">
              {currentPhrase.examples.map((ex, i) => (
                <div key={i} className="bg-bg-secondary rounded-lg p-3">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <p className="text-sm text-text-primary italic flex-1">"{ex.en}"</p>
                    <button 
                      onClick={(e) => { e.stopPropagation(); speak(ex.en); }}
                      className="p-1 hover:bg-bg-tertiary rounded transition-colors flex-shrink-0"
                      title="播放例句发音"
                    >
                      <Play className="w-4 h-4 text-accent-primary" />
                    </button>
                  </div>
                  {ex.zh && <p className="text-xs text-text-tertiary">{ex.zh}</p>}
                  <div className="mt-1">
                    {highlightPhraseInExample(ex.en, currentPhrase.phrase)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tips */}
        {currentPhrase.tips && (
          <div className="bg-amber-50 rounded-lg p-4">
            <p className="text-xs font-semibold text-amber-600 mb-1 flex items-center gap-1">
              <Lightbulb className="w-3 h-3" />用法提示
            </p>
            <p className="text-sm text-amber-800">{currentPhrase.tips}</p>
          </div>
        )}

        {/* Action buttons */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" className="bg-green-50 text-green-700 hover:bg-green-100 border-green-200" onClick={handleKnow}>
              <Check className="w-4 h-4 mr-1" />认识，下一个
            </Button>
            <Button className="bg-red-50 text-red-700 hover:bg-red-100 border-red-200" onClick={() => {}}>
              <BookCheck className="w-4 h-4 mr-1" />加入复习
            </Button>
          </div>
          <Button variant="secondary" className="w-full" onClick={() => setViewMode('learn')}>
            <RotateCw className="w-4 h-4 mr-2" />返回学习模式
          </Button>
        </div>
      </div>
    );
  };

  if (phrases.length === 0) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <div className="flex items-center justify-between mb-6">
          <button onClick={() => navigate(-1)} className="btn-ghost"><ArrowLeft className="w-5 h-5 mr-2" />返回</button>
        </div>
        <p className="body-text">暂无短语数据</p>
        <p className="caption mt-2">请先在词库中安装短语数据</p>
        <Button variant="secondary" className="mt-6" onClick={() => navigate('/banks')}>
          <BookOpenIcon className="w-4 h-4 mr-2" />前往词库
        </Button>
      </div>
    );
  }

  // Stats
  const learnedCount = studyRecords.size;
  const masteredCount = Array.from(studyRecords.values()).filter(r => r.isMastered).length;

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => navigate(-1)} className="btn-ghost"><ArrowLeft className="w-5 h-5 mr-2" />返回</button>
        <div className="flex items-center gap-3">
          <span className="caption">{currentIndex + 1} / {phrases.length}</span>
          <Button variant="ghost" size="sm" onClick={() => navigate('/phrases/exercise')}>
            <Dumbbell className="w-4 h-4 mr-1" />练习
          </Button>
        </div>
      </div>

      {/* Stats bar */}
      <div className="flex items-center gap-4 mb-4 p-3 bg-bg-secondary rounded-lg">
        <div className="flex-1 text-center">
          <p className="text-lg font-bold text-accent-primary">{phrases.length}</p>
          <p className="text-xs text-text-tertiary">总短语</p>
        </div>
        <div className="flex-1 text-center">
          <p className="text-lg font-bold text-blue-600">{learnedCount}</p>
          <p className="text-xs text-text-tertiary">已学习</p>
        </div>
        <div className="flex-1 text-center">
          <p className="text-lg font-bold text-green-600">{masteredCount}</p>
          <p className="text-xs text-text-tertiary">已掌握</p>
        </div>
        <div className="flex-1 text-center">
          <p className="text-lg font-bold text-text-primary">{phrases.length > 0 ? Math.round((learnedCount / phrases.length) * 100) : 0}%</p>
          <p className="text-xs text-text-tertiary">进度</p>
        </div>
      </div>

      {/* Review mode indicator */}
      {isReviewMode && dueReviewCount > 0 && (
        <div className="mb-4 p-3 bg-orange-50 border border-orange-200 rounded-lg flex items-center gap-2">
          <Clock className="w-4 h-4 text-orange-500" />
          <span className="text-sm text-orange-700">
            📚 复习模式：有 <strong>{dueReviewCount}</strong> 个短语到期需要复习，优先展示
          </span>
        </div>
      )}

      {/* Category filter */}
      <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
        {CATEGORIES.map(category => (
          <button
            key={category.id}
            onClick={() => setSelectedCategory(category.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              selectedCategory === category.id
                ? 'bg-accent-primary text-white'
                : 'bg-bg-secondary text-text-secondary hover:bg-bg-tertiary'
            }`}
          >
            {category.icon}{category.label}
          </button>
        ))}
      </div>

      {/* Progress bar */}
      <div className="w-full bg-bg-tertiary rounded-full h-1.5 mb-6">
        <div className="bg-accent-primary h-1.5 rounded-full transition-all"
          style={{ width: `${((currentIndex + 1) / phrases.length) * 100}%` }}
        />
      </div>

      {/* Card */}
      <Card className="mb-6 p-6">
        {viewMode === 'learn' ? renderLearnMode() : renderDetailMode()}
      </Card>

      {/* Navigation */}
      <div className="flex gap-4 mb-4">
        <Button variant="secondary" size="lg" className="flex-1" onClick={handlePrevious} disabled={currentIndex === 0}>
          <ChevronLeft className="w-5 h-5 mr-2" />上一个
        </Button>
        <Button size="lg" className="flex-1" onClick={handleNext} disabled={currentIndex === phrases.length - 1}>
          下一个<ChevronRight className="w-5 h-5 ml-2" />
        </Button>
      </div>

      {/* Exercise entry */}
      <Button variant="secondary" className="w-full mt-4" onClick={() => navigate('/phrases/exercise')}>
        <Dumbbell className="w-4 h-4 mr-2" />短语专项练习
      </Button>
    </div>
  );
}
