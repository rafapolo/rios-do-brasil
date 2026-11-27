#!/usr/bin/env python3
"""Barragens de mineração da ANM e as manchas de inundação do cenário de rompimento.

Sai do lake no beelink (`br_anm_barragens.barragens` e `.manchas_inundacao`) e
vai para o `mineracao_bruto.json`; quem casa com a rede e embute é o mineracao.py.

O que o dado tem de ruim, medido em nov/2026:

  1. **As manchas pesam 200 MB.** São 1.465 polígonos de 788 barragens e 34,9
     milhões de vértices, desenhados de raster -- degrau de pixel e 804
     geometrias inválidas. A página não leva isso. Aqui cada barragem vira UMA
     geometria: simplifica a 0,0005° (~55 m), conserta, une (ST_Union_Agg) e só
     então se corta o que não se enxerga no zoom de estado.
  2. **Uma barragem tem várias manchas** (zona ZAS/ZSS, cenário de falha), e a
     soma da área por linha conta a sobreposição duas vezes. A área da ficha é a
     da união.
  3. **77 mil dos 900 mil vértices da união são lasca**: pedaços de poucos
     pixels e furos (ilhas não inundadas). Saem as partes menores que
     AREA_MIN e os furos, mantendo sempre a maior parte de cada barragem; a
     área da ficha, essa sim, sai da união inteira. Quem lê o desenho vê a
     mancha um pouco maior que o real, por causa dos furos.
  4. **Tolerância de TOL_DESENHO = 0,001° (~110 m)** no anel que vai para a
     página: 90 mil vértices contra 580 mil sem o corte, e a 110 m ainda é
     sub-pixel até o zoom de estado.
  5. **id_nivel_emergencial = -1 é "sem nível"**, não um nível: 834 barragens.
     Em emergência (>= 1) são 65. E `ds_categoria_risco` não é nulo em
     nenhuma das 908.
  6. **Sem unidade declarada** em altura e volume. A conferência: a maior
     barragem do cadastro, Eustáquio (Kinross, Paracatu), declara 519.493.182
     -- m³, como 519 hm³, de um tamanho que um rejeito de ouro daquela mina
     pode ter. A página mostra "volume declarado" em hm³.
"""
import json
import subprocess
import sys
from pathlib import Path

S = Path(__file__).parent
LAKE = "~/rodado/br_anm_barragens"
TOL_UNIAO = 0.0005     # grau; estágio 1, antes de unir
TOL_DESENHO = 0.001    # grau; o anel que vai para a página
AREA_MIN = 1e-6        # grau², ~1,2 hectare; abaixo disso a parte é lasca


def duckdb(sql: str) -> list[dict]:
    out = subprocess.run(["ssh", "beelink", "~/bin/duckdb -json"], input=sql,
                         capture_output=True, text=True, check=False)
    if out.returncode:
        raise SystemExit(out.stderr[-800:])
    txt = out.stdout
    return json.loads(txt[txt.index("[{"):]) if "[{" in txt else []


def main() -> int:
    pontos = duckdb(f"""
        LOAD spatial;
        SELECT id_barragem, nm_barragem AS nome, nm_minerador AS empresa,
               nm_municipio AS mun, sg_estado AS uf, nm_minerio AS minerio,
               ds_categoria_risco AS risco, ds_dano_potencial_associado AS dano,
               ds_situacao_operacional AS situacao, id_nivel_emergencial AS nivel,
               ds_motivo_nivel_emergencial AS motivo, ds_metodo_construtivo AS metodo,
               ds_plano_acao_emergencial AS pae,
               nr_altura_maxima_atual AS altura_m, nr_volume_atual_reservatorio AS volume_m3,
               ST_X(geometria) AS lon, ST_Y(geometria) AS lat
        FROM read_parquet('{LAKE}/barragens/*.parquet')
        ORDER BY id_barragem;""")
    print(f"barragens: {len(pontos)} pontos")
    if len(pontos) < 900:
        raise SystemExit("esperava ~908 barragens na tabela da ANM")

    partes = duckdb(f"""
        LOAD spatial;
        CREATE TEMP TABLE u AS
          SELECT id_barragem,
                 ST_Union_Agg(ST_MakeValid(ST_SimplifyPreserveTopology(geometria, {TOL_UNIAO}))) g
          FROM read_parquet('{LAKE}/manchas_inundacao/*.parquet')
          GROUP BY 1;
        CREATE TEMP TABLE d AS
          SELECT id_barragem, ST_Area(g) AS area_total, unnest(ST_Dump(g)) AS x FROM u;
        CREATE TEMP TABLE p AS
          SELECT id_barragem, area_total, x.geom AS g, ST_Area(x.geom) AS a,
                 row_number() OVER (PARTITION BY id_barragem ORDER BY ST_Area(x.geom) DESC) AS r
          FROM d;
        SELECT id_barragem, area_total, a,
               ST_AsText(ST_SimplifyPreserveTopology(ST_MakePolygon(ST_ExteriorRing(g)), {TOL_DESENHO})) AS wkt
        FROM p WHERE a >= {AREA_MIN} OR r = 1;""")
    partes = [p for p in partes if p["wkt"] and "EMPTY" not in p["wkt"]]
    barr = {p["id_barragem"] for p in partes}
    print(f"manchas: {len(partes)} partes de {len(barr)} barragens")
    (S / "mineracao_bruto.json").write_text(
        json.dumps({"pontos": pontos, "partes": partes}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
