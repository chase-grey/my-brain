// The two small asks a goal makes of the cheapest model (issue #44): a turn of the interview, and once the goal is put
// down, the layout of its dashboard from the catalog. Both answers are held to what the app knows before they are used.

import { textOf } from '../companion/anthropicClient'
import type { GuessModel } from '../companion/taskGuesses'
import type { Goal } from '../domain/types'
import { configKey, dashboardPrompt, dashboardRequest, parseDashboard, type DashboardConfig } from './catalog'
import { interviewPrompt, interviewRequest, parseInterview, type Answer, type InterviewTurn } from './interview'

export async function askInterview({ client, model, effort }: GuessModel, ask: string, answers: Answer[], today: string, rounds: number): Promise<InterviewTurn | undefined> {
  const response = await client.createMessage({
    model, system: interviewPrompt(), messages: [{ role: 'user', content: interviewRequest(ask, answers, today, rounds) }], max_tokens: 1500,
    ...(effort ? { output_config: { effort } } : {}),
  })
  return parseInterview(textOf(response.content))
}

/** A dashboard laid out by the model, or undefined when its answer is not one the catalog can draw. */
export async function askDashboard({ client, model, effort }: GuessModel, goal: Pick<Goal, 'title' | 'shape' | 'hoursCommitted' | 'targetDate' | 'scheduledOn'>, stepCount: number): Promise<DashboardConfig | undefined> {
  const response = await client.createMessage({
    model, system: dashboardPrompt(), messages: [{ role: 'user', content: dashboardRequest(goal, stepCount) }], max_tokens: 300,
    ...(effort ? { output_config: { effort } } : {}),
  })
  return parseDashboard(textOf(response.content), configKey(goal, stepCount))
}
