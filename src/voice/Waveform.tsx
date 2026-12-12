import { useEffect, useRef } from 'react'
import { Icon } from '../navIcons'
import { barHalves, barX, canMeasureLevel, onSoundHeard, settle, watchMicLevel } from './micLevel'

function motionTurnedDown(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * The waveform on the voice button (issue #51). At rest it is the plain stroke icon. While the app is listening it is
 * drawn as bars that follow the microphone: measured where the device can, and moved by what the recognizer hears where
 * it cannot. With motion turned down the bars stand still at their full shape. The button around it wears the fill.
 */
export function Waveform({ live, size = 20 }: { live: boolean; size?: number }) {
  const lines = useRef<(SVGLineElement | null)[]>([])

  useEffect(() => {
    if (!live) return
    const draw = (level: number) => {
      const halves = barHalves(level)
      lines.current.forEach((line, index) => {
        if (!line) return
        line.setAttribute('y1', String(12 - halves[index]))
        line.setAttribute('y2', String(12 + halves[index]))
      })
    }
    if (motionTurnedDown()) {
      draw(1)
      return
    }
    const meter = canMeasureLevel() ? watchMicLevel() : undefined
    let shown = 0
    let heard = 0
    const offHeard = onSoundHeard(() => { heard = Math.max(heard, 0.6 + Math.random() * 0.4) })
    let frame = requestAnimationFrame(function tick() {
      shown = settle(shown, Math.max(meter?.level() ?? 0, heard))
      heard *= 0.9
      draw(shown)
      frame = requestAnimationFrame(tick)
    })
    return () => {
      cancelAnimationFrame(frame)
      offHeard()
      meter?.stop()
    }
  }, [live])

  if (!live) return <Icon name="waveform" size={size} />
  const quiet = barHalves(0)
  return (
    <svg className="waveform is-live" aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      {barX.map((x, index) => (
        <line key={x} ref={(line) => { lines.current[index] = line }} x1={x} x2={x} y1={12 - quiet[index]} y2={12 + quiet[index]} />
      ))}
    </svg>
  )
}
