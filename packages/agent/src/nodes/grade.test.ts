import { describe, expect, it, vi } from 'vitest';

import type { RetrievedDoc } from '../db/retrieve-similar.js';
import { makeGradeNode } from './grade.js';

const documentoFake: RetrievedDoc = {
  id: '1',
  ticker: 'VALE',
  companyName: 'Vale S.A.',
  setor: 'Mineração',
  period: '3T25',
  periodEnd: '2025-09-30',
  paragraph: 'No 3T25, a Vale S.A. reportou receita líquida de R$ 56,7 bilhões.',
  sourceUrl: 'https://dados.cvm.gov.br/...',
  fetchedAt: new Date('2026-08-08T02:19:40.760Z'),
  distance: 0.05,
};

function fakeLlm(result: { sufficient: boolean; missingAspects: string[] }) {
  const invoke = vi.fn().mockResolvedValue(result);
  return { llm: { withStructuredOutput: () => ({ invoke }) }, invoke };
}

describe('makeGradeNode', () => {
  it('devolve sufficient true quando o LLM classifica o contexto como suficiente', async () => {
    const { llm } = fakeLlm({ sufficient: true, missingAspects: [] });

    const result = await makeGradeNode(llm)({
      question: 'Qual a receita da Vale no 3T25?',
      documents: [documentoFake],
    });

    expect(result).toEqual({ sufficient: true, missingAspects: [], iterations: 1 });
  });

  it('devolve sufficient false e os aspectos faltantes quando o contexto é insuficiente', async () => {
    const { llm } = fakeLlm({
      sufficient: false,
      missingAspects: ['motivo qualitativo da variação'],
    });

    const result = await makeGradeNode(llm)({
      question: 'Por que a receita da Vale caiu?',
      documents: [documentoFake],
    });

    expect(result.sufficient).toBe(false);
    expect(result.missingAspects).toEqual(['motivo qualitativo da variação']);
  });

  it('envia pergunta e contexto no prompt, e aceita lista de documentos vazia', async () => {
    const { llm, invoke } = fakeLlm({ sufficient: false, missingAspects: ['dados'] });

    await makeGradeNode(llm)({ question: 'Receita da Vale?', documents: [documentoFake] });
    await makeGradeNode(llm)({ question: 'x', documents: [] });

    const [comDocs, semDocs] = invoke.mock.calls.map(([prompt]) => prompt as string);
    expect(comDocs).toContain('Receita da Vale?');
    expect(comDocs).toContain('[VALE 3T25]');
    expect(semDocs).toContain('(nenhum documento encontrado)');
  });
});
