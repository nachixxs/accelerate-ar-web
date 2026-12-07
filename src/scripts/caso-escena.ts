// Escenas del caso atadas al scroll (los prototipos de #caso). Cada [data-caso-escena] es una pista alta con un escenario
// sticky adentro (caso/Escena.astro): acá se calcula cuánto se recorrió (--avance, de 0 a 1), qué paso toca
// (data-paso) y, para cada pieza con data-ver="n" o "n-m", si su paso todavía no llegó, es ahora o ya pasó
// (data-estado = antes, ahora o despues). El CSS de cada mecánica anima con eso.
// data-intro (en pasos, puede ser fracción): un tramo de scroll antes del primer paso en el que la escena lleva
// data-en-intro (la intro de la sección se ve en el escenario y se funde con el primer paso).
// [data-riel]: la línea de tiempo como control (role="slider"): tocarla o arrastrarla lleva al paso más cercano
// (data-en, la posición de cada paso de 0 a 1) y con flechas, Inicio y Fin se va de a un paso. Lleva el scroll hasta
// el medio del paso, suave salvo con movimiento reducido.
// Sin JS no se agrega escena--viva: la pista no se estira y cada mecánica se ve completa y quieta. Con movimiento
// reducido corre igual (es lo que cambia de pantalla), y el CSS deja solo fundidos.
// --vp, el alto de la ventana con el que se arma la pista, se congela en px (Nacho, 07/12): en el celular la barra del
// navegador aparece al volver a subir y, donde 100svh la sigue (navegadores dentro de una app), la pista se acortaba ~6
// veces lo que mide la barra y la página saltaba. Solo se vuelve a medir si cambia el ancho (girar el teléfono) o el alto
// cambia más de lo que mide una barra (una ventana de escritorio que se agranda).
const BARRA = 160;
let sonda: HTMLElement | null = null;
// Lo que mide 100svh ahora, con una sonda fija e invisible (medirlo sobre la pista la cambiaría de largo).
function altoVentana() {
	if (!sonda) {
		sonda = document.createElement('div');
		sonda.setAttribute('aria-hidden', 'true');
		sonda.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
		document.body.append(sonda);
	}
	return sonda.offsetHeight || innerHeight;
}

export function escenas() {
	for (const el of document.querySelectorAll<HTMLElement>('[data-caso-escena]')) {
		if (el.classList.contains('escena--viva')) continue;
		const pasos = Number(el.dataset.pasos) || 1;
		const intro = Number(el.dataset.intro) || 0;
		const piezas = [...el.querySelectorAll<HTMLElement>('[data-ver]')].map((p) => {
			const [a, b = a] = (p.dataset.ver ?? '0').split('-').map(Number);
			return { p, a, b };
		});
		el.classList.add('escena--viva');
		const escenario = el.querySelector<HTMLElement>('.escena__escenario');
		let vista = { ancho: 0, alto: 0 };
		const congelar = (alto = altoVentana()) => {
			vista = { ancho: innerWidth, alto };
			el.style.setProperty('--vp', `${alto}px`);
		};
		congelar();

		// Las capas de cada paso están escondidas (fuera de la pantalla o transparentes) y la carga diferida no las pide a
		// tiempo: cuando la escena se acerca, se piden todas de una.
		const cerca = new IntersectionObserver(
			([e]) => {
				if (!e.isIntersecting) return;
				for (const img of el.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')) img.loading = 'eager';
				cerca.disconnect();
			},
			{ rootMargin: '150% 0px' },
		);
		cerca.observe(el);

		const riel = el.querySelector<HTMLElement>('[data-riel]');
		let pendiente = false;
		let destino: number | null = null;
		const medir = () => {
			pendiente = false;
			const r = el.getBoundingClientRect();
			// El escenario se suelta cuando su borde de abajo llega al final de la pista: el recorrido es la pista menos el
			// escenario, no menos la ventana (con la barra recogida, la ventana es más alta que el escenario).
			const recorrido = r.height - vista.alto;
			const avance = recorrido > 0 ? Math.min(1, Math.max(0, -r.top / recorrido)) : 0;
			el.style.setProperty('--avance', avance.toFixed(4));
			// data-suelta: el escenario no está fijo (entra, sale o se pasó de largo con un scroll rápido). Ahí la escena no
			// anima, queda en su estado: sin restos de un paso a medio fundir al volver rápido (Nacho, en su iPhone).
			const suelta = Math.abs(escenario?.getBoundingClientRect().top ?? 0) > 1;
			// Las transiciones que ya corrían (de pasos por los que pasó volando) siguen aunque el CSS las corte: se terminan.
			if (suelta && !el.hasAttribute('data-suelta'))
				for (const a of el.getAnimations({ subtree: true })) if ('transitionProperty' in a) a.finish();
			el.toggleAttribute('data-suelta', suelta);
			const crudo = avance * (pasos + intro) - intro;
			el.toggleAttribute('data-en-intro', crudo < 0);
			const paso = Math.min(pasos - 1, Math.max(0, Math.floor(crudo)));
			if (paso === destino) destino = null;
			if (el.dataset.paso === String(paso)) return;
			// Hacia dónde va (el CSS cambia de pantalla distinto al avanzar y al volver).
			if (el.dataset.paso) el.dataset.dir = paso > Number(el.dataset.paso) ? 'adelante' : 'atras';
			el.dataset.paso = String(paso);
			for (const { p, a, b } of piezas) p.dataset.estado = paso < a ? 'antes' : paso > b ? 'despues' : 'ahora';
			if (riel) {
				riel.setAttribute('aria-valuenow', String(paso + 1));
				riel.setAttribute('aria-valuetext', riel.dataset.textos?.split('|')[paso] ?? String(paso + 1));
			}
		};
		const pedir = () => {
			if (pendiente) return;
			pendiente = true;
			requestAnimationFrame(medir);
		};
		addEventListener('scroll', pedir, { passive: true });
		addEventListener('resize', () => {
			const alto = altoVentana();
			if (innerWidth !== vista.ancho || Math.abs(alto - vista.alto) > BARRA) congelar(alto);
			pedir();
		});
		medir();

		if (!riel) continue;
		// El medio del paso i, en px de scroll de la página.
		const irA = (i: number, suave: boolean) => {
			destino = Math.min(pasos - 1, Math.max(0, i));
			const recorrido = el.offsetHeight - vista.alto;
			const top = el.getBoundingClientRect().top + scrollY + (recorrido * (intro + destino + 0.5)) / (pasos + intro);
			const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
			scrollTo({ top, behavior: suave && !reducido ? 'smooth' : 'instant' });
		};
		const en = (riel.dataset.en ?? '').split(',').map(Number);
		const cercano = (x: number) => {
			const r = riel.getBoundingClientRect();
			const f = (x - r.left) / r.width;
			return en.reduce((mejor, v, i) => (Math.abs(v - f) < Math.abs(en[mejor] - f) ? i : mejor), 0);
		};
		// Arrastrar va paso a paso sin suavizar (el escenario está fijo: anima el CSS); un toque, al soltar, va suave.
		let arrastre: { paso: number; movio: boolean } | null = null;
		riel.addEventListener('pointerdown', (ev) => {
			if (ev.button !== 0) return;
			riel.setPointerCapture(ev.pointerId);
			arrastre = { paso: cercano(ev.clientX), movio: false };
		});
		riel.addEventListener('pointermove', (ev) => {
			if (!arrastre) return;
			const i = cercano(ev.clientX);
			if (i === arrastre.paso) return;
			arrastre = { paso: i, movio: true };
			irA(i, false);
		});
		riel.addEventListener('pointerup', () => {
			if (arrastre && !arrastre.movio) irA(arrastre.paso, true);
			arrastre = null;
		});
		riel.addEventListener('pointercancel', () => (arrastre = null));
		riel.addEventListener('keydown', (ev) => {
			const actual = destino ?? Number(el.dataset.paso);
			const a = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key];
			const i = a !== undefined ? actual + a : ev.key === 'Home' ? 0 : ev.key === 'End' ? pasos - 1 : null;
			if (i === null) return;
			ev.preventDefault();
			irA(i, true);
		});
	}
}
