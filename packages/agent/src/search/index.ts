import { criarSearchProviderFixture } from '../web-search/fixtures.js';
import { makeGoogleCustomSearchProvider } from './google-custom-search.js';
import { comResiliencia } from './resilient-search-provider.js';
import { makeSerperProvider } from './serper.js';
import type { SearchProvider } from './types.js';

export type { SearchProvider, SearchResult } from './types.js';
export { CircuitoAbertoError, comResiliencia } from './resilient-search-provider.js';
export type { OpcoesResiliencia } from './resilient-search-provider.js';

function exigirVariavel(nome: string, provider: string): string {
  const valor = process.env[nome];
  if (!valor) {
    throw new Error(`${nome} não configurada — necessária para SEARCH_PROVIDER=${provider}.`);
  }
  return valor;
}

// DEMO=true tem prioridade sobre SEARCH_PROVIDER: a demo não depende de Serper/Google estarem
// no ar nem de chave configurada. A fixture também não passa por comResiliencia: não há rede
// ali pra proteger.
export function criarSearchProvider(): SearchProvider {
  if (process.env.DEMO === 'true') return criarSearchProviderFixture();

  const provider = process.env.SEARCH_PROVIDER || 'serper';

  switch (provider) {
    case 'serper':
      return comResiliencia(makeSerperProvider(exigirVariavel('SERPER_API_KEY', provider)));
    case 'google':
      return comResiliencia(
        makeGoogleCustomSearchProvider(
          exigirVariavel('GOOGLE_CUSTOM_SEARCH_API_KEY', provider),
          exigirVariavel('GOOGLE_CUSTOM_SEARCH_CX', provider),
        ),
      );
    default:
      throw new Error(`SEARCH_PROVIDER desconhecido: "${provider}". Use "serper" ou "google".`);
  }
}
