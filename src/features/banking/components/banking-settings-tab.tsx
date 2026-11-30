import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { bankingApi, bankingKeys, type PieceType } from '@/features/banking/api/banking-api';
import { PieceTypeDialog, RecalculateDialog } from '@/features/banking/components/banking-dialogs';
import { BanksPanel } from '@/features/banking/components/banks-panel';
import {
  settingsApi,
  settingsKeys,
  type Setting,
  type SettingValue,
} from '@/features/settings/api/settings-api';
import { SettingsPanel } from '@/features/settings/components/settings-panel';
import { ApiBusinessError, ApiValidationError } from '@/lib/api-errors';
import { formatNumber } from '@/lib/format';
import { toastUnexpectedError } from '@/lib/http-error-toast';
import { fr } from '@/lib/i18n/fr';

/*
 * Onglet « Bancabilité » de `/cncga/parametres` (03-APPFLOW §3.2, F-BNK-08, RG-BNK-03 à 05) : critères,
 * sous-critères et poids (compteur « Total : 100 % », enregistrement refusé sinon, le serveur refaisant
 * le contrôle), tranches de chiffre d'affaires, barème de l'avis bancaire ; seuils A / B, grille de
 * conformité, ancienneté et texte du consentement par l'éditeur des paramètres ; liste des pièces ;
 * banques sous convention réseau ; « Recalculer tous les scores ».
 */
const labels = fr.banking.settings;
const CRITERIA_KEY = 'banking.criteria';
/** Paramètres de la bancabilité édités dans cet onglet, hors critères. */
const OTHER_KEYS = [
  'banking.grades',
  'banking.compliance_scale',
  'banking.seniority',
  'banking.consent_text',
];

type Band = { min: string; score: string };

type Criterion = {
  key: string;
  weight: string;
  sub: Record<string, string>;
  scale: Record<string, string> | null;
};

type Draft = { criteria: Criterion[]; bands: Band[] };

function record(value: SettingValue | undefined): Record<string, SettingValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
}

function texts(value: SettingValue | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record(value)).map(([key, item]) => [key, String(item)]),
  );
}

function draftOf(value: SettingValue): Draft {
  const criteria = Object.entries(record(value)).map(([key, raw]) => {
    const criterion = record(raw);

    return {
      key,
      weight: String(criterion.weight ?? 0),
      sub: texts(criterion.sub),
      scale: criterion.scale === undefined ? null : texts(criterion.scale),
    };
  });
  const bands = (
    Array.isArray(record(record(value).solvency).revenue_bands)
      ? (record(record(value).solvency).revenue_bands as SettingValue[])
      : []
  ).map((band) => ({ min: String(record(band).min ?? 0), score: String(record(band).score ?? 0) }));

  return { criteria, bands };
}

function integer(text: string): number | null {
  return /^\d+$/.test(text.trim()) ? Number.parseInt(text.trim(), 10) : null;
}

function total(values: string[]): number {
  return values.reduce((sum, value) => sum + (integer(value) ?? 0), 0);
}

/** Valeur à enregistrer ; `null` si un nombre est mal saisi. */
function valueOf(draft: Draft): SettingValue | null {
  const value: Record<string, SettingValue> = {};

  for (const criterion of draft.criteria) {
    const weight = integer(criterion.weight);
    const sub = Object.entries(criterion.sub).map(([key, text]) => [key, integer(text)] as const);
    const scale =
      criterion.scale === null
        ? null
        : Object.entries(criterion.scale).map(([key, text]) => [key, integer(text)] as const);

    if (
      weight === null ||
      sub.some(([, item]) => item === null) ||
      scale?.some(([, item]) => item === null)
    ) {
      return null;
    }
    const entry: Record<string, SettingValue> = { weight };

    if (Object.keys(criterion.sub).length > 0) {
      entry.sub = Object.fromEntries(sub) as Record<string, number>;
    }
    if (scale !== null) {
      entry.scale = Object.fromEntries(scale) as Record<string, number>;
    }
    if (criterion.key === 'solvency') {
      const bands = draft.bands.map((band) => ({
        min: integer(band.min),
        score: integer(band.score),
      }));

      if (bands.some((band) => band.min === null || band.score === null)) {
        return null;
      }
      entry.revenue_bands = bands as { min: number; score: number }[];
    }
    value[criterion.key] = entry;
  }

  return value;
}

function Total({ value }: { value: number }) {
  const valid = value === 100;

  return (
    <span
      role="status"
      className={
        valid ? 'text-note font-bold text-primary-dark' : 'text-note font-bold text-danger'
      }
    >
      {labels.total(formatNumber(value))}
      {valid ? null : ` — ${labels.totalInvalid}`}
    </span>
  );
}

function WeightInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <Input
        id={id}
        inputMode="numeric"
        className="w-24 text-right"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </label>
  );
}

function CriteriaEditor({ setting }: { setting: Setting }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(setting.value));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const criteriaTotal = total(draft.criteria.map((criterion) => criterion.weight));
  const subTotals = draft.criteria.map((criterion) =>
    Object.keys(criterion.sub).length === 0 ? 100 : total(Object.values(criterion.sub)),
  );
  const valid = criteriaTotal === 100 && subTotals.every((value) => value === 100);

  function update(index: number, change: (criterion: Criterion) => Criterion) {
    setDraft((current) => ({
      ...current,
      criteria: current.criteria.map((criterion, position) =>
        position === index ? change(criterion) : criterion,
      ),
    }));
  }

  async function save(call: () => Promise<Setting>, done: string) {
    setError(null);
    setSaving(true);
    try {
      const saved = await call();
      toast.success(done);
      setDraft(draftOf(saved.value));
      await queryClient.invalidateQueries({ queryKey: settingsKeys.all });
    } catch (failure) {
      if (failure instanceof ApiValidationError || failure instanceof ApiBusinessError) {
        setError(
          failure instanceof ApiValidationError
            ? (Object.values(failure.fields)[0] ?? failure.message)
            : failure.message,
        );
      } else {
        toastUnexpectedError(failure);
      }
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = valueOf(draft);

    if (!valid || value === null) {
      setError(labels.totalInvalid);

      return;
    }
    void save(() => settingsApi.update('network', CRITERIA_KEY, value), labels.saved);
  }

  return (
    <Card>
      <CardHeader className="grid gap-1">
        <CardTitle>{labels.criteriaTitle}</CardTitle>
        <p className="text-note text-muted">{labels.criteriaIntro}</p>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={submit} className="grid gap-5">
          {error !== null ? (
            <Banner tone="danger" role="alert">
              {error}
            </Banner>
          ) : null}
          {draft.criteria.map((criterion, index) => (
            <fieldset key={criterion.key} className="grid gap-2 border-b border-border pb-4">
              <legend className="font-semibold">
                {fr.banking.criteria[criterion.key] ?? criterion.key}
              </legend>
              <WeightInput
                id={`criterion-${criterion.key}`}
                label={labels.weight}
                value={criterion.weight}
                onChange={(value) => {
                  update(index, (current) => ({ ...current, weight: value }));
                }}
              />
              {Object.keys(criterion.sub).length > 0 ? (
                <div className="grid gap-2 pl-4">
                  {Object.entries(criterion.sub).map(([key, value]) => (
                    <WeightInput
                      key={key}
                      id={`sub-${criterion.key}-${key}`}
                      label={fr.banking.sub[key] ?? key}
                      value={value}
                      onChange={(next) => {
                        update(index, (current) => ({
                          ...current,
                          sub: { ...current.sub, [key]: next },
                        }));
                      }}
                    />
                  ))}
                  <Total value={subTotals[index]} />
                </div>
              ) : null}
              {criterion.scale !== null ? (
                <div className="grid gap-2 pl-4">
                  <p className="text-label text-muted">{labels.scale}</p>
                  {Object.entries(criterion.scale).map(([key, value]) => (
                    <WeightInput
                      key={key}
                      id={`scale-${criterion.key}-${key}`}
                      label={fr.banking.opinions[key] ?? key}
                      value={value}
                      onChange={(next) => {
                        update(index, (current) => ({
                          ...current,
                          scale: { ...(current.scale ?? {}), [key]: next },
                        }));
                      }}
                    />
                  ))}
                </div>
              ) : null}
              {criterion.key === 'solvency' ? (
                <div className="grid gap-2 pl-4">
                  <p className="text-label text-muted">{labels.bands}</p>
                  {draft.bands.map((band, position) => (
                    <div key={position} className="flex flex-wrap items-end gap-2">
                      <label className="grid gap-1 text-note" htmlFor={`band-min-${position}`}>
                        {labels.bandMin}
                        <Input
                          id={`band-min-${position}`}
                          inputMode="numeric"
                          className="w-40"
                          value={band.min}
                          onChange={(event) => {
                            const min = event.target.value;
                            setDraft((current) => ({
                              ...current,
                              bands: current.bands.map((item, at) =>
                                at === position ? { ...item, min } : item,
                              ),
                            }));
                          }}
                        />
                      </label>
                      <label className="grid gap-1 text-note" htmlFor={`band-score-${position}`}>
                        {labels.bandScore}
                        <Input
                          id={`band-score-${position}`}
                          inputMode="numeric"
                          className="w-24"
                          value={band.score}
                          onChange={(event) => {
                            const score = event.target.value;
                            setDraft((current) => ({
                              ...current,
                              bands: current.bands.map((item, at) =>
                                at === position ? { ...item, score } : item,
                              ),
                            }));
                          }}
                        />
                      </label>
                      {draft.bands.length > 1 ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`${labels.removeBand} ${String(position + 1)}`}
                          onClick={() => {
                            setDraft((current) => ({
                              ...current,
                              bands: current.bands.filter((_, at) => at !== position),
                            }));
                          }}
                        >
                          {labels.removeBand}
                        </Button>
                      ) : null}
                    </div>
                  ))}
                  <div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setDraft((current) => ({
                          ...current,
                          bands: [...current.bands, { min: '', score: '' }],
                        }));
                      }}
                    >
                      <Plus aria-hidden="true" />
                      {labels.addBand}
                    </Button>
                  </div>
                </div>
              ) : null}
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Total value={criteriaTotal} />
            {setting.can.update ? (
              <span className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={saving || setting.is_default}
                  onClick={() => {
                    void save(() => settingsApi.reset('network', CRITERIA_KEY), labels.resetDone);
                  }}
                >
                  <RotateCcw aria-hidden="true" />
                  {labels.reset}
                </Button>
                <Button type="submit" disabled={saving || !valid}>
                  {labels.save}
                </Button>
              </span>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function validityOf(type: PieceType): string {
  if (type.vintage_offset !== null) {
    return labels.vintage(String(type.vintage_offset));
  }

  return type.validity_months === null
    ? labels.noExpiry
    : labels.validityMonths(String(type.validity_months));
}

function PieceTypesPanel() {
  const query = useQuery({
    queryKey: bankingKeys.pieceTypes,
    queryFn: () => bankingApi.pieceTypes(),
  });
  const [editing, setEditing] = useState<PieceType | null | undefined>(undefined);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle>{labels.piecesTitle}</CardTitle>
          <p className="text-note text-muted">{labels.piecesIntro}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setEditing(null);
          }}
        >
          <Plus aria-hidden="true" />
          {labels.addPiece}
        </Button>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : query.isError ? (
          <Banner
            tone="danger"
            action={
              <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
                {fr.common.retry}
              </Button>
            }
          >
            {fr.banking.tab.loadError}
          </Banner>
        ) : (
          <ul aria-label={labels.piecesTitle} className="divide-y divide-border">
            {query.data.map((type) => (
              <li
                key={type.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <span className="grid gap-0.5">
                  <span
                    className={
                      type.active ? 'font-semibold' : 'font-semibold text-muted line-through'
                    }
                  >
                    {type.label}
                  </span>
                  <span className="text-note text-muted">
                    {[
                      type.category_label,
                      type.mandatory ? fr.banking.tab.mandatory : fr.banking.tab.optional,
                      validityOf(type),
                      type.automatic ? labels.automatic : null,
                    ]
                      .filter((part) => part !== null)
                      .join(' · ')}
                  </span>
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`${fr.banking.banks.edit} : ${type.label}`}
                  onClick={() => {
                    setEditing(type);
                  }}
                >
                  {fr.banking.banks.edit}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {editing !== undefined ? (
        <PieceTypeDialog
          pieceType={editing}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      ) : null}
    </Card>
  );
}

export function BankingSettingsTab() {
  const query = useQuery({
    queryKey: settingsKeys.list('network'),
    queryFn: () => settingsApi.list('network'),
  });
  const [recalculating, setRecalculating] = useState(false);
  const criteria = query.data?.find((setting) => setting.key === CRITERIA_KEY);

  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <Button
          variant="secondary"
          onClick={() => {
            setRecalculating(true);
          }}
        >
          <RefreshCw aria-hidden="true" />
          {labels.recalculate}
        </Button>
      </div>
      {query.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : criteria === undefined ? null : (
        <CriteriaEditor key={JSON.stringify(criteria.value)} setting={criteria} />
      )}
      <SettingsPanel
        space="network"
        include={(setting) => OTHER_KEYS.includes(setting.key)}
        intro={labels.otherTitle}
      />
      <PieceTypesPanel />
      <BanksPanel space="network" />
      {recalculating ? (
        <RecalculateDialog
          onClose={() => {
            setRecalculating(false);
          }}
        />
      ) : null}
    </div>
  );
}
