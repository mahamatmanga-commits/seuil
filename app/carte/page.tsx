'use client';
/**
 * Carte de rang : image PNG créée sur l'appareil, avec aperçu avant export.
 * Par défaut, poids de corps, dates précises, notes privées et charges sont masqués.
 * L'image ne part jamais toute seule : seulement sur un geste explicite (enregistrer ou partager).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CARD_HEIGHT, CARD_WIDTH, canvasToPng, drawRankCard, loadCardFonts } from '@/components/rank-card/draw';
import { Shell } from '@/components/shell';
import { Button, ErrorText, Muted, Panel, SystemHeading, Toggle } from '@/components/ui';
import { DEFAULT_CARD_OPTIONS, buildRankCard, cardFileName, type RankCardModel, type RankCardOptions } from '@/lib/card/rank-card';
import { loadGameConfig } from '@/lib/config';
import { useDbQuery } from '@/lib/client/hooks';
import { useDbStore } from '@/lib/client/store';

const { lore, theme } = loadGameConfig();

const OPTIONS: readonly { readonly key: keyof RankCardOptions; readonly label: string; readonly hint: string }[] = [
  { key: 'pseudo', label: 'Pseudo', hint: 'Ton nom dans le jeu.' },
  { key: 'title', label: 'Titre équipé', hint: 'Affiché sous le pseudo.' },
  { key: 'loads', label: 'Charges des records', hint: 'Avec les scores, elles permettent d’estimer ton poids de corps.' },
  { key: 'bodyweight', label: 'Poids de corps', hint: 'Il ne sert qu’à normaliser la force.' },
  { key: 'preciseDates', label: 'Dates précises', hint: 'Sinon, seul le mois apparaît.' },
  { key: 'notes', label: 'Dernière note', hint: 'La dernière note écrite sur une série ou une séance, raccourcie.' },
];

interface Preview {
  readonly url: string;
  readonly blob: Blob;
  /** Contenu effectivement dessiné : l'export ne part que si l'image suit les réglages affichés. */
  readonly model: RankCardModel;
}

export default function RankCardPage() {
  const mode = useDbStore((s) => s.mode);
  const app = useDbQuery((db) => db.call('getAppState'), [mode]);
  const profileId = app.data?.profile?.id ?? null;
  const source = useDbQuery(profileId === null ? null : (db) => db.call('rankCardSource', profileId), [profileId]);
  const [options, setOptions] = useState<RankCardOptions>(DEFAULT_CARD_OPTIONS);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const urlRef = useRef<string | null>(null);

  const model = useMemo(() => (source.data === undefined ? null : buildRankCard(source.data, options, lore.card)), [source.data, options]);

  // Aperçu : redessiné à chaque changement d'option, avant tout export.
  useEffect(() => {
    if (model === null) return;
    let cancelled = false;
    void (async () => {
      try {
        await loadCardFonts();
        const canvas = document.createElement('canvas');
        canvas.width = CARD_WIDTH;
        canvas.height = CARD_HEIGHT;
        drawRankCard(canvas, model, theme);
        const blob = await canvasToPng(canvas);
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        if (urlRef.current !== null) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setPreview({ url, blob, model });
        const file = new File([blob], cardFileName(model), { type: 'image/png' });
        setCanShare(typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [model]);

  useEffect(
    () => () => {
      if (urlRef.current !== null) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  // Tant que l'aperçu n'a pas été redessiné avec les derniers réglages, rien ne peut partir.
  const ready = preview !== null && model !== null && preview.model === model;

  const save = () => {
    if (!ready) return;
    const a = document.createElement('a');
    a.href = preview.url;
    a.download = cardFileName(preview.model);
    a.click();
    setSaved(true);
  };

  const share = async () => {
    if (!ready) return;
    try {
      await navigator.share({ files: [new File([preview.blob], cardFileName(preview.model), { type: 'image/png' })], title: lore.card.heading });
    } catch (e) {
      // Partage annulé par l'utilisateur : rien à signaler.
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Shell>
      <SystemHeading className="mb-1">{lore.card.heading}</SystemHeading>
      <Muted className="mb-4">
        L’image est créée sur cet appareil. Elle ne part que si tu l’enregistres ou la partages toi-même : ni envoi automatique, ni compte, ni serveur.
      </Muted>
      <ErrorText>{error ?? source.error}</ErrorText>

      <Panel title="Aperçu" testId="card-preview-panel">
        {preview === null ? (
          <Muted>Préparation de l’aperçu…</Muted>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- image locale générée sur l'appareil (blob:)
          <img
            src={preview.url}
            alt={preview.model.alt}
            width={CARD_WIDTH}
            height={CARD_HEIGHT}
            className={`h-auto w-full transition-opacity ${ready ? '' : 'opacity-60'}`}
            aria-busy={!ready}
            data-testid="card-preview"
          />
        )}
      </Panel>

      <Panel title="Ce que montre la carte">
        <ul className="divide-y divide-[var(--line)]">
          {OPTIONS.map((o) => (
            <li key={o.key} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="font-semibold">{o.label}</p>
                <p className="text-xs text-[var(--muted)]">{o.hint}</p>
              </div>
              <span data-testid={`card-opt-${o.key}`}>
                <Toggle pressed={options[o.key]} onChange={(on) => setOptions((prev) => ({ ...prev, [o.key]: on }))}>
                  {options[o.key] ? 'Affiché' : 'Masqué'}
                </Toggle>
              </span>
            </li>
          ))}
        </ul>
        <Button variant="secondary" className="mt-3 w-full" onClick={() => setOptions(DEFAULT_CARD_OPTIONS)}>
          Revenir aux réglages prudents
        </Button>
      </Panel>

      <div className="mb-4 grid gap-2">
        <Button variant="primary" big className="w-full" disabled={!ready} onClick={save} data-testid="card-download">
          Enregistrer l’image
        </Button>
        {canShare && (
          <Button variant="secondary" className="w-full" disabled={!ready} onClick={share} data-testid="card-share">
            Partager…
          </Button>
        )}
        {saved && <Muted>Image enregistrée sur cet appareil.</Muted>}
      </div>
    </Shell>
  );
}
