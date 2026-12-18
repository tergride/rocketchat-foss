import type { AutotranslateEndpoints } from '../../server/api/v1/autotranslate';
import type { CallHistoryListEndpoints, CallHistoryInfoEndpoints } from '../../server/api/v1/call-history';
import type { ChatEndpoints } from '../../server/api/v1/chat';
import type { CommandsEndpoints } from '../../server/api/v1/commands';
import type { CustomSoundEndpoints } from '../../server/api/v1/custom-sounds';
import type { CustomUserStatusEndpoints } from '../../server/api/v1/custom-user-status';
import type { E2eEndpoints } from '../../server/api/v1/e2e';
import type { EmojiCustomCreateEndpoints } from '../../server/api/v1/emoji-custom';
import type { DmEndpoints } from '../../server/api/v1/im';
import type { InvitesEndpoints } from '../../server/api/v1/invites';
import type { LoginCodeEndpoints } from '../../server/api/v1/loginCode';
import type { MediaCallsAnswerEndpoints, MediaCallsStateEndpoints, MediaCallsInfoEndpoints } from '../../server/api/v1/media-calls';
import type { OauthAppsEndpoints } from '../../server/api/v1/oauthapps';
import type { LivechatAgentsEndpoints } from '../../server/api/v1/omnichannel/agent';
import type { LivechatBusinessHoursEndpoints } from '../../server/api/v1/omnichannel/businessHours';
import type { LivechatConfigEndpoints } from '../../server/api/v1/omnichannel/config';
import type { OmnichannelContactsEndpoints } from '../../server/api/v1/omnichannel/contact';
import type { LivechatCustomFieldsEndpoints } from '../../server/api/v1/omnichannel/customField';
import type { LivechatAnalyticsEndpoints } from '../../server/api/v1/omnichannel/dashboards';
import type { LivechatInquiriesEndpoints } from '../../server/api/v1/omnichannel/inquiries';
import type {
	LivechatAnalyticsEndpoints as LivechatVisitorDepartmentTransferEndpoints,
	LivechatRoomsEndpoints,
} from '../../server/api/v1/omnichannel/room';
import type { PermissionsEndpoints } from '../../server/api/v1/permissions';
import type { PushEndpoints } from '../../server/api/v1/push';
import type { RolesEndpoints } from '../../server/api/v1/roles';
import type { RoomEndpoints } from '../../server/api/v1/rooms';
import type { TeamsEndpoints } from '../../server/api/v1/teams';
import type { UploadsEndpoints } from '../../server/api/v1/uploads';
import type { UsersEndpoints } from '../../server/api/v1/users';

// Keep the route definitions inferred from API.v1 in sync with the shared client contract.
declare module '@rocket.chat/rest-typings' {
	interface Endpoints
		extends
			AutotranslateEndpoints,
			CallHistoryInfoEndpoints,
			CallHistoryListEndpoints,
			ChatEndpoints,
			CommandsEndpoints,
			CustomSoundEndpoints,
			CustomUserStatusEndpoints,
			DmEndpoints,
			E2eEndpoints,
			EmojiCustomCreateEndpoints,
			InvitesEndpoints,
			LivechatAgentsEndpoints,
			LivechatAnalyticsEndpoints,
			LivechatBusinessHoursEndpoints,
			LivechatConfigEndpoints,
			LivechatCustomFieldsEndpoints,
			LivechatInquiriesEndpoints,
			LivechatRoomsEndpoints,
			LivechatVisitorDepartmentTransferEndpoints,
			LoginCodeEndpoints,
			MediaCallsAnswerEndpoints,
			MediaCallsInfoEndpoints,
			MediaCallsStateEndpoints,
			OauthAppsEndpoints,
			OmnichannelContactsEndpoints,
			PermissionsEndpoints,
			PushEndpoints,
			RolesEndpoints,
			RoomEndpoints,
			TeamsEndpoints,
			UploadsEndpoints,
			UsersEndpoints {}
}
