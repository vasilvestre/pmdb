import React, { useEffect, useMemo, useState } from 'react';
import { flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table';
import { hallOf } from './racks.mjs';
import { buildSearch, parseView, sortingFromParam, sortToParam } from './benchmark-url.mjs';

const fixed = digits => value => value == null ? '—' : value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const metric = (id, header, get, digits) => ({ id, header, accessorFn: row => get(row) ?? undefined, sortUndefined: 'last', sortDescFirst: true, meta: { format: fixed(digits), bar: true } });

const shortName = row => row.serverName.split('.')[0];
const columns = [
  { id: 'follow', header: 'Follow', enableSorting: false, accessorFn: () => undefined, meta: { follow: true } },
  { id: 'serverName', header: 'Node', accessorFn: shortName, meta: { node: true } },
  { id: 'runs', header: 'Runs', accessorFn: row => row.runs, sortDescFirst: true, meta: { format: fixed(0) } },
  metric('4k', '4k MB/s', row => row.mbps['4k'], 2),
  metric('iops', '4k IOPS', row => row.iops4k, 0),
  metric('64k', '64k MB/s', row => row.mbps['64k'], 2),
  metric('512k', '512k MB/s', row => row.mbps['512k'], 2),
  metric('1m', '1m MB/s', row => row.mbps['1m'], 2),
  metric('send', 'Send Gbit/s', row => row.sendGbit, 2),
  metric('recv', 'Recv Gbit/s', row => row.recvGbit, 2),
];

export default function BenchmarksPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const initial = useMemo(() => parseView(window.location.search), []);
  const [selected, setSelected] = useState(() => new Set(initial.nodes));
  const [only, setOnly] = useState(initial.only);
  const [search, setSearch] = useState(initial.q);
  const [hall, setHall] = useState(initial.hall);
  const [sorting, setSorting] = useState(() => sortingFromParam(initial.sort, columns.filter(c => c.enableSorting !== false).map(c => c.id)));
  const [copied, setCopied] = useState('');
  useEffect(() => {  // the address bar always holds the current view, so it can be bookmarked or shared
    const next = buildSearch({ nodes: [...selected], only, q: search, hall, sort: sortToParam(sorting) });
    if (next !== window.location.search) window.history.replaceState(null, '', `${window.location.pathname}${next}`);
  }, [selected, only, search, hall, sorting]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/benchmarks', { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Could not load the benchmarks.')))
      .then(list => setRows(list.filter(row => row.runs > 0)))
      .catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, []);
  const data = useMemo(() => (rows || []).filter(row => (!hall || hallOf(row.serverName) === hall) && row.serverName.toLowerCase().includes(search.trim().toLowerCase()) && (!only || selected.has(shortName(row)))), [rows, hall, search, only, selected]);
  const halls = useMemo(() => [...new Set((rows || []).map(row => hallOf(row.serverName)))].sort(), [rows]);
  const table = useReactTable({ data, columns, state: { sorting }, onSortingChange: setSorting, getRowId: shortName, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getFilteredRowModel: getFilteredRowModel() });
  const max = useMemo(() => Object.fromEntries(columns.filter(c => c.meta?.bar).map(c => [c.id, Math.max(0, ...data.map(row => c.accessorFn(row) ?? 0))])), [data]);
  const total = (rows || []).reduce((sum, row) => sum + row.runs, 0);
  return <div className="app">
    <header className="topbar"><a className="brand" href="/"><span className="brand-mark" aria-hidden="true">▦</span>pmdb<span className="brand-dot">.</span>fyi</a><nav className="topnav"><a href="/">Servers</a><a href="/racks">Racks</a><a href="/yabs" aria-current="page">Benchmarks</a></nav></header>
    <main>
      <h1 className="racks-title">YABS benchmarks</h1>
      <p className="racks-note">Averages over the last 6 months of submitted runs{rows ? `: ${total} run(s) on ${rows.length} node(s)` : ''}. Disk figures are fio mixed read/write throughput (IOPS for 4k); network figures are each run's best iperf3 location. Tick Follow on your nodes, then show only those: the address bar keeps the selection, filters and sort, so you can bookmark it.</p>
      {error && <div className="error-box" role="alert">{error}</div>}
      {!rows && !error && <p role="status">Loading benchmarks…</p>}
      {rows && <>
        <div className="toolbar">
          <label className="search"><span className="sr-only">Search nodes</span><span aria-hidden="true">⌕</span><input type="search" placeholder="Search node…" value={search} onChange={e => setSearch(e.target.value)} /></label>
          <label className="sr-only" htmlFor="hall-filter">Filter by hall</label>
          <select id="hall-filter" value={hall} onChange={e => setHall(e.target.value)}><option value="">All halls</option>{halls.map(item => <option key={item}>{item}</option>)}</select>
          <label className="only-selected"><input type="checkbox" checked={only} disabled={!selected.size} onChange={e => setOnly(e.target.checked)} /> Only my {selected.size} followed node{selected.size === 1 ? '' : 's'}</label>
          {selected.size > 0 && <button type="button" className="reset" onClick={() => { setSelected(new Set()); setOnly(false); }}>Clear selection</button>}
          <button type="button" className="refresh-button" onClick={() => navigator.clipboard?.writeText(window.location.href).then(() => setCopied('Link copied'), () => setCopied('Copy the address bar instead'))}>Copy link</button>
          <span role="status" className="copy-status">{copied}</span>
        </div>
        <div className="table-scroll bench-table" role="region" aria-label="Benchmark averages" tabIndex={0}>
          <table><caption className="sr-only">Average benchmark results per node over the last 6 months.</caption>
            <thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => <th scope="col" key={header.id} aria-sort={header.column.getIsSorted() === 'asc' ? 'ascending' : header.column.getIsSorted() === 'desc' ? 'descending' : 'none'}><button onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header, header.getContext())}{header.column.getCanSort() && <span aria-hidden="true" className={header.column.getIsSorted() ? 'sort active' : 'sort'}>{header.column.getIsSorted() === 'asc' ? '↑' : header.column.getIsSorted() === 'desc' ? '↓' : '↕'}</span>}</button></th>)}</tr>)}</thead>
            <tbody>{table.getRowModel().rows.length ? table.getRowModel().rows.map(row => <tr key={row.id} className={selected.has(row.id) ? 'followed' : undefined}>{row.getVisibleCells().map(cell => {
              const meta = cell.column.columnDef.meta || {}, value = cell.getValue();
              if (meta.follow) return <td key={cell.id}><input type="checkbox" aria-label={`Follow ${row.id}`} checked={selected.has(row.id)} onChange={e => setSelected(previous => { const next = new Set(previous); e.target.checked ? next.add(row.id) : next.delete(row.id); if (!next.size) setOnly(false); return next; })} /></td>;
              if (meta.node) return <td key={cell.id}><a className="server-name node-link" href={`/nodes/${encodeURIComponent(row.original.serverName)}?from=yabs`}>{value}</a></td>;
              const share = meta.bar && value != null && max[cell.column.id] ? Math.round(value / max[cell.column.id] * 100) : 0;
              return <td key={cell.id} className="num" style={meta.bar ? { '--share': `${share}%` } : undefined}>{meta.format(value)}</td>;
            })}</tr>) : <tr><td colSpan={columns.length}>No matching nodes.</td></tr>}</tbody>
          </table>
        </div>
      </>}
    </main>
  </div>;
}
