import { useId } from 'react';

// The four answer gems. Each has its own colour AND its own cut, so they can be told apart
// without relying on colour (and in "gems only" phone mode). Built on the study guide's GemIcon.
//   0 amethyst (hexagon cut), 1 aquamarine (emerald cut), 2 topaz (pear cut), 3 rose quartz (oval cut)
// tones: hi = catches the light, mid, base, deep = in shadow.
export const GEMS = [
  { id: 'amethyst', name: 'Amethyst', tones: { hi: '#e6ccff', mid: '#ad6bf5', base: '#7b39c6', deep: '#3f1b72' } },
  { id: 'aquamarine', name: 'Aquamarine', tones: { hi: '#c4f8ff', mid: '#48d3e6', base: '#0f8fa8', deep: '#06485e' } },
  { id: 'topaz', name: 'Topaz', tones: { hi: '#ffe9a8', mid: '#ffb432', base: '#e07b00', deep: '#6e3700' } },
  { id: 'rose', name: 'Rose quartz', tones: { hi: '#ffd3e3', mid: '#f27aa8', base: '#c93a72', deep: '#6e1540' } },
];
export const GEM_NAMES = GEMS.map((g) => g.name);

// Facets as [points, tone]. viewBox is 24 by 24.
const CUTS = {
  amethyst: {
    outline: '12,2 21,7 21,17 12,22 3,17 3,7',
    facets: [
      ['3,7 12,2 12,12', 'mid'],
      ['12,2 21,7 12,12', 'hi'],
      ['21,7 21,17 12,12', 'base'],
      ['21,17 12,22 12,12', 'deep'],
      ['12,22 3,17 12,12', 'base'],
      ['3,17 3,7 12,12', 'mid'],
      ['12,7.5 16,9.75 16,14.25 12,16.5 8,14.25 8,9.75', 'mid'],
    ],
  },
  aquamarine: {
    outline: '7,2 17,2 22,7 22,17 17,22 7,22 2,17 2,7',
    facets: [
      ['7,2 17,2 15,7 9,7', 'hi'],
      ['17,2 22,7 17,9 15,7', 'mid'],
      ['22,7 22,17 17,15 17,9', 'base'],
      ['22,17 17,22 15,17 17,15', 'deep'],
      ['17,22 7,22 9,17 15,17', 'deep'],
      ['7,22 2,17 7,15 9,17', 'base'],
      ['2,17 2,7 7,9 7,15', 'mid'],
      ['2,7 7,2 9,7 7,9', 'hi'],
      ['9,7 15,7 17,9 17,15 15,17 9,17 7,15 7,9', 'mid'],
    ],
  },
  topaz: {
    outline: '12,2 17,8 20,13.5 18.5,19 14.5,22 9.5,22 5.5,19 4,13.5 7,8',
    facets: [
      ['12,2 17,8 12,14', 'hi'],
      ['17,8 20,13.5 12,14', 'mid'],
      ['20,13.5 18.5,19 12,14', 'base'],
      ['18.5,19 14.5,22 12,14', 'deep'],
      ['14.5,22 9.5,22 12,14', 'deep'],
      ['9.5,22 5.5,19 12,14', 'base'],
      ['5.5,19 4,13.5 12,14', 'mid'],
      ['4,13.5 7,8 12,14', 'mid'],
      ['7,8 12,2 12,14', 'hi'],
      ['12,8.5 14.6,12 13.4,16.4 10.6,16.4 9.4,12', 'hi'],
    ],
  },
};

export function Gem({ i, size = 28, className = '' }) {
  const id = useId();
  const g = GEMS[i];
  if (!g) return null;
  const t = g.tones;
  const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: 'false', className: `gem-icon ${className}`.trim() };

  if (g.id === 'rose') {
    // Oval cut: radiating facets clipped to an ellipse, with a table in the middle.
    const clip = `gc-${id.replace(/:/g, '')}`;
    return (
      <svg {...common}>
        <defs>
          <clipPath id={clip}>
            <ellipse cx="12" cy="12" rx="8.4" ry="10.5" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <polygon points="12,12 0,-2 12,-2" fill={t.hi} />
          <polygon points="12,12 12,-2 24,-2 24,6" fill={t.mid} />
          <polygon points="12,12 24,6 24,18" fill={t.base} />
          <polygon points="12,12 24,18 24,26 12,26" fill={t.deep} />
          <polygon points="12,12 12,26 0,26 0,18" fill={t.base} />
          <polygon points="12,12 0,18 0,6" fill={t.mid} />
          <polygon points="12,12 0,6 0,-2" fill={t.hi} />
        </g>
        <ellipse cx="12" cy="12" rx="4" ry="5.2" fill={t.mid} stroke={t.hi} strokeWidth="0.7" />
        <ellipse cx="12" cy="12" rx="8.4" ry="10.5" fill="none" stroke={t.deep} strokeWidth="0.8" />
      </svg>
    );
  }
  const cut = CUTS[g.id];
  return (
    <svg {...common}>
      {cut.facets.map(([pts, tone], k) => (
        <polygon key={k} points={pts} fill={t[tone]} stroke={t.deep} strokeWidth="0.35" strokeLinejoin="round" />
      ))}
      <polygon points={cut.outline} fill="none" stroke={t.deep} strokeWidth="0.8" strokeLinejoin="round" />
    </svg>
  );
}
