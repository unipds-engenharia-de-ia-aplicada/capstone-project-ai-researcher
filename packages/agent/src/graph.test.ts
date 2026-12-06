import { describe, expect, it, vi } from 'vitest';

import type { RetrievedDoc } from './db/retrieve-similar.js';
import { buildGraph, MAX_ITERATIONS, ResearchState } from './graph.js';
import { comResiliencia } from './search/index.js';

const htmlDaPagina = '<html><body><p>Notícia de teste sobre a empresa.</p></body></html>';

const documentoDoCorpus: RetrievedDoc = {
  id: 'vale-3t25',
  ticker: 'VALE',
  companyName: 'Vale S.A.',
  setor: 'Extração Mineral',
  period: '3T25',
  periodEnd: '2025-09-30',
  paragraph: 'No 3T25, a Vale S.A. reportou receita líquida de R$ 56,7 bilhões.',
  sourceUrl: 'https://dados.cvm.gov.br/exemplo.zip',
  fetchedAt: new Date('2026-08-08T00:00:00Z'),
  distance: 0.1,
};

function fakeGradeLlm(result: { sufficient: boolean; missingAspects: string[] }) {
  return { withStructuredOutput: () => ({ invoke: vi.fn().mockResolvedValue(result) }) };
}

function fakeDeps(overrides: { gradeLlm: ReturnType<typeof fakeGradeLlm> }) {
  return {
    embeddings: { embedQuery: vi.fn().mockResolvedValue([0.1, 0.2]) },
    buscar: vi.fn().mockResolvedValue([]),
    gradeLlm: overrides.gradeLlm,
    answerLlm: { invoke: vi.fn().mockResolvedValue({ content: 'Resposta de teste.' }) },
    searchProvider: {
      search: vi
        .fn()
        .mockResolvedValue([{ title: 'Resultado', snippet: '', url: 'https://x.example.com' }]),
    },
    buscarPagina: vi.fn().mockResolvedValue(htmlDaPagina),
    inserirDocumentoWeb: vi.fn().mockResolvedValue(undefined),
  };
}

async function coletarNos(
  app: ReturnType<typeof buildGraph>,
  input: typeof ResearchState.State,
): Promise<string[]> {
  const nos: string[] = [];
  for await (const chunk of await app.stream(input)) {
    nos.push(...Object.keys(chunk));
  }
  return nos;
}

describe('buildGraph', () => {
  it('vai direto pro answer quando o contexto já é suficiente na primeira rodada', async () => {
    const deps = fakeDeps({ gradeLlm: fakeGradeLlm({ sufficient: true, missingAspects: [] }) });
    const app = buildGraph(deps);

    const trace = await coletarNos(app, { question: 'Qual a receita da Vale?' });

    expect(trace).toEqual(['retrieve', 'grade', 'answer']);
    expect(deps.searchProvider.search).not.toHaveBeenCalled();
  });

  it('busca na web e volta pro retrieve quando insuficiente, até o guard cortar o loop', async () => {
    const deps = fakeDeps({
      gradeLlm: fakeGradeLlm({ sufficient: false, missingAspects: ['motivo qualitativo'] }),
    });
    const app = buildGraph(deps);

    const trace = await coletarNos(app, { question: 'Por que a receita da Vale caiu?' });

    expect(trace).toEqual(['retrieve', 'grade', 'webSearch', 'retrieve', 'grade', 'answer']);
    expect(deps.searchProvider.search).toHaveBeenCalledTimes(1);
  });

  it('não entra em laço infinito: o número de rodadas de grade é limitado por MAX_ITERATIONS', async () => {
    const deps = fakeDeps({
      gradeLlm: fakeGradeLlm({ sufficient: false, missingAspects: ['x'] }),
    });
    const app = buildGraph(deps);

    const trace = await coletarNos(app, { question: 'x' });
    const rodadasDeGrade = trace.filter((no) => no === 'grade').length;

    expect(rodadasDeGrade).toBe(MAX_ITERATIONS);
  });

  it('devolve o estado final com iterations no limite e sufficient false quando o guard corta', async () => {
    const deps = fakeDeps({
      gradeLlm: fakeGradeLlm({ sufficient: false, missingAspects: ['x'] }),
    });
    const app = buildGraph(deps);

    const estadoFinal = await app.invoke({ question: 'x' });

    expect(estadoFinal.iterations).toBe(MAX_ITERATIONS);
    expect(estadoFinal.sufficient).toBe(false);
  });

  it('degradação graciosa: SearchProvider sempre falhando, e o grafo ainda responde com o corpus', async () => {
    const deps = fakeDeps({
      gradeLlm: fakeGradeLlm({
        sufficient: false,
        missingAspects: ['motivo da queda', 'contexto do setor'],
      }),
    });
    deps.buscar.mockResolvedValue([documentoDoCorpus]);
    // Decorador real por cima de um provider sempre fora do ar: a primeira query recebe o erro do
    // provider e abre o circuito, a segunda recebe CircuitoAbertoError.
    const search = vi.fn().mockRejectedValue(new Error('Serper fora do ar'));
    const searchProvider = comResiliencia({ search }, { maxTentativas: 1, limiarCircuito: 1 });
    const buscaDecorada = vi.spyOn(searchProvider, 'search');
    const app = buildGraph({ ...deps, searchProvider });
    const pergunta = { question: 'Por que a receita da Vale caiu?' };

    const trace: string[] = [];
    let respostaFinal = '';
    for await (const chunk of await app.stream(pergunta)) {
      trace.push(...Object.keys(chunk));
      if ('answer' in chunk) respostaFinal = chunk.answer?.answerText ?? '';
    }

    expect(trace).toEqual(['retrieve', 'grade', 'webSearch', 'retrieve', 'grade', 'answer']);
    expect(buscaDecorada).toHaveBeenCalledTimes(2); // uma falha não impediu a query seguinte
    expect(search).toHaveBeenCalledTimes(1); // com o circuito aberto, o provider foi poupado
    expect(deps.buscarPagina).not.toHaveBeenCalled();
    expect(deps.inserirDocumentoWeb).not.toHaveBeenCalled();
    expect(respostaFinal).toContain('Resposta de teste.');
    expect(respostaFinal).toContain('incompleto');
    expect(respostaFinal).toContain(documentoDoCorpus.sourceUrl);
  });
});
