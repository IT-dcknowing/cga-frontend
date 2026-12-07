import { CalendarCheck, FileSpreadsheet, Upload, Wallet } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router';
import { authRoutes, spaces, type SpaceKind } from '@/features/auth/lib/destination';
import { ActivationPage } from '@/features/auth/pages/activation-page';
import { CgaBankingPage } from '@/features/banking/pages/cga-banking-page';
import { MemberBankingPage } from '@/features/banking/pages/member-banking-page';
import { ChooseSpacePage } from '@/features/auth/pages/choose-space-page';
import { ForgottenPasswordPage } from '@/features/auth/pages/forgotten-password-page';
import { LoginPage } from '@/features/auth/pages/login-page';
import { ProfilePage } from '@/features/auth/pages/profile-page';
import {
  AnySpaceLayout,
  CgaLayout,
  CncgaLayout,
  MemberLayout,
  PlatformLayout,
  RequireMenuEntry,
  RequireSession,
} from '@/features/auth/session/guards';
import { ClosingPage } from '@/features/closing/pages/closing-page';
import { MemberClosingPage } from '@/features/closing/pages/member-closing-page';
import { CommunicationsPage } from '@/features/communications/pages/communications-page';
import { ConcernPage } from '@/features/concerns/pages/concern-page';
import {
  CgaConcernsPage,
  MemberMessagesPage,
  NetworkConcernsPage,
} from '@/features/concerns/pages/concerns-pages';
import { NewCampaignPage } from '@/features/communications/pages/new-campaign-page';
import { DemoPage } from '@/features/demo/pages/demo-page';
import { CgaDuesPage } from '@/features/dues/pages/cga-dues-page';
import { NetworkDuesPage } from '@/features/dues/pages/network-dues-page';
import { ErrorScreen, RouteErrorPage } from '@/features/errors/pages/error-screen';
import type { ExportSpace } from '@/features/exports/api/exports-api';
import { exportRoutes } from '@/features/exports/lib/routes';
import { ExportsPage } from '@/features/exports/pages/exports-page';
import { flowToolsRoutes } from '@/features/flow-tools/lib/flow-apps';
import { FlowTrackingPage } from '@/features/flow-tools/pages/flow-tracking-page';
import { memberRoutes } from '@/features/members/lib/member';
import { cgaPermissionRoutes, cgaSettingsRoutes } from '@/features/cga-settings/lib/routes';
import { CgaSettingsPage } from '@/features/cga-settings/pages/cga-settings-page';
import { cncgaSettingsRoutes } from '@/features/cncga-settings/lib/routes';
import { CncgaSettingsPage } from '@/features/cncga-settings/pages/cncga-settings-page';
import { memberSpaceRoutes } from '@/features/member-space/lib/routes';
import { MemberDocumentsPage } from '@/features/member-space/pages/member-documents-page';
import { MemberFeesPage } from '@/features/member-space/pages/member-fees-page';
import { MemberHomePage } from '@/features/member-space/pages/member-home-page';
import { InvoicesPage } from '@/features/invoices/pages/invoices-page';
import { MemberImportPage } from '@/features/members/pages/member-import-page';
import { MemberPage } from '@/features/members/pages/member-page';
import { MembersPage } from '@/features/members/pages/members-page';
import { NewMemberPage } from '@/features/members/pages/new-member-page';
import { cgaMenu, cncgaMenu, memberMenu, type MenuEntry } from '@/features/navigation/menu';
import { organizationRoutes } from '@/features/organizations/lib/organization';
import { OrganizationPage } from '@/features/organizations/pages/organization-page';
import { OrganizationsPage } from '@/features/organizations/pages/organizations-page';
import { PendingPage } from '@/features/pending/pages/pending-page';
import { RolePermissionsPage } from '@/features/permissions/pages/role-permissions-page';
import { UserPermissionsPage } from '@/features/permissions/pages/user-permissions-page';
import { VerificationPage } from '@/features/verification/pages/verification-page';
import { InternalPage } from '@/features/internal/pages/internal-page';
import { PlanningPage } from '@/features/obligations/pages/planning-page';
import { MemberObligationsPage } from '@/features/member-space/pages/member-obligations-page';
import { platformRoutes } from '@/features/platform/lib/routes';
import { PlatformPage } from '@/features/platform/pages/platform-page';
import { reportRoutes } from '@/features/reports/lib/routes';
import { NetworkReportsPage } from '@/features/reports/pages/network-reports-page';
import { ReportPage } from '@/features/reports/pages/report-page';
import { ReportsPage } from '@/features/reports/pages/reports-page';
import { MemberTrainingsPage } from '@/features/trainings/pages/member-trainings-page';
import { NetworkTrainingPage } from '@/features/trainings/pages/network-training-page';
import { TrainingPage } from '@/features/trainings/pages/training-page';
import {
  CgaTrainingsPage,
  EditTrainingPage,
  NetworkTrainingsPage,
  NewTrainingPage,
} from '@/features/trainings/pages/trainings-pages';
import { NetworkCommunicationsPage } from '@/features/announcements/pages/announcements-pages';
import {
  CgaDashboardPage,
  NetworkDashboardPage,
} from '@/features/statistics/pages/dashboard-pages';
import {
  CgaStatisticsPage,
  NetworkStatisticsPage,
} from '@/features/statistics/pages/statistics-pages';
import { fr } from '@/lib/i18n/fr';
import { permissionCodes } from '@/lib/reference/permissions';

/*
 * Routes de l'application (03-APPFLOW §1, §2, §7). Les écrans publics s'affichent sans session ;
 * chaque espace a sa coque (`CncgaLayout`, `CgaLayout`, `MemberLayout`, 02-TRD §5.2) qui exige une
 * session et l'espace actif correspondant. Les entrées de menu dont l'écran n'est pas encore construit
 * affichent l'écran d'attente, dans la coque et sous le même contrôle de droit que l'écran final.
 */

/** Écran construit d'une entrée de menu, et ses sous-pages (fiche…), sous le droit de l'entrée. */
type MenuScreen = { element: ReactNode; children?: RouteObject[] };

function menuRoutes(entries: MenuEntry[], screens: Record<string, MenuScreen> = {}): RouteObject[] {
  return entries.map((entry) => {
    const screen = screens[entry.path] as MenuScreen | undefined;

    return {
      path: entry.path,
      element: (
        <RequireMenuEntry entry={entry}>
          <Outlet />
        </RequireMenuEntry>
      ),
      children: [
        { index: true, element: screen?.element ?? <PendingPage title={entry.label} /> },
        ...(screen?.children ?? []),
      ],
    };
  });
}

const cncgaScreens: Record<string, MenuScreen> = {
  [organizationRoutes.list]: {
    element: <OrganizationsPage />,
    children: [{ path: ':id', element: <OrganizationPage /> }],
  },
  [cncgaSettingsRoutes.root]: { element: <CncgaSettingsPage /> },
  '/cncga/cotisations': { element: <NetworkDuesPage /> },
  '/cncga/rapports': { element: <NetworkReportsPage /> },
  '/cncga/preoccupations': {
    element: <NetworkConcernsPage />,
    children: [{ path: ':id', element: <ConcernPage space="network" /> }],
  },
  '/cncga/tableau-de-bord': { element: <NetworkDashboardPage /> },
  '/cncga/statistiques': { element: <NetworkStatisticsPage /> },
  '/cncga/communications': { element: <NetworkCommunicationsPage /> },
  '/cncga/formations': {
    element: <NetworkTrainingsPage />,
    children: [
      { path: 'nouvelle', element: <NewTrainingPage space="network" /> },
      { path: ':id', element: <TrainingPage space="network" /> },
      { path: ':id/modifier', element: <EditTrainingPage space="network" /> },
    ],
  },
};

const cgaScreens: Record<string, MenuScreen> = {
  '/cga/tableau-de-bord': { element: <CgaDashboardPage /> },
  '/cga/statistiques': { element: <CgaStatisticsPage /> },
  '/cga/echeances': { element: <PlanningPage /> },
  '/cga/gestion-interne': { element: <InternalPage /> },
  // Bancabilité (étape 10.3) : seulement dans un CGA qui l'a activée (entrée de menu « requiresBanking »).
  '/cga/bancabilite': { element: <CgaBankingPage /> },
  '/cga/cloture': { element: <ClosingPage /> },
  '/cga/preoccupations': {
    element: <CgaConcernsPage />,
    children: [{ path: ':id', element: <ConcernPage space="cga" /> }],
  },
  '/cga/formations': {
    element: <CgaTrainingsPage />,
    children: [
      { path: 'nouvelle', element: <NewTrainingPage space="cga" /> },
      { path: 'reseau/:id', element: <NetworkTrainingPage /> },
      { path: ':id', element: <TrainingPage space="cga" /> },
      { path: ':id/modifier', element: <EditTrainingPage space="cga" /> },
    ],
  },
  [reportRoutes.list]: {
    element: <ReportsPage />,
    children: [{ path: ':id', element: <ReportPage /> }],
  },
  '/cga/factures': { element: <InvoicesPage /> },
  '/cga/cotisation': { element: <CgaDuesPage /> },
  '/cga/communications': {
    element: <CommunicationsPage />,
    children: [{ path: 'nouveau', element: <NewCampaignPage /> }],
  },
  [cgaSettingsRoutes.root]: {
    element: <CgaSettingsPage />,
    children: [
      {
        path: 'droits/:role',
        element: (
          <RolePermissionsPage
            level="cga"
            back={cgaPermissionRoutes.rolesTab}
            userPath={cgaPermissionRoutes.user}
          />
        ),
      },
      {
        path: 'utilisateurs/:id',
        element: <UserPermissionsPage scope="cga" back={cgaPermissionRoutes.usersTab} />,
      },
    ],
  },
  [flowToolsRoutes.list]: { element: <FlowTrackingPage /> },
  [memberRoutes.list]: {
    element: <MembersPage />,
    children: [
      { path: 'nouveau', element: <NewMemberPage /> },
      { path: ':id', element: <MemberPage /> },
    ],
  },
};

const memberScreens: Record<string, MenuScreen> = {
  [spaces.member.home]: { element: <MemberHomePage /> },
  '/adherent/bancabilite': { element: <MemberBankingPage /> },
  [memberSpaceRoutes.documents]: { element: <MemberDocumentsPage /> },
  [memberSpaceRoutes.obligations]: { element: <MemberObligationsPage /> },
  '/adherent/messages': {
    element: <MemberMessagesPage />,
    children: [{ path: ':id', element: <ConcernPage space="member" /> }],
  },
  '/adherent/formations': { element: <MemberTrainingsPage /> },
};

/** Écrans de l'espace adhérent hors de son menu (honoraires, depuis l'accueil), sous leur droit. */
const memberPages: RouteObject[] = [
  {
    path: memberSpaceRoutes.fees,
    element: (
      <RequireMenuEntry
        entry={{
          path: memberSpaceRoutes.fees,
          label: fr.memberSpace.fees.title,
          icon: Wallet,
          permissions: [permissionCodes.member.payments],
        }}
      >
        <MemberFeesPage />
      </RequireMenuEntry>
    ),
  },
  {
    // Ouvert depuis les rappels de la campagne de clôture (03-APPFLOW §5.2), hors du menu §5.1.
    path: memberSpaceRoutes.closing,
    element: (
      <RequireMenuEntry
        entry={{
          path: memberSpaceRoutes.closing,
          label: fr.closing.memberSpace.title,
          icon: CalendarCheck,
          permissions: [permissionCodes.member.closing],
        }}
      >
        <MemberClosingPage />
      </RequireMenuEntry>
    ),
  },
];

/**
 * « Mes exports » (F-EXP-01, étape 8.6), hors du menu : ouvert par la notification « Export prêt »
 * (`/cncga/exports/:id`, `/cga/exports/:id`), sous le droit d'exporter.
 */
function exportPages(space: ExportSpace): RouteObject[] {
  const path = exportRoutes.list(space);

  return [
    {
      path,
      element: (
        <RequireMenuEntry
          entry={{
            path,
            label: fr.exports.page.title,
            icon: FileSpreadsheet,
            permissions: [permissionCodes.cga.exports],
          }}
        >
          <Outlet />
        </RequireMenuEntry>
      ),
      children: [
        { index: true, element: <ExportsPage space={space} /> },
        { path: ':id', element: <ExportsPage space={space} /> },
      ],
    },
  ];
}

/** Écrans d'un espace hors de son menu (import du portefeuille), sous leur propre droit. */
const cgaPages: RouteObject[] = [
  {
    path: memberRoutes.import,
    element: (
      <RequireMenuEntry
        entry={{
          path: memberRoutes.import,
          label: fr.members.import.title,
          icon: Upload,
          permissions: [permissionCodes.cga.membersImport],
        }}
      >
        <MemberImportPage />
      </RequireMenuEntry>
    ),
  },
];

/**
 * Routes d'un espace : sa coque, puis ses écrans. Une erreur levée par un écran (403, 404 de l'API)
 * s'affiche dans la coque ; une adresse inconnue de l'espace donne « Élément introuvable ».
 */
function spaceRoute(space: SpaceKind, Layout: ComponentType, children: RouteObject[]): RouteObject {
  const { prefix, home } = spaces[space];

  return {
    path: prefix,
    element: <Layout />,
    children: [
      {
        errorElement: <RouteErrorPage />,
        children: [
          ...(prefix === home ? [] : [{ index: true, element: <Navigate to={home} replace /> }]),
          ...children,
          { path: '*', element: <ErrorScreen kind="notFound" /> },
        ],
      },
    ],
  };
}

export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/', element: <Navigate to={authRoutes.login} replace /> },
      { path: authRoutes.login, element: <LoginPage /> },
      { path: authRoutes.forgottenPassword, element: <ForgottenPasswordPage /> },
      { path: authRoutes.activation, element: <ActivationPage /> },
      // Vérification publique d'un document par son QR code (F-DOC-04), sans compte.
      { path: '/verifier/:jeton', element: <VerificationPage /> },
      {
        path: authRoutes.chooseSpace,
        element: (
          <RequireSession>
            <ChooseSpacePage />
          </RequireSession>
        ),
      },
      {
        element: <AnySpaceLayout />,
        children: [
          {
            errorElement: <RouteErrorPage />,
            children: [{ path: authRoutes.profile, element: <ProfilePage /> }],
          },
        ],
      },
      spaceRoute('platform', PlatformLayout, [
        { index: true, element: <PlatformPage /> },
        {
          path: 'droits/:role',
          element: <RolePermissionsPage level="network" back={platformRoutes.rolesTab} />,
        },
        {
          path: 'utilisateurs/:id',
          element: <UserPermissionsPage scope="network" back={platformRoutes.usersTab} />,
        },
      ]),
      spaceRoute('cncga', CncgaLayout, [
        ...menuRoutes(cncgaMenu, cncgaScreens),
        ...exportPages('network'),
      ]),
      spaceRoute('cga', CgaLayout, [
        ...menuRoutes(cgaMenu, cgaScreens),
        ...cgaPages,
        ...exportPages('cga'),
      ]),
      spaceRoute('member', MemberLayout, [
        ...menuRoutes(memberMenu, memberScreens),
        ...memberPages,
      ]),
      // Page de démonstration des composants de l'étape 0.4.
      { path: '/demo', element: <DemoPage /> },
      { path: '*', element: <ErrorScreen kind="notFound" /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
