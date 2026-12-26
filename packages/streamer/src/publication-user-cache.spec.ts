import { mockModel } from '@rocket.chat/models/testing';

import { getCachedUserForPublication, invalidate } from './publication-user-cache';
import type { IPublication } from './types';

const findOneById = jest.fn();
const publication = { userId: 'viewer' } as IPublication;

describe('publication user cache', () => {
	beforeAll(() => {
		mockModel('Users', { findOneById });
	});

	afterEach(() => {
		invalidate('viewer');
		findOneById.mockReset();
	});

	it.each(['missing', 'rejected'])('keeps the new lookup when an invalidated lookup is %s', async (outcome) => {
		const old = outcome === 'missing' ? Promise.resolve(null) : Promise.reject(new Error('lookup failed'));
		findOneById.mockReturnValueOnce(old).mockResolvedValue({ _id: 'viewer' });
		const previous = getCachedUserForPublication(publication);
		invalidate('viewer');
		const fresh = getCachedUserForPublication(publication);

		await Promise.allSettled([previous]);
		expect(getCachedUserForPublication(publication)).toBe(fresh);
		expect(findOneById).toHaveBeenCalledTimes(2);
	});

	it('shares pending reads but retries a missing user', async () => {
		findOneById.mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: 'viewer' });
		const pending = getCachedUserForPublication(publication);
		expect(getCachedUserForPublication(publication)).toBe(pending);
		await expect(pending).resolves.toBeNull();
		await expect(getCachedUserForPublication(publication)).resolves.toEqual({ _id: 'viewer' });
		expect(findOneById).toHaveBeenCalledTimes(2);
	});
});
