import { beforeEach, describe, it } from 'node:test';

import { expect } from 'chai';
import proxyquire from 'proxyquire';
import sinon from 'sinon';

const Info = { version: '9.1.0', build: { date: 'fixture' } };
const minimumClientVersions = { desktop: '4.0.0' };
const hasPermission = sinon.stub();
const cachedToken = sinon.stub();
const load = proxyquire.noCallThru();
const { getTrimmedServerVersion } = load('./getTrimmedServerVersion', { '../../../rocketchat.info': { Info } });
const { getServerInfo }: typeof import('./getServerInfo') = load('./getServerInfo', {
	'./getTrimmedServerVersion': { getTrimmedServerVersion },
	'../../../rocketchat.info': { Info, minimumClientVersions },
	'../../community': { License: { getWorkspaceUrl: () => 'https://example.invalid', getHashedWorkspaceUrl: () => 'hash' } },
	'../../lib/authorization/hasPermission': { hasPermissionAsync: hasPermission },
	'../../lib/cloud/supportedVersionsToken/supportedVersionsToken': {
		getCachedSupportedVersionsToken: cachedToken,
		wrapPromise: (promise: Promise<string>) =>
			promise.then(
				(result) => ({ success: true, result }),
				() => ({ success: false }),
			),
	},
	'../../settings': { settings: new Map([['Cloud_Workspace_Id', 'workspace']]) },
});

describe('#getServerInfo()', () => {
	beforeEach(() => {
		hasPermission.reset();
		cachedToken.reset();
		cachedToken.resolves(undefined);
	});

	it('exposes the public build and minimum versions without internal build details', async () => {
		expect(await getServerInfo()).to.deep.equal({
			version: '9.1',
			minimumClientVersions,
			fossBuild: process.env.FOSS_RELEASE || '9.1.0-lab',
			workspaceUrl: 'https://example.invalid',
			hashedWorkspaceUrl: 'hash',
			cloudWorkspaceId: 'workspace',
		});
		sinon.assert.notCalled(hasPermission);
	});

	it('keeps build details private without view-statistics', async () => {
		hasPermission.resolves(false);
		const result = await getServerInfo('user');
		sinon.assert.calledOnceWithExactly(hasPermission, 'user', 'view-statistics');
		expect(result.version).to.equal('9.1');
		expect(result).not.to.have.property('info');
	});

	it('returns the exact version and signed compatibility information to an authorized caller', async () => {
		hasPermission.resolves(true);
		cachedToken.resolves('fixture');
		const result = await getServerInfo('admin');
		expect(result.version).to.equal(Info.version);
		expect(result.info).to.deep.equal(Info);
		expect(result.supportedVersions).to.deep.equal({ signed: 'fixture' });
	});

	it('still returns local build details if the compatibility lookup fails', async () => {
		hasPermission.resolves(true);
		cachedToken.rejects(new Error('offline'));
		const result = await getServerInfo('admin');
		expect(result.info).to.deep.equal(Info);
		expect(result).not.to.have.property('supportedVersions');
	});
});
