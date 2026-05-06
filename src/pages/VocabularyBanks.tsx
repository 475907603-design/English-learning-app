import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppStore } from '@/stores/appStore';
import { VOCAB_BANKS_META } from '@/services/vocabConverter';
import { parseVocabJSON } from '@/services/vocabConverter';
import { batchAddWords, batchCreateStudyRecordsForBank, batchAddPhrases, getAllPhrases, getPhraseLearningStats, getAllBanksProgress, WordBankProgress, uninstallBank, ProgressCallback } from '@/db';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { BookOpen, Check, ArrowRight, Database, GraduationCap, Map as MapIcon, Briefcase, FileText, MessageSquare, Target, Star, TrendingUp, Trash2 } from 'lucide-react';
import type { VocabBankMeta } from '@/services/vocabConverter';

type CategoryFilter = 'all' | 'exam' | 'scene' | 'phrases';

const CATEGORY_OPTIONS: { value: CategoryFilter; label: string; icon: React.ReactNode }[] = [
  { value: 'all', label: '全部', icon: <BookOpen className="w-4 h-4" /> },
  { value: 'exam', label: '考试词库', icon: <GraduationCap className="w-4 h-4" /> },
  { value: 'scene', label: '场景词库', icon: <Briefcase className="w-4 h-4" /> },
  { value: 'phrases', label: '常用短语', icon: <MessageSquare className="w-4 h-4" /> },
];

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  exam: <GraduationCap className="w-6 h-6 text-accent-primary" />,
  scene: <MapIcon className="w-6 h-6 text-green-500" />,
  business: <Briefcase className="w-6 h-6 text-amber-500" />,
  travel: <MapIcon className="w-6 h-6 text-blue-500" />,
  academic: <FileText className="w-6 h-6 text-purple-500" />,
};

interface PhraseBankMeta {
  id: string;
  name: string;
  description: string;
  count: number;
  dataFile: string;
}

const PHRASE_BANKS_META: PhraseBankMeta[] = [
  {
      id: 'common-phrases',
      name: '常用英语短语',
      description: '日常生活中最常用的英语习语、短语动词和谚语，涵盖日常、商务、旅行场景，包含200+条精选短语',
      count: 200,
      dataFile: '/phrases/common-phrases.json',
    },
];

export function VocabularyBanks() {
  const [installedBanks, setInstalledBanks] = useState<Set<string>>(new Set());
  const [installedPhrases, setInstalledPhrases] = useState<boolean>(false);
  const [installingBankId, setInstallingBankId] = useState<string | null>(null);
  const [installProgress, setInstallProgress] = useState<string>('');
  const [installPercent, setInstallPercent] = useState<number>(0);
  const [installStage, setInstallStage] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const { refreshTotalStats } = useAppStore();
  const [bankProgress, setBankProgress] = useState<Map<string, WordBankProgress>>(() => new Map());
  const [phraseStats, setPhraseStats] = useState<{ totalPhrases: number; studiedPhrases: number; masteredPhrases: number; dueForReview: number; overallAccuracy: number } | null>(null);
  const [uninstallingBankId, setUninstallingBankId] = useState<string | null>(null);
  const [showUninstallConfirm, setShowUninstallConfirm] = useState<string | null>(null);

  useEffect(() => {
    checkInstalledBanks();
  }, []);

  const checkInstalledBanks = async () => {
    const { initDatabase } = await import('@/db');
    await initDatabase();
    
    const installed = new Set<string>();
    for (const bank of VOCAB_BANKS_META) {
      const { getWordsByBank } = await import('@/db');
      const words = await getWordsByBank(bank.id);
      if (words.length > 0) installed.add(bank.id);
    }
    setInstalledBanks(installed);

    const phrases = await getAllPhrases();
    setInstalledPhrases(phrases.length > 0);

    // Load progress for installed banks
    const allProgress = await getAllBanksProgress();
    setBankProgress(allProgress);

    // Load phrase stats
    if (phrases.length > 0) {
      const stats = await getPhraseLearningStats();
      setPhraseStats(stats);
    }
    
    console.log('[Banks] Installed banks:', Array.from(installed));
    console.log('[Phrases] Installed:', phrases.length > 0, `(${phrases.length} phrases)`);
  };

  const handleUninstallBank = async (bankId: string) => {
    setShowUninstallConfirm(bankId);
  };

  const confirmUninstallBank = async (bankId: string) => {
    setShowUninstallConfirm(null);
    setUninstallingBankId(bankId);
    setError('');

    try {
      const result = await uninstallBank(bankId);
      setInstalledBanks(prev => {
        const next = new Set(prev);
        next.delete(bankId);
        return next;
      });
      setBankProgress(prev => {
        const next = new Map(prev);
        next.delete(bankId);
        return next;
      });
      refreshTotalStats();
      setInstallProgress(`已卸载词库，删除了 ${result.words} 个单词、${result.records} 条学习记录、${result.favorites} 条生词`);
      setTimeout(() => setInstallProgress(''), 3000);
    } catch (err) {
      console.error('[VocabBank] Uninstall error:', err);
      setError(err instanceof Error ? err.message : '卸载词库时发生未知错误');
    } finally {
      setUninstallingBankId(null);
    }
  };

  const handleUninstallPhrases = async () => {
    setShowUninstallConfirm('phrases');
  };

  const confirmUninstallPhrases = async () => {
    setShowUninstallConfirm(null);
    setUninstallingBankId('phrases');
    setError('');

    try {
      const db = await import('@/db');
      const phrases = await db.getAllPhrases();
      const phraseCount = phrases.length;
      
      const database = await db.getDB();
      const tx = database.transaction(['phrases', 'phrase_study_records'], 'readwrite');
      const phraseStore = tx.objectStore('phrases');
      const recordStore = tx.objectStore('phrase_study_records');
      
      const allPhrases = await new Promise<any[]>((r) => { const req = phraseStore.getAll(); req.onsuccess = () => r(req.result); });
      for (const p of allPhrases) { if (p.id) phraseStore.delete(p.id); }
      
      const allRecords = await new Promise<any[]>((r) => { const req = recordStore.getAll(); req.onsuccess = () => r(req.result); });
      for (const rec of allRecords) { if (rec.id) recordStore.delete(rec.id); }
      
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });

      setInstalledPhrases(false);
      setPhraseStats(null);
      refreshTotalStats();
      setInstallProgress(`已卸载短语库，删除了 ${phraseCount} 个短语`);
      setTimeout(() => setInstallProgress(''), 3000);
    } catch (err) {
      console.error('[Phrases] Uninstall error:', err);
      setError(err instanceof Error ? err.message : '卸载短语时发生未知错误');
    } finally {
      setUninstallingBankId(null);
    }
  };

  const handleInstallBank = async (bank: VocabBankMeta) => {
    const startTime = Date.now();
    console.log(`[VocabBank] ========== START: ${bank.name} (${bank.id}) ==========`);
    
    if (installedBanks.has(bank.id)) {
      console.log('[VocabBank] Already installed, returning');
      return;
    }
    if (installingBankId) {
      console.log('[VocabBank] Another bank is installing, returning');
      setError('正在安装其他词库，请稍候...');
      return;
    }

    setInstallingBankId(bank.id);
    setError('');
    setInstallProgress('正在加载词库数据...');
    setInstallPercent(5);
    setInstallStage('loading');

    try {
      console.log('[VocabBank] [Step 1/6] Finding bankMeta...');
      const step1Start = Date.now();
      const bankMeta = VOCAB_BANKS_META.find(m => m.id === bank.id);
      console.log(`[VocabBank] [Step 1/6] Done (${Date.now() - step1Start}ms)`, bankMeta ? bankMeta.name : 'NOT FOUND', bankMeta?.dataFile);
      
      if (!bankMeta || !bankMeta.dataFile) {
        throw new Error(`未找到词库配置: ${bank.name}`);
      }

      setInstallPercent(10);
      setInstallStage('fetching');
      console.log('[VocabBank] [Step 2/6] Fetching data...');
      setInstallProgress(`正在获取 ${bankMeta.name} 数据...`);
      const step2Start = Date.now();
      
      const response = await fetch(bankMeta.dataFile);
      console.log(`[VocabBank] [Step 2/6] Fetch done (${Date.now() - step2Start}ms)`, response.status);
      
      if (!response.ok) {
        throw new Error(`无法加载词库文件: ${bankMeta.dataFile} (HTTP ${response.status})`);
      }

      setInstallPercent(20);
      setInstallStage('parsing');
      console.log('[VocabBank] [Step 3/6] Parsing JSON...');
      setInstallProgress(`正在解析 ${bankMeta.name} 数据...`);
      const step3Start = Date.now();
      
      const rawData = await response.json();
      console.log(`[VocabBank] [Step 3/6] Parse done (${Date.now() - step3Start}ms)`, Array.isArray(rawData) ? `${rawData.length} items` : typeof rawData);

      setInstallPercent(30);
      setInstallStage('converting');
      console.log('[VocabBank] [Step 4/6] Converting data...');
      setInstallProgress(`正在转换 ${bankMeta.name} 数据...`);
      const step4Start = Date.now();
      
      const jsonString = JSON.stringify(rawData);
      const convertedWords = parseVocabJSON(jsonString);
      
      for (const word of convertedWords) {
        word.bankId = bank.id;
      }
      
      console.log(`[VocabBank] [Step 4/6] Convert done (${Date.now() - step4Start}ms)`, `${convertedWords.length} words`);
      if (convertedWords.length > 0) {
        console.log('[VocabBank] Sample word keys:', Object.keys(convertedWords[0]));
      }

      if (convertedWords.length === 0) {
        throw new Error('词库数据为空，无法安装');
      }

      setInstallPercent(40);
      setInstallStage('importing');
      console.log('[VocabBank] [Step 5/6] Adding words to database...');
      setInstallProgress(`正在导入 ${convertedWords.length} 个单词...`);
      const step5Start = Date.now();
      
      const onWordProgress: ProgressCallback = (current, total) => {
        const percent = 40 + Math.round((current / total) * 30);
        setInstallPercent(percent);
      };
      
      await batchAddWords(convertedWords, onWordProgress);
      console.log(`[VocabBank] [Step 5/6] Add words done (${Date.now() - step5Start}ms)`);

      setInstallPercent(70);
      setInstallStage('creating_records');
      console.log('[VocabBank] [Step 6/6] Creating study records...');
      setInstallProgress('正在创建学习记录...');
      const step6Start = Date.now();
      
      const wordTexts = convertedWords.map(w => w.word);
      const onRecordProgress: ProgressCallback = (current, total) => {
        const percent = 70 + Math.round((current / total) * 25);
        setInstallPercent(percent);
      };
      
      await batchCreateStudyRecordsForBank(bank.id, wordTexts, onRecordProgress);
      console.log(`[VocabBank] [Step 6/6] Create records done (${Date.now() - step6Start}ms)`);

      setInstallPercent(98);
      setInstallStage('finishing');
      console.log('[VocabBank] Step 7: Updating UI state...');
      setInstalledBanks(prev => new Set(prev).add(bank.id));
      refreshTotalStats();

      const totalTime = Date.now() - startTime;
      console.log(`[VocabBank] ========== SUCCESS: ${bank.name} - ${convertedWords.length} words in ${totalTime}ms ==========`);
      setInstallPercent(100);
      setInstallStage('complete');
      setInstallProgress(`安装成功！已导入 ${convertedWords.length} 个单词。`);
      
      setTimeout(() => {
        setInstallingBankId(null);
        setInstallProgress('');
        setInstallPercent(0);
        setInstallStage('');
      }, 2000);
    } catch (err) {
      const totalTime = Date.now() - startTime;
      console.error(`[VocabBank] ========== FAILED: ${bank.name} after ${totalTime}ms ==========`);
      console.error('[VocabBank] Error type:', typeof err);
      console.error('[VocabBank] Error constructor:', err?.constructor?.name);
      console.error('[VocabBank] Is Error:', err instanceof Error);
      console.error('[VocabBank] Is DOMException:', err instanceof DOMException);
      
      let message = '安装词库时发生未知错误';
      if (err instanceof Error) {
        message = err.message;
      } else if (err instanceof DOMException) {
        message = `数据库错误: ${err.name} - ${err.message || '未知错误'}`;
      } else if (typeof err === 'string') {
        message = err;
      } else if (err && typeof err === 'object') {
        const obj = err as any;
        if (obj.message) {
          message = `错误: ${obj.name ? obj.name + ': ' : ''}${obj.message}`;
        } else if (obj.name) {
          message = `错误: ${obj.name}`;
        } else {
          try {
            message = `错误: ${JSON.stringify(err, Object.getOwnPropertyNames(err), 2).substring(0, 300)}`;
          } catch {
            message = '错误: [无法序列化]';
          }
        }
      }
      
      console.error('[VocabBank] Final error message:', message);
      setError(message);
      setInstallingBankId(null);
      setInstallProgress('');
      setInstallPercent(0);
      setInstallStage('');
    }
  };

  const handleInstallPhrases = async () => {
    if (installedPhrases) return;
    if (installingBankId) {
      setError('正在安装其他词库，请稍候...');
      return;
    }

    setInstallingBankId('phrases');
    setError('');
    setInstallProgress('正在加载短语数据...');

    try {
      console.log('[Phrases] Fetching: /phrases/common-phrases.json');
      const response = await fetch('/phrases/common-phrases.json');
      if (!response.ok) {
        throw new Error(`无法加载短语数据文件 (HTTP ${response.status})`);
      }

      const phrases = await response.json();
      if (!Array.isArray(phrases) || phrases.length === 0) {
        throw new Error('短语数据为空');
      }

      console.log(`[Phrases] Loaded ${phrases.length} phrases`);
      setInstallProgress(`正在导入 ${phrases.length} 个短语...`);
      await batchAddPhrases(phrases);
      console.log('[Phrases] Import completed successfully');

      setInstalledPhrases(true);
      console.log(`[Phrases] Successfully installed ${phrases.length} phrases.`);
      setInstallProgress(`安装成功！已导入 ${phrases.length} 个短语。`);
      
      setTimeout(() => {
        setInstallingBankId(null);
        setInstallProgress('');
      }, 2000);
    } catch (err) {
      console.error('[Phrases] Error:', err);
      
      let message = '安装短语时发生未知错误';
      if (err instanceof Error) {
        message = err.message;
      }
      
      setError(message);
      setInstallingBankId(null);
      setInstallProgress('');
    }
  };

  const filteredBanks = categoryFilter === 'all' || categoryFilter === 'exam' || categoryFilter === 'scene'
    ? VOCAB_BANKS_META.filter(b => categoryFilter === 'all' || b.category === categoryFilter)
    : [];

  const examBanks = filteredBanks.filter(b => b.category === 'exam');
  const sceneBanks = filteredBanks.filter(b => b.category === 'scene');
  const showPhrases = categoryFilter === 'all' || categoryFilter === 'phrases';

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h2 className="heading-display">词库管理</h2>
        <div className="flex gap-2">
          {CATEGORY_OPTIONS.map(opt => (
            <button
              key={opt.value}
              onClick={() => setCategoryFilter(opt.value)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                categoryFilter === opt.value
                  ? 'bg-accent-primary text-white'
                  : 'bg-bg-secondary text-text-secondary hover:bg-bg-tertiary'
              }`}
            >
              {opt.icon}{opt.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {error}
          <button className="ml-2 text-red-500 underline hover:text-red-700" onClick={() => setError('')}>
            关闭
          </button>
        </div>
      )}

      {installProgress && (
        <div className={`mb-6 p-4 rounded-lg ${
          installingBankId ? 'bg-blue-50 border border-blue-200 text-blue-700' : 
          installStage === 'complete' ? 'bg-green-50 border border-green-200 text-green-700' : 'bg-blue-50 border border-blue-200 text-blue-700'
        }`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">{installProgress}</span>
            {installingBankId && <span className="text-sm font-bold">{installPercent}%</span>}
          </div>
          {installingBankId && installPercent > 0 && (
            <div className="w-full bg-blue-200 rounded-full h-2">
              <div 
                className="bg-blue-600 h-2 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${installPercent}%` }}
              />
            </div>
          )}
          {installStage === 'complete' && !installingBankId && (
            <div className="w-full bg-green-200 rounded-full h-2">
              <div className="bg-green-600 h-2 rounded-full" style={{ width: '100%' }} />
            </div>
          )}
        </div>
      )}

      {showUninstallConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-2xl">
            <h3 className="text-lg font-bold mb-3">确认卸载</h3>
            <p className="text-sm text-text-secondary mb-6">
              {showUninstallConfirm === 'phrases'
                ? '卸载短语库将删除所有短语和学习记录，此操作不可撤销。'
                : `卸载该词库将删除所有相关单词、学习记录和生词，此操作不可撤销。`}
            </p>
            <div className="flex gap-3 justify-end">
              <Button variant="secondary" onClick={() => setShowUninstallConfirm(null)}>取消</Button>
              <Button variant="danger" onClick={() => showUninstallConfirm === 'phrases' ? confirmUninstallPhrases() : confirmUninstallBank(showUninstallConfirm)}>确认卸载</Button>
            </div>
          </div>
        </div>
      )}

      {showPhrases && (
        <div className="mb-8">
          <h3 className="heading-title mb-4 flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-blue-500" />
            常用短语
            <span className="caption text-text-tertiary font-normal ml-2">实用英语习语和日常表达</span>
          </h3>
          
          {/* Phrase Progress Summary */}
          {phraseStats && phraseStats.totalPhrases > 0 && (
            <div className="mb-4 grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-bg-secondary rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-text-primary">{phraseStats.totalPhrases}</p>
                <p className="text-xs text-text-tertiary">总短语数</p>
              </div>
              <div className="bg-blue-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-blue-600">{phraseStats.studiedPhrases}</p>
                <p className="text-xs text-text-tertiary">已学习</p>
              </div>
              <div className="bg-green-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-green-600">{phraseStats.masteredPhrases}</p>
                <p className="text-xs text-text-tertiary">已掌握</p>
              </div>
              <div className="bg-amber-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-amber-600">{phraseStats.dueForReview}</p>
                <p className="text-xs text-text-tertiary">待复习</p>
              </div>
            </div>
          )}
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PHRASE_BANKS_META.map((bank) => (
              <div key={bank.id}>
                {renderPhraseCard(bank, installedPhrases, installingBankId === 'phrases', uninstallingBankId === 'phrases', handleInstallPhrases, handleUninstallPhrases, phraseStats)}
              </div>
            ))}
          </div>
        </div>
      )}

      {(categoryFilter === 'all' || categoryFilter === 'exam') && examBanks.length > 0 && (
        <div className="mb-8">
          <h3 className="heading-title mb-4 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-accent-primary" />
            考试词库
            <span className="caption text-text-tertiary font-normal ml-2">针对标准化英语考试的系统备考</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {examBanks.map((bank) => (
              <div key={bank.id}>
                {renderBankCard(bank, installedBanks.has(bank.id), installingBankId === bank.id, uninstallingBankId === bank.id, handleInstallBank, handleUninstallBank, bankProgress.get(bank.id), installingBankId === bank.id ? installStage : '', installingBankId === bank.id ? installPercent : 0)}
              </div>
            ))}
          </div>
        </div>
      )}

      {(categoryFilter === 'all' || categoryFilter === 'scene') && sceneBanks.length > 0 && (
        <div className="mb-8">
          <h3 className="heading-title mb-4 flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-green-500" />
            场景词库
            <span className="caption text-text-tertiary font-normal ml-2">按使用场景分类的实用词汇</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sceneBanks.map((bank) => (
              <div key={bank.id}>
                {renderBankCard(bank, installedBanks.has(bank.id), installingBankId === bank.id, uninstallingBankId === bank.id, handleInstallBank, handleUninstallBank, bankProgress.get(bank.id), installingBankId === bank.id ? installStage : '', installingBankId === bank.id ? installPercent : 0)}
              </div>
            ))}
          </div>
        </div>
      )}

      {filteredBanks.length === 0 && !showPhrases && (
        <div className="text-center py-12 text-text-secondary">
          暂无匹配的内容
        </div>
      )}

      <div className="mt-8 p-6 bg-bg-secondary rounded-lg">
        <BookOpen className="w-8 h-8 text-text-tertiary mx-auto mb-3" />
        <p className="body-text mb-1 text-center">安装词库后，单词和短语将加入您的学习计划</p>
        <p className="caption text-center">系统会根据艾宾浩斯遗忘曲线自动安排复习</p>
      </div>
    </div>
  );
}

function renderBankCard(
  bank: VocabBankMeta,
  isInstalled: boolean,
  isInstalling: boolean,
  isUninstalling: boolean,
  onInstall: (bank: VocabBankMeta) => void,
  onUninstall: (bankId: string) => void,
  progress?: WordBankProgress,
  installStage?: string,
  installPercent?: number
) {
  const icon = CATEGORY_ICONS[bank.id] || CATEGORY_ICONS[bank.category] || <Database className="w-6 h-6 text-accent-primary" />;

  const getInstallButtonText = () => {
    if (!isInstalling) return '安装';
    
    const stageTexts: Record<string, string> = {
      loading: '正在加载...',
      fetching: '正在获取数据...',
      parsing: '正在解析数据...',
      converting: '正在转换数据...',
      importing: `正在导入单词 (${installPercent}%)...`,
      creating_records: `正在创建记录 (${installPercent}%)...`,
      finishing: '正在完成...',
    };
    
    return stageTexts[installStage || ''] || '安装中...';
  };

  return (
    <Card key={bank.id} hover className="overflow-hidden">
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className="w-10 h-10 bg-accent-light rounded-lg flex items-center justify-center">
            {icon}
          </div>
          {isInstalled && (
            <span className="inline-flex items-center gap-1 text-xs text-green-600 bg-green-50 px-2 py-1 rounded-full">
              <Check className="w-3 h-3" /> 已安装
            </span>
          )}
        </div>
        <h3 className="heading-title text-base mb-1">{bank.name}</h3>
        <p className="text-sm text-text-secondary mb-3 line-clamp-2">{bank.description}</p>
        <div className="flex flex-wrap gap-1 mb-3">
          {bank.tags.map(tag => (
            <span key={tag} className="text-xs bg-bg-tertiary text-text-tertiary px-2 py-0.5 rounded">{tag}</span>
          ))}
        </div>

        {/* Progress Bar for Installed Banks */}
        {isInstalled && progress && (
          <div className="mb-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-text-tertiary">学习进度</span>
              <span className="font-medium text-accent-primary">{progress.completionRate}%</span>
            </div>
            <div className="w-full bg-bg-tertiary rounded-full h-2">
              <div
                className="bg-accent-primary h-2 rounded-full transition-all duration-300"
                style={{ width: `${progress.completionRate}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-text-tertiary">
              <span className="flex items-center gap-1">
                <Target className="w-3 h-3" />
                已学 {progress.learnedWords} / {progress.totalWords}
              </span>
              <span className="flex items-center gap-1">
                <Star className="w-3 h-3" />
                已掌握 {progress.masteredWords}
              </span>
            </div>
            {progress.dueForReview > 0 && (
              <div className="text-xs text-amber-600 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" />
                {progress.dueForReview} 个单词待复习
              </div>
            )}
          </div>
        )}

        {/* Progress Bar for Installing Banks */}
        {isInstalling && installPercent !== undefined && installPercent > 0 && (
          <div className="mb-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-text-tertiary">安装进度</span>
              <span className="font-medium text-blue-600">{installPercent}%</span>
            </div>
            <div className="w-full bg-blue-100 rounded-full h-2">
              <div
                className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                style={{ width: `${installPercent}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <span className="caption text-text-tertiary">{bank.wordCount} 词 · {bank.level}</span>
          {isInstalled ? (
            <div className="flex gap-2">
              <Link to={`/words?bank=${bank.id}`}>
                <Button variant="secondary" size="sm">
                  {progress?.dueForReview ? `复习 (${progress.dueForReview})` : '开始学习'} <ArrowRight className="w-3 h-3 ml-1" />
                </Button>
              </Link>
              <Button
                variant="danger"
                size="sm"
                onClick={() => onUninstall(bank.id)}
                isLoading={isUninstalling}
                disabled={isUninstalling}
              >
                <Trash2 className="w-3 h-3" />
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              onClick={() => onInstall(bank)}
              isLoading={isInstalling}
              disabled={isInstalling}
            >
              {getInstallButtonText()}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function renderPhraseCard(
  bank: PhraseBankMeta,
  isInstalled: boolean,
  isInstalling: boolean,
  isUninstalling: boolean,
  onInstall: () => void,
  onUninstall: () => void,
  stats?: { totalPhrases: number; studiedPhrases: number; masteredPhrases: number; dueForReview: number; overallAccuracy: number } | null
) {
  return (
    <Card hover className="overflow-hidden">
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
            <MessageSquare className="w-6 h-6 text-blue-500" />
          </div>
          {isInstalled && (
            <span className="inline-flex items-center gap-1 text-xs text-green-600 bg-green-50 px-2 py-1 rounded-full">
              <Check className="w-3 h-3" /> 已安装
            </span>
          )}
        </div>
        <h3 className="heading-title text-base mb-1">{bank.name}</h3>
        <p className="text-sm text-text-secondary mb-3 line-clamp-2">{bank.description}</p>

        {/* Progress Bar for Installed Phrases */}
        {isInstalled && stats && (
          <div className="mb-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-text-tertiary">学习进度</span>
              <span className="font-medium text-blue-600">{stats.totalPhrases > 0 ? Math.round((stats.studiedPhrases / stats.totalPhrases) * 100) : 0}%</span>
            </div>
            <div className="w-full bg-bg-tertiary rounded-full h-2">
              <div
                className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                style={{ width: `${stats.totalPhrases > 0 ? (stats.studiedPhrases / stats.totalPhrases) * 100 : 0}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-text-tertiary">
              <span className="flex items-center gap-1">
                <Target className="w-3 h-3" />
                已学 {stats.studiedPhrases} / {stats.totalPhrases}
              </span>
              <span className="flex items-center gap-1">
                <Star className="w-3 h-3" />
                已掌握 {stats.masteredPhrases}
              </span>
            </div>
            {stats.dueForReview > 0 && (
              <div className="text-xs text-amber-600 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" />
                {stats.dueForReview} 个短语待复习
              </div>
            )}
            {stats.overallAccuracy > 0 && (
              <div className="text-xs text-green-600">
                正确率 {stats.overallAccuracy}%
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between">
          <span className="caption text-text-tertiary">{bank.count} 短语 · 日常/商务/旅行</span>
          {isInstalled ? (
            <div className="flex gap-2">
              <Link to="/phrases">
                <Button variant="secondary" size="sm">
                  {stats?.dueForReview ? `复习 (${stats.dueForReview})` : '开始学习'} <ArrowRight className="w-3 h-3 ml-1" />
                </Button>
              </Link>
              <Button
                variant="danger"
                size="sm"
                onClick={onUninstall}
                isLoading={isUninstalling}
                disabled={isUninstalling}
              >
                <Trash2 className="w-3 h-3" />
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              onClick={onInstall}
              isLoading={isInstalling}
              disabled={isInstalling}
            >
              {isInstalling ? '安装中...' : '安装'}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
