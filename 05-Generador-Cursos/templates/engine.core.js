// ============================================
// engine.core.js — NÚCLEO COMPARTIDO del motor de cursos
// Plataforma de Formación de Adultos — Asociación Scouts de Colombia
//
// ⚠️  NO EDITAR ESTE ARCHIVO DENTRO DE UNA LÍNEA.
//     La fuente vive en el repo raíz, en _MOTOR/engine.core.js, y se propaga con:
//         python sincronizar-motor.py --aplicar
//     Editarlo aquí hace que la línea diverja en silencio — que es exactamente el
//     problema que este archivo existe para resolver (DECISIONES.md ADR-025).
//
// Lo específico de cada línea (textos con el número de curso, componentes propios)
// vive en templates/engine.linea.js, que se concatena ANTES que este archivo.
// ============================================

// Version del texto de autorizacion de datos que muestran las cajas del registro y
// de recuperar (ADR-139). Es la fecha de ese texto: si el texto cambia en
// build-course.js, cambia esta fecha, y el backend guarda cual se autorizo.
var CONSENT_VERSION = '2026-10-25';

function guardarLocal(clave, valor) {
    try {
        localStorage.setItem(clave, valor);
        return true;
    } catch (e) {
        if (!_avisoAlmacenamiento) {
            _avisoAlmacenamiento = true;
            if (typeof showNotification === 'function') {
                showNotification('⚠️ No pudimos guardar tu avance en este navegador. Puede ser falta de espacio o el modo privado. Anota lo que escribiste antes de cerrar.', 'warning');
            }
        }
        return false;
    }
}

// --- Registro ---
function handleRegistration(event) {
    event.preventDefault();
    var formData = new FormData(event.target);
    userProfile = {
        fullName: formData.get('fullName'),
        age: formData.get('age'),
        group: formData.get('group'),
        region: formData.get('region'),
        email: formData.get('email'),
        motivation: formData.get('motivation'),
        registrationDate: new Date().toISOString()
    };
    if (!userProfile.fullName || userProfile.fullName.trim() === '') {
        showNotification('⚠️ El nombre es requerido', 'warning');
        return;
    }
    saveProgress();
    saveGlobalUserProfile(userProfile);
    // El curso va explicito: `userProfile` no lo lleva, y sin el la fila queda con la
    // columna Curso vacia y el panel administrativo la cuenta como "sin-curso". Era la
    // unica accion del motor que no lo enviaba — quiz, progress y certificate si lo
    // hacian, por eso los certificados salian bien y los registros no. Detectado el
    // 03-ago-2026: 18 de 20 registros estaban sin curso y el panel de Programa de
    // Jovenes mostraba 0 adultos registrados pese a tener alumnos con cursos completos.
    // `consent` (ADR-139): la casilla `required` ya impidio llegar aqui sin marcarla;
    // esto es la prueba de que se marco, que el backend guarda con su hora.
    sendToGoogleSheets({ action: 'register', ...userProfile, course: COURSE_CONFIG.courseId,
        consent: { version: CONSENT_VERSION } });
    showModule(1);
    // Si el curso consume un dato de otro de su linea (el perfil del Curso 4 en el plan
    // personal), debe cargarse solo, sin boton (CHECKLIST seccion I). Hasta el 14-sep-2026
    // eso solo pasaba dentro de loadProgress(), o sea SOLO si ya habia progreso guardado:
    // en la primera visita el banner quedaba vacio hasta recargar. Lo atrapo la prueba
    // e2e-perfil-competencias antes de mover el bloque (ADR-034 Fase 1). Va con typeof
    // porque solo lo define la linea que tiene ese hilo de datos.
    if (typeof initPlanBuilders === 'function') initPlanBuilders();
    var firstName = userProfile.fullName.split(' ')[0];
    var welcomeEl = document.getElementById('welcomeName');
    if (welcomeEl) welcomeEl.textContent = firstName;
    showNotification('¡Bienvenido/a ' + firstName + '! 🎉');
}

// --- Perfil global cross-course (autollenado) ---
function saveGlobalUserProfile(profile) {
    try {
        // Persist only the reusable fields (no per-course state)
        var reusable = {
            fullName: profile.fullName, age: profile.age, group: profile.group,
            region: profile.region, email: profile.email, motivation: profile.motivation,
            updatedAt: new Date().toISOString()
        };
        guardarLocal('globalUserProfile', JSON.stringify(reusable));
    } catch (e) { /* el aviso lo da guardarLocal */ }
}

function prefillFromGlobalProfile() {
    // Skip if user already registered for this specific course
    if (userProfile && userProfile.fullName) return;
    var raw;
    try { raw = localStorage.getItem('globalUserProfile'); } catch (e) { return; }
    if (!raw) return;
    var profile;
    try { profile = JSON.parse(raw); } catch (e) { return; }
    if (!profile || !profile.fullName) return;
    var fields = ['fullName', 'age', 'group', 'region', 'email', 'motivation'];
    var filled = 0;
    fields.forEach(function (id) {
        var input = document.getElementById(id);
        if (input && profile[id]) {
            input.value = profile[id];
            filled++;
        }
    });
    if (filled === 0) return;
    // Insert banner above the form
    var form = document.querySelector('#module-0 form');
    if (form && !document.getElementById('prefill-banner')) {
        var firstName = (profile.fullName || '').split(' ')[0] || 'Adulto';
        var banner = document.createElement('div');
        banner.id = 'prefill-banner';
        banner.className = 'prefill-banner';
        banner.innerHTML =
            '<div class="prefill-banner-content">' +
                '<span class="prefill-banner-icon">✨</span>' +
                '<div>' +
                    '<strong>Hola ' + escapePrefillHtml(firstName) + '. Tus datos están pre-cargados</strong> de un curso anterior.<br>' +
                    '<span class="prefill-banner-hint">Edita lo que haya cambiado o continúa directo.</span>' +
                '</div>' +
                '<button type="button" class="prefill-banner-clear" onclick="clearPrefill()" title="Limpiar y empezar de cero">Limpiar</button>' +
            '</div>';
        form.parentNode.insertBefore(banner, form);
    }
}

function clearPrefill() {
    var fields = ['fullName', 'age', 'group', 'region', 'email', 'motivation'];
    fields.forEach(function (id) {
        var input = document.getElementById(id);
        if (input) input.value = '';
    });
    var banner = document.getElementById('prefill-banner');
    if (banner) banner.remove();
    var fn = document.getElementById('fullName');
    if (fn) fn.focus();
}

function escapePrefillHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

// --- Navegacion de modulos ---
function showModule(moduleIndex) {
    moduleIndex = parseInt(moduleIndex);
    if (moduleIndex > 0 && (!userProfile || !userProfile.fullName)) {
        showNotification('⚠️ Debes completar el registro primero', 'warning');
        return;
    }
    // Pause and unload videos in the previously active module to free memory
    document.querySelectorAll('.module.active video[data-src]').forEach(function (v) {
        try { v.pause(); } catch (e) {}
        if (v.src) { v.removeAttribute('src'); v.load(); }
    });
    document.querySelectorAll('.module').forEach(function (m) { m.classList.remove('active'); });
    var target = document.getElementById('module-' + moduleIndex);
    if (target) {
        target.classList.add('active');
        // Lazy-load videos in the now-active module: copy data-src to src
        target.querySelectorAll('video[data-src]').forEach(function (v) {
            if (!v.src) { v.src = v.getAttribute('data-src'); }
        });
    }

    document.querySelectorAll('.nav-btn').forEach(function (btn, index) {
        btn.classList.remove('active');
        if (index === moduleIndex) btn.classList.add('active');
    });

    var mobileSelect = document.querySelector('.mobile-nav select');
    if (mobileSelect) mobileSelect.value = moduleIndex;

    currentModule = moduleIndex;

    if (moduleIndex === COURSE_CONFIG.totalModules - 1) {
        generateCertificate();
    }
    updateProgress();
    saveProgress();
    window.scrollTo(0, 0);
}

// --- Sistema de evaluaciones ---
function selectOption(element, optionIndex) {
    var question = element.closest('.question');
    // Limpiar marcas previas (selected, correct, incorrect) de TODAS las opciones de la pregunta:
    // permite reintentar sin que queden colores fantasma de un intento anterior.
    question.querySelectorAll('.option').forEach(function (opt) {
        opt.classList.remove('selected', 'correct', 'incorrect');
    });
    element.classList.add('selected');
    element.setAttribute('data-selected-index', optionIndex);
    // Si el boton "Verificar" estaba oculto tras un fallo, lo restauramos en cuanto el usuario cambia de opcion.
    var quizContainer = element.closest('.quiz-container');
    if (quizContainer) {
        var checkBtn = quizContainer.querySelector('[id^="checkBtn-"]');
        if (checkBtn) checkBtn.style.display = '';
    }
}

// Baraja las opciones de cada pregunta una vez por sesion (Fisher-Yates).
// Cada <label class="option"> conserva su onclick="selectOption(this, oi)" con su indice original,
// asi que CALIFICAR sigue siendo correcto sin tocar build-course.js.
// ⚠️ Pero el FEEDBACK no lo era: checkQuiz indexaba el DOM ya barajado con el indice
// del JSON y resaltaba en verde una opcion equivocada al fallar — 12 de 14 preguntas
// medidas en un curso real. Por eso aqui se sella data-option-index (ADR-061).
function shuffleQuizOptions() {
    document.querySelectorAll('.quiz-container .question').forEach(function (question) {
        var options = Array.prototype.slice.call(question.querySelectorAll('.option'));
        if (options.length < 2) return;
        // Sella el indice ORIGINAL antes de mover nada: aqui el DOM todavia esta en
        // el orden del JSON, asi que la posicion ES el indice. Sin esto, checkQuiz
        // indexaba el DOM BARAJADO con el indice del JSON y marcaba en verde una
        // opcion equivocada al fallar (ADR-061).
        options.forEach(function (opt, i) {
            if (!opt.hasAttribute('data-option-index')) opt.setAttribute('data-option-index', String(i));
        });
        barajarOpciones(question);
    });
}

// Baraja las opciones de UNA pregunta (Fisher-Yates). La usa shuffleQuizOptions al cargar
// y checkQuiz al fallar (ADR-127): rebarajar la pregunta fallada evita que el reintento
// se resuelva por la posicion de la opcion descartada.
function barajarOpciones(question) {
    var options = Array.prototype.slice.call(question.querySelectorAll('.option'));
    if (options.length < 2) return;
    for (var i = options.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = options[i]; options[i] = options[j]; options[j] = tmp;
    }
    options.forEach(function (opt) { question.appendChild(opt); });
}

// Intentos por modulo en ESTA sesion de pagina (ADR-030). No se persiste a proposito:
// no es estado del alumno, solo contexto del analisis de items. Si recarga y reintenta,
// vuelve a contar desde 1 — asumido, porque lo que interesa es la pregunta, no la persona.
var quizAttempts = {};

function checkQuiz(moduleNum) {
    var quizData = QUIZ_ANSWERS[moduleNum];
    if (!quizData) return;

    var questions = document.querySelectorAll('#module-' + moduleNum + ' .question');
    var correctAnswers = 0;
    var totalQuestions = quizData.length;

    // Detalle pregunta por pregunta para el analisis de items (ADR-030).
    // data-selected-index guarda el indice ORIGINAL de la opcion en el JSON, no su
    // posicion en pantalla, asi que sobrevive al barajado de shuffleQuizOptions().
    var itemsDetalle = [];

    // Primero se califica y despues se marca: lo que se muestra depende de si aprueba (ADR-127).
    questions.forEach(function (question, qIndex) {
        var selectedOption = question.querySelector('.option.selected');
        var elegida = -1;   // -1 = la dejo sin responder
        var acerto = 0;
        if (selectedOption) {
            var selectedIdx = parseInt(selectedOption.getAttribute('data-selected-index'));
            elegida = isNaN(selectedIdx) ? -1 : selectedIdx;
            if (selectedIdx === quizData[qIndex]) {
                correctAnswers++;
                acerto = 1;
            }
        }
        itemsDetalle.push({ q: qIndex, o: elegida, c: acerto });
    });

    var score = Math.round((correctAnswers / totalQuestions) * 100);
    var aprueba = score >= 70;
    var falladas = [];

    questions.forEach(function (question, qIndex) {
        var selectedOption = question.querySelector('.option.selected');
        if (itemsDetalle[qIndex].c === 1) {
            if (selectedOption) selectedOption.classList.add('correct');
            return;
        }
        falladas.push(qIndex + 1);
        if (aprueba) {
            // Aprobo con alguna mala (p. ej. 3 de 4): ahi si se ensena cual era la buena.
            if (selectedOption) selectedOption.classList.add('incorrect');
            // Por el ATRIBUTO, no por la posicion: el DOM esta barajado (ADR-061).
            var laCorrecta = question.querySelector('.option[data-option-index="' + quizData[qIndex] + '"]');
            if (!laCorrecta) {
                // Sin sellar (curso viejo servido con motor nuevo): el orden del DOM
                // sigue siendo el del JSON, asi que la posicion vale.
                laCorrecta = question.querySelectorAll('.option')[quizData[qIndex]];
            }
            if (laCorrecta) laCorrecta.classList.add('correct');
        } else {
            // No aprobo: NO se revela la correcta ni se marca la descartada (ADR-127).
            // Con tres opciones, cualquiera de las dos marcas regalaba el reintento.
            // Se desmarca y se rebaraja la pregunta para que haya que volver a leer.
            question.querySelectorAll('.option').forEach(function (opt) {
                opt.classList.remove('selected', 'correct', 'incorrect');
                var radio = opt.querySelector('input[type="radio"]');
                if (radio) radio.checked = false;
            });
            barajarOpciones(question);
        }
    });
    quizScores[moduleNum] = score;

    // Analisis de items — se envia SIEMPRE, apruebe o no. Es la unica via por la que
    // el backend ve un intento fallido: la accion 'quiz' de abajo solo se dispara con
    // score >= 70, asi que el dato util (en que se equivoca la gente antes de aprobar)
    // no llegaba a ninguna parte. Va a una hoja anonima: sin email ni nombre.
    quizAttempts[moduleNum] = (quizAttempts[moduleNum] || 0) + 1;
    sendToGoogleSheets({
        action: 'items', course: COURSE_CONFIG.courseId,
        module: moduleNum, attempt: quizAttempts[moduleNum], items: itemsDetalle
    });

    var checkBtn = document.getElementById('checkBtn-' + moduleNum);
    if (checkBtn) checkBtn.style.display = 'none';

    if (aprueba) {
        var nextBtn = document.getElementById('nextBtn-' + moduleNum);
        if (nextBtn) nextBtn.classList.remove('hidden');

        // Desbloquear logros
        COURSE_CONFIG.achievements.forEach(function (ach) {
            if (ach.unlockOnModule === moduleNum) unlockAchievement(ach.id);
        });

        showNotification('¡Excelente! Obtuviste ' + score + '% ✅');
        mostrarResultadoQuiz(moduleNum, '¡Excelente! Obtuviste ' + score + '% ✅');
        sendToGoogleSheets({
            action: 'quiz', name: userProfile.fullName, email: userProfile.email,
            module: moduleNum, score: score, course: COURSE_CONFIG.courseId
        });
    } else {
        // Habla de preguntas, no de porcentajes: con dos preguntas el 70 % es un 100 %
        // y el aviso introducia una regla que nadie habia explicado (ADR-127).
        var cuales = falladas.length === 1
            ? 'Fallaste la pregunta ' + falladas[0]
            : 'Fallaste las preguntas ' + falladas.slice(0, -1).join(', ') + ' y ' + falladas[falladas.length - 1];
        var aviso = cuales + '. Revisa ' + (falladas.length === 1 ? 'esa parte' : 'esas partes') +
            ' de la lección y vuelve a intentarlo; puedes hacerlo las veces que quieras.';
        showNotification(aviso, 'warning');
        mostrarResultadoQuiz(moduleNum, aviso, 'warning');
        // No auto-reset: en cuanto el usuario hace clic en una opcion, selectOption() limpia las marcas
        // de esa pregunta y vuelve a mostrar el boton "Verificar". Esto evita que un reset por tiempo
        // borrara la nueva seleccion del usuario antes de que pulsara verificar.
    }
    saveProgress();
}

function completeModule(moduleNum) {
    moduleProgress[moduleNum] = true;
    sendToGoogleSheets({
        action: 'progress', name: userProfile.fullName, email: userProfile.email,
        moduleCompleted: moduleNum, course: COURSE_CONFIG.courseId
    });
    var navBtns = document.querySelectorAll('.nav-btn');
    if (navBtns[moduleNum]) navBtns[moduleNum].classList.add('completed');
    showModule(moduleNum + 1);
    saveProgress();
    updateProgress();
    updateStats();
}

// --- Progreso ---
function updateProgress() {
    var completed = moduleProgress.filter(Boolean).length;
    var total = COURSE_CONFIG.contentModules;
    var pct = Math.round((completed / total) * 100);
    var bar = document.getElementById('progressBar');
    var text = document.getElementById('progressText');
    if (bar) bar.style.width = pct + '%';
    if (text) text.textContent = pct + '%';

    updateElapsedTime();
}

function updateElapsedTime() {
    var timeEl = document.getElementById('elapsedTime');
    if (!timeEl || !sessionStartTime) return;
    var totalMinutes = studyTime;
    if (totalMinutes < 60) {
        timeEl.textContent = totalMinutes + ' min';
    } else {
        var hours = Math.floor(totalMinutes / 60);
        var mins = totalMinutes % 60;
        timeEl.textContent = hours + 'h ' + (mins < 10 ? '0' : '') + mins + 'min';
    }
}

function updateStats() {
    var completed = moduleProgress.filter(Boolean).length;
    var quizzes = quizScores.filter(function (s) { return s >= 70; }).length;
    var el1 = document.getElementById('modulesCompleted');
    var el2 = document.getElementById('quizzesCompleted');
    var el3 = document.getElementById('studyTime');
    if (el1) el1.textContent = completed;
    if (el2) el2.textContent = quizzes;
    if (el3) el3.textContent = studyTime;
}

// --- Logros ---
function unlockAchievement(achievementId) {
    var el = document.getElementById(achievementId);
    if (el && !el.classList.contains('earned')) {
        el.classList.add('earned');
        showNotification('¡Logro desbloqueado: ' + el.textContent + '! 🏆');
    }
}

// --- Notificaciones ---
function showNotification(message, type) {
    var n = document.createElement('div');
    n.className = 'notification';
    if (type === 'warning') n.style.background = '#B34700';   // ADR-138: blanco sobre #FF9800 daba 2,2:1; este da ≈5,5:1 (AA)
    n.textContent = message;
    // ADR-135: en el celular, abajo y a lo ancho, encima del selector de lecciones; arriba tapaba
    // el encabezado y el comienzo del texto.
    if (window.innerWidth <= 600) {
        n.style.top = 'auto';
        n.style.bottom = '90px';
        n.style.left = '12px';
        n.style.right = '12px';
        n.style.maxWidth = 'none';
    }
    document.body.appendChild(n);
    // ADR-135: dura según el largo (mínimo 3 s; unos 6 s el aviso de fallo): con 3 s fijos, un
    // aviso de 23 palabras desaparecía antes de poder leerlo.
    var dura = Math.max(3000, Math.min(8000, String(message).length * 55));
    setTimeout(function () {
        n.style.animation = 'slideOut 0.3s';
        setTimeout(function () { n.remove(); }, 300);
    }, dura);
}

// ADR-135: el resultado del quiz queda escrito DENTRO del quiz, bajo el botón Verificar, hasta el
// siguiente intento. El aviso flotante se va solo; este no, para que se pueda releer.
function mostrarResultadoQuiz(moduleNum, texto, tipo) {
    var cont = document.querySelector('#module-' + moduleNum + ' .quiz-container');
    if (!cont) return;
    var r = cont.querySelector('.quiz-resultado');
    if (!r) {
        r = document.createElement('div');
        r.className = 'quiz-resultado';
        r.setAttribute('role', 'status');
        r.setAttribute('aria-live', 'polite');
        r.style.cssText = 'margin-top: 14px; padding: 12px 14px; border-radius: 6px; font-weight: 600; line-height: 1.45;';
        var boton = document.getElementById('checkBtn-' + moduleNum);
        if (boton && boton.parentNode === cont) cont.insertBefore(r, boton.nextSibling);
        else cont.appendChild(r);
    }
    var ok = tipo !== 'warning';
    r.style.background = ok ? '#e8f5e9' : '#fff3e0';
    r.style.color = ok ? '#1b5e20' : '#5d3200';
    r.style.borderLeft = '4px solid ' + (ok ? '#2e7d32' : '#e65100');
    r.textContent = texto;
}

// --- Reflexiones ---
function saveReflection(moduleNum, text) {
    reflections[moduleNum] = text;
    saveProgress();
    // Sincronizacion en segundo plano al backend (fire-and-forget)
    if (userProfile && userProfile.email && typeof sendToGoogleSheets === 'function') {
        sendToGoogleSheets({
            action: 'reflection',
            email: userProfile.email,
            name: userProfile.fullName,
            course: COURSE_CONFIG.courseId,
            moduleId: String(moduleNum),
            texto: text || ''
        });
    }
}

function saveCommitment(text) {
    // Por guardarLocal, no directo: si el almacenamiento falla, el alumno pierde
    // su compromiso sin enterarse (AUDITORIA.md check E-bis).
    guardarLocal('commitment_' + COURSE_CONFIG.courseId, text);
}

function restoreCommitment() {
    // El compromiso se guardaba y no se leia NUNCA. loadProgress repuebla
    // reflection-*, fotos, autodiagnosticos, planes y catalogos, pero jamas
    // #commitment: el alumno escribia su compromiso, cerraba, y al volver
    // encontraba la caja vacia. Pasaba en los 21 cursos de las 4 lineas.
    // Lo detecto la re-auditoria pedagogica del Curso 03 de Politicas
    // Transversales el 15-sep-2026, leyendo el motor y no la pagina, cuando
    // el curso empezo a prometerle al adulto que podria releerlo el domingo.
    // Nota: esto restaura en el MISMO navegador. La recuperacion entre
    // dispositivos iria en el payload de saveProgress, que toca el contrato
    // con el backend y es otra decision.
    try {
        var ta = document.getElementById('commitment');
        if (!ta || ta.value) return;
        var txt = localStorage.getItem('commitment_' + COURSE_CONFIG.courseId);
        if (txt) ta.value = txt;
    } catch (e) {
        // localStorage bloqueado o lleno: la caja queda vacia, como hasta hoy.
    }
}

// --- Foto-upload (resize + persist + descargar) ---
function handlePhotoUpload(input, photoId) {
    var file = input.files && input.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
        showNotification('⚠️ Solo se aceptan imágenes (JPG, PNG, etc.)', 'warning');
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        showNotification('⚠️ La imagen pesa más de 10 MB. Intenta con una más pequeña.', 'warning');
        return;
    }
    var reader = new FileReader();
    reader.onload = function (e) {
        var img = new Image();
        img.onload = function () {
            var MAX = 1200;
            var ratio = Math.min(1, MAX / Math.max(img.width, img.height));
            var w = Math.round(img.width * ratio);
            var h = Math.round(img.height * ratio);
            var canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            var dataUrl = canvas.toDataURL('image/jpeg', 0.85);
            var preview = document.getElementById('photo-preview-' + photoId);
            var actions = document.getElementById('photo-actions-' + photoId);
            if (preview) preview.innerHTML = '<img src="' + dataUrl + '" alt="Tu imagen">';
            if (actions) actions.classList.remove('hidden');
            photos[photoId] = {
                dataUrl: dataUrl,
                fileName: (file.name || 'imagen') + '.jpg',
                savedAt: new Date().toISOString()
            };
            try {
                saveProgress();
                showNotification('✅ Imagen guardada en tu progreso');
            } catch (err) {
                showNotification('⚠️ La imagen es muy pesada para guardar localmente. Descárgala para no perderla.', 'warning');
            }
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function downloadPhoto(photoId) {
    var photo = photos[photoId];
    if (!photo || !photo.dataUrl) {
        showNotification('⚠️ No hay imagen guardada para descargar', 'warning');
        return;
    }
    var a = document.createElement('a');
    a.href = photo.dataUrl;
    a.download = photo.fileName || 'imagen.jpg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

function clearPhoto(photoId) {
    if (!confirm('¿Seguro que quieres quitar esta imagen? Se borrará de tu progreso guardado.')) return;
    delete photos[photoId];
    saveProgress();
    var preview = document.getElementById('photo-preview-' + photoId);
    var actions = document.getElementById('photo-actions-' + photoId);
    var input = document.getElementById('photo-input-' + photoId);
    if (preview) preview.innerHTML = '';
    if (actions) actions.classList.add('hidden');
    if (input) input.value = '';
    showNotification('Imagen quitada');
}

// --- Bloque de perfil propio de una linea: NO ESTA AQUI a proposito ---
// (ADR-034, Fase 1, 14-sep-2026). recordAssessmentGrade,
// restoreAssessmentSelections, getCompetencyProfile, isProfileStale e initPlanBuilders
// son del plano del ADULTO —competencias esenciales con grados de dominio— y solo los
// usa Politica de Adultos. Vivian en el nucleo y por eso viajaron a las otras dos
// lineas, donde su vocabulario llego a publicarse. Ahora estan en el engine.linea.js
// de Politica de Adultos. Las lineas ya los invocan con `typeof fn === 'function'`,
// asi que donde no existen simplemente no ocurren.
// Si otra linea necesita un bloque asi, se construye con SU vocabulario en SU
// extension — nunca aqui: este archivo se inlinea en el HTML de las 3 lineas.

// --- Plan Personal Builder ---

function togglePlanCompetence(builderId, compId) {
    var fields = document.getElementById('pb-fields-' + compId);
    var checkbox = document.querySelector('.pb-comp-check[data-competence="' + compId + '"]');
    if (!fields) return;
    if (checkbox && checkbox.checked) {
        fields.classList.remove('hidden');
        if (!personalPlans[builderId]) personalPlans[builderId] = { competences: {}, commitment: '' };
        if (!personalPlans[builderId].competences[compId]) {
            personalPlans[builderId].competences[compId] = { meta: '', plazo: '', recursos: '' };
        }
    } else {
        fields.classList.add('hidden');
        if (personalPlans[builderId] && personalPlans[builderId].competences) {
            delete personalPlans[builderId].competences[compId];
        }
    }
    saveProgress();
}

function savePlanField(builderId, compId, field, value) {
    if (!personalPlans[builderId]) personalPlans[builderId] = { competences: {}, commitment: '' };
    if (!personalPlans[builderId].competences[compId]) personalPlans[builderId].competences[compId] = {};
    personalPlans[builderId].competences[compId][field] = value;
    saveProgress();
}

function savePlanCommitment(builderId, value) {
    if (!personalPlans[builderId]) personalPlans[builderId] = { competences: {}, commitment: '' };
    personalPlans[builderId].commitment = value;
    saveProgress();
}

// generatePlan vive en el nucleo desde el 14-sep-2026 (ADR-034 Fase 1 B): antes
// habia una copia por linea, distintas solo por sus textos. Ahora los textos los deja
// el renderizador en <script id="pb-labels-{id}"> y aqui no hay vocabulario de ningun
// plano — ni siquiera en los comentarios: este archivo se inlinea en el HTML de las 3
// lineas. Si una linea quiere anadir un sufijo propio junto al nombre de cada
// elemento del plan, define planPrioritySuffix(compId) en su engine.linea.js.
function planLabels(builderId) {
    var el = document.getElementById('pb-labels-' + builderId);
    try { return el ? JSON.parse(el.textContent) : {}; } catch (e) { return {}; }
}

function generatePlan(builderId) {
    var L = planLabels(builderId);
    var minimo = Number(L.minimo) || 1;
    var plan = personalPlans[builderId];
    if (!plan || !plan.competences || Object.keys(plan.competences).length < minimo) {
        showNotification(L.avisoMinimo || '⚠️ Faltan elementos por seleccionar antes de generar el plan.', 'warning');
        return;
    }
    // Validate fields
    var entries = Object.keys(plan.competences);
    var incomplete = entries.filter(function (compId) {
        var d = plan.competences[compId];
        return !d.meta || !d.meta.trim() || !d.plazo || !d.plazo.trim() || !d.recursos || !d.recursos.trim();
    });
    if (incomplete.length > 0) {
        showNotification(L.avisoCampos || '⚠️ Hay campos vacíos. Completa meta, plazo y recursos.', 'warning');
        return;
    }
    // Get names from checkboxes
    var nameByCompId = {};
    document.querySelectorAll('.pb-comp-check').forEach(function (cb) {
        nameByCompId[cb.getAttribute('data-competence')] = cb.getAttribute('data-name');
    });
    var fullName = (userProfile && userProfile.fullName) || 'Adulto del Movimiento';
    var groupName = (userProfile && userProfile.group) || '—';
    var dateStr = new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric' });
    var prioritiesHtml = entries.map(function (compId, idx) {
        var d = plan.competences[compId];
        var name = nameByCompId[compId] || compId;
        var sufijo = (typeof planPrioritySuffix === 'function') ? (planPrioritySuffix(compId) || '') : '';
        // Los rotulos salen del curso si el curso los declaro (viajan en pb-labels): lo
        // que se imprime tiene que decir lo mismo que la pantalla donde se escribio.
        // Si el curso no los declara, el rotulo generico corto de siempre.
        return '<div class="pb-priority"><h3>' + (idx + 1) + '. ' + name + sufijo + '</h3>' +
            '<dt>' + (L.campoMeta || '🎯 Meta concreta') + '</dt><dd>' + escapeHtml(d.meta) + '</dd>' +
            '<dt>' + (L.campoPlazo || '⏰ Plazo') + '</dt><dd>' + escapeHtml(d.plazo) + '</dd>' +
            '<dt>' + (L.campoRecursos || '📚 Recursos') + '</dt><dd>' + escapeHtml(d.recursos) + '</dd></div>';
    }).join('');
    var commitmentHtml = (plan.commitment || '').trim() ?
        '<div class="pb-final-commitment"><h3>' + (L.campoCompromiso || '💚 Mi compromiso') + '</h3><p style="margin:0;white-space:pre-wrap;">' + escapeHtml(plan.commitment) + '</p></div>' : '';
    var output = document.getElementById('pb-output-' + builderId);
    if (output) {
        output.innerHTML =
            '<h2>' + (L.titulo || '📋 Mi plan') + '</h2>' +
            '<p class="pb-output-meta"><strong>' + escapeHtml(fullName) + '</strong> · Grupo ' + escapeHtml(groupName) + ' · ' + dateStr + '</p>' +
            '<h3 style="margin-top:24px;color:#622599;">' + (L.subtituloPrioridades || 'Mis prioridades') + '</h3>' +
            prioritiesHtml +
            commitmentHtml +
            '<button class="pb-print-btn" onclick="printPlan()">🖨️ Imprimir / Guardar como PDF</button>' +
            (L.cierre ? '<p style="text-align:center;color:#666;font-size:0.85em;margin:14px 0 0 0;font-style:italic;">' + L.cierre + '</p>' : '');
        output.classList.remove('hidden');
        output.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    showNotification('✅ Plan generado. Puedes imprimirlo.');
    // Sincronizacion en segundo plano al backend (persistencia hibrida)
    if (userProfile && userProfile.email && typeof sendToGoogleSheets === 'function') {
        sendToGoogleSheets({
            action: 'plan',
            email: userProfile.email,
            name: userProfile.fullName,
            course: COURSE_CONFIG.courseId,
            planId: builderId,
            planType: 'plan-builder-v1',
            contenido: plan
        });
    }
}

function restorePlanState() {
    Object.keys(personalPlans).forEach(function (bid) {
        var plan = personalPlans[bid];
        if (!plan) return;
        // Commitment
        var ta = document.getElementById('pb-commitment-' + bid);
        if (ta && plan.commitment) ta.value = plan.commitment;
        // Competences
        Object.keys(plan.competences || {}).forEach(function (compId) {
            var checkbox = document.querySelector('.pb-comp-check[data-competence="' + compId + '"]');
            if (checkbox) {
                checkbox.checked = true;
                togglePlanCompetence(bid, compId);
                var data = plan.competences[compId];
                ['meta', 'plazo', 'recursos'].forEach(function (f) {
                    var input = document.querySelector('.pb-field-' + f + '[data-competence="' + compId + '"]');
                    if (input && data[f]) input.value = data[f];
                });
            }
        });
    });
}

function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
}

function printPlan() {
    document.body.classList.add('printing-plan');
    var afterPrint = function () {
        document.body.classList.remove('printing-plan');
        window.removeEventListener('afterprint', afterPrint);
    };
    window.addEventListener('afterprint', afterPrint);
    setTimeout(function () { window.print(); }, 50);
    // Safety: remove class after 30s in case afterprint doesn't fire
    setTimeout(function () { document.body.classList.remove('printing-plan'); }, 30000);
}

// --- Certificado ---
function generateCertificate() {
    var date = new Date();
    var el = function (id) { return document.getElementById(id); };

    // Idempotencia: el certificado se emite UNA sola vez por curso. Si ya existe, se reusa
    // (no se genera codigo nuevo ni se reenvia al backend -> evita filas duplicadas en el Sheet).
    var courseKey = 'certificate_issued_' + COURSE_CONFIG.courseId;
    var issued = null;
    try { issued = JSON.parse(localStorage.getItem(courseKey) || 'null'); } catch (e) { issued = null; }

    var esNuevo = !(issued && issued.code);
    var code = esNuevo
        ? 'ASC-' + date.getFullYear() + '-' + Math.random().toString(36).substr(2, 5).toUpperCase()
        : issued.code;
    // quizScores se indexa por NUMERO DE MODULO, y los modulos con quiz empiezan en el 2:
    // los indices bajos quedan VACIOS. reduce() se salta los huecos pero length los CUENTA,
    // asi que seis quizzes perfectos daban 600/8 = 75. Se promedia sobre los que existen.
    // (19-sep-2026: el certificado imprimia 75 % a quien habia acertado todo, en las 5 lineas.)
    var puntajes = quizScores.filter(function (s) { return typeof s === 'number'; });
    var avg = esNuevo
        ? (puntajes.length > 0 ? Math.round(puntajes.reduce(function (a, b) { return a + b; }, 0) / puntajes.length) : 100)
        : issued.score;
    var fechaISO = esNuevo ? date.toISOString() : (issued.date || date.toISOString());

    if (el('studentName')) el('studentName').textContent = userProfile.fullName || COURSE_CONFIG.defaultStudentName || 'Adulto Scout';
    if (el('certDate')) el('certDate').textContent = new Date(fechaISO).toLocaleDateString('es-CO');
    if (el('totalTime')) el('totalTime').textContent = studyTime;
    if (el('certGroup')) el('certGroup').textContent = userProfile.group || 'N/A';
    if (el('certRegion')) el('certRegion').textContent = userProfile.region || 'Colombia';
    if (el('certCode')) el('certCode').textContent = code;
    if (el('finalScore')) el('finalScore').textContent = avg;

    // El logro final del curso es el que declara `unlockOnModule: -1`, y el bucle
    // de logros del quiz nunca puede encenderlo porque compara contra el numero de
    // modulo. Aqui estaba cableado 'achievement-5', que solo acertaba en los cursos
    // donde el logro final se llama asi: en los demas la insignia culminante se
    // quedaba gris para siempre (16 de 23 cursos, 15-sep-2026). Se barre por la
    // convencion, no por el id.
    COURSE_CONFIG.achievements.forEach(function (ach) {
        if (ach.unlockOnModule === -1) unlockAchievement(ach.id);
    });
    var bar = document.getElementById('progressBar');
    var text = document.getElementById('progressText');
    if (bar) bar.style.width = '100%';
    if (text) text.textContent = '100%';

    // Solo la primera emision escribe en localStorage y sincroniza al backend.
    if (esNuevo) {
        sendToGoogleSheets({
            action: 'certificate', name: userProfile.fullName, email: userProfile.email,
            group: userProfile.group, region: userProfile.region, certificateCode: code,
            completionDate: fechaISO, score: avg, studyTime: studyTime,
            course: COURSE_CONFIG.courseId
        });
        var registro = JSON.stringify({
            name: userProfile.fullName, code: code, date: fechaISO,
            score: avg, course: COURSE_CONFIG.courseId
        });
        // Por guardarLocal, no directo (AUDITORIA.md check E-bis). Es la escritura mas
        // sensible del motor: si falla en silencio, verificar-certificado.html no
        // encuentra el registro y el alumno no puede validar su propio certificado.
        guardarLocal('certificate_' + code, registro); // lookup por codigo (verify)
        guardarLocal(courseKey, registro);             // puntero estable por curso
    }
}

// --- Descargar certificado como PDF ---
function isMobileDevice() {
    return /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
        || (window.innerWidth <= 768);
}

// --- Utilidades internas para el PDF ---
function _txt(id, fallback) {
    var el = document.getElementById(id);
    return el ? (el.textContent || '').trim() : (fallback || '');
}

function _imgToDataURL(imgEl) {
    return new Promise(function(resolve) {
        if (!imgEl) { resolve(null); return; }
        try {
            var canvas = document.createElement('canvas');
            var w = imgEl.naturalWidth || imgEl.width || 200;
            var h = imgEl.naturalHeight || imgEl.height || 200;
            canvas.width = w; canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.drawImage(imgEl, 0, 0, w, h);
            resolve({ data: canvas.toDataURL('image/png'), w: w, h: h });
        } catch (e) { resolve(null); }
    });
}

function _wrapText(pdf, text, maxWidth) {
    return pdf.splitTextToSize(text || '', maxWidth);
}

// Dirección de la página que verifica los certificados de ESTA línea (ADR-128). Se
// deduce de la URL del curso: los cursos viven en <repo>/02-Plataforma-Web/ y la
// página en la raíz del repo (ADR-070). Sin http(s) (curso abierto como archivo) no
// hay dirección que imprimir y se devuelve null.
function urlVerificacion(code) {
    if (!/^https?:$/.test(location.protocol)) return null;
    var base = location.pathname.replace(/\/02-Plataforma-Web\/[^\/]*$/, '/');
    if (base === location.pathname) base = location.pathname.replace(/[^\/]*$/, '');
    var pagina = location.host + base + 'verificar-certificado.html';
    return {
        visible: pagina,
        enlace: location.protocol + '//' + pagina + (code ? '?codigo=' + encodeURIComponent(code) : '')
    };
}

function downloadCertificatePDF() {
    var certModule = document.getElementById('module-' + (COURSE_CONFIG.totalModules - 1));
    var cert = certModule ? certModule.querySelector('.certificate') : null;
    if (!cert) {
        showNotification('El certificado aún no está disponible.');
        return;
    }

    // Localizar jsPDF (viene incluido en el bundle de html2pdf)
    var JsPDF = (window.jspdf && window.jspdf.jsPDF) || (typeof jsPDF !== 'undefined' ? jsPDF : null);
    if (!JsPDF) {
        showNotification('La librería de PDF no cargó. Verifica tu conexión.');
        if (confirm('¿Deseas usar la opción de Imprimir en su lugar?')) { window.print(); }
        return;
    }

    var code = _txt('certCode', 'certificado');
    var filename = 'Certificado-' + code + '.pdf';
    var mobile = isMobileDevice();
    showNotification('Generando PDF...');

    // Datos del certificado
    var student = _txt('studentName', 'Estudiante');
    var date = _txt('certDate', '');
    var score = _txt('finalScore', '');
    var group = _txt('certGroup', '');
    var region = _txt('certRegion', '');
    var totalTime = _txt('totalTime', '');
    var courseName = (COURSE_CONFIG.certificateCourseName || COURSE_CONFIG.title || '').toUpperCase();
    var courseDescription = COURSE_CONFIG.certificateDescription ||
        'ha completado exitosamente el curso de formación de la ' + (COURSE_CONFIG.platformName || 'Plataforma de Formación de Adultos ASC');

    // Cargar logos
    var ascImg = cert.querySelector('img[src*="logo-asc"]');
    var valleImg = cert.querySelector('img[src*="logo-vallescout"]');

    Promise.all([_imgToDataURL(ascImg), _imgToDataURL(valleImg)]).then(function(logos) {
        var logoASC = logos[0], logoValle = logos[1];

        // A4 portrait: 210 x 297 mm
        var pdf = new JsPDF('p', 'mm', 'a4');
        var pageW = 210, pageH = 297;

        // --- Marco morado exterior ---
        pdf.setDrawColor(98, 37, 153);
        pdf.setLineWidth(1.2);
        pdf.rect(8, 8, pageW - 16, pageH - 16);

        // --- Esquinas decorativas amarillas ---
        pdf.setDrawColor(255, 230, 117);
        pdf.setLineWidth(2);
        var cs = 20; // corner size
        // Top-left
        pdf.line(8, 8, 8 + cs, 8);
        pdf.line(8, 8, 8, 8 + cs);
        // Top-right
        pdf.line(pageW - 8, 8, pageW - 8 - cs, 8);
        pdf.line(pageW - 8, 8, pageW - 8, 8 + cs);
        // Bottom-left
        pdf.line(8, pageH - 8, 8 + cs, pageH - 8);
        pdf.line(8, pageH - 8, 8, pageH - 8 - cs);
        // Bottom-right
        pdf.line(pageW - 8, pageH - 8, pageW - 8 - cs, pageH - 8);
        pdf.line(pageW - 8, pageH - 8, pageW - 8, pageH - 8 - cs);

        var y = 30; // cursor vertical

        // --- Logos ---
        var logoH = 18;
        var logoGap = 8;
        var logoASCw = logoASC ? logoH * (logoASC.w / logoASC.h) : 0;
        var logoValleW = logoValle ? logoH * (logoValle.w / logoValle.h) : 0;
        var totalLogosW = logoASCw + logoGap + logoValleW;
        var logosX = (pageW - totalLogosW) / 2;
        if (logoASC) pdf.addImage(logoASC.data, 'PNG', logosX, y, logoASCw, logoH);
        if (logoValle) pdf.addImage(logoValle.data, 'PNG', logosX + logoASCw + logoGap, y, logoValleW, logoH);
        y += logoH + 6;

        // --- Encabezado institucional ---
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(98, 37, 153);
        pdf.text('ASOCIACIÓN SCOUTS DE COLOMBIA', pageW / 2, y, { align: 'center' });
        y += 5;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(120, 120, 120);
        // ADR-034: el nucleo no lleva vocabulario de dominio. El nombre de la linea
        // lo declara cada curso; si el HTML viene de un builder viejo que no lo emite,
        // se cae a un neutro antes que afirmar una linea equivocada (era 'Formación de
        // Adultos en el Movimiento' para las cuatro, falso en DI y en PJ).
        pdf.text(COURSE_CONFIG.lineName || COURSE_CONFIG.platformName || 'Plataforma de Formación de Adultos ASC', pageW / 2, y, { align: 'center' });
        y += 5;

        // --- Línea divisoria morada ---
        pdf.setDrawColor(98, 37, 153);
        pdf.setLineWidth(0.6);
        pdf.line(40, y, pageW - 40, y);
        y += 10;

        // --- Título "CERTIFICADO DE APROBACIÓN" ---
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(22);
        pdf.setTextColor(98, 37, 153);
        pdf.text('CERTIFICADO DE APROBACIÓN', pageW / 2, y, { align: 'center' });
        y += 12;

        // --- Banner morado con nombre del curso ---
        pdf.setFillColor(98, 37, 153);
        pdf.rect(20, y, pageW - 40, 14, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(13);
        pdf.setTextColor(255, 255, 255);
        var courseLines = _wrapText(pdf, courseName, pageW - 50);
        if (courseLines.length > 1) {
            pdf.setFontSize(11);
        }
        pdf.text(courseLines[0], pageW / 2, y + 9, { align: 'center' });
        y += 20;

        // --- "Se otorga a" ---
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(11);
        pdf.setTextColor(99, 99, 99);
        pdf.text('Se otorga el presente certificado a', pageW / 2, y, { align: 'center' });
        y += 10;

        // --- Nombre del estudiante ---
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(20);
        pdf.setTextColor(98, 37, 153);
        pdf.text(student, pageW / 2, y, { align: 'center' });
        // Subrayado amarillo bajo el nombre
        var nameW = pdf.getTextWidth(student);
        pdf.setDrawColor(255, 230, 117);
        pdf.setLineWidth(1.5);
        pdf.line((pageW - nameW) / 2 - 5, y + 2, (pageW + nameW) / 2 + 5, y + 2);
        y += 12;

        // --- Descripción ---
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(99, 99, 99);
        var descLines = _wrapText(pdf, courseDescription, pageW - 60);
        for (var i = 0; i < descLines.length && i < 3; i++) {
            pdf.text(descLines[i], pageW / 2, y, { align: 'center' });
            y += 5;
        }
        y += 5;

        // --- Tarjeta de detalles ---
        var detX = 25, detW = pageW - 50, detH = 38;
        pdf.setFillColor(249, 247, 252);
        pdf.rect(detX, y, detW, detH, 'F');
        pdf.setFillColor(98, 37, 153);
        pdf.rect(detX, y, 2, detH, 'F'); // borde izquierdo morado

        var colX1 = detX + 8;
        var colX2 = detX + detW / 2 + 5;
        var rowY = y + 8;
        var rowGap = 7;

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(60, 60, 60);

        function _detail(label, value, x, yy) {
            pdf.setFont('helvetica', 'bold');
            pdf.setTextColor(98, 37, 153);
            pdf.text(label, x, yy);
            pdf.setFont('helvetica', 'normal');
            pdf.setTextColor(60, 60, 60);
            pdf.text(String(value || '-'), x + pdf.getTextWidth(label) + 2, yy);
        }

        _detail('Fecha: ', date, colX1, rowY);
        _detail('Puntuación: ', score + '%', colX2, rowY);
        _detail('Grupo Scout: ', group, colX1, rowY + rowGap);
        _detail('Región: ', region, colX2, rowY + rowGap);
        _detail('Tiempo: ', totalTime + ' min', colX1, rowY + rowGap * 2);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(98, 37, 153);
        pdf.text('Estado: ', colX2, rowY + rowGap * 2);
        pdf.setTextColor(46, 125, 50);
        pdf.text('APROBADO', colX2 + pdf.getTextWidth('Estado: ') + 2, rowY + rowGap * 2);

        y += detH + 8;

        // --- Código de verificación ---
        var codeBoxH = 14;
        pdf.setDrawColor(98, 37, 153);
        pdf.setLineWidth(0.4);
        pdf.setLineDashPattern([1.5, 1.5], 0);
        pdf.setFillColor(250, 248, 253);
        pdf.rect(50, y, pageW - 100, codeBoxH, 'FD');
        pdf.setLineDashPattern([], 0);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.setTextColor(140, 140, 140);
        pdf.text('CÓDIGO DE VERIFICACIÓN', pageW / 2, y + 5, { align: 'center' });
        pdf.setFont('courier', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(98, 37, 153);
        pdf.text(code, pageW / 2, y + 11, { align: 'center' });
        y += codeBoxH + 6;

        // --- Footer ---
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7);
        pdf.setTextColor(150, 150, 150);
        // ADR-090: un curso cuyo destinatario no es adulto declara su platformName (build-course.js).
        pdf.text(COURSE_CONFIG.platformName || 'Plataforma de Formación de Adultos ASC', pageW / 2, pageH - 16, { align: 'center' });
        pdf.setFontSize(6);
        // ADR-128: el pie dice DONDE se verifica y, en el PDF, se puede pulsar con el
        // codigo ya puesto. Antes decia «en la plataforma web» sin decir cual.
        var verif = urlVerificacion(code);
        if (verif) {
            var pie = 'Verifica este certificado en ' + verif.visible;
            pdf.textWithLink(pie, (pageW - pdf.getTextWidth(pie)) / 2, pageH - 12, { url: verif.enlace });
        } else {
            pdf.text('Verifica este certificado con su código en la página de verificación de la plataforma', pageW / 2, pageH - 12, { align: 'center' });
        }

        // --- Guardar ---
        if (mobile) {
            var blob = pdf.output('blob');
            var url = URL.createObjectURL(blob);
            var link = document.createElement('a');
            link.href = url; link.download = filename; link.target = '_blank';
            document.body.appendChild(link); link.click();
            setTimeout(function() { document.body.removeChild(link); URL.revokeObjectURL(url); }, 5000);
        } else {
            pdf.save(filename);
        }
        showNotification('PDF descargado: ' + filename + ' 📥');
    }).catch(function(err) {
        if (typeof console !== 'undefined') console.error('Error PDF:', err);
        showNotification('Error al generar PDF. Intenta con Imprimir.', 'warning');
        if (confirm('¿Deseas usar la opción de Imprimir?')) { window.print(); }
    });
}

// --- Compartir ---
function shareResults() {
    var text = '¡He completado el curso ' + COURSE_CONFIG.title + '! 🏕️\n\n' +
        'Certificado: ' + document.getElementById('certCode').textContent + '\n' +
        'Puntuación: ' + document.getElementById('finalScore').textContent + '%\n\n' +
        (COURSE_CONFIG.shareHashtags || '#ScoutsSiempreListos #AdultosEnElMovimiento #ASC');
    if (navigator.share) {
        navigator.share({ title: COURSE_CONFIG.title + ' Completado', text: text });
    } else {
        navigator.clipboard.writeText(text);
        showNotification('¡Texto copiado al portapapeles! 📋');
    }
}

function restartCourse() {
    if (confirm('¿Estás seguro de que quieres reiniciar el curso? Se perderá todo el progreso.')) {
        localStorage.removeItem('courseProgress_' + COURSE_CONFIG.courseId);
        localStorage.removeItem('commitment_' + COURSE_CONFIG.courseId);
        location.reload();
    }
}

// --- Registration mode toggle ---
function toggleRegistrationMode(mode) {
    var newRegBtn = document.getElementById('toggleNewReg');
    var recoverBtn = document.getElementById('toggleRecover');
    var recoverySection = document.getElementById('recoverySection');
    var registrationForm = document.getElementById('registrationForm');

    if (mode === 'recover') {
        newRegBtn.classList.remove('active');
        recoverBtn.classList.add('active');
        recoverySection.classList.remove('hidden');
        registrationForm.style.display = 'none';
    } else {
        newRegBtn.classList.add('active');
        recoverBtn.classList.remove('active');
        recoverySection.classList.add('hidden');
        registrationForm.style.display = '';
    }
}

// --- Google Sheets ---
function sendToGoogleSheets(data) {
    if (!COURSE_CONFIG.googleScriptUrl) return;
    try {
        var indicator = document.getElementById('syncIndicator');
        if (indicator) indicator.classList.add('show');
        var payload = Object.assign({}, data, {
            token: 'ADULTOS_ASC_2026',
            timestamp: new Date().toISOString(),
            url: window.location.href
        });

        // Try CORS first, fall back to no-cors
        fetch(COURSE_CONFIG.googleScriptUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).then(function (response) {
            if (indicator) {
                indicator.textContent = '☁️ Guardado en la nube';
                indicator.classList.add('show');
                setTimeout(function () { indicator.classList.remove('show'); }, 2000);
            }
            return response.json().catch(function() { return {}; });
        }).catch(function () {
            // Fallback to no-cors mode for older Apps Script deployments
            fetch(COURSE_CONFIG.googleScriptUrl, {
                method: 'POST', mode: 'no-cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            }).then(function () {
                if (indicator) {
                    indicator.textContent = '☁️ Sincronizado con Google Sheets';
                    indicator.classList.add('show');
                    setTimeout(function () { indicator.classList.remove('show'); }, 2000);
                }
            }).catch(function () {
                if (indicator) {
                    indicator.textContent = '💾 Guardado localmente';
                    indicator.classList.add('show');
                    setTimeout(function () { indicator.classList.remove('show'); }, 2000);
                }
                // Datos guardados localmente (fallback silencioso)
            });
        });
    } catch (e) {
        // Google Sheets no disponible, progreso guardado localmente
        var indicator = document.getElementById('syncIndicator');
        if (indicator) {
            indicator.textContent = '💾 Guardado localmente';
            indicator.classList.add('show');
            setTimeout(function () { indicator.classList.remove('show'); }, 2000);
        }
    }
}

// --- Timers ---
// Incrementar studyTime cada minuto y guardar progreso (solo si esta en un modulo de contenido)
setInterval(function () {
    if (currentModule > 0) {
        studyTime += 1;
        updateStats();
        updateElapsedTime();
    }
    saveProgress();
}, 60000);


// ============================================================================
// SESION RECORDADA Y AVANCE ENTRE CURSOS (22-nov-2026)
// ============================================================================
// Hasta hoy el avance recuperado quedaba solo en el curso donde se pedia: al abrir
// otro curso habia que pedir otro codigo (el dueno recupero curso por curso).
// Ahora, tras un codigo valido, el backend entrega una llave de sesion que se guarda
// en este navegador. Todos los cursos viven en el mismo dominio, asi que cualquier
// curso que se abra sin avance local la usa para traer el suyo sin pedir codigo.
// La llave la valida el backend (hoja Sesiones, solo el hash); "Cerrar sesion" en el
// portal la revoca.
var CLAVE_SESION_ASC = 'ascSesion';

function leerSesionAsc_() {
    try {
        var s = JSON.parse(localStorage.getItem(CLAVE_SESION_ASC) || 'null');
        if (s && s.email && /^[0-9a-f]{64}$/.test(s.llave || '')) return s;
    } catch (e) {}
    return null;
}

function guardarSesionAsc_(email, llave) {
    if (!email || !/^[0-9a-f]{64}$/.test(llave || '')) return;
    guardarLocal(CLAVE_SESION_ASC, JSON.stringify({ email: String(email).toLowerCase(), llave: llave, desde: new Date().toISOString() }));
}

function borrarSesionAsc_() {
    try { localStorage.removeItem(CLAVE_SESION_ASC); } catch (e) {}
}

// Se llama al principio de aplicarAvanceRecuperado_ en cada linea. Hace tres cosas
// que antes faltaban en las cuatro lineas (Rover ya filtraba):
//  1. guarda la llave de sesion si el backend la mando;
//  2. deja SOLO las filas de este curso: el backend devuelve las de todos, y los
//     modulos de otro curso marcaban como hechos modulos de este;
//  3. si este curso ya tiene certificado emitido, lo reabre con su mismo codigo.
function prepararRecuperado_(data, email) {
    if (!data || !data.success || !data.data) return data;
    var d = data.data;
    if (d.session) guardarSesionAsc_(email || (d.registration && d.registration.email), d.session);
    var deEsteCurso = function (x) { return x && x.course === COURSE_CONFIG.courseId; };
    d.modules = (d.modules || []).filter(deEsteCurso);
    d.quizzes = (d.quizzes || []).filter(deEsteCurso);
    var cert = (d.certificates || []).filter(deEsteCurso)[0];
    if (cert && cert.certificateCode) {
        try {
            var clave = 'certificate_issued_' + COURSE_CONFIG.courseId;
            if (!localStorage.getItem(clave)) {
                guardarLocal(clave, JSON.stringify({
                    name: (d.registration && d.registration.fullName) || '',
                    code: cert.certificateCode, date: cert.completionDate || '',
                    score: cert.score, course: COURSE_CONFIG.courseId }));
            }
        } catch (e) {}
    }
    // Perfil reutilizable para los demas cursos (autollenado del registro).
    if (d.registration && d.registration.fullName && typeof saveGlobalUserProfile === 'function') {
        saveGlobalUserProfile({ fullName: d.registration.fullName, age: d.registration.age,
            group: d.registration.group, region: d.registration.region,
            email: d.registration.email || email, motivation: '' });
    }
    return data;
}

// Al abrir un curso sin avance local y con sesion: se trae el avance sin codigo.
// Si la persona ya esta inscrita en ESTE curso (o tiene modulos en el), se aplica;
// si no, solo se autollena el registro: abrir un curso no es inscribirse en el.
function autoRecuperarConSesion_() {
    if (typeof userProfile !== 'undefined' && userProfile && userProfile.fullName) return;
    if (!COURSE_CONFIG.googleScriptUrl) return;
    var ses = leerSesionAsc_();
    if (!ses) return;
    var url = COURSE_CONFIG.googleScriptUrl +
        '?action=recover&v=2&email=' + encodeURIComponent(ses.email) +
        '&course=' + encodeURIComponent(COURSE_CONFIG.courseId) +
        '&session=' + encodeURIComponent(ses.llave);
    fetch(url, { redirect: 'follow' })
        .then(function (r) { return r.json(); })
        .then(function (data) {
            if (!data || !data.success || !data.data) {
                if (data && data.data && data.data.sessionError) borrarSesionAsc_();
                return;
            }
            // Mientras tanto la persona pudo registrarse a mano: no se pisa.
            if (typeof userProfile !== 'undefined' && userProfile && userProfile.fullName) return;
            var d = data.data;
            var tieneAqui = d.registeredInCourse === true ||
                (d.modules || []).some(function (m) { return m && m.course === COURSE_CONFIG.courseId; });
            if (tieneAqui && typeof aplicarAvanceRecuperado_ === 'function') {
                var msg = document.getElementById('recoveryMessage') || document.createElement('div');
                aplicarAvanceRecuperado_(data, ses.email, msg);
            } else {
                prepararRecuperado_(data, ses.email);
                if (typeof prefillFromGlobalProfile === 'function') prefillFromGlobalProfile();
            }
        })
        .catch(function () { /* sin red: se sigue como siempre */ });
}

window.addEventListener('DOMContentLoaded', function () {
    // Despues de loadProgress() de la linea, que corre en su propio DOMContentLoaded.
    setTimeout(autoRecuperarConSesion_, 0);
    setTimeout(montarBotonRetro_, 0);
});

// ============================================================================
// OBSERVACIONES, RECOMENDACIONES Y FELICITACIONES (22-nov-2026)
// ============================================================================
// Boton en la barra superior de cada curso, junto a "Volver a Cursos" (no flotante:
// uno fijo taparia botones del curso). ANONIMO por defecto: el correo solo viaja si
// la persona marca que quiere respuesta. Va con text/plain para que el navegador no
// haga preflight (Apps Script no lo contesta) y la respuesta se pueda leer.
function montarBotonRetro_() {
    if (document.getElementById('retroBtn') || !COURSE_CONFIG.googleScriptUrl) return;
    var barra = document.querySelector('.top-bar-inner');
    if (!barra) return;
    var volver = barra.querySelector('.back-link');
    var btn = document.createElement('button');
    btn.id = 'retroBtn';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Enviar una observación, recomendación o felicitación');
    btn.textContent = '💬 Tu opinión';
    // Mismo aspecto que a.back-link (styles.css de cada linea), sin su clase: las
    // pruebas buscan .back-link como enlace unico.
    btn.style.cssText = 'border:0;background:transparent;cursor:pointer;padding:0;' +
        'color:' + (volver ? getComputedStyle(volver).color : '#ffe675') + ';font-size:0.85em;font-weight:600;font-family:inherit;';
    btn.onclick = abrirRetro_;
    // Los dos enlaces juntos a la derecha, como estaba "Volver a Cursos" solo.
    var grupo = document.createElement('span');
    grupo.style.cssText = 'display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:flex-end;';
    if (volver) { barra.insertBefore(grupo, volver); grupo.appendChild(btn); grupo.appendChild(volver); }
    else { grupo.appendChild(btn); barra.appendChild(grupo); }
}

function abrirRetro_() {
    if (document.getElementById('retroModal')) return;
    var m = document.createElement('div');
    m.id = 'retroModal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    m.setAttribute('aria-labelledby', 'retroTitulo');
    m.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px;';
    m.innerHTML =
        '<div style="background:#fff;color:#222;max-width:480px;width:100%;border-radius:12px;padding:20px;max-height:90vh;overflow:auto;">' +
        '<h2 id="retroTitulo" style="margin:0 0 8px;font-size:1.2rem;">Tu opinión nos ayuda a mejorar</h2>' +
        '<p style="margin:0 0 12px;font-size:.9rem;color:#555;">Es anónima: no enviamos tu nombre ni tu correo, salvo que pidas respuesta. No escribas nombres de otras personas.</p>' +
        '<fieldset style="border:0;padding:0;margin:0 0 12px;"><legend style="font-weight:600;margin-bottom:6px;">¿Qué quieres dejarnos?</legend>' +
        '<label style="display:block;margin:4px 0;"><input type="radio" name="retroTipo" value="observacion" checked> Una observación</label>' +
        '<label style="display:block;margin:4px 0;"><input type="radio" name="retroTipo" value="recomendacion"> Una recomendación</label>' +
        '<label style="display:block;margin:4px 0;"><input type="radio" name="retroTipo" value="felicitacion"> Una felicitación</label></fieldset>' +
        '<label for="retroTexto" style="font-weight:600;">Tu mensaje</label>' +
        '<textarea id="retroTexto" maxlength="2000" rows="5" style="width:100%;box-sizing:border-box;margin:6px 0 12px;padding:8px;font:inherit;"></textarea>' +
        '<label style="display:block;margin-bottom:6px;"><input type="checkbox" id="retroQuiere"> Quiero que me respondan</label>' +
        '<div id="retroContactoBox" style="display:none;"><label for="retroContacto">Correo para responderte</label>' +
        '<input type="email" id="retroContacto" style="width:100%;box-sizing:border-box;margin:6px 0 4px;padding:8px;font:inherit;">' +
        '<p style="font-size:.8rem;color:#555;margin:0 0 8px;">Solo lo usamos para responder este mensaje (Ley 1581 de 2012).</p></div>' +
        '<p id="retroEstado" role="status" style="min-height:1.2em;font-size:.9rem;margin:8px 0;"></p>' +
        '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
        '<button type="button" id="retroCancelar" class="btn btn-secondary">Cerrar</button>' +
        '<button type="button" id="retroEnviar" class="btn">Enviar</button></div></div>';
    document.body.appendChild(m);
    var cerrar = function () { m.remove(); var b = document.getElementById('retroBtn'); if (b) b.focus(); };
    document.getElementById('retroCancelar').onclick = cerrar;
    m.addEventListener('keydown', function (e) { if (e.key === 'Escape') cerrar(); });
    m.addEventListener('click', function (e) { if (e.target === m) cerrar(); });
    var quiere = document.getElementById('retroQuiere');
    quiere.onchange = function () {
        document.getElementById('retroContactoBox').style.display = quiere.checked ? 'block' : 'none';
        if (quiere.checked) {
            var c = document.getElementById('retroContacto');
            var ses = leerSesionAsc_();
            if (!c.value) c.value = (typeof userProfile !== 'undefined' && userProfile && userProfile.email) || (ses && ses.email) || '';
        }
    };
    document.getElementById('retroEnviar').onclick = enviarRetro_;
    document.getElementById('retroTexto').focus();
}

function enviarRetro_() {
    var estado = document.getElementById('retroEstado');
    var tipoEl = document.querySelector('input[name="retroTipo"]:checked');
    var texto = (document.getElementById('retroTexto').value || '').trim();
    var quiere = document.getElementById('retroQuiere').checked;
    var contacto = (document.getElementById('retroContacto').value || '').trim();
    if (texto.length < 5) { estado.textContent = '⚠️ Escribe tu mensaje.'; return; }
    if (quiere && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contacto)) { estado.textContent = '⚠️ Escribe un correo válido para responderte.'; return; }
    var boton = document.getElementById('retroEnviar');
    boton.disabled = true;
    estado.textContent = 'Enviando…';
    var cuerpo = { action: 'feedback', token: 'ADULTOS_ASC_2026', tipo: tipoEl ? tipoEl.value : 'observacion',
        texto: texto, quiereRespuesta: quiere, contacto: quiere ? contacto : '',
        linea: COURSE_CONFIG.lineName || '', curso: COURSE_CONFIG.courseId };
    fetch(COURSE_CONFIG.googleScriptUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(cuerpo) })
        .then(function (r) { return r.json(); })
        .then(function (res) {
            if (res && res.success) {
                estado.textContent = '✅ ¡Gracias! Recibimos tu mensaje.';
                document.getElementById('retroTexto').value = '';
                setTimeout(function () { var m = document.getElementById('retroModal'); if (m) m.remove(); }, 1800);
            } else {
                estado.textContent = '⚠️ ' + ((res && res.error) || 'No pudimos enviarlo. Intenta de nuevo.');
                boton.disabled = false;
            }
        })
        .catch(function () { estado.textContent = '⚠️ Sin conexión. Intenta de nuevo.'; boton.disabled = false; });
}
