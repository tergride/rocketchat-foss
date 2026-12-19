const MAX_TIMEOUT = 2 ** 31 - 1;
const RESET_MARGIN_MS = 100;

export const getSubscriptionRetryDelay = (error: unknown): number | undefined => {
	if (!error || typeof error !== 'object' || !('error' in error) || error.error !== 'too-many-requests' || !('details' in error)) {
		return;
	}

	const { details } = error;
	if (!details || typeof details !== 'object' || !('timeToReset' in details)) {
		return;
	}

	const { timeToReset } = details;
	if (typeof timeToReset !== 'number' || !Number.isFinite(timeToReset) || timeToReset < 0 || timeToReset > MAX_TIMEOUT - RESET_MARGIN_MS) {
		return;
	}

	// Cross the end of the server's window even if the remaining time was rounded down.
	return Math.max(1000, Math.ceil(timeToReset) + RESET_MARGIN_MS);
};
