import { useState, useEffect } from 'react';
import { getAllErrorRecords, removeFromErrorNotebook, getWordById, createStudyRecord, getStudyRecordByWordId } from '@/db';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AlertTriangle, Trash2, Volume2, BookOpen, Search, RotateCw, CheckCircle, RotateCcw, Brain } from 'lucide-react';
import { Link } from 'react-router-dom';
import { speak, formatDateTime } from '@/lib/utils';
import type { ErrorRecord, Word } from '@/types';

interface ErrorRecordWithWord extends ErrorRecord {
  wordData?: Word;
  studyRecord?: {
    id?: number;
    stage: number;
    nextReviewAt: string;
    reviewCount: number;
    isMastered: boolean;
  };
}

export function ErrorNotebook() {
  const [errors, setErrors] = useState<ErrorRecordWithWord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBank, setSelectedBank] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'time' | 'count' | 'review'>('time');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [reviewMode, setReviewMode] = useState(false);
  const [currentReviewIndex, setCurrentReviewIndex] = useState(0);

  useEffect(() => {
    loadErrors();
  }, []);

  const loadErrors = async () => {
    setIsLoading(true);
    try {
      const records = await getAllErrorRecords();
      const enriched: ErrorRecordWithWord[] = [];
      for (const record of records) {
        const wordData = await getWordById(record.wordId);
        const studyRecord = await getStudyRecordByWordId(record.wordId);
        enriched.push({ 
          ...record, 
          wordData: wordData || undefined,
          studyRecord: studyRecord ? {
            id: studyRecord.id,
            stage: studyRecord.stage,
            nextReviewAt: studyRecord.nextReviewAt,
            reviewCount: studyRecord.reviewCount,
            isMastered: studyRecord.isMastered,
          } : undefined,
        });
      }
      setErrors(enriched);
    } catch (error) {
      console.error('Failed to load error records:', error);
    }
    setIsLoading(false);
  };

  const handleRemove = async (wordId: number) => {
    await removeFromErrorNotebook(wordId);
    setErrors(prev => prev.filter(e => e.wordId !== wordId));
  };

  const handleStartReview = async (wordId: number, correct: boolean) => {
    try {
      if (correct) {
        // 答对了，提升记忆曲线stage
        const existing = await getStudyRecordByWordId(wordId);
        if (existing) {
          const intervals = [20 * 60 * 1000, 30 * 60 * 1000, 12 * 60 * 60 * 1000, 1 * 24 * 60 * 60 * 1000, 2 * 24 * 60 * 60 * 1000, 4 * 24 * 60 * 60 * 1000, 7 * 24 * 60 * 60 * 1000, 15 * 24 * 60 * 60 * 1000];
          const newStage = Math.min(existing.stage + 1, 7);
          const nextReviewAt = new Date(Date.now() + intervals[newStage]).toISOString();
          await createStudyRecord({
            wordId,
            bankId: existing.bankId,
            stage: newStage,
            nextReviewAt,
            lastReviewAt: new Date().toISOString(),
            reviewCount: existing.reviewCount + 1,
            isMastered: newStage >= 7,
            createdAt: new Date().toISOString(),
          });
        } else {
          // 没有记录就创建一个
          const nextReviewAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
          await createStudyRecord({
            wordId,
            bankId: errors.find(e => e.wordId === wordId)?.bankId || 'unknown',
            stage: 0,
            nextReviewAt,
            lastReviewAt: new Date().toISOString(),
            reviewCount: 1,
            isMastered: false,
            createdAt: new Date().toISOString(),
          });
        }
        
        // 答对了就移除错题本记录
        await removeFromErrorNotebook(wordId);
        setErrors(prev => prev.filter(e => e.wordId !== wordId));
      } else {
        // 答错了，重置记忆曲线
        const existing = await getStudyRecordByWordId(wordId);
        if (existing) {
          await createStudyRecord({
            wordId,
            bankId: existing.bankId,
            stage: 0,
            nextReviewAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
            lastReviewAt: new Date().toISOString(),
            reviewCount: existing.reviewCount + 1,
            isMastered: false,
            createdAt: new Date().toISOString(),
          });
        }
      }
    } catch (error) {
      console.error('Failed to update study record:', error);
    }
    
    // 下一个复习
    setCurrentReviewIndex(prev => prev + 1);
  };

  const handlePlayAudio = (word: string) => {
    speak(word);
  };

  const bankIds = [...new Set(errors.map(e => e.bankId))];

  let filteredErrors = errors.filter(e => {
    const matchesBank = selectedBank === 'all' || e.bankId === selectedBank;
    const matchesSearch = !searchQuery ||
      e.word.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.correctAnswer.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesBank && matchesSearch;
  });

  if (sortBy === 'count') {
    filteredErrors = [...filteredErrors].sort((a, b) => b.errorCount - a.errorCount);
  } else if (sortBy === 'review') {
    // 按记忆曲线复习优先级排序
    const now = Date.now();
    filteredErrors = [...filteredErrors].sort((a, b) => {
      // 有复习记录且已到期的排前面
      const aDue = a.studyRecord && new Date(a.studyRecord.nextReviewAt).getTime() <= now;
      const bDue = b.studyRecord && new Date(b.studyRecord.nextReviewAt).getTime() <= now;
      if (aDue && !bDue) return -1;
      if (!aDue && bDue) return 1;
      if (aDue && bDue) {
        return new Date(a.studyRecord!.nextReviewAt).getTime() - new Date(b.studyRecord!.nextReviewAt).getTime();
      }
      // 其他按错误次数排序
      return b.errorCount - a.errorCount;
    });
  }

  const totalErrors = errors.reduce((sum, e) => sum + e.errorCount, 0);
  const highFrequencyErrors = errors.filter(e => e.errorCount >= 3);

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

  const dueForReview = errors.filter(e => {
    if (!e.studyRecord) return false;
    return new Date(e.studyRecord.nextReviewAt).getTime() <= Date.now();
  });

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
          <h2 className="heading-display">错题本</h2>
          <p className="body-text mt-1">共 {errors.length} 个错词，累计错误 {totalErrors} 次</p>
          {dueForReview.length > 0 && (
            <p className="text-sm text-orange-600 mt-1 flex items-center gap-1">
              <Brain className="w-4 h-4" />
              {dueForReview.length} 个错词到期需要复习
            </p>
          )}
        </div>
        <div className="flex gap-2">
          {dueForReview.length > 0 && (
            <Button variant="primary" size="sm" onClick={() => {
              setReviewMode(true);
              setCurrentReviewIndex(0);
            }}>
              <RotateCcw className="w-4 h-4 mr-1" />
              记忆曲线复习
            </Button>
          )}
          <Link to="/spelling">
            <Button variant="secondary" size="sm">
              <RotateCw className="w-4 h-4 mr-1" />
              重新练习
            </Button>
          </Link>
        </div>
      </div>

      {/* Review Mode */}
      {reviewMode && filteredErrors.length > currentReviewIndex && (
        <Card className="border-accent-primary bg-accent-light/20">
          <CardContent className="p-6 text-center">
            <p className="caption mb-4">记忆曲线复习 - 错题本第 {currentReviewIndex + 1} / {filteredErrors.length} 题</p>
            <h3 className="text-3xl font-bold text-text-primary mb-2">
              {filteredErrors[currentReviewIndex]?.word}
            </h3>
            <p className="text-text-secondary mb-4">
              {filteredErrors[currentReviewIndex]?.wordData?.phonetic || ''}
            </p>
            <button
              onClick={() => speak(filteredErrors[currentReviewIndex]?.word || '')}
              className="p-3 rounded-full bg-accent-light text-accent-primary hover:bg-accent-primary hover:text-white transition-colors mb-4"
            >
              <Volume2 className="w-6 h-6" />
            </button>
            
            {filteredErrors[currentReviewIndex]?.wordData && (
              <div className="mb-4 p-3 bg-white dark:bg-gray-800 rounded-lg">
                <p className="text-sm text-text-tertiary mb-1">释义</p>
                <p className="text-text-primary">
                  {filteredErrors[currentReviewIndex].wordData.definitions?.map((d, i) => (
                    <span key={i}>{d.cn}{i < (filteredErrors[currentReviewIndex].wordData?.definitions?.length || 0) - 1 ? '；' : ''}</span>
                  )) || filteredErrors[currentReviewIndex].wordData.definition}
                </p>
              </div>
            )}
            
            <div className="flex gap-3 justify-center mt-4">
              <Button
                variant="ghost"
                size="lg"
                onClick={() => handleStartReview(filteredErrors[currentReviewIndex].wordId, false)}
              >
                <AlertTriangle className="w-4 h-4 mr-1" /> 不认识
              </Button>
              <Button
                size="lg"
                onClick={() => handleStartReview(filteredErrors[currentReviewIndex].wordId, true)}
              >
                <CheckCircle className="w-4 h-4 mr-1" /> 认识
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {reviewMode && currentReviewIndex >= filteredErrors.length && (
        <div className="text-center py-12">
          <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-4" />
          <h3 className="text-xl font-bold mb-2">复习完成！</h3>
          <p className="text-text-secondary mb-4">你已完成本轮错题本复习</p>
          <Button onClick={() => {
            setReviewMode(false);
            setCurrentReviewIndex(0);
            loadErrors();
          }}>返回错题本</Button>
        </div>
      )}

      {errors.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-20 h-20 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle className="w-10 h-10 text-green-500" />
          </div>
          <h3 className="heading-title mb-2">暂无错题</h3>
          <p className="body-text mb-6">拼写练习中答错的单词会自动记录在这里</p>
          <Link to="/spelling">
            <Button>
              <BookOpen className="w-5 h-5 mr-2" />
              开始拼写练习
            </Button>
          </Link>
        </div>
      ) : (
        <>
          {highFrequencyErrors.length > 0 && (
            <Card className="border-amber-200 bg-amber-50/50">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-amber-800">
                      有 {highFrequencyErrors.length} 个高频错词（错误3次以上）
                    </p>
                    <p className="text-xs text-amber-600 mt-1">
                      {highFrequencyErrors.slice(0, 5).map(e => e.word).join('、')}
                      {highFrequencyErrors.length > 5 ? '...' : ''}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
              <input
                type="text"
                placeholder="搜索单词..."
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
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as 'time' | 'count' | 'review')}
              className="input w-auto min-w-[120px]"
            >
              <option value="time">按时间排序</option>
              <option value="count">按错误次数</option>
              <option value="review">按复习优先级</option>
            </select>
          </div>

          <div className="space-y-3">
            {filteredErrors.map(err => (
              <Card key={err.id} hover>
                <CardContent className="p-4">
                  <div
                    className="flex items-start justify-between gap-4 cursor-pointer"
                    onClick={() => setExpandedId(expandedId === err.id ? null : err.id ?? null)}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-lg font-bold text-text-primary">{err.word}</span>
                        <button
                          onClick={e => { e.stopPropagation(); handlePlayAudio(err.word); }}
                          className="p-1.5 rounded-full hover:bg-accent-light text-accent-primary transition-colors"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                        <span className="text-xs px-2 py-0.5 bg-accent-light text-accent-primary rounded">
                          {bankNameMap[err.bankId] || err.bankId}
                        </span>
                        {err.errorCount >= 3 && (
                          <span className="text-xs px-2 py-0.5 bg-red-100 text-red-600 rounded font-medium">
                            高频错词
                          </span>
                        )}
                        {err.studyRecord && (
                          <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                            err.studyRecord.isMastered ? 'bg-green-100 text-green-600' :
                            new Date(err.studyRecord.nextReviewAt).getTime() <= Date.now() ? 'bg-orange-100 text-orange-600' :
                            'bg-blue-50 text-blue-600'
                          }`}>
                            {err.studyRecord.isMastered ? '🧠 已掌握' : 
                             new Date(err.studyRecord.nextReviewAt).getTime() <= Date.now() ? '📅 待复习' : 
                             `记忆阶段 ${err.studyRecord.stage + 1}/8`}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-4 text-sm text-text-secondary">
                        <span>错误 <strong className="text-danger">{err.errorCount}</strong> 次</span>
                        <span>最近错误: {formatDateTime(err.lastErrorAt)}</span>
                        {err.studyRecord && (
                          <span className="text-xs text-text-tertiary">
                            复习 {err.studyRecord.reviewCount} 次 | 下次复习: {formatDateTime(err.studyRecord.nextReviewAt)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link to={`/words?bank=${err.bankId}`} onClick={e => e.stopPropagation()}>
                        <Button variant="ghost" size="sm">复习</Button>
                      </Link>
                      <button
                        onClick={e => { e.stopPropagation(); handleRemove(err.wordId); }}
                        className="p-2 rounded-md text-text-tertiary hover:text-danger hover:bg-red-50 transition-colors"
                        title="移出错题本"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {expandedId === err.id && (
                    <div className="mt-4 pt-4 border-t border-border space-y-3">
                      <div>
                        <p className="text-xs font-semibold text-text-tertiary mb-1">正确答案</p>
                        <p className="text-sm text-text-primary">{err.correctAnswer}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-text-tertiary mb-1">上次输入</p>
                        <p className="text-sm text-danger">{err.lastUserInput}</p>
                      </div>
                      {err.wordData && (
                        <>
                          {err.wordData.phonetic && (
                            <div>
                              <p className="text-xs font-semibold text-text-tertiary mb-1">音标</p>
                              <p className="text-sm text-text-primary">{err.wordData.phonetic}</p>
                            </div>
                          )}
                          {err.wordData.definitions && err.wordData.definitions.length > 0 && (
                            <div>
                              <p className="text-xs font-semibold text-text-tertiary mb-1">释义</p>
                              <div className="space-y-1">
                                {err.wordData.definitions.map((def, i) => (
                                  <div key={i} className="flex items-start gap-2 text-sm">
                                    <span className="text-xs px-1.5 py-0.5 bg-bg-tertiary text-text-secondary rounded shrink-0">
                                      {def.pos}
                                    </span>
                                    <span className="text-text-primary">{def.cn}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {err.wordData.examples && err.wordData.examples.length > 0 && (
                            <div>
                              <p className="text-xs font-semibold text-text-tertiary mb-1">例句</p>
                              <div className="space-y-2">
                                {err.wordData.examples.slice(0, 2).map((ex, i) => (
                                  <div key={i} className="pl-3 border-l-2 border-accent-primary">
                                    <p className="text-sm text-text-primary">{ex}</p>
                                    {err.wordData!.exampleTranslations?.[i] && (
                                      <p className="text-xs text-text-tertiary mt-1">{err.wordData!.exampleTranslations[i]}</p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {filteredErrors.length === 0 && searchQuery && (
            <div className="text-center py-12">
              <p className="text-text-secondary">没有找到匹配的错词</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
