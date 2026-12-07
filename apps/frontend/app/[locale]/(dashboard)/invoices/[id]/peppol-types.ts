export type PeppolState = {
  /** The company's own Peppol address from its IDs (`0208:0202239951`), null when they are missing. */
  participantId: string | null;
  registration: 'none' | 'pending' | 'registered';
  /** The provider's page where the owner finishes a pending registration. */
  actionUrl: string | null;
  /** The latest transmission of this document, if any. */
  current: { status: string; statusReason: string | null; receiverParticipantId: string } | null;
};
