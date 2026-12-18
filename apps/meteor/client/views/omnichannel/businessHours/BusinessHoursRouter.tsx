import { LivechatBusinessHourTypes } from '@rocket.chat/core-typings';
import { useRouteParameter, useRouter, useSetting } from '@rocket.chat/ui-contexts';
import { useEffect } from 'react';

import BusinessHoursDisabledPage from './BusinessHoursDisabledPage';
import EditBusinessHoursWithData from './EditBusinessHoursWithData';

const BusinessHoursRouter = () => {
	const router = useRouter();
	const context = useRouteParameter('context');
	const type = useRouteParameter('type');
	const businessHoursEnabled = useSetting('Livechat_enable_business_hours');

	useEffect(() => {
		if (context !== 'edit' || type !== LivechatBusinessHourTypes.DEFAULT) {
			router.navigate('/omnichannel/businessHours/edit/default');
		}
	}, [router, context, type]);

	if (!businessHoursEnabled) {
		return <BusinessHoursDisabledPage />;
	}

	return <EditBusinessHoursWithData type={LivechatBusinessHourTypes.DEFAULT} />;
};

export default BusinessHoursRouter;
