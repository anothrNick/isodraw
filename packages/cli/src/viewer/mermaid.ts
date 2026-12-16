/**
 * Stands in for `mermaid` in the viewer's bundle (see build-viewer.mjs).
 * Mermaid is several times the size of everything else, so the viewer fetches
 * it from the IsoDraw site (web/viewer/mermaid.ts), and only for docs that
 * draw with it.
 */
type MermaidApi = typeof import('mermaid').default;

let site = '';
export const setMermaidSite = (origin: string) => void (site = origin);

let loading: Promise<MermaidApi> | undefined;
const load = () => {
  loading ??= (import(`${site}/viewer/mermaid.js`) as Promise<{ default: MermaidApi }>).then((m) => m.default);
  // Try again next time.
  loading.catch(() => (loading = undefined));
  return loading;
};

let config: Parameters<MermaidApi['initialize']>[0] = {};
export default {
  initialize: (c: typeof config) => void (config = c),
  render: async (id: string, text: string) => {
    const mermaid = await load().catch(() => {
      throw new Error("Couldn't load Mermaid. Open the diagram in IsoDraw to see this.");
    });
    mermaid.initialize(config);
    return mermaid.render(id, text);
  },
};
