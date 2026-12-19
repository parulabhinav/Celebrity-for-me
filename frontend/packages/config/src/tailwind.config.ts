import type { Config } from 'tailwindcss';

const outfitStack = ['var(--font-outfit)', 'Outfit', 'sans-serif'];
const jakartaStack = ['var(--font-jakarta)', 'Plus Jakarta Sans', 'sans-serif'];

export const goldenHourTailwindPreset: Partial<Config> = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Golden Hour Luminescence DESIGN.md color tokens
        surface: '#faf8fe',
        'surface-dim': '#dad9df',
        'surface-bright': '#faf8fe',
        'surface-container-lowest': '#ffffff',
        'surface-container-low': '#f4f3f8',
        'surface-container': '#efedf3',
        'surface-container-high': '#e9e7ed',
        'surface-container-highest': '#e3e2e7',
        'on-surface': '#1a1b1f',
        'on-surface-variant': '#404945',
        'inverse-surface': '#2f3034',
        'inverse-on-surface': '#f1f0f5',
        outline: '#707975',
        'outline-variant': '#bfc9c4',
        'surface-tint': '#2c6859',
        primary: '#003a2e',
        'on-primary': '#ffffff',
        'primary-container': '#0f5244',
        'on-primary-container': '#87c4b2',
        'inverse-primary': '#95d3c0',
        secondary: '#7d5800',
        'on-secondary': '#ffffff',
        'secondary-container': '#fec65d',
        'on-secondary-container': '#755100',
        tertiary: '#552317',
        'on-tertiary': '#ffffff',
        'tertiary-container': '#70392c',
        'on-tertiary-container': '#f2a492',
        error: '#ba1a1a',
        'on-error': '#ffffff',
        'error-container': '#ffdad6',
        'on-error-container': '#93000a',
        'primary-fixed': '#b1efdc',
        'primary-fixed-dim': '#95d3c0',
        'on-primary-fixed': '#002019',
        'on-primary-fixed-variant': '#0c5042',
        'secondary-fixed': '#ffdea9',
        'secondary-fixed-dim': '#f5bd56',
        'on-secondary-fixed': '#271900',
        'on-secondary-fixed-variant': '#5f4100',
        'tertiary-fixed': '#ffdad2',
        'tertiary-fixed-dim': '#ffb4a3',
        'on-tertiary-fixed': '#380d05',
        'on-tertiary-fixed-variant': '#6e372a',
        background: '#faf8fe',
        'on-background': '#1a1b1f',
        'surface-variant': '#e3e2e7',
        'canvas-base': '#FBF8F5',
        'gold-amber': '#C99632',
        'rose-gold': '#D48B7A',
      },
      fontFamily: {
        'display-hero': outfitStack,
        'display-hero-mobile': outfitStack,
        'headline-lg': outfitStack,
        'headline-lg-mobile': outfitStack,
        'headline-md': outfitStack,
        'headline-sm': outfitStack,
        'label-caps': outfitStack,
        'body-lg': jakartaStack,
        'body-md': jakartaStack,
        'body-sm': jakartaStack,
        'label-lg': jakartaStack,
        'label-md': jakartaStack,
        sans: jakartaStack,
        display: outfitStack,
      },
      fontSize: {
        'display-hero': [
          '3.5rem',
          { lineHeight: '1.1', letterSpacing: '-0.025em', fontWeight: '600' },
        ],
        'display-hero-mobile': [
          '2.25rem',
          { lineHeight: '1.15', letterSpacing: '-0.02em', fontWeight: '600' },
        ],
        'headline-lg': [
          '2.5rem',
          { lineHeight: '1.2', letterSpacing: '-0.02em', fontWeight: '500' },
        ],
        'headline-lg-mobile': [
          '1.75rem',
          { lineHeight: '1.25', letterSpacing: '-0.015em', fontWeight: '500' },
        ],
        'headline-md': [
          '1.75rem',
          { lineHeight: '1.3', letterSpacing: '-0.015em', fontWeight: '500' },
        ],
        'headline-sm': [
          '1.25rem',
          { lineHeight: '1.35', letterSpacing: '-0.01em', fontWeight: '600' },
        ],
        'body-lg': [
          '1.125rem',
          { lineHeight: '1.6', letterSpacing: '-0.005em', fontWeight: '400' },
        ],
        'body-md': [
          '0.9375rem',
          { lineHeight: '1.55', letterSpacing: '0em', fontWeight: '400' },
        ],
        'body-sm': [
          '0.8125rem',
          { lineHeight: '1.5', letterSpacing: '0.005em', fontWeight: '400' },
        ],
        'label-lg': [
          '0.9375rem',
          { lineHeight: '1.2', letterSpacing: '0.01em', fontWeight: '600' },
        ],
        'label-md': [
          '0.8125rem',
          { lineHeight: '1.2', letterSpacing: '0.02em', fontWeight: '600' },
        ],
        'label-caps': [
          '0.6875rem',
          { lineHeight: '1.1', letterSpacing: '0.08em', fontWeight: '700' },
        ],
      },
      borderRadius: {
        sm: '0.25rem',
        DEFAULT: '0.5rem',
        md: '0.75rem',
        lg: '1rem',
        xl: '1.5rem',
        full: '9999px',
      },
      spacing: {
        gutter: '1.5rem',
        'gutter-desktop': '2rem',
        margin: '1.25rem',
        'margin-tablet': '2.5rem',
        'margin-desktop': '4rem',
        'space-xs': '0.25rem',
        'space-sm': '0.5rem',
        'space-md': '1rem',
        'space-lg': '1.5rem',
        'space-xl': '2.5rem',
        'space-2xl': '4rem',
      },
    },
  },
  plugins: [],
};

export function createAppTailwindConfig(appRootRelativePaths: string[]): Config {
  return {
    darkMode: 'class',
    presets: [goldenHourTailwindPreset],
    content: [
      ...appRootRelativePaths,
      '../../packages/ui/src/**/*.{js,ts,jsx,tsx,mdx}',
      '../../packages/api/src/**/*.{js,ts,jsx,tsx,mdx}',
    ],
  };
}

export default goldenHourTailwindPreset;
