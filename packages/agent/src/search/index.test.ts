import { afterEach, describe, expect, it, vi } from 'vitest';

import { criarSearchProvider } from './index.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('criarSearchProvider', () => {
  it('usa serper por default e exige SERPER_API_KEY', async () => {
    vi.stubEnv('SEARCH_PROVIDER', '');
    vi.stubEnv('SERPER_API_KEY', 'k');
    const fetchFake = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', fetchFake);

    await criarSearchProvider().search('x');

    expect(fetchFake.mock.calls[0][0]).toBe('https://google.serper.dev/search');
  });

  it('com DEMO=true, usa a fixture sem exigir chave nem tocar a rede', async () => {
    vi.stubEnv('DEMO', 'true');
    vi.stubEnv('SERPER_API_KEY', '');
    const fetchFake = vi.fn();
    vi.stubGlobal('fetch', fetchFake);

    const resultados = await criarSearchProvider().search('O que houve com a Klabin?');

    expect(resultados[0].url).toContain('klabin.com.br');
    expect(fetchFake).not.toHaveBeenCalled();
  });

  it('lança erro claro quando a chave do serper não existe', () => {
    vi.stubEnv('SEARCH_PROVIDER', 'serper');
    vi.stubEnv('SERPER_API_KEY', '');

    expect(() => criarSearchProvider()).toThrow('SERPER_API_KEY');
  });

  it('cria o provider google quando a chave e o cx existem', async () => {
    vi.stubEnv('SEARCH_PROVIDER', 'google');
    vi.stubEnv('GOOGLE_CUSTOM_SEARCH_API_KEY', 'k');
    vi.stubEnv('GOOGLE_CUSTOM_SEARCH_CX', 'c');
    const fetchFake = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', fetchFake);

    await criarSearchProvider().search('x');

    expect(String(fetchFake.mock.calls[0][0])).toContain('googleapis.com/customsearch');
  });

  it('lança erro claro quando falta o cx do google', () => {
    vi.stubEnv('SEARCH_PROVIDER', 'google');
    vi.stubEnv('GOOGLE_CUSTOM_SEARCH_API_KEY', 'k');
    vi.stubEnv('GOOGLE_CUSTOM_SEARCH_CX', '');

    expect(() => criarSearchProvider()).toThrow('GOOGLE_CUSTOM_SEARCH_CX');
  });

  it.each(['serper', 'google'])('aplica retry por padrão no provider %s', async (nome) => {
    vi.useFakeTimers();
    vi.stubEnv('SEARCH_PROVIDER', nome);
    vi.stubEnv('SERPER_API_KEY', 'k');
    vi.stubEnv('GOOGLE_CUSTOM_SEARCH_API_KEY', 'k');
    vi.stubEnv('GOOGLE_CUSTOM_SEARCH_CX', 'c');
    const fetchFake = vi.fn().mockRejectedValue(new Error('fora do ar'));
    vi.stubGlobal('fetch', fetchFake);

    const falha = expect(criarSearchProvider().search('x')).rejects.toThrow('fora do ar');
    await vi.runAllTimersAsync();
    await falha;

    expect(fetchFake).toHaveBeenCalledTimes(3);
  });

  it('lança erro claro para provider desconhecido', () => {
    vi.stubEnv('SEARCH_PROVIDER', 'bing');

    expect(() => criarSearchProvider()).toThrow('desconhecido');
  });
});
