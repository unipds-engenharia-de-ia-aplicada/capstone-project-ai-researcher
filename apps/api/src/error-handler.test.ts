import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { z } from 'zod';
import { CircuitoAbertoError, OrcamentoDiarioExcedidoError } from '@hero/agent';
import { problemDetailsSchema } from '@hero/contracts';

import { errorHandler, paraProblema } from './error-handler.js';

describe('paraProblema', () => {
  it('mapeia ZodError pra 400, com o path e a mensagem de cada issue', () => {
    let erro: Error;
    try {
      z.object({ question: z.string() }).parse({});
      throw new Error('não deveria chegar aqui');
    } catch (e) {
      erro = e as Error;
    }

    const problema = paraProblema(erro);

    expect(problema.status).toBe(400);
    expect(problema.title).toBe('Entrada inválida');
    expect(problema.detail).toContain('question');
  });

  it('mapeia CircuitoAbertoError pra 503', () => {
    const problema = paraProblema(new CircuitoAbertoError());

    expect(problema.status).toBe(503);
    expect(problema.title).toBe('Busca temporariamente indisponível');
  });

  it('mapeia OrcamentoDiarioExcedidoError pra 429', () => {
    const problema = paraProblema(new OrcamentoDiarioExcedidoError(1_000_000));

    expect(problema.status).toBe(429);
    expect(problema.title).toBe('Orçamento diário de tokens excedido');
  });

  it('mapeia qualquer outro erro pra 500, sem vazar detalhe interno', () => {
    const problema = paraProblema(new Error('detalhe interno sensível — stack trace, etc.'));

    expect(problema.status).toBe(500);
    expect(problema.detail).not.toContain('detalhe interno sensível');
  });
});

describe('errorHandler', () => {
  it.each([
    { nome: 'circuito aberto', erro: new CircuitoAbertoError(), status: 503 },
    { nome: 'erro inesperado', erro: new Error('senha do banco: segredo'), status: 500 },
  ])('responde $nome com problem+json, sem stack trace', async ({ erro, status }) => {
    const app = Fastify();
    app.setErrorHandler(errorHandler);
    app.get('/falha', async () => {
      throw erro;
    });

    const response = await app.inject({ method: 'GET', url: '/falha' });

    expect(response.statusCode).toBe(status);
    expect(response.headers['content-type']).toBe('application/problem+json; charset=utf-8');
    // strict: nenhum campo além dos quatro do contrato (nada de stack, cause etc.).
    expect(() => problemDetailsSchema.strict().parse(response.json())).not.toThrow();
    expect(response.payload).not.toContain('segredo');
    expect(response.payload).not.toContain('error-handler.test');
  });
});
