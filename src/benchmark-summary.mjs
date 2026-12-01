import { BLOCKS, bestMbit, blockIops, blockMBps } from './racks.mjs';

const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

// Averages over a node's runs. Disk figures are the fio combined read+write results
// (MB/s per block size, IOPS for 4k); network figures are the best iperf location of
// each run, in Gbit/s. A run without a figure does not count towards that figure.
export function summarize(runs) {
  const column = pick => mean(runs.map(pick).filter(value => value != null));
  const gbit = key => column(run => { const value = bestMbit(run.speed, key); return value == null ? null : value / 1000; });
  return {
    runs: runs.length,
    lastAt: runs.reduce((latest, run) => run.at > latest ? run.at : latest, ''),
    mbps: Object.fromEntries(BLOCKS.map(block => [block, column(run => blockMBps(run.disk, block))])),
    iops4k: column(run => blockIops(run.disk, '4k')),
    sendGbit: gbit('send'),
    recvGbit: gbit('receive'),
  };
}

export const WINDOW_MONTHS = 6;

export function windowStart(now = new Date(), months = WINDOW_MONTHS) {
  const start = new Date(now);
  start.setUTCMonth(start.getUTCMonth() - months);
  return start.toISOString();
}

// How a figure compares with the median of all nodes: "up" is better than normal,
// "same" is within 10 % of the median, "down" is worse. No figure, no verdict.
export const NORMAL_MARGIN = 0.1;

export function median(values) {
  const sorted = values.filter(value => value != null).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function verdict(value, normal) {
  if (value == null || !normal) return null;
  const ratio = value / normal;
  return ratio > 1 + NORMAL_MARGIN ? 'up' : ratio < 1 - NORMAL_MARGIN ? 'down' : 'same';
}
