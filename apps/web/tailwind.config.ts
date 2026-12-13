import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        felt: {
          900: '#08281d',
          800: '#0b3527',
          700: '#104633',
          600: '#16593f',
        },
        gold: {
          400: '#e3b872',
          500: '#d3a052',
        },
        card: {
          face: '#fdfaf3',
          back: '#7f1d1d',
        },
        ink: {
          900: '#0f172a',
          600: '#475569',
          300: '#cbd5e1',
        },
      },
      fontFamily: {
        sans: ['Cairo', 'Tajawal', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        card: '0 10px 24px -12px rgba(0,0,0,0.55)',
        table: 'inset 0 0 80px rgba(0,0,0,0.45)',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { boxShadow: '0 0 0 0 rgba(227,184,114,0.7)' },
          '70%': { boxShadow: '0 0 0 12px rgba(227,184,114,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(227,184,114,0)' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 1.6s cubic-bezier(0.4,0,0.6,1) infinite',
      },
    },
  },
  plugins: [],
};
export default config;
