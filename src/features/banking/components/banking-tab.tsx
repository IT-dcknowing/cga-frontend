import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Landmark, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/shared/empty-state';
import { StatusBadge } from '@/components/shared/status-badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  BANK_OPINIONS,
  bankingApi,
  bankingKeys,
  COMPLIANCE_LEVELS,
  type BankOpinion,
  type ComplianceLevel,
  type Dossier,
  type FinancingRequest,
  type PieceState,
} from '@/features/banking/api/banking-api';
import {
  ConsentDialog,
  PieceUploadDialog,
  ProduceFileDialog,
  RequestDialog,
  StatusDialog,
  WithdrawConsentDialog,
} from '@/features/banking/components/banking-dialogs';
import { PiecesList, ScoreSummary } from '@/features/banking/components/score-card';
import { ApiBusinessError } from '@/lib/api-errors';
import { formatAmount, formatDate, formatTimestampDate } from '@/lib/format';
import { toastUnexpectedError } from '@/lib/http-error-toast';
import { fr } from '@/lib/i18n/fr';

/*
 * Onglet « Bancabilité » du dossier (03-APPFLOW §4.4, F-BNK-01 à 06) : sans consentement, écran vide et
 * « Enregistrer le consentement » ; avec consentement, score et note, niveau de conformité et avis
 * bancaire, « Recalculer le score », pièces (dépôt, expiration), demandes de financement (création,
 * statut avec motif), « Produire le dossier PDF ». Après un retrait, le dossier gelé reste lisible.
 * Les boutons suivent le bloc `can` du serveur, qui refait chaque contrôle.
 */
const labels = fr.banking;

type DialogState =
  | { name: 'consent' | 'withdraw' | 'request' | 'file' }
  | { name: 'piece'; piece: PieceState }
  | { name: 'status'; request: FinancingRequest };

function Scoring({ dossier, memberId }: { dossier: Dossier; memberId: string }) {
  const queryClient = useQueryClient();
  const [compliance, setCompliance] = useState<ComplianceLevel>(
    dossier.score?.compliance_level ?? 'compliant',
  );
  const [opinion, setOpinion] = useState<BankOpinion | ''>(dossier.score?.bank_opinion ?? '');
  const [computing, setComputing] = useState(false);

  async function compute() {
    setComputing(true);
    try {
      await bankingApi.computeScore(memberId, {
        compliance_level: compliance,
        bank_opinion: opinion === '' ? null : opinion,
      });
      toast.success(labels.tab.computed);
      await queryClient.invalidateQueries({ queryKey: bankingKeys.all });
    } catch (error) {
      if (error instanceof ApiBusinessError) {
        toast.error(error.message);
      } else {
        toastUnexpectedError(error);
      }
    } finally {
      setComputing(false);
    }
  }

  return (
    <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
      <FormField id="banking-compliance" label={labels.tab.complianceLevel}>
        <Select
          id="banking-compliance"
          value={compliance}
          onChange={(event) => {
            setCompliance(event.target.value as ComplianceLevel);
          }}
        >
          {COMPLIANCE_LEVELS.map((level) => (
            <option key={level} value={level}>
              {labels.complianceLevels[level]}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="banking-opinion" label={labels.tab.bankOpinion}>
        <Select
          id="banking-opinion"
          value={opinion}
          onChange={(event) => {
            setOpinion(event.target.value as BankOpinion | '');
          }}
        >
          <option value="">{labels.opinions.none}</option>
          {BANK_OPINIONS.map((value) => (
            <option key={value} value={value}>
              {labels.opinions[value]}
            </option>
          ))}
        </Select>
      </FormField>
      <Button disabled={computing} onClick={() => void compute()}>
        {labels.tab.compute}
      </Button>
    </div>
  );
}

function Requests({
  dossier,
  onCreate,
  onStatus,
}: {
  dossier: Dossier;
  onCreate: () => void;
  onStatus: (request: FinancingRequest) => void;
}) {
  const columns = labels.requestColumns;
  // Le statut se change tant que le consentement est en cours (dossier non gelé).
  const canChange = dossier.consent_active;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>{labels.tab.requests}</CardTitle>
        {dossier.can.create_request === true ? (
          <Button variant="secondary" size="sm" onClick={onCreate}>
            <Plus aria-hidden="true" />
            {labels.tab.newRequest}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {dossier.requests.length === 0 ? (
          <p className="text-muted">{labels.tab.noRequests}</p>
        ) : (
          <ul aria-label={labels.tab.requests} className="divide-y divide-border">
            {dossier.requests.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <span className="grid gap-0.5">
                  <span className="font-semibold">
                    {request.bank.name} — {request.purpose}
                  </span>
                  <span className="text-note text-muted">
                    {`${columns.amount} : ${formatAmount(request.amount)} · ${columns.requestedOn} : ${formatDate(request.requested_on)}`}
                  </span>
                  {request.decision_reason !== null ? (
                    <span className="text-note text-muted">
                      {`${columns.reason} : ${request.decision_reason}`}
                    </span>
                  ) : null}
                </span>
                <span className="flex items-center gap-2">
                  <StatusBadge domain="financing" status={request.status} />
                  {canChange ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`${labels.tab.changeStatus} : ${request.bank.name} — ${request.purpose}`}
                      onClick={() => {
                        onStatus(request);
                      }}
                    >
                      {labels.tab.changeStatus}
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function BankingTab({ memberId }: { memberId: string }) {
  const query = useQuery({
    queryKey: bankingKeys.dossier(memberId),
    queryFn: () => bankingApi.dossier(memberId),
  });
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const closeDialog = () => {
    setDialog(null);
  };

  if (query.isPending) {
    return (
      <div aria-busy="true" className="grid gap-2">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <Banner
        tone="danger"
        action={
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
            {fr.common.retry}
          </Button>
        }
      >
        {labels.tab.loadError}
      </Banner>
    );
  }

  const dossier = query.data;
  const recordButton =
    dossier.can.record_consent === true ? (
      <Button
        onClick={() => {
          setDialog({ name: 'consent' });
        }}
      >
        {labels.tab.recordConsent}
      </Button>
    ) : null;

  const dialogs = (
    <>
      {dialog?.name === 'consent' ? (
        <ConsentDialog
          memberId={memberId}
          consentText={dossier.consent_text}
          onClose={closeDialog}
        />
      ) : null}
      {dialog?.name === 'withdraw' ? (
        <WithdrawConsentDialog
          withdraw={() => bankingApi.withdrawConsent(memberId)}
          onClose={closeDialog}
        />
      ) : null}
      {dialog?.name === 'piece' ? (
        <PieceUploadDialog memberId={memberId} piece={dialog.piece} onClose={closeDialog} />
      ) : null}
      {dialog?.name === 'request' ? (
        <RequestDialog memberId={memberId} onClose={closeDialog} />
      ) : null}
      {dialog?.name === 'status' ? (
        <StatusDialog request={dialog.request} onClose={closeDialog} />
      ) : null}
      {dialog?.name === 'file' ? (
        <ProduceFileDialog memberId={memberId} requests={dossier.requests} onClose={closeDialog} />
      ) : null}
    </>
  );

  if (dossier.consent === null) {
    return (
      <Card>
        <CardContent>
          <EmptyState icon={Landmark} action={recordButton}>
            <span className="grid gap-1">
              <span className="font-semibold text-ink">{labels.tab.noConsentTitle}</span>
              <span>{labels.tab.noConsentBody}</span>
            </span>
          </EmptyState>
        </CardContent>
        {dialogs}
      </Card>
    );
  }

  return (
    <div className="grid gap-4">
      {dossier.frozen ? (
        <Banner tone="warning" action={recordButton}>
          {labels.tab.frozen}
        </Banner>
      ) : null}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <span className="grid gap-0.5">
            <span className="font-semibold">
              {labels.tab.consentGiven(
                dossier.consent.method_label,
                formatTimestampDate(dossier.consent.given_at),
              )}
            </span>
            {dossier.consent.proof !== null ? (
              <a href={dossier.consent.proof.url} className="text-note text-primary underline">
                {`${labels.tab.proof} : ${dossier.consent.proof.name}`}
              </a>
            ) : null}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {dossier.dossier_status !== null ? (
              <span className="flex items-center gap-2">
                <span className="text-note text-muted">{labels.tab.dossierStatus}</span>
                <StatusBadge domain="bankingDossier" status={dossier.dossier_status} />
              </span>
            ) : null}
            {dossier.can.produce_file === true ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setDialog({ name: 'file' });
                }}
              >
                <FileText aria-hidden="true" />
                {labels.tab.produceFile}
              </Button>
            ) : null}
            {dossier.can.withdraw_consent === true ? (
              <Button
                variant="danger"
                onClick={() => {
                  setDialog({ name: 'withdraw' });
                }}
              >
                {labels.tab.withdrawConsent}
              </Button>
            ) : null}
          </span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{labels.score.title}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {dossier.score === null ? (
            <p className="text-muted">{labels.score.none}</p>
          ) : (
            <ScoreSummary score={dossier.score} />
          )}
          {dossier.can.compute === true ? <Scoring dossier={dossier} memberId={memberId} /> : null}
          {dossier.scores.length > 1 ? (
            <div className="grid gap-1">
              <p className="text-label font-semibold text-muted">{labels.tab.history}</p>
              <ul aria-label={labels.tab.history} className="grid gap-0.5 text-note">
                {dossier.scores.slice(1).map((past) => (
                  <li key={past.id}>
                    {`${formatTimestampDate(past.computed_at)} — ${labels.score.value(String(past.score))} · ${labels.score.grade(past.grade)}`}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{labels.tab.pieces}</CardTitle>
        </CardHeader>
        <CardContent>
          <PiecesList
            pieces={dossier.pieces}
            onUpload={
              dossier.can.upload === true
                ? (piece) => {
                    setDialog({ name: 'piece', piece });
                  }
                : undefined
            }
          />
        </CardContent>
      </Card>

      <Requests
        dossier={dossier}
        onCreate={() => {
          setDialog({ name: 'request' });
        }}
        onStatus={(request) => {
          setDialog({ name: 'status', request });
        }}
      />

      {dialogs}
    </div>
  );
}
