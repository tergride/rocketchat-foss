import type { VideoAttachmentProps } from '@rocket.chat/core-typings';
import { Box, MessageBlock, MessageGenericPreview } from '@rocket.chat/fuselage';
import { useMediaUrl } from '@rocket.chat/ui-contexts';
import { useCallback, useMemo } from 'react';

import { useReloadOnError } from './hooks/useReloadOnError';
import { userAgentMIMETypeFallback } from '../../../../../lib/utils/userAgentMIMETypeFallback';
import MarkdownText from '../../../../MarkdownText';
import MessageCollapsible from '../../../MessageCollapsible';
import MessageContentBody from '../../../MessageContentBody';

const VideoAttachment = ({
	title,
	video_url: url,
	video_type: type,
	video_size: size,
	description,
	descriptionMd,
	title_link: link,
	title_link_download: hasDownload,
	collapsed,
}: VideoAttachmentProps) => {
	const getURL = useMediaUrl();
	const src = useMemo(() => getURL(url), [getURL, url]);
	const { mediaRef } = useReloadOnError(src, 'video');
	const videoRef = useCallback(
		(node: HTMLVideoElement) => {
			const cleanup = mediaRef(node);
			const release = () => {
				cleanup();
				// A ref can also be detached during a React update. Stop only players that actually left the DOM.
				queueMicrotask(() => {
					if (
						node.isConnected ||
						document.pictureInPictureElement === node ||
						(!node.currentSrc && !node.hasAttribute('src') && !node.networkState)
					) {
						return;
					}
					node.pause();
					node.removeAttribute('src');
					node.querySelectorAll('source').forEach((source) => source.removeAttribute('src'));
					node.load();
				});
			};
			let poster: URL;
			try {
				poster = new URL(src, window.location.href);
			} catch {
				return release;
			}
			if (poster.origin !== window.location.origin || !poster.pathname.includes('/file-upload/') || !window.IntersectionObserver) {
				return release;
			}
			poster.pathname = poster.pathname.replace('/file-upload/', '/video-preview/');
			let timer: number | undefined;
			let pending: AbortController | undefined;
			let objectURL: string | undefined;
			let retries = 0;

			const cancel = () => {
				window.clearTimeout(timer);
				pending?.abort();
				pending = undefined;
			};

			const request = async () => {
				if (!node.paused || node.currentTime || !node.isConnected) {
					return;
				}
				const controller = new AbortController();
				pending = controller;
				try {
					const response = await fetch(poster.href, { signal: controller.signal, mode: 'same-origin', redirect: 'error' });
					if (controller.signal.aborted) {
						return;
					}
					if (response.status === 503 && retries < 2) {
						retries++;
						timer = window.setTimeout(request, 2000);
						return;
					}
					if (!response.ok || response.headers.get('Content-Type') !== 'image/webp') {
						return;
					}
					const image = await response.blob();
					if (!controller.signal.aborted && node.paused && !node.currentTime && node.isConnected) {
						objectURL = URL.createObjectURL(image);
						node.poster = objectURL;
						observer.disconnect();
					}
				} catch {
					// An unavailable poster must never prevent playback.
				} finally {
					if (pending === controller) {
						pending = undefined;
					}
				}
			};
			const observer = new IntersectionObserver(
				(entries) => {
					cancel();
					const entry = entries.at(-1);
					if (entry?.isIntersecting && entry.intersectionRatio >= 0.01 && !objectURL) {
						// The virtual list briefly places offscreen rows in the viewport before measuring them.
						timer = window.setTimeout(request, 350);
					}
				},
				{ threshold: 0.01 },
			);
			const stop = () => {
				cancel();
				observer.disconnect();
			};
			node.addEventListener('play', stop, { once: true });
			observer.observe(node);
			return () => {
				stop();
				node.removeEventListener('play', stop);
				node.removeAttribute('poster');
				if (objectURL) {
					URL.revokeObjectURL(objectURL);
				}
				release();
			};
		},
		[mediaRef, src],
	);

	return (
		<>
			{descriptionMd ? <MessageContentBody md={descriptionMd} /> : <MarkdownText parseEmoji content={description} />}
			<MessageCollapsible title={title} hasDownload={hasDownload} link={getURL(link || url)} size={size} isCollapsed={collapsed}>
				<MessageBlock fixedWidth>
					<MessageGenericPreview>
						<Box
							key={src}
							is='video'
							controls
							preload='none'
							ref={videoRef}
							position='relative'
							style={{ width: '100%', aspectRatio: 'auto 16 / 9' }}
						>
							<source src={src} type={userAgentMIMETypeFallback(type)} />
						</Box>
					</MessageGenericPreview>
				</MessageBlock>
			</MessageCollapsible>
		</>
	);
};

export default VideoAttachment;
