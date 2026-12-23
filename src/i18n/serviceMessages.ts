import type { AppLanguage } from './types';
import {
  getLocalizedEquipment,
  getLocalizedMuscle,
  getLocalizedWeekday,
} from './taxonomy';
import type { WeekdayCode } from '../types/workout';

const EXACT_PHRASES_EN: Record<string, string> = {
  // Weekly review & adaptation summaries
  'Effectue tes séances cette semaine pour débloquer ton bilan adaptatif.':
    'Complete your workouts this week to unlock your adaptive review.',
  'Semaine chargée avec une fatigue élevée : surveille ta récupération avant d’augmenter les charges.':
    'Heavy week with elevated fatigue: monitor your recovery before increasing loads.',
  'Plusieurs séances manquées récemment : un ajustement de planning ou de durée peut t’aider à garder le rythme.':
    'Several sessions missed recently: adjusting your schedule or session duration may help you stay consistent.',
  // Strategies & option titles
  'Équilibré': 'Balanced',
  'Optimisé': 'Optimized',
  'Orienté objectif': 'Goal-focused',
  'Manuel': 'Manual',
  'Option équilibrée': 'Balanced option',
  'Option optimisée': 'Optimized option',
  'Option orientée objectif': 'Goal-focused option',
  'Programme équilibré': 'Balanced program',
  'Programme optimisé': 'Optimized program',
  'Programme orienté objectif': 'Goal-focused program',
  'Programme 1 · Équilibré': 'Program 1 · Balanced',
  'Programme 2 · Optimisé': 'Program 2 · Optimized',
  'Programme 3 · Orienté objectif': 'Program 3 · Goal-focused',
  'Pôles matériel groupés & transitions réduites':
    'Grouped equipment stations & fewer transitions',
  'Répartition symétrique poussée/tirage et chaîne antérieure/postérieure, sans doublon de mouvement dans une même séance.':
    'Symmetric push/pull and anterior/posterior balance, with no duplicate movement patterns in the same session.',
  'Sélectionne des polyarticulaires haut rendement autour de 1 à 2 postes matériel par séance pour réduire les installations.':
    'Selects high-yield compound movements around 1 to 2 equipment stations per session to minimize setup time.',
  'Adapte la structure des séances, la sélection des mouvements, le volume et les plages de répétitions sur ta hiérarchie d’objectifs et tes zones prioritaires.':
    'Adapts session structure, exercise selection, volume, and rep ranges to your goal hierarchy and priority areas.',
  // Goals
  'Prise de masse': 'Muscle Growth',
  'Force maximale': 'Max Strength',
  'Perte de graisse': 'Fat Loss',
  'Remise en forme': 'General Fitness',
  'Endurance musculaire': 'Muscular Endurance',
  // Levels
  'debutant': 'beginner',
  'intermediaire': 'intermediate',
  'avance': 'advanced',
  // Split names
  'Full Body': 'Full Body',
  'Haut / Bas': 'Upper / Lower',
  'Push / Pull / Jambes': 'Push / Pull / Legs',
  'Haut / Bas / Full Body': 'Upper / Lower / Full Body',
  // Program disclaimers / warnings
  'Aucun exercice disponible dans ta salle pour ce groupe musculaire.':
    'No exercise available in your gym for this muscle group.',
  'Aucune séance compatible disponible avec ce matériel et ces restrictions.':
    'No compatible session is available with this equipment and these restrictions.',
  'Tes préférences de matériel à éviter ont été assouplies pour préserver le choix, sans jamais contourner tes limitations physiques.':
    'Your equipment-to-avoid preferences were relaxed to preserve options, without ever bypassing your physical limitations.',
  'Équilibre poussée/tirage respecté': 'Push/pull balance maintained',
  'Séance complète': 'Full session',
  'Séance partielle': 'Partial session',
  'Compatible': 'Compatible',
  'Prudence': 'Caution',
  'À éviter': 'Avoid',
  // Storage errors
  'Données invalides ou corrompues.': 'Invalid or corrupted data.',
  'Format de sauvegarde non reconnu.': 'Unrecognized backup format.',
  'Stockage plein : impossible de sauvegarder.': 'Storage full: unable to save.',
  'Aucun instantané de sauvegarde disponible.': 'No backup snapshot available.',
  'Instantané impossible à restaurer.': 'Unable to restore snapshot.',
  'localStorage indisponible dans cet environnement.': 'localStorage is unavailable in this environment.',
  'IndexedDB indisponible.': 'IndexedDB is unavailable.',
  // Safety filter caution advices (exact)
  'Privilégie une amplitude sans douleur, garde les omoplates stables et évite les charges lourdes au-dessus de l’horizontale.':
    'Use a pain-free range of motion, keep your shoulder blades stable, and avoid heavy overhead loads.',
  'Garde le bassin verrouillé contre le dossier ou en position neutre, charge modérée et arrêt immédiat en cas de tension lombaire.':
    'Keep your pelvis locked against the pad or in a neutral position, use moderate loads, and stop immediately if you feel lower back tension.',
  'Réduis l’amplitude de flexion (reste dans la zone indolore), garde l’alignement genou-orteils et privilégie un tempo contrôlé.':
    'Reduce flexion range (stay in a pain-free zone), keep knees aligned with toes, and use a controlled tempo.',
  'Privilégie une prise neutre (haltères, corde ou poignée), garde les poignets alignés et évite le verrouillage brutal des coudes.':
    'Favor a neutral grip (dumbbells, rope, or handle), keep wrists straight, and avoid locking out the elbows abruptly.',
  'Garde la tête dans le prolongement de la colonne, épaules basses, sans jamais tirer sur la nuque.':
    'Keep your head aligned with your spine and shoulders down, never pulling on your neck.',
  // Safety filter exact reasons
  'Appui direct sur les genoux mentionné dans l’exercice (prévoir tapis épais ou variante sans appui rotulien).':
    'Direct pressure on the knees mentioned in the exercise (use a thick mat or a knee-friendly variation).',
  'Appui dynamique alterné sur une main sollicitant les poignets en extension.':
    'Dynamic alternating single-hand support placing stress on extended wrists.',
  'Appui dynamique alterné sur un seul bras créant une surcharge instable sur l’épaule porteuse.':
    'Dynamic alternating single-arm support creating unstable load on the supporting shoulder.',
  'Appui ou impact majeur en hyperextension sur les poignets et les coudes.':
    'Major load or impact in hyperextension on the wrists and elbows.',
  'Appui sur les mains ou en pompe sollicitant les poignets en extension et les coudes.':
    'Hand-supported or push-up position placing stress on extended wrists and elbows.',
  'Back Lever : tension extrême sur le tendon du coude (biceps distal) et les poignets bras tendus.':
    'Back lever: extreme stress on the elbow tendon (distal biceps) and straight-arm wrists.',
  'Barre appuyée sur le haut du dos près de la base cervicale.':
    'Barbell resting on the upper back near the base of the neck.',
  'Barre droite imposant une supination ou pronation forcée des poignets et une tension élevée sur les coudes.':
    'Straight bar forcing fixed supination or pronation of the wrists and high elbow stress.',
  'Développé Arnold impliquant une rotation combinée sous charge au-dessus de l’épaule.':
    'Arnold press involves combined rotation under load above shoulder level.',
  'Développé guillotine avec coudes écartés sous charge : surveiller poignets et coudes.':
    'Guillotine press with flared elbows under load: monitor wrists and elbows.',
  'Développé guillotine : barre descendue directement vers le cou/nuque (risque de tension ou hyperextension cervicale).':
    'Guillotine press: bar lowered directly toward the neck (risk of cervical strain or hyperextension).',
  'Développé guillotine : descente vers la nuque en forte abduction d’épaule et contrainte capsulaire antérieure majeure.':
    'Guillotine press: lowering toward the neck places severe anterior capsule stress in wide shoulder abduction.',
  'Dips non assistés exerçant une forte pression en extension sur les poignets et les coudes.':
    'Unassisted dips placing heavy extension stress on wrists and elbows.',
  'Dips non assistés sollicitant fortement l’avant de l’épaule en extension profonde.':
    'Unassisted dips placing heavy stress on the front of the shoulder in deep extension.',
  'Exercice sauté, pliométrique ou à impact élevé générant de fortes forces de réception sur les genoux.':
    'Jumping, plyometric, or high-impact exercise generating strong landing forces on the knees.',
  'Exercice sollicitant directement la musculature du cou et le rachis cervical.':
    'Exercise directly loading the neck muscles and cervical spine.',
  'Extension de genou en chaîne ouverte générant un fort cisaillement antérieur sur le tendon rotulien.':
    'Open-chain knee extension generating high anterior shear on the patellar tendon.',
  'Extension triceps derrière la tête : garder la tête posée et la nuque neutre sans pousser contre l’appui.':
    'Overhead/behind-the-head triceps extension: keep head supported and neck neutral without pushing against the pad.',
  'Figure de gainage ou suspension intense sollicitant la ceinture scapulaire et la nuque (éviter de crisper les cervicales).':
    'Intense hold or hanging skill loading the shoulder girdle and neck (avoid tensing the cervical spine).',
  'Figure de levier ou rotation extrême en suspension bras tendus imposant un couple majeur sur l’épaule et la coiffe.':
    'Extreme straight-arm lever or hanging rotation placing heavy torque on the shoulder and rotator cuff.',
  'Flexion du genou contre résistance : surveiller le confort articulaire en fin de course.':
    'Resisted knee flexion: monitor joint comfort at end range.',
  'Flexion-extension de hanche sous tension impliquant un cisaillement ou maintien lombaire élevé.':
    'Loaded hip flexion/extension involving high lumbar shear or stabilization demand.',
  'Flexion unilatérale ou en cisaillement antérieur extrême sur l’articulation du genou.':
    'Single-leg flexion or extreme anterior shear on the knee joint.',
  'Forte contrainte en flexion sur les coudes (barre au front / skull crusher).':
    'High flexion stress on the elbows (skull crusher / lying extension).',
  'Forte ouverture ou étirement scapulo-huméral avec implication secondaire des épaules.':
    'Wide shoulder opening or stretch with secondary shoulder involvement.',
  'Forte traction/compression sur les trapèzes supérieurs et la charnière cervicale.':
    'Heavy traction/compression on the upper traps and cervical junction.',
  'Gainage intense ou asymétrique exigeant un verrouillage strict du bassin pour protéger les lombaires.':
    'Intense or asymmetric core hold requiring strict pelvic lock to protect the lower back.',
  'Implique la préhension et l’avant-bras en muscle secondaire (poignets/coudes sollicités).':
    'Involves grip and forearms as secondary muscles (wrist/elbow load).',
  'Implique les épaules comme muscle secondaire (mouvement de poussée ou de tirage du haut du corps).':
    'Involves shoulders as a secondary muscle (upper-body pushing or pulling).',
  'Les instructions demandent un buste penché ou un contrôle strict du placement lombaire.':
    'Instructions call for a hinged torso or strict lower-back alignment control.',
  'Les instructions impliquent de placer les mains derrière la tête ou de fléchir la nuque.':
    'Instructions involve placing hands behind the head or flexing the neck.',
  'Les instructions mentionnent un placement de charge sur les épaules ou bras levés au-dessus de la tête.':
    'Instructions mention loading on the shoulders or raising arms overhead.',
  'Mouvement abdominal dorsal : ne jamais tirer sur la nuque, garder le regard vers le plafond.':
    'Supine ab exercise: never pull on your neck, keep your gaze toward the ceiling.',
  'Mouvement calisthénique unilatéral au poids du corps concentrant la charge sur une seule épaule.':
    'Unilateral bodyweight calisthenics move concentrating load on a single shoulder.',
  'Mouvement ciblant directement le poignet ou la préhension sous tension.':
    'Movement directly targeting the wrist or grip under tension.',
  'Mouvement de pompe sollicitant l’avant de l’épaule en appui (amplitude et placement scapulaire à contrôler).':
    'Push-up variation loading the front of the shoulder (control depth and scapular position).',
  'Mouvement derrière la tête ou vers la nuque sur chaîne scapulo-humérale (forte contrainte capsulaire et sous-acromiale).':
    'Behind-the-head/neck shoulder movement (high capsular and subacromial stress).',
  'Mouvement explosif ou de stabilisation lourde sollicitant fortement l’épaule.':
    'Explosive or heavy stabilization movement placing high stress on the shoulder.',
  'Mouvement exposant à une hyperextension, un fouetté ou une flexion répétée du bas du dos.':
    'Movement exposing the lower back to hyperextension, whipping, or repeated flexion.',
  'Mouvement guidé des membres inférieurs : veiller à ne pas décoller ni arrondir le bas du dos en fin de descente.':
    'Guided lower-body movement: avoid lifting or rounding the lower back at the bottom.',
  'Mouvement passant derrière la tête/nuque (contrainte cervicale directe).':
    'Movement passing behind the head/neck (direct cervical stress).',
  'Muscle-Up : transition dynamique à fort impact sur les coudes et prise forcée (false grip) sur les poignets.':
    'Muscle-up: dynamic transition with high elbow impact and forced false grip on wrists.',
  'Muscle-Up : transition explosive tirage-poussée en rotation interne brutale et forte charge sur l’épaule.':
    'Muscle-up: explosive pull-to-push transition with abrupt internal rotation and heavy shoulder load.',
  'Pédalage/mouvement cyclique du genou : régler la hauteur de selle pour éviter une flexion excessive.':
    'Cycling/repetitive knee motion: adjust seat height to avoid excessive flexion.',
  'Planche / Maltese : cisaillement antérieur extrême sur l’épaule en protraction maximale bras tendus.':
    'Planche / Maltese: extreme anterior shoulder shear in maximal straight-arm protraction.',
  'Planche / Maltese : poids du corps complet en hyperextension maximale du poignet et verrouillage du coude.':
    'Planche / Maltese: full bodyweight in maximal wrist hyperextension and locked elbows.',
  'Pompe avec décollement d’une main reportant dynamiquement la charge sur un seul poignet en extension.':
    'Push-up lifting one hand, dynamically transferring load onto a single extended wrist.',
  'Rotation du tronc : limiter l’amplitude et garder le bassin fixe pour protéger les lombaires.':
    'Torso rotation: limit range of motion and keep pelvis stable to protect the lower back.',
  'Rowing buste penché sans appui thoracique maintenant les lombaires en porte-à-faux.':
    'Unsupported bent-over row holding the lower back cantilevered under load.',
  'Sollicitation directe des fléchisseurs/extenseurs du poignet et de l’avant-bras en muscle principal.':
    'Direct loading of the wrist flexors/extensors and forearms as primary muscles.',
  'Sollicite directement les épaules en muscle principal (amplitude et charge à contrôler).':
    'Directly targets the shoulders as a primary muscle (control range and load).',
  'Sollicite directement les lombaires comme muscle principal.':
    'Directly targets the lower back as a primary muscle.',
  'Sollicite les lombaires en muscle secondaire (maintien du gainage nécessaire).':
    'Engages the lower back as a secondary muscle (core bracing required).',
  'Sollicite les quadriceps et implique une flexion/extension active du genou.':
    'Targets the quadriceps and involves active knee flexion/extension.',
  'Sollicite les trapèzes en secondaire (surveiller l’absence de crispation des épaules/nuque).':
    'Engages the traps as a secondary muscle (avoid tensing shoulders/neck).',
  'Suspension bras tendus exigeante pour la préhension, les poignets et les coudes.':
    'Straight-arm hang demanding on grip, wrists, and elbows.',
  'Tirage vertical en rotation interne (risque d’accrochage sous-acromial sur épaule sensible).':
    'Vertical pull in internal rotation (subacromial impingement risk for sensitive shoulders).',
  'Traction, pompe ou dip unilatéral imposant tout le poids du corps sur un seul poignet et un seul coude.':
    'Single-arm pull-up, push-up, or dip placing full bodyweight on one wrist and elbow.',
  'Travail des bras assis buste penché : conserver le dos neutre et une charge modérée.':
    'Seated bent-over arm work: keep a neutral back and moderate load.',
  'Travail des épaules pouvant recruter les trapèzes supérieurs : maintenir la nuque relâchée et alignée.':
    'Shoulder work that can recruit upper traps: keep your neck relaxed and aligned.',
  'Travail direct des bras impliquant une flexion/extension répétée du coude.':
    'Direct arm work involving repeated elbow flexion/extension.',
  // Non-medical safety disclaimer
  'Information sportive indicative uniquement : ces programmes et filtres s’appuient sur les métadonnées du catalogue et ne constituent ni un diagnostic médical, ni une prescription, ni une garantie d’absence de risque. En cas de douleur, blessure ou pathologie, consulte un professionnel de santé ou un kinésithérapeute.':
    'Fitness guidance only: these programs and filters rely on catalog metadata and do not constitute medical advice, a diagnosis, or a guarantee of injury prevention. If you have pain, an injury, or a medical condition, consult a healthcare professional or physical therapist.',
};

const MUSCLE_SWAP_RX_LIST: Array<[RegExp, string]> = [
  [/(?<![\p{L}])Cuisses & Fessiers(?![\p{L}])/gu, 'Legs & Glutes'],
  [/(?<![\p{L}])Ischio-jambiers(?![\p{L}])/gu, 'Hamstrings'],
  [/(?<![\p{L}])Avant-bras(?![\p{L}])/gu, 'Forearms'],
  [/(?<![\p{L}])Grand dorsal(?![\p{L}])/gu, 'Latissimus Dorsi'],
  [/(?<![\p{L}])Grand dentelé(?![\p{L}])/gu, 'Serratus Anterior'],
  [/(?<![\p{L}])Trapèze supérieur(?![\p{L}])/gu, 'Upper Traps'],
  [/(?<![\p{L}])Trapèzes(?![\p{L}])/gu, 'Traps'],
  [/(?<![\p{L}])Rhomboïdes(?![\p{L}])/gu, 'Rhomboids'],
  [/(?<![\p{L}])Deltoïdes(?![\p{L}])/gu, 'Deltoids'],
  [/(?<![\p{L}])Pectoraux(?![\p{L}])/gu, 'Chest'],
  [/(?<![\p{L}])Quadriceps(?![\p{L}])/gu, 'Quadriceps'],
  [/(?<![\p{L}])Fessiers(?![\p{L}])/gu, 'Glutes'],
  [/(?<![\p{L}])Mollets(?![\p{L}])/gu, 'Calves'],
  [/(?<![\p{L}])Lombaires(?![\p{L}])/gu, 'Lower Back'],
  [/(?<![\p{L}])Abdominaux(?![\p{L}])/gu, 'Abs'],
  [/(?<![\p{L}])Abducteurs(?![\p{L}])/gu, 'Abductors'],
  [/(?<![\p{L}])Adducteurs(?![\p{L}])/gu, 'Adductors'],
  [/(?<![\p{L}])Dorsaux(?![\p{L}])/gu, 'Lats'],
  [/(?<![\p{L}])Épaules(?![\p{L}])/gu, 'Shoulders'],
  [/(?<![\p{L}])Epaules(?![\p{L}])/gu, 'Shoulders'],
  [/(?<![\p{L}])Dos(?![\p{L}])/gu, 'Back'],
  [/(?<![\p{L}])Bras(?![\p{L}])/gu, 'Arms'],
  [/(?<![\p{L}])Cou(?![\p{L}])/gu, 'Neck'],
];

const LIMITATION_PHRASES_EN: Array<[RegExp, string]> = [
  [/(?<![\p{L}])Épaules sensibles(?![\p{L}])/gu, 'Sensitive shoulders'],
  [/(?<![\p{L}])Bas du dos \(lombaires\)(?![\p{L}])/gu, 'Lower back'],
  [/(?<![\p{L}])Bas du dos(?![\p{L}])/gu, 'Lower back'],
  [/(?<![\p{L}])Genoux sensibles(?![\p{L}])/gu, 'Sensitive knees'],
  [/(?<![\p{L}])Genoux(?![\p{L}])/gu, 'Knees'],
  [/(?<![\p{L}])Poignets \/ [Cc]oudes(?![\p{L}])/gu, 'Wrists / Elbows'],
  [/(?<![\p{L}])Cervicales \/ nuque(?![\p{L}])/gu, 'Neck / Cervical spine'],
  [/(?<![\p{L}])Cervicales \/ Cou(?![\p{L}])/gu, 'Neck / Cervical spine'],
];

function translateInlineTokens(text: string): string {
  let out = text;
  for (const [rx, en] of MUSCLE_SWAP_RX_LIST) {
    out = out.replace(rx, en);
  }
  for (const [rx, en] of LIMITATION_PHRASES_EN) {
    out = out.replace(rx, en);
  }
  return out
    .replace(/(?<![\p{L}])Prise de masse(?![\p{L}])/gu, 'Muscle Growth')
    .replace(/(?<![\p{L}])Force maximale(?![\p{L}])/gu, 'Max Strength')
    .replace(/(?<![\p{L}])Perte de graisse(?![\p{L}])/gu, 'Fat Loss')
    .replace(/(?<![\p{L}])Remise en forme(?![\p{L}])/gu, 'General Fitness')
    .replace(/(?<![\p{L}])Endurance musculaire(?![\p{L}])/gu, 'Muscular Endurance')
    .replace(/(?<![\p{L}])(debutant|débutant)(?![\p{L}])/giu, 'beginner')
    .replace(/(?<![\p{L}])(intermediaire|intermédiaire)(?![\p{L}])/giu, 'intermediate')
    .replace(/(?<![\p{L}])(avance|avancé)(?![\p{L}])/giu, 'advanced')
    .replace(/(?<![\p{L}])hiérarchie\s*:/giu, 'hierarchy:')
    .replace(/(?<![\p{L}])polyarticulaires(?![\p{L}])/giu, 'compounds')
    .replace(/(?<![\p{L}])polyarticulaire(?![\p{L}])/giu, 'compound')
    .replace(/(?<![\p{L}])rép\./gu, 'reps')
    .replace(/(?<![\p{L}])composés(?![\p{L}])/gu, 'compounds')
    .replace(/(?<![\p{L}])isolations(?![\p{L}])/gu, 'isolations')
    .replace(/(?<![\p{L}])composé(?![\p{L}])/gu, 'compound')
    .replace(/(?<![\p{L}])isolation(?![\p{L}])/gu, 'isolation')
    .replace(/(?<![\p{L}])séances(?![\p{L}])/gu, 'sessions')
    .replace(/(?<![\p{L}])séance(?![\p{L}])/gu, 'session')
    .replace(/(?<![\p{L}])séries(?![\p{L}])/gu, 'sets')
    .replace(/(?<![\p{L}])série(?![\p{L}])/gu, 'set')
    .replace(/(?<![\p{L}])sem\./gu, 'wk.')
    .replace(/(?<![\p{L}])repos(?![\p{L}])/gu, 'rest')
    .replace(/(?<![\p{L}])volume effectif(?![\p{L}])/giu, 'effective volume')
    .replace(/(?<![\p{L}])plafond(?![\p{L}])/giu, 'ceiling')
    // Generated day title phrases
    .replace(/Bas du corps/g, 'Lower Body')
    .replace(/Haut du corps/g, 'Upper Body')
    .replace(/Bas Efficience/g, 'Lower Efficiency')
    .replace(/Haut Efficience/g, 'Upper Efficiency')
    .replace(/Circuit Efficience/g, 'Efficiency Circuit')
    .replace(/Pull Efficience/g, 'Pull Efficiency')
    .replace(/Push Efficience/g, 'Push Efficiency')
    .replace(/Récupération Efficience/g, 'Efficiency Recovery')
    .replace(/Récupération active/g, 'Active Recovery')
    .replace(/Chaîne postérieure/g, 'Posterior Chain')
    .replace(/Pôles groupés/g, 'Grouped Stations')
    .replace(/Sans perte de temps/g, 'Time-efficient')
    .replace(/Complet & Équilibre/g, 'Full & Balanced')
    .replace(/Équilibre/g, 'Balanced')
    .replace(/Épaisseur & Posture/g, 'Thickness & Posture')
    .replace(/Épaisseur & Biceps/g, 'Thickness & Biceps')
    .replace(/Angles & posture/g, 'Angles & Posture')
    .replace(/Angles & Isolation/g, 'Angles & Isolation')
    .replace(/Angles & Rappel/g, 'Angles & Touch-up')
    .replace(/Force & base/g, 'Strength & Base')
    .replace(/Gainage & Cardio léger/g, 'Core & Light Cardio')
    .replace(/Gainage & Cardio/g, 'Core & Cardio')
    .replace(/Posture & Gainage/g, 'Posture & Core')
    .replace(/Antagonistes/g, 'Antagonists')
    .replace(/Polyvalent/g, 'All-round')
    .replace(/Hypertrophie/g, 'Hypertrophy')
    .replace(/Densité/g, 'Density');
}

function translateDayToken(token: string): string {
  const days: WeekdayCode[] = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  if (days.includes(token as WeekdayCode)) {
    return getLocalizedWeekday(token as WeekdayCode, 'en');
  }
  return token;
}

/**
 * Pure display-layer translator for French strings emitted by business services
 * (`programGenerator`, `adaptationEngine`, `safetyFilter`, `storage`).
 * Does NOT modify any engine logic, score, rule, or stored data.
 */
export function localizeServiceMessage(
  raw: string | undefined | null,
  lang: AppLanguage,
): string {
  if (!raw) return '';
  if (lang === 'fr') return raw;

  const trimmed = raw.trim();
  if (EXACT_PHRASES_EN[trimmed]) return EXACT_PHRASES_EN[trimmed];

  // --- Program generator dynamic templates ---
  let m: RegExpMatchArray | null;

  m = trimmed.match(/^Calibré sur (.+?) \((.+?), (\d+) séance\(s\)\/sem\., (.+?), ratio poussée\/tirage (\d+:\d+)\)\.$/);
  if (m) {
    const goalPart = translateInlineTokens(m[1]).replace(/\bhiérarchie :/g, 'hierarchy:');
    return `Calibrated for ${goalPart} (${translateInlineTokens(m[2])}, ${m[3]} sessions/wk, ${translateInlineTokens(m[4])}, push/pull ratio ${m[5]}).`;
  }

  m = trimmed.match(/^(\d+) changement\(s\) de poste matériel sur la semaine(?: dans « (.+?) »)?(.*?) \((.+?)\), calibré sous (\d+) min\.$/);
  if (m) {
    const gymPart = m[2] ? ` in "${m[2]}"` : '';
    const extraPart = m[3] ? translateInlineTokens(m[3]).replace(/\bhiérarchie :/g, 'hierarchy:') : '';
    return `${m[1]} equipment transition(s) per week${gymPart}${extraPart} (${translateInlineTokens(m[4])}), calibrated under ${m[5]} min.`;
  }

  m = trimmed.match(/^Priorités : (.+?) · Objectifs : (.+?) \((.+?)\)\.$/);
  if (m) {
    return `Priorities: ${translateInlineTokens(m[1])} · Goals: ${translateInlineTokens(m[2])} (${translateInlineTokens(m[3])}).`;
  }

  m = trimmed.match(/^Structuré pour (.+?) \((.+?)\)\.$/);
  if (m) {
    return `Structured for ${translateInlineTokens(m[1])} (${translateInlineTokens(m[2])}).`;
  }

  m = trimmed.match(/^Harmonieux · (.+)$/);
  if (m) {
    return `Balanced · ${translateInlineTokens(m[1])}`;
  }

  m = trimmed.match(/^Priorité (.+?) \((.+?)\)$/);
  if (m) {
    return `Priority ${translateInlineTokens(m[1])} (${translateInlineTokens(m[2])})`;
  }

  m = trimmed.match(/^Priorité (.+)$/);
  if (m) {
    return `Priority ${translateInlineTokens(m[1])}`;
  }

  m = trimmed.match(/^Sollicitation indirecte assurée via les mouvements polyarticulaires pour : (.+)\.$/);
  if (m) {
    return `Indirect stimulation provided via compound movements for: ${translateInlineTokens(m[1])}.`;
  }

  m = trimmed.match(/^Dépassement de volume hebdomadaire résiduel malgré l’ajustement automatique pour : (.+)\.$/);
  if (m) {
    return `Residual weekly volume above target despite automatic adjustment for: ${translateInlineTokens(m[1])}.`;
  }

  m = trimmed.match(/^Équilibre poussée\/tirage asymétrique \((\d+) séries poussée vs (\d+) séries tirage\), dû aux contraintes de matériel, de limitations ou de priorités ciblées\.$/);
  if (m) {
    return `Asymmetric push/pull balance (${m[1]} push sets vs ${m[2]} pull sets), due to equipment, limitation, or targeted priority constraints.`;
  }

  m = trimmed.match(/^Groupes musculaires non couverts ou incomplets par sécurité\/matériel : (.+)\.$/);
  if (m) {
    return `Muscle groups uncovered or incomplete due to safety/equipment: ${translateInlineTokens(m[1])}.`;
  }

  m = trimmed.match(/^(\d+) séance\(s\) prévue\(s\) retirée\(s\) faute d’exercices strictement compatibles sans contourner tes limitations \((\d+) séance\(s\) conservée\(s\)\/semaine\)\.$/);
  if (m) {
    return `${m[1]} planned session(s) removed due to no strictly compatible exercises respecting your limitations (${m[2]} session(s) kept per week).`;
  }

  m = trimmed.match(/^(\d+) séance\(s\) prévue\(s\) retirée\(s\) faute d’exercices strictement compatibles sans contourner tes limitations : aucune séance compatible disponible avec ce matériel et ces restrictions\.$/);
  if (m) {
    return `${m[1]} planned session(s) removed due to no strictly compatible exercises respecting your limitations: none available with this equipment and these restrictions.`;
  }

  m = trimmed.match(/^Récupération adaptable : (.+?) s’enchaînent à ~24h \(repère habituel ~(\d+)h\)\. Réduis les charges ou espace les séances si la fatigue locale persiste\.$/);
  if (m) {
    return `Adaptive recovery note: ${translateInlineTokens(m[1])} fall ~24h apart (typical guideline ~${m[2]}h). Lower loads or space sessions if local fatigue persists.`;
  }

  m = trimmed.match(/^Aucun exercice classé « Compatible » automatiquement avec tes limitations \((.+?)\) et ton matériel\. (\d+) exercice\(s\) classé\(s\) « Prudence » restent accessibles après validation individuelle\.$/);
  if (m) {
    return `No exercise automatically rated "Compatible" with your limitations (${translateInlineTokens(m[1])}) and equipment. ${m[2]} exercise(s) rated "Caution" remain accessible after individual review.`;
  }

  m = trimmed.match(/^Aucun exercice compatible disponible avec tes limitations \((.+?)\) et le matériel de ta salle\.$/);
  if (m) {
    return `No compatible exercise available with your limitations (${translateInlineTokens(m[1])}) and your gym equipment.`;
  }

  // --- Adaptation engine dynamic templates ---
  m = trimmed.match(/^Bonne dynamique : progression constatée sur (\d+) exercice\(s\) complet\(s\) sur les 7 derniers jours\.$/);
  if (m) {
    return `Great momentum: progress recorded on ${m[1]} completed exercise(s) over the past 7 days.`;
  }

  m = trimmed.match(/^(\d+) séance\(s\) enregistrée\(s\), dont (\d+) partielle\(s\) : consolide les séances complètes avant d’augmenter la difficulté\.$/);
  if (m) {
    return `${m[1]} session(s) logged, including ${m[2]} partial: focus on full sessions before increasing difficulty.`;
  }

  m = trimmed.match(/^(\d+) séance\(s\) terminée\(s\) sur les 7 derniers jours avec un volume de (\d+) kg\.$/);
  if (m) {
    return `${m[1]} session(s) completed in the past 7 days with ${m[2]} kg total volume.`;
  }

  m = trimmed.match(/^Alléger temporairement « (.+?) »$/);
  if (m) return `Temporarily deload "${m[1]}"`;

  m = trimmed.match(/^Fatigue générale confirmée sur (\d+) séances récentes \(fatigue moyenne ([^/]+)\/5, RPE moyen ([^/]+)\/10\)\.$/);
  if (m) {
    return `Confirmed systemic fatigue across ${m[1]} recent sessions (avg fatigue ${m[2]}/5, avg RPE ${m[3]}/10).`;
  }

  m = trimmed.match(/^Remplacer (.+)$/);
  if (m) return `Replace ${m[1]}`;

  m = trimmed.match(/^Alléger localement (.+?) \(-1 série\)$/);
  if (m) return `Reduce volume locally on ${m[1]} (-1 set)`;

  m = trimmed.match(/^Baisse de performance ou fatigue locale détectée sur « (.+?) » \((.+?)\) sur les dernières séances, sans fatigue générale sur tes autres groupes musculaires\.$/);
  if (m) {
    return `Performance drop or local fatigue detected on "${m[1]}" (${getLocalizedMuscle(m[2], 'en')}) in recent sessions, without systemic fatigue elsewhere.`;
  }

  m = trimmed.match(/^Monter la charge sur (.+)$/);
  if (m) return `Increase load on ${m[1]}`;

  m = trimmed.match(/^(\d+) séances complètes d’affilée validées à (\d+) rép\. minimum sur toutes les séries à ([\d.,]+) kg(.*?) \(\+([\d.,]+) kg adaptés au matériel (.+?)\)\.$/);
  if (m) {
    const rpe = m[4].replace(/\bRPE moyen\b/g, 'avg RPE');
    return `${m[1]} consecutive full sessions hitting at least ${m[2]} reps across all sets at ${m[3]} kg${rpe} (+${m[5]} kg matched to ${getLocalizedEquipment(m[6], 'en')}).`;
  }

  m = trimmed.match(/^Viser (\d+–\d+) rép\. sur (.+)$/);
  if (m) return `Target ${m[1]} reps on ${m[2]}`;

  m = trimmed.match(/^Toutes tes séries sur les 2 dernières séances complètes valident au moins (\d+) rép\. sans baisse en fin de séance\.$/);
  if (m) {
    return `All sets across your last 2 full sessions hit at least ${m[1]} reps without end-of-session drop-off.`;
  }

  m = trimmed.match(/^Ajouter 1 série sur (.+)$/);
  if (m) return `Add 1 set on ${m[1]}`;

  m = trimmed.match(/^3 séances complètes maîtrisées sur « (.+?) » avec un effort modéré \(RPE ([^/]+)\/10\), tout en préservant l’équilibre poussée\/tirage et la récupération \((.+?)\)\.$/);
  if (m) {
    return `3 controlled full sessions on "${m[1]}" at moderate effort (RPE ${m[2]}/10), preserving push/pull balance and recovery (${getLocalizedMuscle(m[3], 'en')}).`;
  }

  m = trimmed.match(/^Ajuster le repos à (\d+)s$/);
  if (m) return `Adjust rest to ${m[1]}s`;

  m = trimmed.match(/^Tes séances « (.+?) » durent en moyenne ~(\d+) min pour une limite souhaitée de (\d+) min\.$/);
  if (m) {
    return `Your "${m[1]}" sessions average ~${m[2]} min vs your ${m[3]} min target limit.`;
  }

  m = trimmed.match(/^Décaler « (.+?) » \((.+?) → (.+?)\)$/);
  if (m) {
    return `Reschedule "${m[1]}" (${translateDayToken(m[2])} → ${translateDayToken(m[3])})`;
  }

  m = trimmed.match(/^(\d+) séance\(s\) manquée\(s\) sur les 7 derniers jours\. Déplacer ce créneau vers un autre jour disponible \((.+?)\) facilite la régularité\.$/);
  if (m) {
    return `${m[1]} missed session(s) in the past 7 days. Moving this slot to another available day (${translateDayToken(m[2])}) helps consistency.`;
  }

  m = trimmed.match(/^(.+?) Alternative compatible : « (.+?) »\.$/);
  if (m) {
    return `${translateInlineTokens(m[1])} Compatible alternative: "${m[2]}".`;
  }

  // --- Adaptation engine consequence templates ---
  m = trimmed.match(/^Réduit d’1 série les exercices à 3 séries ou plus uniquement sur « (.+?) » tout en conservant tous tes jours et ton historique\.$/);
  if (m) {
    return `Reduces exercises with 3+ sets by 1 set only in "${m[1]}", keeping all your days and history.`;
  }

  m = trimmed.match(/^Remplace uniquement « (.+?) » par « (.+?) » dans « (.+?) » et les prochaines séances non commencées\. Les séances passées ne changent pas\.$/);
  if (m) {
    return `Replaces only "${m[1]}" with "${m[2]}" in "${m[3]}" and upcoming unstarted sessions. Past sessions remain unchanged.`;
  }

  m = trimmed.match(/^Passe « (.+?) » de (\d+) à (\d+) séries dans « (.+?) » uniquement\. Les autres exercices et jours restent inchangés\.$/);
  if (m) {
    return `Changes "${m[1]}" from ${m[2]} to ${m[3]} sets in "${m[4]}" only. Other exercises and days stay unchanged.`;
  }

  m = trimmed.match(/^Fixe la charge cible de « (.+?) » à ([\d.,]+) kg dans « (.+?) » pour les prochaines séances\. Ton historique passé reste inchangé\.$/);
  if (m) {
    return `Sets the target load for "${m[1]}" to ${m[2]} kg in "${m[3]}" for upcoming sessions. Past history stays unchanged.`;
  }

  m = trimmed.match(/^Met à jour la fourchette cible de « (.+?) » à (\d+–\d+) répétitions dans « (.+?) » et les séances à venir\.$/);
  if (m) {
    return `Updates the target rep range for "${m[1]}" to ${m[2]} reps in "${m[3]}" and upcoming sessions.`;
  }

  m = trimmed.match(/^Passe « (.+?) » de (\d+) à (\d+) séries dans « (.+?) » uniquement\.$/);
  if (m) {
    return `Changes "${m[1]}" from ${m[2]} to ${m[3]} sets in "${m[4]}" only.`;
  }

  m = trimmed.match(/^Règle le temps de repos par défaut sur (\d+)s afin de raccourcir la séance sans retirer d’exercice\.$/);
  if (m) {
    return `Sets default rest time to ${m[1]}s to shorten the session without removing any exercise.`;
  }

  m = trimmed.match(/^Remplace le jour (.+?) par (.+?) sur « (.+?) » \((.+?)\) sans fusionner ni supprimer tes autres jours\.$/);
  if (m) {
    const nextDays = m[4].split(',').map((d) => translateDayToken(d.trim())).join(', ');
    return `Replaces ${translateDayToken(m[1])} with ${translateDayToken(m[2])} on "${m[3]}" (${nextDays}) without merging or removing other days.`;
  }

  // --- Safety filter parameterized templates ---
  m = trimmed.match(/^Compression axiale ou contrôle lombaire exigeant avec charge libre \((.+?)\)\.$/);
  if (m) return `High axial compression or lumbar control required with free weight (${getLocalizedEquipment(m[1], 'en')}).`;

  m = trimmed.match(/^Fente ou montée chargée \((.+?)\) à forte contrainte sur le genou avant\.$/);
  if (m) return `Loaded lunge or step-up (${getLocalizedEquipment(m[1], 'en')}) placing high stress on the front knee.`;

  m = trimmed.match(/^Les lombaires interviennent en secondaire sous charge libre\/balistique \((.+?)\)\.$/);
  if (m) return `Lower back engages as a secondary muscle under free/ballistic load (${getLocalizedEquipment(m[1], 'en')}).`;

  m = trimmed.match(/^Matériel à impact ou flexions répétées continues sur le genou \((.+?)\)\.$/);
  if (m) return `High-impact equipment or continuous repeated knee flexion (${getLocalizedEquipment(m[1], 'en')}).`;

  m = trimmed.match(/^Poussée verticale au-dessus de la tête avec matériel libre lourd \((.+?)\)\.$/);
  if (m) return `Overhead vertical press with heavy free-weight equipment (${getLocalizedEquipment(m[1], 'en')}).`;

  m = trimmed.match(/^Squat chargé \((.+?)\) imposant une compression fémoro-patellaire élevée\.$/);
  if (m) return `Loaded squat (${getLocalizedEquipment(m[1], 'en')}) imposing high patellofemoral compression.`;

  m = trimmed.match(/^Travail direct des épaules \(muscle principal\) avec bras de levier et charge libre \((.+?)\)\.$/);
  if (m) return `Direct shoulder work (primary muscle) with long lever arm and free weight (${getLocalizedEquipment(m[1], 'en')}).`;

  // Day/program generated titles
  m = trimmed.match(/^Jour (\d+) — (.+)$/);
  if (m) return `Day ${m[1]} — ${translateInlineTokens(m[2])}`;

  m = trimmed.match(/^Séance ([A-Z0-9]+) — (.+)$/);
  if (m) return `Session ${m[1]} — ${translateInlineTokens(m[2])}`;

  // Safety filter summaryReason templates
  m = trimmed.match(/^Exclu automatiquement \((.+?)\) : (.+)$/);
  if (m) {
    const inner = m[2].trim();
    const localizedInner =
      inner === 'contrainte articulaire importante.'
        ? 'significant joint stress.'
        : localizeServiceMessage(inner, 'en');
    return `Automatically excluded (${translateInlineTokens(m[1])}): ${localizedInner}`;
  }

  m = trimmed.match(/^Prudence requise \((.+?)\) : (.+)$/);
  if (m) {
    const inner = m[2].trim();
    const localizedInner =
      inner === 'validation explicite nécessaire.'
        ? 'explicit confirmation required.'
        : localizeServiceMessage(inner, 'en');
    return `Caution required (${translateInlineTokens(m[1])}): ${localizedInner}`;
  }

  // Common short safety/filter phrases
  if (trimmed.includes('non recommandé') || trimmed.includes('Déconseillé')) {
    return translateInlineTokens(
      trimmed
        .replace(/Déconseillé avec/gi, 'Not recommended with')
        .replace(/non recommandé avec/gi, 'not recommended with')
        .replace(/Prudence recommandée avec/gi, 'Caution advised with')
        .replace(/à éviter/gi, 'avoid')
        .replace(/sollicite fortement/gi, 'places heavy stress on')
        .replace(/pression importante sur/gi, 'high stress on'),
    );
  }

  // Fallback: translate recognized taxonomy tokens while preserving unknown proper names
  return translateInlineTokens(trimmed);
}
