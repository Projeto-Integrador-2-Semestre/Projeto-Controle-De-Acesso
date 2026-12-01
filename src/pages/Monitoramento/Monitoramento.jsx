import { useEffect, useMemo, useState } from 'react';
import {
    Search,
    RefreshCw,
    Activity,
    TabletSmartphone,
    ScanFace,
    Gauge,
    Wrench,
    Power,
    Terminal,
    Download,
    X,
    CheckCircle2,
    Loader2,
    MapPin,
    AlertTriangle,
    WifiOff,
    Plus,
    Pencil,
    Trash2,
} from 'lucide-react';
import {
    getEstacoes,
    getLogsDaEstacao,
    enviarPing,
    sincronizarFacial,
    getBloqueioGeral,
    alterarBloqueioGeral,
    MONITORAMENTO_SIMULADO,
} from '../../services/MonitoramentoService';
import { criarCatraca, atualizarCatraca, excluirCatraca } from '../../services/CatracasService.js';
import { mensagemDeErro } from '../../services/api.js';
import '../Monitoramento/Monitoramento.css';

// Com a API ligada a tela se atualiza sozinha (o totem é dado como offline após 10 s sem contato)
const INTERVALO_ATUALIZACAO_MS = 15000;
// Mesmos limites da API (POST/PUT /catracas)
const TAMANHO_MAXIMO_NOME = 60;
const TAMANHO_MAXIMO_LOCAL = 120;

/** Média da latência da face_api medida pela API. null se ninguém respondeu. */
function calcularPingMedio(estacoes) {
    const valores = estacoes.map((e) => e.facial.latenciaMs).filter((v) => typeof v === 'number');
    if (valores.length === 0) return null;
    return Math.round(valores.reduce((acc, v) => acc + v, 0) / valores.length);
}

/** Busca estações e bloqueio geral juntos. Nunca rejeita: em caso de falha devolve { erro }. */
async function buscarTelemetria() {
    try {
        const [estacoes, bloqueio] = await Promise.all([getEstacoes(), getBloqueioGeral()]);
        return { estacoes, bloqueio };
    } catch (error) {
        return { erro: mensagemDeErro(error, 'Não foi possível carregar as estações.') };
    }
}

function horaAtual() {
    return new Date().toLocaleTimeString('pt-BR');
}

function Monitoramento() {
    const [estacoes, setEstacoes] = useState([]);
    const [carregando, setCarregando] = useState(true);

    const [busca, setBusca] = useState('');
    const [tipoFiltro, setTipoFiltro] = useState('todos'); // todos | totens | facial
    const [statusFiltro, setStatusFiltro] = useState('todos'); // todos | online | sincronizando | alerta

    const [toast, setToast] = useState({ visivel: false, mensagem: '', Icone: CheckCircle2, cor: '#34d399' });
    const [drawer, setDrawer] = useState(null); // estação aberta no painel lateral
    const [logsDrawer, setLogsDrawer] = useState([]);
    const [erroCarga, setErroCarga] = useState('');
    const [atualizadoAs, setAtualizadoAs] = useState('');
    const [bloqueio, setBloqueio] = useState({ ativo: false });

    // Cadastro: null = fechado; { id?, nome, local } = aberto (com id = edição)
    const [formulario, setFormulario] = useState(null);
    const [salvando, setSalvando] = useState(false);
    const [erroFormulario, setErroFormulario] = useState('');

    function aplicarTelemetria(resultado) {
        if (resultado.erro) {
            setErroCarga(resultado.erro);
        } else {
            setEstacoes(resultado.estacoes);
            setBloqueio(resultado.bloqueio);
            setErroCarga('');
            setAtualizadoAs(horaAtual());
        }
        setCarregando(false);
    }

    function carregar() {
        return buscarTelemetria().then(aplicarTelemetria);
    }

    useEffect(() => {
        let ativo = true;
        const atualizar = () => buscarTelemetria().then((resultado) => ativo && aplicarTelemetria(resultado));
        atualizar();
        const timer = MONITORAMENTO_SIMULADO ? null : setInterval(atualizar, INTERVALO_ATUALIZACAO_MS);
        return () => {
            ativo = false;
            if (timer) clearInterval(timer);
        };
    }, []);

    useEffect(() => {
        function aoPressionarTecla(e) {
            if (e.key === 'Escape') {
                setDrawer(null);
                setFormulario(null);
            }
        }
        document.addEventListener('keydown', aoPressionarTecla);
        return () => document.removeEventListener('keydown', aoPressionarTecla);
    }, []);

    function mostrarToast(mensagem, Icone = CheckCircle2, cor = '#34d399') {
        setToast({ visivel: true, mensagem, Icone, cor });
        setTimeout(() => setToast((t) => ({ ...t, visivel: false })), 3200);
    }

    function mostrarErro(error, padrao) {
        mostrarToast(mensagemDeErro(error, padrao), AlertTriangle, '#f59e0b');
    }

    // ----- Cadastro de estações -----

    function abrirNovaEstacao() {
        setErroFormulario('');
        setFormulario({ nome: '', local: '' });
    }

    function abrirEdicao(estacao) {
        setErroFormulario('');
        setFormulario({ id: estacao.id, nome: estacao.nome, local: estacao.local });
    }

    async function salvarEstacao(evento) {
        evento.preventDefault();
        if (salvando || !formulario) return;
        if (!formulario.nome.trim()) {
            setErroFormulario('Informe o nome da estação.');
            return;
        }
        setSalvando(true);
        setErroFormulario('');
        try {
            if (formulario.id) {
                const salva = await atualizarCatraca(formulario.id, formulario);
                mostrarToast(`Estação "${salva.nome}" atualizada.`);
            } else {
                const salva = await criarCatraca(formulario);
                mostrarToast(`Estação "${salva.nome}" cadastrada (ID ${salva.id}). Escolha-a na configuração do totem.`);
            }
            setFormulario(null);
            await carregar();
        } catch (error) {
            setErroFormulario(mensagemDeErro(error, 'Não foi possível salvar a estação.'));
        } finally {
            setSalvando(false);
        }
    }

    async function handleExcluir(estacao) {
        const confirmado = window.confirm(
            `Excluir a estação "${estacao.titulo}"?\n\nO totem configurado com ela deixa de receber liberações ` +
                'manuais. Os logs de passagem já registrados continuam.'
        );
        if (!confirmado) return;
        try {
            await excluirCatraca(estacao.id);
            if (drawer?.id === estacao.id) setDrawer(null);
            mostrarToast(`Estação "${estacao.nome}" excluída.`, Trash2, '#e53e3e');
            await carregar();
        } catch (error) {
            mostrarErro(error, 'Não foi possível excluir a estação.');
        }
    }

    // ----- Diagnóstico -----

    async function handlePing(estacao, parte) {
        try {
            const r = await enviarPing(estacao);
            if (parte === 'facial') {
                if (r.reconhecimentoOnline) {
                    mostrarToast(`face_api respondeu em ${r.latenciaReconhecimentoMs} ms.`, Activity, '#34d399');
                } else {
                    mostrarToast('A face_api não respondeu ao ping.', WifiOff, '#ef4444');
                }
            } else if (r.totemOnline) {
                mostrarToast(`Totem da ${estacao.nome} respondeu há ${r.segundosDesdeContato} s.`, Activity, '#34d399');
            } else {
                mostrarToast(
                    r.segundosDesdeContato === null
                        ? `O totem da ${estacao.nome} nunca consultou a API.`
                        : `Totem da ${estacao.nome} sem contato há ${r.segundosDesdeContato} s.`,
                    WifiOff,
                    '#ef4444'
                );
            }
        } catch (error) {
            mostrarErro(error, 'Não foi possível enviar o ping.');
        }
    }

    async function handlePingGeral() {
        if (estacoes.length === 0) return;
        mostrarToast('Ping geral em andamento...', Activity, '#60a5fa');
        try {
            const respostas = await Promise.all(estacoes.map((e) => enviarPing(e)));
            const online = respostas.filter((r) => r.totemOnline).length;
            const latencias = respostas.map((r) => r.latenciaReconhecimentoMs).filter((v) => typeof v === 'number');
            const media = latencias.length ? Math.round(latencias.reduce((a, b) => a + b, 0) / latencias.length) : null;
            mostrarToast(
                `Ping geral: ${online} de ${estacoes.length} totens respondendo` +
                    (media === null ? '; face_api sem resposta.' : `; face_api em ${media} ms.`),
                Activity,
                online === estacoes.length ? '#34d399' : '#f59e0b'
            );
        } catch (error) {
            mostrarErro(error, 'Não foi possível concluir o ping geral.');
        }
    }

    async function handleSincronizarFacial(estacao) {
        try {
            const r = await sincronizarFacial(estacao);
            mostrarToast(
                `Base de rostos atualizada: ${r.embeddings_em_cache ?? '?'} em cache, ${r.novos_ou_atualizados ?? 0} novos ou alterados.`,
                RefreshCw,
                '#34d399'
            );
            carregar();
        } catch (error) {
            mostrarErro(error, 'Não foi possível sincronizar a base de rostos.');
        }
    }

    async function handleSincronizarFacialGeral() {
        if (estacoes.length === 0) return;
        mostrarToast('Sincronizando a base de rostos...', RefreshCw, '#60a5fa');
        // A face_api é uma só para todas as estações: basta pedir uma vez
        await handleSincronizarFacial(estacoes[0]);
    }

    async function handleBloqueioGeral() {
        const ativar = !bloqueio.ativo;
        const confirmado = window.confirm(
            ativar
                ? 'ATENÇÃO: Deseja acionar o BLOQUEIO GERAL de emergência em todas as estações?'
                : 'Deseja DESATIVAR o bloqueio geral e normalizar o acesso?'
        );
        if (!confirmado) return;
        try {
            const estado = await alterarBloqueioGeral(ativar);
            setBloqueio(estado);
            setEstacoes((atual) => atual.map((e) => ({ ...e, bloqueioGeral: estado.ativo })));
            if (estado.ativo) {
                mostrarToast('BLOQUEIO GERAL ATIVADO! Reconhecimento e liberações manuais suspensos.', Power, '#ef4444');
            } else {
                mostrarToast('Bloqueio geral desativado. Acesso normalizado.', CheckCircle2, '#34d399');
            }
        } catch (error) {
            mostrarErro(error, 'Não foi possível alterar o bloqueio geral.');
        }
    }

    async function handleAtualizarTudo() {
        mostrarToast('Atualizando estações...', RefreshCw, '#60a5fa');
        await carregar();
        mostrarToast('Dados de todas as estações atualizados!', CheckCircle2, '#34d399');
    }

    async function abrirDrawer(estacao) {
        setDrawer(estacao);
        setLogsDrawer([]);
        try {
            setLogsDrawer(await getLogsDaEstacao(estacao));
        } catch (error) {
            mostrarErro(error, 'Não foi possível carregar o syslog da estação.');
        }
    }

    /** Baixa o syslog aberto no painel lateral como arquivo .log. */
    function exportarLog() {
        if (!drawer) return;
        const linhas = logsDrawer.map((log) => `${log.hora}  ${log.titulo}  ${log.texto}`);
        const arquivo = new Blob([`Syslog - ${drawer.titulo}\n\n${linhas.join('\n')}\n`], { type: 'text/plain' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(arquivo);
        link.download = `syslog-estacao-${drawer.numero}.log`;
        link.click();
        URL.revokeObjectURL(link.href);
        mostrarToast('Arquivo Syslog (.LOG) exportado com sucesso.', Download, '#60a5fa');
    }

    const estacoesFiltradas = useMemo(() => {
        const termo = busca.trim().toLowerCase();

        return estacoes.filter((e) => {
            const textoCombinado = `${e.titulo} ${e.id} ${e.totem.ip}`.toLowerCase();
            const combinaBusca = termo === '' || textoCombinado.includes(termo);

            let combinaStatus = true;
            if (statusFiltro === 'online') combinaStatus = e.statusGeral === 'operacional';
            else if (statusFiltro === 'sincronizando') combinaStatus = e.statusGeral === 'sincronizando';
            else if (statusFiltro === 'alerta') combinaStatus = e.statusGeral === 'alerta';

            return combinaBusca && combinaStatus;
        });
    }, [estacoes, busca, statusFiltro]);

    const totensOnline = estacoes.filter((e) => e.totem.status === 'online').length;
    const reconhecendo = estacoes.filter((e) => e.facial.status !== 'offline').length;
    const totensOffline = estacoes.length - totensOnline;
    const pingMedio = calcularPingMedio(estacoes);
    const semEstacoes = !carregando && !erroCarga && estacoes.length === 0;

    return (
        <div className="monitoramento">
            {/* Cabeçalho */}
            <div className="mon__cabecalho">
                <div>
                    <div className="mon__titulo-linha">
                        <h1>Estações de Acesso &amp; Totens Faciais</h1>
                        <span className="mon__selo-campus">Campus Sorocaba</span>
                        <span className="mon__selo-pontos">
                            {estacoes.length} {estacoes.length === 1 ? 'Estação Cadastrada' : 'Estações Cadastradas'}
                        </span>
                        {MONITORAMENTO_SIMULADO && (
                            <span className="mon__selo-simulado" title="Sem API configurada: os dados e as ações desta tela são simulados.">
                                Dados simulados
                            </span>
                        )}
                    </div>
                    <p className="mon__subtitulo">
                        Cada estação é um totem de reconhecimento facial (tablet com o app FaceTotem). Cadastre a
                        estação aqui e escolha-a na configuração do totem.
                        <span className="mon__sync-ativo">
                            <span className="pulso" />{' '}
                            {MONITORAMENTO_SIMULADO ? 'Modo simulado' : 'Atualização automática a cada 15 s'}
                            {atualizadoAs && ` • última às ${atualizadoAs}`}
                        </span>
                    </p>
                </div>

                <div className="mon__acoes-topo">
                    <button className="botao botao--outline" onClick={handlePingGeral}>
                        <Activity size={16} />
                        Ping Geral
                    </button>
                    <button className="botao botao--primario" onClick={abrirNovaEstacao}>
                        <Plus size={16} />
                        Nova Estação
                    </button>
                </div>
            </div>

            {/* KPIs */}
            <div className="mon__kpis">
                <div className="mon__kpi mon__kpi--vermelho">
                    <div className="mon__kpi-topo">
                        <div>
                            <span className="mon__kpi-rotulo">Tablets nas Estações</span>
                            <h3>Totens Conectados</h3>
                        </div>
                        <span className="mon__kpi-icone mon__kpi-icone--vermelho">
                            <TabletSmartphone size={20} />
                        </span>
                    </div>
                    <div className="mon__kpi-valor-linha">
                        <span className="mon__kpi-valor">
                            {totensOnline} / {estacoes.length}
                        </span>
                        <span className="mon__kpi-nota mon__kpi-nota--verde">
                            {estacoes.length > 0 ? Math.round((totensOnline / estacoes.length) * 100) : 0}% Online
                        </span>
                    </div>
                    <div className="mon__kpi-rodape">
                        <span>Cada totem consulta a API a cada 1,5 s</span>
                        <span className="mon__kpi-rodape-forte">{totensOffline} Sem contato</span>
                    </div>
                </div>

                <div className="mon__kpi mon__kpi--verde">
                    <div className="mon__kpi-topo">
                        <div>
                            <span className="mon__kpi-rotulo">face_api (InsightFace)</span>
                            <h3>Reconhecimento Facial</h3>
                        </div>
                        <span className="mon__kpi-icone mon__kpi-icone--verde">
                            <ScanFace size={20} />
                        </span>
                    </div>
                    <div className="mon__kpi-valor-linha">
                        <span className="mon__kpi-valor mon__kpi-valor--verde">{reconhecendo}</span>
                        <span className="mon__kpi-nota mon__kpi-nota--verde">
                            {estacoes.length > 0 && reconhecendo === estacoes.length ? 'Reconhecendo' : 'Estações reconhecendo'}
                        </span>
                    </div>
                    <div className="mon__kpi-rodape">
                        <span>{estacoes[0]?.facial.bancoFaces ?? '—'}</span>
                        <span className="mon__kpi-rodape-forte">{estacoes.length - reconhecendo} Paradas</span>
                    </div>
                </div>

                <div className="mon__kpi">
                    <div className="mon__kpi-topo">
                        <div>
                            <span className="mon__kpi-rotulo">Rede &amp; Telemetria</span>
                            <h3>Latência do Reconhecimento</h3>
                        </div>
                        <span className="mon__kpi-icone mon__kpi-icone--azul">
                            <Gauge size={20} />
                        </span>
                    </div>
                    <div className="mon__kpi-valor-linha">
                        <span className="mon__kpi-valor">
                            {pingMedio ?? '—'}
                            <small> ms face_api</small>
                        </span>
                        <span className="mon__kpi-nota mon__kpi-nota--verde">
                            {pingMedio === null ? 'Sem resposta' : <><span className="ponto ponto--verde" /> Conectado</>}
                        </span>
                    </div>
                    <div className="mon__kpi-rodape">
                        <span>Medida pela API de gestão</span>
                        <span className="mon__kpi-rodape-forte">Taxa Instantânea</span>
                    </div>
                </div>

                <div className="mon__kpi mon__kpi--diagnostico">
                    <div className="mon__kpi-topo">
                        <span className="mon__kpi-rotulo">Diagnóstico Operacional</span>
                        <Wrench size={18} color="#e53e3e" />
                    </div>
                    <div className="mon__diagnostico-grade">
                        <button onClick={handlePingGeral}>
                            <Activity size={14} />
                            Ping Geral
                        </button>
                        <button onClick={abrirNovaEstacao}>
                            <Plus size={14} />
                            Nova Estação
                        </button>
                    </div>
                    <button className="mon__diagnostico-sync" onClick={handleSincronizarFacialGeral}>
                        <RefreshCw size={14} />
                        Forçar Sincronização Facial
                    </button>
                </div>
            </div>

            {/* Filtros */}
            <div className="mon__filtros">
                <div className="mon__busca">
                    <Search size={16} />
                    <input
                        type="text"
                        placeholder="Buscar por nome, local, ID ou IP do totem..."
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                    />
                </div>

                <div className="mon__filtros-direita">
                    <div className="mon__tipo-filtro">
                        <button className={tipoFiltro === 'todos' ? 'ativo' : ''} onClick={() => setTipoFiltro('todos')}>
                            Todos ({estacoes.length} Estações)
                        </button>
                        <button className={tipoFiltro === 'totens' ? 'ativo' : ''} onClick={() => setTipoFiltro('totens')}>
                            Somente Totens
                        </button>
                        <button className={tipoFiltro === 'facial' ? 'ativo' : ''} onClick={() => setTipoFiltro('facial')}>
                            Somente Reconhecimento
                        </button>
                    </div>

                    <div className="mon__status-select">
                        <label>Status:</label>
                        <select value={statusFiltro} onChange={(e) => setStatusFiltro(e.target.value)}>
                            <option value="todos">Todos os Status</option>
                            <option value="online">Online / Ativos</option>
                            <option value="sincronizando">Sincronizando</option>
                            <option value="alerta">Com Alerta / Falha</option>
                        </select>
                    </div>

                    <button className="mon__botao-refresh" onClick={handleAtualizarTudo} title="Recarregar estações">
                        <RefreshCw size={18} />
                    </button>
                </div>
            </div>

            {/* Lista de estações */}
            <div className="mon__secao-estacoes">
                <div className="mon__secao-titulo">
                    <MapPin size={20} color="#e53e3e" />
                    <h2>Estações de Passagem • Totem Facial</h2>
                </div>

                {carregando && <div className="mon__estado-vazio">Carregando estações...</div>}
                {erroCarga && <div className="mon__estado-vazio mon__estado-erro" role="alert">{erroCarga}</div>}
                {semEstacoes && (
                    <div className="mon__estado-vazio mon__estado-cadastro">
                        <p>Nenhuma estação cadastrada ainda.</p>
                        <button className="botao botao--primario" onClick={abrirNovaEstacao}>
                            <Plus size={16} />
                            Cadastrar primeira estação
                        </button>
                    </div>
                )}
                {!carregando && !erroCarga && estacoes.length > 0 && estacoesFiltradas.length === 0 && (
                    <div className="mon__estado-vazio">Nenhuma estação encontrada para esse filtro.</div>
                )}

                <div className="mon__lista-estacoes">
                    {estacoesFiltradas.map((e) => (
                        <div className="mon__card-estacao" key={e.id}>
                            <div className="mon__card-banner">
                                <div className="mon__card-banner-esquerda">
                                    <span className="mon__numero">{e.numero}</span>
                                    <div>
                                        <h3>{e.titulo}</h3>
                                        <span className="mon__descricao">
                                            ID {e.id} • escolha esta estação na configuração do totem
                                        </span>
                                    </div>
                                </div>
                                <div className="mon__card-banner-direita">
                                    {e.statusGeral === 'operacional' && (
                                        <span className="selo-status selo-status--verde">
                                            <span className="pulso pulso--verde" /> ESTAÇÃO 100% OPERACIONAL
                                        </span>
                                    )}
                                    {e.statusGeral === 'sincronizando' && (
                                        <span className="selo-status selo-status--ambar">
                                            <span className="pulso pulso--ambar" /> SINCRONIZANDO BIOMETRIA
                                        </span>
                                    )}
                                    {e.statusGeral === 'alerta' && (
                                        <span className="selo-status selo-status--vermelho">
                                            <AlertTriangle size={12} /> ESTAÇÃO COM ALERTA
                                        </span>
                                    )}
                                    <button className="botao botao--outline botao--pequeno" onClick={() => abrirDrawer(e)}>
                                        <Terminal size={15} />
                                        Syslog da Estação
                                    </button>
                                    <button
                                        className="botao botao--outline botao--pequeno"
                                        onClick={() => abrirEdicao(e)}
                                        aria-label={`Editar ${e.nome}`}
                                    >
                                        <Pencil size={15} />
                                        Editar
                                    </button>
                                    <button
                                        className="botao botao--perigo botao--pequeno"
                                        onClick={() => handleExcluir(e)}
                                        aria-label={`Excluir ${e.nome}`}
                                    >
                                        <Trash2 size={15} />
                                        Excluir
                                    </button>
                                </div>
                            </div>

                            <div className="mon__card-corpo">
                                {(tipoFiltro === 'todos' || tipoFiltro === 'totens') && (
                                    <div className="mon__hardware">
                                        <div className="mon__hardware-topo">
                                            <div className="mon__hardware-info">
                                                <span className="mon__hardware-icone mon__hardware-icone--vermelho">
                                                    <TabletSmartphone size={22} />
                                                </span>
                                                <div>
                                                    <div className="mon__hardware-nome-linha">
                                                        <strong>Totem • {e.nome}</strong>
                                                        <span className="etiqueta">Tablet</span>
                                                    </div>
                                                    <span className="mon__hardware-modelo">
                                                        App FaceTotem (Android) •{' '}
                                                        {e.totem.status === 'online' ? 'Totem respondendo' : 'Totem sem contato'}
                                                    </span>
                                                </div>
                                            </div>
                                            {e.totem.status === 'online' ? (
                                                <span className="selo-status selo-status--verde-solido">
                                                    <span className="ponto ponto--verde" /> ONLINE
                                                </span>
                                            ) : (
                                                <span className="selo-status selo-status--vermelho-solido">
                                                    <WifiOff size={12} /> OFFLINE
                                                </span>
                                            )}
                                        </div>

                                        <div className="mon__specs">
                                            <div>
                                                <span>IP do Totem</span>
                                                <strong>{e.totem.ip}</strong>
                                            </div>
                                            <div>
                                                <span>Último Contato</span>
                                                <strong className={e.totem.status === 'online' ? 'verde' : 'ambar'}>{e.totem.contato}</strong>
                                            </div>
                                            <div>
                                                <span>Passagens</span>
                                                <strong>{e.totem.passagens}</strong>
                                            </div>
                                            <div>
                                                <span>Última Passagem</span>
                                                <strong>{e.totem.ultimaPassagem}</strong>
                                            </div>
                                        </div>

                                        <div className="mon__hardware-rodape">
                                            <span>
                                                Liberação manual: <strong>tela &quot;Acesso liberado&quot; no tablet</strong>
                                            </span>
                                            <div className="mon__hardware-botoes">
                                                <button onClick={() => handlePing(e, 'totem')}>
                                                    <Activity size={14} />
                                                    Ping
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {(tipoFiltro === 'todos' || tipoFiltro === 'facial') && (
                                    <div className="mon__hardware">
                                        <div className="mon__hardware-topo">
                                            <div className="mon__hardware-info">
                                                <span
                                                    className={`mon__hardware-icone ${e.facial.status === 'sincronizando'
                                                            ? 'mon__hardware-icone--ambar'
                                                            : e.facial.status === 'offline'
                                                                ? 'mon__hardware-icone--vermelho'
                                                                : 'mon__hardware-icone--verde'
                                                        }`}
                                                >
                                                    {e.facial.status === 'sincronizando' ? (
                                                        <Loader2 size={22} className="girando" />
                                                    ) : (
                                                        <ScanFace size={22} />
                                                    )}
                                                </span>
                                                <div>
                                                    <div className="mon__hardware-nome-linha">
                                                        <strong>Reconhecimento • {e.nome}</strong>
                                                        <span className="etiqueta etiqueta--verde">Câmera do Tablet</span>
                                                    </div>
                                                    <span className="mon__hardware-modelo">
                                                        face_api (InsightFace) •{' '}
                                                        {e.facial.status === 'sincronizando' ? 'Atualizando base de rostos'
                                                            : e.facial.status === 'offline'
                                                                ? e.totem.status === 'offline' ? 'Câmera do totem sem contato' : 'Sem resposta'
                                                                : 'Reconhecendo ativo'}
                                                    </span>
                                                </div>
                                            </div>
                                            {e.facial.status === 'reconhecendo' && (
                                                <span className="selo-status selo-status--verde-solido">
                                                    <span className="ponto ponto--verde" /> RECONHECENDO
                                                </span>
                                            )}
                                            {e.facial.status === 'sincronizando' && (
                                                <span className="selo-status selo-status--ambar-solido">
                                                    <RefreshCw size={12} className="girando" /> SYNC
                                                </span>
                                            )}
                                            {e.facial.status === 'offline' && (
                                                <span className="selo-status selo-status--vermelho-solido">
                                                    <WifiOff size={12} /> OFFLINE
                                                </span>
                                            )}
                                        </div>

                                        <div className="mon__specs">
                                            <div>
                                                <span>Serviço face_api</span>
                                                <strong className={e.facial.servicoOnline ? 'verde' : 'ambar'}>
                                                    {e.facial.servicoOnline ? 'No ar' : 'Fora do ar'}
                                                </strong>
                                            </div>
                                            <div>
                                                <span>Anti-spoofing</span>
                                                <strong className="verde">{e.facial.antiSpoofing}</strong>
                                            </div>
                                            <div>
                                                <span>Banco de Faces</span>
                                                <strong>{e.facial.bancoFaces}</strong>
                                            </div>
                                            <div>
                                                <span>Câmera</span>
                                                <strong>Frontal do tablet</strong>
                                            </div>
                                        </div>

                                        <div className="mon__hardware-rodape">
                                            <span>
                                                <strong className={e.facial.latenciaMs === null ? 'ambar' : ''}>{e.facial.latencia}</strong>
                                            </span>
                                            <div className="mon__hardware-botoes">
                                                <button onClick={() => handlePing(e, 'facial')}>
                                                    <Activity size={14} />
                                                    Ping
                                                </button>
                                                <button className="destaque" onClick={() => handleSincronizarFacial(e)}>
                                                    <RefreshCw size={14} />
                                                    Sincronizar
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Rodapé técnico */}
            <div className="mon__rodape-matriz">
                <div className="mon__rodape-esquerda">
                    {bloqueio.ativo ? (
                        <span className="mon__rodape-ok mon__rodape-bloqueio">
                            <AlertTriangle size={14} /> Bloqueio geral ATIVO: reconhecimento e liberações suspensos
                        </span>
                    ) : (
                        <span className="mon__rodape-ok">
                            <span className="ponto ponto--verde" /> Acesso normal em todas as estações
                        </span>
                    )}
                    <span className="mon__rodape-separador">•</span>
                    <span>
                        Totens online: <strong>{totensOnline} de {estacoes.length}</strong>
                    </span>
                </div>
                <div className="mon__rodape-direita">
                    <span>
                        Tempo de Resposta Facial Médio:{' '}
                        <strong className="vermelho">{pingMedio === null ? '—' : `${pingMedio} ms`}</strong>
                    </span>
                    <span>
                        Reconhecimento: <strong>face_api (InsightFace)</strong>
                    </span>
                </div>
            </div>

            {/* Botão de bloqueio geral (ação crítica, fica sempre acessível) */}
            <button
                className={`mon__bloqueio-flutuante ${bloqueio.ativo ? 'mon__bloqueio-flutuante--ativo' : ''}`}
                onClick={handleBloqueioGeral}
            >
                <Power size={16} />
                {bloqueio.ativo ? 'Desativar Bloqueio Geral' : 'Bloqueio Geral de Acesso'}
            </button>

            {/* Cadastro / edição de estação */}
            {formulario && (
                <div className="modal__overlay" onClick={() => setFormulario(null)}>
                    <form
                        className="modal__container"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="titulo-form-estacao"
                        onClick={(ev) => ev.stopPropagation()}
                        onSubmit={salvarEstacao}
                    >
                        <div className="modal__header">
                            <div>
                                <span className="modal__eyebrow">{formulario.id ? `Estação ID ${formulario.id}` : 'Nova estação'}</span>
                                <h2 id="titulo-form-estacao">{formulario.id ? 'Editar estação' : 'Cadastrar estação'}</h2>
                            </div>
                            <button type="button" className="modal__fechar" onClick={() => setFormulario(null)} aria-label="Fechar">
                                <X size={18} />
                            </button>
                        </div>

                        <p className="modal__descricao">
                            Uma estação é um ponto de passagem com um totem facial (tablet). Depois de salvar,
                            abra a configuração do totem e escolha esta estação na lista.
                        </p>

                        <label className="modal__campo">
                            <span>Nome *</span>
                            <input
                                type="text"
                                autoFocus
                                maxLength={TAMANHO_MAXIMO_NOME}
                                placeholder="Ex: Entrada A"
                                value={formulario.nome}
                                onChange={(ev) => setFormulario((f) => ({ ...f, nome: ev.target.value }))}
                            />
                        </label>

                        <label className="modal__campo">
                            <span>Local</span>
                            <input
                                type="text"
                                maxLength={TAMANHO_MAXIMO_LOCAL}
                                placeholder="Ex: Portaria principal, bloco B"
                                value={formulario.local}
                                onChange={(ev) => setFormulario((f) => ({ ...f, local: ev.target.value }))}
                            />
                        </label>

                        {erroFormulario && (
                            <p className="modal__erro" role="alert">
                                {erroFormulario}
                            </p>
                        )}

                        <div className="modal__acoes">
                            <button type="button" className="modal__cancelar" onClick={() => setFormulario(null)}>
                                Cancelar
                            </button>
                            <button type="submit" className="modal__confirmar" disabled={salvando}>
                                {salvando ? 'Salvando...' : formulario.id ? 'Salvar alterações' : 'Cadastrar estação'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Drawer lateral de syslog */}
            {drawer && (
                <div className="drawer">
                    <div className="drawer__fundo" onClick={() => setDrawer(null)} />
                    <div className="drawer__painel">
                        <div className="drawer__topo">
                            <div className="drawer__topo-linha">
                                <span className="drawer__topo-rotulo">
                                    <Terminal size={16} />
                                    Syslog da Estação
                                </span>
                                <button className="drawer__fechar" onClick={() => setDrawer(null)}>
                                    <X size={20} />
                                </button>
                            </div>
                            <h2>{drawer.titulo}</h2>
                            <div className="drawer__ips">
                                <span>ID: {drawer.id}</span>
                                <span>Totem: {drawer.totem.ip}</span>
                            </div>
                        </div>

                        <div className="drawer__logs">
                            <div className="drawer__logs-topo">
                                <span>EVENT LOG BUFFER (TOTEM + RECONHECIMENTO)</span>
                                <span className="drawer__live">
                                    <span className="pulso pulso--verde" /> LIVE
                                </span>
                            </div>

                            {logsDrawer.length === 0 && (
                                <div className="drawer__log drawer__log--heartbeat">
                                    <p>Nenhum evento registrado para esta estação.</p>
                                </div>
                            )}
                            {logsDrawer.map((log, i) => (
                                <div key={i} className={`drawer__log drawer__log--${log.tipo}`}>
                                    <div className="drawer__log-topo">
                                        <strong>{log.titulo}</strong>
                                        <span>{log.hora}</span>
                                    </div>
                                    <p>{log.texto}</p>
                                </div>
                            ))}
                        </div>

                        <div className="drawer__rodape">
                            <button className="botao botao--outline" onClick={exportarLog}>
                                <Download size={16} />
                                Exportar .LOG
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Toast */}
            <div className={`toast-monitor ${toast.visivel ? 'toast-monitor--visivel' : ''}`}>
                <toast.Icone size={18} color={toast.cor} />
                <span>{toast.mensagem}</span>
            </div>
        </div>
    );
}

export default Monitoramento;
