import { beforeEach, describe, it } from 'node:test';

import proxyquire from 'proxyquire';
import sinon from 'sinon';

const onLogin = sinon.stub();
const getLoginToken = sinon.stub();
const emit = sinon.stub();
const deviceLogin = sinon.stub();

proxyquire.noCallThru().load('./sauMonitorHooks', {
	'meteor/accounts-base': { Accounts: { onLogin, onLogout: sinon.stub(), _getLoginToken: getLoginToken } },
	'meteor/meteor': { Meteor: { onConnection: sinon.stub() } },
	'@rocket.chat/instance-status': { InstanceStatus: { id: () => 'instance' } },
	'@rocket.chat/account-utils': { hashLoginToken: (token: string) => `hashed-${token}` },
	'../services/device-management/events': { deviceManagementEvents: { emit: deviceLogin } },
	'../services/sauMonitor/events': { sauEvents: { emit } },
});

describe('SAU login tracking', () => {
	const login = onLogin.firstCall.firstArg;
	const user = { _id: 'viewer' };
	const connection = { id: 'socket', httpHeaders: {}, clientAddress: '127.0.0.1' };

	beforeEach(() => {
		emit.resetHistory();
		deviceLogin.resetHistory();
		getLoginToken.reset();
	});

	it('tracks the hash Meteor assigned to a fresh login and still announces the device', () => {
		getLoginToken.withArgs('socket').returns('stored-hash');
		login({ user, connection, methodArguments: [{ user: { username: 'viewer' } }] });

		sinon.assert.calledOnceWithExactly(getLoginToken, 'socket');
		sinon.assert.calledOnceWithExactly(
			emit,
			'sau.accounts.login',
			sinon.match({ userId: 'viewer', connectionId: 'socket', loginToken: 'stored-hash' }),
		);
		sinon.assert.calledOnceWithExactly(deviceLogin, 'device-login', sinon.match({ userId: 'viewer' }));
	});

	it('tracks the new session after a password reset without reusing the reset token', () => {
		getLoginToken.withArgs('socket').returns('stored-hash');
		login({
			user,
			connection,
			methodName: 'resetPassword',
			type: 'password',
			methodArguments: ['reset-token', { algorithm: 'sha-256', digest: 'a'.repeat(64) }],
		});

		sinon.assert.calledOnceWithExactly(getLoginToken, 'socket');
		sinon.assert.calledOnceWithExactly(emit, 'sau.accounts.login', sinon.match({ loginToken: 'stored-hash' }));
		sinon.assert.calledOnceWithExactly(deviceLogin, 'device-login', sinon.match({ userId: 'viewer' }));
	});

	it('keeps resume logins tied to their own token without announcing a new device', () => {
		login({ user, connection, methodArguments: [{ resume: 'existing' }] });

		sinon.assert.calledOnceWithExactly(emit, 'sau.accounts.login', sinon.match({ loginToken: 'hashed-existing' }));
		sinon.assert.notCalled(getLoginToken);
		sinon.assert.notCalled(deviceLogin);
	});
});
