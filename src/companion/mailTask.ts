import { noteDevice } from '../deviceLog'
import { mailTaskPrompt, mailTaskRequest, parseMailTask, plainMailTask, type MailTaskDraft, type TaskMail } from '../domain/mailTask'
import type { Project } from '../domain/types'
import { textOf } from './anthropicClient'
import type { GuessModel } from './taskGuesses'

/**
 * A new task from an email the mail app handed over, read once by the cheapest model, where the task guesses go.
 * With no model, or a reply that is not a task, the form still opens, on the email's subject and sender.
 */
export async function draftMailTask(mail: TaskMail, projects: Project[], model: GuessModel | undefined): Promise<MailTaskDraft> {
  if (!model) {
    noteDevice('mail task', 'no model')
    return plainMailTask(mail)
  }
  try {
    const response = await model.client.createMessage({
      model: model.model, system: mailTaskPrompt(projects), messages: [{ role: 'user', content: mailTaskRequest(mail) }], max_tokens: 1500,
      ...(model.effort ? { output_config: { effort: model.effort } } : {}),
    })
    const draft = parseMailTask(textOf(response.content), mail, projects)
    noteDevice('mail task', 'drafted', { guessed: Boolean(draft.guess), due: Boolean(draft.dueDate), notes: draft.notes.length })
    return draft
  } catch (error) {
    noteDevice('mail task', 'model failed', error instanceof Error ? error.name : 'error', true)
    return plainMailTask(mail)
  }
}
