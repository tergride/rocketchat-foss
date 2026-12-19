import { randomUUID } from 'node:crypto';

import type { IBlock } from '@rocket.chat/apps-engine/definition/uikit';
import type { LayoutBlock } from '@rocket.chat/ui-kit';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export class UIHelper {
	/**
	 * Assign blockId, appId and actionId to every block/element inside the array, including those nested in
	 * container, layout, conditional, card and data_table blocks
	 * @param blocks the blocks that will be iterated and assigned the ids
	 * @param appId the appId that will be assigned to
	 * @returns the array of block with the ids properties assigned
	 */
	public static assignIds(blocks: Array<IBlock | LayoutBlock>, appId: string): Array<IBlock | LayoutBlock> {
		blocks.forEach((block) => UIHelper.assignBlockIds(block, appId));

		return blocks;
	}

	private static assignBlockIds(block: unknown, appId: string): void {
		if (!isObject(block)) {
			return;
		}

		if (!block.appId) {
			block.appId = appId;
		}
		if (!block.blockId) {
			block.blockId = randomUUID();
		}

		// A carousel holds cards, which are blocks of their own.
		if (block.type === 'carousel') {
			UIHelper.assignNested(block.elements, appId);
		} else {
			UIHelper.assignActionIds(block.elements);
		}

		// Elements sit in `elements` (actions, context), `accessory` (section), `element` (input), `actions` (card) or `tabs`.
		UIHelper.assignActionIds(block.accessory);
		UIHelper.assignActionIds(block.element);
		UIHelper.assignActionIds(block.actions);
		UIHelper.assignActionIds(block.tabs);

		if (block.type === 'data_table' && Array.isArray(block.rows)) {
			block.rows.forEach((row: unknown) => {
				if (Array.isArray(row)) {
					row.forEach((cell: unknown) => {
						if (isObject(cell) && cell.type === 'action_cell') {
							UIHelper.assignActionIds(cell.element);
						}
					});
				}
			});
		}

		UIHelper.assignNested(block.child_blocks, appId);
		UIHelper.assignNested(block.fallback, appId);
		UIHelper.assignNested(block.render, appId);

		if (block.type === 'layout' && Array.isArray(block.rows)) {
			block.rows.forEach((row: unknown) => {
				if (isObject(row) && Array.isArray(row.items)) {
					row.items.forEach((item: unknown) => {
						if (isObject(item)) {
							UIHelper.assignBlockIds(item.block, appId);
						}
					});
				}
			});
		}
	}

	private static assignNested(blocks: unknown, appId: string): void {
		if (Array.isArray(blocks)) {
			blocks.forEach((block) => UIHelper.assignBlockIds(block, appId));
		}
	}

	private static assignActionIds(elements: unknown): void {
		[elements].flat().forEach((element: unknown) => {
			if (isObject(element) && !element.actionId) {
				element.actionId = randomUUID();
			}
		});
	}
}
