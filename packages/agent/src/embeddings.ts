import { VertexAIEmbeddings } from '@langchain/google-vertexai';

import { EMBEDDING_DIMENSIONS } from './db/schema.js';
import type { EmbeddingsClient } from './nodes/retrieve.js';

// DEMO=true não chama a Vertex AI — o vetor devolvido não importa porque em modo demo
// buscar() também é uma fixture (ver db/retrieve-demo.ts) que ignora o embedding recebido.
function criarEmbeddingsDemo(): EmbeddingsClient {
  return {
    async embedQuery() {
      return new Array(EMBEDDING_DIMENSIONS).fill(0);
    },
  };
}

// Instância concreta, com embedDocuments() em lote — usada pelo seed (seed/run.ts), que
// nunca roda em modo demo: semear o banco com vetores fake não faz sentido. O grafo usa
// criarEmbeddings() abaixo, que só precisa de embedQuery() e respeita o modo demo.
export function criarEmbeddingsReal(): VertexAIEmbeddings {
  const projectId = process.env.GOOGLE_CLOUD_PROJECT_ID;
  if (!projectId) {
    throw new Error(
      'GOOGLE_CLOUD_PROJECT_ID não configurada — necessária pra autenticar na Vertex AI.',
    );
  }

  return new VertexAIEmbeddings({
    model: process.env.MODEL_EMBEDDING ?? 'gemini-embedding-001',
    location: process.env.GOOGLE_CLOUD_LOCATION ?? 'us-central1',
    dimensions: EMBEDDING_DIMENSIONS,
    // A Vertex AI só aceita OAuth2/ADC; string vazia força o fallback pra ADC mesmo que
    // GOOGLE_API_KEY exista no ambiente.
    apiKey: '',
    authOptions: { projectId },
  });
}

export function criarEmbeddings(): EmbeddingsClient {
  if (process.env.DEMO === 'true') return criarEmbeddingsDemo();
  return criarEmbeddingsReal();
}
