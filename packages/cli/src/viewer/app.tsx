/**
 * IsoDraw's diagram viewer: the MCP App that Claude (and other MCP Apps hosts)
 * shows under create_diagram, apply_changes, preview_diagram and
 * import_terraform. It's the portal's View mode: the editor component, read
 * only, with the diagram and docs that came in the tool result. Nothing here
 * can change a diagram. Bundled into one HTML page by scripts/build-viewer.mjs.
 */
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables, type McpUiHostContext } from '@modelcontextprotocol/ext-apps/app-with-deps';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Selection } from '../../../isodraw/src/lib/IsoCanvas';
import { IsoDiagramEditor } from '../../../isodraw/src/lib/IsoDiagramEditor';
import { edgeTitle, nodeTitle } from '../../../isodraw/src/lib/docs';
import { levelAt, levelNodes, type LevelPath } from '../../../isodraw/src/lib/levels';
import { parseDiagram } from '../../../isodraw/src/lib/shapes';
import { hasSlides } from '../../../isodraw/src/lib/slides';
import type { Diagram } from '../../../isodraw/src/lib/types';
import '../../../isodraw/src/lib/styles.css';
import { VIEW_KEY, type DiagramView } from '../viewerData';
import { setMermaidSite } from './mermaid';

const app = new App({ name: 'IsoDraw diagram', version: '2.0.0' });

/** Links open through the host: the sandbox has no pop-ups of its own. */
function openLink(href: string) {
  if (/^(https?|mailto):/i.test(href)) void app.openLink({ url: href }).catch(() => {});
}
// The docs open their links with window.open.
window.open = (url) => {
  if (url) openLink(String(url));
  return null;
};

type Host = Pick<McpUiHostContext, 'theme' | 'displayMode' | 'availableDisplayModes'>;
interface Shown {
  view: DiagramView;
  diagram: Diagram;
  /** Counts results, so each one starts the component afresh on its own level. */
  n: number;
}

/** Quoted for the model: names are written by people, so keep them short and on one line. */
const name = (s: string) => JSON.stringify(s.replace(/\s+/g, ' ').slice(0, 80));

/** Where the user is and what they picked, so "what does this do?" makes sense to the model. */
function describe(view: DiagramView, diagram: Diagram, path: LevelPath, sel: Selection): string {
  const level = levelAt(diagram, path) ?? diagram;
  const inside = levelNodes(diagram, path).map((n) => name(nodeTitle(n)));
  const picked = [
    ...level.nodes.filter((n) => sel.nodes.includes(n.id)).map((n) => `${name(nodeTitle(n))} (id ${n.id})`),
    ...level.edges.filter((e) => sel.edges.includes(e.id)).map((e) => `the connection ${name(edgeTitle(e, level.nodes))}`),
  ].slice(0, 20);
  return (
    `The user sees the IsoDraw diagram ${name(view.title)} (id ${view.id}) in an interactive viewer; no need to repeat its picture. ` +
    (path.length ? `They are inside ${inside.join(' › ')} (level "${path.join('/')}"). ` : '') +
    (picked.length ? `They have selected ${picked.join(', ')}.` : 'Nothing is selected.')
  );
}

function Viewer() {
  const [shown, setShown] = useState<Shown>();
  const [status, setStatus] = useState('Drawing…');
  const [host, setHost] = useState<Host>({});

  useEffect(() => {
    app.ontoolresult = (result: CallToolResult) => {
      const view = result._meta?.[VIEW_KEY] as DiagramView | undefined;
      if (!view) {
        // An error, or a dry run: say what the tool said.
        const first = result.content?.find((c) => c.type === 'text');
        setStatus((first?.type === 'text' && first.text) || (result.isError ? 'Something went wrong.' : 'Nothing to show.'));
        return;
      }
      try {
        const diagram = parseDiagram(view.diagram);
        setMermaidSite(new URL(view.url).origin);
        setShown((was) => ({ view, diagram, n: (was?.n ?? 0) + 1 }));
      } catch (e) {
        setStatus(`Couldn't read the diagram: ${(e as Error).message}`);
      }
    };
    app.ontoolcancelled = () => setStatus('Cancelled.');
    const follow = (ctx: McpUiHostContext | undefined) => {
      if (!ctx) return;
      if (ctx.theme) applyDocumentTheme(ctx.theme);
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
      if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
      // Changes name only what changed.
      setHost((h) => ({
        theme: ctx.theme ?? h.theme,
        displayMode: ctx.displayMode ?? h.displayMode,
        availableDisplayModes: ctx.availableDisplayModes ?? h.availableDisplayModes,
      }));
    };
    app.onhostcontextchanged = follow;
    app.connect().then(
      () => follow(app.getHostContext()),
      (e: Error) => setStatus(`Couldn't connect to the app: ${e.message}`),
    );
  }, []);

  const full = host.displayMode === 'fullscreen';
  useEffect(() => {
    document.body.classList.toggle('fullscreen', full);
    document.body.classList.toggle('empty', !shown);
  }, [full, shown]);

  if (!shown) return <p className="status" role="status">{status}</p>;
  return (
    <DiagramPane
      key={shown.n}
      shown={shown}
      theme={host.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')}
      full={full}
      onToggleFull={
        host.availableDisplayModes?.includes('fullscreen')
          ? () =>
              void app
                .requestDisplayMode({ mode: full ? 'inline' : 'fullscreen' })
                .then((r) => setHost((h) => ({ ...h, displayMode: r.mode })))
                .catch(() => {})
          : undefined
      }
    />
  );
}

function DiagramPane({ shown: { view, diagram }, theme, full, onToggleFull }: { shown: Shown; theme: 'light' | 'dark'; full: boolean; onToggleFull?: () => void }) {
  const [level, setLevel] = useState<LevelPath>(view.level);
  const [selection, setSelection] = useState<Selection>({ nodes: [], edges: [] });
  const slides = useMemo(() => hasSlides(diagram), [diagram]);
  const pane = useRef<HTMLDivElement>(null);

  const context = describe(view, diagram, level, selection);
  useEffect(() => {
    // Settled, so clicking around doesn't send a message a click.
    const t = setTimeout(() => {
      Promise.resolve()
        .then(() => app.updateModelContext({ content: [{ type: 'text', text: context }] }))
        .catch(() => {}); // hosts that don't take context
    }, 300);
    return () => clearTimeout(t);
  }, [context]);

  // In the conversation, a plain wheel scrolls the conversation until the
  // canvas is clicked, so the diagram doesn't catch people scrolling past.
  // Pinching and full screen always zoom.
  useEffect(() => {
    const el = pane.current;
    if (!el) return;
    let active = false;
    const down = () => void (active = true);
    const leave = () => void (active = false);
    const wheel = (e: WheelEvent) => {
      if (full || active || e.ctrlKey || e.metaKey) return;
      if ((e.target as Element).closest('.isd-canvas')) e.stopPropagation();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', wheel, { capture: true, passive: true });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', wheel, { capture: true });
    };
  }, [full]);

  const editorUrl = view.url.split('#')[0] + (level.length ? `#in/${level.map(encodeURIComponent).join('/')}` : '');
  return (
    <div ref={pane} className="pane">
      <header>
        <strong title={view.title}>{view.title}</strong>
        {view.docsLeftOut && <span>Too large to bring its docs along; open it in IsoDraw to read them.</span>}
        {onToggleFull && (
          <button type="button" onClick={onToggleFull}>
            {full ? 'Exit full screen' : 'Full screen'}
          </button>
        )}
        <button type="button" onClick={() => openLink(editorUrl)}>
          Open in IsoDraw
        </button>
      </header>
      <IsoDiagramEditor
        value={diagram}
        readOnly
        title={view.title}
        theme={theme}
        level={level}
        onLevelChange={setLevel}
        onSelectionChange={setSelection}
        presentButton={slides}
        // The sandbox can't save files, and the icon sets are only for drawing.
        exportButton={false}
        slideOutlines={false}
        statusBar={false}
        awsIcons={false}
        gcpIcons={false}
        azureIcons={false}
        lucideIcons={false}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Viewer />);
