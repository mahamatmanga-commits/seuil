'use client';
/**
 * Formulaire de profil : pseudo, jours d'entraînement, matériel, mouvements suivis, poids facultatif.
 * Sert à la création (première ouverture) et à la modification (réglages).
 */
import { useMemo, useState } from 'react';
import { EQUIPMENT, parseLoadInput, type Equipment, type MuscleGroup } from '@/lib/engine';
import { loadGameConfig } from '@/lib/config';
import type { ExerciseView } from '@/lib/services/exercises';
import { WEEKDAYS, WEEKDAY_NAMES } from '@/lib/client/format';
import { Button, ErrorText, Muted, Toggle, inputClass } from './ui';

const config = loadGameConfig();

export interface ProfileFormValues {
  readonly pseudo: string;
  readonly unit: 'kg' | 'lb';
  readonly weekdays: readonly number[];
  readonly equipment: readonly Equipment[];
  readonly tracked: readonly string[];
  readonly bodyweightG: number | null;
}

export function ProfileForm({
  initial,
  exercises,
  submitLabel,
  askBodyweight,
  pending,
  error,
  onSubmit,
}: {
  readonly initial: ProfileFormValues;
  readonly exercises: readonly ExerciseView[];
  readonly submitLabel: string;
  readonly askBodyweight: boolean;
  readonly pending: boolean;
  readonly error: string | null;
  readonly onSubmit: (values: ProfileFormValues) => void;
}) {
  const [pseudo, setPseudo] = useState(initial.pseudo);
  const [unit, setUnit] = useState(initial.unit);
  const [weekdays, setWeekdays] = useState<number[]>([...initial.weekdays]);
  const [equipment, setEquipment] = useState<Equipment[]>([...initial.equipment]);
  const [tracked, setTracked] = useState<string[]>([...initial.tracked]);
  const [bodyweight, setBodyweight] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const maxDays = config.balance.guards.maxTrainingDaysPer7;

  const available = useMemo(
    () => exercises.filter((e) => e.equipment.every((x) => equipment.includes(x))),
    [exercises, equipment],
  );
  const byZone = useMemo(() => {
    const zones = new Map<string, ExerciseView[]>();
    for (const e of available) {
      const zone = e.pattern === 'cardio' ? 'Cardio' : config.questCatalog.groups[e.muscleGroups[0] as MuscleGroup]?.label ?? 'Autre';
      zones.set(zone, [...(zones.get(zone) ?? []), e]);
    }
    return [...zones.entries()].sort(([a], [b]) => a.localeCompare(b, 'fr'));
  }, [available]);

  const submit = () => {
    let bodyweightG: number | null = null;
    if (askBodyweight && bodyweight.trim() !== '') {
      bodyweightG = parseLoadInput(bodyweight, unit);
      if (bodyweightG === null || bodyweightG <= 0) {
        setLocalError('Poids de corps illisible. Exemple : 72,5');
        return;
      }
    }
    setLocalError(null);
    onSubmit({
      pseudo,
      unit,
      weekdays,
      equipment,
      tracked: tracked.filter((id) => available.some((e) => e.id === id)),
      bodyweightG,
    });
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Pseudo</span>
        <input className={inputClass} value={pseudo} maxLength={40} onChange={(e) => setPseudo(e.target.value)} name="pseudo" required />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Unité de charge</legend>
        <div className="flex gap-2">
          {(['kg', 'lb'] as const).map((u) => (
            <Toggle key={u} pressed={unit === u} onChange={() => setUnit(u)}>
              {u === 'kg' ? 'Kilogrammes' : 'Livres'}
            </Toggle>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Jours d’entraînement habituels</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((label, i) => {
            const day = i + 1;
            const on = weekdays.includes(day);
            return (
              <Toggle
                key={day}
                pressed={on}
                disabled={!on && weekdays.length >= maxDays}
                onChange={(next) => setWeekdays(next ? [...weekdays, day].sort((a, b) => a - b) : weekdays.filter((d) => d !== day))}
              >
                <span aria-label={WEEKDAY_NAMES[i]}>{label}</span>
              </Toggle>
            );
          })}
        </div>
        <Muted>Au plus {maxDays} jours sur 7 : le septième reste un jour de repos.</Muted>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Matériel disponible</legend>
        <div className="flex flex-wrap gap-2">
          {EQUIPMENT.map((e) => (
            <Toggle
              key={e}
              pressed={equipment.includes(e)}
              onChange={(next) => setEquipment(next ? [...equipment, e] : equipment.filter((x) => x !== e))}
            >
              {config.equipmentLabels[e]}
            </Toggle>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-semibold">Mouvements suivis</legend>
        <Muted>Seuls les exercices réalisables avec ton matériel sont proposés. Ceux marqués « barème » comptent pour le rang.</Muted>
        {byZone.map(([zone, list]) => (
          <div key={zone}>
            <h3 className="mb-1 text-sm text-[var(--muted)]">{zone}</h3>
            <div className="flex flex-wrap gap-2">
              {list.map((e) => (
                <Toggle
                  key={e.id}
                  pressed={tracked.includes(e.id)}
                  onChange={(next) => setTracked(next ? [...tracked, e.id] : tracked.filter((x) => x !== e.id))}
                >
                  {e.name}
                  {e.rankable ? ' · barème' : ''}
                </Toggle>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      {askBodyweight && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Poids de corps (facultatif, en {unit})</span>
          <input
            className={inputClass}
            inputMode="decimal"
            value={bodyweight}
            placeholder="ex. 72,5"
            onChange={(e) => setBodyweight(e.target.value)}
            name="bodyweight"
          />
          <Muted>Il sert uniquement à normaliser la force. Sans lui, le journal fonctionne mais le rang attend.</Muted>
        </label>
      )}

      <ErrorText>{localError ?? error}</ErrorText>
      <Button type="submit" variant="primary" big disabled={pending}>
        {submitLabel}
      </Button>
    </form>
  );
}
