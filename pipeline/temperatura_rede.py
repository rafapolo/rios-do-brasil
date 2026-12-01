#!/usr/bin/env python3
"""Temperatura da água em cada trecho, do modelo DynQual (1980–2019).

Nenhuma base brasileira aberta publica temperatura da água medida em escala
nacional: o serviço de indicadores de qualidade do SNIRH saiu do ar em out/2026
e a série de qualidade da ANA pede cadastro (ver tasks/qualidade-agua.md). O que
existe aberto é modelo. O DynQual (Jones et al., 2023, GMD 16:4481, CC-BY-4.0)
simula a temperatura da água em grade de 5′ (~10 km) para o mundo todo, um
valor por ano e por mês de 1980 a 2019. É o mesmo dado que o mapped.earth usa no
River Pulse.

O que a camada pinta é a VARIAÇÃO: a inclinação de Theil-Sen das 40 médias
anuais, em °C por década — o mesmo estimador do modo Tendência da vazão. A ficha
leva também a média do período e a amplitude sazonal (mês mais quente menos o
mais frio, na média dos 40 anos).

Casar a grade com o trecho: uma célula de 10 km carrega um rio só, o maior que
passa nela, e um córrego ao lado do Paraná não tem a temperatura do Paraná.
Então cada trecho olha as 9 células em volta do seu ponto médio e fica com a
que tem a vazão do DynQual mais parecida com a dele (em log). Trecho sem
nenhuma célula com dado fica sem número — o mar, a borda da grade.

É modelo, não medição, e a página diz isso junto da cor.

Uso:
    # uma vez: os três .nc do Zenodo 14673871 em pipeline/dynqual/ (~2,5 GB, gitignored)
    python3 temperatura_rede.py
    python3 monta_pagina.py
"""
import json
from pathlib import Path

import h5py
import numpy as np

from poluicao import decodifica, geometria_do_mapa
from processa import codifica

S = Path(__file__).parent
DQ = S / "dynqual"
ANUAL = DQ / "waterTemperature_annualAvg_1980_2019.nc"
MENSAL = DQ / "waterTemperature_monthlyAvg_1980_2019.nc"
VAZAO = DQ / "discharge_annualAvg_1980_2019.nc"
ZENODO = "https://zenodo.org/records/14673871"
ANOS = (1980, 2019)
FILL = 1e19

# Recorte da grade: a BHO vai dos Andes ao Atlântico e do Caribe ao Prata.
LON0, LON1, LAT0, LAT1 = -82.0, -28.0, -40.0, 14.0


def recorte(f, var):
    lat, lon = f["lat"][:], f["lon"][:]
    iy = np.where((lat >= LAT0) & (lat <= LAT1))[0]
    ix = np.where((lon >= LON0) & (lon <= LON1))[0]
    return lat[iy], lon[ix], slice(iy[0], iy[-1] + 1), slice(ix[0], ix[-1] + 1)


def le(caminho, var):
    with h5py.File(caminho, "r") as f:
        lat, lon, sy, sx = recorte(f, var)
        a = f[var][:, sy, sx].astype(np.float32)
    a[a > FILL] = np.nan
    return lat, lon, a


def theil_sen(serie):
    """Inclinação mediana de todos os pares, por célula. serie: (anos, celulas)."""
    n = serie.shape[0]
    i, j = np.triu_indices(n, 1)
    out = np.full(serie.shape[1], np.nan, dtype=np.float32)
    for ini in range(0, serie.shape[1], 40_000):
        bloco = serie[:, ini:ini + 40_000]
        inc = (bloco[j] - bloco[i]) / (j - i)[:, None]
        out[ini:ini + 40_000] = np.nanmedian(inc, axis=0)
    return out


def amplitude_sazonal(forma):
    """Mês mais quente menos o mais frio, na climatologia 1980–2019."""
    with h5py.File(MENSAL, "r") as f:
        _, _, sy, sx = recorte(f, "triver")
        v = f["triver"]
        soma = np.zeros((12,) + forma, dtype=np.float64)
        cont = np.zeros((12,) + forma, dtype=np.int16)
        for t in range(v.shape[0]):
            m = v[t, sy, sx].astype(np.float32)
            ok = m < FILL
            soma[t % 12][ok] += m[ok]
            cont[t % 12][ok] += 1
    with np.errstate(invalid="ignore"):
        clim = soma / cont
    return (np.nanmax(clim, axis=0) - np.nanmin(clim, axis=0)).astype(np.float32)


def main():
    for p in (ANUAL, MENSAL, VAZAO):
        if not p.exists():
            raise SystemExit(f"{p.name} ausente — baixe de {ZENODO} para {DQ}/")

    caminho = S / "rede_vazao.json"
    dados = json.loads(caminho.read_text())
    n = dados["n"]
    q = np.array(decodifica(dados["q"]), dtype=float) / 1000.0
    print(f"rede: {n} trechos")

    lat, lon, temp = le(ANUAL, "triver")          # (40, ny, nx), K
    _, _, dis = le(VAZAO, "dis")
    print(f"grade: {temp.shape[1]}×{temp.shape[2]} células, {temp.shape[0]} anos")
    ny, nx = temp.shape[1:]
    media = np.nanmean(temp, axis=0) - 273.15
    disM = np.nanmean(dis, axis=0)
    print("  tendência (Theil-Sen por célula)…")
    tend = theil_sen(temp.reshape(temp.shape[0], -1)).reshape(ny, nx) * 10   # °C/década
    print("  amplitude sazonal (480 meses)…")
    amp = amplitude_sazonal((ny, nx))

    valido = np.isfinite(media) & np.isfinite(tend)
    passo_lat, passo_lon = lat[1] - lat[0], lon[1] - lon[0]

    geoms = geometria_do_mapa(dados)
    tMed = np.zeros(n, dtype=np.int64)    # °C×10 + 1; 0 = sem dado
    tTend = np.zeros(n, dtype=np.int64)   # °C/década ×100
    tAmp = np.zeros(n, dtype=np.int64)    # °C×10
    lq = np.log(np.maximum(q, 1e-3))
    sem = 0
    for k, g in enumerate(geoms):
        p = g.interpolate(0.5, normalized=True)
        cy = int(round((p.y - lat[0]) / passo_lat))
        cx = int(round((p.x - lon[0]) / passo_lon))
        melhor, dist = None, np.inf
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                y, x = cy + dy, cx + dx
                if not (0 <= y < ny and 0 <= x < nx) or not valido[y, x]:
                    continue
                d = abs(np.log(max(disM[y, x], 1e-3)) - lq[k]) + 0.15 * (dy * dy + dx * dx) ** 0.5
                if d < dist:
                    melhor, dist = (y, x), d
        if melhor is None:
            sem += 1
            continue
        y, x = melhor
        tMed[k] = max(1, int(round(media[y, x] * 10)) + 1)
        tTend[k] = int(round(tend[y, x] * 100))
        tAmp[k] = int(round(amp[y, x] * 10)) if np.isfinite(amp[y, x]) else 0

    com = tMed > 0
    print(f"  {com.sum()} trechos com temperatura, {sem} sem célula com dado")
    t = tTend[com] / 100
    print(f"  tendência: mediana {np.median(t):+.2f} °C/déc · p5 {np.percentile(t, 5):+.2f} · "
          f"p95 {np.percentile(t, 95):+.2f} · aquecendo {100 * (t > 0).mean():.0f}%")
    print(f"  média: mediana {np.median(tMed[com] - 1) / 10:.1f} °C · amplitude mediana "
          f"{np.median(tAmp[com]) / 10:.1f} °C")

    dados["tMed"] = codifica(tMed.tolist())
    dados["tTend"] = codifica(tTend.tolist())
    dados["tAmp"] = codifica(tAmp.tolist())
    dados["tFonte"] = {"modelo": "DynQual v1.0 (Jones et al., 2023)", "url": ZENODO,
                       "anos": list(ANOS), "grade": "5′ (~10 km)"}
    caminho.write_text(json.dumps(dados, separators=(",", ":"), ensure_ascii=False))
    print(f"\n-> {caminho} ({caminho.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
