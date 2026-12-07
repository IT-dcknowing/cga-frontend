import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpAuthApi } from '@/features/auth/api/auth-api';
import { FLOW_APPS, flowToolsRoutes, type FlowApp } from '@/features/flow-tools/lib/flow-apps';
import { memberRoutes } from '@/features/members/lib/member';
import { fr } from '@/lib/i18n/fr';
import { createMembersBackend } from '@/test/api-members';
import { apiUrl, demoIds, installApiServer } from '@/test/api-server';
import { demoFlowLink, demoFlowMemberIds, demoFlowMembers, demoMembers } from '@/test/demo-members';
import { renderApp } from '@/test/render-app';

/*
 * `/cga/suivi-adherents` (écran « Suivi des adhérents », maquette v4.1, décision 0025) dans
 * l'application : coque, droits de `/me`, vrai client `http` et backend simulé, avec CORPORATION
 * GROUPE et SOFTWARE AUDITING, qui ont leurs identifiants Sell Flow, Compta Flow et RH Flow.
 * « Accéder » demande le lien à `GET /flow/{app}/{flowId}/link` et l'ouvre dans un nouvel onglet,
 * simulé : `window.open` rend un onglet factice.
 */
const labels = fr.flowTools;

/** Identifiants Flow des dossiers de démonstration (`demoFlowMembers`). */
const FLOW_IDS: Record<string, Record<FlowApp, string>> = {
  'CORPORATION GROUPE': { rhflow: '1', sellflow: 'SELL-1', comptaflow: 'CPT-1' },
  'SOFTWARE AUDITING': { rhflow: '2', sellflow: 'SELL-2', comptaflow: 'CPT-2' },
};

/** Onglet ouvert au clic, simulé. */
type FakeTab = {
  opener: unknown;
  location: { replace: ReturnType<typeof vi.fn> };
  close: ReturnType<typeof vi.fn>;
};

let tabs: FakeTab[];

beforeEach(() => {
  tabs = [];
  vi.spyOn(window, 'open').mockImplementation(() => {
    const tab: FakeTab = { opener: window, location: { replace: vi.fn() }, close: vi.fn() };

    tabs.push(tab);

    return tab as unknown as Window;
  });
});

let server: ReturnType<typeof installApiServer>;

afterEach(() => {
  server.restore();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

/** Accès DC-KNOWING : gérant (voit le Cabinet) et formateur (portefeuille CGA seulement). */
const accesses = {
  gerant: ['0700000002', demoIds.manager],
  formateur: ['0700000007', demoIds.trainer],
} as const;

async function openTracking(
  who: keyof typeof accesses = 'gerant',
  entry: string = flowToolsRoutes.list,
  options: Parameters<typeof installApiServer>[0] = {},
) {
  server = installApiServer({
    members: createMembersBackend([...demoMembers(), ...demoFlowMembers()]),
    ...options,
  });

  const [phone, membershipId] = accesses[who];

  server.signIn(phone, membershipId);

  const session = await httpAuthApi.currentSession();

  return { user: userEvent.setup(), ...renderApp({ api: httpAuthApi, session, entry }) };
}

function trackingTable() {
  return screen.getByRole('table', { name: labels.caption });
}

/** Raison sociale de chaque ligne (deuxième colonne). */
function rowNames(): string[] {
  return within(trackingTable())
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell'))
    .filter((cells) => cells.length > 1)
    .map((cells) => cells[1].textContent);
}

async function expectRows(names: string[]) {
  await screen.findByRole('table', { name: labels.caption });
  await waitFor(() => {
    expect(rowNames()).toEqual(names);
  });
}

async function expectRow(name: string) {
  await screen.findByRole('table', { name: labels.caption });
  await waitFor(() => {
    expect(rowNames()).toContain(name);
  });
}

function rowOf(company: string) {
  const row = within(trackingTable())
    .getAllByRole('row')
    .find((candidate) => within(candidate).queryByText(company) !== null);

  if (row === undefined) {
    throw new Error(`Aucune ligne pour ${company}`);
  }

  return within(row);
}

/** Bouton « Accéder » d'une application pour une entreprise (nom accessible propre à la ligne). */
function access(company: string, app: keyof typeof labels.apps) {
  return rowOf(company).getByRole('button', { name: labels.openLabel(labels.apps[app], company) });
}

/** Demandes de lien Flow envoyées au serveur (chemin sous `/api/v1`). */
function flowRequests(): string[] {
  return server.requests
    .filter((request) => request.method === 'GET' && request.url.includes('/flow/'))
    .map((request) => new URL(request.url).pathname.replace(/^.*\/api\/v1/, ''));
}

function listRequests(): URLSearchParams[] {
  return server.requests
    .filter((request) => request.method === 'GET' && request.url.includes('/cga/members?'))
    .map((request) => new URL(request.url).searchParams);
}

describe('/cga/suivi-adherents · suivi des adhérents et accès aux outils Flow', () => {
  it('le gérant ouvre l’écran par le menu : adhérents actifs de tous ses portefeuilles, par ordre alphabétique', async () => {
    const { user, router } = await openTracking('gerant', '/cga/tableau-de-bord');

    await user.click(await screen.findByRole('link', { name: fr.nav.flowTools }));

    expect(router.state.location.pathname).toBe(flowToolsRoutes.list);
    expect(await screen.findByRole('heading', { level: 1, name: fr.nav.flowTools })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: labels.cardTitle })).toBeVisible();
    // Ni brouillon, ni radiation en cours, ni radié, ni clos.
    await expectRows([
      'BOULANGERIE ADJOUA',
      'CABINET CLIENT SARL',
      'CORPORATION GROUPE',
      'QUINCAILLERIE BAMBA',
      'SOFTWARE AUDITING',
    ]);

    const query = listRequests().at(-1) as URLSearchParams;

    expect(query.get('filter[status]')).toBe('active');
    expect(query.get('filter[portfolio]')).toBe('all');
    expect(query.get('sort')).toBe('company_name');

    expect(
      within(trackingTable())
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual([
      labels.columns.number,
      labels.columns.companyName,
      labels.columns.regime,
      labels.apps.sellflow,
      labels.apps.comptaflow,
      labels.apps.rhflow,
      labels.apps.legalflow,
    ]);

    const corporation = rowOf('CORPORATION GROUPE');

    expect(corporation.getByText('2026-DCK-0010')).toBeVisible();
    expect(corporation.getByText(fr.members.portfolio.badge.cga)).toBeVisible();
    expect(corporation.getByText(fr.status.regime.RME)).toBeVisible();
    // Le Cabinet est visible du gérant, avec son badge et son n° client.
    expect(
      rowOf('CABINET CLIENT SARL').getByText(fr.members.portfolio.badge.cabinet),
    ).toBeVisible();
    expect(rowOf('CABINET CLIENT SARL').getByText('CAB-DCK-00001')).toBeVisible();
    expect(screen.getByText(labels.note)).toBeVisible();
  });

  it.each(['CORPORATION GROUPE', 'SOFTWARE AUDITING'])(
    '%s : « Accéder » demande au serveur le lien du dossier dans l’application et l’ouvre dans un nouvel onglet ; Legal Flow est grisé',
    async (company) => {
      const { user, router } = await openTracking();
      await expectRow(company);

      for (const app of FLOW_APPS) {
        const button = access(company, app);
        const flowId = FLOW_IDS[company][app];

        expect(button.tagName).toBe('BUTTON');
        expect(button).toBeEnabled();
        expect(button).toHaveTextContent(labels.open);

        await user.click(button);

        await waitFor(() => {
          expect(tabs.at(-1)?.location.replace).toHaveBeenCalledWith(demoFlowLink(app, flowId));
        });
        expect(window.open).toHaveBeenLastCalledWith('', '_blank');
        expect(tabs.at(-1)?.opener).toBeNull();
        expect(flowRequests().at(-1)).toBe(`/flow/${app}/${flowId}/link`);
      }

      expect(tabs).toHaveLength(FLOW_APPS.length);
      // L'écran reste ouvert : l'application s'ouvre à côté.
      expect(router.state.location.pathname).toBe(flowToolsRoutes.list);

      const legal = access(company, 'legalflow');

      expect(legal).toBeDisabled();
      expect(legal.parentElement).toHaveAttribute('title', labels.legalPending);
    },
  );

  it('un dossier sans compte dans une application : bouton grisé, avec son explication, et aucune demande', async () => {
    await openTracking();
    await expectRow('QUINCAILLERIE BAMBA');

    for (const company of ['BOULANGERIE ADJOUA', 'QUINCAILLERIE BAMBA', 'CABINET CLIENT SARL']) {
      for (const app of FLOW_APPS) {
        const button = access(company, app);

        expect(button).toBeDisabled();
        expect(button.parentElement).toHaveAttribute('title', labels.noAccount(labels.apps[app]));
      }

      expect(access(company, 'legalflow')).toBeDisabled();
    }

    expect(flowRequests()).toEqual([]);
    expect(window.open).not.toHaveBeenCalled();
  });

  it('l’identifiant est encodé dans l’adresse demandée', async () => {
    const members = [
      ...demoMembers(),
      ...demoFlowMembers().map((member) => ({
        ...member,
        rhflow_id: `${member.rhflow_id ?? ''} A/B`,
      })),
    ];
    const { user } = await openTracking('gerant', flowToolsRoutes.list, {
      members: createMembersBackend(members),
    });
    await expectRow('CORPORATION GROUPE');

    await user.click(access('CORPORATION GROUPE', 'rhflow'));

    await waitFor(() => {
      expect(tabs.at(-1)?.location.replace).toHaveBeenCalledWith(demoFlowLink('rhflow', '1 A/B'));
    });
    expect(server.requests.at(-1)?.url).toBe(apiUrl('/flow/rhflow/1%20A%2FB/link'));
  });

  it('application injoignable (502) : l’onglet se referme et l’écran nomme l’application, en un seul message', async () => {
    const { user } = await openTracking();
    await expectRow('CORPORATION GROUPE');
    server.failNext('GET', apiUrl('/flow/comptaflow/CPT-1/link'), {
      status: 502,
      data: { message: 'Service comptaflow indisponible.', code: 'external_service_unavailable' },
    });

    await user.click(access('CORPORATION GROUPE', 'comptaflow'));

    expect(await screen.findByText(labels.linkError(labels.apps.comptaflow))).toBeVisible();
    expect(tabs[0].close).toHaveBeenCalledTimes(1);
    expect(tabs[0].location.replace).not.toHaveBeenCalled();
    expect(screen.queryByText(fr.errors.http.server)).toBeNull();
    // Le bouton est de nouveau disponible.
    await waitFor(() => {
      expect(access('CORPORATION GROUPE', 'comptaflow')).toBeEnabled();
    });
  });

  it('OWASP A03 · un lien qui n’est pas web n’est jamais ouvert', async () => {
    const { user } = await openTracking();
    await expectRow('SOFTWARE AUDITING');
    server.failNext('GET', apiUrl('/flow/sellflow/SELL-2/link'), {
      status: 200,
      data: { data: { app: 'sellflow', link: 'javascript:alert(1)' } },
    });

    await user.click(access('SOFTWARE AUDITING', 'sellflow'));

    expect(await screen.findByText(labels.linkError(labels.apps.sellflow))).toBeVisible();
    expect(tabs[0].close).toHaveBeenCalledTimes(1);
    expect(tabs[0].location.replace).not.toHaveBeenCalled();
  });

  it('refus du serveur (403) : le message du client de l’API suffit, l’onglet se referme', async () => {
    const { user } = await openTracking();
    await expectRow('CORPORATION GROUPE');
    server.failNext('GET', apiUrl('/flow/rhflow/1/link'), {
      status: 403,
      data: { message: 'Vous n’avez pas le droit de faire cette action.', code: 'forbidden' },
    });

    await user.click(access('CORPORATION GROUPE', 'rhflow'));

    expect(await screen.findByText(fr.errors.http.forbidden)).toBeVisible();
    expect(screen.queryByText(labels.linkError(labels.apps.rhflow))).toBeNull();
    expect(tabs[0].close).toHaveBeenCalledTimes(1);
  });

  it('RG-PTF-02 · sans le droit du Cabinet (formateur), seul le portefeuille CGA est demandé et affiché, sans badge', async () => {
    await openTracking('formateur');

    await expectRows([
      'BOULANGERIE ADJOUA',
      'CORPORATION GROUPE',
      'QUINCAILLERIE BAMBA',
      'SOFTWARE AUDITING',
    ]);
    expect(listRequests().at(-1)?.get('filter[portfolio]')).toBe('cga');
    expect(within(trackingTable()).queryByText(fr.members.portfolio.badge.cga)).toBeNull();
  });

  it('recherche après une pause de frappe ; elle vit dans l’adresse ; aucun résultat : sa phrase', async () => {
    const { user, router } = await openTracking();
    await expectRow('SOFTWARE AUDITING');

    const searchbox = screen.getByRole('searchbox', { name: labels.search });

    await user.type(searchbox, 'software');

    await waitFor(() => {
      expect(router.state.location.search).toBe('?recherche=software');
    });
    await expectRows(['SOFTWARE AUDITING']);
    expect(listRequests().at(-1)?.get('filter[search]')).toBe('software');

    await user.clear(searchbox);
    await user.type(searchbox, 'zzz');
    expect(await within(trackingTable()).findByText(labels.noMatch)).toBeVisible();
  });

  it('aucun adhérent actif : la phrase de l’écran vide', async () => {
    await openTracking('gerant', flowToolsRoutes.list, { members: createMembersBackend([]) });

    await screen.findByRole('table', { name: labels.caption });
    expect(await within(trackingTable()).findByText(labels.empty)).toBeVisible();
  });

  it('la raison sociale mène au dossier de l’adhérent', async () => {
    const { user, router } = await openTracking();
    await expectRow('CORPORATION GROUPE');

    await user.click(rowOf('CORPORATION GROUPE').getByRole('link', { name: 'CORPORATION GROUPE' }));

    expect(router.state.location.pathname).toBe(memberRoutes.detail(demoFlowMemberIds.corporation));
  });

  it('erreur du serveur : bandeau et « Réessayer », qui recharge la liste', async () => {
    server = installApiServer({
      members: createMembersBackend([...demoMembers(), ...demoFlowMembers()]),
    });
    server.signIn(...accesses.gerant);
    server.failNext('GET', apiUrl('/cga/members'), { status: 500 });
    server.failNext('GET', apiUrl('/cga/members'), { status: 500 });

    const session = await httpAuthApi.currentSession();
    const user = userEvent.setup();
    renderApp({ api: httpAuthApi, session, entry: flowToolsRoutes.list });

    expect(await screen.findByText(labels.loadError, {}, { timeout: 4000 })).toBeVisible();

    await user.click(screen.getByRole('button', { name: fr.common.retry }));

    await expectRow('CORPORATION GROUPE');
  });

  it('03-APPFLOW §7 · un refus 403 de l’API affiche l’écran commun', async () => {
    server = installApiServer();
    server.signIn(...accesses.gerant);
    server.failNext('GET', apiUrl('/cga/members'), {
      status: 403,
      data: { message: 'Vous n’avez pas le droit de faire cette action.', code: 'forbidden' },
    });

    const session = await httpAuthApi.currentSession();
    renderApp({ api: httpAuthApi, session, entry: flowToolsRoutes.list });

    expect(
      await screen.findByRole('heading', { level: 1, name: fr.errorScreens.forbiddenTitle }),
    ).toBeVisible();
  });
});
