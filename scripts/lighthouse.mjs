// Corre Lighthouse 3 veces por página y por dispositivo (celular y escritorio) contra una base
// y deja los JSON y un resumen con la mediana. Uso:
//   node scripts/lighthouse.mjs <base> <carpeta-salida> [corridas]
// Ej.: node scripts/lighthouse.mjs https://accelerate.com.ar ../notas/rendimiento/antes 3
// Usa el Chromium de Playwright (ya es dependencia) y corre de a una (pesa ~500 MB).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';

const [base, salida, corridasArg] = process.argv.slice(2);
if (!base || !salida) {
	console.error('Uso: node scripts/lighthouse.mjs <base> <carpeta-salida> [corridas]');
	process.exit(1);
}
const corridas = Number(corridasArg ?? 3);
const paginas = ['/', '/auditoria', '/legal'];
const dispositivos = { celular: undefined, escritorio: desktopConfig };
const categorias = ['performance', 'accessibility', 'best-practices', 'seo'];
const metricas = [
	'first-contentful-paint',
	'largest-contentful-paint',
	'total-blocking-time',
	'cumulative-layout-shift',
	'speed-index',
];

mkdirSync(salida, { recursive: true });
const mediana = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const resumen = [];

for (const pagina of paginas) {
	for (const [disp, config] of Object.entries(dispositivos)) {
		const filas = [];
		for (let i = 1; i <= corridas; i++) {
			const chrome = await chromeLauncher.launch({
				chromePath: chromium.executablePath(),
				chromeFlags: ['--headless=new', '--no-sandbox'],
			});
			try {
				const r = await lighthouse(
					base + pagina,
					{ port: chrome.port, output: 'json', logLevel: 'error' },
					config,
				);
				const lhr = r.lhr;
				const nombre = `${pagina === '/' ? 'inicio' : pagina.slice(1)}-${disp}-${i}.json`;
				writeFileSync(join(salida, nombre), r.report);
				const fila = {};
				for (const c of categorias) fila[c] = Math.round((lhr.categories[c]?.score ?? 0) * 100);
				for (const m of metricas) fila[m] = lhr.audits[m]?.numericValue ?? NaN;
				filas.push(fila);
				console.log(`${pagina} ${disp} #${i}: perf ${fila.performance}, LCP ${Math.round(fila['largest-contentful-paint'])} ms`);
			} finally {
				await chrome.kill();
			}
		}
		const med = { pagina, disp };
		for (const k of [...categorias, ...metricas]) med[k] = mediana(filas.map((f) => f[k]));
		resumen.push(med);
	}
}

const cab = '| Página | Disp. | Perf | A11y | BP | SEO | FCP | LCP | TBT | CLS | SI |';
const sep = '|---|---|---|---|---|---|---|---|---|---|---|';
const ms = (x) => `${(x / 1000).toFixed(2)} s`;
const lineas = resumen.map(
	(r) =>
		`| ${r.pagina} | ${r.disp} | ${r.performance} | ${r.accessibility} | ${r['best-practices']} | ${r.seo} | ` +
		`${ms(r['first-contentful-paint'])} | ${ms(r['largest-contentful-paint'])} | ` +
		`${Math.round(r['total-blocking-time'])} ms | ${r['cumulative-layout-shift'].toFixed(3)} | ${ms(r['speed-index'])} |`,
);
const md = `Lighthouse contra ${base}, mediana de ${corridas} corridas (${new Date().toISOString()}).\n\n${cab}\n${sep}\n${lineas.join('\n')}\n`;
writeFileSync(join(salida, 'RESUMEN.md'), md);
writeFileSync(join(salida, 'resumen.json'), JSON.stringify(resumen, null, 2));
console.log(md);
