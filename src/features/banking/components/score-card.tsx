import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { BankingScore, PieceState } from '@/features/banking/api/banking-api';
import { formatDate, formatNumber, formatTimestampDate } from '@/lib/format';
import { fr } from '@/lib/i18n/fr';

/*
 * Score de bancabilité (F-BNK-03) tel que le serveur l'a calculé : note sur 100, lettre, critères avec
 * leur poids, leur note et leurs points, sous-critères (« sans objet » quand ils sont écartés). Liste
 * des pièces du dossier avec leur état (RG-BNK-02).
 */
const labels = fr.banking;

function decimal(value: number): string {
  return formatNumber(Math.round(value * 100) / 100);
}

export function ScoreSummary({ score }: { score: BankingScore }) {
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="text-[28px] font-extrabold tabular-nums">
          {labels.score.value(String(score.score))}
        </span>
        <StatusBadge domain="grade" status={score.grade} />
        <span className="text-note text-muted">
          {labels.score.computedAt(formatTimestampDate(score.computed_at))}
        </span>
      </div>
      <ul aria-label={labels.score.title} className="grid gap-3">
        {score.criteria.map((criterion) => (
          <li key={criterion.key} className="grid gap-1 border-b border-border pb-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold">{criterion.label}</span>
              <span className="text-note text-muted">
                {labels.score.weight(String(criterion.weight))} ·{' '}
                {labels.score.value(decimal(criterion.score))} ·{' '}
                {labels.score.points(decimal(criterion.points))}
              </span>
            </div>
            {criterion.sub.length > 0 ? (
              <ul className="grid gap-0.5 pl-4 text-note text-muted">
                {criterion.sub.map((sub) => (
                  <li key={sub.key} className="flex justify-between gap-2">
                    <span>{sub.label}</span>
                    <span>
                      {sub.applicable && sub.score !== null
                        ? labels.score.value(decimal(sub.score))
                        : labels.score.notApplicable}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-note text-muted">{labels.score.disclaimer}</p>
    </div>
  );
}

export function ScoreCard({ score }: { score: BankingScore | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{labels.score.title}</CardTitle>
      </CardHeader>
      <CardContent>
        {score === null ? (
          <p className="text-muted">{labels.score.none}</p>
        ) : (
          <ScoreSummary score={score} />
        )}
      </CardContent>
    </Card>
  );
}

function pieceDates(piece: PieceState): string | null {
  const parts = [
    piece.fiscal_year !== null && piece.type.vintage_offset !== null
      ? labels.tab.fiscalYear(String(piece.fiscal_year))
      : null,
    piece.issued_on !== null && piece.type.vintage_offset === null
      ? labels.tab.issuedOn(formatDate(piece.issued_on.slice(0, 10)))
      : null,
    piece.expires_at !== null
      ? labels.tab.expiresAt(formatDate(piece.expires_at.slice(0, 10)))
      : null,
  ].filter((part) => part !== null);

  return parts.length === 0 ? null : parts.join(' · ');
}

/** Pièces du dossier ; `onUpload` ajoute « Déposer » (ou « Remplacer ») aux pièces déposées. */
export function PiecesList({
  pieces,
  onUpload,
}: {
  pieces: PieceState[];
  onUpload?: (piece: PieceState) => void;
}) {
  return (
    <ul aria-label={labels.tab.pieces} className="divide-y divide-border">
      {pieces.map((piece) => {
        const dates = pieceDates(piece);

        return (
          <li
            key={piece.type.id}
            className="flex flex-wrap items-center justify-between gap-3 py-2.5"
          >
            <span className="grid gap-0.5">
              <span className="font-semibold">{piece.type.label}</span>
              <span className="text-note text-muted">
                {[
                  piece.type.mandatory ? labels.tab.mandatory : labels.tab.optional,
                  piece.source === 'automatic' ? labels.tab.automatic : null,
                  dates,
                ]
                  .filter((part) => part !== null)
                  .join(' · ')}
              </span>
              {piece.file !== null ? (
                <a href={piece.file.url} className="text-note text-primary underline">
                  {piece.file.name}
                </a>
              ) : null}
            </span>
            <span className="flex items-center gap-2">
              <StatusBadge domain="bankingPiece" status={piece.status} />
              {onUpload !== undefined && piece.source === 'upload' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`${piece.status === 'missing' ? labels.tab.upload : labels.tab.replace} : ${piece.type.label}`}
                  onClick={() => {
                    onUpload(piece);
                  }}
                >
                  {piece.status === 'missing' ? labels.tab.upload : labels.tab.replace}
                </Button>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
