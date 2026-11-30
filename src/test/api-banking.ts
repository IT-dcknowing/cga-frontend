import type {
  Bank,
  BankingScore,
  Consent,
  Dossier,
  FinancingRequest,
  PieceState,
  PieceType,
  PortfolioRow,
} from '@/features/banking/api/banking-api';
import { conflict, forbidden, invalid, notFound, ok, type ApiReply } from './api-replies';
import type { ApiAccount } from './api-server';

/*
 * Bancabilité simulée (étape 10.2, décision 0022), d'après les contrôleurs `BankingPortfolioController`,
 * `BankingDossierController`, `BankController`, `NetworkBankingController`, `MemberBankingController`,
 * leurs FormRequests et leurs ressources : module invisible (404) dans un CGA où il n'est pas activé,
 * `banking.manage` pour le CGA, `member.banking.view` / `member.banking.consent` pour l'adhérent,
 * `network_settings.manage` pour le CNCGA ; dossier gelé sans consentement en cours (409).
 */
type Context = {
  allows: (permission: string) => boolean;
  organizationId: string | null;
  memberId: string | null;
  /** Module activé pour l'organisation de l'espace actif (`banking_enabled`). */
  bankingEnabled: boolean;
  /** Espace actif d'un CGA (agents et adhérents). */
  inCga: boolean;
};

type StoredDossier = {
  member: Dossier['member'];
  organizationId: string;
  consents: Consent[];
  uploads: Record<string, PieceState>;
  scores: BankingScore[];
  requests: FinancingRequest[];
};

export const CONSENT_TEXT =
  'J’autorise mon Centre de gestion agréé (CGA) à constituer mon dossier bancaire et à le remettre aux seules banques que je choisis avec lui. Je peux retirer mon accord à tout moment.';

const STATUS_LABELS: Record<string, string> = {
  available: 'Disponible',
  missing: 'Manquante',
  expired: 'Expirée',
  complete: 'Complet',
  incomplete: 'Incomplet',
  preparing: 'En préparation',
  submitted: 'Déposée',
  granted: 'Accordée',
  rejected: 'Rejetée',
  signed: 'Convention signée',
  negotiating: 'En négociation',
  to_approach: 'À approcher',
};

const CATEGORY_LABELS: Record<string, string> = {
  legal: 'Identité juridique',
  membership: 'Adhésion',
  accounting: 'Comptable',
  compliance: 'Conformité',
  financial: 'Financier',
  banking: 'Bancaire',
};

function pieceType(id: string, label: string, extra: Partial<PieceType> = {}): PieceType {
  return {
    id,
    code: id,
    label,
    category: 'legal',
    category_label: CATEGORY_LABELS.legal,
    mandatory: true,
    validity_months: null,
    vintage_offset: null,
    automatic: false,
    active: true,
    sort_order: 10,
    ...extra,
  };
}

/** Paramétrage réduit : quatre pièces, dont une à validité, une par millésime et une automatique. */
export function demoPieceTypes(): PieceType[] {
  return [
    pieceType('rccm_statutes', 'RCCM et statuts', { sort_order: 10 }),
    pieceType('tax_regularity', 'Attestation de régularité fiscale', {
      category: 'compliance',
      category_label: CATEGORY_LABELS.compliance,
      validity_months: 3,
      sort_order: 20,
    }),
    pieceType('financial_statements_n1', 'États financiers N-1 visés', {
      category: 'accounting',
      category_label: CATEGORY_LABELS.accounting,
      vintage_offset: 1,
      sort_order: 30,
    }),
    pieceType('compliance_sheet', 'Fiche de conformité (niveau déclaré par le CGA)', {
      category: 'compliance',
      category_label: CATEGORY_LABELS.compliance,
      automatic: true,
      sort_order: 40,
    }),
  ];
}

export function demoScore(overrides: Partial<BankingScore> = {}): BankingScore {
  return {
    id: '01score00000000000000000001',
    score: 74,
    grade: 'B',
    grade_label: 'B',
    compliance_level: 'partial',
    compliance_level_label: 'Partiellement conforme',
    bank_opinion: 'favorable',
    bank_opinion_label: 'Favorable',
    computed_at: '2026-11-20T09:00:00Z',
    criteria: [
      {
        key: 'solvency',
        label: 'Solvabilité / poids économique',
        weight: 60,
        score: 75,
        points: 45,
        value: null,
        sub: [
          {
            key: 'revenue_band',
            label: 'Niveau de chiffre d’affaires',
            weight: 50,
            applicable: true,
            score: 75,
            value: null,
          },
          {
            key: 'tax_recovery',
            label: 'Recouvrement des impôts dus sur 12 mois',
            weight: 50,
            applicable: false,
            score: null,
            value: null,
          },
        ],
      },
      {
        key: 'bank_opinion',
        label: 'Avis bancaire',
        weight: 10,
        score: 100,
        points: 10,
        value: 'favorable',
        sub: [],
      },
    ],
    period: { from: '2025-11-20', to: '2026-11-20' },
    settings_version: 3,
    ...overrides,
  };
}

export function demoConsent(overrides: Partial<Consent> = {}): Consent {
  return {
    id: '01consent0000000000000001',
    method: 'written',
    method_label: 'Accord écrit déposé par le CGA',
    active: true,
    given_at: '2026-11-01T09:00:00Z',
    given_by: null,
    recorded_by: 'Koffi Gérant',
    consent_text: CONSENT_TEXT,
    proof: { id: '01file0001', name: 'accord-signe.pdf', url: 'https://api.test/files/01file0001' },
    withdrawn_at: null,
    ...overrides,
  };
}

export function demoBanks(organizationId: string): (Bank & { organizationId: string | null })[] {
  return [
    {
      id: '01bank000000000000000000001',
      name: 'Banque Réseau',
      agreement_status: 'signed',
      agreement_status_label: STATUS_LABELS.signed,
      offers: 'Ligne PME',
      active: true,
      scope: 'network',
      can: { update: false },
      organizationId: null,
    },
    {
      id: '01bank000000000000000000002',
      name: 'Banque Locale',
      agreement_status: 'negotiating',
      agreement_status_label: STATUS_LABELS.negotiating,
      offers: null,
      active: true,
      scope: 'local',
      can: { update: true },
      organizationId,
    },
  ];
}

function field(body: unknown, name: string): unknown {
  if (body instanceof FormData) {
    return body.get(name);
  }

  return typeof body === 'object' && body !== null
    ? (body as Record<string, unknown>)[name]
    : undefined;
}

export function createBankingBackend({
  dossiers = [] as StoredDossier[],
  pieceTypes = demoPieceTypes(),
  banks = [] as (Bank & { organizationId: string | null })[],
}: {
  dossiers?: StoredDossier[];
  pieceTypes?: PieceType[];
  banks?: (Bank & { organizationId: string | null })[];
} = {}) {
  let sequence = 0;
  let recalculations = 0;

  function next(prefix: string): string {
    sequence += 1;

    return `${prefix}${String(sequence).padStart(26 - prefix.length, '0')}`;
  }

  function activeConsent(dossier: StoredDossier): Consent | null {
    return dossier.consents.find((consent) => consent.active) ?? null;
  }

  function pieces(dossier: StoredDossier): PieceState[] {
    return pieceTypes
      .filter((type) => type.active)
      .map((type) => {
        if (type.automatic) {
          const declared = dossier.scores.length > 0;

          return {
            type,
            source: 'automatic',
            source_label: 'Automatique',
            status: declared ? 'available' : 'missing',
            status_label: STATUS_LABELS[declared ? 'available' : 'missing'],
            issued_on: null,
            fiscal_year: null,
            expires_at: null,
            file: null,
          } satisfies PieceState;
        }

        return (
          dossier.uploads[type.id] ?? {
            type,
            source: 'upload',
            source_label: 'Déposée',
            status: 'missing',
            status_label: STATUS_LABELS.missing,
            issued_on: null,
            fiscal_year: null,
            expires_at: null,
            file: null,
          }
        );
      });
  }

  function dossierStatus(states: PieceState[]): 'complete' | 'incomplete' | 'expired' {
    const mandatory = states.filter((state) => state.type.mandatory);

    if (mandatory.some((state) => state.status === 'missing')) {
      return 'incomplete';
    }

    return mandatory.some((state) => state.status === 'expired') ? 'expired' : 'complete';
  }

  /** `BankingDossierResource`. */
  function resource(dossier: StoredDossier, memberView: boolean, canConsent: boolean): Dossier {
    const consent = dossier.consents.at(-1) ?? null;
    const active = consent?.active === true;
    const readable = memberView ? active : consent !== null;
    const states = readable ? pieces(dossier) : [];
    const status = readable ? dossierStatus(states) : null;
    const score = readable ? (dossier.scores.at(-1) ?? null) : null;

    return {
      member: dossier.member,
      consent: consent === null || (memberView && !active) ? null : consent,
      consent_active: active,
      frozen: consent !== null && !active,
      consent_text: CONSENT_TEXT,
      dossier_status: status,
      dossier_status_label: status === null ? null : STATUS_LABELS[status],
      pieces: memberView ? states.map((state) => ({ ...state, file: null })) : states,
      score,
      scores: readable
        ? [...dossier.scores].reverse().map(({ id, score: value, grade, computed_at }) => ({
            id,
            score: value,
            grade,
            computed_at,
          }))
        : [],
      requests: readable ? [...dossier.requests].reverse() : [],
      can: memberView
        ? { give_consent: canConsent && !active, withdraw_consent: canConsent && active }
        : {
            record_consent: !active,
            withdraw_consent: active,
            upload: active,
            compute: active,
            produce_file: active && score !== null,
            create_request: active,
          },
    };
  }

  function find(memberId: string, context: Context): StoredDossier | null {
    return (
      dossiers.find(
        (dossier) =>
          dossier.member.id === memberId && dossier.organizationId === context.organizationId,
      ) ?? null
    );
  }

  function visibleBanks(context: Context, network: boolean) {
    return banks
      .filter((bank) =>
        network
          ? bank.organizationId === null
          : bank.organizationId === null || bank.organizationId === context.organizationId,
      )
      .map(({ organizationId, ...bank }) => ({
        ...bank,
        can: {
          update: network
            ? organizationId === null && context.allows('network_settings.manage')
            : organizationId !== null && context.allows('banking.manage'),
        },
      }));
  }

  function portfolio(params: URLSearchParams, context: Context): ApiReply {
    const search = (params.get('filter[search]') ?? '').toLowerCase();
    const grade = params.get('filter[grade]');
    const consent = params.get('filter[consent]');
    const rows: PortfolioRow[] = dossiers
      .filter(
        (dossier) =>
          dossier.organizationId === context.organizationId && dossier.consents.length > 0,
      )
      .map((dossier) => {
        const states = pieces(dossier);
        const mandatory = states.filter((state) => state.type.mandatory);
        const score = dossier.scores.at(-1) ?? null;
        const status = dossierStatus(states);

        return {
          member: dossier.member,
          consent_active: activeConsent(dossier) !== null,
          score: score?.score ?? null,
          grade: score?.grade ?? null,
          computed_at: score?.computed_at ?? null,
          pieces: {
            available: mandatory.filter((state) => state.status === 'available').length,
            required: mandatory.length,
          },
          dossier_status: status,
          dossier_status_label: STATUS_LABELS[status],
          open_requests: dossier.requests.filter((request) =>
            ['preparing', 'submitted'].includes(request.status),
          ).length,
        };
      })
      .filter(
        (row) =>
          search === '' ||
          `${row.member.company_name} ${row.member.ncc}`.toLowerCase().includes(search),
      )
      .filter((row) => grade === null || row.grade === grade)
      .filter((row) => consent === null || (consent === 'active') === row.consent_active)
      .sort((left, right) => left.member.company_name.localeCompare(right.member.company_name));

    return {
      status: 200,
      data: {
        data: rows,
        meta: { current_page: 1, per_page: 25, total: rows.length, last_page: 1 },
      },
    };
  }

  function dossierRoute(
    method: string,
    memberId: string,
    action: string,
    body: unknown,
    context: Context,
  ): ApiReply {
    if (!context.allows('banking.manage') || context.memberId !== null) {
      return forbidden;
    }
    const dossier = find(memberId, context);

    if (dossier === null) {
      return notFound;
    }
    const active = activeConsent(dossier);

    if (method === 'GET' && action === '') {
      return ok(resource(dossier, false, false));
    }
    if (method === 'GET' && action === '/requests') {
      return ok([...dossier.requests].reverse());
    }
    if (method === 'POST' && action === '/consent') {
      const proof = field(body, 'proof');

      if (!(proof instanceof File)) {
        return invalid({ proof: 'Le champ proof est obligatoire.' });
      }
      if (active !== null) {
        return conflict(
          'banking_consent_exists',
          'Un consentement est déjà en cours pour ce dossier.',
        );
      }
      const consent = demoConsent({
        id: next('01consent'),
        given_at: '2026-11-28T10:00:00Z',
        proof: { id: next('01file'), name: proof.name, url: 'https://api.test/files/proof' },
      });
      dossier.consents.push(consent);

      return { status: 201, data: { data: consent } };
    }
    if (method === 'DELETE' && action === '/consent') {
      if (active === null) {
        return conflict('banking_consent_missing', 'Aucun consentement en cours à retirer.');
      }
      active.active = false;
      active.withdrawn_at = '2026-11-28T10:00:00Z';

      return ok(active);
    }

    // Constitution du dossier : consentement en cours exigé (RG-BNK-01).
    const frozen = conflict(
      'banking_consent_required',
      'Le consentement de l’adhérent est requis : sans accord en cours, le dossier bancaire est gelé.',
    );
    const piece = /^\/pieces\/([^/]+)$/.exec(action);

    if (method === 'POST' && piece !== null) {
      const type = pieceTypes.find((candidate) => candidate.id === piece[1]);

      if (type === undefined) {
        return notFound;
      }
      const file = field(body, 'file');
      const issuedOn = field(body, 'issued_on');
      const fiscalYear = field(body, 'fiscal_year');
      const errors: Record<string, string> = {};

      if (!(file instanceof File)) {
        errors.file = 'Le champ file est obligatoire.';
      }
      if (type.validity_months !== null && (typeof issuedOn !== 'string' || issuedOn === '')) {
        errors.issued_on = 'Le champ issued on est obligatoire.';
      }
      if (type.vintage_offset !== null && (typeof fiscalYear !== 'string' || fiscalYear === '')) {
        errors.fiscal_year = 'Le champ fiscal year est obligatoire.';
      }
      if (Object.keys(errors).length > 0) {
        return invalid(errors);
      }
      if (active === null) {
        return frozen;
      }
      if (type.automatic) {
        return conflict(
          'banking_piece_automatic',
          'Cette pièce est établie par la plateforme : elle ne se dépose pas.',
        );
      }
      dossier.uploads[type.id] = {
        type,
        source: 'upload',
        source_label: 'Déposée',
        status: 'available',
        status_label: STATUS_LABELS.available,
        issued_on: typeof issuedOn === 'string' && issuedOn !== '' ? issuedOn : null,
        fiscal_year:
          typeof fiscalYear === 'string' && fiscalYear !== '' ? Number(fiscalYear) : null,
        expires_at: type.validity_months === null ? null : '2027-02-28',
        file: {
          id: next('01file'),
          name: (file as File).name,
          mime_type: 'application/pdf',
          url: 'https://api.test/files/piece',
        },
      };

      return { status: 201, data: { data: resource(dossier, false, false) } };
    }
    if (method === 'POST' && action === '/score') {
      const level = field(body, 'compliance_level');

      if (typeof level !== 'string' || !['compliant', 'partial', 'non_compliant'].includes(level)) {
        return invalid({ compliance_level: 'Le champ compliance level est obligatoire.' });
      }
      if (active === null) {
        return frozen;
      }
      const opinion = field(body, 'bank_opinion');
      const score = demoScore({
        id: next('01score'),
        score: level === 'compliant' ? 82 : 61,
        grade: 'B',
        compliance_level: level as BankingScore['compliance_level'],
        bank_opinion:
          typeof opinion === 'string' ? (opinion as BankingScore['bank_opinion']) : null,
        bank_opinion_label: typeof opinion === 'string' ? opinion : 'Sans avis',
        computed_at: '2026-11-28T10:00:00Z',
      });
      dossier.scores.push(score);

      return { status: 201, data: { data: score } };
    }
    if (method === 'POST' && action === '/file') {
      if (active === null) {
        return frozen;
      }
      if (dossier.scores.length === 0) {
        return conflict('banking_score_required', 'Calculez d’abord le score de bancabilité.');
      }

      return {
        status: 202,
        data: { data: { id: next('01doc'), type: 'banking_file', status: 'generating' } },
      };
    }
    if (method === 'POST' && action === '/requests') {
      const bankId = field(body, 'bank_id');
      const purpose = field(body, 'purpose');
      const amount = field(body, 'amount');
      const bank = visibleBanks(context, false).find((candidate) => candidate.id === bankId);
      const errors: Record<string, string> = {};

      if (bank === undefined) {
        errors.bank_id = 'Le champ bank id sélectionné est invalide.';
      }
      if (typeof purpose !== 'string' || purpose.trim() === '') {
        errors.purpose = 'Le champ purpose est obligatoire.';
      }
      if (typeof amount !== 'number' || amount < 1) {
        errors.amount = 'Le champ amount doit être au moins 1.';
      }
      if (Object.keys(errors).length > 0 || bank === undefined) {
        return invalid(errors);
      }
      if (active === null) {
        return frozen;
      }
      const request: FinancingRequest = {
        id: next('01req'),
        bank: { id: bank.id, name: bank.name },
        purpose: String(purpose),
        amount: Number(amount),
        requested_on: String(field(body, 'requested_on')),
        status: 'preparing',
        status_label: STATUS_LABELS.preparing,
        decision_reason: null,
        file_document_id: null,
      };
      dossier.requests.push(request);

      return { status: 201, data: { data: request } };
    }

    return notFound;
  }

  function changeStatus(requestId: string, body: unknown, context: Context): ApiReply {
    const dossier = dossiers.find(
      (candidate) =>
        candidate.organizationId === context.organizationId &&
        candidate.requests.some((request) => request.id === requestId),
    );

    if (dossier === undefined) {
      return notFound;
    }
    if (!context.allows('banking.manage')) {
      return forbidden;
    }
    const status = field(body, 'status');
    const reason = field(body, 'reason');

    if (typeof reason !== 'string' || reason.trim() === '') {
      return invalid({ reason: 'Le champ reason est obligatoire.' });
    }
    if (activeConsent(dossier) === null) {
      return conflict('banking_consent_required', 'Le consentement de l’adhérent est requis.');
    }
    const request = dossier.requests.find(
      (candidate) => candidate.id === requestId,
    ) as FinancingRequest;

    if (request.status === status) {
      return conflict('financing_status_unchanged', 'La demande a déjà ce statut.');
    }
    request.status = status as FinancingRequest['status'];
    request.status_label = STATUS_LABELS[String(status)];
    request.decision_reason = reason.trim();

    return ok(request);
  }

  function saveBank(
    network: boolean,
    id: string | null,
    body: unknown,
    context: Context,
  ): ApiReply {
    const allowed = network
      ? context.allows('network_settings.manage')
      : context.allows('banking.manage');
    const existing = id === null ? undefined : banks.find((bank) => bank.id === id);

    if (
      id !== null &&
      (existing === undefined || !visibleBanks(context, network).some((bank) => bank.id === id))
    ) {
      return notFound;
    }
    if (!allowed || (existing !== undefined && (existing.organizationId === null) !== network)) {
      return forbidden;
    }
    const name = field(body, 'name');
    const status = field(body, 'agreement_status');

    if (typeof name !== 'string' || name.trim() === '') {
      return invalid({ name: 'Le champ name est obligatoire.' });
    }
    const values = {
      name: name.trim(),
      agreement_status: status as Bank['agreement_status'],
      agreement_status_label: STATUS_LABELS[String(status)],
      offers: (field(body, 'offers') as string | null) ?? null,
    };
    if (existing !== undefined) {
      Object.assign(existing, values, { active: field(body, 'active') !== false });

      return ok({ ...existing, organizationId: undefined, can: { update: true } });
    }
    const created = {
      id: next('01bank'),
      ...values,
      active: true,
      scope: network ? ('network' as const) : ('local' as const),
      can: { update: true },
      organizationId: network ? null : context.organizationId,
    };
    banks.push(created);

    return { status: 201, data: { data: { ...created, organizationId: undefined } } };
  }

  function savePieceType(id: string | null, body: unknown): ApiReply {
    const label = field(body, 'label');

    if (typeof label !== 'string' || label.trim() === '') {
      return invalid({ label: 'Le champ label est obligatoire.' });
    }
    const values = {
      label: label.trim(),
      category: String(field(body, 'category')),
      category_label: CATEGORY_LABELS[String(field(body, 'category'))],
      mandatory: field(body, 'mandatory') === true,
      validity_months: (field(body, 'validity_months') as number | null) ?? null,
    };
    if (id !== null) {
      const existing = pieceTypes.find((type) => type.id === id);

      if (existing === undefined) {
        return notFound;
      }
      Object.assign(existing, values, { active: field(body, 'active') !== false });

      return ok(existing);
    }
    const created = pieceType(next('01ptype'), values.label, { ...values, sort_order: 100 });
    pieceTypes.push(created);

    return { status: 201, data: { data: created } };
  }

  function route(
    method: string,
    path: string,
    body: unknown,
    params: URLSearchParams,
    context: Context,
  ): ApiReply | undefined {
    if (path.startsWith('/network/banking')) {
      if (!context.allows('network_settings.manage')) {
        return forbidden;
      }
      if (path === '/network/banking/banks') {
        return method === 'GET'
          ? ok(visibleBanks(context, true))
          : saveBank(true, null, body, context);
      }
      const bank = /^\/network\/banking\/banks\/([^/]+)$/.exec(path);
      if (bank !== null) {
        return saveBank(true, bank[1], body, context);
      }
      if (path === '/network/banking/piece-types') {
        return method === 'GET' ? ok(pieceTypes) : savePieceType(null, body);
      }
      const type = /^\/network\/banking\/piece-types\/([^/]+)$/.exec(path);
      if (type !== null) {
        return savePieceType(type[1], body);
      }
      if (method === 'POST' && path === '/network/banking/scores/recalculate') {
        recalculations += 1;

        return {
          status: 202,
          data: {
            data: {
              queued: dossiers.filter(
                (dossier) => activeConsent(dossier) !== null && dossier.scores.length > 0,
              ).length,
            },
          },
        };
      }

      return notFound;
    }

    const cgaRoute = path === '/cga/banking' || path.startsWith('/cga/banking/');
    const dossierMatch = /^\/cga\/members\/([^/]+)\/banking(.*)$/.exec(path);
    const memberRoute = path === '/member/banking' || path === '/member/banking/consent';

    if (!cgaRoute && dossierMatch === null && !memberRoute) {
      return undefined;
    }
    // RG-BNK-00 : module invisible dans un CGA où il n'est pas activé.
    if (context.inCga && !context.bankingEnabled) {
      return notFound;
    }

    if (memberRoute) {
      const dossier = dossiers.find((candidate) => candidate.member.id === context.memberId);

      if (
        context.memberId === null ||
        !context.allows('member.banking.view') ||
        dossier === undefined
      ) {
        return forbidden;
      }
      const canConsent = context.allows('member.banking.consent');

      if (method === 'GET') {
        return ok(resource(dossier, true, canConsent));
      }
      if (!canConsent) {
        return forbidden;
      }
      const active = activeConsent(dossier);

      if (method === 'POST') {
        if (field(body, 'accepted') !== true) {
          return invalid({ accepted: 'Le champ accepted doit être accepté.' });
        }
        if (active !== null) {
          return conflict(
            'banking_consent_exists',
            'Un consentement est déjà en cours pour ce dossier.',
          );
        }
        dossier.consents.push(
          demoConsent({
            id: next('01consent'),
            method: 'online',
            method_label: 'En ligne par l’adhérent',
            proof: null,
            given_at: '2026-11-28T10:00:00Z',
          }),
        );

        return { status: 201, data: { data: resource(dossier, true, true) } };
      }
      if (active === null) {
        return conflict('banking_consent_missing', 'Aucun consentement en cours à retirer.');
      }
      active.active = false;
      active.withdrawn_at = '2026-11-28T10:00:00Z';

      return ok(resource(dossier, true, true));
    }

    if (dossierMatch !== null) {
      return dossierRoute(
        method,
        decodeURIComponent(dossierMatch[1]),
        dossierMatch[2],
        body,
        context,
      );
    }

    if (!context.allows('banking.manage') || context.memberId !== null) {
      return forbidden;
    }
    if (method === 'GET' && path === '/cga/banking') {
      return portfolio(params, context);
    }
    if (path === '/cga/banking/banks') {
      return method === 'GET'
        ? ok(visibleBanks(context, false))
        : saveBank(false, null, body, context);
    }
    const bank = /^\/cga\/banking\/banks\/([^/]+)$/.exec(path);
    if (bank !== null) {
      return saveBank(false, bank[1], body, context);
    }
    const status = /^\/cga\/banking\/requests\/([^/]+)\/status$/.exec(path);
    if (method === 'PUT' && status !== null) {
      return changeStatus(status[1], body, context);
    }

    return notFound;
  }

  return {
    route,
    dossiers: () => dossiers,
    banks: () => banks,
    pieceTypes: () => pieceTypes,
    recalculations: () => recalculations,
  };
}

/** Dossier bancaire d'un adhérent du centre, pour un test. */
export function bankingDossier(
  member: Dossier['member'],
  organizationId: string,
  overrides: Partial<StoredDossier> = {},
): StoredDossier {
  return {
    member,
    organizationId,
    consents: [],
    uploads: {},
    scores: [],
    requests: [],
    ...overrides,
  };
}

/** Comptes de démonstration dont les CGA ont activé la bancabilité (RG-BNK-00). */
export function withBankingEnabled(
  accounts: Record<string, ApiAccount>,
): Record<string, ApiAccount> {
  return Object.fromEntries(
    Object.entries(accounts).map(([phone, account]) => [
      phone,
      {
        ...account,
        memberships: account.memberships.map((membership) =>
          membership.organization.type === 'cga'
            ? { ...membership, organization: { ...membership.organization, banking_enabled: true } }
            : membership,
        ),
      },
    ]),
  );
}
