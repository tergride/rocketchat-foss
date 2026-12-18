import { mockAppRoot } from '@rocket.chat/mock-providers';
import type { SubscriptionWithRoom } from '@rocket.chat/ui-contexts';
import { VideoConfContext } from '@rocket.chat/ui-video-conf';
import { renderHook, waitFor } from '@testing-library/react';

import { useRoomList } from './useRoomList';
import type { SidebarRoomListGroup } from './useRoomList';
import { createFakeRoom, createFakeSubscription, createFakeUser } from '../../../tests/mocks/data';

let mockOpenedRoom: string | undefined;

jest.mock('../../lib/RoomManager', () => ({
	useOpenedRoom: () => mockOpenedRoom,
}));

afterEach(() => {
	mockOpenedRoom = undefined;
});

// The hook returns a rich `groups` array; these helpers reproduce the legacy flat views used by the assertions.
const groupsListOf = (groups: SidebarRoomListGroup[]) => groups.map((group) => group.key);
const roomListOf = (groups: SidebarRoomListGroup[]) => groups.flatMap((group) => group.rooms);

const user = createFakeUser({
	active: true,
	roles: ['admin'],
	type: 'user',
});

const emptyUnread = {
	userMentions: 0,
	groupMentions: 0,
	unread: 0,
	tunread: undefined,
	tunreadUser: undefined,
	tunreadGroup: undefined,
	alert: false,
};

const unreadChannels = [
	{ ...createFakeSubscription({ t: 'c', tunread: ['1'] }), ...createFakeRoom({ t: 'c' }) },
	{ ...createFakeSubscription({ t: 'c', tunread: ['1'] }), ...createFakeRoom({ t: 'c' }) },
	{ ...createFakeSubscription({ t: 'c', tunreadUser: ['1'] }), ...createFakeRoom({ t: 'c' }) },
	{ ...createFakeSubscription({ t: 'c', tunreadUser: ['1'] }), ...createFakeRoom({ t: 'c' }) },
];

const favoriteRooms = [
	{ ...createFakeSubscription({ t: 'c', f: true, ...emptyUnread }), ...createFakeRoom({ t: 'c' }) },
	{ ...createFakeSubscription({ t: 'c', f: true, ...emptyUnread }), ...createFakeRoom({ t: 'c' }) },
	{ ...createFakeSubscription({ t: 'c', f: true, ...emptyUnread }), ...createFakeRoom({ t: 'c' }) },
];

const teams = [
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ teamMain: true }) },
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ teamMain: true }) },
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ teamMain: true }) },
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ teamMain: true }) },
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ teamMain: true }) },
];

const discussionRooms = [
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ prid: '123' }) },
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ prid: '124' }) },
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ prid: '125' }) },
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ prid: '126' }) },
	{ ...createFakeSubscription({ ...emptyUnread }), ...createFakeRoom({ prid: '127' }) },
];

const directRooms = [
	{ ...createFakeSubscription({ t: 'd', ...emptyUnread }), ...createFakeRoom({ t: 'd' }) },
	{ ...createFakeSubscription({ t: 'd', ...emptyUnread }), ...createFakeRoom({ t: 'd' }) },
	{ ...createFakeSubscription({ t: 'd', ...emptyUnread }), ...createFakeRoom({ t: 'd' }) },
	{ ...createFakeSubscription({ t: 'd', ...emptyUnread }), ...createFakeRoom({ t: 'd' }) },
];

const fakeRooms = [...unreadChannels, ...favoriteRooms, ...teams, ...discussionRooms, ...directRooms];

const emptyArr: any[] = [];

const getWrapperSettings = ({
	sidebarGroupByType = false,
	sidebarShowFavorites = true,
	sidebarShowUnread = false,
	isDiscussionEnabled = false,
	fakeRoom = undefined,
	rooms = fakeRooms as unknown as SubscriptionWithRoom[],
	sidebarCategories = [],
}: {
	sidebarGroupByType?: boolean;
	sidebarShowFavorites?: boolean;
	sidebarShowUnread?: boolean;
	isDiscussionEnabled?: boolean;
	fakeRoom?: SubscriptionWithRoom;
	rooms?: SubscriptionWithRoom[];
	sidebarCategories?: { _id: string; name?: string; default?: boolean; showUnreads?: boolean; keepUnreadsOnTop?: boolean }[];
}) => {
	return mockAppRoot()
		.wrap((children) => (
			<VideoConfContext.Provider
				value={
					{
						queryIncomingCalls: () => [() => () => undefined, () => emptyArr],
					} as any
				}
			>
				{children}
			</VideoConfContext.Provider>
		))
		.withUser(user)
		.withSubscriptions(fakeRoom ? [...rooms, fakeRoom] : rooms)
		.withUserPreference('sidebarGroupByType', sidebarGroupByType)
		.withUserPreference('sidebarShowFavorites', sidebarShowFavorites)
		.withUserPreference('sidebarShowUnread', sidebarShowUnread)
		.withUserPreference('sidebarCategories', sidebarCategories)
		.withSetting('Discussion_enabled', isDiscussionEnabled);
};

it('should return roomList, groupsCount and groupsList', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({}).build(),
	});

	expect(roomListOf(result.current.groups)).toBeDefined();
	expect(groupsListOf(result.current.groups)).toBeDefined();
	expect(result.current.groupsCount).toBeDefined();
});

it('should return groupsCount with the correct count', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		// Hide custom categories and Favorites so every room folds into a single "Conversations" group.
		wrapper: getWrapperSettings({ sidebarShowFavorites: false }).build(),
	});

	const { groupsCount } = result.current;
	const roomList = roomListOf(result.current.groups);

	expect(groupsCount).toContain(fakeRooms.length);
	expect(groupsCount).not.toContain(fakeRooms.length + 5);
	expect(groupsCount.reduce((a, b) => a + b, 0)).toBe(fakeRooms.length);
	expect(groupsCount.reduce((a, b) => a + b, 0)).toEqual(roomList.length);
});

it('should return roomList with the subscribed rooms and the correct length', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({}).build(),
	});

	const roomList = roomListOf(result.current.groups);
	expect(roomList).toContain(fakeRooms[0]);
	expect(roomList).toHaveLength(fakeRooms.length);
});

it('should return groupsList with "Conversations" if preference sidebarGroupByType is not enabled', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		// Hide custom categories and Favorites so the only group is "Conversations".
		wrapper: getWrapperSettings({ sidebarShowFavorites: false }).build(),
	});

	const groupsList = groupsListOf(result.current.groups);
	expect(groupsList).toContain('Conversations');
	expect(groupsList).toHaveLength(1);
});

it('should return groupsList with "Teams" if sidebarGroupByType is enabled and roomList has teams', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ sidebarGroupByType: true }).build(),
	});

	const groupsList = groupsListOf(result.current.groups);
	const teamsIndex = groupsList.indexOf('Teams');
	expect(groupsList).toContain('Teams');
	expect(result.current.groupsCount[teamsIndex]).toEqual(teams.length);
});

it('should group favorites into a "Favorites" group when sidebarShowFavorites is on', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ sidebarShowFavorites: true, sidebarGroupByType: true }).build(),
	});

	const groupsList = groupsListOf(result.current.groups);
	const favoritesIndex = groupsList.indexOf('Favorites');
	expect(groupsList).toContain('Favorites');
	expect(result.current.groupsCount[favoritesIndex]).toEqual(favoriteRooms.length);
});

it('should not group favorites when sidebarShowFavorites is off', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ sidebarShowFavorites: false, sidebarGroupByType: true }).build(),
	});
	expect(groupsListOf(result.current.groups)).not.toContain('Favorites');
});

it('should group unread rooms into an "Unread" group when sidebarShowUnread is on', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ sidebarShowUnread: true, sidebarGroupByType: true }).build(),
	});

	const groupsList = groupsListOf(result.current.groups);
	const unreadIndex = groupsList.indexOf('Unread');
	expect(groupsList).toContain('Unread');
	// The four seeded unread channels are pulled into the Unread group.
	expect(result.current.groupsCount[unreadIndex]).toEqual(unreadChannels.length);
});

it('should not group unread rooms when sidebarShowUnread is off', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ sidebarShowUnread: false, sidebarGroupByType: true }).build(),
	});
	expect(groupsListOf(result.current.groups)).not.toContain('Unread');
});

it('should return groupsList with "Discussions" if isDiscussionEnabled is enabled', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ isDiscussionEnabled: true, sidebarGroupByType: true }).build(),
	});

	const groupsList = groupsListOf(result.current.groups);
	const discussionIndex = groupsList.indexOf('Discussions');
	expect(groupsList).toContain('Discussions');
	expect(result.current.groupsCount[discussionIndex]).toEqual(discussionRooms.length);
});

it('should return groupsList without "Discussions" if isDiscussionEnabled is disabled', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ isDiscussionEnabled: false, sidebarGroupByType: true }).build(),
	});
	expect(groupsListOf(result.current.groups)).not.toContain('Discussions');
});

it('should hide all rooms and show a badge when a group is collapsed in CE ("Show unreads" is always off)', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: ['Channels'] }), {
		wrapper: getWrapperSettings({ sidebarGroupByType: true }).build(),
	});
	const groupsList = groupsListOf(result.current.groups);
	const channelsIndex = groupsList.indexOf('Channels');
	// In CE showUnreads is always off — collapsing hides everything.
	expect(result.current.groupsCount[channelsIndex]).toEqual(0);
	expect(roomListOf(result.current.groups)).toHaveLength(result.current.totalCount);
	// The header badge accumulates unread data from the hidden rooms.
	expect(result.current.groups[channelsIndex].unreadInfo.tunread.length).toBeGreaterThan(0);
});

it('should keep the opened room visible when its group is collapsed', async () => {
	// Every seeded DM is read, so without this behaviour collapsing "Direct_Messages" would hide all of them.
	mockOpenedRoom = directRooms[0].rid;
	const { result } = renderHook(() => useRoomList({ collapsedGroups: ['Direct_Messages'] }), {
		wrapper: getWrapperSettings({ sidebarGroupByType: true }).build(),
	});

	const groupsList = groupsListOf(result.current.groups);
	const directIndex = groupsList.indexOf('Direct_Messages');
	expect(result.current.groupsCount[directIndex]).toEqual(1);
	expect(result.current.groups[directIndex].rooms).toEqual([directRooms[0]]);
});

it('should not count the opened room in the header badge of its collapsed group', async () => {
	// The opened room stays visible with its own counters, so the collapsed header must not count it again.
	mockOpenedRoom = unreadChannels[0].rid;
	const { result } = renderHook(() => useRoomList({ collapsedGroups: ['Channels'] }), {
		wrapper: getWrapperSettings({ sidebarGroupByType: true }).build(),
	});

	const groupsList = groupsListOf(result.current.groups);
	const channelsIndex = groupsList.indexOf('Channels');
	const hiddenChannels = unreadChannels.slice(1);
	const { unreadInfo } = result.current.groups[channelsIndex];

	expect(result.current.groups[channelsIndex].rooms).toEqual([unreadChannels[0]]);
	expect(unreadInfo.tunread).toEqual(hiddenChannels.flatMap((room) => room.tunread || []));
	expect(unreadInfo.tunreadUser).toEqual(hiddenChannels.flatMap((room) => room.tunreadUser || []));
	expect(unreadInfo.unread).toEqual(hiddenChannels.reduce((acc, room) => acc + room.unread, 0));
});

it('should only show the opened room when a collapsed group has a saved showUnreads preference', () => {
	mockOpenedRoom = unreadChannels[0].rid;
	const { result } = renderHook(() => useRoomList({ collapsedGroups: ['Channels'] }), {
		wrapper: getWrapperSettings({
			sidebarGroupByType: true,
			sidebarCategories: [{ _id: 'Channels', name: 'Channels', default: true, showUnreads: true }],
		}).build(),
	});

	const channels = result.current.groups.find(({ key }) => key === 'Channels');
	expect(channels?.rooms).toEqual([unreadChannels[0]]);
	expect(channels?.unreadInfo.tunread).toEqual(unreadChannels.slice(1).flatMap((room) => room.tunread || []));
});

it('should always return groupsCount and groupsList with the same length', async () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ sidebarGroupByType: true }).build(),
	});
	expect(result.current.groupsCount.length).toEqual(groupsListOf(result.current.groups).length);
});

it('should hide empty categories including Favorites when only direct messages exist', () => {
	const onlyDirect = [
		{ ...createFakeSubscription({ t: 'd', ...emptyUnread }), ...createFakeRoom({ t: 'd' }) },
	] as unknown as SubscriptionWithRoom[];
	const { result } = renderHook(() => useRoomList({ collapsedGroups: [] }), {
		wrapper: getWrapperSettings({ rooms: onlyDirect, sidebarGroupByType: true, sidebarShowFavorites: true }).build(),
	});

	expect(groupsListOf(result.current.groups)).toEqual(['Direct_Messages']);
	expect(result.current.groups[0].rooms).toEqual(onlyDirect);
	expect(result.current.groups[0].empty).toBe(false);
});

it('should accumulate unread data in the header of a collapsed group', () => {
	const { result } = renderHook(() => useRoomList({ collapsedGroups: ['Channels'] }), {
		wrapper: getWrapperSettings({ sidebarGroupByType: true }).build(),
	});

	const channelsIndex = groupsListOf(result.current.groups).indexOf('Channels');
	const { groupMentions, unread, userMentions, tunread, tunreadUser } = result.current.groups[channelsIndex].unreadInfo;

	expect(groupMentions).toEqual(unreadChannels.reduce((acc, cv) => acc + cv.groupMentions, 0));
	expect(unread).toEqual(unreadChannels.reduce((acc, cv) => acc + cv.unread, 0));
	expect(userMentions).toEqual(unreadChannels.reduce((acc, cv) => acc + cv.userMentions, 0));
	expect(tunread).toEqual(unreadChannels.flatMap((room) => room.tunread || []));
	expect(tunreadUser).toEqual(unreadChannels.flatMap((room) => room.tunreadUser || []));
});

/**
 * The sidebar's own group for a call that is ringing. With the call window it goes away — a ringing call is
 * listed with the ones already running, behind the navbar button — so it has to still be here without it.
 */
describe('the Incoming calls group', () => {
	const ringingRoom = { ...createFakeSubscription({ t: 'd' }), ...createFakeRoom({ t: 'd' }) } as unknown as SubscriptionWithRoom;

	// Stable: `useSyncExternalStore` compares snapshots by identity, and a fresh array per read never settles.
	const ringingCalls = [{ callId: 'a-call', uid: 'caller', rid: ringingRoom.rid }];

	const renderWithRingingCall = (conferenceWindowEnabled: boolean) =>
		renderHook(() => useRoomList({ collapsedGroups: [] }), {
			wrapper: mockAppRoot()
				.wrap((children) => (
					<VideoConfContext.Provider
						value={
							{
								queryIncomingCalls: () => [() => () => undefined, () => ringingCalls],
								conferenceWindowEnabled,
							} as any
						}
					>
						{children}
					</VideoConfContext.Provider>
				))
				.withUser(user)
				.withSubscriptions([ringingRoom])
				.withSetting('VideoConf_Conference_Window_Enabled', conferenceWindowEnabled)
				.build(),
		});

	it('is listed for a ringing call without the call window', () => {
		const { result } = renderWithRingingCall(false);

		expect(groupsListOf(result.current.groups)).toContain('Incoming_Calls');
	});

	// An empty dynamic group is left out of the list, so gating the categorisation is what removes the group.
	it('is gone once the calls are listed elsewhere', () => {
		const { result } = renderWithRingingCall(true);

		expect(groupsListOf(result.current.groups)).not.toContain('Incoming_Calls');
	});

	// The room itself must not go missing with the group: it belongs to whichever group it would otherwise be in.
	it('leaves the ringing room in the list either way', () => {
		expect(roomListOf(renderWithRingingCall(false).result.current.groups)).toHaveLength(1);
		expect(roomListOf(renderWithRingingCall(true).result.current.groups)).toHaveLength(1);
	});
});

it('should list only the rooms whose name matches the filter, expanding collapsed groups and leaving out groups without a match', async () => {
	const namedRoom = (t: 'c' | 'd', name: string, fname = name) =>
		({
			...createFakeSubscription({ t, name, fname, ...emptyUnread }),
			...createFakeRoom({ t, name, fname }),
		}) as unknown as SubscriptionWithRoom;
	const supportChannel = namedRoom('c', 'support');
	const supportDirect = namedRoom('d', 'u1', 'Support Bot');
	const supportByUsername = namedRoom('d', 'sup.agent', 'Agent');
	const wrapper = getWrapperSettings({
		sidebarGroupByType: true,
		isDiscussionEnabled: true,
		rooms: [supportChannel, namedRoom('c', 'general'), supportDirect, supportByUsername],
	}).build();

	const { result } = renderHook(() => useRoomList({ collapsedGroups: ['Channels'], filterText: ' SUP ' }), { wrapper });

	await waitFor(() => expect(result.current.groupKeys).toEqual(['Channels', 'Direct_Messages']));
	expect(result.current.filtering).toBe(true);
	expect(groupsListOf(result.current.groups)).toEqual(['Channels', 'Direct_Messages']);
	expect(result.current.groups.map((group) => group.collapsed)).toEqual([false, false]);
	expect(roomListOf(result.current.groups)).toEqual([supportChannel, supportDirect, supportByUsername]);
});
