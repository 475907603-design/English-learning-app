import { useState, useEffect } from 'react';
import { getStatsByDateRange, getTotalStats, getFavoriteCount, getErrorCount } from '@/db';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ChevronLeft, ChevronRight, Flame, BookOpen, Target, Clock, Heart, AlertTriangle } from 'lucide-react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, isToday, addMonths, subMonths } from 'date-fns';
import { zhCN } from 'date-fns/locale';

interface DayData {
  date: string;
  wordsLearned: number;
  wordsReviewed: number;
  studyMinutes: number;
}

export function StudyCalendar() {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [monthData, setMonthData] = useState<DayData[]>([]);
  const [totalStats, setTotalStats] = useState<{ totalWords: number; masteredWords: number; dueToday: number } | null>(null);
  const [favoriteCount, setFavoriteCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [selectedDay, setSelectedDay] = useState<DayData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [streakDays, setStreakDays] = useState(0);

  useEffect(() => {
    loadMonthData();
  }, [currentMonth]);

  const loadMonthData = async () => {
    setIsLoading(true);
    try {
      const start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
      const end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
      const [stats, totals, favCount, errCount] = await Promise.all([
        getStatsByDateRange(start, end),
        getTotalStats(),
        getFavoriteCount(),
        getErrorCount(),
      ]);

      const dayMap = new Map<string, DayData>();
      for (const s of stats) {
        dayMap.set(s.date, {
          date: s.date,
          wordsLearned: s.wordsLearned,
          wordsReviewed: s.wordsReviewed,
          studyMinutes: s.studyMinutes,
        });
      }

      const days = eachDayOfInterval({ start: startOfMonth(currentMonth), end: endOfMonth(currentMonth) });
      const filledData = days.map(d => {
        const dateStr = format(d, 'yyyy-MM-dd');
        return dayMap.get(dateStr) || { date: dateStr, wordsLearned: 0, wordsReviewed: 0, studyMinutes: 0 };
      });

      setMonthData(filledData);
      setTotalStats(totals);
      setFavoriteCount(favCount);
      setErrorCount(errCount);

      const today = format(new Date(), 'yyyy-MM-dd');
      const allStats = await getStatsByDateRange(format(subMonths(new Date(), 3), 'yyyy-MM-dd'), today);
      let streak = 0;
      const checkDate = new Date();
      while (true) {
        const dateStr = format(checkDate, 'yyyy-MM-dd');
        const dayStat = allStats.find(s => s.date === dateStr);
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
    } catch (error) {
      console.error('Failed to load calendar data:', error);
    }
    setIsLoading(false);
  };

  const monthStart = startOfMonth(currentMonth);
  const startDayOfWeek = getDay(monthStart);
  const adjustedStartDay = startDayOfWeek === 0 ? 6 : startDayOfWeek - 1;

  const weekDays = ['一', '二', '三', '四', '五', '六', '日'];

  const getIntensityLevel = (day: DayData): number => {
    const total = day.wordsLearned + day.wordsReviewed;
    if (total === 0) return 0;
    if (total <= 5) return 1;
    if (total <= 15) return 2;
    if (total <= 30) return 3;
    return 4;
  };

  const intensityColors = [
    'bg-bg-tertiary',
    'bg-green-200',
    'bg-green-400',
    'bg-green-600',
    'bg-green-800',
  ];

  const monthLearned = monthData.reduce((sum, d) => sum + d.wordsLearned, 0);
  const monthReviewed = monthData.reduce((sum, d) => sum + d.wordsReviewed, 0);
  const monthMinutes = monthData.reduce((sum, d) => sum + d.studyMinutes, 0);
  const activeDays = monthData.filter(d => d.wordsLearned > 0 || d.wordsReviewed > 0).length;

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
      <div>
        <h2 className="heading-display">学习日历</h2>
        <p className="body-text mt-1">追踪每日学习进度，养成学习习惯</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <Flame className="w-6 h-6 text-orange-500 mx-auto mb-1" />
            <p className="heading-title">{streakDays}</p>
            <p className="caption">连续学习天数</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <BookOpen className="w-6 h-6 text-accent-primary mx-auto mb-1" />
            <p className="heading-title">{monthLearned + monthReviewed}</p>
            <p className="caption">本月学习单词</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Clock className="w-6 h-6 text-purple-500 mx-auto mb-1" />
            <p className="heading-title">{monthMinutes}</p>
            <p className="caption">本月学习分钟</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <Target className="w-6 h-6 text-green-500 mx-auto mb-1" />
            <p className="heading-title">{activeDays}</p>
            <p className="caption">本月活跃天数</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>
                {format(currentMonth, 'yyyy年MM月', { locale: zhCN })}
              </CardTitle>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setCurrentMonth(new Date())}>
                  今天
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1 mb-2">
                {weekDays.map(d => (
                  <div key={d} className="text-center text-xs font-medium text-text-tertiary py-1">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: adjustedStartDay }).map((_, i) => (
                  <div key={`empty-${i}`} className="aspect-square" />
                ))}
                {monthData.map(day => {
                  const level = getIntensityLevel(day);
                  const dayNum = parseInt(day.date.split('-')[2]);
                  const today = isToday(new Date(day.date));
                  return (
                    <button
                      key={day.date}
                      onClick={() => setSelectedDay(day)}
                      className={`aspect-square rounded-md flex flex-col items-center justify-center text-xs transition-all hover:ring-2 hover:ring-accent-primary ${
                        intensityColors[level]
                      } ${today ? 'ring-2 ring-accent-primary' : ''} ${
                        level >= 3 ? 'text-white' : 'text-text-primary'
                      }`}
                      title={`${day.date}: 学习${day.wordsLearned}个, 复习${day.wordsReviewed}个, ${day.studyMinutes}分钟`}
                    >
                      <span className="font-medium">{dayNum}</span>
                      {level > 0 && (
                        <span className={`text-[10px] ${level >= 3 ? 'text-white/80' : 'text-text-tertiary'}`}>
                          {day.wordsLearned + day.wordsReviewed}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-end gap-2 mt-4">
                <span className="text-xs text-text-tertiary">少</span>
                {intensityColors.map((color, i) => (
                  <div key={i} className={`w-4 h-4 rounded-sm ${color}`} />
                ))}
                <span className="text-xs text-text-tertiary">多</span>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {selectedDay && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {format(new Date(selectedDay.date), 'MM月dd日 EEEE', { locale: zhCN })}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-secondary">新学单词</span>
                  <span className="text-sm font-medium text-text-primary">{selectedDay.wordsLearned}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-secondary">复习单词</span>
                  <span className="text-sm font-medium text-text-primary">{selectedDay.wordsReviewed}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-text-secondary">学习时长</span>
                  <span className="text-sm font-medium text-text-primary">{selectedDay.studyMinutes} 分钟</span>
                </div>
                <div className="pt-2 border-t border-border">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-text-secondary">总计</span>
                    <span className="text-sm font-bold text-accent-primary">
                      {selectedDay.wordsLearned + selectedDay.wordsReviewed} 个单词
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle className="text-base">总体进度</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-text-secondary">掌握进度</span>
                  <span className="font-medium">
                    {totalStats?.masteredWords || 0} / {totalStats?.totalWords || 0}
                  </span>
                </div>
                <div className="w-full bg-bg-tertiary rounded-full h-2">
                  <div
                    className="bg-green-500 h-2 rounded-full transition-all"
                    style={{ width: `${totalStats ? Math.min((totalStats.masteredWords / Math.max(totalStats.totalWords, 1)) * 100, 100) : 0}%` }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="text-center p-3 bg-bg-secondary rounded-lg">
                  <Heart className="w-5 h-5 text-red-400 mx-auto mb-1" />
                  <p className="text-sm font-medium">{favoriteCount}</p>
                  <p className="text-xs text-text-tertiary">收藏</p>
                </div>
                <div className="text-center p-3 bg-bg-secondary rounded-lg">
                  <AlertTriangle className="w-5 h-5 text-amber-500 mx-auto mb-1" />
                  <p className="text-sm font-medium">{errorCount}</p>
                  <p className="text-xs text-text-tertiary">错词</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">本月概览</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-text-secondary">新学单词</span>
                <span className="text-sm font-medium text-green-600">{monthLearned}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-text-secondary">复习单词</span>
                <span className="text-sm font-medium text-accent-primary">{monthReviewed}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-text-secondary">学习时长</span>
                <span className="text-sm font-medium text-purple-600">{monthMinutes} 分钟</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-text-secondary">活跃天数</span>
                <span className="text-sm font-medium text-orange-600">{activeDays} 天</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
