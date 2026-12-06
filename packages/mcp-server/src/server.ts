import { criarLangfuseCallbacks, criarMetricsCallback, obterGraphPadrao } from '@hero/agent';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import { makePerguntarTool, perguntarConfig } from './tools/perguntar.js';
import type { GetGraph } from './tools/perguntar.js';

// Grafo de produção, com os callbacks de trace e de custo em toda chamada. obterGraphPadrao()
// constrói o grafo só na primeira vez e depois reaproveita a mesma instância.
const getGraphPadrao: GetGraph = () => ({
  invoke: (input) =>
    obterGraphPadrao().invoke(input, {
      callbacks: [...criarLangfuseCallbacks(), criarMetricsCallback()],
    }),
});

// Registro das tools — compartilhado pelos dois transportes (stdio e Streamable HTTP): mesma
// config/callback, só muda como o cliente se conecta. getGraph é injetável pra teste, com
// default de produção.
export function criarServidor(getGraph: GetGraph = getGraphPadrao): McpServer {
  const server = new McpServer({ name: 'ai-researcher', version: '0.0.0' });

  server.registerTool('perguntar', perguntarConfig, makePerguntarTool(getGraph));

  return server;
}
