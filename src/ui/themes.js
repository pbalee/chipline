// Témák és alapbeállítások

export const COLOR_LABELS = {
  // felület
  uiBg: 'Felület háttér', uiPanel: 'Panel / eszköztár', uiText: 'Felület szöveg', uiAccent: 'Kiemelő szín', uiBorder: 'Keret',
  uiRaise: 'Gombok, menük háttere', uiMuted: 'Halvány szöveg', stripBg: 'Lejátszócsík háttere', stripDone: 'Lejátszócsík: ami kész',
  // kód
  codeBg: 'Kód háttér', codeText: 'Kód alap szöveg', gutterBg: 'Sorszám sáv háttér', gutterText: 'Sorszámok',
  simLine: 'Futó mondat sora (háttér)', selLine: 'Kijelölt sor háttér',
  n: 'N mondatszám', g0: 'G0 gyorsjárat', g1: 'G1 egyenes', g23: 'G2/G3 ív', gref: 'G28/G53 referencia', g: 'Egyéb G kód',
  m: 'M kód', msync: 'M5xx szinkron', msyncBg: 'Szinkron sor háttér', t: 'T szerszám', s: 'S fordulat', f: 'F előtolás',
  ax: 'Koordináták (X Z U W R…)', p: 'P Q L', var: '# makróváltozó', kw: 'Makró kulcsszó', op: 'Műveleti jel', cmt: 'Megjegyzés', num: 'Szám', prog: 'O programszám', err: 'Hiba',
  // szimuláció
  simBg1: 'Szimuláció háttér (fent)', simBg2: 'Szimuláció háttér (lent)', rapid: 'G0 pálya (pontvonal)', feed: 'G1 pálya', arc: 'G2/G3 pálya',
  ref: 'G28/G53 pálya', axis: 'Z tengely vonal', zero: 'Nullpont jel', tool: 'Kés, lapka, maró', simText: 'Szimuláció szöveg',
  boxBg: 'Szövegdoboz háttér', boxText: 'Szövegdoboz szöveg', measure: 'Mérés', future: 'Hátralévő pálya', comp: 'Korrekciós pálya (G41/G42)', finish: 'Kész kontúr', sync: 'Szinkronpont', simStock: 'Darab (és a már korábban megmunkált felület)', simRaw: 'Nyersen maradt felület', simNew: 'Most megmunkált felület', simHolder: 'Késszár, befogó',
};

export const COLOR_GROUPS = {
  'A darab és a kés': ['simStock', 'simNew', 'simRaw', 'tool', 'simHolder'],
  'Felület': ['uiBg', 'uiPanel', 'uiText', 'uiRaise', 'uiAccent', 'uiMuted', 'uiBorder', 'stripBg', 'stripDone'],
  'Kód': ['codeBg', 'codeText', 'gutterBg', 'gutterText', 'simLine', 'selLine', 'n', 'g0', 'g1', 'g23', 'gref', 'g', 'm', 'msync', 'msyncBg', 't', 's', 'f', 'ax', 'p', 'var', 'kw', 'op', 'cmt', 'num', 'prog', 'err'],
  'Szimuláció': ['simBg1', 'simBg2', 'rapid', 'feed', 'arc', 'ref', 'future', 'comp', 'finish', 'sync', 'axis', 'zero', 'simText', 'boxBg', 'boxText', 'measure'],
};

const base = {
  uiBg: '#f0f0f0', uiPanel: '#e4e4e4', uiText: '#1b1b1b', uiAccent: '#1565c0', uiBorder: '#b9b9b9',
  codeBg: '#ffffff', codeText: '#000000', gutterBg: '#e4e4e4', gutterText: '#808080', simLine: '#fff59d', selLine: '#cfe8fc',
  n: '#000000', g0: '#d50000', g1: '#00a000', g23: '#0000e0', gref: '#808080', g: '#000080', m: '#000000', msync: '#e65100', msyncBg: '#ffe0b2',
  t: '#000000', s: '#000000', f: '#000000', ax: '#000000', p: '#000000', var: '#008080', kw: '#0000ff', op: '#000080', cmt: '#8000ff', num: '#000000', prog: '#000000', err: '#ff0000',
  simBg1: '#000040', simBg2: '#2a2aff', rapid: '#ff3030', feed: '#40ff40', arc: '#40ff40', ref: '#c0c0c0', axis: '#9aa4ff', zero: '#ffffff', tool: '#ff2080',
  simText: '#ffffff', boxBg: '#fffde7', boxText: '#111111', measure: '#ffeb3b', future: '#7f86c9', comp: '#e64bff', simRaw: '#c08a5a', simNew: '#4fc28e', finish: '#ffc400', sync: '#ff9800',
};

export const THEMES = {
  alap: {
    name: 'Alap (kék szimuláció)',
    lineMode: 'motion', font: '"Courier New", Courier, monospace', colors: { ...base },
  },
  npp: {
    name: 'Notepad++ (jegyzettömb)',
    lineMode: 'token', font: '"Courier New", Consolas, monospace',
    colors: {
      ...base,
      uiBg: '#f3f3f3', uiPanel: '#ececec', gutterBg: '#e4e4e4', gutterText: '#808080', simLine: '#e8e8ff', selLine: '#c0c0c0',
      n: '#808080', g0: '#ff0000', g1: '#008000', g23: '#0000ff', gref: '#808080', g: '#0000ff', m: '#ff8000', msync: '#ffffff', msyncBg: '#ff8000',
      t: '#8000ff', s: '#804000', f: '#804000', ax: '#000000', p: '#804000', var: '#008080', kw: '#0000ff', op: '#000080', cmt: '#008000', num: '#ff8000', prog: '#800000',
      simBg1: '#ffffff', simBg2: '#e8eef5', rapid: '#e00000', feed: '#008000', arc: '#0050d0', ref: '#909090', axis: '#5060a0', zero: '#000000', tool: '#c2185b',
      simText: '#202020', boxBg: '#ffffe1', boxText: '#000000', measure: '#d000d0', future: '#b0b8c8', sync: '#ff8000',
    },
  },
  dark: {
    name: 'Sötét (Obsidian)',
    lineMode: 'token', font: 'Consolas, "DejaVu Sans Mono", monospace',
    colors: {
      ...base,
      uiBg: '#1e2224', uiPanel: '#2b3134', uiText: '#e0e2e4', uiAccent: '#66bb6a', uiBorder: '#3d4548',
      codeBg: '#293134', codeText: '#e0e2e4', gutterBg: '#3f4b4e', gutterText: '#81969a', simLine: '#4a5a2a', selLine: '#2f4f6f',
      n: '#7f8c8d', g0: '#ff6b6b', g1: '#93c763', g23: '#678cb1', gref: '#9e9e9e', g: '#a082bd', m: '#ec7600', msync: '#1e2224', msyncBg: '#ffb74d',
      t: '#e8e2b7', s: '#ffcd22', f: '#ffcd22', ax: '#e0e2e4', p: '#d39745', var: '#4dd0e1', kw: '#93c763', op: '#e8e2b7', cmt: '#7d8c93', num: '#ffcd22', prog: '#ffcd22',
      simBg1: '#101418', simBg2: '#1e2a33', rapid: '#ff5252', feed: '#69f0ae', arc: '#40c4ff', ref: '#8d8d8d', axis: '#607d8b', zero: '#ffffff', tool: '#ff4081',
      simText: '#e0e2e4', boxBg: '#263238', boxText: '#eceff1', measure: '#ffd740', future: '#37474f', sync: '#ffab40',
    },
  },
  edgecam: {
    name: 'EdgeCAM klasszikus ISO szerkesztő',
    lineMode: 'token', font: '"Courier New", Courier, monospace',
    colors: {
      ...base,
      uiBg: '#d4d0c8', uiPanel: '#d4d0c8', uiText: '#000000', uiAccent: '#0a246a', uiBorder: '#808080',
      codeBg: '#ffffff', codeText: '#000000', gutterBg: '#d4d0c8', gutterText: '#000000', simLine: '#0a246a', selLine: '#b5c4e6',
      n: '#808080', g0: '#0000ff', g1: '#0000ff', g23: '#0000ff', gref: '#0000ff', g: '#0000ff', m: '#ff0000', msync: '#ff0000', msyncBg: '#ffff80',
      t: '#008000', s: '#800080', f: '#800080', ax: '#000000', p: '#000000', var: '#008080', kw: '#000080', op: '#000000', cmt: '#808000', num: '#000000', prog: '#000000',
      simBg1: '#000000', simBg2: '#000000', rapid: '#ff0000', feed: '#ffff00', arc: '#00ffff', ref: '#808080', axis: '#00a000', zero: '#ffffff', tool: '#ff00ff',
      simText: '#ffffff', boxBg: '#ffffe1', boxText: '#000000', measure: '#ffffff', future: '#404040', sync: '#ff8000',
    },
  },
};

// ---- további témák ----
const mk = (name, lineMode, font, c) => ({ name, lineMode, font, colors: { ...base, ...c } });
const MONO = 'Consolas, "DejaVu Sans Mono", monospace';
Object.assign(THEMES, {
  monokai: mk('Monokai', 'token', MONO, {
    uiBg: '#1e1f1c', uiPanel: '#272822', uiText: '#f8f8f2', uiAccent: '#a6e22e', uiBorder: '#3e3d32',
    codeBg: '#272822', codeText: '#f8f8f2', gutterBg: '#2f3129', gutterText: '#8f908a', simLine: '#49483e', selLine: '#3e3d32',
    n: '#75715e', g0: '#f92672', g1: '#a6e22e', g23: '#66d9ef', gref: '#75715e', g: '#ae81ff', m: '#fd971f', msync: '#272822', msyncBg: '#e6db74',
    t: '#e6db74', s: '#fd971f', f: '#fd971f', ax: '#f8f8f2', p: '#fd971f', var: '#66d9ef', kw: '#f92672', op: '#f8f8f2', cmt: '#75715e', num: '#ae81ff', prog: '#e6db74',
    simBg1: '#1b1c18', simBg2: '#2d2e27', rapid: '#f92672', feed: '#a6e22e', arc: '#66d9ef', ref: '#75715e', axis: '#8f908a', zero: '#f8f8f2', tool: '#fd971f',
    simText: '#f8f8f2', boxBg: '#3e3d32', boxText: '#f8f8f2', measure: '#e6db74', future: '#49483e', sync: '#fd971f',
  }),
  dracula: mk('Dracula', 'token', MONO, {
    uiBg: '#21222c', uiPanel: '#282a36', uiText: '#f8f8f2', uiAccent: '#bd93f9', uiBorder: '#44475a',
    codeBg: '#282a36', codeText: '#f8f8f2', gutterBg: '#21222c', gutterText: '#6272a4', simLine: '#44475a', selLine: '#3b3e52',
    n: '#6272a4', g0: '#ff5555', g1: '#50fa7b', g23: '#8be9fd', gref: '#6272a4', g: '#bd93f9', m: '#ffb86c', msync: '#282a36', msyncBg: '#f1fa8c',
    t: '#ff79c6', s: '#ffb86c', f: '#ffb86c', ax: '#f8f8f2', p: '#ffb86c', var: '#8be9fd', kw: '#ff79c6', op: '#f8f8f2', cmt: '#6272a4', num: '#bd93f9', prog: '#f1fa8c',
    simBg1: '#191a21', simBg2: '#282a36', rapid: '#ff5555', feed: '#50fa7b', arc: '#8be9fd', ref: '#6272a4', axis: '#6272a4', zero: '#f8f8f2', tool: '#ff79c6',
    simText: '#f8f8f2', boxBg: '#44475a', boxText: '#f8f8f2', measure: '#f1fa8c', future: '#44475a', sync: '#ffb86c',
  }),
  nord: mk('Nord (hideg kék)', 'token', MONO, {
    uiBg: '#2e3440', uiPanel: '#3b4252', uiText: '#eceff4', uiAccent: '#88c0d0', uiBorder: '#4c566a',
    codeBg: '#2e3440', codeText: '#d8dee9', gutterBg: '#3b4252', gutterText: '#616e88', simLine: '#434c5e', selLine: '#434c5e',
    n: '#616e88', g0: '#bf616a', g1: '#a3be8c', g23: '#81a1c1', gref: '#616e88', g: '#b48ead', m: '#d08770', msync: '#2e3440', msyncBg: '#ebcb8b',
    t: '#ebcb8b', s: '#d08770', f: '#d08770', ax: '#d8dee9', p: '#d08770', var: '#8fbcbb', kw: '#81a1c1', op: '#eceff4', cmt: '#616e88', num: '#b48ead', prog: '#ebcb8b',
    simBg1: '#242933', simBg2: '#2e3440', rapid: '#bf616a', feed: '#a3be8c', arc: '#88c0d0', ref: '#616e88', axis: '#4c566a', zero: '#eceff4', tool: '#ebcb8b',
    simText: '#eceff4', boxBg: '#3b4252', boxText: '#eceff4', measure: '#ebcb8b', future: '#434c5e', sync: '#d08770',
  }),
  solarLight: mk('Solarized világos', 'token', MONO, {
    uiBg: '#eee8d5', uiPanel: '#e4ddc8', uiText: '#586e75', uiAccent: '#268bd2', uiBorder: '#c9c1a8',
    codeBg: '#fdf6e3', codeText: '#586e75', gutterBg: '#eee8d5', gutterText: '#93a1a1', simLine: '#f5e9b8', selLine: '#e6dfc8',
    n: '#93a1a1', g0: '#dc322f', g1: '#859900', g23: '#268bd2', gref: '#93a1a1', g: '#6c71c4', m: '#cb4b16', msync: '#fdf6e3', msyncBg: '#b58900',
    t: '#d33682', s: '#b58900', f: '#b58900', ax: '#586e75', p: '#b58900', var: '#2aa198', kw: '#859900', op: '#657b83', cmt: '#93a1a1', num: '#2aa198', prog: '#cb4b16',
    simBg1: '#fdf6e3', simBg2: '#eee8d5', rapid: '#dc322f', feed: '#859900', arc: '#268bd2', ref: '#93a1a1', axis: '#839496', zero: '#073642', tool: '#d33682',
    simText: '#586e75', boxBg: '#fdf6e3', boxText: '#073642', measure: '#6c71c4', future: '#d3cbb3', sync: '#cb4b16',
  }),
  solarDark: mk('Solarized sötét', 'token', MONO, {
    uiBg: '#002b36', uiPanel: '#073642', uiText: '#93a1a1', uiAccent: '#268bd2', uiBorder: '#0f4a57',
    codeBg: '#002b36', codeText: '#93a1a1', gutterBg: '#073642', gutterText: '#586e75', simLine: '#0d4a3a', selLine: '#0a4050',
    n: '#586e75', g0: '#dc322f', g1: '#859900', g23: '#268bd2', gref: '#586e75', g: '#6c71c4', m: '#cb4b16', msync: '#002b36', msyncBg: '#b58900',
    t: '#d33682', s: '#b58900', f: '#b58900', ax: '#93a1a1', p: '#b58900', var: '#2aa198', kw: '#859900', op: '#839496', cmt: '#586e75', num: '#2aa198', prog: '#cb4b16',
    simBg1: '#00212b', simBg2: '#002b36', rapid: '#dc322f', feed: '#859900', arc: '#2aa198', ref: '#586e75', axis: '#586e75', zero: '#eee8d5', tool: '#d33682',
    simText: '#93a1a1', boxBg: '#073642', boxText: '#eee8d5', measure: '#b58900', future: '#0f4a57', sync: '#cb4b16',
  }),
  gruvbox: mk('Gruvbox (meleg barna)', 'token', MONO, {
    uiBg: '#1d2021', uiPanel: '#282828', uiText: '#ebdbb2', uiAccent: '#d79921', uiBorder: '#504945',
    codeBg: '#282828', codeText: '#ebdbb2', gutterBg: '#32302f', gutterText: '#7c6f64', simLine: '#3c3836', selLine: '#504945',
    n: '#7c6f64', g0: '#fb4934', g1: '#b8bb26', g23: '#83a598', gref: '#928374', g: '#d3869b', m: '#fe8019', msync: '#282828', msyncBg: '#fabd2f',
    t: '#fabd2f', s: '#fe8019', f: '#fe8019', ax: '#ebdbb2', p: '#fe8019', var: '#8ec07c', kw: '#fb4934', op: '#ebdbb2', cmt: '#928374', num: '#d3869b', prog: '#fabd2f',
    simBg1: '#1d2021', simBg2: '#32302f', rapid: '#fb4934', feed: '#b8bb26', arc: '#83a598', ref: '#928374', axis: '#665c54', zero: '#ebdbb2', tool: '#fe8019',
    simText: '#ebdbb2', boxBg: '#3c3836', boxText: '#ebdbb2', measure: '#fabd2f', future: '#504945', sync: '#fe8019',
  }),
  fanuc: mk('Fanuc vezérlő (fekete-sárga)', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#2b2b2b', uiPanel: '#3a3a3a', uiText: '#f0f0f0', uiAccent: '#f5c400', uiBorder: '#555555',
    codeBg: '#000000', codeText: '#f0f0f0', gutterBg: '#1a1a1a', gutterText: '#7a7a7a', simLine: '#f5c400', selLine: '#333333',
    n: '#7fd4ff', g0: '#ff5050', g1: '#7cfc00', g23: '#00e5ff', gref: '#a0a0a0', g: '#ffffff', m: '#ffd000', msync: '#000000', msyncBg: '#ff9800',
    t: '#ff9cf0', s: '#ffd000', f: '#ffd000', ax: '#f0f0f0', p: '#ffd000', var: '#00e5ff', kw: '#7fd4ff', op: '#f0f0f0', cmt: '#7cfc00', num: '#f0f0f0', prog: '#f5c400',
    simBg1: '#000000', simBg2: '#0a0a0a', rapid: '#ff5050', feed: '#7cfc00', arc: '#00e5ff', ref: '#808080', axis: '#f5c400', zero: '#ffffff', tool: '#ffd000',
    simText: '#f0f0f0', boxBg: '#1a1a1a', boxText: '#f5c400', measure: '#ff9cf0', future: '#303030', sync: '#ff9800',
  }),
  mazatrol: mk('Mazatrol (kék-szürke vezérlő)', 'token', MONO, {
    uiBg: '#c9ced6', uiPanel: '#aeb6c2', uiText: '#0b1a33', uiAccent: '#0050a0', uiBorder: '#7f8a99',
    codeBg: '#e9edf2', codeText: '#0b1a33', gutterBg: '#c9ced6', gutterText: '#4b5869', simLine: '#ffe680', selLine: '#cfdcf0',
    n: '#4b5869', g0: '#c00000', g1: '#007a33', g23: '#0050a0', gref: '#6b7787', g: '#5b2a86', m: '#b35900', msync: '#ffffff', msyncBg: '#b35900',
    t: '#a0007a', s: '#805300', f: '#805300', ax: '#0b1a33', p: '#805300', var: '#00707a', kw: '#0050a0', op: '#0b1a33', cmt: '#5f6b7b', num: '#0b1a33', prog: '#c00000',
    simBg1: '#0a1f44', simBg2: '#1c3f7a', rapid: '#ff6b6b', feed: '#7dff9b', arc: '#7fd6ff', ref: '#b8c2d0', axis: '#8fa3c7', zero: '#ffffff', tool: '#ffcc00',
    simText: '#ffffff', boxBg: '#e9edf2', boxText: '#0b1a33', measure: '#ffcc00', future: '#3a5a8f', sync: '#ff9800',
  }),
  contrast: mk('Nagy kontraszt (műhely, erős fény)', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#ffffff', uiPanel: '#e0e0e0', uiText: '#000000', uiAccent: '#0000c0', uiBorder: '#000000',
    codeBg: '#ffffff', codeText: '#000000', gutterBg: '#e0e0e0', gutterText: '#000000', simLine: '#ffff00', selLine: '#c0d8ff',
    n: '#555555', g0: '#d00000', g1: '#006000', g23: '#0000d0', gref: '#555555', g: '#000000', m: '#a04000', msync: '#ffffff', msyncBg: '#d05000',
    t: '#800080', s: '#000000', f: '#000000', ax: '#000000', p: '#000000', var: '#006060', kw: '#0000d0', op: '#000000', cmt: '#606060', num: '#000000', prog: '#000000',
    simBg1: '#ffffff', simBg2: '#ffffff', rapid: '#e00000', feed: '#008000', arc: '#0000e0', ref: '#606060', axis: '#000000', zero: '#000000', tool: '#c000c0',
    simText: '#000000', boxBg: '#ffffcc', boxText: '#000000', measure: '#ff6600', future: '#c8c8c8', sync: '#d05000',
  }),
  night: mk('Éjszakai (vörös, nem vakít)', 'token', MONO, {
    uiBg: '#0a0000', uiPanel: '#170303', uiText: '#d04a3a', uiAccent: '#a02818', uiBorder: '#3a0d08',
    codeBg: '#0a0000', codeText: '#c84432', gutterBg: '#120202', gutterText: '#6a2015', simLine: '#2a0805', selLine: '#220604',
    n: '#6a2015', g0: '#ff5a40', g1: '#d87a30', g23: '#e09050', gref: '#7a2a1a', g: '#c84432', m: '#e06030', msync: '#0a0000', msyncBg: '#a04020',
    t: '#ff8060', s: '#c86030', f: '#c86030', ax: '#c84432', p: '#c86030', var: '#e07050', kw: '#ff6a50', op: '#c84432', cmt: '#7a2a1a', num: '#d05a40', prog: '#ff6a50',
    simBg1: '#050000', simBg2: '#120202', rapid: '#ff4a30', feed: '#d87a30', arc: '#e09050', ref: '#6a2015', axis: '#5a1a10', zero: '#ff8060', tool: '#ff6a50',
    simText: '#d04a3a', boxBg: '#1a0404', boxText: '#e06048', measure: '#ffa070', future: '#2a0a06', sync: '#e06030',
  }),
  vscode: mk('VS Code sötét', 'token', 'Consolas, "Cascadia Mono", monospace', {
    uiBg: '#1e1e1e', uiPanel: '#252526', uiText: '#cccccc', uiAccent: '#0e639c', uiBorder: '#3c3c3c',
    codeBg: '#1e1e1e', codeText: '#d4d4d4', gutterBg: '#1e1e1e', gutterText: '#858585', simLine: '#264f78', selLine: '#2a2d2e',
    n: '#858585', g0: '#f44747', g1: '#6a9955', g23: '#569cd6', gref: '#808080', g: '#c586c0', m: '#ce9178', msync: '#1e1e1e', msyncBg: '#dcdcaa',
    t: '#dcdcaa', s: '#b5cea8', f: '#b5cea8', ax: '#9cdcfe', p: '#b5cea8', var: '#4ec9b0', kw: '#c586c0', op: '#d4d4d4', cmt: '#6a9955', num: '#b5cea8', prog: '#dcdcaa',
    simBg1: '#181818', simBg2: '#252526', rapid: '#f44747', feed: '#6a9955', arc: '#569cd6', ref: '#808080', axis: '#555555', zero: '#d4d4d4', tool: '#ce9178',
    simText: '#cccccc', boxBg: '#252526', boxText: '#d4d4d4', measure: '#dcdcaa', future: '#3c3c3c', sync: '#ce9178',
  }),
  paper: mk('Papír (nyomtatott rajz)', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#f7f4ec', uiPanel: '#ece7da', uiText: '#2b2b2b', uiAccent: '#2f5d8a', uiBorder: '#cfc8b6',
    codeBg: '#fffdf7', codeText: '#2b2b2b', gutterBg: '#ece7da', gutterText: '#9a927f', simLine: '#fff1b8', selLine: '#e6eef7',
    n: '#9a927f', g0: '#b22222', g1: '#2e7d32', g23: '#1f5fa8', gref: '#8a8a8a', g: '#2b2b2b', m: '#8a5a00', msync: '#ffffff', msyncBg: '#c77700',
    t: '#7b1fa2', s: '#2b2b2b', f: '#2b2b2b', ax: '#2b2b2b', p: '#2b2b2b', var: '#00796b', kw: '#1f5fa8', op: '#2b2b2b', cmt: '#8a7f6a', num: '#2b2b2b', prog: '#b22222',
    simBg1: '#ffffff', simBg2: '#f4f1e8', rapid: '#d32f2f', feed: '#111111', arc: '#111111', ref: '#9e9e9e', axis: '#1f5fa8', zero: '#111111', tool: '#d32f2f',
    simText: '#2b2b2b', boxBg: '#ffffff', boxText: '#111111', measure: '#1f5fa8', future: '#d8d2c2', sync: '#c77700',
  }),
});
THEMES.fanuc.simLineText = '#000000';

// ---- még több téma ----
Object.assign(THEMES, {
  sinumerik: mk('Siemens Sinumerik (türkiz-szürke)', 'token', MONO, {
    uiBg: '#d9dee3', uiPanel: '#b9c3cc', uiText: '#1a2a33', uiAccent: '#009999', uiBorder: '#8a99a6',
    codeBg: '#f4f6f8', codeText: '#1a2a33', gutterBg: '#d9dee3', gutterText: '#5a6b78', simLine: '#bfe8e8', selLine: '#dde7ee',
    n: '#5a6b78', g0: '#d12d2d', g1: '#1e7f3c', g23: '#0066b3', gref: '#6b7a86', g: '#007a7a', m: '#a85a00', msync: '#ffffff', msyncBg: '#e08a00',
    t: '#8a2be2', s: '#6b4f00', f: '#6b4f00', ax: '#1a2a33', p: '#6b4f00', var: '#007a7a', kw: '#0066b3', op: '#1a2a33', cmt: '#5d8a8a', num: '#1a2a33', prog: '#009999',
    simBg1: '#e8eef2', simBg2: '#c5d1da', rapid: '#d12d2d', feed: '#1e7f3c', arc: '#0066b3', ref: '#7a8894', axis: '#00a0a0', zero: '#1a2a33', tool: '#e08a00',
    simText: '#1a2a33', boxBg: '#ffffff', boxText: '#1a2a33', measure: '#8a2be2', future: '#a9b6c1', sync: '#e08a00',
  }),
  heidenhain: mk('Heidenhain (szürke-narancs)', 'token', MONO, {
    uiBg: '#3a3d42', uiPanel: '#4a4e55', uiText: '#e6e6e6', uiAccent: '#f39200', uiBorder: '#5d626b',
    codeBg: '#2a2d31', codeText: '#e6e6e6', gutterBg: '#33363b', gutterText: '#8a8f98', simLine: '#5a4520', selLine: '#3f444b',
    n: '#8a8f98', g0: '#ff6b5b', g1: '#8bd17c', g23: '#6cb8ff', gref: '#9aa0a8', g: '#f39200', m: '#ffcc66', msync: '#2a2d31', msyncBg: '#f39200',
    t: '#ffa94d', s: '#ffcc66', f: '#ffcc66', ax: '#e6e6e6', p: '#ffcc66', var: '#7fdbca', kw: '#f39200', op: '#e6e6e6', cmt: '#8a8f98', num: '#e6e6e6', prog: '#f39200',
    simBg1: '#1f2125', simBg2: '#3a3d42', rapid: '#ff6b5b', feed: '#8bd17c', arc: '#6cb8ff', ref: '#8a8f98', axis: '#f39200', zero: '#ffffff', tool: '#f39200',
    simText: '#e6e6e6', boxBg: '#2a2d31', boxText: '#ffcc66', measure: '#7fdbca', future: '#4a4e55', sync: '#f39200',
  }),
  okuma: mk('Okuma OSP (zöld-szürke)', 'token', MONO, {
    uiBg: '#d6dbd2', uiPanel: '#b8c2b2', uiText: '#1d2a1a', uiAccent: '#2e7d32', uiBorder: '#8d9a87',
    codeBg: '#f1f4ee', codeText: '#1d2a1a', gutterBg: '#d6dbd2', gutterText: '#5c6b57', simLine: '#d6ecb8', selLine: '#e1e8da',
    n: '#5c6b57', g0: '#c62828', g1: '#2e7d32', g23: '#1565c0', gref: '#6d7a68', g: '#4e342e', m: '#ad5700', msync: '#ffffff', msyncBg: '#ad5700',
    t: '#6a1b9a', s: '#5d4600', f: '#5d4600', ax: '#1d2a1a', p: '#5d4600', var: '#00695c', kw: '#1565c0', op: '#1d2a1a', cmt: '#6d8a60', num: '#1d2a1a', prog: '#2e7d32',
    simBg1: '#0f1a0d', simBg2: '#22331e', rapid: '#ff6e6e', feed: '#9cff8a', arc: '#80d8ff', ref: '#9aa894', axis: '#6f8f66', zero: '#ffffff', tool: '#ffd54f',
    simText: '#e8f0e4', boxBg: '#f1f4ee', boxText: '#1d2a1a', measure: '#ffd54f', future: '#33452e', sync: '#ffb74d',
  }),
  haas: mk('Haas (fekete-piros)', 'token', MONO, {
    uiBg: '#1a1a1a', uiPanel: '#2a2a2a', uiText: '#f2f2f2', uiAccent: '#d71920', uiBorder: '#444444',
    codeBg: '#101010', codeText: '#f2f2f2', gutterBg: '#1c1c1c', gutterText: '#777777', simLine: '#4a1416', selLine: '#2c2c2c',
    n: '#888888', g0: '#ff4d4d', g1: '#5cd65c', g23: '#4da6ff', gref: '#999999', g: '#ffffff', m: '#ffb84d', msync: '#101010', msyncBg: '#ffb84d',
    t: '#ff80bf', s: '#ffd24d', f: '#ffd24d', ax: '#f2f2f2', p: '#ffd24d', var: '#66e0e0', kw: '#d71920', op: '#f2f2f2', cmt: '#8c8c8c', num: '#f2f2f2', prog: '#d71920',
    simBg1: '#0a0a0a', simBg2: '#1e1e1e', rapid: '#ff4d4d', feed: '#5cd65c', arc: '#4da6ff', ref: '#777777', axis: '#d71920', zero: '#ffffff', tool: '#ffb84d',
    simText: '#f2f2f2', boxBg: '#1c1c1c', boxText: '#f2f2f2', measure: '#ffd24d', future: '#333333', sync: '#ffb84d',
  }),
  crtGreen: mk('Retro CRT zöld (foszfor)', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#020a02', uiPanel: '#061406', uiText: '#33ff33', uiAccent: '#1f9f1f', uiBorder: '#0f3f0f',
    codeBg: '#000800', codeText: '#33ff33', gutterBg: '#031003', gutterText: '#178f17', simLine: '#0f3a0f', selLine: '#0a240a',
    n: '#1fa01f', g0: '#aaffaa', g1: '#33ff33', g23: '#7dff7d', gref: '#178f17', g: '#66ff66', m: '#ccffcc', msync: '#000800', msyncBg: '#33ff33',
    t: '#ccffcc', s: '#7dff7d', f: '#7dff7d', ax: '#33ff33', p: '#7dff7d', var: '#99ff99', kw: '#ccffcc', op: '#33ff33', cmt: '#1a8f1a', num: '#33ff33', prog: '#ccffcc',
    simBg1: '#000500', simBg2: '#021202', rapid: '#1a8f1a', feed: '#33ff33', arc: '#7dff7d', ref: '#0f5f0f', axis: '#0f5f0f', zero: '#ccffcc', tool: '#ccffcc',
    simText: '#33ff33', boxBg: '#021202', boxText: '#33ff33', measure: '#ccffcc', future: '#0a2a0a', sync: '#ccffcc',
  }),
  crtAmber: mk('Retro CRT borostyán', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#0a0600', uiPanel: '#170e00', uiText: '#ffb000', uiAccent: '#b87a00', uiBorder: '#3d2800',
    codeBg: '#080500', codeText: '#ffb000', gutterBg: '#120b00', gutterText: '#9a6a00', simLine: '#3d2a00', selLine: '#241800',
    n: '#9a6a00', g0: '#ffe0a0', g1: '#ffb000', g23: '#ffcc55', gref: '#8a5f00', g: '#ffc533', m: '#fff0cc', msync: '#080500', msyncBg: '#ffb000',
    t: '#fff0cc', s: '#ffcc55', f: '#ffcc55', ax: '#ffb000', p: '#ffcc55', var: '#ffd680', kw: '#fff0cc', op: '#ffb000', cmt: '#8a5f00', num: '#ffb000', prog: '#fff0cc',
    simBg1: '#050300', simBg2: '#140c00', rapid: '#9a6a00', feed: '#ffb000', arc: '#ffcc55', ref: '#5f4100', axis: '#5f4100', zero: '#fff0cc', tool: '#fff0cc',
    simText: '#ffb000', boxBg: '#140c00', boxText: '#ffb000', measure: '#fff0cc', future: '#2a1c00', sync: '#fff0cc',
  }),
  cyberpunk: mk('Cyberpunk (neon)', 'token', MONO, {
    uiBg: '#0b0221', uiPanel: '#1a0638', uiText: '#f5f0ff', uiAccent: '#ff2a6d', uiBorder: '#3d1a6e',
    codeBg: '#0d0221', codeText: '#e8e3ff', gutterBg: '#140330', gutterText: '#7a5cb8', simLine: '#3a0a4a', selLine: '#26104a',
    n: '#7a5cb8', g0: '#ff2a6d', g1: '#05ffa1', g23: '#01cdfe', gref: '#7a5cb8', g: '#b967ff', m: '#fffb96', msync: '#0d0221', msyncBg: '#ff2a6d',
    t: '#ff71ce', s: '#fffb96', f: '#fffb96', ax: '#e8e3ff', p: '#fffb96', var: '#01cdfe', kw: '#ff71ce', op: '#e8e3ff', cmt: '#6b56a8', num: '#b967ff', prog: '#05ffa1',
    simBg1: '#05010f', simBg2: '#2a0845', rapid: '#ff2a6d', feed: '#05ffa1', arc: '#01cdfe', ref: '#6b56a8', axis: '#b967ff', zero: '#fffb96', tool: '#ff71ce',
    simText: '#f5f0ff', boxBg: '#1a0638', boxText: '#05ffa1', measure: '#fffb96', future: '#2d1259', sync: '#fffb96',
  }),
  tokyo: mk('Tokyo Night', 'token', MONO, {
    uiBg: '#16161e', uiPanel: '#1f2335', uiText: '#c0caf5', uiAccent: '#7aa2f7', uiBorder: '#292e42',
    codeBg: '#1a1b26', codeText: '#c0caf5', gutterBg: '#16161e', gutterText: '#3b4261', simLine: '#283457', selLine: '#292e42',
    n: '#565f89', g0: '#f7768e', g1: '#9ece6a', g23: '#7aa2f7', gref: '#565f89', g: '#bb9af7', m: '#ff9e64', msync: '#1a1b26', msyncBg: '#e0af68',
    t: '#e0af68', s: '#ff9e64', f: '#ff9e64', ax: '#c0caf5', p: '#ff9e64', var: '#7dcfff', kw: '#bb9af7', op: '#89ddff', cmt: '#565f89', num: '#ff9e64', prog: '#e0af68',
    simBg1: '#13131c', simBg2: '#1f2335', rapid: '#f7768e', feed: '#9ece6a', arc: '#7dcfff', ref: '#565f89', axis: '#3b4261', zero: '#c0caf5', tool: '#e0af68',
    simText: '#c0caf5', boxBg: '#24283b', boxText: '#c0caf5', measure: '#e0af68', future: '#292e42', sync: '#ff9e64',
  }),
  mocha: mk('Catppuccin Mocha (pasztell sötét)', 'token', MONO, {
    uiBg: '#181825', uiPanel: '#1e1e2e', uiText: '#cdd6f4', uiAccent: '#cba6f7', uiBorder: '#313244',
    codeBg: '#1e1e2e', codeText: '#cdd6f4', gutterBg: '#181825', gutterText: '#6c7086', simLine: '#45475a', selLine: '#313244',
    n: '#6c7086', g0: '#f38ba8', g1: '#a6e3a1', g23: '#89b4fa', gref: '#7f849c', g: '#cba6f7', m: '#fab387', msync: '#1e1e2e', msyncBg: '#f9e2af',
    t: '#f5c2e7', s: '#fab387', f: '#fab387', ax: '#cdd6f4', p: '#fab387', var: '#94e2d5', kw: '#cba6f7', op: '#89dceb', cmt: '#6c7086', num: '#fab387', prog: '#f9e2af',
    simBg1: '#11111b', simBg2: '#1e1e2e', rapid: '#f38ba8', feed: '#a6e3a1', arc: '#89b4fa', ref: '#6c7086', axis: '#45475a', zero: '#cdd6f4', tool: '#f5c2e7',
    simText: '#cdd6f4', boxBg: '#313244', boxText: '#cdd6f4', measure: '#f9e2af', future: '#313244', sync: '#fab387',
  }),
  latte: mk('Catppuccin Latte (pasztell világos)', 'token', MONO, {
    uiBg: '#e6e9ef', uiPanel: '#dce0e8', uiText: '#4c4f69', uiAccent: '#8839ef', uiBorder: '#bcc0cc',
    codeBg: '#eff1f5', codeText: '#4c4f69', gutterBg: '#e6e9ef', gutterText: '#8c8fa1', simLine: '#f2e3c2', selLine: '#dce0e8',
    n: '#8c8fa1', g0: '#d20f39', g1: '#40a02b', g23: '#1e66f5', gref: '#8c8fa1', g: '#8839ef', m: '#fe640b', msync: '#eff1f5', msyncBg: '#df8e1d',
    t: '#ea76cb', s: '#fe640b', f: '#fe640b', ax: '#4c4f69', p: '#fe640b', var: '#179299', kw: '#8839ef', op: '#04a5e5', cmt: '#9ca0b0', num: '#fe640b', prog: '#df8e1d',
    simBg1: '#eff1f5', simBg2: '#dce0e8', rapid: '#d20f39', feed: '#40a02b', arc: '#1e66f5', ref: '#9ca0b0', axis: '#7287fd', zero: '#4c4f69', tool: '#ea76cb',
    simText: '#4c4f69', boxBg: '#ffffff', boxText: '#4c4f69', measure: '#8839ef', future: '#c6cad6', sync: '#df8e1d',
  }),
  onedark: mk('One Dark', 'token', MONO, {
    uiBg: '#21252b', uiPanel: '#282c34', uiText: '#abb2bf', uiAccent: '#61afef', uiBorder: '#3e4451',
    codeBg: '#282c34', codeText: '#abb2bf', gutterBg: '#21252b', gutterText: '#5c6370', simLine: '#3e4451', selLine: '#2c313a',
    n: '#5c6370', g0: '#e06c75', g1: '#98c379', g23: '#61afef', gref: '#5c6370', g: '#c678dd', m: '#d19a66', msync: '#282c34', msyncBg: '#e5c07b',
    t: '#e5c07b', s: '#d19a66', f: '#d19a66', ax: '#abb2bf', p: '#d19a66', var: '#56b6c2', kw: '#c678dd', op: '#abb2bf', cmt: '#5c6370', num: '#d19a66', prog: '#e5c07b',
    simBg1: '#1b1e23', simBg2: '#282c34', rapid: '#e06c75', feed: '#98c379', arc: '#61afef', ref: '#5c6370', axis: '#4b5263', zero: '#abb2bf', tool: '#e5c07b',
    simText: '#abb2bf', boxBg: '#2c313a', boxText: '#abb2bf', measure: '#e5c07b', future: '#3e4451', sync: '#d19a66',
  }),
  github: mk('GitHub világos', 'token', '"Cascadia Mono", Consolas, monospace', {
    uiBg: '#f6f8fa', uiPanel: '#eaeef2', uiText: '#1f2328', uiAccent: '#0969da', uiBorder: '#d0d7de',
    codeBg: '#ffffff', codeText: '#1f2328', gutterBg: '#f6f8fa', gutterText: '#8c959f', simLine: '#fff8c5', selLine: '#ddf4ff',
    n: '#8c959f', g0: '#cf222e', g1: '#116329', g23: '#0550ae', gref: '#6e7781', g: '#8250df', m: '#953800', msync: '#ffffff', msyncBg: '#bc4c00',
    t: '#8250df', s: '#953800', f: '#953800', ax: '#1f2328', p: '#953800', var: '#0a3069', kw: '#cf222e', op: '#1f2328', cmt: '#6e7781', num: '#0550ae', prog: '#116329',
    simBg1: '#ffffff', simBg2: '#f6f8fa', rapid: '#cf222e', feed: '#1a7f37', arc: '#0969da', ref: '#8c959f', axis: '#8c959f', zero: '#1f2328', tool: '#8250df',
    simText: '#1f2328', boxBg: '#ffffff', boxText: '#1f2328', measure: '#bf8700', future: '#d8dee4', sync: '#bc4c00',
  }),
  blueprint: mk('Kék tervrajz', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#0d3b66', uiPanel: '#0f4a80', uiText: '#e8f1ff', uiAccent: '#ffffff', uiBorder: '#3d6fa3',
    codeBg: '#0b3157', codeText: '#e8f1ff', gutterBg: '#0d3b66', gutterText: '#86a9d1', simLine: '#1d5c99', selLine: '#164a7d',
    n: '#86a9d1', g0: '#ffb3b3', g1: '#ffffff', g23: '#b3e0ff', gref: '#86a9d1', g: '#e8f1ff', m: '#ffe08a', msync: '#0b3157', msyncBg: '#ffe08a',
    t: '#ffe08a', s: '#cfe6ff', f: '#cfe6ff', ax: '#e8f1ff', p: '#cfe6ff', var: '#b3e0ff', kw: '#ffffff', op: '#e8f1ff', cmt: '#86a9d1', num: '#e8f1ff', prog: '#ffe08a',
    simBg1: '#0b3157', simBg2: '#134f88', rapid: '#ffb3b3', feed: '#ffffff', arc: '#ffffff', ref: '#86a9d1', axis: '#86a9d1', zero: '#ffffff', tool: '#ffe08a',
    simText: '#e8f1ff', boxBg: '#0b3157', boxText: '#ffffff', measure: '#ffe08a', future: '#2d6aa3', sync: '#ffe08a',
  }),
});
THEMES.blueprint.simLineText = '#ffffff';
THEMES.crtGreen.simLineText = '#ccffcc';
THEMES.crtAmber.simLineText = '#fff0cc';

// ---- retró és hangulat témák ----
const SANS31 = '"Fixedsys Excelsior", Fixedsys, "Courier New", Courier, monospace';
Object.assign(THEMES, {
  win31: mk('Windows 3.1', 'token', SANS31, {
    uiBg: '#c0c0c0', uiPanel: '#c0c0c0', uiText: '#000000', uiAccent: '#000080', uiBorder: '#000000',
    codeBg: '#ffffff', codeText: '#000000', gutterBg: '#c0c0c0', gutterText: '#000000', simLine: '#000080', selLine: '#c0c0c0',
    n: '#808080', g0: '#800000', g1: '#008000', g23: '#000080', gref: '#808080', g: '#000000', m: '#800080', msync: '#ffffff', msyncBg: '#808000',
    t: '#008080', s: '#000000', f: '#000000', ax: '#000000', p: '#000000', var: '#008080', kw: '#000080', op: '#000000', cmt: '#808080', num: '#000000', prog: '#800000',
    simBg1: '#008080', simBg2: '#008080', rapid: '#ff0000', feed: '#ffff00', arc: '#00ffff', ref: '#c0c0c0', axis: '#ffffff', zero: '#ffffff', tool: '#ff00ff',
    simText: '#ffffff', boxBg: '#ffffff', boxText: '#000000', measure: '#ffff00', future: '#004040', sync: '#ffff00',
  }),
  amiga: mk('Amiga Workbench 1.3', 'token', '"Topaz", "Courier New", monospace', {
    uiBg: '#0055aa', uiPanel: '#0055aa', uiText: '#ffffff', uiAccent: '#ff8800', uiBorder: '#000022',
    codeBg: '#0055aa', codeText: '#ffffff', gutterBg: '#003f80', gutterText: '#aaccff', simLine: '#ff8800', selLine: '#1a6fc0',
    n: '#aaccff', g0: '#ff8800', g1: '#ffffff', g23: '#ffffff', gref: '#aaccff', g: '#ffffff', m: '#ff8800', msync: '#000022', msyncBg: '#ff8800',
    t: '#ffcc88', s: '#ffffff', f: '#ffffff', ax: '#ffffff', p: '#ffffff', var: '#ffcc88', kw: '#ff8800', op: '#ffffff', cmt: '#99bbee', num: '#ffffff', prog: '#ff8800',
    simBg1: '#0055aa', simBg2: '#0055aa', rapid: '#ff8800', feed: '#ffffff', arc: '#ffffff', ref: '#000022', axis: '#000022', zero: '#ffffff', tool: '#ff8800',
    simText: '#ffffff', boxBg: '#ffffff', boxText: '#0055aa', measure: '#ff8800', future: '#2a6db5', sync: '#ff8800',
  }),
  c64: mk('Commodore 64', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#7869c4', uiPanel: '#40318d', uiText: '#a5a5ff', uiAccent: '#a5a5ff', uiBorder: '#7869c4',
    codeBg: '#40318d', codeText: '#a5a5ff', gutterBg: '#352879', gutterText: '#7869c4', simLine: '#7869c4', selLine: '#4c3fa0',
    n: '#7869c4', g0: '#ff7777', g1: '#a5a5ff', g23: '#77ffff', gref: '#7869c4', g: '#ffffff', m: '#eeee77', msync: '#40318d', msyncBg: '#eeee77',
    t: '#ffb777', s: '#eeee77', f: '#eeee77', ax: '#a5a5ff', p: '#eeee77', var: '#77ffff', kw: '#ffffff', op: '#a5a5ff', cmt: '#7869c4', num: '#a5a5ff', prog: '#ffffff',
    simBg1: '#40318d', simBg2: '#40318d', rapid: '#ff7777', feed: '#aaff66', arc: '#77ffff', ref: '#7869c4', axis: '#7869c4', zero: '#ffffff', tool: '#eeee77',
    simText: '#a5a5ff', boxBg: '#352879', boxText: '#a5a5ff', measure: '#eeee77', future: '#5546a8', sync: '#eeee77',
  }),
  dos: mk('DOS / Norton Commander (kék-cián)', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#0000aa', uiPanel: '#00aaaa', uiText: '#ffffff', uiAccent: '#ffff55', uiBorder: '#55ffff',
    codeBg: '#0000aa', codeText: '#55ffff', gutterBg: '#000080', gutterText: '#aaaaaa', simLine: '#00aaaa', selLine: '#0000d0',
    n: '#aaaaaa', g0: '#ff5555', g1: '#55ff55', g23: '#ffffff', gref: '#aaaaaa', g: '#ffffff', m: '#ffff55', msync: '#000000', msyncBg: '#ffff55',
    t: '#ff55ff', s: '#ffff55', f: '#ffff55', ax: '#55ffff', p: '#ffff55', var: '#55ff55', kw: '#ffffff', op: '#55ffff', cmt: '#aaaaaa', num: '#55ffff', prog: '#ffff55',
    simBg1: '#000000', simBg2: '#000000', rapid: '#ff5555', feed: '#55ff55', arc: '#55ffff', ref: '#aaaaaa', axis: '#5555ff', zero: '#ffffff', tool: '#ffff55',
    simText: '#55ffff', boxBg: '#00aaaa', boxText: '#000000', measure: '#ffff55', future: '#222266', sync: '#ffff55',
  }),
  forest: mk('Erdő (zöld-barna, sötét)', 'token', MONO, {
    uiBg: '#1b2418', uiPanel: '#26331f', uiText: '#e4e8d4', uiAccent: '#8fbf4d', uiBorder: '#3d4f31',
    codeBg: '#1f2a1b', codeText: '#dfe5cc', gutterBg: '#1a2316', gutterText: '#7f8f6a', simLine: '#3b4a26', selLine: '#2d3b24',
    n: '#7f8f6a', g0: '#e07a5f', g1: '#a7c957', g23: '#6fb3b8', gref: '#8a8f7a', g: '#d4a373', m: '#e9c46a', msync: '#1f2a1b', msyncBg: '#e9c46a',
    t: '#f4a261', s: '#e9c46a', f: '#e9c46a', ax: '#dfe5cc', p: '#e9c46a', var: '#6fb3b8', kw: '#a7c957', op: '#dfe5cc', cmt: '#7f8f6a', num: '#d4a373', prog: '#e9c46a',
    simBg1: '#121a10', simBg2: '#2b3a22', rapid: '#e07a5f', feed: '#a7c957', arc: '#6fb3b8', ref: '#7f8f6a', axis: '#5f6f4a', zero: '#f2f5e6', tool: '#f4a261',
    simText: '#e4e8d4', boxBg: '#26331f', boxText: '#e4e8d4', measure: '#e9c46a', future: '#34432a', sync: '#f4a261',
  }),
  ocean: mk('Óceán (mélykék-türkiz)', 'token', MONO, {
    uiBg: '#06222e', uiPanel: '#0b3242', uiText: '#d6f1f5', uiAccent: '#2ec4b6', uiBorder: '#164a5e',
    codeBg: '#08293a', codeText: '#d6f1f5', gutterBg: '#062030', gutterText: '#5f8ea0', simLine: '#0f4f5f', selLine: '#0d3c50',
    n: '#5f8ea0', g0: '#ff6b6b', g1: '#2ec4b6', g23: '#7fdbff', gref: '#5f8ea0', g: '#b8b8ff', m: '#ffd166', msync: '#08293a', msyncBg: '#ffd166',
    t: '#ff9f80', s: '#ffd166', f: '#ffd166', ax: '#d6f1f5', p: '#ffd166', var: '#7fdbff', kw: '#2ec4b6', op: '#d6f1f5', cmt: '#5f8ea0', num: '#b8b8ff', prog: '#ffd166',
    simBg1: '#031a24', simBg2: '#0b3a4e', rapid: '#ff6b6b', feed: '#2ec4b6', arc: '#7fdbff', ref: '#5f8ea0', axis: '#2a6a80', zero: '#ffffff', tool: '#ffd166',
    simText: '#d6f1f5', boxBg: '#0b3242', boxText: '#d6f1f5', measure: '#ffd166', future: '#154a5c', sync: '#ff9f80',
  }),
  graphite: mk('Grafit (középszürke, narancs)', 'token', MONO, {
    uiBg: '#5a5f66', uiPanel: '#4a4f56', uiText: '#f2f2f2', uiAccent: '#ff8c1a', uiBorder: '#6e747c',
    codeBg: '#3c4046', codeText: '#ececec', gutterBg: '#4a4f56', gutterText: '#b5bac2', simLine: '#6a5638', selLine: '#4f555d',
    n: '#b5bac2', g0: '#ff7b72', g1: '#9be38a', g23: '#8cc8ff', gref: '#b5bac2', g: '#ffb366', m: '#ffd27f', msync: '#3c4046', msyncBg: '#ff8c1a',
    t: '#ffa3d1', s: '#ffd27f', f: '#ffd27f', ax: '#ececec', p: '#ffd27f', var: '#8ff0e0', kw: '#ff8c1a', op: '#ececec', cmt: '#a8adb5', num: '#ececec', prog: '#ff8c1a',
    simBg1: '#2f3237', simBg2: '#50555c', rapid: '#ff7b72', feed: '#9be38a', arc: '#8cc8ff', ref: '#b5bac2', axis: '#8a9098', zero: '#ffffff', tool: '#ff8c1a',
    simText: '#f2f2f2', boxBg: '#3c4046', boxText: '#f2f2f2', measure: '#ffd27f', future: '#5f646b', sync: '#ff8c1a',
  }),
  hcDark: mk('Nagy kontraszt sötét (fekete-sárga)', 'token', '"Courier New", Courier, monospace', {
    uiBg: '#000000', uiPanel: '#000000', uiText: '#ffffff', uiAccent: '#ffff00', uiBorder: '#ffffff',
    codeBg: '#000000', codeText: '#ffffff', gutterBg: '#000000', gutterText: '#ffff00', simLine: '#0000c0', selLine: '#303030',
    n: '#c0c0c0', g0: '#ff4040', g1: '#00ff00', g23: '#00ffff', gref: '#c0c0c0', g: '#ffffff', m: '#ffff00', msync: '#000000', msyncBg: '#ffff00',
    t: '#ff80ff', s: '#ffff00', f: '#ffff00', ax: '#ffffff', p: '#ffff00', var: '#00ffff', kw: '#ffff00', op: '#ffffff', cmt: '#c0c0c0', num: '#ffffff', prog: '#ffff00',
    simBg1: '#000000', simBg2: '#000000', rapid: '#ff4040', feed: '#00ff00', arc: '#00ffff', ref: '#c0c0c0', axis: '#ffffff', zero: '#ffffff', tool: '#ffff00',
    simText: '#ffffff', boxBg: '#000000', boxText: '#ffff00', measure: '#ff80ff', future: '#404040', sync: '#ffff00',
  }),
  sakura: mk('Sakura (rózsaszín, világos)', 'token', MONO, {
    uiBg: '#fdf0f3', uiPanel: '#f8dfe6', uiText: '#4a2a35', uiAccent: '#d6336c', uiBorder: '#e9bccb',
    codeBg: '#fffafb', codeText: '#4a2a35', gutterBg: '#f8e6eb', gutterText: '#b07f90', simLine: '#ffe1ea', selLine: '#f3d3dd',
    n: '#b07f90', g0: '#c2255c', g1: '#2b8a3e', g23: '#1c7ed6', gref: '#9a8a90', g: '#862e9c', m: '#d9480f', msync: '#ffffff', msyncBg: '#d6336c',
    t: '#ae3ec9', s: '#a35a00', f: '#a35a00', ax: '#4a2a35', p: '#a35a00', var: '#0c8599', kw: '#d6336c', op: '#4a2a35', cmt: '#b07f90', num: '#4a2a35', prog: '#c2255c',
    simBg1: '#fffafb', simBg2: '#fbe4ea', rapid: '#e03131', feed: '#2b8a3e', arc: '#1c7ed6', ref: '#b8a3ab', axis: '#d6336c', zero: '#4a2a35', tool: '#ae3ec9',
    simText: '#4a2a35', boxBg: '#ffffff', boxText: '#4a2a35', measure: '#d6336c', future: '#ecd2da', sync: '#d9480f',
  }),
  sand: mk('Homok (meleg világos)', 'token', MONO, {
    uiBg: '#efe4cf', uiPanel: '#e3d4b6', uiText: '#3d2f1d', uiAccent: '#b5651d', uiBorder: '#c9b58f',
    codeBg: '#faf3e3', codeText: '#3d2f1d', gutterBg: '#ebdec3', gutterText: '#9a8460', simLine: '#f6dfa8', selLine: '#ead9b8',
    n: '#9a8460', g0: '#b23a20', g1: '#4f7a28', g23: '#2c6e91', gref: '#9a8460', g: '#7a4a9a', m: '#b5651d', msync: '#ffffff', msyncBg: '#b5651d',
    t: '#9c3d6b', s: '#7a5200', f: '#7a5200', ax: '#3d2f1d', p: '#7a5200', var: '#2a7a72', kw: '#b5651d', op: '#3d2f1d', cmt: '#9a8460', num: '#3d2f1d', prog: '#b23a20',
    simBg1: '#fbf5e8', simBg2: '#e8d8b6', rapid: '#c0392b', feed: '#4f7a28', arc: '#2c6e91', ref: '#a8956f', axis: '#8a6d3b', zero: '#3d2f1d', tool: '#9c3d6b',
    simText: '#3d2f1d', boxBg: '#fffaf0', boxText: '#3d2f1d', measure: '#b5651d', future: '#dccba6', sync: '#b5651d',
  }),
  ice: mk('Jég (hideg világos)', 'token', MONO, {
    uiBg: '#eaf3f8', uiPanel: '#d6e7f1', uiText: '#18324a', uiAccent: '#0077b6', uiBorder: '#aecbdc',
    codeBg: '#f7fbfd', codeText: '#18324a', gutterBg: '#e2eef5', gutterText: '#7b97ab', simLine: '#d0ecff', selLine: '#dce9f2',
    n: '#7b97ab', g0: '#d62839', g1: '#2a9d8f', g23: '#0077b6', gref: '#8aa1b1', g: '#5e60ce', m: '#e76f51', msync: '#ffffff', msyncBg: '#0077b6',
    t: '#7209b7', s: '#8a5a00', f: '#8a5a00', ax: '#18324a', p: '#8a5a00', var: '#00838f', kw: '#0077b6', op: '#18324a', cmt: '#7b97ab', num: '#18324a', prog: '#d62839',
    simBg1: '#ffffff', simBg2: '#d8ecf7', rapid: '#d62839', feed: '#2a9d8f', arc: '#0077b6', ref: '#9fb4c3', axis: '#48cae4', zero: '#18324a', tool: '#7209b7',
    simText: '#18324a', boxBg: '#ffffff', boxText: '#18324a', measure: '#e76f51', future: '#c5dbe8', sync: '#e76f51',
  }),
  sunset: mk('Synthwave naplemente', 'token', MONO, {
    uiBg: '#241734', uiPanel: '#2e1f47', uiText: '#fdf0ff', uiAccent: '#ff7edb', uiBorder: '#4b2f6e',
    codeBg: '#262335', codeText: '#f4eeff', gutterBg: '#211a30', gutterText: '#8a74b0', simLine: '#4a2a5e', selLine: '#34294f',
    n: '#8a74b0', g0: '#fe4450', g1: '#72f1b8', g23: '#36f9f6', gref: '#8a74b0', g: '#ff7edb', m: '#fede5d', msync: '#262335', msyncBg: '#ff8b39',
    t: '#ff8b39', s: '#fede5d', f: '#fede5d', ax: '#f4eeff', p: '#fede5d', var: '#36f9f6', kw: '#ff7edb', op: '#f4eeff', cmt: '#848bbd', num: '#f97e72', prog: '#fede5d',
    simBg1: '#120b22', simBg2: '#5a1e55', rapid: '#fe4450', feed: '#72f1b8', arc: '#36f9f6', ref: '#8a74b0', axis: '#ff7edb', zero: '#fede5d', tool: '#ff8b39',
    simText: '#fdf0ff', boxBg: '#2e1f47', boxText: '#fdf0ff', measure: '#fede5d', future: '#3d2a5c', sync: '#ff8b39',
  }),
});
THEMES.winxp = mk('Windows XP (Luna kék)', 'token', 'Consolas, "Lucida Console", "Courier New", monospace', {
  uiBg: '#ece9d8', uiPanel: '#ece9d8', uiRaise: '#e3dfcb', uiText: '#000000', uiMuted: '#55534a', uiAccent: '#316ac5', uiBorder: '#7f9db9', stripBg: '#ffffff', stripDone: '#58d04f',
  codeBg: '#ffffff', codeText: '#000000', gutterBg: '#ece9d8', gutterText: '#808080', simLine: '#316ac5', selLine: '#c1d2ee',
  n: '#808080', g0: '#c00000', g1: '#007a00', g23: '#0000ff', gref: '#808080', g: '#00007f', m: '#800080', msync: '#ffffff', msyncBg: '#e07b00',
  t: '#007f7f', s: '#7f4f00', f: '#7f4f00', ax: '#000000', p: '#7f4f00', var: '#0000a0', kw: '#0000ff', op: '#000000', cmt: '#808080', num: '#000000', prog: '#c00000',
  simBg1: '#245edb', simBg2: '#245edb', rapid: '#ffa59e', feed: '#ffffff', arc: '#ffe600', ref: '#d8e4f8', axis: '#cfe0ff', zero: '#ffffff', tool: '#ff9a1f',
  simText: '#ffffff', boxBg: '#ffffe1', boxText: '#000000', measure: '#ffe600', future: '#7fa7e0', sync: '#ffb000',
});
THEMES.winxpezust = mk('Windows XP (Luna ezüst)', 'token', 'Consolas, "Lucida Console", "Courier New", monospace', {
  uiBg: '#e0dfe3', uiPanel: '#efeef3', uiRaise: '#dcdbe4', uiText: '#000000', uiMuted: '#4e4e5c', uiAccent: '#5a5e8c', uiBorder: '#a5acb2', stripBg: '#ffffff', stripDone: '#58d04f',
  codeBg: '#ffffff', codeText: '#000000', gutterBg: '#efeef3', gutterText: '#66667a', simLine: '#5a5e8c', selLine: '#d8d9e6',
  n: '#66667a', g0: '#c00000', g1: '#007a00', g23: '#0000ff', gref: '#66667a', g: '#00007f', m: '#800080', msync: '#ffffff', msyncBg: '#a85400',
  t: '#007070', s: '#7f4f00', f: '#7f4f00', ax: '#000000', p: '#7f4f00', var: '#0000a0', kw: '#0000ff', op: '#000000', cmt: '#66667a', num: '#000000', prog: '#c00000',
  simBg1: '#5b5d7c', simBg2: '#5b5d7c', simStock: '#a9abc4', simHolder: '#c6c7d8', rapid: '#ffb3ad', feed: '#ffffff', arc: '#ffe600', ref: '#dcdde8', axis: '#d4d5e4', zero: '#ffffff', tool: '#ffa940',
  simText: '#ffffff', boxBg: '#ffffe1', boxText: '#000000', measure: '#ffe600', future: '#9799b6', sync: '#ffb000',
});
THEMES.winklasszik = mk('Windows XP (klasszikus)', 'token', 'Consolas, "Lucida Console", "Courier New", monospace', {
  uiBg: '#d4d0c8', uiPanel: '#d4d0c8', uiRaise: '#d4d0c8', uiText: '#000000', uiMuted: '#4a4741', uiAccent: '#0a246a', uiBorder: '#808080', stripBg: '#ffffff', stripDone: '#9db4e0',
  codeBg: '#ffffff', codeText: '#000000', gutterBg: '#d4d0c8', gutterText: '#55524b', simLine: '#0a246a', selLine: '#d9e0ef',
  n: '#6b6b6b', g0: '#c00000', g1: '#007a00', g23: '#0000ff', gref: '#6b6b6b', g: '#00007f', m: '#800080', msync: '#ffffff', msyncBg: '#a85400',
  t: '#007070', s: '#7f4f00', f: '#7f4f00', ax: '#000000', p: '#7f4f00', var: '#0000a0', kw: '#0000ff', op: '#000000', cmt: '#6b6b6b', num: '#000000', prog: '#c00000',
  simBg1: '#3a6ea5', simBg2: '#3a6ea5', simStock: '#9db8d4', simHolder: '#d4d0c8', rapid: '#ffc4bf', feed: '#ffffff', arc: '#ffe600', ref: '#dbe6f2', axis: '#d3e1f0', zero: '#ffffff', tool: '#ffb75c',
  simText: '#ffffff', boxBg: '#ffffe1', boxText: '#000000', measure: '#ffe600', future: '#86a8cb', sync: '#ffc030',
});
// ui: a színvilág saját felületformát is hoz (app.css, [data-ui=xp]), xp: annak a változata
for (const [k, xp] of [['winxp', 'kek'], ['winxpezust', 'ezust'], ['winklasszik', 'klasszik']]) Object.assign(THEMES[k], { ui: 'xp', xp, simLineText: '#ffffff' });
THEMES.win31.simLineText = '#ffffff';
THEMES.amiga.simLineText = '#000022';
THEMES.dos.simLineText = '#000000';
THEMES.c64.simLineText = '#ffffff';
THEMES.hcDark.simLineText = '#ffffff';

// ---------- LemonNC saját színvilágok ----------
const UIMONO = '"JetBrains Mono", Consolas, "DejaVu Sans Mono", monospace';
THEMES.citrom = { name: 'Citrom', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#081226', uiPanel: '#0f2040', uiRaise: '#1a3058', uiText: '#eaf4ff', uiMuted: '#a5bbdd', uiAccent: '#ffd60a', uiBorder: '#26437a', stripBg: '#0b1830', stripDone: '#1f4f9c', codeBg: '#0b1830', codeText: '#eaf4ff', gutterBg: '#0b1830', gutterText: '#8ba3c9', simLine: '#1d4485', selLine: '#1a3058', n: '#8ba3c9', g0: '#ff9085', g1: '#8ff0ff', g23: '#c3a6ff', gref: '#8ba3c9', g: '#eaf4ff', m: '#cfdef5', msync: '#ffab5e', msyncBg: '#463228', t: '#ffd60a', s: '#cfdef5', f: '#cfdef5', ax: '#eaf4ff', p: '#cfdef5', var: '#7fe0c8', kw: '#ffb3d9', op: '#eaf4ff', cmt: '#d3c48e', num: '#eaf4ff', prog: '#ffd60a', err: '#ff9085', simBg1: '#0b1830', simBg2: '#0b1830', simStock: '#6f94cf', simRaw: '#c08a5a', simHolder: '#8ba3c9', rapid: '#ff9085', feed: '#8ff0ff', arc: '#c3a6ff', ref: '#8ba3c9', axis: '#a5bbdd', zero: '#eaf4ff', tool: '#ffd60a', simText: '#eaf4ff', boxBg: '#0f2040', boxText: '#eaf4ff', measure: '#ffd60a', future: '#8ba3c9', sync: '#ffab5e' } };
THEMES.acel = { name: 'Acél', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#12171b', uiPanel: '#20272d', uiRaise: '#2a333a', uiText: '#e6ebee', uiMuted: '#9fadb6', uiAccent: '#e6b955', uiBorder: '#35404a', stripBg: '#1a2025', stripDone: '#6b5a34', codeBg: '#1a2025', codeText: '#e6ebee', gutterBg: '#1a2025', gutterText: '#8c9aa4', simLine: '#4a4230', selLine: '#2a333a', n: '#8c9aa4', g0: '#f08a7a', g1: '#74c9a5', g23: '#7db6f2', gref: '#8c9aa4', g: '#e6ebee', m: '#d5dde2', msync: '#e6b955', msyncBg: '#4a4230', t: '#e6b955', s: '#d5dde2', f: '#d5dde2', ax: '#e6ebee', p: '#d5dde2', var: '#8fd3e0', kw: '#c9a6f0', op: '#e6ebee', cmt: '#d8b98a', num: '#e6ebee', prog: '#e6b955', err: '#f08a7a', simBg1: '#1a2025', simBg2: '#1a2025', simStock: '#8296a5', simHolder: '#8c9aa4', rapid: '#f08a7a', feed: '#74c9a5', arc: '#7db6f2', ref: '#8c9aa4', axis: '#9fadb6', zero: '#e6ebee', tool: '#e6b955', simText: '#e6ebee', boxBg: '#20272d', boxText: '#e6ebee', measure: '#e6b955', future: '#8c9aa4', sync: '#e6b955' } };
THEMES.ejkek = { name: 'Éjkék', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#0b1220', uiPanel: '#172135', uiRaise: '#1f2c45', uiText: '#e8eefb', uiMuted: '#9db0d1', uiAccent: '#6fb7ff', uiBorder: '#2a3a59', stripBg: '#101a2c', stripDone: '#2c5288', codeBg: '#101a2c', codeText: '#e8eefb', gutterBg: '#101a2c', gutterText: '#8b9ec2', simLine: '#23406a', selLine: '#1f2c45', n: '#8b9ec2', g0: '#ff9085', g1: '#6ed6b0', g23: '#c3a6ff', gref: '#8b9ec2', g: '#e8eefb', m: '#cfdcf5', msync: '#6fb7ff', msyncBg: '#23406a', t: '#6fb7ff', s: '#cfdcf5', f: '#cfdcf5', ax: '#e8eefb', p: '#cfdcf5', var: '#7fe0ea', kw: '#ffb3d9', op: '#e8eefb', cmt: '#d9c08c', num: '#e8eefb', prog: '#6fb7ff', err: '#ff9085', simBg1: '#101a2c', simBg2: '#101a2c', simStock: '#7f98c0', simHolder: '#8b9ec2', rapid: '#ff9085', feed: '#6ed6b0', arc: '#c3a6ff', ref: '#8b9ec2', axis: '#9db0d1', zero: '#e8eefb', tool: '#6fb7ff', simText: '#e8eefb', boxBg: '#172135', boxText: '#e8eefb', measure: '#6fb7ff', future: '#8b9ec2', sync: '#6fb7ff' } };
THEMES.palakek = { name: 'Palakék', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#1b212d', uiPanel: '#242e3c', uiRaise: '#2d394a', uiText: '#eef4fa', uiMuted: '#a9bacd', uiAccent: '#5a9ade', uiBorder: '#3a485b', stripBg: '#1f2632', stripDone: '#2f5884', codeBg: '#212735', codeText: '#eef4fa', gutterBg: '#212735', gutterText: '#8c9db3', simLine: '#2c4a6d', selLine: '#2d394a', n: '#8c9db3', g0: '#ff7f7a', g1: '#86dc68', g23: '#a29bff', gref: '#8c9db3', g: '#eef4fa', m: '#d3deea', msync: '#ffb95e', msyncBg: '#4a3f33', t: '#e08ad8', s: '#d3deea', f: '#d3deea', ax: '#eef4fa', p: '#d3deea', var: '#6fd3e3', kw: '#e08ad8', op: '#eef4fa', cmt: '#a3b58c', num: '#eef4fa', prog: '#7db4ee', err: '#ff7f7a', simBg1: '#212735', simBg2: '#212735', simStock: '#7f93ad', simRaw: '#c08a5a', simHolder: '#8c9db3', rapid: '#ff7f7a', feed: '#86dc68', arc: '#a29bff', ref: '#8c9db3', axis: '#a9bacd', zero: '#eef4fa', tool: '#e08ad8', simText: '#eef4fa', boxBg: '#242e3c', boxText: '#eef4fa', measure: '#ffd166', future: '#8c9db3', sync: '#ffb95e' } };
THEMES.muhely = { name: 'Műhely', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#0e1512', uiPanel: '#1b2621', uiRaise: '#24332c', uiText: '#e7f0eb', uiMuted: '#9fb5aa', uiAccent: '#f29b5c', uiBorder: '#2f4239', stripBg: '#141d19', stripDone: '#744a2b', codeBg: '#141d19', codeText: '#e7f0eb', gutterBg: '#141d19', gutterText: '#8ba397', simLine: '#4c3524', selLine: '#24332c', n: '#8ba397', g0: '#ff8d86', g1: '#7bd68f', g23: '#86c5ee', gref: '#8ba397', g: '#e7f0eb', m: '#d5e2da', msync: '#f29b5c', msyncBg: '#4c3524', t: '#f29b5c', s: '#d5e2da', f: '#d5e2da', ax: '#e7f0eb', p: '#d5e2da', var: '#8adcd2', kw: '#d6b0ef', op: '#e7f0eb', cmt: '#d3c08e', num: '#e7f0eb', prog: '#f29b5c', err: '#ff8d86', simBg1: '#141d19', simBg2: '#141d19', simStock: '#88a094', simHolder: '#8ba397', rapid: '#ff8d86', feed: '#7bd68f', arc: '#86c5ee', ref: '#8ba397', axis: '#9fb5aa', zero: '#e7f0eb', tool: '#f29b5c', simText: '#e7f0eb', boxBg: '#1b2621', boxText: '#e7f0eb', measure: '#f29b5c', future: '#8ba397', sync: '#f29b5c' } };
THEMES.rez = { name: 'Réz', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#17110e', uiPanel: '#271d18', uiRaise: '#352821', uiText: '#f3e9e2', uiMuted: '#bfa99b', uiAccent: '#e08a57', uiBorder: '#46362d', stripBg: '#1e1613', stripDone: '#74432a', codeBg: '#1e1613', codeText: '#f3e9e2', gutterBg: '#1e1613', gutterText: '#a8917f', simLine: '#4d3022', selLine: '#352821', n: '#a8917f', g0: '#ff8f8f', g1: '#8fd19a', g23: '#8fbdf0', gref: '#a8917f', g: '#f3e9e2', m: '#e6d8cd', msync: '#e08a57', msyncBg: '#4d3022', t: '#e08a57', s: '#e6d8cd', f: '#e6d8cd', ax: '#f3e9e2', p: '#e6d8cd', var: '#86d6d0', kw: '#e0a8dc', op: '#f3e9e2', cmt: '#cdb98f', num: '#f3e9e2', prog: '#e08a57', err: '#ff8f8f', simBg1: '#1e1613', simBg2: '#1e1613', simStock: '#a08a7c', simHolder: '#a8917f', rapid: '#ff8f8f', feed: '#8fd19a', arc: '#8fbdf0', ref: '#a8917f', axis: '#bfa99b', zero: '#f3e9e2', tool: '#e08a57', simText: '#f3e9e2', boxBg: '#271d18', boxText: '#f3e9e2', measure: '#e08a57', future: '#a8917f', sync: '#e08a57' } };
THEMES.ibolya = { name: 'Ibolya', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#14111f', uiPanel: '#221d33', uiRaise: '#2e2745', uiText: '#ece8f8', uiMuted: '#aea4cc', uiAccent: '#b79bff', uiBorder: '#3e355b', stripBg: '#1a1629', stripDone: '#553f8f', codeBg: '#1a1629', codeText: '#ece8f8', gutterBg: '#1a1629', gutterText: '#988db8', simLine: '#3b2f63', selLine: '#2e2745', n: '#988db8', g0: '#ff8fa0', g1: '#7fd8b4', g23: '#7fc4ff', gref: '#988db8', g: '#ece8f8', m: '#dcd5ee', msync: '#b79bff', msyncBg: '#3b2f63', t: '#b79bff', s: '#dcd5ee', f: '#dcd5ee', ax: '#ece8f8', p: '#dcd5ee', var: '#7fe3e6', kw: '#ffb0e0', op: '#ece8f8', cmt: '#dcc08f', num: '#ece8f8', prog: '#b79bff', err: '#ff8fa0', simBg1: '#1a1629', simBg2: '#1a1629', simStock: '#8f86ad', simHolder: '#988db8', rapid: '#ff8fa0', feed: '#7fd8b4', arc: '#7fc4ff', ref: '#988db8', axis: '#aea4cc', zero: '#ece8f8', tool: '#b79bff', simText: '#ece8f8', boxBg: '#221d33', boxText: '#ece8f8', measure: '#b79bff', future: '#988db8', sync: '#b79bff' } };
THEMES.grafitfeher = { name: 'Grafit', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#161616', uiPanel: '#242424', uiRaise: '#303030', uiText: '#f2f2f2', uiMuted: '#b0b0b0', uiAccent: '#f2f2f2', uiBorder: '#404040', stripBg: '#1c1c1c', stripDone: '#5a5a5a', codeBg: '#1c1c1c', codeText: '#f2f2f2', gutterBg: '#1c1c1c', gutterText: '#9a9a9a', simLine: '#454545', selLine: '#303030', n: '#9a9a9a', g0: '#ff8a80', g1: '#8bd8a0', g23: '#8ec5ff', gref: '#9a9a9a', g: '#f2f2f2', m: '#dcdcdc', msync: '#f2f2f2', msyncBg: '#454545', t: '#f2f2f2', s: '#dcdcdc', f: '#dcdcdc', ax: '#f2f2f2', p: '#dcdcdc', var: '#8fdbe0', kw: '#d9b3f5', op: '#f2f2f2', cmt: '#c9b98f', num: '#f2f2f2', prog: '#f2f2f2', err: '#ff8a80', simBg1: '#1c1c1c', simBg2: '#1c1c1c', simStock: '#8f8f8f', simHolder: '#9a9a9a', rapid: '#ff8a80', feed: '#8bd8a0', arc: '#8ec5ff', ref: '#9a9a9a', axis: '#b0b0b0', zero: '#f2f2f2', tool: '#f2f2f2', simText: '#f2f2f2', boxBg: '#242424', boxText: '#f2f2f2', measure: '#f2f2f2', future: '#9a9a9a', sync: '#f2f2f2' } };
THEMES.vilagos = { name: 'Világos', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#cfd6dc', uiPanel: '#f4f6f7', uiRaise: '#e2e8ec', uiText: '#1c252b', uiMuted: '#4f5e69', uiAccent: '#8f5a00', uiBorder: '#c3ccd3', stripBg: '#ffffff', stripDone: '#f0cf8d', codeBg: '#ffffff', codeText: '#1c252b', gutterBg: '#ffffff', gutterText: '#5d6c77', simLine: '#fbe7bd', selLine: '#e2e8ec', n: '#5d6c77', g0: '#c2362a', g1: '#0b7a50', g23: '#1f62b5', gref: '#5d6c77', g: '#1c252b', m: '#33424c', msync: '#8f5a00', msyncBg: '#fbe7bd', t: '#8f5a00', s: '#33424c', f: '#33424c', ax: '#1c252b', p: '#33424c', var: '#00707f', kw: '#7a3ea8', op: '#1c252b', cmt: '#7d5a1e', num: '#1c252b', prog: '#8f5a00', err: '#c2362a', simBg1: '#ffffff', simBg2: '#ffffff', simStock: '#9fb0bb', simHolder: '#5d6c77', rapid: '#c2362a', feed: '#0b7a50', arc: '#1f62b5', ref: '#5d6c77', axis: '#4f5e69', zero: '#1c252b', tool: '#8f5a00', simText: '#1c252b', boxBg: '#ffffff', boxText: '#1c252b', measure: '#8f5a00', future: '#5d6c77', sync: '#8f5a00' } };
THEMES.homok = { name: 'Homok', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#d9d0c1', uiPanel: '#f7f3ea', uiRaise: '#ebe4d6', uiText: '#2b2620', uiMuted: '#665c4e', uiAccent: '#0f6b78', uiBorder: '#cfc5b3', stripBg: '#fffdf8', stripDone: '#a9d3d8', codeBg: '#fffdf8', codeText: '#2b2620', gutterBg: '#fffdf8', gutterText: '#7a6f60', simLine: '#d5eaec', selLine: '#ebe4d6', n: '#7a6f60', g0: '#b83a2e', g1: '#2f7a3c', g23: '#2d5fb0', gref: '#7a6f60', g: '#2b2620', m: '#4a4238', msync: '#0f6b78', msyncBg: '#d5eaec', t: '#0f6b78', s: '#4a4238', f: '#4a4238', ax: '#2b2620', p: '#4a4238', var: '#006e7a', kw: '#8a3c8f', op: '#2b2620', cmt: '#8a6420', num: '#2b2620', prog: '#0f6b78', err: '#b83a2e', simBg1: '#fffdf8', simBg2: '#fffdf8', simStock: '#b3a78f', simHolder: '#7a6f60', rapid: '#b83a2e', feed: '#2f7a3c', arc: '#2d5fb0', ref: '#7a6f60', axis: '#665c4e', zero: '#2b2620', tool: '#0f6b78', simText: '#2b2620', boxBg: '#fffdf8', boxText: '#2b2620', measure: '#0f6b78', future: '#7a6f60', sync: '#0f6b78' } };
THEMES.ejfel = { name: 'Éjfél', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#050c1e', uiPanel: '#101e3b', uiRaise: '#1c2d58', uiText: '#eaf0ff', uiMuted: '#a9b8e2', uiAccent: '#6e8cff', uiBorder: '#2a3e79', stripBg: '#0a142b', stripDone: '#2a3e79', codeBg: '#0a142b', codeText: '#eaf0ff', gutterBg: '#0a142b', gutterText: '#8b9bc9', simLine: '#2a3e79', selLine: '#1c2d58', n: '#8b9bc9', g0: '#ff929c', g1: '#74dcb0', g23: '#8fd0ff', gref: '#8b9bc9', g: '#eaf0ff', m: '#cfdaf8', msync: '#ffcf7a', msyncBg: '#3a3350', t: '#94abff', s: '#cfdaf8', f: '#cfdaf8', ax: '#eaf0ff', p: '#cfdaf8', var: '#7fe0ec', kw: '#e0b0ff', op: '#eaf0ff', cmt: '#d9c79a', num: '#eaf0ff', prog: '#94abff', err: '#ff929c', simBg1: '#0a142b', simBg2: '#101e3b', simStock: '#7f92c8', simRaw: '#c08a5a', simHolder: '#8b9bc9', rapid: '#ff929c', feed: '#74dcb0', arc: '#8fd0ff', ref: '#8b9bc9', axis: '#a9b8e2', zero: '#ffffff', tool: '#ffcf7a', simText: '#eaf0ff', boxBg: '#101e3b', boxText: '#eaf0ff', measure: '#ffcf7a', future: '#8b9bc9', finish: '#ffc400', sync: '#ffcf7a' } };
THEMES.azur = { name: 'Azúr', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#08102e', uiPanel: '#1a2b6b', uiRaise: '#263b88', uiText: '#f2f5ff', uiMuted: '#b9c5f2', uiAccent: '#8ba2f7', uiBorder: '#3a50a4', stripBg: '#0e1a48', stripDone: '#0d58c6', codeBg: '#0e1a48', codeText: '#f2f5ff', gutterBg: '#0e1a48', gutterText: '#97a6dd', simLine: '#0d58c6', selLine: '#263b88', n: '#97a6dd', g0: '#ff929c', g1: '#74dcb0', g23: '#8fd0ff', gref: '#97a6dd', g: '#f2f5ff', m: '#d6dffb', msync: '#ffcf7a', msyncBg: '#4a3d55', t: '#a5b7ff', s: '#d6dffb', f: '#d6dffb', ax: '#f2f5ff', p: '#d6dffb', var: '#7fe0ec', kw: '#e0b0ff', op: '#f2f5ff', cmt: '#d9c79a', num: '#f2f5ff', prog: '#a5b7ff', err: '#ff929c', simBg1: '#0e1a48', simBg2: '#1a2b6b', simStock: '#8b9ddb', simRaw: '#c08a5a', simHolder: '#97a6dd', rapid: '#ff929c', feed: '#74dcb0', arc: '#8fd0ff', ref: '#97a6dd', axis: '#b9c5f2', zero: '#ffffff', tool: '#ffcf7a', simText: '#f2f5ff', boxBg: '#1a2b6b', boxText: '#f2f5ff', measure: '#ffcf7a', future: '#97a6dd', finish: '#ffc400', sync: '#ffcf7a' } };
THEMES.azur.simLineText = '#ffffff';
// az asztali környezetek hangulatához (STYLES)
THEMES.gnomesotet = { name: 'GNOME sötét', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#222226', uiPanel: '#2e2e32', uiRaise: '#3e3e43', uiText: '#ffffff', uiMuted: '#b5b5ba', uiAccent: '#62a0ea', uiBorder: '#3a3a3f', stripBg: '#1d1d20', stripDone: '#2c4f7c', codeBg: '#1d1d20', codeText: '#ffffff', gutterBg: '#1d1d20', gutterText: '#96969d', simLine: '#2b3f5a', selLine: '#3e3e43', n: '#96969d', g0: '#ff938c', g1: '#8ff0a4', g23: '#99c1f1', gref: '#96969d', g: '#ffffff', m: '#deddda', msync: '#62a0ea', msyncBg: '#2b3f5a', t: '#62a0ea', s: '#deddda', f: '#deddda', ax: '#ffffff', p: '#deddda', var: '#93ddc2', kw: '#dc8add', op: '#ffffff', cmt: '#cdab8f', num: '#ffffff', prog: '#62a0ea', err: '#ff938c', simBg1: '#1d1d20', simBg2: '#1d1d20', simStock: '#8d939c', simHolder: '#96969d', rapid: '#ff938c', feed: '#8ff0a4', arc: '#99c1f1', ref: '#96969d', axis: '#b5b5ba', zero: '#ffffff', tool: '#62a0ea', simText: '#ffffff', boxBg: '#36363a', boxText: '#ffffff', measure: '#62a0ea', future: '#96969d', sync: '#62a0ea' } };
THEMES.gnomevilagos = { name: 'GNOME világos', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#ebebed', uiPanel: '#fafafb', uiRaise: '#e4e4e7', uiText: '#2b2b30', uiMuted: '#5e5e66', uiAccent: '#1c71d8', uiBorder: '#d5d5d9', stripBg: '#ffffff', stripDone: '#bcd6f5', codeBg: '#ffffff', codeText: '#2b2b30', gutterBg: '#ffffff', gutterText: '#6c6c75', simLine: '#dceafb', selLine: '#e4e4e7', n: '#6c6c75', g0: '#c01c28', g1: '#1f7a43', g23: '#1a5fb4', gref: '#6c6c75', g: '#2b2b30', m: '#3d3846', msync: '#1c71d8', msyncBg: '#dceafb', t: '#1c71d8', s: '#3d3846', f: '#3d3846', ax: '#2b2b30', p: '#3d3846', var: '#0f7285', kw: '#813d9c', op: '#2b2b30', cmt: '#865e3c', num: '#2b2b30', prog: '#1c71d8', err: '#c01c28', simBg1: '#ffffff', simBg2: '#ffffff', simStock: '#b3b9c2', simHolder: '#6c6c75', rapid: '#c01c28', feed: '#1f7a43', arc: '#1a5fb4', ref: '#6c6c75', axis: '#5e5e66', zero: '#2b2b30', tool: '#1c71d8', simText: '#2b2b30', boxBg: '#ffffff', boxText: '#2b2b30', measure: '#1c71d8', future: '#6c6c75', sync: '#1c71d8' } };
THEMES.breezesotet = { name: 'Breeze sötét', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#202326', uiPanel: '#292c30', uiRaise: '#31363b', uiText: '#fcfcfc', uiMuted: '#b0b5b9', uiAccent: '#3daee9', uiBorder: '#4c5157', stripBg: '#141618', stripDone: '#1f5876', codeBg: '#141618', codeText: '#fcfcfc', gutterBg: '#141618', gutterText: '#8f989f', simLine: '#23475b', selLine: '#31363b', n: '#8f989f', g0: '#f67b6e', g1: '#3fd08f', g23: '#8cc8f5', gref: '#8f989f', g: '#fcfcfc', m: '#dfe3e6', msync: '#3daee9', msyncBg: '#23475b', t: '#3daee9', s: '#dfe3e6', f: '#dfe3e6', ax: '#fcfcfc', p: '#dfe3e6', var: '#5fd6c4', kw: '#c59be0', op: '#fcfcfc', cmt: '#e0b06a', num: '#fcfcfc', prog: '#3daee9', err: '#f67b6e', simBg1: '#141618', simBg2: '#141618', simStock: '#87929b', simHolder: '#8f989f', rapid: '#f67b6e', feed: '#3fd08f', arc: '#8cc8f5', ref: '#8f989f', axis: '#b0b5b9', zero: '#fcfcfc', tool: '#3daee9', simText: '#fcfcfc', boxBg: '#2a2e32', boxText: '#fcfcfc', measure: '#3daee9', future: '#8f989f', sync: '#3daee9' } };
THEMES.breezevilagos = { name: 'Breeze világos', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#eff0f1', uiPanel: '#fcfcfc', uiRaise: '#eceeef', uiText: '#232629', uiMuted: '#5d646a', uiAccent: '#1b7fb5', uiBorder: '#bcc0c3', stripBg: '#ffffff', stripDone: '#aad8ef', codeBg: '#ffffff', codeText: '#232629', gutterBg: '#ffffff', gutterText: '#697178', simLine: '#d5edf9', selLine: '#eceeef', n: '#697178', g0: '#c0392b', g1: '#1b7a4b', g23: '#2566b0', gref: '#697178', g: '#232629', m: '#363b40', msync: '#1b7fb5', msyncBg: '#d5edf9', t: '#1b7fb5', s: '#363b40', f: '#363b40', ax: '#232629', p: '#363b40', var: '#0f7568', kw: '#7a3f9e', op: '#232629', cmt: '#8c5a12', num: '#232629', prog: '#1b7fb5', err: '#c0392b', simBg1: '#ffffff', simBg2: '#ffffff', simStock: '#aab5bd', simHolder: '#697178', rapid: '#c0392b', feed: '#1b7a4b', arc: '#2566b0', ref: '#697178', axis: '#5d646a', zero: '#232629', tool: '#1b7fb5', simText: '#232629', boxBg: '#ffffff', boxText: '#232629', measure: '#1b7fb5', future: '#697178', sync: '#1b7fb5' } };
THEMES.win11sotet = { name: 'Windows 11 sötét', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#202020', uiPanel: '#2b2b2b', uiRaise: '#383838', uiText: '#ffffff', uiMuted: '#c0c0c0', uiAccent: '#4cc2ff', uiBorder: '#3d3d3d', stripBg: '#1c1c1c', stripDone: '#20536e', codeBg: '#1c1c1c', codeText: '#ffffff', gutterBg: '#1c1c1c', gutterText: '#9b9b9b', simLine: '#263f4d', selLine: '#383838', n: '#9b9b9b', g0: '#ff99a4', g1: '#6ccb5f', g23: '#9ccbff', gref: '#9b9b9b', g: '#ffffff', m: '#e4e4e4', msync: '#4cc2ff', msyncBg: '#263f4d', t: '#4cc2ff', s: '#e4e4e4', f: '#e4e4e4', ax: '#ffffff', p: '#e4e4e4', var: '#7fdfe0', kw: '#d6a8f0', op: '#ffffff', cmt: '#fce100', num: '#ffffff', prog: '#4cc2ff', err: '#ff99a4', simBg1: '#1c1c1c', simBg2: '#1c1c1c', simStock: '#8b939a', simHolder: '#9b9b9b', rapid: '#ff99a4', feed: '#6ccb5f', arc: '#9ccbff', ref: '#9b9b9b', axis: '#c0c0c0', zero: '#ffffff', tool: '#4cc2ff', simText: '#ffffff', boxBg: '#2c2c2c', boxText: '#ffffff', measure: '#4cc2ff', future: '#9b9b9b', sync: '#4cc2ff' } };
THEMES.win11vilagos = { name: 'Windows 11 világos', lineMode: 'motion', font: UIMONO, colors: { ...base, uiBg: '#ebeef3', uiPanel: '#fbfbfb', uiRaise: '#eff0f2', uiText: '#1b1b1b', uiMuted: '#5c5c5c', uiAccent: '#005fb8', uiBorder: '#dcdde0', stripBg: '#ffffff', stripDone: '#b5d5ef', codeBg: '#ffffff', codeText: '#1b1b1b', gutterBg: '#ffffff', gutterText: '#6b6b6b', simLine: '#dcebf8', selLine: '#eff0f2', n: '#6b6b6b', g0: '#c42b1c', g1: '#0f7b0f', g23: '#0a5cad', gref: '#6b6b6b', g: '#1b1b1b', m: '#333333', msync: '#005fb8', msyncBg: '#dcebf8', t: '#005fb8', s: '#333333', f: '#333333', ax: '#1b1b1b', p: '#333333', var: '#00707a', kw: '#7f3aa0', op: '#1b1b1b', cmt: '#7a5a00', num: '#1b1b1b', prog: '#005fb8', err: '#c42b1c', simBg1: '#ffffff', simBg2: '#ffffff', simStock: '#b0b8bf', simHolder: '#6b6b6b', rapid: '#c42b1c', feed: '#0f7b0f', arc: '#0a5cad', ref: '#6b6b6b', axis: '#5c5c5c', zero: '#1b1b1b', tool: '#005fb8', simText: '#1b1b1b', boxBg: '#ffffff', boxText: '#1b1b1b', measure: '#005fb8', future: '#6b6b6b', sync: '#005fb8' } };

// csoportok a témaválasztóhoz
THEMES.winklasszikdark = { ...mk('Windows XP (klasszikus sötét)', 'token', 'Consolas, "Lucida Console", "Courier New", monospace', { ...THEMES.acel.colors,
  uiBg: '#3d3b37', uiPanel: '#3d3b37', uiRaise: '#4a4843', uiText: '#f1eee7', uiMuted: '#bcb7ac', uiAccent: '#9db9f0', uiBorder: '#6d6a63', stripBg: '#24221f', stripDone: '#3f5f9e',
  codeBg: '#211f1d', codeText: '#ece8df', gutterBg: '#3d3b37', gutterText: '#aaa59a', simLine: '#33507f', selLine: '#2f2c29',
  simBg1: '#1b3550', simBg2: '#1b3550', simStock: '#5d7d9c', simHolder: '#a9a59b', rapid: '#ff9d94', feed: '#ffffff', arc: '#ffe34d', ref: '#c3d2e2', axis: '#a9bdd2', zero: '#ffffff', tool: '#ffb75c',
  simText: '#ffffff', boxBg: '#ffffe1', boxText: '#000000', measure: '#ffe34d', future: '#6483a3', sync: '#ffc030',
}), ui: 'xp', xp: 'klasszik', simLineText: '#ffffff' };
export const THEME_GROUPS = [
  ['Asztali környezetek', ['gnomesotet', 'gnomevilagos', 'breezesotet', 'breezevilagos', 'win11sotet', 'win11vilagos']],
  ['LemonNC', ['citrom', 'acel', 'palakek', 'ejkek', 'ejfel', 'azur', 'muhely', 'rez', 'ibolya', 'grafitfeher', 'vilagos', 'homok']],
  ['Világos', ['alap', 'npp', 'solarLight', 'latte', 'github', 'paper', 'sand', 'ice', 'sakura', 'contrast']],
  ['Sötét', ['dark', 'vscode', 'onedark', 'monokai', 'dracula', 'nord', 'tokyo', 'mocha', 'solarDark', 'gruvbox', 'forest', 'ocean', 'graphite', 'hcDark']],
  ['Gépvezérlő hangulat', ['fanuc', 'mazatrol', 'sinumerik', 'heidenhain', 'okuma', 'haas', 'edgecam']],
  ['Retró', ['win31', 'winklasszik', 'winklasszikdark', 'winxp', 'winxpezust', 'amiga', 'c64', 'dos', 'crtGreen', 'crtAmber']],
  ['Különleges', ['cyberpunk', 'sunset', 'blueprint', 'night']],
];

// az EdgeCAM témában a futó sor sötétkék, szöveg fehér
THEMES.edgecam.simLineText = '#ffffff';

// a felület stílusai: kulcs, név, sötét és világos színvilág
export const STYLES = [['chipline', 'LemonNC', 'citrom', 'vilagos'], ['xp', 'Windows klasszikus', 'winklasszikdark', 'winklasszik'], ['gnome', 'GNOME-os', 'gnomesotet', 'gnomevilagos'], ['kde', 'KDE-s', 'breezesotet', 'breezevilagos'], ['win11', 'Windows 11-es', 'win11sotet', 'win11vilagos']];
export const sysDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
export const themeFor = (style, dark) => (STYLES.find(x => x[0] === style) || STYLES[0])[dark ? 2 : 3];
// régebbi beállítás átvétele: a 0.47.0 a klasszikus Windowst tette alapértelmezetté, ez visszaáll az eredeti kinézetre (utána már a választás számít)
export function styleUpgrade(out, s) {
  if (s.look === undefined) { if (s.sys && s.uiStyle === 'xp') { out.uiStyle = 'chipline'; out.theme = 'citrom'; } if (s.sys === undefined || s.uiStyle === 'xp') out.sys = false; }
  // 0.75.0 (LemonNC): aki az addigi alapszínnel, átszínezés nélkül használta, az új alapszínt kapja; más választás marad
  if (!(s.look >= 3) && out.theme === 'acel' && out.uiStyle === 'chipline' && !Object.keys(s.colors || {}).length) out.theme = 'citrom';
  out.look = 3; return out;
}
export function defaultSettings() {
  return {
    version: 1,
    look: 3,
    theme: 'citrom',
    sys: false,              // a stílus sötét vagy világos színvilága a rendszer beállítását követi
    uiStyle: 'chipline',     // a felület formája: chipline, xp, gnome, kde, win11
    userThemes: {},          // saját, elmentett színvilágok: kulcs -> { name, lineMode, font, colors }
    colors: {},              // egyedi felülírások
    lineMode: null,          // null = a téma szerint ('motion' | 'token')
    font: null,
    fontSize: 14,
    machine: 'Vízszintes eszterga',
    machines: [
      defaultMachine('Vízszintes eszterga', 'L', 'h'),
      defaultMachine('Két revolveres eszterga', 'dual'),
      defaultMillMachine('Maró Fanuc', 'fanuc'),
      defaultMillMachine('Maró EIA', 'mazak'),
      defaultMillTurnMachine('Esztergamaró'),
      defaultMillTurnMachine('Függőleges esztergamaró', 'v'),
    ],
    millAdded: true, mtAdded: true, mtvAdded: true, hLatheAdded: true, plainLathe: true, dualUp: true,
    view: { layout: 'common', dualCode: 'below', showFuture: true, showComp: true, showFinish: false, showLabels: true, showSync: true, showPath: true, dock: 'block', dockOpen: true, size: {}, hideSim: false, hideCode: false, linkZoom: false, codeTab: 'L', millFrame: 'part', millPreset: 'iso' },
    sim: { speed: 2, optStop: false },
    recent: [],
  };
}

// Marógép (5 tengely, A/C asztal)
export function defaultMillMachine(id, control = 'fanuc') {
  const mz = control === 'mazak';
  return {
    id, name: id, type: 'mill', control, sides: 'L',
    rapid: 30000, rapidRot: 10000, toolChange: 4,
    ref1: { x: 0, y: 0, z: 0, a: 0, c: 0 }, ref2: { x: 0, y: 0, z: 0, a: 0, c: 0 },
    toolLenBase: mz ? 60000 : 11000, toolDiaBase: mz ? 61000 : 13000, curToolVar: mz ? 3020 : 0,
    kin: { pivotY: 0, pivotZ: 0, aSign: 1, cSign: 1 },
    macrosL: {}, macrosR: {}, macroNames: {}, tools: [], macroProfiles: {},
  };
}

// Esztergamaró központ: X Y Z, B (marófej döntés), C (főorsó); X átmérőben
// orient: 'h' = vízszintes (Z vízszintes, fő- és ellenorsó, alsó revolver), 'v' = függőleges (Z felfelé, forgóasztal)
export function defaultMillTurnMachine(id, orient = 'h') {
  const v = orient === 'v';
  return {
    ...defaultMillMachine(id, 'mazak'), kinType: 'millturn',
    rapid: 30000, rapidRot: 20000, toolChange: 3,
    ref1: { x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 }, ref2: { x: 0, y: 0, z: 0, a: 0, b: 0, c: 0 },
    mt: {
      xDiam: true, millOn: '200, 300', millOff: '202, 302', spMain: 901, spSub: 902, b0: 'z', bSign: 1, cSign: 1,
      subWcs: '', subLen: 0, arcFlip: false, maxS: 0, wSub: true, syncMin: 950, syncMax: 999,
      home: v ? { x: 800, y: 0, z: 500 } : { x: 500, y: 0, z: 400 }, home2: { x: 400, y: 0, z: 600 }, orient,
      stockD: 0, stockL: 0, stockZ: 0, ver: 2,
    },
  };
}

// orient: 'v' = függőleges kép (X oldalra, Z felfelé – két revolveres gép), 'h' = vízszintes (Z jobbra, X felfelé – egy revolver)
export function defaultMachine(id, sides = 'dual', orient = 'v') {
  return {
    id, name: id, type: 'lathe', sides, orient,     // sides: 'dual' | 'L' | 'R'
    singleShow: 'R',         // egyoldalas gépnél melyik oldalon jelenjen meg
    refL: null, refR: null,  // {x (átmérő), z}
    rapid: 20000, toolChange: 2,
    syncMin: 500, syncMax: 599,
    arcFlipL: false, arcFlipR: false,
    macrosL: {}, macrosR: {},  // makró kezdőértékek oldalanként: { '100': 12.5 }
  };
}

const rgb = h => { const m = /^#([0-9a-f]{6})$/i.exec(h || ''); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : [128, 128, 128]; };
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
export function resolveTheme(settings) {
  if (settings.theme === 'cimco') settings.theme = 'alap';
  const th = THEMES[settings.theme] || (settings.userThemes || {})[settings.theme] || THEMES.citrom;
  const c = { ...th.colors, ...(settings.colors || {}) };
  // a régebbi témákban nem szereplő színek a többiből következnek
  const colors = {
    uiRaise: mix(c.uiPanel, c.uiText, 0.07), uiMuted: mix(c.uiText, c.uiPanel, 0.32), stripBg: mix(c.uiPanel, c.uiBg, 0.7), stripDone: mix(c.uiPanel, c.uiAccent, 0.38),
    simStock: mix(c.simBg1, '#8fa3b0', 0.6), simHolder: '#8d9aa3', ...c,
  };
  return {
    colors,
    lineMode: settings.lineMode || th.lineMode,
    font: settings.font || th.font,
    fontSize: settings.fontSize || 14,
    simLineText: th.simLineText || null,
    ui: th.ui || null, xp: th.xp || null, balloon: th.ui === 'xp',
  };
}

export function applyThemeCss(settings) {
  if (settings.sys) settings.theme = themeFor(settings.uiStyle, sysDark());
  const t = resolveTheme(settings);
  const r = document.documentElement.style;
  for (const [k, v] of Object.entries(t.colors)) r.setProperty('--c-' + k, v);
  r.setProperty('--code-font', t.font);
  r.setProperty('--code-size', t.fontSize + 'px');
  // a felület mérete (%), pl. telefonon kisebb
  const ui = Math.min(150, Math.max(60, parseInt(settings.uiScale, 10) || 100));
  document.documentElement.style.zoom = ui === 100 ? '' : String(ui / 100);
  r.setProperty('--simline-text', t.simLineText || 'inherit');
  // a kiemelő színen olvasható betűszín (sárga kiemelésen fekete)
  const hex = (t.colors.uiAccent || '#1565c0').replace('#', '');
  if (hex.length === 6) {
    const [R, G, B] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    r.setProperty('--on-accent', (0.299 * R + 0.587 * G + 0.114 * B) > 0.55 ? '#000' : '#fff');
  }
  document.body.dataset.lineMode = t.lineMode;
  document.body.dataset.theme = settings.theme;
  document.body.dataset.ui = t.ui || (settings.uiStyle !== 'xp' && settings.uiStyle) || 'chipline'; if (t.xp) document.body.dataset.xp = t.xp; else delete document.body.dataset.xp;
  { const [R, G, B] = rgb(t.colors.uiBg); const lt = 0.299 * R + 0.587 * G + 0.114 * B > 128; document.documentElement.style.colorScheme = lt ? 'light' : 'dark'; document.body.toggleAttribute('data-dk', !lt); }
  return t;
}
