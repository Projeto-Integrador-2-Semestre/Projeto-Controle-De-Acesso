import { apiFetch, USE_MOCK } from './api.js';

// Uma "catraca" é uma estação de acesso: um totem facial (tablet) cadastrado aqui.
// Não há catraca física; o tablet faz o papel dela e mostra "ACESSO LIBERADO".

// ----- Simulação (sem API): o "tablet" confirma a liberação ~2 s depois do pedido -----
const _liberacoesMock = new Map();
let _proximoIdMock = 1;

const mocks = () => import('./mocks/EstacoesMock.js');
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function liberacaoMock(id) {
  const l = _liberacoesMock.get(id);
  if (!l) return null;
  const confirmou = Date.now() - new Date(l.solicitadoEm).getTime() > 2000;
  return confirmou ? { ...l, status: 'confirmada', confirmadoEm: new Date().toISOString() } : l;
}

/** Remove espaços e transforma local vazio em null, como a API faz. */
function dadosDaEstacao({ nome, local }) {
  return { nome: String(nome ?? '').trim(), local: String(local ?? '').trim() || null };
}

// ----- API -----

/** Lista as estações cadastradas: [{ id, nome, local }]. */
export async function getCatracas() {
  if (USE_MOCK) {
    const { catracasMock } = await mocks();
    await esperar(200);
    return catracasMock();
  }
  return apiFetch('/catracas');
}

/** Cadastra uma estação. Devolve { id, nome, local }. */
export async function criarCatraca(dados) {
  const corpo = dadosDaEstacao(dados);
  if (USE_MOCK) {
    const { criarEstacaoMock } = await mocks();
    await esperar(300);
    return criarEstacaoMock(corpo);
  }
  return apiFetch('/catracas', { method: 'POST', body: corpo });
}

/** Edita nome e local da estação. Devolve { id, nome, local }. */
export async function atualizarCatraca(id, dados) {
  const corpo = dadosDaEstacao(dados);
  if (USE_MOCK) {
    const { atualizarEstacaoMock } = await mocks();
    await esperar(300);
    return atualizarEstacaoMock(id, corpo);
  }
  return apiFetch(`/catracas/${id}`, { method: 'PUT', body: corpo });
}

/** Exclui a estação (e o histórico de liberações manuais dela). */
export async function excluirCatraca(id) {
  if (USE_MOCK) {
    const { excluirEstacaoMock } = await mocks();
    await esperar(300);
    excluirEstacaoMock(id);
    return null;
  }
  return apiFetch(`/catracas/${id}`, { method: 'DELETE' });
}

/**
 * Pede a liberação manual da estação. A API guarda o pedido até o tablet dela buscá-lo
 * (ele então mostra "ACESSO LIBERADO"). Devolve a liberação com status "pendente".
 */
export async function liberarCatraca(catracaId, { operador, motivo } = {}) {
  if (USE_MOCK) {
    const { catracasMock } = await mocks();
    await esperar(300);
    const catraca = catracasMock().find((c) => c.id === catracaId);
    const agora = new Date();
    const liberacao = {
      id: _proximoIdMock++,
      catracaId,
      catracaNome: catraca?.nome,
      operador: operador ?? null,
      motivo: motivo ?? null,
      solicitadoEm: agora.toISOString(),
      expiraEm: new Date(agora.getTime() + 30000).toISOString(),
      confirmadoEm: null,
      status: 'pendente',
    };
    _liberacoesMock.set(liberacao.id, liberacao);
    return liberacao;
  }
  return apiFetch(`/catracas/${catracaId}/liberar`, { method: 'POST', body: { operador, motivo } });
}

/** Consulta o status de uma liberação: "pendente", "confirmada" (tablet exibiu) ou "expirada". */
export function getLiberacao(liberacaoId) {
  if (USE_MOCK) {
    return new Promise((resolve) => setTimeout(() => resolve(liberacaoMock(liberacaoId)), 150));
  }
  return apiFetch(`/catracas/liberacoes/${liberacaoId}`);
}

/** Histórico das liberações manuais, mais recentes primeiro. */
export function getLiberacoes(limite = 100) {
  if (USE_MOCK) {
    return new Promise((resolve) =>
      setTimeout(() => resolve([..._liberacoesMock.keys()].reverse().map(liberacaoMock).slice(0, limite)), 150)
    );
  }
  return apiFetch('/catracas/liberacoes', { params: { limite } });
}
