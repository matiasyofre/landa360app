import { useState, useEffect, useCallback, useRef } from 'react';

const LOCK_STORAGE_KEY = 'landa360_session_locked';

/**
 * Hook para detectar inactividad del usuario (15 minutos) y bloquear la pantalla.
 * Persiste el estado de bloqueo en sessionStorage para evitar evasión con F5.
 */
export function useInactivityLock(timeoutMinutos = 15, isEnabled = true) {
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    if (!isEnabled) return false;
    return sessionStorage.getItem(LOCK_STORAGE_KEY) === 'true';
  });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lock = useCallback(() => {
    sessionStorage.setItem(LOCK_STORAGE_KEY, 'true');
    setIsLocked(true);
  }, []);

  const resetTimer = useCallback(() => {
    if (!isEnabled) return;
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(() => {
      lock();
    }, timeoutMinutos * 60 * 1000);
  }, [timeoutMinutos, isEnabled, lock]);

  const unlock = () => {
    sessionStorage.removeItem(LOCK_STORAGE_KEY);
    setIsLocked(false);
    resetTimer();
  };

  useEffect(() => {
    if (!isEnabled) {
      sessionStorage.removeItem(LOCK_STORAGE_KEY);
      setIsLocked(false);
      return;
    }

    if (sessionStorage.getItem(LOCK_STORAGE_KEY) === 'true') {
      setIsLocked(true);
    }

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    const handleActivity = () => {
      if (!isLocked) resetTimer();
    };

    events.forEach((evt) => window.addEventListener(evt, handleActivity, { passive: true }));
    if (!isLocked) resetTimer();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      events.forEach((evt) => window.removeEventListener(evt, handleActivity));
    };
  }, [resetTimer, isLocked, isEnabled]);

  return {
    isLocked,
    unlock
  };
}
