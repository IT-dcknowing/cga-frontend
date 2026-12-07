import type { Member } from '@/features/members/api/members-api';

/** Écran « Suivi des adhérents » de l'espace CGA. */
export const flowToolsRoutes = {
  list: '/cga/suivi-adherents',
} as const;

/**
 * Applications Flow de DC-KNOWING ouvertes depuis « Suivi des adhérents » (décision 0025) : valeurs
 * du paramètre `{app}` de `GET /flow/{app}/{flowId}/link`. Legal Flow n'est pas encore relié : il
 * n'a pas de clé, son bouton reste grisé.
 */
export const FLOW_APPS = ['sellflow', 'comptaflow', 'rhflow'] as const;
export type FlowApp = (typeof FLOW_APPS)[number];

/** Identifiants Flow d'un dossier, renvoyés par `MemberResource`. */
export type FlowIds = Pick<Member, 'rhflow_id' | 'sellflow_id' | 'comptaflow_id'>;

/** Identifiant du dossier dans l'application (`rhflow_id`…), ou `null` s'il n'est pas renseigné. */
export function flowIdOf(member: FlowIds, app: FlowApp): string | null {
  const id = member[`${app}_id`]?.trim() ?? '';

  return id === '' ? null : id;
}

/** Adresse absolue en `http(s)`, sans espace. */
const WEB_LINK = /^https?:\/\/[^\s/?#]+[^\s]*$/i;

/** Vrai pour un lien web : un `javascript:` ou un `data:` ne s'ouvre jamais (OWASP A03). */
export function isWebLink(link: string): boolean {
  return WEB_LINK.test(link);
}

/**
 * Ouvre dans un nouvel onglet le lien que `load` obtient du serveur. L'onglet est ouvert dès le
 * clic, sinon le navigateur bloquerait une fenêtre ouverte après l'attente de la réponse, puis dirigé
 * vers le lien ; il est refermé si le lien n'arrive pas. L'onglet n'a pas accès à CGA Connect
 * (`opener` coupé). Seul un lien web est suivi.
 */
export async function openLinkInNewTab(
  load: () => Promise<string>,
  opener: Pick<Window, 'open'> = window,
): Promise<void> {
  const tab = opener.open('', '_blank');

  if (tab !== null) {
    tab.opener = null;
  }

  try {
    const link = await load();

    if (!isWebLink(link)) {
      throw new Error('Le lien renvoyé n’est pas un lien web.');
    }

    if (tab === null) {
      // Onglet bloqué au clic : dernier essai, sans lien avec CGA Connect.
      opener.open(link, '_blank', 'noopener,noreferrer');
    } else {
      tab.location.replace(link);
    }
  } catch (error) {
    tab?.close();
    throw error;
  }
}
