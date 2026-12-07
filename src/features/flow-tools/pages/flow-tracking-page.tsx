import type { ColumnDef } from '@tanstack/react-table';
import { Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/shared/data-table';
import { EmptyState } from '@/components/shared/empty-state';
import { StatusBadge } from '@/components/shared/status-badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/session/auth-context';
import { fetchFlowLink } from '@/features/flow-tools/api/flow-tools-api';
import {
  FLOW_APPS,
  flowIdOf,
  openLinkInNewTab,
  type FlowApp,
} from '@/features/flow-tools/lib/flow-apps';
import type { Member, MemberFilters } from '@/features/members/api/members-api';
import { useMembers } from '@/features/members/api/queries';
import { PortfolioBadge } from '@/features/members/components/portfolio-badge';
import { memberNumber, memberRoutes } from '@/features/members/lib/member';
import { httpStatusOf } from '@/lib/api-errors';
import { wasNotified } from '@/lib/http-error-toast';
import { fr } from '@/lib/i18n/fr';
import {
  pageParam,
  textParam,
  useSearchInput,
  useTableParams,
  withFilter,
} from '@/lib/list-params';
import { permissionCodes } from '@/lib/reference/permissions';

/*
 * `/cga/suivi-adherents` : les adhérents actifs du centre et, par dossier, un bouton d'action
 * « Accéder » vers Sell Flow, Compta Flow et RH Flow (maquette v4.1, décision 0025). Il demande au
 * serveur le lien d'accès du dossier dans l'application (`GET /flow/{app}/{flowId}/link`, avec
 * `rhflow_id`, `sellflow_id` ou `comptaflow_id`) et l'ouvre dans un nouvel onglet. Sans identifiant
 * pour l'application, le bouton est grisé ; Legal Flow, pas encore relié, aussi. Liste, recherche et
 * pagination par le serveur (`/cga/members`) : tous les portefeuilles visibles, le Cabinet seulement
 * avec son droit (RG-PTF-02).
 */
const labels = fr.flowTools;

const PARAM = { search: 'recherche', page: 'page' };

/**
 * « Accéder » : lien d'accès demandé au serveur, ouvert dans un nouvel onglet. Le bouton attend la
 * réponse avant un nouveau clic. Un 403 ou une coupure réseau sont déjà annoncés par le client de
 * l'API, une session expirée par le retour à la connexion ; le reste l'est ici, avec l'application.
 */
function FlowAppAccess({ member, app }: { member: Member; app: FlowApp }) {
  const [opening, setOpening] = useState(false);
  const appName = labels.apps[app];
  const label = labels.openLabel(appName, member.company_name);
  const flowId = flowIdOf(member, app);

  if (flowId === null) {
    return <DisabledAccess label={label} reason={labels.noAccount(appName)} />;
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={label}
      aria-busy={opening}
      disabled={opening}
      onClick={() => {
        setOpening(true);
        void openLinkInNewTab(() => fetchFlowLink(app, flowId))
          .catch((error: unknown) => {
            if (!wasNotified(error) && httpStatusOf(error) !== 401) {
              toast.error(labels.linkError(appName));
            }
          })
          .finally(() => {
            setOpening(false);
          });
      }}
    >
      {labels.open}
    </Button>
  );
}

/**
 * Bouton grisé (Legal Flow, pas encore relié, ou dossier sans compte dans l'application), avec son
 * explication au survol : un bouton désactivé ne reçoit pas le pointeur.
 */
function DisabledAccess({ label, reason }: { label: string; reason: string }) {
  return (
    <span title={reason} className="inline-flex">
      <Button
        variant="secondary"
        size="sm"
        disabled
        className="bg-neutral-soft text-muted"
        aria-label={label}
      >
        {labels.open}
      </Button>
    </span>
  );
}

function columnsFor(withPortfolio: boolean): ColumnDef<Member>[] {
  return [
    {
      id: 'membership_number',
      header: labels.columns.number,
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono font-bold">{memberNumber(row.original) ?? fr.table.none}</span>
          {withPortfolio ? <PortfolioBadge portfolio={row.original.portfolio} /> : null}
        </span>
      ),
    },
    {
      id: 'company_name',
      header: labels.columns.companyName,
      cell: ({ row }) => (
        <Link
          to={memberRoutes.detail(row.original.id)}
          className="font-semibold text-ink hover:underline"
        >
          {row.original.company_name}
        </Link>
      ),
    },
    {
      id: 'regime',
      header: labels.columns.regime,
      cell: ({ row }) => <StatusBadge domain="regime" status={row.original.regime} />,
    },
    ...FLOW_APPS.map((app): ColumnDef<Member> => ({
      id: app,
      header: labels.apps[app],
      cell: ({ row }) => <FlowAppAccess member={row.original} app={app} />,
    })),
    {
      id: 'legalflow',
      header: labels.apps.legalflow,
      cell: ({ row }) => (
        <DisabledAccess
          label={labels.openLabel(labels.apps.legalflow, row.original.company_name)}
          reason={labels.legalPending}
        />
      ),
    },
  ];
}

export function FlowTrackingPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  // Sans le droit du Cabinet, le serveur n'ouvre que le portefeuille CGA (RG-PTF-02).
  const seesCabinet = can(permissionCodes.cga.cabinet);
  const filters: MemberFilters = {
    portfolio: seesCabinet ? 'all' : 'cga',
    statuses: ['active'],
    search: textParam(params, PARAM.search) ?? '',
    regime: null,
    taxOfficeId: null,
    referrerId: null,
    sort: 'company_name',
    page: pageParam(params, PARAM.page),
  };
  const [search, setSearch] = useSearchInput(filters.search, setParams, PARAM.search);
  const query = useMembers(filters);
  const columns = useMemo(() => columnsFor(seesCabinet), [seesCabinet]);
  const table = useTableParams({
    page: filters.page,
    pageSize: query.data?.perPage,
    sort: null,
    setFilter: (name, value) => {
      setParams((current) => withFilter(current, name, value));
    },
  });

  const body =
    query.isError && query.data === undefined ? (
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
          pagination={table.pagination}
          onPaginationChange={table.onPaginationChange}
          isLoading={query.isPending}
          getRowId={(member) => member.id}
          empty={
            filters.search !== '' ? (
              labels.noMatch
            ) : (
              <EmptyState icon={Users}>{labels.empty}</EmptyState>
            )
          }
        />
      </CardContent>
    );

  return (
    <>
      <PageHeader title={fr.nav.flowTools} />

      <Card>
        <CardHeader>
          <CardTitle>{labels.cardTitle}</CardTitle>
        </CardHeader>
        <div className="grid gap-1.5 border-b border-border p-3 md:max-w-md">
          <label htmlFor="flow-tools-search" className="text-label font-semibold text-muted">
            {labels.search}
          </label>
          <Input
            id="flow-tools-search"
            type="search"
            placeholder={labels.searchPlaceholder}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </div>
        {body}
        <p className="border-t border-border px-4 py-3 text-note text-muted">{labels.note}</p>
      </Card>
    </>
  );
}
