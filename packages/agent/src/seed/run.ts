import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { sql } from 'drizzle-orm';

import { db, pool } from '../db/client.js';
import { documentos } from '../db/schema.js';
import { criarEmbeddingsReal } from '../embeddings.js';
import { documentoSchema, type Documento } from './documento.js';

const DOCUMENTOS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../corpus/data/documentos',
);

const TAMANHO_LOTE = 10;

// Só a operação de que o seed precisa — permite passar um fake em teste.
export interface EmbeddingsEmLote {
  embedDocuments(textos: string[]): Promise<number[][]>;
}

// Cada arquivo é um array de documentos (uma empresa, 4 trimestres).
function lerDocumentos(dir: string): Documento[] {
  return readdirSync(dir)
    .filter((arquivo) => arquivo.endsWith('.json'))
    .flatMap((arquivo) => {
      const conteudo: unknown = JSON.parse(readFileSync(path.join(dir, arquivo), 'utf-8'));
      return documentoSchema.array().parse(conteudo);
    });
}

function emLotes<T>(itens: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) {
    lotes.push(itens.slice(i, i + tamanho));
  }
  return lotes;
}

export async function semear(
  embeddings: EmbeddingsEmLote = criarEmbeddingsReal(),
  dir = DOCUMENTOS_DIR,
): Promise<number> {
  const itens = lerDocumentos(dir);

  let indexados = 0;
  for (const lote of emLotes(itens, TAMANHO_LOTE)) {
    // Uma chamada por lote, não por documento.
    const vetores = await embeddings.embedDocuments(lote.map((documento) => documento.paragraph));
    const linhas = lote.map((documento, indice) => ({
      ...documento,
      fetchedAt: new Date(documento.fetchedAt),
      embedding: vetores[indice],
    }));

    await db
      .insert(documentos)
      .values(linhas)
      .onConflictDoUpdate({
        target: [documentos.ticker, documentos.period],
        set: {
          companyName: sql`excluded.company_name`,
          setor: sql`excluded.setor`,
          periodEnd: sql`excluded.period_end`,
          receitaLiquida: sql`excluded.receita_liquida`,
          lucroBruto: sql`excluded.lucro_bruto`,
          lucroLiquido: sql`excluded.lucro_liquido`,
          ativoTotal: sql`excluded.ativo_total`,
          patrimonioLiquido: sql`excluded.patrimonio_liquido`,
          caixaOperacional: sql`excluded.caixa_operacional`,
          sourceUrl: sql`excluded.source_url`,
          fetchedAt: sql`excluded.fetched_at`,
          paragraph: sql`excluded.paragraph`,
          embedding: sql`excluded.embedding`,
        },
      });

    indexados += linhas.length;
    console.log(`${indexados}/${itens.length} documentos indexados.`);
  }

  return indexados;
}

const executadoDiretamente = process.argv[1] === fileURLToPath(import.meta.url);
if (executadoDiretamente) {
  semear()
    .then((total) => console.log(`Seed concluído: ${total} documento(s).`))
    .catch((erro) => {
      console.error(erro);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
