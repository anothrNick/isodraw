import { useEffect, useState } from 'react';

/**
 * A small history-based router; the app has a handful of pages, so a library isn't needed yet.
 *
 *   /                      → the first organization's diagrams (signed out: the landing page)
 *   /:org                  → an organization's diagrams
 *   /:org/d/:id#in/a/b     → a diagram, inside detail diagrams a › b
 *   /:org/d/:id/docs#/node/a/b → a diagram's docs, on component b inside a
 *   /:org/d/:id/present#3  → presenting a diagram's slides, on the third
 *   /:org/members          → an organization's members and invites
 *   /invite/:token         → an invite to join an organization
 *   /cli/login?port&state  → authorize the CLI (isodraw login opens this)
 *   /connect?client_id&…   → connect an AI app to the MCP server (OAuth consent)
 *   /settings/tokens       → API tokens for the CLI, agents and CI
 *   /settings/plan         → your plan, and buying lifetime access (Stripe Checkout returns here)
 *   /admin[/users|/workspaces|/log][/:id] → platform admin (admins only)
 *   /login /signup /verify /forgot /reset → sign-in pages, before there's a session
 */
export type Route =
  | { page: 'home' }
  /** The Playground: the editor with no account, one diagram kept in the browser. */
  | { page: 'draw' }
  | { page: 'diagrams'; org: string }
  | { page: 'diagram'; org: string; id: string }
  | { page: 'docs'; org: string; id: string }
  | { page: 'present'; org: string; id: string }
  | { page: 'members'; org: string }
  | { page: 'invite'; token: string }
  | { page: 'cli-login' }
  | { page: 'connect' }
  | { page: 'tokens' }
  | { page: 'plan' }
  | { page: 'admin'; section: AdminSection; id?: string }
  | { page: 'login' | 'signup' | 'verify' | 'forgot' | 'reset' }
  | { page: 'missing' };

export type AdminSection = 'overview' | 'usage' | 'users' | 'workspaces' | 'log';

export function parseRoute(path: string): Route {
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0) return { page: 'home' };
  if (parts.length === 1 && (parts[0] === 'playground' || parts[0] === 'draw')) return { page: 'draw' };
  // "invite" is a reserved slug, so it never names an organization.
  if (parts.length === 2 && parts[0] === 'invite') return { page: 'invite', token: parts[1] };
  if (parts.length === 2 && parts[0] === 'cli' && parts[1] === 'login') return { page: 'cli-login' };
  if (parts.length === 1 && parts[0] === 'connect') return { page: 'connect' };
  if (parts.length === 2 && parts[0] === 'settings' && parts[1] === 'tokens') return { page: 'tokens' };
  if (parts.length === 2 && parts[0] === 'settings' && parts[1] === 'plan') return { page: 'plan' };
  // "admin" is reserved too.
  if (parts[0] === 'admin' && parts.length <= 3) {
    if (parts.length === 1) return { page: 'admin', section: 'overview' };
    if (['usage', 'users', 'workspaces', 'log'].includes(parts[1]) && (parts.length === 2 || !['log', 'usage'].includes(parts[1])))
      return { page: 'admin', section: parts[1] as AdminSection, id: parts[2] };
  }
  // Also reserved slugs.
  if (parts.length === 1 && ['login', 'signup', 'verify', 'forgot', 'reset'].includes(parts[0]))
    return { page: parts[0] as 'login' | 'signup' | 'verify' | 'forgot' | 'reset' };
  if (parts.length === 1) return { page: 'diagrams', org: parts[0] };
  if (parts.length === 2 && parts[1] === 'members') return { page: 'members', org: parts[0] };
  if (parts.length === 3 && parts[1] === 'd') return { page: 'diagram', org: parts[0], id: parts[2] };
  if (parts.length === 4 && parts[1] === 'd' && parts[3] === 'docs') return { page: 'docs', org: parts[0], id: parts[2] };
  if (parts.length === 4 && parts[1] === 'd' && parts[3] === 'present') return { page: 'present', org: parts[0], id: parts[2] };
  return { page: 'missing' };
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function useRoute(): Route {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return parseRoute(path);
}

/**
 * The editor and the docs keep your place when you switch between them. In the
 * editor the hash is the level shown (#in/a/b); in the docs it is the page
 * (#/node/a/b/c, component c inside a › b).
 */
export function docsHashForLevel(level: string[]): string {
  return level.length ? `#/node/${level.map(encodeURIComponent).join('/')}` : '';
}

/** The editor level that shows the component a docs page is about. */
export function levelHashForDocs(hash: string): string {
  const m = /^#\/(?:node\/)?(.+)$/.exec(hash);
  const page = m ? m[1].split('/').filter(Boolean) : [];
  const level = page.slice(0, -1);
  return level.length ? `#in/${level.join('/')}` : '';
}

/** Make an <a> navigate in-app on a plain click, and still open in a new tab with ⌘/Ctrl. */
export function linkProps(to: string) {
  return {
    href: to,
    onClick: (e: React.MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(to);
    },
  };
}
