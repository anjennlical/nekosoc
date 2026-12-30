import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extensions'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  Bold,
  Code,
  Italic,
  Link2,
  List,
  ListOrdered,
  PawPrint,
  SquareCode,
  Table2,
  Underline,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { evidenceCode } from '../domain/report'
import type { Evidence, RichDoc } from '../domain/types'
import { Button, IconButton, Menu } from '../ui'
import styles from './editor.module.css'

const extensions = (placeholder: string) => [
  // Links ficam fora de propósito: uma URL colada continua sendo só texto.
  StarterKit.configure({ link: false, heading: { levels: [2, 3] } }),
  Table,
  TableRow,
  TableHeader,
  TableCell,
  Placeholder.configure({ placeholder }),
]

const OUTLINE = ['O que observei', 'O que ainda é suposição', 'Próximo passo']

interface Props {
  label: string
  placeholder: string
  value: RichDoc
  onChange: (value: RichDoc) => void
  /** Evidências que podem ser citadas no texto. */
  evidence?: Evidence[]
  minHeight?: number
  /** Conteúdo à direita da barra, como o indicador de salvamento. */
  aside?: ReactNode
}

/**
 * Editor visual. Guarda JSON estruturado, nunca HTML. Use `key` ao trocar de documento: o valor
 * só é lido na montagem.
 */
export function RichEditor(props: Props) {
  const editor = useEditor({
    // O CSS vem do pacote do app: a política de segurança bloqueia estilos injetados.
    injectCSS: false,
    extensions: extensions(props.placeholder),
    content: props.value,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': props.label,
        style: `min-height: ${props.minHeight ?? 110}px`,
      },
    },
    onUpdate: ({ editor }) => props.onChange(editor.getJSON() as RichDoc),
  })
  if (!editor) return null
  return (
    <div className={styles.editor}>
      <Toolbar editor={editor} evidence={props.evidence} aside={props.aside} />
      <EditorContent editor={editor} className={styles.content} />
    </div>
  )
}

function Toolbar({ editor, evidence, aside }: { editor: Editor } & Pick<Props, 'evidence' | 'aside'>) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
      code: editor.isActive('code'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      codeBlock: editor.isActive('codeBlock'),
      table: editor.isActive('table'),
    }),
  })
  const run = () => editor.chain().focus()
  const tools: [keyof typeof active, string, ReactNode, () => unknown][] = [
    ['bold', 'Negrito', <Bold />, () => run().toggleBold().run()],
    ['italic', 'Itálico', <Italic />, () => run().toggleItalic().run()],
    ['underline', 'Sublinhado', <Underline />, () => run().toggleUnderline().run()],
    ['code', 'Código na linha', <Code />, () => run().toggleCode().run()],
    ['bulletList', 'Lista', <List />, () => run().toggleBulletList().run()],
    ['orderedList', 'Lista numerada', <ListOrdered />, () => run().toggleOrderedList().run()],
    ['codeBlock', 'Bloco de código', <SquareCode />, () => run().toggleCodeBlock().run()],
  ]
  return (
    <>
      <div className={styles.toolbar} role="toolbar" aria-label="Formatação">
        {tools.map(([name, label, icon, action], index) => (
          <span key={name} data-start={index === 4}>
            <IconButton label={label} aria-pressed={active[name]} onClick={action}>
              {icon}
            </IconButton>
          </span>
        ))}
        <IconButton
          label="Inserir tabela"
          disabled={active.table}
          onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        >
          <Table2 />
        </IconButton>
        {evidence && evidence.length > 0 && (
          <Menu
            label="Citar evidência"
            icon={<Link2 />}
            items={evidence.map((item) => ({
              label: `${evidenceCode(item.number)} ${item.title}`,
              icon: null,
              run: () =>
                run()
                  .insertContent([
                    { type: 'text', text: evidenceCode(item.number), marks: [{ type: 'code' }] },
                    { type: 'text', text: ' ' },
                  ])
                  .run(),
            }))}
          />
        )}
        <IconButton
          label="Inserir roteiro da Neko"
          onClick={() =>
            run()
              .insertContent(
                OUTLINE.flatMap((title) => [
                  { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: title }] },
                  { type: 'paragraph' },
                ]),
              )
              .run()
          }
        >
          <PawPrint />
        </IconButton>
        {aside && <span className={styles.aside}>{aside}</span>}
      </div>
      {active.table && (
        <div className={styles.tableTools} role="toolbar" aria-label="Tabela">
          <Button variant="quiet" onClick={() => run().addRowAfter().run()}>
            Adicionar linha
          </Button>
          <Button variant="quiet" onClick={() => run().addColumnAfter().run()}>
            Adicionar coluna
          </Button>
          <Button variant="quiet" onClick={() => run().deleteRow().run()}>
            Remover linha
          </Button>
          <Button variant="quiet" onClick={() => run().deleteColumn().run()}>
            Remover coluna
          </Button>
          <Button variant="quiet" onClick={() => run().deleteTable().run()}>
            Remover tabela
          </Button>
        </div>
      )}
    </>
  )
}
