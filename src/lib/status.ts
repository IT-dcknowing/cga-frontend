import { fr } from '@/lib/i18n/fr';

/**
 * Tons des statuts (04-UX-UI §2.1) : vert favorable, orange à traiter, rouge bloquant,
 * gris neutre, bleu référence externe. Aucun composant ne choisit sa couleur lui-même.
 */
export type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

const TONES = {
  member: {
    draft: 'warning',
    active: 'success',
    radiation_pending: 'warning',
    radiated: 'danger',
    closed: 'neutral',
  },
  pieces: {
    pending: 'warning',
    complete: 'success',
  },
  /** Une pièce du dossier (F-PJ-01) : attendue ou expirée, à traiter. */
  piece: {
    expected: 'warning',
    received: 'success',
    expired: 'danger',
    not_applicable: 'neutral',
  },
  /** Ligne d'un import (RG-IMP-02) : importée, en brouillon (champs manquants) ou rejetée. */
  importRow: {
    imported: 'success',
    draft: 'warning',
    rejected: 'danger',
  },
  /** Import en file « imports » : en attente, en cours, terminé, échoué. */
  importBatch: {
    queued: 'neutral',
    processing: 'warning',
    done: 'success',
    failed: 'danger',
  },
  /** Export Excel en file « imports » (F-EXP-01) : en attente, en cours, prêt, en échec. */
  export: {
    queued: 'neutral',
    processing: 'warning',
    done: 'success',
    failed: 'danger',
  },
  /** Somme due (F-PAY-01) : impayée en rouge (RG-PAY-03), sans sanction automatique. */
  charge: {
    due: 'warning',
    partial: 'warning',
    paid: 'success',
    overdue: 'danger',
    cancelled: 'neutral',
  },
  /** Paiement (F-PAY-02, 03) : déclaré par l'adhérent, à confirmer par le CGA. */
  payment: {
    pending_confirmation: 'warning',
    confirmed: 'success',
    rejected: 'danger',
  },
  /** Document émis (RG-DOC-05, F-DOC-03) : en production, valide, annulé, en échec. */
  document: {
    generating: 'warning',
    valid: 'success',
    cancelled: 'danger',
    failed: 'danger',
  },
  /** Accès en ligne d'un adhérent ou d'un agent (`memberships.status`). */
  access: {
    invited: 'warning',
    active: 'success',
    read_only: 'neutral',
    disabled: 'neutral',
  },
  regime: {
    RME: 'neutral',
    TEE: 'neutral',
    RSI: 'neutral',
    RNI: 'neutral',
  },
  /** CGA du registre (`organizations.status`) : un CGA résilié est clos, en gris. */
  organization: {
    active: 'success',
    suspended: 'danger',
    terminated: 'neutral',
  },
  /** F-ORG-05 : « Non abonné » et « Essai » en gris (§2.1). */
  subscription: {
    none: 'neutral',
    trial: 'neutral',
    active: 'success',
    terminated: 'neutral',
  },
  /** L'agrément en cours reste à traiter (RG-ORG-03) ; retiré, il bloque (F-ORG-07). */
  agreement: {
    pending: 'warning',
    granted: 'success',
    withdrawn: 'danger',
  },
  /** Secteur proposé par un CGA, à fusionner dans un secteur validé (RG-REF-01). */
  sector: {
    validated: 'success',
    proposed: 'warning',
    rejected: 'danger',
    merged: 'neutral',
  },
  /** Donnée de référence provisoire, remplaçable par un fichier (RG-DATA-01). */
  dataStatus: {
    provisional: 'warning',
    validated: 'success',
  },
  /** Statut FNE d'une facture (RG-FNE-01 à 04) : seule une facture certifiée se remet. */
  invoice: {
    draft: 'warning',
    pending_certification: 'warning',
    certified: 'success',
    rejected: 'danger',
    cancelled: 'neutral',
  },
  /** Cotisation d'un CGA au CNCGA (RG-COT-04) : impayée en rouge, sans suspension automatique. */
  dues: {
    due: 'warning',
    partial: 'warning',
    paid: 'success',
    unpaid: 'danger',
  },
  /** Envoi groupé (F-COM-03, RG-COM-01) : en attente de validation du gérant au-delà du seuil. */
  campaign: {
    draft: 'warning',
    pending_approval: 'warning',
    approved: 'success',
    sending: 'warning',
    sent: 'success',
    rejected: 'danger',
  },
  /** Rapport trimestriel (F-RPT-04) : Brouillon → Généré → Transmis → Accusé reçu. */
  report: {
    draft: 'warning',
    generated: 'warning',
    transmitted: 'success',
    acknowledged: 'success',
  },
  /** Préoccupation (PRD M10) : ouverte ou en examen à traiter (orange), traitée en vert, rejetée en rouge. */
  concern: {
    open: 'warning',
    in_review: 'warning',
    resolved: 'success',
    rejected: 'danger',
  },
  /** Formation (F-FOR-01) : brouillon en orange, publiée en vert, terminée en gris (« Clôturée »), annulée en rouge. */
  training: {
    draft: 'warning',
    published: 'success',
    cancelled: 'danger',
    completed: 'neutral',
  },
  /** Inscription (RG-FOR-03, 05) : à valider ou en liste d'attente en orange, refusée en rouge. */
  trainingRegistration: {
    pending_approval: 'warning',
    registered: 'success',
    waitlisted: 'warning',
    cancelled: 'neutral',
    rejected: 'danger',
  },
  /** Paiement d'une formation payante (RG-FOR-06) : à payer en orange, encaissement hors plateforme. */
  trainingPayment: {
    not_applicable: 'neutral',
    to_pay: 'warning',
    paid: 'success',
  },
  /** Annonce reçue (F-COM-01, 02) : nouvelle à lire en orange, lue en gris. */
  announcement: {
    unread: 'warning',
    read: 'neutral',
  },
  /** Rapport vu du réseau (RG-RPT-04, RG-RPT-07) : retard en orange, hors délai réglementaire en rouge. */
  networkReport: {
    acknowledged: 'success',
    transmitted: 'success',
    legally_late: 'danger',
    late: 'warning',
    not_transmitted: 'neutral',
  },
  /** Échéance d'une obligation (RG-OBL-07) : à faire ou à payer en orange, réglée en vert. */
  obligation: {
    todo: 'warning',
    done: 'success',
    to_pay: 'warning',
    partially_paid: 'warning',
    paid: 'success',
    not_established: 'warning',
    in_progress: 'warning',
    established: 'success',
    cancelled: 'neutral',
  },
  /** Dossier bancaire (RG-BNK-02) : incomplet ou pièces expirées, à traiter. */
  bankingDossier: {
    complete: 'success',
    incomplete: 'warning',
    expired: 'danger',
  },
  bankingPiece: {
    available: 'success',
    missing: 'warning',
    expired: 'danger',
  },
  /** Note du score (F-BNK-03) : une aide à la préparation, jamais une décision. */
  grade: {
    A: 'success',
    B: 'warning',
    C: 'danger',
  },
  financing: {
    preparing: 'neutral',
    // Le bleu est réservé aux plateformes externes : une demande déposée attend la réponse de la banque.
    submitted: 'warning',
    granted: 'success',
    rejected: 'danger',
  },
} as const satisfies Record<keyof typeof fr.status, Record<string, Tone>>;

export type StatusDomain = keyof typeof TONES;
export type StatusCode<D extends StatusDomain> = keyof (typeof TONES)[D] & string;

/** Ton et libellé d'un statut ; un code inconnu (nouveau côté API) reste lisible, en gris. */
export function describeStatus(domain: StatusDomain, code: string): { tone: Tone; label: string } {
  const tones: Record<string, Tone> = TONES[domain];
  const labels: Record<string, string> = fr.status[domain];

  return code in tones
    ? { tone: tones[code], label: labels[code] }
    : { tone: 'neutral', label: code };
}
