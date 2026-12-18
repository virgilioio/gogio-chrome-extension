import type { Config } from 'tailwindcss'

// Gio ATS's tokens, the ones the side panel needs. Same names as the ATS so
// a component moved between the two reads the same.
export default {
  content: ['./sidepanel.html', './src/**/*.{ts,tsx}'],
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      colors: {
        'virgilio-cream': '#FFFCF9',
        'virgilio-purple': '#6F3FF5',
        'virgilio-text': '#0F1222',
        'virgilio-muted': '#5A6072',
        'virgilio-border': '#E7E8EE',
        'virgilio-success': '#12B886',
        'virgilio-error': '#FA5252',
        /** Tags in the chat (a job tagged with @): the ATS's blue. */
        'virgilio-blue': '#2563EB',
        noir: '#0D0D09',
        lilac: '#D7C5FB',
        danger: '#C2372B',
      },
      fontFamily: {
        poppins: ['Poppins', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        inter: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(13,13,9,.03)',
        pop: '0 0 0 1px rgba(13,13,9,.06), 0 10px 28px -8px rgba(13,13,9,.18)',
        menu: '0 0 0 1px rgba(13,13,9,.07), 0 3px 6px rgba(13,13,9,.06), 0 9px 24px rgba(13,13,9,.14)',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
      },
      transitionDuration: { press: '160ms', hover: '150ms', 'dialog-in': '220ms' },
    },
  },
  plugins: [],
} satisfies Config
