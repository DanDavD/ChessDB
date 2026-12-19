export interface CoachArrow {
  startSquare: string;
  endSquare: string;
  color: string;
}

export interface LessonStep {
  /** Move the user must play (SAN), or if isOpponent=true it plays automatically */
  san: string;
  /** Optional equally valid alternative moves the user may play (SAN) */
  altSans?: string[];
  /** True if the Coach/opponent plays this move automatically */
  isOpponent?: boolean;
  /** Coach prompt shown BEFORE the user finds this move */
  prompt?: string;
  /** Coach explanation shown AFTER the move is played */
  explanation: string;
  /** Visual tactical/strategic arrows to highlight the pattern on the board */
  arrows?: CoachArrow[];
  /** Key squares to highlight (e.g., target outpost or weak square) */
  highlightSquares?: string[];
}

export interface RepertoireLesson {
  id: string;
  title: string;
  shortTitle: string;
  system: 'KID' | 'KIA' | 'Pirc';
  color: 'white' | 'black';
  difficulty: 'Esencial' | 'Intermedio' | 'Ataque Pro';
  tag: string;
  summary: string;
  keyTakeaway: string;
  /** Starting PGN to reach the lesson's starting position (empty = standard start) */
  setupPgn: string;
  steps: LessonStep[];
}

export interface DecisionRuleCard {
  id: string;
  question: string;
  system: 'KID' | 'KIA' | 'Pirc';
  color: 'white' | 'black';
  badge: string;
  shortAnswer: string;
  rules: { condition: string; action: string; why: string }[];
  demoPgn: string;
  demoArrows: CoachArrow[];
}

const ARROW_GREEN = 'rgba(129, 182, 76, 0.9)';
const ARROW_ORANGE = 'rgba(229, 143, 42, 0.9)';
const ARROW_BLUE = 'rgba(58, 166, 255, 0.88)';
const ARROW_RED = 'rgba(202, 52, 49, 0.88)';

export const KID_KIA_LESSONS: RepertoireLesson[] = [
  {
    id: 'kid-knight-retreat-f5',
    title: 'KID: ¿A dónde mover el Caballo de f6 para lanzar ...f5?',
    shortTitle: 'Retirada de Nf6 y ruptura ...f5',
    system: 'KID',
    color: 'black',
    difficulty: 'Esencial',
    tag: 'Plan Clásico Mar del Plata',
    summary:
      'Cuando el centro se cierra con d5, tu plan #1 en la King’s Indian es empujar ...f5. Aprende exactamente a qué casilla retirar Nf6 (Ne8 vs Nd7 vs Nh5) y cómo desatar la avalancha.',
    keyTakeaway:
      'Con centro cerrado (d5), retira Nf6 → e8 (o d7) para desbloquear f5. Nunca muevas f5 sin retirar bien el caballo y nunca dejes tus piezas pasivas.',
    setupPgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. d5 Ne7',
    steps: [
      {
        san: 'Ne1',
        isOpponent: true,
        explanation:
          'Blancas juegan Ne1 (plan clásico para sostener c4 y preparar f3/Nd3). El centro está completamente cerrado en d5: ¡es la señal oficial para atacar en el flanco de rey!',
        arrows: [{ startSquare: 'f7', endSquare: 'f5', color: ARROW_GREEN }],
      },
      {
        san: 'Nd7',
        altSans: ['Ne8'],
        prompt:
          'El peón f7 está bloqueado por tu caballo en f6. ¿A qué casilla debes retirar Nf6 para preparar ...f5 y mantener rutas activas?',
        explanation:
          '¡Excelente! ...Nd7 (o ...Ne8) despeja el camino para ...f5 inmediatamente. Además, desde d7/e8 el caballo apoya c5, f6 y puede reciclarse hacia f6 → g4 una vez que f5 avance.',
        arrows: [
          { startSquare: 'f6', endSquare: 'd7', color: ARROW_BLUE },
          { startSquare: 'f7', endSquare: 'f5', color: ARROW_GREEN },
        ],
      },
      {
        san: 'Be3',
        isOpponent: true,
        explanation:
          'Blancas desarrollan Be3 preparando c5 en el flanco de dama. Ahora empieza tu carrera de ataques en flancos opuestos.',
      },
      {
        san: 'f5',
        prompt: 'El caballo ya despejó la columna f. ¡Lanza la ruptura temática principal de la KID!',
        explanation:
          '¡BOOM! ...f5 es el corazón de la King’s Indian. Amenaza ...f4 ganando espacio sobre Be3 y abriendo camino para tu avalancha ...g5-g4 y ambos caballos.',
        arrows: [
          { startSquare: 'f5', endSquare: 'f4', color: ARROW_GREEN },
          { startSquare: 'g6', endSquare: 'g5', color: ARROW_ORANGE },
        ],
      },
      {
        san: 'f3',
        isOpponent: true,
        explanation:
          'Blancas juegan f3 para sostener e4 y darle escape al alfil de e3. Ahora debes decidir cómo ganar espacio y bloquear su flanco de rey.',
      },
      {
        san: 'f4',
        prompt:
          '¿Capturas en e4 o cierras con ...f4? En la KID quieres cerrar el centro para que tu ataque al rey sea imparable.',
        explanation:
          '¡Exacto! ...f4 encierra el alfil de e3, expulsa las piezas blancas y fija la cadena d5-e4. Ahora el siguiente paso es ...g5, ...Ng6, ...Nf6 y ...Rf7-g7.',
        arrows: [
          { startSquare: 'g6', endSquare: 'g5', color: ARROW_GREEN },
          { startSquare: 'e7', endSquare: 'g6', color: ARROW_BLUE },
          { startSquare: 'd7', endSquare: 'f6', color: ARROW_BLUE },
        ],
      },
      {
        san: 'Bf2',
        isOpponent: true,
        explanation: 'El alfil blanco se retira a f2. Continúa tu tormenta de peones sin dudar.',
      },
      {
        san: 'g5',
        prompt: 'Tu peón de f4 ya fijó la posición. ¿Qué peón debes empujar ahora para abrir líneas contra el rey blanco?',
        explanation:
          '¡Perfecto! ...g5 prepara ...Ng6, ...Nf6 y luego ...g4 rompiendo f3. Esta es exactamente la estructura ganadora de la King’s Indian contra enroque corto.',
        arrows: [
          { startSquare: 'g5', endSquare: 'g4', color: ARROW_RED },
          { startSquare: 'e7', endSquare: 'g6', color: ARROW_BLUE },
          { startSquare: 'd7', endSquare: 'f6', color: ARROW_BLUE },
        ],
      },
    ],
  },
  {
    id: 'kid-both-knights-attack',
    title: 'KID: Cómo atacar con Ambos Caballos al Enroque Corto',
    shortTitle: 'Ataque con ambos caballos (KID)',
    system: 'KID',
    color: 'black',
    difficulty: 'Ataque Pro',
    tag: 'Coordinación de Caballos',
    summary:
      'Aprende el patrón más temido de la KID: llevar ambos caballos a g6 y f6 (y luego h4/g4) junto con la torre por f7-g7 para demoler el enroque corto blanco.',
    keyTakeaway:
      'Los dos caballos se coordinan en g6 + f6: uno salta a h4 (presionando g2 y f3) y el otro apoya ...g4 y entra en g4/e4 tras abrir la columna g.',
    setupPgn:
      '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. d5 Ne7 9. Ne1 Nd7 10. Be3 f5 11. f3 f4 12. Bf2 g5 13. Rc1',
    steps: [
      {
        san: 'Ng6',
        prompt:
          'Tus peones f4 y g5 ya están lanzados. ¿Cuál de tus caballos debes activar primero hacia el enroque blanco?',
        explanation:
          '¡Gran jugada! ...Ng6 activa el caballo de e7 mirando f4/h4, despeja la diagonal para tu dama/alfil y libera la casilla e7/f6.',
        arrows: [
          { startSquare: 'g6', endSquare: 'h4', color: ARROW_BLUE },
          { startSquare: 'd7', endSquare: 'f6', color: ARROW_BLUE },
        ],
      },
      {
        san: 'c5',
        isOpponent: true,
        explanation:
          'Blancas atacan en el flanco de dama con c5. Ignora el pánico: en la KID tú vas directo al mate en el flanco de rey.',
      },
      {
        san: 'Nf6',
        prompt:
          '¡Ahora trae el SEGUNDO caballo al ataque! ¿A qué casilla vuelve el caballo de d7 para apoyar ...g4?',
        explanation:
          '¡Exacto! ...Nf6 regresa con máxima fuerza: ahora ambos caballos (g6 + f6) + el alfil de c8 + los peones g5/f4 apuntan al rey blanco.',
        arrows: [
          { startSquare: 'g5', endSquare: 'g4', color: ARROW_RED },
          { startSquare: 'f6', endSquare: 'g4', color: ARROW_BLUE },
          { startSquare: 'g6', endSquare: 'h4', color: ARROW_BLUE },
        ],
      },
      {
        san: 'cxd6',
        isOpponent: true,
        explanation: 'Blancas cambian en d6 para abrir la columna c.',
      },
      {
        san: 'cxd6',
        prompt: 'Recaptura para mantener cerrada tu posición y seguir tu ataque.',
        explanation: 'Recapturas con el peón c manteniendo la cadena sólida.',
      },
      {
        san: 'Nb5',
        isOpponent: true,
        explanation: 'Blancas amenazan Nc7 tocando a8. Primero protege la entrada o lanza tu ataque.',
      },
      {
        san: 'Rf7',
        prompt:
          '¿Cómo defiendes c7 Y AL MISMO TIEMPO sumas tu torre al ataque del flanco de rey?',
        explanation:
          '¡Jugada de Gran Maestro! ...Rf7 defiende c7 lateralmente Y prepara ...Bf8 / ...Rg7 para doblar en la columna g tras ...g4. Todo encaja como relojería.',
        arrows: [
          { startSquare: 'f7', endSquare: 'c7', color: ARROW_GREEN },
          { startSquare: 'f7', endSquare: 'g7', color: ARROW_RED },
        ],
      },
      {
        san: 'Qc2',
        isOpponent: true,
        explanation: 'Blancas insisten por la columna c. ¡Es hora de romper el enroque!',
      },
      {
        san: 'g4',
        prompt:
          '¡Tus dos caballos y tu torre están listos! Lanza el golpe de ariete contra el peón f3.',
        explanation:
          '¡Imparable! ...g4 abre la columna g para Rg7, activa el alfil de c8 hacia g4/h3 y permite que ambos caballos (Nh4 / g3) entren a rematar al rey blanco.',
        arrows: [
          { startSquare: 'g4', endSquare: 'f3', color: ARROW_RED },
          { startSquare: 'f7', endSquare: 'g7', color: ARROW_RED },
          { startSquare: 'g6', endSquare: 'h4', color: ARROW_BLUE },
        ],
      },
    ],
  },
  {
    id: 'kid-after-setup-decisions',
    title: 'KID: Ya tengo el setup — ¿...e5, ...Nbd7 o ...c5?',
    shortTitle: 'Qué jugar tras el setup KID',
    system: 'KID',
    color: 'black',
    difficulty: 'Esencial',
    tag: 'Reglas de Decisión',
    summary:
      'Resuelve la duda #1 tras completar ...Nf6, ...g6, ...Bg7, ...d6, ...O-O: cuándo romper con ...e5 apoyado por ...Nbd7, y cuándo preferir ...c5.',
    keyTakeaway:
      'Nunca muevas la torre de f8 al azar sin plan. Tras ...O-O, tu prioridad inmediata es golpear el centro con ...e5 (apoyado por ...Nbd7 o ...Nc6) o ...c5.',
    setupPgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2',
    steps: [
      {
        san: 'e5',
        altSans: ['Nbd7'],
        prompt:
          'Ya completaste tu triángulo KID (Nf6, g6, Bg7, d6, O-O). No juegues pasivo: golpea el centro inmediatamente con tu ruptura principal.',
        explanation:
          '¡Correcto! ...e5 es la ruptura natural cuando Blancas tienen el centro d4+e4. Obliga a Blancas a decidir: cerrar (d5 → vas por ...f5), cambiar (dxe5 → cambias damas o dominas d4) o sostener (O-O).',
        arrows: [
          { startSquare: 'e5', endSquare: 'd4', color: ARROW_GREEN },
          { startSquare: 'g7', endSquare: 'd4', color: ARROW_ORANGE },
        ],
      },
      {
        san: 'O-O',
        isOpponent: true,
        explanation:
          'Blancas mantienen la tensión central con O-O. Ahora debes desarrollar el caballo de b8 con propósito.',
      },
      {
        san: 'Nbd7',
        altSans: ['Nc6'],
        prompt:
          '¿Cómo desarrollas tu caballo de b8 para sobreproteger e5 y preparar ...c6 o ...Re8?',
        explanation:
          '¡Muy bien! ...Nbd7 (y también ...Nc6) es flexible: ...Nbd7 evita que d5 gane tiempo sobre tu caballo, mantiene abierta la posibilidad de ...c6 y prepara ...Re8 o ...exd4 + ...Nc5.',
        arrows: [
          { startSquare: 'd7', endSquare: 'c5', color: ARROW_BLUE },
          { startSquare: 'f8', endSquare: 'e8', color: ARROW_GREEN },
        ],
      },
      {
        san: 'Re1',
        isOpponent: true,
        explanation:
          'Blancas ponen la torre en e1. Ahora sí tiene sentido activar tu torre o preparar el salto del caballo.',
      },
      {
        san: 'Re8',
        altSans: ['c6', 'exd4'],
        prompt:
          'Ahora que Blancas pusieron Re1 y la columna e puede abrirse, ¿qué jugada natural coordina tu torre con e5?',
        explanation:
          '¡Exacto! ...Re8 solo se juega cuando sirve para presionar e4 y sobreproteger e5 (nunca como jugada vacía). Desde aquí amenazas ...exd4 + ...Nc5 presionando e4.',
        arrows: [
          { startSquare: 'e8', endSquare: 'e4', color: ARROW_GREEN },
          { startSquare: 'd7', endSquare: 'c5', color: ARROW_BLUE },
        ],
      },
    ],
  },
  {
    id: 'kid-opposite-castling',
    title: 'KID vs Enroque Largo (O-O-O): Empujar Peones al Flanco de Dama',
    shortTitle: 'Contraataque vs Enroque Largo',
    system: 'KID',
    color: 'black',
    difficulty: 'Intermedio',
    tag: 'Enroques Opuestos',
    summary:
      'Cuando tu rival juega Be3 + Qd2 + f3 para enrocar largo (O-O-O) y tirarte h4-h5, tu estrategia cambia: ¡empuja peones en el flanco de dama (...c6, ...b5, ...Qa5)!',
    keyTakeaway:
      'Regla de oro de enroques opuestos: ataca el flanco DONDE ESTÁ EL REY RIVAL. Si él enroca largo (c1), lanza ...c6 + ...a6 + ...b5 + ...Qa5 + ...Rb8.',
    setupPgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. f3 O-O 6. Be3 Nc6 7. Qd2 a6 8. O-O-O',
    steps: [
      {
        san: 'Rb8',
        altSans: ['b5'],
        prompt:
          'Blancas acaban de enrocar largo (O-O-O) y planean Bh6 + h4-h5. ¿Cómo preparas tu avalancha de peones hacia su rey en c1?',
        explanation:
          '¡Gran visión! ...Rb8 respalda ...b5 con toda fuerza. En enroques opuestos, cada tiempo cuenta: la columna b apuntará directo al rey blanco.',
        arrows: [
          { startSquare: 'b7', endSquare: 'b5', color: ARROW_RED },
          { startSquare: 'b8', endSquare: 'b2', color: ARROW_ORANGE },
        ],
      },
      {
        san: 'Bh6',
        isOpponent: true,
        explanation:
          'Blancas buscan cambiar tu valioso alfil de g7 para debilitar las casillas oscuras. ¡No entres en pánico, sigue tu contraataque!',
      },
      {
        san: 'b5',
        prompt:
          '¡No pierdas tiempos defendiendo pasivamente! Lanza tu ruptura de peón directo al enroque largo.',
        explanation:
          '¡Exacto! ...b5 abre la posición frente al rey blanco en c1. Además, tu alfil de g7 es un monstruo apuntando por la gran diagonal h8-a1.',
        arrows: [
          { startSquare: 'g7', endSquare: 'b2', color: ARROW_GREEN },
          { startSquare: 'b5', endSquare: 'c4', color: ARROW_RED },
        ],
      },
      {
        san: 'h4',
        isOpponent: true,
        explanation:
          'Blancas lanzan h4 para abrir la columna h. Es una carrera pura: ¡abre el centro o el flanco de dama YA!',
      },
      {
        san: 'e5',
        altSans: ['bxc4'],
        prompt:
          'Antes de que Blancas lleguen con h5, golpea el centro o abre la columna b. ¿Cuál es la ruptura más enérgica?',
        explanation:
          '¡Brillante! ...e5 (o ...bxc4) frena la ofensiva blanca abriendo el centro y activando a tu dama y tu alfil de c8 mientras su rey sufre en el flanco de dama.',
        arrows: [
          { startSquare: 'e5', endSquare: 'd4', color: ARROW_GREEN },
          { startSquare: 'b5', endSquare: 'c4', color: ARROW_RED },
        ],
      },
    ],
  },
  {
    id: 'pirc-bg4-pin',
    title: 'Pirc Defense: Clavar el Caballo con ...Bg4 (Pin sobre la Dama)',
    shortTitle: 'Pin ...Bg4 en la Pirc',
    system: 'Pirc',
    color: 'black',
    difficulty: 'Esencial',
    tag: 'Táctica Pirc',
    summary:
      'Domina uno de tus patrones favoritos en la Pirc: sacar el alfil a g4 clavando Nf3 (con Be2/Qd1 detrás) para destruir el control blanco de la casilla d4.',
    keyTakeaway:
      'En la Pirc, ...Bg4 ataca al defensor principal de d4 (Nf3). Combinado con ...Nc6 y ...e5 (o ...Bxf3), generas presión táctica inmediata sobre d4.',
    setupPgn: '1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Nf3 Bg7 5. Be2 O-O 6. O-O',
    steps: [
      {
        san: 'Bg4',
        prompt:
          'Blancas completaron su desarrollo clásico con Be2 y O-O. ¡Aplica la clavada temática de la Pirc sobre el caballo de f3!',
        explanation:
          '¡Exacto! ...Bg4 clava Nf3 (que defiende el peón d4) y activa tu alfil de casillas claras fuera de la cadena de peones antes de jugar ...e5 o ...c6.',
        arrows: [
          { startSquare: 'g4', endSquare: 'f3', color: ARROW_ORANGE },
          { startSquare: 'f3', endSquare: 'd4', color: ARROW_RED },
        ],
      },
      {
        san: 'Be3',
        isOpponent: true,
        explanation:
          'Blancas refuerzan d4 con Be3. Ahora suma más presión sobre d4 y el centro.',
      },
      {
        san: 'Nc6',
        altSans: ['Nfd7'],
        prompt:
          'Tu alfil ya presiona Nf3 (defensor de d4). ¿Qué pieza desarrollas ahora para apuntar también a d4 y preparar ...e5?',
        explanation:
          '¡Perfecto! ...Nc6 amenaza ...e5 y también ...Bxf3 Bxf3 e5 presionando d4 por tres lados (Nc6, Bg7, e5).',
        arrows: [
          { startSquare: 'c6', endSquare: 'd4', color: ARROW_BLUE },
          { startSquare: 'g7', endSquare: 'd4', color: ARROW_GREEN },
          { startSquare: 'e7', endSquare: 'e5', color: ARROW_GREEN },
        ],
      },
      {
        san: 'Qd2',
        isOpponent: true,
        explanation:
          'Blancas ponen la dama en d2 (queriendo jugar Bh6). Ahora golpea el centro antes de que te cambien el alfil.',
      },
      {
        san: 'e5',
        prompt:
          '¡Momento clave! Golpea el centro para abrir tu juego y activar la clavada.',
        explanation:
          '¡Excelente! ...e5 disputa el centro directamente. Si Blancas juegan d5, tu caballo va a e7 y preparas ...f5 (transponiendo a una KID ideal donde tu alfil ya salió a g4!).',
        arrows: [
          { startSquare: 'e5', endSquare: 'd4', color: ARROW_GREEN },
          { startSquare: 'g4', endSquare: 'f3', color: ARROW_ORANGE },
        ],
      },
    ],
  },
  {
    id: 'pirc-austrian-f4',
    title: 'Pirc Defense: Neutralizando el Ataque Austríaco (f4)',
    shortTitle: 'Contra f4 (Ataque Austríaco)',
    system: 'Pirc',
    color: 'black',
    difficulty: 'Esencial',
    tag: 'Antídoto a tu Rival #1',
    summary:
      'En tus partidas de Chess.com, f4 es una de las jugadas rivales más peligrosas. Aprende a castigar el centro sobreextendido con ...O-O y ...c5!',
    keyTakeaway:
      'Contra e4 + d4 + f4, NO juegues lento. Enroca rápido y golpea d4 con ...c5! antes de que Blancas consoliden e5.',
    setupPgn: '1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. f4 Bg7 5. Nf3',
    steps: [
      {
        san: 'O-O',
        altSans: ['c5'],
        prompt:
          'Blancas lanzaron el agresivo Ataque Austríaco (f4). Primero pon tu rey seguro antes de abrir el centro.',
        explanation:
          '¡Bien! ...O-O asegura tu rey y prepara la ruptura inmediata ...c5 en la siguiente jugada.',
        arrows: [{ startSquare: 'c7', endSquare: 'c5', color: ARROW_GREEN }],
      },
      {
        san: 'Bd3',
        isOpponent: true,
        explanation:
          'Blancas juegan Bd3 (o Be2/e5). Como todavía no te cerraron con e5, ¡golpea su centro ahora!',
      },
      {
        san: 'Na6',
        altSans: ['c5', 'Nc6'],
        prompt:
          'Prepara ...c5 (o juégalo directo) para demoler el centro blanco. En la línea moderna, ...Na6 o ...c5 son armas letales.',
        explanation:
          '¡Súper sólido y táctico! ...Na6 prepara ...c5 sin bloquear el alfil de g7 (y permite ...Nb4 molestando Bd3), mientras que ...c5 directo ataca d4 al instante.',
        arrows: [
          { startSquare: 'c7', endSquare: 'c5', color: ARROW_GREEN },
          { startSquare: 'a6', endSquare: 'b4', color: ARROW_BLUE },
        ],
      },
      {
        san: 'O-O',
        isOpponent: true,
        explanation: 'Blancas enrocan. ¡Ahora golpea d4 sin dudar!',
      },
      {
        san: 'c5',
        prompt: '¡Lanza la ruptura central que destruye la estabilidad de d4 y activa tu alfil de g7!',
        explanation:
          '¡Exacto! Con ...c5 rompes el centro blanco. Si juegan d5, ganas casillas oscuras y ...Nb4/e6; si toman dxc5, recapturas ...Nxc5 atacando e4 y el alfil de d3.',
        arrows: [
          { startSquare: 'c5', endSquare: 'd4', color: ARROW_RED },
          { startSquare: 'g7', endSquare: 'b2', color: ARROW_GREEN },
        ],
      },
    ],
  },
  {
    id: 'kia-fischer-setup',
    title: 'KIA (Blancas): Después del Setup — ¿Re1, Nbd2 o e5?',
    shortTitle: 'Setup completo KIA y Re1 + e5',
    system: 'KIA',
    color: 'white',
    difficulty: 'Esencial',
    tag: 'Plan Bobby Fischer',
    summary:
      'Resuelve exactamente qué hacer cuando ya tienes Nf3, g3, Bg2, O-O, d3: cómo secuenciar Nbd2 → e4 → Re1 → e5 para iniciar el ataque de Fischer.',
    keyTakeaway:
      'El orden mágico en la KIA es: d3 → Nbd2 → e4 → Re1 → e5! Re1 defiende e4/e5 y libera la casilla f1 para el caballo de d2 (Nd2-f1-h2-g4).',
    setupPgn: '1. Nf3 d5 2. g3 Nf6 3. Bg2 e6 4. O-O Be7 5. d3 O-O',
    steps: [
      {
        san: 'Nbd2',
        prompt:
          'Ya tienes el triángulo KIA (Nf3, g3, Bg2, O-O, d3). ¿Qué pieza debes desarrollar ahora para preparar e4?',
        explanation:
          '¡Exacto! Nbd2 apoya el avance e4 y además deja despejada la gran diagonal de Bg2 (y prepara la famosa maniobra Nd2-f1-h2-g4).',
        arrows: [
          { startSquare: 'e2', endSquare: 'e4', color: ARROW_GREEN },
          { startSquare: 'd2', endSquare: 'f1', color: ARROW_BLUE },
        ],
      },
      {
        san: 'c5',
        isOpponent: true,
        explanation: 'Negras ganan espacio con ...c5. Tú sigues tu plan central sin miedo.',
      },
      {
        san: 'e4',
        prompt: 'Tu caballo en d2 ya apoya el centro. ¡Lanza la ruptura central de la KIA!',
        explanation:
          '¡Perfecto! e4 reclama el centro y amenaza e5 expulsando al caballo defensor de f6.',
        arrows: [{ startSquare: 'e4', endSquare: 'e5', color: ARROW_GREEN }],
      },
      {
        san: 'Nc6',
        isOpponent: true,
        explanation:
          'Negras desarrollan Nc6 presionando e5 y d4. Antes de avanzar e5, necesitas sobreprotegerlo y preparar la maniobra de tu caballo.',
      },
      {
        san: 'Re1',
        prompt:
          'Aquí está la jugada clave que muchas veces dudas: ¿cuál es la jugada de torre que prepara e5 Y libera f1 para tu caballo?',
        explanation:
          '¡Re1 es LA jugada maestra de la KIA! 1) Sostiene e4 y e5 con rayos X sobre el rey/alfil negro. 2) Libera f1 para la maniobra Nd2 → f1 → h2 → g4.',
        arrows: [
          { startSquare: 'e1', endSquare: 'e5', color: ARROW_GREEN },
          { startSquare: 'd2', endSquare: 'f1', color: ARROW_BLUE },
        ],
      },
      {
        san: 'b6',
        isOpponent: true,
        explanation: 'Negras preparan ...Bb7. ¡Es momento de cerrar el centro y lanzar tu ataque al rey!',
      },
      {
        san: 'e5',
        prompt: '¡Empuja el peón para expulsar al defensor principal del enroque negro (Nf6)!',
        explanation:
          '¡BOOM! e5 expulsa al caballo de f6 (el mejor defensor de h7), corta el tablero en dos y da inicio a tu ataque irresistible con Nf1, h4, Bf4 y N1h2-g4.',
        arrows: [
          { startSquare: 'e5', endSquare: 'f6', color: ARROW_RED },
          { startSquare: 'd2', endSquare: 'f1', color: ARROW_BLUE },
          { startSquare: 'h2', endSquare: 'h4', color: ARROW_ORANGE },
        ],
      },
    ],
  },
  {
    id: 'kia-both-knights-storm',
    title: 'KIA (Blancas): Ataque con Ambos Caballos + h4-h5 al Enroque',
    shortTitle: 'Ataque Fischer con 2 caballos',
    system: 'KIA',
    color: 'white',
    difficulty: 'Ataque Pro',
    tag: 'Ataque Flanco de Rey',
    summary:
      'Ejecuta la maniobra inmortal de Bobby Fischer en la KIA: Nf1 → h4 → N1h2 → Ng4 junto con Bf4 y h5 para destrozar el enroque corto negro.',
    keyTakeaway:
      'Una vez que e5 expulsa al caballo de f6, el enroque negro queda sin defensores. Lleva Nf1-h2-g4 + h4-h5 + Bf4/Qd2 y ataca h7/g7.',
    setupPgn:
      '1. Nf3 d5 2. g3 Nf6 3. Bg2 e6 4. O-O Be7 5. d3 O-O 6. Nbd2 c5 7. e4 Nc6 8. Re1 b6 9. e5 Nd7',
    steps: [
      {
        san: 'Nf1',
        prompt:
          'Tu peón de e5 ya expulsó a Nf6 hacia d7. Inicia la maniobra clásica de Fischer con el caballo de d2.',
        explanation:
          '¡Exacto! Nf1 despeja el alfil de c1 (para salir a f4) y prepara el salto hacia h2-g4 o e3-g4.',
        arrows: [
          { startSquare: 'f1', endSquare: 'h2', color: ARROW_BLUE },
          { startSquare: 'h2', endSquare: 'g4', color: ARROW_BLUE },
          { startSquare: 'c1', endSquare: 'f4', color: ARROW_GREEN },
        ],
      },
      {
        san: 'Bb7',
        isOpponent: true,
        explanation: 'Negras desarrollan Bb7 buscando contrajuego en el flanco de dama.',
      },
      {
        san: 'h4',
        prompt:
          'Empieza a ganar espacio sobre el enroque negro y asegura la casilla g5/h2 para tus piezas.',
        explanation:
          '¡Brutal! h4 prepara h5, habilita la casilla h2 para tu caballo (N1h2 → Ng4) y amenaza abrir la columna h si Negras juegan ...h6.',
        arrows: [
          { startSquare: 'h4', endSquare: 'h5', color: ARROW_RED },
          { startSquare: 'f1', endSquare: 'h2', color: ARROW_BLUE },
        ],
      },
      {
        san: 'Qc7',
        isOpponent: true,
        explanation: 'Negras atacan tu peón clave de e5 con Qc7 y Nc6/Nd7.',
      },
      {
        san: 'Bf4',
        prompt:
          '¡Negras amenazan comer en e5! ¿Qué jugada de desarrollo defiende e5 Y apunta a la dama negra en c7?',
        explanation:
          '¡Jugada doble perfecta! Bf4 defiende e5 con fuerza y pone rayos X molestos sobre la dama en c7. ¡Ahora nadie puede comerte e5!',
        arrows: [
          { startSquare: 'f4', endSquare: 'c7', color: ARROW_ORANGE },
          { startSquare: 'f4', endSquare: 'e5', color: ARROW_GREEN },
        ],
      },
      {
        san: 'Rfe8',
        isOpponent: true,
        explanation: 'Negras defienden pasivamente. ¡Hora de traer el segundo caballo al ataque!',
      },
      {
        san: 'N1h2',
        altSans: ['Ne3'],
        prompt:
          'Mueve el caballo de f1 hacia la ruta del ataque en el flanco de rey (hacia g4!).',
        explanation:
          '¡De libro de texto! N1h2 → Ng4 sumará ambos caballos + h5 + Qd2 + Bh6 contra un rey negro completamente indefenso.',
        arrows: [
          { startSquare: 'h2', endSquare: 'g4', color: ARROW_BLUE },
          { startSquare: 'f3', endSquare: 'g5', color: ARROW_BLUE },
          { startSquare: 'h4', endSquare: 'h5', color: ARROW_RED },
        ],
      },
    ],
  },
  {
    id: 'kia-vs-d5-c5',
    title: 'KIA / Réti (Blancas): Dominando la Diagonal Larga vs ...d5 + ...c5',
    shortTitle: 'KIA/Réti vs ...d5 y ...c5',
    system: 'KIA',
    color: 'white',
    difficulty: 'Intermedio',
    tag: 'Contraataque Central',
    summary:
      'Cuando Negras se lanzan rápido con ...d5 y ...c5 contra tu 1. Nf3 / 2. g3, aprende cómo castigar su centro con Bg2, O-O y c4/e4.',
    keyTakeaway:
      'Tu alfil en g2 es un láser apuntando a d5 y b7. Golpea su centro con c4 (o e4 + Re1) para abrir la gran diagonal a1-h8.',
    setupPgn: '1. Nf3 d5 2. g3 c5 3. Bg2 Nc6 4. O-O e5 5. d3 Nf6',
    steps: [
      {
        san: 'c4',
        altSans: ['e4'],
        prompt:
          'Negras construyeron un centro enorme (c5+d5+e5). ¡No los dejes consolidar! Golpea su centro para activar tu alfil de g2.',
        explanation:
          '¡Excelente! c4 (o e4) ataca d5 de inmediato y libera el rayo X de tu alfil Bg2 sobre d5 y b7.',
        arrows: [
          { startSquare: 'c4', endSquare: 'd5', color: ARROW_GREEN },
          { startSquare: 'g2', endSquare: 'b7', color: ARROW_ORANGE },
        ],
      },
      {
        san: 'd4',
        isOpponent: true,
        explanation:
          'Negras avanzan d4 intentando quitarte espacio (una Benoni con colores invertidos donde tú tienes un tiempo de más!).',
      },
      {
        san: 'e3',
        prompt:
          'El peón negro en d4 está sobreextendido. ¿Qué ruptura inmediata socava su cadena central?',
        explanation:
          '¡Precisión total! e3 amenaza exd4 abriendo la columna e para Re1 y dejando a tu alfil de g2 dominando toda la diagonal larga.',
        arrows: [
          { startSquare: 'e3', endSquare: 'd4', color: ARROW_GREEN },
          { startSquare: 'f1', endSquare: 'e1', color: ARROW_BLUE },
        ],
      },
      {
        san: 'Be7',
        isOpponent: true,
        explanation: 'Negras desarrollan Be7 preparando el enroque.',
      },
      {
        san: 'exd4',
        prompt: 'Abre la columna e antes de que Negras puedan defender d4 cómodamente.',
        explanation:
          '¡Muy bien! Tras exd4 cxd4 Re1, tienes presión directa sobre e5, columna e abierta y un juego súper activo para tus piezas.',
        arrows: [
          { startSquare: 'f1', endSquare: 'e1', color: ARROW_GREEN },
          { startSquare: 'e1', endSquare: 'e5', color: ARROW_RED },
        ],
      },
    ],
  },
  {
    id: 'kid-long-diagonal-tactics',
    title: 'Tácticas del Fianchetto: Golpes Tácticos con Bg7 y ...Ng4 / ...Nxe4',
    shortTitle: 'Tácticas de la diagonal Bg7',
    system: 'KID',
    color: 'black',
    difficulty: 'Intermedio',
    tag: 'Patrones Tácticos',
    summary:
      'Reconoce las tácticas ocultas que regala tu alfil de g7: ataques descubiertos sobre d4/b2, saltos ...Ng4 atacando f2/e3, y golpes tácticos cuando el rival descuida el centro.',
    keyTakeaway:
      'Siempre que muevas tu caballo de f6 (a g4, e4 o d7), revisa qué acaba de descubrir tu alfil de g7 en la diagonal h8-a1.',
    setupPgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. Be3',
    steps: [
      {
        san: 'Ng4',
        prompt:
          'Blancas jugaron Be3 sin prevenir el salto a g4 (sin h3). ¿Cómo castigas inmediatamente al alfil de e3 Y abres la diagonal de Bg7?',
        explanation:
          '¡Táctica clásica de la KID! ...Ng4 ataca Be3 (si Bg5 → ...f6 Bh4 g5 y ganas espacio/pareja de alfiles) Y al mismo tiempo descubre tu alfil de g7 apuntando a d4!',
        arrows: [
          { startSquare: 'g4', endSquare: 'e3', color: ARROW_RED },
          { startSquare: 'g7', endSquare: 'd4', color: ARROW_GREEN },
        ],
      },
      {
        san: 'Bg5',
        isOpponent: true,
        explanation:
          'Blancas intentan contraatacar tu dama con Bg5. ¡No muevas la dama — bloquéalo ganando un tiempo gratis!',
      },
      {
        san: 'f6',
        prompt:
          '¿Cómo bloqueas Bg5 ganando un tiempo sobre el alfil y fortaleciendo el punto e5?',
        explanation:
          '¡Exacto! ...f6 expulsa al alfil blanco, defiende e5 y prepara ...g5 o ...exd4 con excelente actividad. Si Blancas retroceden a Bh4, luego puedes jugar ...g5 Bg3 y ...f5 o ...exd4!',
        arrows: [
          { startSquare: 'f6', endSquare: 'g5', color: ARROW_RED },
          { startSquare: 'e5', endSquare: 'd4', color: ARROW_GREEN },
        ],
      },
      {
        san: 'Bh4',
        isOpponent: true,
        explanation: 'Blancas se retiran a h4. Ahora golpea el centro debilitado.',
      },
      {
        san: 'exd4',
        altSans: ['g5'],
        prompt: 'Aprovecha que el alfil blanco se alejó de la defensa de d4: ¡golpea d4 ahora!',
        explanation:
          '¡Excelente! ...exd4 (o ...g5) abre la gran diagonal para tu alfil de g7 y deja tu caballo de g4 súper activo. Has castigado por completo la imprecisión 8. Be3.',
        arrows: [
          { startSquare: 'g7', endSquare: 'd4', color: ARROW_GREEN },
          { startSquare: 'g4', endSquare: 'e5', color: ARROW_BLUE },
        ],
      },
    ],
  },
];

export const DECISION_RULES: DecisionRuleCard[] = [
  {
    id: 'rule-after-setup-kid',
    question: 'Ya tengo mi setup KID/Pirc (...Nf6, ...g6, ...Bg7, ...O-O) — ¿Qué juego ahora?',
    system: 'KID',
    color: 'black',
    badge: 'Decisión #1',
    shortAnswer: 'No juegues ...Rf8 ni ...h6 al azar: elige tu ruptura central según dónde estén los peones blancos.',
    rules: [
      {
        condition: 'Blancas jugaron d4 + c4 + e4',
        action: 'Juega ...e5 (apoyado por ...Nbd7 o ...Nc6)',
        why: 'Si cierran con d5, lanzas la tormenta ...f5; si no cierran, presionas d4.',
      },
      {
        condition: 'Blancas jugaron e4 + d4 + Nf3 (Pirc)',
        action: 'Juega ...Bg4 (clavando Nf3) o ...c5 / ...e5',
        why: 'Clavar el caballo de f3 debilita d4 y te da juego táctico inmediato.',
      },
      {
        condition: 'Blancas jugaron f4 (Ataque Austríaco)',
        action: 'Enroca rápido (...O-O) y rompe con ...c5!',
        why: 'Golpeas su centro antes de que consoliden e5.',
      },
    ],
    demoPgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5',
    demoArrows: [
      { startSquare: 'e5', endSquare: 'd4', color: ARROW_GREEN },
      { startSquare: 'b8', endSquare: 'd7', color: ARROW_BLUE },
    ],
  },
  {
    id: 'rule-nf6-retreat',
    question: '¿A qué casilla muevo el caballo de f6 para empujar ...f5?',
    system: 'KID',
    color: 'black',
    badge: 'Maniobra Nf6',
    shortAnswer: 'Usa ...Nd7 o ...Ne8 (y ...Nh5 si buscas ...f5 + ...Nf4 rápido).',
    rules: [
      {
        condition: '...Nd7 (la más flexible)',
        action: 'Despeja f5, protege c5 y vuelve rápido a f6 tras ...f5-f4',
        why: 'Ideal cuando ya jugaste ...Nc6-e7 y el flanco de dama está bajo presión.',
      },
      {
        condition: '...Ne8 (súper sólida)',
        action: 'Prepara ...f5 y luego ...Nf6 o ...Bf6-g5',
        why: 'No estorba al alfil de c8 ni a la dama en d8.',
      },
      {
        condition: '...Nh5 (agresiva)',
        action: 'Apunta directo a f4 (...Nf4!)',
        why: 'Úsala solo si Blancas no pueden comértelo fácil con g3 o Be2xh5.',
      },
    ],
    demoPgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. d5 Ne7 9. Ne1 Nd7',
    demoArrows: [
      { startSquare: 'f6', endSquare: 'd7', color: ARROW_BLUE },
      { startSquare: 'f7', endSquare: 'f5', color: ARROW_GREEN },
      { startSquare: 'e7', endSquare: 'g6', color: ARROW_ORANGE },
    ],
  },
  {
    id: 'rule-castling-race',
    question: '¿Cuándo empujar peones del flanco de rey vs flanco de dama?',
    system: 'KID',
    color: 'black',
    badge: 'Enroques',
    shortAnswer: '¡Empuja los peones del flanco donde esté el REY rival (o hacia donde apunta tu cadena de peones)!',
    rules: [
      {
        condition: 'El rival enrocó CORTO (O-O) y centro cerrado (d5)',
        action: 'Tormenta en flanco de rey: ...f5 → ...f4 → ...g5 → ...g4 + Ng6 + Nf6',
        why: 'Tus piezas ya apuntan al rey blanco y el centro cerrado impide su contraataque central.',
      },
      {
        condition: 'El rival enrocó LARGO (O-O-O) con Be3 + Qd2',
        action: 'Tormenta en flanco de dama: ...a6 → ...Rb8 → ...b5 → ...Qa5',
        why: 'Su rey está en c1: tu alfil de g7 dispara directo hacia b2!',
      },
      {
        condition: 'Tú juegas KIA (Blancas) y él enrocó CORTO',
        action: 'e4-e5 → Re1 → Nf1 → h4-h5 → N1h2-g4 + Bf4',
        why: 'e5 expulsa al caballo de f6 y deja su enroque sin defensores.',
      },
    ],
    demoPgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. f3 O-O 6. Be3 Nc6 7. Qd2 a6 8. O-O-O Rb8',
    demoArrows: [
      { startSquare: 'b7', endSquare: 'b5', color: ARROW_RED },
      { startSquare: 'g7', endSquare: 'b2', color: ARROW_GREEN },
    ],
  },
  {
    id: 'rule-kia-after-setup',
    question: 'En mi KIA (Blancas): ¿Cuándo juego Re1, e5 o Nbd2?',
    system: 'KIA',
    color: 'white',
    badge: 'Plan KIA',
    shortAnswer: 'Secuencia de oro: Nf3 → g3 → Bg2 → O-O → d3 → Nbd2 → e4 → Re1 → e5.',
    rules: [
      {
        condition: 'Negras juegan ...e6 + ...d5 (estructura Francesa)',
        action: 'Juega e4, Re1, e5! y luego Nf1-h2-g4 + h4-h5',
        why: 'Su alfil de c8 queda encerrado y tu ataque al rey es demoledor.',
      },
      {
        condition: 'Negras juegan ...d5 + ...c5 + ...e5 rápido',
        action: 'Rompe con c4 + e3 (o e4) para abrir la diagonal de Bg2',
        why: 'Castigas el centro sobreextendido usando tu ventaja de desarrollo.',
      },
      {
        condition: '¿Por qué Re1 antes de Nf1?',
        action: 'Re1 sobreprotege e4/e5 y libera la casilla f1',
        why: 'Sin Re1, el caballo de d2 no tiene ruta hacia el ataque del flanco de rey.',
      },
    ],
    demoPgn: '1. Nf3 d5 2. g3 Nf6 3. Bg2 e6 4. O-O Be7 5. d3 O-O 6. Nbd2 c5 7. e4 Nc6 8. Re1',
    demoArrows: [
      { startSquare: 'e4', endSquare: 'e5', color: ARROW_GREEN },
      { startSquare: 'd2', endSquare: 'f1', color: ARROW_BLUE },
      { startSquare: 'e1', endSquare: 'e8', color: ARROW_ORANGE },
    ],
  },
];
