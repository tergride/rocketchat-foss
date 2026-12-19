import { after, before, describe, it } from 'node:test';

import type { IMessage, IRoom, IUser } from '@rocket.chat/core-typings';
import { Random } from '@rocket.chat/random';
import { expect } from 'chai';

import { api, credentials, getCredentials, request } from '../../data/api-data';
import { createRoom, deleteRoom } from '../../data/rooms.helper';
import { password } from '../../data/user';
import type { TestUser } from '../../data/users.helper';
import { createUser, deleteUser, login } from '../../data/users.helper';

describe('FOSS mention actions', () => {
	const path = '/api/apps/ui.interaction/mention-core';
	let rid: string;
	let message: IMessage;
	let recipient: TestUser<IUser>;
	let member: TestUser<IUser>;
	const action = (actionId: string) => {
		const mid = Random.id();
		return {
			type: 'blockAction',
			actionId,
			triggerId: Random.id(),
			rid,
			mid,
			container: { type: 'message', id: mid },
			payload: { blockId: message._id, value: JSON.stringify(message.mentions) },
		};
	};

	before((_t, done) => getCredentials(done));
	before(async () => {
		recipient = await createUser();
		member = await createUser();
		rid = (await createRoom({ type: 'p', name: `mentions-${Random.id()}`, members: [member.username] })).body.group._id;
		const response = await request
			.post(api('chat.sendMessage'))
			.set(credentials)
			.send({
				message: { rid, msg: `Hello @${recipient.username}` },
			})
			.expect(200);
		message = response.body.message;
		expect(message.mentions).to.have.lengthOf(1);
	});

	after(async () => {
		await deleteRoom({ type: 'p', roomId: rid });
		await Promise.all([deleteUser(recipient), deleteUser(member)]);
	});

	it('requires authentication and exposes only the built-in mention action', async () => {
		await request.post(path).send(action('dismiss')).expect(401);
		await request.post('/api/apps/ui.interaction/another-app').set(credentials).send(action('dismiss')).expect(404);
		await request.post(path).set(credentials).send(action('other')).expect(400);
	});

	it('rejects actions by another member and actions targeting another room', async () => {
		const other = await login(member.username, password);
		await request.post(path).set(other).send(action('add-users')).expect(403);
		await request
			.post(path)
			.set(credentials)
			.send({ ...action('share-message'), rid: 'GENERAL' })
			.expect(403);
	});

	it('rejects malformed or substituted recipients before delivering anything', async () => {
		const body = action('share-message');
		body.payload.value = '{';
		await request.post(path).set(credentials).send(body).expect(400);
		body.payload.value = JSON.stringify([{ _id: member._id, username: recipient.username }]);
		await request.post(path).set(credentials).send(body).expect(403);
	});

	it('delivers the link in a DM without granting access to the private group', async () => {
		const recipientAuth = await login(recipient.username, password);
		await request.post(path).set(credentials).send(action('share-message')).expect(200);
		const list = await request.get(api('im.list')).set(recipientAuth).expect(200);
		const direct = list.body.ims.find((room: IRoom) => room.uids?.includes(credentials['X-User-Id']));
		expect(direct).to.exist;
		const history = await request.get(api('im.history')).set(recipientAuth).query({ roomId: direct._id }).expect(200);
		expect(history.body.messages[0].msg).to.include(`msg=${message._id}`);
		expect(history.body.messages[0].msg).not.to.include(message.msg);
		await request
			.get(api('groups.history'))
			.set(recipientAuth)
			.query({ roomId: rid })
			.expect((res) => {
				expect(res.status).to.be.oneOf([400, 403, 404]);
			});
	});

	it('dismisses without inviting anyone, then waits for the invitation and rejects a stale action', async () => {
		const members = async () => {
			const res = await request.get(api('groups.members')).set(credentials).query({ roomId: rid }).expect(200);
			return res.body.members.map((user: IUser) => user._id);
		};
		await request.post(path).set(credentials).send(action('dismiss')).expect(200);
		expect(await members()).not.to.include(recipient._id);
		await request.post(path).set(credentials).send(action('add-users')).expect(200);
		expect(await members()).to.include(recipient._id);
		await request.post(path).set(credentials).send(action('share-message')).expect(403);
	});
});
