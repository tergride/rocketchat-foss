import assert from 'node:assert/strict';
import { it } from 'node:test';

import { UIKitInteractionResponder } from '@rocket.chat/apps-engine/definition/uikit/UIKitInteractionResponder';

it('keeps the trigger ID on modal responses and uses the same fallback as opening a modal', () => {
	for (const context of [{ appId: 'app' }, { appId: 'app', triggerId: 'trigger' }]) {
		const responder = new UIKitInteractionResponder(context);
		const view = { id: 'dialog', blocks: [] };
		const expected = context.triggerId ?? '';

		assert.equal(responder.openModalViewResponse(view).triggerId, expected);
		assert.equal(responder.pushModalViewResponse(view).triggerId, expected);
		assert.equal(responder.clearModalViewsResponse().triggerId, expected);
		assert.equal(responder.closeModalViewResponse(view.id).triggerId, expected);
	}
});
