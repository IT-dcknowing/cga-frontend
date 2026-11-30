import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { httpAuthApi } from '@/features/auth/api/auth-api';
import { organizationRoutes } from '@/features/organizations/lib/organization';
import { fr } from '@/lib/i18n/fr';
import {
  bankingDossier,
  createBankingBackend,
  demoBanks,
  demoConsent,
  demoScore,
} from '@/test/api-banking';
import { demoIds, installApiServer } from '@/test/api-server';
import {
  bankingSettingDefinitions,
  createSettingsBackend,
  demoSettingDefinitions,
} from '@/test/api-settings';
import { demoMemberIds } from '@/test/demo-members';
import { fieldByLabel } from '@/test/fields';
import { renderApp } from '@/test/render-app';

/*
 * Onglet « Bancabilité » de `/cncga/parametres` (étape 10.3, F-BNK-08, RG-BNK-03 à 05) : poids des
 * critères et sous-critères avec compteur « Total : 100 % » (enregistrement refusé sinon), tranches de
 * chiffre d'affaires, valeurs par défaut, liste des pièces, banques du réseau, « Recalculer tous les
 * scores ». Activation de la bancabilité depuis la fiche d'un CGA (RG-BNK-00). Backends simulés.
 */
const labels = fr.banking.settings;

let server: ReturnType<typeof installApiServer>;

afterEach(() => {
  server.restore();
});

async function open(entry: string, phone = '0700000001', membershipId = demoIds.president) {
  const banking = createBankingBackend({
    dossiers: [
      bankingDossier(
        { id: demoMemberIds.adjoua, company_name: 'BOULANGERIE ADJOUA', ncc: '1000001A' },
        demoIds.dck,
        {
          consents: [demoConsent()],
          scores: [demoScore()],
        },
      ),
    ],
    banks: demoBanks(demoIds.dck),
  });
  const settings = createSettingsBackend([...demoSettingDefinitions, ...bankingSettingDefinitions]);
  server = installApiServer({ banking, settings });
  server.signIn(phone, membershipId);
  const session = await httpAuthApi.currentSession();
  const user = userEvent.setup({ delay: null });

  renderApp({ api: httpAuthApi, session, entry });

  return { user, banking, settings };
}

function writes(suffix: string) {
  return server.requests.filter(
    (request) => request.method !== 'GET' && new URL(request.url).pathname.endsWith(suffix),
  );
}

const JOURNEY = { timeout: 25_000 };
const TAB = '/cncga/parametres?onglet=bancabilite';

describe('/cncga/parametres — Bancabilité (10.3)', JOURNEY, () => {
  it('RG-BNK-03 · total des poids à 100 % exigé avant l’enregistrement ; avant / après envoyé au registre', async () => {
    const { user, settings } = await open(TAB);

    const save = await screen.findByRole('button', { name: labels.save });
    expect(screen.getAllByText(labels.total('100'))).not.toHaveLength(0);

    const solvency = screen.getByLabelText(labels.weight, { selector: '#criterion-solvency' });
    await user.clear(solvency);
    await user.type(solvency, '50');
    expect(screen.getByText(`${labels.total('90')} — ${labels.totalInvalid}`)).toBeVisible();
    expect(save).toBeDisabled();

    const opinion = screen.getByLabelText(labels.weight, { selector: '#criterion-bank_opinion' });
    await user.clear(opinion);
    await user.type(opinion, '20');
    expect(save).toBeEnabled();

    const fees = screen.getByLabelText(fr.banking.sub.fees_up_to_date);
    await user.clear(fees);
    await user.type(fees, '30');
    expect(save).toBeDisabled();
    await user.clear(fees);
    await user.type(fees, '25');

    await user.click(screen.getByRole('button', { name: labels.addBand }));
    await user.type(screen.getByLabelText(labels.bandMin, { selector: '#band-min-2' }), '50000000');
    await user.type(screen.getByLabelText(labels.bandScore, { selector: '#band-score-2' }), '75');
    await user.click(save);

    expect(await screen.findByText(labels.saved)).toBeVisible();
    const value = (
      writes('/network/settings/banking.criteria')[0].body as { value: Record<string, unknown> }
    ).value;
    expect(value).toMatchObject({
      solvency: {
        weight: 50,
        revenue_bands: [
          { min: 0, score: 25 },
          { min: 10_000_000, score: 50 },
          { min: 50_000_000, score: 75 },
        ],
      },
      bank_opinion: {
        weight: 20,
        scale: { favorable: 100, reserved: 50, unfavorable: 0, none: 50 },
      },
    });
    expect(settings.value('banking.criteria')).toEqual(value);

    await user.click(await screen.findByRole('button', { name: labels.reset }));
    expect(await screen.findByText(labels.resetDone)).toBeVisible();
    expect(settings.value('banking.criteria')).toBeUndefined();
  });

  it('les autres paramètres de bancabilité (seuils, grille, ancienneté, texte) sont dans l’onglet', async () => {
    await open(TAB);

    expect(await screen.findAllByText('Seuils des notes A et B')).not.toHaveLength(0);
    expect(screen.getAllByText('Texte du consentement présenté à l’adhérent')).not.toHaveLength(0);
  });

  it('« Paramètres réseau » ne montre plus les paramètres de bancabilité', async () => {
    await open('/cncga/parametres?onglet=reseau');
    expect(await screen.findAllByText('Montant de la cotisation (FCFA)')).not.toHaveLength(0);
    expect(screen.queryAllByText('Seuils des notes A et B')).toHaveLength(0);
  });

  it('RG-BNK-03 · liste des pièces : ajout (validité contrôlée), modification', async () => {
    const { user, banking } = await open(TAB);

    const list = await screen.findByRole('list', { name: labels.piecesTitle });
    expect(within(list).getByText(/Millésime N-1/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: labels.addPiece }));
    let dialog = await screen.findByRole('dialog', { name: labels.pieceDialog.createTitle });
    await user.type(fieldByLabel(dialog, labels.pieceDialog.validity), '500');
    await user.click(within(dialog).getByRole('button', { name: labels.pieceDialog.submit }));
    expect(within(dialog).getByText(labels.pieceDialog.labelRequired)).toBeVisible();
    expect(within(dialog).getByText(labels.pieceDialog.validityInvalid)).toBeVisible();
    await user.type(fieldByLabel(dialog, labels.pieceDialog.label), 'Attestation de domiciliation');
    await user.clear(fieldByLabel(dialog, labels.pieceDialog.validity));
    await user.type(fieldByLabel(dialog, labels.pieceDialog.validity), '6');
    await user.click(within(dialog).getByLabelText(labels.pieceDialog.mandatory));
    await user.click(within(dialog).getByRole('button', { name: labels.pieceDialog.submit }));

    expect(await screen.findByText(labels.pieceDialog.created)).toBeVisible();
    expect(writes('/network/banking/piece-types')[0].body).toEqual({
      label: 'Attestation de domiciliation',
      category: 'legal',
      mandatory: false,
      validity_months: 6,
    });
    expect(await within(list).findByText('Attestation de domiciliation')).toBeVisible();

    await user.click(
      within(list).getByRole('button', { name: `${fr.banking.banks.edit} : RCCM et statuts` }),
    );
    dialog = await screen.findByRole('dialog', { name: labels.pieceDialog.editTitle });
    await user.click(within(dialog).getByLabelText(labels.pieceDialog.active));
    await user.click(within(dialog).getByRole('button', { name: labels.pieceDialog.submit }));
    expect(await screen.findByText(labels.pieceDialog.updated)).toBeVisible();
    expect(banking.pieceTypes().find((type) => type.id === 'rccm_statutes')?.active).toBe(false);
  });

  it('F-BNK-04 · banques sous convention réseau ; RG-BNK-04 · « Recalculer tous les scores » après confirmation', async () => {
    const { user, banking } = await open(TAB);

    const banks = await screen.findByRole('list', { name: fr.banking.banks.networkTitle });
    expect(within(banks).getByText('Banque Réseau')).toBeVisible();
    expect(within(banks).queryByText('Banque Locale')).toBeNull();

    await user.click(screen.getByRole('button', { name: labels.recalculate }));
    const dialog = await screen.findByRole('dialog', { name: labels.recalculateTitle });
    expect(within(dialog).getByText(labels.recalculateEffects[1])).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: labels.recalculateSubmit }));

    expect(await screen.findByText(labels.recalculateDone)).toBeVisible();
    expect(banking.recalculations()).toBe(1);
  });
});

describe('fiche d’un CGA — activation de la bancabilité (RG-BNK-00)', JOURNEY, () => {
  it('la Présidente active puis désactive le module, après confirmation des effets', async () => {
    const { user } = await open(organizationRoutes.detail(demoIds.dck));

    expect(await screen.findByText(fr.banking.activation.disabled)).toBeVisible();
    await user.click(screen.getByRole('button', { name: fr.banking.activation.enable }));
    let dialog = await screen.findByRole('dialog', { name: fr.banking.activation.enableTitle });
    expect(within(dialog).getByText(fr.banking.activation.enableEffects[0])).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: fr.banking.activation.enableSubmit }),
    );

    expect(await screen.findByText(fr.banking.activation.enableDone)).toBeVisible();
    expect(await screen.findByText(fr.banking.activation.enabled)).toBeVisible();
    expect(writes('/banking')[0].body).toEqual({ enabled: true });

    await user.click(screen.getByRole('button', { name: fr.banking.activation.disable }));
    dialog = await screen.findByRole('dialog', { name: fr.banking.activation.disableTitle });
    await user.click(
      within(dialog).getByRole('button', { name: fr.banking.activation.disableSubmit }),
    );
    await waitFor(() => {
      expect(writes('/banking').at(-1)?.body).toEqual({ enabled: false });
    });
  });

  it('un membre du bureau (consultation) ne voit pas le bouton', async () => {
    await open(organizationRoutes.detail(demoIds.dck), '0700000013', demoIds.board);

    expect(await screen.findByText(fr.banking.activation.disabled)).toBeVisible();
    expect(screen.queryByRole('button', { name: fr.banking.activation.enable })).toBeNull();
  });
});
