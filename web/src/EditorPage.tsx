import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, BookOpen, Presentation, Check, CloudOff, Copy, ExternalLink, Eye, FolderInput, Image, Link2, Loader2, MoreHorizontal, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { IsoDiagramEditor, slideOrder, type LevelPath } from 'isodraw';
import { ApiError, api, type Org, type PreviewLink, type StoredDiagram } from './api';
import { useAutosave, type SaveStatus } from './autosave';
import { useWorkspaceImages } from './workspaceImages';
import { TransferDialog, type Transfer } from './TransferDialog';
import { Loading, Message } from './App';
import { docsHashForLevel, navigate } from './router';
import { useTheme } from './theme';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function EditorPage({ org, id }: { org: Org; id: string }) {
  const [loaded, setLoaded] = useState<StoredDiagram | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);

  useEffect(() => {
    api.getDiagram(id).then(setLoaded).catch(setError);
  }, [id]);

  if (error instanceof ApiError && error.status === 404) {
    return <Message title="Diagram not found" body="It may have been deleted, or you don't have access to it." />;
  }
  if (error) return <Message title="Couldn't open the diagram" body={error.message} />;
  if (!loaded) return <Loading label="Opening…" />;
  return <Editor org={org} initial={loaded} canEdit={org.role !== 'viewer'} />;
}

/** The level inside detail diagrams lives in the hash: #in/<component>/<component>. */
function readLevel(): LevelPath {
  const m = /^#in\/(.*)$/.exec(location.hash);
  return m ? m[1].split('/').filter(Boolean).map(decodeURIComponent) : [];
}

/** View mode lives in the URL (`?view`), so a link can open the diagram for reading. */
function readViewing(): boolean {
  return new URLSearchParams(location.search).has('view');
}

function Editor({ org, initial, canEdit }: { org: Org; initial: StoredDiagram; canEdit: boolean }) {
  const { diagram, change, status, notice, dismissNotice, saveNow, saveAndWait } = useAutosave(initial);
  // Editors can switch to View to browse the diagram and its docs without changing anything; viewers always view.
  const [viewing, setViewing] = useState(readViewing);
  const readOnly = !canEdit || viewing;
  const switchMode = async (view: boolean) => {
    // Leave nothing unsaved behind when switching to reading.
    if (view && canEdit) await saveAndWait();
    setViewing(view);
    const url = new URL(location.href);
    if (view) url.searchParams.set('view', '');
    else url.searchParams.delete('view');
    history.replaceState(null, '', url.pathname + url.search.replace(/=(?=&|$)/g, '') + url.hash);
  };
  const { resolved } = useTheme();
  const [title, setTitle] = useState(initial.title);
  const [level, setLevel] = useState<LevelPath>(readLevel);
  const images = useWorkspaceImages(org.id);
  const [transfer, setTransfer] = useState<Transfer | null>(null);

  useEffect(() => {
    const on = () => {
      setLevel(readLevel());
      setViewing(readViewing());
    };
    window.addEventListener('popstate', on);
    window.addEventListener('hashchange', on);
    return () => {
      window.removeEventListener('popstate', on);
      window.removeEventListener('hashchange', on);
    };
  }, []);
  const changeLevel = (next: LevelPath) => {
    setLevel(next);
    const hash = next.length ? `#in/${next.map(encodeURIComponent).join('/')}` : '';
    if (location.hash !== hash) history.pushState(null, '', location.pathname + location.search + hash);
  };

  // Merges after a conflicting save are worth knowing about, but not worth blocking on.
  useEffect(() => {
    if (!notice) return;
    toast.info(notice, { duration: 8000 });
    dismissNotice();
  }, [notice, dismissNotice]);

  /** Open the presenter, on a slide when one is given (the hash holds its number). */
  const present = async (slideId?: string) => {
    if (!readOnly) await saveAndWait();
    const n = slideId ? slideOrder(diagram).findIndex((s) => s.node.id === slideId) + 1 : 0;
    navigate(`/${org.slug}/d/${initial.id}/present${n > 0 ? `#${n}` : ''}`);
  };
  const rename = async () => {
    const t = title.trim();
    if (!t || t === initial.title) return setTitle(initial.title);
    try {
      const m = await api.rename(initial.id, t);
      initial.title = m.title;
      document.title = `${m.title} · IsoDraw`;
    } catch (e) {
      setTitle(initial.title);
      toast.error((e as Error).message);
    }
  };
  useEffect(() => {
    document.title = `${initial.title} · IsoDraw`;
    return () => {
      document.title = 'IsoDraw';
    };
  }, [initial.title]);

  const slot = document.getElementById('app-bar-slot');
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {slot &&
        createPortal(
          <>
            <span className="text-muted-foreground/60">/</span>
            <Input
              value={title}
              aria-label="Diagram title"
              readOnly={readOnly}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={rename}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="h-8 w-[min(420px,40vw)] border-transparent bg-transparent px-1.5 font-semibold shadow-none hover:border-input focus-visible:bg-card dark:bg-transparent"
            />
            {!readOnly && <SaveIndicator status={status} onRetry={saveNow} />}
            <span className="flex-1" />
            {canEdit && <ModeSwitch viewing={viewing} onChange={switchMode} />}
            <ShareMenu id={initial.id} level={level} beforeLink={readOnly ? undefined : saveAndWait} />
            {/* Present the slides; the presenter loads from the server, so it must have the latest edits first. */}
            <Button variant="outline" size="sm" onClick={() => void present()}>
              <Presentation />
              Present
            </Button>
            {/* Read the docs, starting on the component whose detail diagram is open. */}
            <Button variant="outline" size="sm" onClick={async () => {
                // The docs load from the server, so it must have the latest edits first.
                if (!readOnly) await saveAndWait();
                navigate(`/${org.slug}/d/${initial.id}/docs${docsHashForLevel(level)}`);
              }}>
              <BookOpen />
              Docs
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-8" aria-label="More">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={async () => {
                    if (!readOnly) await saveAndWait();
                    setTransfer({ mode: 'copy', id: initial.id, title: initial.title });
                  }}
                >
                  <Copy />
                  Copy to…
                </DropdownMenuItem>
                {canEdit && (
                  <DropdownMenuItem
                    onSelect={async () => {
                      await saveAndWait();
                      setTransfer({ mode: 'move', id: initial.id, title: initial.title });
                    }}
                  >
                    <FolderInput />
                    Move to…
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>,
          slot,
        )}
      <IsoDiagramEditor
        value={diagram}
        onChange={change}
        title={title}
        readOnly={readOnly}
        level={level}
        onLevelChange={changeLevel}
        theme={resolved}
        // The Images tab is the workspace's: uploads are shared with everyone in it.
        userIcons={images.icons}
        onUserIconsChange={images.change}
        onUploadImages={images.upload}
        // The top bar links to the docs page; writing docs happens in the sidebar's Docs tab.
        docsButton={false}
        // Presenting has a page of its own too, opened from the top bar or a slide.
        presentButton={false}
        onPresent={(slideId) => void present(slideId)}
        // The library's own styles round and border the editor; full-bleed under the app bar, it needs neither.
        className="min-h-0 flex-1 rounded-none! border-0!"
      />
      {/* After a move, the diagram lives at the other workspace's address. */}
      <TransferDialog
        from={org}
        transfer={transfer}
        onClose={() => setTransfer(null)}
        onMoved={(to) => navigate(`/${to.slug}/d/${initial.id}`, { replace: true })}
      />
    </div>
  );
}

/**
 * Copy a preview link: a picture of the open level that shows in chat and
 * Markdown without signing in. The link is made when the menu opens, after
 * saving, so copying happens right on click (Safari refuses clipboard writes
 * that come after waiting on the network).
 */
function ShareMenu({ id, level, beforeLink }: { id: string; level: LevelPath; beforeLink?: () => Promise<unknown> }) {
  const [link, setLink] = useState<Promise<PreviewLink> | null>(null);
  const make = () => {
    const p = (async () => {
      await beforeLink?.();
      return api.previewLink(id, level);
    })();
    p.catch(() => setLink(null)); // Try again next time the menu opens.
    setLink(p);
    return p;
  };
  const copy = async (what: string, text: (l: PreviewLink) => string) => {
    try {
      const l = await (link ?? make());
      await navigator.clipboard.writeText(text(l));
      toast.success(`${what} copied`, { description: `Anyone with the link can see this picture until ${new Date(l.expiresAt).toLocaleDateString()}. Docs aren't included.` });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : `Couldn't copy the ${what.toLowerCase()}`);
    }
  };
  const open = async () => {
    // Open the tab now, while the click still counts, and point it at the picture once the link is ready.
    const tab = window.open('', '_blank');
    try {
      const l = await (link ?? make());
      if (tab) tab.location.href = l.svg;
    } catch (e) {
      tab?.close();
      toast.error((e as Error).message);
    }
  };
  return (
    <DropdownMenu onOpenChange={(o) => o && make()}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Link2 />
          Share
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          Preview link{level.length ? ` · ${level[level.length - 1]}` : ''}, good for 7 days
        </DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => copy('Image link', (l) => l.svg)}>
          <Image />
          Copy image link
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => copy('Markdown', (l) => `[![${l.title.replace(/[[\]]/g, '\\$&')}](${l.svg})](${l.url})`)}>
          <Copy />
          Copy as Markdown
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={open}>
          <ExternalLink />
          Open preview
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Edit or View: view hides the drawing tools and opens docs read-only when you select something. */
function ModeSwitch({ viewing, onChange }: { viewing: boolean; onChange: (view: boolean) => void }) {
  const modes = [
    { view: false, label: 'Edit', icon: <Pencil />, hint: 'Draw and document' },
    { view: true, label: 'View', icon: <Eye />, hint: 'Browse the diagram and its docs without editing' },
  ];
  return (
    <div role="radiogroup" aria-label="Mode" className="inline-flex h-8 items-center rounded-md border bg-muted/50 p-0.5">
      {modes.map((m) => (
        <button
          key={m.label}
          type="button"
          role="radio"
          aria-checked={viewing === m.view}
          aria-label={m.label}
          title={m.hint}
          onClick={() => viewing !== m.view && onChange(m.view)}
          className={cn(
            'inline-flex h-full items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-medium text-muted-foreground transition-colors [&_svg]:size-3.5',
            viewing === m.view ? 'bg-background text-foreground shadow-xs' : 'hover:text-foreground',
          )}
        >
          {m.icon}
          {/* Icons alone on narrower screens, so the title keeps its room. */}
          <span className="hidden xl:inline">{m.label}</span>
        </button>
      ))}
    </div>
  );
}

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  const view = {
    saved: { icon: <Check />, text: 'Saved', tone: 'text-success' },
    saving: { icon: <Loader2 className="animate-spin" />, text: 'Saving…', tone: 'text-muted-foreground' },
    unsaved: { icon: <span className="size-1.5 rounded-full bg-current" />, text: 'Unsaved changes', tone: 'text-warning' },
    offline: { icon: <CloudOff />, text: 'Offline, retrying', tone: 'text-warning' },
    error: { icon: <AlertCircle />, text: status.state === 'error' ? `Not saved: ${status.message}` : '', tone: 'text-destructive' },
  }[status.state];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs whitespace-nowrap [&_svg]:size-3.5', view.tone)} role="status" aria-live="polite">
      {view.icon}
      {view.text}
      {(status.state === 'offline' || status.state === 'error') && (
        <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={onRetry}>
          Retry now
        </Button>
      )}
    </span>
  );
}
