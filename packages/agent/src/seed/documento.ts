import { z } from 'zod';

// Formato dos JSONs em packages/corpus/data/documentos/. Campos extras (como a receita do
// ano anterior) são ignorados — o zod descarta o que não está declarado aqui.
export const documentoSchema = z.object({
  ticker: z.string(),
  companyName: z.string(),
  setor: z.string(),
  period: z.string(),
  periodEnd: z.string(),
  receitaLiquida: z.number(),
  lucroBruto: z.number(),
  lucroLiquido: z.number(),
  ativoTotal: z.number(),
  patrimonioLiquido: z.number(),
  caixaOperacional: z.number(),
  sourceUrl: z.string(),
  fetchedAt: z.string(),
  paragraph: z.string(),
});

export type Documento = z.infer<typeof documentoSchema>;
