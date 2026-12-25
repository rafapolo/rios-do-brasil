# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## O que é

Duas páginas HTML autocontidas sobre os rios do Brasil, geradas por scripts Python:

- **`index.html`** — mapa dos 462.539 trechos da Base Hidrográfica Ottocodificada da ANA,
  desenhados pela vazão média. MapLibre GL embutida + camada WebGL própria (vista 3D a pedido, com relevo), 19,1 MB.
- **`series.html`** — análise da série histórica da ANA (1901–2023): tendência de vazão por
  estação, dias de rio seco, deslocamento da cheia, Q7,10, tamanho da rede, espelho d'água
  (MapBiomas) e perda na distribuição (SNIS). SVG, 990 KB.

**Não há build system, nem dependência em runtime que venha da rede.** A MapLibre GL JS 4.7.1 (BSD-3) está em `pipeline/vendor/` e vai embutida no HTML como os dados. Os dados vão embutidos
como gzip+base64 dentro do próprio HTML e são descomprimidos no navegador com
`DecompressionStream`. Abrir o arquivo por `file://` tem que funcionar — é requisito, não
conveniência.

## Os dados moram em `../rodado`

Este repo **não guarda dados**. Tudo pesado está num data lake de Parquet no host `beelink`
(configurado em `~/.ssh/config`), gerenciado pelo repo irmão `../rodado`. O padrão de acesso é
sempre o mesmo — SQL por stdin para o DuckDB remoto:

```bash
ssh beelink "~/bin/duckdb -json" <<'SQL'
SELECT count(*) FROM read_parquet('~/rodado/br_ana_telemetria/series_vazao_mensal/**/*.parquet');
SQL
```

Em Python isso é `subprocess.run(["ssh", "beelink", "~/bin/duckdb -json"], input=SQL, ...)` e
depois `json.loads(out.stdout[out.stdout.index("["):])` — o DuckDB imprime lixo antes do JSON,
por causa do `.duckdbrc`. Ver `pipeline/baixa_reservatorios.py:32` e
`pipeline/analisa_tendencia.py`.

Tabelas em `~/rodado/br_ana_telemetria/` que este repo consome:

| Tabela | Grão | Observação |
|---|---|---|
| `series_vazao_mensal_completa` | estação × mês | **é esta que a análise usa**: zip + SOAP, 1901–2026, 4.218 estações |
| `series_vazao_mensal` / `series_cota_mensal` | estação × mês | só o zip (1901–2023), particionadas em `bacia=XX/` |
| `series_vazao_diaria` / `series_cota_diaria` | estação × dia | 36 M e 48 M de linhas |
| `series_chuva_mensal` / `series_chuva_diaria` | estação × mês/dia | 5.389 pluviômetros, 69,8 M de linhas diárias |
| `estacoes_inventario_2023` | estação | inventário de 04/08/2023, 58 colunas |
| `estacoes` | estação | catálogo do SOAP, **sem nenhuma leitura** |

Os ETLs que produzem essas tabelas ficam em `../rodado/scripts/scrap/ana_*.py`, não aqui.

**Ao criar tabela nova no lake, rode `../rodado/scripts/build_metadata_catalog.py`** — sem isso
ela não entra no `_rodado_metadata/catalog.parquet`.

## Comandos

```bash
# mapa (index.html) — na ordem; baixa_rede.py leva ~20 min e 888 MB
cd pipeline
python3 baixa_rede.py 1
python3 baixa_vazao.py            # SOAP da ANA, ~35 min
python3 baixa_reservatorios.py
python3 baixa_etes.py           # camada ETE do Atlas Esgotos, ~1 min (opcional)
python3 terra_fronteiras.py
python3 processa.py               # regionaliza + valida, ~5 min
python3 baixa_outorgas.py         # lançamento e captação do SNIRH, ~4 min
python3 outorga.py                # camada de licença de retirada, ~12 min
python3 baixa_topologia.py 1      # só atributos da BHO — usado por tendencia_rede.py e bacia_rede.py
python3 tendencia_mapa.py         # %/década por estação, do tendencia.json (opcional)
python3 tendencia_rede.py         # leva o %/década da estação para os trechos, ~10 s
python3 bacia_rede.py             # nome da bacia (22 maiores por km) na ficha do trecho, ~10 s
python3 temperatura_rede.py       # temperatura da água do DynQual (modo Temperatura), ~30 s (opcional)
python3 baixa_barragens.py        # SNISB + hidrelétricas da Aneel, ~3 min (opcional)
python3 barragens.py              # modo "Rio livre": corta a rede em cada barragem, ~10 s
python3 baixa_relevo.py           # ETOPO 2022 60″ para o lake, uma vez (~30 s)
python3 relevo.py                 # grade do relevo da vista 3D, 1/30°, ~1 s (opcional)
python3 monta_pagina.py

# séries históricas (series.html) — só depende do lake
# analisa_tendencia.py roda antes do par tendencia_mapa.py/tendencia_rede.py: é ele que faz
# o tendencia.json de que os dois vivem
python3 pipeline/analisa_tendencia.py
python3 pipeline/prepara_paineis.py                 # ou: ... espelho perda (só esses dois)
python3 pipeline/monta_series.py
```

Dependências: `requests`, `polars`, `numpy`, `scipy`, `shapely`, `pyarrow`.
`analisa_tendencia.py` usa só `numpy` de propósito — Mann-Kendall e Theil-Sen estão escritos à
mão porque o beelink não tem scipy, e o código precisa poder migrar para lá.

**O pipeline não tem testes.** A verificação é empírica e cada script imprime o que serve de
conferência: `processa.py` roda validação cruzada 5-fold contra estações removidas;
`analisa_tendencia.py` imprime os extremos do ranking, que devem bater com a geografia
(semiárido caindo, arco de desmatamento subindo). Ao mexer nos números, compare contra o que o
README afirma — os valores lá são resultado medido, não arredondamento.

**As páginas geradas, sim.** 148 testes em `testes/`, com Bun e Playwright:

```bash
bun install && bun run preparar   # baixa chromium, firefox e webkit (uma vez)
bun test                          # em série, ~2,5 min, 148 testes nos três motores
bun run test                      # um processo por arquivo, 3 ao mesmo tempo, ~1,5 min (testes/roda.ts)
```

Isso continua não sendo build system: o `package.json` e o `node_modules/` são só de
desenvolvimento (a MapLibre embutida vem de `pipeline/vendor/`, não do `node_modules/`), nada deles entra no HTML publicado, e o `.gitignore` segura o `node_modules/`.

O mapa é WebGL, e o chromium embutido do Playwright cai em SwiftShader (CPU) se ninguém pedir a
placa: no Mac `testes/comum.ts` liga `--use-angle=metal` (`TESTES_SW=1` desliga, para ver o pior
caso). Como o canvas é WebGL, os testes que contam pixels copiam o `#cv` para um canvas 2D
(`TINTA`). Os de WebGL sem/por software/perdido ficam em `plataformas.test.ts`; os da vista 3D em
`vista3d.test.ts`.

Três coisas ao mexer na suíte:

- **`page.evaluate` do Playwright em JS avalia string como expressão, não como função a
  chamar** — ao contrário do binding em Python, que detecta a arrow function e a invoca. Passar
  `"() => …"` direto devolve `undefined` calado, e o teste passa a comparar nada com nada. Use o
  `roda()` do `testes/comum.ts`, que envolve em IIFE.
- Os internos da página (`N`, `q`, `fOut`, `fichaTrecho`…) vivem dentro da IIFE do `<script>` e
  não dá para alcançá-los de fora. `copiaSondada()` gera uma cópia temporária do `index.html`
  com `window.__testes` injetado antes do marcador `/* ---------- início ---------- */` — o
  produto não ganha porta de depuração por causa do teste.
- Abrir o `index.html` custa ~1,5 s (19 MB, gzip, 462 mil trechos; no chromium da suíte, com GPU): `abrir()` espera o véu `#carregando` sair, não um tempo fixo. Cada par (motor, URL) é aberto
  uma vez e reaproveitado; quem mexe no estado da página chama `reinicia()` antes. Página aberta com `fresco: true` e que não vai mais ser usada deve ser fechada (`p.context().close()`): cada uma guarda 462 mil trechos. O teto é 3 min por rodada: os bugs de plataforma (celular, Tab, notch, sem JS) portados do cantography moram em `plataformas.test.ts`; a busca de rio tem arquivo próprio (`busca.test.ts`) para a rodada paralela se repartir bem; se o `mapa.test.ts` voltar a passar de ~2 min, parta-o de novo em vez de aumentar o teto.

## Como uma página é montada

`pipeline/template*.html` são HTML completos com marcadores de comentário
(`/*__DADOS__*/`, `/*__FONTE__*/`, `/*__TENDMAPA__*/`, `/*__PAINEIS__*/`). Os `monta_*.py`
fazem `str.replace` desses marcadores por gzip+base64 e escrevem o HTML final na raiz do repo.

Consequência prática: **edite `pipeline/template*.html`, nunca o `index.html`/`series.html`
gerado** — a próxima montagem sobrescreve. A exceção é quando o dado-fonte não está disponível
localmente (o `index.html` precisa do `rede_vazao.json` e da BHO, ambos gitignored e caros de
refazer); aí a edição cirúrgica no artefato tem que ser aplicada **também** ao template, senão
some no próximo build.

Todos os JSON intermediários são gitignored. Os HTML gerados são versionados — são o produto.

## Convenções que o código já segue

- **Português** em nomes, comentários e commits (`type: descrição em minúscula`). Os scripts do
  `../rodado` são em inglês; os daqui não.
- **O mapa é a MapLibre GL com uma camada `custom` própria para a rede** (e outra para os
  marcadores): cada segmento é um quad instanciado, a cor e a largura de cada trecho moram em
  texturas (`preencheTexturas()`; alfa 0 = não desenhar, é por ele que o filtro de detalhe, a faixa
  da tendência e os pisos dos modos atuam), e os vértices vão agrupados em blocos faixa de
  vazão × célula (`FAIXAS`, `GC`), cortados pela matriz da câmera a cada quadro. **Nunca desenhe a
  rede como GeoJSON da biblioteca**: o spike mediu 2,2 GB de RSS (`notas/spike-maplibre.md`). Nada de
  camada `symbol` com texto nem `glyphs`/`sprite` no estilo: seriam requisições à rede com a página
  aberta (um teste confere que desligada ela não pede nada). O fluxo animado e os anéis de realce
  ficam num canvas 2D por cima, reprojetados por `MAT` (a matriz da câmera, `lerCamera()`); todo
  acerto de cursor/toque usa `paraTela`/`paraMundo` e tolera a perspectiva.
- **O tour** (`pipeline/tour.js`, `pipeline/som_tour.js`, `design/tour.json`) é injetado pelo `monta_pagina.py`
  nos marcadores `/*__TOUR__*/`, `/*__SOMTOUR__*/` e `/*__ROTEIRO__*/`; o `tour.js` mora **dentro** da IIFE do
  template (dirige a página por `aplicaModo`, `defineCamada`, `define3D`, `realcar` e a câmera da biblioteca) e o
  som é um `<script>` à parte (`window.SomRio`, sem acesso ao mapa: o tour lhe passa zoom, inclinação, rumo,
  velocidade e a proximidade de rio). Abre pelo botão Tour (`#btTour` no desktop, `#btTourBarra` no celular), por
  `/tour/` (`tour/index.html` só redireciona para `../index.html?tour=1`; o nome do arquivo vai no endereço
  porque por file:// `../` é pasta) ou por `?tour=1` (convite "Aperte para começar": o AudioContext só nasce
  dentro do clique). `?tour=en` faz o mesmo com a legenda em inglês (`kicker_en`, `frase_en`, `fonte_en` no roteiro; toda frase nova precisa da versão em inglês). `?rapido=N` divide o relógio por N (a suíte usa 20). **Os números e frases do roteiro foram
  conferidos no banco (`design/tour.md`): só as câmeras (centro, zoom, pitch, bearing) se ajustam**, olhando
  prints (`window.tour.mostra(i)` põe a cena i parada, sem relógio). Os zooms são de desktop 1280 × 800 (janela livre
  de 1280 × 544 entre as faixas) e o tour desconta o que falta em tela menor. O fluxo animado é ligado em todas as
  cenas, menos durante a de camadas, que liga e desliga cada chave. Um passo do `painel` pode ser objeto `{ acao, kicker, frase, kicker_en, frase_en, desfaz }`, com legenda própria. **O tempo de cada cena sai da frase** (`durDe`: 1,5 s + 55 ms por caractere na língua da
  legenda, entre 7 e 16 s; `duracao_ms` fixa à mão, `extra_ms` soma): frase nova muda a duração sozinha, e o teste trava o
  total em ≤ 2 min. → e ← pulam de cena (toques seguidos se somam; ← depois de 2 s recomeça a cena), espaço ou `#tour-pausa`
  pausam o relógio da cena (`relogio()`, `ate()`) e a câmera. O selo (`#tour-selo`, `seloDe`) diz o modo e as camadas da
  cena (`sem_selo` desliga). `lugar: { nome, lon, lat }` desenha anel e nome no canvas de cima (`lugarTour`). Cena sem
  `realce` apaga o rio da cena anterior. `painel_oculto: true` faz os passos do `painel` trocarem modo e camada sem abrir a hud (a cena
  `modos`), no relógio da cena. `caminho: { rios, inicio, ms, zoom, pitch }` faz a câmera descer os rios pelo traçado
  da BHO (`trajeto`, `vooCaminho`: trechos por área de drenagem crescente, alisados), com o satélite só na chegada. O `SomRio` troca de timbre a cada modo (`TIMBRES`, `modo()`). **O som também toca fora do tour** (como no
  cantography): `pipeline/som_mapa.js` (marcador `/*__SOMMAPA__*/`, dentro da IIFE, antes do tour) mede velocidade,
  proximidade de rio e região (a bacia do trecho mais perto do centro, `baciaIdx`) com `SOM.medir()`, que o tour também usa,
  e só roda enquanto o mapa se mexe. O `SomRio.mapa()` nasce no primeiro clique, toque ou tecla (menos Esc; a roda
  não libera áudio), a `NIVEL_MAPA` (0,45), sem cascata automática: o vento é o movimento, a correnteza e as gotas
  são a proximidade, a raiz muda com a bacia (firme por 0,7 s, no máximo a cada 3 s) e o timbre com o modo
  (`aplicaModo` chama `SomRio.modo`). Depois de 60 s parado o som afunda e o contexto suspende. O tour toma o som sem
  corte e o devolve ao nível do mapa ao sair. O ♪ é `#btSom` no desktop e `#btSomBarra` na barra do celular (no
  topo, um 3º botão espremia a busca), com a mesma preferência `rios-tour-som` do ♪ do tour. O realce acha o rio pelo nome EXATO perto da cena (curso mais longo; em cena larga, o de maior vazão):
  há dezenas de "Rio Formoso". O Paranapanema vem em 3 pedaços na BHO e o Taperoá em 1 de 7 km, é assim mesmo.
  O satélite das cenas Sobradinho e Pantanal pede ladrilhos à rede (opcional, como no resto da página).
- **A vista 3D é uma camada a pedido** (`#bt3d`, `define3D(on, {animar, manterCamera})`, exposta na
  sonda): desligada, pitch 0, bearing 0 e `dragRotate`, `touchPitch` e a rotação por toque
  desativados; ligada, ~50° (`PITCH_3D`) e os gestos voltam. A URL guarda `?3d=1` e a câmera em
  `#zoom/lat/lon/giro/inclinação`; a câmera da URL é lida **antes** da biblioteca mexer na vista
  (`HASH0`, `BUSCA0`). O tour deve chamar `define3D` e restaurar o estado ao sair. Por WebGL por
  software (`POR_SOFTWARE`) a página avisa, abre plana e corta mais faixas de vazão.
- **O relevo da vista 3D** (`tasks/relevo-3d.md`, spike em `notas/spike-relevo.md`) é o ETOPO 2022 numa grade
  de 1/30° (`relevo.py` → `relevo.json` + `relevo.bin`, marcadores `/*__RELEVO__*/` e `/*__RELEVOMETA__*/`),
  descomprimida só na primeira vez que o 3D liga. A altitude sai do pipeline já com mar em 0, a compressão acima
  de `TETO` (2.000 m, um quarto acima disso) e o quantum de 2 m; a página não mexe mais nela. Três consumidores
  leem o mesmo número: os ladrilhos `raster-dem` (Terrarium montado em `ladrilhoRelevo` por `addProtocol`, PNG
  feito à mão), a textura R16F do shader da rede e dos marcadores (`ALT_GLSL`/`zDe`) e `altEm`/`zMundo` na CPU
  (`paraTela`, `traca`, `perspDe`, `cortaCelulas`). **O z de camada própria é relativo ao centro:**
  `(h·exagero − map.transform.elevation)/(C·cos φ)` — a `customLayerMatrix()` não conhece o terreno, e com o z
  absoluto a rede flutua. O exagero mora em `EXAGERO` (30× no enquadramento nacional, cai com o zoom na potência
  0,55, piso 1,5×), aplicado a `map.terrain.exaggeration` a cada zoom.
  **De perto (zoom ≥ 10 da biblioteca) o relevo vem da rede**: ladrilhos Terrarium da AWS
  (`elevation-tiles-prod`, SRTM ~30 m, sem chave, com CORS) em `pedeFino`, com a mesma regra da grade (mar em 0,
  compressão acima do teto) — é a segunda parte opcional da página que sai à rede, depois do satélite; sem rede cai
  calada na grade. Os z10/z11 da AWS trazem agulhas de 2–4 km no mar perto da costa (reamostragem): o pixel 200 m
  acima do 3º vizinho mais alto vira a mediana 3 × 3, em duas passadas; filtro mais simples (desvio da mediana)
  come a borda do Pão de Açúcar. A rede de rios lê a MESMA altitude por um mosaico de 8 × 8 ladrilhos em volta do
  centro (`FINO.atlas`, `atualizaFino`), refeito também DURANTE o movimento (no `move`, quando o centro anda mais de um ladrilho, copiando o que já tinha e usando o ladrilho já baixado de `FINO.prontos`; só no `moveend` a rede ficava na grade de 3,7 km enquanto a biblioteca já desenhava o chão fino, e flutuava até 500 m), segunda textura do shader (`uAltF`, unidade 3) e fonte do
  `altEm` da CPU; onde o ladrilho não chegou, o mosaico guarda a grade reamostrada. **O nível do mosaico tem de ser
  o do terreno da biblioteca**, que por padrão pede um nível abaixo da tela (`deltaZoom` 1): a página o força a 0
  logo depois do `setTerrain` (e limpa o `_sourceTileCache` que o próprio `setTerrain` já encheu), senão o teto de
  zoom pararia no z10 (150 m/px) e a rede descolaria do chão. **Ligar/desligar o terreno com a câmera em
  movimento congela a animação dela** (pitch parado em 32° de 60°, o padding do tour pela metade): `aplicaRelevo`
  espera o `moveend`, e o `define3D` animado liga o relevo antes de inclinar. Sombreamento numa fonte própria
  (`relevo-sombra`, a biblioteca avisa se dividir com o terreno), cores nos tokens `--relevo-sombra`/`--relevo-luz`.
  Por software (`POR_SOFTWARE`) não há relevo. A sonda expõe `relevo()`, `ligaRelevo`, `desligaRelevo`, `altEm`
  (só a grade), `altMundo` (o que a rede lê, com o mosaico fino) e `fino()`.
- **Os limites da câmera do mapa moram em dois lugares só, e nenhum deles é literal solto.**
  O teto de zoom é `ZOOM_MAX` (hoje 180 × o enquadramento nacional, ~13 m/px; a 240 o córrego pequeno vira escada) no plano e
  `ZOOM_MAX_3D` (2 × isso, um nível a mais) na vista 3D; o que vale agora é `tetoZoom`, trocado pelo `define3D`, traduzido em
  `limitesDeZoom()` para o zoom da biblioteca (`512·2^zoom` = `vista.k`). O limite de
  arrasto é `prender()`, ligado ao `transformCameraUpdate` da biblioteca (o `maxBounds` prende a
  BORDA da tela e não serve com a vista inclinada): ele impede que o
  **centro da tela** saia do `bounds` (a extensão inteira da BHO, dos Andes ao Prata — não a
  `moldura`, que é só o contorno do Brasil). Sem ele o mapa é plano infinito e um arrasto
  distraído joga a rede para fora da tela sem deixar pista de para que lado voltar. Quem subir
  o `ZOOM_MAX` precisa reconferir duas coisas que não são cobertas por teste: o degrau da grade
  da BHO (11 m nas bacias grandes, 110 m nas pequenas) e a camada de fluxo, calibrada até
  `ZOOM_MAX` = 180 (conferida a 240 também) (estilo de perto, `FP` no template; `testes/fluxo.test.ts` percorre as escalas).
- **`<meta name="viewport">` é obrigatório** e as duas páginas ficaram sem ele por muito tempo.
  Sem a tag, o celular adota um viewport de 980 px e reduz tudo por zoom: o texto sai minúsculo
  e **nenhuma media query de `max-width` dispara**, então todo o CSS de celular vira letra
  morta. Não dá para flagrar com `page.set_viewport_size` do Playwright — só emulando com
  `is_mobile=True`, que é quando o Chromium passa a respeitar (ou não) a tag.
- **Os SVG dos gráficos não têm `viewBox`.** Logo `max-width: 100%` neles não encolhe, **corta**
  — a metade direita do gráfico some e não há como alcançá-la. Quem rola é o `.svgwrap` em volta.
- **Tokens CSS compartilhados** entre as duas páginas (`--ink`, `--rule`, `--accent`,
  `--ramp-0..6`), definidos em três blocos: `:root`, `@media (prefers-color-scheme: dark)` com
  guarda `:root:not([data-theme="light"])`, e `:root[data-theme="dark"]`. Nunca defina cor só
  dentro de um media query.
- **O mapa usa rampa sequencial azul** (vazão é magnitude); **`series.html` usa escala divergente**
  laranja↔azul com cinza no zero (tendência tem sinal). Não misture: laranja ali significa "rio
  secando", e reusar esse par para outro eixo faz o leitor ler perda onde não há.
- Legenda e gráfico saem da mesma função de cor, para não divergirem (`montaLegenda()` em
  `template.html`).
- `font-variant-numeric: tabular-nums` em tudo que é número; JetBrains Mono embutida em base64
  (`pipeline/fonte_mono.txt`).

## Memória da aba (medida em 2026-11-27)

Teto combinado: **650 MB de footprint da aba** (coluna MEM do `top`, o mesmo número do Monitor de
Atividade; o RSS do `ps` conta memória da GPU mapeada e mente para cima). Parada a aba usa ~340 MB; o
tour inteiro chegava a 4 GB e hoje fica em 617–664 MB em três rodadas em série (headless, 1280 × 800).
O processo da GPU é outra conta (1,4–2 GB no tour) e não está no teto. Três lições:

- **Quase tudo era lixo à espera do coletor, não dado vivo**: com GC forçado a cada segundo o pico era
  ~540. Objeto com lado JS pequeno e lado nativo grande (Path2D, ImageBitmap, ArrayBuffer novo por
  quadro) não dispara o coletor. Por isso o fluxo usa `Rastro` (caminho reaproveitado) e não
  `new Path2D()` por quadro, o mosaico fino é um buffer só deslocado no lugar, o `pedeFino` fecha o
  bitmap e o PNG do terreno sai numa alocação só. Não reintroduza alocação por quadro no desenho.
- **O buffer de transferência da GPU cresce até o maior envio único**: textura e buffer grandes sobem
  em faixas de ~1 MB (`sobeEmFaixas`, o buffer de vértices), e o mosaico só manda o ladrilho que chegou.
- **Medir exige rodadas em série**: em paralelo o pico muda ±45 MB só pela disputa de CPU. Para decidir
  entre variações, contar ladrilhos de relevo gerados (`ladrilhoDem`) é determinístico; a memória não.
  Testado e descartado: cache de ladrilhos menor (refazer gera mais lixo), 1 worker, nível do terreno
  por zoom (só −10% de ladrilhos).

## Armadilhas da fonte

- **A ANA esvaziou** o repo `anagovbr/hidro-dados-estacoes-convencionais` em dez/2025. Um zip de
  `refs/heads/main` sai com zero byte; o commit `b8b65b0` ainda tem os 2,3 GB.
- **O SOAP `telemetriaws1.ana.gov.br` devolve HTTP 429** sob concorrência, e o limite é **por
  IP** (medido: um segundo host responde 200 em 2 s enquanto o primeiro apanha). Precisa de
  backoff exponencial e de um freio compartilhado entre threads; sem isso as tentativas queimam
  em segundos e a estação é descartada silenciosamente. Ele recua até os anos 1930 — o corte em
  1995 do `baixa_vazao.py` é escolha, não limite. Para volume, distribua por hosts
  (`beelink`/`finland`/`livre`), não por threads: ~40 estações/min por IP.
- **A série diária não tem como ser atualizada pelo SOAP.** `HidroSerieHistorica` devolve
  agregado mensal; o dia a dia (e portanto os estados de rio seco e a Q7,10) só existe no zip,
  que para em setembro de 2023. Qualquer painel diário tem janela mais curta que os mensais, e
  isso precisa estar escrito na página.
- **`NivelConsistencia`**: 2 (consistido) sempre vence 1 (bruto) no dedup por
  `(codigo, mês)`. Inverter isso muda ~28 mil meses em 273 estações.
- **A janela da tendência não é a da série da estação.** `analisa_tendencia.py` só conta anos
  com 10 meses medidos e exige 20 anos e dado até 2015, então a ficha do mapa mostra as duas
  coisas: "Série 1995–2025 · 365 meses" ao lado de "Janela da tendência 1982–2023 · 42 anos".
  Confundir as duas faz o número parecer mais recente do que é. Das 1.534 estações com
  tendência, 1.273 estão no mapa — o resto não é desenhado. Dessas, o modo **Tendência**
  desenha **394**: as que passam nos dois testes que o ranking do `series.html` aplica
  (significância a 5% com FDR, e nome que não denuncia barragem). As outras 879 ficam fora —
  843 sem significância e 36 significativas mas em barragem —, e a nota do modo diz isso na
  página, senão o mapa parece afirmar que só algumas centenas de estações do país têm tendência
  medida. Os dois testes são fixos; a faixa do modo move só o corte em %/década, e na parada de
  25% sobram as 17 de sempre. **Toda a escala pendura no `LIMITE` do `tendencia_mapa.py`**: as
  classes da legenda são frações dele (±0,2, ±0,6, ±1) e as paradas da faixa também
  (0,2 a 1,6 ×), então mudar aquele número move cor, legenda e faixa juntas — a página lê o
  limite do próprio blob e não há corte escrito à mão no template.
- **A cor do trecho no modo Tendência é da estação, não do trecho.** `tendencia_rede.py`
  reparte a rede: cada trecho leva a tendência da **primeira estação a jusante dele**, e a
  próxima régua rio acima corta a herança. É a bacia incremental de cada posto, sem
  sobreposição. Por cima vem o `PISO` de 2% da vazão da estação — sem ele o mesmo cálculo
  pinta 332 mil trechos e dois milhões de km, levando o número de uma régua no tronco até a
  última nascente; com ele são **42.302 trechos e 204,5 mil km**, e o blob passa de 346 kB gz
  para 78. O trecho ancorado entra sempre, mesmo abaixo do piso. Três coisas daí:
  **(a)** a extensão pintada é proporcional à bacia incremental, não à confiança — o
  Solimões-Amazonas inteiro sai de uma régua em Jatuarana, e a nota do modo precisa continuar
  dizendo que a tendência não foi medida no trecho; **(b)** 3 das 394 estações não casam a
  trecho nenhum (critério do `processa.py:287`: 0,05° e razão de área ≤ 1,4×) e ficam só como
  ponto — inclusive o Jaguaribe/Quixeré, que é a 4ª que mais seca; **(c)** o script roda
  avulso sobre o `rede_vazao.json` pronto, no molde do `outorga.py`, e **reescreve o
  `tendencia_mapa.json`** acrescentando `lista`, `trecho` e `piso` — rodar o
  `tendencia_mapa.py` de novo apaga as três, então a ordem entre os dois importa. **Isso já
  quebrou a página publicada uma vez**: um `monta_pagina.py` rodado sobre um
  `tendencia_mapa.json` velho (de antes do `tendencia_rede.py` ter rodado nesse checkout)
  reempacotou o modo Tendência sem `trecho`, e ele voltou a mostrar só os pontos das estações,
  sem pintar rio nenhum — no ar por algumas horas até alguém notar. Os três JSON intermediários
  (`tendencia_mapa.json`, `rede_vazao.json`, `bacia_rede.py` mais abaixo) não têm data de
  validade visível; antes de montar a página a partir de um checkout que não acabou de rodar o
  pipeline inteiro, vale conferir `list(json.load(open(...)).keys())` contra o que o script que
  os produz promete escrever.
- **A bacia de cada trecho** (`bacia_rede.py`, roda depois do `tendencia_rede.py`) desce a rede
  até a foz e nomeia pelo trecho terminal — mas só as 22 maiores por km viram nome na ficha; o
  resto (~21% da rede) cai em "Outras bacias". Duas correções fazem parte do cálculo, não são
  acabamento: **(a)** Paraná, Paraguai e Uruguai só terminam de verdade no Rio da Prata, fora do
  Brasil — sem cortar a topologia na fronteira os três apareceriam com um nome só, que ninguém
  usa aqui; o corte só entra nos grupos cujo terminal original já estava fora do país, então
  Amazonas e São Francisco (que desaguam dentro) não são tocados. **(b)** O Tocantins se perde
  no estuário do Amazonas antes de qualquer trecho voltar a se chamar rio, e o terminal do grupo
  vem rotulado "Baía de Marajó" pela ANA — sem o `RENOMEIA` do script, o quinto maior rio do
  país apareceria com nome de acidente geográfico.
- **O "rio livre" é um pedaço de rede, não um rio.** O `barragens.py` corta a rede em cada
  trecho barrado (a barragem vai para o fim dele, rio abaixo) e soma o comprimento de tudo
  que fica conectado — tronco e afluentes. Três decisões fazem parte do número, não são
  acabamento: **(a)** só casa barragem a menos de 550 m (`TOL`) de um trecho desenhado; com os
  2 km da outorga, açude de encosta grudava no córrego do vale vizinho, e 10.965 ficam de fora
  por isso — a mediana do SNISB está a 0,49 km da rede, porque o mapa não desenha os menores
  córregos. O nome do rio resgata até 3 km para a Aneel (a casa de força de Belo Monte fica num
  canal a 2,5 km do Xingu) e 1,1 km para o SNISB. **(b)** Pedaço que nenhuma barragem toca vai
  com sinal negativo no `livre` e fica cinza: sem isso todo rio costeiro curto e intacto saía
  pintado como retalhado. **(c)** A usina da Aneel que duplica uma do SNISB sai só da camada de
  pontos, e continua cortando a rede — o ponto do SNISB de Sobradinho cai num córrego seco e o
  da Aneel no São Francisco.
  **(d)** Na página, `livre` não é km por trecho: é o número do pedaço mais a tabela `livreKm`
  (sem perda), e `barJus` vem em degraus de `barJusPasso` = 5 km. Mexer em um lado do par
  (`barragens.py` / `template.html`) sem o outro quebra o modo calado.
- **"Em operação" na Aneel não basta.** A fonte das hidrelétricas é o SIGEL
  (`br_aneel_sigel.usinas_uhe`, `usinas_pch` e `usinas_cgh`), com dois cortes juntos: fase
  "Operação" e potência fiscalizada. Só a potência deixa passar desativada que ainda a guarda
  (66 MW). Sobram 1.418 usinas, 110,33 GW. A camada antiga (`SPR/Aproveitamento_
  Hidreletrico_AHE`) trazia São Luiz do Tapajós (licença negada em 2016), Marabá e Jamanxim, e
  103 canceladas ou revogadas: não voltar a ela.
- **O SNISB oscila.** Em 29/10/2026 o `count` foi de 28.902 a 0 e voltou em meia hora, sem
  erro HTTP. O `baixa_barragens.py` recusa contagem zero e página curta. `ING_CD_CURSODAGUA_
  TRECHO`, que estava vazio em agosto, agora vem preenchido — mas só aponta para um curso a
  menos de 5 km em 65% das barragens (parece outra versão da BHO), então é desempate, não join.
  E `BAR_NU_CAP_TOTAL_RESERV` às vezes vem em m³ e não hm³ (Santo Antônio: 2,3 bilhões): acima
  de 100 mil, divide por 10⁶.
- **A temperatura da água é modelo, não medição** (`temperatura_rede.py`, modo Temperatura). Vem do
  DynQual (Jones et al., 2023; Zenodo 14673871, CC-BY-4.0, 5′ ≈ 10 km, 1980–2019), o mesmo que o
  mapped.earth usa no River Pulse. Os três `.nc` (~2,5 GB) ficam em `pipeline/dynqual/` (gitignored),
  baixados à mão. A cor é a inclinação de Theil-Sen das 40 médias anuais (°C/década); a ficha traz
  média e amplitude sazonal. Uma célula de 10 km carrega um rio só, então cada trecho fica com a
  célula vizinha (3×3) de vazão do DynQual mais parecida com a dele — sem isso o córrego ao lado do
  Paraná herdaria a temperatura do Paraná. Cobre 462.463 de 462.539 trechos; mediana +0,25 °C/década.
  Soma ~1,8 MB à página.
- **O serviço de indicadores de qualidade da água saiu do ar** (`SPR/Indicadores_Qualidade_
  v31072023` → 404 em out/2026), e nada no SNIRH tem os valores medidos no lugar dele. Ver
  `tasks/qualidade-agua.md`.
- **A ordem de Strahler não vale fora do Brasil** na BHO, e o nome do trecho às vezes é de um
  afluente pequeno — por isso o filtro do mapa é por vazão, não por ordem.
- **`MunicipioCodigo` da ANA não é IBGE**, e o inventário de 2023 marca descarga líquida como
  `'SIM'`/`'NÃO'` enquanto o do SOAP usa `'1'`/`'0'`.
- **Código de estação: sempre 8 dígitos com zero à esquerda.** Os MDB pluviométricos guardam o
  código como número e devolvem 7 (`1036005` onde todo o resto tem `01036005`). Um join contra o
  inventário sai vazio, calado — foi assim que o painel de chuva nasceu sem nenhum ponto. O ETL
  faz `zfill(8)`; qualquer fonte nova precisa fazer o mesmo.
- **A camada `SPR/ETE_2019` traz uma linha por município atendido, não por ETE.** "ETE Barueri"
  aparece 13 vezes, "ETE ABC" 9 — contar linha infla o total em ~3%. O grão real é `ETE_CD`, e é
  por ele que o `baixa_etes.py` deduplica (3.774 linhas → 3.667 estações). No mesmo dado,
  `ETE_DS_STATUS` chega com mojibake da origem ("Não localizadas" vira `Nto`, `Nmo`, `Nro`,
  `Nno`, cada uma contando separado), `ETE_QT_POPPROJ` vem zerado até nas grandes da RMSP e
  `ETE_NM_CORPORECEPTOR` vem em branco em 86% das linhas. Os sete códigos de
  `ETE_DS_TIPOLOGRESUMIDA` (LAG, RAN, LAT, SIM, QBI, MIS, ESP) não têm dicionário publicado — o
  do ETL foi lido do campo longo `ETE_DS_TIPOLOGIA` que acompanha cada linha.
- **A remoção de DBO da ETE vem como fração (0,88), não porcentagem**, e é a *declarada* no
  Atlas — projeto, não medição no rio. Não é comparável com a carga que o `poluicao.py` faz
  descer pela rede, que sai de outorga.
- **A outorga de captação tem coordenada, apesar de o `baixa_outorgas.py` ter passado muito
  tempo sem pedi-la.** A camada do SNIRH é de ponto e traz os mesmos 80 campos do lançamento,
  incluindo `int_nu_latitude`/`int_nu_longitude` e `ing_cd_ottobacia_trecho`. Enquanto só se
  baixava município, o cruzamento com a vazão ficava preso ao grão municipal — e é daí que vem
  a ressalva do painel de outorga do `series.html` (no Ribeirão do Gama o total do DF dá dez
  vezes o córrego). O `outorga.py` usa a coordenada; aquele painel ainda não, porque
  `tendencia.json` só tem lat/lon da estação, não da bacia dela.
- **`tch_ds == 'Poço'` é um terço das captações** (181.902 → 105.101 sem elas). São água
  subterrânea e não saem de leito nenhum, então ficam fora da camada do mapa. Isso deixa de
  fora justamente o bombeamento do Urucuia, que é o centro da denúncia sobre o oeste da Bahia —
  a nota do modo diz isso, e qualquer afirmação sobre pressão hídrica ali precisa repetir.
- **A vazão da outorga vem em m³/h e nula em um terço dos registros.** Os nulos entram como
  presença e somam zero, igual ao que `poluicao.py` faz com lançamento sem vazão declarada;
  descartá-los faria a contagem de tomadas d'água mentir.

## Publicação

`.github/workflows/publica-pages.yml` copia `index.html`, `series.html`, `screenshot.png`, `og.jpg`,
`favicon.svg` e `tour/` para o GitHub Pages — sem build, num job só, com checkout esparso, e só dispara
quando um desses muda (`paths:`); um push novo cancela o deploy anterior. Arquivo novo no site entra nas três listas do
workflow. `publica-roda.yml` dispara um `repository_dispatch` para
`rafapolo/rodado`, que reconstrói `/analises/rios-do-brasil/`. O `paths-ignore` dele espelha o que o rodado apaga antes de publicar
(`pipeline/`, `README.md`, `screenshot.png`, `.gitignore`, `.github/`): mudou a lista lá, mude aqui.
