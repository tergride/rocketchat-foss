import { describe, it } from 'node:test';

import { expect } from 'chai';
import proxyquire from 'proxyquire';
import sinon from 'sinon';

const findOneByImportId = sinon.stub();
const { default: RocketAdapter } = proxyquire.noCallThru().load('./RocketAdapter.ts', {
	'@rocket.chat/models': { Users: { findOneByImportId } },
	'@rocket.chat/random': {},
	'meteor/accounts-base': {},
	'./logger': { rocketLogger: { debug: sinon.stub() } },
	'../../../lib/utils/sleep': {},
	'../../lib/callbacks': {},
	'../../lib/messages/sendMessage': {},
	'../../lib/rooms/createRoom': {},
	'../../lib/users/setUserAvatar': {},
	'../../lib/utils/getURL': {},
	'../../settings': {},
}) as typeof import('./RocketAdapter');

describe('RocketAdapter.convertSlackMsgTxtToRocketTxtFormat', () => {
	it('resolves repeated mentions once and leaves unknown users intact', async () => {
		const adapter = new RocketAdapter({});
		findOneByImportId.withArgs('U1').resolves({ username: 'alice' });
		findOneByImportId.withArgs('U2').resolves(null);

		const text = await adapter.convertSlackMsgTxtToRocketTxtFormat('<@U1> <@U1|first> <@U2> <!here>');

		expect(text).to.equal('@alice @alice <@U2> @here');
		sinon.assert.calledTwice(findOneByImportId);
	});
});
