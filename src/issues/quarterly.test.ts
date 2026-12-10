import { describe, expect, it, vi } from 'vitest'
import { describeAction } from '../companion/actions'
import { buildSystemPrompt } from '../companion/companionPrompt'
import { companionTools, executeTool, type CompanionActions, type PlanSummary } from '../companion/companionTools'
import type { IssueStore } from './issues'
import { quarterlyBlock, quarterlyPatterns, readQuarterly, saidByUser, withQuarterly } from './quarterly'

const actions = {} as CompanionActions
const summary: PlanSummary = { today: '2026-11-25', openCount: 0, dueToday: [], overdue: [], thisWeek: [], suggested: [], goals: [], projects: [] }
const asked = 'the grab bar shows but does not work. fix it and add it to the quarterly, nobody checked that it works'

describe('a note for the quarterly', () => {
  it('rides in the issue as a block of its own', () => {
    const body = withQuarterly('The grab bar does nothing.', { kind: 'miss', words: 'nobody checked\nthat it works', pattern: 'Not looked at' })
    expect(body).toBe('The grab bar does nothing.\n\nFor the quarterly (miss, pattern: Not looked at):\n> nobody checked\n> that it works')
    expect(withQuarterly('', { kind: 'went well', words: 'that was quick' })).toBe('For the quarterly (went well):\n> that was quick')
    expect(quarterlyBlock({ kind: 'went well', words: 'x', pattern: 'Not looked at' })).toBe('For the quarterly (went well):\n> x')
  })

  it('takes only his own words, as he said them', () => {
    expect(saidByUser('Nobody checked  that it works', [asked])).toBe(true)
    expect(saidByUser('the control was never verified', [asked])).toBe(false)
    expect(readQuarterly({ kind: 'miss', words: 'nobody checked that it works', pattern: 'not looked at' }, [asked])).toEqual({ kind: 'miss', words: 'nobody checked that it works', pattern: 'Not looked at' })
    expect(() => readQuarterly({ kind: 'miss', words: 'the control was never verified' }, [asked])).toThrow('copied exactly')
    expect(() => readQuarterly({ kind: 'bug', words: 'nobody checked' }, [asked])).toThrow('kind')
    // A pattern the list does not count is left off, never passed along.
    expect(readQuarterly({ kind: 'miss', words: 'nobody checked', pattern: 'Sloppy' }, [asked])).toEqual({ kind: 'miss', words: 'nobody checked' })
    expect(readQuarterly(undefined, [asked])).toBeUndefined()
  })

  it('is filed with the report, or alone when there is nothing to fix', async () => {
    const file = vi.fn(async () => ({ number: 74, url: 'u' }))
    const issues = { file } as unknown as IssueStore
    const note = { kind: 'miss', words: 'nobody checked that it works' }
    expect(await executeTool('report_issue', { app: 'workout-tracker', title: 'grab bar does nothing', body: 'The grab bar does nothing.', quarterly: note }, { actions, issues, said: [asked] })).toMatchObject({ ok: true })
    expect(file).toHaveBeenLastCalledWith('workout-tracker', 'grab bar does nothing', 'The grab bar does nothing.\n\nFor the quarterly (miss):\n> nobody checked that it works')
    expect(await executeTool('report_issue', { app: 'my-brain', title: 'no check that it works', quarterly: note }, { actions, issues, said: [asked] })).toMatchObject({ ok: true })
    expect(file).toHaveBeenLastCalledWith('my-brain', 'no check that it works', 'For the quarterly (miss):\n> nobody checked that it works')
    // Words he never said are refused, and nothing is filed.
    expect(await executeTool('report_issue', { app: 'my-brain', title: 'x', body: 'y', quarterly: { kind: 'miss', words: 'made up' } }, { actions, issues, said: [asked] })).toMatchObject({ ok: false })
    // A report with no note still needs its body.
    expect(await executeTool('report_issue', { app: 'my-brain', title: 'x' }, { actions, issues, said: [asked] })).toMatchObject({ ok: false })
    expect(file).toHaveBeenCalledTimes(2)
  })

  it('is named on the receipt', async () => {
    const description = await describeAction('report_issue', { app: 'my-brain', title: 'no check', quarterly: { kind: 'miss', words: 'nobody checked' } }, { actions })
    expect(description?.fields).toEqual([{ label: 'app', value: 'my brain' }, { label: 'for the quarterly', value: 'miss · nobody checked' }])
  })

  it('is explained to the chat only while it can file, as a list and never a screen', () => {
    const prompt = buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false, issuesAvailable: true })
    expect(prompt).toContain('the quarterly')
    expect(prompt).toContain('It is not a screen')
    for (const name of quarterlyPatterns) expect(prompt).toContain(name)
    expect(buildSystemPrompt({ domain: 'personal', summary, vaultAvailable: false })).not.toContain('quarterly')
    const tool = companionTools({ hasVault: false, hasIssues: true }).find((item) => item.name === 'report_issue')
    expect(JSON.stringify(tool?.input_schema)).toContain('"quarterly"')
    expect(tool?.input_schema.required).toEqual(['app', 'title'])
  })
})
