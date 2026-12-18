import { Fragment, useMemo } from 'react'
import { parseMarkdown, type Block, type Inline } from '@/lib/markdown'

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.kind) {
          case 'text':
            return <Fragment key={i}>{n.text}</Fragment>
          case 'strong':
            return (
              <strong key={i} className="font-semibold">
                <Inlines nodes={n.children} />
              </strong>
            )
          case 'em':
            return (
              <em key={i}>
                <Inlines nodes={n.children} />
              </em>
            )
          case 'code':
            return (
              <code key={i} className="rounded bg-[#F1F0EC] px-1 py-px font-mono text-[13px]">
                {n.text}
              </code>
            )
          case 'link':
            return (
              <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" className="text-virgilio-purple underline underline-offset-2">
                <Inlines nodes={n.children} />
              </a>
            )
        }
      })}
    </>
  )
}

function BlockView({ block }: { block: Block }) {
  switch (block.kind) {
    case 'heading': {
      const size = block.level === 1 ? 'text-[16px]' : 'text-[15px]'
      return (
        <div className={`font-poppins ${size} font-semibold tracking-[-0.01em] [&:not(:first-child)]:mt-3`}>
          <Inlines nodes={block.children} />
        </div>
      )
    }
    case 'paragraph':
      return (
        <p className="[&:not(:first-child)]:mt-2">
          <Inlines nodes={block.children} />
        </p>
      )
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul'
      return (
        <Tag className={`${block.ordered ? 'list-decimal' : 'list-disc'} space-y-1 pl-5 [&:not(:first-child)]:mt-2`}>
          {block.items.map((it, i) => (
            <li key={i}>
              <Inlines nodes={it} />
            </li>
          ))}
        </Tag>
      )
    }
    case 'rule':
      return <hr className="my-3 border-virgilio-border" />
  }
}

/** Gio's light Markdown drawn in the panel's type, as GioAnswer draws it in the ATS. */
export function Markdown({ source, className = '' }: { source: string; className?: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  return (
    <div className={`text-[15px] leading-[23px] text-virgilio-text ${className}`}>
      {blocks.map((b, i) => (
        <BlockView key={i} block={b} />
      ))}
    </div>
  )
}
