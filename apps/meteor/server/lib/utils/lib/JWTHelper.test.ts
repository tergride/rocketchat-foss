import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';

import { expect } from 'chai';

import { generateJWT, validateAndDecodeJWT } from './JWTHelper';

const context = { rid: 'room', userId: 'user', fileId: 'file' };
const secret = 'fixture-only';
const now = () => Math.floor(Date.now() / 1000);

// Model the r17 verifier independently of jose. Only synthetic keys are used here.
const sign = (data: string, key: Buffer) => createHmac('sha256', key).update(data).digest('base64url');
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const fixture = (claims: object, key = Buffer.from(secret), alg = 'HS256') => {
	const data = [
		encode({ typ: 'JWT', alg }),
		encode({ iat: now(), nbf: now(), exp: now() + 3600, aud: 'RocketChat', context, ...claims }),
	].join('.');
	return [data, sign(data, key)].join('.');
};

describe('File link JWT', () => {
	for (const [label, value, key] of [
		['ordinary', secret, Buffer.from(secret)],
		['even-length hex', 'AbC12345', Buffer.from('AbC12345', 'hex')],
		['odd-length hex', '123ab', Buffer.from('123ab')],
		['non-ASCII', 'ключ-☀', Buffer.from('ключ-☀', 'latin1')],
	] as const) {
		it(`accepts an existing link and produces a rollback-compatible signature for an ${label} key`, async () => {
			expect(await validateAndDecodeJWT(fixture({}, key), value)).to.deep.equal(context);
			const before = now();
			const token = await generateJWT(context, value);
			const [header, payload, signature] = token.split('.');
			expect(signature).to.equal(sign([header, payload].join('.'), key));
			expect(JSON.parse(Buffer.from(header, 'base64url').toString())).to.deep.equal({ typ: 'JWT', alg: 'HS256' });
			const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
			expect(claims.iat).to.be.within(before, now());
			expect(claims).to.deep.equal({ aud: 'RocketChat', iat: claims.iat, nbf: claims.iat, exp: claims.iat + 3600, context });
			expect(await validateAndDecodeJWT(token, value)).to.deep.equal(context);
		});
	}

	it('accepts only the requested audience', async () => {
		const token = await generateJWT(context, secret, { aud: 'custom' });
		expect(await validateAndDecodeJWT(token, secret, { aud: 'custom' })).to.deep.equal(context);
		expect(await validateAndDecodeJWT(token, secret)).to.equal(null);
		expect(await validateAndDecodeJWT(fixture({ aud: ['RocketChat'] }), secret)).to.equal(null);
	});

	it('rejects expired links and links not yet valid', async () => {
		expect(await validateAndDecodeJWT(fixture({ exp: now() }), secret)).to.equal(null);
		expect(await validateAndDecodeJWT(fixture({ nbf: now() + 300 }), secret)).to.equal(null);
	});

	it('rejects invalid signatures, malformed tokens and missing secrets', async () => {
		expect(await validateAndDecodeJWT(fixture({}), 'another-key')).to.equal(null);
		expect(await validateAndDecodeJWT(fixture({}, Buffer.from(secret), 'HS512'), secret)).to.equal(null);
		expect(await validateAndDecodeJWT(fixture({}), '')).to.equal(null);
		expect(await validateAndDecodeJWT('', secret)).to.equal(null);
		expect(await validateAndDecodeJWT('malformed.link.token', secret)).to.equal(null);
	});

	it('rejects a missing or malformed file context', async () => {
		for (const value of [undefined, null, [], 'file']) {
			expect(await validateAndDecodeJWT(fixture({ context: value }), secret)).to.equal(null);
		}
	});
});
