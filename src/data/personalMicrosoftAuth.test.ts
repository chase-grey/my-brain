import { InteractionRequiredAuthError } from '@azure/msal-browser'
import { expect, it } from 'vitest'
import { needsWindow } from './personalMicrosoftAuth'

it('finishes a renewal in a window when microsoft asks, or when the hidden frame never answered', () => {
  expect(needsWindow(new InteractionRequiredAuthError('login_required', 'sign in again'))).toBe(true)
  expect(needsWindow({ errorCode: 'timed_out', subError: 'redirect_bridge_timeout' })).toBe(true)
  expect(needsWindow({ errorCode: 'network_error' })).toBe(false)
  expect(needsWindow(new Error('offline'))).toBe(false)
})
