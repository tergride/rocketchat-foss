import { parse } from 'node:querystring';

const requestBase = 'http://localhost';

export function getUrlQuery(input = '') {
	if (!URL.canParse(input, requestBase)) {
		return parse('');
	}

	// Preserve repeated values as arrays so that ambiguous tickets and tokens are never treated as single values.
	return parse(new URL(input, requestBase).search.slice(1));
}
