import type { SearchProvider, SearchResult } from './types.js';

export class CircuitoAbertoError extends Error {
  constructor() {
    super('SearchProvider indisponível — circuito aberto após falhas consecutivas.');
    this.name = 'CircuitoAbertoError';
  }
}

export interface OpcoesResiliencia {
  /** Tentativas por chamada a search(), contando a primeira. */
  maxTentativas?: number;
  /** Espera antes do primeiro retry, em ms — dobra a cada retry seguinte. */
  backoffBaseMs?: number;
  /** Chamadas a search() que falham em sequência até o circuito abrir. */
  limiarCircuito?: number;
  /** Quanto tempo o circuito fica aberto, falhando sem chamar o provider. */
  tempoResfriamentoMs?: number;
  /** Injetável pra teste não esperar o backoff de verdade. */
  esperar?: (ms: number) => Promise<void>;
  /** Injetável pra teste avançar o resfriamento sem esperar. */
  agora?: () => number;
}

function esperarComTimer(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Envolve qualquer SearchProvider com retry e circuit breaker, sem que ele saiba disso.
 *
 * - Falha isolada: o retry absorve, quem chamou nem percebe.
 * - Falha persistente: o último erro é propagado.
 * - Várias chamadas falhando em sequência: o circuito abre, pra parar de insistir num serviço
 *   fora do ar.
 *
 * Passado o resfriamento, a próxima chamada vai ao provider de novo. Se der certo, o contador
 * zera; se falhar, o circuito reabre na hora, porque o contador continua no limiar.
 */
export function comResiliencia(
  provider: SearchProvider,
  opcoes: OpcoesResiliencia = {},
): SearchProvider {
  const {
    maxTentativas = 3,
    backoffBaseMs = 200,
    limiarCircuito = 3,
    tempoResfriamentoMs = 30_000,
    esperar = esperarComTimer,
    agora = Date.now,
  } = opcoes;

  // Estado do circuito: vive enquanto o provider decorado viver, em memória.
  let falhasConsecutivas = 0;
  let abertoAte = 0;

  async function buscarComRetry(query: string): Promise<SearchResult[]> {
    for (let tentativa = 1; tentativa < maxTentativas; tentativa++) {
      try {
        return await provider.search(query);
      } catch {
        await esperar(backoffBaseMs * 2 ** (tentativa - 1));
      }
    }
    // Última tentativa fora do laço: se falhar, o erro sobe pra quem chamou.
    return provider.search(query);
  }

  return {
    async search(query: string): Promise<SearchResult[]> {
      if (agora() < abertoAte) {
        throw new CircuitoAbertoError();
      }

      try {
        const resultados = await buscarComRetry(query);
        falhasConsecutivas = 0;
        return resultados;
      } catch (erro) {
        falhasConsecutivas += 1;
        if (falhasConsecutivas >= limiarCircuito) {
          abertoAte = agora() + tempoResfriamentoMs;
        }
        throw erro;
      }
    },
  };
}
