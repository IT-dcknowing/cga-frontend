import type { FlowApp } from '@/features/flow-tools/lib/flow-apps';
import { http } from '@/lib/http';
import type { ApiItem } from '@/lib/query';

/** Réponse de `GET /flow/{app}/{flowId}/link` (`FlowLinkResource`, décision 0025). */
export type FlowLink = { app: FlowApp; link: string };

/**
 * Lien d'accès du dossier dans une application Flow : le serveur le demande au service de
 * l'application avec l'identifiant du dossier (`rhflow_id`…). Un 502 (application injoignable ou
 * adresse non réglée) est annoncé par l'écran, avec le nom de l'application.
 */
export async function fetchFlowLink(app: FlowApp, flowId: string): Promise<string> {
  const { data } = await http.get<ApiItem<FlowLink>>(
    `/flow/${app}/${encodeURIComponent(flowId)}/link`,
    { skipErrorToast: [502] },
  );

  return data.data.link;
}
