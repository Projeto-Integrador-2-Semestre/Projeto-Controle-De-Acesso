// Dados de teste das estações (totem facial). Só usados no modo simulado (desenvolvimento sem API,
// ver USE_MOCK em api.js). Têm o mesmo formato de GET /dispositivos/estacoes da API Java, e a lista
// pode ser alterada pelo cadastro (criar/editar/excluir) enquanto a página estiver aberta.

const reconhecimento = { status: 'reconhecendo', rostosEmCache: 1428, antiSpoofing: true, latenciaMs: 240 };

function totemOnline(ip, segundos) {
  return { online: true, ultimoContato: new Date().toISOString(), segundosDesdeContato: segundos, ip };
}

const totemNuncaConectado = { online: false, ultimoContato: null, segundosDesdeContato: null, ip: null };

let estacoes = [
  { id: 1, nome: 'Estação 01', local: 'Portaria Principal (Entrada A)', statusGeral: 'operacional',
    totem: totemOnline('177.10.20.30', 1), reconhecimento, passagensHoje: 142, ultimaPassagem: new Date().toISOString() },
  { id: 2, nome: 'Estação 02', local: 'Portaria Principal (Entrada B)', statusGeral: 'operacional',
    totem: totemOnline('177.10.20.31', 2), reconhecimento, passagensHoje: 98, ultimaPassagem: new Date().toISOString() },
  { id: 3, nome: 'Estação 03', local: 'Portão Docentes / Administrativo', statusGeral: 'alerta',
    totem: totemNuncaConectado, reconhecimento, passagensHoje: 0, ultimaPassagem: null },
];
let proximoId = 4;

export function estacoesMock() {
  return estacoes.map((e) => ({ ...e, bloqueioGeral: false }));
}

/** Versão resumida usada pelo cadastro e pela liberação manual: [{ id, nome, local }]. */
export function catracasMock() {
  return estacoes.map(({ id, nome, local }) => ({ id, nome, local }));
}

export function criarEstacaoMock({ nome, local }) {
  const nova = {
    id: proximoId++, nome, local: local || null, statusGeral: 'alerta',
    totem: totemNuncaConectado, reconhecimento, passagensHoje: 0, ultimaPassagem: null,
  };
  estacoes = [...estacoes, nova];
  return { id: nova.id, nome: nova.nome, local: nova.local };
}

export function atualizarEstacaoMock(id, { nome, local }) {
  estacoes = estacoes.map((e) => (e.id === id ? { ...e, nome, local: local || null } : e));
  return { id, nome, local: local || null };
}

export function excluirEstacaoMock(id) {
  estacoes = estacoes.filter((e) => e.id !== id);
}

export function logsMockDaEstacao(nomeEstacao) {
  return [
    {
      tipo: 'facial',
      titulo: '[FACIAL_MATCH] ENTRADA',
      hora: '14:38:12',
      texto: `Maria Souza (CPF 478.***.368-44) reconhecida em ${nomeEstacao}; passagem registrada.`,
    },
    {
      tipo: 'rele',
      titulo: '[LIBERACAO_MANUAL] CONFIRMADA',
      hora: '14:31:05',
      texto: 'Pedida por Operador. Motivo: visitante autorizado pela coordenação.',
    },
    {
      tipo: 'heartbeat',
      titulo: '[HEARTBEAT] TOTEM CONECTADO',
      hora: '14:02:47',
      texto: 'Primeira consulta do totem desde que a API subiu (IP 177.10.20.30).',
    },
  ];
}
