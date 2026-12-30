![NekoSOC • Caderno de investigação para SOC L1, com a Neko de headset e escudo](.github/readme/capa.svg)

<p align="center">
  <a href="#instalar"><img src=".github/readme/instalar.svg" width="156" alt="Instalar"></a>
  <a href="#caso-lab-8816"><img src=".github/readme/caso.svg" width="156" alt="Caso LAB-8816"></a>
  <a href="#recursos"><img src=".github/readme/recursos.svg" width="156" alt="Recursos"></a>
  <a href="#dados-locais"><img src=".github/readme/dados.svg" width="156" alt="Dados locais"></a>
</p>

**O NekoSOC é um caderno local para analistas SOC L1 e estudantes.** Abra um turno, reúna os logs de um alerta e registre o que cada evidência permite concluir. Na hora de escrever o relatório, você pode voltar à fonte de cada trecho.

![Meu turno no tema Strawberry Milk, com o caso fictício LAB-8816 e o próximo passo da investigação](.github/readme/turno.png)

<p align="center"><sub>🍓 Strawberry Milk　·　Meu turno　·　Dados de demonstração</sub></p>

## Instalar

Você precisa de [Python 3.11 ou superior](https://www.python.org/downloads/) e [Node.js 22 ou superior com npm](https://nodejs.org/). Na primeira abertura, o NekoSOC usa a internet para instalar as dependências e compilar a interface.

1. [Baixe o ZIP do NekoSOC](https://github.com/anjennlical/nekosoc/archive/refs/heads/main.zip) e extraia a pasta.
2. No **Windows**, clique duas vezes em `start.bat`. No **Linux ou macOS**, abra o terminal na pasta e execute `sh start.sh`.
3. Aguarde o navegador abrir em <http://127.0.0.1:8471>. Deixe o terminal aberto durante o turno. Para encerrar, pressione `Ctrl+C`.

<details>
<summary>⌨️ Prefiro clonar pelo terminal</summary>

```bash
git clone https://github.com/anjennlical/nekosoc.git
cd nekosoc
```

No Windows, execute `py -3 start.py`. No Linux e no macOS, use `python3 start.py`.

| Opção | Efeito |
| --- | --- |
| `--data PASTA` | Guarda os dados em outra pasta |
| `--dev` | Abre a interface com recarga automática na porta 5174 |
| `--rebuild` | Recompila a interface |
| `--port 9000` | Inicia o servidor na porta 9000 |
| `--no-browser` | Inicia sem abrir o navegador |

</details>

> [!TIP]
> **Primeiro turno?** Escolha **Primeira investigação** para praticar em sete etapas com a Neko. O caso de treino fica separado dos seus casos. Se preferir explorar, pule a introdução e use **Configurações → Aprendizado e ajuda** para retomar o tutorial, o tour de 11 paradas ou as dicas.

## Caso LAB-8816

**Uma mensagem de entrega, um clique e um bloqueio. Dá para encerrar o alerta?**

Em **Meu turno**, clique em **Retomar caso** e abra **Linha do tempo**. O caso é fictício. Tente responder antes de abrir as anotações da Neko.

| Horário | Registro | Pergunta |
| :--- | :--- | :--- |
| `14:02:10` | Um e-mail pede a confirmação de dados de entrega. | Quem mais recebeu a mensagem? |
| `14:07:31` | O firewall bloqueia uma conexão de `10.20.2.17` para `203.0.113.11` na porta 80. | Houve outra tentativa permitida? |
| `14:07:40` | O laboratório gera o alerta. | O alerta representa uma nova conexão? |

<details>
<summary>🐾 Abrir as anotações da Neko</summary>

O firewall confirma o bloqueio **daquela tentativa**. O alerta veio nove segundos depois. Sozinho, ele não comprova uma segunda conexão.

No playbook, abra **Escopo**. Compare os dispositivos de origem e as ações registradas para o mesmo destino. Depois, confira se a janela da busca cobre o período investigado. Se faltar algum registro, deixe a pergunta em aberto no relatório.

**Exemplo de anotação de turno**

> Às 14h07, o firewall bloqueou uma tentativa de acesso a partir de `10.20.2.17`. A primeira busca encontrou um dispositivo. Falta verificar se houve conexões permitidas e se outros destinatários receberam a mensagem.

</details>

![Linha do tempo no tema Midnight Strawberry, com os eventos do caso e o playbook aberto em Escopo](.github/readme/linha-do-tempo.png)

<p align="center"><sub>🌙 Midnight Strawberry　·　Linha do tempo　·　Playbook guiado</sub></p>

## Recursos

| No seu turno | O que você pode fazer |
| :--- | :--- |
| 📓 **Diário** | Iniciar, pausar e encerrar turnos. Pesquisar casos antigos e deixar um recado para quem continuar a investigação. |
| 💌 **Evidence Inbox** | Colar logs, e-mails, JSON, CSV, TSV ou texto. Conferir a prévia e guardar o original junto dos dados reconhecidos. |
| 🔎 **Evidências** | Filtrar tabelas, revisar entidades, registrar a fonte da reputação de um indicador e separar eventos observados de ações da análise. |
| 🧭 **Playbooks** | Seguir três roteiros adaptativos, consultar 21 modelos de SPL e revisar as evidências por trás de cada sugestão. |
| 📝 **Relatórios** | Escolher TryHackMe SOC Simulator, com 6 partes, ou Professional SOC Report, com 13 seções. Os modelos estão disponíveis em português e inglês. |
| 📦 **Exportação** | Gerar Markdown, TXT, JSON ou PDF, exportar tabelas em CSV e preparar uma cópia anonimizada para revisão. |

**Atalho da Neko**　·　<kbd>Ctrl</kbd> + <kbd>K</kbd> abre a pesquisa global. No tour, use as setas para navegar e <kbd>Esc</kbd> para pausar.

## Dados locais

O NekoSOC salva o caderno em `data/workspace.db` (SQLite). Você pode fazer backup de um caso, de um turno ou do espaço inteiro e conferir o conteúdo antes de restaurar. As cópias automáticas ficam em `data/backups`.

> [!IMPORTANT]
> O banco local **não é criptografado**. Use dados fictícios ou autorizados e remova credenciais antes de importar. A anonimização substitui IPs internos, contas, dispositivos e domínios, mas pode deixar nomes e informações em texto livre. Revise a cópia antes de compartilhar.

<details>
<summary>Migração e exclusão de dados</summary>

Na primeira abertura, o app oferece baixar uma cópia dos casos do navegador e convertê-los. Para casos da v0.1, use **Configurações → Seus dados**. A conversão preserva os originais.

**Apagar tudo** exige confirmação digitada. O banco da v0.1 e os backups já baixados ficam preservados.

</details>

<details>
<summary>Limites do MVP</summary>

- As consultas ao SIEM e a verificação de reputação são feitas por você. O caderno registra os resultados e as fontes.
- As sugestões dependem das evidências registradas. A decisão final é sua.
- Datas ambíguas ficam para revisão. A linha do tempo só converte horários quando conhece o fuso.
- O modelo em inglês preserva o idioma do texto que você escreveu.
- O uso é individual. Em caso de conflito entre duas abas, o app mantém as duas versões.
- Cada importação aceita até 2 milhões de caracteres e 5.000 linhas.

</details>

<details>
<summary>Desenvolvimento e testes</summary>

**Interface** · React, TypeScript e Vite　 **Servidor** · Python e FastAPI　 **Banco** · SQLite

Depois da primeira inicialização, encerre o servidor e execute os comandos na raiz do projeto.

```powershell
# Windows
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
cd backend
..\.venv\Scripts\python.exe -m pytest
cd ../frontend
npm test
npm run build
```

```bash
# Linux e macOS
.venv/bin/python -m pip install -r backend/requirements-dev.txt
cd backend
../.venv/bin/python -m pytest
cd ../frontend
npm test
npm run build
```

O Vitest usa o backend real no teste de integração. Sem o ambiente Python, essa etapa pode ser pulada. Para trabalhar com recarga automática, execute `python start.py --dev` na raiz.

</details>

![Fim do turno](.github/readme/rodape.svg)

<p align="center"><strong>Antes de encerrar o turno, o que ainda falta confirmar?</strong><br><sub>Deixe uma nota para a próxima investigação. ♡</sub></p>
<p align="center"><a href="#instalar">Instalar</a>　·　<a href="#caso-lab-8816">Rever o caso</a>　·　<a href="#recursos">Consultar recursos</a></p>
