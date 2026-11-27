  /* ---------- som do mapa ----------
     Mora dentro da IIFE (injetado pelo monta_pagina.py no /*__SOMMAPA__*\/, logo antes do tour) porque
     lê a câmera, o índice espacial e a bacia de cada trecho. Mede o que a câmera faz e entrega ao SomRio
     (som_tour.js): a velocidade (px de tela, zoom e giro por segundo), a proximidade do rio que domina
     o centro da tela, o lado dela em que ele está e a bacia sob o centro (a região). O tour usa o mesmo
     medir(); fora dele, o som do mapa nasce no primeiro clique, toque ou tecla (a roda não libera
     áudio em navegador nenhum) e segue o mapa enquanto ele se mexe, sem gastar nada parado.
     O ♪ (#btSom no desktop, #btSomBarra na barra do celular) liga e desliga o som do mapa e do tour juntos, com a mesma preferência do ♪ do tour. */
  const SOM = (() => {
    const som = window.SomRio && (window.AudioContext || window.webkitAudioContext) ? window.SomRio : null;
    const lim = (v, a, b) => Math.max(a, Math.min(b, v));

    /* proximidade de rio de verdade: os trechos grandes de todo o país (q >= 300 m³/s, lista feita uma
       vez) mais os que o índice espacial acha em volta do centro da janela. Vale o melhor de
       q / (1 + d / 8 km), d em metros pela caixa do trecho. Devolve a força em escala log (5,4 décadas
       = 1), a proximidade pura e o lado da tela do rio vencedor. A região é a bacia do trecho MAIS
       PERTO do centro (sem pesar a vazão: senão o Amazonas, a 800 km, venceria o rio debaixo do cursor). */
    let GRANDES = null;
    function proximidade(pad) {
      if (!GRANDES) { const l = []; for (let i = 0; i < N; i++) if (q[i] >= 300) l.push(i); GRANDES = Int32Array.from(l); }
      lerCamera();
      const c = map.getCenter();
      const [wx, wy] = paraMundo(W / 2, (pad.top + (H - pad.bottom)) / 2);
      const m = 40075016 * Math.cos(c.lat * Math.PI / 180);
      let melhor = -1, ms = 0, md = 1e9, perto = -1, dp = 1e18;
      const vê = (i, local) => {
        const b = i * 4;
        const dx = Math.max(bbox[b] - wx, 0, wx - bbox[b + 2]) * m, dy = Math.max(bbox[b + 1] - wy, 0, wy - bbox[b + 3]) * m;
        const d = Math.hypot(dx, dy), s = q[i] / (1 + d / 8000);
        if (s > ms) { ms = s; melhor = i; md = d; }
        if (local && d < dp) { dp = d; perto = i; }
      };
      for (let k = 0; k < GRANDES.length; k++) vê(GRANDES[k], false);
      const cx = Math.floor((wx - bounds.minx) / spanX * (GRID - 1)), cy = Math.floor((wy - bounds.miny) / spanY * (GRID - 1));
      for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) {
        if (cx + dx < 0 || cx + dx >= GRID || cy + dy < 0 || cy + dy >= GRID) continue;
        const k = chave(cx + dx, cy + dy);
        for (let e = celIni[k]; e < celIni[k + 1]; e++) vê(celLista[e], true);
      }
      const regiao = baciaIdx && perto >= 0 ? baciaIdx[perto] : -1;
      if (melhor < 0) return { forca: 0, perto: 0, pan: 0, regiao };
      const b = melhor * 4, [tx] = paraTela((bbox[b] + bbox[b + 2]) / 2, (bbox[b + 1] + bbox[b + 3]) / 2);
      return { forca: lim(Math.log10(1 + ms) / 5.4, 0, 1), perto: 1 / (1 + md / 20000),
               pan: tx === tx ? lim((tx - W / 2) / (W / 2), -1, 1) : 0, regiao };
    }

    /* câmera → som: velocidade em px de tela, de zoom e de giro por segundo (0 a 1); a proximidade é
       refeita a cada ~100 ms, só enquanto alguém pede (no mapa, enquanto ele se mexe) */
    let ult = null, vel = 0, prox = { forca: 0, perto: 0, pan: 0, regiao: -1 }, proxEm = 0;
    function medir(pad) {
      const agora = performance.now(), c = map.getCenter(), z = map.getZoom(), b = map.getBearing();
      if (ult) {
        const dt = Math.max(0.001, (agora - ult.t) / 1000);
        const pt = map.project(ult.c);
        const px = Math.hypot(pt.x - W / 2, pt.y - H / 2);
        const giro = ((b - ult.b + 540) % 360) - 180;
        const alvo = lim(Math.sqrt((px + Math.abs(z - ult.z) * 800 + Math.abs(giro) * 4) / dt / 1500), 0, 1);
        vel += (alvo - vel) * (alvo > vel ? 0.25 : 0.05);
      }
      ult = { t: agora, c, z, b };
      if (agora - proxEm > 100) { proxEm = agora; prox = proximidade(pad); }
      return { zoom: z, pitch: map.getPitch(), bearing: b, vel, ...prox };
    }
    function zera() { ult = null; vel = 0; proxEm = 0; }

    /* ---- o laço do mapa: um quadro por rAF enquanto a câmera anda e o vento ainda não assentou ---- */
    const padMapa = () => ({ top: 0, bottom: rodapeHud() });
    let raf = 0;
    function quadro() {
      raf = 0;
      if (!som || !som.emMapa() || TOUR.ativo()) { zera(); return; }
      som.camera(medir(padMapa()));
      if (map.isMoving() || vel > 0.01) raf = requestAnimationFrame(quadro);
      else zera();
    }
    function segue() { if (!raf && som && som.emMapa() && !TOUR.ativo()) raf = requestAnimationFrame(quadro); }
    map.on('move', segue);

    /* ---- o gesto: o primeiro clique, toque ou tecla acorda o som. No FIM do toque (pointerup/touchend),
       como no cantography: o iOS só libera áudio aí, nunca no pointerdown/touchstart (e cada um depois dele o mantém
       acordado). O clique no próprio ♪ fica de fora (é ele que decide), e Esc também: fechar o convite
       ou uma gaveta não é pedir som ---- */
    const botoes = [...document.querySelectorAll('.bt-som')];
    function gesto(e) {
      if (!som || !som.ligado() || TOUR.ativo()) return;
      if (e.type === 'keydown' && (e.key === 'Escape' || e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta')) return;
      if (e.target && e.target.closest && e.target.closest('.bt-som, #tour-som')) return;
      som.mapa();
      proxEm = 0; ult = null;
      som.camera(medir(padMapa()));     // a proximidade e a região de onde a câmera já está
      segue();
    }
    for (const t of ['pointerup', 'touchend', 'keydown']) document.addEventListener(t, gesto, { capture: true, passive: true });

    function marca() {
      const on = !!som && som.ligado();
      for (const b of botoes) {
        b.classList.toggle('mudo', !on);
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', on ? 'Som do mapa: ligado' : 'Som do mapa: desligado');
        b.title = on ? 'Desligar o som' : 'Ligar o som';
      }
    }
    for (const b of botoes) {
      if (!som) { b.hidden = true; continue; }
      b.addEventListener('click', () => {
        // ligado mas nunca ouvido (nenhum toque antes): o ♪ toca, não cala — como no cantography
        if (som.ligado() && !som.criado()) { som.mapa(); som.camera(medir(padMapa())); marca(); return; }
        som.alternar();                  // grava a preferência e, se ficou mudo, apaga com rampa
        if (som.ligado()) { som.mapa(); proxEm = 0; ult = null; som.camera(medir(padMapa())); }   // o clique é o gesto
        marca();
      });
    }
    marca();

    return { medir, zera, marca };
  })();

