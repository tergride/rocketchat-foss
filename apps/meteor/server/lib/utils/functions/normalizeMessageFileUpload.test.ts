import { describe, it } from 'node:test';

import { expect } from 'chai';
import proxyquire from 'proxyquire';
import sinon from 'sinon';

describe('normalizeMessageFileUpload', () => {
	it('awaits the file token and omits the query string when file protection is off', async () => {
		const generate = sinon.stub().onFirstCall().resolves('signed.link.fixture').onSecondCall().returns(undefined);
		const { normalizeMessageFileUpload } = proxyquire.noCallThru().load('./normalizeMessageFileUpload', {
			'@rocket.chat/models': { Uploads: { findOne: sinon.stub().resolves({ _id: 'file', name: 'chat image.png' }) } },
			'../../media/file-upload': { FileUpload: { generateJWTToFileUrls: generate, getPath: (path: string) => `/file-upload/${path}` } },
			'../getURL': { getURL: (path: string) => path },
		});
		const message = { file: { _id: 'file' }, rid: 'room', u: { _id: 'user' } };
		const protectedFile = await normalizeMessageFileUpload({ ...message });
		const publicFile = await normalizeMessageFileUpload({ ...message });
		expect(generate.firstCall.args[0]).to.deep.equal({ fileId: 'file', rid: 'room', userId: 'user' });
		expect(protectedFile.fileUpload.publicFilePath).to.equal('file-upload/file/chat%20image.png?token=signed.link.fixture');
		expect(publicFile.fileUpload.publicFilePath).to.equal('file-upload/file/chat%20image.png');
	});
});
