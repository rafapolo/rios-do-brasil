  /* ---------- tour ----------
     Um passeio de ~2 minutos por fatos conferidos no banco (design/tour.json, com as notas de
     verificação em design/tour.md). Mora dentro da IIFE porque ele dirige a página pelos mesmos
     pontos de entrada do leitor: aplicaModo, os interruptores de camada, define3D, realcar e a
     câmera da biblioteca. Esc e "✕ esc" param e devolvem tudo como estava; ?tour=1 abre um
     convite (o navegador só libera o som depois de um gesto); ?tour=en faz o mesmo com a legenda
     em inglês (kicker_en, frase_en e fonte_en do roteiro); ?rapido=N acelera o relógio do
     tour N vezes (para a suíte). O som é o SomRio (som_tour.js), que segue a câmera.
     O tempo de cada cena sai do tamanho da frase na língua da legenda (durDe; `duracao_ms` no roteiro
     fixa à mão, `extra_ms` soma). → e ← pulam de cena, espaço (ou ❚❚) pausa: o relógio da cena para
     junto com a câmera. Acima do título, o selo diz o modo e as camadas que a cena usa. */
  const TOUR = (() => {
    const $ = id => document.getElementById(id);
    const ROTEIRO = JSON.parse($('roteiro').textContent);
    const CAMADAS = { fluxo: 'btFluxo', estacoes: 'btEst', reservatorios: 'btRes', satelite: 'btSat', etes: 'btEtes' };
    const q0 = new URLSearchParams(BUSCA0);
    const RAPIDO = Math.min(60, Math.max(1, parseFloat(q0.get('rapido')) || 1));
    /* a língua da legenda vale para a visita inteira: o ?tour=en sai do endereço, mas o botão Tour
       aberto depois segue em inglês */
    const EN = q0.get('tour') === 'en';
    const txt = (c, k) => (EN && c[k + '_en']) || c[k] || '';
    const som = window.SomRio || null;
    const lim = (v, a, b) => Math.max(a, Math.min(b, v));

    let ativo = false, TOTAL = 120000, raf = 0, salvo = null, cenaAtual = 0;
    /* o relógio da cena: ms desde que ela começou, sem contar as pausas. `vez` muda a cada cena
       (pular para a mesma cena conta como outra vez), para o que a cena agendou saber que ela acabou */
    /* `alvo`: a cena para onde o leitor pulou (-1 = nenhum pulo); toques seguidos se somam */
    let DURS = [], antes = 0, inicioCena = 0, pausaTotal = 0, pausaEm = 0, pausado = false, alvo = -1, vez = 0;
    let derivaAlvo = null;
    const relogio = () => ((pausado ? pausaEm : performance.now()) - inicioCena - pausaTotal);
    /* ~18 caracteres por segundo de leitura, mais 1,5 s para o olho achar a frase */
    const leitura = c => 1500 + txt(c, 'frase').length * 55;
    const durDe = c => (c.duracao_ms || (passosDe(c).some(p => p.frase)
      ? (c.painel_inicio_ms || 0) + passosDe(c).reduce((s, p) => s + Math.max(2600, leitura(p) - 400), 0)
      : lim(leitura(c), 7000, 16000))) + (c.extra_ms || 0);
    /* até o relógio da cena chegar a `ms`, ou alguém pular de cena */
    async function ate(ms) {
      const v = vez;
      while (ativo && v === vez && alvo < 0 && (pausado || relogio() < ms)) await espera(Math.min(100, Math.max(16, ms - relogio())));
    }
    let PAD = { top: 0, bottom: 0, left: 0, right: 0 }, quemChamou = null;
    const pendentes = new Set();
    class Parado extends Error {}

    /* espera que o "parar" interrompe na hora */
    const espera = ms => new Promise((ok, falha) => {
      const p = { falha };
      p.id = setTimeout(() => { pendentes.delete(p); ok(); }, Math.max(0, ms));
      pendentes.add(p);
    });

    /* ---- o rio de uma cena ----
       O nome casa EXATO (sem acento) com o índice da busca. Há dezenas de "Rio Formoso" e
       "Rio Preto" no país; vale o que fica a menos de 1,5° do centro da cena e, entre esses, o
       de maior vazão. Em cena larga (zoom < 5) não há essa restrição. */
    function acharRio(nome, centro, zoom) {
      const ix = montaBusca();
      const alts = nome.split(/\s+ou\s+/).map(s => s.trim());
      const cx = projX(centro[0]), cy = merc(centro[1]);
      const margem = Math.abs(projX(centro[0] + 1.5) - cx), margemY = Math.abs(merc(centro[1] + 1.5) - cy);
      let melhor = null;
      const veja = (k, alt) => {
        for (let j = ix.nomeIni[k]; j < ix.nomeIni[k + 1]; j++) {
          const i = ix.repr[ix.nomeLista[j]];
          let minx = 1, miny = 1, maxx = 0, maxy = 0;
          for (const t of trechosDoRio(i)) {
            const b = t * 4;
            if (bbox[b] < minx) minx = bbox[b]; if (bbox[b + 1] < miny) miny = bbox[b + 1];
            if (bbox[b + 2] > maxx) maxx = bbox[b + 2]; if (bbox[b + 3] > maxy) maxy = bbox[b + 3];
          }
          const dx = Math.max(minx - cx, 0, cx - maxx), dy = Math.max(miny - cy, 0, cy - maxy);
          const perto = zoom < 5 || (dx < margem && dy < margemY);
          const d = Math.hypot(dx / margem, dy / margemY);
          // em cena de perto vale o curso mais longo (o Paranapanema vem em três pedaços, o maior é o do meio);
          // em cena larga, o de maior vazão
          let km = 0;
          if (comps) for (const t of trechosDoRio(i)) km += comps[t];
          const c = { i, q: q[i], perto, d, alt, peso: zoom < 5 || !comps ? q[i] : km };
          if (!melhor || (c.perto && !melhor.perto) ||
              (c.perto === melhor.perto && (c.perto ? c.peso > melhor.peso : c.d < melhor.d))) melhor = c;
        }
      };
      for (const alt of alts) {
        const chave = semAcento(alt);
        for (let k = 0; k < ix.chaves.length; k++) if (ix.chaves[k] === chave) veja(k, alt);
      }
      return melhor && { i: melhor.i, nome: D.nomes[nomeIdx[melhor.i]], uf: ufDoRio(melhor.i), q: melhor.q };
    }

    /* o que o realce acende: um rio (o curso inteiro) ou, em "Sobradinho", o reservatório */
    function realcaDe(nome, centro, zoom) {
      const res = RES.find(u => u.nome && semAcento(u.nome) === semAcento(nome));
      if (res) return { alvo: { u: res }, vazao: res.turb || 0, nome: res.nome };
      const r = acharRio(nome, centro, zoom);
      if (!r) return null;
      return { alvo: { i: r.i }, vazao: r.q, nome: r.nome, uf: r.uf };
    }
    const vazaoNorm = v => lim((Math.log10(Math.max(v, 0.01)) + 0.5) / 5.8, 0, 1);

    /* ---- a janela do mapa: o que as faixas deixam livre ----
       No desktop são as faixas de cinema (a legenda mora na de baixo); no celular, uma faixa fina
       em cima e a legenda embaixo. O padding da biblioteca tira a câmera de baixo delas, para o
       assunto da cena ficar no meio do que se vê. */
    function medeJanela() {
      const cap = $('tour-cap'), kick = $('tour-kicker'), lin = $('tour-line'), fon = $('tour-fonte');
      let alto = 0;
      $('tour-baixo').style.minHeight = '';
      cap.style.visibility = 'hidden';
      for (const c of ROTEIRO) for (const l of [c, ...passosDe(c).filter(p => p.frase).map(p => ({ ...c, ...p }))]) {
        $('tour-selo').textContent = seloDe(l);
        kick.textContent = txt(l, 'kicker'); lin.textContent = txt(l, 'frase'); fon.textContent = txt(l, 'fonte');
        alto = Math.max(alto, $('tour-baixo').offsetHeight);
      }
      cap.style.visibility = '';
      // a faixa fica na altura da maior legenda: não pula de uma cena para a outra
      $('tour-baixo').style.minHeight = alto + 'px';
      kick.textContent = lin.textContent = fon.textContent = $('tour-selo').textContent = '';
      PAD = { top: $('tour-topo').offsetHeight, bottom: Math.max(alto, $('tour-baixo').offsetHeight), left: 0, right: 0 };
      document.documentElement.style.setProperty('--tour-baixo', PAD.bottom + 'px');
      return PAD;
    }
    /* os zooms do roteiro foram enquadrados num desktop de 1280 × 800 (janela livre de 1280 × 544);
       em tela menor o mesmo zoom cortaria o assunto, então desconta o que falta */
    const dzTela = () => {
      const vis = Math.max(200, H - PAD.top - PAD.bottom);
      return lim(Math.log2(Math.min(W / 1280, vis / 544)), -1.7, 0.7);
    };

    /* ---- câmera ---- */
    const camDe = c => ({ center: c.camera.centro, zoom: c.camera.zoom + dzTela(), pitch: c.camera.pitch,
                          bearing: c.camera.bearing, padding: PAD });
    /* ---- voo pelo rio ----
       `caminho: { rios: [[nome, centro], ...], inicio: [lon, lat], ms, zoom, pitch }`: a câmera desce os
       rios na ordem, pelo traçado da BHO. Os trechos de cada rio vão rio abaixo pela área de drenagem
       (que só cresce para jusante), a partir do trecho mais perto de `inicio` (ou do fim do rio anterior);
       os centros viram uma linha alisada, percorrida no relógio da cena (a pausa a congela). */
    function trajeto(c) {
      if (c._traj !== undefined) return c._traj;
      const pts = [];
      let ref = c.caminho.inicio;
      for (const [nome, centro] of c.caminho.rios) {
        const r = acharRio(nome, centro, 4);
        if (!r) continue;
        const ts = [...trechosDoRio(r.i)], rx = projX(ref[0]), ry = merc(ref[1]);
        const meio = t => [(bbox[t * 4] + bbox[t * 4 + 2]) / 2, (bbox[t * 4 + 1] + bbox[t * 4 + 3]) / 2];
        let t0 = -1, d0 = Infinity;
        for (const t of ts) { const [x, y] = meio(t), d = Math.hypot(x - rx, y - ry); if (d < d0) { d0 = d; t0 = t; } }
        const a0 = areas[t0];
        for (const t of ts.filter(t => areas[t] >= a0).sort((a, b) => areas[a] - areas[b])) pts.push(meio(t));
        const u = pts[pts.length - 1];
        ref = [u[0] * 360 - 180, latDeY(u[1])];
      }
      if (pts.length < 2) return (c._traj = null);
      // reamostra por comprimento e alisa: os centros de trecho ziguezagueiam entre margens e braços
      const acc = [0];
      for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const L = acc[acc.length - 1], K = 240, cru = [];
      for (let k = 0, j = 0; k <= K; k++) {
        const d = L * k / K;
        while (j < acc.length - 2 && acc[j + 1] < d) j++;
        const f = (d - acc[j]) / ((acc[j + 1] - acc[j]) || 1);
        cru.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f]);
      }
      const R = 10, liso = cru.map((_, k) => {
        let x = 0, y = 0, n = 0;
        for (let m = Math.max(0, k - R); m <= Math.min(K, k + R); m++) { x += cru[m][0]; y += cru[m][1]; n++; }
        return [x / n, y / n];
      });
      return (c._traj = liso);
    }
    const noTrajeto = (T, s) => {
      const f = lim(s, 0, 1) * (T.length - 1), k = Math.min(T.length - 2, Math.floor(f)), r = f - k;
      return [T[k][0] + (T[k + 1][0] - T[k][0]) * r, T[k][1] + (T[k + 1][1] - T[k][1]) * r];
    };
    const suave = (a, b, x) => { const u = lim((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
    function vooCaminho(c, i, dur) {
      const T = trajeto(c), fim = camDe(c);
      fim.zoom = lim(fim.zoom, map.getMinZoom(), map.getMaxZoom());
      derivaAlvo = null;
      if (!T || semMovimento.matches) { map.jumpTo(fim); return; }
      const v = vez, ida = (c.caminho.ms || 9000) / RAPIDO;
      const z0 = map.getZoom(), p0 = map.getPitch(), b0 = map.getBearing();
      const zm = c.caminho.zoom + dzTela(), pm = c.caminho.pitch ?? 45;
      const fx = projX(fim.center[0]), fy = merc(fim.center[1]);
      let rumo = b0, satPosto = false;
      const quadro = () => {
        if (!ativo || v !== vez || alvo >= 0) return;
        const u = lim(relogio() / ida, 0, 1);
        if (!pausado) {
          const s = suave(0, 1, u), [x, y] = noTrajeto(T, s), [xa, ya] = noTrajeto(T, s + 0.05);
          // olha rio abaixo: o rumo segue a direção do trajeto, devagar
          const alvoRumo = Math.atan2(xa - x, -(ya - y)) * 180 / Math.PI;
          rumo += ((((alvoRumo - rumo) % 360) + 540) % 360 - 180) * 0.04;
          const w = suave(0.82, 1, u);    // no fim, entrega à câmera da cena
          if (u > 0.7 && !satPosto && (c.camadas || []).includes('satelite')) { satPosto = true; defineCamada(CAMADAS.satelite, true); }
          const cx = x + (fx - x) * w, cy = y + (fy - y) * w;
          const b = rumo + ((((fim.bearing - rumo) % 360) + 540) % 360 - 180) * w;
          const z = (1 - u) * (1 - u) * z0 + 2 * u * (1 - u) * zm + u * u * fim.zoom;
          const pt = (p0 + (pm - p0) * suave(0, 0.15, u)) * (1 - w) + fim.pitch * w;
          map.jumpTo({ center: [cx * 360 - 180, latDeY(cy)], zoom: z, bearing: b, pitch: pt, padding: PAD });
        }
        if (u < 1) { requestAnimationFrame(quadro); return; }
        // chegou: a mesma deriva lenta das outras cenas, até o fim
        derivaAlvo = { bearing: fim.bearing + 8, zoom: fim.zoom + 0.14, center: fim.center, pitch: fim.pitch };
        map.easeTo({ ...derivaAlvo, duration: Math.max(0, dur - relogio()), easing: t => t, essential: true, padding: PAD });
      };
      requestAnimationFrame(quadro);
    }

    function voo(c, i, dur) {
      if (c.caminho) { vooCaminho(c, i, dur); return; }
      const alvo = camDe(c);
      alvo.zoom = lim(alvo.zoom, map.getMinZoom(), map.getMaxZoom());
      if (semMovimento.matches) { map.jumpTo(alvo); return; }
      const subida = Math.min(4200 / RAPIDO, dur * 0.45);
      map.flyTo({ ...alvo, duration: subida, essential: true, curve: 1.25 });
      // chegou: devagar, o rumo gira um pouco e a câmera chega mais perto, até o fim da cena
      const resto = dur - subida;
      const deriva = (i % 2 ? -1 : 1) * (alvo.pitch > 5 ? 12 : 0);
      const v = vez;
      derivaAlvo = { bearing: alvo.bearing + deriva, zoom: alvo.zoom + 0.14, center: alvo.center, pitch: alvo.pitch };
      ate(subida).then(() => {
        if (!ativo || v !== vez || alvo >= 0) return;
        map.easeTo({ ...derivaAlvo, duration: Math.max(0, dur - relogio()),
                     easing: t => t, essential: true, padding: PAD });
      }, () => {});
    }

    /* ---- painéis em uso ----
       Na cena `painel` o tour mostra a hud (no celular sobe o painel de cima da legenda) e aperta os
       botões de verdade, um a um, com um aro que pisca: "modo:outorga", "camada:estacoes". Um passo
       também pode ser um objeto { acao, kicker, frase (e _en), desfaz }: a legenda troca no clique e
       o tempo da cena se reparte entre os passos depois de `painel_inicio_ms` (a frase da cena fica
       sozinha até lá); com `desfaz`, o mesmo botão é apertado de novo antes do passo seguinte, para
       ver a chave ligar e desligar. */
    const passosDe = c => (c.painel || []).map(p => typeof p === 'string' ? { acao: p } : p);
    const ALVO_PAINEL = { 'modo': v => document.querySelector('.modo[data-modo="' + v + '"]'),
      'camada': v => document.getElementById(v === '3d' ? 'bt3d' : CAMADAS[v]) };
    function painelAberto(on, nome) {
      document.body.classList.toggle('tour-painel', on);
      if (!ehCelular()) return;
      if (on) abrirPainel(nome || 'modo'); else fecharPainel();
    }
    function usaPainel(c, i, dur) {
      const passos = passosDe(c), n = passos.length;
      const narrado = passos.some(p => p.frase), ini = (c.painel_inicio_ms || 0) / RAPIDO;
      const quando = k => narrado ? ini + (dur - ini) * k / n : dur * (k + 1) / (n + 1) - 300 / RAPIDO;
      const v0 = vez, vivo = () => ativo && v0 === vez && alvo < 0;
      const aperta = async (b, ms) => {
        b.classList.add('tour-toque');
        await espera(ms / RAPIDO);
        if (!vivo()) { b.classList.remove('tour-toque'); return false; }
        b.click();
        return true;
      };
      passos.forEach((p, k) => {
        const [tipo, v] = p.acao.split(':');
        ate(quando(k)).then(async () => {
          if (!vivo()) return;
          if (c.painel_oculto) {
            // sem a hud: o mapa troca sozinho e a legenda explica (o painel inteiro não cabe na tela do tour)
            if (tipo === 'modo') aplicaModo(v); else defineCamada(ALVO_PAINEL.camada(v).id, !p.desfaz);
            repintar();
            if (p.frase) { escreveLegenda({ ...c, ...p }); $('tour-cap').classList.add('on'); if (som) som.legenda(); }
            return;
          }
          if (ehCelular()) abrirPainel(tipo === 'modo' ? 'modo' : 'camadas');
          const b = ALVO_PAINEL[tipo](v);
          if (!b) return;
          if (!await aperta(b, 600)) return;
          if (p.frase) { escreveLegenda({ ...c, ...p }); $('tour-cap').classList.add('on'); if (som) som.legenda(); }
          await espera(500 / RAPIDO);
          b.classList.remove('tour-toque');
          if (!p.desfaz) return;
          // desliga (ou religa) um pouco antes do próximo passo
          await espera(quando(k + 1) - quando(k) - 1800 / RAPIDO);
          if (!vivo()) return;
          if (ehCelular()) abrirPainel('camadas');
          if (await aperta(b, 400)) { await espera(300 / RAPIDO); b.classList.remove('tour-toque'); }
        }).catch(() => {});
      });
    }

    /* ---- modo e camadas ---- */
    function aplicaCena(c) {
      lugarTour = c.lugar || null;
      if (modo !== c.modo && botoesModo.some(b => b.isConnected && b.dataset.modo === c.modo)) aplicaModo(c.modo);
      // só depois do modo: ele mesmo apaga ou acende Estações e Reservatórios
      painelAberto(!!c.painel && !c.painel_oculto);
      // no voo pelo rio o satélite só entra na chegada: em viagem ele carregaria aos pedaços
      const quer = new Set((c.camadas || []).filter(n => !(c.caminho && n === 'satelite')).map(n => CAMADAS[n]));
      for (const id of Object.values(CAMADAS)) defineCamada(id, quer.has(id));
    }

    /* ---- legenda ---- */
    /* o selo: o modo (fora da Vazão) e as camadas além do fluxo, na língua da legenda */
    const NOMES = {
      modo: { vazao: ['Vazão', 'Flow'], esgoto: ['Esgoto', 'Sewage'], industria: ['Indústria', 'Industry'],
              outorga: ['Outorga', 'Permits'], tendencia: ['Tendência', 'Trend'], livre: ['Rio livre', 'Free river'] },
      camada: { estacoes: ['Estações', 'Gauges'], reservatorios: ['Reservatórios', 'Reservoirs'],
                etes: ['Tratamento de esgoto', 'Sewage treatment'], satelite: ['Satélite', 'Satellite'] },
    };
    function seloDe(c) {
      if (c.sem_selo) return '';
      const n = (g, k) => (NOMES[g][k] || [k, k])[EN ? 1 : 0];
      return [(EN ? 'Mode ' : 'Modo ') + n('modo', c.modo),
              ...(c.camadas || []).filter(k => NOMES.camada[k]).map(k => n('camada', k))].join(' · ');
    }
    function escreveLegenda(c) {
      $('tour-selo').textContent = seloDe(c);
      $('tour-kicker').textContent = txt(c, 'kicker');
      $('tour-line').textContent = txt(c, 'frase');
      $('tour-fonte').textContent = txt(c, 'fonte');
    }

    function progresso() {
      const t = Math.min(1, (antes + Math.min(relogio(), DURS[cenaAtual] || 0)) / TOTAL);
      document.querySelector('#tour-progress i').style.transform = 'scaleX(' + t + ')';
      const resta = Math.ceil(TOTAL * (1 - t) * RAPIDO / 1000);
      $('tour-left').textContent = resta >= 60
        ? String(Math.floor(resta / 60)).padStart(2, '0') + ':' + String(resta % 60).padStart(2, '0')
        : resta + ' s';
      sigaCamera();
      if (ativo) raf = requestAnimationFrame(progresso);
    }

    /* câmera → som: o SOM (som_mapa.js) mede velocidade, proximidade de rio e região */
    let somModo = null;
    function sigaCamera() {
      if (!som) return;
      // o timbre segue o modo do mapa: troca de cena e cliques na cena dos modos
      if (modo !== somModo) { somModo = modo; if (som.modo) som.modo(modo); }
      som.camera(SOM.medir(PAD));
    }

    async function iniciar(quem, congelado) {
      if (ativo) return;
      ativo = true;
      quemChamou = quem || document.activeElement;
      // o AudioContext nasce AQUI, de forma síncrona dentro do gesto do leitor, antes de qualquer await
      if (som && !congelado) som.iniciar();
      fechaConvite();
      salvo = {
        modo, camadas: Object.values(CAMADAS).map(id => [id, { btFluxo: animando, btEst: mostrarEst, btRes: mostrarRes,
          btEtes: mostrarEtes, btSat: mostrarSat }[id]]),
        hud: [hud.dataset.aberto, hud.classList.contains('recolhido')],
        antes: camadasAntes && [...camadasAntes], em3D, urlPronta, camMexida,
        cam: { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() },
      };
      // a URL não acompanha o passeio: voltaria a abrir o que a pessoa não pediu
      urlPronta = false;
      abrirGaveta(false);
      document.body.classList.add('touring');
      $('tour').hidden = false;
      $('tour').classList.remove('saindo');
      document.querySelector('#tour-progress i').style.transform = 'scaleX(0)';
      marcaSom();
      medeJanela();
      requestAnimationFrame(() => $('tour').classList.add('on'));
      DURS = ROTEIRO.map(c => durDe(c) / RAPIDO);
      TOTAL = DURS.reduce((s, d) => s + d, 0);
      antes = 0; inicioCena = performance.now(); pausaTotal = 0; pausado = false; alvo = -1;
      marcaPausa(); SOM.zera(); somModo = null;
      define3D(true, { animar: false, manterCamera: true });
      map.setMaxPitch(PITCH_MAX);
      if (congelado) return;     // enquadramento estático (ferramenta de ajuste das câmeras): sem relógio
      raf = requestAnimationFrame(progresso);
      try {
        let i = 0;
        while (i < ROTEIRO.length) {
          const c = ROTEIRO[i], dur = DURS[i];
          cenaAtual = i; vez++; alvo = -1;
          antes = DURS.slice(0, i).reduce((s, d) => s + d, 0);
          inicioCena = performance.now(); pausaTotal = 0;
          if (pausado) pausaEm = inicioCena;
          $('tour-cap').classList.remove('on');
          aplicaCena(c);
          const rc = c.realce ? realcaDe(c.realce, c.camera.centro, c.camera.zoom) : null;
          if (rc) realcar(rc.alvo); else realcar(null);   // cena sem rio próprio: nenhum rio aceso
          repintar();
          voo(c, i, dur);
          if (c.painel) usaPainel(c, i, dur);
          if (som) som.cena(i, { vazao: rc ? vazaoNorm(rc.vazao) : 0.5 });
          // a legenda troca com a câmera já em voo, como num corte de cinema
          await ate(450 / RAPIDO);
          escreveLegenda(c);
          $('tour-cap').classList.add('on');
          if (som) som.legenda();
          await ate(dur);
          if (!ativo) return;
          i = alvo >= 0 ? alvo : i + 1;
        }
        cancelAnimationFrame(raf);
        $('tour').classList.add('saindo');
        await espera(800 / RAPIDO);
        parar(true);
      } catch (e) {
        if (!(e instanceof Parado)) { console.error(e); parar(false); }
      }
    }

    /* fim natural: cadência de sinos; parado no meio: o som some rápido */
    function parar(natural = false) {
      if (!ativo) return;
      ativo = false;
      pausado = false; alvo = -1; vez++;
      cancelAnimationFrame(raf);
      for (const p of pendentes) { clearTimeout(p.id); p.falha(new Parado()); }
      pendentes.clear();
      lugarTour = null;
      if (som) som.parar(natural);       // com o som do mapa acordado, ele volta ao nível do mapa
      SOM.zera();
      map.stop();
      document.body.classList.remove('tour-painel');
      document.querySelectorAll('.tour-toque').forEach(b => b.classList.remove('tour-toque'));
      document.documentElement.style.removeProperty('--tour-baixo');
      hud.dataset.aberto = salvo.hud[0]; hud.classList.toggle('recolhido', salvo.hud[1]); marcarHud();
      // devolve tudo como estava: modo, camadas, 3D, limites e padding da página, câmera, seleção
      if (modo !== salvo.modo) aplicaModo(salvo.modo);
      camadasAntes = salvo.antes;
      for (const [id, v] of salvo.camadas) defineCamada(id, v);
      define3D(salvo.em3D, { animar: false, manterCamera: true });
      limitesDeZoom();
      map.jumpTo({ ...salvo.cam, padding: { top: 0, left: 0, right: 0, bottom: rodapeHud() } });
      camMexida = salvo.camMexida;
      realcar(selecao);
      repintar();
      urlPronta = salvo.urlPronta;
      escreveURL();
      $('tour').classList.add('saindo');
      $('tour').classList.remove('on');
      $('tour-cap').classList.remove('on');
      document.body.classList.remove('touring');
      setTimeout(() => { if (!ativo) $('tour').hidden = true; }, 900 / RAPIDO + 50);
      if (quemChamou && quemChamou.isConnected && quemChamou !== document.body) { try { quemChamou.focus({ preventScroll: true }); } catch (e) { /* sem foco */ } }
    }

    /* ---- pausa e pulo ----
       Pausa: a câmera para onde está e o relógio da cena congela; ao seguir, ela retoma a deriva no
       tempo que sobrou. Pular: a cena acaba agora e a próxima (ou a anterior) voa dali. */
    const botaoPausa = $('tour-pausa');
    function marcaPausa() {
      botaoPausa.textContent = pausado ? (EN ? '▶ play' : '▶ segue') : (EN ? '❚❚ pause' : '❚❚ pausa');
      botaoPausa.setAttribute('aria-pressed', String(pausado));
      botaoPausa.setAttribute('aria-label', pausado ? (EN ? 'Resume the tour' : 'Continuar o tour') : (EN ? 'Pause the tour' : 'Pausar o tour'));
    }
    function pausa(on = !pausado) {
      if (!ativo || on === pausado) return;
      if (on) { pausado = true; pausaEm = performance.now(); map.stop(); }
      else {
        pausaTotal += performance.now() - pausaEm; pausado = false;
        const resto = (DURS[cenaAtual] || 0) - relogio();
        if (derivaAlvo && resto > 0 && !semMovimento.matches)
          map.easeTo({ ...derivaAlvo, duration: resto, easing: t => t, essential: true, padding: PAD });
      }
      marcaPausa();
    }
    function pular(d) {
      if (!ativo) return;
      if (pausado) { pausaTotal += performance.now() - pausaEm; pausado = false; marcaPausa(); }
      // → vai à próxima (depois da última, o tour acaba); ← nos primeiros 2 s da cena volta uma, depois
      // recomeça a atual, como num tocador de música. Toques antes de a cena trocar se somam
      const base = alvo >= 0 ? alvo : cenaAtual;
      if (d > 0) alvo = Math.min(ROTEIRO.length, base + 1);
      else alvo = alvo >= 0 || relogio() < 2000 / RAPIDO ? Math.max(0, base - 1) : base;
      map.stop();
    }
    botaoPausa.addEventListener('click', () => pausa());

    /* ---- som: botão, preferência em localStorage ---- */
    const botaoSom = $('tour-som');
    function marcaSom() {
      const on = !!som && som.ligado();
      botaoSom.classList.toggle('mudo', !on);
      botaoSom.setAttribute('aria-pressed', String(on));
      botaoSom.setAttribute('aria-label', on ? 'Som do tour: ligado' : 'Som do tour: desligado');
      botaoSom.title = on ? 'Desligar o som' : 'Ligar o som';
    }
    botaoSom.addEventListener('click', () => {
      if (!som) return;
      som.alternar();                        // grava a preferência e, se ficou mudo, apaga com rampa
      if (som.ligado() && ativo) { som.iniciar(); som.mapa(); som.cena(cenaAtual); }   // o clique é o gesto
      marcaSom();
      SOM.marca();
    });
    if (!som) botaoSom.hidden = true;

    /* ---- convite (?tour=1) ---- */
    const convite = $('tour-convite');
    function fechaConvite() { convite.hidden = true; }
    function convida() {
      convite.hidden = false;
      marcaSomConvite();
      convite.querySelector('button').focus({ preventScroll: true });
    }
    function marcaSomConvite() {
      $('tour-convite-sub').textContent = som && som.ligado()
        ? (EN ? '♪ 2 minutes, with sound: turn the volume up' : '♪ 2 minutos, com som: ligue o volume')
        : (EN ? '2 minutes, no sound (you turned it off before)' : '2 minutos, sem som (você o desligou antes)');
    }
    convite.addEventListener('click', e => {
      if (e.target.closest('button')) iniciar(); else fechaConvite();   // fora do botão: fica só o mapa
    });
    // Esc é do tour: para o passeio ou fecha o convite, e não chega às gavetas e painéis; ← → e espaço,
    // com o tour andando, também (senão moveriam o mapa por baixo)
    document.addEventListener('keydown', e => {
      if (ativo && (e.key === 'ArrowRight' || e.key === 'ArrowLeft' ||
          (e.key === ' ' && !(e.target && e.target.closest && e.target.closest('button, input'))))) {
        e.stopPropagation(); e.preventDefault();
        if (e.key === ' ') pausa(); else pular(e.key === 'ArrowRight' ? 1 : -1);
        return;
      }
      if (e.key !== 'Escape') return;
      if (ativo) { e.stopPropagation(); e.preventDefault(); parar(false); }
      else if (!convite.hidden) { e.stopPropagation(); fechaConvite(); }
    }, true);
    $('tour-parar').addEventListener('click', () => parar(false));
    $('btTour').addEventListener('click', e => iniciar(e.currentTarget));
    $('btTourBarra').addEventListener('click', e => iniciar(e.currentTarget));

    /* a cena i parada, sem voo nem relógio: o que as câmeras do roteiro enquadram quando o voo termina.
       Serve para ajustar os enquadramentos olhando prints, e à suíte. */
    async function mostra(i) {
      if (!ativo) await iniciar(null, true);
      const c = ROTEIRO[i];
      cenaAtual = i;
      aplicaCena(c);
      const rc = c.realce ? realcaDe(c.realce, c.camera.centro, c.camera.zoom) : null;
      realcar(rc ? rc.alvo : null); repintar();
      map.stop(); map.jumpTo(camDe(c));
      escreveLegenda(c);
      $('tour-cap').classList.add('on');
      return rc && rc.nome;
    }

    /* a barra de endereço do celular e o girar da tela mudam as faixas no meio do passeio */
    function aoRedimensionar() {
      if (!ativo) return;
      const antes = PAD.bottom + PAD.top;
      medeJanela();
      if (PAD.bottom + PAD.top !== antes) map.easeTo({ padding: PAD, duration: 0 });
    }

    /* ?tour=1 (ou =en) só vale uma vez: sai do endereço, para o recarregar abrir o mapa */
    function entrada() {
      if (EN) {
        $('tour-cap').lang = 'en';
        const b = $('tour-convite').querySelector('button span');
        b.firstChild.textContent = 'Press to start';
        $('tour-convite').setAttribute('aria-label', '2-minute tour');
        $('tour-parar').setAttribute('aria-label', 'Stop the tour and return to the map');
      }
      if (q0.get('tour') !== '1' && !EN) return;
      try {
        const u = new URL(location.href);
        u.searchParams.delete('tour');
        history.replaceState(null, '', u);
      } catch (e) { /* file:// */ }
      convida();
    }

    return { iniciar, parar, ativo: () => ativo, cena: () => cenaAtual, pausa, pular, pausado: () => pausado,
             duracoes: () => DURS.map(d => d * RAPIDO), aoRedimensionar, entrada,
             total: () => ROTEIRO.length, mostra, rapido: RAPIDO, acha: acharRio, realcaDe };
  })();
  window.tour = TOUR;

