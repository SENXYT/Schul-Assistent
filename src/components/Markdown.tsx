import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'

// Zeigt KI-Antworten schön an: Überschriften, Listen, Tabellen (Markdown)
// und Formeln wie $x^2$ oder $$\int f(x)\,dx$$ (KaTeX).

// Viele KIs schreiben Formeln als \( … \) bzw. \[ … \] – das wandeln wir in $ … $ um
function formelnAngleichen(text: string): string {
  return text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, f) => `$$${f}$$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, f) => `$${f}$`)
}

export default function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
        {formelnAngleichen(text)}
      </ReactMarkdown>
    </div>
  )
}
