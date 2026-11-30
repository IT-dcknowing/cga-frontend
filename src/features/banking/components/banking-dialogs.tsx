import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { Checkbox, CheckboxField } from '@/components/ui/checkbox';
import { FileField } from '@/components/ui/file-field';
import { FormField } from '@/components/ui/form-field';
import { Select } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { Textarea } from '@/components/ui/textarea';
import {
  AGREEMENT_STATUSES,
  bankingApi,
  bankingKeys,
  FINANCING_STATUSES,
  PIECE_CATEGORIES,
  type AgreementStatus,
  type Bank,
  type BankSpace,
  type FinancingRequest,
  type FinancingStatus,
  type PieceState,
  type PieceType,
} from '@/features/banking/api/banking-api';
import { ApiBusinessError, ApiValidationError } from '@/lib/api-errors';
import { toastUnexpectedError } from '@/lib/http-error-toast';
import { fr } from '@/lib/i18n/fr';

/*
 * Modales de la bancabilité (03-APPFLOW §3.2, §4.4) : consentement écrit et retrait, dépôt d'une pièce,
 * demande de financement et changement de statut, dossier PDF, banque partenaire, pièce du paramétrage,
 * recalcul des scores. Le serveur refait tous les contrôles : 422 sous les champs, 409 en bandeau.
 */
const labels = fr.banking;

type Errors = Record<string, string | undefined>;

type Handlers = {
  setErrors: (errors: Errors) => void;
  setConflict: (message: string | null) => void;
};

function handleError(error: unknown, { setErrors, setConflict }: Handlers) {
  if (error instanceof ApiValidationError) {
    setErrors(error.fields);
  } else if (error instanceof ApiBusinessError) {
    setConflict(error.message);
  } else {
    toastUnexpectedError(error);
  }
}

/** Date du jour au format de l'API (AAAA-MM-JJ). */
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function hasErrors(errors: Errors): boolean {
  return Object.values(errors).some((message) => message !== undefined);
}

/** État commun d'une modale : erreurs, conflit, envoi ; `run` gère le succès et les erreurs. */
function useSubmission(onClose: () => void) {
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Errors>({});
  const [conflict, setConflict] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function run(call: () => Promise<unknown>, done: string) {
    setConflict(null);
    setSubmitting(true);
    try {
      await call();
      toast.success(done);
      await queryClient.invalidateQueries({ queryKey: bankingKeys.all });
      onClose();
    } catch (error) {
      handleError(error, { setErrors, setConflict });
    } finally {
      setSubmitting(false);
    }
  }

  return { errors, setErrors, conflict, submitting, run };
}

function close(onClose: () => void) {
  return (open: boolean) => {
    if (!open) {
      onClose();
    }
  };
}

export function ConsentDialog({
  memberId,
  consentText,
  onClose,
}: {
  memberId: string;
  consentText: string;
  onClose: () => void;
}) {
  const { errors, setErrors, conflict, submitting, run } = useSubmission(onClose);
  const [proof, setProof] = useState<File | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing: Errors = { proof: proof === null ? labels.consentDialog.required : undefined };

    setErrors(missing);
    if (hasErrors(missing) || proof === null) {
      return;
    }
    void run(() => bankingApi.recordConsent(memberId, proof), labels.consentDialog.done);
  }

  return (
    <FormDialog
      open
      onOpenChange={close(onClose)}
      title={labels.consentDialog.title}
      description={labels.consentDialog.description}
      submitLabel={labels.consentDialog.submit}
      submitting={submitting}
      onSubmit={submit}
      conflict={conflict}
    >
      <div className="grid gap-1.5">
        <p className="text-label font-semibold text-muted">{labels.consentDialog.text}</p>
        <blockquote className="rounded-card border border-border bg-page p-3 text-note">
          {consentText}
        </blockquote>
      </div>
      <FileField
        id="banking-consent-proof"
        label={labels.consentDialog.proof}
        hint={labels.consentDialog.proofHint}
        required
        error={errors.proof}
        onChange={setProof}
      />
    </FormDialog>
  );
}

export function WithdrawConsentDialog({
  withdraw,
  title = labels.withdrawDialog.title,
  effects = labels.withdrawDialog.effects,
  done = labels.withdrawDialog.done,
  onClose,
}: {
  withdraw: () => Promise<unknown>;
  title?: string;
  effects?: readonly string[];
  done?: string;
  onClose: () => void;
}) {
  const { conflict, submitting, run } = useSubmission(onClose);

  return (
    <ConfirmDialog
      open
      onOpenChange={close(onClose)}
      title={title}
      effects={effects}
      submitLabel={labels.withdrawDialog.submit}
      submitting={submitting}
      conflict={conflict}
      onSubmit={(event) => {
        event.preventDefault();
        void run(withdraw, done);
      }}
    >
      {null}
    </ConfirmDialog>
  );
}

export function PieceUploadDialog({
  memberId,
  piece,
  onClose,
}: {
  memberId: string;
  piece: PieceState;
  onClose: () => void;
}) {
  const { errors, setErrors, conflict, submitting, run } = useSubmission(onClose);
  const [file, setFile] = useState<File | null>(null);
  const [issuedOn, setIssuedOn] = useState('');
  const [fiscalYear, setFiscalYear] = useState('');
  const dated = piece.type.validity_months !== null;
  const vintage = piece.type.vintage_offset !== null;
  const text = labels.pieceDialog;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing: Errors = {
      file: file === null ? text.fileRequired : undefined,
      issued_on: dated && issuedOn === '' ? text.issuedOnRequired : undefined,
      fiscal_year: vintage && !/^\d{4}$/.test(fiscalYear) ? text.fiscalYearRequired : undefined,
    };

    setErrors(missing);
    if (hasErrors(missing) || file === null) {
      return;
    }
    void run(
      () =>
        bankingApi.uploadPiece(memberId, piece.type.id, {
          file,
          issued_on: dated || issuedOn !== '' ? issuedOn : null,
          fiscal_year: vintage ? Number(fiscalYear) : null,
        }),
      text.done,
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={close(onClose)}
      title={text.title(piece.type.label)}
      submitLabel={text.submit}
      submitting={submitting}
      onSubmit={submit}
      conflict={conflict}
    >
      <FileField
        id="banking-piece-file"
        label={text.file}
        required
        error={errors.file}
        onChange={setFile}
      />
      {dated ? (
        <TextField
          id="banking-piece-issued"
          type="date"
          label={text.issuedOn}
          hint={text.issuedOnHint(String(piece.type.validity_months))}
          required
          max={today()}
          value={issuedOn}
          error={errors.issued_on}
          onChange={(event) => {
            setIssuedOn(event.target.value);
          }}
        />
      ) : null}
      {vintage ? (
        <TextField
          id="banking-piece-year"
          inputMode="numeric"
          label={text.fiscalYear}
          required
          value={fiscalYear}
          error={errors.fiscal_year}
          onChange={(event) => {
            setFiscalYear(event.target.value);
          }}
        />
      ) : null}
    </FormDialog>
  );
}

export function RequestDialog({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { errors, setErrors, conflict, submitting, run } = useSubmission(onClose);
  const banks = useQuery({
    queryKey: bankingKeys.banks('cga'),
    queryFn: () => bankingApi.banks('cga'),
  });
  const [bankId, setBankId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [amount, setAmount] = useState('');
  const [requestedOn, setRequestedOn] = useState(today());
  const text = labels.requestDialog;
  const active = (banks.data ?? []).filter((bank) => bank.active);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount.replace(/\s/g, ''));
    const missing: Errors = {
      bank_id: bankId === '' ? text.bankRequired : undefined,
      purpose: purpose.trim() === '' ? text.purposeRequired : undefined,
      amount: !Number.isInteger(value) || value <= 0 ? text.amountInvalid : undefined,
      requested_on: requestedOn === '' ? text.dateRequired : undefined,
    };

    setErrors(missing);
    if (hasErrors(missing)) {
      return;
    }
    void run(
      () =>
        bankingApi.createRequest(memberId, {
          bank_id: bankId,
          purpose: purpose.trim(),
          amount: value,
          requested_on: requestedOn,
        }),
      text.done,
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={close(onClose)}
      title={text.title}
      submitLabel={text.submit}
      submitting={submitting}
      onSubmit={submit}
      conflict={conflict}
    >
      <FormField id="banking-request-bank" label={text.bank} required error={errors.bank_id}>
        <Select
          id="banking-request-bank"
          value={bankId}
          aria-invalid={errors.bank_id !== undefined}
          onChange={(event) => {
            setBankId(event.target.value);
          }}
        >
          <option value="">—</option>
          {active.map((bank) => (
            <option key={bank.id} value={bank.id}>
              {bank.name}
            </option>
          ))}
        </Select>
      </FormField>
      <TextField
        id="banking-request-purpose"
        label={text.purpose}
        required
        maxLength={255}
        value={purpose}
        error={errors.purpose}
        onChange={(event) => {
          setPurpose(event.target.value);
        }}
      />
      <TextField
        id="banking-request-amount"
        inputMode="numeric"
        label={text.amount}
        required
        value={amount}
        error={errors.amount}
        onChange={(event) => {
          setAmount(event.target.value);
        }}
      />
      <TextField
        id="banking-request-date"
        type="date"
        label={text.requestedOn}
        required
        value={requestedOn}
        error={errors.requested_on}
        onChange={(event) => {
          setRequestedOn(event.target.value);
        }}
      />
    </FormDialog>
  );
}

export function StatusDialog({
  request,
  onClose,
}: {
  request: FinancingRequest;
  onClose: () => void;
}) {
  const { errors, setErrors, conflict, submitting, run } = useSubmission(onClose);
  const [status, setStatus] = useState<FinancingStatus>(
    FINANCING_STATUSES.find((candidate) => candidate !== request.status) ?? 'submitted',
  );
  const [reason, setReason] = useState('');
  const text = labels.statusDialog;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing: Errors = { reason: reason.trim() === '' ? text.reasonRequired : undefined };

    setErrors(missing);
    if (hasErrors(missing)) {
      return;
    }
    void run(
      () => bankingApi.changeRequestStatus(request.id, { status, reason: reason.trim() }),
      text.done,
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={close(onClose)}
      title={text.title}
      description={`${request.bank.name} — ${request.purpose}`}
      submitLabel={text.submit}
      submitting={submitting}
      onSubmit={submit}
      conflict={conflict}
    >
      <FormField id="banking-status" label={text.status} required error={errors.status}>
        <Select
          id="banking-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as FinancingStatus);
          }}
        >
          {FINANCING_STATUSES.filter((candidate) => candidate !== request.status).map(
            (candidate) => (
              <option key={candidate} value={candidate}>
                {labels.financingStatuses[candidate]}
              </option>
            ),
          )}
        </Select>
      </FormField>
      <FormField id="banking-status-reason" label={text.reason} required error={errors.reason}>
        <Textarea
          id="banking-status-reason"
          rows={3}
          maxLength={2000}
          value={reason}
          aria-invalid={errors.reason !== undefined}
          aria-describedby={errors.reason === undefined ? undefined : 'banking-status-reason-error'}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </FormField>
    </FormDialog>
  );
}

export function ProduceFileDialog({
  memberId,
  requests,
  onClose,
}: {
  memberId: string;
  requests: FinancingRequest[];
  onClose: () => void;
}) {
  const { errors, conflict, submitting, run } = useSubmission(onClose);
  const [requestId, setRequestId] = useState('');
  const text = labels.fileDialog;

  return (
    <FormDialog
      open
      onOpenChange={close(onClose)}
      title={text.title}
      description={text.description}
      submitLabel={text.submit}
      submitting={submitting}
      conflict={conflict}
      onSubmit={(event) => {
        event.preventDefault();
        void run(
          () => bankingApi.produceFile(memberId, requestId === '' ? null : requestId),
          labels.tab.fileQueued,
        );
      }}
    >
      <FormField id="banking-file-request" label={text.request} error={errors.financing_request_id}>
        <Select
          id="banking-file-request"
          value={requestId}
          onChange={(event) => {
            setRequestId(event.target.value);
          }}
        >
          <option value="">{text.noRequest}</option>
          {requests.map((request) => (
            <option key={request.id} value={request.id}>
              {`${request.bank.name} — ${request.purpose}`}
            </option>
          ))}
        </Select>
      </FormField>
    </FormDialog>
  );
}

export function BankDialog({
  space,
  bank,
  onClose,
}: {
  space: BankSpace;
  bank: Bank | null;
  onClose: () => void;
}) {
  const { errors, setErrors, conflict, submitting, run } = useSubmission(onClose);
  const [name, setName] = useState(bank?.name ?? '');
  const [status, setStatus] = useState<AgreementStatus>(bank?.agreement_status ?? 'to_approach');
  const [offers, setOffers] = useState(bank?.offers ?? '');
  const [active, setActive] = useState(bank?.active ?? true);
  const text = labels.banks.dialog;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing: Errors = { name: name.trim() === '' ? text.nameRequired : undefined };

    setErrors(missing);
    if (hasErrors(missing)) {
      return;
    }
    const input = {
      name: name.trim(),
      agreement_status: status,
      offers: offers.trim() === '' ? null : offers.trim(),
    };
    void run(
      () =>
        bank === null
          ? bankingApi.createBank(space, input)
          : bankingApi.updateBank(space, bank.id, { ...input, active }),
      bank === null ? text.created : text.updated,
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={close(onClose)}
      title={bank === null ? text.createTitle : text.editTitle}
      submitLabel={text.submit}
      submitting={submitting}
      onSubmit={submit}
      conflict={conflict}
    >
      <TextField
        id="bank-name"
        label={text.name}
        required
        maxLength={150}
        value={name}
        error={errors.name}
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      <FormField id="bank-status" label={text.status} required error={errors.agreement_status}>
        <Select
          id="bank-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as AgreementStatus);
          }}
        >
          {AGREEMENT_STATUSES.map((candidate) => (
            <option key={candidate} value={candidate}>
              {labels.agreementStatuses[candidate]}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="bank-offers" label={text.offers} error={errors.offers}>
        <Textarea
          id="bank-offers"
          rows={3}
          maxLength={2000}
          value={offers}
          onChange={(event) => {
            setOffers(event.target.value);
          }}
        />
      </FormField>
      {bank === null ? null : (
        <CheckboxField id="bank-active" label={text.active}>
          <Checkbox
            id="bank-active"
            checked={active}
            onChange={(event) => {
              setActive(event.target.checked);
            }}
          />
        </CheckboxField>
      )}
    </FormDialog>
  );
}

export function PieceTypeDialog({
  pieceType,
  onClose,
}: {
  pieceType: PieceType | null;
  onClose: () => void;
}) {
  const { errors, setErrors, conflict, submitting, run } = useSubmission(onClose);
  const [label, setLabel] = useState(pieceType?.label ?? '');
  const [category, setCategory] = useState(pieceType?.category ?? 'legal');
  const [mandatory, setMandatory] = useState(pieceType?.mandatory ?? true);
  const [validity, setValidity] = useState(
    pieceType?.validity_months === null || pieceType === null
      ? ''
      : String(pieceType.validity_months),
  );
  const [active, setActive] = useState(pieceType?.active ?? true);
  const text = labels.settings.pieceDialog;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const months = validity.trim() === '' ? null : Number(validity);
    const missing: Errors = {
      label: label.trim() === '' ? text.labelRequired : undefined,
      validity_months:
        months !== null && (!Number.isInteger(months) || months < 1 || months > 120)
          ? text.validityInvalid
          : undefined,
    };

    setErrors(missing);
    if (hasErrors(missing)) {
      return;
    }
    const input = { label: label.trim(), category, mandatory, validity_months: months };
    void run(
      () =>
        pieceType === null
          ? bankingApi.createPieceType(input)
          : bankingApi.updatePieceType(pieceType.id, { ...input, active }),
      pieceType === null ? text.created : text.updated,
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={close(onClose)}
      title={pieceType === null ? text.createTitle : text.editTitle}
      submitLabel={text.submit}
      submitting={submitting}
      onSubmit={submit}
      conflict={conflict}
    >
      <TextField
        id="piece-type-label"
        label={text.label}
        required
        maxLength={200}
        value={label}
        error={errors.label}
        onChange={(event) => {
          setLabel(event.target.value);
        }}
      />
      <FormField id="piece-type-category" label={text.category} required error={errors.category}>
        <Select
          id="piece-type-category"
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
          }}
        >
          {PIECE_CATEGORIES.map((candidate) => (
            <option key={candidate} value={candidate}>
              {labels.categories[candidate]}
            </option>
          ))}
        </Select>
      </FormField>
      <TextField
        id="piece-type-validity"
        inputMode="numeric"
        label={text.validity}
        hint={text.validityHint}
        value={validity}
        error={errors.validity_months}
        onChange={(event) => {
          setValidity(event.target.value);
        }}
      />
      <CheckboxField id="piece-type-mandatory" label={text.mandatory}>
        <Checkbox
          id="piece-type-mandatory"
          checked={mandatory}
          onChange={(event) => {
            setMandatory(event.target.checked);
          }}
        />
      </CheckboxField>
      {pieceType === null ? null : (
        <CheckboxField id="piece-type-active" label={text.active}>
          <Checkbox
            id="piece-type-active"
            checked={active}
            onChange={(event) => {
              setActive(event.target.checked);
            }}
          />
        </CheckboxField>
      )}
    </FormDialog>
  );
}

export function RecalculateDialog({ onClose }: { onClose: () => void }) {
  const { conflict, submitting, run } = useSubmission(onClose);
  const text = labels.settings;

  return (
    <ConfirmDialog
      open
      onOpenChange={close(onClose)}
      title={text.recalculateTitle}
      effects={text.recalculateEffects}
      submitLabel={text.recalculateSubmit}
      submitting={submitting}
      conflict={conflict}
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => bankingApi.recalculate(), text.recalculateDone);
      }}
    >
      {null}
    </ConfirmDialog>
  );
}
