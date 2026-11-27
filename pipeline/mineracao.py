#!/usr/bin/env python3
"""Camada "Barragens de mineração": pontos da ANM + manchas de inundação.

Lê o `mineracao_bruto.json` (baixa_mineracao.py) e escreve `mineracao.json`, que o
monta_pagina.py embute. Não mexe no rede_vazao.json e **não entra no corte do rio
livre**: o SNISB já tem os rejeitos de mineração, e contá-los duas vezes mudaria
o número do modo. É uma camada de risco, ao lado das outras.

O que cruza com a rede, para a ficha: o trecho de rio que a mancha alcança. Para
cada barragem, a mancha (já unida e simplificada) é cortada contra os 462 mil
trechos desenhados, e o comprimento dentro dela é a FRAÇÃO do traço que cai na
mancha vezes o `comp` do próprio trecho -- o mesmo km que o resto da página usa.
Segunda via, só de conferência: o comprimento em graus do pedaço cortado vezes
111,2 km e o cosseno da latitude; os dois somados na rede inteira têm de estar
perto um do outro.

O "rio principal atingido" é o NOME de rio com mais km dentro da mancha, e não o
maior em vazão: a mancha de um dique de rejeito pega o córrego em que ele fica, e
é esse o que a ficha tem a dizer. Trecho sem nome não entra na disputa.

Os polígonos vão como varint zigue-zague em base64 (grade de 1e-4°, ~11 m, mais
fina que os 110 m da simplificação), com o mesmo `codifica` da rede.
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from shapely import wkt
from shapely.strtree import STRtree

from poluicao import decodifica, geometria_do_mapa
from processa import codifica

S = Path(__file__).parent
GRADE = 1e4          # 1e-4 grau
KM_GRAU = 111.195


def comp_graus(g):
    """Soma dos segmentos, cada um com o cosseno da sua latitude."""
    total = 0.0
    partes = getattr(g, "geoms", [g])
    for p in partes:
        c = np.asarray(p.coords)
        if len(c) < 2:
            continue
        dx = np.diff(c[:, 0]) * np.cos(np.radians((c[:-1, 1] + c[1:, 1]) / 2))
        dy = np.diff(c[:, 1])
        total += float(np.hypot(dx, dy).sum()) * KM_GRAU
    return total


def area_km2(deg2, lat):
    return deg2 * KM_GRAU ** 2 * math.cos(math.radians(lat))


def main() -> int:
    bruto = json.loads((S / "mineracao_bruto.json").read_text())
    pontos, partes = bruto["pontos"], bruto["partes"]
    dados = json.loads((S / "rede_vazao.json").read_text())
    geoms = geometria_do_mapa(dados)
    comp = np.array(decodifica(dados["comp"]), dtype=float) / 10.0     # km
    tab = dados["nomes"]
    nome_idx = decodifica(dados["nome"])
    nomes = [tab[k] if 0 <= k < len(tab) else "" for k in nome_idx]
    arvore = STRtree(geoms)

    por_bar = defaultdict(list)
    for p in partes:
        por_bar[p["id_barragem"]].append(p)
    ids = [p["id_barragem"] for p in pontos]
    k_de = {i: k for k, i in enumerate(ids)}
    if not set(por_bar) <= set(ids):
        raise SystemExit("mancha de barragem que não está no cadastro")

    area = [None] * len(pontos)
    km_rio = [None] * len(pontos)
    rio_prin = [""] * len(pontos)
    km_prin = [None] * len(pontos)
    tot_comp = tot_graus = 0.0
    ints = [0]                      # [nº de partes, depois por parte: k, nv, x0, y0, dx, dy...]
    npartes = nvert = 0
    for id_b, ps in por_bar.items():
        k = k_de[id_b]
        lat = pontos[k]["lat"]
        area[k] = round(area_km2(ps[0]["area_total"], lat), 2)
        poligonos = [wkt.loads(p["wkt"]) for p in ps]
        km_por_nome = defaultdict(float)
        km = 0.0
        vistos = set()
        for poly in poligonos:
            for i in arvore.query(poly, predicate="intersects"):
                i = int(i)
                if i in vistos:
                    continue
                vistos.add(i)
                dentro = geoms[i].intersection(poly)
                if dentro.is_empty or geoms[i].length == 0:
                    continue
                f = min(1.0, dentro.length / geoms[i].length)
                k_trecho = comp[i] * f
                km += k_trecho
                tot_comp += k_trecho
                tot_graus += comp_graus(dentro)
                if nomes[i] and not nomes[i].lower().startswith("sem nome"):
                    km_por_nome[nomes[i]] += k_trecho
        km_rio[k] = round(km, 1)
        if km_por_nome:
            n, v = max(km_por_nome.items(), key=lambda kv: kv[1])
            rio_prin[k], km_prin[k] = n, round(v, 1)
        for poly in poligonos:
            for g in getattr(poly, "geoms", [poly]):
                anel = list(g.exterior.coords)[:-1]
                q = [(round(x * GRADE), round(y * GRADE)) for x, y in anel]
                # tira vértices repetidos depois de quantizar
                lim = [q[0]] + [b for a, b in zip(q, q[1:]) if a != b]
                if len(lim) < 3:
                    continue
                ints += [k, len(lim), lim[0][0], lim[0][1]]
                for a, b in zip(lim, lim[1:]):
                    ints += [b[0] - a[0], b[1] - a[1]]
                npartes += 1
                nvert += len(lim)
    ints[0] = npartes
    print(f"{len(por_bar)} barragens com mancha, {npartes} partes, {nvert} vértices")
    print(f"km de rio dentro das manchas (soma por barragem, com sobreposição entre "
          f"barragens): {tot_comp:,.0f} km pelo comp da rede; {tot_graus:,.0f} km em graus")
    a = np.array([x for x in area if x is not None])
    print(f"área de mancha: soma {a.sum():,.0f} km², mediana {np.median(a):.2f}, máx {a.max():,.0f}")

    def tabela(col):
        vals = sorted({p[col] for p in pontos if p[col]})
        idx = {v: i for i, v in enumerate(vals)}
        return vals, [idx[p[col]] if p[col] else -1 for p in pontos]

    saida = {"n": len(pontos)}
    for col in ("risco", "dano", "situacao", "metodo", "minerio", "uf", "motivo"):
        saida[col + "Tab"], saida[col] = tabela(col)
    saida["nivel"] = [p["nivel"] if p["nivel"] is not None else -1 for p in pontos]
    saida["pae"] = [1 if p["pae"] else 0 for p in pontos]
    saida["lon"] = [round(p["lon"], 4) for p in pontos]
    saida["lat"] = [round(p["lat"], 4) for p in pontos]
    saida["nome"] = [(p["nome"] or "").strip() for p in pontos]
    saida["empresa"] = [(p["empresa"] or "").strip() for p in pontos]
    saida["mun"] = [(p["mun"] or "").strip() for p in pontos]
    saida["alt"] = [None if p["altura_m"] is None else round(p["altura_m"], 1) for p in pontos]
    # volume em m³ na fonte (sem unidade declarada; conferido contra a Eustáquio,
    # de ~519 hm³); a página mostra hm³.
    saida["vol"] = [None if p["volume_m3"] is None else round(p["volume_m3"] / 1e6, 4)
                    for p in pontos]
    saida["area"] = area
    saida["kmRio"] = km_rio
    saida["rioPrin"] = rio_prin
    saida["kmPrin"] = km_prin
    saida["manchas"] = codifica(ints)
    destino = S / "mineracao.json"
    destino.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")))
    print(f"-> {destino.name}: {len(pontos)} pontos ({destino.stat().st_size / 1e3:.0f} kB)")
    n = np.array(saida["nivel"])
    print(f"  nível -1: {(n == -1).sum()} · 0: {(n == 0).sum()} · >=1: {(n >= 1).sum()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
