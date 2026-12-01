# Todos os rios do Brasil

Mapa interativo da rede de drenagem nacional desenhada pelo volume de água que passa por ela.
São **462.539 trechos de rio** — a Base Hidrográfica Ottocodificada da ANA inteira, do Amazonas
ao córrego de cabeceira — com a vazão média de longo termo de cada um: medida onde existe
estação fluviométrica, estimada nos demais.

![O mapa](screenshot.png)

Inspirado no [Elvestraum Noreg](https://norway-charts.netlify.app/river_flow_map/), que faz o
mesmo para os rios da Noruega a partir dos dados do NVE. A ideia de desenhar a rede pela vazão,
o painel lateral com a ficha do curso d'água e o fluxo animado vêm de lá; os dados, o método de
regionalização e o código são outros — aqui a direção do escoamento não é derivada do terreno,
ela vem pronta na topologia da base da ANA.

## O que dá para ver

- **Largura e cor de cada traço** proporcionais à vazão média, em escala logarítmica
- **Fluxo animado** correndo no sentido real do escoamento (opcional, desligado por padrão)
- **Imagem de satélite** por baixo da rede, para conferir no chão o que a página afirma —
  o reservatório que encolheu, o pivô encostado no trecho pintado de laranja. Opcional e
  desligada por padrão: é, com o relevo de perto da vista 3D, a única parte da página que sai à rede, e sem ela o arquivo
  continua se bastando por `file://`. O mosaico é de **2016**, não de agora — a largura do
  rio na imagem é composto anual de uma década atrás, e o número na ficha é que é a vazão
- **1.851 estações fluviométricas** com série longa, cada uma com o regime mês a mês —
  quando enche, quando seca e a razão entre os extremos
- **168 reservatórios** do Sistema Interligado Nacional, com 22 anos de operação diária:
  quanto passou pelas turbinas, quanto foi vertido, quanto chegou de montante
- **Sete modos de cor**: vazão, esgoto, efluente industrial, **licença de retirada**,
  **tendência**, **rio livre** e **temperatura da água** (variação em °C/década, 1980–2019, do modelo
  DynQual — modelo, não medição). A licença é quanto de cada rio já está prometido em outorga de captação,
  somando tudo que foi licenciado rio acima: 95 mil tomadas d'água casadas à rede, 4.451 m³/s,
  e em **2.558 trechos** a licença iguala ou passa a vazão média do próprio rio
- **A tendência pinta o rio, não o posto.** As 394 estações que passam nos dois testes do
  ranking — significância a 5% com FDR, e fora de barragem — repartem a rede entre si: cada
  trecho leva a tendência da primeira estação abaixo dele, parando na próxima régua rio acima.
  São **204,5 mil km de rio** coloridos em 42.302 trechos, dos quais **5,8 mil km caem mais de
  25% por década**. Não é tendência medida no trecho — é a da estação, estendida à área que
  ela mede, e a ficha de cada trecho nomeia a régua de onde a cor veio
- **Rio livre de barragem.** 17.390 barragens — o cadastro de segurança do SNISB e as
  usinas do SIGEL da Aneel em operação com potência fiscalizada — cortam a rede, e cada trecho é pintado pelo
  tamanho do pedaço de rio, com afluentes, que sobra conectado a ele sem muro no caminho.
  **48% da rede brasileira está em pedaços cortados menores que 10 mil km, e 39% corre até o
  mar sem barragem nenhuma.** Pedaço que nenhuma barragem toca fica no cinza: rio costeiro
  curto e intacto não é rio retalhado. Outras 10.965 barragens do cadastro estão a mais de
  550 m de qualquer rio desenhado e não cortam nada — barram córregos que o mapa não mostra,
  ou ficam fora do leito. A ficha da barragem traz uso, fase, altura, reservatório e risco,
  e diz quando o SNISB não a classificou, que é o caso de quase metade
- **Tour de 2 minutos, com música** (`?tour=en` para legendas em inglês) — botão "Tour" (na coluna de baixo no desktop, na barra no
  celular) ou o endereço `/tour/` (`?tour=1` na página do mapa: pede um toque, porque o navegador só
  libera o som depois de um gesto). Dezessete cenas em faixas de cinema (duas mostram os painéis em uso: cada modo explicado e cada camada ligando e desligando; uma voa em 3D com satélite em volta do Pão de Açúcar), cada uma com um fato conferido
  no banco: o Amazonas leva 85% da água que chega ao litoral, o São Francisco tem cem vezes menos
  água, Sobradinho quase vazio, 773 mil km de rio sem barragem, o Paranapanema em degraus, o
  Piranhas-Açu com mais licença que rio, o Taperoá seco em 7 de cada 10 dias, os 26 rios do Oeste
  da Bahia que perdem água, o Pantanal que encolhe, o Tietê de esgoto e o rio abaixo até a Argentina, a água que se perde no Acre.
  O fluxo animado fica ligado em todas as cenas. Esc ou "✕ esc" param e devolvem modo, camadas,
  câmera e vista 3D como estavam. Os números e frases estão em `design/tour.json` (embutido na
  página); de onde saiu cada um, com a segunda via que o confirmou, em `design/tour.md`. A música é
  gerada na hora (Web Audio, sem arquivo de som): correnteza em ruído filtrado cuja força e brilho
  seguem a vazão do rio mais próximo do centro da tela em escala logarítmica (o Amazonas soa como
  cascata, com espuma de agudos), gotas, sinos de água numa escala hexatônica sobre mi e um
  bordão que segue a vazão. O botão ♪ liga e desliga (a escolha fica no navegador).
  `?rapido=20` acelera o relógio (teste).
- **Controle de detalhe** para filtrar a rede por vazão mínima
- Passar o cursor acende o **rio inteiro**, não o trecho de poucos quilômetros

## A segunda página: os rios estão secando?

O mapa mostra a vazão **média**. Média não tem direção — uma estação estável e outra em queda
contínua há quarenta anos aparecem iguais se a média bater. `series.html` responde o que falta,
sobre a série histórica inteira da ANA: **4.218 estações, 1901 a 2026, 78.865 anos de medição**.

- **446 estações** com tendência comprovada — 359 em queda e 87 em alta — por Mann-Kendall
  com inclinação de Theil-Sen, em % da própria vazão média por década
- **530 mil dias de rio seco** registrados em 609 estações, um sinal que só existe na série
  diária: a média mensal de um rio que secou vinte dias e voltou é baixa, não é zero
- **Q7,10**, a vazão que rege a outorga de água no país, comparada entre 1961–1990 e 1994–2023:
  500 das 785 estações comparáveis entregam hoje menos no seu pior momento
- O **deslocamento do mês de cheia** entre as mesmas janelas, por média circular
- E a barra de erro de tudo isso: a ANA consistiu 2.026 estações em 2014 e **nenhuma** em 2025

**É seca ou é consumo?** Cruzando a tendência de cada rio com a tendência da chuva que cai sobre
ele — 69,8 milhões de leituras diárias de 5.389 pluviômetros — **196 dos 358 rios em queda
perdem água sem que a chuva tenha caído**: 167 com chuva estável e 29 com chuva subindo. Só 162
têm queda de chuva junto. A correlação entre as duas tendências é de apenas +0,32. O Jaguari, do
sistema Cantareira, perde 29,6% por década com a chuva parada em −0,1%; o Apodí-Mossoró perde
30,2% com a chuva **subindo** 8,5%.

Cruzar isso com as **outorgas de captação vigentes** do SNIRH não confirma a hipótese no
agregado — a licença mediana nos rios que perdem sem seca é de 1,6% da vazão média, *menor* que
os 3,3% dos que perdem com seca. O motivo é o grão: aqui a outorga é somada por **município**,
porque `tendencia.json` só guarda a coordenada da estação e não o polígono da bacia dela, e
município grande mistura licenças de rios diferentes. (A camada do mapa não tem esse problema —
lá cada tomada d'água entra pelo seu próprio ponto.) Onde serve é caso a caso: o São Desidério
(BA) perde 25,6%/década com licença municipal de 314% da própria vazão, e o Ribeirão do Feijão
(SP), 5,4% com 71%. Não é prova de causa; é onde olhar primeiro.

**O Oeste da Bahia.** Um painel fecha a página no lugar onde os três sinais coincidem. Na margem
esquerda do São Francisco entre 10°S e 16°S — a área de recarga do Urucuia — as **26 estações do
ranking estão todas em queda, e nenhuma em alta**, o recorte mais unânime da página. A vazão cai
11,7% por década contra 2,7% da chuva: quatro vezes mais rápido. E a outorga mediana ali é 14,5%
da vazão média, contra 1,0% na mediana do país. Os rios que a Comissão Pastoral da Terra nomeia
no levantamento *A morte das águas no Oeste da Bahia* (2024), feito a pé com as comunidades das
sub-bacias do Corrente e do Carinhanha — 3.050 trechos secos, 7.120 km — têm estação da ANA e
série medida: o Itaguari caiu de 63 para 37 m³/s desde os anos 1960, o Formoso de 96 para 46.

**Fora da régua.** Dois painéis fecham a página com dados que não vêm de estação. O primeiro é o
único instrumento independente dela: a superfície de água do MapBiomas, classificada de imagem
Landsat, cai de **192.596 km² na média de 1985–1989 para 168.658 km² na de 2017–2021, −12,4%**.
A maior perda é a do Pantanal — Mato Grosso do Sul −57,7%, Mato Grosso −46,0% —, seguida do
semiárido: Paraíba −49,4%, Ceará −48,2%, Rio Grande do Norte −44,1%. Goiás (+30,7%) e Tocantins
(+18,1%) sobem por represa: a classe inclui reservatório, então o número é líquido das barragens
enchidas no período. O segundo é o que acontece com a água depois de sair do rio: no município
mediano, **29,9% da água tratada se perde na distribuição** (SNIS, 2022), contra 31,1% em 2006, e
em 837 dos 5.404 municípios que informam a perda é de metade ou mais. Entre estados a mediana vai
de 23,9% em São Paulo a 77,8% no Acre.

**Duas janelas, de propósito.** A série mensal funde o arquivo histórico (1901 a agosto de 2023)
com o serviço SOAP da ANA e chega a maio de 2026 — é ela que sustenta as tendências, o calendário
da cheia e o tamanho da rede. A série **diária** existe só no arquivo e para em 2023, porque o
serviço devolve apenas agregado mensal; por isso os painéis de rio seco e de Q7,10 terminam
antes. Nada foi extrapolado para cobrir a diferença.

Quedas e altas não são o mesmo fenômeno em espelho. As quedas se concentram no semiárido e no
Sudeste sob estresse hídrico; as altas aparecem no arco de desmatamento do Maranhão, onde menos
floresta significa menos evapotranspiração e mais escoamento, e em bacias urbanizadas como o
Barigui em Curitiba e o Capivari em Campinas — mais asfalto, mais água chegando ao rio.

O ranking padrão exclui estações em barragem, açude ou canal: ali a "tendência" costuma ser a
data da obra, não o clima. A maior alta do país sem esse filtro era o Uruguai no barramento da
UHE Itá, com +70% por década, que é o enchimento do reservatório.

## De onde vem cada número

15 conjuntos de dados de 10 instituições: ANA, Aneel, ANM, EPE, MapBiomas, Ministério das Cidades (SNIS), IBGE, Natural Earth, NOAA e EOX.

| Camada | Fonte |
|---|---|
| Rede de drenagem, área de drenagem, topologia | [Base Hidrográfica Ottocodificada 2017 (1:5.000)](https://dadosabertos.ana.gov.br), ANA |
| Vazões medidas (mapa) | Séries históricas das estações fluviométricas da ANA, 1995–2025 |
| Séries históricas (`series.html`) | [`anagovbr/hidro-dados-estacoes-convencionais`](https://github.com/anagovbr/hidro-dados-estacoes-convencionais) (1901–2023) fundido com o SOAP `HidroSerieHistorica` (até 2026-05) |
| Superfície de água (`series.html`) | [MapBiomas](https://mapbiomas.org), classe 33, por UF, 1985–2021 |
| Perda na distribuição (`series.html`) | SNIS, índice IN049 por município, 2006–2022 |
| Outorgas de captação e lançamento | SNIRH, ANA (federais e estaduais vigentes); `br_ana_outorgas` no lake |
| Esgoto e ETEs | Atlas Esgotos, ANA; `br_ana_atlas_esgotos.municipio` no lake |
| Barragens (modo rio livre) | [SNISB](https://www.snisb.gov.br), camada `IG/SNISB` do SNIRH, e usinas hidrelétricas do SIGEL da Aneel em operação com potência fiscalizada (`br_aneel_sigel.usinas_uhe`, `usinas_pch`, `usinas_cgh`) |
| Barragens de mineração e manchas de inundação | Agência Nacional de Mineração (ANM): `br_anm_barragens.barragens` (908) e `br_anm_barragens.manchas_inundacao` (788 barragens, unidas e simplificadas) |
| Hidrelétricas planejadas e em estudo | Empresa de Pesquisa Energética (EPE), WebMap: `br_epe_webmap.uhe_planejada`, `pch_planejada`, `cgh_planejada`, `uhes_planejadas` |
| Reservatórios | Sistema de Acompanhamento de Reservatórios (SAR), ANA |
| Contorno dos estados | `br_geobr_mapas` / IBGE |
| Terra e fronteiras | [Natural Earth](https://www.naturalearthdata.com) 1:50m |
| Relevo da vista 3D | [ETOPO 2022](https://www.ncei.noaa.gov/products/etopo-global-relief-model) 60″, NOAA NCEI, CC0 ([doi:10.25921/fd45-gt74](https://doi.org/10.25921/fd45-gt74)); `world_noaa_etopo.etopo2022_60s_america_sul` no lake |
| Imagem de satélite (camada opcional) | [EOxCloudless](https://cloudless.eox.at) 2016, da EOX IT Services GmbH — dados Copernicus Sentinel modificados, sob [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## Camadas de infraestrutura

Três camadas ligáveis no cartão Camadas, todas fora do corte do modo Rio livre (que só conta o que existe):

- **Barragens de mineração (ANM)**: 908 pontos coloridos por emergência (65 com nível ≥ 1; nível −1 é "sem nível", 834) e risco, mais a mancha de inundação de 788 delas. As 1.465 manchas (200 MB, 34,9 milhões de vértices) viram uma geometria por barragem: simplificadas, unidas, sem lascas e furos. A ficha traz km de rio da rede dentro da mancha e o rio mais atingido.
- **Hidrelétricas planejadas e em estudo (EPE)**: 22 usinas com leilão ou outorga e 197 estudos com reservatório. Quem já opera no SIGEL (19 PCH, 250 MW) sai. As tabelas `estudos_inventario_hidreletrico_e_aai` e `estudos_viabilidade_hidreletrica` não existem no lake; `uhes_planejadas` cobre o assunto. O eixo dos estudos é inferido (a EPE só publica o reservatório). A ficha diz quanto do pedaço de rio livre de hoje ficaria isolado acima do muro, cada projeto sozinho.
- **Hidrelétricas em operação (SIGEL)**: troca da fonte do modo Rio livre. SPR/AHE: 1.456 empreendimentos, 109,85 GW; SIGEL (fase "Operação" e potência fiscalizada): 1.418, 110,33 GW. 1.353 casam a menos de 1,1 km (coordenadas idênticas). Saem 103 (112 MW: 54 canceladas, 18 revogadas, 9 extintas, 8 desativadas, 24 sem registro no SIGEL); entram 58 (454 MW, 24 de 2024 em diante). Belo Monte aparece nos dois. Decisão: o SIGEL é melhor porque diz a fase e traz o CEG; o efeito no rio livre é de 0,1 ponto percentual.

## Como a vazão é estimada

Só 1.771 dos 462 mil trechos têm estação medindo. Nos demais:

1. Para cada estação com pelo menos cinco anos de dados, a vazão média de longo termo dividida
   pela área de drenagem dá a **vazão específica** daquele pedaço de bacia — no Brasil isso vai
   de menos de 1 L/s/km² na caatinga a cerca de 60 no litoral mais chuvoso.
2. Cada trecho recebe a vazão específica interpolada das oito estações mais próximas (média
   geométrica ponderada por 1/d²), aplicada **apenas à área que entra nele**.
3. Esse volume desce pela rede somando trecho a trecho até a foz, usando o campo `NUTRJUS`
   da BHO — a direção do fluxo não é inferida do terreno, ela já vem na base.
4. Onde uma estação mede o trecho, o valor medido substitui o acumulado e **vale para todo o
   curso a jusante**.

**Quanto erra:** retirando um quinto das estações, reestimando a rede sem elas e comparando nos
trechos que elas mediam, **92% das estimativas ficam dentro de 2×** do observado e 80% dentro de
1,5×, sem viés sistemático (mediana ×1,02). Contra vazões publicadas para os grandes rios:
Solimões 0,99×, Tapajós 1,02×, Xingu 0,96×, Amazonas 0,96×, Paraná 0,96×.

**Onde erra mais:** a estimativa ignora barragens, transposições e captações — no São Francisco
e no Paraná, fortemente regulados, o número se afasta do regime natural. E a rede cobre as bacias
inteiras, inclusive os trechos em território vizinho, onde não há posto brasileiro medindo: no
Uruguai e no Paraguai a vazão sai perto do dobro do publicado. Esses trechos aparecem esmaecidos
no mapa.

## Notas sobre a fonte

Duas coisas que valem saber antes de reusar a BHO:

- **A ordem de Strahler não é confiável fora do Brasil.** A base não mapeia as cabeceiras dos
  países vizinhos, então o Rio Salado argentino, com 286 mil km² de bacia, aparece com ordem 1.
  Por isso o filtro do mapa é por vazão, e a precisão da geometria segue a área de drenagem.
- **O nome do trecho às vezes é de um afluente pequeno.** No Paraná, o tronco principal aparece
  rotulado como "Córrego do Machado" por dezenas de quilômetros. A tabela dos 20 maiores rios
  ignora trechos nomeados como córrego ou baía.

## O pipeline

Os scripts em `pipeline/` reconstroem tudo do zero. A ordem:

```bash
cd pipeline
python3 baixa_rede.py 1          # rede BHO inteira (~460 mil trechos, ~20 min, 888 MB)
python3 baixa_vazao.py           # inventário fluviométrico + séries mensais (~35 min)
python3 baixa_reservatorios.py   # reservatórios do SAR + histórico de operação
python3 terra_fronteiras.py      # silhueta e divisas do Natural Earth
python3 baixa_outorgas.py        # outorgas de lançamento e captação do SNIRH (~4 min)
python3 baixa_atlas_esgotos.py   # Atlas Esgotos + sedes municipais, do espelho no beelink
python3 processa.py              # regionaliza a vazão, acumula o efluente e valida (~5 min)
python3 outorga.py               # licença de retirada acumulada por trecho (~12 min)
python3 baixa_relevo.py          # recorte do ETOPO 2022 para o lake, uma vez (~30 s, 42 MB)
python3 relevo.py                # grade do relevo da vista 3D, 1/30° (~1 s)
python3 monta_pagina.py          # gera o index.html
```

Para mexer só nas camadas que descem pela rede, sem refazer a regionalização inteira,
`poluicao.py` e `outorga.py` rodam avulsos sobre um `rede_vazao.json` pronto — os dois
reaproveitam a geometria embutida no próprio mapa e só precisam da topologia, que são 7 MB
em vez de 888:

```bash
python3 baixa_topologia.py 1     # COTRECHO/NUTRJUS/COBACIA da BHO, sem geometria (~2 min)
python3 poluicao.py              # recalcula esg/ind/semDado no rede_vazao.json (~5 s)
python3 outorga.py               # recalcula out no rede_vazao.json (~12 min)
python3 tendencia_rede.py        # reparte a rede entre as estações com tendência (~10 s)
python3 baixa_barragens.py       # SNISB + hidrelétricas da Aneel -> barragens.parquet (~3 min)
python3 barragens.py             # corta a rede: livre/barJus/barMont + barragens.json (~10 s)
python3 baixa_mineracao.py       # barragens de mineração e manchas da ANM (~1 min)
python3 mineracao.py             # casa as manchas com a rede -> mineracao.json (~5 s)
python3 baixa_planejadas.py      # hidrelétricas planejadas e estudos da EPE
python3 planejadas.py            # corte de cada projeto no rio livre -> planejadas.json (~5 s)
python3 monta_pagina.py
```

E a página de séries históricas, que depende do ETL do arquivo da ANA já estar no data lake
(`rodado/scripts/scrap/ana_series_historicas.py`):

```bash
python3 analisa_tendencia.py     # Mann-Kendall + Theil-Sen + FDR -> tendencia.json
python3 prepara_paineis.py       # rio seco, cheia, Q7,10, rede, espelho d'água, perda -> paineis.json
                                 # (prepara_paineis.py espelho perda refaz só esses dois)
python3 monta_series.py          # gera o series.html (770 KB)
```

O `tendencia.json` também alimenta o mapa, por dois passos que rodam depois dele:
`tendencia_mapa.py` poda a série anual inteira ao que a ficha precisa, e `tendencia_rede.py`
leva a tendência da estação para os trechos que ela mede.

Uma armadilha da fonte, para quem for refazer: a ANA **esvaziou** o repositório
`hidro-dados-estacoes-convencionais` em dezembro de 2025 — um zip de `refs/heads/main` sai com
zero byte. O commit `b8b65b0` ainda carrega os 2,3 GB.

`contorno_uf.py` regenera `uf_linhas.json` a partir do DuckDB; o arquivo já vem versionado,
então só é preciso rodar se quiser trocar a base de contornos.

Dependências: `requests`, `polars`, `numpy`, `scipy`, `shapely`, `pyarrow`.

## Como a página cabe em 19 MB

São 2,6 milhões de vértices. Em JSON de inteiros isso daria 34 MB. Três medidas:

1. **Varint zigue-zague em base64** — 5 bits de dado por caractere, o sexto marca continuação.
   Mesma ideia do polyline do Google, com alfabeto que não precisa de escape em JSON.
2. **Duas grades de coordenada** — 11 m para rios com bacia acima de 500 km², 110 m para os
   menores, que já saem simplificados a centenas de metros.
3. **Simplificação escalonada pela área de drenagem** — de 20 m no Amazonas a 350 m nos córregos.

O resultado ainda é comprimido em gzip e descomprimido no navegador com `DecompressionStream`.

O modo "Rio livre" acrescentou três campos à rede, e dois deles foram enxugados sem tirar
informação da ficha: `livre` guarda o número do pedaço de rede de cada trecho mais uma tabela
com o km de cada pedaço (13,9 mil pedaços para 462 mil trechos), idêntico ao antigo valor por
trecho e 77 kB gz menor; `barJus`, a distância até a primeira barragem rio abaixo, vai em
degraus de 5 km (a ficha diz "a cerca de 35 km"; erro máximo de 2 km), 106 kB gz menor. Medido
no `index.html`: **17.433.585 → 17.190.093 bytes (17,4 → 17,2 MB)**.

O render é WebGL sobre a **MapLibre GL JS 4.7.1**, embutida no HTML (gzip + base64, descomprimida na
carga, como os dados): a página continua abrindo por `file://` e offline. A biblioteca veio de
`bun add maplibre-gl@4.7.1` e está em `pipeline/vendor/` com a licença; o `monta_pagina.py` a embute.
Ela custou **+321 kB** (17.374.044 → 17.694.988 bytes, 17,37 → 17,69 MB): 211 kB de JS e 9 kB de CSS
em gzip, mais o base64.

**Por que a biblioteca.** Para a vista inclinar e girar de verdade (a câmera 3D) sem reescrever
gestos, pinça, hash de câmera e satélite raster. **Por que não a camada `line` dela:** o spike
(`notas/spike-maplibre.md`) mediu a camada nativa sobre os 462 mil trechos em GeoJSON e ela
funciona — mas leva o RSS de 0,64 para 2,2 GB, e os modos do mapa viravam propriedades por feição
que obrigam o worker a refazer os ladrilhos a cada troca. A rede é, então, uma camada `custom` da
MapLibre, própria: cada segmento é um quad instanciado, estendido no vertex shader em pixels de tela
e afinado pela perspectiva quando a vista inclina; cor e espessura de cada TRECHO ficam em texturas
(N × 4 bytes), então trocar de modo é regravar uma textura. Os trechos ficam agrupados em blocos
(faixa de vazão × célula de 40×40), cortados pela matriz da câmera a cada quadro — o que
substitui o `corteZoom` e o teto de 60 mil trechos do Canvas 2D. Marcadores (estações,
reservatórios, ETEs, barragens) são uma segunda camada própria; terra, divisas e estados, camadas
nativas de GeoJSON; o satélite, uma fonte raster que só existe enquanto está ligado. O fluxo animado
continua em Canvas 2D por cima, reprojetado pela mesma matriz.

**Vista 3D** é uma camada que se liga a pedido (cartão Camadas): desligada o mapa é plano, com o
norte para cima, e os gestos de giro e inclinação ficam desativados; ligada, a câmera sobe a ~50°
(botão direito ou Ctrl para girar, dois dedos no celular, botão de bússola para voltar ao norte). A URL
guarda o estado: `?3d=1` e a câmera em `#zoom/lat/lon/giro/inclinação`, ao lado de `?mapa=<modo>`.

Com o 3D ligado entra o **relevo de verdade**: o ETOPO 2022 (NOAA, 60″) reamostrado pelo `relevo.py`
numa grade de 1/30° (~3,7 km, 1.770 × 1.470 células), embutida como os dados e descomprimida só na
primeira vez em que o 3D liga. A página monta no navegador os ladrilhos de altitude que o terreno da
MapLibre pede (Terrarium, por `addProtocol`, nada vem da rede), põe um sombreamento por cima da terra e
sobe a rede no shader da camada própria, com a mesma altitude e o mesmo exagero (o z vai relativo à
altitude do centro da tela: `notas/spike-relevo.md`). A altura é **exagerada** — 30× com o país inteiro na
tela, caindo com o zoom até 1,5× de perto — e, acima de 2.000 m, conta só um quarto, senão os
Andes viram uma parede que esconde a Amazônia. **De perto** a grade não basta (o Pão de Açúcar, com 400 m
de largura, não existe numa célula de 3,7 km): a partir do zoom 10 da biblioteca o terreno vem dos ladrilhos
Terrarium públicos da AWS (SRTM de ~30 m, ~75 m por pixel no zoom máximo da página), opcionais como o
satélite — sem rede, a página volta calada à grade embutida. Os níveis 10 e 11 desses ladrilhos trazem
agulhas de 2 a 4 km no mar junto à costa, que a página tira antes de desenhar, e a rede de rios lê a mesma
altitude que o terreno, de um mosaico dos mesmos ladrilhos em volta do centro. A grade achata o que é estreito: o Pico da Neblina sai com
~2.270 m (−24%), as Agulhas Negras com ~2.390 m (−14%); o `relevo.py` imprime essa conferência. Por WebGL
por software não há relevo, e o 3D só inclina a câmera.

O relevo custou **+1,4 MB** na página (17.746.517 → 19.129.124 bytes, 17,7 → 19,1 MB; a grade em int16 seria 5,2 MB: vai
como resíduo de um preditor plano, em zigue-zague e em dois planos de byte, quantizada a 2 m, e o gzip
faz o resto). Abrir a página não muda (1,3 s até o véu sair), ligar o 3D leva menos de 300 ms a mais
(um teste confere), e girar a 55° fica em 79 fps no enquadramento nacional e 73 fps de perto, contra
84 e 61 sem o relevo (`notas/spike/relevo-fps.ts`, ruído de uma medida só).

Medido no chromium embutido do Playwright, Mac M4, `index.html` por `file://`
(`notas/spike/base.ts`, `notas/spike/final.ts`):

| | Canvas 2D (antes) | MapLibre + camada própria (depois) |
|---|---|---|
| Abrir até o véu sair, placa (Metal) | 1,10 s | 1,24 s |
| Heap JS após `gc()` / RSS de todos os processos | 99 MB / 642 MB | 154 MB / 803 MB |
| fps girando com inclinação de 55° (Brasil / perto / teto de zoom) | — | 104 / 83 / 74 |
| fps arrastando | 120 | — |
| WebGL por software (SwiftShader): abrir | 1,17 s | 2,7 s |
| por software: fps ao arrastar ou girar, plano | 57 | 3 a 6 |

Por software o mapa abre com um aviso, plano, com menos faixas de vazão por quadro (teto de 40 mil
segmentos): é utilizável, mas lento; é o ponto fraco da escolha.

## Licença

Código sob MIT. Os dados são públicos, da ANA, do IBGE, do Natural Earth e da NOAA (o relevo do ETOPO 2022 é
CC0) — cite as fontes.

A página embute a **MapLibre GL JS 4.7.1** (BSD de 3 cláusulas, © contribuidores da MapLibre), sem
alteração; o texto da licença está em `pipeline/vendor/maplibre-gl-LICENSE.txt`.

A camada de satélite é o mosaico **de 2016** do EOxCloudless, e o ano é escolha de licença, não
de estética: no WMTS da EOX só ele é CC BY 4.0, e de 2017 em diante tudo é CC BY-NC-SA. O
ShareAlike não caberia aqui — a página funde a imagem com a rede na mesma vista, o que é
adaptação, e obrigaria a relicenciar o conjunto.
