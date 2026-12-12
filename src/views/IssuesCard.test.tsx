import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { QuestionForm } from './IssuesCard'

const render = (question?: string) => renderToStaticMarkup(<QuestionForm question={question} answer="" onAnswerText={() => {}} busy={false} onAnswer={async () => {}} />)

it('shows the fixer\'s question with a button for each choice, your call, and a box for anything else', () => {
  const html = render('Where should the card go?\n\n- on today\n- on tasks')
  expect(html).toContain('Where should the card go?')
  const buttons = [...html.matchAll(/<button type="button"[^>]*>([^<]+)<\/button>/g)].map((match) => match[1])
  expect(buttons).toEqual(['on today', 'on tasks', 'your call'])
  expect(html).toContain('<textarea')
  expect(html).toContain('>send</button>')
})

it('offers no quick reply before the question has been read', () => {
  expect(render()).not.toContain('issue-replies')
})
