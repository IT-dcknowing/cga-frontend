import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, CheckboxField } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { bankingApi, bankingKeys, type Dossier } from '@/features/banking/api/banking-api';
import { WithdrawConsentDialog } from '@/features/banking/components/banking-dialogs';
import { PiecesList, ScoreCard } from '@/features/banking/components/score-card';
import { ApiBusinessError } from '@/lib/api-errors';
import { formatAmount, formatDate, formatTimestampDate } from '@/lib/format';
import { toastUnexpectedError } from '@/lib/http-error-toast';
import { fr } from '@/lib/i18n/fr';
import { isScreenError, retryUnlessScreenError } from '@/lib/query';

/*
 * `/adherent/bancabilite` (03-APPFLOW §5, F-BNK-07) : sans accord en cours, le texte du consentement et
 * « Donner mon accord » (accès principal seulement, case cochée) ; avec accord, score, pièces
 * manquantes ou expirées, demandes de financement, et « Retirer mon accord ».
 */
const labels = fr.banking.member;

function Consent({ dossier }: { dossier: Dossier }) {
  const queryClient = useQueryClient();
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);

  async function give() {
    if (!accepted) {
      setError(labels.acceptRequired);

      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      await bankingApi.giveConsent();
      toast.success(labels.given);
      await queryClient.invalidateQueries({ queryKey: bankingKeys.own });
    } catch (failure) {
      if (failure instanceof ApiBusinessError) {
        toast.error(failure.message);
      } else {
        toastUnexpectedError(failure);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardContent className="grid gap-4">
        <p>{labels.intro}</p>
        <p className="text-muted">
          {dossier.can.give_consent === true ? labels.noConsent : labels.secondaryNoConsent}
        </p>
        <blockquote className="rounded-card border border-border bg-page p-3 text-note">
          {dossier.consent_text}
        </blockquote>
        {dossier.can.give_consent === true ? (
          <>
            <CheckboxField id="banking-accept" label={labels.accept} error={error}>
              <Checkbox
                id="banking-accept"
                checked={accepted}
                aria-invalid={error !== undefined}
                onChange={(event) => {
                  setAccepted(event.target.checked);
                }}
              />
            </CheckboxField>
            <div>
              <Button disabled={submitting} onClick={() => void give()}>
                {labels.give}
              </Button>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Content({ dossier }: { dossier: Dossier }) {
  const [withdrawing, setWithdrawing] = useState(false);
  const missing = dossier.pieces.filter(
    (piece) => piece.type.mandatory && piece.status !== 'available',
  );

  return (
    <div className="grid gap-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <span className="grid gap-0.5">
            {dossier.consent !== null ? (
              <span className="font-semibold">
                {labels.consentSince(formatTimestampDate(dossier.consent.given_at))}
              </span>
            ) : null}
            {dossier.dossier_status !== null ? (
              <span className="flex items-center gap-2 text-note text-muted">
                {fr.banking.tab.dossierStatus}
                <StatusBadge domain="bankingDossier" status={dossier.dossier_status} />
              </span>
            ) : null}
          </span>
          {dossier.can.withdraw_consent === true ? (
            <Button
              variant="danger"
              onClick={() => {
                setWithdrawing(true);
              }}
            >
              {labels.withdraw}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <ScoreCard score={dossier.score} />

      <Card>
        <CardHeader>
          <CardTitle>{labels.missing}</CardTitle>
        </CardHeader>
        <CardContent>
          {missing.length === 0 ? (
            <p className="text-muted">{labels.noneMissing}</p>
          ) : (
            <PiecesList pieces={missing} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{labels.requests}</CardTitle>
        </CardHeader>
        <CardContent>
          {dossier.requests.length === 0 ? (
            <p className="text-muted">{fr.banking.tab.noRequests}</p>
          ) : (
            <ul aria-label={labels.requests} className="divide-y divide-border">
              {dossier.requests.map((request) => (
                <li
                  key={request.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <span className="grid gap-0.5">
                    <span className="font-semibold">
                      {request.bank.name} — {request.purpose}
                    </span>
                    <span className="text-note text-muted">
                      {`${formatAmount(request.amount)} · ${formatDate(request.requested_on)}`}
                    </span>
                  </span>
                  <StatusBadge domain="financing" status={request.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {withdrawing ? (
        <WithdrawConsentDialog
          withdraw={() => bankingApi.withdrawOwnConsent()}
          title={labels.withdraw}
          effects={labels.withdrawEffects}
          done={labels.withdrawn}
          onClose={() => {
            setWithdrawing(false);
          }}
        />
      ) : null}
    </div>
  );
}

export function MemberBankingPage() {
  const query = useQuery({
    queryKey: bankingKeys.own,
    queryFn: () => bankingApi.own(),
    throwOnError: isScreenError,
    retry: retryUnlessScreenError,
  });

  let body;

  if (query.isPending) {
    body = <Skeleton className="h-40 w-full" />;
  } else if (query.isError) {
    body = (
      <Banner
        tone="danger"
        action={
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
            {fr.common.retry}
          </Button>
        }
      >
        {labels.loadError}
      </Banner>
    );
  } else if (!query.data.consent_active) {
    body = <Consent dossier={query.data} />;
  } else {
    body = <Content dossier={query.data} />;
  }

  return (
    <>
      <PageHeader title={fr.nav.myBankability} />
      {body}
    </>
  );
}
