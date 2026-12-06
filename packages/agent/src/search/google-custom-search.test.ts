import { afterEach, describe, expect, it, vi } from 'vitest';

import { makeGoogleCustomSearchProvider } from './google-custom-search.js';

afterEach(() => vi.unstubAllGlobals());

describe('makeGoogleCustomSearchProvider', () => {
  it('chama o Custom Search com key, cx e q na query string, e mapeia items[]', async () => {
    const fetchFake = vi.fn().mockResolvedValue(
      Response.json({
        items: [{ title: 'Notícia', snippet: 'Resumo', link: 'https://ex.com/b' }],
      }),
    );
    vi.stubGlobal('fetch', fetchFake);

    const resultados = await makeGoogleCustomSearchProvider('chave-y', 'cx-1').search('vale');

    const url = new URL(fetchFake.mock.calls[0][0] as URL);
    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/customsearch/v1');
    expect(url.searchParams.get('key')).toBe('chave-y');
    expect(url.searchParams.get('cx')).toBe('cx-1');
    expect(url.searchParams.get('q')).toBe('vale');
    expect(resultados).toEqual([{ title: 'Notícia', snippet: 'Resumo', url: 'https://ex.com/b' }]);
  });

  it('devolve lista vazia quando a resposta não tem items', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})));

    expect(await makeGoogleCustomSearchProvider('k', 'c').search('x')).toEqual([]);
  });

  it('limita o fetch a 10 segundos', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchFake = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', fetchFake);

    await makeGoogleCustomSearchProvider('k', 'c').search('x');

    const init = fetchFake.mock.calls[0][1] as RequestInit;
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(init.signal).toBe(timeout.mock.results[0].value);
    timeout.mockRestore();
  });

  it('lança erro quando o provedor responde com status de falha', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 429 })));

    await expect(makeGoogleCustomSearchProvider('k', 'c').search('x')).rejects.toThrow('429');
  });
});
