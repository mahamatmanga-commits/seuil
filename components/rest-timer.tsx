'use client';
/**
 * Minuteur de repos réglable et désactivable. Il repose sur une heure de fin absolue :
 * il survit à un verrouillage d'écran ou à un rechargement. Jamais de plein écran.
 */
import { useEffect, useState } from 'react';
import { Button } from './ui';

const KEY = 'seuil-rest-timer';

interface TimerState {
  readonly sessionId: string;
  readonly endsAt: number;
}

export function startRestTimer(sessionId: string, seconds: number): void {
  if (seconds <= 0) return;
  localStorage.setItem(KEY, JSON.stringify({ sessionId, endsAt: Date.now() + seconds * 1000 }));
  window.dispatchEvent(new Event('seuil-rest-timer'));
}

function read(sessionId: string): TimerState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const value = JSON.parse(raw) as TimerState;
    return value.sessionId === sessionId ? value : null;
  } catch {
    return null;
  }
}

export function RestTimer({ sessionId }: { readonly sessionId: string }) {
  const [timer, setTimer] = useState<TimerState | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const sync = () => setTimer(read(sessionId));
    sync();
    window.addEventListener('seuil-rest-timer', sync);
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      window.removeEventListener('seuil-rest-timer', sync);
      window.clearInterval(tick);
    };
  }, [sessionId]);

  const remaining = timer === null ? 0 : Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
  useEffect(() => {
    if (timer !== null && remaining === 0) navigator.vibrate?.(200);
  }, [timer, remaining]);

  if (timer === null) return null;
  const shift = (sec: number) => {
    localStorage.setItem(KEY, JSON.stringify({ sessionId, endsAt: Math.max(Date.now(), timer.endsAt + sec * 1000) }));
    setTimer(read(sessionId));
  };
  const stop = () => {
    localStorage.removeItem(KEY);
    setTimer(null);
  };
  const text = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  return (
    <div className="mb-3 flex items-center justify-between gap-2 rounded border border-[var(--line)] p-2" role="timer" aria-live="polite" data-testid="rest-timer">
      <span className="font-bold">{remaining > 0 ? `Repos ${text}` : 'Repos terminé'}</span>
      <span className="flex gap-1">
        <Button className="px-2" onClick={() => shift(-15)} aria-label="Retirer 15 secondes">
          −15
        </Button>
        <Button className="px-2" onClick={() => shift(15)} aria-label="Ajouter 15 secondes">
          +15
        </Button>
        <Button className="px-2" onClick={stop}>
          Arrêter
        </Button>
      </span>
    </div>
  );
}
