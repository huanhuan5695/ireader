import { memo } from 'react'

// A small two-colour plate for each of the two classical essays.
export const Landscape = memo(function Landscape({ snow }: { snow: boolean }) {
  return (
    <svg viewBox="0 0 360 226" className="landscape" aria-hidden="true">
      <defs>
        <linearGradient id="moon" x1="0" y1="0" x2=".25" y2="1">
          <stop stopColor={snow ? '#a2b5b3' : '#daa281'} />
          <stop offset="1" stopColor={snow ? '#e7e7db' : '#f2dbbc'} />
        </linearGradient>
        <linearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".53" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="edges">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".22" stopColor="white" />
          <stop offset=".83" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id="soft-edges">
          <path fill="url(#edges)" d="M0 0h360v226H0z" />
        </mask>
        <filter id="ink" x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence
            baseFrequency=".09"
            numOctaves="3"
            seed="17"
            result="noise"
          />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="3.5" />
        </filter>
        <filter id="paper-grain">
          <feTurbulence baseFrequency=".7" numOctaves="3" seed="6" result="n" />
          <feColorMatrix in="n" type="saturate" values="0" />
          <feComposite in2="SourceGraphic" operator="in" />
          <feBlend in2="SourceGraphic" mode="soft-light" />
        </filter>
        <g id="sprig" fill="currentColor">
          <path d="M0 0q-22-9-47 2Q-28-12 0 0M-14-3Q-43-38-64-31q24 0 50 28M-22-3Q-48-14-82 6q22-7 31-6 14 0 29-3M-29-3q-31 1-45 34 12-9 17-16 6-8 28-18M-28-4q-10 12-7 42 6-24 7-42M-10-1Q-27 8-21 52q10-30 11-53" />
        </g>
      </defs>
      <g mask="url(#soft-edges)">
        <g filter="url(#paper-grain)">
          <circle cx="168" cy="100" r="67" fill="url(#moon)" opacity=".87" />
          <g filter="url(#ink)">
            <path
              d="M0 155Q43 167 84 146T138 142Q170 151 190 138T246 115Q265 118 308 103L360 78V173H0Z"
              fill="url(#wash)"
              opacity=".36"
            />
            <path
              d="M0 134Q21 122 53 135T89 142T143 159T200 155T282 149L360 151V181H0Z"
              fill="url(#wash)"
              opacity=".6"
            />
            <path
              d="M0 176Q34 164 75 172T188 161Q215 148 246 152T360 125V185H0Z"
              fill="url(#wash)"
              opacity=".63"
            />
          </g>
        </g>
        <g stroke="currentColor" opacity=".34" strokeWidth=".7">
          <path d="M62 181h53m58-4h47m-32 11h63m-100 8h-41m6-7h36m101-10h32m-224 9h25" />
        </g>
        {snow ? (
          <g fill="currentColor">
            <path d="M104 186q29 4 53-1l-8 5h-36zM121 186q3-13 15-9l6 9zM146 186l1-15 3 15z" />
            <path d="M148 176l13 17" stroke="currentColor" />
            <circle cx="148" cy="170" r="2" />
            {Array.from({ length: 44 }, (_, i) => (
              <circle
                key={i}
                cx={60 + ((i * 61) % 234)}
                cy={32 + ((i * i * 17) % 136)}
                r={(i % 3) * 0.6 + 0.6}
                fill="var(--paper)"
              />
            ))}
          </g>
        ) : (
          <g fill="currentColor">
            <g opacity=".43">
              <use
                href="#sprig"
                transform="translate(318 83) rotate(31) scale(.88)"
              />
              <use
                href="#sprig"
                transform="translate(301 82) rotate(-13) scale(.61)"
              />
            </g>
            <path d="M353 5Q292 16 255 45T201 65Q235 66 270 38T353 10M293 29Q283 82 221 107Q280 88 297 27M282 64Q278 90 260 121Q279 98 284 60" />
            <use
              href="#sprig"
              transform="translate(248 50) rotate(14) scale(.72)"
            />
            <use
              href="#sprig"
              transform="translate(215 63) rotate(-18) scale(.54)"
            />
            <use
              href="#sprig"
              transform="translate(273 78) rotate(-34) scale(.88)"
            />
            <use
              href="#sprig"
              transform="translate(265 106) rotate(-66) scale(.63)"
            />
            <use
              href="#sprig"
              transform="translate(290 30) rotate(6) scale(.51)"
            />
            <path d="M74 74q9-1 13 5 3-9 12-10-7 3-11 13-6-6-14-8m-17-15q5-1 9 3 2-6 8-7-5 3-8 10-3-5-9-6" />
          </g>
        )}
      </g>
    </svg>
  )
})
