import { NavLink } from 'react-router-dom';
import { BookOpen, Database, Mic, BarChart3, Cog, Home, Heart, AlertTriangle, Search, Calendar, Keyboard, Globe, MessageSquare, BookMarked, GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/appStore';
import { useUserStore } from '@/stores/userStore';
import { Link } from 'react-router-dom';

const navItems = [
  { path: '/', icon: Home, label: '首页' },
  { path: '/words', icon: BookOpen, label: '单词学习' },
  { path: '/spelling', icon: Keyboard, label: '拼写练习' },
  { path: '/dictation', icon: Mic, label: '听写练习' },
  { path: '/phrases', icon: BookMarked, label: '短语学习' },
  { path: '/grammar', icon: GraduationCap, label: '语法学习' },
  { path: '/speaking', icon: MessageSquare, label: '口语练习' },
  { path: '/banks', icon: Database, label: '词库管理' },
  { path: '/search', icon: Search, label: '词汇搜索' },
  { path: '/dictionary', icon: Globe, label: '在线词典' },
  { path: '/favorites', icon: Heart, label: '生词本' },
  { path: '/errors', icon: AlertTriangle, label: '错题本' },
  { path: '/calendar', icon: Calendar, label: '学习日历' },
  { path: '/statistics', icon: BarChart3, label: '学习统计' },
  { path: '/settings', icon: Cog, label: '设置' },
];

export function Sidebar() {
  const { dueReviews } = useAppStore();
  const { currentUser } = useUserStore();
  
  return (
    <aside className="w-60 bg-bg-primary border-r border-border flex flex-col h-full">
      <div className="p-6 border-b border-border">
        <h1 className="text-xl font-bold text-accent-primary flex items-center gap-2">
          <BookOpen className="w-6 h-6" />
          英语学习
        </h1>
      </div>

      {currentUser && (
        <Link 
          to="/settings" 
          className="flex items-center gap-3 px-4 py-3 border-b border-border hover:bg-bg-secondary transition-colors"
        >
          <div className="w-8 h-8 rounded-full bg-accent-light flex items-center justify-center text-lg">
            {currentUser.avatar || '👤'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-text-primary truncate">{currentUser.username}</p>
          </div>
        </Link>
      )}
      
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto scrollbar-hide">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors',
                isActive
                  ? 'bg-accent-light text-accent-primary'
                  : 'text-text-secondary hover:bg-bg-secondary hover:text-text-primary'
              )
            }
          >
            <item.icon className="w-5 h-5" />
            <span>{item.label}</span>
            {item.path === '/words' && dueReviews.length > 0 && (
              <span className="ml-auto bg-danger text-white text-xs font-bold px-2 py-0.5 rounded-full">
                {dueReviews.length}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
