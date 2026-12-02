import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from './client';

describe('the API client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('labels its calls with the client, and the MCP tool and step', async () => {
    const seen: Record<string, string>[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      seen.push(init.headers as Record<string, string>);
      return new Response('{"user":{},"orgs":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    const cli = new Client('http://api', 'tok');
    await cli.me();
    expect(seen[0]['X-IsoDraw-Client']).toMatch(/^cli\//);
    expect(seen[0]['X-IsoDraw-Tool']).toBeUndefined();

    const mcp = new Client('http://api', 'tok', 'mcp');
    mcp.startTool('apply_changes');
    await mcp.me();
    await mcp.me();
    expect(seen[1]).toMatchObject({ 'X-IsoDraw-Client': expect.stringMatching(/^mcp\//), 'X-IsoDraw-Tool': 'apply_changes', 'X-IsoDraw-Tool-Step': '1' });
    expect(seen[2]['X-IsoDraw-Tool-Step']).toBe('2');
  });
});
