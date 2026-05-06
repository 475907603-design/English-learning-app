import { useState, useEffect, useCallback, useRef } from 'react';
import { getWordsByBank, getActiveUser } from '@/db';
import { VOCAB_BANKS_META } from '@/services/vocabConverter';

export interface BankSelectionState {
  wordLearning: string;
  spelling: string;
  dictation: string;
}

const STORAGE_PREFIX = 'bankSelection_';

function getUserKey(userId: string | null): string | null {
  if (!userId) return null;
  return `${STORAGE_PREFIX}${userId}`;
}

function loadSelection(userId: string | null): BankSelectionState {
  const key = getUserKey(userId);
  if (!key) return { wordLearning: '', spelling: '', dictation: '' };
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      wordLearning: parsed.wordLearning || '',
      spelling: parsed.spelling || '',
      dictation: parsed.dictation || '',
    };
  } catch {
    return { wordLearning: '', spelling: '', dictation: '' };
  }
}

function saveSelection(userId: string | null, s: BankSelectionState) {
  const key = getUserKey(userId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(s));
  } catch { /* storage full */ }
}

export function useBankMemory(type: keyof BankSelectionState) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [installedBanks, setInstalledBanks] = useState<typeof VOCAB_BANKS_META>([]);
  const [isLoading, setIsLoading] = useState(true);
  const userIdRef = useRef<string | null>(null);

  // Detect active user and initialize
  useEffect(() => {
    let cancelled = false;
    
    const init = async () => {
      const user = await getActiveUser();
      const uid = user?.id ? String(user.id) : null;
      
      if (cancelled) return;
      
      userIdRef.current = uid;
      
      // Load per-user selection
      const saved = loadSelection(uid);
      setSelectedId(saved[type] || '');
      
      // Query installed banks for this user
      setIsLoading(true);
      const installed: typeof VOCAB_BANKS_META = [];
      for (const bank of VOCAB_BANKS_META) {
        try {
          const words = await getWordsByBank(bank.id);
          if (words.length > 0) {
            installed.push(bank);
          }
        } catch { /* skip */ }
      }
      
      if (cancelled) return;
      setInstalledBanks(installed);
      setIsLoading(false);
    };
    
    init();
    return () => { cancelled = true; };
  }, []);

  const update = useCallback((id: string) => {
    const uid = userIdRef.current;
    setSelectedId(id);
    const s = loadSelection(uid);
    s[type] = id;
    saveSelection(uid, s);
  }, [type]);

  const clear = useCallback(() => {
    const uid = userIdRef.current;
    setSelectedId('');
    const s = loadSelection(uid);
    delete s[type];
    saveSelection(uid, s);
  }, [type]);

  const currentBank = installedBanks.find(b => b.id === selectedId);

  return {
    selectedId,
    currentBank,
    installedBanks,
    update,
    clear,
    isLoading,
  };
}
