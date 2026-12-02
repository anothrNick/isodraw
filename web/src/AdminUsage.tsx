import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api, type UsageSummary, type UsageTotal } from './api';
import { Table } from './AdminPage';
import { Loading } from './App';
import { cn } from '@/lib/utils';

/**
 * How IsoDraw is used, from the API's daily counts per workspace: requests by
 * surface (the editor, AI apps, the CLI, scripts), AI apps, MCP tools, product
 * events and routes. Counts only: no people, no content.
 */

type Days = 7 | 30 | 90;

/** Surfaces in a fixed order, each with its own series color. */
const SURFACES = [
  { key: 'ui', label: 'Editor', color: 'var(--series-1)' },
  { key: 'mcp', label: 'AI apps (MCP)', color: 'var(--series-2)' },
  { key: 'mcp-local', label: 'Local MCP', color: 'var(--series-3)' },
  { key: 'cli', label: 'CLI', color: 'var(--series-4)' },
  { key: 'api', label: 'API (scripts, CI)', color: 'var(--series-5)' },
] as const;

export function RangeToggle({ days, onChange }: { days: Days; onChange: (d: Days) => void }) {
  return (
    <div className="flex rounded-md border p-0.5 text-xs" role="group" aria-label="Time range">
      {([7, 30, 90] as const).map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={days === d}
          onClick={() => onChange(d)}
          className={cn('rounded px-2 py-1 text-muted-foreground', days === d && 'bg-accent font-medium text-foreground')}
        >
          {d} days
        </button>
      ))}
    </div>
  );
}

/** The admin Usage page, across every workspace. */
export function Usage() {
  const [days, setDays] = useState<Days>(30);
  const [data, setData] = useState<UsageSummary | null>(null);
  useEffect(() => {
    setData(null);
    api.admin.usage(days).then(setData, (e: Error) => toast.error(e.message));
  }, [days]);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">API requests per workspace, counted daily. No people or content.</p>
        <RangeToggle days={days} onChange={setDays} />
      </div>
      {!data ? <Loading /> : <UsageBody data={data} />}
    </>
  );
}

/** One workspace's usage, for its admin page. */
export function WorkspaceUsage({ id }: { id: string }) {
  const [days, setDays] = useState<Days>(30);
  const [data, setData] = useState<UsageSummary | null>(null);
  useEffect(() => {
    setData(null);
    api.admin.workspaceUsage(id, days).then(setData, (e: Error) => toast.error(e.message));
  }, [id, days]);
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Usage</h3>
        <RangeToggle days={days} onChange={setDays} />
      </div>
      {!data ? <Loading /> : <UsageBody data={data} compact />}
    </section>
  );
}

function UsageBody({ data, compact }: { data: UsageSummary; compact?: boolean }) {
  const total = data.surfaces.reduce((n, s) => n + s.requests, 0);
  if (!total) {
    return <p className="rounded-lg border bg-card px-4 py-6 text-center text-sm text-muted-foreground">No API requests in the last {data.days} days.</p>;
  }
  const bySurface = new Map(data.surfaces.map((s) => [s.label, s]));
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {SURFACES.map((s) => {
          const t = bySurface.get(s.key);
          return (
            <div key={s.key} className="rounded-lg border bg-card p-4">
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} aria-hidden />
                {s.label}
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{(t?.requests ?? 0).toLocaleString()}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {t ? `${Math.round((t.requests / total) * 100)}% of requests${compact ? '' : ` · ${t.workspaces} workspace${t.workspaces === 1 ? '' : 's'}`}` : 'none'}
              </div>
            </div>
          );
        })}
      </div>

      <DailyChart data={data} />

      {data.apps.length > 0 && (
        <Section title="AI apps">
          <Table
            head={['App', 'Requests', compact ? 'Errors' : 'Workspaces', 'Avg time']}
            rows={data.apps.map((a) => ({ key: a.label, cells: [a.label, num(a.requests), compact ? errorRate(a) : num(a.workspaces), `${a.avgMs} ms`] }))}
          />
        </Section>
      )}
      {data.tools.length > 0 && (
        <Section title="MCP tools" note="Each tool call counted once, with its first API request's result.">
          <Table
            head={['Tool', 'Calls', 'Errors', 'Avg time']}
            rows={data.tools.map((t) => ({ key: t.label, cells: [<code key="t" className="text-xs">{t.label}</code>, num(t.requests), errorRate(t), `${t.avgMs} ms`] }))}
          />
        </Section>
      )}
      {data.events.length > 0 && (
        <Section title="Product events">
          <Table
            head={['Event', 'Count']}
            rows={data.events.map((e) => ({ key: e.label, cells: [EVENT_NAMES[e.label] ?? e.label, num(e.requests)] }))}
          />
        </Section>
      )}
      {!compact && data.workspaces && data.workspaces.length > 0 && (
        <Section title="Busiest workspaces">
          <Table
            head={['Workspace', 'Requests', 'From AI apps', 'Errors']}
            rows={data.workspaces.map((w) => ({
              key: w.id,
              href: `/admin/workspaces/${w.id}`,
              cells: [w.name, num(w.requests), w.ai ? `${num(w.ai)} · ${Math.round((w.ai / w.requests) * 100)}%` : '—', num(w.errors)],
            }))}
          />
        </Section>
      )}
      <Section title="Routes" note="The API's routes by requests, with errors and average time.">
        <Table
          head={['Route', 'Requests', 'Errors', 'Server errors', 'Avg time']}
          rows={data.routes.slice(0, compact ? 10 : 25).map((r) => ({
            key: r.label,
            cells: [<code key="r" className="text-xs">{r.label}</code>, num(r.requests), errorRate(r), num(r.failures), `${r.avgMs} ms`],
          }))}
        />
      </Section>
    </div>
  );
}

const EVENT_NAMES: Record<string, string> = {
  diagram_created: 'Diagram created',
  preview_link: 'Preview link made',
  app_connected: 'AI app connected',
  token_created: 'API token created',
};

const num = (n: number) => n.toLocaleString();
const errorRate = (t: UsageTotal) => (t.errors ? `${num(t.errors)} · ${((t.errors / t.requests) * 100).toFixed(t.errors / t.requests < 0.1 ? 1 : 0)}%` : '0');

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
        {title}
        {note && <span className="text-xs font-normal text-muted-foreground">{note}</span>}
      </h3>
      {children}
    </section>
  );
}

/** Requests per day, stacked by surface, with a legend and a tooltip per day. */
function DailyChart({ data }: { data: UsageSummary }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = useMemo(() => {
    const byDay = new Map<string, Record<string, number>>();
    for (const d of data.daily) byDay.set(d.day, { ...(byDay.get(d.day) ?? {}), [d.surface]: d.requests });
    const out: { day: string; counts: Record<string, number>; total: number }[] = [];
    const today = new Date();
    for (let i = data.days - 1; i >= 0; i--) {
      const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i)).toISOString().slice(0, 10);
      const counts = byDay.get(day) ?? {};
      out.push({ day, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) });
    }
    return out;
  }, [data]);
  const max = Math.max(1, ...days.map((d) => d.total));
  const label = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const h = hover === null ? null : days[hover];
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Requests per day</h3>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
          {SURFACES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative rounded-lg border bg-card p-4">
        <div className="flex h-40 items-end gap-[2px]" onMouseLeave={() => setHover(null)} role="img" aria-label={`Requests per day for the last ${data.days} days, by surface`}>
          {days.map((d, i) => (
            <div
              key={d.day}
              className={cn('flex h-full min-w-0 flex-1 flex-col justify-end', hover === i && 'bg-accent/60')}
              onMouseEnter={() => setHover(i)}
            >
              <div className="flex flex-col-reverse gap-[2px]" style={{ height: `${(d.total / max) * 100}%` }}>
                {SURFACES.map((s, j) => {
                  const n = d.counts[s.key] ?? 0;
                  if (!n) return null;
                  const top = SURFACES.slice(j + 1).every((t) => !d.counts[t.key]);
                  return <div key={s.key} className={cn('min-h-px', top && 'rounded-t-[4px]')} style={{ flexGrow: n, flexBasis: 0, background: s.color }} />;
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted-foreground tabular-nums">
          <span>{label(days[0].day)}</span>
          <span>max {max.toLocaleString()} a day</span>
          <span>{label(days[days.length - 1].day)}</span>
        </div>
        {h && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-44 rounded-md border bg-popover px-3 py-2 text-xs shadow-md"
            style={hover! < days.length / 2 ? { left: `calc(${((hover! + 1) / days.length) * 100}% + 8px)` } : { right: `calc(${((days.length - hover!) / days.length) * 100}% + 8px)` }}
          >
            <div className="mb-1 font-medium">
              {label(h.day)} · {h.total.toLocaleString()} requests
            </div>
            {SURFACES.filter((s) => h.counts[s.key]).map((s) => (
              <div key={s.key} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="size-2 rounded-[2px]" style={{ background: s.color }} aria-hidden />
                  {s.label}
                </span>
                <span className="tabular-nums">{h.counts[s.key].toLocaleString()}</span>
              </div>
            ))}
            {!h.total && <div className="text-muted-foreground">No requests</div>}
          </div>
        )}
      </div>
    </section>
  );
}
