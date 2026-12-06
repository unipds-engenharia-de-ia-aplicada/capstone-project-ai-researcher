import { describe, expect, it, vi } from 'vitest';

import { CircuitoAbertoError, comResiliencia } from './resilient-search-provider.js';
import type { OpcoesResiliencia } from './resilient-search-provider.js';
import type { SearchProvider, SearchResult } from './types.js';

const RESULTADOS: SearchResult[] = [{ title: 't', snippet: 's', url: 'https://x.example.com' }];

// Monta o decorador com relógio e espera falsos: nenhum teste aqui espera tempo de verdade.
function montar(opcoes: OpcoesResiliencia = {}) {
  let relogio = 0;
  const search = vi.fn<SearchProvider['search']>();
  const esperar = vi.fn<(ms: number) => Promise<void>>(async () => {});
  const provider = comResiliencia({ search }, { ...opcoes, esperar, agora: () => relogio });

  return {
    provider,
    search,
    esperar,
    avancar: (ms: number) => {
      relogio += ms;
    },
  };
}

describe('comResiliencia — retry', () => {
  it('devolve o resultado sem esperar quando a primeira tentativa dá certo', async () => {
    const { provider, search, esperar } = montar();
    search.mockResolvedValue(RESULTADOS);

    await expect(provider.search('x')).resolves.toEqual(RESULTADOS);
    expect(search).toHaveBeenCalledTimes(1);
    expect(esperar).not.toHaveBeenCalled();
  });

  it('absorve uma falha isolada', async () => {
    const { provider, search } = montar();
    search.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(RESULTADOS);

    await expect(provider.search('x')).resolves.toEqual(RESULTADOS);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('dobra a espera a cada retry e propaga o último erro', async () => {
    const { provider, search, esperar } = montar({ maxTentativas: 4, backoffBaseMs: 100 });
    search
      .mockRejectedValueOnce(new Error('erro 1'))
      .mockRejectedValueOnce(new Error('erro 2'))
      .mockRejectedValueOnce(new Error('erro 3'))
      .mockRejectedValueOnce(new Error('erro final'));

    await expect(provider.search('x')).rejects.toThrow('erro final');
    expect(search).toHaveBeenCalledTimes(4);
    expect(esperar.mock.calls).toEqual([[100], [200], [400]]);
  });
});

describe('comResiliencia — circuit breaker', () => {
  const opcoes = { maxTentativas: 1, limiarCircuito: 2, tempoResfriamentoMs: 30_000 };

  async function abrirCircuito({ provider, search }: ReturnType<typeof montar>) {
    search.mockRejectedValue(new Error('fora do ar'));
    await expect(provider.search('x')).rejects.toThrow('fora do ar');
    await expect(provider.search('x')).rejects.toThrow('fora do ar');
  }

  it('abre no limiar de falhas e passa a falhar sem chamar o provider', async () => {
    const cenario = montar(opcoes);
    await abrirCircuito(cenario);

    await expect(cenario.provider.search('x')).rejects.toThrow(CircuitoAbertoError);
    expect(cenario.search).toHaveBeenCalledTimes(2);
  });

  it('conta uma falha por chamada, não por tentativa', async () => {
    const { provider, search } = montar({ maxTentativas: 3, limiarCircuito: 2 });
    search.mockRejectedValue(new Error('fora do ar'));

    await expect(provider.search('x')).rejects.toThrow('fora do ar');
    await expect(provider.search('x')).rejects.toThrow('fora do ar');
    await expect(provider.search('x')).rejects.toThrow(CircuitoAbertoError);

    expect(search).toHaveBeenCalledTimes(6);
  });

  it('um sucesso zera o contador de falhas consecutivas', async () => {
    const { provider, search } = montar(opcoes);
    search
      .mockRejectedValueOnce(new Error('falha 1'))
      .mockResolvedValueOnce(RESULTADOS)
      .mockRejectedValueOnce(new Error('falha 2'))
      .mockResolvedValueOnce(RESULTADOS);

    await expect(provider.search('x')).rejects.toThrow('falha 1');
    await provider.search('x');
    await expect(provider.search('x')).rejects.toThrow('falha 2');

    // Duas falhas no total, mas não consecutivas: o circuito segue fechado.
    await expect(provider.search('x')).resolves.toEqual(RESULTADOS);
  });

  it('volta a chamar o provider só quando o resfriamento termina', async () => {
    const cenario = montar(opcoes);
    await abrirCircuito(cenario);
    cenario.search.mockResolvedValue(RESULTADOS);

    cenario.avancar(29_999);
    await expect(cenario.provider.search('x')).rejects.toThrow(CircuitoAbertoError);

    cenario.avancar(1);
    await expect(cenario.provider.search('x')).resolves.toEqual(RESULTADOS);
    expect(cenario.search).toHaveBeenCalledTimes(3);
  });

  it('reabre na primeira falha depois do resfriamento', async () => {
    const cenario = montar(opcoes);
    await abrirCircuito(cenario);

    cenario.avancar(30_000);
    await expect(cenario.provider.search('x')).rejects.toThrow('fora do ar');
    await expect(cenario.provider.search('x')).rejects.toThrow(CircuitoAbertoError);
    expect(cenario.search).toHaveBeenCalledTimes(3);
  });
});
