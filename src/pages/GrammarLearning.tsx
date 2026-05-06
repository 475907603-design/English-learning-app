import { useState, useEffect } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Check, X, Lightbulb, AlertCircle, Play, Star, Clock } from 'lucide-react';

interface GrammarExample {
  sentence: string;
  translation: string;
  type: string;
}

interface GrammarExercise {
  question: string;
  answer: string;
  explanation: string;
}

interface GrammarError {
  error: string;
  correct: string;
  explanation: string;
}

interface GrammarPoint {
  id: string;
  title: string;
  level: string;
  category: string;
  description: string;
  rule: string;
  structure: Record<string, string>;
  examples: GrammarExample[];
  keywords: string[];
  tips: string[];
  commonErrors: GrammarError[];
  exercises: GrammarExercise[];
}

interface GrammarStudyRecord {
  grammarId: string;
  reviewCount: number;
  correctCount: number;
  lastReviewAt: string;
  nextReviewAt: string;
  stage: number;
  isMastered: boolean;
}

type ViewMode = 'list' | 'detail' | 'exercise';

const SESSION_KEY = 'grammarLearning_session';
const STORAGE_KEY = 'grammar-study-records';

export default function GrammarLearning() {
  const [grammarPoints, setGrammarPoints] = useState<GrammarPoint[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('全部');
  const [exerciseAnswers, setExerciseAnswers] = useState<Record<number, string>>({});
  const [showAnswers, setShowAnswers] = useState<Record<number, boolean>>({});
  const [completedPoints, setCompletedPoints] = useState<Set<string>>(new Set());
  const [studyRecords, setStudyRecords] = useState<Map<string, GrammarStudyRecord>>(new Map());
  const [dueReviewCount, setDueReviewCount] = useState(0);

  useEffect(() => {
    fetch('/grammar/grammar-points.json')
      .then(res => res.json())
      .then(data => {
        setGrammarPoints(data);
        // 从 localStorage 加载学习进度
        const saved = localStorage.getItem('grammar-completed');
        if (saved) {
          setCompletedPoints(new Set(JSON.parse(saved)));
        }
        // 加载记忆曲线学习记录
        loadGrammarStudyRecords();
        
        // Try to restore session
        try {
          const savedSession = sessionStorage.getItem(SESSION_KEY);
          if (savedSession) {
            const parsed = JSON.parse(savedSession);
            if (parsed.viewMode && parsed.viewMode !== 'list') {
              setViewMode(parsed.viewMode);
              setCurrentIndex(parsed.currentIndex || 0);
              setSelectedCategory(parsed.selectedCategory || '全部');
              if (parsed.exerciseAnswers) setExerciseAnswers(parsed.exerciseAnswers);
              if (parsed.showAnswers) setShowAnswers(parsed.showAnswers);
            }
          }
        } catch (e) {
          // Session corrupt, ignore
        }
      })
      .catch(err => console.error('加载语法数据失败:', err));
  }, []);

  // Save session when state changes
  useEffect(() => {
    if (grammarPoints.length > 0 && viewMode !== 'list') {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          viewMode,
          currentIndex,
          selectedCategory,
          exerciseAnswers,
          showAnswers,
          timestamp: Date.now(),
        }));
      } catch (e) {}
    }
  }, [viewMode, currentIndex, selectedCategory, exerciseAnswers, showAnswers, grammarPoints]);

  const categories = ['全部', ...Array.from(new Set(grammarPoints.map(g => g.category)))];
  
  const filteredPoints = selectedCategory === '全部'
    ? grammarPoints
    : grammarPoints.filter(g => g.category === selectedCategory);

  const currentPoint = filteredPoints[currentIndex];

  const markAsCompleted = (id: string) => {
    const newCompleted = new Set(completedPoints);
    newCompleted.add(id);
    setCompletedPoints(newCompleted);
    localStorage.setItem('grammar-completed', JSON.stringify([...newCompleted]));
    // 同时记录学习记忆曲线
    recordGrammarReview(id, true);
  };

  const loadGrammarStudyRecords = () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const records: GrammarStudyRecord[] = JSON.parse(saved);
        const map = new Map<string, GrammarStudyRecord>();
        let dueCount = 0;
        const now = new Date().toISOString();
        for (const record of records) {
          map.set(record.grammarId, record);
          if (!record.isMastered && record.nextReviewAt <= now) {
            dueCount++;
          }
        }
        setStudyRecords(map);
        setDueReviewCount(dueCount);
      }
    } catch (e) {
      // ignore
    }
  };

  const recordGrammarReview = (grammarId: string, isCorrect: boolean) => {
    const now = new Date().toISOString();
    const existing = studyRecords.get(grammarId);
    const intervals = [1, 3, 7, 15, 30]; // days
    
    let record: GrammarStudyRecord;
    if (existing) {
      record = { ...existing };
      record.reviewCount += 1;
      if (isCorrect) {
        record.correctCount += 1;
        record.stage = Math.min(record.stage + 1, 4);
      } else {
        record.stage = Math.max(record.stage - 1, 0);
      }
    } else {
      record = {
        grammarId,
        reviewCount: 1,
        correctCount: isCorrect ? 1 : 0,
        lastReviewAt: now,
        nextReviewAt: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(), // 3小时后
        stage: isCorrect ? 1 : 0,
        isMastered: false,
      };
    }
    
    record.lastReviewAt = now;
    const nextDate = new Date();
    nextDate.setDate(nextDate.getDate() + intervals[record.stage]);
    record.nextReviewAt = nextDate.toISOString();
    record.isMastered = record.stage >= 4;
    
    const newRecords = new Map(studyRecords);
    newRecords.set(grammarId, record);
    setStudyRecords(newRecords);
    
    // 保存到localStorage
    try {
      const allRecords = Array.from(newRecords.values());
      localStorage.setItem(STORAGE_KEY, JSON.stringify(allRecords));
    } catch (e) {
      // ignore
    }
  };

  const getLevelColor = (level: string) => {
    switch (level) {
      case 'A1': return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
      case 'A2': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
      case 'B1': return 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400';
      case 'B2': return 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  // 列表视图
  if (viewMode === 'list') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 dark:from-gray-900 dark:to-gray-800 p-4">
        <div className="max-w-4xl mx-auto">
          <div className="mb-6">
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
              <BookOpen className="w-8 h-8 text-purple-600" />
              语法学习
            </h1>
            <p className="text-gray-600 dark:text-gray-400">系统学习英语语法，掌握核心规则</p>
            <div className="mt-2 flex items-center gap-4 text-sm text-gray-500">
              <span className="flex items-center gap-1">
                <Star className="w-4 h-4 text-yellow-500 fill-yellow-500" />
                已学习 {completedPoints.size}/{grammarPoints.length} 个语法点
              </span>
              {dueReviewCount > 0 && (
                <span className="flex items-center gap-1 text-orange-600">
                  <Clock className="w-4 h-4" />
                  {dueReviewCount} 个待复习
                </span>
              )}
            </div>
          </div>

          {/* 分类筛选 */}
          <div className="flex flex-wrap gap-2 mb-6">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => { setSelectedCategory(cat); setCurrentIndex(0); }}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                  selectedCategory === cat
                    ? 'bg-purple-600 text-white'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-purple-100 dark:hover:bg-gray-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* 语法点列表 */}
          <div className="space-y-3">
            {filteredPoints.map((point, idx) => (
              <div
                key={point.id}
                onClick={() => { setCurrentIndex(idx); setViewMode('detail'); }}
                className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-all cursor-pointer border border-gray-100 dark:border-gray-700"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getLevelColor(point.level)}`}>
                        {point.level}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">{point.category}</span>
                      {completedPoints.has(point.id) && (
                        <span className="text-green-500 text-xs">✓ 已学习</span>
                      )}
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{point.title}</h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{point.description}</p>
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-400 mt-2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 练习视图
  if (viewMode === 'exercise' && currentPoint) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 dark:from-gray-900 dark:to-gray-800 p-4">
        <div className="max-w-4xl mx-auto">
          <button
            onClick={() => setViewMode('detail')}
            className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white mb-6"
          >
            <ChevronLeft className="w-5 h-5" />
            返回语法详情
          </button>

          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
            练习：{currentPoint.title}
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mb-6">填入正确答案，检验你的学习成果</p>

          <div className="space-y-6">
            {currentPoint.exercises.map((ex, idx) => (
              <div key={idx} className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm">
                <p className="text-lg font-medium text-gray-900 dark:text-white mb-4">
                  {idx + 1}. {ex.question}
                </p>
                
                <div className="space-y-3">
                  <input
                    type="text"
                    value={exerciseAnswers[idx] || ''}
                    onChange={e => setExerciseAnswers({ ...exerciseAnswers, [idx]: e.target.value })}
                    className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    placeholder="输入你的答案..."
                  />
                  
                  <button
                    onClick={() => setShowAnswers({ ...showAnswers, [idx]: true })}
                    className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors"
                  >
                    查看答案
                  </button>

                  {showAnswers[idx] && (
                    <div className="mt-4 p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                      <div className="flex items-center gap-2 mb-2">
                        {exerciseAnswers[idx]?.trim().toLowerCase() === ex.answer.toLowerCase() ? (
                          <>
                            <Check className="w-5 h-5 text-green-500" />
                            <span className="text-green-600 dark:text-green-400 font-medium">正确！</span>
                          </>
                        ) : (
                          <>
                            <X className="w-5 h-5 text-red-500" />
                            <span className="text-red-600 dark:text-red-400 font-medium">正确答案：{ex.answer}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm text-gray-600 dark:text-gray-400">{ex.explanation}</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={() => {
              markAsCompleted(currentPoint.id);
              setViewMode('list');
            }}
            className="mt-6 w-full py-3 bg-green-600 text-white rounded-xl font-medium hover:bg-green-700 transition-colors"
          >
            完成练习并返回
          </button>
        </div>
      </div>
    );
  }

  // 详情视图
  if (viewMode === 'detail' && currentPoint) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 to-pink-50 dark:from-gray-900 dark:to-gray-800 p-4">
        <div className="max-w-4xl mx-auto">
          <button
            onClick={() => setViewMode('list')}
            className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white mb-6"
          >
            <ChevronLeft className="w-5 h-5" />
            返回列表
          </button>

          {/* 标题 */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
            <div className="flex items-center gap-3 mb-3">
              <span className={`px-3 py-1 rounded-full text-sm font-medium ${getLevelColor(currentPoint.level)}`}>
                {currentPoint.level}
              </span>
              <span className="text-sm text-gray-500 dark:text-gray-400">{currentPoint.category}</span>
            </div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{currentPoint.title}</h2>
            <p className="text-gray-600 dark:text-gray-400">{currentPoint.description}</p>
            <div className="mt-3 p-3 bg-purple-50 dark:bg-purple-900/30 rounded-lg">
              <p className="text-purple-800 dark:text-purple-300 font-medium">核心规则：{currentPoint.rule}</p>
            </div>
          </div>

          {/* 句型结构 */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-purple-600" />
              句型结构
            </h3>
            <div className="space-y-2">
              {Object.entries(currentPoint.structure).map(([key, value]) => (
                <div key={key} className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-700 rounded-lg">
                  <span className="font-medium text-purple-600 dark:text-purple-400 min-w-[100px]">{key}:</span>
                  <code className="text-gray-700 dark:text-gray-300 font-mono">
                    {typeof value === 'string' ? value : JSON.stringify(value)}
                  </code>
                </div>
              ))}
            </div>
          </div>

          {/* 例句 */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">经典例句</h3>
            <div className="space-y-3">
              {currentPoint.examples.map((ex, idx) => (
                <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 rounded">
                      {ex.type}
                    </span>
                  </div>
                  <p className="text-gray-900 dark:text-white font-medium">{ex.sentence}</p>
                  <p className="text-gray-600 dark:text-gray-400 text-sm mt-1">{ex.translation}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 常见错误 */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-red-500" />
              常见错误
            </h3>
            <div className="space-y-3">
              {currentPoint.commonErrors.map((err, idx) => (
                <div key={idx} className="p-4 bg-red-50 dark:bg-red-900/20 rounded-lg">
                  <div className="flex items-center gap-2 mb-2">
                    <X className="w-4 h-4 text-red-500" />
                    <span className="text-red-600 dark:text-red-400 line-through">{err.error}</span>
                  </div>
                  <div className="flex items-center gap-2 mb-2">
                    <Check className="w-4 h-4 text-green-500" />
                    <span className="text-green-600 dark:text-green-400 font-medium">{err.correct}</span>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">{err.explanation}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 学习技巧 */}
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <Lightbulb className="w-5 h-5 text-yellow-500" />
              学习技巧
            </h3>
            <ul className="space-y-2">
              {currentPoint.tips.map((tip, idx) => (
                <li key={idx} className="flex items-start gap-2 text-gray-700 dark:text-gray-300">
                  <span className="text-yellow-500 mt-1">•</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* 操作按钮 */}
          <div className="flex gap-3">
            <button
              onClick={() => setViewMode('exercise')}
              className="flex-1 py-3 bg-purple-600 text-white rounded-xl font-medium hover:bg-purple-700 transition-colors flex items-center justify-center gap-2"
            >
              <Play className="w-5 h-5" />
              开始练习
            </button>
            <button
              onClick={() => markAsCompleted(currentPoint.id)}
              className="flex-1 py-3 bg-green-600 text-white rounded-xl font-medium hover:bg-green-700 transition-colors"
            >
              标记为已学习
            </button>
          </div>

          {/* 导航 */}
          <div className="flex justify-between mt-6">
            <button
              onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
              disabled={currentIndex === 0}
              className="px-4 py-2 bg-white dark:bg-gray-800 rounded-lg disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
              上一个
            </button>
            <button
              onClick={() => setCurrentIndex(Math.min(filteredPoints.length - 1, currentIndex + 1))}
              disabled={currentIndex === filteredPoints.length - 1}
              className="px-4 py-2 bg-white dark:bg-gray-800 rounded-lg disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              下一个
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
