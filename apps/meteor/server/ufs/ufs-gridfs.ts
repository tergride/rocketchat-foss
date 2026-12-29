import type { IUpload } from '@rocket.chat/core-typings';
import type { ObjectId } from 'mongodb';

import { UploadFS } from './ufs';
import type { StoreOptions } from './ufs-store';
import { db, GridFSBucket } from '../database/utils';

type GridFSStoreOptions = StoreOptions & {
	chunkSize: number;
	collectionName: string;
};

export class GridFSStore extends UploadFS.Store {
	protected chunkSize: number;

	protected collectionName: string;

	async getReadChunkSize(fileId: string): Promise<number> {
		const meta = await db
			.collection<{ _id: string; chunkSize: number }>(`${this.collectionName}.files`)
			.findOne({ _id: fileId }, { projection: { chunkSize: 1 } });
		const size = meta?.chunkSize;
		return size && Number.isSafeInteger(size) && size > 0 && size <= 1024 * 1024 ? size : this.chunkSize;
	}

	constructor(options: GridFSStoreOptions) {
		// Default options
		options = Object.assign(
			{
				chunkSize: 1024 * 255,
				collectionName: 'uploadfs',
			},
			options,
		);

		// Check options
		if (typeof options.chunkSize !== 'number') {
			throw new TypeError('GridFSStore: chunkSize is not a number');
		}
		if (typeof options.collectionName !== 'string') {
			throw new TypeError('GridFSStore: collectionName is not a string');
		}

		super(options);

		this.chunkSize = options.chunkSize;
		this.collectionName = options.collectionName;

		const mongoStore = new GridFSBucket(db, {
			bucketName: options.collectionName,
			chunkSizeBytes: this.chunkSize,
		});

		this.delete = async function (fileId) {
			const collectionName = `${options.collectionName}.files`;
			const file = await db.collection(collectionName).findOne({ _id: fileId as any });

			if (file) {
				await mongoStore.delete(fileId as unknown as ObjectId);
			}
		};

		this.getReadStream = async function (fileId: string, file: IUpload, options?: { start?: number; end?: number }) {
			// HTTP includes the last byte, while GridFS stops before the end offset.
			const bounds = options?.end === undefined ? options : { ...options, end: options.end + 1 };
			const download = mongoStore.openDownloadStream(fileId as unknown as ObjectId, bounds);

			// Destroying a partially consumed stream alone leaves the MongoDB cursor open.
			download.once('close', () => {
				if (!download.readableEnded) {
					void download.abort().catch((err) => this.onReadError(err, fileId, file));
				}
			});
			return download;
		};

		this.getWriteStream = async function (fileId: string, file: IUpload, _options?: any) {
			const writeStream = mongoStore.openUploadStreamWithId(fileId as unknown as ObjectId, fileId, {
				chunkSizeBytes: this.chunkSize,
				contentType: file.type,
			});
			let finished = false;
			writeStream.on('finish', () => {
				finished = true;
			});
			writeStream.on('close', () => {
				if (!finished) {
					writeStream.emit('finish');
				}
			});
			return writeStream;
		};
	}
}

// Add store to UFS namespace
UploadFS.store.GridFS = GridFSStore;
