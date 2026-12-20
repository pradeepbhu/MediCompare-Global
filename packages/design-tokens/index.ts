export const colors = {
  ink: '#19383e',
  muted: '#52696d',
  teal: '#126b63',
  tealDark: '#08564f',
  tealLight: '#e4f1ed',
  cream: '#f7f6f1',
  surface: '#ffffff',
  border: '#dbe5e1',
  gold: '#a26124',
  error: '#9e3131',
} as const;

export const tokens = {
  colors,
  font: { body: 'Arial, Helvetica, sans-serif', display: 'Georgia, Times New Roman, serif' },
  spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 },
  radius: { sm: 8, md: 14, lg: 24, full: 999 },
} as const;
