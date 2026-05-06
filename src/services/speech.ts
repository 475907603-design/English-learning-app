import { speak, stopSpeaking } from '@/lib/utils';

export interface SpeechRecognitionResult {
  transcript: string;
  confidence: number;
  isFinal: boolean;
}

export class SpeechRecognitionService {
  private recognition: SpeechRecognition | null = null;
  private isListening: boolean = false;
  
  constructor() {
    try {
      if ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window) {
        const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
        this.recognition = new SpeechRecognitionAPI();
        this.recognition.continuous = false;
        this.recognition.interimResults = true;
        this.recognition.lang = 'en-US';
      }
    } catch {
      this.recognition = null;
    }
  }
  
  isSupported(): boolean {
    return this.recognition !== null;
  }
  
  startListening(
    onResult: (result: SpeechRecognitionResult) => void,
    onError?: (error: string) => void,
    onEnd?: () => void
  ): void {
    if (!this.recognition) {
      onError?.('您的浏览器不支持语音识别功能');
      return;
    }
    
    if (this.isListening) {
      this.stopListening();
    }
    
    this.recognition.onresult = (event: SpeechRecognitionEvent) => {
      const results = event.results;
      if (results.length > 0) {
        const result = results[results.length - 1];
        onResult({
          transcript: result[0].transcript,
          confidence: result[0].confidence,
          isFinal: result.isFinal,
        });
      }
    };
    
    this.recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      onError?.(event.error);
    };
    
    this.recognition.onend = () => {
      this.isListening = false;
      onEnd?.();
    };
    
    this.recognition.start();
    this.isListening = true;
  }
  
  stopListening(): void {
    if (this.recognition && this.isListening) {
      this.recognition.stop();
      this.isListening = false;
    }
  }
  
  getListeningState(): boolean {
    return this.isListening;
  }
}

export function calculatePronunciationScore(original: string, spoken: string): number {
  // 简单的发音评分算法
  const originalWords = original.toLowerCase().trim().split(/\s+/);
  const spokenWords = spoken.toLowerCase().trim().split(/\s+/);
  
  let matchedWords = 0;
  const maxLength = Math.max(originalWords.length, spokenWords.length);
  
  for (let i = 0; i < Math.min(originalWords.length, spokenWords.length); i++) {
    const originalWord = originalWords[i];
    const spokenWord = spokenWords[i];
    
    // 计算相似度
    const similarity = calculateSimilarity(originalWord, spokenWord);
    if (similarity > 0.7) {
      matchedWords++;
    }
  }
  
  return Math.round((matchedWords / maxLength) * 100);
}

function calculateSimilarity(str1: string, str2: string): number {
  const longer = str1.length > str2.length ? str1 : str2;
  const shorter = str1.length > str2.length ? str2 : str1;
  
  if (longer.length === 0) return 1.0;
  
  const distance = levenshteinDistance(longer, shorter);
  return (longer.length - distance) / longer.length;
}

function levenshteinDistance(str1: string, str2: string): number {
  const matrix: number[][] = [];
  
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  
  return matrix[str2.length][str1.length];
}

export function getScoreFeedback(score: number): { level: 'excellent' | 'good' | 'fair' | 'poor'; message: string } {
  if (score >= 90) {
    return { level: 'excellent', message: '太棒了！发音非常标准！' };
  } else if (score >= 70) {
    return { level: 'good', message: '很好！发音不错，继续加油！' };
  } else if (score >= 50) {
    return { level: 'fair', message: '还可以，再多练习几次会更好！' };
  } else {
    return { level: 'poor', message: '需要多加练习，再试一次吧！' };
  }
}

export { speak, stopSpeaking };
