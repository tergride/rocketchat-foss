import { Counter, type Registry } from '@prometheus-io/client';

type GCStats = { gctype: number; pause: number; diff: { usedHeapSize: number } };
export type GCSource = { on: (event: 'stats', listener: (stats: GCStats) => void) => void };

// Keep the V8 labels exported by prometheus-gc-stats on Node 24.
const gcTypes: Record<number, string> = {
	0: 'Unknown',
	1: 'Scavenge',
	2: 'MinorMarkCompact',
	4: 'MarkSweepCompact',
	8: 'IncrementalMarking',
	16: 'ProcessWeakCallbacks',
	31: 'All',
};

export const collectGCStats = (registry: Registry, source: GCSource): void => {
	const counter = (name: string, help: string) => new Counter({ name, help, labelNames: ['gctype'], registers: [registry] });
	const runs = counter('nodejs_gc_runs_total', 'Count of total garbage collections.');
	const pause = counter('nodejs_gc_pause_seconds_total', 'Time spent in GC Pause in seconds.');
	const reclaimed = counter('nodejs_gc_reclaimed_bytes_total', 'Total number of bytes reclaimed by GC.');

	source.on('stats', (stats) => {
		const type = gcTypes[stats.gctype] ?? 'Unknown';
		runs.labels(type).inc();
		pause.labels(type).inc(stats.pause / 1e9);
		if (stats.diff.usedHeapSize < 0) {
			reclaimed.labels(type).inc(-stats.diff.usedHeapSize);
		}
	});
};
