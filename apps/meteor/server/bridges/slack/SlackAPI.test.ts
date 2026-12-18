import { rejects } from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { expect } from 'chai';
import proxyquire from 'proxyquire';
import sinon from 'sinon';

const fetch = sinon.stub();
const { SlackAPI } = proxyquire.noCallThru().load('./SlackAPI.ts', {
	'@rocket.chat/server-fetch': { serverFetch: fetch },
}) as typeof import('./SlackAPI');

const page = (data: unknown, status = 200) => ({ status, ok: status === 200, json: async () => data });

describe('SlackAPI.getMembers', () => {
	const api = new SlackAPI('test-token');

	beforeEach(() => {
		fetch.reset();
	});

	it('follows cursors even across short pages and returns each member once', async () => {
		fetch.onFirstCall().resolves(page({ ok: true, members: ['U1'], response_metadata: { next_cursor: 'next' } }));
		fetch.onSecondCall().resolves(page({ ok: true, members: ['U1', 'U2'], response_metadata: { next_cursor: '' } }));

		expect(await api.getMembers('C1')).to.deep.equal(['U1', 'U2']);
		sinon.assert.calledTwice(fetch);
		sinon.assert.calledWith(
			fetch.firstCall,
			'https://slack.com/api/conversations.members',
			sinon.match({ params: { channel: 'C1', limit: 100 } }),
		);
		sinon.assert.calledWith(
			fetch.secondCall,
			'https://slack.com/api/conversations.members',
			sinon.match({ params: { channel: 'C1', cursor: 'next' } }),
		);
	});

	it('handles a channel without members or a cursor', async () => {
		fetch.resolves(page({ ok: true, members: [] }));
		expect(await api.getMembers('C1')).to.deep.equal([]);
		sinon.assert.calledOnce(fetch);
	});

	it('rejects repeated cursors instead of fetching the same page indefinitely', async () => {
		fetch.resolves(page({ ok: true, members: ['U1'], response_metadata: { next_cursor: 'same' } }));
		await rejects(api.getMembers('C1'), /repeated member list cursor/);
		sinon.assert.calledTwice(fetch);
	});

	it('does not import partial results when Slack rejects a later page', async () => {
		fetch.onFirstCall().resolves(page({ ok: true, members: ['U1'], response_metadata: { next_cursor: 'next' } }));
		fetch.onSecondCall().resolves(page({ ok: false, error: 'missing_scope' }));
		await rejects(api.getMembers('C1'), /Invalid Slack member list/);
	});

	it('rejects invalid IDs and HTTP errors', async () => {
		fetch.onFirstCall().resolves(page({ ok: true, members: [null] }));
		fetch.onSecondCall().resolves(page({}, 429));
		await rejects(api.getMembers('C1'), /Invalid Slack member list/);
		await rejects(api.getMembers('C1'), /request failed/);
	});
});
