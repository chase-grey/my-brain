import { BrowserCacheLocation, InteractionRequiredAuthError, PublicClientApplication, type AccountInfo } from '@azure/msal-browser'
import { isNativeApp } from '../native/platform'
import { signInReturnUrl } from '../site'
import { keptSignInResponse, placeHeld, rememberPlace, signInWindowMs } from '../signInReturn'
import { errorWords, noteSignIn } from '../signInLog'
import { GraphClient } from './graphClient'
import { OneDriveSidecar } from './oneDriveSidecar'

/**
 * The work account, for one thing only: the app's own folder on work OneDrive, which carries the phone's work chat
 * to the work pc and the answers back (src/companion/phoneRelay.ts). It is a registration of its own, so nothing it
 * keeps is mixed with the personal account's sign-in, and it is asked for the app folder and nothing else: no
 * mail, calendar, tasks or other files.
 */
export const workOneDriveScopes = ['Files.ReadWrite.AppFolder'] as const

/** The registration's id, when this build has one. Without it the phone's work chat is not offered. */
export function configuredWorkClientId(): string | undefined {
  return import.meta.env.VITE_WORK_MICROSOFT_CLIENT_ID?.trim() || undefined
}

/** Work accounts only. A registration made inside the company's own directory names that directory here. */
function workAuthority(): string {
  return `https://login.microsoftonline.com/${import.meta.env.VITE_WORK_MICROSOFT_TENANT?.trim() || 'organizations'}`
}

export class WorkMicrosoftAuth {
  private constructor(private readonly client: PublicClientApplication) {}

  static async create(clientId: string, redirectUri = signInReturnUrl()): Promise<WorkMicrosoftAuth> {
    const client = new PublicClientApplication({
      auth: { clientId, authority: workAuthority(), redirectUri },
      cache: { cacheLocation: BrowserCacheLocation.LocalStorage },
      system: { popupBridgeTimeout: signInWindowMs },
    })
    // In the android shell the whole page went to microsoft; the answer was taken out of the address before the app started.
    const returned = keptSignInResponse('work')
    noteSignIn('work start', { native: isNativeApp(), answer: returned ? 'kept' : 'none' })
    try {
      await client.initialize()
      const redirected = await client.handleRedirectPromise(returned ? { hash: returned, navigateToLoginRequestUrl: false } : undefined).finally(() => { if (returned) placeHeld() })
      if (redirected) client.setActiveAccount(redirected.account)
      noteSignIn('work started', { signedInByAnswer: Boolean(redirected), accounts: client.getAllAccounts().length })
    } catch (error) {
      noteSignIn('work start failed', errorWords(error))
      throw error
    }
    return new WorkMicrosoftAuth(client)
  }

  private get byRedirect(): boolean {
    return isNativeApp()
  }

  account(): AccountInfo | undefined {
    return this.client.getActiveAccount() ?? this.client.getAllAccounts()[0]
  }

  async signIn(): Promise<AccountInfo> {
    noteSignIn('work sign in', { how: this.byRedirect ? 'redirect' : 'popup' })
    try {
      if (this.byRedirect) {
        rememberPlace(undefined, undefined, 'work')
        await this.client.loginRedirect({ scopes: [...workOneDriveScopes] })
        return new Promise<AccountInfo>(() => {}) // the page is leaving; the account arrives through create() on return
      }
      const result = await this.client.loginPopup({ scopes: [...workOneDriveScopes] })
      this.client.setActiveAccount(result.account)
      noteSignIn('work signed in')
      return result.account
    } catch (error) {
      noteSignIn('work sign in failed', errorWords(error))
      throw error
    }
  }

  /** Quietly. A sign-in that has run out is renewed only from the connect button, never under a message being sent. */
  async accessToken(): Promise<string> {
    const account = this.account()
    if (!account) throw new InteractionRequiredAuthError('sign_in_required', 'connect work onedrive first')
    try {
      return (await this.client.acquireTokenSilent({ account, scopes: [...workOneDriveScopes] })).accessToken
    } catch (error) {
      noteSignIn('work token failed', errorWords(error))
      throw error
    }
  }

  /** The app's folder on work OneDrive. */
  files(): OneDriveSidecar {
    return new OneDriveSidecar(new GraphClient(() => this.accessToken()))
  }
}

let started: Promise<WorkMicrosoftAuth> | undefined

/** One sign-in for the page, started the first time the work chat needs it. */
export function workMicrosoftAuth(clientId: string): Promise<WorkMicrosoftAuth> {
  started ??= WorkMicrosoftAuth.create(clientId).catch((error) => { started = undefined; throw error })
  return started
}
