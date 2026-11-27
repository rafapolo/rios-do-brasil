#!/usr/bin/env python3
"""Usinas hidrelétricas do SIGEL da Aneel (UHE, PCH e CGH), do lake no beelink.

Sai em `sigel.parquet`, todas as fases (operação, construção, eixo disponível,
revogada...) numa tabela só, com a origem (`tabela`) marcada. Quem escolhe o que
vira barragem do Rio livre é o baixa_barragens.py (fase "Operação" com potência
fiscalizada) e quem escolhe o que é "planejada" é o planejadas.py.

Por que o SIGEL e não a camada SPR/Aproveitamento_Hidreletrico_AHE do SNIRH: é a
mesma base da Aneel (as coordenadas dos 1.350 casados batem até a 8ª casa), mas o
SIGEL diz a FASE de cada usina e traz o CEG. A comparação medida em nov/2026 está
no README ("Usinas do SIGEL").

Tabelas: `br_aneel_sigel.usinas_uhe`, `usinas_pch`, `usinas_cgh`. A coluna
`geometria` é o eixo do barramento (idêntica a lat_eixo_dec/long_eixo_dec).
"""
import json
import subprocess
import sys
from pathlib import Path

import polars as pl

S = Path(__file__).parent
LAKE = "~/rodado/br_aneel_sigel"
COLS = ("nome, proprietar AS dono, ceg, id_empreendimento, munic_cf AS mun, uf_cf AS uf, "
        "rio, pot_kw, pot_fisc_kw, fase, tipo_ahe, "
        "CAST(inic_oper AS DATE)::VARCHAR AS inic_oper, area_na_max_mont AS area_km2, "
        "vol_na_max_mont AS vol_hm3, ST_X(geometria) AS lon, ST_Y(geometria) AS lat")


def duckdb(sql: str) -> list[dict]:
    out = subprocess.run(["ssh", "beelink", "~/bin/duckdb -json"], input=sql,
                         capture_output=True, text=True, check=False)
    if out.returncode:
        raise SystemExit(out.stderr[-800:])
    txt = out.stdout
    return json.loads(txt[txt.index("[{"):]) if "[{" in txt else []


def main() -> int:
    linhas = []
    for t in ("uhe", "pch", "cgh"):
        r = duckdb(f"LOAD spatial; SELECT '{t.upper()}' AS tabela, {COLS} "
                   f"FROM read_parquet('{LAKE}/usinas_{t}/*.parquet');")
        if not r:
            raise SystemExit(f"br_aneel_sigel.usinas_{t} vazia ou ausente — o dataset ainda está sendo gravado?")
        print(f"usinas_{t}: {len(r)} linhas")
        linhas += r
    df = pl.DataFrame(linhas, infer_schema_length=None)
    df.write_parquet(S / "sigel.parquet")
    op = df.filter((pl.col("fase") == "Operação") & (pl.col("pot_fisc_kw").fill_null(0) > 0))
    print(f"-> sigel.parquet: {df.height} usinas; em operação com potência fiscalizada: {op.height} "
          f"({op['pot_fisc_kw'].sum() / 1e6:.1f} GW)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
