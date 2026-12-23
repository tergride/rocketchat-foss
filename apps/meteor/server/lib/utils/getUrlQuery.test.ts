import { describe, it } from 'node:test';

import { expect } from 'chai';

import { getUrlQuery } from './getUrlQuery';

describe('getUrlQuery', () => {
	it('decodes relative request parameters once and ignores fragments', () => {
		const query = getUrlQuery('/file-upload/id/name?download&rc_token=a%2Bb%3D&name=a+b#?rc_token=ignored');
		expect(query).to.deep.equal({ download: '', rc_token: 'a+b=', name: 'a b' });
	});

	it('keeps duplicate parameters distinct on absolute URLs', () => {
		expect(getUrlQuery('https://chat.example/channel/lab?msg=one&msg=two').msg).to.deep.equal(['one', 'two']);
		expect(getUrlQuery('/_cas/key?ticket=a&ticket=b').ticket).to.deep.equal(['a', 'b']);
	});

	it('does not throw on missing or malformed request URLs', () => {
		expect(getUrlQuery()).to.be.empty;
		expect(getUrlQuery('https://[bad/?ticket=fake')).to.be.empty;
	});
});
