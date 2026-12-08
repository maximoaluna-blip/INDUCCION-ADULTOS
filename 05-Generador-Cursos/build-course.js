#!/usr/bin/env node
// ============================================
// BUILD-COURSE.JS - Constructor de HTML para Plataforma de Formacion de Adultos ASC
// Uso: node build-course.js <nombre-curso>
// Ejemplo: node build-course.js fundamentos-scout
// Sin dependencias externas — solo modulos nativos de Node.js
// ============================================

const fs = require('fs');
const path = require('path');

// --- Rutas ---
const BASE_DIR = __dirname;
const BORRADORES_DIR = path.join(BASE_DIR, 'borradores');
const TEMPLATES_DIR = path.join(BASE_DIR, 'templates');
const OUTPUT_DIR = path.join(BASE_DIR, '..', '02-Plataforma-Web');
const CATALOGO_PATH = path.join(OUTPUT_DIR, 'cursos.json');

// --- Leer argumentos ---
const courseName = process.argv[2];
if (!courseName) {
    console.error('❌ Uso: node build-course.js <nombre-curso>');
    console.error('   Ejemplo: node build-course.js fundamentos-scout');
    console.error('\n   Cursos disponibles en borradores/:');
    try {
        const files = fs.readdirSync(BORRADORES_DIR).filter(f => f.endsWith('.json'));
        files.forEach(f => console.error('   - ' + f.replace('.json', '')));
    } catch (e) { console.error('   (ninguno)'); }
    process.exit(1);
}

// --- Leer JSON del curso ---
const jsonPath = path.join(BORRADORES_DIR, courseName + '.json');
if (!fs.existsSync(jsonPath)) {
    console.error('❌ No se encontró: ' + jsonPath);
    process.exit(1);
}

const course = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
console.log('📖 Leyendo curso: ' + course.title);

// --- Leer templates ---
const renderPlanBuilder = require(path.join(TEMPLATES_DIR, 'render.plan-builder.js'));
const cssContent = fs.readFileSync(path.join(TEMPLATES_DIR, 'styles.css'), 'utf-8');
// El motor se reparte en dos: el nucleo compartido por las 3 lineas (sincronizado
// desde _MOTOR/ del repo raiz) y la extension propia de esta linea. La extension va
// PRIMERO porque ahi se declaran las variables globales; las funciones se hoistean,
// asi que el orden entre ellas no importa. Ver DECISIONES.md ADR-025.
const rutaLinea = path.join(TEMPLATES_DIR, 'engine.linea.js');
const rutaCore = path.join(TEMPLATES_DIR, 'engine.core.js');
const jsEngine = fs.existsSync(rutaCore)
    ? fs.readFileSync(rutaLinea, 'utf-8') + '\n\n' + fs.readFileSync(rutaCore, 'utf-8')
    : fs.readFileSync(path.join(TEMPLATES_DIR, 'engine.js'), 'utf-8');
const SCHEMA_PATH = path.join(BASE_DIR, 'course-schema.json');

// --- Validacion contra course-schema.json ---
// El esquema era hasta ahora un contrato decorativo: ningun proceso lo leia, y el
// checklist pedia marcar "JSON valida contra course-schema.json" sin que existiera el
// mecanismo. Esto lo hace real. Subconjunto de JSON Schema draft-07 suficiente para
// las reglas que estos esquemas declaran (required, type, enum, pattern, minimum,
// maximum, minItems, maxItems, oneOf) y sin dependencias externas.
function validarContraEsquema(dato, esquema, ruta) {
    ruta = ruta || '(raiz)';
    const errs = [];
    if (!esquema || typeof esquema !== 'object') return errs;

    if (esquema.oneOf) {
        const ok = esquema.oneOf.some(sub => validarContraEsquema(dato, sub, ruta).length === 0);
        if (!ok) errs.push(`${ruta}: no coincide con ninguna forma permitida`);
        return errs;
    }

    const tipos = { string: 'string', integer: 'number', number: 'number', boolean: 'boolean' };
    if (esquema.type === 'object') {
        if (typeof dato !== 'object' || dato === null || Array.isArray(dato)) {
            errs.push(`${ruta}: se esperaba un objeto`);
            return errs;
        }
        (esquema.required || []).forEach(k => {
            if (dato[k] === undefined) errs.push(`${ruta}: falta el campo obligatorio "${k}"`);
        });
        Object.keys(esquema.properties || {}).forEach(k => {
            if (dato[k] !== undefined) {
                errs.push(...validarContraEsquema(dato[k], esquema.properties[k], `${ruta}.${k}`));
            }
        });
    } else if (esquema.type === 'array') {
        if (!Array.isArray(dato)) { errs.push(`${ruta}: se esperaba una lista`); return errs; }
        if (esquema.minItems !== undefined && dato.length < esquema.minItems)
            errs.push(`${ruta}: necesita al menos ${esquema.minItems} elementos (tiene ${dato.length})`);
        if (esquema.maxItems !== undefined && dato.length > esquema.maxItems)
            errs.push(`${ruta}: admite maximo ${esquema.maxItems} elementos (tiene ${dato.length})`);
        if (esquema.items) dato.forEach((v, i) => errs.push(...validarContraEsquema(v, esquema.items, `${ruta}[${i}]`)));
    } else if (esquema.type && tipos[esquema.type]) {
        if (typeof dato !== tipos[esquema.type])
            errs.push(`${ruta}: se esperaba ${esquema.type}`);
        if (esquema.type === 'integer' && typeof dato === 'number' && !Number.isInteger(dato))
            errs.push(`${ruta}: se esperaba un entero`);
    }

    if (esquema.enum && !esquema.enum.includes(dato))
        errs.push(`${ruta}: "${dato}" no esta permitido. Valores validos: ${esquema.enum.join(', ')}`);
    if (esquema.pattern && typeof dato === 'string' && !new RegExp(esquema.pattern).test(dato))
        errs.push(`${ruta}: "${dato}" no cumple el formato ${esquema.pattern}`);
    if (esquema.minimum !== undefined && typeof dato === 'number' && dato < esquema.minimum)
        errs.push(`${ruta}: ${dato} es menor que el minimo ${esquema.minimum}`);
    if (esquema.maximum !== undefined && typeof dato === 'number' && dato > esquema.maximum)
        errs.push(`${ruta}: ${dato} es mayor que el maximo ${esquema.maximum}`);

    return errs;
}

// --- Validacion basica ---
function validate(course) {
    const errors = [];
    if (!course.courseId) errors.push('Falta courseId');
    if (!course.title) errors.push('Falta title');
    if (!course.modules || course.modules.length < 3) errors.push('Se necesitan al menos 3 modulos');
    if (!course.achievements) errors.push('Falta achievements');
    if (!course.certificate) errors.push('Falta certificate');

    course.modules.forEach((mod, i) => {
        if (!mod.title) errors.push(`Modulo ${i}: falta title`);
        if (!mod.sections || mod.sections.length === 0) errors.push(`Modulo ${i}: falta sections`);
        if (!mod.isIntro && mod.quiz) {
            if (!mod.quiz.questions || mod.quiz.questions.length < 2)
                errors.push(`Modulo ${mod.id}: quiz necesita al menos 2 preguntas`);
            mod.quiz.questions.forEach((q, qi) => {
                if (q.correctIndex === undefined) errors.push(`Modulo ${mod.id}, pregunta ${qi}: falta correctIndex`);
                if (!q.options || q.options.length < 3) errors.push(`Modulo ${mod.id}, pregunta ${qi}: necesita al menos 3 opciones`);
                (q.options || []).forEach((opt, oi) => {
                    if (/<(strong|em)\b/i.test(opt))
                        errors.push(`Modulo ${mod.id}, pregunta ${qi}, opcion ${oi}: las opciones de quiz no pueden llevar <strong> ni <em> (delatan la respuesta)`);
                });
            });
        }
    });

    return errors;
}

// --- Sesgo de longitud en los quizzes ---
// La opcion correcta no deberia ser la mas larga en mas de la mitad de las preguntas:
// si lo es, se puede aprobar el curso eligiendo siempre la opcion mas larga, sin leer nada.
// Solo cuenta cuando es UNICA mas larga; un empate no es explotable.
function checkSesgoLongitud(course) {
    const stripHtml = (s) => String(s).replace(/<[^>]*>/g, '');
    const culpables = [];
    let total = 0;
    (course.modules || []).forEach(mod => {
        if (!mod.quiz || !mod.quiz.questions) return;
        mod.quiz.questions.forEach((q, qi) => {
            if (!q.options || q.correctIndex === undefined) return;
            total++;
            const lens = q.options.map(o => stripHtml(o).length);
            const otras = lens.filter((_, i) => i !== q.correctIndex);
            const margen = lens[q.correctIndex] - Math.max(...otras);
            if (margen > 0) culpables.push({ mod: mod.id, qi, margen });
        });
    });
    return { total, culpables };
}

// --- Paridad de forma en los quizzes (dos reglas simetricas) ---
// Anadidas el 15-sep-2026 por la auditoria pedagogica del Curso 03 de Politicas
// Transversales. El chequeo de arriba es unilateral -solo mira si la correcta es la
// mas LARGA- y por eso admite dos formas de aprobar sin leer que no veia:
//   (a) el pendulo: al acortar la correcta para pasar ese chequeo, paso a ser la mas
//       CORTA en 8 de 14 preguntas;
//   (b) la oveja negra: la correcta era la unica opcion que empezaba con otra palabra
//       en 6 preguntas, con acierto 6 de 6.
// Estas dos reglas miran la PARIDAD, no el rango: castigan que la forma delate, en
// cualquier direccion. Por eso no se pueden burlar empujando hacia un lado.

// 1. La correcta no puede ser el EXTREMO de longitud, ni por arriba ni por abajo.
//    Simetrica a proposito: el chequeo unilateral de mas arriba provoco el pendulo
//    -al acortar la correcta para pasarlo, paso a ser la mas corta en 8 de 14-.
//    Solo cuenta si es UNICA en el extremo y por un margen visible: una pregunta con
//    dos distractores muy distintos entre si y la correcta en medio no es explotable.
function checkExtremoLongitud(course) {
    const stripHtml = (s) => String(s).replace(/<[^>]*>/g, '');
    const MARGEN = 12;
    const culpables = [];
    let total = 0;
    (course.modules || []).forEach(mod => {
        if (!mod.quiz || !mod.quiz.questions) return;
        mod.quiz.questions.forEach((q, qi) => {
            if (!q.options || q.correctIndex === undefined) return;
            total++;
            const lens = q.options.map(o => stripHtml(o).length);
            const mia = lens[q.correctIndex];
            const otras = lens.filter((_, i) => i !== q.correctIndex);
            const porArriba = mia - Math.max(...otras);
            const porAbajo = Math.min(...otras) - mia;
            if (porArriba >= MARGEN) culpables.push({ mod: mod.id, qi, margen: porArriba, sentido: 'la mas larga' });
            else if (porAbajo >= MARGEN) culpables.push({ mod: mod.id, qi, margen: porAbajo, sentido: 'la mas corta' });
        });
    });
    return { total, culpables };
}

// 2. Paralelismo de apertura: si los distractores comparten su apertura y la correcta
//    -la distinta- se separa antes, se acierta sin leer. Vale igual para la polaridad en
//    preguntas de si/no: dos opciones deben compartir la de la correcta.
//    La apertura se mide hasta 4 palabras (ADR-102): en el Curso 13 los distractores
//    compartian «Proponer al Consejo...» y la correcta no, y la primera palabra sola no
//    lo veia. Si la correcta se separa en la primera palabra, se avisa como siempre (si/no
//    incluido). Si se separa despues, solo cuando los distractores comparten MAS palabras
//    con contenido que la correcta: «nombrar el...» frente a «nombrar la...» no es pista.
const VACIAS_OVEJA = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo', 'al', 'del',
    'de', 'a', 'en', 'por', 'para', 'con', 'que', 'y', 'o', 'ni', 'se', 'le', 'les', 'su', 'sus', 'mi',
    'tu', 'es', 'como', 'pero', 'ya', 'más', 'este', 'esta', 'ese', 'esa']);
function checkOvejaNegra(course) {
    const MAX_PALABRAS = 4;
    const stripHtml = (s) => String(s).replace(/<[^>]*>/g, '');
    const palabras = (s) => stripHtml(s).trim().toLowerCase().replace(/^[^\wáéíóúñ]+/, '')
        .split(/[\s,:.;]+/).filter(Boolean).slice(0, MAX_PALABRAS);
    const comun = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; };
    const culpables = [];
    let total = 0;
    (course.modules || []).forEach(mod => {
        if (!mod.quiz || !mod.quiz.questions) return;
        mod.quiz.questions.forEach((q, qi) => {
            if (!q.options || q.options.length < 3 || q.correctIndex === undefined) return;
            total++;
            const ps = q.options.map(palabras);
            const otras = ps.filter((_, i) => i !== q.correctIndex);
            const correcta = ps[q.correctIndex];
            // Palabras que comparten TODOS los distractores, y hasta donde los acompana la correcta.
            const d = otras.slice(1).reduce((m, o) => Math.min(m, comun(otras[0], o)), otras[0].length);
            const c = Math.min(...otras.map(o => comun(correcta, o)));
            if (d === 0 || c >= d) return;
            const prefijo = otras[0].slice(0, d);
            const conContenido = (ws) => ws.filter(w => !VACIAS_OVEJA.has(w)).length;
            if (c > 0 && conContenido(prefijo) <= conContenido(correcta.slice(0, c))) return;
            culpables.push({ mod: mod.id, qi, correcta: correcta.slice(0, c + 1).join(' '), otras: prefijo.join(' '), palabras: d });
        });
    });
    return { total, culpables };
}

if (fs.existsSync(SCHEMA_PATH)) {
    const esquema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf-8'));
    const errsEsquema = validarContraEsquema(course, esquema);
    if (errsEsquema.length > 0) {
        console.error('❌ El JSON no cumple course-schema.json:');
        errsEsquema.forEach(e => console.error('   - ' + e));
        process.exit(1);
    }
}

const errors = validate(course);
if (errors.length > 0) {
    console.error('❌ Errores de validacion:');
    errors.forEach(e => console.error('   - ' + e));
    process.exit(1);
}

const sesgo = checkSesgoLongitud(course);
if (sesgo.culpables.length * 2 > sesgo.total) {
    console.warn(`⚠️  Sesgo de longitud: la opcion correcta es la mas larga en ${sesgo.culpables.length}/${sesgo.total} preguntas (mas de la mitad).`);
    console.warn('   Se puede aprobar eligiendo siempre la opcion mas larga, sin leer las lecciones.');
    console.warn('   Acorta la correcta (suele traer el "por que" pegado) o dale a cada distractor su propia razon plausible.');
    sesgo.culpables.slice().sort((a, b) => b.margen - a.margen).slice(0, 5)
        .forEach(c => console.warn(`   - Modulo ${c.mod}, pregunta ${c.qi + 1}: +${c.margen} caracteres sobre la siguiente`));
    if (sesgo.culpables.length > 5) console.warn(`   ... y ${sesgo.culpables.length - 5} mas`);
}

const extremo = checkExtremoLongitud(course);
if (extremo.culpables.length > 0) {
    console.warn(`⚠️  La correcta es el extremo de longitud en ${extremo.culpables.length}/${extremo.total} preguntas.`);
    console.warn('   Da igual el sentido: si destaca por tamano, se acierta sin leer.');
    console.warn('   Empareja las tres longitudes alargando o acortando DISTRACTORES, no la correcta.');
    extremo.culpables.slice().sort((a, b) => b.margen - a.margen).slice(0, 5).forEach(c =>
        console.warn(`   - Modulo ${c.mod}, pregunta ${c.qi + 1}: ${c.sentido} por ${c.margen} caracteres`));
    if (extremo.culpables.length > 5) console.warn(`   ... y ${extremo.culpables.length - 5} mas`);
}

const oveja = checkOvejaNegra(course);
if (oveja.culpables.length > 0) {
    console.warn(`⚠️  Oveja negra: en ${oveja.culpables.length}/${oveja.total} preguntas la correcta es la UNICA que empieza distinto (primera palabra o prefijo de hasta 4).`);
    console.warn('   Se acierta sin leer: basta elegir la que no se parece a las otras dos.');
    console.warn('   Que dos opciones compartan la apertura -y la polaridad- de la correcta.');
    oveja.culpables.slice(0, 5).forEach(c =>
        console.warn(`   - Modulo ${c.mod}, pregunta ${c.qi + 1}: las otras dos empiezan por "${c.otras}" (${c.palabras} palabra${c.palabras > 1 ? 's' : ''}) y la correcta por "${c.correcta}"`));
    if (oveja.culpables.length > 5) console.warn(`   ... y ${oveja.culpables.length - 5} mas`);
}
const respaldo = checkRespaldoLeccion(course);
if (respaldo.noEncontrada.length > 0 || respaldo.sinRespaldo.length > 0) {
    if (respaldo.noEncontrada.length > 0) {
        console.warn(`⚠️  Respaldo: en ${respaldo.noEncontrada.length}/${respaldo.total} preguntas la frase de "evidencia" NO esta literal en su leccion.`);
        console.warn('   La respuesta tiene que estar en la leccion: corrige la frase, la pregunta o la leccion.');
        respaldo.noEncontrada.slice(0, 5).forEach(c => console.warn(`   - Modulo ${c.mod}, pregunta ${c.qi + 1}: "${c.ev}..."`));
    }
    if (respaldo.sinRespaldo.length > 0)
        console.warn(`⚠️  Respaldo: ${respaldo.sinRespaldo.length}/${respaldo.total} preguntas sin campo "evidencia".`);
}

// --- Respaldo en la leccion (ADR-162, 22-nov-2026) ---
// Regla del dueno: «se debe garantizar que la respuesta se encuentra en la leccion».
// Cada pregunta anota en `evidencia` la frase LITERAL de su leccion que la contesta
// (el alumno no la ve: el HTML no la incluye). Este chequeo confirma que esa frase
// esta tal cual en el texto de la leccion, sin contar el propio quiz. Avisa, no bloquea,
// como las demas compuertas; el lector a ciegas y el lector con leccion van aparte.
function checkRespaldoLeccion(course) {
    const norm = (s) => String(s).replace(/<[^>]*>/g, ' ').replace(/[«»“”"]/g, '"').replace(/[‘’]/g, "'")
        .replace(/\s+/g, ' ').replace(/ ([,.;:!?)])/g, '$1').trim().toLowerCase();
    const sinRespaldo = [], noEncontrada = [];
    let total = 0;
    (course.modules || []).forEach(mod => {
        if (!mod.quiz || !mod.quiz.questions) return;
        const { quiz, ...resto } = mod;
        const texto = norm(JSON.stringify(resto).replace(/\\n/g, ' ').replace(/\\"/g, '"'));
        mod.quiz.questions.forEach((q, qi) => {
            total++;
            if (!q.evidencia || !String(q.evidencia).trim()) { sinRespaldo.push({ mod: mod.id, qi }); return; }
            if (!texto.includes(norm(q.evidencia))) noEncontrada.push({ mod: mod.id, qi, ev: String(q.evidencia).slice(0, 70) });
        });
    });
    return { total, sinRespaldo, noEncontrada };
}


// --- Departamentos colombianos ---
const DEPARTAMENTOS = [
    'Amazonas', 'Antioquia', 'Arauca', 'Atlántico', 'Bogotá D.C.', 'Bolívar',
    'Boyacá', 'Caldas', 'Caquetá', 'Casanare', 'Cauca', 'Cesar', 'Chocó',
    'Córdoba', 'Cundinamarca', 'Guainía', 'Guaviare', 'Huila', 'La Guajira',
    'Magdalena', 'Meta', 'Nariño', 'Norte de Santander', 'Putumayo', 'Quindío',
    'Risaralda', 'San Andrés y Providencia', 'Santander', 'Sucre', 'Tolima',
    'Valle del Cauca', 'Vaupés', 'Vichada'
];

// --- Generadores de HTML para cada tipo de seccion ---
function renderSection(section) {
    switch (section.type) {
        case 'paragraph':
            return `<p>${section.text}</p>`;
        case 'heading':
            const lvl = section.level || 3;
            return `<h${lvl}>${section.text}</h${lvl}>`;
        case 'info-box':
            return `<div class="info-box">${section.text}</div>`;
        case 'mission-box':
            return `<div class="mission-box">${section.text}</div>`;
        case 'blockquote':
            // Sin color inline: el tema oscuro debe poder sobrescribirlo (ver styles.css).
            return `<blockquote class="cita-destacada">${section.text}</blockquote>`;
        case 'list':
            const tag = section.ordered ? 'ol' : 'ul';
            const items = section.items.map(item => `<li>${item}</li>`).join('\n                    ');
            return `<${tag}>\n                    ${items}\n                </${tag}>`;
        case 'timeline':
            const tItems = section.items.map(item => {
                let sub = '';
                if (item.subitems) {
                    sub = '\n                        <ul>\n' +
                        item.subitems.map(s => `                            <li>${s}</li>`).join('\n') +
                        '\n                        </ul>';
                }
                return `<div class="timeline-item">
                        <h4>${item.title}</h4>
                        <p>${item.description}</p>${sub}
                    </div>`;
            }).join('\n                    ');
            return `<div class="timeline">\n                    ${tItems}\n                </div>`;
        case 'method-grid':
            const mItems = section.items.map(item => {
                const bg = item.color || '#f5f5f5';
                const bc = item.borderColor || '#ddd';
                return `<div class="method-element" style="background: linear-gradient(135deg, ${bg}, ${bg}dd); border-color: ${bc};">
                        <h4>${item.title}</h4>
                        <p>${item.description}</p>
                    </div>`;
            }).join('\n                    ');
            return `<div class="method-elements">\n                    ${mItems}\n                </div>`;
        case 'course-objectives':
            return `<h3>🎯 Objetivos del Curso</h3>\n` + renderSection({ type: 'list', ordered: false, items: section.items });
        case 'video':
            const caption = section.caption ? `<p class="video-caption">${section.caption}</p>` : '';
            const poster = section.poster ? ` poster="${section.poster}"` : '';
            return `<div class="video-container" style="margin:20px 0;">
                    <video controls preload="none" data-src="${section.src}" style="width:100%;max-width:800px;display:block;margin:0 auto;border-radius:8px;background:#000;"${poster}>
                        Tu navegador no soporta video HTML5.
                    </video>${caption}
                </div>`;
        case 'policy-quote':
            const pqLabel = section.label || '📋 Ver lo que dice la política textualmente';
            const pqSource = section.source ? `<p class="policy-quote-source">— ${section.source}</p>` : '';
            return `<details class="policy-quote">
                    <summary>${pqLabel}</summary>
                    <blockquote class="policy-quote-text">${section.text}</blockquote>
                    ${pqSource}
                </details>`;
        case 'photo-upload':
            const phId = section.photoId || 'photo-' + Math.random().toString(36).slice(2, 8);
            const phPrompt = section.prompt || 'Sube tu imagen';
            const phHint = section.hint || 'Toma una foto de tu hoja o sube una imagen desde tu galería. Se guarda en tu progreso del curso.';
            const phBtn = section.buttonLabel || '📷 Sube tu imagen';
            return `<div class="photo-upload">
                    <h4 class="photo-upload-title">${phPrompt}</h4>
                    <p class="photo-upload-hint">${phHint}</p>
                    <input type="file" accept="image/*" id="photo-input-${phId}" class="photo-upload-input" onchange="handlePhotoUpload(this, '${phId}')">
                    <label for="photo-input-${phId}" class="photo-upload-btn">${phBtn}</label>
                    <div id="photo-preview-${phId}" class="photo-preview"></div>
                    <div id="photo-actions-${phId}" class="photo-actions hidden">
                        <button type="button" class="btn-secondary" onclick="downloadPhoto('${phId}')">📥 Descargar para compartir</button>
                        <button type="button" class="btn-tertiary" onclick="clearPhoto('${phId}')">🗑️ Quitar</button>
                    </div>
                    <p class="photo-upload-share">💡 <strong>Para compartir con tu asesor o el grupo:</strong> descarga la imagen y envíala por WhatsApp, email o el canal que prefieras.</p>
                </div>`;
        case 'plan-builder':
            // Renderizador compartido (ADR-034 Fase 1 B): vive en _MOTOR/ y no lleva
            // vocabulario; los textos vienen de section.labels, escritos en el JSON del curso.
            return renderPlanBuilder(section);
        case 'self-assessment':
            const saId = section.assessmentId || 'self-assessment';
            const saIntro = section.intro || 'Elige el grado que mejor describa tu nivel actual en cada competencia.';
            const compsHtml = (section.competences || []).map((c, idx) => {
                const opts = (c.grades || []).map(g =>
                    `<label class="grade-option">
                        <input type="radio" name="sa-${saId}-${c.id}" value="${g.level}" onchange="recordAssessmentGrade('${saId}', '${c.id}', ${g.level})">
                        <span class="grade-level">Grado ${g.level}</span>
                        <span class="grade-text">${g.criterion}</span>
                    </label>`
                ).join('');
                return `<div class="competence-block" data-competence="${c.id}">
                    <h4 class="competence-name">${idx + 1}. ${c.name}</h4>
                    <p class="competence-def">${c.definition || ''}</p>
                    <div class="grade-options">${opts}</div>
                </div>`;
            }).join('');
            return `<div class="self-assessment" id="sa-${saId}">
                    <p class="self-assessment-intro">${saIntro}</p>
                    ${compsHtml}
                    <div class="self-assessment-actions">
                        <button type="button" class="btn-primary" onclick="calculateAssessment('${saId}')">📊 Calcular mi perfil</button>
                    </div>
                    <div id="sa-result-${saId}" class="self-assessment-result hidden"></div>
                </div>`;
        default:
            // ⚠️ 19-sep-2026 (ADR-066): hasta hoy esto devolvia `<p>${section.text || ''}</p>`,
            // es decir, un parrafo VACIO y sin aviso para cualquier tipo que este build no
            // supiera dibujar. Un curso podia declarar un tipo que el course-schema.json
            // acepta, pasar la validacion, compilar sin una sola queja y publicarse con la
            // seccion en blanco. Paso: el 14-sep-2026 un corte demasiado ancho se llevo
            // siete `case` de Desarrollo Institucional y dos cursos publicados quedaron
            // con ocho secciones vacias entre los dos, cinco dias sin que nadie lo viera.
            // Que el esquema acepte un tipo no significa que el build sepa dibujarlo: esta
            // es la linea que lo convierte en un fallo ruidoso.
            console.error(`❌ Tipo de seccion sin dibujante: "${section.type}".`);
            console.error('   Este build no tiene un `case` para ese tipo, asi que la seccion');
            console.error('   saldria VACIA en el HTML publicado. Revisa que:');
            console.error('     1. el tipo este bien escrito en el JSON del curso;');
            console.error('     2. `renderSection` de esta linea tenga su `case`;');
            console.error('     3. el `course-schema.json` de la linea lo declare.');
            console.error('   (El esquema y el build tienen que decir lo mismo: lo vigila');
            console.error('    `python verificar-motor.py` desde la raiz del proyecto.)');
            process.exit(1);
    }
}

function renderReflection(moduleId, reflection) {
    if (!reflection) return '';
    return `
                <div class="reflection-area">
                    <h4>🤔 Reflexión Personal</h4>
                    <p>${reflection.prompt}</p>
                    <textarea id="reflection-${moduleId}" placeholder="Escribe tu reflexión aquí (la lee también el equipo de formación; no pongas nombres de personas)" onchange="saveReflection(${moduleId}, this.value)"></textarea>
                </div>`;
}

function renderQuiz(moduleId, quiz, isLast) {
    if (!quiz) return '';
    let questionNum = 0;
    const globalQBase = (moduleId - 1) * 10; // namespace unico para radio buttons

    const questionsHtml = quiz.questions.map((q, qi) => {
        questionNum++;
        const radioName = 'q' + (globalQBase + qi);
        const optionsHtml = q.options.map((opt, oi) => {
            return `<label class="option" onclick="selectOption(this, ${oi})">
                            <input type="radio" name="${radioName}">
                            ${opt}
                        </label>`;
        }).join('\n                        ');

        return `<div class="question">
                        <h4>${questionNum}. ${q.text}</h4>
                        ${optionsHtml}
                    </div>`;
    }).join('\n\n                    ');

    const nextLabel = quiz.nextLabel || (isLast ? 'Obtener Certificado 🏆' : 'Continuar ➡️');

    return `
                <div class="quiz-container">
                    <h3>🧪 ${quiz.title}</h3>

                    ${questionsHtml}

                    <button class="btn" onclick="checkQuiz(${moduleId})" id="checkBtn-${moduleId}">Verificar Respuestas</button>
                    <button class="btn hidden" onclick="completeModule(${moduleId})" id="nextBtn-${moduleId}">${nextLabel}</button>
                </div>`;
}

// --- Construir modulos ---
function buildRegistrationModule(course) {
    const deptOptions = DEPARTAMENTOS.map(d => `<option value="${d}">${d}</option>`).join('\n                            ');

    return `
            <!-- MÓDULO 0: REGISTRO -->
            <div class="module active" id="module-0">
                <h2>📝 Registro al Curso</h2>

                <div class="info-box">
                    <strong>🎯 Objetivo del Curso:</strong><br>
                    ${course.description}
                </div>

                <div class="toggle-buttons">
                    <button class="toggle-btn active" id="toggleNewReg" onclick="toggleRegistrationMode('new')">🆕 Nuevo Registro</button>
                    <button class="toggle-btn" id="toggleRecover" onclick="toggleRegistrationMode('recover')">🔄 Recuperar mi Avance</button>
                </div>

                <div class="recovery-section hidden" id="recoverySection">
                    <h3>🔄 Recuperar tu avance anterior</h3>
                    <p style="color: #636363; margin-bottom: 15px;">Ingresa el correo con el que te registraste en cualquier curso de la plataforma. Te enviamos un código a ese correo para confirmar que es tuyo; con él recuperamos tu avance y, si es la primera vez que entras a este curso, te inscribimos con esos mismos datos.</p>
                    <div class="form-group">
                        <label for="recoveryEmail">Correo Electronico</label>
                        <input type="email" id="recoveryEmail" placeholder="Ej: juan.perez@email.com" required>
                    </div>
                    <div class="consent-box">
                        <p>Recuperar tu avance puede <strong>inscribirte en este curso</strong>, así que aquí autorizas lo mismo que en el registro: que la Asociación Scouts de Colombia trate tus datos y lo que escribas, solo para la formación, sin compartirlos con terceros y pudiendo pedir su consulta, corrección o eliminación a <a href="mailto:adultos.valle@scout.org.co">adultos.valle@scout.org.co</a>. Conforme a la <strong>Ley 1581 de 2012</strong> (Habeas Data) y a la <a href="https://scout.org.co/politica-privacidad/" target="_blank" rel="noopener">política de tratamiento de datos de la Asociación</a>.</p>
                        <label class="consent-check" for="consentRecover">
                            <input type="checkbox" id="consentRecover">
                            <span>He leído y autorizo el tratamiento de mis datos.</span>
                        </label>
                    </div>
                    <div style="text-align: center;">
                        <button class="btn" onclick="recoverProgress()">🔍 Recuperar</button>
                    </div>
                    <div class="form-group hidden" id="recoveryCodeGroup" style="margin-top: 15px;">
                        <label for="recoveryCode">Código que te enviamos (6 dígitos)</label>
                        <input type="text" id="recoveryCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="Ej: 123456">
                        <div style="text-align: center; margin-top: 10px;">
                            <button class="btn" onclick="confirmarCodigoRecuperacion()">✅ Confirmar código</button>
                        </div>
                    </div>
                    <div id="recoveryMessage" style="margin-top: 15px; text-align: center; display: none;"></div>
                </div>

                <form id="registrationForm" onsubmit="handleRegistration(event)">
                    <div class="form-group">
                        <label for="fullName">Nombre Completo *</label>
                        <input type="text" id="fullName" name="fullName" required placeholder="Ej: Juan Carlos Pérez Gómez">
                    </div>
                    <div class="form-group">
                        <label for="age">Edad <span class="opcional-label">(opcional)</span></label>
                        <input type="number" id="age" name="age" min="0" placeholder="Tu edad en años">
                    </div>
                    <div class="form-group">
                        <label for="group">Grupo Scout</label>
                        <input type="text" id="group" name="group" placeholder="Ej: Grupo Scout 25">
                    </div>
                    <div class="form-group">
                        <label for="region">Región/Departamento</label>
                        <select id="region" name="region">
                            <option value="">Seleccionar...</option>
                            ${deptOptions}
                        </select>
                    </div>
                    <div class="form-group">
                        <label for="email">Correo Electrónico</label>
                        <input type="email" id="email" name="email" placeholder="Ej: juan.perez@email.com">
                    </div>
                    <div class="form-group">
                        <label for="motivation">${(course.registration && course.registration.motivationLabel) || '¿Cuál es tu motivación para participar en el movimiento como adulto voluntario?'}</label>
                        <textarea id="motivation" name="motivation" rows="4" placeholder="Describe brevemente tu motivación..."></textarea>
                    </div>
                    <div class="consent-box">
                        <h4>Tratamiento de datos personales</h4>
                        <p>Autorizo a la Asociación Scouts de Colombia a tratar mis datos (nombre, edad, grupo, región y correo) y lo que escriba en las reflexiones, ejercicios y planes de este curso, con el único fin de acompañar y mejorar la formación. No se comparten con terceros y puedo pedir su consulta, corrección o eliminación a <a href="mailto:adultos.valle@scout.org.co">adultos.valle@scout.org.co</a>. Conforme a la <strong>Ley 1581 de 2012</strong> (Habeas Data) y a la <a href="https://scout.org.co/politica-privacidad/" target="_blank" rel="noopener">política de tratamiento de datos de la Asociación</a>.</p>
                        <label class="consent-check" for="consent">
                            <input type="checkbox" id="consent" name="consent" required>
                            <span>He leído y autorizo el tratamiento de mis datos.</span>
                        </label>
                    </div>
                    <div style="text-align: center; margin-top: 30px;">
                        <button type="submit" class="btn" style="font-size: 1.1rem; padding: 15px 30px;">🚀 Comenzar Curso</button>
                    </div>
                </form>

                <div class="data-privacy">
                    <h4>📊 Qué se guarda, dónde y quién lo ve</h4>
                    <p>Este curso guarda dos cosas en dos sitios distintos:</p>
                    <ul>
                        <li>📱 <strong>En este navegador:</strong> todo tu avance y lo que escribes, para que puedas seguir sin internet</li>
                        <li>☁️ <strong>En una hoja de la Asociación:</strong> tu registro, los módulos que completas, tus puntuaciones y tu certificado — y también <strong>tus reflexiones y lo que escribas en los ejercicios y planes</strong> del curso, que el equipo de formación puede leer</li>
                    </ul>
                    <p style="margin-top: 10px; font-size: 0.9em;"><strong>Tu compromiso del cierre se queda solo en este navegador</strong>, y si recuperas tu avance con tu correo vuelven tus módulos y tus puntuaciones, no lo que escribiste. Tus datos solo se usan para fines educativos de la Asociación Scouts de Colombia.</p>
                </div>
            </div>`;
}

// Numeración de la cabecera «Lección N de M» (ADR-134): la misma que el curso usa en su
// texto. true = la Bienvenida es la Lección 1 (DI, PJ); false = la primera de contenido (PA, PT, Rover).
const LA_BIENVENIDA_ES_LECCION_1 = false;

function buildContentModule(mod, course, contentIndex, totalContent, isLast) {
    const nLeccion = LA_BIENVENIDA_ES_LECCION_1 ? contentIndex + 1 : contentIndex;
    const totalLecciones = LA_BIENVENIDA_ES_LECCION_1 ? totalContent + 1 : totalContent;
    const badge = (mod.isIntro && !LA_BIENVENIDA_ES_LECCION_1) ? '' :
        `\n                <div class="badge">Lección ${nLeccion} de ${totalLecciones}</div>`;

    const sectionsHtml = mod.sections.map(s => renderSection(s)).join('\n\n                ');

    // Si es intro, agregar achievements y stats
    let introExtras = '';
    if (mod.isIntro) {
        const achHtml = course.achievements.map(a =>
            `<div class="achievement" id="${a.id}">${a.emoji} ${a.name}</div>`
        ).join('\n                    ');

        introExtras = `
                <h3>🏆 Logros por Desbloquear</h3>
                <div class="achievements">
                    ${achHtml}
                </div>

                <div class="stats">
                    <div class="stat-card"><h4 id="modulesCompleted">0</h4><p>Módulos Completados</p></div>
                    <div class="stat-card"><h4 id="quizzesCompleted">0</h4><p>Evaluaciones Aprobadas</p></div>
                    <div class="stat-card"><h4 id="studyTime">0</h4><p>Minutos de Estudio</p></div>
                </div>

                <button class="btn" onclick="showModule(2)">🚀 Comenzar el Curso</button>`;
    }

    const welcomeSpan = mod.isIntro ? ' <span id="welcomeName"></span>' : '';
    const reflectionHtml = renderReflection(mod.id, mod.reflection);
    const quizHtml = renderQuiz(mod.id, mod.quiz, isLast);

    return `
            <!-- MÓDULO ${mod.id}: ${mod.title.toUpperCase()} -->
            <div class="module" id="module-${mod.id}">
                <h2>${mod.emoji} ${mod.title}${welcomeSpan}</h2>${badge}

                ${sectionsHtml}
${introExtras}${reflectionHtml}${quizHtml}
            </div>`;
}

function buildCertificateModule(course, certModuleId) {
    const achHtml = course.achievements.map(a =>
        `<div class="achievement earned">${a.emoji} ${a.name}</div>`
    ).join('\n                    ');

    return `
            <!-- MÓDULO ${certModuleId}: CERTIFICADO -->
            <div class="module" id="module-${certModuleId}">
                <div class="certificate" style="max-width: 700px; margin: 0 auto; background: white; border: 3px solid #622599; border-radius: 0; padding: 30px 35px; position: relative; overflow: hidden;">
                    <!-- Decorative corners -->
                    <div style="position: absolute; top: 0; left: 0; width: 60px; height: 60px; border-top: 4px solid #ffe675; border-left: 4px solid #ffe675;"></div>
                    <div style="position: absolute; top: 0; right: 0; width: 60px; height: 60px; border-top: 4px solid #ffe675; border-right: 4px solid #ffe675;"></div>
                    <div style="position: absolute; bottom: 0; left: 0; width: 60px; height: 60px; border-bottom: 4px solid #ffe675; border-left: 4px solid #ffe675;"></div>
                    <div style="position: absolute; bottom: 0; right: 0; width: 60px; height: 60px; border-bottom: 4px solid #ffe675; border-right: 4px solid #ffe675;"></div>

                    <!-- Header -->
                    <div style="text-align: center; margin-bottom: 15px;">
                        <div style="display: flex; justify-content: center; align-items: center; gap: 15px; margin-bottom: 10px;">
                            <img src="../assets/logo-asc.png" alt="ASC" style="height: 45px;">
                            <div style="width: 1px; height: 35px; background: #ddd;"></div>
                            <img src="../assets/logo-vallescout.png" alt="Valle Scout" style="height: 45px;">
                        </div>
                        <p style="font-size: 0.75em; text-transform: uppercase; letter-spacing: 2px; color: #622599; font-weight: 600; margin: 5px 0;">Asociación Scouts de Colombia</p>
                        <p style="font-size: 0.7em; text-transform: uppercase; letter-spacing: 1.5px; color: #636363; margin: 2px 0;">Política de Adultos en el Movimiento</p>
                    </div>

                    <hr style="border: none; border-top: 2px solid #622599; margin: 10px 30px;">

                    <!-- Title -->
                    <div style="text-align: center; margin: 15px 0 10px;">
                        <h2 style="color: #622599; font-size: 1.3em; letter-spacing: 2px; margin: 0;">CERTIFICADO DE APROBACIÓN</h2>
                    </div>

                    <!-- Course name -->
                    <div style="text-align: center; background: linear-gradient(135deg, #622599 0%, #3d1660 100%); color: white; padding: 10px 20px; margin: 10px 0;">
                        <h3 style="font-size: 1.1em; letter-spacing: 1px; margin: 0; color: white;">${course.certificate.courseName}</h3>
                    </div>

                    <!-- Body -->
                    <div style="text-align: center; margin: 15px 0;">
                        <p style="font-size: 0.9em; color: #636363; margin-bottom: 8px;">Se otorga el presente certificado a</p>
                        <h3 style="color: #622599; font-size: 1.5em; margin: 8px 0; border-bottom: 2px solid #ffe675; display: inline-block; padding-bottom: 5px;" id="studentName"></h3>
                        <p style="font-size: 0.85em; color: #636363; margin-top: 10px; line-height: 1.5;">${course.certificate.description}</p>
                    </div>

                    <!-- Details grid -->
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px 20px; margin: 15px 0; padding: 12px 15px; background: #f9f7fc; border-left: 3px solid #622599; font-size: 0.82em;">
                        <p style="margin: 0;"><strong>Fecha:</strong> <span id="certDate"></span></p>
                        <p style="margin: 0;"><strong>Puntuación:</strong> <span id="finalScore"></span>%</p>
                        <p style="margin: 0;"><strong>Grupo Scout:</strong> <span id="certGroup"></span></p>
                        <p style="margin: 0;"><strong>Región:</strong> <span id="certRegion"></span></p>
                        <p style="margin: 0;"><strong>Tiempo de estudio:</strong> <span id="totalTime"></span> min</p>
                        <p style="margin: 0;"><strong>Estado:</strong> <span style="color: #2e7d32; font-weight: 700;">APROBADO ✅</span></p>
                    </div>

                    <!-- Verification code -->
                    <div style="text-align: center; margin: 12px 0; padding: 8px; border: 1px dashed #622599; background: #faf8fd;">
                        <p style="font-size: 0.75em; color: #636363; margin: 0 0 3px;">Código de Verificación</p>
                        <strong style="font-size: 1em; color: #622599; letter-spacing: 2px;" id="certCode">ASC-2026-XXXXX</strong>
                    </div>

                    <!-- Footer -->
                    <div style="text-align: center; margin-top: 12px;">
                        <p style="font-size: 0.7em; color: #767676;">Plataforma de Formación de Adultos ASC</p>
                    </div>
                </div>

                <h3 style="margin-top: 30px;">🎯 Logros Desbloqueados</h3>
                <div class="achievements">
                    ${achHtml}
                </div>

                <div style="text-align: center; margin: 30px 0;">
                    <button class="btn" onclick="downloadCertificatePDF()">📥 Descargar PDF</button>
                    <button class="btn" onclick="window.print()">🖨️ Imprimir Certificado</button>
                    <button class="btn" onclick="shareResults()">📤 Compartir Logros</button>
                    <button class="btn" onclick="restartCourse()">🔄 Reiniciar Curso</button>
                </div>

                <div class="reflection-area">
                    <h4>🎯 Compromiso Personal</h4>
                    <p>${(course.commitmentBox && course.commitmentBox.prompt) || 'Escribe tu compromiso como adulto certificado para servir a tu grupo scout y al movimiento:'}</p>
                    <textarea id="commitment" placeholder="${(course.commitmentBox && course.commitmentBox.placeholder) || 'Mi compromiso como adulto del movimiento es...'}" onchange="saveCommitment(this.value)"></textarea>
                </div>
            </div>`;
}

// --- Construir QUIZ_ANSWERS ---
function buildQuizAnswers(modules) {
    const answers = {};
    modules.forEach(mod => {
        if (mod.quiz && mod.quiz.questions) {
            answers[mod.id] = mod.quiz.questions.map(q => q.correctIndex);
        }
    });
    return answers;
}

// --- Construir navegacion ---
function buildNavigation(course, certModuleId) {
    const navItems = [{ emoji: '📝', label: 'Registro', id: 0 }];
    course.modules.forEach(mod => {
        navItems.push({ emoji: mod.emoji, label: mod.navLabel || mod.title.substring(0, 12), id: mod.id });
    });
    navItems.push({ emoji: '🏆', label: 'Certificado', id: certModuleId });

    const desktopBtns = navItems.map((item, i) =>
        `<button class="nav-btn${i === 0 ? ' active' : ''}" onclick="showModule(${item.id})">${item.emoji} ${item.label}</button>`
    ).join('\n            ');

    const mobileOpts = navItems.map(item =>
        `<option value="${item.id}">${item.emoji} ${item.label}</option>`
    ).join('\n                ');

    return { desktopBtns, mobileOpts };
}

// --- CONSTRUIR HTML COMPLETO ---
function buildHTML(course) {
    const certModuleId = course.modules[course.modules.length - 1].id + 1;
    const totalModules = certModuleId + 1; // 0..certModuleId
    const contentModules = course.totalContentModules;
    const nav = buildNavigation(course, certModuleId);
    const quizAnswers = buildQuizAnswers(course.modules);

    // URL del Web App de Google Apps Script para la plataforma de adultos.
    // Despliegue inicial: 2026-05-02 (token ADULTOS_ASC_2026).
    const googleUrl = course.googleScriptUrl || 'https://script.google.com/macros/s/AKfycbxxZBp6XpmdRzZS0BXO02WMq31K5FUU8-Mqzc2Sj0PcwB3cMcrhIqbHQA0naUQb5mgBWw/exec';

    // Build modules HTML
    const registrationHtml = buildRegistrationModule(course);

    let contentIndex = 0;
    const contentModulesArray = course.modules.filter(m => !m.isIntro);
    const modulesHtml = course.modules.map((mod, i) => {
        if (!mod.isIntro) contentIndex++;
        const isLast = (i === course.modules.length - 1);
        return buildContentModule(mod, course, contentIndex, contentModules, isLast);
    }).join('\n');

    const certificateHtml = buildCertificateModule(course, certModuleId);

    const subtitle = course.subtitle || 'Formación de Adultos Voluntarios — Asociación Scouts de Colombia';

    // Determine asset path prefix (courses are deployed in subfolders: courseId/index.html)
    const assetPrefix = '../assets';

    return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${course.title} - Plataforma de Formación de Adultos ASC</title>
    <link rel="icon" type="image/svg+xml" href="${assetPrefix}/favicon.svg">
    <link rel="icon" type="image/png" href="${assetPrefix}/logo-asc.png">
    <link rel="stylesheet" href="${assetPrefix}/dark-theme.css">
    <!-- Early theme init para evitar FOUC en modo oscuro -->
    <script>(function(){try{var t=localStorage.getItem('rover-theme');if(t==='dark'||(!t&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.setAttribute('data-theme','dark');}}catch(e){}})();</script>
    <style>
${cssContent}
    </style>
</head>
<body>
    <!-- Top Bar -->
    <div class="top-bar">
        <div class="top-bar-inner">
            <div class="logos">
                <img src="${assetPrefix}/logo-asc.png" alt="Asociación Scouts de Colombia">
                <div class="separator"></div>
                <img src="${assetPrefix}/logo-vallescout.png" alt="Scouts del Valle">
            </div>
            <a href="../index.html" class="back-link">&#8592; Volver a Cursos</a>
        </div>
    </div>

    <div class="sync-indicator" id="syncIndicator">☁️ Sincronizado con Google Sheets</div>

    <div class="container">
        <div class="header">
            <h1>${course.icon} ${course.title}</h1>
            <p>${subtitle}</p>
            <div class="progress-container">
                <div class="progress-bar" id="progressBar"></div>
                <div class="progress-text" id="progressText">0%</div>
            </div>
            <p style="margin-top: 10px; font-size: 0.9em;">
                ⏱️ Tiempo en el curso: <span id="elapsedTime">0 min</span>
            </p>
        </div>

        <div class="nav-menu">
            ${nav.desktopBtns}
        </div>

        <div class="mobile-nav">
            <select onchange="showModule(this.value)">
                ${nav.mobileOpts}
            </select>
        </div>

        <div class="content">
${registrationHtml}
${modulesHtml}
${certificateHtml}
        </div>
    </div>

    <div class="save-indicator" id="saveIndicator">💾 Guardando...</div>

    <!-- jsPDF para generar el certificado en una sola página A4 -->
    <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js" crossorigin="anonymous" referrerpolicy="no-referrer"></script>

    <script>
    // --- Configuracion del curso (generada automaticamente) ---
    var COURSE_CONFIG = {
        courseId: ${JSON.stringify(course.courseId)},
        title: ${JSON.stringify(course.title)},
        totalModules: ${totalModules},
        contentModules: ${contentModules},
        googleScriptUrl: ${JSON.stringify(googleUrl)},
        lineName: "Política de Adultos en el Movimiento",
        achievements: ${JSON.stringify(course.achievements)}
    };

    // --- Respuestas correctas (indice base 0) ---
    var QUIZ_ANSWERS = ${JSON.stringify(quizAnswers)};

${jsEngine}
    </script>
    <script src="${assetPrefix}/theme-toggle.js"></script>
</body>
</html>`;
}

// --- Generar y guardar ---
const html = buildHTML(course);
const outputPath = path.join(OUTPUT_DIR, course.courseId + '.html');
fs.writeFileSync(outputPath, html, 'utf-8');
console.log('✅ Curso generado: ' + outputPath);

// --- Actualizar catalogo ---
let catalogo = [];
if (fs.existsSync(CATALOGO_PATH)) {
    catalogo = JSON.parse(fs.readFileSync(CATALOGO_PATH, 'utf-8'));
}

const existingIndex = catalogo.findIndex(c => c.courseId === course.courseId);
const existingEntry = existingIndex >= 0 ? catalogo[existingIndex] : null;
const entry = {
    courseId: course.courseId,
    title: course.title,
    description: course.description,
    icon: course.icon,
    duration: course.duration,
    level: course.level || 1,
    levelName: course.levelName || 'Fundamentación',
    order: course.order || 0,
    modules: course.modules.length,
    // Precedencia: lo que ya estaba en el catalogo > lo que declare el JSON > draft.
    // Nunca 'active' por defecto: un curso recien compilado no debe autopublicarse
    // (el 02-ago-2026 eso metio un borrador sin auditar al catalogo de esta linea).
    // Preservar lo existente ademas evita que un rebuild reactive un curso retirado,
    // que es el mecanismo de retiro que documenta ECOSISTEMA.md.
    status: existingEntry ? existingEntry.status : (course.status || 'draft'),
    file: course.courseId + '.html',
    folder: course.courseId
};

if (existingIndex >= 0) {
    catalogo[existingIndex] = entry;
} else {
    catalogo.push(entry);
}

fs.writeFileSync(CATALOGO_PATH, JSON.stringify(catalogo, null, 2), 'utf-8');
console.log('📋 Catálogo actualizado: ' + CATALOGO_PATH);
console.log('\n🎉 ¡Listo! Abre el archivo en tu navegador para verificar.');
