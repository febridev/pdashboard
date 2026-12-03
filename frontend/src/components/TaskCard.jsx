import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const PRIORITY_STYLE = {
  high: 'bg-red-500/15 text-red-600 dark:text-red-400',
  medium: 'bg-orange-500/15 text-orange-600 dark:text-orange-400',
  low: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
}

const INLINE_MD = {
  a: (props) => <a {...props} target="_blank" rel="noreferrer" className="underline underline-offset-2" />,
  code: (props) => <code {...props} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]" />,
}

export default function TaskCard({ taskRef }) {
  const completed = taskRef.status === 'Completed'

  return (
    <Card
      size="sm"
      className={completed ? 'border-l-4 border-l-green-500' : 'border-l-4 border-l-amber-400'}
    >
      <CardContent className="flex flex-col gap-1">
        {taskRef.priority && (
          <Badge variant="secondary" className={PRIORITY_STYLE[taskRef.priority]}>
            {taskRef.priority}
          </Badge>
        )}
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            ...INLINE_MD,
            p: (props) => (
              <p {...props} className={completed ? 'text-sm text-muted-foreground line-through' : 'text-sm'} />
            ),
          }}
        >
          {taskRef.text}
        </ReactMarkdown>
      </CardContent>
    </Card>
  )
}
