import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef, PaginationState, SortingState } from '@tanstack/react-table';
import { Landmark } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/shared/data-table';
import { EmptyState } from '@/components/shared/empty-state';
import { StatusBadge } from '@/components/shared/status-badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  bankingApi,
  bankingKeys,
  GRADES,
  type PortfolioRow,
} from '@/features/banking/api/banking-api';
import { BanksPanel } from '@/features/banking/components/banks-panel';
import { memberRoutes } from '@/features/members/lib/member';
import { config } from '@/lib/config';
import { formatNumber } from '@/lib/format';
import { fr } from '@/lib/i18n/fr';
import { oneOf } from '@/lib/list-params';
import { isScreenError, retryUnlessScreenError } from '@/lib/query';

/*
 * `/cga/bancabilite` (03-APPFLOW §4.4) : portefeuille bancaire du centre — adhérents qui ont donné leur
 * consentement, dernier score, note, pièces obligatoires disponibles, état du dossier, demandes en
 * cours ; recherche, filtres et tri limités à ceux du serveur. Onglet « Banques partenaires ». Le clic
 * sur une ligne ouvre l'onglet « Bancabilité » du dossier.
 */
const labels = fr.banking.portfolio;
const columnsText = labels.columns;
const TABS = ['portefeuille', 'banques'] as const;
const SORTABLE = ['company_name', 'score'];

const columns: ColumnDef<PortfolioRow>[] = [
  {
    id: 'company_name',
    header: columnsText.member,
    enableSorting: true,
    cell: ({ row }) => (
      <span className="grid">
        <span className="font-semibold">{row.original.member.company_name}</span>
        <span className="text-note text-muted">{row.original.member.ncc}</span>
      </span>
    ),
  },
  {
    id: 'score',
    header: columnsText.score,
    enableSorting: true,
    cell: ({ row }) =>
      row.original.score === null
        ? fr.table.none
        : fr.banking.score.value(String(row.original.score)),
  },
  {
    id: 'grade',
    header: columnsText.grade,
    enableSorting: false,
    cell: ({ row }) =>
      row.original.grade === null ? (
        fr.table.none
      ) : (
        <StatusBadge domain="grade" status={row.original.grade} />
      ),
  },
  {
    id: 'pieces',
    header: columnsText.pieces,
    enableSorting: false,
    cell: ({ row }) =>
      labels.pieces(
        formatNumber(row.original.pieces.available),
        formatNumber(row.original.pieces.required),
      ),
  },
  {
    id: 'status',
    header: columnsText.status,
    enableSorting: false,
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-1.5">
        <StatusBadge domain="bankingDossier" status={row.original.dossier_status} />
        {row.original.consent_active ? null : (
          <span className="text-note font-semibold text-danger">{labels.frozen}</span>
        )}
      </span>
    ),
  },
  {
    id: 'requests',
    header: columnsText.requests,
    enableSorting: false,
    cell: ({ row }) => formatNumber(row.original.open_requests),
  },
];

function Portfolio() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [grade, setGrade] = useState('');
  const [consent, setConsent] = useState('');
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: config.pageSize,
  });
  const [sorting, setSorting] = useState<SortingState>([]);
  const sorted = sorting.at(0);
  const sort =
    sorted !== undefined && SORTABLE.includes(sorted.id)
      ? `${sorted.desc ? '-' : ''}${sorted.id}`
      : 'company_name';
  const filters = {
    page: pagination.pageIndex + 1,
    perPage: pagination.pageSize,
    search: search.trim(),
    grade,
    consent,
    sort,
  };
  const query = useQuery({
    queryKey: bankingKeys.portfolio(filters),
    queryFn: () => bankingApi.portfolio(filters),
    placeholderData: keepPreviousData,
    throwOnError: isScreenError,
    retry: retryUnlessScreenError,
  });
  const resetPage = () => {
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  };

  return (
    <Card>
      <CardContent className="grid gap-3 md:grid-cols-3">
        <FormField id="banking-search" label={labels.search}>
          <Input
            id="banking-search"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              resetPage();
            }}
          />
        </FormField>
        <FormField id="banking-grade" label={labels.grade}>
          <Select
            id="banking-grade"
            value={grade}
            onChange={(event) => {
              setGrade(event.target.value);
              resetPage();
            }}
          >
            <option value="">{labels.allGrades}</option>
            {GRADES.map((value) => (
              <option key={value} value={value}>
                {fr.status.grade[value]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField id="banking-consent" label={labels.consent}>
          <Select
            id="banking-consent"
            value={consent}
            onChange={(event) => {
              setConsent(event.target.value);
              resetPage();
            }}
          >
            <option value="">{labels.allConsents}</option>
            <option value="active">{labels.consentActive}</option>
            <option value="withdrawn">{labels.consentWithdrawn}</option>
          </Select>
        </FormField>
      </CardContent>
      {query.isError ? (
        <CardContent>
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
        </CardContent>
      ) : (
        <CardContent flush>
          <DataTable
            caption={labels.caption}
            columns={columns}
            data={query.data?.items ?? []}
            rowCount={query.data?.total ?? 0}
            pagination={pagination}
            onPaginationChange={setPagination}
            sorting={sorting}
            onSortingChange={(updater) => {
              setSorting(updater);
              resetPage();
            }}
            isLoading={query.isPending}
            getRowId={(row) => row.member.id}
            onRowClick={(row) => {
              void navigate(memberRoutes.detailTab(row.member.id, 'bancabilite'));
            }}
            empty={<EmptyState icon={Landmark}>{labels.empty}</EmptyState>}
          />
        </CardContent>
      )}
    </Card>
  );
}

export function CgaBankingPage() {
  const [params, setParams] = useSearchParams();
  const tab = oneOf(TABS, params.get('onglet')) ?? 'portefeuille';

  return (
    <>
      <PageHeader title={fr.nav.bankability} />
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setParams({ onglet: value }, { replace: true });
        }}
      >
        <TabsList>
          {TABS.map((key) => (
            <TabsTrigger key={key} value={key}>
              {labels.tabs[key]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="portefeuille">
          <Portfolio />
        </TabsContent>
        <TabsContent value="banques">
          <BanksPanel space="cga" />
        </TabsContent>
      </Tabs>
    </>
  );
}
