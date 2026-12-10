import { Capacitor, registerPlugin } from '@capacitor/core'
import { isNativeApp } from './platform'

/**
 * The phone's side of hearing when the usual recognizer cannot be reached (`VoicePlugin.java`): the recognizer that
 * runs on the phone itself, a recording kept in the app's own folder, and writing that recording down later.
 */
type VoicePlugin = {
  can(): Promise<{ onDevice: boolean; fromFile: boolean }>
  listen(options: { lang: string }): Promise<{ text: string }>
  stop(): Promise<void>
  record(): Promise<{ id: string }>
  stopRecording(): Promise<{ id: string; ms: number; path: string }>
  transcribe(options: { id: string; lang: string }): Promise<{ text: string; onDevice: boolean }>
  remove(options: { id: string }): Promise<void>
  addListener(event: 'speech', listener: () => void): Promise<{ remove(): Promise<void> }>
}

export const Voice = registerPlugin<VoicePlugin>('Voice')

/** False in a browser, and in an installed app from before the plugin: there the old endings stand. */
export function hasVoicePlugin(): boolean {
  return isNativeApp() && Capacitor.isPluginAvailable('Voice')
}

/** The address the page can play a recording from. */
export function recordingUrl(path: string): string {
  return Capacitor.convertFileSrc(path)
}
