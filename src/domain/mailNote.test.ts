import { describe, expect, it } from 'vitest'
import { mergePersonalTasks, taskMetadata } from '../data/personalTaskSync'
import { cleanMailHtml, mailHtmlNodes, mailNote, mailNoteHtmlLimit, mailNoteTextLimit, mailThreadUrl, safeHref } from './mailNote'
import type { Task } from './types'

describe('cleaning an email', () => {
  it('keeps paragraphs, lists, bold, italics, quotes and links', () => {
    const html = '<html><head><style>p{color:red}</style><title>x</title></head><body><div style="font-family:Arial"><p class="x">Hi <strong>Sam</strong>, <em>see</em> below.</p><ul><li>one</li><li>two</li></ul><blockquote>earlier</blockquote><a href="https://example.com/a?b=1&amp;c=2" style="x">the form</a></div></body></html>'
    expect(cleanMailHtml(html)).toBe('<p>Hi <b>Sam</b>, <i>see</i> below.</p><ul><li>one</li><li>two</li></ul><blockquote>earlier</blockquote><a href="https://example.com/a?b=1&amp;c=2">the form</a>')
  })

  it('drops scripts, styles, images, frames and anything that runs or fetches', () => {
    const clean = cleanMailHtml('<p onmouseover="x()">hello</p><script>alert(1)</script><img src="https://t.example/p.gif"><iframe src="https://evil.example"></iframe><svg><script>x</script></svg><a href="javascript:alert(1)">tap</a><a href="jav&#x61;script:alert(1)">and</a><a href=" data:text/html,x">this</a>')
    expect(clean).toBe('<p>hello</p>tapandthis')
  })

  it('keeps only web and mail addresses on a link', () => {
    expect(safeHref('https://a.example')).toBe('https://a.example')
    expect(safeHref('mailto:sam@example.com')).toBe('mailto:sam@example.com')
    expect(safeHref('java\nscript:alert(1)')).toBeUndefined()
    expect(safeHref('//evil.example')).toBeUndefined()
    expect(safeHref(undefined)).toBeUndefined()
  })

  it('reads the entities mail writes, and escapes what it writes back', () => {
    expect(mailHtmlNodes('<p>Tom &amp; Jerry&nbsp;&lt;3 &#8217; &#x2014;</p>')).toEqual([{ tag: 'p', children: ['Tom & Jerry <3 ’ —'] }])
    expect(cleanMailHtml('<p>a &lt;script&gt; b</p>')).toBe('<p>a &lt;script&gt; b</p>')
  })

  it('does not nest the paragraphs mail stacks up in divs, and keeps table cells apart', () => {
    expect(cleanMailHtml('<div><div><p>one</p></div></div><table><tr><td>a</td><td>b</td></tr></table>')).toBe('<p>one</p><p>a b </p>')
  })

  it('has nothing when no words are left', () => {
    expect(cleanMailHtml('<div><img src="https://x.example/a.png"></div>')).toBeUndefined()
    expect(cleanMailHtml('')).toBeUndefined()
  })
})

describe('the note on a task from an email', () => {
  it('is rich text when the html cleans to something, plain text always', () => {
    expect(mailNote('m1', ' Hi Sam ', '<p>Hi <b>Sam</b></p>')).toEqual({ id: 'm1', text: 'Hi Sam', html: '<p>Hi <b>Sam</b></p>' })
    expect(mailNote('m1', 'Hi Sam', '<img src="https://x.example/a.png">')).toEqual({ id: 'm1', text: 'Hi Sam' })
    expect(mailNote('m1', 'Hi Sam')).toEqual({ id: 'm1', text: 'Hi Sam' })
  })

  it('is kept to a size the account log can carry, falling back to plain text', () => {
    const long = 'x'.repeat(mailNoteHtmlLimit)
    const note = mailNote('m1', 'y'.repeat(mailNoteTextLimit + 50), `<p>${long}</p>`)
    expect(note.html).toBeUndefined()
    expect(note.text.length).toBeLessThanOrEqual(mailNoteTextLimit + 2)
    expect(note.text.endsWith('…')).toBe(true)
  })

  it('rides with the task to the other devices', () => {
    const mail = { id: 'm1', text: 'Hi Sam', html: '<p>Hi</p>' }
    const task: Task = { id: 't1', taskId: 't1', domain: 'personal', title: 'reply to sam', completed: false, estimateMin: 15, originalEstimateMin: 15, priority: 3, energy: 'shallow', pinned: false, carries: 0, metadataComplete: true, mail }
    const [record] = taskMetadata([task])
    expect(record.mail).toEqual(mail)
    const [back] = mergePersonalTasks([{ id: 't1', domain: 'personal', title: 'reply to sam', completed: false }], JSON.parse(JSON.stringify([record])))
    expect(back.mail).toEqual(mail)
  })
})

describe('the link to the thread', () => {
  it('opens my mail on the message, wherever my mail is served', () => {
    expect(mailThreadUrl('https://chase-grey.github.io/my-mail/', 'AQMk/ab+c=')).toBe('https://chase-grey.github.io/my-mail/#thread/AQMk%2Fab%2Bc%3D')
    expect(mailThreadUrl('http://localhost:5270/my-mail/#inbox', 'm1')).toBe('http://localhost:5270/my-mail/#thread/m1')
  })

  it('is not drawn without my mail or a message', () => {
    expect(mailThreadUrl('', 'm1')).toBe('')
    expect(mailThreadUrl('https://mail.example/', '')).toBe('')
  })
})
