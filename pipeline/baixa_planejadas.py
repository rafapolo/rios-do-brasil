#!/usr/bin/env python3
"""Hidrelétricas planejadas e em estudo, da EPE, para a camada do Rio livre.

Do lake (`br_epe_webmap`, o WebMap da EPE), duas coisas diferentes:

  pontos     `uhe_planejada` (2), `pch_planejada` (35) e `cgh_planejada` (4): usina
             com CEG, leilão e ano previsto -- já tem outorga ou venceu leilão.
  estudos    `uhes_planejadas` (201 polígonos): os aproveitamentos que ainda estão
             em inventário ou em viabilidade, com o reservatório desenhado, a
             potência, a situação na Aneel e se tocam unidade de conservação,
             terra indígena ou quilombo.

O pedido original citava `estudos_inventario_hidreletrico_e_aai` (14) e
`estudos_viabilidade_hidreletrica` (6): essas tabelas NÃO existem no lake em
27/11/2026 (o `br_epe_webmap` tem 55 tabelas e nenhuma com esse nome). O que
cobre o mesmo assunto é `uhes_planejadas`, que já traz a situação do estudo
(inventário aprovado, EVTE aceito, eixo disponível, DRS, construção não iniciada)
na coluna `status_aneel`.

Os polígonos têm até 693 mil vértices (Paru, Marabá, São Luiz do Tapajós); saem
daqui só o anel externo, simplificado a 0,0005° (~55 m), e o planejadas.py
simplifica de novo para o desenho.
"""
import json
import subprocess
import sys
from pathlib import Path

S = Path(__file__).parent
LAKE = "~/rodado/br_epe_webmap"


def duckdb(sql: str) -> list[dict]:
    out = subprocess.run(["ssh", "beelink", "~/bin/duckdb -json"], input=sql,
                         capture_output=True, text=True, check=False)
    if out.returncode:
        raise SystemExit(out.stderr[-800:])
    txt = out.stdout
    return json.loads(txt[txt.index("[{"):]) if "[{" in txt else []


def main() -> int:
    pontos = []
    for t in ("uhe", "pch", "cgh"):
        r = duckdb(f"""LOAD spatial;
            SELECT '{t.upper()}' AS tipo, nome, rio, leilao, ano_prev, ceg, potencia AS pot_kw,
                   ST_X(geometria) AS lon, ST_Y(geometria) AS lat
            FROM read_parquet('{LAKE}/{t}_planejada/*.parquet');""")
        print(f"{t}_planejada: {len(r)} pontos")
        pontos += r
    estudos = duckdb(f"""LOAD spatial;
        SELECT objectid_1 AS oid, uhe AS nome, rio, uf, bacia_hidrografica AS bacia, potencia_mw,
               status_aneel, uc, ti, quilombo, empreendedor, processo_aneel,
               ST_Area(geometria) AS area_deg2
        FROM read_parquet('{LAKE}/uhes_planejadas/*.parquet');""")
    # 15 dos 201 são MULTIPOLYGON: uma linha por parte, só o anel externo de cada
    partes = duckdb(f"""LOAD spatial;
        SELECT oid, ST_AsText(ST_SimplifyPreserveTopology(ST_MakePolygon(ST_ExteriorRing(u.geom)), 0.0005)) AS wkt
        FROM (SELECT objectid_1 AS oid, unnest(ST_Dump(geometria)) AS u
              FROM read_parquet('{LAKE}/uhes_planejadas/*.parquet'));""")
    por = {}
    for p in partes:
        if p["wkt"] and "EMPTY" not in p["wkt"]:
            por.setdefault(p["oid"], []).append(p["wkt"])
    for e in estudos:
        e["wkt"] = por.get(e["oid"], [])
    print(f"uhes_planejadas: {len(estudos)} estudos")
    if len(pontos) < 35 or len(estudos) < 150:
        raise SystemExit("contagens abaixo do esperado (41 pontos, 201 estudos)")
    (S / "planejadas_bruto.json").write_text(
        json.dumps({"pontos": pontos, "estudos": estudos}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
