import type { ReactNode } from 'react'
import { mailHtmlNodes, mailThreadUrl, type MailNode, type TaskMailNote } from '../domain/mailNote'

function draw(nodes: MailNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    if (typeof node === 'string') return node
    const children = draw(node.children)
    switch (node.tag) {
      case 'br': return <br key={index} />
      case 'hr': return <hr key={index} />
      // Only an address on the web or a mail address is ever kept on a link, and it opens away from the app.
      case 'a': return <a key={index} href={node.href} target="_blank" rel="noreferrer">{children}</a>
      default: {
        const Tag = node.tag
        return <Tag key={index}>{children}</Tag>
      }
    }
  })
}

/**
 * The email a task was made from, to read on the task: formatted when it was kept as rich text, as plain text
 * otherwise, and a link to the whole thread in my mail. The html is cleaned again here, whatever device kept it.
 */
export function MailNote({ mail, mailAppUrl }: { mail: TaskMailNote; mailAppUrl?: string }) {
  const nodes = mail.html ? mailHtmlNodes(mail.html) : []
  const url = mailThreadUrl(mailAppUrl ?? '', mail.id)
  return <div className="field">
    <span>email</span>
    {nodes.length > 0
      ? <div className="mail-note" aria-label="email">{draw(nodes)}</div>
      : mail.text && <div className="mail-note is-plain" aria-label="email">{mail.text}</div>}
    {url && <a className="mail-note-link" href={url} target="_blank" rel="noreferrer">open in my mail</a>}
  </div>
}
