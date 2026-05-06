import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, BookOpen, Search, Heart, Cog, Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/appStore';

const mainTabs = [
  { path: '/', icon: Home, label: '首页' },
  { path: '/words', icon: BookOpen, label: '学习' },
  { path: '/search', icon: Search, label: '搜索' },
  { path: '/favorites', icon: Heart, label: '生词' },
  { path: '/settings', icon: Cog, label: '设置' },
];

const moreItems = [
  { path: '/spelling', label: '拼写练习' },
  { path: '/dictation', label: '听写练习' },
  { path: '/speaking', label: '口语练习' },
  { path: '/grammar', label: '语法学习' },
  { path: '/banks', label: '词库管理' },
  { path: '/dictionary', label: '在线词典' },
  { path: '/phrases', label: '短语学习' },
  { path: '/errors', label: '错题本' },
  { path: '/calendar', label: '学习日历' },
  { path: '/statistics', label: '学习统计' },
];

export function MobileNav() {
  const [showMore, setShowMore] = useState(false);
  const { dueReviews } = useAppStore();
  const location = useLocation();

  return (
    <>
      {/* Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-border flex items-center justify-around z-40 safe-area-bottom">
        {mainTabs.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center justify-center py-2 px-3 min-w-[56px] relative',
                isActive ? 'text-accent-primary' : 'text-text-tertiary'
              )
            }
          >
            <item.icon className="w-5 h-5" />
            <span className="text-[10px] mt-1">{item.label}</span>
            {item.path === '/words' && dueReviews.length > 0 && (
              <span className="absolute top-1 right-1 bg-danger text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                {dueReviews.length > 9 ? '9+' : dueReviews.length}
              </span>
            )}
          </NavLink>
        ))}
        <button
          onClick={() => setShowMore(!showMore)}
          className={cn(
            'flex flex-col items-center justify-center py-2 px-3 min-w-[56px]',
            showMore ? 'text-accent-primary' : 'text-text-tertiary'
          )}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] mt-1">更多</span>
        </button>
      </nav>

      {/* More Menu Overlay */}
      {showMore && (
        <>
          <div
            className="fixed inset-0 bg-black/30 z-50"
            onClick={() => setShowMore(false)}
          />
          <div className="fixed bottom-0 left-0 right-0 bg-white rounded-t-2xl z-50 safe-area-bottom animate-slide-up">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h3 className="font-semibold text-text-primary">更多功能</h3>
              <button onClick={() => setShowMore(false)} className="p-1 hover:bg-bg-secondary rounded">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-4 p-6">
              {moreItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setShowMore(false)}
                  className={cn(
                    'flex flex-col items-center gap-2 p-3 rounded-lg',
                    location.pathname === item.path
                      ? 'bg-accent-light text-accent-primary'
                      : 'text-text-secondary hover:bg-bg-secondary'
                  )}
                >
                  <span className="text-sm">{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
}
