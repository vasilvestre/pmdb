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
