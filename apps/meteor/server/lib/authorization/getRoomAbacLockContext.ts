import type { RoomAbacLockContext } from '../../../lib/rooms/isRoomAbacLocked';
import { settings } from '../../settings';

export const getRoomAbacLockContext = (): RoomAbacLockContext => ({
	enforcementOn: false,
	requiredAttributeKeys: settings.get<string[]>('ABAC_Required_Attributes') ?? [],
});
