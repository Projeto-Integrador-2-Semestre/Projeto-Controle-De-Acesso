import { apiFetch, USE_MOCK } from './api.js';

/**
 * Monitoramento das estações pela API Java (/dispositivos/...).
 *
 * Cada estação é um totem facial (tablet); não há catraca física. O que vem de verdade da API:
 * totem online/offline e último contato (o tablet consulta a API a cada 1,5 s), status do
 * reconhecimento facial (face_api), passagens de hoje, ping, sincronização e bloqueio geral.
 * O cadastro das estações (criar/editar/excluir) fica em CatracasService.
 *
 * No modo simulado (desenvolvimento sem API) os dados vêm de mocks/EstacoesMock.js.
 */
export const MONITORAMENTO_SIMULADO = USE_MOCK;

async function mock() {
  return import('./mocks/EstacoesMock.js');
}
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function doisDigitos(n) {
  return String(n).padStart(2, '0');
}

/** Segundos -> "há 2 s", "há 3 min", "há 2 h". */
function haQuanto(segundos) {
  if (segundos === null || segundos === undefined) return null;
  if (segundos < 60) return `há ${segundos} s`;
  if (segundos < 3600) return `há ${Math.floor(segundos / 60)} min`;
  return `há ${Math.floor(segundos / 3600)} h`;
}

/** Instante ISO -> "21:52:58" no fuso do navegador. */
function horaLocal(instante) {
  if (!instante) return '';
  const d = new Date(instante);
  return `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}:${doisDigitos(d.getSeconds())}`;
}

const STATUS_FACIAL = { reconhecendo: 'reconhecendo', carregando: 'sincronizando' };

/** Converte a estação da API para o formato usado pela tela. */
function paraEstacaoDaTela(e) {
  const { totem, reconhecimento: rec } = e;
  return {
    id: e.id,
    numero: doisDigitos(e.id),
    nome: e.nome,
    local: e.local ?? '',
    titulo: `${e.nome} • ${e.local || 'Local não informado'}`,
    statusGeral: e.statusGeral,
    bloqueioGeral: e.bloqueioGeral,
    totem: {
      status: totem.online ? 'online' : 'offline',
      ip: totem.ip || '—',
      contato: totem.segundosDesdeContato === null ? 'nunca consultou a API' : haQuanto(totem.segundosDesdeContato),
      passagens: `${e.passagensHoje} ${e.passagensHoje === 1 ? 'passagem' : 'passagens'} hoje`,
      ultimaPassagem: e.ultimaPassagem ? horaLocal(e.ultimaPassagem) : '—',
    },
    facial: {
      // A câmera é a do tablet: sem o totem, a estação não reconhece ninguém mesmo com a face_api no ar
      status: totem.online ? STATUS_FACIAL[rec.status] ?? 'offline' : 'offline',
      servicoOnline: rec.status === 'reconhecendo' || rec.status === 'carregando',
      antiSpoofing: rec.antiSpoofing === null ? '—' : rec.antiSpoofing ? 'Ligado' : 'Desligado',
      bancoFaces: rec.rostosEmCache === null ? '—' : `${rec.rostosEmCache} rostos em cache`,
      latencia: rec.latenciaMs === null ? 'face_api sem resposta' : `face_api respondeu em ${rec.latenciaMs} ms`,
      latenciaMs: rec.latenciaMs,
    },
  };
}

export async function getEstacoes() {
  if (MONITORAMENTO_SIMULADO) {
    const { estacoesMock } = await mock();
    await esperar(300);
    return estacoesMock().map(paraEstacaoDaTela);
  }
  const estacoes = await apiFetch('/dispositivos/estacoes');
  return estacoes.map(paraEstacaoDaTela);
}

/** Syslog da estação: [{ tipo, titulo, hora, texto }], mais recentes primeiro. */
export async function getLogsDaEstacao(estacao) {
  if (MONITORAMENTO_SIMULADO) {
    const { logsMockDaEstacao } = await mock();
    await esperar(200);
    return logsMockDaEstacao(estacao.nome);
  }
  const eventos = await apiFetch(`/dispositivos/estacoes/${estacao.id}/logs`);
  return eventos.map((ev) => ({ tipo: ev.tipo, titulo: ev.titulo, hora: horaLocal(ev.dataHora), texto: ev.texto }));
}

/** { totemOnline, segundosDesdeContato, reconhecimentoOnline, latenciaReconhecimentoMs } */
export async function enviarPing(estacao) {
  if (MONITORAMENTO_SIMULADO) {
    await esperar(500);
    const online = estacao.totem.status === 'online';
    return { totemOnline: online, segundosDesdeContato: online ? 1 : null, reconhecimentoOnline: true, latenciaReconhecimentoMs: 240 };
  }
  return apiFetch(`/dispositivos/estacoes/${estacao.id}/ping`, { method: 'POST' });
}

/** Resumo da face_api: { embeddings_em_cache, novos_ou_atualizados, ... } */
export async function sincronizarFacial(estacao) {
  if (MONITORAMENTO_SIMULADO) {
    await esperar(700);
    return { embeddings_em_cache: 1428, novos_ou_atualizados: 0 };
  }
  return apiFetch(`/dispositivos/estacoes/${estacao.id}/sincronizar-facial`, { method: 'POST' });
}

// ----- Bloqueio geral -----
let _bloqueioMock = { ativo: false, alteradoEm: null, alteradoPor: null };

/** { ativo, alteradoEm, alteradoPor } */
export async function getBloqueioGeral() {
  if (MONITORAMENTO_SIMULADO) return { ..._bloqueioMock };
  return apiFetch('/dispositivos/bloqueio-geral');
}

/** Ativa ou desativa o bloqueio geral. Ativo, a face_api recusa todos os rostos e as liberações manuais param. */
export async function alterarBloqueioGeral(ativo) {
  if (MONITORAMENTO_SIMULADO) {
    await esperar(600);
    _bloqueioMock = { ativo, alteradoEm: new Date().toISOString(), alteradoPor: 'Operador' };
    return { ..._bloqueioMock };
  }
  return apiFetch('/dispositivos/bloqueio-geral', { method: 'POST', body: { ativo } });
}
