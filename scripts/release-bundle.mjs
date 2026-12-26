import { createHash } from 'node:crypto';
import { linkSync, lstatSync, readFileSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const uws = 'meteor/ddp-server/node_modules/uWebSockets.js';
const required = [
	uws + '/uws_linux_x64_' + process.versions.modules + '.node',
	'isolated-vm/prebuilds/linux-x64/isolated-vm.abi' + process.versions.modules + '.glibc.node',
	'sodium-native/prebuilds/linux-x64/sodium-native.node',
];

function unusedBinary(dir, name) {
	if (dir === uws) {
		return /^uws_(linux|darwin|win32)_(x64|arm64)_\d+\.node$/.test(name) && dir + '/' + name !== required[0];
	}
	if (dir.endsWith('/linux-x64')) return false;
	if (/^isolated-vm\/prebuilds\/[^/]+$/.test(dir)) return /^isolated-vm\.abi\d+(\.glibc|\.musl)?\.node$/.test(name);
	if (/^sodium-native\/prebuilds\/[^/]+$/.test(dir)) return /^sodium-native\.(bare|node)$/.test(name);
	return false;
}

export function compactModules(root) {
	for (const file of required) {
		const stat = lstatSync(join(root, file));
		if (!stat.isFile() || !stat.size) throw new Error('Missing native binary: ' + file);
	}

	const originals = new Map();
	const totals = { removed: 0, linked: 0, bytesSaved: 0 };

	function visit(dir) {
		for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
			if (entry.name.startsWith('.env')) continue;
			const relative = dir ? dir + '/' + entry.name : entry.name;
			if (entry.isDirectory()) {
				visit(relative);
				continue;
			}
			if (!entry.isFile()) continue;
			const path = join(root, relative);
			const { size, mode, uid, gid, nlink } = lstatSync(path);
			if (unusedBinary(dir, entry.name)) {
				unlinkSync(path);
				totals.removed++;
				if (nlink === 1) totals.bytesSaved += size;
				continue;
			}

			// Leave existing hard links intact and avoid hashing small files.
			if (size < 4096 || nlink !== 1) continue;
			const data = readFileSync(path);
			const key = [size, mode, uid, gid, createHash('sha256').update(data).digest('hex')].join(':');
			const original = originals.get(key);
			if (!original) {
				originals.set(key, path);
				continue;
			}
			if (!readFileSync(original).equals(data)) continue;
			const temp = path + '.release-link';
			linkSync(original, temp);
			renameSync(temp, path);
			totals.linked++;
			totals.bytesSaved += size;
		}
	}

	visit('');
	return totals;
}

if (import.meta.main) {
	if (process.platform !== 'linux' || process.arch !== 'x64') throw new Error('Expected Linux x64');
	console.log('Release modules:', compactModules('/tmp/release/bundle/programs/server/npm/node_modules'));
}
