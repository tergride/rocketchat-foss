import { mockAppRoot } from '@rocket.chat/mock-providers';
import { render } from '@testing-library/react';

import VideoAttachment from './VideoAttachment';

jest.mock('@rocket.chat/ui-contexts', () => ({
	...jest.requireActual('@rocket.chat/ui-contexts'),
	useMediaUrl: () => (url: string) => url,
}));

describe('VideoAttachment previews', () => {
	const originalFetch = global.fetch;
	const createURL = URL.createObjectURL;
	const revokeURL = URL.revokeObjectURL;
	const response = { ok: true, status: 200, headers: { get: () => 'image/webp' }, blob: async () => new Blob() };
	const original = window.IntersectionObserver;
	let video: HTMLVideoElement;
	let report: (visible: boolean) => void;

	beforeEach(() => {
		jest.useFakeTimers();
		global.fetch = jest.fn().mockResolvedValue(response);
		URL.createObjectURL = jest.fn().mockReturnValue('blob:frame');
		URL.revokeObjectURL = jest.fn();
		window.IntersectionObserver = jest.fn().mockImplementation((callback) => {
			report = (visible) => callback([{ isIntersecting: visible, intersectionRatio: visible ? 1 : 0 }]);
			return {
				observe: (element: HTMLVideoElement) => {
					video = element;
				},
				disconnect: jest.fn(),
			};
		});
	});

	afterEach(() => {
		window.IntersectionObserver = original;
		global.fetch = originalFetch;
		URL.createObjectURL = createURL;
		URL.revokeObjectURL = revokeURL;
		jest.restoreAllMocks();
		jest.useRealTimers();
	});

	it('ignores transient visibility during layout, then requests only a same-origin poster', async () => {
		const src = '/chat/file-upload/id/clip.mp4?token=example';
		const { unmount } = render(<VideoAttachment video_url={src} video_type='video/mp4' video_size={1} />, {
			wrapper: mockAppRoot().build(),
		});
		expect(video).toHaveAttribute('preload', 'none');
		report(true);
		jest.advanceTimersByTime(50);
		report(false);
		jest.advanceTimersByTime(500);
		expect(video).not.toHaveAttribute('poster');
		report(true);
		jest.advanceTimersByTime(500);
		await jest.advanceTimersByTimeAsync(0);
		expect(global.fetch).toHaveBeenCalledTimes(1);
		expect(global.fetch).toHaveBeenCalledWith(
			new URL('/chat/video-preview/id/clip.mp4?token=example', window.location.href).href,
			expect.objectContaining({ mode: 'same-origin' }),
		);
		expect(video.poster).toBe('blob:frame');
		unmount();
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:frame');
		expect(video).not.toHaveAttribute('poster');
	});

	it('retries a busy preview only while visible', async () => {
		const fetch = jest.fn().mockResolvedValueOnce({ status: 503 }).mockResolvedValue(response);
		global.fetch = fetch;
		render(<VideoAttachment video_url='/file-upload/id/v.mp4' video_type='video/mp4' video_size={1} />, { wrapper: mockAppRoot().build() });
		report(true);
		await jest.advanceTimersByTimeAsync(500);
		expect(fetch).toHaveBeenCalledTimes(1);
		await jest.advanceTimersByTimeAsync(2000);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(video.poster).toBe('blob:frame');
	});

	it('aborts hidden previews and releases a detached player without pausing a connected one', async () => {
		const fetch = jest.fn().mockImplementation(() => new Promise(() => undefined));
		global.fetch = fetch;
		const { unmount } = render(<VideoAttachment video_url='/file-upload/id/v.mp4' video_type='video/mp4' video_size={1} />, {
			wrapper: mockAppRoot().build(),
		});
		const pause = jest.spyOn(video, 'pause').mockImplementation(() => undefined);
		const load = jest.spyOn(video, 'load').mockImplementation(() => undefined);
		Object.defineProperty(video, 'currentSrc', { value: '/file-upload/id/v.mp4' });
		report(true);
		await jest.advanceTimersByTimeAsync(400);
		report(false);
		expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
		expect(pause).not.toHaveBeenCalled();
		unmount();
		jest.runAllTicks();
		expect(pause).toHaveBeenCalledTimes(1);
		expect(load).toHaveBeenCalledTimes(1);
	});
});
