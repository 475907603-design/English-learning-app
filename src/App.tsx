import { useEffect, Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from '@/components/layout/Layout';
import { Dashboard } from '@/pages/Dashboard';
import { VocabularyBanks } from '@/pages/VocabularyBanks';
import { initDatabase, initDefaultUserIfNeeded, shouldAutoBackup, performAutoBackup } from '@/db';
import { useAppStore } from '@/stores/appStore';
import { useUserStore } from '@/stores/userStore';

// Lazy-loaded pages (code-split into separate chunks)
const WordLearning = lazy(() => import('@/pages/WordLearning').then(m => ({ default: m.WordLearning })));
const Dictation = lazy(() => import('@/pages/Dictation').then(m => ({ default: m.Dictation })));
const Statistics = lazy(() => import('@/pages/Statistics').then(m => ({ default: m.Statistics })));
const Settings = lazy(() => import('@/pages/Settings').then(m => ({ default: m.Settings })));
const Favorites = lazy(() => import('@/pages/Favorites').then(m => ({ default: m.Favorites })));
const ErrorNotebook = lazy(() => import('@/pages/ErrorNotebook').then(m => ({ default: m.ErrorNotebook })));
const WordSearch = lazy(() => import('@/pages/WordSearch').then(m => ({ default: m.WordSearch })));
const StudyCalendar = lazy(() => import('@/pages/StudyCalendar').then(m => ({ default: m.StudyCalendar })));
const SpellingPractice = lazy(() => import('@/pages/SpellingPractice').then(m => ({ default: m.SpellingPractice })));
const Dictionary = lazy(() => import('@/pages/Dictionary').then(m => ({ default: m.Dictionary })));
const SpeakingPractice = lazy(() => import('@/pages/SpeakingPractice').then(m => ({ default: m.default })));
const PhraseLearning = lazy(() => import('@/pages/PhraseLearning').then(m => ({ default: m.PhraseLearning })));
const PhraseExercise = lazy(() => import('@/pages/PhraseExercise').then(m => ({ default: m.PhraseExercise })));
const GrammarLearning = lazy(() => import('@/pages/GrammarLearning').then(m => ({ default: m.default })));

const LoadingFallback = () => (
  <div className="flex items-center justify-center min-h-[60vh]">
    <div className="text-center">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-accent-primary mx-auto mb-3"></div>
      <p className="text-sm text-text-secondary">加载中...</p>
    </div>
  </div>
);

function App() {
  const { setInitialized, refreshDueReviews, refreshTodayStats, refreshTotalStats } = useAppStore();
  const { loadUsers } = useUserStore();

  useEffect(() => {
    const init = async () => {
      try {
        // Parallel initialization of database and user
        await Promise.all([
          initDatabase(),
          initDefaultUserIfNeeded(),
        ]);
        await loadUsers();
        setInitialized(true);
        
        // Parallel refresh of stats (use optimized versions)
        await Promise.all([
          refreshDueReviews(),
          refreshTodayStats(),
          refreshTotalStats(),
        ]);
        
        // Non-blocking auto backup
        if (await shouldAutoBackup()) {
          performAutoBackup().catch(() => {});
        }
      } catch (error) {
        console.error('Failed to initialize app:', error);
        // Always set initialized to true even on error, so the app renders
        setInitialized(true);
        // Set default values so Dashboard doesn't block
        useAppStore.setState({ totalStats: { totalWords: 0, masteredWords: 0, dueToday: 0 } });
        useAppStore.setState({ todayStats: { id: 0, date: new Date().toISOString().split('T')[0], wordsLearned: 0, wordsReviewed: 0, studyMinutes: 0 } });
        useAppStore.setState({ dueReviews: [] });
      }
    };
    init();
  }, []);

  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="words" element={<Suspense fallback={<LoadingFallback />}><WordLearning /></Suspense>} />
        <Route path="banks" element={<VocabularyBanks />} />
        <Route path="dictation" element={<Suspense fallback={<LoadingFallback />}><Dictation /></Suspense>} />
        <Route path="statistics" element={<Suspense fallback={<LoadingFallback />}><Statistics /></Suspense>} />
        <Route path="settings" element={<Suspense fallback={<LoadingFallback />}><Settings /></Suspense>} />
        <Route path="favorites" element={<Suspense fallback={<LoadingFallback />}><Favorites /></Suspense>} />
        <Route path="errors" element={<Suspense fallback={<LoadingFallback />}><ErrorNotebook /></Suspense>} />
        <Route path="search" element={<Suspense fallback={<LoadingFallback />}><WordSearch /></Suspense>} />
        <Route path="calendar" element={<Suspense fallback={<LoadingFallback />}><StudyCalendar /></Suspense>} />
        <Route path="spelling" element={<Suspense fallback={<LoadingFallback />}><SpellingPractice /></Suspense>} />
        <Route path="dictionary" element={<Suspense fallback={<LoadingFallback />}><Dictionary /></Suspense>} />
        <Route path="speaking" element={<Suspense fallback={<LoadingFallback />}><SpeakingPractice /></Suspense>} />
        <Route path="grammar" element={<Suspense fallback={<LoadingFallback />}><GrammarLearning /></Suspense>} />
        <Route path="phrases" element={<Suspense fallback={<LoadingFallback />}><PhraseLearning /></Suspense>} />
        <Route path="phrases/exercise" element={<Suspense fallback={<LoadingFallback />}><PhraseExercise /></Suspense>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default App;
