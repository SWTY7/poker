import CAST from './cast.json'

interface Person {
  hairStyle: string
  skin: string
  hair: string
  eye: string
  lip: string
  style: string
  cloth: string
  shirt: string
  smile: number
  fem?: boolean
  glasses?: string
  beanie?: string
  beard?: boolean
  stubble?: boolean
  earrings?: boolean
  pearls?: boolean
}
const PEOPLE = CAST as Record<string, Person>

/** The regulars at the cash tables keep their names and borrow a face. */
const STAND_IN: Record<string, string> = {
  chip: 'gus',
  chris: 'sam',
  darla: 'dee',
  holly: 'kit',
  scarlet: 'pia',
  sparky: 'max',
  connie: 'bea',
  lars: 'otto',
  nova: 'nadia',
}

/** Who from the cast a bot's name belongs to, or undefined for people. */
export function castIdOf(name: string): string | undefined {
  const key = name.toLowerCase()
  const id = STAND_IN[key] ?? key
  return Object.hasOwn(PEOPLE, id) ? id : undefined
}

/** `hex` moved towards black (below 0) or white. */
function shade(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16)
  const to = by < 0 ? 0 : 255
  const part = (shift: number) => {
    const c = (n >> shift) & 255
    return Math.round(c + (to - c) * Math.abs(by))
  }
  return `rgb(${part(16)} ${part(8)} ${part(0)})`
}

const HAIR_BACK: Record<string, React.ReactNode> = {
  afro: (
    <>
      <circle cx="100" cy="76" r="60" />
      <circle cx="50" cy="98" r="25" />
      <circle cx="150" cy="98" r="25" />
    </>
  ),
  bob: <path d="M46 92C46 24 154 24 154 92V146C154 153 149 156 143 156H57C51 156 46 153 46 146Z" />,
  bun: (
    <>
      <circle cx="100" cy="27" r="18" />
      <path d="M57 100C52 28 148 28 143 100Z" />
    </>
  ),
}
const HAIR_FRONT: Record<string, React.ReactNode> = {
  afro: <path d="M58 88C62 58 86 52 100 58 114 52 138 58 142 88 132 70 118 66 100 70 82 66 68 70 58 88Z" />,
  bob: <path d="M56 90C56 44 144 44 144 90 120 82 80 82 56 90Z" />,
  bun: <path d="M57 94C57 42 143 42 143 94 134 72 118 62 100 62 82 62 66 72 57 94Z" />,
  short: <path d="M57 92C50 40 86 34 104 38 136 34 150 56 143 92 140 76 134 70 128 68 110 74 84 72 72 68 64 72 60 78 57 92Z" />,
  bald: <path d="M58 100C54 92 54 84 58 76L62 96ZM142 100C146 92 146 84 142 76L138 96Z" />,
}

/** A plain drawing of someone from the cast: the same hair, clothes and glasses in both looks. */
export function Portrait({ id }: { id: string }) {
  const p = PEOPLE[id]
  const dark = shade(p.skin, -0.14)
  const line = shade(p.skin, -0.42)
  const brow = p.hairStyle === 'bald' || p.beanie ? shade(p.hair, -0.1) : shade(p.hair, -0.2)
  const open = p.style === 'cardigan' || p.style === 'jacket'
  return (
    <svg viewBox="19 5 162 162" aria-hidden="true">
      <g fill={shade(p.hair, -0.22)}>{HAIR_BACK[p.hairStyle]}</g>
      <path d="M12 200C14 172 44 162 76 156H124C156 162 186 172 188 200Z" fill={open ? p.shirt : p.cloth} />
      {p.style === 'turtle' ? (
        <path d="M78 134H122V160C112 168 88 168 78 160Z" fill={shade(p.cloth, -0.14)} />
      ) : (
        <path d={`M82 128H118V156L100 ${p.style === 'vneck' ? 182 : 170} 82 156Z`} fill={dark} />
      )}
      {open && <path d="M12 200C14 172 44 162 78 155L96 200ZM188 200C186 172 156 162 122 155L104 200Z" fill={p.cloth} />}
      {p.style === 'hoodie' && (
        <path d="M74 154C62 158 62 170 72 176 82 184 118 184 128 176 138 170 138 158 126 154 122 172 78 172 74 154Z" fill={shade(p.cloth, -0.18)} />
      )}
      {p.pearls && <path d="M80 157Q100 184 120 157" fill="none" stroke="#fffaf0" strokeWidth="5" strokeLinecap="round" strokeDasharray=".1 7" />}
      <circle cx="58" cy="102" r="9" fill={dark} />
      <circle cx="142" cy="102" r="9" fill={dark} />
      <path d="M60 74C64 50 136 50 140 74V106C140 156 60 156 60 106Z" fill={p.skin} />
      {(p.beard || p.stubble) && (
        <path
          d="M60 104C68 118 80 116 100 114 120 116 132 118 140 104 142 158 58 158 60 104Z"
          fill={p.beard ? p.hair : shade(p.hair, 0.1)}
          opacity={p.beard ? 1 : 0.22}
        />
      )}
      <g fill={p.hair}>{HAIR_FRONT[p.hairStyle]}</g>
      {p.beanie && (
        <>
          <path d="M55 74C55 18 145 18 145 74Z" fill={p.beanie} />
          <rect x="51" y="62" width="98" height="21" rx="9" fill={shade(p.beanie, 0.16)} />
        </>
      )}
      <g stroke={brow} strokeWidth="4.5" strokeLinecap="round" fill="none">
        <path d="M74 87Q82 82 90 86M110 86Q118 82 126 87" />
      </g>
      <g fill="#1d1614">
        <circle cx="83" cy="99" r="4.8" />
        <circle cx="117" cy="99" r="4.8" />
      </g>
      <path d="M100 102V113H95" fill="none" stroke={line} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d={`M88 ${126 - p.smile * 3}Q100 ${126 + p.smile * 14} 112 ${126 - p.smile * 3}`}
        fill="none"
        stroke={p.fem ? p.lip : p.beard ? '#8d4a3e' : line}
        strokeWidth={p.fem ? 5 : 4}
        strokeLinecap="round"
      />
      {p.glasses && (
        <g fill="none" stroke={p.glasses === 'cat' ? '#a3222f' : '#2a2320'} strokeWidth="3.500">
          <rect x="68" y="87" width="29" height="25" rx={p.glasses === 'cat' ? 9 : 12.5} />
          <rect x="103" y="87" width="29" height="25" rx={p.glasses === 'cat' ? 9 : 12.5} />
          <path d="M97 97q3-3 6 0" />
        </g>
      )}
      {p.earrings && (
        <g fill="none" stroke="#dba53a" strokeWidth="3.500">
          <circle cx="57" cy="119" r="7" />
          <circle cx="143" cy="119" r="7" />
        </g>
      )}
    </svg>
  )
}
