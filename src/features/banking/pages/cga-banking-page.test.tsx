import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { httpAuthApi } from '@/features/auth/api/auth-api';
import { memberRoutes } from '@/features/members/lib/member';
import { fr } from '@/lib/i18n/fr';
import {
  bankingDossier,
  createBankingBackend,
  demoBanks,
  demoConsent,
  demoScore,
  withBankingEnabled,
} from '@/test/api-banking';
import { apiUrl, demoAccounts, demoIds, installApiServer } from '@/test/api-server';
import { demoMemberIds } from '@/test/demo-members';
import { fieldByLabel } from '@/test/fields';
import { renderApp } from '@/test/render-app';

/*
 * `/cga/bancabilite` (étape 10.3, 03-APPFLOW §4.4) : portefeuille bancaire (score, note, pièces, état,
 * demandes en cours, dossier gelé), filtres envoyés au serveur, ouverture de l'onglet du dossier ;
 * banques partenaires (réseau en lecture, partenaires locaux éditables). Backend simulé.
 */
const labels = fr.banking;

let server: ReturnType<typeof installApiServer>;

afterEach(() => {
  server.restore();
});

async function open(entry = '/cga/bancabilite', { withBanks = true, failBanks = false } = {}) {
  const banking = createBankingBackend({
    dossiers: [
      bankingDossier(
        { id: demoMemberIds.adjoua, company_name: 'BOULANGERIE ADJOUA', ncc: '1000001A' },
        demoIds.dck,
        {
          consents: [demoConsent()],
          scores: [demoScore({ score: 88, grade: 'A' })],
        },
      ),
      bankingDossier(
        { id: demoMemberIds.bamba, company_name: 'QUINCAILLERIE BAMBA', ncc: '1000002B' },
        demoIds.dck,
        {
          consents: [demoConsent({ active: false, withdrawn_at: '2026-11-10T09:00:00Z' })],
        },
      ),
      // Dossier d'un autre CGA : jamais dans ce portefeuille.
      bankingDossier(
        { id: '01mbr0000000000000000000x9', company_name: 'AILLEURS SARL', ncc: '9999999Z' },
        demoIds.bouake,
        {
          consents: [demoConsent()],
        },
      ),
    ],
    banks: withBanks ? demoBanks(demoIds.dck) : [],
  });
  server = installApiServer({ accounts: withBankingEnabled(demoAccounts), banking });
  if (failBanks) {
    // Lecture en échec, puis son unique nouvel essai automatique : le bandeau s'affiche.
    for (let attempt = 0; attempt < 2; attempt++) {
      server.failNext('GET', apiUrl('/cga/banking/banks'), {
        status: 500,
        data: { message: 'Erreur.' },
      });
    }
  }
  server.signIn('0700000002', demoIds.manager);
  const session = await httpAuthApi.currentSession();
  const user = userEvent.setup({ delay: null });
  const view = renderApp({ api: httpAuthApi, session, entry });

  return { user, banking, ...view };
}

function reads(path: string) {
  return server.requests.filter(
    (request) => request.method === 'GET' && new URL(request.url).pathname.endsWith(path),
  );
}

const JOURNEY = { timeout: 20_000 };

describe('/cga/bancabilite (10.3)', JOURNEY, () => {
  it('portefeuille : score, note, pièces, état du dossier, dossier gelé ; jamais un autre CGA', async () => {
    await open();

    const table = await screen.findByRole('table', { name: labels.portfolio.caption });
    const adjoua = (await within(table).findByText('BOULANGERIE ADJOUA')).closest(
      'tr',
    ) as HTMLElement;
    const bamba = within(table).getByText('QUINCAILLERIE BAMBA').closest('tr') as HTMLElement;

    expect(within(adjoua).getByText(labels.score.value('88'))).toBeVisible();
    expect(within(adjoua).getByText(fr.status.grade.A)).toBeVisible();
    expect(within(adjoua).getByText(labels.portfolio.pieces('1', '4'))).toBeVisible();
    expect(within(adjoua).getByText(fr.status.bankingDossier.incomplete)).toBeVisible();
    expect(within(bamba).getByText(labels.portfolio.frozen)).toBeVisible();
    expect(within(table).queryByText('AILLEURS SARL')).toBeNull();
  });

  it('filtres et recherche envoyés au serveur (liste blanche), puis clic vers l’onglet du dossier', async () => {
    const { user, router } = await open();
    const table = await screen.findByRole('table', { name: labels.portfolio.caption });
    const shown = (name: string) => within(table).queryByText(name);
    await within(table).findByText('BOULANGERIE ADJOUA');

    await user.selectOptions(screen.getByLabelText(labels.portfolio.grade), 'A');
    await waitFor(() => {
      expect(shown('QUINCAILLERIE BAMBA')).toBeNull();
    });
    expect(new URL(reads('/cga/banking').at(-1)?.url ?? '').searchParams.get('filter[grade]')).toBe(
      'A',
    );

    await user.selectOptions(screen.getByLabelText(labels.portfolio.grade), '');
    await user.selectOptions(screen.getByLabelText(labels.portfolio.consent), 'withdrawn');
    await waitFor(() => {
      expect(shown('BOULANGERIE ADJOUA')).toBeNull();
    });
    expect(shown('QUINCAILLERIE BAMBA')).toBeVisible();

    await user.selectOptions(screen.getByLabelText(labels.portfolio.consent), '');
    await user.type(screen.getByLabelText(labels.portfolio.search), 'adjoua');
    await waitFor(() => {
      expect(shown('QUINCAILLERIE BAMBA')).toBeNull();
    });
    expect(
      new URL(reads('/cga/banking').at(-1)?.url ?? '').searchParams.get('filter[search]'),
    ).toBe('adjoua');

    await user.click(within(table).getByText('BOULANGERIE ADJOUA'));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(memberRoutes.detail(demoMemberIds.adjoua));
    });
    expect(router.state.location.search).toBe('?onglet=bancabilite');
  });

  it('F-BNK-04 · banques : réseau en lecture, partenaire local modifiable, ajout d’une banque', async () => {
    const { user, banking } = await open('/cga/bancabilite?onglet=banques');

    const list = await screen.findByRole('list', { name: labels.banks.title });
    expect(within(list).getByText('Banque Réseau')).toBeVisible();
    expect(
      within(list).queryByRole('button', { name: `${labels.banks.edit} : Banque Réseau` }),
    ).toBeNull();

    await user.click(
      within(list).getByRole('button', { name: `${labels.banks.edit} : Banque Locale` }),
    );
    let dialog = await screen.findByRole('dialog', { name: labels.banks.dialog.editTitle });
    await user.selectOptions(within(dialog).getByLabelText(/Statut de la convention/), 'signed');
    await user.click(within(dialog).getByLabelText(labels.banks.dialog.active));
    await user.click(within(dialog).getByRole('button', { name: labels.banks.dialog.submit }));
    expect(await screen.findByText(labels.banks.dialog.updated)).toBeVisible();
    expect(banking.banks().find((bank) => bank.name === 'Banque Locale')).toMatchObject({
      agreement_status: 'signed',
      active: false,
    });

    await user.click(screen.getByRole('button', { name: labels.banks.add }));
    dialog = await screen.findByRole('dialog', { name: labels.banks.dialog.createTitle });
    expect(within(dialog).queryByLabelText(labels.banks.dialog.active)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: labels.banks.dialog.submit }));
    expect(within(dialog).getByText(labels.banks.dialog.nameRequired)).toBeVisible();
    await user.type(fieldByLabel(dialog, labels.banks.dialog.name), 'Banque Nouvelle');
    await user.click(within(dialog).getByRole('button', { name: labels.banks.dialog.submit }));

    expect(await screen.findByText(labels.banks.dialog.created)).toBeVisible();
    expect(await within(list).findByText('Banque Nouvelle')).toBeVisible();
  });

  it('banques : liste vide', async () => {
    await open('/cga/bancabilite?onglet=banques', { withBanks: false });

    expect(await screen.findByText(labels.banks.empty)).toBeVisible();
  });

  it('banques : panne de chargement, bandeau et « Réessayer »', async () => {
    const { user } = await open('/cga/bancabilite?onglet=banques', { failBanks: true });

    expect(await screen.findByText(labels.banks.loadError, {}, { timeout: 4000 })).toBeVisible();
    await user.click(screen.getByRole('button', { name: fr.common.retry }));
    expect(await screen.findByRole('list', { name: labels.banks.title })).toBeVisible();
  });
});
