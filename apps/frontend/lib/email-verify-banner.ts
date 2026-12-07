/** Set when the "confirm your email" banner is closed; the layout skips it while present. */
export const VERIFY_BANNER_DISMISSED_COOKIE = 'billanta_verify_banner_dismissed';

/** Closed means a week of quiet, then one more reminder. */
export const VERIFY_BANNER_DISMISS_SECONDS = 7 * 24 * 60 * 60;
