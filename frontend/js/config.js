const params = new URLSearchParams(window.location.search);

export const config = {
  schoolName: 'Eastern Visayas State University - Ormoc Campus',
  botName: 'AGILA',

  apiBase: '/api',
  modelUrl: 'models/campus.glb',
  routesUrl: 'models/campus-routes.unity.json',
  buildingPrefix: 'building_',

  defaultTheme: 'light',

  idleSeconds: Number(params.get('idle')) > 0 ? Number(params.get('idle')) : 90,
  dev: params.has('dev'),

  eventsRefreshMs: 5 * 60 * 1000,

  welcomeAutoDismissMs: 2800,
  welcomeWaitsForTapAfterIdle: true,
  chatGreetingDelayMs: 1500,

  poses: {
    welcome: 'assets/agila_welcome.png',
    idle: 'assets/agila_idle.png',
    greeting: 'assets/agila_chat_greeting.png',
    thinking: 'assets/agila_chat_thinking.png',
    show: 'assets/agila_chat_show.png',
    success: 'assets/agila_success.png',
    noAnswer: 'assets/agila_no_answer_found.png',
    help: 'assets/agila_help.png',
    loading: 'assets/agila_loading.png',
    noMap: 'assets/agila_no_map.png',
  },

  groups: {
    facilities: [
      'building_library',
      'building_canteen',
      'building_gym',
      'building_stage',
    ],
  },
};

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
