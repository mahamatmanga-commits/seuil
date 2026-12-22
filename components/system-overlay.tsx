'use client';
/**
 * Messages de la Vigie. Pas de toasts : un panneau qui se matérialise au centre avec un balayage,
 * et bloque l'interface une seconde. Passage de rang et marque battue : plein écran.
 * Préférence de réduction des animations respectée. Un message vu n'est jamais rejoué.
 */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { loadGameConfig } from '@/lib/config';
import { useDbQuery } from '@/lib/client/hooks';
import { useDbStore } from '@/lib/client/store';
import type { SystemMessage } from '@/lib/services/events';
import { RankEmblem } from './rank-emblem';
import { IconSeal, IconTrial } from './icons';

const { lore } = loadGameConfig();
const BLOCK_MS = 1000;

export function SystemOverlay() {
  const client = useDbStore((s) => s.client);
  const mode = useDbStore((s) => s.mode);
  const app = useDbQuery((db) => db.call('getAppState'), [mode]);
  const profileId = app.data?.profile?.id ?? null;
  const pending = useDbQuery(profileId === null ? null : (db) => db.call('pendingMessages', profileId), [profileId]);
  const [queue, setQueue] = useState<SystemMessage[]>([]);
  const [armed, setArmed] = useState(false);
  const reduced = useReducedMotion() ?? false;
  const button = useRef<HTMLButtonElement>(null);
  // Messages déjà fermés dans cet onglet : une réponse arrivée avant l'enregistrement du « vu » ne les remet pas en file.
  const dismissed = useRef(new Set<string>());

  useEffect(() => {
    const data = pending.data;
    if (data === undefined || client === null || profileId === null) return;
    // Trop d'événements anciens d'un coup : consignés sans animation.
    if (data.skippedIds.length > 0) void client.call('markSeen', profileId, data.skippedIds);
    setQueue((q) => [...q, ...data.messages.filter((m) => !dismissed.current.has(m.id) && !q.some((x) => x.id === m.id))]);
  }, [pending.data, client, profileId]);

  const current = queue[0];
  useEffect(() => {
    if (current === undefined) return;
    setArmed(false);
    const timer = window.setTimeout(() => setArmed(true), BLOCK_MS);
    return () => window.clearTimeout(timer);
  }, [current]);
  useEffect(() => {
    if (armed) button.current?.focus();
  }, [armed]);

  const dismiss = () => {
    if (current === undefined || !armed || client === null || profileId === null) return;
    dismissed.current.add(current.id);
    void client.call('markSeen', profileId, [current.id]);
    setQueue((q) => q.slice(1));
  };

  const full = current?.fullscreen === true;
  const tone =
    current?.kind === 'penalty' ? 'danger' : ['seal', 'record', 'boss', 'title', 'portal'].includes(current?.kind ?? '') ? 'seal' : 'accent';
  return (
    <AnimatePresence>
      {current !== undefined && (
        <motion.div
          key={current.id}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="vigie-title"
          aria-describedby="vigie-body"
          data-testid={full ? 'vigie-fullscreen' : 'vigie-panel'}
          className={`fixed inset-0 z-50 flex items-center justify-center p-6 ${full ? 'bg-[#02050d]/95' : 'bg-[#02050d]/70'}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.25 }}
        >
          {current.kind === 'boss' && !reduced && (
            <div aria-hidden data-testid="boss-burst">
              <span className="boss-ring" />
              <span className="boss-ring" />
              <span className="boss-ring" />
            </div>
          )}
          {full && !reduced && (
            <motion.div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ background: `radial-gradient(circle at 50% 42%, color-mix(in oklab, var(--${tone}) 28%, transparent), transparent 60%)` }}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1.15, opacity: 1 }}
              transition={{ duration: 1.1, ease: 'easeOut' }}
            />
          )}
          <motion.div
            className={`glow relative w-full max-w-sm tone-${tone}`}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scaleY: 0.05, scaleX: 1.08 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, scaleY: 1, scaleX: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scaleY: 0.05 }}
            transition={{ duration: reduced ? 0 : 0.45, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className={`bevel panel-surface relative overflow-hidden p-6 text-center ${reduced ? '' : 'sweep'}`}>
              <p className="font-system mb-3 text-xs tracking-[0.4em] text-[var(--muted)] uppercase">{lore.entity.name}</p>
              {full && current.kind === 'seal' && (
                <div className="mb-3 flex justify-center">
                  <RankEmblem tier={current.tier} size={140} />
                </div>
              )}
              {!full && (
                <div className="mb-2 flex justify-center text-[var(--tone)]">{current.kind === 'trial' ? <IconTrial size={36} /> : <IconSeal size={36} />}</div>
              )}
              {full && current.kind === 'penalty' && (
                <div className="mb-3 flex justify-center text-[var(--danger)]">
                  <IconTrial size={72} />
                </div>
              )}
              {full && current.kind === 'boss' && (
                <motion.div
                  className="mb-3 flex justify-center text-[var(--seal)]"
                  initial={reduced ? false : { rotate: -90, scale: 0.4 }}
                  animate={{ rotate: 0, scale: 1 }}
                  transition={{ duration: reduced ? 0 : 0.8, ease: 'backOut' }}
                >
                  <IconSeal size={96} />
                </motion.div>
              )}
              {full && current.kind === 'record' && (
                <div className="mb-3 flex justify-center text-[var(--tone)]">
                  <IconSeal size={72} />
                </div>
              )}
              <h2 id="vigie-title" className={`font-system tracking-[0.12em] uppercase ${full ? 'text-3xl' : 'text-2xl'}`}>
                {current.title}
              </h2>
              <p id="vigie-body" className="mt-3 text-[var(--text)]">
                {current.body}
              </p>
              <button
                ref={button}
                type="button"
                disabled={!armed}
                onClick={dismiss}
                className="bevel bevel-sm font-system mt-6 min-h-11 w-full bg-[var(--tone)] px-4 py-3 font-semibold tracking-[0.2em] text-[var(--ink)] uppercase transition-opacity disabled:opacity-30"
                data-testid="vigie-dismiss"
              >
                {String(lore.system.dismiss)}
              </button>
            </div>
            <div className="bevel-frame" aria-hidden />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
