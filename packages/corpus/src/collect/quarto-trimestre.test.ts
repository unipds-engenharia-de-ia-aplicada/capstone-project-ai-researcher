import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import type { Empresa, LinhaCvm } from '../types.js';
import { coletarUltimosTrimestres } from './select-quarters.js';

// O 4º trimestre não é publicado pela CVM: sai da DFP (ano inteiro) menos o ITR acumulado até
// setembro. Download e leitura de CSV são trocados por fakes — sem rede e sem disco.
vi.mock('./fetch-cvm.js', () => ({
  ArquivoCvmNaoEncontradoError: class extends Error {},
  baixarEDescompactar: async () => 'dir-falso',
}));

vi.mock('./parse-csv.js', () => ({
  parseCsvCvm: (caminho: string) => linhasDoArquivo(path.basename(caminho)),
}));

function linha(dtRefer: string, cdConta: string, dsConta: string, valor: number): LinhaCvm {
  return {
    CD_CVM: '004170',
    DT_REFER: dtRefer,
    ORDEM_EXERC: 'ÚLTIMO',
    DT_INI_EXERC: '2025-01-01',
    CD_CONTA: cdConta,
    DS_CONTA: dsConta,
    VL_CONTA: String(valor),
    ESCALA_MOEDA: 'MIL',
    VERSAO: '1',
    ST_CONTA_FIXA: 'S',
  };
}

function linhasDoArquivo(nome: string): LinhaCvm[] {
  const anual = nome.startsWith('dfp');
  const data = anual ? '2025-12-31' : '2025-09-30';

  if (nome.includes('DRE_con')) {
    return [
      linha(data, '3.01', 'Receita', anual ? 1000 : 700),
      linha(data, '3.03', 'Resultado Bruto', anual ? 500 : 320),
      linha(data, '3.11', 'Lucro/Prejuízo Consolidado do Período', anual ? 200 : 250),
    ];
  }
  if (nome.includes('DFC_MI_con')) {
    return [linha(data, '6.01', 'Caixa Operacional', anual ? 400 : 150)];
  }
  if (nome.includes('BPA_con')) {
    return [linha(data, '1', 'Ativo Total', anual ? 9000 : 8000)];
  }
  if (nome.includes('BPP_con')) {
    return [linha(data, '2.03', 'Patrimônio Líquido Consolidado', anual ? 4000 : 3000)];
  }
  return [];
}

const vale: Empresa = {
  ticker: 'VALE3',
  razaoSocial: 'Vale S.A.',
  setor: 'Mineração',
  cdCvm: '004170',
};

describe('4º trimestre', () => {
  it('subtrai o acumulado até setembro dos fluxos e mantém os saldos de dezembro', async () => {
    const [periodo] = await coletarUltimosTrimestres([vale], {
      hoje: new Date(Date.UTC(2025, 11, 15)),
      quantidadeTrimestres: 1,
      candidatosMax: 1,
    });

    expect(periodo.period).toBe('4T25');
    expect(periodo.periodEnd).toBe('2025-12-31');
    expect(periodo.indicadores).toEqual({
      receitaLiquida: { valor: 300, escalaMoeda: 'MIL' },
      lucroBruto: { valor: 180, escalaMoeda: 'MIL' },
      // Prejuízo no trimestre isolado: o ano fechou abaixo do acumulado até setembro.
      lucroLiquido: { valor: -50, escalaMoeda: 'MIL' },
      caixaOperacional: { valor: 250, escalaMoeda: 'MIL' },
      ativoTotal: { valor: 9000, escalaMoeda: 'MIL' },
      patrimonioLiquido: { valor: 4000, escalaMoeda: 'MIL' },
    });
  });
});
