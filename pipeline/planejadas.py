#!/usr/bin/env python3
"""Camada "Hidrelétricas planejadas": o que ainda pode cortar rio livre.

Lê o `planejadas_bruto.json` (baixa_planejadas.py) e o `sigel.parquet`
(baixa_sigel.py), casa cada projeto com um trecho da rede e escreve
`planejadas.json`. Não altera o rede_vazao.json e não entra no corte do Rio
livre: o modo continua mostrando o que existe, e esta camada mostra, ao lado, o
que mudaria se cada projeto saísse do papel.

Dois tipos de projeto, do `br_epe_webmap`:

  pontos     41 usinas com CEG (2 UHE, 35 PCH, 4 CGH), com leilão e ano previsto.
  estudos    201 aproveitamentos em inventário ou viabilidade, com o reservatório
             desenhado. O ponto deles é o EIXO inferido: o trecho de maior área
             de drenagem dentro do reservatório (de preferência o do rio que a
             EPE nomeia), no fim dele, rio abaixo -- a EPE não publica o ponto
             do barramento, só o polígono.

O que sai da lista antes de contar:

  - **quem já opera.** Várias PCH "planejadas" (previsão 2025) já estão em
    operação no SIGEL: o CEG, sem pontuação, é procurado entre as usinas em
    operação, e na falta dele o nome com o eixo a menos de 3 km. Contá-las seria
    contar o mesmo corte duas vezes, já que agora são barragens do modo Rio livre.
  - **estudo que é o mesmo projeto de um ponto** (nome igual, ou eixo a menos de
    3 km): vira um item só, o do ponto, que herda o reservatório e a situação.

O que se calcula para cada um, **isolado** (cada projeto sozinho, sem somar com os
outros planejados):

  pedaço   o pedaço de rio livre em que o eixo cai (o `livre` do barragens.py), km.
  acima    quanto desse pedaço fica acima do eixo -- o trecho do eixo e tudo o
           que desagua rio acima dele sem barragem no meio -- e vira o rio que o
           muro isola do mar. O que sobra, pedaço − acima, fica abaixo.
  afoga    km de trecho dentro do reservatório desenhado (só estudos).

Os reservatórios vão como varint zigue-zague, a 1e-4°, e simplificados a 0,003°
(~330 m): é só desenho, a conta de km usa o polígono a 55 m.
"""
import json
import math
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import polars as pl
import shapely
from shapely import wkt
from shapely.geometry import Point
from shapely.strtree import STRtree

from barragens import TOL, casa, normaliza
from poluicao import decodifica, geometria_do_mapa
from processa import codifica

S = Path(__file__).parent
GRADE = 1e4
TOL_DESENHO = 0.003
TOL_MESMO = 0.03          # ~3 km: mesmo projeto, por proximidade
KM_GRAU = 111.195


def ceg_chave(s):
    return re.sub(r"[^A-Za-z0-9]", "", s or "").upper()


def nome_chave(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", s)


def main() -> int:
    bruto = json.loads((S / "planejadas_bruto.json").read_text())
    sig = pl.read_parquet(S / "sigel.parquet")
    op = sig.filter((pl.col("fase") == "Operação") & (pl.col("pot_fisc_kw").fill_null(0) > 0))
    op_ceg = {ceg_chave(c) for c in op["ceg"].to_list() if c}
    op_pts = [Point(x, y) for x, y in zip(op["lon"], op["lat"])]
    op_arv = STRtree(op_pts)
    op_nome = [nome_chave(n) for n in op["nome"].to_list()]

    def ja_opera(nome, ceg, p):
        """CEG igual, ou nome igual com o eixo a menos de 3 km de uma usina em operação."""
        if ceg and ceg_chave(ceg) in op_ceg:
            return "ceg"
        k = nome_chave(nome)
        for j in op_arv.query(p.buffer(TOL_MESMO)):
            if op_nome[int(j)] == k:
                return "nome"
        return None

    topo = pl.read_parquet(S / "bho_topologia1.parquet").to_dicts()
    dados = json.loads((S / "rede_vazao.json").read_text())
    if dados["n"] != len(topo) or "livre" not in dados:
        raise SystemExit("rede_vazao.json sem o rio livre: rode o barragens.py antes")
    geoms = geometria_do_mapa(dados)
    arvore = STRtree(geoms)
    comp = np.array(decodifica(dados["comp"]), dtype=float) / 10.0
    tab = dados["nomes"]
    nomes = [tab[k] if 0 <= k < len(tab) else "" for k in decodifica(dados["nome"])]
    nomes_n = [normaliza(n) for n in nomes]
    cob = [str(p.get("COBACIA") or "") for p in topo]
    pos = {p["COTRECHO"]: i for i, p in enumerate(topo)}
    jus = np.array([pos.get(p["NUTRJUS"], -1) for p in topo])
    area = np.array([p["NUAREAMONT"] for p in topo])
    sobe = np.argsort(area)
    # o pedaço de cada trecho: o `livre` é o número do pedaço, e `livreKm` o km dele
    # com o sinal (positivo: algum muro encosta; negativo: -km - 1, bacia intacta)
    peca = np.array(decodifica(dados["livre"]))
    tabkm = np.array(decodifica(dados["livreKm"]))
    peca_km = np.where(tabkm < 0, -tabkm - 1, tabkm)[peca].astype(float)
    peca_cortada = (tabkm >= 0)[peca]
    # km acima de cada trecho, dentro do mesmo pedaço (o trecho e tudo que desagua nele
    # sem barragem no meio: a barragem fica no fim do trecho barrado, que começa pedaço novo)
    acima = comp.copy()
    for i in sobe:
        j = jus[i]
        if j >= 0 and peca[j] == peca[i]:
            acima[j] += acima[i]
    print(f"rede: {len(topo)} trechos, {len(set(peca.tolist()))} pedaços; "
          f"checagem: soma de 'acima' nas fozes de pedaço = {sum(acima[i] for i in range(len(topo)) if jus[i] < 0 or peca[jus[i]] != peca[i]):,.0f} km "
          f"(deve ser {comp.sum():,.0f})")

    itens = []       # um dicionário por projeto
    ja_operam = []
    # ---- pontos ----
    for r in bruto["pontos"]:
        p = Point(r["lon"], r["lat"])
        m = ja_opera(r["nome"], r["ceg"], p)
        if m:
            ja_operam.append((r["nome"], r["tipo"], r["pot_kw"] / 1e3, m))
            continue
        itens.append({"fonte": "ponto", "tipo": r["tipo"], "nome": r["nome"], "rio": r["rio"],
                      "lon": r["lon"], "lat": r["lat"], "kw": r["pot_kw"], "ano": r["ano_prev"],
                      "leilao": r["leilao"], "ceg": r["ceg"], "status": "Usina com leilão ou outorga",
                      "uc": None, "ti": None, "quilombo": None, "uf": (r["ceg"] or "").split(".")[2]
                      if (r["ceg"] or "").count(".") >= 2 else None,
                      "polis": [], "area_deg2": None})
    print(f"pontos: {len(bruto['pontos'])} -> {len(itens)} planejadas; "
          f"já em operação no SIGEL: {len(ja_operam)} ({sum(x[2] for x in ja_operam):,.0f} MW)")
    for n, t, mw, m in ja_operam[:6]:
        print(f"    {n} ({t}, {mw:.1f} MW) por {m}")

    # ---- estudos: eixo inferido a partir do reservatório ----
    nest = ja_est = fund = sem_trecho = 0
    for e in bruto["estudos"]:
        polis = [wkt.loads(w) for w in e["wkt"]]
        if not polis:
            continue
        nest += 1
        cand = set()
        for poly in polis:
            cand.update(int(i) for i in arvore.query(poly, predicate="intersects"))
        rio_n = normaliza(e["rio"])
        pref = [i for i in cand if rio_n and nomes_n[i] == rio_n]
        base = pref or list(cand)
        eixo = None
        if base:
            i = max(base, key=lambda k: area[k])
            fim = geoms[i].coords[-1]
            eixo = (fim[0], fim[1], i)
        else:
            c = polis[0].representative_point()
            eixo = (c.x, c.y, -1)
            sem_trecho += 1
        it = {"fonte": "estudo", "tipo": "Estudo", "nome": e["nome"], "rio": e["rio"],
              "lon": eixo[0], "lat": eixo[1], "kw": (e["potencia_mw"] or 0) * 1000 or None,
              "ano": None, "leilao": None, "ceg": None, "status": e["status_aneel"] or "sem situação",
              "uc": e["uc"], "ti": e["ti"], "quilombo": e["quilombo"], "uf": e["uf"],
              "polis": polis, "area_deg2": e["area_deg2"], "trecho_pre": eixo[2],
              "cand": sorted(cand)}
        if ja_opera(e["nome"], None, Point(eixo[0], eixo[1])):
            ja_est += 1
            continue
        # mesmo projeto de um ponto?
        mesmo = None
        for q in itens:
            if q["fonte"] != "ponto":
                continue
            if nome_chave(q["nome"]) == nome_chave(e["nome"]) or \
               math.hypot(q["lon"] - eixo[0], q["lat"] - eixo[1]) < TOL_MESMO:
                mesmo = q
                break
        if mesmo:
            fund += 1
            mesmo.update({"polis": polis, "area_deg2": e["area_deg2"], "uc": e["uc"], "ti": e["ti"],
                          "quilombo": e["quilombo"], "status": e["status_aneel"] or mesmo["status"],
                          "cand": sorted(cand), "trecho_pre": eixo[2]})
            continue
        itens.append(it)
    print(f"estudos: {nest}; já em operação: {ja_est}; fundidos com um ponto: {fund}; "
          f"sem trecho no reservatório (eixo no centro): {sem_trecho}")

    # ---- casa com a rede ----
    df = pl.DataFrame({"origem": ["aneel"] * len(itens), "lon": [i["lon"] for i in itens],
                       "lat": [i["lat"] for i in itens], "cocurso": [None] * len(itens),
                       "rio": [i["rio"] for i in itens]})
    trecho, dist, confere, testados = casa(df, geoms, cob, nomes_n)
    for k, it in enumerate(itens):
        pre = it.get("trecho_pre", -1)
        # o eixo dos estudos já saiu de um trecho: não troca por outro mais perto
        it["trecho"] = int(pre) if pre is not None and pre >= 0 else int(trecho[k])
    orf = sum(1 for it in itens if it["trecho"] < 0)
    print(f"casadas a um trecho (< {TOL}°): {len(itens) - orf}; órfãs: {orf}")

    # ---- reservatório: km de rio dentro, área ----
    def comp_graus(g):
        t = 0.0
        for p in getattr(g, "geoms", [g]):
            c = np.asarray(p.coords)
            if len(c) < 2:
                continue
            dx = np.diff(c[:, 0]) * np.cos(np.radians((c[:-1, 1] + c[1:, 1]) / 2))
            t += float(np.hypot(dx, np.diff(c[:, 1])).sum()) * KM_GRAU
        return t

    ints = [0]
    npol = nvert = 0
    for k, it in enumerate(itens):
        it["afoga"] = it["afoga_graus"] = None
        if it["polis"]:
            vistos, km, kg = set(), 0.0, 0.0
            for poly in it["polis"]:
                for i in arvore.query(poly, predicate="intersects"):
                    i = int(i)
                    if i in vistos:
                        continue
                    vistos.add(i)
                    d = geoms[i].intersection(poly)
                    if d.is_empty or geoms[i].length == 0:
                        continue
                    km += comp[i] * min(1.0, d.length / geoms[i].length)
                    kg += comp_graus(d)
            it["afoga"], it["afoga_graus"] = km, kg
            it["area_km2"] = it["area_deg2"] * KM_GRAU ** 2 * math.cos(math.radians(it["lat"]))
            for poly in it["polis"]:
                sim = poly.simplify(TOL_DESENHO, preserve_topology=True)
                for g in getattr(sim, "geoms", [sim]):
                    if g.is_empty or g.geom_type != "Polygon":
                        continue
                    q = [(round(x * GRADE), round(y * GRADE)) for x, y in list(g.exterior.coords)[:-1]]
                    lim = [q[0]] + [b for a, b in zip(q, q[1:]) if a != b]
                    if len(lim) < 3:
                        continue
                    ints += [k, len(lim), lim[0][0], lim[0][1]]
                    for a, b in zip(lim, lim[1:]):
                        ints += [b[0] - a[0], b[1] - a[1]]
                    npol += 1
                    nvert += len(lim)
    ints[0] = npol
    print(f"reservatórios: {npol} polígonos, {nvert} vértices")
    com = [it for it in itens if it["afoga"] is not None]
    print(f"  km de rio dentro dos reservatórios: {sum(i['afoga'] for i in com):,.0f} km pelo comp da rede; "
          f"{sum(i['afoga_graus'] for i in com):,.0f} km em graus; área {sum(i['area_km2'] for i in com):,.0f} km²")

    # ---- o corte de cada um, isolado ----
    for it in itens:
        i = it["trecho"]
        if i < 0:
            it["pedaco"] = it["acima_km"] = None
            continue
        it["pedaco"] = float(peca_km[i])
        it["acima_km"] = float(acima[i])
        it["cortado"] = bool(peca_cortada[i])
    ok = [it for it in itens if it.get("pedaco") is not None]
    print(f"\nprojetos com corte calculado: {len(ok)}")
    for it in sorted(ok, key=lambda x: -(x["kw"] or 0))[:10]:
        print(f"  {it['nome'][:26]:26} {it['tipo']:6} {(it['kw'] or 0) / 1e3:7.0f} MW  rio {it['rio'] or '-':16.16} "
              f"pedaço {it['pedaco']:9,.0f} km → {it['acima_km']:9,.0f} acima / {it['pedaco'] - it['acima_km']:9,.0f} abaixo"
              + (f"  afoga {it['afoga']:.0f} km" if it["afoga"] is not None else ""))

    # ---- saída em colunas ----
    def tabela(vals):
        u = sorted({v for v in vals if v})
        idx = {v: k for k, v in enumerate(u)}
        return u, [idx[v] if v else -1 for v in vals]

    def aflora(v):
        """UC/TI/quilombo: 'Não afeta' e vazio viram nada; o resto é o texto que a EPE escreveu."""
        v = (v or "").strip()
        return None if not v or v == "-" or v.lower().startswith("não afeta") else v

    saida = {"n": len(itens), "jaOperam": len(ja_operam)}
    saida["tipoTab"], saida["tipo"] = tabela([i["tipo"] for i in itens])
    saida["statusTab"], saida["status"] = tabela([i["status"] for i in itens])
    saida["ufTab"], saida["uf"] = tabela([i["uf"] for i in itens])
    saida["lon"] = [round(i["lon"], 4) for i in itens]
    saida["lat"] = [round(i["lat"], 4) for i in itens]
    saida["trecho"] = [i["trecho"] for i in itens]
    saida["nome"] = [(i["nome"] or "").strip() for i in itens]
    saida["rio"] = [(i["rio"] or "").strip() for i in itens]
    saida["kw"] = [int(i["kw"]) if i["kw"] else None for i in itens]
    saida["ano"] = [i["ano"] or 0 for i in itens]
    saida["leilao"] = [i["leilao"] or "" for i in itens]
    saida["ceg"] = [i["ceg"] or "" for i in itens]
    saida["acima"] = [None if i.get("acima_km") is None else round(i["acima_km"]) for i in itens]
    saida["afoga"] = [None if i["afoga"] is None else round(i["afoga"], 1) for i in itens]
    saida["area"] = [None if i["afoga"] is None else round(i["area_km2"], 1) for i in itens]
    saida["uc"] = [aflora(i["uc"]) or "" for i in itens]
    saida["ti"] = [aflora(i["ti"]) or "" for i in itens]
    saida["quilombo"] = [aflora(i["quilombo"]) or "" for i in itens]
    saida["res"] = codifica(ints)
    destino = S / "planejadas.json"
    destino.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")))
    print(f"-> {destino.name}: {len(itens)} projetos ({destino.stat().st_size / 1e3:.0f} kB)")
    por = {}
    for it in itens:
        por.setdefault(it["tipo"], [0, 0.0])
        por[it["tipo"]][0] += 1
        por[it["tipo"]][1] += (it["kw"] or 0) / 1e6
    print("  por tipo: " + " · ".join(f"{k} {n} ({gw:.1f} GW)" for k, (n, gw) in por.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
