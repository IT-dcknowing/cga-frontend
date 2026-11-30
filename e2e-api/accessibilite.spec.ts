import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/*
 * Accessibilité et responsive des écrans principaux (06-IMPLEMENTATION-PLAN étape 9.7, 04-UX-UI §9,
 * WCAG 2.2 niveau AA ; décision 0021) : chaque écran, ouvert avec ses données réelles (API de
 * `VITE_API_BASE_URL`, comptes du `DemoSeeder`), est contrôlé par axe-core (règles WCAG 2.0, 2.1 et 2.2,
 * niveaux A et AA), sur ordinateur et à 375 px, sans défilement horizontal. Les contrôles manuels
 * (clavier, lecteur d'écran, zoom 200 %) complètent ce parcours.
 */
const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'Demo-Cga-2026';
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const MOBILE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 800 };

type Finding = { screen: string; rule: string; impact: string; help: string; targets: string[] };

async function signIn(page: Page, phone: string) {
  await page.goto('/connexion');
  await page.getByLabel(/Téléphone ou e-mail/).fill(phone);
  await page.getByLabel(/^Mot de passe/).fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/connexion'));
}

/** Écran chargé : titre de niveau 1 visible, plus aucun squelette de chargement (04-UX-UI §7). */
async function openScreen(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0, { timeout: 30_000 });
}

async function audit(page: Page, screen: string): Promise<Finding[]> {
  const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();

  return result.violations.map((violation) => ({
    screen,
    rule: violation.id,
    impact: violation.impact ?? 'inconnu',
    help: violation.help,
    targets: violation.nodes.slice(0, 3).map((node) => node.target.join(' ')),
  }));
}

/** Largeur du document à 375 px : aucun défilement horizontal (04-UX-UI §5.2). */
async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

async function check(
  page: Page,
  screens: string[],
  viewports: { width: number; height: number }[],
) {
  const findings: Finding[] = [];
  const overflows: string[] = [];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const path of screens) {
      const screen = `${path} (${String(viewport.width)} px)`;

      await openScreen(page, path);
      findings.push(...(await audit(page, screen)));
      if (viewport.width === MOBILE.width) {
        const overflow = await horizontalOverflow(page);

        if (overflow > 0) {
          overflows.push(`${screen} : ${String(overflow)} px de trop`);
        }
      }
    }
  }

  const report = findings.map(
    (finding) =>
      `${finding.screen} — ${finding.rule} (${finding.impact}) : ${finding.help} → ${finding.targets.join(' | ')}`,
  );

  test
    .info()
    .annotations.push({ type: 'axe', description: report.join('\n') || 'aucune violation' });
  expect(report, report.join('\n')).toEqual([]);
  expect(overflows, overflows.join('\n')).toEqual([]);
}

// Une dizaine d'écrans, en deux tailles, sur l'API de développement.
test.describe.configure({ mode: 'default', timeout: 600_000 });

test('écrans publics : connexion et mot de passe oublié', async ({ page }) => {
  await check(page, ['/connexion', '/mot-de-passe-oublie'], [DESKTOP, MOBILE]);
});

test('espace CNCGA (Présidente)', async ({ page }) => {
  await signIn(page, '0700000001');
  await check(
    page,
    [
      '/cncga/tableau-de-bord',
      '/cncga/membres',
      '/cncga/cotisations',
      '/cncga/rapports',
      '/cncga/preoccupations',
      '/cncga/formations',
      '/cncga/communications',
      '/cncga/statistiques',
      '/cncga/parametres',
      '/cncga/exports',
    ],
    [DESKTOP, MOBILE],
  );
});

test('espace CGA (gérant)', async ({ page }) => {
  await signIn(page, '0700000002');
  await check(
    page,
    [
      '/cga/tableau-de-bord',
      '/cga/adherents',
      '/cga/adherents/nouveau',
      '/cga/echeances',
      '/cga/cloture',
      '/cga/rapports',
      '/cga/factures',
      '/cga/preoccupations',
      '/cga/formations',
      '/cga/communications',
      '/cga/cotisation',
      '/cga/gestion-interne',
      '/cga/statistiques',
      '/cga/parametres',
      '/cga/exports',
    ],
    [DESKTOP, MOBILE],
  );
});

test('dossier d’un adhérent (gérant)', async ({ page }) => {
  await signIn(page, '0700000002');
  await openScreen(page, '/cga/adherents');
  await page.getByRole('row').nth(1).click();
  await page.waitForURL(/\/cga\/adherents\/[0-9a-z]+$/);
  const path = new URL(page.url()).pathname;

  await check(page, [path], [DESKTOP, MOBILE]);
});

test('espace adhérent', async ({ page }) => {
  await signIn(page, '0700000011');
  await check(
    page,
    [
      '/adherent/accueil',
      '/adherent/obligations',
      '/adherent/documents',
      '/adherent/messages',
      '/adherent/formations',
      '/adherent/cloture',
    ],
    [MOBILE, DESKTOP],
  );
});
