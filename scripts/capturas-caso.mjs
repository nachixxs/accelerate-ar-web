// Chequeos de #caso («Un día en la vete»: la escena atada al scroll con el reloj, el teléfono y el cielo que
// oscurece), a 360, 768 y 1280, de tres maneras: con movimiento, con movimiento reducido y sin JS.
// Con JS recorre la escena parándose en el medio de cada paso y mide lo que una captura no avisa: que el scroll
// llegue a todos los pasos, una sola frase y una sola pantalla del teléfono a la vista (la del paso), el teléfono
// entero dentro de la ventana y sin pisar el texto, el reloj de la barra de estado igual al grande, sin scroll
// horizontal ni errores de consola, y axe en los pasos donde el cielo cambia de color (de día, de tarde, al
// atardecer y de noche: el texto cambia de color con él y el contraste tiene que dar AA en todos).
// Sin JS: la escena no se estira, las frases van todas en lista y el teléfono queda en «Hoy».
import { AxeBuilder } from '@axe-core/playwright';

const ANCHOS = [360, 768, 1280];
const MODOS = ['movimiento', 'reducido', 'sin JS'];
const PASOS_AXE = [0, 4, 5, 7];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// Espera (hasta `ms`) a que el paso esté asentado: una sola frase opaca, la del paso, y la hora de la barra igual a la del reloj.
const asentado = (pagina, ms) =>
	pagina
		.waitForFunction(() => {
			const e = document.querySelector('[data-caso-escena]');
			const opacas = (sel) => [...e.querySelectorAll(sel)].filter((el) => getComputedStyle(el).opacity === '1');
			const frases = opacas('.reloj__frases > li');
			const hora = (sel) => opacas(sel).map((el) => el.textContent.trim()).join('/');
			return frases.length === 1 && frases[0].dataset.ver === e.dataset.paso && hora('.reloj__digitos > *') !== '' && hora('.reloj__digitos > *') === hora('.dia__hh');
		}, null, { timeout: ms, polling: 100 })
		.then(() => true, () => false);

// Espera (hasta `ms`) a que el teléfono quede quieto: ninguna transición de CSS corriendo en `.iph`. En el runner de
// Linux, a veces, cuando se medía todavía bajaba la hoja, la pantalla empujada seguía saliendo o la copia borrosa no
// había terminado su fundido de 0,45 s: «solo las pantallas del paso», «arriba del indicador de inicio» y «nítida»
// fallaban por eso (run 47472153984), no porque la escena quedara mal. Las animaciones infinitas (el halo) no cuentan.
const quieto = (pagina, ms) =>
	pagina
		.waitForFunction(() => {
			const iph = document.querySelector('[data-caso-escena] .iph');
			return !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running' && iph.contains(a.effect?.target ?? null));
		}, null, { timeout: ms, polling: 100 })
		.then(() => true, () => false);

// Lo que se mide parado en un paso.
const medirPaso = (pagina) =>
	pagina.evaluate(() => {
		const e = document.querySelector('[data-caso-escena]');
		const caja = (el) => el.getBoundingClientRect();
		const visibles = (sel) => [...e.querySelectorAll(sel)].filter((el) => getComputedStyle(el).opacity === '1');
		const tel = caja(e.querySelector('.iph'));
		const texto = caja(e.querySelector('.reloj'));
		const pisa = Math.max(0, Math.min(tel.right, texto.right) - Math.max(tel.left, texto.left)) * Math.max(0, Math.min(tel.bottom, texto.bottom) - Math.max(tel.top, texto.top));
		const frases = visibles('.reloj__frases > li');
		// Una pantalla se ve si no está transparente y su captura está sobre la pantalla del teléfono (las que se fueron
		// empujadas o bajaron como hoja quedan opacas, pero afuera).
		const pantalla = caja(e.querySelector('.iph__pantalla'));
		const sobre = (r) => Math.max(0, Math.min(r.right, pantalla.right) - Math.max(r.left, pantalla.left)) * Math.max(0, Math.min(r.bottom, pantalla.bottom) - Math.max(r.top, pantalla.top)) > 0.3 * pantalla.width * pantalla.height;
		const capas = visibles('.capa').filter((c) => sobre(caja(c.querySelector('.capa__img'))));
		// El área segura de abajo: la captura (o la ventana de la que se desliza) termina arriba del indicador de inicio.
		const inicio = caja(e.querySelector('.iph__inicio'));
		const seguro = capas.every((c) => caja(c.querySelector(c.classList.contains('capa--desliza') ? '.capa__img' : '.capa__lienzo')).bottom <= inicio.top + 1);
		const hora = (sel) => visibles(sel).map((el) => el.textContent.trim()).join('/');
		// Quieta en el paso, la pantalla se ve nítida: la copia difuminada de la entrada ya se fundió.
		const nitida = capas.every((c) => [...c.querySelectorAll('.capa__borrosa')].every((b) => +getComputedStyle(b).opacity === 0));
		return {
			paso: e.dataset.paso,
			nitida,
			frases: frases.length,
			fraseDelPaso: frases.length === 1 && frases[0].dataset.ver === e.dataset.paso,
			capas: capas.length,
			// Todas las que se ven son del paso (una hoja sube sobre la pantalla de abajo: se ven las dos). Las capas con
			// un rango («0-1») cuentan para cada paso del rango.
			capaDelPaso: capas.length > 0 && capas.every((c) => { const [a, b = a] = c.dataset.ver.split('-').map(Number); return a <= +e.dataset.paso && +e.dataset.paso <= b; }),
			// Encabezado fijo de 64 px arriba; el giro del teléfono deja 8 px de margen.
			entero: tel.top >= 56 && tel.bottom <= innerHeight + 8 && tel.left >= -8 && tel.right <= innerWidth + 8,
			pisa: Math.round(pisa),
			seguro,
			relojes: [hora('.reloj__digitos > *'), hora('.dia__hh')],
			ancho: document.documentElement.scrollWidth - document.documentElement.clientWidth,
		};
	});

// Cambios de paso que se muestrean cuadro a cuadro (en pasos de la pista; la intro va en negativo): adelante, atrás y
// los que cambian de pantalla con cada entrada (fundido, empuje, hoja).
const TRANSICIONES = [[-0.3, 0.5], [0.5, 1.5], [1.5, 2.5], [2.5, 3.5], [3.5, 4.5], [4.5, 5.5], [6.5, 7.5], [4.5, 3.5], [2.5, 1.5]];

// Salta del paso `de` al `a` y mira cada cuadro durante 1,1 s: cuántos textos del mismo tipo (hora grande, frase con su
// chip, astro, hora de la barra, intro y reloj) se ven a la vez con opacidad > 0,1. Nacho los vio encimados en su iPhone.
const transicion = (pagina, de, a) =>
	pagina.evaluate(async ([de, a]) => {
		const e = document.querySelector('[data-caso-escena]');
		const ir = (f) => scrollTo({ top: e.getBoundingClientRect().top + scrollY + ((e.offsetHeight - innerHeight) * (+e.dataset.intro + f)) / (+e.dataset.pasos + +e.dataset.intro), behavior: 'instant' });
		const cuadro = () => new Promise(requestAnimationFrame);
		ir(de);
		await new Promise((r) => setTimeout(r, 1400));
		ir(a);
		// borrosa: la opacidad más alta de la copia difuminada de una pantalla a la vista (la entrada difuminada, sin filter).
		const peor = { textos: 0, donde: '', fantasma: '', borrosa: 0 };
		const pan = e.querySelector('.iph__pantalla').getBoundingClientRect();
		const op = (el) => +getComputedStyle(el).opacity;
		const sobre = (c) => { const r = c.querySelector('.capa__img').getBoundingClientRect(); return Math.max(0, Math.min(r.right, pan.right) - Math.max(r.left, pan.left)) * Math.max(0, Math.min(r.bottom, pan.bottom) - Math.max(r.top, pan.top)) > 0.3 * pan.width * pan.height; };
		const t0 = performance.now();
		while (performance.now() - t0 < 1100) {
			await cuadro();
			const ms = Math.round(performance.now() - t0);
			const vistos = (sel) => [...e.querySelectorAll(sel)].filter((el) => op(el) > 0.1 && el.checkVisibility({ visibilityProperty: true })).length;
			for (const sel of ['.reloj__digitos > *', '.reloj__frases > li', '.reloj__astro > *', '.dia__hh', '.dia__texto > *']) {
				const n = vistos(sel);
				if (n > peor.textos) Object.assign(peor, { textos: n, donde: `${sel} a los ${ms} ms` });
			}
			// Pantalla doble: una capa a medio fundir (opacidad entre 0,1 y 0,9) con otra a la vista sobre la pantalla, salvo
			// que las dos sean del paso, o que la que se funde sea una hoja sobre la pantalla que se queda (con movimiento
			// reducido la hoja aparece y se va con un fundido).
			const capas = [...e.querySelectorAll('.capa')].filter((c) => op(c) > 0.1 && sobre(c));
			// La copia borrosa de la pantalla que llega, sin esperar a que la capa se vea: en el runner de Linux los cuadros
			// llegan tarde y, cuando la capa pasaba 0,1, la copia ya iba por 0,3 (falso rojo).
			for (const b of e.querySelectorAll('.capa[data-estado="ahora"] .capa__borrosa')) peor.borrosa = Math.max(peor.borrosa, op(b));
			const ahora = (c) => c.dataset.estado === 'ahora';
			const hoja = (c, d) => c.classList.contains('capa--abajo') && ahora(d);
			if (!peor.fantasma && capas.some((c) => op(c) < 0.9 && capas.some((d) => d !== c && !(ahora(c) && ahora(d)) && !hoja(c, d))))
				peor.fantasma = `a los ${ms} ms: ${capas.map((c) => `${c.dataset.ver}=${op(c).toFixed(2)}`).join(', ')}`;
		}
		return peor;
	}, [de, a]);

async function revisarModo(navegador, url, width, modo) {
	const contexto = await navegador.newContext({
		viewport: { width, height: width === 360 ? 740 : width === 768 ? 1024 : 800 },
		reducedMotion: modo === 'reducido' ? 'reduce' : 'no-preference',
		javaScriptEnabled: modo !== 'sin JS',
	});
	const pagina = await contexto.newPage();
	const errores = [];
	pagina.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
	pagina.on('pageerror', (e) => errores.push(String(e)));
	await pagina.goto(url, { waitUntil: 'networkidle' });
	// Con JS, nada se mide antes de que el script de la escena arranque (la marca `escena--viva`).
	if (modo !== 'sin JS') await pagina.waitForSelector('[data-caso-escena].escena--viva', { state: 'attached' });
	const et = `${width} px, ${modo}`;

	if (modo === 'sin JS') {
		const r = await pagina.evaluate(() => {
			const e = document.querySelector('[data-caso-escena]');
			const vistas = (sel) => [...e.querySelectorAll(sel)].filter((el) => el.checkVisibility()).length;
			return {
				viva: e.classList.contains('escena--viva'),
				alto: Math.round(e.getBoundingClientRect().height / innerHeight * 100) / 100,
				frases: [vistas('.reloj__frases > li'), e.querySelectorAll('.reloj__frases > li').length],
				capas: vistas('.capa'),
				ancho: document.documentElement.scrollWidth - document.documentElement.clientWidth,
			};
		});
		await contexto.close();
		return [
			[!r.viva && r.alto < 3, `${et}: la escena no se estira (${r.alto} ventanas de alto)`],
			[r.frases[0] === r.frases[1] && r.frases[0] >= 5, `${et}: las frases del día, todas en lista (${r.frases[0]} de ${r.frases[1]})`],
			[r.capas === 1, `${et}: el teléfono muestra una sola pantalla, «Hoy» (${r.capas})`],
			[r.ancho === 0, `${et}: sin scroll horizontal (${r.ancho} px)`],
		];
	}

	const { pasos, intro } = await pagina.evaluate(() => {
		const e = document.querySelector('[data-caso-escena]');
		return { pasos: +e.dataset.pasos, intro: +(e.dataset.intro ?? 0) };
	});
	// Lleva el scroll a una posición de la pista medida en pasos (la intro va antes del paso 0).
	const irA = (enPasos) =>
		pagina.evaluate(([f]) => {
			const e = document.querySelector('[data-caso-escena]');
			scrollTo({ top: e.getBoundingClientRect().top + scrollY + (e.offsetHeight - innerHeight) * f, behavior: 'instant' });
		}, [(intro + enPasos) / (pasos + intro)]);

	// La intro (la pastilla, el título y la frase) se ve al entrar en el escenario, entera y sin pisar el teléfono.
	await irA(-intro / 2);
	// Como en los pasos: se espera (hasta 3 s) a que la intro quede opaca y el reloj apagado, en vez de un tiempo fijo.
	await pagina
		.waitForFunction(() => {
			const e = document.querySelector('[data-caso-escena]');
			return getComputedStyle(e.querySelector('.dia__intro')).opacity === '1' && getComputedStyle(e.querySelector('.reloj')).opacity === '0';
		}, null, { timeout: 3000, polling: 100 })
		.catch(() => {});
	const enIntro = await pagina.evaluate(() => {
		const e = document.querySelector('[data-caso-escena]');
		const i = e.querySelector('.dia__intro');
		const a = i.getBoundingClientRect();
		const t = e.querySelector('.iph').getBoundingClientRect();
		const pisa = Math.max(0, Math.min(a.right, t.right) - Math.max(a.left, t.left)) * Math.max(0, Math.min(a.bottom, t.bottom) - Math.max(a.top, t.top));
		const [oi, or] = [getComputedStyle(i).opacity, getComputedStyle(e.querySelector('.reloj')).opacity];
		return { marca: e.hasAttribute('data-en-intro'), opaca: oi === '1' && or === '0', intro: oi, reloj: or, scroll: Math.round(scrollY), adentro: a.top >= 64 && a.bottom <= innerHeight && t.bottom <= innerHeight + 8, pisa: Math.round(pisa) };
	});

	const medidas = [];
	const axe = [];
	for (let i = 0; i < pasos; i++) {
		await irA(i + 0.5);
		await pagina.waitForTimeout(1200); // las transiciones más largas (cielo, giro del teléfono) duran 1 s
		// En el runner de Linux el paso a veces no quedó asentado (sigue fundiendo o el script no recalculó): se espera a que
		// la frase del paso esté a la vista y las dos horas coincidan; si no llega, un empujón de 1 px al scroll y otra espera.
		// Después se mide igual que siempre: si nunca se asienta, el chequeo falla.
		if (!(await asentado(pagina, 3000))) {
			await pagina.evaluate(() => { scrollBy(0, 1); scrollBy(0, -1); });
			await asentado(pagina, 3000);
		}
		await quieto(pagina, 3000);
		const medida = await medirPaso(pagina);
		medidas.push(medida);
		if (modo === 'movimiento' && width !== 768 && PASOS_AXE.includes(i)) {
			const r = await new AxeBuilder({ page: pagina }).include('#caso').withTags(TAGS).analyze();
			axe.push(`${i}:${r.violations.length ? r.violations.map((v) => `${v.id}x${v.nodes.length}`).join('+') : 0}`);
		}
	}
	// Desde la noche (paso 7), volver rápido (en 20 cuadros, pasando por todos los pasos) hasta que la escena asoma por
	// abajo de la ventana: a los 4 cuadros ya está la intro, con el cielo de día, sin restos de los pasos a medio fundir
	// (Nacho los vio en su iPhone al subir rápido).
	const restos = await pagina.evaluate(async () => {
		const e = document.querySelector('[data-caso-escena]');
		const desde = scrollY;
		const hasta = e.getBoundingClientRect().top + scrollY - innerHeight * 0.5;
		for (let k = 1; k <= 20; k++) {
			scrollTo({ top: desde + ((hasta - desde) * k) / 20, behavior: 'instant' });
			await new Promise(requestAnimationFrame);
		}
		for (let k = 0; k < 4; k++) await new Promise(requestAnimationFrame);
		const op = (s) => +getComputedStyle(e.querySelector(s)).opacity;
		const cv = document.createElement('canvas').getContext('2d');
		cv.fillStyle = getComputedStyle(e.querySelector('.dia__cielo')).backgroundColor;
		cv.fillRect(0, 0, 1, 1);
		return { suelta: e.hasAttribute('data-suelta'), reloj: op('.reloj'), intro: op('.dia__intro'), cielo: [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3).join(' ') };
	});
	// WebKit (Safari) se caía con la transición de filter en las capas del teléfono (bisección en la CI, 03/12): ninguna
	// pieza del teléfono anima filter (ni `all`, que lo incluye).
	const conFilter = await pagina.evaluate(() => [...document.querySelectorAll('[data-caso-escena] .iph *')]
		.filter((el) => {
			const s = getComputedStyle(el);
			const durs = s.transitionDuration.split(',').map(parseFloat);
			return s.transitionProperty.split(',').some((p, i) => ['filter', 'all'].includes(p.trim()) && durs[i % durs.length] > 0);
		})
		.map((el) => el.className).slice(0, 3));
	const cambios = [];
	for (const [de, a] of TRANSICIONES) cambios.push({ de, a, ...(await transicion(pagina, de, a)) });
	// La línea de tiempo: tocar el punto del paso 4 lleva a ese paso, y con el teclado (Inicio y cuatro flechas) también.
	const estado = () => pagina.evaluate(() => {
		const e = document.querySelector('[data-caso-escena]');
		const r = e.querySelector('[data-riel]');
		return { paso: e.dataset.paso, ahora: r.getAttribute('aria-valuenow'), texto: r.getAttribute('aria-valuetext') };
	});
	const punto = await pagina.evaluate(() => {
		const r = document.querySelector('[data-riel]');
		const c = r.getBoundingClientRect();
		return { x: c.left + c.width * +r.dataset.en.split(',')[4], y: c.top + c.height / 2, alto: Math.round(c.height) };
	});
	await pagina.mouse.click(punto.x, punto.y);
	await pagina.waitForTimeout(1600);
	const tocado = await estado();
	await pagina.focus('[data-riel]');
	await pagina.keyboard.press('Home');
	await pagina.waitForTimeout(1600);
	const inicio = await estado();
	for (let k = 0; k < 4; k++) await pagina.keyboard.press('ArrowRight');
	await pagina.waitForTimeout(1600);
	const teclado = await estado();
	// Arrastrar sobre la línea del punto 4 al 6 deja el paso 6.
	const x6 = await pagina.evaluate(() => { const r = document.querySelector('[data-riel]'); const c = r.getBoundingClientRect(); return c.left + c.width * +r.dataset.en.split(',')[6]; });
	await pagina.mouse.move(punto.x, punto.y);
	await pagina.mouse.down();
	await pagina.mouse.move(x6, punto.y, { steps: 8 });
	await pagina.mouse.up();
	await pagina.waitForTimeout(1200);
	const arrastrado = await estado();
	await contexto.close();
	const malos = (f) => medidas.flatMap((m, i) => (f(m) ? [] : [i])).join(',') || 'ninguno';
	const chequeos = [
		[enIntro.marca && enIntro.opaca && enIntro.adentro && enIntro.pisa === 0, `${et}: la intro se ve al entrar en el escenario, entera y sin pisar el teléfono (${JSON.stringify(enIntro)})`],
		[medidas.every((m, i) => m.paso === String(i)), `${et}: el scroll llega a los ${pasos} pasos (${medidas.map((m) => m.paso).join('')})`],
		[medidas.every((m) => m.fraseDelPaso), `${et}: una sola frase a la vista y es la del paso (fallan: ${malos((m) => m.fraseDelPaso)}${medidas.filter((m) => !m.fraseDelPaso).map((m) => ` · paso ${m.paso}: ${m.frases} frases`).join('')})`],
		[medidas.every((m) => m.capaDelPaso), `${et}: en el teléfono se ven solo las pantallas del paso (fallan: ${malos((m) => m.capaDelPaso)})`],
		[medidas.every((m) => m.entero && m.pisa === 0), `${et}: el teléfono entero en la ventana y sin pisar el texto (fallan: ${malos((m) => m.entero && m.pisa === 0)})`],
		[medidas.every((m) => m.seguro), `${et}: la pantalla termina arriba del indicador de inicio (fallan: ${malos((m) => m.seguro)})`],
		[medidas.every((m) => m.relojes[0] === m.relojes[1] && m.relojes[0] !== ''), `${et}: la hora de la barra de estado es la del reloj grande (fallan: ${malos((m) => m.relojes[0] === m.relojes[1])}${medidas.filter((m) => m.relojes[0] !== m.relojes[1]).map((m) => ` · paso ${m.paso}: «${m.relojes[0]}» vs «${m.relojes[1]}»`).join('')})`],
		[cambios.every((c) => c.textos <= 1), `${et}: al cambiar de paso, el texto que sale se va antes de que entre el nuevo (nunca dos con opacidad > 0,1; fallan: ${cambios.filter((c) => c.textos > 1).map((c) => `${c.de}→${c.a}: ${c.textos} en ${c.donde}`).join(' · ') || 'ninguno'})`],
		[restos.suelta && restos.reloj === 0 && restos.intro === 1 && restos.cielo === '255 255 255', `${et}: al volver rápido desde la noche, la escena asoma ya en la intro y de día, sin restos (${JSON.stringify(restos)})`],
		[conFilter.length === 0, `${et}: ninguna pieza del teléfono tiene transición de filter, que tiraba WebKit (${conFilter.join(' · ') || 'ninguna'})`],
		[cambios.every((c) => !c.fantasma), `${et}: al cambiar de paso, una pantalla por vez en el teléfono (ninguna a medio fundir sobre otra; fallan: ${cambios.filter((c) => c.fantasma).map((c) => `${c.de}→${c.a} ${c.fantasma}`).join(' · ') || 'ninguno'})`],
		[medidas.every((m) => m.nitida), `${et}: quieta en el paso, la pantalla se ve nítida (fallan: ${malos((m) => m.nitida)})`],
		// Con movimiento, la pantalla que entra por fundido (pasos 4 y 5) o como hoja (paso 1) llega difuminada: una copia
		// chica estirada encima que se funde con opacity, sin filter (Nacho la pidió; el filter animado tiraba WebKit). Con
		// movimiento reducido, nunca.
		modo === 'movimiento'
			? [cambios.filter((c) => [1.5, 4.5, 5.5].includes(c.a)).every((c) => c.borrosa >= 0.5), `${et}: la pantalla que entra por fundido o como hoja llega difuminada (${cambios.filter((c) => [1.5, 4.5, 5.5].includes(c.a)).map((c) => `${c.de}→${c.a}: ${c.borrosa.toFixed(2)}`).join(' · ')})`]
			: [cambios.every((c) => c.borrosa === 0), `${et}: con movimiento reducido ninguna pantalla entra difuminada (${cambios.map((c) => c.borrosa.toFixed(2)).join(' ')})`],
		[medidas.every((m) => m.ancho === 0) && errores.length === 0, `${et}: sin scroll horizontal ni errores de consola (${errores.length ? errores.join(' | ') : 'ninguno'})`],
	];
	chequeos.push(
		[tocado.paso === '4' && tocado.ahora === '5' && punto.alto >= 44, `${et}: tocar el punto 4 de la línea de tiempo lleva al paso 4 (paso ${tocado.paso}, «${tocado.texto}», riel de ${punto.alto} px)`],
		[inicio.paso === '0' && teclado.paso === '4' && teclado.ahora === '5', `${et}: con el teclado, Inicio va al paso 0 y cuatro flechas al 4 (${inicio.paso} → ${teclado.paso})`],
		[arrastrado.paso === '6', `${et}: arrastrar sobre la línea del punto 4 al 6 lleva al paso 6 (paso ${arrastrado.paso})`],
	);
	if (axe.length) chequeos.push([axe.every((a) => a.endsWith(':0')), `${et}: axe en los pasos ${PASOS_AXE.join(', ')} (${axe.join(' ')})`]);
	return chequeos;
}

// Celulares de verdad y apaisado, con movimiento. El review vio el teléfono salirse 2 a 6 px a 390-430 y 20 px a 320x568,
// y medir 15 a 30 px en apaisado: acá tiene que medir al menos el ancho de la tabla (90 px en el 320x568, donde el texto
// se lleva casi todo el alto) y quedar entero en la ventana, sin el margen de 8 px del giro. En cada paso, además: el fondo de la pista igual al cielo (en el iPhone, con la barra de Safari recogida,
// asomaba una franja blanca debajo del escenario de 100svh), de noche el anillo claro que separa el teléfono del cielo,
// y el halo del toque apagado mientras espera al dedo (con `fill: both` se veía quieto toda la demora).
const VISTAS = [[390, 844, 230], [430, 932, 260], [320, 568, 90], [844, 390, 120], [667, 375, 120]];

async function revisarVista(navegador, url, [width, height, minimo]) {
	const contexto = await navegador.newContext({ viewport: { width, height }, reducedMotion: 'no-preference' });
	const pagina = await contexto.newPage();
	await pagina.goto(url, { waitUntil: 'networkidle' });
	await pagina.waitForSelector('[data-caso-escena].escena--viva', { state: 'attached' });
	const et = `${width}x${height}, movimiento`;
	const { pasos, intro } = await pagina.evaluate(() => {
		const e = document.querySelector('[data-caso-escena]');
		return { pasos: +e.dataset.pasos, intro: +(e.dataset.intro ?? 0) };
	});
	const medidas = [];
	for (let i = 0; i < pasos; i++) {
		const halo = await pagina.evaluate(async ([f]) => {
			const e = document.querySelector('[data-caso-escena]');
			scrollTo({ top: e.getBoundingClientRect().top + scrollY + (e.offsetHeight - innerHeight) * f, behavior: 'instant' });
			await new Promise((r) => setTimeout(r, 150)); // los toques esperan 0,5 s o más
			return Math.max(0, ...[...e.querySelectorAll('.capa[data-estado="ahora"] .pulsar__halo')].map((h) => +getComputedStyle(h).opacity));
		}, [(intro + i + 0.5) / (pasos + intro)]);
		await pagina.waitForTimeout(1200);
		await asentado(pagina, 3000);
		medidas.push({
			halo,
			...(await pagina.evaluate(() => {
				const e = document.querySelector('[data-caso-escena]');
				const t = e.querySelector('.iph').getBoundingClientRect();
				const sombra = getComputedStyle(e.querySelector('.iph__canto')).boxShadow;
				return {
					paso: e.dataset.paso,
					ancho: Math.round(t.width),
					margen: Math.floor(Math.min(t.top - 56, innerHeight - t.bottom, t.left, innerWidth - t.right)),
					franja: getComputedStyle(e).backgroundColor === getComputedStyle(e.querySelector('.dia__cielo')).backgroundColor,
					noche: +getComputedStyle(e).getPropertyValue('--noche') >= 0.5,
					anillo: /rgba?\((?!0, 0, 0, 0\))[^)]*\) 0px 0px 0px 1px/.test(sombra),
				};
			})),
		});
	}
	await contexto.close();
	const malos = (f) => medidas.flatMap((m, i) => (f(m) ? [] : [i])).join(',') || 'ninguno';
	return [
		[medidas.every((m, i) => m.paso === String(i)), `${et}: el scroll llega a los ${pasos} pasos (${medidas.map((m) => m.paso).join('')})`],
		[medidas.every((m) => m.ancho >= minimo && m.margen >= 0), `${et}: el teléfono se lee (${minimo} px o más) y queda entero en la ventana (ancho ${medidas.map((m) => m.ancho).join('/')}, margen ${medidas.map((m) => m.margen).join('/')})`],
		[medidas.every((m) => m.franja), `${et}: el fondo de la pista es el del cielo, sin franja blanca abajo (fallan: ${malos((m) => m.franja)})`],
		[medidas.every((m) => m.anillo === m.noche), `${et}: de noche, y solo de noche, el anillo claro separa el teléfono del cielo (fallan: ${malos((m) => m.anillo === m.noche)})`],
		[medidas.every((m) => m.halo === 0), `${et}: el halo del toque no se ve mientras espera al dedo (${medidas.map((m) => m.halo.toFixed(2)).join(' ')})`],
	];
}

// La barra del navegador del celular (Nacho, 07/12): al volver a subir aparece y la ventana pierde ~56 px de alto. Donde
// las unidades de la ventana la siguen (un navegador dentro de una app, o este emulador), la pista medida en svh se
// acortaba ~335 px y la página saltaba con la escena achicándose. Un cambio de alto chico no tiene que mover nada: ni
// el largo de la pista, ni lo que se ve arriba de la ventana, ni el paso de la escena.
export async function revisarBarra(navegador, url) {
	const [w, h, barra] = [390, 844, 56];
	const contexto = await navegador.newContext({ viewport: { width: w, height: h }, reducedMotion: 'no-preference' });
	const pagina = await contexto.newPage();
	await pagina.goto(url, { waitUntil: 'networkidle' });
	await pagina.waitForSelector('[data-caso-escena].escena--viva', { state: 'attached' });
	const et = `${w}x${h}, la barra del navegador aparece (-${barra} px)`;
	const foto = () => pagina.evaluate(() => {
		const e = document.querySelector('[data-caso-escena]');
		return { pista: e.offsetHeight, sigue: Math.round(document.querySelector('#caso').nextElementSibling.getBoundingClientRect().top), paso: e.dataset.paso };
	});
	const cambiar = async (alto) => {
		await pagina.setViewportSize({ width: w, height: alto });
		await pagina.waitForTimeout(300);
		return foto();
	};
	// Pasada la sección, con la siguiente a media pantalla.
	await pagina.evaluate(() => scrollTo({ top: document.querySelector('#caso').nextElementSibling.getBoundingClientRect().top + scrollY - innerHeight / 2, behavior: 'instant' }));
	await pagina.waitForTimeout(300);
	const [a, b] = [await foto(), await cambiar(h - barra)];
	// En el medio del paso 3, la barra se va y vuelve.
	await cambiar(h);
	await pagina.evaluate(() => {
		const e = document.querySelector('[data-caso-escena]');
		const [pasos, intro] = [+e.dataset.pasos, +(e.dataset.intro ?? 0)];
		const recorrido = e.offsetHeight - e.querySelector('.escena__escenario').offsetHeight;
		scrollTo({ top: e.getBoundingClientRect().top + scrollY + (recorrido * (intro + 3.5)) / (pasos + intro), behavior: 'instant' });
	});
	await pagina.waitForTimeout(300);
	const pasosVistos = [(await foto()).paso, (await cambiar(h - barra)).paso, (await cambiar(h)).paso];
	await contexto.close();
	return [
		[a.pista === b.pista, `${et}: la pista del caso no cambia de largo (${a.pista} → ${b.pista} px)`],
		[Math.abs(a.sigue - b.sigue) <= 1, `${et}: pasado el caso, la página no salta (la sección siguiente, ${a.sigue} → ${b.sigue} px)`],
		[pasosVistos.every((p) => p === '3'), `${et}: en el medio de un paso, la escena no cambia de paso (${pasosVistos.join(' → ')})`],
	];
}

export async function revisarCasoVete(navegador, url) {
	const inicio = Date.now();
	const casos = await Promise.all([
		...ANCHOS.flatMap((w) => MODOS.map((modo) => revisarModo(navegador, url, w, modo))),
		...VISTAS.map((v) => revisarVista(navegador, url, v)),
		revisarBarra(navegador, url),
	]);
	return { chequeos: casos.flat(), ms: Date.now() - inicio };
}
