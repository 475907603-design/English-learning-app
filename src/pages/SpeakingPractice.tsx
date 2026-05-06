import { useState, useEffect } from 'react';
import { Mic, Volume2, ChevronLeft, ChevronRight, BookOpen, Play, AlertCircle } from 'lucide-react';

interface Sound {
  symbol: string;
  example: string;
  word: string;
  description: string;
  words: string[];
  sentence: string;
}

interface SpeakingModule {
  id: string;
  title: string;
  level: string;
  category: string;
  description: string;
  sounds?: Sound[];
  rules?: any[];
  patterns?: any[];
  weakWords?: any[];
  phrases?: any[];
  tips: string[];
  practice: any[];
}

type ViewMode = 'list' | 'detail';

const SESSION_KEY = 'speakingPractice_session';

export default function SpeakingPractice() {
  const [modules, setModules] = useState<SpeakingModule[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('全部');

  useEffect(() => {
    fetch('/speaking/speaking-practice.json')
      .then(res => res.json())
      .then(data => {
        setModules(data);
        
        // Try to restore session
        try {
          const savedSession = sessionStorage.getItem(SESSION_KEY);
          if (savedSession) {
            const parsed = JSON.parse(savedSession);
            if (parsed.viewMode && parsed.viewMode === 'detail') {
              setViewMode(parsed.viewMode);
              setCurrentIndex(parsed.currentIndex || 0);
              setSelectedCategory(parsed.selectedCategory || '全部');
            }
          }
        } catch (e) {
          // Session corrupt, ignore
        }
      })
      .catch(err => console.error('加载口语数据失败:', err));
  }, []);

  // Save session when state changes
  useEffect(() => {
    if (modules.length > 0 && viewMode === 'detail') {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
          viewMode,
          currentIndex,
          selectedCategory,
          timestamp: Date.now(),
        }));
      } catch (e) {}
    }
  }, [viewMode, currentIndex, selectedCategory, modules]);

  const categories = ['全部', ...Array.from(new Set(modules.map(m => m.category)))];
  const filteredModules = selectedCategory === '全部'
    ? modules
    : modules.filter(m => m.category === selectedCategory);
  const currentModule = filteredModules[currentIndex];

  const speak = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 0.8;
      window.speechSynthesis.speak(utterance);
    }
  };

  const getLevelColor = (level: string) => {
    switch (level) {
      case 'A1': return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400';
      case 'A2': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
      case 'B1': return 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  if (viewMode === 'list') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 to-red-50 dark:from-gray-900 dark:to-gray-800 p-4">
        <div className="max-w-4xl mx-auto">
          <div className="mb-6">
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
              <Mic className="w-8 h-8 text-orange-600" />
              口语发音训练
            </h1>
            <p className="text-gray-600 dark:text-gray-400">系统学习音标、连读、语调，提升口语水平</p>
          </div>

          <div className="flex flex-wrap gap-2 mb-6">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => { setSelectedCategory(cat); setCurrentIndex(0); }}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                  selectedCategory === cat
                    ? 'bg-orange-600 text-white'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-orange-100 dark:hover:bg-gray-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredModules.map((module, idx) => (
              <div
                key={module.id}
                onClick={() => { setCurrentIndex(idx); setViewMode('detail'); }}
                className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-all cursor-pointer border border-gray-100 dark:border-gray-700"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getLevelColor(module.level)}`}>
                        {module.level}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">{module.category}</span>
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{module.title}</h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{module.description}</p>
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

  if (viewMode === 'detail' && currentModule) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-50 to-red-50 dark:from-gray-900 dark:to-gray-800 p-4">
        <div className="max-w-4xl mx-auto">
          <button
            onClick={() => setViewMode('list')}
            className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white mb-6"
          >
            <ChevronLeft className="w-5 h-5" />
            返回列表
          </button>

          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
            <div className="flex items-center gap-3 mb-3">
              <span className={`px-3 py-1 rounded-full text-sm font-medium ${getLevelColor(currentModule.level)}`}>
                {currentModule.level}
              </span>
              <span className="text-sm text-gray-500 dark:text-gray-400">{currentModule.category}</span>
            </div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{currentModule.title}</h2>
            <p className="text-gray-600 dark:text-gray-400">{currentModule.description}</p>
          </div>

          {currentModule.sounds && (
            <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-orange-600" />
                音素学习
              </h3>
              <div className="space-y-4">
                {currentModule.sounds.map((sound, idx) => (
                  <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-3">
                        <span className="text-2xl font-bold text-orange-600 dark:text-orange-400 font-mono">
                          {sound.symbol}
                        </span>
                        <span className="text-gray-600 dark:text-gray-400">如：</span>
                        <button
                          onClick={() => speak(sound.word)}
                          className="flex items-center gap-1 px-3 py-1 bg-orange-600 text-white rounded-full hover:bg-orange-700 transition-colors"
                        >
                          <Volume2 className="w-4 h-4" />
                          {sound.example}
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">{sound.description}</p>
                    <div className="flex flex-wrap gap-2">
                      {sound.words.map((word, wIdx) => (
                        <button
                          key={wIdx}
                          onClick={() => speak(word)}
                          className="px-2 py-1 bg-white dark:bg-gray-600 rounded text-sm hover:bg-orange-100 dark:hover:bg-gray-500 transition-colors"
                        >
                          {word}
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 p-2 bg-orange-50 dark:bg-orange-900/20 rounded">
                      <button
                        onClick={() => speak(sound.sentence)}
                        className="text-sm text-orange-700 dark:text-orange-300 flex items-center gap-1"
                      >
                        <Volume2 className="w-4 h-4" />
                        {sound.sentence}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {currentModule.rules && (
            <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">连读规则</h3>
              <div className="space-y-4">
                {currentModule.rules.map((rule: any, idx: number) => (
                  <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                    <h4 className="font-medium text-gray-900 dark:text-white mb-2">{rule.type}</h4>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">{rule.description}</p>
                    <div className="space-y-2">
                      {rule.examples.map((ex: any, eIdx: number) => (
                        <div key={eIdx} className="flex items-center justify-between p-2 bg-white dark:bg-gray-600 rounded">
                          <div>
                            <button
                              onClick={() => speak(ex.phrase)}
                              className="font-medium text-orange-600 dark:text-orange-400 flex items-center gap-1"
                            >
                              <Volume2 className="w-4 h-4" />
                              {ex.phrase}
                            </button>
                            <p className="text-xs text-gray-500 dark:text-gray-400">→ {ex.pronunciation}</p>
                          </div>
                          <span className="text-sm text-gray-600 dark:text-gray-400">{ex.translation}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {currentModule.phrases && (
            <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">常用短语发音</h3>
              <div className="space-y-3">
                {currentModule.phrases.map((phrase: any, idx: number) => (
                  <div key={idx} className="p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                    <div className="flex items-center justify-between mb-2">
                      <button
                        onClick={() => speak(phrase.phrase)}
                        className="font-medium text-gray-900 dark:text-white flex items-center gap-1"
                      >
                        <Volume2 className="w-4 h-4" />
                        {phrase.phrase}
                      </button>
                      <span className="text-orange-600 dark:text-orange-400 font-medium">→ {phrase.natural}</span>
                    </div>
                    <p className="text-sm text-gray-600 dark:text-gray-400">{phrase.translation}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">{phrase.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-yellow-500" />
              学习技巧
            </h3>
            <ul className="space-y-2">
              {currentModule.tips.map((tip: string, idx: number) => (
                <li key={idx} className="flex items-start gap-2 text-gray-700 dark:text-gray-300">
                  <span className="text-yellow-500 mt-1">•</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm mb-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <Play className="w-5 h-5 text-orange-600" />
              练习
            </h3>
            <div className="space-y-3">
              {currentModule.practice.map((p: any, idx: number) => (
                <div key={idx} className="p-4 bg-orange-50 dark:bg-orange-900/20 rounded-lg">
                  <button
                    onClick={() => speak(p.word || p.phrase || p.sentence)}
                    className="w-full flex items-center justify-between"
                  >
                    <span className="font-medium text-gray-900 dark:text-white flex items-center gap-2">
                      <Volume2 className="w-5 h-5 text-orange-600" />
                      {p.word || p.phrase || p.sentence}
                    </span>
                    <span className="text-sm text-gray-500 dark:text-gray-400">
                      {typeof p.hint === 'string' ? p.hint : String(p.hint || '')}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-between">
            <button
              onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
              disabled={currentIndex === 0}
              className="px-4 py-2 bg-white dark:bg-gray-800 rounded-lg disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
              上一个
            </button>
            <button
              onClick={() => setCurrentIndex(Math.min(filteredModules.length - 1, currentIndex + 1))}
              disabled={currentIndex === filteredModules.length - 1}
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
