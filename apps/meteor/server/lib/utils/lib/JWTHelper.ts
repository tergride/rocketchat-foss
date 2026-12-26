import { SignJWT, jwtVerify } from 'jose';

// Match the key bytes used by r17 when verifying existing file links, including hex secrets.
const fileKey = (secret: string) => Buffer.from(secret, secret.length % 2 === 0 && /^[a-f0-9]+$/i.test(secret) ? 'hex' : 'latin1');

export const generateJWT = async (context: Record<string, unknown>, secret: string, options?: { aud?: string }): Promise<string> => {
	const now = Math.floor(Date.now() / 1000);
	return new SignJWT({ context })
		.setProtectedHeader({ typ: 'JWT', alg: 'HS256' })
		.setIssuedAt(now)
		.setNotBefore(now)
		.setExpirationTime(now + 3600)
		.setAudience(options?.aud || 'RocketChat')
		.sign(fileKey(secret));
};

export const validateAndDecodeJWT = async (
	jwt: string,
	secret: string,
	options?: { aud?: string },
): Promise<Record<string, unknown> | null> => {
	if (!jwt || !secret) {
		return null;
	}

	try {
		const { payload } = await jwtVerify(jwt, fileKey(secret), { algorithms: ['HS256'] });
		const { context } = payload;
		if (payload.aud !== (options?.aud || 'RocketChat') || !context || typeof context !== 'object' || Array.isArray(context)) {
			return null;
		}

		return context as Record<string, unknown>;
	} catch {
		return null;
	}
};
