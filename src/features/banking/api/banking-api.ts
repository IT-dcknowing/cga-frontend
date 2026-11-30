import { withApiErrors } from '@/lib/api-errors';
import { toFormData } from '@/lib/form-data';
import { http } from '@/lib/http';
import { pageOf, SHOWN_BY_SCREEN, type ApiItem, type ApiPage, type ListPage } from '@/lib/query';

/*
 * Bancabilité (PRD M18, décision 0022), d'après les ressources du backend (`BankingDossierResource`,
 * `BankingPortfolioResource`, `BankingScoreResource`, `BankResource`, `BankingPieceTypeResource`,
 * `FinancingRequestResource`) :
 * - CGA : `/cga/banking` (portefeuille, banques, statut d'une demande), `/cga/members/{id}/banking/…` ;
 * - adhérent : `/member/banking` ;
 * - CNCGA : `/network/banking/…`, `/network/organizations/{id}/banking` (activation, RG-BNK-00).
 * Le score, l'état des pièces et du dossier sont toujours calculés par le serveur.
 */

export const COMPLIANCE_LEVELS = ['compliant', 'partial', 'non_compliant'] as const;
export const BANK_OPINIONS = ['favorable', 'reserved', 'unfavorable'] as const;
export const FINANCING_STATUSES = ['preparing', 'submitted', 'granted', 'rejected'] as const;
export const AGREEMENT_STATUSES = ['signed', 'negotiating', 'to_approach'] as const;
export const PIECE_CATEGORIES = [
  'legal',
  'membership',
  'accounting',
  'compliance',
  'financial',
  'banking',
] as const;
export const GRADES = ['A', 'B', 'C'] as const;

export type ComplianceLevel = (typeof COMPLIANCE_LEVELS)[number];
export type BankOpinion = (typeof BANK_OPINIONS)[number];
export type FinancingStatus = (typeof FINANCING_STATUSES)[number];
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

export type PieceType = {
  id: string;
  code: string;
  label: string;
  category: string;
  category_label: string;
  mandatory: boolean;
  validity_months: number | null;
  vintage_offset: number | null;
  automatic: boolean;
  active: boolean;
  sort_order: number;
};

export type PieceState = {
  type: PieceType;
  source: 'upload' | 'automatic';
  source_label: string;
  status: 'available' | 'missing' | 'expired';
  status_label: string;
  issued_on: string | null;
  fiscal_year: number | null;
  expires_at: string | null;
  file: { id: string; name: string; mime_type: string; url: string } | null;
};

export type ScoreSub = {
  key: string;
  label: string;
  weight: number;
  applicable: boolean;
  score: number | null;
  value: unknown;
};

export type ScoreCriterion = {
  key: string;
  label: string;
  weight: number;
  score: number;
  points: number;
  value: unknown;
  sub: ScoreSub[];
};

export type BankingScore = {
  id: string;
  score: number;
  grade: string;
  grade_label: string;
  compliance_level: ComplianceLevel;
  compliance_level_label: string;
  bank_opinion: BankOpinion | null;
  bank_opinion_label: string;
  computed_at: string;
  criteria: ScoreCriterion[];
  period: { from: string; to: string } | null;
  settings_version: number | null;
};

export type Consent = {
  id: string;
  method: 'online' | 'written';
  method_label: string;
  active: boolean;
  given_at: string;
  given_by: string | null;
  recorded_by: string;
  consent_text: string;
  proof: { id: string; name: string; url: string } | null;
  withdrawn_at: string | null;
};

export type FinancingRequest = {
  id: string;
  bank: { id: string; name: string };
  purpose: string;
  amount: number;
  requested_on: string;
  status: FinancingStatus;
  status_label: string;
  decision_reason: string | null;
  file_document_id: string | null;
};

export type Dossier = {
  member: { id: string; company_name: string; ncc: string };
  consent: Consent | null;
  consent_active: boolean;
  frozen: boolean;
  consent_text: string;
  dossier_status: 'complete' | 'incomplete' | 'expired' | null;
  dossier_status_label: string | null;
  pieces: PieceState[];
  score: BankingScore | null;
  scores: { id: string; score: number; grade: string; computed_at: string }[];
  requests: FinancingRequest[];
  can: Record<string, boolean>;
};

export type PortfolioRow = {
  member: { id: string; company_name: string; ncc: string };
  consent_active: boolean;
  score: number | null;
  grade: string | null;
  computed_at: string | null;
  pieces: { available: number; required: number };
  dossier_status: 'complete' | 'incomplete' | 'expired';
  dossier_status_label: string;
  open_requests: number;
};

export type PortfolioFilters = {
  page: number;
  perPage: number;
  search: string;
  grade: string;
  consent: string;
  sort: string;
};

export type Bank = {
  id: string;
  name: string;
  agreement_status: AgreementStatus;
  agreement_status_label: string;
  offers: string | null;
  active: boolean;
  scope: 'network' | 'local';
  can: { update: boolean };
};

export type BankInput = {
  name: string;
  agreement_status: AgreementStatus;
  offers: string | null;
  /** Modification seulement (le serveur refuse le champ à la création). */
  active?: boolean;
};

export type PieceTypeInput = {
  label: string;
  category: string;
  mandatory: boolean;
  validity_months: number | null;
  active?: boolean;
};

export type PieceUpload = { file: File; issued_on: string | null; fiscal_year: number | null };

export type RequestInput = {
  bank_id: string;
  purpose: string;
  amount: number;
  requested_on: string;
};

export type DocumentQueued = { id: string; type: string; status: string };

/** Espace des banques : partenaires locaux du centre, ou banques sous convention réseau. */
export type BankSpace = 'cga' | 'network';

function dossierPath(memberId: string, action = ''): string {
  return `/cga/members/${encodeURIComponent(memberId)}/banking${action}`;
}

function banksPath(space: BankSpace, id?: string): string {
  return `/${space}/banking/banks${id === undefined ? '' : `/${encodeURIComponent(id)}`}`;
}

async function item<T>(call: () => Promise<{ data: ApiItem<T> }>): Promise<T> {
  return withApiErrors(async () => (await call()).data.data);
}

export const bankingApi = {
  async portfolio(filters: PortfolioFilters): Promise<ListPage<PortfolioRow>> {
    const { data } = await http.get<ApiPage<PortfolioRow>>('/cga/banking', {
      params: {
        page: filters.page,
        per_page: filters.perPage,
        sort: filters.sort,
        'filter[search]': filters.search === '' ? undefined : filters.search,
        'filter[grade]': filters.grade === '' ? undefined : filters.grade,
        'filter[consent]': filters.consent === '' ? undefined : filters.consent,
      },
      skipErrorToast: SHOWN_BY_SCREEN,
    });

    return pageOf(data);
  },

  async dossier(memberId: string): Promise<Dossier> {
    const { data } = await http.get<ApiItem<Dossier>>(dossierPath(memberId));

    return data.data;
  },

  /** Accord écrit signé, déposé par le CGA (RG-BNK-01). */
  recordConsent: (memberId: string, proof: File) =>
    item<Consent>(() => http.post(dossierPath(memberId, '/consent'), toFormData({ proof }))),

  withdrawConsent: (memberId: string) =>
    item<Consent>(() => http.delete(dossierPath(memberId, '/consent'))),

  /** Renvoie le dossier à jour (état des pièces recalculé par le serveur). */
  uploadPiece: (memberId: string, pieceTypeId: string, upload: PieceUpload) =>
    item<Dossier>(() =>
      http.post(
        dossierPath(memberId, `/pieces/${encodeURIComponent(pieceTypeId)}`),
        toFormData({
          file: upload.file,
          issued_on: upload.issued_on ?? undefined,
          fiscal_year: upload.fiscal_year ?? undefined,
        }),
      ),
    ),

  computeScore: (
    memberId: string,
    input: { compliance_level: ComplianceLevel; bank_opinion: BankOpinion | null },
  ) => item<BankingScore>(() => http.post(dossierPath(memberId, '/score'), input)),

  /** Produit en file (202) : le document apparaît ensuite dans l'onglet Documents. */
  produceFile: (memberId: string, financingRequestId: string | null) =>
    item<DocumentQueued>(() =>
      http.post(dossierPath(memberId, '/file'), { financing_request_id: financingRequestId }),
    ),

  createRequest: (memberId: string, input: RequestInput) =>
    item<FinancingRequest>(() => http.post(dossierPath(memberId, '/requests'), input)),

  changeRequestStatus: (requestId: string, input: { status: FinancingStatus; reason: string }) =>
    item<FinancingRequest>(() =>
      http.put(`/cga/banking/requests/${encodeURIComponent(requestId)}/status`, input),
    ),

  async banks(space: BankSpace): Promise<Bank[]> {
    const { data } = await http.get<{ data: Bank[] }>(banksPath(space));

    return data.data;
  },

  createBank: (space: BankSpace, input: BankInput) =>
    item<Bank>(() => http.post(banksPath(space), input)),

  updateBank: (space: BankSpace, id: string, input: BankInput) =>
    item<Bank>(() => http.put(banksPath(space, id), input)),

  async pieceTypes(): Promise<PieceType[]> {
    const { data } = await http.get<{ data: PieceType[] }>('/network/banking/piece-types');

    return data.data;
  },

  createPieceType: (input: PieceTypeInput) =>
    item<PieceType>(() => http.post('/network/banking/piece-types', input)),

  updatePieceType: (id: string, input: PieceTypeInput) =>
    item<PieceType>(() =>
      http.put(`/network/banking/piece-types/${encodeURIComponent(id)}`, input),
    ),

  /** « Recalculer tous les scores » (RG-BNK-04) : nombre de dossiers mis en file. */
  recalculate: () =>
    item<{ queued: number }>(() => http.post('/network/banking/scores/recalculate')),

  async own(): Promise<Dossier> {
    const { data } = await http.get<ApiItem<Dossier>>('/member/banking', {
      skipErrorToast: SHOWN_BY_SCREEN,
    });

    return data.data;
  },

  giveConsent: () => item<Dossier>(() => http.post('/member/banking/consent', { accepted: true })),

  withdrawOwnConsent: () => item<Dossier>(() => http.delete('/member/banking/consent')),
};

export const bankingKeys = {
  all: ['banking'] as const,
  portfolio: (filters: PortfolioFilters) => ['banking', 'portfolio', filters] as const,
  portfolios: ['banking', 'portfolio'] as const,
  dossier: (memberId: string) => ['banking', 'dossier', memberId] as const,
  banks: (space: BankSpace) => ['banking', 'banks', space] as const,
  pieceTypes: ['banking', 'piece-types'] as const,
  own: ['banking', 'own'] as const,
};
