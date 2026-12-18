import { after, afterEach, before, beforeEach, describe, it } from 'node:test';

import type { ILivechatVisitor } from '@rocket.chat/core-typings';
import { expect } from 'chai';
import moment from 'moment';

import { api, getCredentials, request, credentials } from '../../data/api-data';
import {
	createVisitor,
	createLivechatRoom,
	createAgent,
	makeAgentAvailable,
	sendAgentMessage,
	getLivechatRoomInfo,
	fetchInquiry,
	closeOmnichannelRoom,
	deleteVisitor,
	disconnectAgents,
} from '../../data/livechat/rooms';
import { updateSetting } from '../../data/permissions.helper';

describe('MAC', () => {
	before((_t, done) => getCredentials(done));
	after(disconnectAgents);

	before(async () => {
		await updateSetting('Livechat_enabled', true);
		await createAgent();
		await makeAgentAvailable();
	});

	describe('MAC rooms', () => {
		let visitor: ILivechatVisitor;

		beforeEach(async () => {
			visitor = await createVisitor();
		});
		afterEach(() => deleteVisitor(visitor.token));

		const openAnotherRoom = async () => {
			const first = await createLivechatRoom(visitor.token);
			await sendAgentMessage(first._id);
			await closeOmnichannelRoom(first._id);
			const next = await createLivechatRoom(visitor.token);
			expect(next._id).not.to.equal(first._id);
			expect(next.contactId).to.equal(first.contactId);
			return next;
		};

		it('should create an inactive room and contact by default', async () => {
			const room = await createLivechatRoom(visitor.token);

			expect(room).to.be.an('object');
			expect(room.v.activity).to.be.undefined;
		});

		it('should create an inactive contact by default', async () => {
			const room = await createLivechatRoom(visitor.token);

			const res = await request.get(api(`omnichannel/contacts.get`)).set(credentials).query({ contactId: room.contactId }).expect(200);
			expect(res.body.contact.channels[0].visitor.visitorId).to.be.equal(visitor._id);
			expect(res.body.contact).not.to.have.property('activity');
		});

		it('should mark room as active when agent sends a message', async () => {
			const room = await createLivechatRoom(visitor.token);

			await sendAgentMessage(room._id);

			const updatedRoom = await getLivechatRoomInfo(room._id);

			expect(updatedRoom.v.activity).to.deep.equal([moment.utc().format('YYYY-MM')]);
		});

		it('should mark contact as active when agent sends a message', async () => {
			const room = await createLivechatRoom(visitor.token);

			await sendAgentMessage(room._id);

			const res = await request.get(api(`omnichannel/contacts.get`)).set(credentials).query({ contactId: room.contactId }).expect(200);
			expect(res.body.contact.channels[0].visitor.visitorId).to.be.equal(visitor._id);
			expect(res.body.contact).to.have.property('activity').that.is.an('array').with.lengthOf(1);
			expect(res.body.contact.activity[0]).to.equal(moment.utc().format('YYYY-MM'));
		});

		it('should mark multiple rooms as active when they come from same contact after an agent sends a message', async () => {
			const room = await openAnotherRoom();

			await sendAgentMessage(room._id);

			const updatedRoom = await getLivechatRoomInfo(room._id);

			expect(updatedRoom.v.activity).to.deep.equal([moment.utc().format('YYYY-MM')]);
			await closeOmnichannelRoom(room._id);
		});

		it('should keep contact active when reusing it and an agent response is received', async () => {
			const room = await openAnotherRoom();

			await sendAgentMessage(room._id);

			const res = await request.get(api(`omnichannel/contacts.get`)).set(credentials).query({ contactId: room.contactId }).expect(200);
			expect(res.body.contact.channels[0].visitor.visitorId).to.be.equal(visitor._id);
			expect(res.body.contact).to.have.property('activity').that.is.an('array').with.lengthOf(1);
			expect(res.body.contact.activity[0]).to.equal(moment.utc().format('YYYY-MM'));
			await closeOmnichannelRoom(room._id);
		});

		it('should mark room as active when it comes from same contact on same period, even without agent interaction', async () => {
			const room = await openAnotherRoom();

			expect(room).to.have.nested.property('v.activity').and.to.be.an('array');
			expect(room.v.activity).to.deep.equal([moment.utc().format('YYYY-MM')]);
			await closeOmnichannelRoom(room._id);
		});

		it('should mark an inquiry as active when it comes from same contact on same period, even without agent interaction', async () => {
			const room = await openAnotherRoom();
			const inquiry = await fetchInquiry(room._id);

			expect(inquiry).to.have.nested.property('v.activity').and.to.be.an('array');
			expect(inquiry.v.activity).to.deep.equal([moment.utc().format('YYYY-MM')]);
			expect(room.v.activity).to.deep.equal([moment.utc().format('YYYY-MM')]);
			await closeOmnichannelRoom(room._id);
		});

		it('contact should be marked as active for period', async () => {
			const room = await createLivechatRoom(visitor.token);
			await sendAgentMessage(room._id);
			const res = await request.get(api(`omnichannel/contacts.get`)).set(credentials).query({ contactId: room.contactId }).expect(200);

			expect(res.status).to.be.equal(200);
			expect(res.body).to.have.property('success', true);
			expect(res.body).to.have.nested.property('contact').and.to.be.an('object');
			expect(res.body.contact.channels).to.be.an('array').with.lengthOf(1);
			expect(res.body.contact.channels[0].name).to.be.equal('api');
			expect(res.body.contact.channels[0].visitor.visitorId).to.be.equal(visitor._id);

			expect(res.body.contact).to.have.nested.property('activity').and.to.be.an('array').with.lengthOf(1);
			expect(res.body.contact.activity[0]).to.equal(moment.utc().format('YYYY-MM'));
			await closeOmnichannelRoom(room._id);
		});
	});
});
