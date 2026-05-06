import { useState, useEffect } from 'react';
import { getStatsByDateRange, getTotalStats, getUnlearnedWordCount, getDueReviewCount } from '@/db';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { format, subDays } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell } from 'recharts';
import { BookOpen, Flame, CheckCircle, Award } from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { loadLearningPlanSettings } from '@/stores/appStore';

const COLORS = ['#2563eb', '#22c55e', '#f59e0b', '#ef4444'];

export function Statistics() {
  const [stats, setStats] = useState<any[]>([]);
  const [totalStats, setTotalStats] = useState<any>(null);
  const [timeRange, setTimeRange] = useState<'week' | 'month'>('week');
  const [unlearnedCount, setUnlearnedCount] = useState(0);
  const [dueReviewCount, setDueReviewCount] = useState(0);
  const { isInitialized } = useAppStore();

  useEffect(() => {
    if (isInitialized) {
      loadStats();
    }
  }, [timeRange, isInitialized]);

  const loadStats = async () => {
    const endDate = format(new Date(), 'yyyy-MM-dd');
    const startDate = format(subDays(new Date(), timeRange === 'week' ? 7 : 30), 'yyyy-MM-dd');
    
    const [statsData, totals, unlearned, dueReview] = await Promise.all([
      getStatsByDateRange(startDate, endDate), 
      getTotalStats(),
      getUnlearnedWordCount(),
      getDueReviewCount()
    ]);
    
    // Fill missing dates
    const filledStats = fillMissingDates(statsData, startDate, endDate);
    setStats(filledStats);
    setTotalStats(totals);
    setUnlearnedCount(unlearned);
    setDueReviewCount(dueReview);
  };

  const fillMissingDates = (data: any[], start: string, end: string) => {
    const result = [];
    const startTime = new Date(start).getTime();
    const endTime = new Date(end).getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    
    for (let t = startTime; t <= endTime; t += dayMs) {
      const dateStr = format(new Date(t), 'yyyy-MM-dd');
      const existing = data.find(d => d.date === dateStr);
      result.push(existing || { date: dateStr, wordsLearned: 0, wordsReviewed: 0, studyMinutes: 0 });
    }
    return result;
  };

  // Calculate streak (consecutive days with activity)
  const calculateStreak = () => {
    let streak = 0;
    const today = new Date();
    for (let i = 0; i < 365; i++) {
      const date = format(subDays(today, i), 'yyyy-MM-dd');
      const dayData = stats.find(s => s.date === date);
      if (dayData && (dayData.wordsLearned > 0 || dayData.wordsReviewed > 0 || dayData.studyMinutes > 0)) {
        streak++;
      } else if (i > 0) {
        break;
      }
    }
    return streak;
  };

  // Calculate plan completion rate
  const calculatePlanCompletion = () => {
    const plan = loadLearningPlanSettings();
    const today = format(new Date(), 'yyyy-MM-dd');
    const todayStats = stats.find(s => s.date === today);
    if (!todayStats) return { newWords: 0, reviewWords: 0, minutes: 0 };
    
    return {
      newWords: Math.min((todayStats.wordsLearned / plan.dailyNewWords) * 100, 100),
      reviewWords: Math.min((todayStats.wordsReviewed / plan.dailyReviewWords) * 100, 100),
      minutes: Math.min((todayStats.studyMinutes / plan.dailyStudyMinutes) * 100, 100),
    };
  };

  const chartData = stats.map(s => ({
    date: format(new Date(s.date), 'MM/dd'),
    wordsLearned: s.wordsLearned,
    wordsReviewed: s.wordsReviewed,
    studyMinutes: s.studyMinutes,
  }));

  const pieData = totalStats ? [
    { name: '已掌握', value: totalStats.masteredWords, color: COLORS[1] },
    { name: '待学习', value: unlearnedCount, color: COLORS[0] },
    { name: '待复习', value: dueReviewCount, color: COLORS[2] },
  ] : [];

  const planCompletion = calculatePlanCompletion();
  const streak = calculateStreak();

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h2 className="heading-display">学习统计</h2>
        <div className="flex gap-2">
          <button onClick={() => setTimeRange('week')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${timeRange === 'week' ? 'bg-accent-primary text-white' : 'bg-bg-secondary text-text-secondary hover:bg-bg-tertiary'}`}>
            近7天
          </button>
          <button onClick={() => setTimeRange('month')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${timeRange === 'month' ? 'bg-accent-primary text-white' : 'bg-bg-secondary text-text-secondary hover:bg-bg-tertiary'}`}>
            近30天
          </button>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="caption">连续学习</p>
                <p className="heading-display mt-1">{streak}<span className="text-sm font-normal ml-1">天</span></p>
              </div>
              <div className="w-12 h-12 bg-orange-100 rounded-lg flex items-center justify-center">
                <Flame className="w-6 h-6 text-orange-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="caption">今日目标</p>
                <p className="heading-display mt-1">{Math.round((planCompletion.newWords + planCompletion.reviewWords + planCompletion.minutes) / 3)}<span className="text-sm font-normal ml-1">%</span></p>
              </div>
              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                <CheckCircle className="w-6 h-6 text-green-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="caption">总词汇量</p>
                <p className="heading-display mt-1">{totalStats?.totalWords || 0}</p>
              </div>
              <div className="w-12 h-12 bg-accent-light rounded-lg flex items-center justify-center">
                <BookOpen className="w-6 h-6 text-accent-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="caption">已掌握</p>
                <p className="heading-display mt-1">{totalStats?.masteredWords || 0}</p>
              </div>
              <div className="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center">
                <Award className="w-6 h-6 text-purple-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Today's Plan Progress */}
      <Card>
        <CardHeader><CardTitle>今日学习计划进度</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-text-secondary">新学单词</span>
                <span className="font-medium">{Math.round(planCompletion.newWords)}%</span>
              </div>
              <div className="w-full bg-bg-tertiary rounded-full h-2">
                <div className="bg-accent-primary h-2 rounded-full transition-all" style={{ width: `${planCompletion.newWords}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-text-secondary">复习单词</span>
                <span className="font-medium">{Math.round(planCompletion.reviewWords)}%</span>
              </div>
              <div className="w-full bg-bg-tertiary rounded-full h-2">
                <div className="bg-blue-500 h-2 rounded-full transition-all" style={{ width: `${planCompletion.reviewWords}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-text-secondary">学习时长</span>
                <span className="font-medium">{Math.round(planCompletion.minutes)}%</span>
              </div>
              <div className="w-full bg-bg-tertiary rounded-full h-2">
                <div className="bg-green-500 h-2 rounded-full transition-all" style={{ width: `${planCompletion.minutes}%` }} />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Card>
          <CardHeader><CardTitle>学习趋势</CardTitle></CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" stroke="#6c757d" fontSize={12} />
                  <YAxis stroke="#6c757d" fontSize={12} />
                  <Tooltip />
                  <Line type="monotone" dataKey="wordsReviewed" stroke="#2563eb" name="复习单词" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="wordsLearned" stroke="#22c55e" name="新学单词" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>每日学习时长</CardTitle></CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" stroke="#6c757d" fontSize={12} />
                  <YAxis stroke="#6c757d" fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="studyMinutes" fill="#2563eb" name="学习时长(分钟)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>单词分布</CardTitle></CardHeader>
          <CardContent>
            <div className="h-64 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-col gap-2 ml-4">
                {pieData.map((item, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-sm text-text-secondary">{item.name}: {item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>每日详情</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-2 text-text-tertiary font-normal">日期</th>
                    <th className="text-right py-2 text-text-tertiary font-normal">新学</th>
                    <th className="text-right py-2 text-text-tertiary font-normal">复习</th>
                    <th className="text-right py-2 text-text-tertiary font-normal">时长</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.slice().reverse().slice(0, 14).map((stat, index) => (
                    <tr key={index} className="border-b border-border/50">
                      <td className="py-2">{format(new Date(stat.date), 'MM月dd日')}</td>
                      <td className="text-right py-2">{stat.wordsLearned}</td>
                      <td className="text-right py-2">{stat.wordsReviewed}</td>
                      <td className="text-right py-2">{stat.studyMinutes}分钟</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
