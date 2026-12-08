// ============================================
// engine.linea.js — EXTENSIÓN de la línea Política de Adultos en el Movimiento
// Se concatena ANTES de engine.core.js (aquí viven las variables globales).
//
// Qué va aquí: lo que NO es idéntico en las 3 líneas — textos propios (el número
// del curso al que se remite, el pie del PDF) y componentes exclusivos de la línea.
// Lo demás está en el núcleo compartido; si tocas algo que también usan las otras
// líneas, va en _MOTOR/engine.core.js del repo raíz, no aquí.
// ============================================

// ============================================
// MOTOR DE CURSOS - PLATAFORMA DE FORMACION DE ADULTOS ASC
// Este archivo es generado automaticamente por build-course.js
// Las variables COURSE_CONFIG y QUIZ_ANSWERS son inyectadas por el builder
// ============================================

// --- Variables globales ---
let currentModule = 0;
let moduleProgress = [];
let quizScores = [];
let startTime = new Date();
let studyTime = 0;
let sessionStartTime = null;
let reflections = {};
let photos = {};
let selfAssessments = {};
let personalPlans = {};
let userProfile = {};

// Version de la escala de grados de dominio del autodiagnostico de competencias.
// Subir este numero cuando cambien los criterios de los grados: invalida los perfiles
// ya guardados, que quedarian describiendo peldanos distintos a los que el adulto eligio.
// v2 (02-ago-2026): correccion doctrinal de los grados en 4 de las 7 competencias
// (DECISIONES.md raiz ADR-023, Fase 2). Ver ESTADO-AUDITORIA.md.
const COMPETENCY_SCALE_VERSION = 2;

// --- Escritura segura en localStorage ---
// saveProgress() no manejaba el fallo en absoluto y mostraba el indicador de "guardado"
// sin comprobar que la escritura hubiera funcionado. Si localStorage falla (cuota llena,
// modo privado de Safari, almacenamiento bloqueado por politica del navegador), el
// estudiante veia el visto verde y perdia su trabajo sin enterarse. Ahora se entera.
var _avisoAlmacenamiento = false;



// --- Inicializacion ---
window.addEventListener('DOMContentLoaded', function () {
    moduleProgress = new Array(COURSE_CONFIG.totalModules).fill(false);
    sessionStartTime = new Date();
    shuffleQuizOptions();
    loadProgress();
    prefillFromGlobalProfile();
    updateElapsedTime();
});

window.addEventListener('beforeunload', function () {
    saveProgress();
});

// --- Persistencia ---
function saveProgress() {
    var key = 'courseProgress_' + COURSE_CONFIG.courseId;
    var progress = {
        userProfile: userProfile, moduleProgress: moduleProgress,
        quizScores: quizScores, studyTime: studyTime, reflections: reflections, photos: photos, selfAssessments: selfAssessments, personalPlans: personalPlans,
        currentModule: currentModule, startTime: startTime.toISOString(),
        lastSaved: new Date().toISOString(), version: '3.0'
    };
    // Solo confirmar visualmente si la escritura funciono de verdad.
    if (!guardarLocal(key, JSON.stringify(progress))) return;
    var indicator = document.getElementById('saveIndicator');
    if (indicator) { indicator.classList.add('show'); setTimeout(function () { indicator.classList.remove('show'); }, 2000); }
}

function loadProgress() {
    var key = 'courseProgress_' + COURSE_CONFIG.courseId;
    var saved = localStorage.getItem(key);
    if (saved) {
        var p = JSON.parse(saved);
        userProfile = p.userProfile || {};
        moduleProgress = p.moduleProgress || new Array(COURSE_CONFIG.totalModules).fill(false);
        quizScores = p.quizScores || [];
        studyTime = p.studyTime || 0;
        reflections = p.reflections || {};
        photos = p.photos || {};
        selfAssessments = p.selfAssessments || {};
        personalPlans = p.personalPlans || {};
        currentModule = p.currentModule || 0;
        startTime = new Date(p.startTime || new Date());
        if (userProfile.fullName) {
            showModule(currentModule);
            var welcomeEl = document.getElementById('welcomeName');
            if (welcomeEl) welcomeEl.textContent = userProfile.fullName.split(' ')[0];
            showNotification('¡Bienvenido de vuelta, ' + userProfile.fullName.split(' ')[0] + '! 👋');
        }
        Object.keys(reflections).forEach(function (k) {
            var ta = document.getElementById('reflection-' + k);
            if (ta) ta.value = reflections[k];
        });
        restoreCommitment();
        Object.keys(photos).forEach(function (k) {
            var preview = document.getElementById('photo-preview-' + k);
            var actions = document.getElementById('photo-actions-' + k);
            if (preview && photos[k] && photos[k].dataUrl) {
                preview.innerHTML = '<img src="' + photos[k].dataUrl + '" alt="Imagen guardada">';
                if (actions) actions.classList.remove('hidden');
            }
        });
        if (typeof restoreAssessmentSelections === 'function') restoreAssessmentSelections();
        if (typeof restorePlanState === 'function') restorePlanState();
        if (typeof initPlanBuilders === 'function') initPlanBuilders();
        updateStats();
        updateProgress();
    }
}

// --- Autodiagnóstico de competencias (self-assessment) y perfil ---
// Trasladado desde _MOTOR/engine.core.js el 14-sep-2026 (ADR-034, Fase 1). Es el
// plano del ADULTO: las 7 competencias esenciales del Diccionario de Competencias
// (ASC ago-2020) con sus grados de dominio. Solo esta linea lo usa —
// competencias-esenciales (Curso 4) escribe el perfil, plan-personal (Curso 5) lo lee.
// Mientras vivio en el nucleo compartido, su vocabulario viajo por copia a las otras
// dos lineas y llego a publicarse en un ejercicio sobre areas de crecimiento del joven.

function recordAssessmentGrade(assessmentId, competenceId, level) {
    if (!selfAssessments[assessmentId]) selfAssessments[assessmentId] = { grades: {} };
    selfAssessments[assessmentId].grades[competenceId] = level;
    selfAssessments[assessmentId].updatedAt = new Date().toISOString();
    selfAssessments[assessmentId].scaleVersion = COMPETENCY_SCALE_VERSION;
}

// Restore selection state if user has saved assessment grades
function restoreAssessmentSelections() {
    Object.keys(selfAssessments).forEach(function (aid) {
        var saved = selfAssessments[aid] || {};
        // Selecciones hechas con una escala anterior: los grados ya no describen los
        // mismos peldanos, asi que se descartan en vez de restaurarse en silencio.
        if (saved.grades && Object.keys(saved.grades).length &&
            saved.scaleVersion !== COMPETENCY_SCALE_VERSION) {
            selfAssessments[aid] = { grades: {} };
            var container = document.getElementById('sa-' + aid);
            if (container && !container.querySelector('.sa-scale-notice')) {
                var notice = document.createElement('div');
                notice.className = 'info-box sa-scale-notice';
                notice.innerHTML = '<strong>🔄 Actualizamos este autodiagnóstico.</strong><br>Corregimos los grados de varias competencias para que coincidan con el Diccionario de Competencias oficial. Como los peldaños cambiaron, tus respuestas anteriores se borraron: <strong>vuelve a calificarte</strong> con los criterios nuevos.';
                container.insertBefore(notice, container.firstChild);
            }
            saveProgress();
            return;
        }
        var grades = saved.grades || {};
        Object.keys(grades).forEach(function (compId) {
            var radio = document.querySelector('input[name="sa-' + aid + '-' + compId + '"][value="' + grades[compId] + '"]');
            if (radio) radio.checked = true;
        });
    });
}

function getCompetencyProfile() {
    // Clave con apellido de linea desde el 14-sep-2026 (ADR-034 Fase 1 B2): las 4
    // lineas y las 2 apps comparten dominio y por tanto localStorage; sin apellido,
    // cualquier otra podia leer este perfil (y una lo hizo).
    // MIGRACION: quien ya tenia su perfil bajo la clave vieja no lo pierde — se lee
    // una vez y se copia a la nueva. La vieja no se borra: no la lee nadie mas.
    try {
        var raw = localStorage.getItem('politica-adultos:competencyProfile');
        if (!raw) {
            var legado = localStorage.getItem('competencyProfile');
            if (legado) { guardarLocal('politica-adultos:competencyProfile', legado); raw = legado; }
        }
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

// Un perfil guardado con una escala anterior describe peldanos distintos a los que el
// adulto eligio: sus grados ya no significan lo mismo. No se puede reinterpretar, hay
// que rehacer el autodiagnostico.
function isProfileStale(profile) {
    return !!profile && profile.scaleVersion !== COMPETENCY_SCALE_VERSION;
}

// El perfil del Curso 4 debe aparecer solo, sin depender de que el adulto pulse el boton
// "Cargar mi perfil": si no lo pulsa, ve el constructor vacio y pierde la precarga que el
// Curso 4 le prometio (y tampoco se entera de que su perfil quedo con una escala vieja).
// Si ya empezo a llenar su plan, no se pisa lo que escribio: solo se evalua el aviso.
function initPlanBuilders() {
    var banners = document.querySelectorAll('[id^="pb-profile-"]');
    [].forEach.call(banners, function (banner) {
        var builderId = banner.id.replace('pb-profile-', '');
        var plan = personalPlans[builderId];
        var yaEmpezo = !!(plan && plan.competences && Object.keys(plan.competences).length);
        if (!yaEmpezo) {
            loadProfileIntoPlan(builderId);
            return;
        }
        // Plan en curso: respetar lo escrito, pero avisar si el perfil quedo obsoleto.
        var profile = getCompetencyProfile();
        if (isProfileStale(profile)) {
            banner.classList.add('no-profile');
            banner.innerHTML = '<strong>🔄 Actualizamos el autodiagnóstico del Curso 4.</strong><br>Corregimos los grados de varias competencias, así que el perfil con el que empezaste este plan ya no describe los mismos peldaños. Tu plan sigue intacto — pero conviene <strong>repetir el autodiagnóstico</strong> del Curso 4 y revisar si tus prioridades siguen siendo esas.';
        }
    });
}

function calculateAssessment(assessmentId) {
    var data = selfAssessments[assessmentId];
    var container = document.getElementById('sa-' + assessmentId);
    if (!container) return;
    var blocks = container.querySelectorAll('.competence-block');
    if (!data || !data.grades || Object.keys(data.grades).length < blocks.length) {
        showNotification('⚠️ Te falta marcar el grado en alguna competencia. Revisa que las hayas calificado todas.', 'warning');
        return;
    }
    // Build entries with name + grade for ranking
    var entries = [];
    blocks.forEach(function (b) {
        var compId = b.getAttribute('data-competence');
        var compName = b.querySelector('.competence-name')?.textContent.trim() || compId;
        var grade = data.grades[compId];
        entries.push({ id: compId, name: compName, grade: grade });
    });
    entries.sort(function (a, b) { return b.grade - a.grade; });
    var topN = Math.min(3, entries.length);
    var bottomN = Math.min(3, entries.length);
    var strengths = entries.slice(0, topN);
    var opportunities = entries.slice(-bottomN).reverse();
    // Save final result
    data.strengths = strengths.map(function (e) { return e.id; });
    data.opportunities = opportunities.map(function (e) { return e.id; });
    data.completedAt = new Date().toISOString();
    saveProgress();
    // Save to global key for cross-course consumption.
    // Por guardarLocal, no en un catch vacio (AUDITORIA.md check E-bis): este perfil
    // lo consume el Curso 5 para precargar el plan personal. Si se pierde en silencio,
    // el alumno rehace el autodiagnostico sin saber por que.
    guardarLocal('politica-adultos:competencyProfile', JSON.stringify({
        grades: data.grades,
        strengths: data.strengths,
        opportunities: data.opportunities,
        completedAt: data.completedAt,
        sourceCourse: COURSE_CONFIG.courseId,
        scaleVersion: COMPETENCY_SCALE_VERSION
    }));
    // Sincronizacion en segundo plano al backend (persistencia hibrida)
    if (userProfile && userProfile.email && typeof sendToGoogleSheets === 'function') {
        sendToGoogleSheets({
            action: 'assessment',
            email: userProfile.email,
            name: userProfile.fullName,
            course: COURSE_CONFIG.courseId,
            assessmentId: assessmentId,
            grades: data.grades
        });
    }
    // Render result
    var avgGrade = (entries.reduce(function (s, e) { return s + e.grade; }, 0) / entries.length).toFixed(1);
    var resultEl = document.getElementById('sa-result-' + assessmentId);
    if (resultEl) {
        resultEl.innerHTML =
            '<h3>📊 Tu perfil de competencias</h3>' +
            '<p style="text-align:center;color:#555;margin-bottom:8px;">Grado promedio: <strong style="color:#622599;font-size:1.2em;">' + avgGrade + ' / 4</strong></p>' +
            '<div class="profile-summary">' +
                '<div class="profile-strengths"><h4>💪 Tus fortalezas</h4><ul>' +
                    strengths.map(function (e) { return '<li><strong>' + e.name + '</strong> — Grado ' + e.grade + '</li>'; }).join('') +
                '</ul></div>' +
                '<div class="profile-opportunities"><h4>🌱 Tus áreas de oportunidad</h4><ul>' +
                    opportunities.map(function (e) { return '<li><strong>' + e.name + '</strong> — Grado ' + e.grade + '</li>'; }).join('') +
                '</ul></div>' +
            '</div>' +
            '<div class="profile-recommendation">' +
                '<strong>💡 Recomendación:</strong> tus áreas de oportunidad son las que conviene priorizar en tu <em>Plan Personal de Desarrollo</em>. Cuando tomes el <strong>Curso 5 — Tu Plan Personal</strong>, este perfil quedará pre-cargado para sugerirte por dónde empezar.' +
            '</div>';
        resultEl.classList.remove('hidden');
        resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    showNotification('✅ Perfil calculado y guardado');
}

function loadProfileIntoPlan(builderId) {
    var profile = getCompetencyProfile();
    var banner = document.getElementById('pb-profile-' + builderId);
    if (!profile || !profile.opportunities) {
        if (banner) {
            banner.classList.add('no-profile');
            banner.innerHTML = '<strong>ℹ️ No encontramos tu perfil del Curso 4.</strong><br>Si todavía no has hecho el autodiagnóstico, te recomendamos hacerlo primero — pero puedes construir tu plan igual marcando manualmente las competencias que quieres trabajar.';
        }
        return;
    }
    if (isProfileStale(profile)) {
        if (banner) {
            banner.classList.add('no-profile');
            banner.innerHTML = '<strong>🔄 Actualizamos el autodiagnóstico del Curso 4.</strong><br>Corregimos los grados de varias competencias para que coincidan con el Diccionario de Competencias oficial, así que tu perfil anterior ya no describe los mismos peldaños. <strong>Vuelve al Curso 4 y repite el autodiagnóstico</strong> — son pocos minutos y tu plan quedará bien calibrado. Mientras tanto puedes marcar las competencias a mano.';
        }
        return;
    }
    if (banner) {
        banner.classList.remove('no-profile');
        banner.innerHTML = '<strong>✅ Tu perfil del Curso 4 está cargado.</strong><br>Tus 3 áreas de oportunidad ya vienen pre-seleccionadas. Puedes cambiarlas si quieres.';
    }
    // Pre-check the 3 opportunities and show their grade
    var grades = profile.grades || {};
    profile.opportunities.forEach(function (compId) {
        var checkbox = document.querySelector('.pb-comp-check[data-competence="' + compId + '"]');
        if (checkbox) {
            checkbox.checked = true;
            togglePlanCompetence(builderId, compId);
        }
    });
    Object.keys(grades).forEach(function (compId) {
        var gradeEl = document.getElementById('pb-grade-' + compId);
        if (gradeEl) {
            gradeEl.textContent = 'Grado ' + grades[compId];
            if (profile.opportunities.indexOf(compId) >= 0) gradeEl.classList.add('priority');
        }
    });
    showNotification('✅ Perfil del Curso 4 cargado');
}

// generatePlan ya no vive aqui (14-sep-2026, ADR-034 Fase 1 B): esta en el nucleo,
// y lee sus textos del HTML que deja render.plan-builder.js a partir de los `labels`
// del JSON del curso. Las 3 copias por linea diferian SOLO por vocabulario.

// Lo unico del plano del adulto que el plan imprime: el grado actual de cada
// competencia esencial, junto al nombre. El nucleo lo invoca si existe.
function planPrioritySuffix(compId) {
    var profile = getCompetencyProfile();
    var grades = (profile && profile.grades) || {};
    return grades[compId] ? ' (Grado actual: ' + grades[compId] + ')' : '';
}

// --- Recovery from server ---
function recoverProgress() {
    var emailInput = document.getElementById('recoveryEmail');
    var email = emailInput.value.trim();
    var msgDiv = document.getElementById('recoveryMessage');

    if (!email) {
        showNotification('⚠️ Ingresa tu correo electrónico', 'warning');
        return;
    }

    // Ley 1581 de 2012. La autorizacion va donde se capturan los datos, y desde el
    // ADR-080 recuperar el avance PUEDE CREAR LA INSCRIPCION: es una puerta de
    // entrada mas, no solo una de vuelta. La del registro la bloquea el navegador
    // con `required`; esta no vive dentro de un <form>, asi que se mira a mano.
    var consentRec = document.getElementById('consentRecover');
    if (consentRec && !consentRec.checked) {
        showNotification('⚠️ Para continuar, autoriza el tratamiento de tus datos', 'warning');
        return;
    }

    msgDiv.style.display = 'block';
    msgDiv.innerHTML = '<p style="color: #622599; font-weight: 600;">📧 Enviando un código a tu correo...</p>';

    // ADR-139 - DOS PASOS. Con solo escribir un correo ajeno se veian el nombre,
    // la edad, el grupo, los puntajes y los certificados de otra persona. Ahora
    // este paso solo pide que el backend mande un codigo a ese correo; los datos
    // llegan en confirmarCodigoRecuperacion(), con el codigo. v=2 le dice al
    // backend que esta pagina ya sabe hacerlo.
    var url = COURSE_CONFIG.googleScriptUrl +
        '?action=recover&v=2&email=' + encodeURIComponent(email) +
        '&course=' + encodeURIComponent(COURSE_CONFIG.courseId);

    fetch(url, { redirect: 'follow' })
        .then(function(response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.json();
        })
        .then(function(data) {
            if (data && data.success && data.data && data.data.codeSent) {
                var grupo = document.getElementById('recoveryCodeGroup');
                if (grupo) grupo.classList.remove('hidden');
                msgDiv.innerHTML = '<p style="color: #622599; font-weight: 600;">📧 ' + escapeHtml(data.data.message) + '</p>';
                var campo = document.getElementById('recoveryCode');
                if (campo) { campo.value = ''; campo.focus(); }
            } else {
                var motivo = (data && data.error) || 'No pudimos enviar el código.';
                msgDiv.innerHTML = '<p style="color: #B34700; font-weight: 600;">⚠️ ' + escapeHtml(motivo) + '</p>';
            }
        })
        .catch(function(err) {
            if (typeof console !== 'undefined') console.error('[Recovery] Error:', err);
            msgDiv.innerHTML = '<p style="color: #C62828; font-weight: 600;">❌ Error al conectar con el servidor.</p>' +
                '<p style="color: #636363; margin-top: 10px;">Error: ' + escapeHtml(err && err.message ? err.message : String(err)) + '</p>' +
                '<p style="color: #636363; margin-top: 5px;">Verifica tu conexion a internet e intenta de nuevo.</p>';
        });
}

// Paso 2 de recuperar (ADR-139): con el codigo, el backend devuelve el avance y
// anota la autorizacion que se acaba de marcar en las filas que no la tenian.
function confirmarCodigoRecuperacion() {
    var email = document.getElementById('recoveryEmail').value.trim();
    var codigo = (document.getElementById('recoveryCode').value || '').replace(/\s/g, '');
    var msgDiv = document.getElementById('recoveryMessage');
    if (!/^\d{6}$/.test(codigo)) {
        showNotification('⚠️ El código tiene 6 dígitos', 'warning');
        return;
    }
    msgDiv.style.display = 'block';
    msgDiv.innerHTML = '<p style="color: #622599; font-weight: 600;">🔄 Buscando tu avance...</p>';

    var url = COURSE_CONFIG.googleScriptUrl +
        '?action=recover&v=2&email=' + encodeURIComponent(email) +
        '&course=' + encodeURIComponent(COURSE_CONFIG.courseId) +
        '&code=' + encodeURIComponent(codigo) +
        '&consentVersion=' + encodeURIComponent(CONSENT_VERSION);

    fetch(url, { redirect: 'follow' })
        .then(function(response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.json();
        })
        .then(function(data) { aplicarAvanceRecuperado_(data, email, msgDiv); })
        .catch(function(err) {
            if (typeof console !== 'undefined') console.error('[Recovery] Error:', err);
            msgDiv.innerHTML = '<p style="color: #C62828; font-weight: 600;">❌ Error al conectar con el servidor.</p>' +
                '<p style="color: #636363; margin-top: 10px;">Error: ' + escapeHtml(err && err.message ? err.message : String(err)) + '</p>' +
                '<p style="color: #636363; margin-top: 5px;">Verifica tu conexion a internet e intenta de nuevo.</p>';
        });
}

function aplicarAvanceRecuperado_(data, email, msgDiv) {
    // Solo las filas de ESTE curso, la llave de sesion y el certificado ya emitido (engine.core.js).
    if (typeof prepararRecuperado_ === 'function') data = prepararRecuperado_(data, email);
    // El Apps Script devuelve: { success: true, data: { registration, modules, quizzes, certificates } }
    var isFound = (data && data.found) || (data && data.success && data.data);

    if (isFound) {
        var serverData = data.data || data;
        var reg = serverData.registration || data.userProfile || {};
        var mods = serverData.modules || [];
        var quizzes = serverData.quizzes || [];

        // Reconstruir userProfile desde registration
        if (reg.fullName || reg.name) {
            userProfile = {
                fullName: reg.fullName || reg.name || '',
                age: reg.age || '',
                group: reg.group || '',
                region: reg.region || '',
                email: reg.email || email,
                motivation: reg.motivation || '',
                registrationDate: reg.registrationDate || reg.timestamp || ''
            };
        } else if (data.userProfile) {
            userProfile = data.userProfile;
        }

        // Reconstruir moduleProgress desde modules array
        if (mods.length > 0) {
            moduleProgress = new Array(COURSE_CONFIG.totalModules).fill(false);
            mods.forEach(function(m) {
                var modNum = m.moduleCompleted || m.module;
                if (modNum !== undefined && modNum < moduleProgress.length) {
                    moduleProgress[modNum] = true;
                }
            });
        } else if (data.moduleProgress) {
            moduleProgress = data.moduleProgress;
        }

        // Reconstruir quizScores desde quizzes array
        if (quizzes.length > 0) {
            quizScores = [];
            quizzes.forEach(function(q) {
                var modNum = q.module;
                var score = q.score;
                if (modNum !== undefined && score !== undefined) {
                    quizScores[modNum] = parseInt(score);
                }
            });
        } else if (data.quizScores) {
            quizScores = data.quizScores;
        }

        // StudyTime: el unico dato de sesion que el backend sigue devolviendo
        if (data.studyTime) studyTime = data.studyTime;

        // ADR-074 - AQUI NO SE HIDRATA NINGUN TEXTO, A PROPOSITO.
        // `recover` no esta autenticado: pide un correo y nada mas. Por eso el
        // backend dejo de mandar lo que la persona escribio -reflexiones,
        // compromisos, planes, catalogos y los grados del autodiagnostico- y solo
        // dice QUE hay guardado (serverData.saved), nunca que dice.
        // Eso vive en el navegador donde se escribio, y alli sigue: es local por
        // diseno. Si algun dia se quiere recuperarlo entre dispositivos, primero
        // hay que autenticar a la persona, no ampliar esta respuesta.
        var guardado = serverData.saved || {};
        var anotaciones = 0;
        Object.keys(guardado.reflections || {}).forEach(function (cid) {
            anotaciones += (guardado.reflections[cid] || []).length;
        });
        Object.keys(guardado.commitments || {}).forEach(function (cid) {
            anotaciones += guardado.commitments[cid] || 0;
        });
        anotaciones += (guardado.plans || []).length +
                       (guardado.catalogs || []).length +
                       (guardado.assessments || []).length;

        saveProgress();
        updateStats();
        updateProgress();

        // --- ADR-080: recuperar TAMBIEN inscribe en este curso ---
        // `recover` busca por correo y devuelve la inscripcion que encuentre,
        // sea del curso que sea. Hasta hoy se entraba aqui con el registro de
        // OTRO curso, se hacia este entero y al final se escribia el
        // certificado pero nunca la inscripcion. Medido el 21-sep-2026: 7
        // certificados sin fila, y SEIS eran la linea Desarrollo Institucional
        // entera -seis cursos completados que el panel mostraba con 0 adultos-.
        // Se inscribe SOLO ante un `false` explicito. Si el campo no viene
        // -deployment anterior al ADR-080- no se toca nada: un `undefined` no
        // puede leerse como "vuelve a inscribirla", que seria duplicar filas.
        var inscritoAhora = false;
        if (serverData.registeredInCourse === false && userProfile && userProfile.fullName) {
            // Campo a campo y no con spread, para que se vea que `motivation`
            // va vacia: `recover` no la devuelve desde el ADR-074, y rellenarla
            // con cualquier cosa seria poner palabras en boca de alguien.
            sendToGoogleSheets({
                action: 'register',
                fullName: userProfile.fullName,
                age: userProfile.age,
                group: userProfile.group,
                region: userProfile.region,
                email: userProfile.email,
                motivation: '',
                registrationDate: new Date().toISOString(),
                course: COURSE_CONFIG.courseId,
                // La caja de recuperar se marco para llegar aqui (ADR-139).
                consent: { version: CONSENT_VERSION }
            });
            inscritoAhora = true;
        }

        // Determinar último módulo completado
        var lastModule = data.currentModule || 0;
        if (!lastModule && moduleProgress.length > 0) {
            for (var i = moduleProgress.length - 1; i >= 0; i--) {
                if (moduleProgress[i]) { lastModule = i + 1; break; }
            }
        }

        var firstName = userProfile.fullName ? userProfile.fullName.split(' ')[0] : 'Scout';
        var welcomeEl = document.getElementById('welcomeName');
        if (welcomeEl) welcomeEl.textContent = firstName;

        var completedCount = moduleProgress.filter(Boolean).length;
        showNotification('¡Avance recuperado, ' + firstName + '! ' + completedCount + ' módulos completados 🎉');

        // ADR-080: si acabamos de inscribirla en este curso, se dice. Es la
        // otra mitad de la decision -- el dato se arregla y el texto lo cuenta.
        var avisoInscripcion = inscritoAhora
            ? '<p style="color: #2e7d32; margin-top: 10px;">Te inscribimos en <strong>este curso</strong> con esos mismos datos.</p>'
            : '';
        var avisoAnotaciones = anotaciones > 0
            ? '<p style="color: #636363; margin-top: 10px;">Tienes <strong>' + anotaciones +
              '</strong> anotaciones guardadas (reflexiones, compromisos o planes). ' +
              'Lo que escribes <strong>no se recupera por correo</strong>: tu copia está en el navegador donde lo escribiste. ' +
              '(Las reflexiones las recibe también el equipo de formación; tu compromiso del cierre, no.) ' +
              'Abre el curso en ese dispositivo para verlas.</p>'
            : '';

        if (anotaciones > 0 || inscritoAhora) {
            msgDiv.style.display = 'block';
            msgDiv.innerHTML = '<p style="color: #2e7d32; font-weight: 600;">✅ Recuperamos tu avance: ' +
                completedCount + ' módulos.</p>' + avisoInscripcion + avisoAnotaciones;
        } else {
            msgDiv.style.display = 'none';
        }
        showModule(lastModule > 0 ? lastModule : 1);
    } else {
        var reason = (data && (data.error || data.message)) || 'No se encontró avance asociado a este correo.';
        // Un codigo errado no es "no tienes cuenta": se dice que hacer con el codigo.
        if (data && data.data && data.data.codeError) {
            msgDiv.innerHTML = '<p style="color: #B34700; font-weight: 600;">⚠️ ' + escapeHtml(reason) + '</p>' +
                (data.data.codeError === 'incorrecto' ? '' :
                '<p style="color: #636363; margin-top: 10px;">Pulsa <strong>Recuperar</strong> otra vez para recibir un código nuevo.</p>');
            return;
        }
        msgDiv.innerHTML = '<p style="color: #B34700; font-weight: 600;">⚠️ ' + escapeHtml(reason) + '</p>' +
            '<p style="color: #636363; margin-top: 10px;">Puedes registrarte como nuevo usuario.</p>' +
            '<button class="btn" style="margin-top: 10px;" onclick="toggleRegistrationMode(\'new\')">🆕 Registrarme</button>';
    }
}
