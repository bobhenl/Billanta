import 'server-only';
import { apiFetch } from '@/lib/api-client';
import type { PeppolState } from './peppol-types';

type Capability = {
  enabled: boolean;
  profile: { participantId: string | null; sendable: boolean } | null;
  participant: { participantId: string; status: string; actionUrl: string | null; lastError: string | null } | null;
};

type Status = { current: { status: string; statusReason: string | null; receiverParticipantId: string } | null };

/**
 * What the invoice detail needs for "Send via Peppol", or null when the
 * deployment has no provider or the company's country cannot send. Fails
 * soft: Peppol is an extra, never a reason for the page not to render.
 */
export async function loadPeppol(invoiceId: string): Promise<PeppolState | null> {
  const capability = await apiFetch<Capability>('/api/v1/tenants/me/einvoicing').catch(() => null);
  if (!capability?.enabled || !capability.profile?.sendable) return null;
  const status = await apiFetch<Status>(`/api/v1/invoices/${invoiceId}/einvoice`).catch(() => null);
  const participant = capability.participant;
  return {
    participantId: capability.profile.participantId,
    registration: participant?.status === 'registered' ? 'registered' : participant?.status === 'pending' ? 'pending' : 'none',
    actionUrl: participant?.actionUrl ?? null,
    current: status?.current ?? null
  };
}
