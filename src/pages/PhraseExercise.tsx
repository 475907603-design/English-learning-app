import { useState, useEffect, useCallback } from 'react'
import { getAllPhrases } from '@/db'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { speak } from '@/lib/utils'
import { 
  ArrowLeft, 
  Volume2, 
  Check, 
  X, 
  RotateCw, 
  Trophy,
  Brain,
  Headphones,
  HelpCircle,
  ChevronRight,
  Award
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { Phrase } from '@/types'

type ExerciseType = 'fill-blank' | 'listening' | 'multiple-choice'
type ExerciseState = 'ready' | 'answering' | 'correct' | 'wrong' | 'completed'

interface ExerciseQuestion {
  phrase: Phrase
  type: ExerciseType
  question: string
  options?: string[]
  correctAnswer: string
  hint?: string
}

interface ExerciseResult {
  phrase: Phrase
  correct: boolean
  userAnswer: string
}

const EXERCISE_TYPES: Array<{ id: ExerciseType; label: string; icon: React.ReactNode; desc: string }> = [
  { 
    id: 'fill-blank', 
    label: '填空题', 
    icon: <HelpCircle className="w-5 h-5" />,
    desc: '根据中文释义和例句，填写完整的短语'
  },
  { 
    id: 'listening', 
    label: '听力理解', 
    icon: <Headphones className="w-5 h-5" />,
    desc: '听发音，选出或写出正确的短语'
  },
  { 
    id: 'multiple-choice', 
    label: '选择题', 
    icon: <Brain className="w-5 h-5" />,
    desc: '根据释义选择正确的短语'
  },
]

export function PhraseExercise() {
  const navigate = useNavigate()
  const [phrases, setPhrases] = useState<Phrase[]>([])
  const [selectedType, setSelectedType] = useState<ExerciseType | null>(null)
  const [questions, setQuestions] = useState<ExerciseQuestion[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [exerciseState, setExerciseState] = useState<ExerciseState>('ready')
  const [userAnswer, setUserAnswer] = useState('')
  const [selectedOption, setSelectedOption] = useState<string | null>(null)
  const [results, setResults] = useState<ExerciseResult[]>([])
  const [showHint, setShowHint] = useState(false)
  const [playCount, setPlayCount] = useState(0)

  useEffect(() => { loadPhrases() }, [])

  const loadPhrases = async () => {
    const data = await getAllPhrases()
    setPhrases(data)
  }

  const generateQuestions = useCallback((type: ExerciseType): ExerciseQuestion[] => {
    const shuffled = [...phrases].sort(() => Math.random() - 0.5)
    const count = Math.min(10, shuffled.length)
    const selected = shuffled.slice(0, count)

    return selected.map((phrase) => {
      if (type === 'fill-blank') {
        const words = phrase.phrase.split(' ')
        const blankIndex = Math.floor(Math.random() * words.length)
        const questionText = words.map((w, i) => i === blankIndex ? '_____' : w).join(' ')
        
        return {
          phrase,
          type: 'fill-blank',
          question: `填写完整短语：${questionText}`,
          correctAnswer: phrase.phrase,
          hint: phrase.meaning,
        }
      }

      if (type === 'listening') {
        const wrongOptions = phrases
          .filter(p => p.id !== phrase.id)
          .sort(() => Math.random() - 0.5)
          .slice(0, 3)
          .map(p => p.phrase)

        const allOptions = [phrase.phrase, ...wrongOptions].sort(() => Math.random() - 0.5)

        return {
          phrase,
          type: 'listening',
          question: '听发音，选择正确的短语',
          options: allOptions,
          correctAnswer: phrase.phrase,
        }
      }

      return {
        phrase,
        type: 'multiple-choice',
        question: `哪个短语的意思是："${phrase.meaning}"？`,
        options: [phrase.phrase, ...phrases
          .filter(p => p.id !== phrase.id)
          .sort(() => Math.random() - 0.5)
          .slice(0, 3)
          .map(p => p.phrase)
        ].sort(() => Math.random() - 0.5),
        correctAnswer: phrase.phrase,
        hint: phrase.scenario ? `使用场景：${phrase.scenario}` : undefined,
      }
    })
  }, [phrases])

  const startExercise = (type: ExerciseType) => {
    setSelectedType(type)
    const qs = generateQuestions(type)
    setQuestions(qs)
    setCurrentIndex(0)
    setExerciseState('answering')
    setUserAnswer('')
    setSelectedOption(null)
    setResults([])
    setShowHint(false)
    setPlayCount(0)
  }

  const currentQuestion = questions[currentIndex]

  const handlePlayAudio = () => {
    if (currentQuestion) {
      speak(currentQuestion.phrase.phrase)
      setPlayCount(c => c + 1)
    }
  }

  const checkAnswer = () => {
    if (!currentQuestion) return

    let isCorrect = false
    let answer = ''

    if (currentQuestion.type === 'fill-blank') {
      answer = userAnswer.trim()
      isCorrect = answer.toLowerCase() === currentQuestion.correctAnswer.toLowerCase()
    } else {
      answer = selectedOption || ''
      isCorrect = answer === currentQuestion.correctAnswer
    }

    setResults(prev => [...prev, {
      phrase: currentQuestion.phrase,
      correct: isCorrect,
      userAnswer: answer,
    }])

    setExerciseState(isCorrect ? 'correct' : 'wrong')
  }

  const nextQuestion = () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex(currentIndex + 1)
      setExerciseState('answering')
      setUserAnswer('')
      setSelectedOption(null)
      setShowHint(false)
      setPlayCount(0)
    } else {
      setExerciseState('completed')
    }
  }

  const correctCount = results.filter(r => r.correct).length
  const accuracy = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0

  if (phrases.length === 0) {
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <p className="body-text">暂无短语数据</p>
        <p className="caption mt-2">请先在词库中安装短语数据</p>
      </div>
    )
  }

  // Type selection screen
  if (!selectedType) {
    return (
      <div className="max-w-2xl mx-auto">
        <button onClick={() => navigate(-1)} className="btn-ghost mb-4">
          <ArrowLeft className="w-5 h-5 mr-2" />返回
        </button>

        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-text-primary mb-2">短语专项练习</h1>
          <p className="text-text-secondary">选择练习模式，巩固短语记忆</p>
        </div>

        <div className="space-y-4">
          {EXERCISE_TYPES.map(type => (
            <Card 
              key={type.id}
              className="p-4 cursor-pointer hover:border-accent-primary transition-colors"
              onClick={() => startExercise(type.id)}
            >
              <div className="flex items-center gap-4">
                <div className="p-3 bg-accent-light rounded-lg text-accent-primary">
                  {type.icon}
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-text-primary">{type.label}</h3>
                  <p className="text-sm text-text-secondary mt-1">{type.desc}</p>
                </div>
                <ChevronRight className="w-5 h-5 text-text-tertiary" />
              </div>
            </Card>
          ))}
        </div>

        <div className="mt-8 p-4 bg-blue-50 rounded-lg">
          <p className="text-sm text-blue-800">
            <span className="font-semibold">提示：</span>每次练习随机抽取10个短语，建议多种模式交替练习以加深记忆。
          </p>
        </div>
      </div>
    )
  }

  // Completed screen
  if (exerciseState === 'completed') {
    const getGrade = () => {
      if (accuracy >= 90) return { label: '优秀', color: 'text-green-600', icon: <Trophy className="w-12 h-12" /> }
      if (accuracy >= 70) return { label: '良好', color: 'text-blue-600', icon: <Award className="w-12 h-12" /> }
      if (accuracy >= 50) return { label: '及格', color: 'text-amber-600', icon: <Award className="w-12 h-12" /> }
      return { label: '需加油', color: 'text-red-600', icon: <Award className="w-12 h-12" /> }
    }

    const grade = getGrade()

    return (
      <div className="max-w-2xl mx-auto">
        <div className="text-center py-8">
          <div className={`inline-flex items-center justify-center w-20 h-20 rounded-full bg-accent-light ${grade.color} mb-4`}>
            {grade.icon}
          </div>
          <h2 className="text-2xl font-bold text-text-primary mb-2">练习完成！</h2>
          <p className={`text-xl font-semibold ${grade.color}`}>{grade.label}</p>
        </div>

        <Card className="p-6 mb-6">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-3xl font-bold text-accent-primary">{questions.length}</p>
              <p className="text-sm text-text-tertiary mt-1">总题数</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-green-600">{correctCount}</p>
              <p className="text-sm text-text-tertiary mt-1">正确</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-text-primary">{accuracy}%</p>
              <p className="text-sm text-text-tertiary mt-1">正确率</p>
            </div>
          </div>
        </Card>

        <div className="space-y-3 mb-6">
          <h3 className="font-semibold text-text-primary">答题详情</h3>
          {results.map((result, idx) => (
            <Card key={idx} className={`p-3 ${result.correct ? 'bg-green-50' : 'bg-red-50'}`}>
              <div className="flex items-center gap-3">
                {result.correct 
                  ? <Check className="w-5 h-5 text-green-600" />
                  : <X className="w-5 h-5 text-red-600" />
                }
                <div className="flex-1">
                  <p className="font-medium text-text-primary">{result.phrase.phrase}</p>
                  <p className="text-sm text-text-secondary">{result.phrase.meaning}</p>
                  {!result.correct && (
                    <p className="text-xs text-red-600 mt-1">你的答案：{result.userAnswer || '未作答'}</p>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>

        <div className="flex gap-4">
          <Button variant="secondary" className="flex-1" onClick={() => startExercise(selectedType)}>
            <RotateCw className="w-4 h-4 mr-2" />再来一次
          </Button>
          <Button className="flex-1" onClick={() => { setSelectedType(null); setExerciseState('ready') }}>
            选择其他模式
          </Button>
        </div>
      </div>
    )
  }

  // Exercise question screen
  if (!currentQuestion) return null

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => { setSelectedType(null); setExerciseState('ready') }} className="btn-ghost">
          <ArrowLeft className="w-5 h-5 mr-2" />退出练习
        </button>
        <span className="caption">{currentIndex + 1} / {questions.length}</span>
      </div>

      {/* Progress */}
      <div className="w-full bg-bg-tertiary rounded-full h-2 mb-6">
        <div 
          className="bg-accent-primary h-2 rounded-full transition-all"
          style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
        />
      </div>

      {/* Question Card */}
      <Card className="p-6 mb-6">
        {/* Question type badge */}
        <div className="mb-4">
          <span className="px-2 py-1 bg-accent-light text-accent-primary rounded text-xs font-medium">
            {EXERCISE_TYPES.find(t => t.id === selectedType)?.label}
          </span>
        </div>

        {/* Listening type - play audio button */}
        {selectedType === 'listening' && exerciseState === 'answering' && (
          <div className="text-center mb-6">
            <button 
              onClick={handlePlayAudio}
              className="inline-flex items-center gap-2 px-6 py-4 bg-accent-primary text-white rounded-full hover:bg-accent-hover transition-colors mb-2"
            >
              <Volume2 className="w-6 h-6" />
              <span>点击播放发音</span>
            </button>
            {playCount > 0 && (
              <p className="text-xs text-text-tertiary">已播放 {playCount} 次</p>
            )}
          </div>
        )}

        {/* Question */}
        <div className="mb-6">
          <h3 className="text-lg font-semibold text-text-primary mb-4">{currentQuestion.question}</h3>

          {/* Fill blank input */}
          {selectedType === 'fill-blank' && exerciseState === 'answering' && (
            <input
              type="text"
              value={userAnswer}
              onChange={(e) => setUserAnswer(e.target.value)}
              placeholder="输入完整的短语..."
              className="w-full px-4 py-3 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent-primary text-text-primary"
              onKeyDown={(e) => e.key === 'Enter' && userAnswer.trim() && checkAnswer()}
              autoFocus
            />
          )}
        </div>

        {/* Multiple choice options */}
        {currentQuestion.options && exerciseState === 'answering' && (
          <div className="space-y-2 mb-4">
            {currentQuestion.options.map((option, idx) => (
              <button
                key={idx}
                onClick={() => setSelectedOption(option)}
                className={`w-full p-3 text-left rounded-lg border transition-colors ${
                  selectedOption === option
                    ? 'border-accent-primary bg-accent-light text-accent-primary'
                    : 'border-border hover:bg-bg-secondary text-text-primary'
                }`}
              >
                <span className="font-medium mr-2">{String.fromCharCode(65 + idx)}.</span>
                {option}
              </button>
            ))}
          </div>
        )}

        {/* Show answer feedback */}
        {exerciseState === 'correct' && (
          <div className="p-4 bg-green-50 rounded-lg mb-4">
            <div className="flex items-center gap-2 mb-2">
              <Check className="w-5 h-5 text-green-600" />
              <span className="font-semibold text-green-700">回答正确！</span>
            </div>
            <p className="text-sm text-green-800">{currentQuestion.phrase.phrase} - {currentQuestion.phrase.meaning}</p>
          </div>
        )}

        {exerciseState === 'wrong' && (
          <div className="p-4 bg-red-50 rounded-lg mb-4">
            <div className="flex items-center gap-2 mb-2">
              <X className="w-5 h-5 text-red-600" />
              <span className="font-semibold text-red-700">回答错误</span>
            </div>
            <p className="text-sm text-red-800">正确答案：<span className="font-medium">{currentQuestion.correctAnswer}</span></p>
            <p className="text-sm text-red-700 mt-1">{currentQuestion.phrase.meaning}</p>
            {selectedType === 'fill-blank' && (
              <p className="text-xs text-red-600 mt-1">你的答案：{userAnswer || '未作答'}</p>
            )}
          </div>
        )}

        {/* Hint */}
        {showHint && currentQuestion.hint && (
          <div className="p-3 bg-amber-50 rounded-lg mb-4">
            <p className="text-sm text-amber-800">
              <span className="font-semibold">提示：</span>{currentQuestion.hint}
            </p>
          </div>
        )}

        {/* Examples */}
        {exerciseState !== 'answering' && currentQuestion.phrase.examples && currentQuestion.phrase.examples.length > 0 && (
          <div className="mt-4 pt-4 border-t border-border">
            <p className="text-xs font-semibold text-text-tertiary mb-2">例句</p>
            {currentQuestion.phrase.examples.slice(0, 2).map((ex, idx) => (
              <div key={idx} className="mb-2 last:mb-0">
                <p className="text-sm text-text-primary italic">"{ex.en}"</p>
                {ex.zh && <p className="text-xs text-text-tertiary">{ex.zh}</p>}
              </div>
            ))}
          </div>
        )}

        {/* Action buttons */}
        <div className="flex gap-3 mt-6">
          {exerciseState === 'answering' && (
            <>
              {currentQuestion.hint && (
                <Button variant="ghost" onClick={() => setShowHint(!showHint)}>
                  <HelpCircle className="w-4 h-4 mr-1" />{showHint ? '隐藏提示' : '查看提示'}
                </Button>
              )}
              <div className="flex-1" />
              {selectedType === 'fill-blank' ? (
                <Button onClick={checkAnswer} disabled={!userAnswer.trim()}>
                  提交答案
                </Button>
              ) : (
                <Button onClick={checkAnswer} disabled={!selectedOption}>
                  提交答案
                </Button>
              )}
            </>
          )}

          {(exerciseState === 'correct' || exerciseState === 'wrong') && (
            <Button className="w-full" onClick={nextQuestion}>
              {currentIndex < questions.length - 1 ? '下一题' : '查看结果'}
              <ChevronRight className="w-4 h-4 ml-2" />
            </Button>
          )}
        </div>
      </Card>

      {/* Phrase info sidebar */}
      <Card className="p-4 bg-bg-secondary">
        <div className="flex items-center gap-2 text-sm text-text-secondary">
          <span className={`px-2 py-0.5 rounded text-xs ${
            currentQuestion.phrase.category === 'daily' ? 'bg-green-100 text-green-700' :
            currentQuestion.phrase.category === 'work' ? 'bg-blue-100 text-blue-700' :
            'bg-purple-100 text-purple-700'
          }`}>
            {currentQuestion.phrase.category === 'daily' ? '日常' : 
             currentQuestion.phrase.category === 'work' ? '工作' : '旅行'}
          </span>
          {currentQuestion.phrase.register && (
            <span className={`px-2 py-0.5 rounded text-xs ${
              currentQuestion.phrase.register === 'informal' ? 'bg-amber-100 text-amber-700' :
              currentQuestion.phrase.register === 'formal' ? 'bg-purple-100 text-purple-700' :
              'bg-gray-100 text-gray-600'
            }`}>
              {currentQuestion.phrase.register === 'informal' ? '非正式' : 
               currentQuestion.phrase.register === 'formal' ? '正式' : '中性'}
            </span>
          )}
        </div>
      </Card>
    </div>
  )
}
