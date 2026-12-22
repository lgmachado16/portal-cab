const CONFIG_PLOT = { displayModeBar: false, responsive: true };
const STATUS_PREENCHIMENTO = ["Completo", "Incompleto", "Não iniciado"];
const STATUS_VALIDACAO = ["Validado", "Em validação", "Não validado"];
const COR_FILL = { Completo: "#2dd4bf", Incompleto: "#f59e0b", "Não iniciado": "#64748b" };
const COR_VALID = { Validado: "#38bdf8", "Em validação": "#a78bfa", "Não validado": "#475569" };
const RECORTE_STATUS = { Geral: "status_geral", "Ações": "status_acao", Meta: "status_meta" };
const RECORTE_PCT = { Geral: "perc_geral", "Ações": "perc_acao", Meta: "perc_meta" };
const SITUACOES_ANO = [
  { nome: "Já superada", cor: "#38bdf8" },
  { nome: "Ainda não", cor: "#475569" },
  { nome: "Sem informação", cor: "#9aa3b2" },
];

let painel = null;
let iniciado = false;
let abaAtual = "metas";
const estado = {
  grupo: "",
  ano: 2026,
  quadrimestre: 1,
  status: "",
  metaId: "",
};

function layoutBase() {
  return {
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { color: "#e8eaed", family: "Segoe UI, sans-serif", size: 12 },
    legend: { orientation: "h", yanchor: "top", y: -0.2, x: 0, bgcolor: "rgba(0,0,0,0)" },
    margin: { l: 48, r: 16, t: 36, b: 48 },
    xaxis: { gridcolor: "#2a3344", zeroline: false, linecolor: "#2a3344" },
    yaxis: { gridcolor: "#2a3344", zeroline: false, linecolor: "#2a3344" },
  };
}

function figuraVazia(texto) {
  const layout = layoutBase();
  layout.annotations = [{ text: texto, showarrow: false, xref: "paper", yref: "paper", x: 0.5, y: 0.5, font: { color: "#9aa3b2", size: 13 } }];
  layout.xaxis = { visible: false };
  layout.yaxis = { visible: false };
  return { data: [], layout };
}

function desenhar(id, figura) {
  if (typeof Plotly === "undefined" || !document.getElementById(id)) return;
  Plotly.react(id, figura.data, figura.layout, CONFIG_PLOT);
}

function fmtNumero(valor) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return "";
  const numero = Number(valor);
  if (Number.isInteger(numero)) return String(numero);
  return numero.toFixed(4).replace(/0+$/, "").replace(/\.$/, "").replace(".", ",");
}

function textoHtml(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtPct(quantidade, total) {
  const percentual = total === 0 ? 0 : (100 * quantidade) / total;
  return `${percentual.toFixed(1).replace(".", ",")}%`;
}

function pct(parte, total) {
  if (total <= 0) return "0%";
  return `${((100 * parte) / total).toFixed(1).replace(".", ",")}%`;
}

function mediaPct(valores) {
  if (!valores.length) return "0,0%";
  const media = valores.reduce((soma, valor) => soma + Number(valor || 0), 0) / valores.length;
  return `${(100 * media).toFixed(1).replace(".", ",")}%`;
}

function naturalCompare(esquerda, direita) {
  const partes = (valor) => String(valor).split(/(\d+)/).map((parte) => (/^\d+$/.test(parte) ? Number(parte) : parte));
  const a = partes(esquerda);
  const b = partes(direita);
  const limite = Math.max(a.length, b.length);
  for (let indice = 0; indice < limite; indice += 1) {
    if (a[indice] === undefined) return -1;
    if (b[indice] === undefined) return 1;
    if (a[indice] === b[indice]) continue;
    if (typeof a[indice] === "number" && typeof b[indice] === "number") return a[indice] - b[indice];
    return String(a[indice]) < String(b[indice]) ? -1 : 1;
  }
  return 0;
}

function preencherSelect(id, opcoes, valor) {
  const select = document.getElementById(id);
  select.innerHTML = "";
  opcoes.forEach((opcao) => {
    const item = document.createElement("option");
    item.value = opcao.value;
    item.textContent = opcao.label;
    select.appendChild(item);
  });
  select.value = valor;
}

function valoresSelect(id) {
  return [...document.getElementById(id).selectedOptions].map((opcao) => opcao.value).filter(Boolean);
}

function preencherMulti(id, valores, selecionados) {
  const select = document.getElementById(id);
  const atuais = new Set(selecionados || valoresSelect(id));
  select.innerHTML = "";
  valores.forEach((valor) => {
    const opcao = document.createElement("option");
    opcao.value = valor;
    opcao.textContent = valor;
    opcao.selected = atuais.has(valor);
    select.appendChild(opcao);
  });
}

function unicos(lista, chave) {
  return [...new Set(lista.map((item) => item[chave]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function metasDoGrupo() {
  return painel.metas
    .filter((meta) => !estado.grupo || meta.grupo === estado.grupo)
    .sort((a, b) => naturalCompare(a.id, b.id));
}

function resultadosDoGrupo(ano, quadrimestre) {
  const ids = new Set(metasDoGrupo().map((meta) => meta.id));
  return painel.resultados.filter((linha) => {
    if (!ids.has(linha.id)) return false;
    if (ano != null && linha.ano !== Number(ano)) return false;
    if (quadrimestre != null && linha.quadrimestre !== Number(quadrimestre)) return false;
    return true;
  });
}

function aplicarStatus(linhas) {
  if (!estado.status) return linhas;
  return linhas.filter((linha) => linha.faixa === estado.status);
}

function corFaixa(nome) {
  const faixa = painel.faixas.find((item) => item.nome === nome);
  return faixa ? faixa.cor : "#9aa3b2";
}

function contarFaixa(linhas, faixa) {
  return linhas.filter((linha) => linha.faixa === faixa).length;
}

function graficoRosca(linhas) {
  const labels = [];
  const values = [];
  const colors = [];
  painel.faixas.forEach((faixa) => {
    const quantidade = contarFaixa(linhas, faixa.nome);
    if (!quantidade) return;
    labels.push(faixa.nome);
    values.push(quantidade);
    colors.push(faixa.cor);
  });
  if (!values.length) return figuraVazia("Sem metas neste recorte");
  const layout = layoutBase();
  layout.title = { text: "Posição no quadrimestre", font: { size: 14 } };
  layout.showlegend = true;
  return {
    data: [{ type: "pie", labels, values, hole: 0.62, marker: { colors }, sort: false }],
    layout,
  };
}

function graficoPosicoes(linhasAno) {
  if (!linhasAno.length) return figuraVazia("Sem metas neste recorte");
  const eixo = painel.quadrimestres.map((quadrimestre) => `${quadrimestre}º`);
  const data = [];
  painel.faixas.forEach((faixa) => {
    const alturas = painel.quadrimestres.map((quadrimestre) => contarFaixa(
      linhasAno.filter((linha) => linha.quadrimestre === quadrimestre),
      faixa.nome,
    ));
    if (!alturas.some((altura) => altura)) return;
    data.push({ type: "bar", name: faixa.nome, x: eixo, y: alturas, marker: { color: faixa.cor } });
  });
  if (!data.length) return figuraVazia("Sem metas neste recorte");
  const layout = layoutBase();
  layout.barmode = "stack";
  layout.title = { text: "Metas por posição no ano", font: { size: 14 } };
  return { data, layout };
}

function grupoDaMeta(id) {
  const meta = painel.metas.find((item) => item.id === id);
  return meta && meta.grupo ? meta.grupo : "Sem grupo";
}

function graficoGrupos(linhas) {
  if (!linhas.length) return figuraVazia("Sem metas neste recorte");
  const nomes = [...new Set(linhas.map((linha) => grupoDaMeta(linha.id)))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const data = [];
  painel.faixas.forEach((faixa) => {
    const alturas = nomes.map((nome) => linhas.filter((linha) => grupoDaMeta(linha.id) === nome && linha.faixa === faixa.nome).length);
    if (!alturas.some((altura) => altura)) return;
    data.push({
      type: "bar",
      name: faixa.nome,
      x: nomes,
      y: alturas,
      marker: { color: faixa.cor },
      customdata: alturas,
      hovertemplate: "%{x}<br>%{fullData.name}: %{customdata} metas (%{y:.1f}%)<extra></extra>",
    });
  });
  if (!data.length) return figuraVazia("Sem metas neste recorte");
  const layout = layoutBase();
  layout.barmode = "stack";
  layout.barnorm = "percent";
  layout.xaxis.tickangle = -20;
  layout.yaxis.ticksuffix = "%";
  layout.yaxis.range = [0, 100];
  layout.margin = { l: 48, r: 16, t: 36, b: 96 };
  layout.title = { text: `Distribuição por ${painel.nivel.toLowerCase()} no quadrimestre`, font: { size: 14 } };
  return { data, layout };
}

function classeSuperacao(observado, metaAnual, tipo) {
  if (observado == null || metaAnual == null) return "Sem informação";
  if (tipo === "ENTREGA_DECRESCENTE" || tipo === "NIVEL_DECRESCENTE") {
    return observado <= metaAnual ? "Já superada" : "Ainda não";
  }
  if (tipo === "ENTREGA_CRESCENTE" || tipo === "NIVEL_CRESCENTE") {
    return observado >= metaAnual ? "Já superada" : "Ainda não";
  }
  return "Sem informação";
}

function resumoSuperadas(ids) {
  const ano = painel.ano_vigente;
  const porMeta = new Map(painel.metas.map((meta) => [meta.id, meta]));
  const contagem = new Map();
  ids.forEach((id) => {
    const meta = porMeta.get(id);
    if (!meta) return;
    const leituras = painel.resultados
      .filter((linha) => linha.id === id && linha.ano === ano && linha.observado != null)
      .sort((a, b) => b.quadrimestre - a.quadrimestre);
    const grupo = meta.grupo || "Sem grupo";
    if (!contagem.has(grupo)) {
      contagem.set(grupo, { "Já superada": 0, "Ainda não": 0, "Sem informação": 0 });
    }
    const situacao = classeSuperacao(
      leituras.length ? leituras[0].observado : null,
      meta.metas_anuais[String(ano)],
      meta.tipo,
    );
    contagem.get(grupo)[situacao] += 1;
  });
  return { ano, contagem };
}

function totaisSuperadas(contagem) {
  const totais = { "Já superada": 0, "Ainda não": 0, "Sem informação": 0 };
  contagem.forEach((item) => {
    SITUACOES_ANO.forEach((situacao) => {
      totais[situacao.nome] += item[situacao.nome];
    });
  });
  return totais;
}

function desenharKpisSuperadas(resumo) {
  const totais = totaisSuperadas(resumo.contagem);
  const total = SITUACOES_ANO.reduce((soma, situacao) => soma + totais[situacao.nome], 0);
  document.getElementById("titulo-superadas").textContent = `Metas já superadas em ${resumo.ano}`;
  document.getElementById("kpis-superadas").innerHTML = SITUACOES_ANO.map((situacao) => `
    <div class="kpi-card">
      <div class="kpi-label">${situacao.nome}</div>
      <div class="kpi-valor-linha">
        <span class="kpi-value" style="color:${situacao.cor}">${totais[situacao.nome]}</span>
        <span class="kpi-pct">${fmtPct(totais[situacao.nome], total)}</span>
      </div>
    </div>`).join("");
}

function graficoRoscaSuperadas(resumo) {
  const totais = totaisSuperadas(resumo.contagem);
  const labels = [];
  const values = [];
  const colors = [];
  SITUACOES_ANO.forEach((situacao) => {
    if (!totais[situacao.nome]) return;
    labels.push(situacao.nome);
    values.push(totais[situacao.nome]);
    colors.push(situacao.cor);
  });
  if (!values.length) return figuraVazia("Sem metas neste recorte");
  const layout = layoutBase();
  layout.title = { text: `Metas já superadas em ${resumo.ano}`, font: { size: 14 } };
  layout.showlegend = true;
  return {
    data: [{ type: "pie", labels, values, hole: 0.62, marker: { colors }, sort: false }],
    layout,
  };
}

function graficoSuperadas(resumo) {
  const grupos = [...resumo.contagem.keys()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (!grupos.length) return figuraVazia("Sem metas neste recorte");
  const data = SITUACOES_ANO.flatMap((situacao) => {
    const alturas = grupos.map((grupo) => resumo.contagem.get(grupo)[situacao.nome]);
    if (!alturas.some((altura) => altura)) return [];
    return [{
      type: "bar",
      name: situacao.nome,
      x: grupos,
      y: alturas,
      marker: { color: situacao.cor },
      hovertemplate: "%{x}<br>%{fullData.name}: %{y} metas<extra></extra>",
    }];
  });
  if (!data.length) return figuraVazia("Sem metas neste recorte");
  const layout = layoutBase();
  layout.barmode = "stack";
  layout.xaxis.tickangle = -20;
  layout.margin = { l: 48, r: 16, t: 36, b: 96 };
  layout.title = { text: `Por ${painel.nivel.toLowerCase()}`, font: { size: 14 } };
  return { data, layout };
}

function graficoAno(meta, linhas) {
  if (!meta || !linhas.length) return figuraVazia("Escolha uma meta");
  const ordenadas = [...linhas].sort((a, b) => a.quadrimestre - b.quadrimestre);
  const eixo = ordenadas.map((linha) => `${linha.quadrimestre}º`);
  const layout = layoutBase();
  layout.title = { text: `Evolução no ano ${estado.ano} · ${meta.unidade || ""}`, font: { size: 14 } };
  return {
    data: [
      {
        type: "scatter",
        name: "Projetado",
        x: eixo,
        y: ordenadas.map((linha) => linha.projetado),
        mode: "lines+markers",
        line: { color: "#9aa3b2", width: 2, dash: "dash" },
        marker: { color: "#9aa3b2", size: 7 },
        connectgaps: false,
      },
      {
        type: "scatter",
        name: "Observado",
        x: eixo,
        y: ordenadas.map((linha) => linha.observado),
        mode: "lines+markers",
        line: { color: "#e8eaed", width: 2.5 },
        marker: {
          color: ordenadas.map((linha) => corFaixa(linha.faixa)),
          size: 10,
          line: { color: "#1a2230", width: 1 },
        },
        connectgaps: false,
      },
    ],
    layout,
  };
}

function linhasTabela(recorte) {
  const porId = new Map(painel.metas.map((meta) => [meta.id, meta]));
  return recorte
    .map((linha) => ({ linha, meta: porId.get(linha.id) }))
    .filter((item) => item.meta)
    .sort((a, b) => naturalCompare(a.meta.id, b.meta.id))
    .map(({ linha, meta }) => {
      const registro = {
        Código: meta.id,
        Meta: meta.descricao,
        Quadriênio: fmtNumero(meta.quadrienio),
        Posição: linha.faixa,
        Projetado: fmtNumero(linha.projetado),
        Observado: fmtNumero(linha.observado),
        id: meta.id,
      };
      painel.anos.forEach((ano) => {
        registro[String(ano)] = fmtNumero(meta.metas_anuais[String(ano)]);
      });
      return registro;
    });
}

function desenharTabela(registros) {
  const colunas = ["Código", "Meta", "Quadriênio", ...painel.anos.map(String), "Posição", "Projetado", "Observado"];
  document.getElementById("tabela-cabeca").innerHTML = `<tr>${colunas.map((coluna) => `<th>${coluna}</th>`).join("")}</tr>`;
  document.getElementById("tabela-corpo").innerHTML = registros.map((registro) => {
    const classe = registro.id === estado.metaId ? "selecionada" : "";
    const celulas = colunas.map((coluna) => {
      const texto = textoHtml(registro[coluna] || "");
      const classeCelula = coluna === "Meta" ? "meta-texto" : "";
      return `<td class="${classeCelula}">${texto}</td>`;
    }).join("");
    return `<tr class="${classe}" data-id="${textoHtml(registro.id)}">${celulas}</tr>`;
  }).join("");
}

function itemResumo(rotulo, valor) {
  const texto = valor === null || valor === undefined || String(valor).trim() === "" ? "—" : textoHtml(valor);
  return `<div><div class="resumo-rotulo">${rotulo}</div><div class="resumo-valor">${texto}</div></div>`;
}

function desenharResumo(meta, linha) {
  const destino = document.getElementById("resumo-meta");
  if (!meta) {
    destino.innerHTML = `<p class="secao-lead">Escolha uma meta na tabela ou no seletor.</p>`;
    return;
  }
  const metaAno = fmtNumero(meta.metas_anuais[String(estado.ano)]);
  destino.innerHTML = `
    <div class="resumo-meta">
      <p class="resumo-descricao">${textoHtml(meta.descricao || "—")}</p>
      <div class="resumo-indicador">
        <div class="resumo-rotulo">Indicador de aferição</div>
        <div class="resumo-valor">${textoHtml(meta.indicador || "—")}</div>
      </div>
      <div class="resumo-destaque">
        <div class="resumo-rotulo">Meta projetada de ${estado.ano}</div>
        <div class="resumo-meta-ano">${metaAno || "—"}</div>
        <div class="resumo-unidade">${textoHtml(meta.unidade || "—")}</div>
      </div>
      <div class="resumo-grade">
        ${itemResumo("Secretaria", meta.secretaria)}
        ${itemResumo("Área", meta.area)}
        ${itemResumo(painel.nivel, meta.grupo)}
        ${itemResumo("Tipo", meta.tipo)}
        ${itemResumo("Meta do quadriênio", fmtNumero(meta.quadrienio))}
        ${itemResumo(`Projetado no ${estado.quadrimestre}º`, fmtNumero(linha && linha.projetado))}
        ${itemResumo(`Observado no ${estado.quadrimestre}º`, fmtNumero(linha && linha.observado))}
        ${itemResumo(`Posição no ${estado.quadrimestre}º`, linha && linha.faixa)}
      </div>
    </div>`;
}

function desenharKpis(linhas) {
  const total = linhas.length;
  const cartoes = painel.faixas.filter((faixa) => faixa.nome !== "aguardando");
  document.getElementById("kpis").innerHTML = cartoes.map((faixa) => {
    const quantidade = contarFaixa(linhas, faixa.nome);
    return `
      <div class="kpi-card">
        <div class="kpi-label">${faixa.nome}</div>
        <div class="kpi-valor-linha">
          <span class="kpi-value" style="color:${faixa.cor}">${quantidade}</span>
          <span class="kpi-pct">${fmtPct(quantidade, total)}</span>
        </div>
      </div>`;
  }).join("");
}

function atualizarFiltrosMetas() {
  const grupos = [...new Set(painel.metas.map((meta) => meta.grupo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  preencherSelect("grupo-metas", [{ value: "", label: "Todas" }, ...grupos.map((valor) => ({ value: valor, label: valor }))], estado.grupo);
  preencherSelect("ano", painel.anos.map((ano) => ({ value: String(ano), label: String(ano) })), String(estado.ano));
  preencherSelect(
    "quadrimestre",
    painel.quadrimestres.map((quadrimestre) => ({ value: String(quadrimestre), label: `${quadrimestre}º` })),
    String(estado.quadrimestre),
  );
  preencherSelect(
    "status",
    [{ value: "", label: "Todos" }, ...painel.faixas.map((faixa) => ({
      value: faixa.nome,
      label: faixa.nome.charAt(0).toUpperCase() + faixa.nome.slice(1),
    }))],
    estado.status,
  );
  const recorteQuadrimestre = aplicarStatus(resultadosDoGrupo(estado.ano, estado.quadrimestre));
  const idsRecorte = new Set(recorteQuadrimestre.map((linha) => linha.id));
  const visiveis = metasDoGrupo().filter((meta) => idsRecorte.has(meta.id));
  if (!visiveis.some((meta) => meta.id === estado.metaId)) estado.metaId = visiveis.length ? visiveis[0].id : "";
  preencherSelect(
    "meta-sel",
    visiveis.map((meta) => ({ value: meta.id, label: `${meta.id} — ${meta.descricao.slice(0, 80)}` })),
    estado.metaId,
  );
}

function renderMetas() {
  atualizarFiltrosMetas();
  const recorte = aplicarStatus(resultadosDoGrupo(estado.ano, estado.quadrimestre));
  const ids = new Set(recorte.map((linha) => linha.id));
  const anoTodo = resultadosDoGrupo(estado.ano, null).filter((linha) => ids.has(linha.id));
  const resumoAno = resumoSuperadas(ids);
  desenharKpisSuperadas(resumoAno);
  desenhar("grafico-rosca-superadas", graficoRoscaSuperadas(resumoAno));
  desenhar("grafico-superadas", graficoSuperadas(resumoAno));
  desenharKpis(recorte);
  desenhar("grafico-rosca", graficoRosca(recorte));
  desenhar("grafico-posicoes", graficoPosicoes(anoTodo));
  desenhar("grafico-grupos", graficoGrupos(recorte));
  desenharTabela(linhasTabela(recorte));
  document.getElementById("contagem-lista").textContent = `${recorte.length} metas neste recorte`;
  const meta = ids.has(estado.metaId) ? painel.metas.find((item) => item.id === estado.metaId) || null : null;
  const doAno = painel.resultados.filter((linha) => linha.id === estado.metaId && linha.ano === Number(estado.ano));
  const doQuadrimestre = doAno.find((linha) => linha.quadrimestre === Number(estado.quadrimestre)) || null;
  desenharResumo(meta, doQuadrimestre);
  desenhar("grafico-ano", graficoAno(meta, doAno));
}

function exportarMetas() {
  const registros = linhasTabela(aplicarStatus(resultadosDoGrupo(estado.ano, estado.quadrimestre))).map((registro) => {
    const linha = { ...registro };
    delete linha.id;
    return linha;
  });
  const planilha = XLSX.utils.json_to_sheet(registros);
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, planilha, "Metas");
  XLSX.writeFile(livro, `metas-${painel.perfil.toLowerCase()}.xlsx`);
}

function filtrarRdqa(lista, filtros) {
  return lista.filter((item) => {
    if (filtros.grupos.length && !filtros.grupos.includes(item.grupo)) return false;
    if (filtros.responsaveis.length && !filtros.responsaveis.includes(item.responsavel)) return false;
    if (filtros.status.length && !filtros.status.includes(item.status_acao)) return false;
    return true;
  });
}

function contarStatus(lista, chave, ordem) {
  const mapa = Object.fromEntries(ordem.map((nome) => [nome, 0]));
  lista.forEach((item) => {
    if (mapa[item[chave]] !== undefined) mapa[item[chave]] += 1;
  });
  return mapa;
}

function kpiCard(rotulo, valor, sub, tom) {
  return `<div class="kpi-card"><div class="kpi-label">${textoHtml(rotulo)}</div><div class="kpi-value ${tom}">${textoHtml(valor)}</div><div class="kpi-sub">${textoHtml(sub)}</div></div>`;
}

function figDonut(contagens) {
  const total = STATUS_PREENCHIMENTO.reduce((soma, nome) => soma + contagens[nome], 0);
  if (!total) return figuraVazia("Sem dados para o recorte");
  const layout = layoutBase();
  layout.title = { text: "Distribuição do status", font: { size: 13, color: "#9aa3b2" } };
  return {
    data: [{
      type: "pie",
      labels: STATUS_PREENCHIMENTO,
      values: STATUS_PREENCHIMENTO.map((nome) => contagens[nome]),
      hole: 0.62,
      marker: { colors: STATUS_PREENCHIMENTO.map((nome) => COR_FILL[nome]), line: { color: "#1a2230", width: 2 } },
      textinfo: "percent",
      hovertemplate: "%{label}: %{value} (%{percent})<extra></extra>",
    }],
    layout,
  };
}

function figSerie(historico, campo) {
  if (!historico.length) return figuraVazia("Sem dados para o recorte");
  const grupos = {};
  historico.forEach((item) => {
    if (!item.t) return;
    const chave = `${item.t}||${item[campo]}`;
    grupos[chave] = (grupos[chave] || 0) + 1;
  });
  const layout = layoutBase();
  layout.title = { text: "Evolução por extração", font: { size: 13, color: "#9aa3b2" } };
  layout.yaxis.title = { text: "Metas" };
  layout.xaxis.title = { text: "Extração" };
  const data = STATUS_PREENCHIMENTO.map((status) => {
    const pontos = Object.entries(grupos)
      .filter(([chave]) => chave.endsWith(`||${status}`))
      .map(([chave, n]) => ({ t: chave.split("||")[0], n }))
      .sort((a, b) => a.t.localeCompare(b.t));
    return {
      type: "scatter",
      mode: "lines+markers",
      name: status,
      x: pontos.map((ponto) => ponto.t),
      y: pontos.map((ponto) => ponto.n),
      line: { color: COR_FILL[status], width: 2 },
      marker: { size: 6 },
      hovertemplate: `%{x}<br>${status}: %{y}<extra></extra>`,
    };
  });
  return { data, layout };
}

function figStackGrupo(lista, campo) {
  if (!lista.length) return figuraVazia("Sem dados para o recorte");
  const grupos = unicos(lista, "grupo");
  const layout = layoutBase();
  layout.barmode = "stack";
  layout.xaxis.tickangle = -20;
  layout.margin = { l: 48, r: 16, t: 36, b: 96 };
  layout.title = { text: `Status por ${painel.nivel.toLowerCase()}`, font: { size: 13, color: "#9aa3b2" } };
  layout.yaxis.tickformat = ".0%";
  layout.yaxis.title = { text: "Participação" };
  const data = STATUS_PREENCHIMENTO.map((status) => ({
    type: "bar",
    name: status,
    x: grupos,
    y: grupos.map((grupo) => {
      const doGrupo = lista.filter((item) => item.grupo === grupo);
      const n = doGrupo.filter((item) => item[campo] === status).length;
      return doGrupo.length ? n / doGrupo.length : 0;
    }),
    marker: { color: COR_FILL[status] },
    hovertemplate: `%{x}<br>${status}: %{y:.1%}<extra></extra>`,
  }));
  return { data, layout };
}

function figMeanGrupo(lista, campo) {
  if (!lista.length) return figuraVazia("Sem dados para o recorte");
  const medias = unicos(lista, "grupo").map((grupo) => {
    const valores = lista.filter((item) => item.grupo === grupo).map((item) => Number(item[campo] || 0));
    const media = valores.reduce((soma, valor) => soma + valor, 0) / valores.length;
    return { grupo, media };
  }).sort((a, b) => b.media - a.media);
  const layout = layoutBase();
  layout.xaxis.tickangle = -20;
  layout.margin = { l: 48, r: 16, t: 36, b: 96 };
  layout.title = { text: `Média de preenchimento por ${painel.nivel.toLowerCase()}`, font: { size: 13, color: "#9aa3b2" } };
  layout.yaxis.tickformat = ".0%";
  layout.yaxis.title = { text: "Preenchimento médio" };
  return {
    data: [{
      type: "bar",
      x: medias.map((item) => item.grupo),
      y: medias.map((item) => item.media),
      marker: { color: "#38bdf8" },
      hovertemplate: "%{x}<br>Média: %{y:.1%}<extra></extra>",
    }],
    layout,
  };
}

function figCarga(completas) {
  if (!completas.length) return figuraVazia("Nenhuma meta completa no recorte");
  const responsaveis = unicos(completas, "responsavel").sort((a, b) => {
    const na = completas.filter((item) => item.responsavel === a).length;
    const nb = completas.filter((item) => item.responsavel === b).length;
    return na - nb;
  });
  const layout = layoutBase();
  layout.barmode = "stack";
  layout.title = { text: "Carga de qualificação por responsável — metas completas", font: { size: 13, color: "#9aa3b2" } };
  layout.xaxis.title = { text: "Metas completas" };
  layout.margin.l = 90;
  const data = STATUS_VALIDACAO.map((status) => ({
    type: "bar",
    orientation: "h",
    name: status,
    y: responsaveis,
    x: responsaveis.map((nome) => completas.filter((item) => item.responsavel === nome && item.validacao === status).length),
    marker: { color: COR_VALID[status] },
    customdata: responsaveis.map((nome) => completas.filter((item) => item.responsavel === nome).length),
    hovertemplate: `%{y}<br>${status}: %{x} de %{customdata}<extra></extra>`,
  }));
  return { data, layout };
}

function classeStatus(status) {
  if (status === "Completo") return "completo";
  if (status === "Incompleto") return "incompleto";
  return "";
}

function classeValidacao(status) {
  if (status === "Validado") return "validado";
  if (status === "Em validação") return "em-validacao";
  return "";
}

function renderRdqa() {
  if (!painel) return;
  const recorte = document.getElementById("filtro-recorte").value || "Geral";
  const campoStatus = RECORTE_STATUS[recorte] || "status_geral";
  const campoPct = RECORTE_PCT[recorte] || "perc_geral";
  const filtros = {
    grupos: valoresSelect("grupo-rdqa"),
    status: valoresSelect("filtro-status-rdqa"),
    responsaveis: valoresSelect("filtro-responsavel"),
  };
  const snap = filtrarRdqa(painel.snapshot, filtros);
  const hist = filtrarRdqa(painel.historico, filtros);
  const total = snap.length;
  const fill = contarStatus(snap, campoStatus, STATUS_PREENCHIMENTO);
  const valid = contarStatus(snap, "validacao", STATUS_VALIDACAO);
  const completas = snap.filter((item) => item.status_geral === "Completo");
  const compValid = contarStatus(completas, "validacao", STATUS_VALIDACAO);

  document.getElementById("subtitulo-rdqa").textContent =
    `Mesmo recorte de ${painel.metas.length} metas · última extração ${painel.dt_extracao} · ${total} meta(s) neste filtro`;

  document.getElementById("kpis-preenchimento").innerHTML = [
    kpiCard("Completo", String(fill.Completo), pct(fill.Completo, total), "kpi-completo"),
    kpiCard("Incompleto", String(fill.Incompleto), pct(fill.Incompleto, total), "kpi-incompleto"),
    kpiCard("Não iniciado", String(fill["Não iniciado"]), pct(fill["Não iniciado"], total), "kpi-nao-iniciado"),
    kpiCard("Ações", mediaPct(snap.map((item) => item.perc_acao)), "média de preenchimento", "kpi-neutral"),
    kpiCard("Justificativa", mediaPct(snap.map((item) => item.perc_just)), "média de preenchimento", "kpi-neutral"),
    kpiCard("Meta", mediaPct(snap.map((item) => item.perc_meta)), "média de preenchimento", "kpi-neutral"),
  ].join("");

  document.getElementById("kpis-validacao").innerHTML = [
    kpiCard("Validado", String(valid.Validado), pct(valid.Validado, total), "kpi-validado"),
    kpiCard("Em validação", String(valid["Em validação"]), pct(valid["Em validação"], total), "kpi-em-validacao"),
    kpiCard("Não validado", String(valid["Não validado"]), pct(valid["Não validado"], total), "kpi-nao-validado"),
  ].join("");

  document.getElementById("kpis-completas").innerHTML = [
    kpiCard("Completas validadas", pct(compValid.Validado, completas.length), `${compValid.Validado} de ${completas.length} metas completas`, "kpi-validado"),
    kpiCard("Completas em validação", pct(compValid["Em validação"], completas.length), `${compValid["Em validação"]} de ${completas.length} metas completas`, "kpi-em-validacao"),
    kpiCard("Completas não validadas", pct(compValid["Não validado"], completas.length), `${compValid["Não validado"]} de ${completas.length} metas completas`, "kpi-nao-validado"),
    kpiCard("Metas completas no recorte", String(completas.length), "universo usado nos percentuais ao lado", "kpi-completo"),
  ].join("");

  desenhar("fig-donut", figDonut(fill));
  desenhar("fig-serie", figSerie(hist, campoStatus));
  desenhar("fig-stack-grupo", figStackGrupo(snap, campoStatus));
  desenhar("fig-mean-grupo", figMeanGrupo(snap, campoPct));
  desenhar("fig-carga", figCarga(completas));
  ligarCliqueGrupo();

  const linhas = [...snap].sort((a, b) => naturalCompare(a.id, b.id));
  document.getElementById("tabela-rdqa").innerHTML = linhas.map((item) => {
    const percentual = `${(100 * Number(item[campoPct] || 0)).toFixed(1).replace(".", ",")}%`;
    return `<tr>
      <td>${textoHtml(item.id)}</td>
      <td>${textoHtml(item.secretaria)}</td>
      <td>${textoHtml(item.area)}</td>
      <td>${textoHtml(item.grupo)}</td>
      <td class="${classeStatus(item[campoStatus])}">${textoHtml(item[campoStatus])}</td>
      <td>${percentual}</td>
      <td class="${classeValidacao(item.validacao)}">${textoHtml(item.validacao)}</td>
      <td>${textoHtml(item.responsavel)}</td>
    </tr>`;
  }).join("");
}

function exportarRdqa() {
  if (!painel || typeof XLSX === "undefined") return;
  const recorte = document.getElementById("filtro-recorte").value || "Geral";
  const campoStatus = RECORTE_STATUS[recorte] || "status_geral";
  const campoPct = RECORTE_PCT[recorte] || "perc_geral";
  const filtros = {
    grupos: valoresSelect("grupo-rdqa"),
    status: valoresSelect("filtro-status-rdqa"),
    responsaveis: valoresSelect("filtro-responsavel"),
  };
  const linhas = filtrarRdqa(painel.snapshot, filtros)
    .sort((a, b) => naturalCompare(a.id, b.id))
    .map((item) => ({
      Meta: item.id,
      Secretaria: item.secretaria,
      Área: item.area,
      [painel.nivel]: item.grupo,
      Status: item[campoStatus],
      "%": `${(100 * Number(item[campoPct] || 0)).toFixed(1).replace(".", ",")}%`,
      Validação: item.validacao,
      "Responsável ASPLAN": item.responsavel,
    }));
  if (!linhas.length) return;
  const planilha = XLSX.utils.json_to_sheet(linhas);
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, planilha, "Fila");
  XLSX.writeFile(livro, `fila-operacional-${painel.perfil.toLowerCase()}.xlsx`);
}

function limparRdqa() {
  ["grupo-rdqa", "filtro-status-rdqa", "filtro-responsavel"].forEach((id) => {
    [...document.getElementById(id).options].forEach((opcao) => {
      opcao.selected = false;
    });
  });
  document.getElementById("filtro-recorte").value = "Geral";
  renderRdqa();
}

function ligarCliqueGrupo() {
  const grafico = document.getElementById("fig-stack-grupo");
  if (!grafico || grafico.dataset.ligado === "1") return;
  grafico.dataset.ligado = "1";
  grafico.on("plotly_click", (evento) => {
    const grupo = evento.points && evento.points[0] && evento.points[0].x;
    if (!grupo) return;
    [...document.getElementById("grupo-rdqa").options].forEach((opcao) => {
      opcao.selected = opcao.value === grupo;
    });
    renderRdqa();
  });
}

function redimensionar() {
  if (typeof Plotly === "undefined") return;
  const ids = abaAtual === "rdqa"
    ? ["fig-donut", "fig-serie", "fig-stack-grupo", "fig-mean-grupo", "fig-carga"]
    : ["grafico-rosca", "grafico-posicoes", "grafico-grupos", "grafico-rosca-superadas", "grafico-superadas", "grafico-ano"];
  ids.forEach((id) => {
    const elemento = document.getElementById(id);
    if (elemento) Plotly.Plots.resize(elemento);
  });
}

function mostrarAba(aba) {
  abaAtual = aba;
  document.getElementById("aba-metas").hidden = aba !== "metas";
  document.getElementById("aba-rdqa").hidden = aba !== "rdqa";
  document.querySelectorAll(".aba").forEach((botao) => {
    botao.classList.toggle("ativa", botao.dataset.aba === aba);
  });
  if (aba === "metas") renderMetas();
  else renderRdqa();
  setTimeout(redimensionar, 40);
}

function render() {
  renderMetas();
  renderRdqa();
}

function aoMudar(id, acao) {
  const elemento = document.getElementById(id);
  if (elemento) elemento.addEventListener("change", acao);
}

function ligarEventos() {
  document.querySelectorAll(".aba").forEach((botao) => {
    botao.addEventListener("click", () => mostrarAba(botao.dataset.aba));
  });
  aoMudar("grupo-metas", (evento) => {
    estado.grupo = evento.target.value;
    renderMetas();
  });
  aoMudar("ano", (evento) => {
    estado.ano = Number(evento.target.value);
    renderMetas();
  });
  aoMudar("quadrimestre", (evento) => {
    estado.quadrimestre = Number(evento.target.value);
    renderMetas();
  });
  aoMudar("status", (evento) => {
    estado.status = evento.target.value;
    renderMetas();
  });
  aoMudar("meta-sel", (evento) => {
    estado.metaId = evento.target.value;
    renderMetas();
  });
  const corpo = document.getElementById("tabela-corpo");
  if (corpo) {
    corpo.addEventListener("click", (evento) => {
      const linha = evento.target.closest("tr");
      if (!linha) return;
      estado.metaId = linha.dataset.id;
      renderMetas();
    });
  }
  ["grupo-rdqa", "filtro-recorte", "filtro-status-rdqa", "filtro-responsavel"].forEach((id) => {
    document.getElementById(id).addEventListener("change", renderRdqa);
  });
  document.getElementById("btn-exportar").addEventListener("click", exportarMetas);
  document.getElementById("btn-download-tabela").addEventListener("click", exportarRdqa);
  document.getElementById("btn-limpar-rdqa").addEventListener("click", limparRdqa);
  document.getElementById("btn-refresh").addEventListener("click", () => carregar(true));
  document.getElementById("logo").addEventListener("error", (evento) => {
    evento.target.hidden = true;
  });
}

async function carregar(forcar) {
  const aviso = document.getElementById("aviso");
  try {
    const endereco = `dados/painel.json?v=20261222b${forcar ? `&t=${Date.now()}` : ""}`;
    const resposta = await fetch(endereco);
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    painel = await resposta.json();
    if (!iniciado) {
      estado.ano = painel.ano_vigente;
      estado.quadrimestre = painel.quadrimestre_vigente;
      iniciado = true;
    }
    document.title = painel.titulo;
    document.getElementById("titulo").textContent = painel.titulo;
    document.getElementById("rotulo-grupo").textContent = painel.nivel;
    document.getElementById("rotulo-grupo-rdqa").textContent = painel.nivel;
    document.getElementById("titulo-agregacao").textContent = painel.agregacao;
    document.getElementById("coluna-grupo").textContent = painel.nivel;
    document.getElementById("lead-metas").textContent = `Recorte da ${painel.perfil}. Os filtros valem para os gráficos, a lista e o detalhe da meta.`;
    document.getElementById("subtitulo").textContent =
      `${painel.perfil} · ${painel.metas.length} metas no recorte · ${painel.fonte}`
      + (painel.hierarquia ? ` · hierarquia ${painel.hierarquia}` : "")
      + ` · vigente ${painel.ano_vigente} / ${painel.quadrimestre_vigente}º quadrimestre`;
    preencherMulti("grupo-rdqa", unicos(painel.snapshot, "grupo"), []);
    preencherMulti("filtro-status-rdqa", STATUS_PREENCHIMENTO, []);
    const responsaveis = unicos(painel.snapshot, "responsavel").sort((a, b) => {
      if (a === "Sem responsável") return 1;
      if (b === "Sem responsável") return -1;
      return a.localeCompare(b, "pt-BR");
    });
    preencherMulti("filtro-responsavel", responsaveis, []);
    aviso.hidden = true;
    try {
      render();
    } catch (erroDesenho) {
      aviso.hidden = false;
      aviso.textContent = "Os dados foram lidos, mas a página não conseguiu montar os gráficos. Atualize com Ctrl+F5.";
    }
    if (typeof Plotly === "undefined") {
      aviso.hidden = false;
      aviso.textContent = "Os dados foram lidos, mas a biblioteca dos gráficos não carregou. Atualize com Ctrl+F5.";
    }
  } catch (erro) {
    aviso.hidden = false;
    aviso.textContent = "Não foi possível ler dados/painel.json. Rode exportar-site.bat.";
    document.getElementById("subtitulo").textContent = "Aguardando a exportação";
  }
}

ligarEventos();
carregar(false);
