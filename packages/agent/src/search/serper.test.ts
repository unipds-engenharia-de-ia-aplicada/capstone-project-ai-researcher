import { afterEach, describe, expect, it, vi } from 'vitest';

import { makeSerperProvider } from './serper.js';

afterEach(() => vi.unstubAllGlobals());

describe('makeSerperProvider', () => {
  it('chama o Serper com a chave no header e a query no corpo, e mapeia organic[]', async () => {
    const fetchFake = vi.fn().mockResolvedValue(
      Response.json({
        organic: [{ title: 'Vale anuncia projeto', snippet: 'Resumo', link: 'https://ex.com/a' }],
      }),
    );
    vi.stubGlobal('fetch', fetchFake);

    const resultados = await makeSerperProvider('chave-x').search('vale projeto');

    const [url, init] = fetchFake.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://google.serper.dev/search');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['X-API-KEY']).toBe('chave-x');
    expect(init.body).toBe(JSON.stringify({ q: 'vale projeto' }));
    expect(resultados).toEqual([
      { title: 'Vale anuncia projeto', snippet: 'Resumo', url: 'https://ex.com/a' },
    ]);
  });

  it('devolve lista vazia quando a resposta não tem organic', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})));

    expect(await makeSerperProvider('k').search('x')).toEqual([]);
  });

  it('limita o fetch a 10 segundos', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchFake = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', fetchFake);

    await makeSerperProvider('k').search('x');

    const init = fetchFake.mock.calls[0][1] as RequestInit;
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(init.signal).toBe(timeout.mock.results[0].value);
    timeout.mockRestore();
  });

  it('lança erro quando o provedor responde com status de falha', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })));

    await expect(makeSerperProvider('k').search('x')).rejects.toThrow('403');
  });
});
