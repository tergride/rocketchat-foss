import { describe, it } from 'node:test';

import { expect } from 'chai';
import proxyquire from 'proxyquire';
import sinon from 'sinon';

const bridge = () => {
	const listeners = new Map<string, (value: string | boolean) => void>();
	const connect = sinon.stub().resolves();
	const disconnect = sinon.stub().resolves();
	const logger = { debug: sinon.stub(), info: sinon.stub(), error: sinon.stub() };
	const { SlackBridge } = proxyquire.noCallThru().load('./slackbridge', {
		'lodash': { debounce: () => sinon.stub() },
		'./RocketAdapter': sinon.stub().returns({ clearSlackAdapters: sinon.stub(), addSlack: sinon.stub(), disconnect: sinon.stub() }),
		'./SlackAdapter': sinon.stub().returns({ setRocket: sinon.stub(), connect, disconnect }),
		'./logger': { classLogger: logger, connLogger: logger },
		'../../settings': { settings: { watch: listeners.set.bind(listeners), get: () => false } },
	});
	const set = (key: string, value: string | boolean) => listeners.get(`SlackBridge_${key}`)?.(value);
	set('BotToken', 'bot');
	set('AppToken', 'app');
	set('SigningSecret', 'signing');
	return { SlackBridge, listeners, set, connect, disconnect };
};

describe('Slack Socket Mode', () => {
	it('does not use legacy tokens or activate saved credentials while disabled or in retired RTM mode', async () => {
		const { SlackBridge, listeners, set, connect } = bridge();
		expect(listeners.has('SlackBridge_APIToken')).to.equal(false);
		set('UseLegacy', false);
		await SlackBridge.reconnect();
		set('UseLegacy', true);
		set('Enabled', true);
		await SlackBridge.reconnect();
		expect(connect.called).to.equal(false);
	});

	it('requires complete matching credentials and disconnects when switched back to a legacy configuration', async () => {
		const { SlackBridge, set, connect, disconnect } = bridge();
		set('Enabled', true);
		set('UseLegacy', false);
		set('AppToken', 'app\nother');
		await SlackBridge.reconnect();
		set('AppToken', ' ');
		await SlackBridge.reconnect();
		expect(connect.called).to.equal(false);
		set('AppToken', 'app');
		await SlackBridge.reconnect();
		expect(connect.calledOnceWithExactly({ appCredential: { botToken: 'bot', appToken: 'app', signingSecret: 'signing' } })).to.equal(true);
		set('UseLegacy', true);
		await SlackBridge.reconnect();
		expect(disconnect.calledOnce).to.equal(true);
		expect(connect.calledOnce).to.equal(true);
	});
});
