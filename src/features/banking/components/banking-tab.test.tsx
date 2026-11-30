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
import { conflict } from '@/test/api-replies';
import { demoMemberIds } from '@/test/demo-members';
import { fieldByLabel } from '@/test/fields';
import { renderApp } from '@/test/render-app';

/*
 * Onglet « Bancabilité » du dossier (étape 10.3, 03-APPFLOW §4.4, F-BNK-01 à 06) : visible si le module
 * est activé (RG-BNK-00), consentement écrit (RG-BNK-01), pièces (RG-BNK-02), score avec niveau de
 * conformité et avis bancaire (F-BNK-03), demandes et statut avec motif (F-BNK-05), dossier PDF
 * (F-BNK-06), retrait et dossier gelé. Vrai client `http`, backend simulé (`api-banking.ts`).
 */
const labels = fr.banking;
const member = { id: demoMemberIds.adjoua, company_name: 'BOULANGERIE ADJOUA', ncc: '1000001A' };

let server: ReturnType<typeof installApiServer>;

afterEach(() => {
  server.restore();
});

async function open({ enabled = true, consent = true, score = true } = {}) {
  const banking = createBankingBackend({
    dossiers: [
      bankingDossier(member, demoIds.dck, {
        consents: consent ? [demoConsent()] : [],
        scores: score ? [demoScore()] : [],
      }),
    ],
    banks: demoBanks(demoIds.dck),
  });
  server = installApiServer({
    accounts: enabled ? withBankingEnabled(demoAccounts) : demoAccounts,
    banking,
  });
  server.signIn('0700000002', demoIds.manager);
  const session = await httpAuthApi.currentSession();
  const user = userEvent.setup({ delay: null });

  renderApp({
    api: httpAuthApi,
    session,
    entry: memberRoutes.detailTab(member.id, 'bancabilite'),
  });

  return { user, banking };
}

function writes(suffix: string) {
  return server.requests.filter(
    (request) => request.method !== 'GET' && new URL(request.url).pathname.endsWith(suffix),
  );
}

const JOURNEY = { timeout: 20_000 };

describe('onglet Bancabilité du dossier (10.3)', JOURNEY, () => {
  it('RG-BNK-00 · sans module activé, le dossier n’a pas d’onglet Bancabilité', async () => {
    await open({ enabled: false });

    expect(await screen.findByRole('tab', { name: fr.members.detail.tabs.identity })).toBeVisible();
    expect(screen.queryByRole('tab', { name: fr.members.detail.tabs.bancabilite })).toBeNull();
  });

  it('RG-BNK-01 · sans consentement : écran vide, puis accord écrit déposé (pièce exigée)', async () => {
    const { user } = await open({ consent: false, score: false });

    expect(await screen.findByText(labels.tab.noConsentTitle)).toBeVisible();
    await user.click(screen.getByRole('button', { name: labels.tab.recordConsent }));
    const dialog = await screen.findByRole('dialog', { name: labels.consentDialog.title });

    expect(within(dialog).getByText(/J’autorise mon Centre de gestion agréé/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: labels.consentDialog.submit }));
    expect(within(dialog).getByText(labels.consentDialog.required)).toBeVisible();
    expect(writes('/banking/consent')).toHaveLength(0);

    await user.upload(
      fieldByLabel(dialog, labels.consentDialog.proof),
      new File(['%PDF-1.4'], 'accord-signe.pdf', { type: 'application/pdf' }),
    );
    await user.click(within(dialog).getByRole('button', { name: labels.consentDialog.submit }));

    expect(await screen.findByText(labels.consentDialog.done)).toBeVisible();
    expect(writes('/banking/consent')[0].body).toBeInstanceOf(FormData);
    expect(await screen.findByRole('list', { name: labels.tab.pieces })).toBeVisible();
    expect(screen.getByRole('link', { name: /accord-signe\.pdf/ })).toBeVisible();
  });

  it('409 du serveur : le message s’affiche dans la modale', async () => {
    const { user } = await open({ consent: false, score: false });
    server.failNext(
      'POST',
      apiUrl(`/cga/members/${member.id}/banking/consent`),
      conflict('member_closed', 'Ce dossier est radié ou clos.'),
    );

    await user.click(await screen.findByRole('button', { name: labels.tab.recordConsent }));
    const dialog = await screen.findByRole('dialog', { name: labels.consentDialog.title });
    await user.upload(
      fieldByLabel(dialog, labels.consentDialog.proof),
      new File(['%PDF-1.4'], 'accord.pdf', { type: 'application/pdf' }),
    );
    await user.click(within(dialog).getByRole('button', { name: labels.consentDialog.submit }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Ce dossier est radié ou clos.',
    );
  });

  it('F-BNK-03 · score, critères et sous-critère sans objet ; recalcul avec niveau et avis', async () => {
    const { user } = await open();

    const scores = await screen.findByRole('list', { name: labels.score.title });
    expect(screen.getByText(labels.score.value('74'))).toBeVisible();
    expect(within(scores).getByText('Solvabilité / poids économique')).toBeVisible();
    expect(within(scores).getByText(labels.score.notApplicable)).toBeVisible();
    expect(screen.getByText(labels.score.disclaimer)).toBeVisible();

    await user.selectOptions(screen.getByLabelText(labels.tab.complianceLevel), 'compliant');
    await user.selectOptions(screen.getByLabelText(labels.tab.bankOpinion), '');
    await user.click(screen.getByRole('button', { name: labels.tab.compute }));

    expect(await screen.findByText(labels.tab.computed)).toBeVisible();
    expect(writes('/banking/score')[0].body).toEqual({
      compliance_level: 'compliant',
      bank_opinion: null,
    });
    expect(await screen.findByText(labels.score.value('82'))).toBeVisible();
    expect(screen.getByRole('list', { name: labels.tab.history })).toBeVisible();
  });

  it('RG-BNK-02 · dépôt d’une pièce : date de délivrance exigée pour une pièce à validité, exercice pour les états financiers', async () => {
    const { user } = await open();

    await user.click(
      await screen.findByRole('button', {
        name: `${labels.tab.upload} : Attestation de régularité fiscale`,
      }),
    );
    let dialog = await screen.findByRole('dialog', {
      name: labels.pieceDialog.title('Attestation de régularité fiscale'),
    });
    await user.click(within(dialog).getByRole('button', { name: labels.pieceDialog.submit }));
    expect(within(dialog).getByText(labels.pieceDialog.fileRequired)).toBeVisible();
    expect(within(dialog).getByText(labels.pieceDialog.issuedOnRequired)).toBeVisible();

    await user.upload(
      fieldByLabel(dialog, labels.pieceDialog.file),
      new File(['%PDF-1.4'], 'regularite.pdf', { type: 'application/pdf' }),
    );
    await user.type(fieldByLabel(dialog, labels.pieceDialog.issuedOn), '2026-11-15');
    await user.click(within(dialog).getByRole('button', { name: labels.pieceDialog.submit }));
    expect(await screen.findByText(labels.pieceDialog.done)).toBeVisible();
    const body = writes('/pieces/tax_regularity')[0].body as FormData;
    expect(body.get('issued_on')).toBe('2026-11-15');
    expect(body.get('fiscal_year')).toBeNull();

    await user.click(
      await screen.findByRole('button', {
        name: `${labels.tab.upload} : États financiers N-1 visés`,
      }),
    );
    dialog = await screen.findByRole('dialog', {
      name: labels.pieceDialog.title('États financiers N-1 visés'),
    });
    await user.upload(
      fieldByLabel(dialog, labels.pieceDialog.file),
      new File(['%PDF-1.4'], 'etats.pdf', { type: 'application/pdf' }),
    );
    await user.click(within(dialog).getByRole('button', { name: labels.pieceDialog.submit }));
    expect(within(dialog).getByText(labels.pieceDialog.fiscalYearRequired)).toBeVisible();
    await user.type(fieldByLabel(dialog, labels.pieceDialog.fiscalYear), '2025');
    await user.click(within(dialog).getByRole('button', { name: labels.pieceDialog.submit }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect((writes('/pieces/financial_statements_n1')[0].body as FormData).get('fiscal_year')).toBe(
      '2025',
    );
    // La fiche de conformité est établie par la plateforme : pas de bouton de dépôt.
    expect(screen.queryByRole('button', { name: /Fiche de conformité/ })).toBeNull();
  });

  it('F-BNK-05 · nouvelle demande « En préparation », puis statut changé avec motif obligatoire', async () => {
    const { user } = await open();

    await user.click(await screen.findByRole('button', { name: labels.tab.newRequest }));
    const dialog = await screen.findByRole('dialog', { name: labels.requestDialog.title });
    await user.click(within(dialog).getByRole('button', { name: labels.requestDialog.submit }));
    expect(within(dialog).getByText(labels.requestDialog.bankRequired)).toBeVisible();
    expect(within(dialog).getByText(labels.requestDialog.amountInvalid)).toBeVisible();

    await user.selectOptions(await within(dialog).findByLabelText(/Banque/), 'Banque Réseau');
    await user.type(fieldByLabel(dialog, labels.requestDialog.purpose), 'Fonds de roulement');
    await user.type(fieldByLabel(dialog, labels.requestDialog.amount), '5000000');
    await user.click(within(dialog).getByRole('button', { name: labels.requestDialog.submit }));

    expect(await screen.findByText(labels.requestDialog.done)).toBeVisible();
    expect(writes('/banking/requests')[0].body).toMatchObject({
      bank_id: '01bank000000000000000000001',
      purpose: 'Fonds de roulement',
      amount: 5_000_000,
    });
    const requests = await screen.findByRole('list', { name: labels.tab.requests });
    expect(within(requests).getByText(fr.status.financing.preparing)).toBeVisible();

    await user.click(
      within(requests).getByRole('button', {
        name: `${labels.tab.changeStatus} : Banque Réseau — Fonds de roulement`,
      }),
    );
    const status = await screen.findByRole('dialog', { name: labels.statusDialog.title });
    await user.click(within(status).getByRole('button', { name: labels.statusDialog.submit }));
    expect(within(status).getByText(labels.statusDialog.reasonRequired)).toBeVisible();
    await user.selectOptions(within(status).getByLabelText(/Nouveau statut/), 'submitted');
    await user.type(within(status).getByLabelText(/Motif/), 'Déposée à l’agence');
    await user.click(within(status).getByRole('button', { name: labels.statusDialog.submit }));

    expect(await screen.findByText(labels.statusDialog.done)).toBeVisible();
    expect(await within(requests).findByText(fr.status.financing.submitted)).toBeVisible();
    expect(within(requests).getByText(/Déposée à l’agence/)).toBeVisible();
  });

  it('F-BNK-06 · « Produire le dossier PDF » : mis en file, toast', async () => {
    const { user } = await open();

    await user.click(await screen.findByRole('button', { name: labels.tab.produceFile }));
    const dialog = await screen.findByRole('dialog', { name: labels.fileDialog.title });
    await user.click(within(dialog).getByRole('button', { name: labels.fileDialog.submit }));

    expect(await screen.findByText(labels.tab.fileQueued)).toBeVisible();
    expect(writes('/banking/file')[0].body).toEqual({ financing_request_id: null });
  });

  it('RG-BNK-01 · retrait du consentement : dossier gelé, lisible, sans dépôt ni calcul', async () => {
    const { user } = await open();

    await user.click(await screen.findByRole('button', { name: labels.tab.withdrawConsent }));
    const dialog = await screen.findByRole('dialog', { name: labels.withdrawDialog.title });
    expect(within(dialog).getByText(labels.withdrawDialog.effects[0])).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: labels.withdrawDialog.submit }));

    expect(await screen.findByText(labels.withdrawDialog.done)).toBeVisible();
    expect(await screen.findByText(labels.tab.frozen)).toBeVisible();
    expect(screen.getByRole('list', { name: labels.tab.pieces })).toBeVisible();
    expect(screen.queryByRole('button', { name: labels.tab.compute })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Déposer : / })).toBeNull();
    expect(screen.getByRole('button', { name: labels.tab.recordConsent })).toBeVisible();
  });
});
