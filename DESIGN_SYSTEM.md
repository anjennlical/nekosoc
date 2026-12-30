# Design system

Kawaii Cybersecurity: um caderno de investigação delicado, não um painel administrativo. A
imagem aprovada pela Larissa é a direção de arte.

## Princípios

1. O caso é o protagonista. A decoração fica nas bordas e pode ser desligada.
2. Linhas e espaço antes de cartões. Superfície com borda só para o que se manipula como unidade.
3. Cor nunca é o único sinal. Todo estado tem ícone e texto.
4. Sem interrupções: formulários abrem na página, e excluir oferece Desfazer em vez de confirmação.

## Tokens (`src/styles/tokens.css`)

| Grupo | Tokens |
|---|---|
| Superfícies | `--bg`, `--surface`, `--surface-2`, `--surface-3`, `--sidebar`, `--code-bg` |
| Ação | `--primary`, `--primary-hover`, `--on-primary`, `--selected`, `--secondary` |
| Texto | `--text`, `--text-2`, `--link` |
| Contorno | `--border` (decorativo), `--control` (campos e botões, 3:1) |
| Estados | pares `--rose-*`, `--lavender-*`, `--success-*`, `--warning-*` (`-bg` e `-text`) |
| Tipografia | `--text-xs` (13 px) a `--text-2xl` (28 px) |
| Forma | `--radius-sm` 8, `--radius-md` 12, `--radius-lg` 18 |
| Tempo | `--fast` 160 ms, `--normal` 240 ms, `--ease` |
| Neko | `--neko-*`, cores da ilustração por tema |

**Strawberry Milk** (`strawberry`) é o tema claro; **Midnight Strawberry** (`midnight`), o escuro.
Um tema novo precisa definir os mesmos tokens. O framboesa sugerido (#D93678) foi escurecido para
#CF2F70 nos botões, para o texto branco cumprir 4.5:1. `contrast.test.ts` confere todos os pares.

**Fontes**, empacotadas com o app: M PLUS Rounded 1c na interface; M PLUS 1 Code em IPs, hashes,
SPL e logs, com a classe `mono`.

## Componentes (`src/ui`)

| Componente | Uso |
|---|---|
| `Button`, `IconButton` | `primary` uma vez por área; `quiet` para ações secundárias. `IconButton` exige `label` |
| `Field`, `SearchField`, `Options` | Rótulo, dica e erro ligados ao campo |
| `Segmented` | Alternar entre 2 a 4 opções visíveis |
| `Tag` e `tags.tsx` | Severidade, status, reputação, tipo de registro, demonstração |
| `Collapse`, `Chevron` | Expandir e recolher |
| `Menu` | Ações pouco frequentes, com setas do teclado |
| `Progress`, `Skeleton`, `Empty`, `SaveIndicator` | Progresso, carregamento, vazio, salvamento |
| `Toasts` (`notify`, `copyText`) | Um aviso por vez, no topo, sem cobrir botões |
| `EditableTable` | Tabelas de rede e tabelas livres |
| `Confetti` | Só ao finalizar uma investigação |

## Situação das etapas

Concluída: marcada em framboesa. Atual: fundo rosa. Pendente: contorno vazio. Informação
insuficiente: âmbar com exclamação. Precisa de revisão: lavanda com setas.

## Peças da investigação

- **Cartão neutro:** sugestão ou orientação do motor. Traz regra, evidência, lacunas e limites.
- **Cartão lavanda com capelo:** pergunta de aprendizado. A cor separa o que é estudo do que é caso.
- **Relações:** hipótese de causa em lavanda, correspondência direta em rosa, contextual em âmbar e
  evidência insuficiente neutra. Sempre com ícone e texto.
- **Natureza do registro:** fato observado, resultado informado, inferência, hipótese e conclusão.
- A opção sugerida nunca aparece marcada nem destacada entre as escolhas.

## Relatório e importação

- Texto composto pelo app tem fundo lavanda, borda tracejada e a etiqueta Automático. Editado por você,
  volta ao campo comum com a etiqueta Seu texto. A cor nunca é o único sinal.
- Na comparação, riscado é só seu e sublinhado é só da versão automática.
- Importar tem dois passos: texto e conferência. Campos escolhidos pelo app ficam em lavanda.
- O PDF é neutro, sem rosa nem mascote, porque sai do NekoSOC.
- A Neko celebra quando a documentação é finalizada, nunca por uma classificação.

## Neko

SVG original, montado em partes: `Neko.tsx` (corpo, cabeça, escudo), `faces.tsx` (expressões) e
`props.tsx` (lupa, balão, selo). Poses `full` (sentada) e `peek` (apoiada em um painel).

| Humor | Quando aparece |
|---|---|
| `idle` | Padrão |
| `thinking` | Pergunta do playbook aberta |
| `searching` | Indicadores e filtros |
| `alert` | Erro de leitura |
| `success` | Algo foi registrado |
| `celebration` | Investigação finalizada |
| `sleeping` | Dois minutos sem atividade |

`scenes.tsx` traz seis cenas com o mesmo traço: `wave` (abertura), `laptop`, `book`, `case`, `rocket`
(caminhos iniciais) e `point` (tour e tutorial). Uma cena nova reaproveita cabeça, escudo e cores
existentes; a Neko não muda de desenho.

`setBaseMood` define o humor da tela; `react` faz uma reação breve. A Neko é sempre
`aria-hidden`: nada pode depender só dela.

## Movimento

Entre 150 e 350 ms, só em opacidade, posição e altura. Exceções breves: destaque de evidência nova
e confete. Reduzir animações vale por configuração ou pela preferência do sistema.

`ui/motion.ts` guarda as curvas e variantes (`spring`, `rise`, `cascade`, `pop`). `useCalm` responde se as
animações estão reduzidas; nesse caso a tela já nasce no estado final. Não há sons.

Cuidado: `AnimatePresence initial={false}` em volta de uma tela cancela a entrada de tudo o que
nascer dentro dela depois. Use só em listas e trocas pequenas.

## Chegada e aprendizado (`features/onboarding`)

- **Introdução:** tela cheia, uma pergunta por vez, "Pular introdução" sempre visível.
- **Painel do tutorial (`Coach`):** ocupa o lugar do playbook e mostra uma tarefa por vez. Abaixo de
  1120 px vira uma folha que recolhe em "Ver a tela", para não cobrir o que a pessoa precisa usar.
- **Holofote (`Tour`):** o elemento real leva `data-tour="nome"`. `spotlight.ts` escolhe o lado com espaço e,
  se não houver, põe o balão sobre a borda do destaque. O foco fica no balão e volta ao sair.
- **Dica de mentoria:** uma por vez, sem bloquear a tela, cada uma só uma vez.
- Texto curto, sem culpa por parar e sem contagem de tempo.

## Telas

Desktop primeiro (1366×768 e 1920×1080). Abaixo de 1120 px, o playbook vai para baixo do caso;
abaixo de 820 px, o menu vira uma barra inferior.
