import { SLICE_COLORS } from '../domain/sliceColor'
import type { RatedSlice } from '../domain/sliceRating'
import { Sheet } from '../ui'
import { setSliceColor, useSliceHue } from './sliceHue'
import './accent.css'

/** The colors a slice can wear, from its … menu. A pick is kept at once and closes the sheet. */
export function SliceColorSheet({ slice, onClose }: { slice: RatedSlice; onClose: () => void }) {
  const worn = useSliceHue()(slice)
  return <Sheet title="color" onClose={onClose}>
    <div className="swatches" role="group" aria-label={`${slice} color`}>
      {SLICE_COLORS.map((color) => <button key={color.value} className="swatch" type="button" aria-label={color.label} aria-pressed={worn === color.value} onClick={() => { setSliceColor(slice, color.value); onClose() }}>
        <span style={{ background: color.value }} />
      </button>)}
    </div>
    <div className="actions"><button className="plain" type="button" onClick={onClose}>close</button></div>
  </Sheet>
}
