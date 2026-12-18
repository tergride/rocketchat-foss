import type { ILivechatBusinessHour } from '@rocket.chat/core-typings';
import { LivechatBusinessHourTypes } from '@rocket.chat/core-typings';
import type { POSTLivechatBusinessHoursSaveParams } from '@rocket.chat/rest-typings';
import moment from 'moment';

import { api, credentials, request } from '../api-data';
import { updateEESetting, updateSetting } from '../permissions.helper';

export const saveBusinessHour = async (
	businessHour: ILivechatBusinessHour,
	workHours: POSTLivechatBusinessHoursSaveParams['workHours'],
	timezoneName = businessHour.timezone.name,
) => {
	const payload: POSTLivechatBusinessHoursSaveParams = {
		_id: businessHour._id,
		name: businessHour.name,
		active: businessHour.active,
		type: businessHour.type,
		timezone: timezoneName,
		timezoneName,
		daysOpen: workHours.filter(({ open }) => open).map(({ day }) => day),
		departmentsToApplyBusinessHour: businessHour.departments?.map(({ _id }) => _id).join(',') || '',
		workHours,
	};

	await request.post(api('livechat/business-hours.save')).set(credentials).send(payload).expect(200);
};

export const makeDefaultBusinessHourActiveAndClosed = async () => {
	// enable settings
	await updateSetting('Livechat_enable_business_hours', true);
	await updateEESetting('Livechat_business_hour_type', 'Single');

	// create business hours
	const {
		body: { businessHour },
	} = await request.get(api('livechat/business-hour')).query({ type: 'default' }).set(credentials).send();

	const { workHours } = businessHour;

	// Remove properties not accepted by the endpoint schema
	const { _updatedAt, ts, ...cleanedBusinessHour } = businessHour;

	const enabledBusinessHour = {
		...cleanedBusinessHour,
		timezoneName: 'America/Sao_Paulo',
		timezone: 'America/Sao_Paulo',
		departmentsToApplyBusinessHour: '',
		daysOpen: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
		daysTime: workHours.map((workHour: { open: boolean; start: { time: string }; finish: { time: string }; day: string }) => {
			return {
				open: true,
				start: { time: '00:00' },
				finish: { time: '00:01' },
				day: workHour.day,
			};
		}),
		workHours: workHours.map((workHour: { open: boolean; start: string; finish: string; day: string; code?: number }) => {
			workHour.open = true;
			workHour.start = '00:00';
			workHour.finish = '00:01'; // if a job runs between 00:00 and 00:01, then this test will fail :P
			delete workHour.code;
			return workHour;
		}),
	};

	return request.post(api('livechat/business-hours.save')).set(credentials).send(enabledBusinessHour).expect(200);
};

export const disableDefaultBusinessHour = async () => {
	// disable settings
	await updateSetting('Livechat_enable_business_hours', false);
	await updateEESetting('Livechat_business_hour_type', 'Single');

	// create business hours
	const {
		body: { businessHour },
	} = await request.get(api('livechat/business-hour')).query({ type: 'default' }).set(credentials).send();

	const { workHours } = businessHour;

	// Remove properties not accepted by the endpoint schema
	const { _updatedAt, ts, ...cleanedBusinessHour } = businessHour;
	const disabledBusinessHour = {
		...cleanedBusinessHour,
		timezoneName: 'America/Sao_Paulo',
		timezone: 'America/Sao_Paulo',
		departmentsToApplyBusinessHour: '',
		daysOpen: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
		daysTime: workHours.map((workHour: { open: boolean; start: { time: string }; finish: { time: string }; day: string }) => {
			return {
				open: false,
				start: { time: '00:00' },
				finish: { time: '23:59' },
				day: workHour.day,
			};
		}),
		workHours: workHours.map((workHour: { open: boolean; start: string; finish: string; day: string }) => {
			workHour.open = false;
			workHour.start = '00:00';
			workHour.finish = '23:59';
			return workHour;
		}),
	};

	return request.post(api('livechat/business-hours.save')).set(credentials).send(disabledBusinessHour).expect(200);
};

export const getDefaultBusinessHour = async (): Promise<ILivechatBusinessHour> => {
	const response = await request
		.get(api('livechat/business-hour'))
		.set(credentials)
		.query({ type: LivechatBusinessHourTypes.DEFAULT })
		.expect(200);
	return response.body.businessHour;
};

export const openOrCloseBusinessHour = async (businessHour: ILivechatBusinessHour, open: boolean) => {
	await saveBusinessHour(businessHour, getWorkHours(open));
};

export const getWorkHours = (open = true): POSTLivechatBusinessHoursSaveParams['workHours'] => {
	const workHours: POSTLivechatBusinessHoursSaveParams['workHours'] = [];

	for (let i = 0; i < 7; i++) {
		workHours.push({
			day: moment().day(i).format('dddd'),
			start: '00:00',
			finish: '23:59',

			open,
		});
	}

	return workHours;
};
