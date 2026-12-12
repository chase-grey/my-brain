import { useState } from 'react'
import { sliceName, type RingArc } from '../domain/lifeRing'
import { withSliceRating, withoutSliceRating, type RatedSlice, type RatingReading } from '../domain/sliceRating'
import { shortDate } from '../format'
import type { ProductState } from '../productState'
import { Card } from '../ui'
import { useSliceHue } from './sliceHue'
import { Bar } from './ProgressView'

type SetProduct = React.Dispatch<React.SetStateAction<ProductState>>

const day = (value: string) => shortDate(value).replace(/^[a-z]+, /, '')

/** The percent for a slice, set by hand. Nothing is kept until `save`. */
export function RatingSlider({ domain, start, rated, today, onProduct }: { domain: RatedSlice; start: number; rated?: RatingReading; today: string; onProduct: SetProduct }) {
  const [percent, setPercent] = useState(start)
  const [moved, setMoved] = useState(false)
  return <div className="slice-rate">
    <div className="thing-head"><span className="row-title">my rating</span><small>{moved || rated ? `${percent}%` : ''}</small></div>
    <input aria-label={`my rating · ${domain}`} min="0" max="100" step="5" type="range" value={percent} onChange={(event) => { setPercent(Number(event.target.value)); setMoved(true) }} />
    {(moved || rated?.due) && <button className="primary small" type="button" onClick={() => { onProduct((current) => withSliceRating(current, domain, percent, today)); setMoved(false) }}>save</button>}
  </div>
}

/** The first card of every slice, the same on all eight: the percent the wheel shows, and the slider that sets it by hand. */
export function SliceHead({ arc, today, onProduct }: { arc: RingArc; today: string; onProduct: SetProduct }) {
  const rated = arc.rated
  const start = rated?.percent ?? Math.round((arc.fill ?? 0) * 20) * 5
  const hueOf = useSliceHue()
  return <Card className="slice-detail slice-head" title="rating" aside={rated ? <span className={`count${rated.due ? ' is-loud' : ''}`}>{rated.due ? 'due' : `mine · ${day(rated.on)}`}</span> : undefined}>
    <div style={{ '--hue': hueOf(sliceName(arc)) } as React.CSSProperties}>
      {arc.fill !== undefined && <p className="slice-stat"><strong>{Math.round(arc.fill * 100)}%</strong></p>}
      <div className="slice-bar"><Bar fraction={arc.fill ?? 0} /></div>
      <RatingSlider key={rated ? 'mine' : 'measured'} domain={sliceName(arc)} start={start} rated={rated} today={today} onProduct={onProduct} />
    </div>
    {rated && <>
      {arc.measured !== undefined && <ul className="slice-facts"><li><span>measured</span><small>{Math.round(arc.measured * 100)}%</small></li></ul>}
      <div className="actions"><button className="plain" type="button" onClick={() => onProduct((current) => withoutSliceRating(current, rated.domain))}>clear my rating</button></div>
    </>}
  </Card>
}
