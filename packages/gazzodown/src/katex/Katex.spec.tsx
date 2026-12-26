import { render } from '@testing-library/react';

import KatexBlock from './KatexBlock';
import KatexElement from './KatexElement';
import KatexErrorBoundary from './KatexErrorBoundary';

it('renders inline and display math without enabling links or unbounded dimensions', () => {
	const { container } = render(
		<>
			<KatexElement code='\href{https://example.invalid}{x^2}' />
			<KatexBlock code='\rule{999em}{1em}' />
		</>,
	);
	expect(container.querySelectorAll('.katex')).toHaveLength(2);
	expect(container.querySelectorAll('.katex-display')).toHaveLength(1);
	expect(container.querySelector('a')).toBeNull();
	expect(container.querySelector('.katex-display mspace')?.getAttribute('width')).toBe('100em');
});

it('keeps invalid expressions readable as plain text', () => {
	const code = '\\frac{<img>}{';
	const { container } = render(
		<KatexErrorBoundary code={code}>
			<KatexElement code={code} />
		</KatexErrorBoundary>,
	);
	expect(container).toHaveTextContent(code);
	expect(container.querySelector('img')).toBeNull();
});
