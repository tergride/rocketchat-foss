import 'express';

import type { IUser } from '@rocket.chat/core-typings';

declare module 'express' {
	interface Request {
		userId?: string;
		user?: IUser;
		unauthorized?: boolean;
	}
}
declare global {
	namespace Express {
		interface User extends Omit<IUser, '_id'> {
			_id: IUser['_id'];
		}
	}
}
