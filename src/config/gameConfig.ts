import type {
  BingoAutoRule,
  BingoCellCategory,
  EpicObjectiveRule,
  EpicValidationType,
  MissionCategory,
  MissionDuration,
  PawnDefinition,
  PawnId,
  TrophyDefinition,
} from '@/src/types/game';
import {
  BOARD_CHALLENGE_CHESTS,
  BOARD_CHALLENGE_CHEST_BY_ID,
  BOARD_CHALLENGE_CHEST_BY_SEGMENT,
  BOARD_ROUTE_VERSION_CLASSIC,
  BOARD_ROUTE_VERSION_EXPEDITION,
  BOARD_SEGMENTS,
  BOARD_TERRITORIES,
  BOARD_TILE_BY_INDEX,
  BOARD_TILES,
  CHALLENGE_TILE_INDEX_SET,
  CHALLENGE_TILE_INDICES,
  CHALLENGE_TILE_METADATA,
  CLASSIC_BOARD_LENGTH,
  EXPEDITION_BOARD_LENGTH,
  LEGACY_RELIC_TILE_MAP,
  RELIC_TILE_INDEX_SET,
  RELIC_TILE_MAP,
  SEGMENT_LENGTH,
  SPECIAL_EVENT_TILE_INDICES,
  SPECIAL_EVENT_TILE_SPECS,
  TERRITORY_LENGTH,
  TERRITORY_MILESTONES,
  getBoardTileByIndex,
  getChallengeChestAfterSegment,
  getChallengeChestById,
  getExpeditionProgressPercent,
  getSegmentForTile,
  getTerritoryForTile,
  getTerritoryProgressInCurrent,
  isRelicTile,
  isSegmentMilestoneTile,
  isTerritoryGateTile,
  type BoardChallengeChestDefinition,
} from './boardConfig';

export {
  BOARD_CHALLENGE_CHESTS,
  BOARD_CHALLENGE_CHEST_BY_ID,
  BOARD_CHALLENGE_CHEST_BY_SEGMENT,
  BOARD_ROUTE_VERSION_CLASSIC,
  BOARD_ROUTE_VERSION_EXPEDITION,
  BOARD_SEGMENTS,
  BOARD_TERRITORIES,
  BOARD_TILE_BY_INDEX,
  BOARD_TILES,
  CHALLENGE_TILE_INDEX_SET,
  CHALLENGE_TILE_INDICES,
  CHALLENGE_TILE_METADATA,
  CLASSIC_BOARD_LENGTH,
  EXPEDITION_BOARD_LENGTH,
  LEGACY_RELIC_TILE_MAP,
  RELIC_TILE_INDEX_SET,
  RELIC_TILE_MAP,
  SEGMENT_LENGTH,
  SPECIAL_EVENT_TILE_INDICES,
  SPECIAL_EVENT_TILE_SPECS,
  TERRITORY_LENGTH,
  getChallengeChestAfterSegment,
  getChallengeChestById,
  type BoardChallengeChestDefinition,
  TERRITORY_MILESTONES,
  getBoardTileByIndex,
  getExpeditionProgressPercent,
  getSegmentForTile,
  getTerritoryForTile,
  getTerritoryProgressInCurrent,
  isRelicTile,
  isSegmentMilestoneTile,
  isTerritoryGateTile,
};
export type { BoardSegmentDefinition, BoardTerritoryDefinition } from './boardConfig';

export interface FreeReadingMilestone {
  minutes: number;
  rewardSteps: number;
}

export const FREE_READING_MILESTONES: readonly FreeReadingMilestone[] = [
  { minutes: 10, rewardSteps: 1 },
  { minutes: 25, rewardSteps: 2 },
  { minutes: 40, rewardSteps: 3 },
  { minutes: 55, rewardSteps: 4 },
  { minutes: 70, rewardSteps: 5 },
  { minutes: 85, rewardSteps: 6 },
  { minutes: 100, rewardSteps: 7 },
  { minutes: 115, rewardSteps: 8 },
] as const;

export const MIN_VALID_READING_MINUTES = 10;

export const MAX_FREE_READING_REWARD_STEPS = 8;
/** Maximum credible uninterrupted continuous reading segment (12 hours) */
export const MAX_FREE_READING_SEGMENT_MS = 12 * 60 * 60 * 1000;
/** Maximum credible accumulated duration for a single free reading session (24 hours) */
export const MAX_FREE_READING_TOTAL_MS = 24 * 60 * 60 * 1000;

export const GAME_CONFIG = {
  boardLength: EXPEDITION_BOARD_LENGTH,
  defaultDailyQuickMissionLimit: 2,
  minDailyQuickMissionLimit: 1,
  maxDailyQuickMissionLimit: 10,
  quickMissionRewards: {
    10: 1,
    25: 2,
    40: 3,
  } as Record<MissionDuration, number>,
  freeReadingMilestones: FREE_READING_MILESTONES,
  maxFreeReadingRewardSteps: MAX_FREE_READING_REWARD_STEPS,
  rouletteCategories: [
    {
      id: 'free_reading' as MissionCategory,
      label: 'Leitura Rápida',
      shortLabel: 'Leitura Rápida',
      weight: 50,
      durationMinutes: 10 as MissionDuration,
      rewardSteps: 1,
      color: '#145338',
      accentText: '#FAF5E8',
      description: 'Avance no seu livro atual em uma sessão rápida de 10 minutos.',
    },
    {
      id: 'focus_challenge' as MissionCategory,
      label: 'Desafios de Foco',
      shortLabel: 'Foco',
      weight: 30,
      durationMinutes: 25 as MissionDuration,
      rewardSteps: 2,
      color: '#D9910F',
      accentText: '#FAF5E8',
      description: 'Leitura imersiva sem distrações ou com metas de páginas.',
    },
    {
      id: 'literary_exploration' as MissionCategory,
      label: 'Exploração Literária',
      shortLabel: 'Exploração',
      weight: 20,
      durationMinutes: 40 as MissionDuration,
      rewardSteps: 3,
      color: '#D63B27',
      accentText: '#FAF5E8',
      description: 'Descubra passagens, anote ideias e explore novos cantos.',
    },
  ],
  bookRewards: {
    completionSteps: 6,
    epicBonusSteps: 2,
  },
  bingoRewards: {
    cellSteps: 0,
    lineSteps: 0,
    fullCardSteps: 0,
  },
} as const;

export const PAWNS: PawnDefinition[] = [
  {
    id: 'owl',
    name: 'Coruja Erudita',
    archetype: 'Guardiã das Lanternas',
    trait: 'Observadora incansável de índices, notas de rodapé e bibliotecas noturnas.',
    color: 'marigold',
    accentHex: '#D9910F',
    imagePath: '/images/coruja.png',
    tier: 'free',
  },
  {
    id: 'fox',
    name: 'Raposa Cartógrafa',
    archetype: 'Batedora de Mapas',
    trait: 'Desbrava capítulos longos com mapa enrolado e bússola sempre à mão.',
    color: 'crimson',
    accentHex: '#D63B27',
    imagePath: '/images/raposa.png',
    tier: 'free',
  },
  {
    id: 'cat',
    name: 'Gato Arquivista',
    archetype: 'Equilibrista de Tomos',
    trait: 'Carrega pilhas impossíveis de livros enquanto caça citações raras.',
    color: 'cobalt',
    accentHex: '#8FA3C9',
    imagePath: '/images/gato.png',
    tier: 'free',
  },
  {
    id: 'frog',
    name: 'Sapo Cronista',
    archetype: 'Poeta da Lareira',
    trait: 'Anota cada reviravolta com pena de ganso junto ao fogo acolhedor.',
    color: 'emerald',
    accentHex: '#157A4B',
    imagePath: '/images/sapo.png',
    tier: 'free',
  },
];

export const PREMIUM_PAWNS: PawnDefinition[] = [
  {
    id: 'wolf',
    name: 'Lobo Encadernador',
    archetype: 'Mestre da Oficina',
    trait: 'Costura lombadas em couro e preserva edições raras sob luz de oficina.',
    color: 'amber',
    accentHex: '#B47608',
    imagePath: '/images/lobo.png',
    tier: 'premium',
  },
  {
    id: 'turtle',
    name: 'Tartaruga Astrônoma',
    archetype: 'Guardiã do Observatório',
    trait: 'Lê sem pressa sob mapas estelares, medindo cada capítulo pelo compasso das marés.',
    color: 'starblue',
    accentHex: '#1C56D9',
    imagePath: '/images/tartaruga.png',
    tier: 'premium',
  },
];

export const ALL_PAWNS: PawnDefinition[] = [...PAWNS, ...PREMIUM_PAWNS];

export const FREE_PAWN_IDS: readonly PawnId[] = PAWNS.map((p) => p.id);
export const PREMIUM_PAWN_IDS: readonly PawnId[] = PREMIUM_PAWNS.map((p) => p.id);
export const ALL_PAWN_IDS: readonly PawnId[] = ALL_PAWNS.map((p) => p.id);

export function isPremiumPawnId(pawnId: string): boolean {
  return PREMIUM_PAWN_IDS.includes(pawnId as PawnId);
}

export function getPawnDefinition(pawnId: PawnId | string): PawnDefinition {
  return ALL_PAWNS.find((p) => p.id === pawnId) ?? PAWNS[0];
}

export const EPIC_DECK_COVER_PATH = '/src/assets/images/deck_epic_cover_1795461022624.jpg';
export const BOARD_TABLE_BACKDROP_PATH =
  '/src/assets/images/board_table_backdrop_1795461021946.jpg';

export interface QuickMissionTemplate {
  category: MissionCategory;
  title: string;
  prompt: string;
}

export const QUICK_MISSION_TEMPLATES: QuickMissionTemplate[] = [
  // Leitura Livre (free_reading)
  {
    category: 'free_reading',
    title: 'Trilha sem Pressa',
    prompt: 'Leia no seu ritmo natural, mergulhando na cena sem se preocupar com metas de páginas.',
  },
  {
    category: 'free_reading',
    title: 'Capítulo ao Vento',
    prompt: 'Acompanhe o personagem principal pelo tempo sorteado e observe o ritmo da narrativa.',
  },
  {
    category: 'free_reading',
    title: 'Refúgio Literário',
    prompt: 'Escolha um canto confortável, pegue sua bebida favorita e avance livremente no livro.',
  },
  {
    category: 'free_reading',
    title: 'Passeio pelo Enredo',
    prompt: 'Deixe-se guiar pela curiosidade até o cronômetro tocar o sino da chegada.',
  },
  // Desafios de Foco (focus_challenge)
  {
    category: 'focus_challenge',
    title: 'Cúpula do Silêncio',
    prompt: 'Deixe o celular longe e em modo silencioso durante toda a sessão de leitura.',
  },
  {
    category: 'focus_challenge',
    title: 'Mergulho Profundo',
    prompt: 'Dedique atenção plena à história até o sino final (pausas continuam disponíveis se precisar).',
  },
  {
    category: 'focus_challenge',
    title: 'Guardião da Atenção',
    prompt: 'Concentre-se em visualizar cada cenário descrito como se estivesse dentro do livro.',
  },
  {
    category: 'focus_challenge',
    title: 'Ritmo Constante',
    prompt: 'Mantenha um ritmo firme de leitura e anote em que página começou e terminou.',
  },
  // Exploração Literária (literary_exploration)
  {
    category: 'literary_exploration',
    title: 'Caçador de Frases',
    prompt: 'Ao final da leitura, escolha e destaque uma frase memorável desta sessão.',
  },
  {
    category: 'literary_exploration',
    title: 'Mapa da Cena',
    prompt: 'Repare nos detalhes sensoriais: cores, sons e objetos que o autor usou hoje.',
  },
  {
    category: 'literary_exploration',
    title: 'Diálogo em Foco',
    prompt: 'Observe o tom de voz e as intenções ocultas nas falas dos personagens desta parte.',
  },
  {
    category: 'literary_exploration',
    title: 'Oráculo do Próximo Ato',
    prompt: 'Leia com atenção às pistas e faça uma previsão mental do que vai acontecer a seguir.',
  },
];

export interface EpicMissionTemplate {
  templateKey: string;
  mode: 'next_book' | 'current_book';
  title: string;
  description: string;
  challengeRule: string;
  validationType: EpicValidationType;
  requiresBookCompletion: boolean;
  objectiveRule?: EpicObjectiveRule;
  justificationPrompt: string;
}

export const EPIC_MISSION_TEMPLATES: EpicMissionTemplate[] = [
  // Modo A: Próxima leitura
  {
    templateKey: 'fronteiras_distantes',
    mode: 'next_book',
    title: 'Fronteiras Distantes',
    description: 'Escolha um livro escrito por uma autora ou autor de um país que você ainda não leu este ano.',
    challengeRule: 'Associar a um novo livro, concluí-lo e confirmar o país de origem da autoria.',
    validationType: 'subjective',
    requiresBookCompletion: true,
    justificationPrompt: 'Informe o país da autora ou autor e uma breve impressão após finalizar a leitura.',
  },
  {
    templateKey: 'ecos_outra_era',
    mode: 'next_book',
    title: 'Ecos de Outra Era',
    description: 'Selecione uma obra publicada originalmente há mais de cinquenta anos.',
    challengeRule: 'Concluir um clássico ou obra histórica publicada há +50 anos.',
    validationType: 'subjective',
    requiresBookCompletion: true,
    justificationPrompt: 'Informe o ano aproximado de publicação original e o que mais chamou sua atenção.',
  },
  {
    templateKey: 'capa_que_chama',
    mode: 'next_book',
    title: 'Capa que Chama',
    description: 'Escolha o próximo livro de um gênero que faz tempo que você não explora.',
    challengeRule: 'Concluir o livro vinculado em gênero inédito ou pouco lido e registrar sua percepção.',
    validationType: 'hybrid',
    requiresBookCompletion: true,
    objectiveRule: 'genre_novelty',
    justificationPrompt: 'Confirme que este gênero era inédito/pouco lido para você e conte brevemente como foi.',
  },
  {
    templateKey: 'cronica_breve',
    mode: 'next_book',
    title: 'Crônica Breve, Impacto Longo',
    description: 'Escolha um livro curto (abaixo de 200 páginas) para ler com atenção total ao estilo.',
    challengeRule: 'Vincular e concluir uma obra física/e-book com menos de 200 páginas.',
    validationType: 'objective',
    requiresBookCompletion: true,
    objectiveRule: 'short_book_under_200',
    justificationPrompt: 'Verificação automática: o livro vinculado deve ter menos de 200 páginas e estar concluído.',
  },
  {
    templateKey: 'recomendacao_destino',
    mode: 'next_book',
    title: 'Recomendação do Destino',
    description: 'Pegue aquele livro parado na sua estante ou lista há mais tempo e dê a ele o palco principal.',
    challengeRule: 'Resgatar uma leitura adiada e concluí-la até a última página.',
    validationType: 'subjective',
    requiresBookCompletion: true,
    justificationPrompt: 'Conte brevemente há quanto tempo o livro aguardava na estante e o que achou do final.',
  },
  // Modo B: Livro em andamento
  {
    templateKey: 'tres_tesouros',
    mode: 'current_book',
    title: 'Três Tesouros à Margem',
    description: 'Colecione três trechos ou citações deste livro que merecem ser lembrados.',
    challengeRule: 'Avançar na leitura vinculada e registrar 3 passagens ou ideias marcantes.',
    validationType: 'subjective',
    requiresBookCompletion: false,
    justificationPrompt: 'Cite ou resuma brevemente os três trechos marcantes que você anotou nesta leitura.',
  },
  {
    templateKey: 'atravessando_meio_campo',
    mode: 'current_book',
    title: 'Atravessando o Meio-Campo',
    description: 'Avance pelo menos 50 páginas ou supere a marca dos 50% deste livro com dedicação.',
    challengeRule: 'Alcançar 50% do livro ou avançar +50 páginas após vincular a carta.',
    validationType: 'objective',
    requiresBookCompletion: false,
    objectiveRule: 'reach_half_or_50_pages',
    justificationPrompt: 'Verificação automática pelo progresso registrado na Biblioteca.',
  },
  {
    templateKey: 'retrato_personagem',
    mode: 'current_book',
    title: 'Retrato do Personagem',
    description: 'Identifique a maior mudança ou dilema do protagonista na fase atual da narrativa.',
    challengeRule: 'Avançar nos capítulos e descrever a transformação ou dilema do protagonista.',
    validationType: 'subjective',
    requiresBookCompletion: false,
    justificationPrompt: 'Descreva em poucas palavras qual foi a mudança ou dilema do protagonista observado.',
  },
  {
    templateKey: 'sinfonia_dois_capitulos',
    mode: 'current_book',
    title: 'Sinfonia de Dois Capítulos',
    description: 'Leia dois capítulos completos do livro atual em sessões dedicadas sem interromper no meio.',
    challengeRule: 'Avançar na leitura vinculada e confirmar os dois capítulos concluídos.',
    validationType: 'subjective',
    requiresBookCompletion: false,
    justificationPrompt: 'Indique quais capítulos foram concluídos e um destaque dessa etapa de leitura.',
  },
  {
    templateKey: 'rumo_epilogo',
    mode: 'current_book',
    title: 'Rumo ao Epílogo',
    description: 'Leve o livro selecionado até a última página e celebre o desfecho com sua recompensa.',
    challengeRule: 'Concluir integralmente o livro vinculado na Biblioteca.',
    validationType: 'objective',
    requiresBookCompletion: true,
    objectiveRule: 'book_completed',
    justificationPrompt: 'Verificação automática: conclua o livro vinculado para liberar o bônus épico.',
  },
];

export interface BingoPromptDefinition {
  prompt: string;
  category: BingoCellCategory;
  autoVerifiable: boolean;
  autoRule?: BingoAutoRule;
}

export const BINGO_PROMPT_CATALOG: BingoPromptDefinition[] = [
  // Desafios Automáticos de Sessão (10)
  {
    prompt: 'Concluir uma sessão de leitura (10+ min)',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_10min',
  },
  {
    prompt: 'Ler sem olhar o celular por 25 min',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_25min',
  },
  {
    prompt: 'Fazer uma sessão longa de 40 min ou mais',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_40min',
  },
  {
    prompt: 'Concluir uma sessão de Leitura Livre (10+ min)',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_free_reading',
  },
  {
    prompt: 'Concluir uma missão sorteada na Roleta',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_roulette',
  },
  {
    prompt: 'Registrar duas sessões no mesmo dia',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_two_same_day',
  },
  {
    prompt: 'Ler dois dias seguidos no tabuleiro',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_two_days',
  },
  {
    prompt: 'Ler em três dias diferentes na jornada',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_three_days',
  },
  {
    prompt: 'Acumular 60 minutos de leitura nesta cartela',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_total_60min',
  },
  {
    prompt: 'Concluir uma sessão vinculada a um livro',
    category: 'session',
    autoVerifiable: true,
    autoRule: 'session_with_book',
  },
  // Desafios Automáticos de Livro e Progresso (10 — compatíveis com livros e audiolivros)
  {
    prompt: 'Ler 20 páginas ou 25 min de audiolivro',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'pages_20',
  },
  {
    prompt: 'Iniciar uma nova leitura da lista',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_start',
  },
  {
    prompt: 'Atualizar o progresso de um livro na estante',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_progress_update',
  },
  {
    prompt: 'Alcançar 25% de progresso em um livro',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_quarter',
  },
  {
    prompt: 'Superar a metade de um livro',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_half',
  },
  {
    prompt: 'Alcançar 75% de progresso em um livro',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_three_quarters',
  },
  {
    prompt: 'Finalizar um livro inteiro',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_finish',
  },
  {
    prompt: 'Avaliar um livro com estrelas na estante',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_rate',
  },
  {
    prompt: 'Cadastrar um novo livro na Biblioteca',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_add_library',
  },
  {
    prompt: 'Registrar 2 sessões no mesmo livro',
    category: 'book',
    autoVerifiable: true,
    autoRule: 'book_two_sessions_same_book',
  },
];

export const BINGO_PROMPTS_POOL: string[] = BINGO_PROMPT_CATALOG.map(
  (item) => item.prompt
);

export const TROPHY_CATALOG: TrophyDefinition[] = [
  {
    id: 'first_steps',
    title: 'Primeiro Passo na Trilha',
    description: 'Movimentou seu peão pela primeira vez no tabuleiro.',
    category: 'journey',
    iconKind: 'compass',
  },
  {
    id: 'first_mission',
    title: 'Giro da Fortuna',
    description: 'Completou sua primeira missão cronometrada da roleta.',
    category: 'journey',
    iconKind: 'lantern',
  },
  {
    id: 'daily_duo',
    title: 'Ritmo de Aventureiro',
    description: 'Completou 2 missões rápidas recompensadas em um único dia.',
    category: 'journey',
    iconKind: 'flame',
  },
  {
    id: 'three_categories',
    title: 'Espírito Versátil',
    description: 'Completou pelo menos uma missão de cada categoria da roleta.',
    category: 'reading',
    iconKind: 'star',
  },
  {
    id: 'first_book',
    title: 'Guardião de Lombadas',
    description: 'Concluiu seu primeiro livro registrado na biblioteca.',
    category: 'reading',
    iconKind: 'book',
  },
  {
    id: 'epic_hero',
    title: 'Lenda das Páginas',
    description: 'Concluiu uma Missão Épica associada à sua jornada literária.',
    category: 'reading',
    iconKind: 'scroll',
  },
  {
    id: 'bingo_line',
    title: 'Alinhamento Literário',
    description: 'Completou sua primeira linha, coluna ou diagonal no Bingo 4×4.',
    category: 'bingo',
    iconKind: 'grid',
  },
  {
    id: 'bingo_master',
    title: 'Cartela Real Completa',
    description: 'Marcou todas as 16 casas de uma cartela de Bingo Literário.',
    category: 'bingo',
    iconKind: 'trophy',
  },
  {
    id: 'lap_champion',
    title: 'Mestre da Grande Biblioteca',
    description: 'Alcançou a Grande Biblioteca Real na casa 160 e completou uma volta inteira.',
    category: 'journey',
    iconKind: 'crown',
  },
  {
    id: 'relic_golden_bookmark',
    title: 'Relíquia: Marcador Dourado',
    description: 'Desbloqueada ao visitar o Baú da casa 30 nos Bosques da Manhã.',
    category: 'relic',
    iconKind: 'star',
  },
  {
    id: 'relic_brass_spyglass',
    title: 'Relíquia: Luneta de Latão',
    description: 'Desbloqueada ao visitar o Observatório da casa 90 nas Colinas Estelares.',
    category: 'relic',
    iconKind: 'compass',
  },
  {
    id: 'relic_dome_key',
    title: 'Relíquia: Chave da Cúpula',
    description: 'Desbloqueada ao visitar o Arquivo Secreto da casa 150 nos Jardins Reais.',
    category: 'relic',
    iconKind: 'key',
  },
];
