/**
 * How someone found IsoDraw, for counting signups by source. On a visit we
 * note the other site they came from, the ?ref= / utm_ tags on the link, and
 * the first page they saw, in this browser's own storage: no cookie, and
 * nothing is sent anywhere until the sign-in that creates their account,
 * which saves it once. The docs and blog do the same in docs/docs.js.
 */

const KEY = 'isodraw-source';
const DAYS = 30;

type Visit = {
  ref?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrer?: string;
  landing: string;
  firstSeen: string;
};

function read(): Visit | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Visit | null;
    if (v && Date.now() - Date.parse(v.firstSeen) < DAYS * 864e5) return v;
  } catch {
    /* storage blocked or bad JSON */
  }
  return null;
}

/** Note this visit, unless an earlier one in the last 30 days already says where they came from. */
export function noteVisit() {
  const q = new URLSearchParams(location.search);
  let referrer: string | undefined;
  try {
    const host = document.referrer ? new URL(document.referrer).hostname : '';
    if (host && host !== location.hostname) referrer = host;
  } catch {
    /* not a URL */
  }
  const visit: Visit = {
    ref: q.get('ref') ?? undefined,
    utmSource: q.get('utm_source') ?? undefined,
    utmMedium: q.get('utm_medium') ?? undefined,
    utmCampaign: q.get('utm_campaign') ?? undefined,
    referrer,
    landing: location.pathname,
    firstSeen: new Date().toISOString(),
  };
  const tagged = (v: Visit) => Boolean(v.ref || v.utmSource || v.referrer);
  const before = read();
  // Keep the first visit, but let a tagged one replace a plain "direct" one.
  if (before && (tagged(before) || !tagged(visit))) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(visit));
  } catch {
    /* private window */
  }
}

/**
 * What to send with a sign-in: the noted visit, plus what the sign-in is part
 * of, read from where it returns to (connecting an AI app, the CLI, an invite).
 */
export function signupSource() {
  const source: Record<string, string> = { ...(read() ?? {}) };
  const ret = new URLSearchParams(location.search).get('return') ?? '';
  try {
    const u = new URL(ret, location.origin);
    if (u.origin === location.origin) {
      if (u.pathname === '/connect') {
        source.via = 'mcp';
        source.clientId = u.searchParams.get('client_id') ?? '';
      } else if (u.pathname === '/cli/login') source.via = 'cli';
      else if (u.pathname.startsWith('/invite/')) source.via = 'invite';
    }
  } catch {
    /* no return path */
  }
  return source;
}
