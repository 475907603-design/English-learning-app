import { useState, useRef, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AlertCircle, Database, Trash2, Download, Upload, CheckCircle, UserPlus, SwitchCamera, User, X, Target, Clock, BookOpen, Brain, Settings2 } from 'lucide-react';
import { clearCurrentUserData, exportAllData, importAllData, checkDataIntegrity, deleteUser as dbDeleteUser, getAutoBackupInfo, performAutoBackup, restoreFromAutoBackup, type ExportData } from '@/db';
import { useUserStore } from '@/stores/userStore';
import { loadLearningPlanSettings, saveLearningPlanSettings, type LearningPlanSettings, loadMemoryCurveSettings, saveMemoryCurveSettings, type MemoryCurveSettings } from '@/stores/appStore';
import { useAppStore } from '@/stores/appStore';

const AVATARS = ['👤', '👨‍🎓', '👩‍🎓', '🧑‍💻', '👨‍💼', '👩‍💼', '🧑‍🔬', '👨‍🏫', '👩‍🏫', '🦊', '🐱', '🐶', '🦁', '🐼', '🐨', '🦄'];

export function Settings() {
  const { currentUser, allUsers, loadUsers, switchUser, createNewUser } = useUserStore();
  const { refreshDueReviews, refreshTodayStats, refreshTotalStats } = useAppStore();
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ success: boolean; message: string } | null>(null);
  const [importStatus, setImportStatus] = useState<{ success: boolean; message: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isIntegrityChecking, setIsIntegrityChecking] = useState(false);
  const [integrityReport, setIntegrityReport] = useState<{ isValid: boolean; issues: string[] } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Account management state
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [showSwitchUser, setShowSwitchUser] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newAvatar, setNewAvatar] = useState('👤');
  const [isCreating, setIsCreating] = useState(false);
  const [importPreview, setImportPreview] = useState<ExportData | null>(null);
  const [showImportConfirm, setShowImportConfirm] = useState(false);
  const [autoBackupInfo, setAutoBackupInfo] = useState<{ lastBackupTime: string | null; backupSize: number } | null>(null);
  const [isBackingUp, setIsBackingUp] = useState(false);

  // Learning plan state
  const [learningPlan, setLearningPlan] = useState<LearningPlanSettings>(loadLearningPlanSettings());
  const [isSavingPlan, setIsSavingPlan] = useState(false);

  // Memory curve settings state
  const [memoryCurve, setMemoryCurve] = useState<MemoryCurveSettings>(loadMemoryCurveSettings());
  const [isSavingMemoryCurve, setIsSavingMemoryCurve] = useState(false);

  const handleSaveLearningPlan = async () => {
    setIsSavingPlan(true);
    saveLearningPlanSettings(learningPlan);
    await new Promise(resolve => setTimeout(resolve, 300));
    setIsSavingPlan(false);
  };

  const handleSaveMemoryCurve = async () => {
    setIsSavingMemoryCurve(true);
    saveMemoryCurveSettings(memoryCurve);
    await new Promise(resolve => setTimeout(resolve, 300));
    setIsSavingMemoryCurve(false);
  };
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    loadUsers();
    getAutoBackupInfo().then(setAutoBackupInfo);
  }, []);

  const handleExport = async () => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const data = await exportAllData();
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const username = currentUser?.username || 'backup';
      const date = new Date().toISOString().slice(0, 10);
      a.download = `english-learning-${username}-${date}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setExportStatus({ success: true, message: '数据导出成功！' });
    } catch (error) {
      console.error('Export failed:', error);
      setExportStatus({ success: false, message: '导出失败，请重试' });
    }
    setIsExporting(false);
  };

  const handleImportSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data: ExportData = JSON.parse(text);

      // Validate format
      if (!data.version || (!data.words && !data.studyRecords && !data.favorites)) {
        setImportStatus({ success: false, message: '文件格式不正确，请选择有效的备份文件' });
        return;
      }

      setImportPreview(data);
      setShowImportConfirm(true);
    } catch (error) {
      console.error('Import parse failed:', error);
      setImportStatus({ success: false, message: '文件解析失败，请确认文件格式正确' });
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleImportConfirm = async () => {
    if (!importPreview) return;

    setIsImporting(true);
    setImportStatus(null);
    setShowImportConfirm(false);
    try {
      const result = await importAllData(importPreview, true);
      setImportStatus({ success: result.success, message: result.message });
      setImportPreview(null);
    } catch (error) {
      setImportStatus({ success: false, message: `导入失败：${(error as Error).message}` });
    }
    setIsImporting(false);
  };

  const handleCreateUser = async () => {
    if (!newUsername.trim()) return;
    setIsCreating(true);
    try {
      const user = await createNewUser(newUsername.trim(), newAvatar);
      if (user) {
        await Promise.all([refreshDueReviews(), refreshTodayStats(), refreshTotalStats()]);
        setNewUsername('');
        setNewAvatar('👤');
        setShowCreateUser(false);
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteUser = async (userId: number) => {
    try {
      await dbDeleteUser(userId);
      await loadUsers();
      await Promise.all([refreshDueReviews(), refreshTodayStats(), refreshTotalStats()]);
    } catch (error) {
      console.error('Delete user failed:', error);
    }
  };

  const handleCheckIntegrity = async () => {
    setIsIntegrityChecking(true);
    setIntegrityReport(null);
    try {
      const report = await checkDataIntegrity();
      setIntegrityReport({ isValid: report.isValid, issues: report.issues });
    } finally {
      setIsIntegrityChecking(false);
    }
  };

  const handleResetData = async () => {
    setIsResetting(true);
    await clearCurrentUserData();
    setIsResetting(false);
    setShowResetConfirm(false);
    window.location.reload();
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h2 className="heading-display">设置</h2>

      {/* Account Management Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="w-5 h-5" />
            账户管理
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Current User */}
          {currentUser && (
            <div className="flex items-center gap-4 p-4 bg-bg-secondary rounded-lg">
              <div className="w-12 h-12 rounded-full bg-accent-light flex items-center justify-center text-2xl">
                {currentUser.avatar}
              </div>
              <div className="flex-1">
                <p className="font-medium text-text-primary">{currentUser.username}</p>
                <p className="text-xs text-text-tertiary">创建于 {new Date(currentUser.createdAt).toLocaleDateString('zh-CN')}</p>
              </div>
              <span className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded-full">当前账户</span>
            </div>
          )}

          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowCreateUser(true)}>
              <UserPlus className="w-4 h-4 mr-2" />创建账户
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setShowSwitchUser(true)}>
              <SwitchCamera className="w-4 h-4 mr-2" />切换账户
            </Button>
          </div>

          {/* All Users List */}
          {allUsers.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-text-tertiary uppercase tracking-wide">所有账户（点击直接切换）</p>
              {allUsers.map(user => (
                <button
                  key={user.id}
                  onClick={async () => {
                    if (user.id !== currentUser?.id) {
                      await switchUser(user.id!);
                      await Promise.all([refreshDueReviews(), refreshTodayStats(), refreshTotalStats()]);
                    }
                  }}
                  className={`w-full flex items-center gap-3 p-3 rounded-lg transition-all ${
                    user.id === currentUser?.id 
                      ? 'bg-accent-light/30 border border-accent-primary/20' 
                      : 'bg-bg-secondary hover:bg-bg-tertiary cursor-pointer'
                  }`}
                >
                  <div className="w-8 h-8 rounded-full bg-bg-tertiary flex items-center justify-center text-lg">
                    {user.avatar}
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <p className="text-sm font-medium text-text-primary truncate">{user.username}</p>
                  </div>
                  {user.id === currentUser?.id && (
                    <span className="text-xs text-accent-primary flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" /> 当前
                    </span>
                  )}
                  {user.id !== currentUser?.id && allUsers.length > 1 && (
                    <span className="text-xs text-text-tertiary">点击切换</span>
                  )}
                  {user.id !== currentUser?.id && allUsers.length > 1 && (
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (window.confirm(`确定要删除账户 "${user.username}" 及其所有数据吗？此操作不可恢复。`)) {
                          await handleDeleteUser(user.id!);
                        }
                      }}
                      className="p-1.5 rounded text-text-tertiary hover:text-red-600 hover:bg-red-50 transition-colors"
                      title="删除账户"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Learning Plan Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="w-5 h-5" />
            学习计划设置
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="text-sm text-text-tertiary">设置每日学习目标，系统将根据您的计划智能安排学习内容。</p>
          
          {/* Plan Mode Selector */}
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setLearningPlan({ ...learningPlan, planMode: 'daily' })}
              className={`p-4 rounded-lg border-2 transition-all ${
                learningPlan.planMode === 'daily'
                  ? 'border-accent-primary bg-accent-light/20'
                  : 'border-border bg-bg-secondary hover:border-accent-light'
              }`}
            >
              <Target className={`w-6 h-6 mb-2 ${learningPlan.planMode === 'daily' ? 'text-accent-primary' : 'text-text-tertiary'}`} />
              <p className={`font-medium ${learningPlan.planMode === 'daily' ? 'text-accent-primary' : 'text-text-primary'}`}>
                定额模式
              </p>
              <p className="text-xs text-text-tertiary mt-1">按每日固定数量学习</p>
            </button>
            <button
              onClick={() => setLearningPlan({ ...learningPlan, planMode: 'target-days' })}
              className={`p-4 rounded-lg border-2 transition-all ${
                learningPlan.planMode === 'target-days'
                  ? 'border-accent-primary bg-accent-light/20'
                  : 'border-border bg-bg-secondary hover:border-accent-light'
              }`}
            >
              <Clock className={`w-6 h-6 mb-2 ${learningPlan.planMode === 'target-days' ? 'text-accent-primary' : 'text-text-tertiary'}`} />
              <p className={`font-medium ${learningPlan.planMode === 'target-days' ? 'text-accent-primary' : 'text-text-primary'}`}>
                定天数模式
              </p>
              <p className="text-xs text-text-tertiary mt-1">设定天数完成词库</p>
            </button>
          </div>

          <div className="space-y-4">
            {/* Daily New Words - 仅在定额模式下显示 */}
            {learningPlan.planMode === 'daily' && (
              <>
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium text-text-primary mb-2">
                    <BookOpen className="w-4 h-4 text-accent-primary" />
                    每日新学单词
                  </label>
                  <div className="flex items-center gap-4">
                    <input
                      type="range"
                      min="5"
                      max="100"
                      step="5"
                      value={learningPlan.dailyNewWords}
                      onChange={(e) => setLearningPlan({ ...learningPlan, dailyNewWords: parseInt(e.target.value) })}
                      className="flex-1 h-2 bg-bg-tertiary rounded-lg appearance-none cursor-pointer accent-accent-primary"
                    />
                    <span className="text-lg font-semibold text-text-primary min-w-[3rem] text-center">
                      {learningPlan.dailyNewWords}
                    </span>
                  </div>
                  <p className="text-xs text-text-tertiary mt-1">每天学习 {learningPlan.dailyNewWords} 个新单词</p>
                </div>

                {/* Daily Review Words */}
                <div>
                  <label className="flex items-center gap-2 text-sm font-medium text-text-primary mb-2">
                    <Target className="w-4 h-4 text-accent-primary" />
                    每日复习单词
                  </label>
                  <div className="flex items-center gap-4">
                    <input
                      type="range"
                      min="10"
                      max="200"
                      step="10"
                      value={learningPlan.dailyReviewWords}
                      onChange={(e) => setLearningPlan({ ...learningPlan, dailyReviewWords: parseInt(e.target.value) })}
                      className="flex-1 h-2 bg-bg-tertiary rounded-lg appearance-none cursor-pointer accent-accent-primary"
                    />
                    <span className="text-lg font-semibold text-text-primary min-w-[3rem] text-center">
                      {learningPlan.dailyReviewWords}
                    </span>
                  </div>
                  <p className="text-xs text-text-tertiary mt-1">每天复习 {learningPlan.dailyReviewWords} 个单词</p>
                </div>
              </>
            )}

            {/* Target Days - 仅在定天数模式下显示 */}
            {learningPlan.planMode === 'target-days' && (
              <div>
                <label className="flex items-center gap-2 text-sm font-medium text-text-primary mb-2">
                  <Clock className="w-4 h-4 text-accent-primary" />
                  目标完成天数
                </label>
                <div className="flex items-center gap-4">
                  <input
                    type="range"
                    min="7"
                    max="365"
                    step="7"
                    value={learningPlan.targetDays || 30}
                    onChange={(e) => setLearningPlan({ ...learningPlan, targetDays: parseInt(e.target.value) })}
                    className="flex-1 h-2 bg-bg-tertiary rounded-lg appearance-none cursor-pointer accent-accent-primary"
                  />
                  <span className="text-lg font-semibold text-text-primary min-w-[3rem] text-center">
                    {learningPlan.targetDays}
                  </span>
                </div>
                <p className="text-xs text-text-tertiary mt-1">
                  在 {learningPlan.targetDays} 天内完成词库学习（约每日 ~{Math.ceil(1000 / (learningPlan.targetDays || 30))} 词）
                </p>
              </div>
            )}

            {/* Daily Study Minutes - 两种模式都显示 */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-text-primary mb-2">
                <Clock className="w-4 h-4 text-accent-primary" />
                每日学习时长
              </label>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min="10"
                  max="120"
                  step="5"
                  value={learningPlan.dailyStudyMinutes}
                  onChange={(e) => setLearningPlan({ ...learningPlan, dailyStudyMinutes: parseInt(e.target.value) })}
                  className="flex-1 h-2 bg-bg-tertiary rounded-lg appearance-none cursor-pointer accent-accent-primary"
                />
                <span className="text-lg font-semibold text-text-primary min-w-[3rem] text-center">
                  {learningPlan.dailyStudyMinutes}
                </span>
              </div>
              <p className="text-xs text-text-tertiary mt-1">每天学习 {learningPlan.dailyStudyMinutes} 分钟</p>
            </div>
          </div>

          <Button 
            onClick={handleSaveLearningPlan} 
            isLoading={isSavingPlan}
            className="w-full"
          >
            <CheckCircle className="w-4 h-4 mr-2" />
            保存学习计划
          </Button>
        </CardContent>
      </Card>

      {/* Memory Curve Settings Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Brain className="w-5 h-5" />
            记忆曲线个性化设置
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="text-sm text-text-tertiary">
            基于艾宾浩斯遗忘曲线，您可以自定义复习间隔。调整后将应用到所有学习模块。
          </p>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-text-primary mb-2 flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-accent-primary" />
                复习间隔设置（共8个阶段）
              </label>
              <div className="grid grid-cols-2 gap-3">
                {memoryCurve.intervals.map((ms, i) => {
                  const minutes = ms / (1000 * 60);
                  const hours = minutes / 60;
                  const days = hours / 24;
                  let display = '';
                  if (days >= 1) display = `${Math.round(days)}天`;
                  else if (hours >= 1) display = `${Math.round(hours)}小时`;
                  else display = `${Math.round(minutes)}分钟`;
                  
                  const stageLabels = ['初学', '熟悉', '巩固', '强化', '保持', '稳定', '巩固', '掌握'];
                  
                  return (
                    <div key={i} className="p-3 bg-bg-secondary rounded-lg">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-accent-primary">
                          阶段 {i + 1}: {stageLabels[i]}
                        </span>
                        <span className="text-sm font-bold text-text-primary">
                          {display}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="5"
                        max={i < 2 ? 60 : i < 4 ? 48 : 30}
                        step={i < 2 ? 5 : i < 4 ? 1 : 1}
                        value={i < 2 ? Math.round(minutes) : i < 4 ? Math.round(hours) : Math.round(days)}
                        onChange={(e) => {
                          const newIntervals = [...memoryCurve.intervals];
                          const val = parseInt(e.target.value);
                          if (i < 2) newIntervals[i] = val * 60 * 1000;
                          else if (i < 4) newIntervals[i] = val * 60 * 60 * 1000;
                          else newIntervals[i] = val * 24 * 60 * 60 * 1000;
                          setMemoryCurve({ ...memoryCurve, intervals: newIntervals });
                        }}
                        className="w-full h-1.5 bg-bg-tertiary rounded-lg appearance-none cursor-pointer accent-accent-primary"
                      />
                      <div className="flex justify-between text-[10px] text-text-tertiary mt-1">
                        <span>短</span>
                        <span>长</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Stage increment/decrement settings */}
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-medium text-text-secondary mb-1 block">
                  "认识"按钮
                </label>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setMemoryCurve({ ...memoryCurve, knownStageIncrement: Math.max(1, memoryCurve.knownStageIncrement - 1) })}
                    className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-tertiary flex items-center justify-center text-lg font-bold"
                  >
                    -
                  </button>
                  <span className="text-lg font-bold text-text-primary min-w-[2rem] text-center">
                    +{memoryCurve.knownStageIncrement}
                  </span>
                  <button
                    onClick={() => setMemoryCurve({ ...memoryCurve, knownStageIncrement: Math.min(2, memoryCurve.knownStageIncrement + 1) })}
                    className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-tertiary flex items-center justify-center text-lg font-bold"
                  >
                    +
                  </button>
                </div>
                <p className="text-[10px] text-text-tertiary mt-1">每次认识提升的stage数</p>
              </div>

              <div>
                <label className="text-xs font-medium text-text-secondary mb-1 block">
                  "模糊"按钮
                </label>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setMemoryCurve({ ...memoryCurve, vagueStageIncrement: Math.max(-1, memoryCurve.vagueStageIncrement - 1) })}
                    className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-tertiary flex items-center justify-center text-lg font-bold"
                  >
                    -
                  </button>
                  <span className="text-lg font-bold text-text-primary min-w-[2rem] text-center">
                    {memoryCurve.vagueStageIncrement >= 0 ? '+' : ''}{memoryCurve.vagueStageIncrement}
                  </span>
                  <button
                    onClick={() => setMemoryCurve({ ...memoryCurve, vagueStageIncrement: Math.min(1, memoryCurve.vagueStageIncrement + 1) })}
                    className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-tertiary flex items-center justify-center text-lg font-bold"
                  >
                    +
                  </button>
                </div>
                <p className="text-[10px] text-text-tertiary mt-1">每次模糊提升的stage数</p>
              </div>

              <div>
                <label className="text-xs font-medium text-text-secondary mb-1 block">
                  "忘记"按钮
                </label>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setMemoryCurve({ ...memoryCurve, forgottenStageDecrement: Math.max(1, memoryCurve.forgottenStageDecrement - 1) })}
                    className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-tertiary flex items-center justify-center text-lg font-bold"
                  >
                    -
                  </button>
                  <span className="text-lg font-bold text-text-primary min-w-[2rem] text-center">
                    -{memoryCurve.forgottenStageDecrement}
                  </span>
                  <button
                    onClick={() => setMemoryCurve({ ...memoryCurve, forgottenStageDecrement: Math.min(3, memoryCurve.forgottenStageDecrement + 1) })}
                    className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-tertiary flex items-center justify-center text-lg font-bold"
                  >
                    +
                  </button>
                </div>
                <p className="text-[10px] text-text-tertiary mt-1">每次忘记降低的stage数</p>
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-xs text-blue-700">
                💡 提示：建议根据自己的记忆能力调整间隔。记忆力好的可以拉长间隔，记忆力一般的可以缩短间隔。
              </p>
            </div>
          </div>

          <Button 
            onClick={handleSaveMemoryCurve} 
            isLoading={isSavingMemoryCurve}
            className="w-full"
          >
            <CheckCircle className="w-4 h-4 mr-2" />
            保存记忆曲线设置
          </Button>
        </CardContent>
      </Card>

      {/* Data Management Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="w-5 h-5" />
            数据管理
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Export */}
          <div className="flex items-center justify-between p-4 bg-bg-secondary rounded-lg">
            <div>
              <p className="font-medium">导出数据</p>
              <p className="caption">将所有学习记录导出为 JSON 文件</p>
            </div>
            <Button variant="secondary" size="sm" onClick={handleExport} isLoading={isExporting}>
              <Download className="w-4 h-4 mr-2" />导出
            </Button>
          </div>
          {exportStatus && (
            <div className={`p-3 rounded-lg text-sm flex items-center gap-2 ${
              exportStatus.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}>
              {exportStatus.success ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              {exportStatus.message}
            </div>
          )}

          {/* Import */}
          <div className="flex items-center justify-between p-4 bg-bg-secondary rounded-lg">
            <div>
              <p className="font-medium">导入数据</p>
              <p className="caption">从备份文件导入学习记录</p>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleImportSelect}
                className="hidden"
              />
              <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} isLoading={isImporting}>
                <Upload className="w-4 h-4 mr-2" />导入
              </Button>
            </div>
          </div>
          {importStatus && (
            <div className={`p-3 rounded-lg text-sm flex items-center gap-2 ${
              importStatus.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}>
              {importStatus.success ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              {importStatus.message}
            </div>
          )}

          {/* Data Integrity Check */}
          <div className="flex items-center justify-between p-4 bg-bg-secondary rounded-lg">
            <div>
              <p className="font-medium">数据完整性检查</p>
              <p className="caption">检查数据库完整性和一致性</p>
            </div>
            <Button variant="secondary" size="sm" onClick={handleCheckIntegrity} isLoading={isIntegrityChecking}>
              检查
            </Button>
          </div>
          {integrityReport && (
            <div className={`p-3 rounded-lg text-sm ${
              integrityReport.isValid ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'
            }`}>
              <p className="font-medium">{integrityReport.isValid ? '✓ 数据完整性良好' : '⚠ 发现以下问题'}</p>
              {!integrityReport.isValid && (
                <ul className="mt-2 space-y-1">
                  {integrityReport.issues.map((issue, i) => (
                    <li key={i} className="flex items-start gap-1">
                      <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
                      {issue}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Auto Backup */}
          <div className="p-4 bg-bg-secondary rounded-lg space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">自动备份</p>
                <p className="caption">每24小时自动备份一次学习数据</p>
              </div>
              <Button variant="secondary" size="sm" onClick={async () => { setIsBackingUp(true); const ok = await performAutoBackup(); setBackupStatus({ success: ok, message: ok ? '备份成功' : '备份失败' }); const info = await getAutoBackupInfo(); setAutoBackupInfo(info); setIsBackingUp(false); }} isLoading={isBackingUp}>
                立即备份
              </Button>
            </div>
            {autoBackupInfo?.lastBackupTime && (
              <p className="text-xs text-text-tertiary">
                上次备份：{new Date(autoBackupInfo.lastBackupTime).toLocaleString('zh-CN')}
                {autoBackupInfo.backupSize > 0 && ` (${(autoBackupInfo.backupSize / 1024).toFixed(1)} KB)`}
              </p>
            )}
            {autoBackupInfo?.lastBackupTime && (
              <Button variant="ghost" size="sm" className="text-amber-600 hover:bg-amber-50" onClick={async () => { setIsRestoringBackup(true); const result = await restoreFromAutoBackup(); setBackupStatus({ success: result.success, message: result.message }); setIsRestoringBackup(false); }} isLoading={isRestoringBackup}>
                从自动备份恢复
              </Button>
            )}
          </div>
          {backupStatus && (
            <div className={`p-3 rounded-lg text-sm flex items-center gap-2 ${
              backupStatus.success ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}>
              {backupStatus.success ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              {backupStatus.message}
            </div>
          )}

          {/* Reset */}
          <div className="flex items-center justify-between p-4 bg-red-50 rounded-lg">
            <div>
              <p className="font-medium text-red-700">重置所有数据</p>
              <p className="caption text-red-500">这将清除所有学习记录，不可恢复</p>
            </div>
            <Button variant="ghost" className="text-red-600 hover:bg-red-100" size="sm" onClick={() => setShowResetConfirm(true)}>
              <Trash2 className="w-4 h-4 mr-2" />重置
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* About Card */}
      <Card>
        <CardHeader><CardTitle>关于</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2 text-sm text-text-secondary">
            <p><strong>应用名称：</strong>英语学习助手</p>
            <p><strong>版本：</strong>v1.0.0</p>
            <p><strong>技术栈：</strong>React + TypeScript + Vite + Electron</p>
            <p><strong>存储方式：</strong>IndexedDB 本地存储</p>
            <p className="mt-4 text-text-tertiary">
              本软件基于艾宾浩斯遗忘曲线设计，帮助您高效记忆英语单词和短语。
              数据完全存储在本地，保护您的隐私。
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Create User Modal */}
      {showCreateUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md mx-4">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>创建新账户</CardTitle>
              <button onClick={() => { setShowCreateUser(false); setNewUsername(''); setNewAvatar('👤'); }} className="p-1 hover:bg-bg-secondary rounded">
                <X className="w-5 h-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-sm font-medium text-text-secondary mb-1 block">用户名</label>
                <input
                  type="text"
                  placeholder="输入用户名..."
                  value={newUsername}
                  onChange={e => setNewUsername(e.target.value)}
                  className="input w-full"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-sm font-medium text-text-secondary mb-2 block">选择头像</label>
                <div className="grid grid-cols-8 gap-2">
                  {AVATARS.map(avatar => (
                    <button
                      key={avatar}
                      onClick={() => setNewAvatar(avatar)}
                      className={`w-10 h-10 rounded-lg flex items-center justify-center text-xl transition-all ${
                        newAvatar === avatar
                          ? 'bg-accent-light border-2 border-accent-primary scale-110'
                          : 'bg-bg-secondary border-2 border-transparent hover:bg-bg-tertiary'
                      }`}
                    >
                      {avatar}
                    </button>
                  ))}
                </div>
              </div>
              <Button
                onClick={handleCreateUser}
                isLoading={isCreating}
                disabled={!newUsername.trim()}
                className="w-full"
              >
                <UserPlus className="w-4 h-4 mr-2" />创建账户
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Switch User Modal */}
      {showSwitchUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md mx-4">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>切换账户</CardTitle>
              <button onClick={() => setShowSwitchUser(false)} className="p-1 hover:bg-bg-secondary rounded">
                <X className="w-5 h-5" />
              </button>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {allUsers.map(user => (
                  <button
                    key={user.id}
                    onClick={async () => {
                      await switchUser(user.id!);
                      await Promise.all([refreshDueReviews(), refreshTodayStats(), refreshTotalStats()]);
                      setShowSwitchUser(false);
                    }}
                    className={`w-full flex items-center gap-3 p-3 rounded-lg transition-all ${
                      user.id === currentUser?.id
                        ? 'bg-accent-light border border-accent-primary'
                        : 'bg-bg-secondary hover:bg-bg-tertiary'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-bg-tertiary flex items-center justify-center text-xl">
                      {user.avatar}
                    </div>
                    <div className="flex-1 text-left">
                      <p className="font-medium text-text-primary">{user.username}</p>
                      <p className="text-xs text-text-tertiary">创建于 {new Date(user.createdAt).toLocaleDateString('zh-CN')}</p>
                    </div>
                    {user.id === currentUser?.id && (
                      <CheckCircle className="w-5 h-5 text-accent-primary" />
                    )}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Import Confirm Modal */}
      {showImportConfirm && importPreview && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md mx-4">
            <CardContent className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-amber-100 rounded-full flex items-center justify-center">
                  <AlertCircle className="w-5 h-5 text-amber-600" />
                </div>
                <h3 className="heading-title">确认导入？</h3>
              </div>
              <p className="body-text mb-4 text-red-600 font-medium">
                ⚠️ 导入将覆盖当前用户的所有现有数据，此操作不可恢复！
              </p>
              <div className="bg-bg-secondary rounded-lg p-4 mb-6 space-y-2 text-sm">
                <p><strong>导出时间：</strong>{new Date(importPreview.exportDate).toLocaleString('zh-CN')}</p>
                {importPreview.user && <p><strong>原账户：</strong>{importPreview.user.username}</p>}
                <p className="pt-2 border-t border-border"><strong>包含数据：</strong></p>
                <div className="grid grid-cols-2 gap-1">
                  {importPreview.words?.length > 0 && <p>• {importPreview.words.length} 个单词</p>}
                  {importPreview.studyRecords?.length > 0 && <p>• {importPreview.studyRecords.length} 条学习记录</p>}
                  {importPreview.favorites?.length > 0 && <p>• {importPreview.favorites.length} 个收藏</p>}
                  {importPreview.errorNotebook?.length > 0 && <p>• {importPreview.errorNotebook.length} 条错题</p>}
                  {importPreview.studyStats?.length > 0 && <p>• {importPreview.studyStats.length} 条统计</p>}
                  {importPreview.phrases?.length > 0 && <p>• {importPreview.phrases.length} 个短语</p>}
                </div>
              </div>
              <div className="flex gap-3">
                <Button variant="secondary" className="flex-1" onClick={() => { setShowImportConfirm(false); setImportPreview(null); }}>取消</Button>
                <Button variant="ghost" className="flex-1 text-red-600 hover:bg-red-100" onClick={handleImportConfirm} isLoading={isImporting}>
                  确认导入
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Reset Confirm Modal */}
      {showResetConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md mx-4">
            <CardContent className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                  <AlertCircle className="w-5 h-5 text-red-600" />
                </div>
                <h3 className="heading-title">确认重置？</h3>
              </div>
              <p className="body-text mb-6">此操作将永久删除当前账户的所有学习记录、单词和统计数据，无法恢复。确定要继续吗？</p>
              <div className="flex gap-3">
                <Button variant="secondary" className="flex-1" onClick={() => setShowResetConfirm(false)}>取消</Button>
                <Button variant="ghost" className="flex-1 text-red-600 hover:bg-red-100" onClick={handleResetData} isLoading={isResetting}>
                  确认重置
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
