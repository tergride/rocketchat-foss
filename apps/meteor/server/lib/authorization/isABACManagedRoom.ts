import type { IRoom } from '@rocket.chat/core-typings';

export const isABACManagedRoom = (_room: Pick<IRoom, 't' | 'abacAttributes'>): boolean => false;

export const stripABACManagedFieldsForAdmin = <T extends Pick<IRoom, 't' | 'abacAttributes'>>(room: T): T => {
	if (!isABACManagedRoom(room)) {
		return room;
	}
	const { announcement, topic, description, ...rest } = room as T & Pick<IRoom, 'announcement' | 'topic' | 'description'>;
	return rest as T;
};
