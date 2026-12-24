import { X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

import type { Mood } from '../../learn/lines';

export interface BubbleAction {
  label: string;
  run: () => void;
}

export interface Bubble {
  text: string;
  actions?: BubbleAction[];
}

/*
 * Alpha: a small round "mochi" buddy with big shiny eyes, rosy cheeks and an
 * α-shaped curl on top.  Everything is drawn here (no images), so it stays
 * crisp at any size and every mood can change the face.
 */

const INK = '#3b2350';
const BLUSH = '#ff8cc6';

function Eye({ cx, cy, rx = 6.6, ry = 8.2 }: { cx: number; cy: number; rx?: number; ry?: number }) {
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={INK} />
      <ellipse cx={cx} cy={cy + ry * 0.45} rx={rx * 0.7} ry={ry * 0.35} fill="#6d4a8f" opacity="0.55" />
      <circle cx={cx + rx * 0.32} cy={cy - ry * 0.38} r={rx * 0.42} fill="#fff" />
      <circle cx={cx - rx * 0.38} cy={cy + ry * 0.3} r={rx * 0.17} fill="#fff" opacity="0.9" />
    </g>
  );
}

function Eyes({ mood }: { mood: Mood }) {
  const arc = { stroke: INK, strokeWidth: 3.4, strokeLinecap: 'round' as const, fill: 'none' };
  switch (mood) {
    case 'happy':
    case 'proud':
      // ^ ^ smiling eyes
      return (
        <g {...arc}>
          <path d="M39 66 Q45.5 58 52 66" />
          <path d="M68 66 Q74.5 58 81 66" />
        </g>
      );
    case 'excited':
      // sparkly star eyes
      return (
        <g>
          <Eye cx={45.5} cy={64} rx={7.4} ry={9} />
          <Eye cx={74.5} cy={64} rx={7.4} ry={9} />
          <path d="M45.5 58.5 l1.6 3.6 3.6 1.6 -3.6 1.6 -1.6 3.6 -1.6 -3.6 -3.6 -1.6 3.6 -1.6z" fill="#ffe27a" />
          <path d="M74.5 58.5 l1.6 3.6 3.6 1.6 -3.6 1.6 -1.6 3.6 -1.6 -3.6 -3.6 -1.6 3.6 -1.6z" fill="#ffe27a" />
        </g>
      );
    case 'sleepy':
      return (
        <g {...arc} strokeWidth={3}>
          <path d="M39 65 Q45.5 69.5 52 65" />
          <path d="M68 65 Q74.5 69.5 81 65" />
        </g>
      );
    case 'thinking':
      // looking up and to the side
      return (
        <g className="alpha-eyes">
          <g transform="translate(2.2 -2.4)">
            <Eye cx={45.5} cy={64} />
            <Eye cx={74.5} cy={64} />
          </g>
        </g>
      );
    case 'confused':
      return (
        <g className="alpha-eyes">
          <Eye cx={45.5} cy={64} rx={7.2} ry={8.8} />
          <Eye cx={74.5} cy={65} rx={5.2} ry={6.4} />
          <path d="M67 53.5 Q74 50.5 81 54" stroke={INK} strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>
      );
    case 'worried':
      return (
        <g>
          <path d="M38.5 54.5 Q45 52 51 55.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" fill="none" transform="rotate(-10 45 54)" />
          <path d="M69 55.5 Q75 52 81.5 54.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" fill="none" transform="rotate(10 75 54)" />
          <g className="alpha-eyes">
            <Eye cx={45.5} cy={65} rx={6} ry={7.4} />
            <Eye cx={74.5} cy={65} rx={6} ry={7.4} />
          </g>
        </g>
      );
    case 'sad':
      return (
        <g>
          <path d="M38.5 55.5 Q45 54 51.5 51.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M68.5 51.5 Q75 54 81.5 55.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <g className="alpha-eyes">
            <Eye cx={45.5} cy={65.5} rx={6.2} ry={6.8} />
            <Eye cx={74.5} cy={65.5} rx={6.2} ry={6.8} />
          </g>
          <path className="alpha-tear" d="M39.5 72 q-2.6 4 0 5.8 q2.6 -1.8 0 -5.8z" fill="#8fd3ff" />
        </g>
      );
    default:
      return (
        <g className="alpha-eyes">
          <Eye cx={45.5} cy={64} />
          <Eye cx={74.5} cy={64} />
        </g>
      );
  }
}

function Mouth({ mood }: { mood: Mood }) {
  const line = { stroke: INK, strokeWidth: 2.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  switch (mood) {
    case 'happy':
    case 'excited':
      return (
        <g>
          <path d="M53 75 Q60 86 67 75 Z" fill="#7a2f5c" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M56 80.5 Q60 84.5 64 80.5 Q60 78.6 56 80.5Z" fill="#ff7fae" />
        </g>
      );
    case 'proud':
      return <path d="M54 76 Q60 81 67 75" {...line} />;
    case 'talking':
      return <ellipse className="alpha-talk" cx="60" cy="78" rx="4.2" ry="3.4" fill="#7a2f5c" />;
    case 'thinking':
      return <path d="M56 78 Q60.5 76.5 65 78" {...line} />;
    case 'confused':
      return <path d="M54 78 Q57 75.5 60 78 Q63 80.5 66 78" {...line} />;
    case 'worried':
      return <path d="M55 79 Q60 75.5 65 79" {...line} />;
    case 'sad':
      return <path d="M55 80 Q60 75 65 80" {...line} />;
    case 'sleepy':
      return <ellipse cx="60" cy="78.5" rx="2.6" ry="2.2" fill="#7a2f5c" />;
    case 'watching':
      return <ellipse cx="60" cy="77.5" rx="2.4" ry="2.1" fill="#7a2f5c" />;
    default:
      // tiny cat-like smile
      return <path d="M54.5 75.5 Q57.3 78.8 60 75.8 Q62.7 78.8 65.5 75.5" {...line} />;
  }
}

interface AlphaProps {
  mood: Mood;
  /** Where the eyes look, each axis -1..1. */
  look?: { x: number; y: number };
  size?: number;
  bubble?: Bubble | null;
  onCloseBubble?: () => void;
  onClick?: () => void;
  /** Bubble side: 'left' when Alpha sits at the right edge. */
  bubbleSide?: 'left' | 'right';
}

/** Alpha, CodeBook's learning buddy. */
export function Alpha({ mood, look = { x: 0, y: 0 }, size = 84, bubble, onCloseBubble, onClick, bubbleSide = 'left' }: AlphaProps) {
  const followsPointer = mood !== 'thinking' && mood !== 'sleepy' && mood !== 'happy' && mood !== 'proud';
  const lookX = followsPointer ? Math.max(-1, Math.min(1, look.x)) * 3 : 0;
  const lookY = followsPointer ? Math.max(-1, Math.min(1, look.y)) * 2.2 : 0;
  const glow = mood === 'happy' || mood === 'excited' || mood === 'proud';
  const waving = mood === 'excited' || mood === 'happy';

  return (
    <div className="alpha-wrap" style={{ width: size }}>
      {bubble ? (
        <div className={`alpha-bubble alpha-bubble-${bubbleSide}`} role="status" aria-live="polite">
          {onCloseBubble ? (
            <button type="button" className="alpha-bubble-close" aria-label="Close" onClick={onCloseBubble}>
              <X className="h-3 w-3" />
            </button>
          ) : null}
          <div className="alpha-bubble-text">
            <ReactMarkdown>{bubble.text}</ReactMarkdown>
          </div>
          {bubble.actions?.length ? (
            <div className="alpha-bubble-actions">
              {bubble.actions.map((action) => (
                <button key={action.label} type="button" onClick={action.run}>
                  {action.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <button type="button" className={`alpha alpha-${mood}`} onClick={onClick} aria-label="Alpha, your learning buddy. Click to chat." title="Chat with Alpha">
        <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
          <defs>
            <radialGradient id="alpha-body" cx="38%" cy="30%" r="78%">
              <stop offset="0%" stopColor="#fff6fb" />
              <stop offset="45%" stopColor="#ffd9ee" />
              <stop offset="100%" stopColor="#d7b8ff" />
            </radialGradient>
            <radialGradient id="alpha-belly" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </radialGradient>
          </defs>

          <ellipse cx="60" cy="112" rx="27" ry="4.2" fill="#000" opacity="0.22" />

          {/* feet */}
          <ellipse cx="46" cy="104" rx="9" ry="5.2" fill="#e7a9dd" />
          <ellipse cx="74" cy="104" rx="9" ry="5.2" fill="#e7a9dd" />

          {/* arms */}
          {/* (rotation on the group: a CSS transform-origin on the ellipse would shift an SVG rotate()) */}
          <g transform="rotate(18 20 80)">
            <ellipse className={waving ? 'alpha-arm alpha-wave-left' : 'alpha-arm'} cx="20" cy="80" rx="6.4" ry="9.6" fill="#f2c4ec" />
          </g>
          <g transform="rotate(-18 100 80)">
            <ellipse className={waving ? 'alpha-arm alpha-wave-right' : 'alpha-arm'} cx="100" cy="80" rx="6.4" ry="9.6" fill="#f2c4ec" />
          </g>

          {/* body */}
          <path d="M60 28 C88 28 104 48 104 72 C104 94 86 106 60 106 C34 106 16 94 16 72 C16 48 32 28 60 28 Z" fill="url(#alpha-body)" stroke="#caa3f2" strokeWidth="1.2" />
          <ellipse cx="60" cy="88" rx="24" ry="14" fill="url(#alpha-belly)" />
          <ellipse cx="42" cy="40" rx="10" ry="5" fill="#fff" opacity="0.55" transform="rotate(-28 42 40)" />

          {/* the α curl */}
          <path
            className="alpha-curl"
            d="M60 29 C58 20 51 15 46 19 C41.5 23 46 30.5 53 26 C58.5 22.5 61.5 15 68 13.5"
            fill="none"
            stroke="#a879f0"
            strokeWidth="3.6"
            strokeLinecap="round"
          />

          {/* face */}
          <g transform={`translate(${lookX} ${lookY})`}>
            <Eyes mood={mood} />
            <Mouth mood={mood} />
          </g>
          <g fill={BLUSH} opacity={glow ? 0.75 : 0.45}>
            <ellipse cx="34" cy="76" rx="6.2" ry="3.6" />
            <ellipse cx="86" cy="76" rx="6.2" ry="3.6" />
          </g>

          {mood === 'confused' ? (
            <text x="94" y="30" fontSize="18" fontWeight="800" fill="#c084fc">?</text>
          ) : null}
          {mood === 'worried' ? <path className="alpha-sweat" d="M95 44 q-4 6 0 8.6 q4 -2.6 0 -8.6z" fill="#8fd3ff" /> : null}
          {mood === 'thinking' ? (
            <g fill="#c4b5fd">
              <circle className="alpha-dot alpha-dot-1" cx="92" cy="30" r="2.6" />
              <circle className="alpha-dot alpha-dot-2" cx="100" cy="23" r="3.2" />
              <circle className="alpha-dot alpha-dot-3" cx="109" cy="15" r="3.8" />
            </g>
          ) : null}
          {mood === 'sleepy' ? (
            <g fill="#c4b5fd" fontWeight="800">
              <text className="alpha-z alpha-z-1" x="90" y="32" fontSize="12">z</text>
              <text className="alpha-z alpha-z-2" x="99" y="21" fontSize="15">Z</text>
            </g>
          ) : null}
          {mood === 'excited' || mood === 'proud' ? (
            <g fill="#ffe27a">
              <path className="alpha-spark" d="M14 34 l2.4 5.6 5.6 2.4 -5.6 2.4 -2.4 5.6 -2.4 -5.6 -5.6 -2.4 5.6 -2.4z" />
              <path className="alpha-spark alpha-spark-2" d="M104 40 l1.8 4.2 4.2 1.8 -4.2 1.8 -1.8 4.2 -1.8 -4.2 -4.2 -1.8 4.2 -1.8z" />
            </g>
          ) : null}
          {mood === 'happy' ? (
            <path className="alpha-heart" d="M98 30 c-2.4 -3.6 -7.4 -1.2 -5 2.8 l5 4.6 5 -4.6 c2.4 -4 -2.6 -6.4 -5 -2.8z" fill="#ff8cc6" />
          ) : null}
        </svg>
      </button>
    </div>
  );
}
