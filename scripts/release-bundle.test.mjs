import assert from 'node:assert/strict';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { compactModules } from './release-bundle.mjs';

const uws = 'meteor/ddp-server/node_modules/uWebSockets.js/';
const abi = process.versions.modules;

function fixture(t) {
	const root = mkdtempSync(join(tmpdir(), 'release-bundle-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const put = (name, data = 'binary', mode = 0o644) => {
		const path = join(root, name);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, data, { mode });
		return path;
	};
	const required = [
		put(uws + 'uws_linux_x64_' + abi + '.node'),
		put('isolated-vm/prebuilds/linux-x64/isolated-vm.abi' + abi + '.glibc.node'),
		put('sodium-native/prebuilds/linux-x64/sodium-native.node'),
	];
	return { root, put, required };
}

test('removes only unused binaries at known package paths', (t) => {
	const { root, put, required } = fixture(t);
	const unused = [
		put(uws + 'uws_linux_arm64_' + abi + '.node'),
		put(uws + 'uws_linux_x64_1.node'),
		put('isolated-vm/prebuilds/win32-x64/isolated-vm.abi137.node'),
		put('sodium-native/prebuilds/android-arm/sodium-native.bare'),
		put('sodium-native/prebuilds/darwin-arm64/sodium-native.node'),
	];
	const keep = [
		...required,
		put(uws + 'LICENSE'),
		put('isolated-vm/prebuilds/linux-x64/isolated-vm.abi127.musl.node'),
		put('sodium-native/prebuilds/linux-x64/sodium-native.bare'),
		put('sodium-native/prebuilds/android-arm/LICENSE'),
		put('other/prebuilds/linux-arm64/sodium-native.node'),
		put('other/uws_linux_x64_1.node'),
	];
	assert.equal(compactModules(root).removed, unused.length);
	for (const file of unused) assert.equal(existsSync(file), false, file);
	for (const file of keep) assert.equal(readFileSync(file, 'utf8'), 'binary', file);
});

test('missing target aborts before changing the bundle', (t) => {
	const { root, put, required } = fixture(t);
	const other = put(uws + 'uws_win32_x64_137.node');
	rmSync(required[0]);
	assert.throws(() => compactModules(root), { code: 'ENOENT' });
	assert.ok(existsSync(other));
});

test('links identical files without changing paths, content or existing links', (t) => {
	const { root, put } = fixture(t);
	const data = Buffer.alloc(4096, 42);
	const a = put('a/index.js', data);
	const b = put('b/index.js', data);
	const different = put('c/index.js', Buffer.alloc(4096, 41));
	const existing = put('d/index.js', data);
	const alias = join(root, 'alias');
	linkSync(existing, alias);
	const inode = (file) => statSync(file, { bigint: true }).ino;
	const original = inode(existing);
	if (process.platform !== 'win32') {
		put('executable', data, 0o755);
		symlinkSync(root, join(root, 'cycle'));
	}
	assert.deepEqual(compactModules(root), { removed: 0, linked: 1, bytesSaved: data.length });
	assert.equal(inode(a), inode(b));
	assert.notEqual(inode(a), inode(different));
	assert.equal(inode(existing), original);
	assert.equal(inode(alias), original);
	assert.deepEqual(readFileSync(b), data);
	assert.deepEqual(compactModules(root), { removed: 0, linked: 0, bytesSaved: 0 });
});

function esbuildFixture(t, { different = false, mode = 0o755 } = {}) {
	const { root, put } = fixture(t);
	const data = Buffer.alloc(8192, 42);
	const apps = '@rocket.chat/apps/node_modules/';
	const platform = '@esbuild/linux-x64/bin/esbuild';
	const standalone = put(platform, data, 0o755);
	const launcher = put('esbuild/bin/esbuild', data, 0o755);
	const nested = put(apps + 'esbuild/bin/esbuild', different ? Buffer.alloc(data.length, 41) : data, mode);
	const alias = join(root, 'esbuild/node_modules', platform);
	const nestedAlias = join(root, apps, platform);
	for (const [file, link] of [[launcher, alias], [nested, nestedAlias]]) {
		mkdirSync(dirname(link), { recursive: true });
		linkSync(file, link);
	}
	return { root, data, standalone, launcher, alias, nested, nestedAlias };
}

test('joins matching esbuild pairs once and leaves the independent platform binary alone', (t) => {
	const { root, data, standalone, launcher, alias, nested, nestedAlias } = esbuildFixture(t);
	const inode = (path) => statSync(path, { bigint: true }).ino;
	assert.deepEqual(compactModules(root), { removed: 0, linked: 2, bytesSaved: data.length });
	for (const path of [launcher, alias, nested, nestedAlias]) {
		assert.equal(inode(path), inode(launcher));
		assert.deepEqual(readFileSync(path), data);
	}
	assert.notEqual(inode(standalone), inode(launcher));
	assert.deepEqual(compactModules(root), { removed: 0, linked: 0, bytesSaved: 0 });
});

test('does not split existing groups or merge distinct esbuild binaries', (t) => {
	const cases = [{ different: true }, { extraLink: true }, { missing: true }];
	if (process.platform !== 'win32') cases.push({ mode: 0o644 });
	for (const options of cases) {
		const { root, launcher, nested, nestedAlias } = esbuildFixture(t, options);
		if (options.extraLink) linkSync(nested, join(root, 'other'));
		if (options.missing) rmSync(nestedAlias);
		const before = statSync(nested, { bigint: true }).ino;
		assert.equal(compactModules(root).linked, 0);
		assert.equal(statSync(nested, { bigint: true }).ino, before);
		assert.notEqual(statSync(launcher, { bigint: true }).ino, before);
	}
});
