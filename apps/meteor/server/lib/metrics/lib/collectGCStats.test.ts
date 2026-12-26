import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';

import { Registry } from '@prometheus-io/client';
import { expect } from 'chai';

import { collectGCStats } from './collectGCStats';

describe('Prometheus GC counters', () => {
	it('keeps the previous names, V8 labels, seconds and only positive reclaimed bytes across resets', async () => {
		const source = new EventEmitter();
		const registry = new Registry();
		collectGCStats(registry, source);
		source.emit('stats', { gctype: 4, pause: 125000000, diff: { usedHeapSize: -512 } });
		source.emit('stats', { gctype: 4, pause: 125000000, diff: { usedHeapSize: 1024 } });
		const metrics = await registry.metrics();
		expect(metrics).to.include('nodejs_gc_runs_total{gctype="MarkSweepCompact"} 2');
		expect(metrics).to.include('nodejs_gc_pause_seconds_total{gctype="MarkSweepCompact"} 0.25');
		expect(metrics).to.include('nodejs_gc_reclaimed_bytes_total{gctype="MarkSweepCompact"} 512');

		registry.resetMetrics();
		source.emit('stats', { gctype: 1, pause: 100, diff: { usedHeapSize: 0 } });
		const reset = await registry.metrics();
		expect(reset).not.to.include('MarkSweepCompact');
		expect(reset).to.include('nodejs_gc_runs_total{gctype="Scavenge"} 1');
	});
});
