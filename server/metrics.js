// What the server can say about itself without reading anything of a request: how many requests each route had, with which status, how long they took, and how many
// errors nobody caught. Kept in memory (it is the picture of this process; a restart starts again) and given as the text format that Prometheus and its friends read, at
// `/metricsz`, for whoever holds METRICS_TOKEN. The labels are the method, the shape of the path (ids made `:id`) and the status class: never a person, a body, a key or a query.

const BUCKETS_MS = Object.freeze([10, 50, 100, 250, 500, 1000, 2500, 10_000, 60_000]);
const MAX_SERIES = 400;

/** `POST /v1/runs/3f2e…/stop` -> `POST /v1/runs/:id/stop`: ids, hashes and numbers do not make a new line of the picture each. */
export function routeLabel(method, pathname) {
  // The link of a picture (pictures.js) holds the address of what somebody looked at.
  const shape = String(pathname || '/').replace(/^(\/v1\/pictures\/).+$/, '$1:link')
    .split('/')
    .map((part) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part) || /^[0-9a-f]{24,}$/i.test(part) || /^\d+$/.test(part) ? ':id' : part.slice(0, 40)))
    .join('/')
    .slice(0, 120);
  return `${String(method || 'GET').toUpperCase().slice(0, 8)} ${shape}`;
}

const escapeLabel = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');

export function createMetrics({ now = Date.now } = {}) {
  const startedAt = now();
  const requests = new Map();
  const durations = new Map();
  const errors = new Map();
  let overflow = 0;

  const room = (map, key) => map.has(key) || map.size < MAX_SERIES || (overflow += 1, false);

  return {
    /** One finished request. */
    recordRequest({ route, status, ms }) {
      const label = `${route}|${Math.floor((Number(status) || 0) / 100)}xx`;
      if (room(requests, label)) requests.set(label, (requests.get(label) || 0) + 1);
      if (!room(durations, route)) return;
      const entry = durations.get(route) || { buckets: BUCKETS_MS.map(() => 0), count: 0, sum: 0 };
      const value = Math.max(0, Number(ms) || 0);
      BUCKETS_MS.forEach((limit, index) => { if (value <= limit) entry.buckets[index] += 1; });
      entry.count += 1;
      entry.sum += value;
      durations.set(route, entry);
    },
    /** One error that nobody caught (`kind`: 'unhandled_rejection', 'uncaught_exception', 'request_failed'). */
    recordError(kind) {
      const key = String(kind || 'unknown').slice(0, 40);
      if (room(errors, key)) errors.set(key, (errors.get(key) || 0) + 1);
    },
    snapshot() {
      return { requests: Object.fromEntries(requests), errors: Object.fromEntries(errors), overflow, uptimeSeconds: Math.round((now() - startedAt) / 1000) };
    },
    /** The text format of Prometheus. */
    render() {
      const lines = ['# TYPE noureon_requests_total counter'];
      for (const [label, count] of requests) {
        const [route, klass] = label.split('|');
        lines.push(`noureon_requests_total{route="${escapeLabel(route)}",status="${klass}"} ${count}`);
      }
      lines.push('# TYPE noureon_request_duration_ms histogram');
      for (const [route, entry] of durations) {
        BUCKETS_MS.forEach((limit, index) => lines.push(`noureon_request_duration_ms_bucket{route="${escapeLabel(route)}",le="${limit}"} ${entry.buckets[index]}`));
        lines.push(`noureon_request_duration_ms_bucket{route="${escapeLabel(route)}",le="+Inf"} ${entry.count}`);
        lines.push(`noureon_request_duration_ms_sum{route="${escapeLabel(route)}"} ${entry.sum}`);
        lines.push(`noureon_request_duration_ms_count{route="${escapeLabel(route)}"} ${entry.count}`);
      }
      lines.push('# TYPE noureon_errors_total counter');
      for (const [kind, count] of errors) lines.push(`noureon_errors_total{kind="${escapeLabel(kind)}"} ${count}`);
      lines.push('# TYPE noureon_metrics_dropped_series_total counter', `noureon_metrics_dropped_series_total ${overflow}`);
      lines.push('# TYPE noureon_uptime_seconds gauge', `noureon_uptime_seconds ${Math.round((now() - startedAt) / 1000)}`);
      return `${lines.join('\n')}\n`;
    }
  };
}
