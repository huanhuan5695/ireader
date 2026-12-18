import { memo } from 'react'

export const Landscape = memo(function Landscape() {
  let seed = 123456
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function hills(points: number[]) {
    let a = points
    for (let k = 0; k < 5; k++) {
      const tmp: number[] = []
      a.forEach((x, i) => {
        tmp.push(x)
        if (i < a.length - 1)
          tmp.push((x + a[i + 1]) / 2 + ((random() - 0.5) * 12) / (k + 1))
      })
      a = tmp
    }
    return (
      'M0 150 ' +
      a.map((x, i) => (i * 720) / (a.length - 1) + ',' + x).join(' ') +
      ' 720,150Z'
    )
  }
  return (
    <svg className="landscape" viewBox="0 0 720 168" aria-hidden="true">
      <defs>
        <linearGradient id="fog" x2="0" y2="1">
          <stop stopColor="#79978a" />
          <stop offset="1" stopColor="#b5c5b8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="fade">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".09" stopColor="white" />
          <stop offset=".91" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id="mist">
          <rect width="720" height="168" fill="url(#fade)" />
        </mask>
        <filter id="grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".53"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <g mask="url(#mist)">
        <circle cx="508" cy="58" r="34" fill="#cf7954" opacity=".8" />
        <path
          d={hills([
            102, 64, 91, 70, 56, 81, 74, 98, 70, 90, 63, 46, 70, 84, 58, 35, 63,
            72,
          ])}
          fill="url(#fog)"
          opacity=".45"
        />
        <path
          d={hills([
            67, 38, 52, 68, 79, 88, 82, 96, 117, 104, 92, 79, 89, 64, 60, 91,
            82,
          ])}
          fill="url(#fog)"
          opacity=".78"
        />
        <path
          d={hills([
            72, 68, 77, 101, 96, 119, 126, 120, 106, 115, 94, 83, 91, 63, 77,
          ])}
          fill="url(#fog)"
        />
        <path
          d={hills([
            79, 88, 100, 118, 122, 134, 136, 135, 126, 126, 111, 89, 88,
          ])}
          fill="url(#fog)"
          opacity=".95"
        />
        <g fill="currentColor">
          {Array.from({ length: 160 }, (_, i) => {
            const x = random() ** 1.3 * 175,
              y = 110 + x * 0.155 + random() * 4
            const h = (0.2 + random()) * (28 - x * 0.12)
            return (
              <path
                key={i}
                transform={
                  'translate(' +
                  (i % 2 === 0 ? x : 720 - x) +
                  ' ' +
                  y +
                  ') scale(' +
                  h / 30 +
                  ')'
                }
                d="M0 0v-30l-4 12 2-1-5 8 3-1-5 9L0-5l9 2-5-9 3 1-5-8 2 1L0-30Z"
                opacity={random() * 0.55 + 0.3}
              />
            )
          })}
        </g>
        <path
          fill="currentColor"
          d="M0 99 80 121 135 126 195 136 29 131 0 135ZM720 101 664 116 622 121 613 127 526 136 720 132Z"
        />
        <g stroke="currentColor" fill="none" strokeLinecap="round">
          {Array.from({ length: 70 }, (_, i) => {
            let x = random() * 710,
              y = 134 + random() * 28
            return (
              <path
                key={i}
                opacity={random() * 0.3}
                d={'M' + x + ' ' + y + 'h' + random() * 76}
              />
            )
          })}
          <path
            d="M245 45q8 0 12 6 3-8 11-9m18-18q6 0 8 4 2-5 7-6m-87 8q5-1 8 3 1-4 6-4"
            strokeWidth="1.7"
          />
          <path fill="currentColor" d="M338 141q31 4 65-2l-9 6h-47Z" />
          <path
            strokeWidth="2"
            d="M357 142q0-13 19-9l9 9m-36-1 4-10 3 10m-1-7-19 13"
          />
          <circle cx="353" cy="128" r="2" fill="currentColor" />
        </g>
        <rect
          width="720"
          height="145"
          opacity=".14"
          filter="url(#grain)"
          style={{ mixBlendMode: 'multiply' }}
        />
      </g>
    </svg>
  )
})
