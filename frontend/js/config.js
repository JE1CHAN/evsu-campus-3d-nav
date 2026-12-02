/**
 * Kiosk settings in one place. Change values here, not inside the other files.
 *
 * URL options (handy for testing, never needed on the real kiosk):
 *   ?idle=10   idle reset after 10 seconds instead of 90
 *   ?dev       turn the kiosk lock-down off (text selection, right-click, zoom shortcuts)
 */
const params = new URLSearchParams(window.location.search);

export const config = {
  schoolName: 'Eastern Visayas State University - Ormoc Campus',
  botName: 'AGILA',

  apiBase: '/api',                // same origin when FastAPI serves the frontend
  modelUrl: 'models/campus.glb',
  buildingPrefix: 'building_',

  defaultTheme: 'light',          // a kiosk starts light; the idle reset returns to this

  idleSeconds: Number(params.get('idle')) > 0 ? Number(params.get('idle')) : 90,
  dev: params.has('dev'),

  welcomeAutoDismissMs: 2800,     // first start only: the welcome closes itself after this
  welcomeWaitsForTapAfterIdle: true, // after an idle reset the welcome stays until someone taps
  chatGreetingDelayMs: 1500,      // AGILA opens this long after the welcome closes

  /** AGILA poses (files in frontend/assets/). Change a file name here, nowhere else. */
  poses: {
    welcome: 'assets/agila_welcome.png',          // welcome screen
    idle: 'assets/agila_idle.png',                // welcome screen after an idle reset (asleep on a branch)
    greeting: 'assets/agila_chat_greeting.png',   // first chat message
    thinking: 'assets/agila_chat_thinking.png',   // while AGILA works on an answer
    show: 'assets/agila_chat_show.png',           // answer with a "Show on map" button
    success: 'assets/agila_success.png',          // found a room or a person
    noAnswer: 'assets/agila_no_answer_found.png', // "I'm not sure" and chat errors
    help: 'assets/agila_help.png',                // Help panel
    loading: 'assets/agila_loading.png',          // map loader
    noMap: 'assets/agila_no_map.png',             // "Map couldn't load"
  },

  chips: [                         // suggestion buttons under AGILA's greeting
    'Where is the library?',
    'Where is the canteen?',
    'Find the IT Building',
    'Where is the gym?',
    'How do I get a clearance?',
  ],

  /**
   * Map shortcuts for "Offices" and "Facilities".
   * Each entry is the 3D object name of a building (same as buildings.spline_object_name in MySQL).
   * TODO(team): edit these lists when the real campus data is ready. A name that is not in the
   * database is skipped, so a typo here never breaks the page.
   */
  groups: {
    offices: [
      'building_admin',
      'building_saso',
      'building_alumni_office',
      'building_rotc_ssg',
      'building_research_development',
      'building_maintenance_office',
      'building_guardhouse',
    ],
    facilities: [
      'building_library',
      'building_canteen',
      'building_gym',
      'building_stage',
    ],
  },
};

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
