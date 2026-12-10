import { Icon } from '../navIcons'
import { lengthLabel, playRecording, removeRecording, type Recording } from './recordings'

/** Recordings nothing has been able to write down yet: each plays on a tap and can be deleted. */
export function RecordingChips({ recordings }: { recordings: Recording[] }) {
  return <ul className="attached" aria-label="recordings">
    {recordings.map((item) => <li key={item.id}>
      <button className="recording-play" type="button" onClick={() => playRecording(item)}>recording · {lengthLabel(item.ms)}</button>
      <button type="button" aria-label="delete recording" onClick={() => { void removeRecording(item.id) }}><Icon name="close" size={14} /></button>
    </li>)}
  </ul>
}
