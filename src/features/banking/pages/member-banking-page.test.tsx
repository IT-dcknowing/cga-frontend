import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { Membership } from '@/features/auth/api/auth-api';
import { httpAuthApi } from '@/features/auth/api/auth-api';
import { fr } from '@/lib/i18n/fr';
import {
  bankingDossier,
  createBankingBackend,
  demoBanks,
  demoConsent,
  demoScore,
  withBankingEnabled,
} from '@/test/api-banking';
import { demoAccounts, demoIds, installApiServer, type ApiAccount } from '@/test/api-server';
import { demoMemberIds } from '@/test/demo-members';
import { renderApp } from '@/test/render-app';

/*
 * `/adherent/bancabilite` (étape 10.3, F-BNK-07, RG-BNK-01) : sans accord, texte et « Donner mon accord »
 * (accès principal, case cochée) ; avec accord, score, pièces manquantes, demandes ; retrait. L'accès
 * secondaire voit le dossier mais ne donne ni ne retire l'accord. Backend simulé.
 */
const labels = fr.banking.member;
const member = { id: demoMemberIds.adjoua, company_name: 'BOULANGERIE ADJOUA', ncc: '1000001A' };
const SECONDARY = '+2250700000020';

let server: ReturnType<typeof installApiServer>;

afterEach(() => {
  server.restore();
});

function accounts(): Record<string, ApiAccount> {
  const owner = demoAccounts['+2250700000012'];
  const secondary: Membership = {
    ...owner.memberships[0],
    id: '01ms0000000000000000000u20',
    role: 'member_user',
  };

  return withBankingEnabled({
    ...demoAccounts,
    [SECONDARY]: {
      user: { ...owner.user, phone: SECONDARY, first_name: 'Koné' },
      memberships: [secondary],
    },
  });
}

async function open({
  consent = false,
  phone = '0700000012',
  membershipId = demoIds.memberOwner,
} = {}) {
  const banking = createBankingBackend({
    dossiers: [
      bankingDossier(member, demoIds.dck, {
        consents: consent ? [demoConsent({ method: 'online' })] : [],
        scores: [demoScore()],
        requests: [
          {
            id: '01req000000000000000000001',
            bank: { id: '01bank000000000000000000001', name: 'Banque Réseau' },
            purpose: 'Fonds de roulement',
            amount: 5_000_000,
            requested_on: '2026-11-20',
            status: 'submitted',
            status_label: 'Déposée',
            decision_reason: null,
            file_document_id: null,
          },
        ],
      }),
    ],
    banks: demoBanks(demoIds.dck),
  });
  server = installApiServer({ accounts: accounts(), banking });
  server.signIn(phone, membershipId);
  const session = await httpAuthApi.currentSession();
  const user = userEvent.setup({ delay: null });

  renderApp({ api: httpAuthApi, session, entry: '/adherent/bancabilite' });

  return { user };
}

function writes(suffix: string) {
  return server.requests.filter(
    (request) => request.method !== 'GET' && new URL(request.url).pathname.endsWith(suffix),
  );
}

const JOURNEY = { timeout: 20_000 };

describe('/adherent/bancabilite (10.3, F-BNK-07)', JOURNEY, () => {
  it('RG-BNK-01 · sans accord : texte, case à cocher exigée, puis accord donné en ligne', async () => {
    const { user } = await open();

    expect(await screen.findByText(labels.intro)).toBeVisible();
    expect(screen.getByText(/J’autorise mon Centre de gestion agréé/)).toBeVisible();
    // Rien du dossier sans accord en cours.
    expect(screen.queryByText(fr.banking.score.title)).toBeNull();

    await user.click(screen.getByRole('button', { name: labels.give }));
    expect(screen.getByText(labels.acceptRequired)).toBeVisible();
    expect(writes('/member/banking/consent')).toHaveLength(0);

    await user.click(screen.getByLabelText(labels.accept));
    await user.click(screen.getByRole('button', { name: labels.give }));

    expect(await screen.findByText(labels.given)).toBeVisible();
    expect(writes('/member/banking/consent')[0].body).toEqual({ accepted: true });
    expect(await screen.findByText(fr.banking.score.value('74'))).toBeVisible();
    expect(screen.getByRole('list', { name: fr.banking.tab.pieces })).toBeVisible();
    const requests = screen.getByRole('list', { name: labels.requests });
    expect(within(requests).getByText(fr.status.financing.submitted)).toBeVisible();
  });

  it('RG-BNK-01 · « Retirer mon accord » : confirmation, puis retour au texte du consentement', async () => {
    const { user } = await open({ consent: true });

    await user.click(await screen.findByRole('button', { name: labels.withdraw }));
    const dialog = await screen.findByRole('dialog', { name: labels.withdraw });
    expect(within(dialog).getByText(labels.withdrawEffects[0])).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: fr.banking.withdrawDialog.submit }),
    );

    expect(await screen.findByText(labels.withdrawn)).toBeVisible();
    expect(await screen.findByRole('button', { name: labels.give })).toBeVisible();
  });

  it('RG-ROLE-04 · l’accès secondaire voit le dossier, sans donner ni retirer l’accord', async () => {
    await open({ consent: true, phone: SECONDARY, membershipId: '01ms0000000000000000000u20' });

    expect(await screen.findByText(fr.banking.score.value('74'))).toBeVisible();
    expect(screen.queryByRole('button', { name: labels.withdraw })).toBeNull();
  });

  it('RG-ROLE-04 · sans accord, l’accès secondaire lit qu’il faut l’accès principal', async () => {
    await open({ phone: SECONDARY, membershipId: '01ms0000000000000000000u20' });

    expect(await screen.findByText(labels.secondaryNoConsent)).toBeVisible();
    expect(screen.queryByRole('button', { name: labels.give })).toBeNull();
  });
});
