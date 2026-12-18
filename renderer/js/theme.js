/* ============================================================
   theme.js — Light / Dark tokens (mirror of design/lib_theme.ps1)
   ============================================================ */
(function () {
  const THEMES = {
    light: {
      name: 'light', dark: false,
      canvas: '#F7F5EF', surface: '#FFFFFF', surface2: '#F1F0EA', border: '#E6E4DB',
      text: '#1B1B19', text2: '#8A8A83', text3: '#A9A9A2',
      accent: '#2F6BFF', accentSoft: '#E7EEFF', accentHover: '#2558D6',
      orange: '#EF9876', green: '#86D1AA', pink: '#F0A6BC',
      connector: '#C4C4BE',
      gridc: '#5F6E6B', gridAlpha: 38 / 255, gridStep: 32,
      shadow: true, mapBlock: '#D9D8CF',
      palette: ['#2E2D2A', '#EF9876', '#F3D07E', '#A4DBBE', '#A4C8F7'],
      wheelCols: ['#FF7A7A', '#FFAE5C', '#FFD95A', '#66D98A', '#5AA9FF', '#B58CFF'],
      custom: '#EF9876',
      hlBg: '#FBE6A3', hlText: '#1B1B19'
    },
    dark: {
      name: 'dark', dark: true,
      canvas: '#17181C', surface: '#1E2027', surface2: '#262933', border: '#2C2F3A',
      text: '#E8EAF0', text2: '#8E95A6', text3: '#6B7284',
      accent: '#7C97FF', accentSoft: '#27305A', accentHover: '#8CA4FF',
      orange: '#F08A54', green: '#3ECF7F', pink: '#F07BB0',
      connector: '#3B3F4C',
      gridc: '#8FA0C0', gridAlpha: 26 / 255, gridStep: 32,
      shadow: false, mapBlock: '#2E323D',
      palette: ['#E8EAF0', '#F08A54', '#F2C14E', '#3ECF7F', '#7C97FF'],
      wheelCols: ['#FF7A7A', '#FFAE5C', '#FFD95A', '#66D98A', '#5AA9FF', '#B58CFF'],
      custom: '#F08A54',
      hlBg: '#4C3F1B', hlText: '#FFF2C4'
    }
  };

  // pastel sticky fills (stay the same in both themes, like the mockups)
  const STICKY = [
    { key: 'pink', name: 'pink', fill: '#F0A6BC', ink: '#8A3355' },
    { key: 'yellow', name: 'yellow', fill: '#F2D27A', ink: '#7A5B1E' },
    { key: 'mint', name: 'mint', fill: '#A4DBBE', ink: '#2C6B45' },
    { key: 'blue', name: 'blue', fill: '#C9D8FF', ink: '#2B4A9E' }
  ];
  const STICKY_HL = { hlBg: '#FBE6A3', hlText: '#1B1B19' };

  const Theme = {
    tokens: THEMES,
    sticky: STICKY,
    stickyHL: STICKY_HL,
    name: 'light',
    T: THEMES.light,
    apply(name) {
      if (!THEMES[name]) { name = 'light'; }
      Theme.name = name;
      Theme.T = THEMES[name];
      document.documentElement.setAttribute('data-theme', name);
    },
    toggle() {
      Theme.apply(Theme.name === 'light' ? 'dark' : 'light');
      return Theme.name;
    },
    stickyByFill(fill) {
      const f = String(fill || '').toUpperCase();
      for (const s of STICKY) { if (s.fill.toUpperCase() === f) { return s; } }
      return STICKY[0];
    }
  };

  window.Theme = Theme;
})();
