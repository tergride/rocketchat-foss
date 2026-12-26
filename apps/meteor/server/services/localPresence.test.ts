import { describe, it } from 'node:test';

import { expect } from 'chai';
import proxyquire from 'proxyquire';

const { Presence }: typeof import('./localPresence') = proxyquire.noCallThru().load('./localPresence', {
	'@rocket.chat/core-services': { ServiceClassInternal: class {} },
	'@rocket.chat/models': { Users: { findOneById: async () => null } },
	'@rocket.chat/ddp-server': {},
	'../lib/logger/system': {},
	'../lib/realtime/sessions': {},
	'../startup/presenceTroubleshoot': {},
});

describe('local presence connection counts', () => {
	it('counts distinct sessions, handles reconnects and preserves the peak until reset', async () => {
		const presence = new Presence();
		await Promise.all([
			presence.newConnection('one', 'a'),
			presence.newConnection('one', 'a'),
			presence.newConnection('one', 'b'),
			presence.updateConnection('two', 'c'),
		]);
		await presence.updateConnection('two', 'c');
		expect(presence.getConnectionCount()).to.deep.equal({ current: 3, max: 3 });

		await presence.removeConnection('one', 'a');
		await presence.removeConnection('one', 'a');
		await presence.removeConnection('one', 'c');
		expect(presence.getConnectionCount()).to.deep.equal({ current: 2, max: 3 });
		expect(presence.getPeakConnections(true)).to.equal(3);
		expect(presence.getConnectionCount()).to.deep.equal({ current: 2, max: 2 });

		await presence.newConnection('one', 'a');
		await Promise.all([
			presence.removeConnection('one', 'a'),
			presence.removeConnection('one', 'b'),
			presence.removeConnection('two', 'c'),
		]);
		expect(presence.getConnectionCount()).to.deep.equal({ current: 0, max: 3 });
	});
});
