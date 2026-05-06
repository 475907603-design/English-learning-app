import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAppStore } from '@/stores/appStore';
import { useUserStore } from '@/stores/userStore';
import { getStatsByDateRange, getWordCount, getWordByIndex, getPhraseLearningStatsOptimized, getPhraseCount, getUnlearnedWordCount, getDueReviewCount } from '@/db';
import { useBankMemory } from '@/hooks/useBankMemory';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { BookOpen, Clock, Target, TrendingUp, ArrowRight, Flame, Keyboard, Search, Heart, AlertTriangle, Calendar, Sparkles, Volume2, Database, MessageSquare } from 'lucide-react';
import { formatDate, speak } from '@/lib/utils';
import { loadLearningPlanSettings } from '@/stores/appStore';
import { format, subDays } from 'date-fns';
import type { Word } from '@/types';

export function Dashboard() {
  const { dueReviews, todayStats, totalStats, refreshDueReviews, refreshTodayStats, refreshTotalStats, startStudy, isInitialized } = useAppStore();
  const { currentUser, loadUsers } = useUserStore();
  const { selectedId: lastWordBank } = useBankMemory('wordLearning');
  const [streakDays, setStreakDays] = useState(0);
  const [wordOfDay, setWordOfDay] = useState<Word | null>(null);
  const [hasAnyWords, setHasAnyWords] = useState(true);
  const [hasUnlearnedWords, setHasUnlearnedWords] = useState(false);
  const [unlearnedWordCount, setUnlearnedWordCount] = useState(0);
  const [dueReviewCount, setDueReviewCount] = useState(0);
  const [reviewBacklog, setReviewBacklog] = useState(0);  // 积压数量
  const [phraseStats, setPhraseStats] = useState<{ totalPhrases: number; studiedPhrases: number; masteredPhrases: number; dueForReview: number; overallAccuracy: number } | null>(null);
  const [installedPhraseCount, setInstalledPhraseCount] = useState(0);

  useEffect(() => {
    if (isInitialized) {
      refreshDueReviews();
      refreshTodayStats();
      refreshTotalStats();
      calculateStreak();
      loadWordOfDay();
      loadUsers();
      checkHasWords();
      loadPhraseStats();
    }
  }, [isInitialized, currentUser?.id]);

  const loadPhraseStats = useCallback(async () => {
    try {
      const [phraseCount, stats] = await Promise.all([
        getPhraseCount(),
        getPhraseLearningStatsOptimized(),
      ]);
      setInstalledPhraseCount(phraseCount);
      if (phraseCount > 0) {
        setPhraseStats(stats);
      }
    } catch {}
  }, []);

  const checkHasWords = useCallback(async () => {
    try {
      const count = await getWordCount();
      setHasAnyWords(count > 0);
      // Check for unlearned words (new words that haven't been studied)
      const unlearnedCount = await getUnlearnedWordCount();
      setHasUnlearnedWords(unlearnedCount > 0);
      setUnlearnedWordCount(unlearnedCount);
      // Check for due review count and backlog
      const dueCount = await getDueReviewCount();
      setDueReviewCount(dueCount);
      // Calculate backlog (total due - daily review limit)
      const plan = loadLearningPlanSettings();
      const backlog = Math.max(0, dueCount - plan.dailyReviewWords);
      setReviewBacklog(backlog);
    } catch {
      setHasAnyWords(false);
      setHasUnlearnedWords(false);
      setUnlearnedWordCount(0);
      setDueReviewCount(0);
      setReviewBacklog(0);
    }
  }, []);

  const loadWordOfDay = useCallback(async () => {
    try {
      const count = await getWordCount();
      if (count === 0) return;
      
      const today = new Date();
      const seed = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
      const index = seed % count;
      
      const word = await getWordByIndex(index);
      if (word) setWordOfDay(word);
    } catch {}
  }, []);

  const calculateStreak = useCallback(async () => {
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      const startDate = format(subDays(new Date(), 365), 'yyyy-MM-dd');
      const stats = await getStatsByDateRange(startDate, today);
      const dayMap = new Map(stats.map(s => [s.date, s]));
      
      let streak = 0;
      const checkDate = new Date();
      while (true) {
        const dateStr = format(checkDate, 'yyyy-MM-dd');
        const dayStat = dayMap.get(dateStr);
        if (dayStat && (dayStat.wordsLearned > 0 || dayStat.wordsReviewed > 0)) {
          streak++;
          checkDate.setDate(checkDate.getDate() - 1);
        } else if (dateStr === today) {
          checkDate.setDate(checkDate.getDate() - 1);
        } else {
          break;
        }
      }
      setStreakDays(streak);
    } catch {
      setStreakDays(0);
    }
  }, []);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 6) return '夜深了';
    if (hour < 9) return '早上好';
    if (hour < 12) return '上午好';
    if (hour < 14) return '中午好';
    if (hour < 18) return '下午好';
    if (hour < 22) return '晚上好';
    return '夜深了';
  };

  if (!isInitialized || !totalStats) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent-primary mx-auto mb-4"></div>
          <p className="text-text-secondary">正在加载...</p>
        </div>
      </div>
    );
  }

  const isNewUser = !hasAnyWords;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="heading-display">
            {getGreeting()}{currentUser ? `，${currentUser.username}` : ''}
          </h2>
          <p className="body-text mt-1">{formatDate(new Date())}</p>
        </div>
        {streakDays > 0 && (
          <div className="flex items-center gap-2 text-orange-500 bg-orange-50 px-3 py-1.5 rounded-full">
            <Flame className="w-5 h-5" />
            <span className="font-medium text-sm">连续 {streakDays} 天</span>
          </div>
        )}
      </div>

      {isNewUser && (
        <Card className="border-2 border-accent-primary/20 bg-gradient-to-r from-accent-light/30 to-blue-50/30">
          <CardContent className="p-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-accent-primary rounded-xl flex items-center justify-center shrink-0">
                <Sparkles className="w-6 h-6 text-white" />
              </div>
              <div className="flex-1">
                <h3 className="heading-title text-lg mb-1">欢迎使用英语学习助手！</h3>
                <p className="body-text mb-4">开始你的英语学习之旅，先安装一个词库吧</p>
                <div className="flex flex-wrap gap-3">
                  <Link to="/banks">
                    <Button>
                      <Database className="w-4 h-4 mr-2" />
                      安装词库
                    </Button>
                  </Link>
                  <Link to="/search">
                    <Button variant="secondary">
                      <Search className="w-4 h-4 mr-2" />
                      搜索单词
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 lg:p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="caption">待学习</p>
                <p className="heading-display mt-1 text-xl lg:text-2xl">{unlearnedWordCount}</p>
                <p className="text-xs text-text-tertiary mt-0.5">从未学习过的单词</p>
              </div>
              <div className="w-10 h-10 lg:w-12 lg:h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                <BookOpen className="w-5 h-5 lg:w-6 lg:h-6 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 lg:p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="caption">待复习</p>
                <p className="heading-display mt-1 text-xl lg:text-2xl">
                  {dueReviewCount}
                  {reviewBacklog > 0 && (
                    <span className="text-xs font-normal text-orange-500 ml-1">
                      (+{reviewBacklog}积压)
                    </span>
                  )}
                </p>
                <p className="text-xs text-text-tertiary mt-0.5">
                  今日可复习 {loadLearningPlanSettings().dailyReviewWords} / 共 {dueReviewCount} 到期
                </p>
                {reviewBacklog > 0 && (
                  <p className="text-xs text-orange-500 mt-0.5 font-medium">
                    积压较多，建议增加每日复习量
                  </p>
                )}
              </div>
              <div className="w-10 h-10 lg:w-12 lg:h-12 bg-accent-light rounded-lg flex items-center justify-center">
                <Clock className="w-5 h-5 lg:w-6 lg:h-6 text-accent-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 lg:p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="caption">已掌握</p>
                <p className="heading-display mt-1 text-xl lg:text-2xl">{totalStats?.masteredWords || 0}</p>
                <p className="text-xs text-text-tertiary mt-0.5">已完全掌握的单词</p>
              </div>
              <div className="w-10 h-10 lg:w-12 lg:h-12 bg-green-100 rounded-lg flex items-center justify-center">
                <Target className="w-5 h-5 lg:w-6 lg:h-6 text-green-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 lg:p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="caption">学习时长</p>
                <p className="heading-display mt-1 text-xl lg:text-2xl">{todayStats?.studyMinutes || 0}<span className="text-sm font-normal ml-1">分钟</span></p>
                <p className="text-xs text-text-tertiary mt-0.5">今日学习时长</p>
              </div>
              <div className="w-10 h-10 lg:w-12 lg:h-12 bg-orange-100 rounded-lg flex items-center justify-center">
                <TrendingUp className="w-5 h-5 lg:w-6 lg:h-6 text-orange-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {wordOfDay && (
            <Card className="bg-gradient-to-r from-indigo-50/50 to-purple-50/50">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="w-4 h-4 text-indigo-500" />
                  每日一词
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-start gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <span className="text-2xl font-bold text-text-primary">{wordOfDay.word}</span>
                      <button
                        onClick={() => speak(wordOfDay.word)}
                        className="p-1.5 rounded-full hover:bg-accent-light text-accent-primary transition-colors"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      {wordOfDay.phonetic && (
                        <span className="text-sm text-text-tertiary">{wordOfDay.phonetic}</span>
                      )}
                    </div>
                    <p className="text-sm text-text-secondary mb-2">{wordOfDay.definition}</p>
                    {wordOfDay.definitions && wordOfDay.definitions.length > 0 && (
                      <div className="space-y-1">
                        {wordOfDay.definitions.slice(0, 2).map((def, i) => (
                          <div key={i} className="flex items-start gap-2 text-sm">
                            <span className="text-xs px-1.5 py-0.5 bg-accent-light text-accent-primary rounded shrink-0">{def.pos}</span>
                            <span className="text-text-primary">{def.cn}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {wordOfDay.examples && wordOfDay.examples.length > 0 && (
                      <div className="mt-2 pl-3 border-l-2 border-indigo-300">
                        <p className="text-sm text-text-primary">{wordOfDay.examples[0]}</p>
                        {wordOfDay.exampleTranslations?.[0] && (
                          <p className="text-xs text-text-tertiary mt-0.5">{wordOfDay.exampleTranslations[0]}</p>
                        )}
                      </div>
                    )}
                    {wordOfDay.memoryTip && (
                      <div className="mt-2 p-2 bg-amber-50 rounded text-xs text-amber-700">
                        💡 {wordOfDay.memoryTip}
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>今日待复习</CardTitle>
              {dueReviews.length > 0 && (
                <Link to="/words">
                  <Button variant="ghost" size="sm">
                    查看全部 <ArrowRight className="w-4 h-4 ml-1" />
                  </Button>
                </Link>
              )}
            </CardHeader>
            <CardContent>
              {dueReviews.length === 0 ? (
                <div className="text-center py-8">
                  <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3 ${hasUnlearnedWords ? 'bg-blue-100' : 'bg-green-100'}`}>
                    {hasUnlearnedWords ? <BookOpen className="w-7 h-7 text-blue-600" /> : <Target className="w-7 h-7 text-green-600" />}
                  </div>
                  {hasUnlearnedWords ? (
                    <>
                      <p className="body-text">有 {hasAnyWords ? '新单词' : '内容'}待学习</p>
                      <p className="caption mt-1 mb-3">开始学习新单词，掌握后会安排复习</p>
                      <Link to="/words">
                        <Button size="sm" onClick={startStudy}>开始学习</Button>
                      </Link>
                    </>
                  ) : hasAnyWords ? (
                    <>
                      <p className="body-text">今日复习任务已完成</p>
                      <p className="caption mt-1">继续保持，明天再来复习吧</p>
                    </>
                  ) : (
                    <>
                      <p className="body-text">还没有学习内容</p>
                      <p className="caption mt-1 mb-3">安装词库后开始学习吧</p>
                      <Link to="/banks">
                        <Button size="sm">安装词库</Button>
                      </Link>
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {dueReviews.slice(0, 5).map((item) => (
                    <div key={item.id} className="flex items-center justify-between p-3 bg-bg-secondary rounded-lg">
                      <div className="min-w-0">
                        <p className="font-medium text-sm">{item.word}</p>
                        <p className="caption truncate max-w-[200px] lg:max-w-xs">{item.definition}</p>
                      </div>
                      <Link to="/words">
                        <Button size="sm" onClick={startStudy}>复习</Button>
                      </Link>
                    </div>
                  ))}
                  {dueReviews.length > 5 && (
                    <Link to="/words" className="block text-center text-sm text-accent-primary hover:underline pt-2">
                      还有 {dueReviews.length - 5} 个单词待复习
                    </Link>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>快速开始</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <Link to={lastWordBank ? `/words?bank=${lastWordBank}` : '/words'}>
                <Button className="w-full justify-between" onClick={startStudy}>
                  <span className="flex items-center gap-2"><BookOpen className="w-4 h-4" />{lastWordBank ? '继续学习' : '单词复习'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/spelling">
                <Button variant="secondary" className="w-full justify-between">
                  <span className="flex items-center gap-2"><Keyboard className="w-4 h-4" />拼写练习</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/search">
                <Button variant="secondary" className="w-full justify-between">
                  <span className="flex items-center gap-2"><Search className="w-4 h-4" />词汇搜索</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/dictation">
                <Button variant="secondary" className="w-full justify-between">
                  <span className="flex items-center gap-2"><Clock className="w-4 h-4" />听写练习</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>今日目标</CardTitle></CardHeader>
            <CardContent>
              {(() => {
                const plan = loadLearningPlanSettings();
                const newWordTarget = plan.dailyNewWords;
                const reviewTarget = plan.dailyReviewWords;
                const minutesTarget = plan.dailyStudyMinutes;
                return (
                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-text-secondary">新学单词</span>
                        <span className="font-medium">{todayStats?.wordsLearned || 0} / {newWordTarget}</span>
                      </div>
                      <div className="w-full bg-bg-tertiary rounded-full h-2">
                        <div className="bg-accent-primary h-2 rounded-full transition-all"
                          style={{ width: `${Math.min(((todayStats?.wordsLearned || 0) / newWordTarget) * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-text-secondary">复习单词</span>
                        <span className="font-medium">{todayStats?.wordsReviewed || 0} / {reviewTarget}</span>
                      </div>
                      <div className="w-full bg-bg-tertiary rounded-full h-2">
                        <div className="bg-blue-500 h-2 rounded-full transition-all"
                          style={{ width: `${Math.min(((todayStats?.wordsReviewed || 0) / reviewTarget) * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-text-secondary">学习时长</span>
                        <span className="font-medium">{todayStats?.studyMinutes || 0} / {minutesTarget} 分钟</span>
                      </div>
                      <div className="w-full bg-bg-tertiary rounded-full h-2">
                        <div className="bg-green-500 h-2 rounded-full transition-all"
                          style={{ width: `${Math.min(((todayStats?.studyMinutes || 0) / minutesTarget) * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>学习工具</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2">
                <Link to="/favorites" className="flex flex-col items-center gap-1 p-3 rounded-lg hover:bg-bg-secondary transition-colors">
                  <Heart className="w-5 h-5 text-red-400" />
                  <span className="text-xs text-text-secondary">生词本</span>
                </Link>
                <Link to="/errors" className="flex flex-col items-center gap-1 p-3 rounded-lg hover:bg-bg-secondary transition-colors">
                  <AlertTriangle className="w-5 h-5 text-amber-500" />
                  <span className="text-xs text-text-secondary">错题本</span>
                </Link>
                <Link to="/calendar" className="flex flex-col items-center gap-1 p-3 rounded-lg hover:bg-bg-secondary transition-colors">
                  <Calendar className="w-5 h-5 text-green-500" />
                  <span className="text-xs text-text-secondary">学习日历</span>
                </Link>
                <Link to="/statistics" className="flex flex-col items-center gap-1 p-3 rounded-lg hover:bg-bg-secondary transition-colors">
                  <TrendingUp className="w-5 h-5 text-purple-500" />
                  <span className="text-xs text-text-secondary">学习统计</span>
                </Link>
              </div>
            </CardContent>
          </Card>

          {installedPhraseCount > 0 && phraseStats && (
            <Card className="bg-gradient-to-r from-blue-50/50 to-indigo-50/50">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <MessageSquare className="w-4 h-4 text-blue-500" />
                  短语学习
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="text-center">
                    <p className="text-xl font-bold text-blue-600">{phraseStats.studiedPhrases}</p>
                    <p className="text-xs text-text-tertiary">已学习</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xl font-bold text-green-600">{phraseStats.masteredPhrases}</p>
                    <p className="text-xs text-text-tertiary">已掌握</p>
                  </div>
                </div>
                {phraseStats.dueForReview > 0 && (
                  <Link to="/phrases" className="block">
                    <Button variant="secondary" size="sm" className="w-full">
                      <MessageSquare className="w-4 h-4 mr-1" />
                      复习短语 ({phraseStats.dueForReview})
                      <ArrowRight className="w-3 h-3 ml-1" />
                    </Button>
                  </Link>
                )}
                <div className="flex items-center justify-between text-xs text-text-tertiary">
                  <span>正确率 {phraseStats.overallAccuracy}%</span>
                  <Link to="/phrases" className="text-accent-primary hover:underline">
                    继续学习 <ArrowRight className="w-3 h-3 inline" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
