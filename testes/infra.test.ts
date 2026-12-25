/* As três camadas de infraestrutura do cartão Camadas: barragens de mineração com a
 * mancha de inundação (ANM), hidrelétricas planejadas e em estudo (EPE) e hidrelétricas em
 * operação (SIGEL, Aneel). Cada uma liga e desliga, abre ficha ao clique e não pede nada à
 * rede. Arquivo próprio para a rodada paralela se repartir bem. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Page } from "playwright";
import { LENTO, RAIZ, abrir, copiaSondada, fecharTudo, reinicia, roda } from "./comum";

let pg: Page;
let erros: string[];
const externas: string[] = [];

beforeAll(async () => {
  ({ pg, erros } = await abrir(copiaSondada(), { fresco: true }));
  pg.on("request", (r) => { if (!/^(file|data|blob|about):/.test(r.url())) externas.push(r.url()); });
}, LENTO);
afterAll(async () => { await fecharTudo(); });

const BOTOES = { btMin: "legMin", btPlan: "legPlan", btUsi: "legUsi" } as const;

describe("interruptores", () => {
  test("nascem desligados, com a contagem de cada camada", async () => {
    await reinicia(pg);
    expect(erros).toEqual([]);
    for (const bt of Object.keys(BOTOES)) {
      expect(await pg.getAttribute("#" + bt, "aria-pressed"), bt).toBe("false");
    }
    await pg.waitForTimeout(300);
    expect(await pg.textContent("#nMin")).toBe("(908)");
    expect(await pg.textContent("#nPlan")).toMatch(/^\(\d{3}\)$/);
    expect(await pg.textContent("#nUsi")).toMatch(/^\(1\.[3-4]\d\d\)$/);
  });

  test("ligar e desligar mexe no aria, na legenda e nas áreas do mapa, sem rede", async () => {
    await reinicia(pg);
    externas.length = 0;
    const fonte = (id: string) => roda<boolean>(pg, `() => !!window.__testes.map.getSource('${id}')`);
    for (const [bt, leg] of Object.entries(BOTOES)) {
      await pg.click("#" + bt);
      await pg.waitForTimeout(250);
      expect(await pg.getAttribute("#" + bt, "aria-pressed"), bt).toBe("true");
      if (leg) expect(await pg.$eval("#" + leg, (e) => (e as HTMLElement).hidden), leg).toBe(false);
    }
    expect(await fonte("manchas"), "a mancha entra com a mineração").toBe(true);
    expect(await fonte("plan-res"), "o reservatório entra com as planejadas").toBe(true);
    // a ficha vazia cita o que está na tela
    const vazia = (await pg.textContent("#ficha"))!;
    expect(vazia).toContain("uma barragem de mineração");
    expect(vazia).toContain("uma hidrelétrica planejada");
    for (const bt of Object.keys(BOTOES)) await pg.click("#" + bt);
    await pg.waitForTimeout(250);
    expect(await fonte("manchas")).toBe(false);
    expect(await fonte("plan-res")).toBe(false);
    for (const [bt, leg] of Object.entries(BOTOES)) {
      expect(await pg.getAttribute("#" + bt, "aria-pressed"), bt).toBe("false");
      if (leg) expect(await pg.$eval("#" + leg, (e) => (e as HTMLElement).hidden), leg).toBe(true);
    }
    expect(externas, "nenhuma das camadas pede coisa à rede").toEqual([]);
  }, LENTO);
});

/* Clica de verdade no ponto: a câmera vai até ele e a posição de tela sai da própria projeção
 * da biblioteca, então o teste passa pelo alvo(), pela prioridade entre camadas e pelo realce. */
async function clicaEm(bt: string, achar: string, zoom = 9) {
  await reinicia(pg);
  await pg.click("#" + bt);
  const [lon, lat] = await roda<number[]>(pg, `() => { const o = (${achar})(window.__testes); return [o.lon, o.lat]; }`);
  await roda(pg, `() => window.__testes.map.jumpTo({ center: [${lon}, ${lat}], zoom: ${zoom} })`);
  await pg.waitForTimeout(700);
  const p = await roda<{ x: number; y: number }>(pg, `() => window.__testes.map.project([${lon}, ${lat}])`);
  const c = (await pg.locator("#mapa").boundingBox())!;
  await pg.mouse.click(c.x + p.x, c.y + p.y);
  await pg.waitForTimeout(300);
  return (await pg.textContent("#ficha"))!;
}

describe("fichas pelo clique", () => {
  test("barragem de mineração em emergência: empresa, nível, mancha e rio atingido", async () => {
    const f = await clicaEm("btMin", `t => t.MIN.find(m => m.nome === 'Dique B3')`);
    expect(f).toContain("Dique B3");
    expect(f).toContain("EMICON");
    expect(f).toContain("Em emergência, nível 1");
    expect(f).toContain("Mancha de inundação");
    expect(f).toContain("Rio dentro da mancha");
    expect(f).toContain("Rio mais atingido");
    // nível -1 é "sem nível", e a ficha de uma barragem assim não diz que há emergência
    await roda(pg, `() => { const t = window.__testes; t.fichaMineracao(t.MIN.find(m => t.MINB.nivel[m.k] === -1)); }`);
    expect(await pg.textContent("#ficha")).not.toContain("Em emergência");
  }, LENTO);

  test("hidrelétrica planejada: o corte que faria no rio livre, isolado", async () => {
    const f = await clicaEm("btPlan", `t => t.PLAN.find(p => p.nome === 'Marabá')`, 8);
    expect(f).toContain("Marabá");
    expect(f).toContain("hidrelétrica em estudo");
    expect(f).toContain("Rio livre hoje neste pedaço");
    expect(f).toContain("Isolado acima do muro");
    expect(f).toContain("não entra no corte do rio livre");
  }, LENTO);

  test("hidrelétrica em operação: CEG e proprietário do SIGEL", async () => {
    const f = await clicaEm("btUsi", `t => t.USI.find(b => b.nome.startsWith('Itaipu (Parte'))`, 8);
    expect(f).toContain("Itaipu");
    expect(f).toContain("CEG (Aneel)");
    expect(f).toContain("Itaipu Binacional");
  }, LENTO);
});

describe("os dados das camadas", () => {
  test("mineração: 908 barragens, 65 em emergência e manchas para 788", async () => {
    const r = await roda<any>(pg, `() => {
      const t = window.__testes, B = t.MINB;
      return { n: t.MIN.length, emerg: B.nivel.filter(n => n >= 1).length, semNivel: B.nivel.filter(n => n === -1).length,
               comMancha: B.area.filter(a => a != null).length,
               soma: B.area.reduce((s, a) => s + (a || 0), 0) };
    }`);
    expect(r.n).toBe(908);
    expect(r.emerg).toBe(65);
    expect(r.semNivel).toBe(834);
    expect(r.comMancha).toBe(788);
    // ordem de grandeza: a união das manchas de 788 barragens dá alguns milhares de km², não centenas de milhares
    expect(r.soma).toBeGreaterThan(2000);
    expect(r.soma).toBeLessThan(10000);
  });

  test("hidrelétricas: o SIGEL em operação soma ~110 GW, e o que não existe não entra", async () => {
    const r = await roda<any>(pg, `() => {
      const t = window.__testes, B = t.BARRB;
      const nomes = new Set(t.BARR.map(b => b.nome));
      return { usi: t.USI.length, gw: t.USI.reduce((s, b) => s + (B.kw[b.k] || 0), 0) / 1e6,
               nomes: ['São Luiz do Tapajós', 'Marabá', 'Jamanxim'].filter(n => nomes.has(n)) };
    }`);
    expect(r.usi).toBeGreaterThan(1300);
    // ordem de grandeza: ~110 GW hidráulicos no país (UHE ~103); uns poucos pontos ficam a mais de 550 m de rio desenhado
    expect(r.gw).toBeGreaterThan(95);
    expect(r.gw).toBeLessThan(115);
    expect(r.nomes, "projeto que nunca foi construído").toEqual([]);
  });

  test("planejadas: quem já opera no SIGEL não aparece, e todas têm o corte calculado", async () => {
    const r = await roda<any>(pg, `() => {
      const t = window.__testes, P = t.PLANB, B = t.BARRB;
      const chave = c => (c || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const operando = new Set(B.ceg.filter(c => c).map(chave));
      return { n: P.n, jaOperam: P.jaOperam, repetidas: P.ceg.filter(c => c && operando.has(chave(c))).length,
               comCorte: P.acima.filter(a => a != null).length, tipos: P.tipoTab };
    }`);
    expect(r.n).toBeGreaterThan(150);
    expect(r.jaOperam, "as PCH com previsão 2025 que já operam").toBeGreaterThan(10);
    expect(r.repetidas).toBe(0);
    expect(r.comCorte).toBe(r.n);
    expect(r.tipos).toContain("Estudo");
  });
});

describe("fontes", () => {
  const html = readFileSync(`${RAIZ}/index.html`, "utf8");
  const readme = readFileSync(`${RAIZ}/README.md`, "utf8");
  test("a gaveta e o README citam instituição e tabela de cada camada", () => {
    for (const t of ["br_anm_barragens.barragens", "br_anm_barragens.manchas_inundacao", "br_epe_webmap.uhe_planejada",
                     "br_aneel_sigel.usinas_uhe", "Agência Nacional de Mineração", "Empresa de Pesquisa Energética"]) {
      expect(html, `index.html: ${t}`).toContain(t);
    }
    for (const t of ["br_anm_barragens", "br_epe_webmap", "br_aneel_sigel", "SIGEL"]) {
      expect(readme, `README: ${t}`).toContain(t);
    }
    expect(html).toContain("15 conjuntos de dados de 10 instituições");
  });
  test("o endpoint do scraper não vai para a página", () => {
    expect(html).not.toContain("snirh.gov.br/arcgis");
  });
});
